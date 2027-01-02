// Slatebox Learn, the Meteor side: the key store, the attempts, progress through courses, the courses themselves,
// their certificates, assignments and learners report, the course builder and group exercises (core: keys.mjs,
// attempts.mjs, progress.mjs, courses.mjs, certificates.mjs, assignments.mjs, report.mjs, builder.mjs, sessions.mjs;
// the actions every surface calls: server/actions/learn.mjs, learn-courses.mjs, learn-credentials.mjs,
// learn-build.mjs and learn-exercise.mjs).
import { Meteor } from 'meteor/meteor'
import { Mongo, MongoInternals } from 'meteor/mongo'
import { Accounts } from 'meteor/accounts-base'
import { Email } from 'meteor/email'
import { Random } from 'meteor/random'
import { LibraryEvents, LibraryItems, LibraryVersions, Organizations, Projects, SlateAccess, SlateOperationRuns, SlatePresentations, SlateSnapshots, Slates } from '../../imports/api/common/models'
import { isCloudEdition } from '../../imports/api/common/edition.mjs'
import { createMoveStore } from './certificate-move.mjs'
import { addRemovalHooks } from '../removal-hooks.mjs'
import { projectAccess } from '../projects/access-meteor'
import { projectsHost } from '../projects/host.mjs'
import { projectsCore } from '../projects/meteor'
import { audit } from '../audit/recorder.mjs'
import { AuditEvents } from '../audit/meteor'
import { activeMemberships } from '../teams/memberships.mjs'
import { actsForTeam } from '../teams/named-team.mjs'
import { teamPerson } from '../common/team-person'
import { atLeast } from '../../imports/api/common/project-roles.mjs'
import { credentials } from '../credentials/meteor'
import { SLATEBOX_LINKEDIN_ORGANIZATION_ID } from './certificate-render.mjs'
import { createLearnKeys } from './keys.mjs'
import { createLearnAttempts } from './attempts.mjs'
import { createLearnProgress } from './progress.mjs'
import { createCourses } from './courses.mjs'
import { createCertificateStore, createCertificates, lastIssuedFrom, platformIssuerName } from './certificates.mjs'
import { createLearnAssignments } from './assignments.mjs'
import { classroomMailBlock, courseMailRoutes, createAssignmentMail, serverMailBlock } from './assignment-mail.mjs'
import { accessIds } from '../projects/core.mjs'
import { requestBucket } from '../metering/client-address.mjs'
import { emailLogoUrl } from '../email/setup'
import { authorNameOf } from '../common/slate-authors.mjs'
import app from '../expressApp'
import { createLearnReport } from './report.mjs'
import { domainRoutes } from '../sso/domains.mjs'
import { BUILD_FEATURE, createCourseBuilder } from './builder.mjs'
import { readSlateSource } from './slate-source-read.js'
import { classCopyMark } from '../classroom/outside-search-meteor.js'
import { createLearnSessions } from './sessions.mjs'
import { createSlateIO } from './slate-io.mjs'
import { createCourseStarter, isLibraryCourseDrive, seedCoursePack } from './course-pack.mjs'
import { createCoursePublisher } from './course-publish.mjs'
import { createEnrollments } from './enrollments.mjs'
import { growthStep, courseReminderFinished } from '../growth/meteor.js'
import { completedTeamCourse } from '../tips/course-reminder.mjs'
import { certificateCourseKind } from '../../imports/api/common/growth.mjs'
import { createCheckQuestions, createCompiledFallback } from './course-compiled.mjs'
import { setLibraryCourses } from '../library/course-hooks.mjs'
import { setLibraryPackageHooks } from '../library/package-hooks.mjs'
import { COMPILE_VERSION, createCourseImporter, createCourseSource } from './course-import.mjs'
import { applyNewPlan } from '../common/apply-plan.mjs'
import { validateWorkshop, gradeQuiz, readPlacements } from 'slateboxjs/workshops/model'
import { catalogSamples } from 'slateboxjs/workshops/samples'
import req from '../methods/ai/req'
import { runAIAction } from '../metering/context.mjs'
import { actionEstimateMicros } from '../metering/prices.mjs'
import { refusalDetails } from '../metering/refusal-pay.mjs'
import { problem } from '../actions/errors.mjs'
import { BoardChanges, slateSaveCore, SlateEvents } from '../slate-save'
import { slateTrail } from '../methods/slate-trail'
import { trash } from '../trash/meteor'
import { moveCountsSince } from '../workshop-move-log.mjs'
import { seededLibraryCourses } from '../../imports/api/common/learn/library-courses/index.mjs'
import { setCertificateEraser } from './student-certificates.mjs'

