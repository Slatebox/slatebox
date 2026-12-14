// Free Slatebox Pro for teachers and staff (owner, 2026-12-03): the Meteor side of verification
// (rules in ./verify.mjs, school domains in ./domains.mjs, the plan in
// imports/api/education/entitlement.mjs). Slatebox Cloud only: a self-hosted server has no meter,
// no plans and nothing to verify, and every method here answers not-on-this-server there.
//
// Collections
//   educationVerifications  one per link sent: { userId, tokenHash (sha256), emailHash, domain, track,
//                           createdAt, expiresAt (Date, TTL), usedAt }. Single use, 24 hours, this account only.
//   educationReviews        what a person at Slatebox looks at: { userId, address, domain, emailHash,
//                           reason, schoolName?, website?, country?, track?, role?, status, createdAt }.
//                           The address is kept only until the decision.
//   educationDomains        Admin › Education's allow and deny lists: { _id: domain, kind, track, by, at }
// users.education           the account's record (entitlement.mjs). A unique index on its emailHash while
//                           verified: one school address verifies one account.
// users.educationStaffPrev  { record }: the record there was before Slatebox staff turned on educator mode
//                           (staff-mode.mjs), put back exactly when they turn it off. Never published.
import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { Mongo } from 'meteor/mongo'
import { check, Match } from 'meteor/check'
import { Email } from 'meteor/email'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import { isInstanceAdmin } from '../permissions'
import { audit } from '../audit/recorder.mjs'
import { meterOn, meterSettings } from '../metering/meteor'
import { emailLogoUrl } from '../email/setup'
import { firstNameOf } from '../email/templates.mjs'
import { EDUCATION_COPY, TOKEN_MS, confirmCheck, emailHash, newToken, requestCheck, signInCheck, startCheck, tokenHash, verifiedRecord, yearlyStep } from './verify.mjs'
import { academicDomainOf, normalizeEmail, useDomainData } from './domains.mjs'
import academicDomains from './data/academic-domains.json'
import k12Districts from './data/k12-districts.json'
import { educationLinkMail, educationDecisionMail, educationReminderMail } from './mail.mjs'
import { DAY_MS, EDUCATION_TRACKS, educationActive, educatorSummary } from '../../imports/api/education/entitlement.mjs'
import { classesNavShown, classroomReason } from '../../imports/api/education/classroom-scope.mjs'
import { STAFF_SOURCE, isStaffMode, staffModeChange, staffModeRevert } from '../../imports/api/education/staff-mode.mjs'
import { EDUCATION_METHODS } from '../../imports/api/education/methods.mjs'
import { singleton } from '../singleton'

// the school-domain data files (scripts/build-academic-domains.mjs), bundled through Meteor's JSON import
useDomainData({ academic: academicDomains, k12: k12Districts })

export const EducationVerifications = new Mongo.Collection('educationVerifications')
export const EducationReviews = new Mongo.Collection('educationReviews')
export const EducationDomains = new Mongo.Collection('educationDomains')

const FROM = 'no-reply@slatebox.com'
const M = EDUCATION_METHODS
const baseUrl = () => (Meteor.settings.public?.baseUrl || Meteor.absoluteUrl()).replace(/\/$/, '')

/** Whether verification runs here: Slatebox Cloud, with its meter (a self-hosted server has none). */
export const educationHere = () => Meteor.settings.public?.env !== 'selfhost' && meterOn() === true

function notHere() {
  if (!educationHere()) throw new Meteor.Error('not-on-this-server', EDUCATION_COPY.notHere)
}
const fail = (answer) => {
  throw new Meteor.Error(answer.code, answer.message, answer.canRequest ? { canRequest: true } : undefined)
}
const startOfDay = (now) => {
  const d = new Date(now)
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
}

async function educationSettings() {
  return (await meterSettings()).education
}

/** Admin › Education's lists, as domains.mjs reads them. */
export async function domainLists() {
  const rows = await EducationDomains.find({}, { fields: { kind: 1, track: 1 } }).fetchAsync()
  return {
    allow: rows.filter((row) => row.kind === 'allow').map((row) => ({ domain: row._id, track: row.track })),
    deny: rows.filter((row) => row.kind === 'deny').map((row) => row._id),
  }
}

