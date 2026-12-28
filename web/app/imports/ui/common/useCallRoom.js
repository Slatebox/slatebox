// Where an empty slate's start card stands while the slate's call is on: its buttons are never under the call
// (startRoom, api/common/corner-dock.mjs). The call says when it grows, shrinks or moves (DOCK_MOVE).
import { useLayoutEffect, useState } from 'react'
import { over } from '../../api/client/canvas-reserve.mjs'
import { DOCK_MOVE, startRoom } from '../../api/common/corner-dock.mjs'

const CALL = over('callPeople', 'callHint', 'call')
const TOOLS = over('undo', 'who', 'zoom')
const boxes = (selector) => [...document.querySelectorAll(selector)].filter((one) => one.getClientRects().length).map((one) => one.getBoundingClientRect())

/** node: the box the card is centered in. foot: what it keeps clear at its foot without a call, in px. → startRoom's answer */
export default function useCallRoom(node, { foot = 16 } = {}) {
  const [room, setRoom] = useState(null)
  useLayoutEffect(() => {
    if (!node) return undefined
    const measure = () => {
      const next = startRoom({ box: node.getBoundingClientRect(), call: boxes(CALL), tools: boxes(TOOLS), foot })
      setRoom((was) => (JSON.stringify(was) === JSON.stringify(next) ? was : next))
    }
    // the tools around it (the zoom control, who's here) can settle a moment later
    let later = null
    const again = () => { measure(); clearTimeout(later); later = setTimeout(measure, 350) }
    again()
    const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(again) : null
    watch?.observe(node)
    window.addEventListener(DOCK_MOVE, again)
    window.addEventListener('resize', again)
    return () => { clearTimeout(later); watch?.disconnect(); window.removeEventListener(DOCK_MOVE, again); window.removeEventListener('resize', again) }
  }, [node, foot])
  return room
}
