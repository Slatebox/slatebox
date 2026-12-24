// A slate opened on the canvas, drawn a few notes at a time (canvas cold load, 2026-12-13). One loadJSON made every note
// and every line of the slate in one task: 0.59 s of a phone's main thread (4x) for a 27-note slate, the longest task of
// a cold /canvas. The engine loads a slate in pieces for its stills (boards/still.ts renderStill, loadJSON `partial`):
// the notes first, a few to a piece and without their lines, then the lines between notes already made, then
// settleLoad, which does what a load ends with once (the paint order, view culling, the room's baseline and the undo
// baseline). The page gets the main thread back between pieces once a slice has run its time.
//
// The whole load is one load for the room: its packages wait until the last piece is in (holdUntilLoaded), as they wait
// for a single loadJSON. Only the first piece carries the slate's options (and replaces what was on the canvas); only
// the last fits the camera to the notes, as a single load does once all are made. A slate of a few notes, or an engine
// without settleLoad, loads in one go, as before.
//
// MIT, no Meteor, no React (scripts/canvas-cold.test.mjs).

import { notePos } from 'slateboxjs/operations'
import { MAKERS_WORDS } from '../common/makers-words.mjs'
import { protectedOptions } from '../common/protected-options.mjs'

/**
 * Notes made per piece, notes whose lines are drawn per piece, and how long a slice runs before the page gets the
 * thread back (ms). Pieces run back to back until a slice has run its time, so a small piece costs nothing; a note with
 * long words took 30 ms and one note's lines up to 35 ms at 4x (a 27-note slate, 2026-12-13), so pieces stay small.
 * `maxLines`: the most lines one piece draws. A note with many lines is drawn over several pieces (boot TBT, 2026-12-14:
 * one note's lines were a 164 ms task at 4x on PROD's 54-note public slate, two routed lines a 60-75 ms one, and a slice ran 40 ms,
 * so its tasks were 55-85 ms each; now a slice is about 15 ms and its last piece, under the 50 ms a long task starts at).
 */
export const LOAD_SLICE = Object.freeze({ notes: 2, lines: 1, maxLines: 1, ms: 15 })

/**
 * The notes with lines, in groups of at most `each` notes and `cap` lines: a note with more than `cap` lines is carried
 * by several groups, each with some of its lines (every line is drawn once; a lines-only piece leaves the note as it is).
 */
function lineGroups(linked, each, cap) {
  const parts = linked.flatMap((node) => {
    const all = node.relationships.associations
    if (all.length <= cap) return [node]
    return Array.from({ length: Math.ceil(all.length / cap) }, (_, i) => ({ ...node, relationships: { ...node.relationships, associations: all.slice(i * cap, (i + 1) * cap) } }))
  })
  const groups = []
  let group = []
  let count = 0
  parts.forEach((part) => {
    const n = part.relationships.associations.length
    if (group.length && (group.length >= each || count + n > cap)) {
      groups.push(group)
      group = []
      count = 0
    }
    group.push(part)
    count += n
  })
  if (group.length) groups.push(group)
  return groups
}

/**
 * The pieces of one load: `{ json, linesOnly }` each. Every note is made before any line: the first pieces carry the
 * notes without their lines, the last ones the notes that have lines, again, with them (a lines-only piece leaves a note
 * already made as it is), so a line between two pieces always finds both ends. One piece when the slate is small.
 * @param {object} slateJson the slate as stored (options, nodes, and anything else a load reads)
 */
export function loadPieces(slateJson, size = LOAD_SLICE.notes, lineSize = LOAD_SLICE.lines, maxLines = Infinity) {
  const { nodes: list, ...rest } = slateJson ?? {}
  const nodes = Array.isArray(list) ? list : []
  if (!(size > 0) || nodes.length <= size) return [{ json: { ...rest, nodes }, linesOnly: false }]
  const { options: _options, ...noOptions } = rest
  const lines = (node) => node?.relationships?.associations?.length > 0
  const cut = (all, n) => Array.from({ length: Math.ceil(all.length / n) }, (_, i) => all.slice(i * n, (i + 1) * n))
  const bare = nodes.map((node) => (lines(node) ? { ...node, relationships: { ...node.relationships, associations: [] } } : node))
  const notes = cut(bare, size).map((slice, i) => ({ json: { ...(i === 0 ? rest : noOptions), nodes: slice }, linesOnly: false }))
  const each = lineSize > 0 ? lineSize : size
  const cap = maxLines > 0 ? maxLines : Infinity
  return [...notes, ...lineGroups(nodes.filter(lines), each, cap).map((slice) => ({ json: { ...noOptions, nodes: slice }, linesOnly: true }))]
}

