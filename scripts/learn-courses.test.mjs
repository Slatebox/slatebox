// Courses on projects (Slatebox Learn U3): the course record on a drive, its path of slates, the learner's progress,
// publishing a version, a guest's progress claimed when they sign up, a path slate moved out of its project, and the
// slate trail as actions. Through the real registry, projects core, learn stores and engine over in-memory stores.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { API_TOKEN_SCOPES } from '../web/app/server/api-token-core.mjs'
import { projectWorld, fakeCollection } from './project-test-stores.mjs'
import { createLearnKeys } from '../web/app/server/learn/keys.mjs'
import { createLearnAttempts } from '../web/app/server/learn/attempts.mjs'
import { createLearnProgress, mergeFacts } from '../web/app/server/learn/progress.mjs'
import { createCourses, courseHash } from '../web/app/server/learn/courses.mjs'
import { buildQuizBoard } from '../web/app/imports/api/common/learn/quiz.mjs'
import {
  COURSE_LIMITS, CourseError, checkCourse, cleanCourse, deriveProgress, stepPlace, minutesText,
} from '../web/app/imports/api/common/learn/course-model.mjs'

const QUESTIONS = [
  { type: 'single', prompt: 'Which lab released AlexNet?', choices: ['Toronto', 'Stanford', 'MIT'], answer: 'Toronto' },
  { type: 'truefalse', prompt: 'ImageNet was released in 2009.', answer: true },
]
const step = (stepId, kind, slateId, more = {}) => ({ stepId, kind, slateId, ...more })

// ---- the pure model ----------------------------------------------------------------------------

test('cleanCourse: limits, duplicate step ids, drill-ins one level deep under a lesson or overview', () => {
  const base = { title: 'AI 2010-2026', path: [step('o', 'present', 'sA'), step('m1', 'read', 'sB', { parentStepId: 'o' }), step('c1', 'check', 'sC', { passMark: 75 })] }
  const course = cleanCourse(base)
  assert.equal(course.v, 1)
  assert.equal(course.version, 0)
  assert.equal(course.completion.passMark, 80)
  assert.equal(course.path[2].passMark, 75)
  assert.equal(course.path[0].required, true)
  // at most 60 steps
  const many = Array.from({ length: COURSE_LIMITS.steps + 1 }, (_, i) => step('s' + i, 'read', 'x' + i))
  assert.throws(() => cleanCourse({ title: 't', path: many }), (e) => e instanceof CourseError && e.code === 'too_many_steps')
  assert.doesNotThrow(() => cleanCourse({ title: 't', path: many.slice(0, COURSE_LIMITS.steps) }))
  // each stepId once
  assert.throws(() => cleanCourse({ title: 't', path: [step('a', 'read', 'x'), step('a', 'read', 'y')] }), { code: 'duplicate_step' })
  // drill-ins: one level deep, under a read or present step that exists
  assert.throws(() => cleanCourse({ title: 't', path: [step('o', 'present', 'x'), step('m', 'read', 'y', { parentStepId: 'o' }), step('d', 'read', 'z', { parentStepId: 'm' })] }), { code: 'drill_too_deep' })
  assert.throws(() => cleanCourse({ title: 't', path: [step('c', 'check', 'x'), step('m', 'read', 'y', { parentStepId: 'c' })] }), { code: 'drill_parent_kind' })
  assert.throws(() => cleanCourse({ title: 't', path: [step('m', 'read', 'y', { parentStepId: 'nope' })] }), { code: 'no_parent' })
  assert.throws(() => cleanCourse({ title: 't', path: [step('m', 'read', 'y', { parentStepId: 'm' })] }), { code: 'no_parent' })
  // shapes
  assert.throws(() => cleanCourse({ path: [] }), /needs a title/)
  assert.throws(() => cleanCourse({ title: 't', path: [step('r', 'read', 'x', { passMark: 50 })] }), /only a check step/)
  assert.throws(() => cleanCourse({ title: 't', path: [step('r', 'quiz', 'x')] }), /one of: read, present, check, exercise/)
  assert.throws(() => cleanCourse({ title: 't', recertMonths: 3 }), /recertMonths/)
  // the server's fields never come from the input
  const kept = cleanCourse({ title: 'New', version: 99, contentHash: 'forged', rev: 50 }, { ...course, version: 2, contentHash: 'h', rev: 4 })
  assert.deepEqual([kept.version, kept.contentHash, kept.rev, kept.path.length], [2, 'h', 4, 3])
})

