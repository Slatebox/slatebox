// Courses on projects (Slatebox Learn U3): the course record on a drive, its path of slates, a learner's progress, and
// publishing a version. Every surface reaches these through the learn.* actions (server/actions/learn-courses.mjs).
//
// Who may do what, by their role in the project (server/projects/project-role.mjs):
//   take a course (learn.progress, learn.markSeen)     anyone who may open the project: a viewer, or a guest with
//                                                       the project's link (their progress is claimed when they sign up)
//   build it (learn.setCourse, learn.updatePath)       an editor, signed in
//   publish it, or take the course record away         a manager or the owner
//
// A course's steps are slates of its project. A slate outside the project is never a step: saving a path that names
// one is refused, and a slate moved out of the project leaves the path (projects.moveSlate asks first).
// Publishing freezes what the learner takes: a hash of the path, each step slate's saved revision and each slate's
// answer key revision (contentHash), and the version goes up by one, only when that hash changed.
// No Meteor here: stores are MongoDB driver collections (or the learn stores), given by server/learn/meteor.js.
import { createHash } from 'node:crypto'
import { atLeast } from '../../imports/api/common/project-roles.mjs'
import { CourseError, checkCourse, cleanCourse, deriveProgress, percentOf, minutesText, passMarkOf, READ_DWELL_SECONDS } from '../../imports/api/common/learn/course-model.mjs'
import { LearnError } from './keys.mjs'
import { learnerOf } from './attempts.mjs'
import { checkKeyRefs } from './check-board.mjs'
import { badgeView, heldOf } from './certificates.mjs'

const ID = /^[A-Za-z0-9_-]{1,64}$/
// A little slack under the dwell, for the clocks of a page and a server.
const DWELL_MS = (READ_DWELL_SECONDS - 2) * 1000
const SLATE_FIELDS = { _id: 1, shareId: 1, projectId: 1, revision: 1, 'options.name': 1, creative: 1, boards: 1 }

const fail = (status, code, message, details) => new LearnError(status, code, message, details)
const notFound = () => fail(404, 'not_found', 'Project not found or unavailable.')
/** What a course's certificates will say (certificates.mjs policyOf), as publishing answers it. */
const certificateOf = (policy) => ({ issuer: policy.issuer, badgeName: policy.badgeName, library: policy.library, ...(policy.renamed && { note: 'The badge is named after the course title: a badge name is the course title or a short form of it.' }) })
const fromCourseError = (error) => (error instanceof CourseError ? fail(error.status, error.code, error.message, error.details) : error)