// Slatebox's LinkedIn page on Cloud (settings.public.linkedInOrganizationId changes it; a self-hosted server sets its own):
// a library course's Add to LinkedIn names it (certificates, and Badges earned in the course catalog)
export const linkedInOrganizationId = () => Meteor.settings.public?.linkedInOrganizationId || (isCloudEdition(Meteor.settings) ? SLATEBOX_LINKEDIN_ORGANIZATION_ID : null)

export const LearnKeys = new Mongo.Collection('learnKeys')
export const LearnAttempts = new Mongo.Collection('learnAttempts')
export const LearnProgress = new Mongo.Collection('learnProgress')
export const LearnCertificates = new Mongo.Collection('learnCertificates')
// requests and moves of a class account's certificates to its holder's own account (certificate-move.mjs): they link two
// accounts, so they are never in an answer or an export, and go with either account
export const LearnCertificateMoves = new Mongo.Collection('learnCertificateMoves')
export const LearnAssignments = new Mongo.Collection('learnAssignments')
// Building a course with the agent (builder.mjs): its outlines and step drafts, and each step's goal, facts and exercise
export const CourseSuggestions = new Mongo.Collection('courseSuggestions')
export const LearnBuild = new Mongo.Collection('learnBuild')
// Group exercises (sessions.mjs): each run of an exercise step, its injects kept here until revealed
export const LearnSessions = new Mongo.Collection('learnSessions')
// The library's courses (course-pack.mjs): each version's answers and exercise injects, never in the library version
export const LearnCoursePacks = new Mongo.Collection('learnCoursePacks')
// Taking a library course in the guided player (enrollments.mjs): one enrollment per learner per course, and their
// answers to the questions in it (never on a slate: a course's slates are read-only to learners)
export const LearnEnrollments = new Mongo.Collection('learnEnrollments')
export const LearnResponses = new Mongo.Collection('learnResponses')

