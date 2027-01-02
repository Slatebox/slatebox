// The notes the page's boards show only once they are answered (api/common/waiting-notes.mjs), left out of every picture and
// file made in the browser, whoever makes it: an editor sees them faint, and a person who has answered sees them, but the
// file goes to people who have not. Each board says which of its notes wait (useWorkshopOnCanvas), as it is saved.
import { waitingWords } from '../../api/common/waiting-words.mjs'

const engineOf = (slate) => slate?.v2 ?? slate
const boards = new WeakMap()

/**
 * A board's own answer to which notes wait, until the returned function is called. ids(): their ids. quoting(): waiting-notes.mjs
 * quotingArt, once it is loaded, for what a style wrote out of them; that is unseen on the canvas too (hideArt).
 * That function takes { lost }: the page has nothing of the board any more (a person whose access has just ended), which
 * answers nothing: what it hid last stays hidden, until the board says it anew or the slate is left.
 */
export function hideInFiles(engine, board, ids, quoting = () => null) {
  const said = boards.get(engine) ?? new Map(), one = { ids, quoting, stop: whenRedrawn(engine, () => hideArt(engine)) }
  unsaid(engine)
  said.get(board)?.stop()
  boards.set(engine, said.set(board, one))
  return ({ lost = false } = {}) => { if (lost) return; one.stop(); if (said.get(board) === one) { said.delete(board); hideArt(engine) } }
}

const MARK = 'data-workshop-reveal' // the engine's own, on a note that a drawn board shows or hides
let unseen = new Map() // board → { notes, style, engine }: the <style> that keeps its notes unseen

/**
 * A slate's notes are drawn before its boards are, and only a drawn board hides the notes that wait for it: until then the
 * page does, and no picture, file or talk made meanwhile has them (hiddenNotes). boards: [{ id, notes }], of the slate about
 * to be drawn (what was kept for the one before it goes); art: the ids of what a style wrote out of them.
 */
export function unseenUntilDrawn(boards, slate, doc = globalThis.document) {
  const before = [...unseen.values()]
  unseen = new Map()
  for (const { style, engine } of before) { style.remove(); hideLines(engine) }
  if (boards.some(({ notes }) => notes.length)) unsaid(engineOf(slate), doc)
  for (const { id, notes, art = [] } of boards) if (notes.length) keepUnseen(id, notes, art, engineOf(slate), doc)
}

function keepUnseen(id, notes, art, engine, doc) {
  unseen.get(id)?.style.remove()
  const style = doc.createElement('style')
  style.textContent = notes.map((note) => `[data-node-id=${CSS.escape(note)}]:not([${MARK}]){visibility:hidden!important}`).join('') + unseenArt(notes, art)
  doc.head.append(style)
  unseen.set(id, { notes, art, style, engine })
  hideLines(engine)
  tellHidden(engine)
}

/**
 * A board is about to go from the canvas, and gives its notes their look back as it does, while the slate stays there for a
 * moment: a person whose access has just ended. What it hides stays unseen, until the board is drawn again (boardDrawn), is
 * known to be off the slate (seenAgain), or the next slate is drawn.
 */
export function unseenAgain(board, engine, doc = globalThis.document) {
  const said = boards.get(engine)?.get(board), notes = [...(said?.ids() ?? [])]
  if (notes.length) keepUnseen(board, notes, artOf(engine, notes, said.quoting(), hiddenNotes(engine)), engine, doc)
}
export function seenAgain(board, engine) {
  const kept = unseen.get(board)
  if (kept?.engine !== engine) return
  kept.style.remove()
  unseen.delete(board)
  hiddenSettled(engine)
}

/**
 * That board (attachWorkshop's) is on its way: once it is drawn and has its notes in hand (a moment later; at most 3 s, its rule
 * may be gone by now), it alone shows or hides them. One that is never drawn, or no longer alive(), leaves them unseen.
 */
