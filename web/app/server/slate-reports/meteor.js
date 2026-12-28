// Reports of a slate on this server (core.mjs): its collections, the service on the real stores, the page's methods,
// the daily mail and the sweep. Off until settings.public.slateReports.on is true: then nothing shows and nothing is stored.
// The limits are settings.slateReports, checked here at start (a wrong value stops it). docs/slate-reports.md.
//
// Reused, not made again: the public courses' caps and address hashes, the trash (a hidden slate is a row of it), the
// administrators' bell and mail (metering/meteor.js), the slate rule (common/slate-open-role.mjs).
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { Random } from 'meteor/random'
import { Email } from 'meteor/email'
import { check, Match } from 'meteor/check'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import CONSTANTS from '../../imports/api/common/constants'
import { AgentSuggestions, APILinks, LibraryEvents, LibraryItems, LoginLinks, Messages, SlateAccess, SlateApiTokens, Slates } from '../../imports/api/common/models'
import { checkText } from '../../imports/api/common/learn/course-policy.mjs'
import { isStudentAccount } from '../../imports/api/common/classroom.mjs'
import { shownName } from '../../imports/api/common/person-name.mjs'
import { socialIdentityOfNewUser } from '../../imports/api/common/social-signin.mjs'
import { reasonLabel, resolveSlateReports, slateReportsOn } from '../../imports/api/common/slate-reports/model.mjs'
import { SLATE_REPORT_METHODS, slateReportsHere } from '../../imports/api/common/slate-reports/offer.mjs'
import { SWITCHED_INDEXES } from '../indexes/all.mjs'
import { ensureDeclaredIndexes } from '../indexes/meteor'
import { drawnSlate } from '../actions/slate-view.mjs'
import { audit } from '../audit/recorder.mjs'
import { blocks } from '../blocks/meteor'
import { openSlateRole } from '../common/slate-open-role.mjs'
import { deleteStoredFile, storedFileBase, storedFileKey } from '../common/fileStore'
import { moveStoredFile, storedFileThere } from '../common/set-aside'
import { heldKey } from '../common/stored-file-headers.mjs'
import { slateSvgInTime } from '../common/slate-export.mjs'
import { slatePicture } from '../common/slate-picture.mjs'
import { attachedTo } from './attached.mjs'
import { pictureBounds } from '../common/slate-export-svg.mjs'
import { PUBLIC_MAIL_PROVIDERS } from '../education/domains.mjs'
import { emailLogoUrl } from '../email/setup'
import { firstNameOf } from '../email/templates.mjs'
import { publicCourseCaps } from '../learn/public-caps-meteor'
import { isLibraryReviewer } from '../library/meteor'
import { KEEP_DAYS } from '../metering/address-store.mjs'
import { addressHash as hashOf } from '../metering/address-store-meteor'
import { addressBucket, widerBucket } from '../metering/client-address.mjs'
import { alertAs, callerAddress, meterSettings, tellPeople } from '../metering/meteor'
import { publishedDeckOf } from '../methods/presentations'
import { setCheckingReader, slateOpenStores } from '../methods/slates'
import { Passkeys } from '../passkeys/meteor'
import { addRemovalHooks } from '../removal-hooks.mjs'
import { staffReach } from '../roster/staff-reach-meteor'
import { disableModifier, enableModifier } from '../scim/deprovision.mjs'
import { singleton } from '../singleton'
import { revokeCredentials } from '../sso/accounts.mjs'
import { activeMemberships, isMemberOf } from '../teams/memberships.mjs'
import { SlateTrash, trash } from '../trash/meteor'
import { uploadRemoval } from '../upload-removal'
import { createSlateReports } from './core.mjs'
import { createSlateFiles } from './files.mjs'
import { joinedAlert, ownerLine, ownerMail, reportAlertMail } from './mail.mjs'
import { slateWords, suggestedWords } from './words.mjs'
import { PUT_OUT } from '../connections/why.mjs'

slateReportsOn(Meteor.settings)
const config = resolveSlateReports(Meteor.settings.slateReports)