test('checkCourse: a slate outside the project, a check with no knowledge check or no answers, an empty path', () => {
  const course = cleanCourse({ title: 't', path: [step('o', 'present', 'sA'), step('c1', 'check', 'sC'), step('c2', 'check', 'sD'), step('r', 'read', 'sOut')] })
  const slates = {
    sA: { inProject: true, checks: {} },
    sC: { inProject: true, checks: { main: ['k-q1', 'k-q2'] } },
    sD: { inProject: true, checks: {} },
    sOut: { inProject: false, checks: {} },
  }
  const keys = { sC: { main: ['k-q1'] } }
  const { ok, problems } = checkCourse(course, slates, keys)
  assert.equal(ok, false)
  assert.deepEqual(problems.map((p) => [p.code, p.stepId]), [['no_key', 'c1'], ['not_a_check', 'c2'], ['slate_outside_project', 'r']])
  // without keys the answers are not looked at
  assert.deepEqual(checkCourse(course, slates).problems.map((p) => p.code), ['not_a_check', 'slate_outside_project'])
  // a deleted slate is outside the project too
  assert.ok(checkCourse(course, { ...slates, sA: undefined }, keys).problems.some((p) => p.code === 'slate_outside_project' && p.stepId === 'o'))
  assert.deepEqual(checkCourse(cleanCourse({ title: 't' }), {}).problems.map((p) => p.code), ['empty_path'])
  const good = cleanCourse({ title: 't', path: [step('o', 'present', 'sA'), step('c1', 'check', 'sC')] })
  assert.equal(checkCourse(good, slates, { sC: { main: ['k-q1', 'k-q2'] } }).ok, true)
})

test('deriveProgress: the done rule per step kind, the next step and completion', () => {
  const course = cleanCourse({
    title: 't',
    path: [step('o', 'present', 'a'), step('m1', 'read', 'b', { parentStepId: 'o' }), step('les', 'read', 'c'), step('m2', 'read', 'd', { parentStepId: 'les' }),
      step('chk', 'check', 'e', { passMark: 50 }), step('ex', 'exercise', 'f'), step('extra', 'read', 'g', { required: false })],
  })
  const t = new Date('2026-12-03T10:00:00Z')
  let p = deriveProgress(course, {})
  assert.deepEqual([p.done, p.required, p.next, p.complete], [0, 6, 'o', false])
  // present: the deck's last slide
  p = deriveProgress(course, { o: { seenAt: t } })
  assert.equal(p.steps.o.done, false)
  p = deriveProgress(course, { o: { seenAt: t, lastSlideAt: t } })
  assert.equal(p.steps.o.done, true)
  assert.equal(p.next, 'm1')
  // read: the dwell, and every drill-in under it opened
  assert.equal(deriveProgress(course, { les: { dwellAt: t } }).steps.les.done, false, 'its drill-in m2 was never opened')
  assert.equal(deriveProgress(course, { les: { dwellAt: t }, m2: { seenAt: t } }).steps.les.done, true)
  assert.equal(deriveProgress(course, { les: { seenAt: t }, m2: { seenAt: t } }).steps.les.done, false, 'opened, never long enough')
  // check: the learner's own attempt at or above the pass mark; an agent's practice never counts
  assert.equal(deriveProgress(course, { chk: { best: { score: 2, max: 2, via: 'agent' } } }).steps.chk.done, false)
  assert.equal(deriveProgress(course, { chk: { bestApp: { score: 1, max: 3 } } }).steps.chk.done, false)
  assert.equal(deriveProgress(course, { chk: { bestApp: { score: 1, max: 2 } } }).steps.chk.done, true)
  // exercise: credited
  assert.equal(deriveProgress(course, { ex: { seenAt: t } }).steps.ex.done, false)
  assert.equal(deriveProgress(course, { ex: { credited: true } }).steps.ex.done, true)
  // complete: every required step (the optional one need not be)
  const all = { o: { lastSlideAt: t }, m1: { dwellAt: t }, les: { dwellAt: t }, m2: { seenAt: t, dwellAt: t }, chk: { bestApp: { score: 2, max: 2 } }, ex: { credited: true } }
  p = deriveProgress(course, all)
  assert.deepEqual([p.done, p.required, p.percent, p.complete, p.next], [6, 6, 100, true, 'extra'])
  assert.deepEqual(stepPlace(course, 'chk'), { n: 5, of: 7, prev: 'm2', next: 'ex', text: 'Step 5 of 7' })
  assert.equal(stepPlace(course, 'nope'), null)
  assert.equal(minutesText(25), 'About 25 minutes')
  assert.equal(minutesText(90), 'About 1.5 hours')
})

// ---- the service and the actions -----------------------------------------------------------------

