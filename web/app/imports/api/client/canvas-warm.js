// The canvas, fetched before it is asked for, from a page that is about to open a slate (canvas cold load, 2026-12-13).
// The library's Open a copy makes the copy (library.fork, a round trip) and then opens it at /canvas/<id>: the canvas
// chunk and its toolbar (about 1.3 MB) used to be asked for only then. Now they are fetched while the copy is being made,
// and from the moment a finger or a pointer comes to rest on the button, so the slate opens as soon as its copy exists.
// Fetched and installed without running (Meteor's module.prefetch, first-load.mjs prefetchSlateChunks): a library page
// that never opens a slate spends nothing on its main thread, and nothing is fetched until someone reaches for the button.
// /new and /canvas/<id> fetch the same chunks at start (client/canvas-prefetch.js).
import { prefetchSlateChunks } from './first-load.mjs'
import { rememberFetches } from './sliced-import-meteor'

// Never called: each literal import() tells the bundler this file may load that chunk, so module.prefetch below walks
// the chunk's whole tree (client/canvas-prefetch.js says why). One entry per chunk, by the id prefetch is given.
export const CANVAS_WARM_IMPORTS = {
  '../../ui/pages/Canvas': () => import('../../ui/pages/Canvas'),
  '../../ui/components/CanvasToolbar': () => import('../../ui/components/CanvasToolbar'),
}

let warming = null
/** Fetches the canvas and its toolbar once (later calls answer the same promise); never throws. */
export function warmCanvas() {
  if (!warming) {
    // what arrives is remembered, so the canvas still runs in slices when it opens (sliced-import-meteor.js)
    rememberFetches()
    warming = prefetchSlateChunks(module, Object.keys(CANVAS_WARM_IMPORTS)).catch(() => 0)
  }
  return warming
}

/** Props for a button that opens a slate: the canvas is fetched as a pointer or a finger reaches it, or it takes focus. */
export const warmCanvasProps = Object.freeze({ onPointerEnter: warmCanvas, onPointerDown: warmCanvas, onFocus: warmCanvas })