export const SlateReports = new Mongo.Collection('slateReports')
export const SlateReportCases = new Mongo.Collection('slateReportCases')
/** Two rows: who closed a slate today by saying a child is at risk, and when the administrators were told (core.mjs). */
export const SlateReportState = new Mongo.Collection('slateReportState')

const DAY = 24 * 3600_000
/** Whose moderation turned an account off (users.disabledBy): SCIM never turns such an account on again. */
export const DISABLED_BY_MODERATION = 'moderation'
export const ADMIN_PAGE = '/admin/library?tab=slates'
const users = () => Meteor.users.rawCollection()
const raw = (name) => Slates.rawDatabase().collection(name)
const mailAvailable = () => Boolean(process.env.MAIL_URL || Meteor.settings.packages?.email?.service)
const origin = () => String(Meteor.settings.public?.baseUrl || Meteor.absoluteUrl()).replace(/\/+$/, '')
const adminAddress = async () => config.mailTo || Meteor.settings.metering?.alertEmail || (await meterSettings()).alertEmail || null

const ACCOUNT = { createdAt: 1, isAnonymous: 1, isDisabled: 1, disabledBy: 1, emails: 1, orgId: 1, isOrgOwner: 1, teams: 1, 'classroom.student': 1, 'profile.firstName': 1, 'profile.lastName': 1, 'services.google': 1, 'services.github': 1, 'services.microsoft': 1 }
async function accountsOf(ids) {
  const wanted = [...new Set(ids.filter((id) => typeof id === 'string' && id))]
  const rows = wanted.length ? await users().find({ _id: { $in: wanted } }, { projection: ACCOUNT }).toArray() : []
  return new Map(rows.map((user) => {
    const email = user.emails?.[0]?.address || ''
    const domain = email.split('@')[1]?.toLowerCase() || null
    return [user._id, {
      createdAt: user.createdAt, isAnonymous: user.isAnonymous === true, isDisabled: user.isDisabled === true, disabledBy: user.disabledBy || null,
      confirmed: Boolean(user.emails?.some((one) => one.verified === true)) || socialIdentityOfNewUser(user)?.verified === true,
      orgIds: activeMemberships(user).map((m) => m.orgId), domain: domain && !PUBLIC_MAIL_PROVIDERS.includes(domain) ? domain : null,
      student: isStudentAccount(user), name: user.isAnonymous ? '' : shownName(user), email,
    }]
  }))
}

// The person as the slate rule reads them.
const personOf = (principal) => (principal?.userId ? Meteor.users.findOneAsync({ _id: principal.userId }) : null)
const isKey = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(value)
const linkKey = (value) => (typeof value === 'string' && value.length <= 128 ? value : null)

// Whether this person opens this slate now by one rule or the other: the canvas's own (slates.open), or a presentation its
// owner published, which anyone may play. `stores` finds slates, or the kept slates that are being checked. inPage: a person
// asks from a page, so the project link they came by before counts too (projects/arrivals.mjs), as it does for the canvas.
async function opens(stores, principal, { key, projectKey = null, presenting = false, inPage = false }) {
  if (!isKey(key)) return null
  const user = await personOf(principal)
  const opened = await openSlateRole(stores, key, user, { projectKey: linkKey(projectKey), inPage: inPage === true })
  if (opened?.slate) return opened.slate
  if (!presenting) return null
  const slate = await stores.findSlate({ shareId: key })
  if (!slate || (user && await blocks.apart(user._id, slate.userId))) return null
  return (await publishedDeckOf(slate)) ? slate : null
}

