import { useSyncExternalStore } from 'react'
import { phoneViewStore } from './phoneView.mjs'

// One answer for the page, kept fresh by the window's events (phoneView.mjs phoneViewStore).
const store = phoneViewStore(typeof window === 'undefined' ? null : window)

// True on a phone (phoneView.mjs): slates are for viewing there, not for making or changing.
export default function usePhoneView() {
  return useSyncExternalStore(store.subscribe, store.read, () => false)
}