export function createCourses({ projects, slates, access, keys, attempts, progress, certificates = null, now = () => Date.now(), appOrigin = () => '' }) {
  if (!projects || !slates || !access || !keys || !attempts || !progress) throw new Error('createCourses needs projects, slates, access, keys, attempts and progress')

  // A learner who completed the course earns its certificate (Learn U4, certificates.mjs: a person signed in, every
  // required check passed by their own attempt). Kept on their progress (credentialId). Never fails what called it.
  // → { credential: { certificateId, verifyUrl, expiresAt, expired, issuedNow } or null, held? } where held says why a
  // completed course gave no certificate (certificates.mjs heldOf: { code, message }); award returns only the credential.
  async function awardWithReason(drive, course, learner, doc, principal = null) {
    if (!certificates || !doc?.completedAt || !learner?.userId) return { credential: null }
    try {
      // an agent's request never earns a certificate (certify refuses it): only the learner's own, in the app
      const via = principal?.kind === 'agent' ? 'agent' : 'app'
      const out = await certificates.certify({ drive, course, learner, steps: doc.steps || {}, via })
      if (!out?.certificate) return { credential: null, ...heldOf(out) }
      const cert = out.certificate
      if (doc.credentialId !== cert.certificateId) {
        await progress.update(drive._id, learner, () => ({ credentialId: cert.certificateId }), { limit: false })
        doc.credentialId = cert.certificateId
      }
      return { credential: { certificateId: cert.certificateId, verifyUrl: cert.verifyUrl, issuedAt: cert.issuedAt, expiresAt: cert.expiresAt, expired: cert.expired, issuedNow: out.issued === true, linkedInUrl: cert.linkedInUrl || null, issuer: cert.issuedBy?.name || cert.issuer || null } }
    } catch (error) {
      console.error('[learn] certificate', error?.message) // eslint-disable-line no-console
      return { credential: null }
    }
  }
  async function award(drive, course, learner, doc, principal = null) {
    return (await awardWithReason(drive, course, learner, doc, principal)).credential
  }

  // What the badge and issuer rules refuse of a course (certificates.mjs policyOf), as publishing's problems.
  const asProblems = (policy) => (policy?.problems || []).map(({ code, field, message }) => ({ code: 'certificate_policy', rule: code, field, message }))
  async function policyProblems(drive, course) {
    return asProblems(certificates?.policyOf ? await certificates.policyOf(drive, course) : null)
  }

  // The drive, its course and the caller's role. A folder names its drive's course: the course sits on the drive.
  async function driveFor(principal, projectId, { linkKey = null } = {}) {
    if (!principal?.userId) throw fail(401, 'unauthorized', 'Sign in, or open the project\'s link, to take its course.')
    if (typeof projectId !== 'string' || !ID.test(projectId)) throw notFound()
    const found = await access.driveOf(projectId)
    if (!found) throw notFound()
    const token = principal.kind === 'agent'
    const role = await access.roleFor({ _id: principal.userId }, found._id, { token, linkKey: token ? null : linkKey })
    if (!role) throw notFound()
    const drive = await projects.findOne({ _id: found._id })
    if (!drive) throw notFound()
    return { drive, role }
  }
  const needAuthor = (principal, role, need = 'editor') => {
    if (principal.kind === 'guest') throw fail(403, 'registration_required', 'Create an account to build a course.')
    if (!atLeast(role, need)) throw fail(403, 'forbidden', need === 'manager' ? 'Only a manager of this project can do that to its course.' : 'Only an editor of this project can build its course.')
  }
  const needCourse = (drive) => {
    if (!drive.course) throw fail(404, 'no_course', 'This project is not a course yet. learn.setCourse makes it one.')
    return drive.course
  }

  // The project's slates a path may name, by id and by share id, for the slates the input names.
  async function slatesOf(drive, ids) {
    const inDrive = new Set(await access.folderIds(drive._id, { nested: true }))
    const wanted = [...new Set(ids.filter((id) => typeof id === 'string' && ID.test(id)))]
    if (!wanted.length) return { byId: new Map(), inDrive }
    const docs = await slates.find({ $or: [{ _id: { $in: wanted } }, { shareId: { $in: wanted } }] }, { projection: SLATE_FIELDS }).toArray()
    const byId = new Map()
    for (const doc of docs) {
      byId.set(doc._id, doc)
      if (doc.shareId) byId.set(doc.shareId, doc)
    }
    return { byId, inDrive }
  }

  // The steps as sent: each names its slate by slateId or shareId; both become the slate's id. A slate outside the
  // project (or one the project does not hold at all) is refused, and so is a new step on one its author may not open.
  async function resolvePath(drive, path, principal) {
    if (!Array.isArray(path)) return path
    const { byId, inDrive } = await slatesOf(drive, path.flatMap((step) => [step?.slateId, step?.shareId]))
    const before = new Set((drive.course?.path || []).map((step) => step.slateId))
    const shut = [...byId.values()].some((doc) => !before.has(doc._id)) ? await shutFor(drive, { principal }) : new Set()
    return path.map((step, i) => {
      if (!step || typeof step !== 'object') return step
      const { shareId, ...rest } = step
      const doc = byId.get(step.slateId) || byId.get(shareId)
      if (!doc || !inDrive.has(doc.projectId) || (shut.has(doc._id) && !before.has(doc._id))) {
        throw fail(400, 'slate_outside_project', `Step ${i + 1} names a slate that is not in this project. Add the slate to the project first.`, { stepId: step.stepId ?? null })
      }
      return { ...rest, slateId: doc._id }
    })
  }

  // The project's slates this person may not open (project-access.mjs shutSlates): a step on one is shown as a step whose
  // slate is no longer in the project. reader: { principal, linkKey }.
  async function shutFor(drive, { principal, linkKey = null }) {
    const token = principal.kind === 'agent'
    return new Set(await access.shutSlates({ _id: principal.userId }, await access.folderIds(drive._id, { nested: true }), { token, linkKey: token ? null : linkKey, inPage: !token }))
  }

  // What checkCourse reads: each step slate (in the project or not, and its knowledge checks) and the keys kept.
  async function courseFacts(drive, course) {
    const ids = [...new Set((course.path || []).map((step) => step.slateId))]
    const { byId, inDrive } = await slatesOf(drive, ids)
    const slateFacts = {}
    const keyFacts = {}
    const keyRevs = {}
    for (const id of ids) {
      const doc = byId.get(id)
      if (!doc || doc._id !== id) continue
      const checks = {}
      for (const step of course.path) {
        if (step.slateId !== id || step.kind !== 'check') continue
        const boardId = step.boardId || 'main'
        const refs = checkKeyRefs(doc, boardId)
        if (refs) checks[boardId] = refs
      }
      slateFacts[id] = { inProject: inDrive.has(doc.projectId), checks, revision: doc.revision ?? 0, shareId: doc.shareId, name: doc.options?.name || '' }
      const kept = await keys.read(id)
      keyRevs[id] = kept?.rev ?? 0
      keyFacts[id] = Object.fromEntries(Object.entries(kept?.boards || {}).map(([boardId, entries]) => [boardId, Object.keys(entries || {})]))
    }
    return { slateFacts, keyFacts, keyRevs }
  }

  /** The record as every surface shows it: steps with their slates' share ids, names and addresses. */
  function courseView(drive, course, role, slateFacts = {}, shut = new Set()) {
    const origin = appOrigin()
    return {
      projectId: drive._id,
      projectName: drive.name || '',
      title: course.title,
      summary: course.summary || '',
      level: course.level,
      minutes: course.minutes || 0,
      minutesText: minutesText(course.minutes),
      version: course.version || 0,
      rev: course.rev || 0,
      publishedAt: course.publishedAt ? new Date(course.publishedAt).toISOString() : null,
      changedSincePublished: Boolean(course.publishedAt) && (course.publishedRev ?? -1) !== (course.rev || 0),
      contentHash: course.contentHash || null,
      completion: course.completion,
      // badge.name: the badge the certificate will carry (certificates.mjs issuedBadgeName), so a learner is never
      // promised another; badgeTypedName: what the author typed, when that differs (not the title or a short form of it)
      badge: badgeView(drive, course),
      badgeTypedName: course.badge?.name && badgeView(drive, course)?.name !== course.badge.name ? course.badge.name : null,
      recertMonths: course.recertMonths || 0,
      role,
      canEdit: atLeast(role, 'editor'),
      canPublish: atLeast(role, 'manager'),
      path: (course.path || []).map((step, i) => {
        const slate = slateFacts[step.slateId]
        // a slate no longer in the project, or one the reader may not open, is never named
        const shown = slate?.inProject && !shut.has(step.slateId) ? slate : null
        return {
          n: i + 1,
          stepId: step.stepId,
          kind: step.kind,
          title: step.title || shown?.name || 'Untitled step',
          titleSet: Boolean(step.title),
          slateId: step.slateId,
          shareId: shown?.shareId ?? null,
          url: shown?.shareId && origin ? new URL(`/canvas/${shown.shareId}?learn=${drive._id}`, origin).href : null,
          parentStepId: step.parentStepId ?? null,
          required: step.required !== false,
          ...(step.kind === 'check' && { passMark: passMarkOf(course, step), passMarkSet: step.passMark !== undefined, boardId: step.boardId || 'main' }),
          ...(step.exercise && { exercise: step.exercise }),
        }
      }),
    }
  }

  async function readView(drive, course, role, reader) {
    const [facts, shut] = await Promise.all([courseFacts(drive, course), shutFor(drive, reader)])
    return { view: courseView(drive, course, role, facts.slateFacts, shut), facts }
  }

  // Keep a new record, if nothing changed since it was read (course.rev).
  async function keep(drive, course, expectedRev) {
    const had = drive.course?.rev ?? 0
    if (expectedRev !== undefined && expectedRev !== null && expectedRev !== had)
      throw fail(409, 'stale', 'The course changed since you read it. Read it again and make the change on its latest revision.', { rev: had })
    const next = { ...course, rev: had + 1 }
    const selector = drive.course ? { _id: drive._id, 'course.rev': had } : { _id: drive._id, course: null }
    const result = await projects.updateOne(selector, { $set: { course: next } })
    if (!result.matchedCount) throw fail(409, 'stale', 'The course changed at the same moment. Read it again and try once more.')
    return next
  }

  async function saveCourse(principal, { projectId, course: input, rev }) {
    const { drive, role } = await driveFor(principal, projectId)
    if (input === null) {
      needAuthor(principal, role, 'manager')
      if (drive.course) await projects.updateOne({ _id: drive._id }, { $unset: { course: '' } })
      return { course: null, problems: [], removed: Boolean(drive.course) }
    }
    needAuthor(principal, role)
    let course
    try {
      const resolved = input && typeof input === 'object' && 'path' in input ? { ...input, path: await resolvePath(drive, input.path, principal) } : input
      course = cleanCourse(resolved, drive.course || null)
    } catch (error) { throw fromCourseError(error) }
    const kept = await keep(drive, course, rev)
    const { view, facts } = await readView(drive, kept, role, { principal })
    return { course: view, problems: [...checkCourse(kept, facts.slateFacts, facts.keyFacts).problems, ...await policyProblems(drive, kept)] }
  }

  return {
    /** The course of a project (null when it has none) for anyone who may open the project. */
    async get(principal, { projectId, linkKey = null }) {
      const { drive, role } = await driveFor(principal, projectId, { linkKey })
      if (!drive.course) return { course: null }
      return { course: (await readView(drive, drive.course, role, { principal, linkKey })).view }
    },

    /** learn.setCourse: make the project a course, or change its record (its path too); null takes the record away. */
    setCourse: (principal, input) => saveCourse(principal, input),

    /** learn.updatePath: the course's path, the whole list, on its revision. */
    async updatePath(principal, { projectId, path, rev }) {
      const { drive } = await driveFor(principal, projectId)
      needCourse(drive)
      return saveCourse(principal, { projectId, course: { path }, rev })
    },

    /** learn.publishCourse: freeze what learners take, and bump the version when it changed. */
    async publish(principal, { projectId }) {
      const { drive, role } = await driveFor(principal, projectId)
      needAuthor(principal, role, 'manager')
      const course = needCourse(drive)
      const facts = await courseFacts(drive, course)
      const checked = checkCourse(course, facts.slateFacts, facts.keyFacts)
      if (!checked.ok) throw fail(409, 'course_not_ready', checked.problems[0].message + (checked.problems.length > 1 ? ` (and ${checked.problems.length - 1} more)` : ''), { problems: checked.problems })
      // the badge and issuer rules (certificates.mjs policyOf): a course that claims an authority is never published
      const policy = certificates?.policyOf ? await certificates.policyOf(drive, course) : null
      if (policy?.problems.length) throw fail(409, 'certificate_policy', policy.problems[0].message + (policy.problems.length > 1 ? ` (and ${policy.problems.length - 1} more)` : ''), { problems: asProblems(policy) })
      const contentHash = courseHash(course, facts)
      const changed = contentHash !== course.contentHash
      let kept = course
      if (changed) {
        const at = new Date(now())
        const result = await projects.updateOne({ _id: drive._id, 'course.rev': course.rev ?? 0 },
          { $set: { 'course.version': (course.version || 0) + 1, 'course.contentHash': contentHash, 'course.publishedAt': at, 'course.publishedRev': course.rev ?? 0 } })
        if (!result.matchedCount) throw fail(409, 'stale', 'The course changed while it was published. Publish again.')
        kept = { ...course, version: (course.version || 0) + 1, contentHash, publishedAt: at, publishedRev: course.rev ?? 0 }
      }
      return { course: courseView(drive, kept, role, facts.slateFacts, await shutFor(drive, { principal })), version: kept.version, contentHash, changed, ...(policy && { certificate: certificateOf(policy) }) }
    },

    /** learn.progress: the course and where this learner is in it (their knowledge checks read afresh). */
    async progress(principal, { projectId, linkKey = null }) {
      const { drive, role } = await driveFor(principal, projectId, { linkKey })
      const course = needCourse(drive)
      const learner = learnerOf(principal)
      const { view, facts } = await readView(drive, course, role, { principal, linkKey })
      const doc = await refresh(drive, course, learner, facts)
      const { credential, held } = await awardWithReason(drive, course, learner, doc, principal)
      return { course: view, progress: { ...progressView(course, doc), credential, ...(held && { certificateHeld: held }) } }
    },

    /**
     * learn.markSeen: what a learner saw of a step. event open (the slate opened in learn mode), stay (it is still open:
     * a lesson counts as read once it has been open READ_DWELL_SECONDS since it opened, on the server's clock) or
     * lastSlide (an overview's deck reached its end).
     */
    async markSeen(principal, { projectId, stepId, event = 'open', linkKey = null }) {
      const { drive, role } = await driveFor(principal, projectId, { linkKey })
      const course = needCourse(drive)
      const step = (course.path || []).find((item) => item.stepId === stepId)
      if (!step) throw fail(404, 'not_found', 'That step is not in this course.')
      if (event === 'lastSlide' && step.kind !== 'present') throw fail(400, 'invalid_request', 'Only an overview (a present step) has a last slide.')
      const learner = learnerOf(principal)
      const at = now()
      const doc = await progress.update(drive._id, learner, (mine) => {
        let fact = { ...(mine.steps[stepId] || {}) }
        // a step an agent marked seen is the agent's (it never counts toward a certificate) until the learner opens it
        if (principal.kind === 'agent') fact.via = 'agent'
        else if (fact.via === 'agent' && event === 'open') fact = {}
        if (!fact.seenAt) fact.seenAt = new Date(at)
        if (event === 'open') fact.openedAt = new Date(at)
        else if (event === 'stay') {
          // the lesson has been open long enough since it was last opened (the server's clock, not the page's)
          const opened = fact.openedAt ? new Date(fact.openedAt).getTime() : NaN
          if (at - opened >= DWELL_MS && !fact.dwellAt) fact.dwellAt = new Date(at)
        } else if (event === 'lastSlide') {
          if (!fact.lastSlideAt) fact.lastSlideAt = new Date(at)
        }
        return stamp(course, { ...mine, steps: { ...mine.steps, [stepId]: fact } }, at)
      })
      const { credential, held } = await awardWithReason(drive, course, learner, doc, principal)
      const { view } = await readView(drive, course, role, { principal, linkKey })
      return { course: view, progress: { ...progressView(course, doc), credential, ...(held && { certificateHeld: held }) }, stepId }
    },

    /** learn.mine: the courses this learner has started, with how far they are. */
    async mine(principal) {
      const learner = learnerOf(principal)
      const docs = await progress.mine(learner)
      const out = []
      for (const doc of docs.slice(0, 100)) {
        const drive = await projects.findOne({ _id: doc.projectId })
        if (!drive?.course) continue
        const token = principal.kind === 'agent'
        // a course the learner may no longer open is not listed (their progress stays, should access come back)
        if (!(await access.roleFor({ _id: principal.userId }, drive._id, { token }))) continue
        const derived = deriveProgress(drive.course, doc.steps)
        out.push({
          projectId: drive._id, title: drive.course.title, minutesText: minutesText(drive.course.minutes), version: drive.course.version || 0,
          done: derived.done, required: derived.required, percent: derived.percent, complete: Boolean(doc.completedAt) || derived.complete,
          startedAt: iso(doc.startedAt), updatedAt: iso(doc.updatedAt), completedAt: iso(doc.completedAt), credentialId: doc.credentialId ?? null,
          url: appOrigin() ? new URL(`/projects/${drive._id}?tab=course`, appOrigin()).href : null,
        })
      }
      return { courses: out }
    },

    /** After a learner submits a knowledge check: the course it is a step of (if any) counts the score. Never fails. */
    async afterSubmit(slate, principal) {
      try {
        if (!slate?.projectId) return null
        const found = await access.driveOf(slate.projectId)
        const drive = found && await projects.findOne({ _id: found._id })
        const course = drive?.course
        if (!course?.path?.some((step) => step.kind === 'check' && step.slateId === slate._id)) return null
        const learner = learnerOf(principal)
        const doc = await refresh(drive, course, learner)
        const credential = await award(drive, course, learner, doc, principal)
        return doc ? { ...doc, credential } : doc
      } catch (error) {
        console.error('[learn] progress after a check', error?.message) // eslint-disable-line no-console
        return null
      }
    },

    /**
     * A guest signed up (their progress is the account's now): the courses they completed as the guest earn their
     * certificates. Never fails. → how many were issued.
     */
    async certifyPending(userId) {
      let issued = 0
      try {
        const learner = { userId, guestId: null, key: 'user:' + userId }
        for (const doc of await progress.mine(learner)) {
          if (!doc.completedAt) continue
          const drive = await projects.findOne({ _id: doc.projectId })
          if (!drive?.course) continue
          if ((await award(drive, drive.course, learner, doc))?.issuedNow) issued += 1
        }
      } catch (error) {
        console.error('[learn] certificates after sign-up', error?.message) // eslint-disable-line no-console
      }
      return issued
    },

    /**
     * A step of a course, its slate and the caller's role (anyone who may open the project; a guest with its link), for
     * the group exercise actions. → { drive, role, course, step, slate } (slate null when it left the project, or is not theirs to open)
     */
    async stepFor(principal, { projectId, stepId, linkKey = null }) {
      const { drive, role } = await driveFor(principal, projectId, { linkKey })
      const course = needCourse(drive)
      const step = (course.path || []).find((item) => item.stepId === stepId)
      if (!step) throw fail(404, 'not_found', 'That step is not in this course.')
      const { byId, inDrive } = await slatesOf(drive, [step.slateId])
      const listed = byId.get(step.slateId)
      const slate = listed && inDrive.has(listed.projectId) && !(await shutFor(drive, { principal, linkKey })).has(listed._id) ? await slates.findOne({ _id: listed._id }) : null
      return { drive, role, course, step, slate }
    },

    /** The ids of a drive's slates this person may not open (the course builder names none of them). */
    shutFor: (principal, drive) => shutFor(drive, { principal }),

    /** A slate as it is stored now (the exercise actions read it again after a save). */
    slateById: (slateId) => slates.findOne({ _id: slateId }),

    /** What checkCourse reads of a drive's course (the course builder's review): { slateFacts, keyFacts, keyRevs }. */
    readFacts: (drive) => courseFacts(drive, drive.course || { path: [] }),

    /** What still stops a drive's course being published (after a kept course draft): checkCourse's problems. */
    async check(driveId) {
      const drive = await projects.findOne({ _id: driveId })
      if (!drive?.course) return []
      const facts = await courseFacts(drive, drive.course)
      return [...checkCourse(drive.course, facts.slateFacts, facts.keyFacts).problems, ...await policyProblems(drive, drive.course)]
    },

    /**
     * A group exercise ended (server/learn/sessions.mjs): a participant who joined and took part is credited with its
     * step, and a course that is complete now earns its certificate (a signed-in person). Never fails. → the progress.
     */
    async creditExercise(driveId, stepId, learner) {
      try {
        const drive = await projects.findOne({ _id: driveId })
        const course = drive?.course
        if (!course?.path?.some((step) => step.stepId === stepId && step.kind === 'exercise')) return null
        const at = now()
        const doc = await progress.update(drive._id, learner, (mine) => {
          if (mine.steps[stepId]?.credited) return null
          const fact = { ...(mine.steps[stepId] || {}), credited: true, ...(!mine.steps[stepId]?.seenAt && { seenAt: new Date(at) }) }
          return stamp(course, { ...mine, steps: { ...mine.steps, [stepId]: fact } }, at)
        }, { limit: false })
        await award(drive, course, learner, doc)
        return doc
      } catch (error) {
        console.error('[learn] exercise credit', error?.message) // eslint-disable-line no-console
        return null
      }
    },

    /** The course steps a slate is (for projects.moveSlate's question). */
    stepsFor: (drive, slateId) => (drive?.course?.path || []).filter((step) => step.slateId === slateId),
  }

  // A learner's knowledge checks, read from their attempts: the best score of any attempt, the best of their own, and
  // how many they submitted. Kept only when something changed.
  async function refresh(drive, course, learner) {
    const checks = (course.path || []).filter((step) => step.kind === 'check')
    const read = {}
    for (const step of checks) {
      const docs = (await attempts.mine(step.slateId, step.boardId || 'main', learner)).filter((doc) => doc.state === 'submitted')
      const best = (list) => list.reduce((top, doc) => (!top || percentOf(doc.score, doc.max) > percentOf(top.score, top.max) ? doc : top), null)
      const any = best(docs)
      const own = best(docs.filter((doc) => doc.via === 'app'))
      read[step.stepId] = {
        attempts: docs.length,
        best: any ? { score: any.score, max: any.max, via: any.via } : null,
        bestApp: own ? { score: own.score, max: own.max } : null,
      }
    }
    const at = now()
    return progress.update(drive._id, learner, (mine) => {
      // a course only looked at is not started: progress is kept from the first thing the learner did
      let changed = Boolean(mine.rev) && (mine.courseVersion || 0) !== (course.version || 0)
      const steps = { ...mine.steps }
      for (const [stepId, facts] of Object.entries(read)) {
        const had = steps[stepId] || {}
        if (JSON.stringify([had.attempts || 0, had.best ?? null, had.bestApp ?? null]) === JSON.stringify([facts.attempts, facts.best, facts.bestApp])) continue
        if (!facts.attempts && !had.attempts) continue
        steps[stepId] = { ...had, ...facts, ...(facts.attempts && !had.seenAt && { seenAt: new Date(at) }) }
        changed = true
      }
      const next = stamp(course, { ...mine, steps }, at)
      if (!changed && JSON.stringify(next.steps) === JSON.stringify(mine.steps) && next.completedAt === mine.completedAt) return null
      return next
    }, { limit: false })
  }
}

