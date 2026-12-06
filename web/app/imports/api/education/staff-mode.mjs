// Educator mode for Slatebox staff (owner, 2026-12-05): "anyone with a slatebox.com email ... toggle on
// educator mode so they can pretend to be a verified educator (a toggle in the profile menu)". A preview:
// it turns on the education record a verified teacher has (source 'staff'), so staff see what teachers
// see (Classes, Classroom wording, Share to Classroom, free Pro), and off puts back what was there.
// Pure (no Meteor): the account menu, Profile › Education and the server (server/education/staff-mode.mjs)
// share it; unit-tested in scripts/education-staff-mode.test.mjs.
//
// Who: an account whose PRIMARY email address (emails[0]) is at slatebox.com AND marked verified. Never
// another address on the account, never one that is not verified, never what a page says. The server
// reads the account itself on every call; the page only uses this to decide whether to show the toggle.
//
// What it is not: a real verification. Nothing that certifies a person (badges, course certificates,
// Open Badges) reads the education record, Admin › Education leaves staff records out of its lists,
// the yearly sweep never mails them, and a team never stops paying a Business seat for them.
import { DAY_MS, EDUCATION_DEFAULTS, EDUCATION_TRACKS } from './entitlement.mjs'

export const STAFF_DOMAIN = 'slatebox.com'
export const STAFF_SOURCE = 'staff'

/** The account's primary address, lowercased, when it is verified; else null. */
function primaryVerified(user) {
  const first = Array.isArray(user?.emails) ? user.emails[0] : null
  if (!first || first.verified !== true || typeof first.address !== 'string') return null
  return first.address.trim().toLowerCase()
}

/** Whether this account may turn on educator mode: a member (not a guest or student) whose verified primary address is @slatebox.com. */
export function staffModeEligible(user) {
  if (!user || user.isAnonymous === true || user.isDisabled === true || user.classroom?.student === true) return false
  const address = primaryVerified(user)
  // exactly @slatebox.com: never a subdomain (x@mail.slatebox.com) or a look-alike (x@notslatebox.com)
  return Boolean(address) && address.endsWith(`@${STAFF_DOMAIN}`) && address.split('@').length === 2
}

/** Whether this education record is the staff preview. */
export const isStaffMode = (education) => education?.source === STAFF_SOURCE

/** The record educator mode turns on: verified, for a year, source staff, at slatebox.com, no school address. */
export function staffRecord({ track = 'k12', now = Date.now(), renewDays = EDUCATION_DEFAULTS.renewDays } = {}) {
  return {
    status: 'verified',
    track: EDUCATION_TRACKS.includes(track) ? track : 'k12',
    domain: STAFF_DOMAIN,
    emailHash: null,
    source: STAFF_SOURCE,
    verifiedAt: now,
    expiresAt: now + renewDays * DAY_MS,
    revokedReason: null,
  }
}

/**
 * The write educator mode makes (on or off) for this account, or the refusal. → { ok: false, code, message }
 * | { ok: true, set?, unset?, changed, on, track }. The server applies set/unset to the user document.
 *   on   saves the record there was (users.educationStaffPrev: { record }) the first time, then the staff record.
 *        Already on: only the school type changes (the saved record stays as it was).
 *   off  puts the saved record back exactly, or clears the education record when there was none.
 *        A record that is not the staff one (verified for real since) is left alone.
 */
export function staffModeChange(user, { on, track = null } = {}, now = Date.now()) {
  if (!user) return { ok: false, code: 'sign-in', message: STAFF_WORDS.signIn }
  // off is always allowed for the account's own staff record: someone no longer eligible can still put theirs back
  if (on === false && isStaffMode(user.education)) return staffModeOff(user)
  if (!staffModeEligible(user)) return { ok: false, code: 'forbidden', message: STAFF_WORDS.forbidden }
  if (track !== null && track !== undefined && !EDUCATION_TRACKS.includes(track)) return { ok: false, code: 'invalid', message: STAFF_WORDS.track }
  const current = user.education ?? null
  if (on === true) {
    const next = staffRecord({ track: track || (isStaffMode(current) ? current.track : 'k12'), now })
    if (isStaffMode(current)) {
      if (current.track === next.track) return { ok: true, changed: false, on: true, track: next.track }
      return { ok: true, changed: true, on: true, track: next.track, set: { 'education.track': next.track } }
    }
    return { ok: true, changed: true, on: true, track: next.track, set: { education: next, educationStaffPrev: { record: current } } }
  }
  if (on === false) {
    if (!isStaffMode(current)) return { ok: true, changed: false, on: false, track: null, unset: { educationStaffPrev: '' } }
    return staffModeOff(user)
  }
  return { ok: false, code: 'invalid', message: STAFF_WORDS.onOff }
}

/** Off: the saved record put back exactly, or the education record cleared when there was none. */
function staffModeOff(user) {
  const prev = user.educationStaffPrev?.record ?? null
  return prev
    ? { ok: true, changed: true, on: false, track: null, set: { education: prev }, unset: { educationStaffPrev: '' } }
    : { ok: true, changed: true, on: false, track: null, unset: { education: '', educationStaffPrev: '' } }
}

/**
 * Whether this account holds the staff record without being eligible for it any more: its primary address
 * changed, is no longer verified or no longer @slatebox.com, or the account was turned off or became a student.
 * The server turns educator mode off for such an account (server/education/meteor.js revertLapsedStaffMode)
 * and, until it has, the record grants nothing (metering educatorNow).
 */
export const staffModeLapsed = (user) => isStaffMode(user?.education) && !staffModeEligible(user)

/** The write that turns a lapsed staff record off (as off does), or null when there is nothing to undo. */
export const staffModeRevert = (user) => (staffModeLapsed(user) ? staffModeOff(user) : null)

// The words (US spelling; plain).
export const STAFF_WORDS = Object.freeze({
  toggle: 'Educator mode (staff preview)',
  chip: 'Educator mode (staff)',
  hint: 'See Slatebox as a verified teacher sees it. Not a real verification.',
  preview: 'Educator mode is on: a staff preview of what a verified teacher sees. It is not a real verification, it never appears on badges or certificates, and Admin › Education leaves it out.',
  trackLabel: 'Preview as',
  signIn: 'Sign in first.',
  forbidden: 'Educator mode is only for Slatebox staff, with a verified @slatebox.com primary email address.',
  track: 'Choose k12 or higher-ed.',
  onOff: 'Say on (true) or off (false).',
})
