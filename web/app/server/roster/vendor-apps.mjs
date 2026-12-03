// The Clever and ClassLink apps Slatebox signs people in and reads rosters with. They are entered in
// Admin › AI control › Integration apps (enterprise/server/integration-apps.mjs, rows clever and
// classlink), which fills this hook at start; where enterprise code does not run, or until an admin
// enters them, there are none: no Clever or ClassLink button shows and their routes answer "not set
// up yet". Class codes, sign-in cards, roster pictures and OneRoster (REST and CSV) need neither.
let impl = null

/** Enterprise code: fn() → { clever: { clientId, clientSecret } | null, classlink: ... }. */
export function setRosterVendorApps(fn) {
  impl = typeof fn === 'function' ? fn : null
}

/** The vendor apps now (never throws: none when they cannot be read). */
export async function rosterVendorApps() {
  if (!impl) return { clever: null, classlink: null }
  try {
    const apps = (await impl()) || {}
    const pick = (app) => (app?.clientId && app?.clientSecret ? { clientId: app.clientId, clientSecret: app.clientSecret } : null)
    return { clever: pick(apps.clever), classlink: pick(apps.classlink) }
  } catch {
    return { clever: null, classlink: null }
  }
}