/**
 * What the engine's v1 facade (slateboxjs compat-facade.ts SlateCompat.loadJSON) does after its v2 slate has loaded: the
 * loaded options mirrored onto the facade, whose `options` the app reads (initAIConversation, QuickNodeActions), keeping
 * the facade's live viewPort (its zoom.r getter). The pieces load on the v2 slate itself, so this is done here, once.
 */
export function mirrorLoadedOptions(facade, engine) {
  const loaded = engine?.options
  if (!loaded || !facade || facade === engine) return
  const viewPort = facade.options?.viewPort
  facade.options = { ...facade.options, ...loaded }
  if (viewPort) facade.options.viewPort = viewPort
}

/**
 * Where the engine's fit will put the camera once every note is in (slateboxjs PanZoom.fit: every note in view, 50 around,
 * never past 100%, centered), worked out from the stored notes before any is made: the box of the world the canvas shows,
 * `{ x, y, width, height }` in slate units, or null (no notes, or no size to fit to). A note's place and size are read as
 * the engine reads them (notePos: x before the v1 xPos; width || 100, height || 60, Node.ts).
 * @param {object[]} nodes the stored notes ({ options })
 * @param {{ w: number, h: number }} viewport the canvas's size in pixels
 */
export function fitViewOf(nodes, viewport, padding = 50) {
  const w = Math.round(Number(viewport?.w))
  const h = Math.round(Number(viewport?.h))
  if (!(w > 1 && h > 1)) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const node of Array.isArray(nodes) ? nodes : []) {
    const o = node?.options
    if (!o) continue
    const { x, y } = notePos(o, 0)
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x + (Number(o.width) > 0 ? Number(o.width) : 100))
    maxY = Math.max(maxY, y + (Number(o.height) > 0 ? Number(o.height) : 60))
  }
  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null
  let width = maxX - minX + padding * 2
  let height = maxY - minY + padding * 2
  if (width / height > w / h) height = width / (w / h)
  else width = height * (w / h)
  // never past 100%: a small slate sits at 1:1 in the middle
  if (width < w) {
    width = w
    height = h
  }
  return { x: (minX + maxX) / 2 - width / 2, y: (minY + maxY) / 2 - height / 2, width, height }
}

/**
 * Puts the canvas's camera where the load's own fit will put it, before the first note is drawn (canvas phone LCP,
 * 2026-12-14). The load fits the camera only once its last piece is in; until then each piece was drawn at the camera the
 * canvas started with (100%, the slate's top-left corner), larger than the server's first view (canvas-shell-board.mjs,
 * framed as the fit frames it) under it. On a phone a wide slate is framed at a tenth of its size, so a note's words
 * drawn at 100% were the page's largest paint, after the whole app had loaded: Lighthouse read LCP 9.5 s on TEST's
 * 52-note public slate. Framed first, every piece is drawn at the scale the shell drew it at (a little smaller: its words
 * are set larger), and the last piece's fit leaves the camera where it is. A board (a slate with a creative model) is
 * framed by its own rules (createSlate.js phoneBoardCamera, its chrome in the fit): left as it was.
 * → whether the camera was put there.
 */
export function frameBeforeLoad(engine, slateJson) {
  if (typeof engine?.fitToWidth !== 'function' || slateJson?.creative?.model) return false
  let rect = null
  try { rect = engine.element?.getBoundingClientRect?.() } catch { rect = null }
  const view = fitViewOf(slateJson?.nodes, { w: rect?.width || engine.element?.clientWidth, h: rect?.height || engine.element?.clientHeight })
  if (!view) return false
  try {
    // fitToWidth (PanZoom.fitWidth) with no padding and the fit's own box shows exactly that box: the box is already at
    // the canvas's proportions and never smaller than the canvas
    engine.fitToWidth(view, 0, 1)
    return true
  } catch {
    return false
  }
}

/**
 * Holds what the live room says from the moment the canvas is made until the returned function is called, once its slate
 * is loaded. The canvas joins the room by itself a moment after init(), and the page waits for more before it loads the
 * slate (its faces: up to 3 s): a teammate's edit drawn meanwhile went under the older copy loaded over it, and stayed
 * missing until a reload. Call it right after init(), before anything is awaited. A load that fails lets nothing in: the
 * page says so, with Try again, and a teammate's edits aren't drawn on an empty canvas.
 */
export function holdRoom(slate) {
  const engine = slate?.v2 ?? slate
  if (typeof engine?.holdUntilLoaded !== 'function') return () => {}
  let loaded
  // `opening` waits however long the load takes; an engine without it gives up after 5 s of holdUntilLoaded
  engine.opening = engine.holdUntilLoaded(new Promise((resolve) => { loaded = resolve }))
  return () => { engine.opening = null; loaded() }
}

