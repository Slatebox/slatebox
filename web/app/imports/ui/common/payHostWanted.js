import { useSyncExternalStore } from 'react'

// Whether the pay sheet's host (components/billing/pay/PaySheetHost.jsx) is wanted on this page yet. App.jsx mounts the
// host, a chunk of its own, for anyone with a session (a guest too); and the moment anything else loads the host's
// module (a pay button's surface: /pro, a refusal, the Business panel), that module says so here and App.jsx mounts it
// then, so whatever opens the sheet always finds it mounted. A visitor reading the library or a course loads neither.
let wanted = false
const listeners = new Set()

/** Called once the host's module has loaded: from then on the host is mounted. */
export function wantPayHost() {
  if (wanted) return
  wanted = true
  listeners.forEach((listener) => listener())
}

const subscribe = (listener) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
const read = () => wanted

/** True once the host's module has loaded on this page. */
export const usePayHostWanted = () => useSyncExternalStore(subscribe, read, read)
