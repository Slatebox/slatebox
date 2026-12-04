// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Where a vendor sign-in started from the recipe install wizard sends its person back: Slack's and
// Linear's Connect (enterprise/server/slack, enterprise/server/linear) name the install, and this
// answers the wizard's own address for that install's person, or null (then the sign-in ends as it
// always has). The recipes runtime fills it at start (meteor.js); nothing else may.
// The address is Slatebox's own, worked out on the server from a record only its person can read,
// so the sign-in can never be sent anywhere a link chose.
export const WIZARD_RETURN = /^\/recipes\/install\/[A-Za-z0-9_-]{1,120}\?i=[A-Za-z0-9_-]{22,64}$/
// Ask Slatebox on a slate (a Connect card in the chat, same tab): /canvas/<shareId>?chat=import-<kind>. The
// slate page reopens the chat and asks the import again (web/app/imports/api/common/chat-intents/chat-return.mjs).
export const CHAT_RETURN = /^\/canvas\/[A-Za-z0-9_-]{1,80}\?chat=import-[a-z]{2,20}$/

/** Whether a sign-in may send its same tab back to this address: the wizard's or the chat's own shape, nothing else. */
export const isReturnPath = (path) => typeof path === 'string' && (WIZARD_RETURN.test(path) || CHAT_RETURN.test(path))

/**
 * The chat's address on a slate for a sign-in begun from its Connect card, or null. Built here from the
 * slate's id and the integration's kind only, so a sign-in can never be sent anywhere a link chose.
 */
export function chatReturn(shareId, kind) {
  if (typeof shareId !== 'string' || typeof kind !== 'string') return null
  const path = `/canvas/${shareId}?chat=import-${kind}`
  return CHAT_RETURN.test(path) ? path : null
}

let lookup = null

export function setInstallReturn(fn) {
  lookup = typeof fn === 'function' ? fn : null
}

/** → the wizard's address for this person's install, or null. */
export async function installReturn(principal, installId) {
  if (!lookup || typeof installId !== 'string' || !/^[A-Za-z0-9_-]{22,64}$/.test(installId)) return null
  const path = await Promise.resolve(lookup(principal, installId)).catch(() => null)
  return typeof path === 'string' && WIZARD_RETURN.test(path) ? path : null
}
