// Whether another place already asks for this Keep or Discard with buttons of its own (3D's offer, the conversation's bar
// over the canvas): the phone's bar (KeepBar.jsx) waits then, so there are never two.
import { useEffect, useSyncExternalStore } from 'react'

let others = 0
const listeners = new Set()
const change = (by) => { others += by; for (const listener of [...listeners]) listener() }
const subscribe = (listener) => { listeners.add(listener); return () => { listeners.delete(listener) } }
const read = () => others > 0

/** While the part that calls this is mounted, it is the one that asks. */
export const useAsksToKeep = () => useEffect(() => { change(1); return () => change(-1) }, [])
export const useOtherKeep = () => useSyncExternalStore(subscribe, read, read)