// The slates that are being checked, as the slate rule finds one: by its own id, share id or url name, in the trash's store.
const inChecking = (query) => {
  const under = (one) => Object.fromEntries(Object.entries(one).map(([path, value]) => (path === '_id' || path === 'shareId' ? [path, value] : [`slate.${path}`, value])))
  return { checking: { $exists: true }, ...(query.$or ? { $or: query.$or.map(under) } : under(query)) }
}
const checkedStores = { ...slateOpenStores, findSlate: async (query) => (await SlateTrash.rawCollection().findOne(inChecking(query)))?.slate ?? null }
async function openChecked(principal, { key, projectKey = null, presenting = false, inPage = false }) {
  if (!isKey(key)) return null
  let row = await SlateTrash.rawCollection().findOne(inChecking({ $or: [{ shareId: key }, { 'options.url_name': key }] }), { projection: { slate: 0 } })
  if (!row) {
    // an invitation's key
    const grant = await SlateAccess.findOneAsync({ accessKey: key }, { fields: { slateId: 1 } })
    row = grant && await SlateTrash.rawCollection().findOne(inChecking({ _id: grant.slateId }), { projection: { slate: 0 } })
  }
  if (!row) return null
  const mine = Boolean(principal?.userId) && row.userId === principal.userId
  return { row, opens: mine || Boolean(await opens(checkedStores, principal, { key, projectKey, presenting, inPage })) }
}

// A slate in a class's project (server/roster): the class and who teaches it.
async function classOf(slate) {
  if (!slate?.projectId) return null
  const classId = await staffReach.classOfProject(slate.projectId)
  const row = classId && await raw('rosterClasses').findOne({ _id: classId }, { projection: { teacherUserId: 1, name: 1, title: 1 } })
  return row ? { classId, name: row.name || row.title || '', teacherIds: row.teacherUserId ? [row.teacherUserId] : [] } : null
}
async function sameTeam(userId, slate) {
  if (slate.orgId && isMemberOf(await users().findOne({ _id: userId }, { projection: { orgId: 1, isOrgOwner: 1, teams: 1 } }), slate.orgId)) return true
  return blocks.together(userId, slate.userId)
}

const network = (bucket) => (/^\d+\.\d+\.\d+\.\d+$/.test(bucket || '') ? `${bucket.split('.').slice(0, 3).join('.')}.0/24` : widerBucket(bucket))
async function hashes(address) {
  const bucket = addressBucket(address)
  const wide = network(bucket)
  return { addressHash: await hashOf('report', bucket), networkHash: wide ? await hashOf('report', wide) : null }
}

/**
 * The one place for an automatic look at a public slate. Now: its words through the course policy's blocked patterns, when
 * somebody reports it as harmful. No model reads a slate. One that does belongs here for a reported slate, and calls
 * slateReports.queue for one nobody reported, which only puts it in the administrators' queue.
 */
const confirmHarmful = async ({ slate }) => checkText(slateWords(slate), { mode: 'content' }).verdict === 'blocked'

// What everyone who opens the slate reads: its words, and what an agent suggested on it that waits for somebody to keep.
async function words(slate) {
  const waiting = suggestedWords(await AgentSuggestions.rawCollection().find({ slateId: slate._id }).toArray())
  return waiting ? `Suggested by an agent, and nobody kept it yet:\n${waiting}\n\nOn the slate:\n${slateWords(slate)}` : slateWords(slate)
}

// (with its drawings, as an export has them; its photos are not in it: attached)
async function picture(slate) {
  const view = await slatePicture(drawnSlate(slate))
  const frame = pictureBounds(view)
  return frame ? slateSvgInTime(view, { frame }, { deadline: Date.now() + 20_000, maxBytes: 4 * 1024 * 1024 }) : null
}

// What the drawing leaves out: an administrator opens each photo and file on its own.
const attached = (slate, aside) => attachedTo(slate, { base: storedFileBase(), aside })

