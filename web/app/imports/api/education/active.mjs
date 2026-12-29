// Whether a person's education access is on now: the one part of entitlement.mjs that every page's first load asks
// (Main.jsx), so it is a file of its own. The rest of the rules, and what users.education holds, are in entitlement.mjs.

export const EDUCATION_DEFAULTS = Object.freeze({ renewDays: 365, graceDays: 14, reminderDays: 30 })
export const DAY_MS = 24 * 3600_000

/** A date or a number of ms, as ms; null for anything else. */
export const at = (value) => {
  if (value instanceof Date) return value.getTime()
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/** The moment education access ends: expiresAt plus the grace days. Null when it has none. */
export function educationEndsAt(education, { graceDays = EDUCATION_DEFAULTS.graceDays } = {}) {
  const expires = at(education?.expiresAt)
  return expires === null ? null : expires + Math.max(0, Number(graceDays) || 0) * DAY_MS
}

/** Whether education access is on now: verified, and not past its renewal date plus the grace days. */
export function educationActive(education, now = Date.now(), { graceDays = EDUCATION_DEFAULTS.graceDays } = {}) {
  if (!education || typeof education !== 'object' || education.status !== 'verified') return false
  const ends = educationEndsAt(education, { graceDays })
  return ends !== null && now < ends
}