// The account another account holds this address with (verified, or revoked by an administrator:
// a revoked address does not move to a new account), or null.
async function takenBy(hash, userId) {
  const other = await Meteor.users.findOneAsync({ 'education.emailHash': hash, 'education.status': { $in: ['verified', 'revoked'] }, _id: { $ne: userId } }, { fields: { _id: 1 } })
  return other?._id ?? null
}

// Whether the class roster lists this person as a student (feat/edu-rostering). Until rostering
// lands there is no roster, so nobody is listed; the subdomain and local-part rules still hold.
async function rosterStudent(_userId) {
  return false
}

async function counts(domain, now) {
  const since = startOfDay(now)
  const [domainToday, globalToday] = await Promise.all([
    EducationVerifications.rawCollection().countDocuments({ domain, createdAt: { $gte: since } }),
    EducationVerifications.rawCollection().countDocuments({ createdAt: { $gte: since } }),
  ])
  return { domainToday, globalToday }
}

async function sendLink({ userId, address, domain, track, hash, now = Date.now() }) {
  const { token, tokenHash: stored } = newToken()
  await EducationVerifications.insertAsync({ userId, tokenHash: stored, emailHash: hash, domain, track, createdAt: new Date(now), expiresAt: new Date(now + TOKEN_MS), usedAt: null })
  const user = await Meteor.users.findOneAsync(userId, { fields: { profile: 1 } })
  const mail = educationLinkMail({ firstName: firstNameOf(user), url: `${baseUrl()}/education/verify?token=${encodeURIComponent(token)}`, logoUrl: emailLogoUrl() })
  await Email.sendAsync({ from: FROM, to: address, subject: mail.subject, text: mail.text, html: mail.html })
}

// A person who is not verified now reads pending or review; a verified one renewing keeps verified.
async function markWaiting(user, status, { domain, track }) {
  if (user.education?.status === 'verified') return
  await Meteor.users.updateAsync({ _id: user._id }, { $set: { education: { status, domain, track: track ?? null, source: null, emailHash: null, verifiedAt: null, expiresAt: null, revokedReason: null } } })
}

async function addReview(user, fields, now = Date.now()) {
  await EducationReviews.upsertAsync(
    { userId: user._id, status: 'open' },
    { $set: { ...fields, userId: user._id, status: 'open', createdAt: new Date(now) } },
  )
  await markWaiting(user, 'review', fields)
}

async function grant(userId, education, { action, source, actor }) {
  await Meteor.users.updateAsync({ _id: userId }, { $set: { education } })
  await audit.record({
    scope: 'server', action, target: { type: 'person', id: userId },
    details: { source, ...(education.domain && { domain: education.domain }), ...(education.track && { kind: education.track }) },
    ...(actor && { actor }),
  })
}

/** The person's own answer (Profile › Education, GET /api/v1/education). */
export async function educationStatus(userId, now = Date.now()) {
  const user = await Meteor.users.findOneAsync(userId, { fields: { education: 1, isAnonymous: 1 } })
  if (!user || user.isAnonymous) return null
  const settings = await educationSettings()
  const summary = educatorSummary(user.education, now, { graceDays: settings.graceDays })
  const open = await EducationReviews.findOneAsync({ userId, status: 'open' }, { fields: { _id: 1 } })
  return { ...summary, on: settings.on !== false, inReview: Boolean(open), allowance: summary.active && settings.on !== false ? 'pro' : null }
}

