// The engine is told how much of the canvas's foot is taken now (canvas-reserve.mjs foot): Ask Slatebox's sheet, an open keyboard,
// a bar across it. A changed note's Keep and Discard then stand over the note where there is no room under it. One number, said
// again only when it changes; an engine that does not take it is left alone.
import { useEffect } from 'react'
import { canvasReserve } from '../../api/client/canvas-reserve.mjs'
import { DOCK_MOVE } from '../../api/common/corner-dock.mjs'

/** Keeps `v2` told for as long as `canvas` shows it. → stops. */
export function tellFoot(v2, canvas) {
  if (!v2?.setTakenBelow || !canvas) return () => {}
  let said = null, frame = 0
  const say = () => { frame = 0; const taken = canvasReserve.foot(canvas); if (taken !== said) { said = taken; v2.setTakenBelow(taken) } }
  const soon = () => { if (!frame) frame = requestAnimationFrame(say) }
  say()
  const off = canvasReserve.subscribe(soon), sizes = new ResizeObserver(soon), screen = window.visualViewport
  sizes.observe(canvas)
  // (the page says there how much of the window its panels take: Canvas.jsx)
  const panels = new MutationObserver(soon)
  panels.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] })
  window.addEventListener('resize', soon); window.addEventListener(DOCK_MOVE, soon)
  screen?.addEventListener('resize', soon); screen?.addEventListener('scroll', soon)
  return () => {
    off(); sizes.disconnect(); panels.disconnect(); cancelAnimationFrame(frame)
    window.removeEventListener('resize', soon); window.removeEventListener(DOCK_MOVE, soon)
    screen?.removeEventListener('resize', soon); screen?.removeEventListener('scroll', soon)
  }
}

export default function useFootTaken(v2, canvas) {
  useEffect(() => tellFoot(v2, canvas), [v2, canvas])
}
