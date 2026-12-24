// The slate on the canvas as it is stored, kept up to date note by note, for the 3D engine (it reads a stored slate, not a
// live one). Reading all of a large slate takes longer than a frame, so only the notes a change is about are read again;
// a note that did not change is the same object as before.
import { CANVAS, liftInk, parseColor } from '../../common/canvasTheme.mjs'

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

/** v2: the engine's slate. → { get(): the stored slate, changed(ids | null) } */
export function liveSlate(v2) {
  const kept = new Map()
  let options = {}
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
    get: () => ({ options, nodes: all().map((node) => kept.get(node.options.id)).filter(Boolean) }),
    /** ids: the notes that may differ; null: any of them. */
    changed(ids) {
      if (ids === null) { kept.clear(); read(all()); return }
      const wanted = new Set(ids), nodes = all()
      for (const id of wanted) kept.delete(id)
      // A note this has not met (made, or put back by an undo) is read too.
      read(nodes.filter((node) => wanted.has(node.options.id) || !kept.has(node.options.id)))
    },
  }
}