/** The email link's first step: → { sent: true } | { review: true }. Throws the refusal. */
export async function educationStart(userId, { email, attest } = {}, now = Date.now()) {
  notHere()
  const user = userId && (await Meteor.users.findOneAsync(userId, { fields: { education: 1, isAnonymous: 1, profile: 1 } }))
  const settings = await educationSettings()
  const parsed = normalizeEmail(email)
  const hash = parsed ? emailHash(parsed.address) : null
  const lists = await domainLists()
  const found = parsed ? academicDomainOf(parsed.address, lists) : null
  const answer = startCheck({
    user, email, attest, settings, lists, now,
    counts: found?.recognized ? await counts(found.domain, now) : {},
    takenBy: hash && user ? await takenBy(hash, user._id) : null,
    rosterStudent: user ? await rosterStudent(user._id) : false,
  })
  if (!answer.ok) fail(answer)
  if (answer.kind === 'review') {
    await addReview(user, { address: answer.address, domain: answer.domain, track: answer.track, emailHash: answer.emailHash, reason: answer.reason }, now)
    return { review: true, message: EDUCATION_COPY.review }
  }
  await sendLink({ userId: user._id, address: answer.address, domain: answer.domain, track: answer.track, hash: answer.emailHash, now })
  await markWaiting(user, 'pending', answer)
  return { sent: true, message: EDUCATION_COPY.linkSent }
}

/** "My school isn't recognized": → { review: true }. */
export async function educationRequest(userId, input = {}, now = Date.now()) {
  notHere()
  const user = userId && (await Meteor.users.findOneAsync(userId, { fields: { education: 1, isAnonymous: 1 } }))
  const parsed = normalizeEmail(input.email)
  const answer = requestCheck({
    user, input, attest: input.attest, settings: await educationSettings(), lists: await domainLists(), now,
    takenBy: parsed && user ? await takenBy(emailHash(parsed.address), user._id) : null,
    rosterStudent: user ? await rosterStudent(user._id) : false,
  })
  if (!answer.ok) fail(answer)
  await addReview(user, { ...answer.review, reason: 'school-request' }, now)
  return { review: true, message: EDUCATION_COPY.review }
}

/** The link's second step. → the person's status. */
export async function educationConfirm(userId, { token, attest } = {}, now = Date.now()) {
  notHere()
  const user = userId && (await Meteor.users.findOneAsync(userId, { fields: { education: 1, isAnonymous: 1 } }))
  const record = typeof token === 'string' && token.length <= 200 ? await EducationVerifications.findOneAsync({ tokenHash: tokenHash(token) }) : null
  const settings = await educationSettings()
  const answer = confirmCheck({ user, record, attest, settings, now, takenBy: record && user ? await takenBy(record.emailHash, user._id) : null })
  if (!answer.ok) fail(answer)
  // single use: only the first confirm of this token wins
  const used = await EducationVerifications.updateAsync({ _id: record._id, usedAt: null }, { $set: { usedAt: new Date(now) } })
  if (!used) fail({ code: 'used', message: EDUCATION_COPY.used })
  try {
    await grant(user._id, answer.education, { action: 'education.verified', source: 'email-link' })
  } catch (error) {
    // the unique index: another account verified this address in the meantime
    if (error?.code === 11000) fail({ code: 'taken', message: EDUCATION_COPY.taken })
    throw error
  }
  await EducationReviews.removeAsync({ userId: user._id, status: 'open' })
  return educationStatus(user._id, now)
}

/** School sign-in: the account's own linked Google or Microsoft sign-in. */
export async function educationSignIn(userId, { provider, attest } = {}, now = Date.now()) {
  notHere()
  const user = userId && (await Meteor.users.findOneAsync(userId, { fields: { education: 1, isAnonymous: 1, 'services.google': 1, 'services.microsoft': 1 } }))
  const service = provider === 'google' || provider === 'microsoft' ? user?.services?.[provider] : null
  const parsed = normalizeEmail(service?.email)
  const answer = signInCheck({
    user, provider, service, attest, settings: await educationSettings(), lists: await domainLists(), now,
    takenBy: parsed && user ? await takenBy(emailHash(parsed.address), user._id) : null,
    rosterStudent: user ? await rosterStudent(user._id) : false,
  })
  if (!answer.ok) fail(answer)
  // school sign-in counts toward the same day caps as the link: one school's rush, or all of Cloud's,
  // goes to a person at Slatebox (or tomorrow) rather than straight on
  const today = await counts(answer.domain, now)
  const settings = await educationSettings()
  if (today.globalToday >= (settings.perDayGlobal ?? 500)) fail({ code: 'busy', message: EDUCATION_COPY.busy })
  if (today.domainToday >= (settings.perDomainPerDay ?? 20)) {
    await addReview(user, { address: answer.address, domain: answer.domain, track: answer.track, emailHash: answer.emailHash, reason: 'domain-cap' }, now)
    return { ...(await educationStatus(user._id, now)), review: true, message: EDUCATION_COPY.review }
  }
  await EducationVerifications.insertAsync({ userId: user._id, tokenHash: newToken().tokenHash, emailHash: answer.emailHash, domain: answer.domain, track: answer.track, via: provider, createdAt: new Date(now), expiresAt: new Date(now + TOKEN_MS), usedAt: new Date(now) })
  try {
    await grant(user._id, answer.education, { action: 'education.verified', source: provider })
  } catch (error) {
    if (error?.code === 11000) fail({ code: 'taken', message: EDUCATION_COPY.taken })
    throw error
  }
  return educationStatus(user._id, now)
}

