// Enrolling in a library course and taking it in the guided course player (Slatebox Learn v2). No Meteor here: the
// stores are MongoDB driver collections and the learn stores, given by server/learn/meteor.js.
//
// Start course ENROLLS, it never copies: the learner gets an enrollment (learnEnrollments) tied to the course's
// published library version, and plays that version's script read-only. Nothing of theirs is written to a slate.
// What they did lives in their own records:
//   learnEnrollments  one per learner per course (_id 'lib:<itemId>:<learner id>'): the version they take, the step
//                     they are on (resume), time on each step (the server's clock), the steps seen
//   learnProgress     the same facts deriveProgress reads for a project course, kept under 'lib:<itemId>' (an exhibit
//                     open READ_DWELL_SECONDS reads its lesson, the last overview chapter is the deck's last slide)
//   learnAttempts     an era check's attempts, graded on the server against the course pack's keys (slate id
//                     '<itemId>.<stepId>'), so certificates (certificates.mjs) read them as they read any check
//   learnResponses    one per learner per question: the answer, right or not, the time on the step, how often changed
// Copy course (library.fork, course-pack.mjs createCourseStarter) is the separate way to make a course of your own to
// edit. Copies made by the old Start course keep working: their progress comes over into the enrollment the first time
// the learner opens the course in the player (migratedFrom), and the copy stays the learner's own project.
import { deriveProgress, percentOf, passMarkOf, READ_DWELL_SECONDS } from '../../imports/api/common/learn/course-model.mjs'
import { ANSWER_KINDS, gradeAnswer, readAnswer, resultsSummary, scriptFromCourse } from '../../imports/api/common/learn/course-script.mjs'
import { LearnError } from './keys.mjs'
import { learnerOf } from './attempts.mjs'
import { mergeFacts } from './progress.mjs'
import { progressView } from './courses.mjs'

const DWELL_MS = (READ_DWELL_SECONDS - 2) * 1000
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

/** The course record as deriveProgress and the certificates read it: each path step's "slate" is its check slot. */
export function libraryCourse(item, version) {
  const course = version.content.course
  return {
    ...course,
    version: version.n,
    contentHash: version.contentHash || null,
    completion: { allRequired: true, passMark: course.completion?.passMark ?? 80 },
    path: course.path.map((step) => ({ ...step, required: step.required !== false, slateId: checkSlateId(item._id, step.stepId) })),
  }
}

/** The script a version plays: its own (seeded with it), else one made from its course. */
export const versionScript = (version) => version.content.script || scriptFromCourse(version.content)

const boardOf = (slate) => slate?.creative?.model?.workshop || null