const keys = createLearnKeys({ collection: LearnKeys.rawCollection() })
const attempts = createLearnAttempts({ collection: LearnAttempts.rawCollection() })
const progress = createLearnProgress({
  collection: LearnProgress.rawCollection(),
  async onProjectComplete(record) {
    if (!isCloudEdition(Meteor.settings)) return
    const itemId = await completedTeamCourse(LearnBuild.rawCollection(), record)
    if (itemId) courseReminderFinished(record.userId, itemId)
  },
})
const appOrigin = () => Meteor.settings.public?.baseUrl || Meteor.absoluteUrl()
// The projects core, read when called (it is made in projects/meteor.js, which may load after this file).
const projects = {
  get stores() { return projectsCore.stores },
  get access() { return projectsCore.access },
  caller: (...args) => projectsCore.caller(...args),
  withRole: (...args) => projectsCore.withRole(...args),
  share: (...args) => projectsCore.share(...args),
  accountAt: (...args) => projectsCore.accountAt(...args),
}
const teamIdsOf = async (userId) => activeMemberships(await Meteor.users.findOneAsync(userId, { fields: { orgId: 1, teams: 1 } })).map((m) => m.orgId)
// The one email an assignment to an address sends (assignment-mail.mjs): its sends (kept a year: the stop link and the
// limits read them) and the addresses that stopped course emails.
export const LearnAssignmentMail = new Mongo.Collection('learnAssignmentMail')
export const LearnMailOptOuts = new Mongo.Collection('learnMailOptOuts')
const mailAvailable = () => Boolean(process.env.MAIL_URL || Meteor.settings.packages?.email?.service)
const courseMail = createAssignmentMail({
  sent: {
    insert: (row) => LearnAssignmentMail.rawCollection().insertOne(row),
    byToken: (hash) => LearnAssignmentMail.rawCollection().findOne({ _id: hash }),
    count: (match, since) => LearnAssignmentMail.rawCollection().countDocuments({ ...match, ...(since ? { at: { $gte: new Date(since) } } : {}) }),
  },
  optOuts: {
    has: async (hash) => Boolean(await LearnMailOptOuts.rawCollection().findOne({ _id: hash }, { projection: { _id: 1 } })),
    add: (hash, { at, notMe }) => LearnMailOptOuts.rawCollection().updateOne({ _id: hash }, { $set: { at, ...(notMe && { notMe: true }) } }, { upsert: true }),
  },
  send: (mail) => Email.sendAsync({ from: Meteor.settings.mailFrom || 'no-reply@slatebox.com', ...mail }),
  serverBlock: (email) => serverMailBlock({ settings: Meteor.settings, mailAvailable: mailAvailable(), email }),
  async classroomBlock({ assigner, email }) {
    // Admin › Education's allow and deny lists (Cloud); read when called, as the education module loads on its own
    const lists = await import('../education/meteor').then((m) => m.domainLists()).catch(() => ({}))
    return classroomMailBlock({ assigner, email, lists })
  },
  // This is not me: the course's pending assignment and project invitation for the address (never an account's grant)
  async forget({ projectId, email }) {
    await LearnAssignments.rawCollection().deleteMany({ projectId, 'assignee.email': email })
    await projectsCore.stores.projectAccess.deleteOne({ _id: accessIds.invite(email, projectId), userId: null })
  },
  appOrigin: () => appOrigin(),
  logoUrl: () => emailLogoUrl(),
})
const assignments = createLearnAssignments({
  collection: LearnAssignments.rawCollection(),
  projectsCore: projects,
  async onAssigned({ who, drive, input, assignee, updated, dueAt }) {
    const user = await Meteor.users.findOneAsync(who.user._id, { fields: { profile: 1, emails: 1, education: 1, isAnonymous: 1 } })
    if (!user || user.isAnonymous) return { emailed: false }
    // on Cloud only a person who confirmed their own address sends course emails (a self-hosted server knows its people)
    const unconfirmed = isCloudEdition(Meteor.settings) && user.emails?.[0]?.verified !== true
    return courseMail.afterAssign({ assigner: { _id: user._id, name: authorNameOf(user), education: user.education, unconfirmed }, drive, email: assignee.email ?? input.email, dueAt, updated })
  },
})
// The stop page a course email links to (no account): Stop course emails, or This is not me.
courseMailRoutes({ mail: () => courseMail, addressOf: requestBucket })
  .forEach((route) => app[route.method.toLowerCase()](route.path, route.handler))
