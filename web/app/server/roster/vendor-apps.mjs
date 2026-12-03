// The Clever and ClassLink apps Slatebox signs people in and reads rosters with. They are entered in
// Admin › AI control › Integration apps (enterprise/server/integration-apps.mjs, rows clever and
// classlink), which fills this hook at start; where enterprise code does not run, or until an admin
// enters them, there are none: no Clever or ClassLink button shows and their routes answer "not set
// up yet". Class codes, sign-in cards, roster pictures and OneRoster (REST and CSV) need neither.
//
// Clever is dormant (owner decision 2026-12-03: Clever charges new vendors even for sign-in). Its code
// stays, behind one off switch, settings.roster.clever.enabled (default false): while it is off there is
// no Clever app here, so no Clever row, button, route or Secure Sync district anywhere.
let impl = null
let clever = false

/** The one Clever switch: settings.roster.clever.enabled === true (Meteor.settings). */
export const cleverEnabled = (settings) => settings?.roster?.clever?.enabled === true

/** Turns Clever on or off for this process (server/roster/meteor.js at start, from cleverEnabled). */
export function setCleverEnabled(on) {
  clever = on === true
}

/** Whether Clever is on in this process. */
export const isCleverEnabled = () => clever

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
    return { clever: clever ? pick(apps.clever) : null, classlink: pick(apps.classlink) }
  } catch {
    return { clever: null, classlink: null }
  }
}
