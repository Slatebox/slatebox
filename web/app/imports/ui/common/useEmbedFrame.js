import { useLayoutEffect, useRef } from 'react'
import { grownSheet } from '../../api/common/embed-frame.mjs'
import { contentAt, frameOf, laySheet, sheetFor, showEmbed } from '../../api/client/embed-sheet.mjs'

/** Boards lay their columns out again after the frame changed its size: this long, what they draw is fitted, not only given room. */
const SETTLE_MS = 1500

/**
 * An embed's view from when it is drawn (embed-sheet.mjs put it in place before): fitted while its boards come (`ready`:
 * they stand, and are shown) and when the frame changes its size, unless the person has moved it. Nobody else's edit
 * moves it. A mouse can drag what the frame scrolls. `engine` null: not an embed, or not drawn yet.
 */
export default function useEmbedFrame(engine, ready) {
  const settled = useRef(null)
  useLayoutEffect(() => {
    const element = engine?.element
    if (!element || !engine.embedPlaced) return undefined
    let sheet = null, size = null, set = { left: 0, top: 0 }, theirs = false, until = Infinity, timer = null, from = null, dragged = false
    const lay = (next, left = 0, top = 0) => {
      sheet = next
      size = frameOf(engine)
      laySheet(engine, next, left, top)
      set = { left: element.scrollLeft, top: element.scrollTop }
    }
    const fit = () => { const next = sheetFor(engine); if (next) lay(next) }
    /** Room for what is drawn now, and for the frame as it is; what the person looks at stays where it is. */
    const grow = () => {
      if (!sheet) { fit(); return }
      const at = frameOf(engine), box = contentAt(engine, sheet.zoom)
      if (!box || !(at.w > 0 && at.h > 0)) return
      const next = grownSheet(sheet, box, at), { zoom } = sheet
      if (next === sheet && at.w === size.w && at.h === size.h) return
      lay(next, element.scrollLeft + (sheet.x - next.x) * zoom + (size.w - at.w) / 2, element.scrollTop + (sheet.y - next.y) * zoom + (size.h - at.h) / 2)
    }
    const follow = () => (theirs || Date.now() > until ? grow() : fit())
    engine.disablePanZoom?.()
    fit()
    settled.current = () => { follow(); until = Date.now() + SETTLE_MS }
    const drawn = new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(follow, 60) })
    drawn.observe(element, { subtree: true, childList: true, attributes: true, attributeFilter: ['transform'] })
    const sized = new ResizeObserver(() => {
      const at = frameOf(engine)
      if (size && at.w === size.w && at.h === size.h) return
      until = Math.max(until, Date.now() + SETTLE_MS)
      follow()
    })
    sized.observe(element)
    const scrolled = () => { if (Math.abs(element.scrollLeft - set.left) > 1 || Math.abs(element.scrollTop - set.top) > 1) theirs = true }
    const down = (e) => {
      dragged = false
      if (e.pointerType === 'mouse' && e.button === 0 && sheet && (sheet.w > size.w || sheet.h > size.h)) from = { x: e.clientX, y: e.clientY, left: element.scrollLeft, top: element.scrollTop }
    }
    const move = (e) => {
      if (!from || (!dragged && Math.hypot(e.clientX - from.x, e.clientY - from.y) < 5)) return
      dragged = true
      element.scrollLeft = from.left + from.x - e.clientX
      element.scrollTop = from.top + from.y - e.clientY
    }
    const up = () => { from = null }
    // the click that ends a drag opens no link
    const click = (e) => { if (dragged) { dragged = false; e.preventDefault(); e.stopPropagation() } }
    element.addEventListener('scroll', scrolled, { passive: true })
    element.addEventListener('pointerdown', down, true)
    element.addEventListener('click', click, true)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => {
      settled.current = null
      clearTimeout(timer)
      drawn.disconnect()
      sized.disconnect()
      element.removeEventListener('scroll', scrolled)
      element.removeEventListener('pointerdown', down, true)
      element.removeEventListener('click', click, true)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
  }, [engine])
  useLayoutEffect(() => {
    if (!engine || !ready) return
    settled.current?.()
    showEmbed(engine)
  }, [engine, ready])
}