const certificateStore = createCertificateStore({ collection: LearnCertificates.rawCollection() })
const certificateMoves = createMoveStore({ collection: LearnCertificateMoves.rawCollection() })
// the class account's school roster: whether it has the switch on (read from the roster itself: a switch turned off
// half way through its students counts at once; no roster identity, not allowed), and whether the target account is
// in it too (a teacher's or another student's): refused
const rosterDb = () => MongoInternals.defaultRemoteCollectionDriver().mongo.db
async function schoolOf(classId, targetId) {
  const own = await rosterDb().collection('rosterIdentities').find({ userId: classId, role: 'student' }, { projection: { connectionId: 1 } }).toArray()
  const ids = [...new Set(own.map((row) => row.connectionId).filter(Boolean))]
  if (!ids.length) return { allows: false, same: false }
  const allows = Boolean(await rosterDb().collection('rosterConnections').findOne({ _id: { $in: ids }, 'policy.certificateMoves': true }, { projection: { _id: 1 } }))
  const same = Boolean(targetId) && Boolean(await rosterDb().collection('rosterIdentities').findOne({ userId: targetId, connectionId: { $in: ids } }, { projection: { _id: 1 } }))
  return { allows, same }
}
const certificates = Object.assign(createCertificates({
  store: certificateStore,
  users: Meteor.users.rawCollection(),
  attempts,
  record: (entry) => audit.record(entry),
  // read when called: the activity log's collection may be made after this file loads
  lastIssued: (args) => lastIssuedFrom(AuditEvents.rawCollection(), { cloud: isCloudEdition(Meteor.settings) })(args),
  recertFor: async (projectId, userId) => assignments.recertFor(projectId, userId, await teamIdsOf(userId)),
  teamName: async (orgId) => (await Organizations.findOneAsync({ _id: orgId }, { fields: { name: 1 } }))?.name || '',
  // Slatebox issues only its own library courses' certificates: the drive's server-side flag, never the course's words
  libraryCourse: (drive) => isLibraryCourseDrive(drive, { items: LibraryItems.rawCollection() }),
  // "Slatebox" issues its library courses on Slatebox Cloud only; a self-hosted install issues them as itself
  platformIssuer: () => platformIssuerName({ cloud: isCloudEdition(Meteor.settings), settings: Meteor.settings, origin: appOrigin() }),
  // no signing key here: a completion record, never something that reads as a verifiable badge
  completionRecords: () => !credentials?.ready?.(),
  // a team named like a brand issues as that brand only with that brand's domain verified for its sign-in (server/sso),
  // and still routing (a domain whose record has been gone past the grace days no longer counts)
  teamDomains: async (orgId) => {
    const connections = await MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection('ssoConnections').find({ orgId }, { projection: { domains: 1 } }).toArray()
    return [...new Set(connections.flatMap((connection) => (connection?.domains || []).filter((entry) => entry?.domain && domainRoutes(entry)).map((entry) => String(entry.domain).toLowerCase())))]
  },
  newId: () => Random.id(24),
  origin: appOrigin,
  // each certificate is also a signed Open Badges 3.0 credential (server/credentials: did:web:slatebox.com on Cloud)
  credentials,
  linkedInOrganizationId,
  // a manager or the owner of the course's project, or an admin of the certificate's team
  async canRevoke(principal, row) {
    try {
      const { role } = await projectsCore.withRole(await projectsCore.caller(principal), row.course.projectId, null)
      if (atLeast(role, 'manager')) return true
    } catch { /* the project is gone, or they cannot open it: a team admin still may */ }
    return Boolean(row.orgId) && actsForTeam(principal, row.orgId) && Boolean((await teamPerson(principal.userId, row.orgId))?.isAdmin)
  },
  // the growth funnel's certificate-issued (Cloud only, once per account per course: growthStep keeps to its own rules),
  // kind: the library course's item id (a built-in or public course: drive 'lib:<itemId>'), else 'project'
  onIssued: ({ drive, userId }) => growthStep(userId, 'certificate-issued', certificateCourseKind(drive)),
  // a class account's certificates moved to its holder's own account, where its school allows it
  moves: certificateMoves,
  schoolOf,
}), { store: certificateStore })

// The course builder's writes to slates: through the save core, as the person keeping a draft; a slate an undo takes
// away goes to the trash (restorable for 30 days); a lesson's moments get their trail parent; an overview its deck.
const slateIO = createSlateIO({
  // read when called, as the other services here are (the save core loads with the slate methods)
  saveCore: { save: (request) => slateSaveCore.save(request) },
  applyPlan: applyNewPlan,
  validate: validateWorkshop,
  samples: catalogSamples,
  removeSlate: (principal, slate) => trash.put(slate, { by: principal?.userId || null }),
  setParent: (shareId, parentShareId) => slateTrail.setParent(shareId, parentShareId),
  // read when called: methods/presentations.js loads its own dependencies (the planner, the meter)
  async present(principal, slate) {
    const { createPresentationFor } = await import('../methods/presentations')
    return createPresentationFor({ userId: principal.userId, shareId: slate.shareId, brief: '', style: null, palette: null, preview: false, inApp: principal.kind === 'person' })
  },
})