export async function boardDrawn(id, engine, board, alive = () => true) {
  const kept = unseen.get(id)
  if (!kept) return
  await board.whenDrawn()
  if (!alive()) return
  const waits = () => (kept.art.length > 0 && !artStyles.has(engine)) || kept.notes.some((note) => { const el = engine.nodes?.one?.(note)?.svgGroup?.node; return el && !el.hasAttribute(MARK) })
  for (let i = 0; i < 60 && waits(); i += 1) await new Promise((resolve) => { setTimeout(resolve, 50) })
  kept.style.remove()
  if (unseen.get(id) !== kept) return
  unseen.delete(id)
  hiddenSettled(engine) // (the open 3D view reads the board's own marks from here on)
}

const early = (engine) => [...unseen].filter(([id, kept]) => kept.engine === engine && !boards.get(engine)?.has(id)).map(([, kept]) => kept)

// A note a board keeps from the person at this screen is drawn at opacity 0. It is not there for a screen reader, find in page,
// a selection or the Tab key either, and the engine's own words for one that comes, goes or is chosen don't say it. What was last
// said stays on the page as text: once a note it names is hidden again, that goes too.
// (UNSEEN and shows go by how the engine draws it: scripts/hidden-answers.test.mjs says when that changes.)
const LINE = 'data-line-waits' // on each part of a line that ends on such a note (hideLines)
const UNSEEN = `[${MARK}][opacity="0"]{visibility:hidden!important}[${LINE}]{visibility:hidden!important;pointer-events:none!important}`
const EDITS = /^(Node (added|removed|selected): |Line from )/ // (every sentence of the engine's that names a note: scripts/hidden-answers.test.mjs reads them out of it)
const shows = (el) => el.hasAttribute(MARK) && el.getAttribute('opacity') !== '0'
const seen = new WeakMap() // engine → the ids of the notes its boards have to do with that this person sees: faint, or answered
let unseenStyle = null
function unsaid(engine, doc = globalThis.document) {
  if (doc?.head && !unseenStyle?.isConnected) unseenStyle = doc.head.appendChild(Object.assign(doc.createElement('style'), { textContent: UNSEEN }))
  watchLines(engine)
  if (!engine || seen.has(engine) || typeof engine.announce !== 'function') return
  const say = engine.announce, drawing = engine.canvas?.node, sees = new Set()
  seen.set(engine, sees)
  let last = ''
  engine.announce = function (words, ...rest) { if (!EDITS.test(words) || !keepsSome(engine, words)) { last = String(words); say.call(this, words, ...rest) } }
  if (!drawing || typeof MutationObserver !== 'function') return
  const idOf = (el) => el.getAttribute('data-node-id')
  const named = (el) => { const words = String(engine.nodes?.one?.(idOf(el))?.options?.text ?? '').trim(); return words && last.includes(words) }
  const look = (el) => { if (shows(el)) sees.add(idOf(el)); else sees.delete(idOf(el)) }
  drawing.querySelectorAll(`[${MARK}]`).forEach(look)
  new MutationObserver((changes) => {
    const notes = new Set(changes.map(({ target }) => target).filter((el) => el.hasAttribute('data-node-id')))
    notes.forEach(look)
    if ([...notes].some((el) => el.hasAttribute(MARK) && !shows(el) && named(el))) { last = ''; say.call(engine, '', false) }
  }).observe(drawing, { subtree: true, attributeFilter: ['opacity', MARK] })
}
/**
 * Whether a board keeps a note from this person now whose words this line could be. One not drawn yet counts. One that is not on
 * the slate, unless they saw it: that it went, and that it came (said 0.1 s late, it can be gone by then) when no note here has
 * these words.
 */
const keepsSome = (engine, line) => [...early(engine).map(({ notes }) => notes), ...[...(boards.get(engine)?.values() ?? [])].map(({ ids }) => [...ids()])].flat()
  .some((id) => { const note = engine.nodes?.one?.(id), el = note?.svgGroup?.node; return note ? !el || !shows(el) : !seen.get(engine)?.has(String(id)) && (line.startsWith('Node removed') || (line.startsWith('Node added') && !isHere(engine, line))) })
const isHere = (engine, line) => (engine.nodes?.allNodes ?? []).some(({ options }) => line === `Node added: ${options?.text || '(unnamed)'}`)