// What its owner published in the library from the slate: hidden with it, and only that comes back with it.
const library = {
  async hide({ slateId, shareId, ownerId }) {
    if (!shareId || !ownerId) return
    const items = LibraryItems.rawCollection()
    const rows = await items.find({ sourceShareId: shareId, authorId: ownerId, status: 'published', origin: { $ne: 'builtin' }, kind: { $ne: 'course' } }, { projection: { _id: 1, listing: 1 } }).toArray()
    for (const row of rows) {
      await items.updateOne({ _id: row._id, status: 'published' }, { $set: { status: 'hidden', hiddenBySlate: slateId, updatedAt: new Date(), ...(row.listing && { 'listing.hiddenAt': new Date() }) } })
      await LibraryEvents.rawCollection().insertOne({ _id: Random.id(), itemId: row._id, at: new Date(), actor: { kind: 'system', name: 'Slatebox' }, type: 'hidden', message: 'The slate it was made from is being checked.' })
    }
  },
  async show({ slateId }) {
    const items = LibraryItems.rawCollection()
    await items.updateMany({ hiddenBySlate: slateId, status: 'hidden' }, { $set: { status: 'published', updatedAt: new Date() } })
    await items.updateMany({ hiddenBySlate: slateId }, { $unset: { hiddenBySlate: '', 'listing.hiddenAt': '' } })
  },
}

// What a removed slate alone used in the file store (files.mjs). A server without the file keys index yet waits and tries again.
const settleFiles = createSlateFiles({
  collection: raw, checked: trash.checked, removeNow: uploadRemoval.removeNow, uncache: uploadRemoval.uncache, there: storedFileThere, move: moveStoredFile, remove: deleteStoredFile,
  newKey: (key) => heldKey(key, Random.id(32)), base: storedFileBase, keyOf: storedFileKey,
})

const credentials = { apiTokens: SlateApiTokens, loginLinks: LoginLinks, apiLinks: APILinks, passkeys: Passkeys }
async function suspend(userId) {
  const { $set } = disableModifier()
  const done = await users().updateOne({ _id: userId, isDisabled: { $ne: true } }, { $set: { ...$set, disabledBy: DISABLED_BY_MODERATION } })
  // (their passkeys stay for the day the account is turned on again: nothing signs in to it until then)
  await revokeCredentials(credentials, userId, Date.now(), { keepPasskeys: true, because: PUT_OUT })
  return done.modifiedCount > 0
}
const reinstate = async (userId) => (await users().updateOne({ _id: userId, disabledBy: DISABLED_BY_MODERATION }, enableModifier())).modifiedCount > 0

async function tellAdministrators({ slateId, name, reason, child, why, again }) {
  const what = child ? 'A child is at risk, somebody says' : reason ? reasonLabel(reason) : 'An automatic check found something'
  await alertAs({
    key: `slate-report:${slateId}`,
    text: why ? `A reported slate is closed until you decide: "${name}"` : `A slate was reported: "${name}"`,
    details: `${what}.${why === 'reports' ? ' Several people reported it.' : ''}${again ? ' It was reported before, and a person found nothing wrong then.' : ''}`,
    url: ADMIN_PAGE,
  }, { mail: reportAlertMail, to: config.mailTo })
}

const tellJoined = (said) => alertAs({ key: `slate-reports-more:${new Date().toISOString().slice(0, 16)}`, ...joinedAlert(said), url: ADMIN_PAGE },
  { mail: (input) => reportAlertMail(input, { headline: 'More slates were reported' }), to: config.mailTo })

// The address our email to an owner goes to, or null: a guest, a student and a server without mail have only the bell.
const mailTo = (user) => {
  const to = user?.emails?.[0]?.address
  return to && !user.isAnonymous && !isStudentAccount(user) && !/\.invalid$/i.test(to) && mailAvailable() ? to : null
}
const OWNER_FIELDS = { emails: 1, isAnonymous: 1, classroom: 1, 'profile.firstName': 1 }
const canReply = async (userId) => Boolean(mailTo(await Meteor.users.findOneAsync({ _id: userId }, { fields: OWNER_FIELDS })) && await adminAddress())