// The agent's requests (feature course-build): the model is chosen in Admin, AI control (surface learn), never named
// here; each is one agent request (the free allowance, then Pro credits, a balance or the person's own key). The meter's
// refusal keeps its code and words, as a 402 every surface shows as it is.
async function runBuild(fn, principal) {
  try {
    return await runAIAction({ feature: BUILD_FEATURE, kind: 'ai', estimateMicros: actionEstimateMicros(BUILD_FEATURE), userId: principal.userId, allOrNothing: true }, fn)
  } catch (error) {
    if (error instanceof Meteor.Error && typeof error.error === 'string' && !Number.isInteger(error.status))
      throw problem(402, error.error, error.reason || 'The agent could not work on this course just now.', refusalDetails(error) ? { details: refusalDetails(error) } : undefined)
    throw error
  }
}
// A page the author named (https): its site read the way the start page reads one (server/common/site-reader.mjs:
// public addresses only, robots.txt, capped per person a day), as outside data.
async function readSource(url, principal) {
  const { siteReader } = await import('../start/meteor')
  const host = new URL(url).hostname
  const read = await siteReader.read(host, { userId: principal.userId, guest: false })
  return { ok: Boolean(read?.ok), text: read?.text || '', address: url, reason: read?.reason || null }
}

// The library courses this server seeds: every course on a preview (dev, test, stage), the unheld ones on production
// and self-hosted servers (library-courses/index.mjs: the AI course stays held on production).
const SEEDED_LIBRARY_COURSES = seededLibraryCourses(Meteor.settings.public?.env)

const sessions = createLearnSessions({ collection: LearnSessions.rawCollection(), newId: () => Random.id(17) })

export const learn = {
  keys,
  attempts,
  progress,
  sessions,
  // cards each person moved on a slate's boards since a time (the move log's by), for an exercise's credit
  moveCounts: (slateId, since) => moveCountsSince(SlateEvents.rawCollection(), slateId, since),
  courses: createCourses({
    projects: Projects.rawCollection(),
    slates: Slates.rawCollection(),
    access: projectAccess,
    keys,
    attempts,
    progress,
    certificates,
    appOrigin,
  }),
  certificates,
  assignments,
  report: createLearnReport({ projectsCore: projects, progress, assignments, certificates }),
  /**
   * A guest signs in (server/methods/guest-handover.js) or signs up in place (users.identify, the same id): their
   * attempts, their progress, and their library course enrollments, answers and place become the account's (merged
   * where the account already takes the course: enrollments.mjs claimGuest), and the courses complete now earn their
   * certificates, project courses and library courses alike.
   */
  async claimGuest(guestId, userId) {
    const moved = await attempts.claimGuest(guestId, userId)
    // public course builds the guest started (server/learn/public-builder.mjs) become the account's too
    await (await import('./public-builder-meteor')).claimGuestDrafts(guestId, userId)
    const total = moved + (await progress.claimGuest(guestId, userId))
    const enrolled = await learn.enrollments.claimGuest(guestId, userId)
    if (total) await learn.courses.certifyPending(userId)
    if (total || enrolled) await learn.enrollments.awardClaimed(userId)
    return total + enrolled
  },
}

// Start course in the library: an enrollment, played in the guided course player (no copy). Copy course stays
// library.fork (connectLibrary below).
learn.enrollments = createEnrollments({
  enrollments: LearnEnrollments.rawCollection(),
  responses: LearnResponses.rawCollection(),
  items: LibraryItems.rawCollection(),
  versions: LibraryVersions.rawCollection(),
  secrets: LearnCoursePacks.rawCollection(),
  progress,
  attempts,
  certificates,
  buildStore: LearnBuild.rawCollection(),
  grade: { read: readPlacements, quiz: gradeQuiz },
  // a seeded course whose version predates its compiled slates: compiled here from the same library entry
  compiledFallback: createCompiledFallback({ courses: SEEDED_LIBRARY_COURSES }),
  // the badge checks' questions as written, for the guidance between attempts (check-guide.mjs)
  checkQuestions: createCheckQuestions({ courses: SEEDED_LIBRARY_COURSES }),
  // the ended runs of a team exercise, for its credit in the library course a copy came from
  sessions,
  // read when called: the library's Meteor side loads its own dependencies
  isReviewer: async (userId) => Boolean(userId) && (await import('../library/meteor')).isLibraryReviewer(userId),
  appOrigin,
  // the growth funnel's course-start, course-finish and course-stop (Cloud only, once per account per course; never waited on)
  funnel: (accountId, step, itemId) => growthStep(accountId, step, itemId),
  presentations: SlatePresentations.rawCollection(),
})