// A line that ends on a note this person does not see would point at an empty place, and say that one waits there: it is out
// of sight with the note, with its words, their ground and the place to click, which the engine draws beside it.
const lined = new WeakMap() // engine → the parts marked now
function hideLines(engine) {
  const drawing = engine?.canvas?.node, before = lined.get(engine)
  if (!before || !drawing?.querySelectorAll) return
  const out = new Set([...drawing.querySelectorAll(`[${MARK}][opacity="0"]`)].map((el) => el.getAttribute('data-node-id')))
  for (const kept of unseen.values()) if (kept.engine === engine) for (const id of kept.notes) if (!engine.nodes?.one?.(id)?.svgGroup?.node?.hasAttribute(MARK)) out.add(String(id))
  const now = new Set()
  for (const id of out) {
    for (const path of drawing.querySelectorAll(`[data-source-node-id=${CSS.escape(id)}],[data-target-node-id=${CSS.escape(id)}]`)) {
      const line = engine.nodes?.one?.(path.getAttribute('data-source-node-id'))?.connector?.connections?.get(path.getAttribute('data-connection-id'))?.connectable
      const handles = [line?.sourceHandle, line?.targetHandle].flatMap((one) => [one?.element, one?.glyph])
      for (const part of [path, ...[line?.hitArea, line?.label, line?.labelBg, ...handles].map((one) => one?.node)]) if (part) now.add(part)
    }
  }
  for (const part of before) if (!now.has(part)) part.removeAttribute(LINE)
  for (const part of now) if (!part.hasAttribute(LINE)) part.setAttribute(LINE, '')
  lined.set(engine, now)
}
/** As the drawing changes, and before the browser shows it. */
function watchLines(engine) {
  const drawing = engine?.canvas?.node
  if (!drawing || lined.has(engine) || typeof MutationObserver !== 'function') return
  lined.set(engine, new Set())
  new MutationObserver(() => hideLines(engine)).observe(drawing, { childList: true, subtree: true, attributeFilter: ['opacity', MARK, 'data-source-node-id', 'data-target-node-id'] })
  hideLines(engine)
}

/** The ids of the notes on this slate that wait. */
export function hiddenNotes(slate) {
  const engine = engineOf(slate)
  return new Set([...(boards.get(engine)?.values() ?? [])].flatMap(({ ids }) => [...ids()]).concat(early(engine).flatMap((kept) => kept.notes)).filter((id) => engine.nodes?.one?.(id)))
}

// What a style wrote out of the notes one board hides (its large numbers, titles and captions): each board with its own, so
// that whoever has answered it sees them again. → [{ notes, art: ids }]
function artByBoard(engine) {
  const said = [...(boards.get(engine)?.values() ?? [])].map(({ ids, quoting }) => ({ notes: [...ids()], find: quoting() })).filter(({ notes, find }) => find && notes.length)
  if (!said.length) return []
  const hidden = hiddenNotes(engine)
  return said.map(({ notes, find }) => ({ notes, art: artOf(engine, notes, find, hidden) })).filter(({ art }) => art.length)
}
const lastArt = new WeakMap() // engine → Map: the notes a board hides → { said, art }
function artOf(engine, notes, find, hidden) {
  if (!find) return []
  const own = new Set(notes), all = (engine.nodes?.allNodes ?? []).map(({ options }) => ({ options })).filter(({ options }) => own.has(options?.id) || !hidden.has(options?.id))
  // Asked at every drawn change, each frame of a drag too: the words are read again only when what quotingArt goes by is another
  // (waiting-notes.mjs: each note's id, words and role).
  const kept = lastArt.get(engine) ?? new Map(), key = notes.join('\n'), said = JSON.stringify(all.map(({ options }) => [options?.id, options?.text, options?.styleRole]))
  lastArt.set(engine, kept)
  if (kept.get(key)?.said !== said || kept.get(key).find !== find) { if (kept.size > 20) kept.clear(); kept.set(key, { said, find, art: [...find(all, own)] }) }
  return kept.get(key).art
}
/** Everything that stays out of a file, 3D's too: the notes, and what a style wrote out of them. */
export const leftOut = (slate) => {
  const engine = engineOf(slate), hidden = hiddenNotes(slate)
  if (!hidden.size) return hidden
  return new Set([...hidden, ...early(engine).flatMap((kept) => kept.art), ...artByBoard(engine).flatMap(({ art }) => art)])
}

