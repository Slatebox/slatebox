// A phone's sheet over a page of a design, or over something on one: the page is shown whole above the sheet (with only a
// pan, half of it went out at the top: a Look was picked for an invitation nobody could see), words and pictures just
// above it, above the keyboard too; and when the sheet closes the view is the one it was, unless somebody has moved it.
import React from 'react'
import { inClear, showAbove, showPage, viewOf } from '../../common/showPage.mjs'
import { sameView } from '../../../api/common/fit-clear.mjs'
import { pageMostSeen } from '../../../api/common/design/bar-place.mjs'

// (a canvas that grows or shrinks keeps its zoom and its middle, so those are what is compared)
const middle = (v) => v && { x: v.x + v.width / 2, y: v.y + v.height / 2, width: v.width, height: 0 }
const untouched = (v2, shown) => sameView(middle(shown), middle(viewOf(v2)), 1)
const back = (v2, from, shown) => { if (from && shown && !sameView(from, shown) && untouched(v2, shown)) v2.fitToWidth?.(from, 0, Infinity) }

/** v2: the engine; sheet: the open sheet's name, or null; note: what it is about, or null where this is not about a design. */
export default function useSheetView(v2, sheet, note) {
  const about = React.useRef(note)
  about.current = note
  React.useEffect(() => {
    if (!sheet || !about.current || !v2) return undefined
    const from = viewOf(v2)
    let shown = null, frame = 0
    const show = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const at = document.querySelector('.sb-sheet')?.getBoundingClientRect()
        if (!at || !about.current || (shown && !untouched(v2, shown))) return
        showAbove(v2, about.current.options, at.top)
        shown = viewOf(v2)
      })
    }
    show()
    const keys = window.visualViewport // the keyboard lifts the sheet
    keys?.addEventListener?.('resize', show)
    // and it grows when what it says is in (what was checked before a download); the canvas grows too, by the strip of a notice that
    // waits for the sheet
    const grows = typeof ResizeObserver === 'function' ? new ResizeObserver(show) : null
    const el = document.querySelector('.sb-sheet')
    if (el) grows?.observe(el)
    if (v2.element) grows?.observe(v2.element)
    return () => {
      cancelAnimationFrame(frame)
      keys?.removeEventListener?.('resize', show)
      grows?.disconnect()
      back(v2, from, shown)
    }
  }, [v2, sheet])
}

/**
 * Ask Slatebox opened on a phone, in the lower half: the page that was looked at is shown whole in what is left of the canvas, so a
 * change that is asked for is seen. (With something selected, the conversation itself shows what it is about.) Closed: the view as it was.
 */
export function useTalkView(v2, talking) {
  React.useEffect(() => {
    const from = talking && v2 ? viewOf(v2) : null
    if (!from) return undefined
    const page = pageMostSeen((v2.getAllNodes?.() ?? []).map((node) => node.options), from)
    if (!page || v2.getSelectedNodes?.()?.length) return undefined
    const box = { x: page.x ?? page.xPos, y: page.y ?? page.yPos, width: page.width, height: page.height }
    let shown = null, tries = 0
    // the canvas gives up its lower half a moment after the conversation is there
    const timer = setInterval(() => {
      tries += 1
      if (!inClear(v2, box) && (!shown || untouched(v2, shown))) { showPage(v2, box); shown = viewOf(v2) }
      if (tries > 8) clearInterval(timer)
    }, 120)
    return () => { clearInterval(timer); setTimeout(() => back(v2, from, shown), 160) }
  }, [v2, talking])
}