// ---------- Admin › Education (server administrators, Cloud only) ----------

async function requireAdmin(userId) {
  notHere()
  if (!userId || !(await isInstanceAdmin(userId))) throw new Meteor.Error('forbidden', 'Server administrators only.')
}
const staff = (userId) => ({ kind: 'person', userId })

async function setDomain(domain, kind, track, by, now = Date.now()) {
  const clean = String(domain || '').trim().toLowerCase().replace(/^@/, '')
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(clean) || clean.length > 200) throw new Meteor.Error('invalid', 'Enter a domain such as school.org.')
  await EducationDomains.upsertAsync({ _id: clean }, { $set: { kind, track: EDUCATION_TRACKS.includes(track) ? track : null, by, at: new Date(now) } })
  await audit.record({ scope: 'server', action: kind === 'allow' ? 'education.domain.added' : 'education.domain.blocked', target: { type: 'domain', id: clean, name: clean }, actor: staff(by) })
  return clean
}

const reviewRow = (row) => ({
  id: row._id, userId: row.userId, address: row.address, domain: row.domain, reason: row.reason,
  schoolName: row.schoolName ?? null, website: row.website ?? null, country: row.country ?? null, track: row.track ?? null, role: row.role ?? null,
  createdAt: row.createdAt?.toISOString?.() ?? null,
})

const personRow = (user, now) => ({
  id: user._id,
  name: [user.profile?.firstName, user.profile?.lastName].filter(Boolean).join(' ') || null,
  email: user.emails?.[0]?.address ?? null,
  ...educatorSummary(user.education, now),
  revokedReason: user.education?.revokedReason ?? null,
})

// Share to Google Classroom in the share dialog, and Classes in the menu (classes): open for a verified educator, an address at a school
// Slatebox recognizes, a class team (a teacher's classes team, organizations.classroom from Classes
// rostering, or a team whose owner is a verified educator) or classroom mode (a rostered student,
// users.classroom.student, or the host of a classroom-mode room; server/rooms, read here by name, not
// imported); behind More ways to share for everyone else (classroom-scope.mjs). Any server, Cloud or
// not: the share link needs no plan. → { show, reason }, never the address or its domain.
export async function classroomHint(userId, slateId = null, now = Date.now()) {
  const user = userId && (await Meteor.users.findOneAsync(userId, { fields: { education: 1, isAnonymous: 1, emails: 1, orgId: 1, classroom: 1, teams: 1 } }))
  if (!user) return { show: false, reason: null, classes: false }
  const { graceDays } = (educationHere() && (await educationSettings())) || {}
  const active = (education) => educationActive(education, now, graceDays === undefined ? undefined : { graceDays })
  const member = user.isAnonymous !== true
  const educator = member && active(user.education)
  const schoolEmail = member && !educator && Boolean(user.emails?.[0]?.address)
    && academicDomainOf(user.emails[0].address, await domainLists()).recognized
  const db = Meteor.users.rawDatabase()
  const askTeam = member && !educator && !schoolEmail && Boolean(user.orgId)
  const classesTeam = askTeam && Boolean(await db.collection('organizations').findOne({ _id: user.orgId, 'classroom.teacherId': { $exists: true } }, { projection: { _id: 1 } }))
  const owner = askTeam && !classesTeam
    // a staffer's educator mode is their own preview: it never makes their teammates a class team
    ? await Meteor.users.findOneAsync({ orgId: user.orgId, isOrgOwner: true, 'education.status': 'verified', 'education.source': { $ne: STAFF_SOURCE } }, { fields: { education: 1 } })
    : null
  const classTeam = classesTeam || (Boolean(owner) && active(owner.education))
  const student = user.classroom?.student === true && !user.classroom?.archivedAt
  const classroomMode = !educator && !schoolEmail && !classTeam && (student || Boolean(await db.collection('rooms').findOne(
    { hostUserId: userId, classroom: true, $or: [{ live: true }, ...(slateId ? [{ slateId }] : [])] },
    { projection: { _id: 1 } },
  )))
  const reason = classroomReason({ educator, schoolEmail, classTeam, classroomMode })
  // Classes in the menu (classesNavShown): these reasons, or a rostered co-teacher; never a student or a guest
  const coTeacher = member && (Array.isArray(user.teams) ? user.teams : []).some((m) => m?.role === 'coteacher' && m.disabled !== true)
  const classes = classesNavShown({ guest: !member, student, reason, coTeacher })
  return { show: Boolean(reason), reason, classes }
}

