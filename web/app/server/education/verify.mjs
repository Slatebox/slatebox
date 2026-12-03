// Free Slatebox Pro for teachers and staff (owner, 2026-12-03): the verification rules, pure. The
// Meteor glue (./meteor.js) reads the account, the counts and the token, and writes what these say.
//
// Three ways to verify, each with the same "I teach or work at this school, I'm not a student"
// confirmation (attest):
//   the email link   startCheck: a school address Slatebox recognizes gets a link (24 hours, once,
//                    for this account only); an address that looks like a student's is blocked or
//                    sent to review; past the school's day cap the rest go to review.
//                    confirmCheck: the link's token, checked, makes the account verified.
//   school sign-in   signInCheck: Google only with a verified address in the school's own Google
//                    Workspace domain (hd); Microsoft only for an address whose domain the tenant
//                    verified (xms_edov true: Entra's "email domain owner verified", which says
//                    nothing about schools) outside the consumer tenant. Either way the address's
//                    domain must be a school Slatebox recognizes. Anything else uses the email link.
//   review           a school Slatebox does not know: a person at Slatebox looks (requestCheck).
// Once a year it needs renewing: a reminder 30 days before, then it lapses after the grace days
// (yearlyStep).
import { createHash, randomBytes } from 'node:crypto'
import { academicDomainOf, normalizeEmail, studentSignal } from './domains.mjs'
import { DAY_MS, EDUCATION_TRACKS, educationActive } from '../../imports/api/education/entitlement.mjs'

export const TOKEN_HOURS = 24
export const TOKEN_MS = TOKEN_HOURS * 3600_000
// Microsoft's tenant for personal accounts (outlook.com, hotmail.com): never a school.
export const MICROSOFT_CONSUMER_TENANT = '9188040d-6c67-4c5b-b112-36a304b66dad'
export const ROLES = Object.freeze(['teacher', 'staff', 'faculty', 'administrator', 'librarian', 'other'])

// Plain words for every answer (US spelling; "agent", not "AI").
export const EDUCATION_COPY = Object.freeze({
  signIn: 'Sign in to your Slatebox account first.',
  off: 'Free Slatebox Pro for teachers and staff is not available right now.',
  notHere: 'Free Slatebox Pro for teachers and staff is part of Slatebox Cloud. This server has no plans to verify.',
  attest: 'Confirm that you teach or work at this school and are not a student.',
  invalid: 'Enter your school email address, such as ms.lee@yourschool.org.',
  already: 'You are already verified. Renewal opens 30 days before your renewal date.',
  publicMail: 'Use your school email address. Personal addresses such as Gmail or Outlook cannot be verified.',
  denied: 'Slatebox cannot verify addresses at this school. If you think this is wrong, tell us your school.',
  student: 'This looks like a student address. Students use Slatebox for free in their teacher\'s class. Ask your teacher for the class link.',
  taken: 'This school address already verified another Slatebox account. Sign in to that account, or contact us.',
  unrecognized: 'Slatebox does not recognize this school yet. Tell us your school and a person will check it, usually within two working days.',
  busy: 'Too many verification emails went out today. Try again tomorrow.',
  linkSent: 'Check your school inbox for a link from Slatebox. It works once, for 24 hours.',
  review: 'Thanks. A person at Slatebox will check this, usually within two working days, and email you.',
  notFound: 'This link is not valid. Start again from your profile.',
  used: 'This link was already used. Start again from your profile if you need a new one.',
  expired: 'This link has expired. Start again from your profile for a new one.',
  wrongUser: 'This link was sent for another Slatebox account. Sign in to the account that asked for it.',
  revoked: 'Slatebox ended free Slatebox Pro for teachers and staff on this account. If you think this is wrong, contact us.',
  verified: 'You are verified. Everything in Slatebox Pro is yours, with no card.',
  useEmailLink: 'Your school sign-in cannot confirm that you work at a school. Use your school email address instead.',
  noSignIn: 'Connect your school Google or Microsoft account in your profile first, or use your school email address.',
  requestSchool: 'Tell us your school\'s name and website.',
})

const refuse = (code, message, extra = {}) => ({ ok: false, code, message, ...extra })

/** A school address's hash, the same for every way it is written (uniqueness, never stored in the clear on the account). */
export const emailHash = (address) => createHash('sha256').update(`slatebox-education:${normalizeEmail(address)?.address ?? ''}`).digest('hex')
/** A new link token (sent once by mail) and its hash (all that is stored). */
export function newToken(bytes = randomBytes(32)) {
  const token = Buffer.from(bytes).toString('base64url')
  return { token, tokenHash: tokenHash(token) }
}
export const tokenHash = (token) => createHash('sha256').update(String(token)).digest('hex')