async function world() {
  const w = projectWorld({ users: [{ _id: 'gina', isAnonymous: true }] })
  let t = Date.parse('2026-12-03T10:00:00Z')
  const clock = { now: () => t, add: (ms) => { t += ms } }
  const keys = createLearnKeys({ collection: fakeCollection(), now: clock.now })
  const attempts = createLearnAttempts({ collection: fakeCollection(), now: clock.now })
  const progressStore = fakeCollection()
  const progress = createLearnProgress({ collection: progressStore, now: clock.now })
  const courses = createCourses({ projects: w.projects, slates: w.slates, access: w.access, keys, attempts, progress, now: clock.now, appOrigin: () => 'https://app.example' })
  const learn = { keys, attempts, progress, courses }
  const parents = new Map()
  const deps = {
    projects: w.core,
    learn,
    appOrigin: () => 'https://app.example',
    loadUser: (userId) => w.users.findOne({ _id: userId }),
    // the trail as the caller may open each slate: a slate of a drive the caller has a role in (editors edit)
    slateTrail: {
      lookFor: (principal) => async (shareId) => {
        const slate = await w.slates.findOne({ shareId })
        if (!slate) return null
        const role = slate.userId === principal.userId ? 'owner' : slate.projectId ? await w.access.roleFor({ _id: principal.userId }, slate.projectId, { token: principal.kind === 'agent' }) : null
        if (!role) return { readable: false }
        return { readable: true, edit: ['owner', 'manager', 'editor'].includes(role), name: slate.options.name, level: null, up: parents.has(shareId) ? { shareId: parents.get(shareId) } : null }
      },
      setParent: async (shareId, parent) => (parent ? parents.set(shareId, parent) : parents.delete(shareId)),
    },
  }
  const built = createAppRegistry({ deps })
  const run = async (principal, id, input) => (await built.run(principal, id, input)).body
  // a signed-in session holds every scope (principal.mjs principalFromUser)
  const person = (userId) => ({ kind: 'person', userId, tokenId: null, scopes: [...API_TOKEN_SCOPES] })
  const guest = (userId) => ({ kind: 'guest', userId, tokenId: null, scopes: [...API_TOKEN_SCOPES] })
  const token = (userId, scopes = ['projects:read', 'projects:write', 'slates:read', 'slates:write']) => ({ kind: 'agent', userId, tokenId: 'tok-' + userId, tokenName: 't', scopes })

  // ana's project: an overview, a moment under it, a lesson and a knowledge check
  const drive = await run(person('ana'), 'projects.create', { name: 'AI 2010-2026' })
  const folder = await run(person('ana'), 'projects.create', { name: 'Moments', parentId: drive.projectId })
  await w.slate('ov', 'ana', drive.projectId, { revision: 3 })
  await w.slate('m1', 'ana', folder.projectId, { revision: 1 })
  await w.slate('les', 'ana', drive.projectId, { revision: 2 })
  const { workshop, keys: answers } = buildQuizBoard({ title: 'AlexNet check', questions: QUESTIONS })
  await w.slate('chk', 'ana', drive.projectId, { revision: 5, creative: { revision: 1, model: { kind: 'workshop', workshop } } })
  await w.slate('else', 'ana', null)
  await w.slate('eve1', 'eve', null)
  const path = [
    { stepId: 'overview', kind: 'present', shareId: 's-ov', title: 'The timeline' },
    { stepId: 'alexnet', kind: 'read', shareId: 's-m1', parentStepId: 'overview' },
    { stepId: 'lesson', kind: 'read', slateId: 'les' },
    { stepId: 'check', kind: 'check', shareId: 's-chk', passMark: 50 },
  ]
  return { w, clock, learn, run, person, guest, token, drive, folder, path, answers, progressStore, parents }
}

test('a new step names a slate its author may open; the steps already there stay as they are', async () => {
  const t = await world(), { projectId } = t.drive
  await t.run(t.person('ana'), 'learn.setCourse', { projectId, course: { title: 'AI 2010-2026', path: t.path } })
  await t.w.slate('new', 'ana', projectId, { revision: 1 })
  const asked = []
  t.w.access.shutSlates = async (user, _ids, how) => { asked.push([user._id, how.token]); return ['new', 'les'] }
  const kept = (await t.w.projects.findOne({ _id: projectId })).course
  for (const principal of [t.person('ana'), t.token('ana')]) {
    for (const named of [{ shareId: 's-new' }, { slateId: 'new' }]) {
      const path = [...t.path, { stepId: 'x', kind: 'read', ...named }]
      const same = (e) => e.status === 400 && e.code === 'slate_outside_project' && /Step 5 names a slate that is not in this project/.test(e.message)
      await assert.rejects(t.run(principal, 'learn.updatePath', { projectId, path }), same)
      await assert.rejects(t.run(principal, 'learn.setCourse', { projectId, course: { path } }), same)
    }
  }
  assert.deepEqual([...new Set(asked.map(String))], ['ana,false', 'ana,true'])
  assert.deepEqual((await t.w.projects.findOne({ _id: projectId })).course, kept, 'nothing kept')
  // the lesson was in the path before: it may be moved and renamed with the others
  const moved = await t.run(t.person('ana'), 'learn.updatePath', { projectId, path: [t.path[2], t.path[0], t.path[1], t.path[3]] })
  assert.deepEqual(moved.course.path.map((s) => s.slateId), ['les', 'ov', 'm1', 'chk'])
})