// The first time a step is done, and the course: kept, never taken back (a course changed later does not undo them).
function stamp(course, doc, at) {
  const derived = deriveProgress(course, doc.steps)
  const steps = { ...doc.steps }
  for (const [stepId, state] of Object.entries(derived.steps)) {
    if (state.done && !steps[stepId]?.doneAt) steps[stepId] = { ...(steps[stepId] || {}), doneAt: new Date(at) }
  }
  return {
    steps,
    courseVersion: course.version || 0,
    completedAt: doc.completedAt || (derived.complete ? new Date(at) : null),
  }
}

const iso = (value) => (value ? new Date(value).toISOString() : null)

/** A learner's progress as every surface shows it. */
export function progressView(course, doc) {
  const derived = deriveProgress(course, doc?.steps || {})
  return {
    courseVersion: doc?.courseVersion ?? 0,
    startedAt: iso(doc?.startedAt),
    completedAt: iso(doc?.completedAt),
    complete: Boolean(doc?.completedAt) || derived.complete,
    done: derived.done,
    required: derived.required,
    percent: derived.percent,
    next: derived.next,
    credentialId: doc?.credentialId ?? null,
    steps: (course.path || []).map((step) => {
      const state = derived.steps[step.stepId]
      const fact = doc?.steps?.[step.stepId] || {}
      return { stepId: step.stepId, done: state.done, seen: state.seen, best: state.best, attempts: state.attempts, doneAt: iso(fact.doneAt) }
    }),
  }
}

/**
 * The hash publishing freezes: the path, each step slate's saved revision and the revision of each slate's answer key.
 * A slate edited, or an answer changed, after publishing makes the next publish a new version.
 */
export function courseHash(course, { slateFacts = {}, keyRevs = {} } = {}) {
  const ids = [...new Set((course.path || []).map((step) => step.slateId))].sort()
  const body = {
    path: (course.path || []).map((step) => [step.stepId, step.kind, step.slateId, step.parentStepId ?? null, step.required !== false, step.passMark ?? null, step.boardId ?? 'main']),
    passMark: course.completion?.passMark ?? null,
    slates: ids.map((id) => [id, slateFacts[id]?.revision ?? 0]),
    keys: ids.map((id) => [id, keyRevs[id] ?? 0]),
  }
  return createHash('sha256').update(JSON.stringify(body)).digest('hex')
}
