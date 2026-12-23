// Where a sign-in on another page (single sign-on; Google, GitHub or Microsoft there and back) comes back to, when that
// place carries a project link's key (?p=): the key stays in this tab, never in an address our server, its log, a stored
// sign-in request or the provider reads. What is sent is the place without it.
import { withoutProjectKey } from './project-link-key.mjs'

const PLACE_KEY = 'slatebox.signin.place'
// As long as a sign-in may take; an older one is forgotten.
export const PLACE_MS = 30 * 60 * 1000

const read = (storage, now) => {
  try {
    const kept = JSON.parse(storage?.getItem(PLACE_KEY) || 'null')
    return typeof kept?.place === 'string' && now - kept.at < PLACE_MS && kept.at <= now ? kept.place : null
  } catch {
    return null
  }
}

/** Keeps a place with a key in this tab. → the place to send: without the key, the same place when it has none. */
export function keepPlace(place, storage, now = Date.now()) {
  const sent = withoutProjectKey(place)
  try {
    if (sent === place) storage?.removeItem(PLACE_KEY)
    else storage?.setItem(PLACE_KEY, JSON.stringify({ place, at: now }))
  } catch { /* storage is blocked: the person comes back to the place without its key */ }
  return sent
}

/** The whole place kept for the one that was sent, still kept; the sent one when none was kept for it. */
export function wholePlace(sent, storage, now = Date.now()) {
  const kept = read(storage, now)
  return kept && withoutProjectKey(kept) === sent ? kept : sent
}

/** wholePlace, for the end of a sign-in: what was kept is forgotten. */
export function takePlace(sent, storage, now = Date.now()) {
  const place = wholePlace(sent, storage, now)
  forgetPlace(storage)
  return place
}

// A provider sends the tab straight to an address, so that address also says which kept place it is for: a short random
// reference. Without one, opening the same page later, after a sign-in given up, would bring the key back too.
const REF = 'signin'
const newRef = () => [...globalThis.crypto.getRandomValues(new Uint8Array(9))].map((n) => n.toString(36).padStart(2, '0')).join('')

/** The place to hand a provider for `place`: the same one, or without its key and with a reference to what is kept here. */
export function placeForProvider(place, storage, now = Date.now()) {
  const sent = keepPlace(place, storage, now)
  if (sent === place) return place
  const ref = newRef()
  try { storage?.setItem(PLACE_KEY, JSON.stringify({ place, at: now, ref })) } catch { /* blocked: back to the place without its key */ }
  const [where, hash = ''] = sent.split(/(?=#)/)
  return `${where}${where.includes('?') ? '&' : '?'}${REF}=${ref}${hash}`
}

/** Back at the address a provider was handed: the whole place, or that address without its reference. Null for any other. */
export function placeFromProvider(here, storage, now = Date.now()) {
  const ref = new RegExp(`[?&]${REF}=([a-z0-9]{18})(?=[&#]|$)`).exec(here)?.[1]
  if (!ref) return null
  let kept = null
  try { kept = JSON.parse(storage?.getItem(PLACE_KEY) || 'null') } catch { /* none */ }
  const place = kept?.ref === ref ? read(storage, now) : null
  if (kept?.ref === ref) forgetPlace(storage)
  return place || here.replace(new RegExp(`([?&])${REF}=${ref}(&?)`), (_all, before, after) => (after ? before : ''))
}

export function forgetPlace(storage) {
  try { storage?.removeItem(PLACE_KEY) } catch { /* nothing was kept */ }
}