test('learn.setCourse makes a project a course: slates by shareId or slateId, names and learn-mode addresses; a slate outside the project is refused', async () => {
  const t = await world()
  const set = await t.run(t.person('ana'), 'learn.setCourse', { projectId: t.drive.projectId, course: { title: 'AI 2010-2026', minutes: 25, path: t.path } })
  assert.equal(set.course.title, 'AI 2010-2026')
  assert.equal(set.course.minutesText, 'About 25 minutes')
  assert.deepEqual(set.course.path.map((s) => [s.n, s.stepId, s.slateId, s.title]), [[1, 'overview', 'ov', 'The timeline'], [2, 'alexnet', 'm1', 'Slate m1'], [3, 'lesson', 'les', 'Slate les'], [4, 'check', 'chk', 'Slate chk']])
  assert.equal(set.course.path[0].url, `https://app.example/canvas/s-ov?learn=${t.drive.projectId}`)
  // the check has no answers yet: saved, and said
  assert.deepEqual(set.problems.map((p) => [p.code, p.stepId]), [['no_key', 'check']])
  assert.equal(set.course.rev, 1)
  // a slate in no project, or in someone else's: refused, nothing kept
  for (const shareId of ['s-else', 's-eve1', 's-nope']) {
    await assert.rejects(t.run(t.person('ana'), 'learn.updatePath', { projectId: t.drive.projectId, path: [...t.path, { stepId: 'x', kind: 'read', shareId }] }), (e) => e.status === 400 && e.code === 'slate_outside_project')
  }
  // a folder names its drive's course
  const viaFolder = await t.run(t.person('ana'), 'learn.progress', { projectId: t.folder.projectId })
  assert.equal(viaFolder.course.projectId, t.drive.projectId)
  // a stale revision is refused
  await assert.rejects(t.run(t.person('ana'), 'learn.updatePath', { projectId: t.drive.projectId, path: t.path, rev: 0 }), { status: 409, code: 'stale' })
  const again = await t.run(t.person('ana'), 'learn.updatePath', { projectId: t.drive.projectId, path: t.path.slice(0, 3), rev: 1 })
  assert.deepEqual([again.course.rev, again.course.path.length, again.problems.length], [2, 3, 0])
  // projects.get says the project is a course
  assert.deepEqual((await t.run(t.person('ana'), 'projects.get', { projectId: t.drive.projectId })).course, { title: 'AI 2010-2026', version: 0, steps: 3 })
  // a two-level drill is refused through the action too
  await assert.rejects(t.run(t.person('ana'), 'learn.updatePath', { projectId: t.drive.projectId, path: [...t.path.slice(0, 2), { stepId: 'deep', kind: 'read', slateId: 'les', parentStepId: 'alexnet' }] }), { status: 400, code: 'drill_too_deep' })
})

test('who may do what: viewers take the course, editors build it, managers publish or take it away; others never learn it exists', async () => {
  const t = await world()
  const projectId = t.drive.projectId
  await t.run(t.person('ana'), 'projects.share', { projectId, userId: 'ben', role: 'viewer' })
  await t.run(t.person('ana'), 'projects.share', { projectId, userId: 'cy', role: 'editor' })
  await t.run(t.person('ana'), 'projects.share', { projectId, userId: 'dee', role: 'manager' })
  // not a course yet
  await assert.rejects(t.run(t.person('ben'), 'learn.progress', { projectId }), { status: 404, code: 'no_course' })
  await assert.rejects(t.run(t.person('ben'), 'learn.setCourse', { projectId, course: { title: 'x' } }), { status: 403 })
  const made = await t.run(t.person('cy'), 'learn.setCourse', { projectId, course: { title: 'AI', path: t.path } })
  assert.equal(made.course.canEdit, true)
  assert.equal(made.course.canPublish, false)
  const seen = await t.run(t.person('ben'), 'learn.progress', { projectId })
  assert.deepEqual([seen.course.role, seen.course.canEdit, seen.progress.done], ['viewer', false, 0])
  await assert.rejects(t.run(t.person('ben'), 'learn.updatePath', { projectId, path: [] }), { status: 403 })
  await assert.rejects(t.run(t.person('cy'), 'learn.publishCourse', { projectId }), { status: 403 })
  await assert.rejects(t.run(t.person('cy'), 'learn.setCourse', { projectId, course: null }), { status: 403 })
  // eve has no role: as if there were no project
  for (const [id, input] of [['learn.progress', {}], ['learn.markSeen', { stepId: 'lesson' }], ['learn.setCourse', { course: { title: 'x' } }], ['learn.publishCourse', {}]]) {
    await assert.rejects(t.run(t.person('eve'), id, { projectId, ...input }), { status: 404 }, id)
  }
  // a token: its scopes, and never a link's role
  await assert.rejects(t.run(t.token('cy', ['projects:read']), 'learn.setCourse', { projectId, course: { title: 'y' } }), { code: 'insufficient_scope' })
  assert.equal((await t.run(t.token('cy'), 'learn.setCourse', { projectId, course: { title: 'AI, again' } })).course.title, 'AI, again')
  // a guest with the project's link takes the course, never builds it
  const share = await t.run(t.person('ana'), 'projects.share', { projectId, link: 'editor' })
  const linkKey = share.link.url.split('/p/')[1]
  assert.equal((await t.run(t.guest('gina'), 'learn.progress', { projectId, linkKey })).course.role, 'editor')
  await assert.rejects(t.run(t.guest('gina'), 'learn.progress', { projectId }), { status: 404 })
  await assert.rejects(t.run(t.guest('gina'), 'learn.setCourse', { projectId, course: { title: 'z' } }), { status: 403 }, 'building a course needs an account')
  // a manager takes the course record away; learners then find no course
  assert.equal((await t.run(t.person('dee'), 'learn.setCourse', { projectId, course: null })).removed, true)
  await assert.rejects(t.run(t.person('ben'), 'learn.progress', { projectId }), { code: 'no_course' })
})

