// A panel docked over the canvas tells the camera's fit where it is (canvas-reserve.mjs) while it shows:
// put the returned ref on it (a callback ref, so a panel that shows later counts from then).
import { useEffect, useState } from 'react'
import { canvasReserve } from '/imports/api/client/canvas-reserve.mjs'

export default function useCanvasReserve() {
  const [element, setElement] = useState(null)
  useEffect(() => {
    if (!element) return undefined
    const release = canvasReserve.add(element)
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => canvasReserve.changed())
    watch?.observe(element)
    return () => { watch?.disconnect(); release() }
  }, [element])
  return setElement
}