// On the canvas it is unseen for as long as this person does not see the note itself in full: the engine's mark on the note
// and its opacity say so, for whoever may edit (faint), a reader (none) and one who has answered.
const unseenArt = (notes, art) => {
  if (!art.length) return ''
  const waits = notes.map((note) => `[data-node-id=${CSS.escape(note)}]:is(:not([${MARK}]),[opacity]:not([opacity="1"]))`).join()
  return art.map((id) => `svg:has(${waits}) [data-node-id=${CSS.escape(id)}]{visibility:hidden!important}`).join('')
}
const artStyles = new Map() // engine → its <style>
function hideArt(engine, doc = globalThis.document) {
  if (!doc?.head) return
  const rules = artByBoard(engine).map(({ notes, art }) => unseenArt(notes, art)).join('')
  const style = artStyles.get(engine)
  if (!boards.get(engine)?.size) { style?.remove(); artStyles.delete(engine); return }
  if (style) { if (style.textContent !== rules) style.textContent = rules; return }
  // (kept without rules too: the board has been looked at, and boardDrawn may let go)
  if (![...boards.get(engine).values()].some(({ quoting }) => quoting())) return
  artStyles.set(engine, doc.head.appendChild(Object.assign(doc.createElement('style'), { textContent: rules })))
}
/** changed(), a moment after notes are drawn, written or taken away (a style put on writes new art). Until the returned function is called. */
export function whenRedrawn(engine, changed) {
  const drawing = engine.canvas?.node
  if (!drawing || typeof MutationObserver !== 'function') return () => {}
  let soon = 0
  const watch = new MutationObserver(() => { soon ||= setTimeout(() => { soon = 0; changed() }, 60) })
  watch.observe(drawing, { childList: true, subtree: true })
  return () => { watch.disconnect(); clearTimeout(soon) }
}

const watching = new WeakMap() // engine → what to call when a board says so
/** A board knows again which of its notes wait (hideInFiles): who draws the slate from a copy hears it. */
export const hiddenSettled = (engine) => { hideArt(engine); hideLines(engine); tellHidden(engine) }
const tellHidden = (engine) => { for (const tell of [...(watching.get(engine) ?? [])]) tell() }

/** A presentation plays a copy of the slate: changed() is called when a board has let a note go, or hides one again. Until the returned function is called. */
export function onHiddenChange(slate, changed) {
  const engine = engineOf(slate), all = watching.get(engine) ?? new Set(), key = () => [...hiddenNotes(slate)].sort().join('\n')
  let last = key()
  const tell = () => {
    const now = key()
    if (now === last) return
    last = now
    changed()
  }
  watching.set(engine, all.add(tell))
  return () => { all.delete(tell) }
}

/** What a person who has saved a file is told of them ('' when there are none). ids: the notes it was asked of, when not the whole slate. */
export const hiddenWords = (slate, ids = null) => waitingWords([...hiddenNotes(slate)].filter((id) => !ids || ids.includes(id)).length).map((words) => `${words}.`).join('')

/** Of the notes a file is asked of (ids), those it may show: a selection is made in one sweep, and the file goes to people who have not answered. */
export const shownOf = (slate, ids) => { const hidden = hiddenNotes(slate); return ids.filter((id) => !hidden.has(id)) }

/** Said when that leaves none. */
export const ONLY_HIDDEN = 'The notes you selected stay hidden until their board is answered.'

/** A saved slate ({ options, nodes }) without them, what a style wrote out of them, and their lines. */
export function withoutHidden(json, slate) {
  const hidden = leftOut(slate)
  if (!hidden.size || !Array.isArray(json?.nodes)) return json
  const ends = (line) => hidden.has(line?.parentId) || hidden.has(line?.childId)
  return { ...json, nodes: json.nodes.filter((node) => !hidden.has(node?.options?.id)).map((node) => {
    const lines = node.relationships?.associations
    return Array.isArray(lines) && lines.some(ends) ? { ...node, relationships: { ...node.relationships, associations: lines.filter((line) => !ends(line)) } } : node
  }) }
}