async function tellOwner({ userId, slateId, name, kind, reason, message, wasRemoved = false }) {
  const user = await Meteor.users.findOneAsync({ _id: userId }, { fields: OWNER_FIELDS })
  if (!user) return
  const row = await SlateReportCases.findOneAsync({ _id: slateId }, { fields: { shareId: 1 } })
  const line = ownerLine({ kind, name })
  if (line) {
    await Messages.insertAsync({
      timestamp: Date.now(), userId, text: line, read: false, priority: 5, type: CONSTANTS.messageTypes.system,
      ...(row?.shareId && { action: { type: CONSTANTS.messageActionTypes.link, url: kind === 'restored' ? `/canvas/${row.shareId}` : `/checking/${row.shareId}` } }),
    })
  }
  const to = mailTo(user)
  if (!to) return
  const replyTo = await adminAddress()
  const mail = ownerMail({ kind, name, reason, message, wasRemoved, firstName: firstNameOf(user), url: row?.shareId ? `${origin()}/canvas/${row.shareId}` : null, canReply: Boolean(replyTo), logoUrl: emailLogoUrl() })
  await Email.sendAsync({ from: Meteor.settings.mailFrom || 'no-reply@slatebox.com', to, ...(replyTo && { replyTo }), subject: mail.subject, text: mail.text, html: mail.html })
}

const tellTeachers = ({ slateId, teacherIds, name, className, hidden, fromClass }) => tellPeople(teacherIds, {
  key: `slate-report-class:${slateId}`,
  text: hidden ? `A slate in your class ${className} is closed while an administrator looks at it: "${name}"` : `${fromClass ? `Somebody in your class ${className} reported a slate` : `Somebody reported a slate in your class ${className}`}: "${name}"`,
  url: '/classes#reported',
})

export const slateReports = createSlateReports({
  reports: SlateReports.rawCollection(), cases: SlateReportCases.rawCollection(), state: SlateReportState.rawCollection(), trash, blocks, newId: () => Random.id(), config, on: slateReportsHere,
  openSlate: (principal, input) => opens(slateOpenStores, principal, input), openChecked,
  findSlate: (slateId) => Slates.rawCollection().findOne({ _id: slateId }),
  isAdministrator: isLibraryReviewer, accountsOf, sameTeam, classOf, teaches: (userId, classId) => staffReach.teaches(userId, classId), inClass: (userId, classId) => staffReach.inClass(userId, classId),
  takeReport: (who) => publicCourseCaps.takeReport(who), hashes, confirmHarmful, library, settleFiles, suspend, reinstate, picture, attached, words,
  async trashSlate(slate, by) {
    const row = await trash.put(slate, { by })
    if (row) await audit.record({ action: 'slate.deleted', target: { type: 'slate', id: slate.shareId || slate._id, name: row.name }, slateId: slate.shareId || slate._id, ...(slate.orgId && { orgId: slate.orgId }) })
  },
  tellAdministrators, tellJoined, tellOwner, tellTeachers, canReply,
})

setCheckingReader((principal, where) => slateReports.closed(principal, where))

