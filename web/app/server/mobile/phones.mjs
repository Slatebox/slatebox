// Whether the Slatebox phone app may sign in and read on this server, right now. MIT, pure
// (scripts/mobile-viewer.test.mjs); phones-meteor.js reads the stored choice.
//
//   settings.mobile    rendered at start (self-host: configure.mjs from SLATEBOX_MOBILE and the
//                      address; Cloud: settings.json). enabled: false (or no redirects) means the
//                      phone app's client does not exist here (oauth/viewer.mjs). initial: whether
//                      phones are on until an admin chooses (missing means on, as on Cloud).
//   systemSettings     { _id: 'phones', on, by, at, basis }: Admin › Phones. It decides within what the
//                      settings allow, never past SLATEBOX_MOBILE=off or an address phones cannot reach.
//                      basis is what the settings said when the choice was made (phonesBasis): once
//                      SLATEBOX_MOBILE changes (slatebox phones on|off), the settings decide again.
//
// The answer is checked where a phone's token is used (/api/v1), refreshed and first issued, so
// turning phones off ends every phone's access at its next request, not only new sign-ins.
import { viewerClient } from '../oauth/viewer.mjs'
import { problem } from '../actions/errors.mjs'

export const PHONES_ID = 'phones'
export const PHONES_OFF = 'phones_off'
export const PHONES_OFF_MESSAGE = 'The phone app is off on this server. Ask your admin to turn it on in Admin › Phones.'

/** What the settings say, kept with an Admin › Phones choice: a choice made under other settings no longer counts. */
export function phonesBasis(settings) {
  const conf = settings?.mobile && typeof settings.mobile === 'object' ? settings.mobile : {}
  return `${conf.setBy === 'SLATEBOX_MOBILE' ? 'SLATEBOX_MOBILE' : 'default'}:${conf.initial !== false}`
}

/**
 * → { permitted, on, initial, lockedBy, setBy, chosen }
 *   permitted  the phone app's client exists here (settings allow it)
 *   on         phones may sign in and read now
 *   lockedBy   why it cannot be turned on: 'SLATEBOX_MOBILE' or 'address', else null
 *   chosen     the stored Admin › Phones choice { on, by, at }, or null
 */
export function phonesState(settings, stored = null) {
  const conf = settings?.mobile && typeof settings.mobile === 'object' ? settings.mobile : {}
  const permitted = Boolean(viewerClient(settings))
  const initial = conf.initial !== false
  const chosen = stored && typeof stored.on === 'boolean' && stored.basis === phonesBasis(settings) ? { on: stored.on, by: stored.by || null, at: stored.at || null } : null
  const lockedBy = permitted ? null : (conf.lockedBy === 'address' || conf.lockedBy === 'SLATEBOX_MOBILE' ? conf.lockedBy : 'settings')
  return {
    permitted,
    on: permitted && (chosen ? chosen.on : initial),
    initial: permitted && initial,
    lockedBy,
    setBy: conf.setBy === 'SLATEBOX_MOBILE' ? 'SLATEBOX_MOBILE' : 'default',
    chosen,
  }
}

/** The phone app's OAuth client, working only while isOn() says phones are on (oauth/core.mjs checks active()). */
export function withPhonesSwitch(viewer, isOn) {
  return viewer ? { ...viewer, active: isOn, inactiveMessage: PHONES_OFF_MESSAGE } : null
}

/** /api/v1: a phone app token's principal passes only while phones are on (403 phones_off otherwise). */
export async function phonesGate(principal, isOn) {
  if (principal?.firstParty === 'viewer' && !(await isOn())) throw problem(403, PHONES_OFF, PHONES_OFF_MESSAGE)
  return principal
}
