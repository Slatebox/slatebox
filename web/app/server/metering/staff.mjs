// Slatebox staff on Slatebox's own meter (owner, 2026-12-05): an account whose primary email is a
// verified address at one of settings.metering.staffDomains (Slatebox Cloud: ['slatebox.com']) is not
// metered like a customer. Its agent requests are never refused for the monthly allowance, Pro credits,
// the free agent allowance or the guest and network caps, and never count in them, in the shared free
// budget or in the growth funnel. They are still recorded (route 'staff', MeterEvents plan 'staff') so
// the spend shows, and all staff together have one monthly safety cap (staffMonthlyCapMicros) that
// alerts at 80% and stops at 100%, so a runaway recipe cannot spend without bound.
// Pure: meteor.js reads the user document and the counters, policy.mjs routes, holds.mjs holds.

export const DEFAULT_STAFF = Object.freeze({
  // no staff anywhere unless the operator names a domain (deploy settings, or Admin › AI control › Slatebox staff)
  staffDomains: Object.freeze([]),
  // $200 a month for all staff together
  staffMonthlyCapMicros: 200_000_000,
})

// the staff month counter (MeterTotals): staffMicros spent, heldStaffMicros set aside by running requests
export const staffMonthKey = (month) => `staff:${month}`
// the cap's alert stages, in percent: a log line and an administrator's alert at each, once a month
export const STAFF_ALERT_STAGES = Object.freeze([80, 100])

export const STAFF_CAP_MESSAGE = "Slatebox staff agent use has reached this month's safety cap. An administrator can raise it in Admin › AI control › Slatebox staff."

// A domain as written in the settings: lowercase letters, digits and hyphens in dot-separated labels,
// at least two labels. No wildcard, no leading dot, no address.
const DOMAIN = /^(?=.{3,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/

/** The staff domains, checked: an array of plain domains (lowercased). Throws for anything else. */
export function staffDomainsValue(value, where = 'settings metering ') {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value) || value.length > 20) throw new Error(`${where}staffDomains is a list of up to 20 domains, such as ["slatebox.com"].`)
  const out = []
  for (const entry of value) {
    const domain = typeof entry === 'string' ? entry.trim().toLowerCase() : ''
    if (!DOMAIN.test(domain)) throw new Error(`${where}staffDomains has ${JSON.stringify(entry)}, which is not a plain domain such as "slatebox.com".`)
    if (!out.includes(domain)) out.push(domain)
  }
  return out
}

/** The staff monthly cap, checked: whole micro-dollars, 0 (no staff spend) to $100,000. Throws for anything else. */
export function staffCapValue(value, where = 'settings metering ') {
  if (!Number.isInteger(value) || value < 0 || value > 100_000_000_000) throw new Error(`${where}staffMonthlyCapMicros is the staff monthly cap in micro-dollars (200000000 is $200).`)
  return value
}

/**
 * The staff settings in force: the defaults, then the deploy settings (Meteor.settings.metering.staffDomains,
 * .staffMonthlyCapMicros: a wrong value stops the start), then what an administrator stored (SystemSettings
 * 'metering', Admin › AI control › Slatebox staff). → { staffDomains, staffMonthlyCapMicros }
 */
export function resolveStaff({ deploy = {}, stored = {} } = {}) {
  const out = { staffDomains: [...DEFAULT_STAFF.staffDomains], staffMonthlyCapMicros: DEFAULT_STAFF.staffMonthlyCapMicros }
  if (deploy?.staffDomains !== undefined) out.staffDomains = staffDomainsValue(deploy.staffDomains)
  if (deploy?.staffMonthlyCapMicros !== undefined) out.staffMonthlyCapMicros = staffCapValue(deploy.staffMonthlyCapMicros)
  // a stored value that does not check out is left out (the deploy value or the default holds), never a start failure
  if (stored?.staffDomains !== undefined) { try { out.staffDomains = staffDomainsValue(stored.staffDomains) } catch { /* kept */ } }
  if (stored?.staffMonthlyCapMicros !== undefined) { try { out.staffMonthlyCapMicros = staffCapValue(stored.staffMonthlyCapMicros) } catch { /* kept */ } }
  return out
}

/** The domain of an address, lowercased, or null: exactly one @ with text on both sides. */
export function emailDomain(address) {
  if (typeof address !== 'string') return null
  const at = address.trim().toLowerCase()
  const parts = at.split('@')
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null
  return parts[1]
}

/**
 * Whether this account is Slatebox staff now, from the user document alone (read again on every metered
 * call, so an address removed, changed or unverified ends it at once): its PRIMARY email (emails[0]) is
 * verified and its domain is exactly one of staffDomains (no subdomain, no look-alike). A guest, a
 * disabled account and a student account never are.
 */
export function isStaff(user, staffDomains = []) {
  if (!user || !Array.isArray(staffDomains) || !staffDomains.length) return false
  if (user.isAnonymous === true || user.isDisabled === true || user.classroom?.student === true) return false
  const primary = Array.isArray(user.emails) ? user.emails[0] : null
  if (!primary || primary.verified !== true) return false
  const domain = emailDomain(primary.address)
  return Boolean(domain) && staffDomains.includes(domain)
}

/**
 * The staff route's check before a request: refused only by the staff monthly cap.
 * usage.staffMonthMicros: all staff's spend and holds this month. → null (ok) | 'staff-cap'
 */
export function staffCapCheck({ usage = {}, estimateMicros = 0, settings }) {
  const cap = settings?.staffMonthlyCapMicros ?? DEFAULT_STAFF.staffMonthlyCapMicros
  return (usage.staffMonthMicros || 0) + Math.max(1, estimateMicros) > cap ? 'staff-cap' : null
}

/** The highest alert stage this month's staff spend reached (80 or 100), or 0. */
export function staffAlertStage(spentMicros, capMicros) {
  if (!(capMicros > 0)) return spentMicros > 0 ? 100 : 0
  const percent = (spentMicros / capMicros) * 100
  return [...STAFF_ALERT_STAGES].reverse().find((stage) => percent >= stage) || 0
}

export const STAFF_ALERT_TEXT = Object.freeze({
  80: 'Slatebox staff agent use is at 80% of this month\'s safety cap.',
  100: 'Slatebox staff agent use reached this month\'s safety cap: staff agent requests are stopped until the 1st or until the cap is raised.',
})
