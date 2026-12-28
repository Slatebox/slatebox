// The minimap is for finding the way around what is off screen. While everything on a plain slate
// is on screen (a new slate, one note, a board that fits) it has nothing to add, so the canvas is
// marked data-whole-in-view and the minimap is hidden (main.css), as a workshop slate already does
// (useWorkshopOnCanvas.js). Checked when the view moves (the canvas's viewBox) and when notes come,
// go or move (the drawing changes).
import { useEffect } from 'react'
import { OVER } from '../../api/client/canvas-reserve.mjs'

/** Whether every note of the engine `v2` lies inside what the canvas shows. An empty slate is all in view. */
export function wholeInView(v2) {
  const seen = v2?.canvas?.viewbox?.()
  if (!seen) return false
  return (v2.getAllNodes?.() ?? []).every(({ options: note }) => {
    const x = note?.x
    const y = note?.y
    if (![x, y].every(Number.isFinite)) return true
    return x >= seen.x - 1 && y >= seen.y - 1 && x + (note.width ?? 0) <= seen.x + seen.width + 1 && y + (note.height ?? 0) <= seen.y + seen.height + 1
  })
}

/**
 * With designs on, the small map also makes way for a page: a design is looked at whole, and the map lay over the headline of the
 * second one (1440, 2026-12-24). So do Undo and Redo on a phone while Ask Slatebox is open (undo): a page fills the strip over it,
 * and each change says Undo in the conversation. Marked data-map-over-page and data-undo-over-page (main.css keeps their place, so
 * where they would be can still be read).
 */
export function overPage(v2, element, pages, what = OVER.map) {
  const map = element.querySelector(what)?.getBoundingClientRect()
  return Boolean(map?.width) && pages(v2).some((page) => page.left < map.right && page.right > map.left && page.top < map.bottom && page.bottom > map.top)
}
export function useMapOffDesigns(v2, element, pages, undo = false) {
  useEffect(() => {
    const svg = v2?.canvas?.node
    if (!pages || !v2 || !element || !svg || typeof MutationObserver !== 'function') return undefined
    let frame = 0
    const mark = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => {
      element.toggleAttribute('data-map-over-page', overPage(v2, element, pages))
      element.toggleAttribute('data-undo-over-page', undo && overPage(v2, element, pages, OVER.undo))
    }) }
    const seen = [new MutationObserver(mark), new MutationObserver(mark)]
    seen[0].observe(svg, { attributes: true, attributeFilter: ['viewBox'] })
    seen[1].observe(svg, { childList: true, subtree: true, attributes: true, attributeFilter: ['transform'] })
    window.addEventListener('resize', mark)
    mark()
    return () => {
      cancelAnimationFrame(frame)
      for (const one of seen) one.disconnect()
      window.removeEventListener('resize', mark)
      element.removeAttribute('data-map-over-page')
      element.removeAttribute('data-undo-over-page')
    }
  }, [v2, element, Boolean(pages), undo]) // eslint-disable-line react-hooks/exhaustive-deps
}

export default function useMinimapWhenNeeded(v2, element, enabled) {
  useEffect(() => {
    const svg = v2?.canvas?.node
    if (!enabled || !v2 || !element || !svg || typeof MutationObserver !== 'function') return undefined
    let frame = 0
    const mark = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => element.toggleAttribute('data-whole-in-view', wholeInView(v2))) }
    const viewed = new MutationObserver(mark)
    viewed.observe(svg, { attributes: true, attributeFilter: ['viewBox'] })
    // A note added, removed or dragged changes the drawing under the canvas.
    const drawn = new MutationObserver(mark)
    drawn.observe(svg, { childList: true, subtree: true, attributes: true, attributeFilter: ['transform'] })
    window.addEventListener('resize', mark)
    mark()
    return () => {
      cancelAnimationFrame(frame)
      viewed.disconnect()
      drawn.disconnect()
      window.removeEventListener('resize', mark)
      element.removeAttribute('data-whole-in-view')
    }
  }, [v2, element, enabled])
}
