// Public courses on this server (slatebox.com/courses): the publish path (public-publish.mjs: always compileCourse()
// slates, made real by course-publish.mjs) and moderation
// (course-moderation.mjs) over the app's collections, as deps.publicCourses for the courses.* actions
// (server/actions/courses-publish.mjs), plus the two scheduled jobs: the automatic indexing rule and the source check.
//
// courseDrafts is the course builder's store (server/learn/public-builder.mjs reads and writes it through CourseDrafts
// here: one collection, one definition). Moderation thresholds are config: settings.learn.courseModeration (checked at
// start: a wrong value stops the start), over public-course-model.mjs DEFAULT_COURSE_MODERATION.
import { Meteor } from 'meteor/meteor'
import { singleton } from '../singleton'
import { Mongo } from 'meteor/mongo'
import { Random } from 'meteor/random'
import { Email } from 'meteor/email'
import { LibraryEvents, LibraryItems, LibraryVersions, Messages, SlatePresentations, Slates } from '../../imports/api/common/models'
import { resolveCourseModeration } from '../../imports/api/common/learn/public-course-model.mjs'
import { checkText } from '../../imports/api/common/learn/course-policy.mjs'
import { createPublicCoursePublisher, guestCourseHandover, learnerText, publishedCourseView } from './public-publish.mjs'
import { createCourseModeration } from './course-moderation.mjs'
import { accountVerification } from './resource-course.mjs'
import { socialIdentity } from '../../imports/api/common/social-signin.mjs'
import { createSourceVerifier, videoPublishersFrom } from './source-verify.mjs'
import { enrollmentId } from './enrollments.mjs'
import { learnerOf } from './attempts.mjs'
import { LearnCoursePacks, LearnEnrollments, LearnProgress, coursePublisher, learn } from './meteor'
import { publicCourseCaps } from './public-caps-meteor'
import { CourseDrafts, publicCourseBuilder } from './public-builder-meteor'
import { isLibraryReviewer } from '../library/meteor'
import { createLibraryNotifier } from '../library/notify.mjs'
import { addressBucket } from '../metering/client-address.mjs'
import { addressHash as reporterHash, sweepReports } from '../metering/address-store-meteor'
import { callerAddress } from '../metering/meteor'
import { emailLogoUrl } from '../email/setup'
import { firstNameOf } from '../email/templates.mjs'

// courseDrafts has one definition: the course builder's (public-builder-meteor.js); Meteor refuses a second
export { CourseDrafts }
export const CourseReports = new Mongo.Collection('courseReports')
export const CourseRatings = new Mongo.Collection('courseRatings')

const config = resolveCourseModeration(Meteor.settings.learn?.courseModeration)
const raw = (collection) => collection.rawCollection()
const appOrigin = () => Meteor.settings.public?.baseUrl || ''
const verifier = createSourceVerifier({ videoPublishers: videoPublishersFrom(Meteor.settings) })

async function loadUser(userId) {
  const user = userId && (await Meteor.users.findOneAsync(userId, {
    fields: { _id: 1, isAnonymous: 1, classroom: 1, 'profile.firstName': 1, 'profile.lastName': 1, emails: 1, 'services.google': 1, 'services.github': 1, 'services.microsoft': 1 },
  }))
  if (!user) return null
  const name = user.isAnonymous ? '' : [user.profile?.firstName, user.profile?.lastName].filter((part) => typeof part === 'string' && part.trim()).join(' ')
  // classroom: whether it is a student account (the one sharing rule reads it); verified: the names and email domains
  // the account is verified as (a post's byline as the author name counts only with one of them: creditReview)
  return { _id: user._id, isAnonymous: Boolean(user.isAnonymous), name, verified: accountVerification(user, socialIdentity), ...(user.classroom && { classroom: user.classroom }) }
}

const mailAvailable = () => Boolean(process.env.MAIL_URL || Meteor.settings.packages?.email?.service)
const notify = createLibraryNotifier({
  insertMessage: (row) => Messages.insertAsync(row),
  sendEmail: (mail) => (mailAvailable() ? Email.sendAsync({ from: Meteor.settings.mailFrom || 'no-reply@slatebox.com', ...mail }) : null),
  loadAuthor: async (userId) => {
    const user = await Meteor.users.findOneAsync(userId, { fields: { emails: 1, isAnonymous: 1, 'profile.firstName': 1 } })
    return user && { email: user.emails?.[0]?.address, isAnonymous: Boolean(user.isAnonymous), firstName: firstNameOf(user) }
  },
  appOrigin,
  logoUrl: emailLogoUrl,
})

const publisher = createPublicCoursePublisher({
  items: raw(LibraryItems), versions: raw(LibraryVersions), events: raw(LibraryEvents), secrets: raw(LearnCoursePacks), drafts: raw(CourseDrafts),
  newId: () => Random.id(), now: Date.now, appOrigin, loadUser, caps: publicCourseCaps, verifier, slates: coursePublisher,
  // the builder's draft becomes what publish reads (the course compiled by compileCourse, its questions, its badge)
  prepare: (principal, draftId, options = {}) => publicCourseBuilder.forPublish(principal, { draftId, ...options }),
})