// Educator mode for Slatebox staff (staff-mode.mjs): on, the education record a verified teacher has (source
// staff, a year, slatebox.com), the one there was kept in users.educationStaffPrev; off, that one put back
// exactly (or none). Only an account whose verified primary address is @slatebox.com, read here on every call.
// Cloud only, like the rest of education. Each change is in the activity log (education.staffToggle).
export async function educationStaffMode(userId, { on, track = null } = {}, now = Date.now()) {
  notHere()
  const user = userId && (await Meteor.users.findOneAsync(userId, { fields: { emails: 1, isAnonymous: 1, isDisabled: 1, classroom: 1, education: 1, educationStaffPrev: 1 } }))
  const answer = staffModeChange(user || null, { on, track }, now)
  if (!answer.ok) fail(answer)
  await applyStaffChange(user._id, answer)
  if (answer.changed) {
    await audit.record({ scope: 'server', action: 'education.staffToggle', target: { type: 'person', id: user._id }, details: { mode: answer.on ? 'on' : 'off', source: STAFF_SOURCE, ...(answer.track && { kind: answer.track }) } })
  }
  return { ...(await educationStatus(user._id, now)), staffMode: answer.on }
}

// Writes a staff-mode change. A turn-off only lands while the record is still the staff one (selector), so a
// real verification made meanwhile is never overwritten.
async function applyStaffChange(userId, answer) {
  const modifier = { ...(answer.set && { $set: answer.set }), ...(answer.unset && { $unset: answer.unset }) }
  if (!Object.keys(modifier).length) return 0
  const selector = answer.on ? { _id: userId } : { _id: userId, 'education.source': STAFF_SOURCE }
  try {
    return await Meteor.users.updateAsync(selector, modifier)
  } catch (error) {
    // the record put back holds a school address another account verified meanwhile: none, rather than two
    if (error?.code !== 11000) throw error
    return Meteor.users.updateAsync(selector, { $unset: { education: '', educationStaffPrev: '' } })
  }
}

// Educator mode lasts only while the account is eligible (staff-mode.mjs staffModeLapsed): once its primary
// address is no longer a verified @slatebox.com one (changed, unverified, removed by a team admin or SCIM), or
// the account is turned off or becomes a student, the server turns it off, putting back the record there was.
// Watched on every server (a handful of staff accounts), checked again at sign-in; metering also refuses a
// lapsed staff record at use (metering/meteor.js educatorNow).
const STAFF_WATCH_FIELDS = { emails: 1, isAnonymous: 1, isDisabled: 1, classroom: 1, education: 1, educationStaffPrev: 1 }
export async function revertLapsedStaffMode(userId) {
  const user = typeof userId === 'string' && (await Meteor.users.findOneAsync(userId, { fields: STAFF_WATCH_FIELDS }))
  const answer = user && staffModeRevert(user)
  if (!answer) return false
  const done = await applyStaffChange(user._id, answer)
  if (done) {
    await audit.record({ scope: 'server', action: 'education.staffToggle', target: { type: 'person', id: user._id }, actor: { kind: 'system' }, via: 'system', details: { mode: 'off', source: STAFF_SOURCE, reason: 'not-eligible' } })
  }
  return Boolean(done)
}
const revertQuietly = (userId) => { revertLapsedStaffMode(userId).catch((error) => console.warn('[education] staff mode revert', error?.message)) } // eslint-disable-line no-console
Accounts.onLogin(({ user }) => {
  if (user?._id && isStaffMode(user.education)) revertQuietly(user._id)
})