test('progress: a lesson counts after 20 seconds on the server\'s clock with its drill-ins opened; an overview at its last slide; a check at its pass mark by the learner, never an agent', async () => {
  const t = await world()
  const projectId = t.drive.projectId
  await t.run(t.person('ana'), 'learn.setCourse', { projectId, course: { title: 'AI', path: t.path } })
  await t.learn.keys.set('chk', 'main', t.answers)
  await t.run(t.person('ana'), 'projects.share', { projectId, userId: 'ben', role: 'viewer' })
  const ben = t.person('ben')
  const seen = (stepId, event) => t.run(ben, 'learn.markSeen', { projectId, stepId, event })
  // nothing done is not started
  assert.equal((await t.run(ben, 'learn.progress', { projectId })).progress.startedAt, null)
  assert.deepEqual((await t.run(ben, 'learn.mine', {})).courses, [])
  // the lesson: open, then still open
  let p = (await seen('lesson', 'open')).progress
  assert.ok(p.startedAt)
  t.clock.add(5_000)
  p = (await seen('lesson', 'stay')).progress
  assert.equal(p.steps.find((s) => s.stepId === 'lesson').done, false, 'five seconds is not read')
  t.clock.add(16_000)
  p = (await seen('lesson', 'stay')).progress
  assert.equal(p.steps.find((s) => s.stepId === 'lesson').done, true)
  // opening it again starts its clock again, but done stays done
  p = (await seen('lesson', 'open')).progress
  assert.equal(p.steps.find((s) => s.stepId === 'lesson').done, true)
  // the overview: its last slide; only a present step has one
  await assert.rejects(seen('lesson', 'lastSlide'), { status: 400 })
  p = (await seen('overview', 'lastSlide')).progress
  assert.equal(p.steps.find((s) => s.stepId === 'overview').done, true)
  // the moment under it: read like a lesson
  await seen('alexnet', 'open')
  t.clock.add(20_000)
  p = (await seen('alexnet', 'stay')).progress
  assert.equal(p.steps.find((s) => s.stepId === 'alexnet').done, true)
  assert.deepEqual([p.done, p.required, p.next, p.complete], [3, 4, 'check', false])
})

