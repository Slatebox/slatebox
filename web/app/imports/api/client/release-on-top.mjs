// Whether the notice of a newer release has the top of the page now: the connection's line leaves it the place, and is
// loaded long before it (ReleaseNotice.jsx says so, ConnectionStatus.jsx asks).
import { useSyncExternalStore } from 'react'

let top = false
const listeners = new Set()
export function setReleaseOnTop(on) {
  if (top === on) return
  top = on
  listeners.forEach((listener) => listener())
}
const subscribe = (listener) => { listeners.add(listener); return () => listeners.delete(listener) }
export const useReleaseOnTop = () => useSyncExternalStore(subscribe, () => top, () => false)
