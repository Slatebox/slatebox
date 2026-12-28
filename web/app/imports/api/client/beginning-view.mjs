// The view of a slate that opened at its beginning (common/first-view.mjs), for as long as nobody has moved it. The
// engine keeps the middle of the view when the canvas changes size, and the middle of a beginning is often empty: a phone
// turned on its side showed no note at all, and the cookie notice pushed the first row under the header (2026-12-28). So
// the beginning, or the whole slate once asked for, is framed again for the new size. A view the person moved is theirs.
// createSlate.js makes it; SeeWholeSlate.jsx uses it. scripts/first-view.test.mjs
import { firstView } from '../common/first-view.mjs'
import { viewOf } from '../../ui/common/showPage.mjs'

/**
 * engine: slate.v2; stored: the slate as loaded; last: the view this person left there, or null.
 * → { show (what it opens on), start, whole, resized, seen }
 */
export function beginningView(engine, stored, last = null) {
  const canvas = () => ({ width: engine.element.clientWidth, height: engine.element.clientHeight })
  let framed = null // { by: what framed the view, x, y: its middle, scale } while it is to be kept framed
  const look = () => { const v = viewOf(engine); return v && { x: v.x + v.width / 2, y: v.y + v.height / 2, scale: engine.element.clientWidth / v.width } }
  const frame = (by) => { by(); framed = { by, ...look() } }
  // a view somebody asked for: a panel that shows up later does not fit everything over it (useFitClear.js)
  const at = (box, most) => { engine.fitToWidth(box, 0, most); engine.pageView = viewOf(engine) } // eslint-disable-line no-param-reassign
  // (null on a canvas that now shows it whole and readable)
  const toStart = () => { const box = firstView(stored, canvas()); if (box) at(box, 1); else engine.fitToContent() }
  const toWhole = () => engine.fitToContent()
  const start = () => frame(toStart)
  return {
    show: last ? () => { at(last, 8); framed = null } : start,
    start,
    whole: () => frame(toWhole),
    /** The canvas has another size, and the engine has taken it (the same middle, as large as before). → whether it was framed again */
    resized() {
      const now = framed && look()
      if (!now || Math.abs(now.scale / framed.scale - 1) > 0.01 || Math.hypot(now.x - framed.x, now.y - framed.y) * now.scale > 3) return false
      frame(framed.by)
      return true
    },
    seen: Boolean(last?.seen),
  }
}