// ---------- the page's methods ----------
const M = SLATE_REPORT_METHODS
async function caller(userId) {
  const user = userId && await Meteor.users.findOneAsync({ _id: userId }, { fields: { isAnonymous: 1 } })
  return user ? { userId, kind: user.isAnonymous ? 'guest' : 'user' } : null
}
// these are asked by the slate's own page: said here, whatever the page sends
const inPage = (input) => ({ ...input, inPage: true })
const Where = { key: String, projectKey: Match.Maybe(Match.OneOf(String, null)), presenting: Match.Maybe(Boolean) }
const answer = (run) => async function method(input = {}) {
  try {
    return await run(await caller(this.userId), input)
  } catch (error) {
    throw error?.code && error?.status ? new Meteor.Error(error.code, error.message, error.details) : error
  }
}
Meteor.methods({
  [M.may]: answer((who, input) => { check(input, Match.ObjectIncluding(Where)); return slateReports.may(who, inPage(input)) }),
  [M.report]: answer((who, input) => {
    check(input, Match.ObjectIncluding({ ...Where, reason: String, note: Match.Maybe(String), child: Match.Maybe(Boolean), block: Match.Maybe(Boolean) }))
    return slateReports.report(who, inPage(input), { address: callerAddress() })
  }),
  [M.closed]: answer((who, input) => { check(input, Match.ObjectIncluding(Where)); return slateReports.closed(who, inPage(input)) }),
  [M.waiting]: answer((who) => slateReports.waiting(who)),
  [M.list]: answer((who, input) => { check(input, Match.ObjectIncluding({ tab: Match.Maybe(String) })); return slateReports.list(who, input) }),
  [M.open]: answer((who, input) => { check(input, Match.ObjectIncluding({ slateId: String })); return slateReports.open(who, input) }),
  [M.decide]: answer((who, input) => {
    check(input, Match.ObjectIncluding({ slateId: String, action: String, reason: Match.Maybe(String), message: Match.Maybe(String), reinstate: Match.Maybe(Boolean) }))
    return slateReports.decide(who, input)
  }),
  [M.forTeacher]: answer((who) => slateReports.forTeacher(who)),
  [M.teacherDecide]: answer((who, input) => { check(input, Match.ObjectIncluding({ slateId: String, action: String })); return slateReports.teacherDecide(who, input) }),
  [M.blocked]: answer((who) => (who ? blocks.list(who.userId) : [])),
  [M.unblock]: answer((who, input) => { check(input, Match.ObjectIncluding({ id: String })); return who ? blocks.undo(who.userId, input.id) : false }),
})
const named = new Set(Object.values(M))
DDPRateLimiter.addRule({ type: 'method', name: (name) => named.has(name), connectionId: () => true }, 60, 60_000)
DDPRateLimiter.addRule({ type: 'method', name: M.report, connectionId: () => true }, 10, 60_000)
DDPRateLimiter.addRule({ type: 'method', name: M.report, clientAddress: () => true }, 30, 60_000)

// A slate deleted for good, an account that is deleted, and a guest who saved their work into one (methods/guest-handover.js).
addRemovalHooks({ slatesRemoved: (ids) => slateReports.slatesGone(ids), accountRemoved: (userId) => slateReports.forget(userId) })
export const handOverGuestReports = (fromId, toId) => slateReports.move(fromId, toId)

/** What is kept ends: reports and decisions 12 months after the decision, the hashes of addresses after KEEP_DAYS. */
export async function endOldReports() {
  await slateReports.sweep()
  await SlateReports.rawCollection().updateMany({ $or: [{ addressHash: { $gt: '' } }, { networkHash: { $gt: '' } }], at: { $lt: new Date(Date.now() - KEEP_DAYS * DAY) } }, { $set: { addressHash: null, networkHash: null } })
}
// once a day, how many wait; the first two reasons were told at once
async function tellDigest() {
  const waiting = await slateReports.digest()
  if (!waiting) return
  await alertAs({ key: `slate-reports:${new Date().toISOString().slice(0, 10)}`, text: `${waiting.total} reported ${waiting.total === 1 ? 'slate waits' : 'slates wait'} for a decision`, details: waiting.late ? `${waiting.late} for more than a day.` : null, url: ADMIN_PAGE },
    { mail: reportAlertMail, to: config.mailTo })
}

/** The periodic work: all of it while reporting is on; off, only the ends, and only where something was reported before. */
export async function startReportTimers(every = singleton) {
  const on = slateReportsHere()
  if (on) {
    ensureDeclaredIndexes({ name: 'slate-report-indexes', specs: SWITCHED_INDEXES.slateReports }) // only now that this is on
    every('slateReports.digest', DAY, tellDigest, { firstAfterMs: 20 * 60_000 })
    // the joined message goes once an hour at most (core.mjs flushAlerts); this only looks whether one is due
    every('slateReports.joined', 5 * 60_000, () => slateReports.flushAlerts(), { firstAfterMs: 5 * 60_000 })
  }
  if (on || await SlateReportCases.findOneAsync({}, { fields: { _id: 1 } })) every('slateReports.sweep', 3600_000, endOldReports, { firstAfterMs: 11 * 60_000 })
}
Meteor.startup(() => (Meteor.isTest || Meteor.isAppTest ? undefined : startReportTimers()))
