// The camera's fit keeps the diagram clear of what is docked over the canvas (fit-clear.mjs): every fit
// (the slate opening, the zoom bar's Fit, an import) goes through the engine's fitToContent, which this
// follows with clearView. A panel showing up later (the recipe chips answer after the slate is drawn)
// fits again only while nobody has moved the view since the last fit, and never over a page being shown (showPage.mjs).
// On a small canvas (a phone, upright or on its side) the canvas's own tools cover a good part of it: a fit somebody asks for
// keeps clear of them too. The view a slate opens at stays as the server painted it.
import { useEffect } from 'react'
import { canvasReserve } from '/imports/api/client/canvas-reserve.mjs'
import { clearView, contentOf, sameView } from '/imports/api/common/fit-clear.mjs'
import { isPhoneView } from '/imports/api/common/workshop-phone-view.mjs'
import { smallCanvas } from '/imports/api/common/call-corner.mjs'

const viewOf = (v2) => {
  const vb = v2?.canvas?.viewbox?.()
  return vb && [vb.x, vb.y, vb.width, vb.height].every(Number.isFinite) ? { x: vb.x, y: vb.y, width: vb.width, height: vb.height } : null
}

/** Fit `v2`'s view clear of the docked panels, if they cover part of its notes now; `tools`: and of the canvas's tools, where it is small. */
export function fitClear(v2, canvas, tools = false) {
  const view = viewOf(v2)
  const box = canvas?.getBoundingClientRect?.()
  // A workshop board's chrome is part of what its fit shows: those slates keep the engine's fit.
  if (!view || !box || !(box.width > 0) || (v2.boardChromes?.size ?? 0) > 0) return view
  const small = isPhoneView(box.width) || smallCanvas(box.height)
  const reserved = (tools && small ? canvasReserve.taken() : canvasReserve.boxes()).map((r) => ({ x: r.left - box.left, y: r.top - box.top, width: r.width, height: r.height }))
  const next = clearView({ content: contentOf(v2.nodes?.allNodes), view, size: { w: box.width, h: box.height }, reserved })
  if (!next) return view
  v2.canvas.viewbox(next.x, next.y, next.width, next.height)
  v2.frameViewChanged?.()
  return viewOf(v2)
}

export default function useFitClear(v2, canvas) {
  useEffect(() => {
    if (!v2?.fitToContent || !canvas) return undefined
    // The view the slate opened at counts as a fit until someone moves it.
    let fitted = viewOf(v2)
    let asked = false
    const own = Object.prototype.hasOwnProperty.call(v2, 'fitToContent') ? v2.fitToContent : null
    const engineFit = v2.fitToContent
    function fitClearOfPanels(...args) {
      const out = engineFit.apply(this, args)
      asked = true
      fitted = fitClear(v2, canvas, asked)
      return out
    }
    v2.fitToContent = fitClearOfPanels
    const still = () => { const now = viewOf(v2); return sameView(now, fitted) && !sameView(now, v2.pageView) }
    let frame = 0
    const off = canvasReserve.subscribe(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => { if (still()) fitted = fitClear(v2, canvas, asked) })
    })
    if (canvasReserve.boxes().length && still()) fitted = fitClear(v2, canvas)
    return () => {
      off()
      cancelAnimationFrame(frame)
      if (v2.fitToContent === fitClearOfPanels) {
        if (own) v2.fitToContent = own
        else delete v2.fitToContent
      }
    }
  }, [v2, canvas])
}
