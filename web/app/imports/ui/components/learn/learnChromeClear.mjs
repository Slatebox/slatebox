// Notes that come and go over a course (the certificate toast, "This course was updated… Your place came along.") sit
// above the player's own chrome, never over it, at any width (TEST v2.10.11 after-checks: at 390 both covered Back and
// Next). The chrome is the presenter's learn controls (Back, the stop counter, Next), the gate's words over them and
// the Back-to-the-stop pill (livePresenter.mjs). Off a course player (no chrome on screen) a note keeps its own place.
import { useLayoutEffect, useState } from 'react'
import { rectOfNote } from '../../common/viewCull.mjs'

/** The player's chrome a note must clear (livePresenter.mjs CHROME). */
export const LEARN_CHROME = '[data-learn-controls],[data-learn-gate],[data-learn-resume]'
const GAP = 8

/**
 * How far up from the window's foot a note's bottom edge goes to clear every piece of learn chrome on screen (the
 * highest one's top, and a gap), in px; null when none is shown.
 */
export function clearOfLearnChrome(doc = document, win = window) {
  let top = Infinity
  for (const el of doc.querySelectorAll(LEARN_CHROME)) {
    if (el.hidden || el.closest('[hidden]')) continue
    const box = el.getBoundingClientRect()
    if (!box.width || !box.height || box.bottom <= 0 || box.top >= win.innerHeight) continue
    top = Math.min(top, box.top)
  }
  return Number.isFinite(top) ? Math.max(0, Math.ceil(win.innerHeight - top + GAP)) : null
}

/**
 * clearOfLearnChrome, kept current while a note is open: as the chrome comes in (the player mounts after the course
 * opens), as the gate's words show, change or go, and as the window turns or resizes. A frame at most per change.
 */
export function useClearOfLearnChrome(open = true) {
  const [bottom, setBottom] = useState(null)
  useLayoutEffect(() => {
    if (!open || typeof window === 'undefined') return undefined
    let frame = 0
    const measure = () => { frame = 0; setBottom(clearOfLearnChrome(document, window)) }
    const soon = () => { if (!frame) frame = window.requestAnimationFrame(measure) }
    measure()
    const watch = new MutationObserver(soon)
    watch.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'] })
    window.addEventListener('resize', soon)
    return () => { watch.disconnect(); window.removeEventListener('resize', soon); if (frame) window.cancelAnimationFrame(frame) }
  }, [open])
  return open ? bottom : null
}

/** A Snackbar's style to sit clear of the chrome (its own place when there is none). */
export const clearStyle = (bottom) => (bottom === null ? undefined : { bottom })

/** Whether note `id` (a stop's question) reaches up under the strip, whose lower edge is at `foot` (px from the top). */
export function underStrip(host, id, foot) {
  const at = id && host ? rectOfNote(host.querySelector(`g[data-node-id="${String(id).replace(/["\\]/g, '')}"]`)) : null
  return Boolean(at && at.bottom > at.top && at.bottom > 0 && at.top < foot - 1)
}