export function createEnrollments({
  enrollments, responses, items, versions, secrets, progress, attempts, certificates = null, buildStore = null,
  grade, isReviewer = async () => false, now = () => Date.now(), appOrigin = () => '', rate = RESPOND_RATE, presentations = null,
}) {
  if (!enrollments || !responses || !items || !versions || !secrets || !progress || !attempts || !grade) throw new Error('createEnrollments needs its stores and a grader')
  const recent = new Map()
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
    if (item.status !== 'published' && !own && !(await isReviewer(principal?.userId))) throw fail(404, 'not_found', 'That course is not in the library.')
    if (!item.publishedVersion) throw fail(409, 'course_unavailable', 'This course has no published version yet.')
    return item
  }
  async function versionOf(item, n) {
    const version = await versions.findOne({ itemId: item._id, n })
    if (version?.content?.kind !== 'course') throw fail(409, 'course_unavailable', 'This course can’t be opened just now. Try again in a moment.')
    return version
  }
  const hiddenOf = async (item, n) => (await secrets.findOne({ _id: `${item._id}:${n}` })) || {}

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
        for (const [stepId, fact] of Object.entries(had.steps)) steps[stepId] = mergeFacts(steps[stepId], fact)
        return { steps, courseVersion: version.n }
      }, { limit: false })
      from.push(copy._id)
    }
    return from
  }

  // Keep the first time each step is done and the course complete; then the certificate, once earned.
  async function stampAndAward(item, course, learner, doc) {
    if (!doc) return { doc, credential: null }
    const derived = deriveProgress(course, doc.steps || {})
    const at = now()
    const fresh = Object.entries(derived.steps).some(([stepId, state]) => state.done && !doc.steps?.[stepId]?.doneAt) || (derived.complete && !doc.completedAt)
    let kept = doc
    if (fresh) {
      kept = await progress.update(courseKey(item._id), learner, (mine) => {
        const steps = { ...mine.steps }
        for (const [stepId, state] of Object.entries(deriveProgress(course, mine.steps).steps)) if (state.done && !steps[stepId]?.doneAt) steps[stepId] = { ...(steps[stepId] || {}), doneAt: new Date(at) }
        return { steps, completedAt: mine.completedAt || (deriveProgress(course, steps).complete ? new Date(at) : null) }
      }, { limit: false })
    }
    if (!certificates || !kept?.completedAt || !learner.userId) return { doc: kept, credential: null }
    try {
      // a built-in library course taken in the player (no copy, no drive of the learner's) is Slatebox's own course:
      // the server's libraryCourse flag on the course it certifies, checked again by certificates (course-pack.mjs
      // isLibraryCourseDrive: one of this pack's items, still origin builtin), never the course's title or badge
      const drive = { _id: courseKey(item._id), name: item.title, ...(item.origin === 'builtin' && item.kind === 'course' && { libraryCourse: { itemId: item._id } }) }
      const out = await certificates.certify({ drive, course, learner, steps: kept.steps || {} })
      const cert = out?.certificate
      if (!cert) return { doc: kept, credential: null }
      if (kept.credentialId !== cert.certificateId) kept = await progress.update(courseKey(item._id), learner, () => ({ credentialId: cert.certificateId }), { limit: false })
      return { doc: kept, credential: { certificateId: cert.certificateId, verifyUrl: cert.verifyUrl, issuedAt: cert.issuedAt, expiresAt: cert.expiresAt ?? null, expired: Boolean(cert.expired), issuedNow: out.issued === true } }
    } catch (error) {
      console.error('[learn] certificate', error?.message) // eslint-disable-line no-console
      return { doc: kept, credential: null }
    }
  }

  const iso = (value) => (value ? new Date(value).toISOString() : null)
  const playUrl = (item, stepId) => (appOrigin() ? new URL(`/library/${item.slug || item._id}/play${stepId ? '?step=' + encodeURIComponent(stepId) : ''}`, appOrigin()).href : null)

  async function stateOf(item, enrollment, learner, credential = undefined) {
    const version = await versionOf(item, enrollment.version)
    const course = libraryCourse(item, version)
    const script = versionScript(version)
    const doc = await progress.get(courseKey(item._id), learner)
    const mine = await responses.find({ enrollmentId: enrollment._id }).toArray()
    const answers = {}
    for (const r of mine) {
      answers[r.interactionId] = {
        stepId: r.stepId, kind: r.kind, answer: r.answer, correct: r.correct ?? null, at: iso(r.answeredAt),
        ...(r.reveal && { reveal: r.reveal }), ...(r.explain && { explain: r.explain }),
        ...(r.kind === 'eraCheck' && { score: r.score, max: r.max, percent: r.percent, perQuestion: r.perQuestion || [] }),
      }
    }
    return {
      item: { id: item._id, slug: item.slug || item._id, title: item.title, license: item.license || '' },
      enrollment: {
        id: enrollment._id, version: enrollment.version, latestVersion: item.publishedVersion, at: enrollment.at || null,
        startedAt: iso(enrollment.startedAt), completedAt: iso(doc?.completedAt), migratedFrom: enrollment.migratedFrom || [],
        seen: enrollment.seen || [], playUrl: playUrl(item, enrollment.at),
      },
      course: { title: course.title, minutes: course.minutes || 0, badge: course.badge || null, passMark: course.completion.passMark, path: course.path.map(({ slateId: _s, ...step }) => step) },
      script,
      ...(version.compiled && { slates: await courseSlatesOf(version) }),
      progress: { ...progressView(course, doc), ...(credential !== undefined && { credential }) },
      answers,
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

  return {
    /**
     * learn.enroll: start (or pick up) a library course. Idempotent: an enrollment already made answers as it is.
     * latest: true moves an enrollment to the course's latest published version.
     */
    async enroll(principal, { itemId, latest = false }) {
      const learner = learnerOf(principal)
      const item = await itemFor(principal, itemId)
      const _id = enrollmentId(item._id, learner)
      let doc = await enrollments.findOne({ _id })
      if (!doc) {
        const version = await versionOf(item, item.publishedVersion)
        const at = new Date(now())
        doc = {
          _id, itemId: item._id, slug: item.slug || item._id, version: version.n, learner: learner.key, userId: learner.userId, guestId: learner.guestId,
          via: principal.kind === 'agent' ? 'agent' : 'app', at: null, open: null, times: {}, seen: [], migratedFrom: [], startedAt: at, updatedAt: at, rev: 1,
        }
        try {
          await enrollments.insertOne(doc)
        } catch (error) {
          if (error?.code !== 11000) throw error
          doc = await enrollments.findOne({ _id })
        }
        const from = await migrate(item, version, learner)
        if (from.length) doc = (await write(doc, { migratedFrom: from })) || (await enrollments.findOne({ _id }))
      } else if (latest && doc.version !== item.publishedVersion) {
        await versionOf(item, item.publishedVersion)
        doc = await change(_id, () => ({ version: item.publishedVersion }))
      }
      return stateOf(item, doc, learner)
    },

    /** learn.course: the course as this learner takes it (script, place, progress, their own answers). */
    async state(principal, { itemId }) {
      const { learner, item, doc } = await enrollmentFor(principal, itemId)
      if (!doc) throw fail(404, 'not_enrolled', 'Start the course first.')
      return stateOf(item, doc, learner)
    },

    /**
     * learn.courseStep: the learner opened a step (event open) or left it (leave). The server's clock times the step;
     * an exhibit open long enough reads its lesson; the last chapter of an overview reaches its last slide.
     */
    async step(principal, { itemId, stepId, event = 'open' }) {
      const { learner, item, doc } = await enrollmentFor(principal, itemId)
      if (!doc) throw fail(404, 'not_enrolled', 'Start the course first.')
      take(doc._id)
      const version = await versionOf(item, doc.version)
      const script = versionScript(version)
      const step = script.steps.find((s) => s.id === stepId)
      if (!step) throw fail(404, 'not_found', 'That step is not in this course.')
      const at = now()
      let spent = 0
      let left = null
      const saved = await change(doc._id, (mine) => {
        const times = { ...(mine.times || {}) }
        const seen = new Set(mine.seen || [])
        left = mine.open
        spent = 0
        if (left?.stepId) {
          spent = Math.min(Math.max(0, at - new Date(left.at).getTime()), STEP_TIME_CAP_MS)
          times[left.stepId] = (times[left.stepId] || 0) + spent
        }
        if (event === 'leave') return { times, open: null }
        seen.add(stepId)
        return { times, seen: [...seen], open: { stepId, at: new Date(at) }, at: stepId }
      })
      // the facts deriveProgress reads, on the path steps the script stands for
      const course = libraryCourse(item, version)
      const leftStep = left?.stepId ? script.steps.find((s) => s.id === left.stepId) : null
      const lastChapter = (pathStepId) => script.steps.filter((s) => s.kind === 'chapter' && s.pathStepId === pathStepId).at(-1)?.id
      const facts = {}
      if (event === 'open' && step.pathStepId) facts[step.pathStepId] = { open: true, lastSlide: step.kind === 'chapter' && course.path.find((p) => p.stepId === step.pathStepId)?.kind === 'present' && lastChapter(step.pathStepId) === step.id }
      if (leftStep?.pathStepId && leftStep.kind === 'exhibit' && spent >= DWELL_MS) facts[leftStep.pathStepId] = { ...(facts[leftStep.pathStepId] || {}), dwell: true }
      // a lesson played as a chapter (a course with no moments of its own) reads the same way
      if (leftStep?.pathStepId && leftStep.kind === 'chapter' && course.path.find((p) => p.stepId === leftStep.pathStepId)?.kind === 'read' && spent >= DWELL_MS) facts[leftStep.pathStepId] = { ...(facts[leftStep.pathStepId] || {}), dwell: true }
      let kept = await progress.get(courseKey(item._id), learner)
      if (Object.keys(facts).length) {
        kept = await progress.update(courseKey(item._id), learner, (mine) => {
          const steps = { ...mine.steps }
          for (const [pathStepId, f] of Object.entries(facts)) {
            const fact = { ...(steps[pathStepId] || {}) }
            if (f.open) { if (!fact.seenAt) fact.seenAt = new Date(at); fact.openedAt = new Date(at) }
            if (f.dwell && !fact.dwellAt) fact.dwellAt = new Date(at)
            if (f.lastSlide && !fact.lastSlideAt) fact.lastSlideAt = new Date(at)
            steps[pathStepId] = fact
          }
          return { steps, courseVersion: doc.version }
        }, { limit: false })
      }
      const { doc: done, credential } = await stampAndAward(item, course, learner, kept)
      return { stepId, at: saved.at || null, spentMs: spent, progress: { ...progressView(course, done), credential } }
    },

    /**
     * learn.respond: a learner's answer to a question in the course. A poll, a confidence scale and a reflection are
     * kept as they are; a predict or check is graded against the course pack's secret (the reveal or explanation comes
     * back, never the answer key); an era check (answer: { placements }) is graded as a knowledge check attempt and
     * counts toward completion and the certificate.
     */
    async respond(principal, { itemId, stepId, answer }) {
      const { learner, item, doc } = await enrollmentFor(principal, itemId)
      if (!doc) throw fail(404, 'not_enrolled', 'Start the course first.')
      take(doc._id)
      const version = await versionOf(item, doc.version)
      const script = versionScript(version)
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
      if (step.kind === 'eraCheck') {
        const board = boardOf(version.content.steps?.[step.pathStepId]?.slate)
        const keys = hidden.keys?.[step.pathStepId]
        if (!board?.quiz || !keys) throw fail(409, 'no_key', 'This check can’t be graded just now. Try again later.')
        const placements = Array.isArray(answer?.placements) ? answer.placements : null
        if (!placements) throw fail(400, 'invalid_request', 'Answer every question you can, then submit.')
        const slate = { _id: checkSlateId(item._id, step.pathStepId), shareId: null }
        let checked
        try { checked = grade.read(board, placements) } catch (error) { throw fail(400, 'invalid_request', error?.message || 'Those answers don’t fit this check.') }
        const open = await attempts.start(slate, 'main', learner, { via, projectId: courseKey(item._id), courseVersion: doc.version })
        const answered = await attempts.answer(slate, learner, { attemptId: open._id, boardId: 'main', placements: checked, rev: open.rev, via })
        const { doc: graded } = await attempts.submit(slate, learner, { attemptId: answered._id, boardId: 'main', via }, async (attempt) => ({ ...grade.quiz(board, attempt.placements, keys), keyRev: version.n }))
        const percent = percentOf(graded.score, graded.max)
        const pathStep = course.path.find((p) => p.stepId === step.pathStepId)
        // the learner's checks, read afresh from their attempts (as courses.mjs refresh does for a project course)
        const mineAll = (await attempts.mine(slate._id, 'main', learner)).filter((a) => a.state === 'submitted')
        const best = (list) => list.reduce((top, a) => (!top || percentOf(a.score, a.max) > percentOf(top.score, top.max) ? a : top), null)
        const any = best(mineAll)
        const own = best(mineAll.filter((a) => a.via === 'app'))
        const kept = await progress.update(courseKey(item._id), learner, (mine) => ({
          steps: { ...mine.steps, [step.pathStepId]: { ...(mine.steps[step.pathStepId] || {}), seenAt: mine.steps[step.pathStepId]?.seenAt || new Date(at), attempts: mineAll.length, best: any ? { score: any.score, max: any.max, via: any.via } : null, bestApp: own ? { score: own.score, max: own.max } : null } },
          courseVersion: doc.version,
        }), { limit: false })
        const out = await stampAndAward(item, course, learner, kept)
        credential = out.credential
        progressOut = progressView(course, out.doc)
        record = { answer: null, correct: percent >= passMarkOf(course, pathStep), score: graded.score, max: graded.max, percent, perQuestion: graded.perQuestion || [], attemptId: graded._id }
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
        ...(step.kind === 'eraCheck' && { score: record.score, max: record.max, percent: record.percent, perQuestion: record.perQuestion }),
        ...(progressOut && { progress: { ...progressOut, credential } }),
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
      const rows = await responses.find({ itemId: item._id }).toArray()
      const facts = await progress.everyone(courseKey(item._id))
      const factsOf = new Map(facts.map((doc) => [doc.learner, doc]))
      const people = all.map((enrollment, i) => {
        const derived = deriveProgress(course, factsOf.get(enrollment.learner)?.steps || {})
        const theirs = rows.filter((r) => r.enrollmentId === enrollment._id)
        return {
          label: `Learner ${i + 1}`, guest: Boolean(enrollment.guestId), version: enrollment.version, at: enrollment.at || null,
          percent: derived.percent, complete: derived.complete, seen: (enrollment.seen || []).length,
          minutes: Math.round(Object.values(enrollment.times || {}).reduce((sum, ms) => sum + ms, 0) / 60000),
          answers: Object.fromEntries(theirs.map((r) => [r.interactionId, r.private ? { wrote: true } : { answer: r.kind === 'eraCheck' ? null : r.answer, correct: r.correct ?? null, ...(r.kind === 'eraCheck' && { percent: r.percent }), msOnStep: r.msOnStep ?? null }])),
        }
      })
      const steps = resultsSummary(script, all, rows.map((r) => ({ ...r, stepId: r.stepId })))
      return {
        item: { id: item._id, slug: item.slug || item._id, title: item.title, version: item.publishedVersion },
        learners: all.length, completed: people.filter((p) => p.complete).length, steps, people, script,
      }
    },

    /** The library courses this learner is enrolled in (My learning), newest first. */
    async mine(principal) {
      const learner = learnerOf(principal)
      const docs = await enrollments.find(learner.userId ? { userId: learner.userId } : { guestId: learner.guestId }).toArray()
      const out = []
      for (const doc of docs.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)).slice(0, 100)) {
        const item = await items.findOne({ _id: doc.itemId })
        const version = item && await versions.findOne({ itemId: item._id, n: doc.version })
        if (!item || !version?.content?.course) continue
        const course = libraryCourse(item, version)
        const derived = deriveProgress(course, (await progress.get(courseKey(item._id), learner))?.steps || {})
        out.push({ itemId: item._id, slug: item.slug || item._id, title: item.title, version: doc.version, done: derived.done, required: derived.required, percent: derived.percent, complete: derived.complete, at: doc.at || null, startedAt: iso(doc.startedAt), updatedAt: iso(doc.updatedAt), url: playUrl(item, doc.at) })
      }
      return { courses: out }
    },

    /** A guest signs up: their enrollments and answers become the account's (progress and attempts move in their own stores). */
    async claimGuest(guestId, userId) {
      if (!guestId || !userId || guestId === userId) return 0
      const docs = await enrollments.find({ guestId }).toArray()
      let moved = 0
      for (const doc of docs) {
        const _id = `${courseKey(doc.itemId)}:${userId}`
        const theirs = await enrollments.findOne({ _id })
        if (!theirs) await enrollments.insertOne({ ...doc, _id, userId, guestId: null, learner: 'user:' + userId, rev: 1 }).catch(() => null)
        const rows = await responses.find({ enrollmentId: doc._id }).toArray()
        for (const row of rows) {
          const next = `${_id}:${row.interactionId}`
          if (!(await responses.findOne({ _id: next }))) await responses.updateOne({ _id: next }, { $set: { ...row, _id: next, enrollmentId: _id, userId, guestId: null, learner: 'user:' + userId } }, { upsert: true })
          await responses.deleteOne({ _id: row._id })
        }
        await enrollments.deleteOne({ _id: doc._id })
        moved += 1
      }
      return moved
    },

    /** A deleted account takes its enrollments and answers. */
    async removeLearner(id) {
      await enrollments.deleteMany({ $or: [{ userId: id }, { guestId: id }] })
      await responses.deleteMany({ $or: [{ userId: id }, { guestId: id }] })
    },
  }
}