test('progress through a check: graded attempts reach the course; agent practice never completes it', async () => {
  const t = await world()
  const projectId = t.drive.projectId
  await t.run(t.person('ana'), 'learn.setCourse', { projectId, course: { title: 'AI', path: t.path.slice(2) } })
  await t.learn.keys.set('chk', 'main', t.answers)
  const ben = t.person('ben')
  await t.run(t.person('ana'), 'projects.share', { projectId, userId: 'ben', role: 'viewer' })
  // learn.submit is driven straight on the stores here (the slate-level actions are in learn-checks.test.mjs);
  // afterSubmit is what learn.submit calls once an attempt is graded.
  const slate = await t.w.slates.findOne({ _id: 'chk' })
  const learner = { userId: 'ben', guestId: null, key: 'user:ben' }
  const submit = async (via, score) => {
    const a = await t.learn.attempts.start(slate, 'main', learner, { via })
    await t.learn.attempts.submit(slate, learner, { attemptId: a._id, boardId: 'main', via }, async () => ({ score, max: 2, perQuestion: [], keyRev: 1 }))
    return t.learn.courses.afterSubmit(slate, via === 'agent' ? t.token('ben') : ben)
  }
  await submit('agent', 2)
  let p = (await t.run(ben, 'learn.progress', { projectId })).progress
  let check = p.steps.find((s) => s.stepId === 'check')
  assert.deepEqual([check.done, check.best.percent, check.best.via, check.attempts], [false, 100, 'agent', 1])
  await submit('app', 0)
  p = (await t.run(ben, 'learn.progress', { projectId })).progress
  check = p.steps.find((s) => s.stepId === 'check')
  assert.deepEqual([check.done, check.best.percent, check.attempts], [false, 100, 2], 'a fail of their own')
  await submit('app', 1)
  p = (await t.run(ben, 'learn.progress', { projectId })).progress
  assert.equal(p.steps.find((s) => s.stepId === 'check').done, true, '1 of 2 meets the pass mark of 50')
  await t.run(ben, 'learn.markSeen', { projectId, stepId: 'lesson', event: 'open' })
  t.clock.add(20_000)
  p = (await t.run(ben, 'learn.markSeen', { projectId, stepId: 'lesson', event: 'stay' })).progress
  assert.equal(p.complete, true)
  assert.ok(p.completedAt)
  const mine = (await t.run(ben, 'learn.mine', {})).courses
  assert.deepEqual(mine.map((c) => [c.projectId, c.title, c.done, c.required, c.complete]), [[projectId, 'AI', 2, 2, true]])
  // a course the learner can no longer open is not listed
  await t.run(t.person('ana'), 'projects.share', { projectId, userId: 'ben', role: 'none' })
  assert.deepEqual((await t.run(ben, 'learn.mine', {})).courses, [])
})

test('a guest takes a course by its link; signing up brings their progress and attempts to the account, merged step by step', async () => {
  const t = await world()
  const projectId = t.drive.projectId
  await t.run(t.person('ana'), 'learn.setCourse', { projectId, course: { title: 'AI', path: t.path } })
  const share = await t.run(t.person('ana'), 'projects.share', { projectId, link: 'viewer' })
  const linkKey = share.link.url.split('/p/')[1]
  const gina = t.guest('gina')
  await t.run(gina, 'learn.markSeen', { projectId, stepId: 'overview', event: 'lastSlide', linkKey })
  await t.run(gina, 'learn.markSeen', { projectId, stepId: 'lesson', event: 'open', linkKey })
  const slate = await t.w.slates.findOne({ _id: 'chk' })
  const asGuest = { userId: null, guestId: 'gina', key: 'guest:gina' }
  const a = await t.learn.attempts.start(slate, 'main', asGuest)
  await t.learn.attempts.submit(slate, asGuest, { attemptId: a._id, boardId: 'main' }, async () => ({ score: 2, max: 2, perQuestion: [], keyRev: 1 }))
  // fay already started the course as herself: the lesson's dwell is hers
  await t.run(t.person('ana'), 'projects.share', { projectId, userId: 'fay', role: 'viewer' })
  await t.run(t.person('fay'), 'learn.markSeen', { projectId, stepId: 'lesson', event: 'open' })
  t.clock.add(20_000)
  await t.run(t.person('fay'), 'learn.markSeen', { projectId, stepId: 'lesson', event: 'stay' })
  // the sign-up's claim (server/methods/guest-handover.js: learn.claimGuest)
  const attemptsMoved = await t.learn.attempts.claimGuest('gina', 'fay')
  const progressMoved = await t.learn.progress.claimGuest('gina', 'fay')
  assert.deepEqual([attemptsMoved, progressMoved], [1, 1])
  assert.equal(t.progressStore.docs().filter((doc) => doc.guestId === 'gina').length, 0, 'nothing is left under the guest')
  const p = (await t.run(t.person('fay'), 'learn.progress', { projectId })).progress
  const byId = Object.fromEntries(p.steps.map((s) => [s.stepId, s]))
  assert.equal(byId.overview.done, true, 'the guest\'s overview came over')
  assert.equal(byId.lesson.done, true, 'fay\'s own dwell stayed')
  assert.equal(byId.check.done, true, 'the guest\'s own pass came over, as hers')
  // the guest account sees nothing any more
  assert.deepEqual((await t.run(gina, 'learn.mine', {})).courses, [])
  // claiming twice moves nothing
  assert.equal(await t.learn.progress.claimGuest('gina', 'fay'), 0)
  // merged facts: the first seen, the later open, the higher score, attempts added
  const merged = mergeFacts({ seenAt: new Date(2), openedAt: new Date(5), best: { score: 1, max: 2 }, attempts: 1 }, { seenAt: new Date(1), openedAt: new Date(3), best: { score: 2, max: 2 }, attempts: 2, credited: true })
  assert.deepEqual([+merged.seenAt, +merged.openedAt, merged.best.score, merged.attempts, merged.credited], [1, 5, 2, 3, true])
  // the handover lists the move
  const handover = readFileSync(new URL('../web/app/server/methods/guest-handover.js', import.meta.url), 'utf8')
  assert.match(handover, /name: 'learning', move: \(fromId, toId\) => learn\.claimGuest\(fromId, toId\)/)
})