Meteor.methods({
  async [M.staffMode](input) {
    check(input, { on: Boolean, track: Match.Maybe(Match.OneOf(...EDUCATION_TRACKS)) })
    return educationStaffMode(this.userId, input)
  },
  async [M.classroomHint]({ slateId = null } = {}) {
    check(slateId, Match.Maybe(String))
    return classroomHint(this.userId, slateId)
  },
  async [M.status]() {
    if (!educationHere()) return { status: 'none', active: false, here: false }
    return { ...(await educationStatus(this.userId)), here: true }
  },
  async [M.start](input) {
    check(input, { email: String, attest: Boolean })
    return educationStart(this.userId, input)
  },
  async [M.confirm](input) {
    check(input, { token: String, attest: Boolean })
    return educationConfirm(this.userId, input)
  },
  async [M.signIn](input) {
    check(input, { provider: Match.OneOf('google', 'microsoft'), attest: Boolean })
    return educationSignIn(this.userId, input)
  },
  async [M.request](input) {
    check(input, { email: String, schoolName: String, website: String, country: Match.Maybe(String), track: Match.Maybe(String), role: Match.Maybe(String), attest: Boolean })
    return educationRequest(this.userId, input)
  },

  async [M.adminQueue]() {
    await requireAdmin(this.userId)
    const rows = await EducationReviews.find({ status: 'open' }, { sort: { createdAt: 1 }, limit: 200 }).fetchAsync()
    return rows.map(reviewRow)
  },
  // approve: the school is added (an unknown one) and the link goes to the address; deny: the
  // person is told, and blockDomain adds the domain to the deny list.
  async [M.adminDecide]({ id, approve, blockDomain = false, track = null } = {}) {
    check(id, String)
    check(approve, Boolean)
    check(blockDomain, Boolean)
    check(track, Match.Maybe(String))
    await requireAdmin(this.userId)
    const row = await EducationReviews.findOneAsync({ _id: id, status: 'open' })
    if (!row) throw new Meteor.Error('not-found', 'That request was already decided.')
    const now = Date.now()
    const user = await Meteor.users.findOneAsync(row.userId, { fields: { profile: 1, education: 1 } })
    if (approve) {
      if (row.reason === 'school-request') await setDomain(row.domain, 'allow', track || row.track, this.userId, now)
      if (await takenBy(row.emailHash, row.userId)) throw new Meteor.Error('taken', EDUCATION_COPY.taken)
      await sendLink({ userId: row.userId, address: row.address, domain: row.domain, track: track || row.track, hash: row.emailHash, now })
      if (user) await markWaiting(user, 'pending', { domain: row.domain, track: track || row.track })
    } else {
      if (blockDomain) await setDomain(row.domain, 'deny', null, this.userId, now)
      if (user?.education?.status === 'review') await Meteor.users.updateAsync({ _id: row.userId }, { $set: { 'education.status': 'denied' } })
      const to = row.address
      const mail = educationDecisionMail({ firstName: firstNameOf(user), url: `${baseUrl()}/profile?tab=education`, logoUrl: emailLogoUrl() })
      await Email.sendAsync({ from: FROM, to, subject: mail.subject, text: mail.text, html: mail.html })
    }
    // the address is kept only until the decision
    await EducationReviews.updateAsync({ _id: id }, { $set: { status: approve ? 'approved' : 'denied', decidedBy: this.userId, decidedAt: new Date(now) }, $unset: { address: '' } })
    // the decision itself is in the activity log, like a grant or a revoke (never the address)
    await audit.record({ scope: 'server', action: approve ? 'education.review.approved' : 'education.review.denied', target: { type: 'person', id: row.userId }, actor: staff(this.userId), details: { domain: row.domain, ...(blockDomain && !approve && { blocked: true }) } })
    return { decided: true }
  },
  async [M.adminSearch]({ q = '', status = 'verified' } = {}) {
    check(q, String)
    check(status, Match.OneOf('verified', 'review', 'pending', 'revoked', 'lapsed', 'denied', 'any'))
    await requireAdmin(this.userId)
    const text = q.trim().slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const re = text ? { $regex: text, $options: 'i' } : null
    const selector = {
      ...(status === 'any' ? { education: { $exists: true } } : { 'education.status': status }),
      // Slatebox staff's educator mode is a preview, never a teacher to review or count
      'education.source': { $ne: STAFF_SOURCE },
      ...(re && { $or: [{ 'emails.0.address': re }, { 'profile.firstName': re }, { 'profile.lastName': re }, { 'education.domain': re }] }),
    }
    const now = Date.now()
    const rows = await Meteor.users.find(selector, { fields: { profile: 1, emails: 1, education: 1 }, limit: 100, sort: { 'education.verifiedAt': -1 } }).fetchAsync()
    return rows.map((row) => personRow(row, now))
  },
  // A grant by hand: a year, source admin (the 2 or 3 people the old flags covered are granted again this way).
  async [M.adminGrant]({ userId, track, domain = null } = {}) {
    check(userId, String)
    check(track, Match.OneOf(...EDUCATION_TRACKS))
    check(domain, Match.Maybe(String))
    await requireAdmin(this.userId)
    const now = Date.now()
    const settings = await educationSettings()
    const user = await Meteor.users.findOneAsync(userId, { fields: { _id: 1, isAnonymous: 1 } })
    if (!user || user.isAnonymous) throw new Meteor.Error('not-found', 'No such account.')
    const education = verifiedRecord({ track, domain: domain ? domain.trim().toLowerCase().slice(0, 200) : null, hash: null, source: 'admin', settings, now })
    await grant(userId, education, { action: 'education.granted', source: 'admin', actor: staff(this.userId) })
    return personRow({ ...user, education }, now)
  },
  async [M.adminRevoke]({ userId, reason } = {}) {
    check(userId, String)
    check(reason, String)
    await requireAdmin(this.userId)
    const why = reason.trim().slice(0, 120)
    if (!why) throw new Meteor.Error('reason', 'Say why, in a few words.')
    const done = await Meteor.users.updateAsync({ _id: userId, education: { $exists: true } }, { $set: { 'education.status': 'revoked', 'education.revokedReason': why } })
    if (!done) throw new Meteor.Error('not-found', 'That account has no education access.')
    await audit.record({ scope: 'server', action: 'education.revoked', target: { type: 'person', id: userId }, actor: staff(this.userId), details: { reason: why } })
    return { revoked: true }
  },
  async [M.adminDomains]() {
    await requireAdmin(this.userId)
    const rows = await EducationDomains.find({}, { sort: { _id: 1 }, limit: 1000 }).fetchAsync()
    return rows.map((row) => ({ domain: row._id, kind: row.kind, track: row.track ?? null, at: row.at?.toISOString?.() ?? null }))
  },
  async [M.adminSetDomain]({ domain, kind, track = null } = {}) {
    check(domain, String)
    check(kind, Match.OneOf('allow', 'deny', 'remove'))
    check(track, Match.Maybe(String))
    await requireAdmin(this.userId)
    if (kind === 'remove') {
      await EducationDomains.removeAsync({ _id: domain.trim().toLowerCase() })
      return { removed: true }
    }
    return { domain: await setDomain(domain, kind, track, this.userId) }
  },
})