// The classifier a 'harmful' report needs: the course's own published words through the policy's blocked patterns.
async function confirmHarmful({ item }) {
  const version = await raw(LibraryVersions).findOne({ itemId: item._id, n: item.publishedVersion })
  if (!version?.content) return false
  const text = learnerText({ title: item.title, summary: item.summary, description: item.description, course: version.content.course, script: version.content.script })
  return checkText(text, { mode: 'content' }).verdict === 'blocked'
}

const moderation = createCourseModeration({
  items: raw(LibraryItems), events: raw(LibraryEvents), secrets: raw(LearnCoursePacks), reports: raw(CourseReports), ratings: raw(CourseRatings),
  newId: () => Random.id(), now: Date.now, isReviewer: isLibraryReviewer, caps: publicCourseCaps, verifier, config, notify,
  isEnrolled: async (principal, item) => Boolean(await raw(LearnEnrollments).findOne({ _id: enrollmentId(item._id, learnerOf(principal)) }, { projection: { _id: 1 } })),
  // distinct signed-in learners who completed it (a guest's progress has no userId until they save their account)
  countCompletions: async (itemId) => (await raw(LearnProgress).distinct('userId', { projectId: `lib:${itemId}`, completedAt: { $ne: null }, userId: { $ne: null } })).length,
  confirmHarmful,
  addressHash: (address) => reporterHash('report', address ? addressBucket(address) : null),
  addressBefore: addressBucket,
  slates: coursePublisher,
})

// The course player's finale rating board (enrollments.mjs) answers through this same rate and store: one rating
// per learner per course, one set of rules; a guest's rating moves to their account and leaves with a deleted one.
learn.enrollments.connectRatings({ ratings: raw(CourseRatings), rate: (principal, input) => moderation.rate(principal, input) })

export const publicCourses = {
  // a course built with the agent is readied first by the publisher's prepare (publicCourseBuilder.forPublish writes
  // the entry publish reads, its quality review run again if the course changed), on every surface
  publish: (principal, input) => publisher.publish(principal, input),
  setVisibility: (principal, input) => publisher.setVisibility(principal, input),
  check: (principal, input) => publisher.check(principal, input),
  mine: (principal, input) => publisher.mine(principal, input),
  ownCourse: (principal, itemId) => publisher.ownCourse(principal, itemId),
  // courses.view (show_course): a published course's tour (its stops) and the slates it was published as, read when drawn
  view: publishedCourseView({ viewSource: (principal, input) => publisher.viewSource(principal, input), slates: raw(Slates), presentations: raw(SlatePresentations) }),
  report: (principal, input) => moderation.report(principal, input, { address: callerAddress() }),
  rate: (principal, input) => moderation.rate(principal, input),
  feature: (principal, input) => moderation.feature(principal, input),
  runIndexRule: () => moderation.runIndexRule(),
  recheckSources: () => moderation.recheckSources(),
}

// users.handOverGuest's move: a guest's course drafts and the public courses they published come with them
export const handOverGuestCourses = guestCourseHandover({ drafts: raw(CourseDrafts), items: raw(LibraryItems) })

Meteor.startup(async () => {
  const drafts = raw(CourseDrafts)
  await drafts.createIndex({ userId: 1, createdAt: -1 }).catch(() => {})
  await drafts.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }).catch(() => {})
  await raw(CourseReports).createIndex({ itemId: 1, status: 1, at: -1 }).catch(() => {})
  await raw(CourseReports).createIndex({ itemId: 1, userId: 1, status: 1 }).catch(() => {})
  await raw(CourseReports).createIndex({ itemId: 1, addressHash: 1, status: 1 }).catch(() => {})
  await raw(CourseRatings).createIndex({ itemId: 1 }).catch(() => {})
  // a guest signing in and an account leaving find their ratings by user id (enrollments.mjs moveRatings, removeLearner)
  await raw(CourseRatings).createIndex({ userId: 1 }).catch(() => {})
  await raw(LibraryItems).createIndex({ kind: 1, origin: 1, status: 1, 'course.sourcesCheckedAt': 1 }).catch(() => {})
  if (Meteor.isTest || Meteor.isAppTest) return
  // the indexing rule once an hour, the source check every 30 minutes (a batch each run; each course claimed first,
  // so servers running the same job never check one course twice); the first runs a few minutes after start
  singleton('courses.indexRule', 3600_000, () => moderation.runIndexRule().catch(() => {}), { firstAfterMs: 4 * 60_000 })
  // who reported a course stays; the hash of their address is cleared after 28 days, where deleting is on (address-store.mjs)
  singleton('courses.reportAddresses', 3600_000, () => sweepReports(raw(CourseReports)).catch((error) => console.error('course report addresses failed', error.message)), { firstAfterMs: 5 * 60_000 })
  singleton('courses.sourceCheck', 30 * 60_000, () => moderation.recheckSources().catch(() => {}), { firstAfterMs: 6 * 60_000 })
})