test('learn.publishCourse: refused until ready; freezes a hash of the path, slate revisions and key revisions; a new version only when it changed', async () => {
  const t = await world()
  const projectId = t.drive.projectId
  await t.run(t.person('ana'), 'learn.setCourse', { projectId, course: { title: 'AI', path: t.path } })
  await assert.rejects(t.run(t.person('ana'), 'learn.publishCourse', { projectId }), (e) => e.status === 409 && e.code === 'course_not_ready' && /no answers kept/.test(e.message))
  await t.learn.keys.set('chk', 'main', t.answers)
  const first = await t.run(t.person('ana'), 'learn.publishCourse', { projectId })
  assert.deepEqual([first.version, first.changed, first.course.version, first.course.changedSincePublished], [1, true, 1, false])
  assert.match(first.contentHash, /^[0-9a-f]{64}$/)
  // no course answer carries a check's answers: the key store is read for its keyRefs and revision only
  const LEAK = /"(?:lane|lanes|pairs|order)":/
  assert.doesNotMatch(JSON.stringify(first), LEAK)
  assert.doesNotMatch(JSON.stringify(await t.run(t.person('ana'), 'learn.progress', { projectId })), LEAK)
  // nothing changed: the same version
  const same = await t.run(t.person('ana'), 'learn.publishCourse', { projectId })
  assert.deepEqual([same.version, same.changed, same.contentHash], [1, false, first.contentHash])
  // a step slate saved again: a new hash, version 2
  await t.w.slates.updateOne({ _id: 'les' }, { $set: { revision: 3 } })
  const second = await t.run(t.person('ana'), 'learn.publishCourse', { projectId })
  assert.deepEqual([second.version, second.changed], [2, true])
  assert.notEqual(second.contentHash, first.contentHash)
  // an answer changed (the key's revision): version 3
  await t.learn.keys.set('chk', 'main', { 'k-q2': t.answers['k-q2'] })
  const third = await t.run(t.person('ana'), 'learn.publishCourse', { projectId })
  assert.deepEqual([third.version, third.changed], [3, true])
  assert.notEqual(third.contentHash, second.contentHash)
  // the path changed since: said, and the next publish is version 4
  const changed = await t.run(t.person('ana'), 'learn.updatePath', { projectId, path: t.path.slice(0, 3) })
  assert.equal(changed.course.changedSincePublished, true)
  assert.equal((await t.run(t.person('ana'), 'learn.publishCourse', { projectId })).version, 4)
  // the hash itself: each part counts
  const course = cleanCourse({ title: 't', path: [step('a', 'read', 'x')] })
  const h = courseHash(course, { slateFacts: { x: { revision: 1 } }, keyRevs: { x: 0 } })
  assert.notEqual(h, courseHash(course, { slateFacts: { x: { revision: 2 } }, keyRevs: { x: 0 } }))
  assert.notEqual(h, courseHash(course, { slateFacts: { x: { revision: 1 } }, keyRevs: { x: 1 } }))
  assert.notEqual(h, courseHash(cleanCourse({ title: 't', path: [step('b', 'read', 'x')] }), { slateFacts: { x: { revision: 1 } }, keyRevs: { x: 0 } }))
  assert.equal(h, courseHash(cleanCourse({ title: 'renamed', path: [step('a', 'read', 'x')] }), { slateFacts: { x: { revision: 1 } }, keyRevs: { x: 0 } }), 'the title is not what learners take')
})

test('moving a path slate out of its project asks first, then takes its step out of the course (its drill-ins come up a level)', async () => {
  const t = await world()
  const projectId = t.drive.projectId
  await t.run(t.person('ana'), 'learn.setCourse', { projectId, course: { title: 'AI', path: t.path } })
  // within the project: nothing to ask
  assert.equal((await t.run(t.person('ana'), 'projects.moveSlate', { shareId: 's-ov', projectId: t.folder.projectId })).moved, true)
  // out of it: asked
  await assert.rejects(t.run(t.person('ana'), 'projects.moveSlate', { shareId: 's-ov', projectId: null }),
    (e) => e.status === 409 && e.code === 'course_step' && /a step of the course "AI"/.test(e.message) && e.details?.steps?.[0]?.stepId === 'overview')
  assert.equal((await t.w.slates.findOne({ _id: 'ov' })).projectId, t.folder.projectId, 'not moved')
  const moved = await t.run(t.person('ana'), 'projects.moveSlate', { shareId: 's-ov', projectId: null, removeCourseStep: true })
  assert.deepEqual([moved.moved, moved.removedSteps], [true, 1])
  const after = await t.run(t.person('ana'), 'learn.progress', { projectId })
  assert.deepEqual(after.course.path.map((s) => [s.stepId, s.parentStepId]), [['alexnet', null], ['lesson', null], ['check', null]])
  assert.equal(after.course.rev, 2)
  // a slate that is no step moves as before
  await t.w.slate('loose', 'ana', projectId)
  assert.equal((await t.run(t.person('ana'), 'projects.moveSlate', { shareId: 's-loose', projectId: null })).moved, true)
})