/** Whether this person may start (or renew): no account, a guest, or one already verified and not near renewal is refused. */
function canStart(user, settings, now) {
  if (!user?._id || user.isAnonymous === true) return refuse('sign-in', EDUCATION_COPY.signIn)
  if (settings?.on === false) return refuse('off', EDUCATION_COPY.off)
  // an administrator ended it (Admin › Education): only an administrator grants it again
  if (user.education?.status === 'revoked') return refuse('revoked', EDUCATION_COPY.revoked)
  const reminderDays = settings?.reminderDays ?? 30
  if (educationActive(user.education, now, { graceDays: settings?.graceDays })
    && Number(user.education.expiresAt) - reminderDays * DAY_MS > now) return refuse('already', EDUCATION_COPY.already)
  return null
}

/**
 * The email link's first step.
 *   user, email (the school address), attest (true), settings (metering.education), lists (Admin ›
 *   Education allow and deny), counts { domainToday, globalToday } (links sent today), takenBy (the
 *   account the address already verified, or null), rosterStudent (the roster lists them as a student)
 * → { ok: true, kind: 'link' | 'review', address, domain, track, emailHash, reason? }
 *   | { ok: false, code, message, canRequest? }
 */
export function startCheck({ user, email, attest, settings = {}, lists = {}, counts = {}, takenBy = null, rosterStudent = false, now = Date.now() }) {
  const no = canStart(user, settings, now)
  if (no) return no
  if (attest !== true) return refuse('attest', EDUCATION_COPY.attest)
  const parsed = normalizeEmail(email)
  if (!parsed) return refuse('invalid', EDUCATION_COPY.invalid)
  const found = academicDomainOf(parsed.address, lists)
  if (found.reason === 'public-mail') return refuse('public-mail', EDUCATION_COPY.publicMail)
  if (found.reason === 'denied') return refuse('denied', EDUCATION_COPY.denied, { canRequest: true })
  const signal = studentSignal(parsed.address, lists)
  if (signal === 'block' || rosterStudent === true) return refuse('student', EDUCATION_COPY.student)
  const hash = emailHash(parsed.address)
  if (takenBy && takenBy !== user._id) return refuse('taken', EDUCATION_COPY.taken)
  if (!found.recognized) return refuse('unrecognized', EDUCATION_COPY.unrecognized, { canRequest: true, domain: found.domain })
  if ((counts.globalToday || 0) >= (settings.perDayGlobal ?? 500)) return refuse('busy', EDUCATION_COPY.busy)
  const base = { ok: true, address: parsed.address, domain: found.domain, track: found.track, emailHash: hash }
  if (signal === 'review') return { ...base, kind: 'review', reason: 'student-like' }
  if ((counts.domainToday || 0) >= (settings.perDomainPerDay ?? 20)) return { ...base, kind: 'review', reason: 'domain-cap' }
  return { ...base, kind: 'link' }
}

/** The verified record written on the account. */
export function verifiedRecord({ track, domain, hash, source, settings = {}, now = Date.now() }) {
  return {
    status: 'verified',
    track: EDUCATION_TRACKS.includes(track) ? track : null,
    domain: domain ?? null,
    emailHash: hash ?? null,
    source,
    verifiedAt: now,
    expiresAt: now + (settings.renewDays ?? 365) * DAY_MS,
    remindedAt: null,
    revokedReason: null,
  }
}

/**
 * The link's second step.
 *   user, record (educationVerifications: { userId, tokenHash, emailHash, domain, track, usedAt,
 *   expiresAt }, or null), attest, takenBy, settings
 * → { ok: true, education } | { ok: false, code, message }
 */
export function confirmCheck({ user, record, attest, takenBy = null, settings = {}, now = Date.now() }) {
  if (!user?._id || user.isAnonymous === true) return refuse('sign-in', EDUCATION_COPY.signIn)
  if (settings.on === false) return refuse('off', EDUCATION_COPY.off)
  if (user.education?.status === 'revoked') return refuse('revoked', EDUCATION_COPY.revoked)
  if (!record) return refuse('not-found', EDUCATION_COPY.notFound)
  if (record.usedAt) return refuse('used', EDUCATION_COPY.used)
  if (!(Number(record.expiresAt) > now)) return refuse('expired', EDUCATION_COPY.expired)
  if (record.userId !== user._id) return refuse('wrong-user', EDUCATION_COPY.wrongUser)
  if (attest !== true) return refuse('attest', EDUCATION_COPY.attest)
  if (takenBy && takenBy !== user._id) return refuse('taken', EDUCATION_COPY.taken)
  return { ok: true, education: verifiedRecord({ track: record.track, domain: record.domain, hash: record.emailHash, source: 'email-link', settings, now }) }
}

/**
 * School sign-in: the account's own linked Google or Microsoft sign-in (services.google /
 * services.microsoft, social-signin), never a claim the page sends.
 *   provider 'google' | 'microsoft'; service: what Meteor keeps for it
 * → { ok: true, education } | { ok: false, code, message }
 */