// A person typing, never a loop: links and requests are few; reads a little more.
const LIMITS = { [M.staffMode]: 10, [M.start]: 5, [M.request]: 3, [M.confirm]: 10, [M.signIn]: 5, [M.status]: 30, [M.classroomHint]: 30 }
for (const [name, count] of Object.entries(LIMITS)) {
  DDPRateLimiter.addRule({ type: 'method', name, userId: (userId) => Boolean(userId) }, count, 60_000)
}
for (const name of [M.start, M.request, M.confirm, M.signIn]) {
  // and per hour, so a script cannot walk addresses
  DDPRateLimiter.addRule({ type: 'method', name, userId: (userId) => Boolean(userId) }, 20, 3_600_000)
}

// The yearly step: a reminder before the renewal date, then the lapse after the grace days. Each
// write is conditional, so two servers running it at once remind and lapse once.
async function yearlySweep(now = Date.now()) {
  if (!educationHere()) return
  const settings = await educationSettings()
  const due = new Date(now + (settings.reminderDays ?? 30) * DAY_MS).getTime()
  const rows = await Meteor.users.find({ 'education.status': 'verified', 'education.source': { $ne: STAFF_SOURCE }, 'education.expiresAt': { $lte: due } }, { fields: { education: 1, emails: 1, profile: 1 }, limit: 500 }).fetchAsync()
  for (const user of rows) {
    const step = yearlyStep(user.education, settings, now)
    if (step === 'lapse') {
      const done = await Meteor.users.updateAsync({ _id: user._id, 'education.status': 'verified', 'education.expiresAt': user.education.expiresAt }, { $set: { 'education.status': 'lapsed' } })
      if (done) await audit.record({ scope: 'server', action: 'education.lapsed', target: { type: 'person', id: user._id }, actor: { kind: 'system' }, via: 'system' })
    } else if (step === 'remind') {
      const done = await Meteor.users.updateAsync({ _id: user._id, 'education.status': 'verified', 'education.remindedAt': null }, { $set: { 'education.remindedAt': now } })
      const to = user.emails?.[0]?.address
      if (done && to) {
        const mail = educationReminderMail({ firstName: firstNameOf(user), renewsBy: new Date(Number(user.education.expiresAt)), url: `${baseUrl()}/profile?tab=education`, logoUrl: emailLogoUrl() })
        await Email.sendAsync({ from: FROM, to, subject: mail.subject, text: mail.text, html: mail.html }).catch(() => {})
      }
    }
  }
}

