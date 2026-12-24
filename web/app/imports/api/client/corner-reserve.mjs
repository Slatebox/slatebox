// The dock's share of the canvas's foot as a style for an element that rests above it (corner-dock.mjs cornerReserve).
import { useSyncExternalStore } from 'react'
import { cornerReserve, cornerReserveStyle, onCornerReserve } from '../common/corner-dock.mjs'

export function useCornerReserve() {
  return cornerReserveStyle(useSyncExternalStore(onCornerReserve, cornerReserve, cornerReserve))
}