/**
 * From here on a move or a turn the live room tells of is drawn at once, until the page has checked its room (roomCheck.mjs calls
 * `slate.roomDrawnAtOnce`). The engine glides them over 0.4 s, and the places on the way are in the note meanwhile: read then,
 * a note stood where nobody ever put it, so the page could not tell that the room's place is older than the stored one.
 * Call it before the room is let in.
 */
export function drawRoomAtOnce(slate) {
  const { invoker, nodes } = slate?.v2 ?? slate ?? {}
  const { onNodesMove, onNodeRotated } = invoker ?? {}
  if (!onNodesMove || !onNodeRotated) return
  invoker.onNodesMove = pkg => onNodesMove.call(invoker, { ...pkg, data: { ...pkg.data, dur: 0 } })
  invoker.onNodeRotated = (pkg) => {
    const node = nodes.one(pkg.data.id)
    // (the engine names the time of a turn itself: this note turns without one)
    if (node) node.setRotation = angle => Object.getPrototypeOf(node).setRotation.call(node, angle)
    try { return onNodeRotated.call(invoker, pkg) } finally { if (node) delete node.setRotation }
  }
  slate.roomDrawnAtOnce = () => { delete invoker.onNodesMove; delete invoker.onNodeRotated; delete slate.roomDrawnAtOnce } // eslint-disable-line no-param-reassign
}

/**
 * A version is the whole slate as it was, but never which slate it is, who sees it or who may copy it (protectedOptions):
 * those names are left out, so each page that draws the version keeps its own of each, as the server does. The open slate's
 * marker stays too, and so do the maker's words (makers-words.mjs): the whole version is sent to the room, for everyone in
 * it, and an older one may hold them.
 */
export function versionOnto(slate, json) {
  const version = JSON.parse(json)
  const options = Object.fromEntries(Object.entries(version.options ?? {}).filter(([key]) => !protectedOptions.has(key) && !MAKERS_WORDS.includes(key) && key !== 'collabBaseline'))
  return { ...version, options: { ...options, id: slate.options?.id }, shareId: slate.shareId }
}

/**
 * Loads `slateJson` onto `slate` in pieces, giving the page the thread back between them (`pause`, e.g. scheduler.yield)
 * once `budget` ms have run. Resolves once the last piece is in and the load is settled.
 * @param {{ loadJSON: Function, v2?: object, settleLoad?: Function, holdUntilLoaded?: Function }} slate the app's canvas:
 *   the engine's v1 facade (`new Slatebox.slate().init()`, its v2 slate at `.v2`), or a v2 slate itself
 * @param {object} slateJson
 * @param {{ pause?: () => Promise<unknown>, now?: () => number, budget?: number, size?: number, lineSize?: number, maxLines?: number, fit?: boolean }} options
 *   `fit: false` leaves the camera where the host put it (a workshop board on a phone, framed before the load:
 *   createSlate.js phoneBoardCamera), instead of fitting it to the notes once they are in.
 */
export async function loadSlateInSlices(slate, slateJson, { pause = null, now = () => Date.now(), budget = LOAD_SLICE.ms, size = LOAD_SLICE.notes, lineSize = LOAD_SLICE.lines, maxLines = LOAD_SLICE.maxLines, fit = true } = {}) {
  const pieces = loadPieces(slateJson, size, lineSize, maxLines)
  const engine = slate?.v2 ?? slate
  if (fit) frameBeforeLoad(engine, slateJson)
  if (pieces.length === 1 || typeof engine?.settleLoad !== 'function' || typeof engine?.loadJSON !== 'function' || typeof pause !== 'function') {
    if (!fit && typeof engine?.loadJSON === 'function') {
      // (json, preserve: replace what was on the canvas, skipZoom), then what the facade's own loadJSON does after it
      await engine.loadJSON(JSON.stringify(slateJson), false, true)
      mirrorLoadedOptions(slate, engine)
      return 1
    }
    await slate.loadJSON(JSON.stringify(slateJson))
    return 1
  }
  const run = async () => {
    let since = now()
    for (const [i, piece] of pieces.entries()) {
      if (i > 0 && now() - since >= budget) {
        await pause()
        since = now()
      }
      const last = i === pieces.length - 1
      // (json, preserve: merge after the first, skipZoom: all but the last, useMainCanvas, the piece)
      await engine.loadJSON(JSON.stringify(piece.json), i > 0, !last || !fit, undefined, { partial: true, linesOnly: piece.linesOnly })
    }
    engine.settleLoad()
  }
  // held before the first piece starts, so no package from the room lands between two pieces
  let start
  const whole = new Promise((resolve) => { start = resolve }).then(run)
  const held = typeof engine.holdUntilLoaded === 'function' ? engine.holdUntilLoaded(whole) : whole
  start()
  await held
  mirrorLoadedOptions(slate, engine)
  return pieces.length
}
