// Enrolling in a library course and taking it in the guided course player (Slatebox Learn v2). No Meteor here: the
// stores are MongoDB driver collections and the learn stores, given by server/learn/meteor.js.
//
// Start course ENROLLS, it never copies: the learner gets an enrollment (learnEnrollments) tied to the course's
// published library version, and plays that version's script read-only. Nothing of theirs is written to a slate.
// What they did lives in their own records:
//   learnEnrollments  one per learner per course (_id 'lib:<itemId>:<learner id>'): the version they take, where they
//                     are (at: the stop of the course slate's tour, or the script step; atStep: the script step it
//                     stands for; cam: the camera when they left while exploring, { slateKey, viewbox }), time on
//                     each step (the server's clock), the stops seen. Stop and resume on any device, guest or member
//                     (course-resume.mjs); a guest who signs in brings it all (claimGuest merges by its rules)
//   learnProgress     the same facts deriveProgress reads for a project course, kept under 'lib:<itemId>' (an exhibit
//                     open MOMENT_READ_SECONDS reads its lesson, the last overview chapter is the deck's last slide)
//   learnAttempts     an era check's attempts, graded on the server against the course pack's keys (slate id
//                     '<itemId>.<stepId>'), so certificates (certificates.mjs) read them as they read any check
//   learnResponses    one per learner per question: the answer, right or not, the time on the step, how often changed.
//                     On a course slate (a course IS a slate) one per learner per smart component, _id
//                     '<enrollment id>:<componentId>' (component-answers.mjs): learn.respond with a componentId grades
//                     it on the server against the compiled keys and releases the reveal or explanation only then;
//                     learn.tally counts everyone's rows by column, never who
//   courseRatings     public courses u06's (course-moderation.mjs rate, courses.rate): one per learner per course,
//                     _id '<itemId>:<principal.userId>'; the finale's rating board answers through that same rate, so
//                     there is one rating store and one set of rules (connectRatings). The course item keeps only the
//                     sum and count (course.stats.ratingSum / ratingCount).
// Coming back (recall.mjs): a 3-question recall at +3 and +10 days from the learner's own check items, played on the
// course's own slate (its check boards again, in learn mode) and kept on the enrollment (recall: { anchorAt, [day]:
// { asked, results, doneAt? } }). Shown in the app only, under Continue learning and on the course page; never emailed.
// Copy course (library.fork, course-pack.mjs createCourseStarter) is the separate way to make a course of your own to
// edit. Copies made by the old Start course keep working: their progress comes over into the enrollment the first time
// the learner opens the course in the player (migratedFrom), and the copy stays the learner's own project.
import { firstBoard } from '../../imports/api/common/slate-boards.mjs'
import { deriveProgress, percentOf, passMarkOf, MOMENT_READ_SECONDS } from '../../imports/api/common/learn/course-model.mjs'
import { ANSWER_KINDS, gradeAnswer, readAnswer, resultsSummary, scriptFromCourse } from '../../imports/api/common/learn/course-script.mjs'
import { forEqualWords } from '../../imports/api/common/learn/opaque-chips.mjs'
import { LearnError } from './keys.mjs'
import { learnerOf } from './attempts.mjs'
import { mergeFacts } from './progress.mjs'
import { progressView } from './courses.mjs'
import {
  closerThanMost, componentAggregate, componentsOf, gradeComponent, gradeGroup, isComponentId, legacyAnswer, maySeeTally, pairedAnswer, readComponentAnswer,
  releaseFor, responseOfRow, ROUND2_KINDS, tallyOf,
} from './component-answers.mjs'
import { finishLeft } from '../../imports/api/common/learn/course-quick-resume.mjs'
import { cleanBeat, cleanCam, continuePlace, mergeEnrollment, nearestStop, pickAnswer, stepOfStop, stopOrder } from '../../imports/api/common/learn/course-resume.mjs'
import { choicePlacements, nextCourse, ratingOf, readRecallAnswers, recallDeck, starsOfPlacements } from '../../imports/api/common/learn/recall.mjs'
import { relatedCourseSlugs } from '../../imports/api/common/learn/library-courses/related.mjs'
import { COURSE_PACK_PREFIX } from './course-pack.mjs'
import { COURSE_STOP_MARKS, courseStopReport } from '../../imports/api/common/growth.mjs'
import { badgeView, CERTIFICATE_POLICY, heldOf, policyHeldMessage } from './certificates.mjs'
import { assessmentPolicy, assessmentView, attemptWindow, isAssessment, passedWithinRules, untilWords } from '../../imports/api/common/learn/assessment.mjs'
import {
  askWords, CHECK_RULES, componentForm, courseFacts, formFor, GUIDE_LIMITS, laneOrder, namedCards, ownWords, questionAt, reviewLeft, reviewOf, rightWords, stopsOf, stopTitle,
} from './check-guide.mjs'

// A moment is read after MOMENT_READ_SECONDS on its stops in all, less a second for the trip to the server.
export const DWELL_MS = (MOMENT_READ_SECONDS - 1) * 1000
// Time on one step counts up to this much (a tab left open overnight is not an hour of reading).
export const STEP_TIME_CAP_MS = 30 * 60_000
export const RESPOND_RATE = Object.freeze({ count: 90, windowMs: 60_000 })
const TRIES = 8
const fail = (status, code, message, details) => new LearnError(status, code, message, details)

/** The key a library course's progress and certificates are kept under (where a project course uses its project). */
export const courseKey = (itemId) => 'lib:' + itemId
export const enrollmentId = (itemId, learner) => courseKey(itemId) + ':' + (learner.userId || learner.guestId)
/** The slate id an era check's attempts are kept under: the library has no slate of the learner's. */
export const checkSlateId = (itemId, stepId) => `${itemId}.${stepId}`
const ROUND2 = new Set(ROUND2_KINDS)

/** The course record as deriveProgress and the certificates read it: each path step's "slate" is its check slot. */
export function libraryCourse(item, version) {
  const course = version.content.course
  return {
    ...course,
    version: version.n,
    contentHash: version.contentHash || null,
    completion: {
      allRequired: true, passMark: course.completion?.passMark ?? 80,
      // the badge checks' attempt rules (assessment.mjs assessmentPolicy: 3 attempts, then 24 hours, unless the author says)
      ...(Number.isInteger(course.completion?.attempts) && { attempts: course.completion.attempts }),
      ...(Number.isInteger(course.completion?.coolOffHours) && { coolOffHours: course.completion.coolOffHours }),
    },
    path: course.path.map((step) => ({ ...step, required: step.required !== false, slateId: checkSlateId(item._id, step.stepId) })),
  }
}

/** The script a version plays: its own (seeded with it), else one made from its course. */
export const versionScript = (version) => version.content.script || scriptFromCourse(version.content)

const boardOf = (slate) => firstBoard(slate)?.model.workshop || null

/** The runs a player says it plays (course-quick.mjs asksQuick: ?run=quick; the full course otherwise). */
export const COURSE_RUNS = Object.freeze(['quick', 'full'])
const runOf = (run) => (COURSE_RUNS.includes(run) ? run : null)

/**
 * Which run an enrollment was taken in (posture 2026-12-13, fun P2-5 / edges C10: the quickFirst keep-or-revert read
 * had to guess it from the stops seen). A new enrollment keeps the run it was opened in; one opened in the quick run is
 * run 'quick' for good, and gains full: true once the learner goes on in the full course (so launch-watch can split
 * quick starters who went on). An agent's or an older player's call names no run and changes nothing.
 * → the fields to set, or null.
 */
export function runFields(doc, run) {
  const asked = runOf(run)
  if (!asked) return null
  if (!doc?.run) return { run: asked }
  if (doc.run === 'quick' && asked === 'full' && doc.full !== true) return { full: true }
  return null
}