test('trail.get and trail.setParent: nested slates as actions (get_slate_trail, set_slate_parent); no loops; editors only', async () => {
  const t = await world()
  const projectId = t.drive.projectId
  await t.run(t.person('ana'), 'projects.share', { projectId, userId: 'ben', role: 'viewer' })
  assert.deepEqual(await t.run(t.person('ana'), 'trail.setParent', { shareId: 's-m1', parent: 's-ov' }), { ok: true, shareId: 's-m1', parent: 's-ov', mode: 'save' })
  const trail = await t.run(t.person('ben'), 'trail.get', { shareId: 's-m1', links: ['s-les', 's-eve1', 's-gone'] })
  assert.deepEqual(trail.trail.map((e) => e.shareId), ['s-ov', 's-m1'])
  assert.deepEqual(trail.links.map((l) => [l.shareId, l.state]), [['s-les', 'open'], ['s-eve1', 'none'], ['s-gone', 'deleted']])
  assert.equal(trail.links[1].name, undefined, 'a slate not shared with you is never named')
  // a loop is refused; a viewer may not set a parent; a slate you may not open answers nothing
  await assert.rejects(t.run(t.person('ana'), 'trail.setParent', { shareId: 's-ov', parent: 's-m1' }), { status: 400, code: 'invalid-argument' })
  await assert.rejects(t.run(t.person('ben'), 'trail.setParent', { shareId: 's-m1', parent: null }), { status: 403 })
  const shut = await t.run(t.person('ben'), 'trail.get', { shareId: 's-eve1' })
  assert.deepEqual([shut.trail, shut.links], [[], []])
  await assert.rejects(t.run(t.token('ana', ['slates:read']), 'trail.setParent', { shareId: 's-m1', parent: null }), { code: 'insufficient_scope' })
  assert.equal((await t.run(t.token('ana'), 'trail.setParent', { shareId: 's-m1', parent: null })).parent, null)
  assert.equal(t.parents.has('s-m1'), false)
})

test('the contract: every course action and the trail on every surface, in the learning and organize toolsets', () => {
  const contract = JSON.parse(readFileSync(new URL('../web/app/server/actions/generated/contract.json', import.meta.url), 'utf8'))
  const EXPECTED = {
    'learn.setCourse': ['PUT /api/v1/projects/{projectId}/course', 'set_course', 'projects:write'],
    'learn.updatePath': ['PUT /api/v1/projects/{projectId}/course/path', 'update_course_path', 'projects:write'],
    'learn.publishCourse': ['POST /api/v1/projects/{projectId}/course/publish', 'publish_course', 'projects:write'],
    'learn.progress': ['GET /api/v1/projects/{projectId}/course/progress', 'get_course_progress', 'projects:read'],
    'learn.markSeen': ['POST /api/v1/projects/{projectId}/course/steps/{stepId}/seen', 'mark_step_seen', 'projects:read'],
    'learn.mine': ['GET /api/v1/learning', 'list_my_learning', 'projects:read'],
    'trail.get': ['POST /api/v1/slates/{shareId}/trail', 'get_slate_trail', 'slates:read'],
    'trail.setParent': ['PUT /api/v1/slates/{shareId}/parent', 'set_slate_parent', 'slates:write'],
  }
  for (const [id, [route, tool, scope]] of Object.entries(EXPECTED)) {
    const action = contract.actions.find((item) => item.id === id)
    assert.ok(action, id)
    assert.equal(`${action.http.method} ${action.http.path}`, route, id)
    assert.equal(action.tool.name, tool, id)
    assert.equal(action.scope, scope, id)
  }
  const client = JSON.parse(readFileSync(new URL('../packages/slatebox-mcp/generated/client.json', import.meta.url), 'utf8'))
  for (const id of Object.keys(EXPECTED)) assert.ok(client.methods.some((m) => m.name === id), `${id} in the MCP package's client`)
  assert.equal(contract.actions.find((a) => a.id === 'trail.get').readOnly, true)
})