/** Run fn, which copies the canvas at once, with every note a board has to do with as it is: the canvas keeps one faint for who may edit, answered or not. */
export function drawnInFull(fn, root) {
  const faint = [...(root?.querySelectorAll?.(`[${MARK}][opacity]`) ?? [])].map((el) => [el, el.getAttribute('opacity')])
  for (const [el] of faint) el.removeAttribute('opacity')
  try {
    return fn()
  } finally {
    for (const [el, opacity] of faint) el.setAttribute('opacity', opacity)
  }
}

// A note's picture is drawn as a pattern among the drawing's shared parts (<defs>), outside the note: with the note left out,
// its address would stay there. → the shared parts nothing but `left` (notes' elements) uses.
const POINTS = /url\(\s*["']?[^"')#]*#([^"')]+)["']?\s*\)/g
const pointsTo = (el) => {
  const ids = []
  for (const { name, value } of el.attributes) {
    if (!value.includes('#')) continue
    if (/(?:^|:)href$/.test(name)) ids.push(value.slice(value.indexOf('#') + 1))
    else for (const [, id] of value.matchAll(POINTS)) ids.push(id)
  }
  if (el.localName === 'style') for (const [, id] of el.textContent.matchAll(POINTS)) ids.push(id)
  return ids
}
function sharedPartsOf(root, left) {
  const parts = [...(root?.querySelectorAll?.('defs > [id]') ?? [])].filter((part) => !part.closest('[data-node-id]'))
  if (!parts.length) return []
  const byId = new Map(parts.map((part) => [part.id, part])), used = new Set()
  const use = (el) => { for (const id of pointsTo(el)) if (byId.has(id) && !used.has(id)) { used.add(id); const part = byId.get(id); [part, ...part.querySelectorAll('*')].forEach(use) } }
  const go = (el) => {
    if (left.has(el) || byId.get(el.id) === el) return
    use(el)
    for (const child of el.children) go(child)
  }
  go(root)
  return parts.filter((part) => !used.has(part.id) && part.localName !== 'style')
}

/** Run fn, which copies the canvas at once, without the shared parts that only the notes a board hides use. picked: the ids of notes that are drawn all the same. */
function withoutTheirParts(fn, slate, picked = []) {
  const engine = engineOf(slate), kept = new Set(picked.map((one) => String(one?.id ?? one)))
  const left = new Set([...leftOut(slate)].filter((id) => !kept.has(String(id))).map((id) => engine.nodes.one(id)?.svgGroup?.node).filter(Boolean))
  const marked = left.size ? sharedPartsOf(engine.canvas?.node, left).filter((part) => !part.hasAttribute('data-export-never')) : []
  for (const part of marked) part.setAttribute('data-export-never', '')
  try {
    return fn()
  } finally {
    for (const part of marked) part.removeAttribute('data-export-never')
  }
}

/**
 * Run fn, which copies the canvas at once, with those notes, their lines and their pictures marked as not for export (the engine's own marks).
 * picked: the ids of notes a person picked, which are drawn all the same. without: the ids of more notes this one picture leaves out.
 */
export function leavingHiddenOut(fn, slate, picked = [], without = []) {
  const engine = engineOf(slate), hidden = slate ? leftOut(slate) : new Set()
  for (const one of picked) hidden.delete(one?.id ?? one)
  for (const id of without ?? []) hidden.add(id)
  if (!hidden.size) return fn()
  const own = Object.getOwnPropertyDescriptor(engine, 'governanceOf'), asked = engine.governanceOf
  engine.governanceOf = function (node) {
    const governance = asked?.call(this, node) ?? null
    return hidden.has(node?.id) ? { ...governance, capabilities: { ...governance?.capabilities, exportable: false } } : governance
  }
  try {
    return withoutTheirParts(fn, slate, picked)
  } finally {
    if (own) Object.defineProperty(engine, 'governanceOf', own)
    else delete engine.governanceOf
  }
}
