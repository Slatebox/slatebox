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
