// The camera's fit keeps the diagram clear of what is docked over the canvas (fit-clear.mjs): every fit
// (the slate opening, the zoom bar's Fit, an import) goes through the engine's fitToContent, which this
// follows with clearView. A panel showing up later (the recipe chips answer after the slate is drawn)
// fits again only while nobody has moved the view since the last fit, and never over a page being shown (showPage.mjs).
// On a small canvas (a phone, upright or on its side) the canvas's own tools cover a good part of it: when somebody presses Fit
// to screen, the notes keep clear of them too. No other fit does. The view a slate opens at keeps its size and place, looked at or
// edited: words there are only just large enough to read, and a last row under a tool is reached by a drag.
import { useEffect } from 'react'
import { canvasReserve, OVER } from '/imports/api/client/canvas-reserve.mjs'
import { openMenus, typing } from '/imports/api/client/canvasKeys.js'
import { handsBusy } from '/imports/api/client/hands.mjs'
import { clearView, contentOf, sameView } from '/imports/api/common/fit-clear.mjs'
import { isPhoneView } from '/imports/api/common/workshop-phone-view.mjs'
import { smallCanvas } from '/imports/api/common/call-corner.mjs'

const viewOf = (v2) => {
  const vb = v2?.canvas?.viewbox?.()
  return vb && [vb.x, vb.y, vb.width, vb.height].every(Number.isFinite) ? { x: vb.x, y: vb.y, width: vb.width, height: vb.height } : null
}

/** Fit `v2`'s view clear of the docked panels, if they cover part of its notes now; `tools`: and of the canvas's tools, where it is small.
 * quiet: false when nobody asked for a fit: what comes and goes by itself (the bar for an agent's changes) moves nothing. */
export function fitClear(v2, canvas, tools = false, { quiet = true } = {}) {
  const view = viewOf(v2)
  const box = canvas?.getBoundingClientRect?.()
  // A workshop board's chrome is part of what its fit shows: those slates keep the engine's fit.
  if (!view || !box || !(box.width > 0) || (v2.boardChromes?.size ?? 0) > 0) return view
  const small = isPhoneView(box.width) || smallCanvas(box.height)
  const reserved = (tools && small ? canvasReserve.taken({ quiet }) : canvasReserve.boxes({ quiet })).map((r) => ({ x: r.left - box.left, y: r.top - box.top, width: r.width, height: r.height }))
  const next = clearView({ content: contentOf(v2.nodes?.allNodes), view, size: { w: box.width, h: box.height }, reserved })
  if (!next) return view
  v2.canvas.viewbox(next.x, next.y, next.width, next.height)
  v2.frameViewChanged?.()
  return viewOf(v2)
}

/** Whether somebody is in the middle of something here: typing, a note or a line in hand, a finger or the mouse down, a menu open, an agent's changes to decide on. */
const atWork = (v2, canvas) => handsBusy() || v2.getSelectedNodes?.().length > 0 || Boolean(v2.getSelectedLine?.())
  || (canvas.contains(document.activeElement) && document.activeElement.matches(typing)) || Boolean(document.querySelector(`${openMenus}, [data-keep-bar]`))
const LOOK_AGAIN_MS = 300

export default function useFitClear(v2, canvas) {
  useEffect(() => {
    if (!v2?.fitToContent || !canvas) return undefined
    // The view the slate opened at counts as a fit until someone moves it.
    let fitted = viewOf(v2)
    let asked = false, pressed = false
    const own = Object.prototype.hasOwnProperty.call(v2, 'fitToContent') ? v2.fitToContent : null
    const engineFit = v2.fitToContent
    function fitClearOfPanels(...args) {
      const out = engineFit.apply(this, args)
      asked = pressed
      fitted = fitClear(v2, canvas, asked)
      return out
    }
    v2.fitToContent = fitClearOfPanels
    // (the button's own handler runs between the two; what comes later is not the press any more)
    const press = (event) => { pressed = Boolean(event.target?.closest?.(OVER.zoom)) }
    const after = () => { pressed = false }
    canvas.addEventListener('click', press, true)
    window.addEventListener('click', after)
    const still = () => { const now = viewOf(v2); return sameView(now, fitted) && !sameView(now, v2.pageView) }
    let frame = 0, later = 0
    // What docks at the edge moves a view nobody has moved, and never under somebody's hands: it waits, and fits once after.
    const settle = () => {
      clearTimeout(later)
      if (!still()) return
      if (atWork(v2, canvas)) later = setTimeout(settle, LOOK_AGAIN_MS)
      else fitted = fitClear(v2, canvas, asked, { quiet: false })
    }
    const off = canvasReserve.subscribe(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(settle)
    })
    if (canvasReserve.boxes({ quiet: false }).length) settle()
    return () => {
      off()
      canvas.removeEventListener('click', press, true)
      window.removeEventListener('click', after)
      cancelAnimationFrame(frame)
      clearTimeout(later)
      if (v2.fitToContent === fitClearOfPanels) {
        if (own) v2.fitToContent = own
        else delete v2.fitToContent
      }
    }
  }, [v2, canvas])
}
