// Keeps what a board writes on its slate readable on the canvas (boardGround.mjs), for as long as the canvas is shown: again
// whenever its background changes or a board is drawn anew. What works the colors out is asked for only once a slate has a
// background of its own: most have none.
import { followsTheme, shownStyle } from './canvasTheme.mjs'

// boardGround.mjs, once a slate has needed it
let made = null

/** `getContainerStyle`: the slate's background now. `load`: what brings boardGround.mjs. Returns what ends it. */
export function boardWordsOn(el, getContainerStyle, load = () => import('./boardGround.mjs')) {
  if (!el) return () => {}
  const view = el.ownerDocument.defaultView
  let frame = 0, ended = false, asked = false
  const now = () => {
    frame = 0
    const style = shownStyle(el, getContainerStyle)
    if (made) made.inkBoardWords(el, made.groundOf(style))
    else if (!asked && !followsTheme(style)) {
      asked = true
      // (offline: asked for again with the next change)
      load().then((module) => { made = module; if (!ended) now() }, () => { asked = false })
    }
  }
  // (the words' own style is what this sets: only the canvas's, its background, and boards drawn mean a new pass)
  const observer = new view.MutationObserver((records) => {
    if (frame || !records.some((record) => record.type === 'childList' || record.target === el || record.attributeName !== 'style')) return
    // (a board drawn anew has its own colors again: set at once, or they show for a frame; and once more for what else this frame draws)
    if (made) now()
    frame = view.requestAnimationFrame(now)
  })
  observer.observe(el, { subtree: true, childList: true, attributes: true, attributeFilter: ['style', 'data-board-ground'] })
  now()
  return () => { ended = true; observer.disconnect(); if (frame) view.cancelAnimationFrame(frame); made?.inkBoardWords(el, null) }
}

/** An export that copies the live canvas, with the words in colors for what the copy shows (boardGround.mjs inkedForExport). */
export const inkedForExport = (fn, engine, shown) => (made ? made.inkedForExport(fn, engine, shown) : fn())