export function signInCheck({ user, provider, service, attest, settings = {}, lists = {}, takenBy = null, rosterStudent = false, now = Date.now() }) {
  const no = canStart(user, settings, now)
  if (no) return no
  if (attest !== true) return refuse('attest', EDUCATION_COPY.attest)
  if (!service || typeof service !== 'object') return refuse('no-sign-in', EDUCATION_COPY.noSignIn)
  const parsed = normalizeEmail(service.email)
  if (!parsed) return refuse('use-email-link', EDUCATION_COPY.useEmailLink)
  if (provider === 'google') {
    // Google vouches for an address only when it is verified and in the account's own Workspace domain
    if (service.verified_email !== true) return refuse('use-email-link', EDUCATION_COPY.useEmailLink)
    if (typeof service.hd !== 'string' || service.hd.toLowerCase() !== parsed.domain) return refuse('use-email-link', EDUCATION_COPY.useEmailLink)
  } else if (provider === 'microsoft') {
    // xms_edov: the tenant verified it owns the address's domain (any company tenant can; it is no
    // school check, so the domain must still be a recognized school below). The consumer tenant never counts.
    if (service.xms_edov !== true) return refuse('use-email-link', EDUCATION_COPY.useEmailLink)
    if (String(service.tid || '').toLowerCase() === MICROSOFT_CONSUMER_TENANT) return refuse('use-email-link', EDUCATION_COPY.useEmailLink)
  } else {
    return refuse('use-email-link', EDUCATION_COPY.useEmailLink)
  }
  const found = academicDomainOf(parsed.address, lists)
  if (found.reason === 'public-mail') return refuse('public-mail', EDUCATION_COPY.publicMail)
  if (found.reason === 'denied') return refuse('denied', EDUCATION_COPY.denied, { canRequest: true })
  // a student signs in with the school's sign-in too: the same student rules hold, and a numbered address goes to the link and review
  const signal = studentSignal(parsed.address, lists)
  if (signal === 'block' || rosterStudent === true) return refuse('student', EDUCATION_COPY.student)
  if (signal === 'review') return refuse('use-email-link', EDUCATION_COPY.useEmailLink)
  const hash = emailHash(parsed.address)
  if (takenBy && takenBy !== user._id) return refuse('taken', EDUCATION_COPY.taken)
  // Google and Microsoft alike: the address's domain must be a school Slatebox recognizes
  if (!found.recognized) return refuse('unrecognized', EDUCATION_COPY.unrecognized, { canRequest: true, domain: found.domain })
  return { ok: true, address: parsed.address, domain: found.domain, track: found.track, emailHash: hash, education: verifiedRecord({ track: found.track, domain: found.domain, hash, source: provider, settings, now }) }
}

const clip = (value, max) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : '')

/**
 * "My school isn't recognized": what goes to the review queue.
 *   input: { email, schoolName, website, country, track, role }
 * → { ok: true, review: { address, domain, emailHash, schoolName, website, country, track, role } } | { ok: false, ... }
 */
export function requestCheck({ user, input = {}, attest, settings = {}, lists = {}, takenBy = null, rosterStudent = false, now = Date.now() }) {
  const no = canStart(user, settings, now)
  if (no) return no
  if (attest !== true) return refuse('attest', EDUCATION_COPY.attest)
  const parsed = normalizeEmail(input.email)
  if (!parsed) return refuse('invalid', EDUCATION_COPY.invalid)
  const found = academicDomainOf(parsed.address, lists)
  if (found.reason === 'public-mail') return refuse('public-mail', EDUCATION_COPY.publicMail)
  if (studentSignal(parsed.address, lists) === 'block' || rosterStudent === true) return refuse('student', EDUCATION_COPY.student)
  const hash = emailHash(parsed.address)
  if (takenBy && takenBy !== user._id) return refuse('taken', EDUCATION_COPY.taken)
  const schoolName = clip(input.schoolName, 160)
  let website = clip(input.website, 200).toLowerCase()
  if (website && !/^https?:\/\//.test(website)) website = `https://${website}`
  try {
    if (website) website = new URL(website).origin
  } catch {
    website = ''
  }
  if (!schoolName || !website) return refuse('school', EDUCATION_COPY.requestSchool)
  return {
    ok: true,
    review: {
      address: parsed.address,
      domain: found.recognized ? found.domain : parsed.domain,
      emailHash: hash,
      schoolName,
      website,
      country: clip(input.country, 2).toUpperCase() || null,
      track: EDUCATION_TRACKS.includes(input.track) ? input.track : null,
      role: ROLES.includes(input.role) ? input.role : 'other',
    },
  }
}

/**
 * The yearly step for one verified account: 'remind' (once, reminderDays before the renewal
 * date), 'lapse' (past the renewal date plus the grace days), or null.
 */
export function yearlyStep(education, settings = {}, now = Date.now()) {
  if (education?.status !== 'verified') return null
  const expires = Number(education.expiresAt)
  if (!Number.isFinite(expires)) return null
  if (now >= expires + (settings.graceDays ?? 14) * DAY_MS) return 'lapse'
  if (!education.remindedAt && now >= expires - (settings.reminderDays ?? 30) * DAY_MS) return 'remind'
  return null
}
