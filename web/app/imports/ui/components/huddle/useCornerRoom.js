// The room the slate's call has in the canvas's corner. It follows the window and the page's own measures (the root's style).
import { useLayoutEffect, useState } from 'react'
import { OVER } from '../../../api/client/canvas-reserve.mjs'
import { smallCanvas } from '../../../api/common/call-corner.mjs'
import { dockRightRoom } from '../../../api/common/corner-dock.mjs'

const NARROW = 600
const seen = (selector) => { const one = document.querySelector(selector); return one?.getClientRects().length ? one.getBoundingClientRect() : null }

/**
 * node: the call's section. → { width: from the corner's left to the canvas's right (Ask Slatebox beside it), clear of a
 * phone's zoom column; canvas: the canvas's height; small: it is a small one (smallCanvas), where the call is slim; column:
 * Undo and zoom are columns at its sides, with this much `between` them; pill: who's here stands at the foot there } (px; null: not
 * measured yet)
 */
export default function useCornerRoom(node) {
  const [room, setRoom] = useState({ width: null, canvas: null, small: false, column: false, between: null, pill: false })
  useLayoutEffect(() => {
    if (!node || typeof document === 'undefined') return undefined
    const root = document.documentElement
    const measure = () => {
      const css = getComputedStyle(root)
      const px = (name) => parseFloat(css.getPropertyValue(name)) || 0
      const zoom = seen(OVER.zoom)
      const canvasRight = px('--sb-canvas-right')
      const right = dockRightRoom({ innerWidth: window.innerWidth, canvasRight, zoom, dockBottom: node.getBoundingClientRect().bottom })
      const height = document.getElementById('slateCanvas')?.getBoundingClientRect().height
      const canvas = height ? Math.round(height) : null
      setRoom((was) => {
        const small = smallCanvas(canvas, was.small)
        const column = small && window.innerWidth < NARROW
        const next = {
          // (a slim call on a phone stands elsewhere: the room of the whole one is not asked there)
          width: column ? was.width : Math.max(0, Math.round(window.innerWidth - 16 - right)), canvas, small, column,
          between: column ? Math.round((zoom?.left ?? window.innerWidth - canvasRight) - 8 - (Math.max(px('--sb-undo-redo-end') || 4, px('--sb-made-with-end')) + 8)) : null,
          pill: column && Boolean(seen(OVER.people)),
        }
        return Object.keys(next).every((key) => next[key] === was[key]) ? was : next
      })
    }
    // what it measures against (the zoom control, the canvas) can settle a moment after the window or the page has
    let later = null
    const again = () => { measure(); clearTimeout(later); later = setTimeout(measure, 350) }
    measure()
    const watch = typeof MutationObserver === 'function' ? new MutationObserver(again) : null
    watch?.observe(root, { attributes: true, attributeFilter: ['style'] })
    window.addEventListener('resize', again)
    // The zoom control is drawn by the engine after the board loads.
    const drawn = setTimeout(measure, 1500)
    return () => { watch?.disconnect(); window.removeEventListener('resize', again); clearTimeout(later); clearTimeout(drawn) }
  }, [node])
  return room
}
