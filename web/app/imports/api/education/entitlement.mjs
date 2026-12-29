// Free Slatebox Pro for teachers and staff (owner, 2026-12-03): whether a person's education
// access is on now, and which plan their Pro amounts come from. Pure, shared by the server (the
// meter, Live, Business seats, checkout) and the page (Profile › Education).
//
// users.education = { status, track, domain, emailHash, source, verifiedAt, expiresAt, revokedReason }
//   status    'pending' (a link was sent), 'review' (a person at Slatebox looks first), 'verified',
//             'denied', 'revoked' (by an administrator, with a reason), 'lapsed' (not renewed in time)
//   track     'k12' | 'higher-ed'
//   source    'email-link' | 'google' | 'microsoft' | 'admin' | 'staff' (Slatebox staff's educator mode, a
//             preview turned on from the account menu: staff-mode.mjs; never a real verification)
//   expiresAt when it needs renewing (ms); it stays on for graceDays after, then lapses
// Never read: the old per-person and team-wide certification flags (removed). A team
// is never verified; each person is.

import { at, educationActive } from './active.mjs'

export { DAY_MS, EDUCATION_DEFAULTS, educationActive, educationEndsAt } from './active.mjs'

export const EDUCATION_STATUSES = Object.freeze(['pending', 'review', 'verified', 'denied', 'revoked', 'lapsed'])
export const EDUCATION_TRACKS = Object.freeze(['k12', 'higher-ed'])
export const EDUCATION_SOURCES = Object.freeze(['email-link', 'google', 'microsoft', 'admin', 'staff'])

/** Whether it is past its renewal date but still in the grace days (the page asks to renew). */
export function educationInGrace(education, now = Date.now(), options = {}) {
  const expires = at(education?.expiresAt)
  return educationActive(education, now, options) && expires !== null && now >= expires
}

/**
 * Where this person's Pro amounts come from: 'stripe' (Slatebox Pro they pay for), 'education'
 * (verified teacher or staff), or null. Paid Pro wins when a person has both, and the two are
 * never added together. proActive: the server's own check of users.pro (pro-billing.mjs), passed
 * in so this file stays shared.
 */
export function planSource(user, now = Date.now(), { proActive = () => false, graceDays } = {}) {
  if (!user || user.isAnonymous === true || user.isDisabled === true) return null
  if (proActive(user.pro, now)) return 'stripe'
  if (educationActive(user.education, now, graceDays === undefined ? undefined : { graceDays })) return 'education'
  return null
}

/** The old API's education word (account.get `education`, kept for MCP 0.8.1 clients). */
export function legacyEducationWord(education, now = Date.now(), options) {
  if (educationActive(education, now, options)) return 'certified'
  if (education?.status === 'pending' || education?.status === 'review') return 'requested'
  return 'none'
}

const iso = (value) => (at(value) === null ? null : new Date(at(value)).toISOString())

/**
 * What a person and their agents see (account.get `educator`, GET /api/v1/education): never the
 * address itself or its hash.
 */
export function educatorSummary(education, now = Date.now(), options = {}) {
  const status = EDUCATION_STATUSES.includes(education?.status) ? education.status : 'none'
  const active = educationActive(education, now, options)
  const shownStatus = status === 'verified' && !active ? 'lapsed' : status
  return {
    status: shownStatus,
    active,
    track: EDUCATION_TRACKS.includes(education?.track) ? education.track : null,
    domain: typeof education?.domain === 'string' ? education.domain : null,
    source: EDUCATION_SOURCES.includes(education?.source) ? education.source : null,
    verifiedOn: active ? iso(education.verifiedAt) : null,
    renewsBy: active ? iso(education.expiresAt) : null,
    inGrace: educationInGrace(education, now, options),
  }
}