learn.builder = createCourseBuilder({
  suggestions: CourseSuggestions.rawCollection(),
  buildStore: LearnBuild.rawCollection(),
  projects: Projects.rawCollection(),
  slates: Slates.rawCollection(),
  projectsCore: {
    caller: (...args) => projectsCore.caller(...args),
    withRole: (...args) => projectsCore.withRole(...args),
    create: (...args) => projectsCore.create(...args),
    createSlate: (...args) => projectsCore.createSlate(...args),
    remove: (...args) => projectsCore.remove(...args),
  },
  courses: learn.courses,
  keys,
  slateIO,
  readSource,
  // make a course from a slate: a slate the person may open, read only
  readSlateSource,
  classCopyMark,
  request: (options, principal) => req({ feature: BUILD_FEATURE, ...options, allowPlainText: true, userId: principal?.userId, maxTokens: 12000 }),
  run: (fn, principal) => runBuild(fn, principal),
  audit,
  newId: () => Random.id(),
  now: () => new Date(),
  appOrigin,
  // learn.build.slates: the course as real slates, through the one course publisher (made below; read when called)
  publisher: { publish: (input) => coursePublisher.publish(input) },
})

/**
 * Start course in the library (library.fork, kind course): a project of the person's own with the course, made the way
 * the course builder makes one. mount.js calls it once its shared deps (the presentation copy) exist.
 */
learn.connectLibrary = ({ copyPresentation, loadUser }) => setLibraryCourses({ ...createCourseStarter({
  projectsCore: {
    caller: (...args) => projectsCore.caller(...args),
    create: (...args) => projectsCore.create(...args),
    createSlate: (...args) => projectsCore.createSlate(...args),
    remove: (...args) => projectsCore.remove(...args),
  },
  courses: learn.courses,
  keys,
  buildStore: LearnBuild.rawCollection(),
  secrets: LearnCoursePacks.rawCollection(),
  slateIO,
  copyPresentation,
  loadUser,
  appOrigin,
}),
// a person's public course taken down in the library: its published slates go private
setReadable: (itemId, readable) => coursePublisher.setReadable(itemId, readable) })

// A course with a guided script is published as real slates (course-publish.mjs): through the save core, unlisted with
// one general READ link, the tour as the root slate's presentation, each board's answers in the key store.
export const coursePublisher = createCoursePublisher({
  saveCore: { create: (request) => slateSaveCore.create(request) },
  slates: Slates.rawCollection(),
  access: SlateAccess.rawCollection(),
  presentations: SlatePresentations.rawCollection(),
  keys,
  boardChanges: BoardChanges.rawCollection(),
  receipts: SlateOperationRuns.rawCollection(),
  snapshots: SlateSnapshots.rawCollection(),
  // read when called: methods/slates.js loads its own dependencies
  generateShareId: async () => (await import('../methods/slates')).generateSlateShareId(),
  applyPlan: applyNewPlan,
  validate: validateWorkshop,
  linkTo: (shareId) => new URL(`/canvas/${shareId}`, appOrigin()).href,
  newKey: () => Random.id(8),
  // a student account's course slates are never made readable by address (the one sharing rule)
  loadUser: (userId) => Meteor.users.findOneAsync({ _id: userId }, { fields: { _id: 1, classroom: 1 } }),
})

