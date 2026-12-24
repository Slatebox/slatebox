// The slate on the canvas as it is stored, kept up to date note by note, for the 3D engine (it reads a stored slate, not a
// live one). Reading all of a large slate takes longer than a frame, so only the notes a change is about are read again;
// a note that did not change is the same object as before.
import { CANVAS, liftInk, parseColor } from '../../common/canvasTheme.mjs'
import { boardsOn, onBoardsChange } from '../../common/boardPlaces.mjs'
import { hiddenNotes, leftOut, onHiddenChange } from '../../common/hiddenNotes.mjs'

const MARK = 'data-workshop-reveal' // the engine's own, on a note that a board on the canvas shows or hides
/**
 * The ids of the notes this person does not see on the canvas: a board shows them once it is answered. Who may edit sees
 * them there (faint), and so here. forFile: a file is handed on, so whatever still waits stays out, whoever makes it.
 * What a style wrote out of such a note goes and comes with it, as on the canvas (hiddenNotes.mjs).
 */
function unseenOn(v2, forFile) {
  const markOf = (id) => v2.nodes?.one?.(id)?.svgGroup?.node, held = hiddenNotes(v2), out = new Set(forFile ? leftOut(v2) : [])
  for (const id of held) if (!markOf(id)?.hasAttribute(MARK)) out.add(id)
  for (const el of v2.element?.querySelectorAll?.(`[${MARK}][opacity]`) ?? []) if (Number(el.getAttribute('opacity')) === 0) out.add(el.getAttribute('data-node-id'))
  const inFull = (id) => { const el = markOf(id); return el?.hasAttribute(MARK) && Number(el.getAttribute('opacity') ?? 1) === 1 }
  if (![...held].every(inFull)) for (const id of leftOut(v2)) if (!held.has(id)) out.add(id)
  return out
}

/** Whether a note has no fill of its own, so its words stand on the canvas. */
const clear = ({ backgroundColor, opacity }) => /^(transparent|none|)$/i.test(String(backgroundColor ?? 'x').trim()) || parseColor(backgroundColor)?.a === 0 || Number(opacity ?? 1) === 0

/**
 * The slate as the canvas shows it. One whose background nobody chose follows the app's mode (canvasTheme.mjs): on the
 * dark canvas its paper is dark, and the words and lines on it are lifted to read. 3D starts as that very picture.
 * → (stored slate) => the same one, or a copy with those colors; a note is copied once for as long as it is the same.
 */
export function asShown(element) {
  const made = new WeakMap(), { background, ink, line } = CANVAS.dark
  const lift = (node) => {
    const { options, relationships } = node, lines = relationships?.associations ?? []
    const words = clear(options) && options.text ? liftInk(options.fontColor ?? options.foregroundColor ?? '#000000', background, 4.5, ink) : null
    const colors = lines.map((one) => liftInk(one.lineColor ?? '#333333', background, 3, line))
    if (!words && !colors.some(Boolean)) return node
    return { ...node, options: words ? { ...options, fontColor: words, foregroundColor: words } : options, relationships: { ...relationships, associations: lines.map((one, i) => (colors[i] ? { ...one, lineColor: colors[i] } : one)) } }
  }
  return (slate) => {
    if (element?.getAttribute('data-sb-canvas') !== 'dark') return slate
    const nodes = slate.nodes.map((node) => { if (!made.has(node)) made.set(node, lift(node)); return made.get(node) })
    return { ...slate, options: { ...slate.options, containerStyle: { ...slate.options.containerStyle, backgroundColor: background } }, nodes }
  }
}

/** The boards as a stored slate has them, as far as 3D asks: what each is called, and the box the canvas draws it in. */
function boardsIn(v2) {
  const records = boardsOn(v2).map(({ id, title, box }) => [id, { model: { kind: 'workshop', workshop: { title } }, box }]), { main: creative, ...boards } = Object.fromEntries(records)
  return { ...(creative && { creative }), ...(Object.keys(boards).length && { boards }) }
}

/**
 * v2: the engine's slate. forFile: what is read goes into a file. The notes a board still hides are left out, with the
 * lines that end on them. → { get(): the stored slate, its boards included, changed(ids | null), hides(id), watch(moved):
 * moved() is called the moment a board shows or hides one, or is itself not where or what it was; → a function that stops it }
 */
export function liveSlate(v2, { forFile = false } = {}) {
  const kept = new Map()
  let options = {}, unseen = unseenOn(v2, forFile), cut = new WeakMap()
  /** Whether other notes are hidden than before. */
  const look = () => {
    const now = unseenOn(v2, forFile)
    if (now.size === unseen.size && [...now].every((id) => unseen.has(id))) return false
    unseen = now
    cut = new WeakMap()
    return true
  }
  const ends = (line) => unseen.has(line?.parentId) || unseen.has(line?.childId)
  const shown = (node) => {
    const lines = node.relationships?.associations
    if (!lines?.some(ends)) return node
    if (!cut.has(node)) cut.set(node, { ...node, relationships: { ...node.relationships, associations: lines.filter((line) => !ends(line)) } })
    return cut.get(node)
  }
  const read = (nodes) => {
    const text = v2.exportJSON(nodes)
    const slate = typeof text === 'string' ? JSON.parse(text) : text
    options = slate.options ?? {}
    // A note on its way to a new place is already there for the drawing (the canvas glides it).
    for (const node of slate.nodes ?? []) {
      const going = v2.getNode(node.options.id)?._glide
      if (going && !going.cancelled) Object.assign(node.options, { x: going.x, y: going.y, xPos: going.x, yPos: going.y })
      kept.set(node.options.id, node)
    }
  }
  const all = () => v2.nodes?.allNodes ?? []
  read(all())
  return {
    get() {
      const nodes = all().map((node) => kept.get(node.options.id)).filter(Boolean)
      return { options, nodes: unseen.size ? nodes.filter((node) => !unseen.has(node.options.id)).map(shown) : nodes, ...boardsIn(v2) }
    },
    hides: (id) => unseen.has(id),
    watch(moved) {
      const tell = () => { if (look()) moved() }
      const watcher = v2.element?.querySelectorAll && typeof MutationObserver === 'function' ? new MutationObserver((list) => { if (list.some(({ attributeName, target }) => attributeName === MARK || target.hasAttribute(MARK))) tell() }) : null
      watcher?.observe(v2.element, { attributes: true, subtree: true, attributeFilter: [MARK, 'opacity'] })
      const stops = [onHiddenChange(v2, tell), onBoardsChange(v2, moved)]
      return () => { watcher?.disconnect(); for (const stop of stops) stop() }
    },
    /** ids: the notes that may differ; null: any of them. → whether others are hidden than before, so that all of it is to be drawn */
    changed(ids) {
      const other = look()
      if (ids === null) { kept.clear(); read(all()); return other }
      const wanted = new Set(ids), nodes = all()
      for (const id of wanted) kept.delete(id)
      // A note this has not met (made, or put back by an undo) is read too.
      read(nodes.filter((node) => wanted.has(node.options.id) || !kept.has(node.options.id)))
      return other
    },
  }
}
