// Back from Google, GitHub or Microsoft on this same tab: the page's address left without a project link's key and with a
// reference to it (startSocialSignIn). It is whole again here, before the router first reads it (client/boot.js).
import { placeFromProvider } from '../common/signin-place.mjs'

if (typeof window !== 'undefined') {
  try {
    const place = placeFromProvider(`${window.location.pathname}${window.location.search}${window.location.hash}`, window.sessionStorage)
    if (place) window.history.replaceState(window.history.state, '', place)
  } catch { /* storage is blocked: the address stays as it is */ }
}
