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

/**
 * Notes made per piece, notes whose lines are drawn per piece, and how long a slice runs before the page gets the
 * thread back (ms). Pieces run back to back until a slice has run its time, so a small piece costs nothing; a note with
 * long words took 30 ms and one note's lines up to 35 ms at 4x (a 27-note slate, 2026-12-13), so pieces stay small.
 */
export const LOAD_SLICE = Object.freeze({ notes: 2, lines: 1, ms: 40 })

/**
 * The pieces of one load: `{ json, linesOnly }` each. Every note is made before any line: the first pieces carry the
 * notes without their lines, the last ones the notes that have lines, again, with them (a lines-only piece leaves a note
 * already made as it is), so a line between two pieces always finds both ends. One piece when the slate is small.
 * @param {object} slateJson the slate as stored (options, nodes, and anything else a load reads)
 */
export function loadPieces(slateJson, size = LOAD_SLICE.notes, lineSize = LOAD_SLICE.lines) {
  const { nodes: list, ...rest } = slateJson ?? {}
  const nodes = Array.isArray(list) ? list : []
  if (!(size > 0) || nodes.length <= size) return [{ json: { ...rest, nodes }, linesOnly: false }]
  const { options: _options, ...noOptions } = rest
  const lines = (node) => node?.relationships?.associations?.length > 0
  const cut = (all, n) => Array.from({ length: Math.ceil(all.length / n) }, (_, i) => all.slice(i * n, (i + 1) * n))
  const bare = nodes.map((node) => (lines(node) ? { ...node, relationships: { ...node.relationships, associations: [] } } : node))
  const notes = cut(bare, size).map((slice, i) => ({ json: { ...(i === 0 ? rest : noOptions), nodes: slice }, linesOnly: false }))
  const each = lineSize > 0 ? lineSize : size
  return [...notes, ...cut(nodes.filter(lines), each).map((slice) => ({ json: { ...noOptions, nodes: slice }, linesOnly: true }))]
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
 * Loads `slateJson` onto `slate` in pieces, giving the page the thread back between them (`pause`, e.g. scheduler.yield)
 * once `budget` ms have run. Resolves once the last piece is in and the load is settled.
 * @param {{ loadJSON: Function, v2?: object, settleLoad?: Function, holdUntilLoaded?: Function }} slate the app's canvas:
 *   the engine's v1 facade (`new Slatebox.slate().init()`, its v2 slate at `.v2`), or a v2 slate itself
 * @param {object} slateJson
 * @param {{ pause?: () => Promise<unknown>, now?: () => number, budget?: number, size?: number, lineSize?: number, fit?: boolean }} options
 *   `fit: false` leaves the camera where the host put it (a workshop board on a phone, framed before the load:
 *   createSlate.js phoneBoardCamera), instead of fitting it to the notes once they are in.
 */
export async function loadSlateInSlices(slate, slateJson, { pause = null, now = () => Date.now(), budget = LOAD_SLICE.ms, size = LOAD_SLICE.notes, lineSize = LOAD_SLICE.lines, fit = true } = {}) {
  const pieces = loadPieces(slateJson, size, lineSize)
  const engine = slate?.v2 ?? slate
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
