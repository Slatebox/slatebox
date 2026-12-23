import { componentSlate, createStillRenderer, holdsBoards, KIT_KINDS } from 'slateboxjs/boards/still'
import { ensureBoardChromeStyles } from './boardChromeStyles'
import { browserPause } from '../../../api/client/boot-slices.mjs'

/*
 * One renderer for a board, wherever it shows (owner, 2026-11-23: "the preview should match the final view"):
 * the live canvas, a draft (a library preview, dashed and see-through) and a still picture (a slate's card in
 * My slates and Team slates, the full-size preview a card opens, the library gallery, the marketing site) all
 * draw it with the engine's attachWorkshop and the board's own kit. The renderer lives in the engine
 * (slateboxjs/boards/still), so the app and slatebox.com draw a board the same way; the kits and the rulebook
 * are its chunks, fetched on first need, so a first visit's bundle does not grow. The app adds only its own
 * chrome styles (its type, the zoom control's room) before a board is drawn.
 */

// The renderer imports nothing itself: the app hands it each engine module as a loader, so the kits, the rulebook and
// the canvas stay chunks of their own, fetched the first time a board needs them, and the app keeps one copy of the
// model and of the rule registry.
// Each chunk is run in a task of its own, apart from the drawing that needs it: the canvas (slateboxjs) alone is about
// 0.1 s of a phone's main thread, and /library's first picture ran it and drew the picture in one long task
// (public pages TBT 3, 2026-12-12).
const pause = typeof window !== 'undefined' ? browserPause(window) : null
const apart = (load) => () => load().then((module) => (pause ? pause().then(() => module) : module))
const renderer = createStillRenderer({
  model: apart(() => import('slateboxjs/workshops/model')),
  boards: apart(() => import('slateboxjs/boards')),
  nest: apart(() => import('slateboxjs/boards/nest')),
  grid: apart(() => import('slateboxjs/boards/grid')),
  axis: apart(() => import('slateboxjs/boards/axis')),
  behaviour: apart(() => import('slateboxjs/workshops/behaviour')),
  Slate: apart(() => Promise.all([import('slateboxjs'), import('../../../api/client/stickyShape')]).then(([module]) => module.Slate)),
})
export const { loadBoardKit } = renderer

export { componentSlate, holdsBoards, KIT_KINDS }

/** Draw a board with the one renderer ('still' or 'draft'), in the app's chrome styles. */
export function drawBoard(engine, workshop, options) {
  ensureBoardChromeStyles()
  return renderer.drawBoard(engine, workshop, options)
}

/** Draw every board a saved slate holds onto a still canvas (a slate's card), in the app's chrome styles. */
export function drawSlateBoards(engine, slate, options) {
  ensureBoardChromeStyles()
  return renderer.drawSlateBoards(engine, slate, options)
}

/** A read-only picture of a slate (or of a component: componentSlate(workshop)) in `host`, fitted to it. */
export async function drawStill(host, slate, options) {
  ensureBoardChromeStyles()
  return renderer.renderStill(host, slate, options)
}