// Courses in library packages (server/library/package-import.mjs): the source a published version was made from, and a
// course brought in, published here as this server's own (course-import.mjs).
setLibraryPackageHooks({
  compilerVersion: COMPILE_VERSION,
  courseEntry: createCourseSource({ secrets: LearnCoursePacks.rawCollection(), drafts: { findOne: (...args) => MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection('courseDrafts').findOne(...args) } }),
  importCourse: createCourseImporter({ versions: LibraryVersions.rawCollection(), secrets: LearnCoursePacks.rawCollection(), publisher: { publish: (input) => coursePublisher.publish(input) } }),
  courseReadable: (itemId, readable) => coursePublisher.setReadable(itemId, readable),
})

/** The courses Slatebox puts in the library, published or refreshed at every start (server/startup.js). */
export const seedLibraryCourses = () => seedCoursePack({
  items: LibraryItems.rawCollection(), versions: LibraryVersions.rawCollection(), events: LibraryEvents.rawCollection(),
  secrets: LearnCoursePacks.rawCollection(), newId: () => Random.id(), courses: SEEDED_LIBRARY_COURSES, publisher: coursePublisher,
})

// Someone signs in with a verified address that courses were assigned to: the assignments become theirs (the project
// invitations themselves are claimed by projects/meteor.js). Never fails the sign-in.
Accounts.onLogin((attempt) => {
  const user = attempt?.user
  if (!user?._id || user.isAnonymous) return
  assignments.claim(user).catch((error) => console.error('[learn] assignments', error?.message)) // eslint-disable-line no-console
})

const indexed = (promise) => promise.catch((error) => console.error('[learn] index', error?.message)) // eslint-disable-line no-console
// The other Learn indexes are declared in server/indexes/learn.mjs (made once per build, never per server start).
indexed(certificateStore.ensureIndexes())

// A deleted slate takes its answers and every attempt at its checks; a deleted account takes its attempts and its
// progress; a deleted project takes everyone's progress through its course.
addRemovalHooks({
  async slatesRemoved(ids) {
    await LearnKeys.rawCollection().deleteMany({ _id: { $in: ids } })
    await LearnAttempts.rawCollection().deleteMany({ slateId: { $in: ids } })
    await sessions.removeSlate(ids)
  },
  async accountRemoved(userId) {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(userId)) return
    // a certificate move's requests and record go with either account; a personal account gone leaves the rest free to
    // move to another (certificate-move.mjs)
    await certificateMoves.forgetTarget(userId)
    // once more, near the end of the deletion: a copy a move made while the account was being deleted goes too
    // (learn/student-certificates.mjs ran first; nothing to do when there is nothing)
    await certificates.eraseMovedTo(userId)
    await certificateMoves.forgetClass(userId)
    await LearnAttempts.rawCollection().deleteMany({ $or: [{ userId }, { guestId: userId }] })
    await LearnKeys.rawCollection().updateMany({ updatedBy: userId }, { $set: { updatedBy: null } })
    await progress.removeLearner(userId)
    await learn.enrollments.removeLearner(userId)
    await assignments.removeLearner(userId)
    // their public course builds (drafts only; a published course is the library's)
    await (await import('./public-builder-meteor')).CourseDrafts.rawCollection().deleteMany({ userId })
    // their part in group exercises (counts, a role) goes; the runs stay for everyone else
    await LearnSessions.rawCollection().updateMany({ [`participants.${userId}`]: { $exists: true } }, { $unset: { [`participants.${userId}`]: '', [`roles.${userId}`]: '' } })
  },
})
// Certificates stay when a project or an account goes: a certificate is a record its holder (and anyone they gave its
// address) still checks, and each is chained to the course's others. Not a student account: every path that deletes one
// erases theirs (learn/student-certificates.mjs, certificates.mjs eraseLearner), leaving only its links in the chain.
setCertificateEraser((userId, { student }) => (student ? certificates.eraseLearner(userId) : certificates.eraseMovedTo(userId)))
projectsHost.hooks.deleted.push((projectId) => progress.removeCourse(projectId))
projectsHost.hooks.deleted.push((projectId) => assignments.removeCourse(projectId))
projectsHost.hooks.deleted.push((projectId) => sessions.removeCourse(projectId))
projectsHost.hooks.deleted.push((projectId) => LearnBuild.rawCollection().deleteOne({ _id: projectId }))