Meteor.startup(async () => {
  const verifications = EducationVerifications.rawCollection()
  await verifications.createIndex({ tokenHash: 1 }, { unique: true }).catch(() => {})
  await verifications.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }).catch(() => {})
  await verifications.createIndex({ domain: 1, createdAt: 1 }).catch(() => {})
  await EducationReviews.rawCollection().createIndex({ status: 1, createdAt: 1 }).catch(() => {})
  await EducationReviews.rawCollection().createIndex({ userId: 1, status: 1 }).catch(() => {})
  const users = Meteor.users.rawCollection()
  // one school address verifies one account
  await users.createIndex({ 'education.emailHash': 1 }, { unique: true, partialFilterExpression: { 'education.status': 'verified', 'education.emailHash': { $type: 'string' } }, name: 'education_one_address' }).catch(() => {})
  await users.createIndex({ 'education.status': 1, 'education.expiresAt': 1 }).catch(() => {})
  // the few staff accounts in educator mode, for the watch below
  await users.createIndex({ 'education.source': 1 }, { partialFilterExpression: { 'education.source': STAFF_SOURCE }, name: 'education_staff_mode' }).catch(() => {})
  if (!educationHere()) return
  // staff educator mode: turned off the moment an account stops being eligible (revertLapsedStaffMode); the
  // first pass (added) covers what changed while this server was down
  await Meteor.users.find({ 'education.source': STAFF_SOURCE }, { fields: STAFF_WATCH_FIELDS })
    .observeChangesAsync({ added: revertQuietly, changed: revertQuietly })
    .catch((error) => console.warn('[education] staff mode watch', error?.message)) // eslint-disable-line no-console
  // once an hour; the first run a few minutes after start
  singleton('education.yearlySweep', 3600_000, () => yearlySweep().catch(() => {}), { firstAfterMs: 5 * 60_000 })
})

export const educationService = {
  here: educationHere,
  status: educationStatus,
  staffMode: educationStaffMode,
  start: educationStart,
  request: educationRequest,
}