export function createEnrollments({
  enrollments, responses, items, versions, secrets, progress, attempts, certificates = null, buildStore = null,
  grade, isReviewer = async () => false, now = () => Date.now(), appOrigin = () => '', rate = RESPOND_RATE, presentations = null, compiledFallback = null,
  // the one rating store and its rules (public courses u06: course-moderation.mjs rate), set at start by
  // public-courses-meteor.js through connectRatings (it is made after this service)
  ratings = null, rateCourse = null,
  // the growth funnel's course steps (growth.mjs COURSE_STEPS): funnel(accountId, step, itemId), the learner's account
  // (a guest's own guest account); fire and forget, never waited on, and a failure never reaches the learner
  funnel = null,
  // a badge check's questions as written (course-compiled.mjs createCheckQuestions: the facts each rests on, its other
  // questions), and the ended runs of team exercises (sessions.mjs); without them a check asks what is on its slate
  checkQuestions = null, sessions = null,
}) {
  if (!enrollments || !responses || !items || !versions || !secrets || !progress || !attempts || !grade) throw new Error('createEnrollments needs its stores and a grader')
  const recent = new Map()
  function count(learner, step, item) {
    if (typeof funnel !== 'function') return
    try {
      Promise.resolve(funnel(learner.userId || learner.guestId, step, item._id)).catch(() => {})
    } catch { /* the funnel never stops the course */ }
  }
  // the funnel's course-stop (growth.mjs COURSE_STOP_STEPS): each mark of different stops reached in (before, after]
  function countStops(learner, item, before, after) {
    if (typeof funnel !== 'function' || !(after > before)) return
    for (const n of COURSE_STOP_MARKS) {
      if (n <= before || n > after) continue
      const report = courseStopReport(item._id, n)
      if (!report) continue
      try {
        Promise.resolve(funnel(learner.userId || learner.guestId, 'course-stop', report)).catch(() => {})
      } catch { /* the funnel never stops the course */ }
    }
  }
  function take(key) {
    const at = now()
    const times = (recent.get(key) || []).filter((t) => at - t < rate.windowMs)
    if (times.length >= rate.count) {
      recent.set(key, times)
      const retryAfter = Math.max(1, Math.ceil((times[0] + rate.windowMs - at) / 1000))
      throw fail(429, 'rate_limited', `You are going very fast. Wait ${retryAfter} seconds and try again.`, { retryAfter })
    }
    times.push(at)
    recent.set(key, times)
    if (recent.size > 5000) for (const [k, list] of recent) if (!list.some((t) => at - t < rate.windowMs)) recent.delete(k)
  }

  // The course item, by id or slug: a published course, or one its author or a reviewer may still open.
  async function itemFor(principal, key) {
    if (typeof key !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(key)) throw fail(404, 'not_found', 'That course is not in the library.')
    const item = await items.findOne({ $or: [{ _id: key }, { slug: key }] })
    if (!item || item.kind !== 'course') throw fail(404, 'not_found', 'That course is not in the library.')
    const own = Boolean(principal?.userId && item.authorId && item.authorId === principal.userId)
    if (item.status !== 'published' && !own && !(await isReviewer(principal?.userId))) {
      if (item.status === 'hidden') throw fail(423, 'course_checking', 'This course is being checked.')
      throw fail(404, 'not_found', 'That course is not in the library.')
    }
    if (!item.publishedVersion) throw fail(409, 'course_unavailable', 'This course has no published version yet.')
    return item
  }
  async function versionOf(item, n) {
    const version = await versions.findOne({ itemId: item._id, n })
    if (version?.content?.kind !== 'course') throw fail(409, 'course_unavailable', 'This course can’t be opened just now. Try again in a moment.')
    return version
  }
  const hiddenOf = async (item, n) => (await secrets.findOne({ _id: `${item._id}:${n}` })) || {}

  // The smart components of the version an enrollment takes (a course IS a slate): from the version's compiled slates
  // and the pack's compiled secrets (component-answers.mjs packCompiled), else from compiledFallback (the server
  // compiles a seeded course whose version predates its compiled slates). Kept per version: a version never changes.
  const compiledCache = new Map()
  async function componentsFor(item, version, hidden) {
    const key = `${item._id}:${version.n}`
    if (compiledCache.has(key)) return compiledCache.get(key)
    let content = version.content?.compiled || null
    let kept = hidden?.compiled || null
    if (!content || !kept) {
      const made = compiledFallback ? await compiledFallback(item, version) : null
      if (made) { content = made.content; kept = made.secrets }
    }
    const components = content ? componentsOf(content, kept || {}) : new Map()
    if (compiledCache.size > 200) compiledCache.clear()
    compiledCache.set(key, components)
    return components
  }
  // A built-in course's version the server can no longer answer: its slates were published from the library entry as
  // it was then, and kept no compiled record (course-pack.mjs), so its components come only from compiledFallback,
  // which compiles the entry as it is now and only when the version's script is still that entry's. Once the entry
  // changes (a preview seeds every newest version at startup) an enrollment pinned to the older version still plays its
  // slates, but every answer would be refused. enroll moves such an enrollment to the latest version, its place carried
  // along, as it moves one on a version from before its slates.
  async function stale(item, version) {
    if (item.origin !== 'builtin' || !compiledFallback || version.content?.compiled) return false
    if ((await hiddenOf(item, version.n))?.compiled) return false
    return !(await compiledFallback(item, version))
  }
  async function componentFor(item, version, hidden, componentId) {
    if (!isComponentId(componentId)) throw fail(404, 'not_found', 'That component is not in this course.')
    const components = await componentsFor(item, version, hidden)
    const component = components.get(componentId)
    // a version none of whose components is known any more (stale above): the course changed under the learner
    if (!component && !components.size && (await stale(item, version))) throw fail(409, 'course_updated', 'This course was updated. Open it again to carry on in the new version.')
    if (!component) throw fail(404, 'not_found', 'That component is not in this course.')
    return component
  }
  // The stops a version plays, in order (a course IS a slate): its course slate's tour (the root slate's presentation,
  // course-publish.mjs), else the tour the server compiles for a seeded version (compiledFallback), else null (a course
  // played as its script). Kept per version: a version never changes.
  const tourCache = new Map()
  async function tourFor(item, version) {
    const key = `${item._id}:${version.n}`
    if (tourCache.has(key)) return tourCache.get(key)
    let tour = null
    if (version.compiled?.presentationId && presentations) tour = (await presentations.findOne({ _id: version.compiled.presentationId }, { projection: { deck: 1 } }))?.deck || null
    if (!tour?.steps?.length && compiledFallback) tour = (await compiledFallback(item, version))?.content?.tour || null
    if (tourCache.size > 200) tourCache.clear()
    tourCache.set(key, tour?.steps?.length ? tour : null)
    return tourCache.get(key)
  }
  const orderOf = async (item, version) => stopOrder({ tour: await tourFor(item, version), script: versionScript(version) })
  // the course's finale, as a stop of its tour and as its script step (the quick run ends on the same finale)
  const finaleStops = async (item, version, script) => new Set([
    ...((await tourFor(item, version).catch(() => null))?.steps || []).filter((s) => s?.kind === 'finale').map((s) => s.id),
    ...(script?.steps || []).filter((s) => s?.kind === 'finale').map((s) => s.id),
  ])

  const isHost = async (principal, item) => Boolean(principal?.userId && principal.kind !== 'guest' && ((item.authorId && item.authorId === principal.userId) || (await isReviewer(principal.userId))))

  async function write(doc, fields) {
    const result = await enrollments.updateOne({ _id: doc._id, rev: doc.rev }, { $set: { ...fields, rev: doc.rev + 1, updatedAt: new Date(now()) } })
    return result.matchedCount ? { ...doc, ...fields, rev: doc.rev + 1 } : null
  }
  async function change(id, fn) {
    for (let i = 0; i < TRIES; i += 1) {
      const doc = await enrollments.findOne({ _id: id })
      if (!doc) throw fail(404, 'not_enrolled', 'Start the course first.')
      const fields = await fn(structuredClone(doc))
      if (!fields) return doc
      const saved = await write(doc, fields)
      if (saved) return saved
    }
    throw fail(409, 'busy', 'Your place in the course changed somewhere else at the same moment. Try again.')
  }

  // Progress from the old Start course: the learner's own copies of this course (each kept its build record with the
  // library item it came from) bring their step facts over, once.
  async function migrate(item, version, learner) {
    if (!buildStore || !learner.userId) return []
    const first = version.content.course.path[0]?.stepId
    if (!first) return []
    const copies = await buildStore.find({ [`steps.${first}.fromLibrary`]: item._id }).toArray()
    const from = []
    for (const copy of copies) {
      const had = await progress.get(copy._id, learner)
      if (!had?.steps) continue
      await progress.update(courseKey(item._id), learner, (mine) => {
        const steps = { ...mine.steps }
        for (const [stepId, fact] of Object.entries(had.steps)) {
          // (a team exercise's credit comes from its run, by the course's own rule: pastTeam)
          const { credited, ...own } = fact || {}
          steps[stepId] = mergeFacts(steps[stepId], sessions && credited ? own : fact)
        }
        return { steps, courseVersion: version.n }
      }, { limit: false })
      from.push(copy._id)
    }
    return from
  }

  // Keep the first time each step is done and the course complete; then the certificate, once earned.
  // The course certificates certify for a library item: a built-in library course is Slatebox's own (the server's
  // libraryCourse flag, checked again by certificates: course-pack.mjs isLibraryCourseDrive), never by its title or badge.
  // Anyone else's published course names its author (or the team it was published for) as the issuer, the same
  // badge and issuer rules as a project course (certificates.mjs issuerOf, policyOf): never Slatebox, never nameless.
  const certDrive = (item) => {
    if (item.origin === 'builtin' && item.kind === 'course') return { _id: courseKey(item._id), name: item.title, libraryCourse: { itemId: item._id } }
    return { _id: courseKey(item._id), name: item.title, ...(item.team?.orgId && { orgId: item.team.orgId }), ...(item.authorId && { ownerId: item.authorId }) }
  }

  // via: who asked ('agent' for an agent's call). An agent's call never earns the certificate (certificates.mjs certify),
  // the same rule as a project course (courses.mjs award).
  async function stampAndAward(item, course, learner, doc, via = 'app') {
    if (!doc) return { doc, credential: null }
    const derived = deriveProgress(course, doc.steps || {})
    const at = now()
    const fresh = Object.entries(derived.steps).some(([stepId, state]) => state.done && !doc.steps?.[stepId]?.doneAt) || (derived.complete && !doc.completedAt)
    let kept = doc
    let finished = false
    if (fresh) {
      kept = await progress.update(courseKey(item._id), learner, (mine) => {
        const steps = { ...mine.steps }
        for (const [stepId, state] of Object.entries(deriveProgress(course, mine.steps).steps)) if (state.done && !steps[stepId]?.doneAt) steps[stepId] = { ...(steps[stepId] || {}), doneAt: new Date(at) }
        return { steps, completedAt: mine.completedAt || (deriveProgress(course, steps).complete ? new Date(at) : null) }
      }, { limit: false })
      // the course reached every required step just now (the growth funnel's course-finish, once per account per course)
      finished = Boolean(kept?.completedAt && !doc.completedAt)
    }
    if (finished) count(learner, 'course-finish', item)
    if (!certificates || !kept?.completedAt || !learner.userId) return { doc: kept, credential: null }
    try {
      // a built-in library course taken in the player (no copy, no drive of the learner's) is Slatebox's own course:
      // the server's libraryCourse flag on the course it certifies, checked again by certificates (course-pack.mjs
      // isLibraryCourseDrive: one of this pack's items, still origin builtin), never the course's title or badge
      const out = await certificates.certify({ drive: certDrive(item), course, learner, steps: kept.steps || {}, via })
      const cert = out?.certificate
      // completed, but no certificate: the learner is told why (heldOf), so Claim your badge never just waits
      if (!cert) return { doc: kept, credential: null, ...heldOf(out) }
      if (kept.credentialId !== cert.certificateId) kept = await progress.update(courseKey(item._id), learner, () => ({ credentialId: cert.certificateId }), { limit: false })
      return { doc: kept, credential: { certificateId: cert.certificateId, verifyUrl: cert.verifyUrl, issuedAt: cert.issuedAt, expiresAt: cert.expiresAt ?? null, expired: Boolean(cert.expired), issuedNow: out.issued === true, linkedInUrl: cert.linkedInUrl || null, issuer: cert.issuedBy?.name || cert.issuer || null } }
    } catch (error) {
      console.error('[learn] certificate', error?.message) // eslint-disable-line no-console
      return { doc: kept, credential: null }
    }
  }

  // An era check is graded as a knowledge check attempt (learnAttempts, under the check's slot '<itemId>.<stepId>'), so
  // the certificates read it as they read any check; the learner's best counts toward completion. The placements are
  // read against the board they were made on (the old player's check slate, or the course slate's era-check component).
  async function gradeEraCheck({ item, version, course, doc, learner, via, at, pathStepId, board, keys, placements }) {
    if (!board?.quiz || !keys) throw fail(409, 'no_key', 'This check can’t be graded just now. Try again later.')
    if (!placements) throw fail(400, 'invalid_request', 'Answer every question you can, then submit.')
    let checked
    try { checked = grade.read(board, placements) } catch (error) { throw fail(400, 'invalid_request', error?.message || 'Those answers don’t fit this check.') }
    return recordCheckAttempt({ item, version, course, doc, learner, via, at, pathStepId, placements: checked, boards: [{ model: board }], grader: (attempt) => grade.quiz(board, attempt.placements, forEqualWords(board, keys, attempt.placements)) })
  }

  // One graded attempt at a path check (learnAttempts, slot '<itemId>.<stepId>'), then the learner's best on their
  // progress and the certificate: an era check board's placements graded at once, or a check group's summed points
  // (gradeGroup: the attempt keeps no placements, each board's answer is its own row).
  async function recordCheckAttempt({ item, version, course, doc, learner, via, at, pathStepId, placements, boards = [], grader }) {
    const slate = { _id: checkSlateId(item._id, pathStepId), shareId: null }
    // a badge check's attempt rules, kept here and nowhere else (assessment.mjs): during a cool-off nothing is graded;
    // an attempt before the check is passed uses up one of the window's attempts, an answer after a pass is practice
    const standing = await standingOf(item, course, learner, pathStepId)
    const before = standing.win
    if (before.locked) throw coolingOff(before)
    holdForReview(standing, versionScript(version))
    const open = await attempts.start(slate, 'main', learner, { via, projectId: courseKey(item._id), courseVersion: doc.version, counted: !before.passed })
    const answered = await attempts.answer(slate, learner, { attemptId: open._id, boardId: 'main', placements, rev: open.rev, via })
    const { doc: graded } = await attempts.submit(slate, learner, { attemptId: answered._id, boardId: 'main', via }, async (attempt) => {
      const marked = await grader(attempt)
      // kept with the grade, in the same write: the rules it was taken under, what it asked and, when it did not pass,
      // the stops to look at again before the next one
      const missed = !before.passed && percentOf(marked.score, marked.max) < before.passMark
      const kept = before.passed ? null : { rules: CHECK_RULES, form: before.attempt, ...(missed && { review: await reviewFor({ item, version, pathStepId, attempt, form: before.attempt, graded: marked.perQuestion, boards }) }) }
      return { ...marked, keyRev: version.n, ...(kept && { kept }) }
    })
    const percent = percentOf(graded.score, graded.max)
    const pathStep = course.path.find((p) => p.stepId === pathStepId) || null
    // the learner's checks, read afresh from their attempts (as courses.mjs refresh does for a project course)
    // (a pass made outside the badge-check rules, during a cool-off, never counts as the best: assessment.mjs)
    const tried = await attempts.mine(slate._id, 'main', learner)
    const within = passedWithinRules(tried, assessmentPolicy(course, pathStep)), withAgents = passedWithinRules(tried, assessmentPolicy(course, pathStep), { agents: true })
    const mineAll = tried.filter((a) => a.state === 'submitted' && (percentOf(a.score, a.max) < passMarkOf(course, pathStep) || withAgents(a)))
    const best = (list) => list.reduce((top, a) => (!top || percentOf(a.score, a.max) > percentOf(top.score, top.max) ? a : top), null)
    const own = best(mineAll.filter((a) => a.via === 'app'))
    // (once they passed it themselves, their own is the one to show: an agent's may have more points)
    const any = own && percentOf(own.score, own.max) >= passMarkOf(course, pathStep) ? own : best(mineAll)
    const kept = await progress.update(courseKey(item._id), learner, (mine) => ({
      steps: { ...mine.steps, [pathStepId]: { ...(mine.steps[pathStepId] || {}), seenAt: mine.steps[pathStepId]?.seenAt || new Date(at), attempts: tried.filter((a) => a.state === 'submitted').length, best: any ? { score: any.score, max: any.max, via: any.via } : null, bestApp: own ? { score: own.score, max: own.max } : null } },
      courseVersion: doc.version,
    }), { limit: false })
    const out = await stampAndAward(item, course, learner, kept, via)
    const after = await windowFor(item, course, learner, pathStepId)
    return {
      record: { answer: null, correct: percent >= passMarkOf(course, pathStep) && within(graded), score: graded.score, max: graded.max, percent, perQuestion: graded.perQuestion || [], attemptId: graded._id, via: graded.via },
      credential: out.credential, progress: { ...progressView(course, out.doc), ...(out.held && { certificateHeld: out.held }) },
      assessment: { pathStepId, ...assessmentView(after) },
    }
  }

  // ---- badge checks: their attempts, cool-off and what is said before a pass (assessment.mjs) ----------------------

  /**
   * Where this learner stands on the badge check of path step `pathStepId`, read from their attempts: the window
   * (attemptWindow), every graded attempt in the order made, the one that passed it, and the last one that did not
   * (its review says what to look at again; null once passed).
   */
  async function standingOf(item, course, learner, pathStepId) {
    const policy = assessmentPolicy(course, course.path.find((p) => p.stepId === pathStepId) || null)
    const docs = await attempts.mine(checkSlateId(item._id, pathStepId), 'main', learner)
    const win = attemptWindow(docs, policy, now())
    const within = passedWithinRules(docs, policy)
    const graded = docs.filter((d) => d.state === 'submitted').sort((a, b) => new Date(a.submittedAt || 0) - new Date(b.submittedAt || 0) || a.n - b.n)
    const missed = graded.filter((d) => d.counted === true && percentOf(d.score, d.max) < policy.passMark)
    return { win, graded, passing: graded.find(within) || null, missed: win.passed ? null : missed.at(-1) || null }
  }
  const windowFor = async (...args) => (await standingOf(...args)).win
  /** After an attempt that did not pass, the next one opens once its stops were looked at again (check-guide.mjs). */
  function holdForReview({ win, missed }, script) {
    const left = reviewLeft(missed?.review, script)
    if (win.passed || !left.length) return
    const stops = left.map((s) => stopTitle(script, s.stopId))
    throw fail(409, 'review_first', `Look again at ${stops.length} ${stops.length === 1 ? 'stop' : 'stops'} first: ${stops.join(', ')}. Then attempt ${win.attempt} opens. Reload this page to see ${stops.length === 1 ? 'it' : 'them'}.`, { stops: left.map((s) => ({ stopId: s.stopId, title: stopTitle(script, s.stopId) })) })
  }
  /** A badge check's questions as written, when they are the ones on its boards (`places` of them); else null. */
  async function writtenFor(item, version, hidden, pathStepId, places) {
    try {
      const found = checkQuestions ? await checkQuestions(item, version, hidden, pathStepId) : null
      return found && found.questions.length === places ? found : null
    } catch (error) {
      console.error('[learn] check questions', error?.message) // eslint-disable-line no-console
      return null
    }
  }
  // (an attempt's other questions are read from learn.checkCard, which is the person's alone)
  const OTHER_QUESTIONS = 'This attempt asks other questions than the course slate shows, and only your person can take it, in the course.'
  const boardsOf = (components, component) => (component.checkStepId
    ? [...components.values()].filter((c) => c.checkStepId === component.checkStepId).sort((a, b) => (a.place ?? 0) - (b.place ?? 0)) : [component])
  const placesOf = (boards) => (boards.length === 1 && !boards[0].checkStepId ? boards[0].model?.quiz?.questions?.length || 0 : boards.length)
  /** A badge check's boards as attempt n asks them (each the one on the slate, unless its author wrote other questions). */
  async function boardsAt(item, version, hidden, pathStepId, boards, n) {
    const written = await writtenFor(item, version, hidden, pathStepId, placesOf(boards))
    if (!written?.questions.some((q) => q?.alternates?.length)) return { written, boards, picks: null }
    const picks = formFor(written.questions, n)
    const grouped = Boolean(boards[0]?.checkStepId)
    return { written, picks, boards: boards.map((board, i) => componentForm(board, { ...written, picks, index: grouped ? i : null })) }
  }
  /** The review kept on an attempt that did not pass. Its topics never stop a grade: without them the next attempt opens. */
  async function reviewFor({ item, version, pathStepId, attempt, form, graded, boards }) {
    try {
      const script = versionScript(version)
      const written = await writtenFor(item, version, await hiddenOf(item, version.n), pathStepId, (graded || []).length)
      const picks = written ? formFor(written.questions, form) : []
      // a check whose questions can't be read any more: its boards' own words find the lessons they were taught in
      const words = (q) => { const board = boards.find((b) => b.id === q.componentId) || boards[0]; const stage = board?.model?.quiz?.questions?.find((s) => s.qid === q.qid); return { prompt: stage?.prompt || board?.model?.title, choices: stage?.labels || [], chips: board?.model?.cards || [] } }
      const questions = written ? written.questions.map((q, i) => ({ ...questionAt(q, picks[i]), alternates: [q, ...(q.alternates || [])].map(({ alternates: _a, ...one }) => one) })) : (graded || []).map(words)
      const courseOrder = await orderOf(item, version).catch(() => script.steps.map((s) => s.id))
      return reviewOf({ graded, questions, script, facts: courseFacts(version.content, versionScript(version)), pathStepId, courseOrder, seed: attempt._id })
    } catch (error) {
      console.error('[learn] check review', error?.message) // eslint-disable-line no-console
      return { v: 1, stops: [], done: {} }
    }
  }
  /** The stops that taught what a check asks, whatever was missed (at most three, in the course's order). */
  async function lessonsOf({ item, version, hidden, pathStepId, boards }) {
    const script = versionScript(version)
    const written = await writtenFor(item, version, hidden, pathStepId, placesOf(boards))
    const facts = courseFacts(version.content, script)
    const named = new Set((written?.questions || []).flatMap((q) => stopsOf(q, { script, facts, pathStepId })))
    return script.steps.map((s) => s.id).filter((id) => named.has(id)).slice(0, GUIDE_LIMITS.stops)
  }
  /** The refusal during a cool-off: when the next attempt opens, for the strip to say in the learner's own time. */
  const coolingOff = (win) => fail(429, 'cool_off', `You have used all ${win.of} attempts at this badge check. Your next attempt opens ${untilWords(win.retryAt, now())}.`, { retryAt: win.retryAt, attempts: win.of, coolOffHours: win.coolOffHours })
  /** The badge checks of a version, by path step: { [pathStepId]: assessmentView } for this learner. */
  async function assessmentsOf(item, version, course, learner) {
    const out = {}
    const ids = new Set()
    for (const c of (await componentsFor(item, version, await hiddenOf(item, version.n)).catch(() => new Map())).values()) if (isAssessment(c) && c.pathStepId) ids.add(c.pathStepId)
    for (const s of versionScript(version).steps || []) if (s.kind === 'eraCheck' && s.pathStepId) ids.add(s.pathStepId)
    for (const id of ids) if (course.path.some((p) => p.stepId === id)) out[id] = assessmentView(await windowFor(item, course, learner, id))
    return out
  }

  // A check group (an era check made of one board per question, all sharing checkStepId): each board is graded as its
  // own component; once every board of the group has this learner's answer, the group is graded over its summed points
  // (gradeGroup: the pass mark stays a percentage, 75% or 80% as before) and kept as one attempt at the path check, so
  // the gate need: 'passed', the learner's progress and the certificate read it as they read an era check. Every
  // board's row then says whether the group passed (its `correct`), so the gate on the group's last board opens.
  //
  // The truth a group board draws (true values, the right order, the expert tree) IS its key, so it is held back (the
  // row's heldTruth, never sent) until the group has passed: released earlier, it would let a learner answer a board
  // again with the key and pass the certificate check on it. A failed group gets right-or-not and explanations only, as
  // an era check always did, and may try again. Once passed, every board's truth is released to this learner, and a
  // board answered again after that is practice: no new attempt at the path check (its grade stays as passed).
  async function gradeCheckGroup({ item, version, course, doc, learner, via, at, component, components, passedBefore = false, attemptN = null }) {
    const members = boardsOf(components, component)
    // a badge check is one attempt at a time: only the answers given in this attempt (attemptN) make it up, so a group
    // failed once is answered whole again, never re-graded by one board moved (each move would use up an attempt).
    // A row from before attempts were numbered counts as this attempt's, unless its group was graded: then that attempt is over.
    const rows = (await responses.find({ _id: { $in: members.map((m) => `${doc._id}:${m.id}`) } }).toArray())
      .filter((r) => attemptN === null || passedBefore || (!r.group && (r.attemptN === undefined || r.attemptN === attemptN)))
    const rowOf = (id) => rows.find((r) => r._id === `${doc._id}:${id}`) || null
    const pathStepId = component.pathStepId || members.find((m) => m.pathStepId)?.pathStepId || null
    const pathStep = course.path.find((p) => p.stepId === pathStepId)
    const marked = gradeGroup(members, rowOf, passMarkOf(course, pathStep))
    // a badge check is passed by an attempt its learner answered whole: one answer of an agent makes it the agent's,
    // whoever gave the last one
    const byAgent = Boolean(pathStep) && !passedBefore && rows.some((r) => r.via === 'agent')
    let group = byAgent ? { ...marked, passed: false, byAgent: true } : marked
    if (!group.complete) return { group }
    if (passedBefore) {
      // practice after a pass: the group's recorded grade, the gate and the certificate stay as they were
      const kept = rows.find((r) => r.group?.passed)?.group || null
      return { group: { ...group, ...(kept && { score: kept.score, max: kept.max, percent: kept.percent }), passed: true }, practice: true }
    }
    let credential = null
    let progressOut = null
    let assessment = null
    if (pathStep) {
      const out = await recordCheckAttempt({ item, version, course, doc, learner, via: byAgent ? 'agent' : via, at, pathStepId, placements: [], boards: members, grader: () => ({ score: group.score, max: group.max, perQuestion: group.perQuestion }) })
      credential = out.credential
      progressOut = out.progress
      assessment = out.assessment
      // (as it was kept: a person and their agent who answer in the same moment share one attempt, and it says whose it became)
      const theirs = out.record.via === 'agent'
      group = { ...marked, passed: marked.passed && !theirs && out.record.correct, ...(theirs && { byAgent: true }) }
    }
    // (never a grade that did not pass over one that did, of a check passed in the same moment)
    const passed = group.passed || Boolean(assessment?.passed)
    await responses.updateMany({ _id: { $in: rows.map((r) => r._id) }, ...(!group.passed && { 'group.passed': { $ne: true } }) }, { $set: { correct: passed, group: { checkStepId: group.checkStepId, score: group.score, max: group.max, percent: group.percent, passed } } })
    // (a pass the badge-check rules do not count, graded during a cool-off, releases nothing: assessment.mjs)
    if (group.passed && (!assessment || assessment.passed)) {
      // passed: each board's held truth joins what was released to this learner (their own rows only)
      for (const row of rows) if (row.heldTruth) await responses.updateOne({ _id: row._id }, { $set: { release: { ...(row.release || {}), truth: row.heldTruth } } })
    }
    return { group, credential, progress: progressOut, assessment }
  }

  // learn.respond with a componentId: the learner's answer to a smart component on the course slate. Read against the
  // component's own board, graded here against the compiled keys (never in the browser), kept as the learner's row
  // (never on the slate), and only then is the reveal or explanation released to them.
  async function respondComponent(principal, { learner, item, doc, version, script, stepId, componentId, answer }) {
    const hidden = await hiddenOf(item, doc.version)
    let component = await componentFor(item, version, hidden, componentId)
    // a check group's boards stand at its era check's stops: the step's own id, then <step id>~q2, ~q3... (the player
    // sends the stop it is on)
    const atStop = stepId === component.stepId || (component.checkStepId && new RegExp(`^${component.stepId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}~q\\d+$`).test(String(stepId)))
    if (stepId !== undefined && !atStop) throw fail(404, 'not_found', 'That component is not at this step.')
    const step = script.steps.find((s) => s.id === component.stepId) || null
    const via = principal.kind === 'agent' ? 'agent' : 'app'
    const at = now()
    const msOnStep = doc.open?.stepId === component.stepId ? Math.min(Math.max(0, at - new Date(doc.open.at).getTime()), STEP_TIME_CAP_MS) : null
    const course = libraryCourse(item, version)
    // a badge check (an era check's board, or a board of its check group): its attempt rules first, on the server, then
    // the question this attempt asks here (after a pass, the one the passing attempt asked)
    const badge = isAssessment(component) && component.pathStepId && course.path.some((p) => p.stepId === component.pathStepId)
    const standing = badge ? await standingOf(item, course, learner, component.pathStepId) : null
    const win = standing?.win || null
    if (win?.locked) throw coolingOff(win)
    if (standing) {
      holdForReview(standing, script)
      component = await askedNow({ item, version, hidden, component, standing, answer, via })
    }
    const clean = readComponentAnswer(component, answer, grade)
    if (component.kind === 'rating') {
      // the finale's "Was this worth your time?": the column is the rating (1 to 5), kept as courses.rate keeps it
      const stars = starsOfPlacements(clean.placements)
      if (!stars) throw fail(400, 'invalid_request', 'Move your chip to a number from 1 to 5.')
      const rated = await rateThrough(principal, item, stars)
      return { stepId: component.stepId, componentId, interactionId: componentId, kind: 'rating', correct: null, stars: rated.stars, rating: rated.rating }
    }
    let record
    let credential = null
    let progressOut = null
    let truth = null
    let assessment = null
    if (component.kind === 'eraCheck') {
      if (!clean.placements) throw fail(400, 'invalid_request', 'An era check takes { placements }: where you put each chip.')
      const out = await gradeEraCheck({ item, version, course, doc, learner, via, at, pathStepId: component.pathStepId, board: component.model, keys: component.keys, placements: clean.placements })
      const { answer: _a, ...rest } = out.record
      record = rest
      credential = out.credential
      progressOut = out.progress
      assessment = out.assessment
    } else {
      const marked = gradeComponent(component, clean, grade)
      if (marked?.truth) ({ truth } = marked)
      const { truth: _t, ...kept } = marked || {}
      // a check group's board says right or not only once its group is graded (gradeCheckGroup, below)
      record = marked ? { ...kept, correct: component.checkStepId ? null : marked.score >= marked.max, ...(component.checkStepId && { ownCorrect: marked.score >= marked.max }) } : { correct: null }
    }
    const _id = `${doc._id}:${componentId}`
    const had = await responses.findOne({ _id })
    // a check group board's truth waits until its group has passed (gradeCheckGroup): kept as heldTruth, never sent
    const grouped = Boolean(component.checkStepId && record.score !== undefined)
    const heldTruth = grouped && truth && component.revealTruth !== false ? structuredClone(truth) : null
    // (a badge check's pass is its attempts': a group an agent passed, as kept until 2.106, is not its learner's)
    const passedBefore = grouped && (!badge || win.passed) && (await responses.find({ enrollmentId: doc._id, 'group.checkStepId': component.checkStepId, 'group.passed': true }).toArray()).length > 0
    // the attempt this answer belongs to (every submitted attempt at the path check counts toward the number)
    const attemptN = grouped && win ? win.attempt : null
    let release = releaseFor(component, { answered: true, perQuestion: record.perQuestion, truth: grouped && !passedBefore ? null : truth })
    const legacy = legacyAnswer(component, clean)
    const interactionId = component.interactionId || (component.pathStepId && component.kind === 'eraCheck' ? 'check:' + component.pathStepId : componentId)
    const kind = step?.kind || component.kind
    const row = {
      _id, enrollmentId: doc._id, itemId: item._id, version: doc.version, componentId, component: component.component, stopId: component.stepId, stepId: component.stepId,
      interactionId, kind, learner: learner.key, userId: learner.userId, guestId: learner.guestId, via,
      answer: legacy, ...(clean.response && { response: clean.response }), ...(clean.placements && { placements: clean.placements }), ...(clean.text !== undefined && { text: clean.text }), ...record,
      ...(release && { release }), ...(grouped && { heldTruth }), ...(attemptN !== null && { attemptN }), ...((component.form || had?.form) && { form: component.form || null }), private: Boolean(component.write && component.write.private !== false),
      msOnStep: msOnStep ?? had?.msOnStep ?? null, firstAnswer: had ? had.firstAnswer : (legacy ?? record.percent ?? null),
      firstCorrect: had ? had.firstCorrect : (record.correct ?? null), changes: had ? (had.changes || 0) + 1 : 0,
      firstAt: had?.firstAt || new Date(at), answeredAt: new Date(at),
    }
    // a board answered in a new attempt at a badge check leaves the last attempt's grade behind
    const stale = attemptN !== null && had?.group && !passedBefore
    await responses.updateOne({ _id }, { $set: row, ...(stale && { $unset: { group: '' } }) }, { upsert: true })
    let group = null
    if (grouped) {
      const out = await gradeCheckGroup({ item, version, course, doc, learner, via, at, component, components: await componentsFor(item, version, hidden), passedBefore, attemptN })
      group = out.group
      if (out.progress) { progressOut = out.progress; credential = out.credential }
      if (out.assessment) assessment = out.assessment
      // passed just now: this board's truth comes back with the grade (the other boards' are on their rows, learn.course)
      if (group.complete && group.passed && !passedBefore && heldTruth) release = { ...(release || {}), truth: heldTruth }
      // practice after a pass: this row keeps saying the group passed, so the gate stays open
      if (out.practice) await responses.updateOne({ _id }, { $set: { correct: true, group: { checkStepId: group.checkStepId, score: group.score, max: group.max, percent: group.percent, passed: true } } })
    }
    // an estimate's delight, said from everyone's answers: closer than most of the class (a yes or no, never who). On a
    // badge check it would say how good the answer was, so it waits for the pass
    let delight = null
    const quiet = badge && !passedBefore && !win?.passed && !assessment?.passed
    if (component.kind === 'estimate' && record.score !== undefined && !quiet) {
      const rows = await responses.find({ itemId: item._id, componentId }, { projection: { response: 1, placements: 1, enrollmentId: 1, form: 1 } }).toArray()
      const closer = closerThanMost(component, rows.filter((r) => (r.form || null) === (component.form || null)), row)
      if (closer !== null) delight = { closerThanMost: closer }
    }
    // a spectrum asked again: the learner's own earlier answer, so the board draws how far they moved
    const paired = component.pairsWith ? pairedAnswer(component, await componentsFor(item, version, hidden), await responses.find({ enrollmentId: doc._id }).toArray()) : null
    // A badge check says nothing about the answers until it is passed: a board of a check group says only that it was
    // answered (never its own score, nor how many pieces are right: that made brute force trivial), and a graded attempt
    // only its score. Once passed (or answered again after a pass, as practice) everything is said as before.
    // (passed within the rules: a pass graded during a cool-off, two tabs at once, says nothing more)
    const passedNow = Boolean(assessment?.passed) && (Boolean(group?.complete && group.passed) || (component.kind === 'eraCheck' && record.correct === true))
    const hush = badge && !passedBefore && !passedNow && !win?.passed
    if (badge && !assessment) assessment = { pathStepId: component.pathStepId, ...assessmentView(win) }
    if (hush) release = null
    const shown = hush ? (grouped ? null : { score: record.score, max: record.max, percent: record.percent, perQuestion: [] }) : record.score !== undefined ? { score: record.score, max: record.max, percent: record.percent, perQuestion: record.perQuestion } : null
    return {
      stepId: component.stepId, componentId, interactionId, kind, correct: group ? (group.complete ? group.passed : null) : row.correct ?? null,
      ...(shown && { ...shown }),
      ...(release && { release }), ...(release?.reveal && { reveal: release.reveal.text }),
      ...(group && { group: { checkStepId: group.checkStepId, answered: group.answered, of: group.of, complete: group.complete, ...(group.complete && { score: group.score, max: group.max, percent: group.percent, passed: group.passed, ...(group.byAgent && { byAgent: true }) }) } }),
      ...(assessment && { assessment }),
      ...(delight && { delight }), ...(paired && { paired }),
      ...(progressOut && { progress: { ...progressOut, credential } }),
    }
  }

  // The board a badge check's attempt asks at this place. An answer to another of its questions (an old page, a second
  // tab, an agent reading the slate) is refused, never graded against this one's answer.
  async function askedNow({ item, version, hidden, component, standing, answer, via }) {
    const group = boardsOf(component.checkStepId ? await componentsFor(item, version, hidden) : new Map(), component)
    const n = standing.passing ? standing.passing.form || 1 : standing.win.attempt
    const { boards, picks } = await boardsAt(item, version, hidden, component.pathStepId, group, n)
    const board = boards[group.indexOf(component)] || component
    if (!picks) return board
    const here = new Set((board.model?.cards || []).map((c) => c.id))
    const named = namedCards(answer)
    if (named.length && !named.some((id) => here.has(id))) throw fail(409, 'other_question', via === 'agent' ? OTHER_QUESTIONS : 'This attempt asks another question here. Reload this page to see it.')
    return board
  }

  // ---- team exercises: a run in a copy of a library course counts in the library course too ------------------------

  /** Credit a learner's team exercise in a library course they take, when enough people took part. */
  async function creditExercise(item, doc, learner, stepId, people) {
    const version = await versionOf(item, doc.version)
    const course = libraryCourse(item, version)
    const step = course.path.find((p) => p.stepId === stepId && p.kind === 'exercise')
    if (!step || people < (step.exercise?.minPeople ?? 2)) return false
    const kept = await progress.update(courseKey(item._id), learner, (mine) => {
      const fact = mine.steps[stepId] || {}
      return fact.credited ? null : { steps: { ...mine.steps, [stepId]: { ...fact, credited: true, seenAt: fact.seenAt || new Date(now()) } }, courseVersion: doc.version }
    }, { limit: false })
    await stampAndAward(item, course, learner, kept)
    return true
  }
  /** Runs that ended before the learner started the library course, or before runs were counted there: looked up as it opens. */
  async function pastTeam(item, doc, learner) {
    if (!sessions || !buildStore) return
    try {
      const course = libraryCourse(item, await versionOf(item, doc.version))
      const done = (await progress.get(courseKey(item._id), learner))?.steps || {}
      const open = course.path.filter((p) => p.kind === 'exercise' && !done[p.stepId]?.credited)
      if (!open.length) return
      const copies = (await progress.mine(learner)).filter((p) => !String(p.projectId).startsWith('lib:') && open.some((s) => p.steps?.[s.stepId]?.credited)).slice(0, 20)
      for (const copy of copies) {
        const built = (await buildStore.findOne({ _id: copy.projectId }))?.steps || {}
        for (const step of open) {
          if (!copy.steps?.[step.stepId]?.credited || built[step.stepId]?.fromLibrary !== item._id) continue
          const runs = (await sessions.ended(copy.projectId, step.stepId)).map((run) => Object.entries(run.participants || {}).filter(([, p]) => p?.credited).map(([id]) => id)).filter((ids) => ids.length)
          // the runs they were credited in; someone who took part as a guest is kept there under that guest's id, so then
          // only when every run had enough people
          const mine = runs.filter((ids) => ids.includes(learner.userId || learner.guestId))
          const people = mine.length ? Math.max(...mine.map((ids) => ids.length)) : runs.length ? Math.min(...runs.map((ids) => ids.length)) : 0
          await creditExercise(item, doc, learner, step.stepId, people)
        }
      }
    } catch (error) {
      console.error('[learn] team credit', error?.message) // eslint-disable-line no-console
    }
  }

  const iso = (value) => (value ? new Date(value).toISOString() : null)
  const playUrl = (item, stepId) => (appOrigin() ? new URL(`/library/${item.slug || item._id}/play${stepId ? '?step=' + encodeURIComponent(stepId) : ''}`, appOrigin()).href : null)

  // A completed course with no certificate because of the badge and issuer rules (certificates.mjs policyOf): the
  // learner is told so whenever the course opens again, not only by the call that completed it.
  // A guest is left out (the player asks them to make an account, heldOf).
  async function heldByPolicy(item, course, doc, learner) {
    if (!certificates?.policyOf || !learner?.userId || !doc?.completedAt || doc.credentialId) return {}
    try {
      const policy = await certificates.policyOf(certDrive(item), course)
      const { held } = policy?.problems?.length ? heldOf({ refused: CERTIFICATE_POLICY, message: policyHeldMessage(policy) }) : {}
      return held ? { certificateHeld: held } : {}
    } catch { return {} }
  }

  async function stateOf(item, enrollment, learner, credential = undefined) {
    const version = await versionOf(item, enrollment.version)
    const course = libraryCourse(item, version)
    const script = versionScript(version)
    const tour = await tourFor(item, version)
    const doc = await progress.get(courseKey(item._id), learner)
    // a badge already earned: Claim your badge opens it after a reload too (its address from the certificate id kept)
    if (credential === undefined && doc?.credentialId && appOrigin()) {
      credential = { certificateId: doc.credentialId, verifyUrl: new URL(`/verify/${encodeURIComponent(doc.credentialId)}`, appOrigin()).href }
      // and its Add to LinkedIn beside it (a revoked one has none)
      const shared = typeof certificates?.shareOf === 'function' ? await certificates.shareOf(doc.credentialId).catch(() => null) : null
      if (shared?.linkedInUrl) Object.assign(credential, { linkedInUrl: shared.linkedInUrl, issuer: shared.issuer })
    }
    const mine = await responses.find({ enrollmentId: enrollment._id }).toArray()
    const answers = {}
    const components = {}
    // the badge checks (assessment.mjs): where this learner stands on each, and which of their rows to hush or leave out
    const assessments = await assessmentsOf(item, version, course, learner)
    const all0 = mine.some((r) => r.componentId) ? await componentsFor(item, version, await hiddenOf(item, version.n)).catch(() => new Map()) : new Map()
    for (const r of mine) {
      const c = r.componentId ? all0.get(r.componentId) : null
      const view = c && isAssessment(c) && c.pathStepId ? assessments[c.pathStepId] : null
      if (view && !view.passed) {
        // a badge check not passed yet: a board answered in an earlier attempt starts the next one empty; one answered in
        // this attempt shows where the learner put it, and nothing about whether it is right (a row from before attempts were
        // numbered is an earlier attempt's once its group was graded, and so is one given after an agent's pass)
        if (c.checkStepId && (r.group || (Number.isInteger(r.attemptN) && r.attemptN < view.attempt))) continue
        const response = r.text === undefined ? responseOfRow(r) : null
        components[r.componentId] = {
          stopId: r.stopId, kind: r.kind, component: r.component, ...(response && { response }), ...(r.placements && { placements: r.placements }),
          correct: c.checkStepId ? null : r.correct ?? null, at: iso(r.answeredAt), ...(r.form && { form: r.form }),
          ...(!c.checkStepId && r.score !== undefined && { score: r.score, max: r.max, percent: r.percent, perQuestion: [] }),
        }
        continue
      }
      if (r.componentId) {
        // a smart component's answer is the learner's own: their answer (placements, values, an order, a tree) or
        // words, graded, and what was released
        const response = r.text === undefined ? responseOfRow(r) : null
        components[r.componentId] = {
          stopId: r.stopId, kind: r.kind, component: r.component, ...(response && { response }), ...(r.placements && { placements: r.placements }), ...(r.text !== undefined && { text: r.text }),
          correct: r.correct ?? null, at: iso(r.answeredAt), ...(r.score !== undefined && { score: r.score, max: r.max, percent: r.percent, perQuestion: r.perQuestion || [] }),
          ...(r.group && { group: r.group }), ...(r.release && { release: r.release }),
          // (another question than the slate's own, asked at a later attempt: its answer and its truth are of that one)
          ...(r.form && { form: r.form }),
        }
        continue
      }
      answers[r.interactionId] = {
        stepId: r.stepId, kind: r.kind, answer: r.answer, correct: r.correct ?? null, at: iso(r.answeredAt),
        ...(r.reveal && { reveal: r.reveal }), ...(r.explain && { explain: r.explain }),
        // a badge check not passed: its score only, never which question was right (assessment.mjs)
        ...(r.kind === 'eraCheck' && { score: r.score, max: r.max, percent: r.percent, perQuestion: r.correct ? r.perQuestion || [] : [] }),
      }
    }
    // the learner's own rating, back on the finale's rating board (their chip in its column)
    const rated = ratings ? await ratings.findOne({ _id: ratingId(item._id, learner) }) : null
    const ratingBoard = rated ? [...(await componentsFor(item, version, await hiddenOf(item, version.n))).values()].find((c) => c.kind === 'rating') : null
    const chip = ratingBoard?.model?.quiz?.questions?.[0]?.cards?.[0]
    if (chip) components[ratingBoard.id] = { stopId: ratingBoard.stepId, kind: 'rating', component: ratingBoard.component, placements: [{ cardId: chip, laneId: 'c' + rated.stars, index: 0 }], correct: null, at: iso(rated.at) }
    // a spectrum asked again: the learner's own earlier answer beside it (pairsWith), never anyone else's
    const all = mine.some((r) => r.componentId) ? await componentsFor(item, version, await hiddenOf(item, version.n)).catch(() => new Map()) : new Map()
    for (const c of all.values()) {
      const paired = c.pairsWith ? pairedAnswer(c, all, mine) : null
      if (paired) components[c.id] = { ...(components[c.id] || { stopId: c.stepId, kind: c.kind, component: c.component, correct: null }), paired }
    }
    return {
      // byYou: the course's own author taking it (the player leaves "Made with Slatebox" off for them: made-with.mjs)
      item: { id: item._id, slug: item.slug || item._id, title: item.title, license: item.license || '', ...(learner?.userId && item.authorId && item.authorId === learner.userId && { byYou: true }) },
      enrollment: {
        id: enrollment._id, version: enrollment.version, latestVersion: item.publishedVersion, at: enrollment.at || null,
        atStep: enrollment.atStep ?? (script.steps.some((s) => s.id === enrollment.at) ? enrollment.at : null), cam: cleanCam(enrollment.cam), beat: cleanBeat(enrollment.beat),
        place: continuePlace({ tour, script, eras: script.eras, at: enrollment.at }),
        // how far the nearest finish is: "Pick up where you left off: 7 stops to the finish" (course-finish.mjs)
        finish: finishLeft(tour, script, enrollment, progressView(course, doc)),
        startedAt: iso(enrollment.startedAt), completedAt: iso(doc?.completedAt), migratedFrom: enrollment.migratedFrom || [],
        seen: enrollment.seen || [], playUrl: playUrl(item, enrollment.atStep ?? enrollment.at),
      },
      course: { title: course.title, minutes: course.minutes || 0, badge: badgeView(item.origin === 'builtin' && item.kind === 'course' ? { libraryCourse: { itemId: item._id } } : {}, course), passMark: course.completion.passMark, path: course.path.map(({ slateId: _s, ...step }) => step) },
      script,
      ...(version.compiled && { slates: await courseSlatesOf(version) }),
      progress: { ...progressView(course, doc), ...(credential !== undefined && { credential }), ...(await heldByPolicy(item, course, doc, learner)) },
      answers,
      components,
      assessments,
      recall: await recallOf(item, version, enrollment, mine),
      rating: { mine: rated?.stars ?? null, canRate: Boolean(rateCourse) && item.status === 'published' && !ownCourse(item, learner), ...(ratingOf(item.course?.stats) && { course: ratingOf(item.course.stats) }) },
      next: await nextFor(item, learner),
    }
  }

  // ---- coming back: the quick recall, the finale's rating, the next course (recall.mjs) ----------------------------

  // what recallDeck reads from a learner's answer rows: how each check went (a course slate's check component row and
  // an older row alike), by interaction id: the latest row, and false first if it ever was
  function recallAnswersOf(rows) {
    const out = {}
    for (const r of rows) {
      if (r.kind !== 'check' || !r.interactionId) continue
      const had = out[r.interactionId]
      const first = r.firstCorrect ?? r.correct ?? null
      if (had && new Date(had.at) >= new Date(r.answeredAt)) { if (first === false) had.firstCorrect = false; continue }
      out[r.interactionId] = { kind: 'check', correct: r.correct ?? null, firstCorrect: had?.firstCorrect === false ? false : first, at: iso(r.answeredAt) }
    }
    return out
  }
  // the learner's recall for a course: recallDeck, each question naming its check board on the course slate
  async function recallOf(item, version, doc, rows) {
    const deck = recallDeck({ script: versionScript(version), answers: recallAnswersOf(rows), done: doc.recall, now: now(), seed: doc._id })
    if (!deck) return null
    const boardOf = new Map()
    for (const c of (await componentsFor(item, version, await hiddenOf(item, version.n))).values()) if (c.kind === 'check' && c.interactionId) boardOf.set(c.interactionId, c.id)
    const rounds = deck.rounds.map((r) => ({ ...r, questions: r.questions.map((q) => ({ ...q, componentId: boardOf.get(q.interactionId) || null })) }))
    return { ...deck, rounds, due: deck.due ? rounds.find((r) => r.day === deck.due.day) : null }
  }
  // course-moderation.mjs rate's id: the course and the caller's user id (principal.userId: a guest's own id, an
  // agent's person's), which is the learner's user or guest id
  const ratingId = (itemId, learner) => `${itemId}:${learner.userId || learner.guestId}`
  // the author taking their own course: they may play it, never rate it (a rating weighs in the catalog and indexing)
  // (a guest publishes courses too: their own id is the author id, as course-moderation.mjs reads it)
  const ownCourse = (item, learner) => Boolean(item.authorId && item.authorId === (learner.userId || learner.guestId))
  const learnerDocs = (learner) => enrollments.find(learner.userId ? { $or: [{ userId: learner.userId }, { guestId: learner.userId }] } : { guestId: learner.guestId }).toArray()

  // The finale's Next course: same topic (the course record's topic), 15 minutes or less, public, not started; else a
  // built-in course's related courses (library-courses/related.mjs), else the topic's best (recall.mjs nextCourse).
  async function nextFor(item, learner) {
    const topic = item.course?.topic
    const related = String(item._id).startsWith(COURSE_PACK_PREFIX) ? relatedCourseSlugs(String(item._id).slice(COURSE_PACK_PREFIX.length)).map((slug) => COURSE_PACK_PREFIX + slug) : []
    if (!topic && !related.length) return null
    // bounded: a topic with many courses reads at most this many (the finale opens on every course state)
    const which = [...(topic ? [{ 'course.topic': topic }] : []), ...(related.length ? [{ _id: { $in: related } }] : [])]
    const found = (await items.find({ kind: 'course', status: 'published', 'course.visibility': { $ne: 'unlisted' }, _id: { $ne: item._id }, ...(which.length === 1 ? which[0] : { $or: which }) }, { limit: 50 }).toArray())
    if (!found.length) return null
    const started = (await learnerDocs(learner)).map((d) => d.itemId)
    const candidates = []
    for (const c of found) {
      let minutes = Number(c.course?.minutes)
      if (!Number.isFinite(minutes) || minutes <= 0) minutes = Number((await versions.findOne({ itemId: c._id, n: c.publishedVersion }))?.content?.course?.minutes)
      candidates.push({ id: c._id, slug: c.slug || c._id, title: c.title, topic: c.course?.topic, minutes, status: c.status, visibility: c.course?.visibility || 'public', hidden: Boolean(c.course?.reports?.hiddenAt), stats: c.course?.stats })
    }
    return nextCourse({ current: { id: item._id, topic }, candidates, started, related })
  }

  // The finale's rating board answers through the one rate (course-moderation.mjs, as courses.rate): its rules (a learner
  // who started it, never its author, not while it is being checked) and its store. Its errors come back as this
  // service's own.
  async function rateThrough(principal, item, stars) {
    if (!rateCourse) throw fail(501, 'not_available', 'Ratings are not available on this server.')
    let out
    try { out = await rateCourse(principal, { itemId: item._id, stars }) } catch (error) {
      if (error?.status && error?.code) throw fail(error.status, error.code, error.message, error.details)
      throw error
    }
    return { stars: out.stars, rating: out.count > 0 && out.average !== null ? { mean: out.average, count: out.count } : null }
  }

  // A guest's ratings become the account's (course-moderation.mjs ids: '<itemId>:<guest id>' to '<itemId>:<user id>');
  // where the account already rated the course, the account's stays and the guest's leaves the course's totals, so
  // nobody counts twice.
  async function moveRatings(guestId, userId) {
    if (!ratings || guestId === userId) return
    for (const rating of await ratings.find({ userId: guestId }).toArray()) {
      const next = `${rating.itemId}:${userId}`
      if (!(await ratings.findOne({ _id: next }))) await ratings.insertOne({ ...rating, _id: next, userId })
      else await items.updateOne({ _id: rating.itemId }, { $inc: { 'course.stats.ratingSum': -(rating.stars || 0), 'course.stats.ratingCount': -1 } })
      await ratings.deleteOne({ _id: rating._id })
    }
  }

  // The real slates the enrollment's version plays (course-publish.mjs): never another version's, so a course published
  // again leaves this learner on the slates they started; their tour is the root slate's presentation.
  async function courseSlatesOf(version) {
    const compiled = version.compiled
    const keyOf = Object.fromEntries(Object.entries(compiled.slates).map(([key, s]) => [s.slateId, key]))
    const slates = Object.fromEntries(Object.entries(compiled.slates).map(([key, s]) => [key, { shareId: s.shareId, up: s.up || null }]))
    const row = presentations ? await presentations.findOne({ _id: compiled.presentationId }, { projection: { deck: 1 } }) : null
    return { version: version.n, root: compiled.root, rootKey: keyOf[compiled.rootSlateId] || null, slates, tour: row?.deck || null }
  }

  async function enrollmentFor(principal, key) {
    const learner = learnerOf(principal)
    const item = await itemFor(principal, key)
    const doc = await enrollments.findOne({ _id: enrollmentId(item._id, learner) })
    return { learner, item, doc }
  }

  /**
   * The growth funnel's catch-up (funnel-core.mjs catchUpCourses, 2026-12-13): the library courses an account (a member,
   * or a guest by its own id) has started, and how many different stops of each course's tour it has reached, counted
   * as step counts them (seen ids that are stops of the tour). Read only, by the indexed userId and guestId: at most 50 enrollments.
   * → [{ itemId, stops }]
   */
  async function reachedStops(accountId) {
    if (typeof accountId !== 'string' || !accountId) return []
    const cursor = enrollments.find({ $or: [{ userId: accountId }, { guestId: accountId }] }, { projection: { itemId: 1, version: 1, seen: 1 } })
    const docs = (await (typeof cursor.limit === 'function' ? cursor.limit(50) : cursor).toArray()).slice(0, 50)
    const out = []
    for (const doc of docs) {
      if (typeof doc?.itemId !== 'string') continue
      let stops = 0
      try {
        const item = await items.findOne({ _id: doc.itemId })
        if (item) {
          const inTour = new Set(await orderOf(item, await versionOf(item, doc.version)))
          stops = (doc.seen || []).filter((id) => inTour.has(id)).length
        }
      } catch { /* a course that can no longer be read: started, no stops */ }
      out.push({ itemId: doc.itemId, stops })
    }
    return out
  }

  // One badge check of a course someone takes. A person's own (or a guest's): never an agent's, whatever it may read.
  async function checkFor(principal, { itemId, pathStepId }) {
    if (principal?.kind === 'agent') throw fail(403, 'forbidden', 'A badge check is taken by the person, never by an agent.')
    const { learner, item, doc } = await enrollmentFor(principal, itemId)
    if (!doc) throw fail(404, 'not_enrolled', 'Start the course first.')
    const version = await versionOf(item, doc.version)
    const course = libraryCourse(item, version)
    if (!course.path.some((p) => p.stepId === pathStepId && p.kind === 'check')) throw fail(404, 'not_found', 'That check is not in this course.')
    return { learner, item, doc, version, course, standing: await standingOf(item, course, learner, pathStepId) }
  }

  // Every question of a passed check: its right answer in words, its reason, the attempts it was missed in and, where
  // the learner's last answer was not all right, what they answered. The questions the passing attempt asked first, then
  // any other an earlier attempt asked and missed. Called only for a check passed within its rules (checkCard).
  async function answersOf({ item, version, hidden, doc, pathStepId, boards, standing }) {
    const { graded, passing } = standing
    const made = new Map()
    const at = async (form) => { if (!made.has(form)) made.set(form, await boardsAt(item, version, hidden, pathStepId, boards, form)); return made.get(form) }
    const grouped = Boolean(boards[0]?.checkStepId)
    const rows = await responses.find({ enrollmentId: doc._id }).toArray()
    const out = new Map()
    const add = async (form) => {
      const { boards: asked, written, picks } = await at(form)
      asked.forEach((board, i) => {
        for (const [q, rule] of (board.model?.behaviour?.rules || []).filter((r) => r.kind === 'answer').flatMap((r) => r.questions || []).entries()) {
          const place = grouped ? i : q
          const pick = picks?.[place] || 0
          const key = `${place}|${pick}`
          if (out.has(key)) continue
          const question = written ? questionAt(written.questions[place], pick) : null
          const stage = board.model.quiz?.questions?.find((s) => s.qid === rule.qid)
          const row = rows.find((r) => r.componentId === board.id && (r.form || null) === (board.form || null))
          const mark = row?.perQuestion?.find((p) => p.qid === rule.qid)
          out.set(key, {
            question: place + 1, componentId: board.id, prompt: question?.prompt || stage?.prompt || board.model.title, right: rightWords(board, rule.qid),
            reason: board.release?.explain?.[rule.qid] || board.release?.reveal || '', missedIn: [],
            ...(row && mark && mark.points < mark.max && { yours: ownWords(board, rule.qid, responseOfRow(row)) }),
          })
        }
      })
      return picks
    }
    await add(passing.form || 1)
    for (const [i, attempt] of graded.slice(0, graded.indexOf(passing)).entries()) {
      const { picks } = await at(attempt.form || 1)
      for (const [q, mark] of (attempt.perQuestion || []).entries()) {
        if (mark.points >= mark.max) continue
        const place = grouped ? boards.findIndex((b) => b.id === mark.componentId) : q
        const key = `${place}|${picks?.[place] || 0}`
        if (!out.has(key)) await add(attempt.form || 1)
        out.get(key)?.missedIn.push(i + 1)
      }
    }
    // an earlier attempt's other questions are listed only when they were missed, and say they were not asked this time
    return [...out.values()].map((q, i) => (i < placesOf(boards) ? q : { ...q, earlier: true })).filter((q) => !q.earlier || q.missedIn.length)
  }

  return {
    reachedStops,
    /**
     * learn.enroll: start (or pick up) a library course. Idempotent: an enrollment already made answers as it is.
     * latest: true moves an enrollment to the course's latest published version; an enrollment on a built-in version
     * the server can no longer answer (stale) is moved there without asking.
     */
    async enroll(principal, { itemId, latest = false, run = null }) {
      const learner = learnerOf(principal)
      const item = await itemFor(principal, itemId)
      const _id = enrollmentId(item._id, learner)
      let doc = await enrollments.findOne({ _id })
      let movedFrom = null
      if (!doc) {
        const version = await versionOf(item, item.publishedVersion)
        const at = new Date(now())
        doc = {
          _id, itemId: item._id, slug: item.slug || item._id, version: version.n, learner: learner.key, userId: learner.userId, guestId: learner.guestId,
          via: principal.kind === 'agent' ? 'agent' : 'app', at: null, open: null, times: {}, seen: [], migratedFrom: [], startedAt: at, updatedAt: at, rev: 1,
          ...runFields(null, run),
        }
        try {
          await enrollments.insertOne(doc)
          // this learner's first enrollment in this course (the growth funnel's course-start, once per account per course)
          count(learner, 'course-start', item)
        } catch (error) {
          if (error?.code !== 11000) throw error
          doc = await enrollments.findOne({ _id })
        }
        const from = await migrate(item, version, learner)
        if (from.length) doc = (await write(doc, { migratedFrom: from })) || (await enrollments.findOne({ _id }))
      } else if (doc.version !== item.publishedVersion && (latest || (await versionOf(item, doc.version).then((v) => stale(item, v), () => false)))) {
        // the place comes along: the same stop in the new version, else its nearest earlier stop still there
        const next = await versionOf(item, item.publishedVersion)
        movedFrom = doc.version
        const from = await orderOf(item, await versionOf(item, doc.version)).catch(() => null)
        const order = await orderOf(item, next)
        const known = new Set(versionScript(next).steps.map((s) => s.id))
        doc = await change(_id, (mine) => {
          const at = nearestStop(order, mine.at, { from, atStep: mine.atStep })
          return { version: next.n, at, atStep: at ? stepOfStop(order, known, at) : null, cam: null, open: null }
        })
      }
      await pastTeam(item, doc, learner)
      // the run this opening plays (a quick-run enrollment going on in the full course: full: true)
      if (runFields(doc, run)) doc = await change(_id, (mine) => runFields(mine, run))
      const state = await stateOf(item, doc, learner)
      // moved to a newer version just now: the player says so once (the course was updated; their place came along)
      return movedFrom !== null && movedFrom !== doc.version ? { ...state, updatedFrom: movedFrom } : state
    },

    /** learn.course: the course as this learner takes it (script, place, progress, their own answers). */
    async state(principal, { itemId }) {
      const { learner, item, doc } = await enrollmentFor(principal, itemId)
      if (!doc) throw fail(404, 'not_enrolled', 'Start the course first.')
      await pastTeam(item, doc, learner)
      return stateOf(item, doc, learner)
    },

    /**
     * A team exercise's run ended in a course (sessions.mjs close): where that course is a copy of a library course,
     * each person credited who takes the library course is credited there too, by its own rule (enough people took part).
     * Whoever starts it later gets it as it opens (pastTeam). Never in the way of the run's end.
     */
    async creditTeam({ projectId, stepId, credited = [] }) {
      try {
        if (!buildStore || !credited.length) return 0
        const from = (await buildStore.findOne({ _id: projectId }))?.steps?.[stepId]?.fromLibrary
        const item = from ? await items.findOne({ _id: from }) : null
        if (!item) return 0
        let count = 0
        for (const person of credited) {
          const learner = learnerOf({ kind: person.guest ? 'guest' : 'person', userId: person.userId })
          const doc = await enrollments.findOne({ _id: enrollmentId(item._id, learner) })
          if (doc && await creditExercise(item, doc, learner, stepId, credited.length)) count += 1
        }
        return count
      } catch (error) {
        console.error('[learn] team credit', error?.message) // eslint-disable-line no-console
        return 0
      }
    },

    /**
     * learn.checkCard: one badge check as its card shows it: where the learner stands, the stops to look at again after
     * an attempt that did not pass (each with its short practice), the boards this attempt asks where they are not the
     * ones on the slate, and, only once it is passed within its rules, every question with its answer and its reason.
     */
    async checkCard(principal, { itemId, pathStepId }) {
      const { learner, item, doc, version, course, standing } = await checkFor(principal, { itemId, pathStepId })
      const { win, graded, passing, missed } = standing
      const script = versionScript(version)
      const left = win.passed ? [] : reviewLeft(missed?.review, script)
      const last = passing || graded.at(-1) || null
      const n = passing ? passing.form || 1 : win.attempt
      const hidden = await hiddenOf(item, doc.version)
      const components = await componentsFor(item, version, hidden)
      const first = [...components.values()].find((c) => isAssessment(c) && c.pathStepId === pathStepId)
      const boards = first ? boardsOf(components, first) : []
      const open = win.passed || (!win.locked && !left.length)
      const asked = boards.length && open ? await boardsAt(item, version, hidden, pathStepId, boards, n) : null
      const facts = courseFacts(version.content, versionScript(version))
      const known = new Set(script.steps.map((s) => s.id))
      const stops = win.passed ? [] : (missed?.review?.stops || []).filter((s) => known.has(s.stopId))
      // an attempt from before stops were named holds nobody: the check's lessons are offered, and the next one is open
      const offered = !win.passed && missed && !missed.review ? await lessonsOf({ item, version, hidden, pathStepId, boards }) : []
      return {
        pathStepId, title: course.path.find((p) => p.stepId === pathStepId)?.title || '',
        state: win.passed ? 'passed' : win.locked ? 'locked' : left.length ? 'review' : 'ready',
        assessment: assessmentView(win),
        last: last ? { attempt: graded.indexOf(last) + 1, score: last.score, max: last.max, percent: percentOf(last.score, last.max), at: iso(last.submittedAt), ...(last.via === 'agent' && { byAgent: true }) } : null,
        review: offered.length ? { left: 0, optional: true, all: true, stops: offered.map((stopId) => ({ stopId, title: stopTitle(script, stopId), done: false, ask: null })) } : stops.length ? {
          left: left.length, ...(missed.review.wide && { all: true }),
          stops: stops.map((s) => {
            const done = Boolean(missed.review.done?.[s.stopId])
            const choices = done ? null : askWords(s.ask, facts)
            return { stopId: s.stopId, title: stopTitle(script, s.stopId), done, ask: choices ? { prompt: 'Which of these does this stop say?', choices } : null }
          }),
        } : null,
        boards: (asked?.boards || []).map((b) => {
          const order = laneOrder(b.model, n, `${doc._id}:${pathStepId}`)
          return { componentId: b.id, ...(n > 1 && Object.keys(order).length && { order }), ...(b.form && { form: b.form, prompt: b.prompt, model: b.model }) }
        }).filter((b) => b.order || b.form),
        answers: win.passed && passing ? await answersOf({ item, version, hidden, doc, pathStepId, boards, standing }) : null,
      }
    },

    /**
     * learn.checkPractice: the short practice at a stop to look at again: `pick`, the statement this stop says. As many
     * tries as it takes. A stop with too few facts for a question is done by being on it. The last one opens the next attempt.
     */
    async checkPractice(principal, { itemId, pathStepId, stopId, pick }) {
      const { learner, doc, version, standing } = await checkFor(principal, { itemId, pathStepId })
      take(doc._id)
      const script = versionScript(version)
      const review = standing.missed?.review
      const stop = reviewLeft(review, script).find((s) => s.stopId === stopId)
      const left = reviewLeft(review, script).length
      if (!stop) {
        if (review?.done?.[stopId]) return { stopId, right: true, done: true, left }
        throw fail(409, 'nothing_to_review', 'There is nothing to look at again at this stop.')
      }
      if (askWords(stop.ask, courseFacts(version.content, versionScript(version)))) {
        if (!Number.isInteger(pick) || pick < 0 || pick >= stop.ask.factIds.length) throw fail(400, 'invalid_request', 'Pick one of the statements.')
        if (pick !== stop.ask.right) return { stopId, right: false, done: false, left }
      } else if (doc.open?.stepId !== stopId) throw fail(409, 'open_stop_first', 'Open this stop first.')
      await attempts.reviewed(standing.missed._id, learner, stopId)
      return { stopId, right: true, done: true, left: left - 1 }
    },

    /**
     * learn.courseStep: the learner opened a step or stop (event open), is still on it (stay: the player's heartbeat
     * while the stop is on screen) or left it (leave), for a guest as for a member.
     * `stopId` is where they are (a stop of the course slate's tour, or a script step; defaults to stepId), kept as the
     * place to resume on any device; `cam` ({ slateKey, viewbox }) is the camera when they left while exploring, null
     * or absent for the stop's own framing. The server's clock times the script step the stop stands for; an exhibit
     * open long enough reads its lesson; the last chapter of an overview reaches its last slide.
     */
    async step(principal, { itemId, stepId, stopId, cam, beat, event = 'open', run = null }) {
      const { learner, item, doc } = await enrollmentFor(principal, itemId)
      if (!doc) throw fail(404, 'not_enrolled', 'Start the course first.')
      take(doc._id)
      const version = await versionOf(item, doc.version)
      const script = versionScript(version)
      const order = await orderOf(item, version)
      const scriptIds = new Set(script.steps.map((s) => s.id))
      const stop = stopId ?? stepId
      const known = (id) => typeof id === 'string' && (scriptIds.has(id) || order.includes(id))
      if (!known(stepId) || !known(stop)) throw fail(404, 'not_found', 'That step is not in this course.')
      const camera = cleanCam(cam)
      if (cam != null && !camera) throw fail(400, 'invalid_request', 'A camera is { slateKey, viewbox: { x, y, width, height } } with a width and height above 0.')
      // the script step the move stands for: timed, counted toward progress (none before the first step: the overview)
      const timed = stepOfStop(order, scriptIds, stepId)
      const step = timed ? script.steps.find((s) => s.id === timed) : null
      if (beat != null && !cleanBeat(beat)) throw fail(400, 'invalid_request', 'A beat is the id of a beat of the stop (letters, digits, - and _).')
      // the beat of the stop the camera rests on (camera journeys): where the learner resumes, on that very beat
      const place = { at: stop, atStep: stepOfStop(order, scriptIds, stop), cam: camera, beat: cleanBeat(beat) }
      const at = now()
      let spent = 0
      let left = null
      // different stops of the tour reached, before and after this move (the funnel's course-stop)
      const inTour = new Set(order)
      const reached = { before: 0, after: 0 }
      const saved = await change(doc._id, (mine) => {
        const times = { ...(mine.times || {}) }
        const seen = new Set(mine.seen || [])
        left = mine.open
        spent = 0
        if (left?.stepId) {
          spent = Math.min(Math.max(0, at - new Date(left.at).getTime()), STEP_TIME_CAP_MS)
          times[left.stepId] = (times[left.stepId] || 0) + spent
        }
        if (event === 'leave') return { times, open: null, ...place }
        // still on screen (the player's heartbeat): the open step keeps its clock running from now; the place stays
        if (event === 'stay') return { times, open: left?.stepId ? { stepId: left.stepId, at: new Date(at) } : null }
        reached.before = [...seen].filter((id) => inTour.has(id)).length
        seen.add(stop)
        if (timed) seen.add(timed)
        reached.after = [...seen].filter((id) => inTour.has(id)).length
        return { times, seen: [...seen], open: timed ? { stepId: timed, at: new Date(at) } : null, ...place, ...runFields(mine, run) }
      })
      // a learner's own move (never an agent's) into stops they had not reached: how far into the course they get
      if (event === 'open' && principal.kind !== 'agent') countStops(learner, item, reached.before, reached.after)
      // the quick run's finale reached (growth.mjs COURSE_QUICK_STEPS: once per account per course, the funnel keeps it
      // once): the quickFirst read counts learners who finish the run, not who reach the course's last stop
      if (event === 'open' && runOf(run) === 'quick' && principal.kind !== 'agent' && (await finaleStops(item, version, script)).has(stop)) count(learner, 'course-quick-finale', item)
      // the facts deriveProgress reads, on the path steps the script stands for
      const course = libraryCourse(item, version)
      const leftStep = left?.stepId ? script.steps.find((s) => s.id === left.stepId) : null
      const lastChapter = (pathStepId) => script.steps.filter((s) => s.kind === 'chapter' && s.pathStepId === pathStepId).at(-1)?.id
      const facts = {}
      if (event === 'open' && step?.pathStepId) facts[step.pathStepId] = { open: true, lastSlide: step.kind === 'chapter' && course.path.find((p) => p.stepId === step.pathStepId)?.kind === 'present' && lastChapter(step.pathStepId) === step.id }
      // A lesson (a read path step) is read once the server's clock has MOMENT_READ_SECONDS on it in all: every stop that
      // stands for it (its exhibit, video, artifact, questions, or its chapter in a course with no moments of its own),
      // over every visit and explore pause, added up. A learner who scrolls, explores or comes back is never reset.
      if (leftStep?.pathStepId && spent > 0 && course.path.find((p) => p.stepId === leftStep.pathStepId)?.kind === 'read') {
        const total = script.steps.filter((s) => s.pathStepId === leftStep.pathStepId).reduce((sum, s) => sum + (saved.times?.[s.id] || 0), 0)
        if (total >= DWELL_MS) facts[leftStep.pathStepId] = { ...(facts[leftStep.pathStepId] || {}), dwell: true }
      }
      let kept = await progress.get(courseKey(item._id), learner)
      if (Object.keys(facts).length) {
        kept = await progress.update(courseKey(item._id), learner, (mine) => {
          const steps = { ...mine.steps }
          for (const [pathStepId, f] of Object.entries(facts)) {
            let fact = { ...(steps[pathStepId] || {}) }
            // a step an agent opened or read is the agent's (it never counts toward a certificate) until the learner
            // opens it themselves, as for a project course (courses.mjs markSeen); a check's graded attempts stay
            // (their own via is kept on each attempt)
            if (principal.kind === 'agent') fact.via = 'agent'
            else if (fact.via === 'agent' && f.open) {
              const { via: _via, seenAt: _seen, openedAt: _opened, dwellAt: _dwell, lastSlideAt: _last, ...graded } = fact
              fact = graded
            }
            if (f.open) { if (!fact.seenAt) fact.seenAt = new Date(at); fact.openedAt = new Date(at) }
            if (f.dwell && !fact.dwellAt) fact.dwellAt = new Date(at)
            if (f.lastSlide && !fact.lastSlideAt) fact.lastSlideAt = new Date(at)
            steps[pathStepId] = fact
          }
          return { steps, courseVersion: doc.version }
        }, { limit: false })
      }
      const { doc: done, credential, held } = await stampAndAward(item, course, learner, kept, principal.kind === 'agent' ? 'agent' : 'app')
      return { stepId, stopId: stop, at: saved.at || null, cam: saved.cam || null, beat: saved.beat || null, spentMs: spent, progress: { ...progressView(course, done), credential, ...(held && { certificateHeld: held }) } }
    },

    /**
     * learn.respond: a learner's answer to a question in the course. A poll, a confidence scale and a reflection are
     * kept as they are; a predict or check is graded against the course pack's secret (the reveal or explanation comes
     * back, never the answer key); an era check (answer: { placements }) is graded as a knowledge check attempt and
     * counts toward completion and the certificate. With a componentId it answers a smart component on the course
     * slate (respondComponent): { placements } on a board of chips, { text } on a reflection.
     */
    async respond(principal, { itemId, stepId, componentId, answer }) {
      const { learner, item, doc } = await enrollmentFor(principal, itemId)
      if (!doc) throw fail(404, 'not_enrolled', 'Start the course first.')
      take(doc._id)
      const version = await versionOf(item, doc.version)
      const script = versionScript(version)
      if (componentId !== undefined) return respondComponent(principal, { learner, item, doc, version, script, stepId, componentId, answer })
      const step = script.steps.find((s) => s.id === stepId)
      if (!step || (!ANSWER_KINDS.includes(step.kind) && step.kind !== 'eraCheck')) throw fail(404, 'not_found', 'That step takes no answer.')
      const via = principal.kind === 'agent' ? 'agent' : 'app'
      const at = now()
      const msOnStep = doc.open?.stepId === stepId ? Math.min(Math.max(0, at - new Date(doc.open.at).getTime()), STEP_TIME_CAP_MS) : null
      const hidden = await hiddenOf(item, doc.version)
      const course = libraryCourse(item, version)
      let record
      let credential = null
      let progressOut = null
      let eraAssessment = null
      if (step.kind === 'eraCheck') {
        let board = boardOf(version.content.steps?.[step.pathStepId]?.slate)
        let keys = hidden.keys?.[step.pathStepId]
        // a check that is one board per question is answered on those boards: this older road holds only some of them
        const components = await componentsFor(item, version, hidden)
        const first = [...components.values()].find((c) => isAssessment(c) && c.checkStepId && c.pathStepId === step.pathStepId)
        if (first) {
          // (an agent hears how to go on: the boards' ids in the order they are asked. They are on the course slate for everybody who takes it, and no answer is in them)
          const boards = boardsOf(components, first), componentIds = boards.map((c) => c.id)
          const { win } = await standingOf(item, course, learner, step.pathStepId)
          const others = via === 'agent' && !win.passed && (await boardsAt(item, version, hidden, step.pathStepId, boards, win.attempt)).boards.some((b) => b.form)
          throw fail(409, 'answer_each_question', others ? `This check is answered one question at a time. ${OTHER_QUESTIONS}` : via === 'agent'
            ? `This check is answered one question at a time. Call learn.respond once for each, with this stepId and the question's own componentId, in this order: ${componentIds.join(', ')}. What each one asks is on the course slate, on the board with that componentId (learn.course names the slates). Ask your person first: an attempt counts as one of theirs, and yours earns no certificate.`
            : 'This check is answered one question at a time, on the course slate. Open the course to take it.', { componentIds })
        }
        if (board && keys) {
          const standing = await standingOf(item, course, learner, step.pathStepId)
          if (standing.win.locked) throw coolingOff(standing.win)
          holdForReview(standing, script)
          const asked = await askedNow({ item, version, hidden, component: { id: null, pathStepId: step.pathStepId, model: board, keys }, standing, answer, via })
          board = asked.model
          keys = asked.keys
        }
        const placements = Array.isArray(answer?.placements) ? answer.placements : null
        const out = await gradeEraCheck({ item, version, course, doc, learner, via, at, pathStepId: step.pathStepId, board, keys, placements })
        record = out.record
        credential = out.credential
        progressOut = out.progress
        eraAssessment = out.assessment
      } else {
        const clean = (() => { try { return readAnswer(step, answer) } catch (error) { throw fail(400, 'invalid_request', error.message) } })()
        const graded = step.kind === 'predict' || step.kind === 'check' ? gradeAnswer(hidden.script?.[step.interactionId], clean) : { correct: null }
        record = { answer: clean, correct: graded.correct ?? null, ...(graded.reveal && { reveal: graded.reveal }), ...(graded.explain && { explain: graded.explain }) }
      }
      const interactionId = step.kind === 'eraCheck' ? 'check:' + step.pathStepId : step.interactionId
      const _id = `${doc._id}:${interactionId}`
      const had = await responses.findOne({ _id })
      const row = {
        _id, enrollmentId: doc._id, itemId: item._id, version: doc.version, stepId, interactionId, kind: step.kind, learner: learner.key,
        userId: learner.userId, guestId: learner.guestId, via, ...record, private: step.kind === 'reflect',
        msOnStep: msOnStep ?? had?.msOnStep ?? null, firstAnswer: had ? had.firstAnswer : (record.answer ?? record.percent ?? null),
        firstCorrect: had ? had.firstCorrect : (record.correct ?? null), changes: had ? (had.changes || 0) + 1 : 0,
        firstAt: had?.firstAt || new Date(at), answeredAt: new Date(at),
      }
      await responses.updateOne({ _id }, { $set: row }, { upsert: true })
      return {
        stepId, interactionId, kind: step.kind, correct: row.correct, ...(record.reveal && { reveal: record.reveal }), ...(record.explain && { explain: record.explain }),
        // a badge check not passed: its score only, never which question was right (assessment.mjs)
        ...(step.kind === 'eraCheck' && { score: record.score, max: record.max, percent: record.percent, perQuestion: record.correct ? record.perQuestion : [] }),
        ...(eraAssessment && { assessment: eraAssessment }),
        ...(progressOut && { progress: { ...progressOut, credential } }),
      }
    },

    /**
     * learn.tally: how the class answered a tallied component (a poll, a confidence scale): each answer column's count
     * and the total, numbers only, never who. Shown as the component's tally rule says: always; once this learner has
     * answered (after-answer); or only to the course's host (its author, a reviewer for Slatebox's own).
     */
    async tally(principal, { itemId, componentId }) {
      const { learner, item, doc } = await enrollmentFor(principal, itemId)
      const host = await isHost(principal, item)
      if (!doc && !host) throw fail(404, 'not_enrolled', 'Start the course first.')
      if (doc) take(doc._id)
      const version = await versionOf(item, doc ? doc.version : item.publishedVersion)
      const component = await componentFor(item, version, await hiddenOf(item, version.n), componentId)
      if (!component.tally) throw fail(404, 'not_found', 'That component keeps no tally.')
      // a badge check's board says nothing of its answer before the pass, and where everyone else put theirs is close to it
      if (doc && !host && isAssessment(component) && component.pathStepId && !(await windowFor(item, libraryCourse(item, version), learner, component.pathStepId)).passed) throw fail(403, 'pass_first', 'How everyone answered shows once you pass this check.')
      const answered = Boolean(doc && (await responses.findOne({ _id: `${doc._id}:${componentId}` })))
      if (!maySeeTally(component, { answered, host })) {
        throw fail(403, component.tally === 'host' ? 'host_only' : 'answer_first', component.tally === 'host' ? 'Only the course’s owner sees how everyone answered.' : 'Answer first to see how everyone answered.')
      }
      const all = await responses.find({ itemId: item._id, componentId }, { projection: { placements: 1, response: 1, enrollmentId: 1, form: 1 } }).toArray()
      // (answers to another question asked at this place are not this one's: check-guide.mjs)
      const form = all.find((r) => doc && r._id === `${doc._id}:${componentId}`)?.form || null
      const rows = all.filter((r) => (r.form || null) === form)
      const out = tallyOf(component, rows)
      const viewer = host ? { viewer: 'host' } : {}
      // a poll's or scale's counts by column: today's answer, unchanged
      if (!out.as) return { componentId, show: component.tally, counts: out.counts, total: out.total, ...viewer }
      // an axis board's spread or a ranking's class order: the engine's Workshop.tally, aggregates only
      const own = doc ? rows.find((r) => r._id === `${doc._id}:${componentId}`) || null : null
      const closer = component.kind === 'estimate' && own ? closerThanMost(component, rows, own) : null
      return {
        componentId, show: component.tally, as: out.as, tally: { ...out.tally, ...viewer }, total: out.total, ...(out.means && { means: out.means }),
        ...(closer !== null && { closerThanMost: closer }), ...viewer,
      }
    },

    /**
     * learn.courseResults: the course's owner (its author; a reviewer for Slatebox's own) sees how learners did: per
     * step how many reached it and the median time on it, per question the totals, and each learner's place and
     * answers under a label (Learner 1, 2 ...), never their name or address. A reflection is never shown, only counted.
     */
    async results(principal, { itemId }) {
      if (!principal?.userId || principal.kind === 'guest') throw fail(403, 'forbidden', 'Only the course\'s owner sees its results.')
      const item = await itemFor(principal, itemId)
      const own = Boolean(item.authorId && item.authorId === principal.userId)
      if (!own && !(await isReviewer(principal.userId))) throw fail(403, 'forbidden', 'Only the course\'s owner sees its results.')
      const version = await versionOf(item, item.publishedVersion)
      const script = versionScript(version)
      const course = libraryCourse(item, version)
      const all = (await enrollments.find({ itemId: item._id }).toArray()).sort((a, b) => new Date(a.startedAt) - new Date(b.startedAt))
      // one answer per learner per question: a course slate's component row and an older player's row for the same
      // question count once (the latest)
      const latest = new Map()
      for (const r of await responses.find({ itemId: item._id }).toArray()) {
        const key = `${r.enrollmentId}\u0000${r.interactionId || r.componentId}`
        const had = latest.get(key)
        if (!had || new Date(r.answeredAt) >= new Date(had.answeredAt)) latest.set(key, r)
      }
      const rows = [...latest.values()]
      const facts = await progress.everyone(courseKey(item._id))
      const factsOf = new Map(facts.map((doc) => [doc.learner, doc]))
      // (a badge check an agent passed, as kept until 2.106, is not passed: assessment.mjs. Once its learner passed it, what an agent answers there is practice)
      const learnerOfRow = new Map(all.map((enrollment) => [enrollment._id, enrollment.learner]))
      const passedItself = (r) => {
        const step = course.path.find((p) => p.stepId === script.steps.find((s) => s.id === r.group.checkStepId)?.pathStepId)
        const best = step && factsOf.get(learnerOfRow.get(r.enrollmentId))?.steps?.[step.stepId]?.bestApp
        return Boolean(best) && percentOf(best.score, best.max) >= passMarkOf(course, step)
      }
      const rightOf = (r) => (r.group && r.via === 'agent' && r.correct && !passedItself(r) ? false : r.correct ?? null)
      const people = all.map((enrollment, i) => {
        const derived = deriveProgress(course, factsOf.get(enrollment.learner)?.steps || {})
        const theirs = rows.filter((r) => r.enrollmentId === enrollment._id)
        return {
          label: `Learner ${i + 1}`, guest: Boolean(enrollment.guestId), version: enrollment.version, at: enrollment.at || null,
          percent: derived.percent, complete: derived.complete, seen: (enrollment.seen || []).length,
          minutes: Math.round(Object.values(enrollment.times || {}).reduce((sum, ms) => sum + ms, 0) / 60000),
          answers: Object.fromEntries(theirs.map((r) => [r.interactionId, r.private ? { wrote: true } : { answer: r.kind === 'eraCheck' ? null : r.answer, correct: rightOf(r), ...(r.kind === 'eraCheck' && { percent: r.percent }), msOnStep: r.msOnStep ?? null }])),
        }
      })
      const steps = resultsSummary(script, all, rows.map((r) => ({ ...r, stepId: r.stepId, correct: rightOf(r) })))
      // round 2's components: an estimate's median error, a ranking's Borda order, a spread (aggregates only, never who)
      const components = {}
      for (const c of (await componentsFor(item, version, await hiddenOf(item, version.n)).catch(() => new Map())).values()) {
        if (ROUND2.has(c.kind) && !c.write) components[c.id] = componentAggregate(c, rows.filter((r) => r.componentId === c.id))
      }
      return {
        item: { id: item._id, slug: item.slug || item._id, title: item.title, version: item.publishedVersion },
        learners: all.length, completed: people.filter((p) => p.complete).length, steps, people, script, components,
      }
    },

    /**
     * The library courses this learner is enrolled in (My learning), newest first. ids: only these enrollments (the
     * menu's in-flight count, learn.inFlight, rereads just the ones that changed).
     */
    async mine(principal, { ids = null } = {}) {
      const learner = learnerOf(principal)
      // a member who signed up from their guest account in place keeps its id: those enrollments are theirs too
      const own = learner.userId ? { $or: [{ userId: learner.userId }, { guestId: learner.userId }] } : { guestId: learner.guestId }
      const docs = await enrollments.find(Array.isArray(ids) ? { $and: [own, { _id: { $in: ids.map(String) } }] } : own).toArray()
      const out = []
      for (const doc of docs.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)).slice(0, 100)) {
        const item = await items.findOne({ _id: doc.itemId })
        const version = item && await versions.findOne({ itemId: item._id, n: doc.version })
        if (!item || !version?.content?.course) continue
        const course = libraryCourse(item, version)
        const derived = deriveProgress(course, (await progress.get(courseKey(item._id), learner))?.steps || {})
        const script = versionScript(version)
        const tour = await tourFor(item, version).catch(() => null)
        const place = continuePlace({ tour, script, eras: script.eras, at: doc.at })
        // the library card's "Pick up where you left off: 7 stops to the finish" and where it opens (course-finish.mjs)
        const finish = tour ? finishLeft(tour, script, doc, derived) : null
        out.push({
          itemId: item._id, slug: item.slug || item._id, title: item.title, version: doc.version, done: derived.done, required: derived.required, percent: derived.percent, complete: derived.complete,
          // the step to go on with, by name (My courses: "5 of 7 steps done. Next: Check: after")
          next: derived.complete ? null : course.path.find((p) => p.stepId === derived.next)?.title || null,
          at: doc.at || null, atStep: doc.atStep ?? null, place, finish, startedAt: iso(doc.startedAt), updatedAt: iso(doc.updatedAt), url: playUrl(item, doc.atStep ?? doc.at),
        })
      }
      return { courses: out }
    },

    /**
     * courses.recall: the learner's quick recalls. With itemId: that course's recall (every round, due or not); without:
     * the recalls due now across the courses they take (Continue learning). Only their own; never emailed.
     */
    async recall(principal, { itemId } = {}) {
      const learner = learnerOf(principal)
      const docs = itemId ? [(await enrollmentFor(principal, itemId)).doc].filter(Boolean) : await learnerDocs(learner)
      if (itemId && !docs.length) throw fail(404, 'not_enrolled', 'Start the course first.')
      const out = []
      for (const doc of docs.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)).slice(0, 100)) {
        const item = await items.findOne({ _id: doc.itemId })
        if (!item || item.kind !== 'course') continue
        // a course withdrawn or hidden after reports: its page no longer opens, so its recall is not offered (the author's own stays)
        if (!itemId && (item.status !== 'published' || item.course?.reports?.hiddenAt) && !ownCourse(item, learner)) continue
        const version = await versions.findOne({ itemId: item._id, n: doc.version })
        if (version?.content?.kind !== 'course') continue
        const deck = await recallOf(item, version, doc, await responses.find({ enrollmentId: doc._id }).toArray())
        if (!deck || (!itemId && !deck.due)) continue
        const slug = item.slug || item._id
        out.push({
          itemId: item._id, slug, title: item.title, palette: versionScript(version).eras?.[0]?.palette || null, ...deck,
          url: appOrigin() ? new URL(`/library/${slug}`, appOrigin()).href : null,
          playUrl: deck.due && appOrigin() ? new URL(`/library/${slug}/play?recall=${deck.due.day}`, appOrigin()).href : null,
        })
      }
      return { recalls: out }
    },

    /**
     * courses.recallAnswer: answer the recall that is due now (day 3 or 10): one check board on the course slate
     * (componentId, answer { placements }: the player) or questions by choice index (answers: an agent, the API, the
     * CLI). Each is graded against the course's own keys, as its check was; the explanation comes back, never the key.
     * The round is done once every question is answered. An agent's answers are practice: graded, not kept.
     */
    async recallAnswer(principal, { itemId, day, answers, componentId, answer }) {
      const { item, doc } = await enrollmentFor(principal, itemId)
      if (!doc) throw fail(404, 'not_enrolled', 'Start the course first.')
      take(doc._id)
      const version = await versionOf(item, doc.version)
      const deck = await recallOf(item, version, doc, await responses.find({ enrollmentId: doc._id }).toArray())
      const round = deck?.rounds.find((r) => r.day === day)
      if (!round) throw fail(404, 'not_found', 'There is no recall for that day in this course.')
      if (!deck.due || deck.due.day !== day) throw fail(409, 'not_due', round.state === 'later' ? 'This recall isn’t due yet. It shows under Continue learning when it is.' : 'This recall is closed.')
      const components = await componentsFor(item, version, await hiddenOf(item, doc.version))
      // what is answered now, by interaction id: one board's chips, or choices by index made into the board's chips
      const asked = new Map()
      if (componentId !== undefined) {
        if (answers !== undefined) throw fail(400, 'invalid_request', 'Answer one board (componentId) or the questions by index (answers), not both.')
        const q = round.questions.find((x) => x.componentId && x.componentId === componentId)
        if (!q) throw fail(404, 'not_found', 'That question is not in this recall.')
        if (round.answered.includes(q.interactionId)) throw fail(409, 'already_answered', 'You answered that question in this recall already.')
        asked.set(q.interactionId, readComponentAnswer(components.get(componentId), answer, grade).placements)
      } else {
        let picks
        try { picks = readRecallAnswers(round, answers) } catch (error) { throw fail(error.status || 400, error.code || 'invalid_request', error.message) }
        for (const [id, a] of Object.entries(picks)) {
          const board = components.get(round.questions.find((q) => q.interactionId === id).componentId)
          if (!board) throw fail(409, 'no_key', 'This question can’t be graded just now. Try again later.')
          asked.set(id, choicePlacements(board.model, a))
        }
      }
      const results = []
      for (const [interactionId, placements] of asked) {
        const q = round.questions.find((x) => x.interactionId === interactionId)
        const board = components.get(q.componentId)
        const marked = gradeComponent(board, { placements }, grade)
        const release = releaseFor(board, { answered: true, perQuestion: marked?.perQuestion })
        results.push({
          interactionId, stepId: q.stepId, componentId: q.componentId, correct: Boolean(marked && marked.score === marked.max),
          ...(marked && { score: marked.score, max: marked.max, percent: marked.percent, perQuestion: marked.perQuestion }),
          ...(release?.explain && { explain: Object.values(release.explain).join(' '), release: { explain: release.explain } }),
        })
      }
      const practice = principal.kind === 'agent'
      let marks = { ...(doc.recall?.[day]?.results || {}) }
      if (practice) {
        for (const r of results) if (!(r.interactionId in marks)) marks[r.interactionId] = r.correct
      } else {
        const ids = round.questions.map((q) => q.interactionId)
        const saved = await change(doc._id, (mine) => {
          const recall = { ...(mine.recall || {}) }
          const was = recall[day] || {}
          const kept = { ...(was.results || {}) }
          const fresh = results.filter((r) => !(r.interactionId in kept))
          if (!fresh.length) return null
          for (const r of fresh) kept[r.interactionId] = r.correct
          const askedIds = Array.isArray(was.asked) && was.asked.length ? was.asked : ids
          recall.anchorAt = recall.anchorAt || deck.anchorAt
          recall[day] = { asked: askedIds, results: kept, startedAt: was.startedAt || new Date(now()), ...(askedIds.every((id) => id in kept) && { doneAt: new Date(now()) }) }
          return { recall }
        })
        marks = saved.recall?.[day]?.results || marks
      }
      const answeredIds = round.questions.map((q) => q.interactionId).filter((id) => id in marks)
      const score = answeredIds.filter((id) => marks[id] === true).length
      const done = answeredIds.length === round.questions.length
      const summary = { day, answered: answeredIds.length, max: round.questions.length, score, done, passed: done && score === round.questions.length }
      const one = componentId !== undefined ? results[0] : null
      return {
        itemId: item._id, day, practice, round: summary, results,
        // one board answered (the player): that board's own result, as learn.respond gives it
        ...(one && { componentId: one.componentId, stepId: one.stepId, kind: 'check', correct: one.correct, score: one.score, max: one.max, percent: one.percent, perQuestion: one.perQuestion, ...(one.release && { release: one.release }) }),
      }
    },

    /**
     * A guest signs in (users.handOverGuest → learn.claimGuest): their enrollments and answers become the account's.
     * Where the account already takes the same course the two are merged (course-resume.mjs): the furthest place by
     * deck index (with its camera), every stop seen, the time on each step added up; per component the latest answer,
     * except a graded right answer is never replaced by a wrong one. The guest's rows are deleted. A guest who signs up
     * in place (the same id: users.identify) keeps everything; their rows are only marked the member's.
     * → how many enrollments came over.
     */
    async claimGuest(guestId, userId) {
      if (!guestId || !userId) return 0
      const member = { userId, guestId: null, learner: 'user:' + userId }
      if (guestId === userId) {
        const mine = await enrollments.find({ guestId }).toArray()
        for (const doc of mine) {
          await enrollments.updateOne({ _id: doc._id }, { $set: member })
          // by enrollment (indexed): a sign-up never scans every learner's answers
          for (const row of await responses.find({ enrollmentId: doc._id }).toArray()) await responses.updateOne({ _id: row._id }, { $set: member })
        }
        await moveRatings(guestId, userId)
        return mine.length
      }
      const docs = await enrollments.find({ guestId }).toArray()
      let moved = 0
      for (const doc of docs) {
        const _id = `${courseKey(doc.itemId)}:${userId}`
        let theirs = await enrollments.findOne({ _id })
        if (!theirs) {
          try {
            await enrollments.insertOne({ ...doc, _id, ...member, cameWith: [doc._id], open: null, rev: 1 })
          } catch (error) {
            if (error?.code !== 11000) throw error
            theirs = await enrollments.findOne({ _id }) // the account enrolled at the same moment: merge into it
          }
        }
        if (theirs && !theirs.cameWith?.includes(doc._id)) {
          // the stop orders of both versions, so a place on either is found on the version kept
          const item = await items.findOne({ _id: doc.itemId })
          const orders = new Map()
          for (const n of new Set([theirs.version, doc.version])) {
            const version = item && await versions.findOne({ itemId: item._id, n })
            orders.set(n, version?.content ? await orderOf(item, version).catch(() => []) : [])
          }
          await change(_id, (mine) => !mine.cameWith?.includes(doc._id) && mergeEnrollment(mine, doc, (n) => orders.get(n) || []))
        }
        for (const row of await responses.find({ enrollmentId: doc._id }).toArray()) {
          // the row's own key after its enrollment's (an interaction id, or a course slate's componentId)
          const next = `${_id}:${row._id.slice(doc._id.length + 1)}`
          const had = await responses.findOne({ _id: next })
          if (had?.cameWith !== row._id) {
            const keep = pickAnswer(had, { ...row, _id: next })
            await responses.updateOne({ _id: next }, { $set: { ...keep, _id: next, enrollmentId: _id, cameWith: row._id, ...member } }, { upsert: true })
          }
          await responses.deleteOne({ _id: row._id })
        }
        await enrollments.deleteOne({ _id: doc._id })
        moved += 1
      }
      await moveRatings(guestId, userId)
      return moved
    },

    /**
     * After a guest's records came over (claimGuest, and the progress merged in its own store): each library course the
     * member now has complete earns its certificate, whether it was finished as the guest, as the member, or only by
     * the two together. → how many were issued just now.
     */
    async awardClaimed(userId) {
      if (!userId) return 0
      const learner = { userId, guestId: null, key: 'user:' + userId }
      let issued = 0
      for (const doc of await enrollments.find({ userId }).toArray()) {
        try {
          const item = await items.findOne({ _id: doc.itemId })
          const version = item && await versions.findOne({ itemId: item._id, n: doc.version })
          if (!version?.content?.course) continue
          const kept = await progress.get(courseKey(item._id), learner)
          if (!kept) continue
          const out = await stampAndAward(item, libraryCourse(item, version), learner, kept)
          if (out.credential?.issuedNow) issued += 1
        } catch (error) {
          console.error('[learn] certificate after sign-in', error?.message) // eslint-disable-line no-console
        }
      }
      return issued
    },

    /** A deleted account takes its enrollments and answers. */
    /** public-courses-meteor.js at start: the one rating store and its rate (course-moderation.mjs). */
    connectRatings({ ratings: store, rate } = {}) {
      ratings = store || null
      rateCourse = typeof rate === 'function' ? rate : null
    },

    async removeLearner(id) {
      await enrollments.deleteMany({ $or: [{ userId: id }, { guestId: id }] })
      await responses.deleteMany({ $or: [{ userId: id }, { guestId: id }] })
      if (ratings) {
        // each rating leaves its course's totals as it goes, so the mean and count stay true
        for (const r of await ratings.find({ userId: id }).toArray()) {
          await items.updateOne({ _id: r.itemId }, { $inc: { 'course.stats.ratingSum': -(r.stars || 0), 'course.stats.ratingCount': -1 } })
          await ratings.deleteOne({ _id: r._id })
        }
      }
    },
  }
}
