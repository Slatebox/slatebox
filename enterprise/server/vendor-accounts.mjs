// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Whose vendor account a person's sign-in is (service.mjs accountOfToken: a JWT's uid and aid, read,
// never verified, never a token), as the connectors learn it at connect and at each use. Slatebox
// Live listens for Zoom's, so Zoom's app_deauthorized finds the person whether or not they ever used
// the side panel or the import. In memory, per server; listeners never throw into the caller.
const listeners = new Set()

/** fn({ ref, userId, address, account: { uid, aid } }) for each sign-in seen. → stop listening */
export function onVendorAccount(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function vendorAccountSeen(info) {
  for (const fn of listeners) {
    try {
      fn(info)
    } catch { /* the listener's own */ }
  }
}
