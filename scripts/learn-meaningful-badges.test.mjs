// Badges that mean something (owner 2026-12-08, on a PROD course stop "Question 2 of 3 · Score 0 of 4 · Not passed yet:
// try again" and "Not quite. Move the moments, then Submit again. 0 chips of 4 on the spot."): "here we should offer
// review if needed - can we do hints? these badges should mean something too ... before a user takes a course, if
// they're a guest ... ask them to sign in so that they get real credit, and what are the rules for retrying?"
//
// The rules (assessment.mjs), each held here:
//   - badge checks (era checks, and each board of a check group): no hints, graded only once the whole check is
//     answered, nothing said of a board's own answer before that (no "0 chips of 4 on the spot"), a pass mark, at most
//     3 attempts and then a 24 hour cool-off, counted and enforced on the server (clock moved here, never waited on);
//     attempts from before the rules never lock anyone out; an agent's attempts use up the person's
//   - practice questions: unlimited tries; hints that grow (a nudge, the stop that taught it with Review, then rings)
//   - the credential states the rules (criteria.narrative), each check's result is Completed, and the evidence names the
//     attempt that passed and its date
//   - a visitor or a guest starts with no ask and is asked to sign in just before the first badge check, or continues as a guest
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { gradeQuiz, readPlacements, validateWorkshop } from 'slateboxjs/workshops/model'
import 'slateboxjs/workshops/behaviour'
import { buildAxisComponent, buildLearnComponent } from 'slateboxjs/workshops/rules'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { forClient } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { seedCoursePack } from '../web/app/server/learn/course-pack.mjs'
import { createLearnProgress } from '../web/app/server/learn/progress.mjs'
import { createLearnAttempts } from '../web/app/server/learn/attempts.mjs'
import { checkSlateId, createEnrollments } from '../web/app/server/learn/enrollments.mjs'
import { createCompiledFallback } from '../web/app/server/learn/course-compiled.mjs'
import { createCertificates, createCertificateStore, credentialInput } from '../web/app/server/learn/certificates.mjs'
import {
  ASSESSMENT_DEFAULTS, assessmentNarrative, assessmentPolicy, assessmentWords, attemptWindow, DEFAULT_NUDGES, hintShape, isAssessment, nextAttemptWord,
  passedWithinRules, practiceHint, shuffledForAttempt, teachingStep, untilWords,
} from '../web/app/imports/api/common/learn/assessment.mjs'
import { checkStripWords } from '../web/app/imports/api/common/learn/check-taking.mjs'
import { cleanCourse } from '../web/app/imports/api/common/learn/course-model.mjs'
import { validateScript } from '../web/app/imports/api/common/learn/course-script.mjs'
import { courseQuality } from '../web/app/imports/api/common/learn/course-quality.mjs'
import { checkAsk, courseSignInPath, GUEST_ASK_WORDS, guestChoiceKey, startAsk } from '../web/app/imports/api/common/learn/course-start.mjs'
import { endCard } from '../web/app/imports/api/common/learn/course-cards.mjs'
import { courseSignupPath } from '../web/app/imports/api/common/learn/course-play.mjs'
import { loginDestination } from '../web/app/imports/api/common/login-return.mjs'
import { libraryCollection } from './library-test-stores.mjs'
import { lookBack } from './learn-look-back.mjs'

const HOUR = 3_600_000
const AI = LIBRARY_COURSES.find((entry) => entry.slug === 'ai-2010-2026')
const AI_ITEM = 'builtin-course-ai-2010-2026'
const PATH_CHECK = AI.steps.find((s) => s.kind === 'check').stepId
const person = (userId) => ({ kind: 'person', userId })
const agent = (userId) => ({ kind: 'agent', userId })
const SET = { by: 'Slatebox', at: '2026-12-04T00:00:00.000Z', via: 'preset' }
const rule = (id, kind, fields) => ({ id, kind, on: true, severity: 'warn', set: { ...SET }, ...fields })
const withRules = (board, ...rules) => validateWorkshop({ ...board, behaviour: { ...board.behaviour, rules: [...board.behaviour.rules, ...rules] } })
const app = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')

// ---- a check group of two boards (a timeline and a tree) standing for the AI course's path check -------------------

const timeline = () => ({
  model: withRules(buildAxisComponent({ kind: 'timeline', title: 'Era 1 on a line', range: [2010, 2016], unit: 'year', chips: ['AlexNet', 'GANs', 'AlphaGo'] }),
    rule('r-answer', 'answer', { questions: [{ qid: 'q', type: 'place', keyRef: 'k' }] }), rule('r-reveal', 'reveal', { after: 'answer', truth: true })),
  keys: { k: { at: { alexnet: 2012, gans: 2014, alphago: 2016 }, tolerance: { full: 0, half: 1 } } },
})
const tree = () => {
  const { board, key } = buildLearnComponent('tree', {
    title: 'Sort into a tree', root: 'Social engineering', parents: [{ label: 'Phishing' }, { label: 'Vishing' }],
    cards: [{ label: 'Email', under: 'Phishing' }, { label: 'Text message', under: 'Phishing' }, { label: 'Phone call', under: 'Vishing' }], graded: true,
  })
  return { model: board, keys: key }
}
const RIGHT = {
  g1: { t: 'values', at: { alexnet: 2012, gans: 2014, alphago: 2016 } },
  g2: { t: 'parents', parent: { 'card-email': 'node-phishing', 'card-text-message': 'node-phishing', 'card-phone-call': 'node-vishing' } },
}
const WRONG = {
  g1: { t: 'values', at: { alexnet: 2016, gans: 2010, alphago: 2010 } },
  g2: { t: 'parents', parent: { 'card-email': 'node-vishing', 'card-text-message': 'node-vishing', 'card-phone-call': 'node-phishing' } },
}

function compiledWith(specs, slateKey = 'r2') {
  const boards = []
  const keys = {}
  for (const { id, kind, built, extra = {} } of specs) {
    boards.push({ id, stepId: id, kind, scope: id, need: built.keys ? 'passed' : 'answered', model: built.model, interactionId: id, ...extra })
    if (built.keys) keys[id] = built.keys
  }
  return { v: 1, courseId: 'r2', slates: [{ key: slateKey, nodes: [], lines: [], boards }], tour: { steps: [] }, stats: {}, keys: { [slateKey]: keys }, releases: {} }
}

async function world({ completion = null } = {}) {
  let clock = Date.parse('2026-12-08T12:00:00Z')
  const now = () => clock
  const items = libraryCollection(); const versions = libraryCollection(); const secrets = libraryCollection()
  let n = 0
  await seedCoursePack({ items, versions, events: libraryCollection(), secrets, newId: () => 'e' + (n += 1), now, courses: [AI] })
  if (completion) for (const v of versions.docs) v.content.course.completion = { ...v.content.course.completion, ...completion }
  const base = createCompiledFallback({ courses: [AI] })
  const group = { role: 'era-check', checkStepId: 'r2-era-check', pathStepId: PATH_CHECK, need: 'passed' }
  const extra = compiledWith([
    { id: 'g1', kind: 'timeline', built: timeline(), extra: { ...group, group: { index: 0, of: 2, points: 1, passMark: 80 } } },
    { id: 'g2', kind: 'tree', built: tree(), extra: { ...group, group: { index: 1, of: 2, points: 1, passMark: 80 } } },
    // a practice timeline on its own, in a lesson
    { id: 'p1', kind: 'timeline', built: timeline() },
  ])
  const compiledFallback = async (item, version) => {
    const made = await base(item, version)
    if (!made) return null
    return { content: { ...made.content, slates: [...made.content.slates, ...forClient(extra).slates] }, secrets: { keys: { ...made.secrets.keys, ...extra.keys }, releases: made.secrets.releases } }
  }
  const attemptsCol = libraryCollection()
  const responses = libraryCollection()
  const svc = createEnrollments({
    enrollments: libraryCollection(), responses, items, versions, secrets, progress: createLearnProgress({ collection: libraryCollection(), now }),
    attempts: createLearnAttempts({ collection: attemptsCol, now, rate: { count: 1000, windowMs: 60_000 } }), grade: { read: readPlacements, quiz: gradeQuiz }, now,
    isReviewer: async () => false, appOrigin: () => 'https://app.test', compiledFallback, rate: { count: 1000, windowMs: 60_000 },
  })
  const pathAttempts = () => attemptsCol.docs.filter((a) => a.slateId === checkSlateId(AI_ITEM, PATH_CHECK))
  return { svc, responses, attemptsCol, pathAttempts, tick: (ms) => { clock += ms }, now }
}
const answer = (w, who, componentId, response) => w.svc.respond(who, { itemId: AI_ITEM, componentId, answer: response })
/** One whole attempt at the group: both boards answered, right or wrong. */
async function attempt(w, who, right) {
  const first = await answer(w, who, 'g1', (right ? RIGHT : WRONG).g1)
  const last = await answer(w, who, 'g2', (right ? RIGHT : WRONG).g2)
  return { first, last }
}
/** Between two attempts: the stops the last one missed, looked at again (owner 2026-12-25). */
const again = (w, who) => lookBack(w.svc, who, AI_ITEM, PATH_CHECK)
const refusal = async (promise) => { try { await promise } catch (error) { return error } return null }

// ---- the rules, pure ------------------------------------------------------------------------------------------------

test('the defaults: pass mark 80%, 3 attempts, then a 24 hour cool-off; an author may set their own within limits', () => {
  assert.deepEqual(ASSESSMENT_DEFAULTS, { passMark: 80, attempts: 3, coolOffHours: 24 })
  assert.deepEqual(assessmentPolicy(), { passMark: 80, attempts: 3, coolOffHours: 24, coolOffMs: 24 * HOUR })
  assert.deepEqual(assessmentPolicy({ completion: { passMark: 70, attempts: 5, coolOffHours: 48 } }, { passMark: 90 }), { passMark: 90, attempts: 5, coolOffHours: 48, coolOffMs: 48 * HOUR })
  // out of bounds falls back to the defaults, never to no limit
  assert.equal(assessmentPolicy({ completion: { attempts: 0, coolOffHours: 999 } }).attempts, 3)
  assert.equal(assessmentPolicy({ completion: { attempts: 0, coolOffHours: 999 } }).coolOffHours, 24)
  // the course record keeps them, checked
  const kept = cleanCourse({ title: 'T', path: [], completion: { passMark: 80, attempts: 4, coolOffHours: 12 } })
  assert.deepEqual([kept.completion.attempts, kept.completion.coolOffHours], [4, 12])
  assert.throws(() => cleanCourse({ title: 'T', path: [], completion: { attempts: 0 } }), /attempts is a whole number from 1 to 10/)
  assert.throws(() => cleanCourse({ title: 'T', path: [], completion: { coolOffHours: 200 } }), /coolOffHours/)
})

test('attemptWindow: three counted fails lock until 24 hours after the third; the next window opens after it', () => {
  const policy = assessmentPolicy()
  const t0 = Date.parse('2026-12-08T12:00:00Z')
  const fail = (h, extra = {}) => ({ state: 'submitted', counted: true, score: 1, max: 4, submittedAt: new Date(t0 + h * HOUR), ...extra })
  assert.deepEqual(pick(attemptWindow([], policy, t0)), { used: 0, left: 3, locked: false, retryAt: null, attempt: 1, passed: false })
  assert.deepEqual(pick(attemptWindow([fail(0), fail(1)], policy, t0 + 2 * HOUR)), { used: 2, left: 1, locked: false, retryAt: null, attempt: 3, passed: false })
  const three = [fail(0), fail(1), fail(2)]
  const locked = attemptWindow(three, policy, t0 + 3 * HOUR)
  assert.deepEqual(pick(locked), { used: 3, left: 0, locked: true, retryAt: new Date(t0 + 26 * HOUR).toISOString(), attempt: 4, passed: false })
  // one millisecond before the window opens: still locked; at it: three fresh attempts
  assert.equal(attemptWindow(three, policy, t0 + 26 * HOUR - 1).locked, true)
  assert.deepEqual(pick(attemptWindow(three, policy, t0 + 26 * HOUR)), { used: 0, left: 3, locked: false, retryAt: null, attempt: 4, passed: false })
  // the second window counts from its own first attempt
  const second = [...three, fail(27), fail(28)]
  assert.deepEqual(pick(attemptWindow(second, policy, t0 + 29 * HOUR)), { used: 2, left: 1, locked: false, retryAt: null, attempt: 6, passed: false })
  // attempts from before the rules (not counted) never lock anyone out
  const old = Array.from({ length: 12 }, (_, i) => fail(i * 0.01, { counted: undefined }))
  assert.deepEqual(pick(attemptWindow(old, policy, t0 + HOUR)), { used: 0, left: 3, locked: false, retryAt: null, attempt: 13, passed: false })
  // a pass ends it: never locked, whatever came after
  assert.equal(attemptWindow([fail(0), fail(1), fail(2, { score: 4 })], policy, t0 + 3 * HOUR).locked, false)
  assert.equal(attemptWindow([fail(0), fail(1), fail(2, { score: 4 })], policy, t0 + 3 * HOUR).passed, true)
  // a course with no cool-off: never locked
  assert.equal(attemptWindow(three, assessmentPolicy({ completion: { coolOffHours: 0 } }), t0 + 3 * HOUR).locked, false)
})
test('a pass made during a cool-off never counts (two tabs at once, or a guest’s attempts brought into a locked account)', () => {
  const policy = assessmentPolicy()
  const t0 = Date.parse('2026-12-08T12:00:00Z')
  const at = (id, h, score = 1) => ({ _id: id, state: 'submitted', counted: true, score, max: 4, submittedAt: new Date(t0 + h * HOUR) })
  // three fails lock until hour 26; a pass at hour 5 (made by another identity, claimed later) is void
  const docs = [at('a1', 0), at('a2', 1), at('a3', 2), at('g1', 5, 4)]
  const win = attemptWindow(docs, policy, t0 + 6 * HOUR)
  assert.deepEqual(pick(win), { used: 3, left: 0, locked: true, retryAt: new Date(t0 + 26 * HOUR).toISOString(), attempt: 5, passed: false })
  const within = passedWithinRules(docs, policy)
  assert.equal(within(docs[3]), false)
  // the same pass once the window opened again counts
  const later = [at('a1', 0), at('a2', 1), at('a3', 2), at('p1', 27, 4)]
  assert.equal(attemptWindow(later, policy, t0 + 28 * HOUR).passed, true)
  assert.equal(passedWithinRules(later, policy)(later[3]), true)
  // a pass from before the rules (not counted) still passes
  const legacy = [{ _id: 'old', state: 'submitted', score: 4, max: 4, submittedAt: new Date(t0) }]
  assert.equal(attemptWindow(legacy, policy, t0).passed, true)
  assert.equal(passedWithinRules(legacy, policy)(legacy[0]), true)
})
function pick(win) {
  const { used, left, locked, retryAt, attempt: n, passed } = win
  return { used, left, locked, retryAt, attempt: n, passed }
}

test('the strip says the rules, the score after a failed attempt, the attempts left and when the next opens; never a count of right pieces', () => {
  const now = Date.parse('2026-12-08T12:00:00Z')
  const clock = () => 'Dec 9, 12:00 PM'
  const view = { passed: false, used: 0, of: 3, left: 3, locked: false, retryAt: null, passMark: 80 }
  assert.equal(assessmentWords(view, { now, clock }), 'Badge check: no hints, 3 attempts, pass mark 80%.')
  assert.equal(assessmentWords({ ...view, used: 1, left: 2 }, { graded: { percent: 50, passed: false }, now, clock }), 'Not passed: 50%. You need 80%. 2 attempts left. Review the lessons, then start attempt 2.')
  assert.equal(nextAttemptWord({ used: 1 }), 'Start attempt 2')
  const cooling = { ...view, used: 3, left: 0, locked: true, retryAt: new Date(now + 23 * HOUR + 5 * 60_000).toISOString() }
  assert.equal(assessmentWords(cooling, { graded: { percent: 33, passed: false }, now, clock }), 'Not passed: 33%. You need 80%. You have used all 3 attempts. Your next attempt opens in 24 hours (Dec 9, 12:00 PM).')
  assert.equal(assessmentWords({ ...view, used: 1 }, { graded: { percent: 100, passed: true }, now, clock }), 'Passed: 100%. The badge counts this check.')
  assert.equal(untilWords(new Date(now + 40 * 60_000).toISOString(), now), 'in 40 minutes')
  // a window not heard from the server yet reads by the defaults
  assert.equal(assessmentWords({}, { now, clock }), 'Badge check: no hints, 3 attempts, pass mark 80%.')
  // a badge check's board says it was answered, and the group's score once graded: never its own score
  const where = { index: 0, count: 1, group: { index: 1, of: 3 } }
  assert.equal(checkStripWords({ ...where, attempt: { state: 'submitted', correct: null, group: { answered: 2, of: 3, complete: false } } }), 'Question 2 of 3 · Answered, 1 left')
  assert.equal(checkStripWords({ ...where, attempt: { state: 'submitted', correct: false, group: { answered: 3, of: 3, complete: true, percent: 33, passed: false } } }), 'Question 2 of 3 · Score 33% · Not passed')
  // nothing left and no score yet: no "0 left"
  assert.equal(checkStripWords({ index: 0, count: 1, group: { index: 2, of: 3 }, attempt: { state: 'submitted', correct: null, group: { answered: 3, of: 3, complete: false } } }), 'Question 3 of 3 · Answered')
  // a practice board keeps its own words
  assert.equal(checkStripWords({ index: 0, count: 1, practice: true, attempt: { state: 'submitted', score: 1, max: 4, scoreText: '1 of 4', correct: false } }), 'Practice · Score 1 of 4')
})

// ---- the server ------------------------------------------------------------------------------------------------------

test('a check group says nothing of a board before the group is graded, then only the score; no truth or explanation before a pass', async () => {
  const w = await world()
  const ann = person('ann')
  await w.svc.enroll(ann, { itemId: AI_ITEM })
  const first = await answer(w, ann, 'g1', WRONG.g1)
  for (const leak of ['score', 'max', 'percent', 'perQuestion', 'release']) assert.equal(first[leak], undefined, `no ${leak} on a badge check board`)
  assert.equal(first.correct, null)
  assert.deepEqual([first.group.answered, first.group.of, first.group.complete], [1, 2, false])
  assert.deepEqual([first.assessment.used, first.assessment.left, first.assessment.of], [0, 3, 3])
  assert.equal(first.assessment.passMark, AI.steps.find((s) => s.stepId === PATH_CHECK).passMark ?? 80, 'the check’s own pass mark')
  assert.doesNotMatch(JSON.stringify(first), /on the spot|chips? of \d/i, 'never "0 chips of 4 on the spot"')
  const graded = await answer(w, ann, 'g2', WRONG.g2)
  assert.equal(graded.correct, false)
  assert.deepEqual([graded.group.complete, graded.group.passed, graded.group.percent], [true, false, 0])
  assert.equal(graded.perQuestion, undefined)
  assert.equal(graded.release, undefined)
  assert.deepEqual([graded.assessment.used, graded.assessment.left, graded.assessment.locked], [1, 2, false])
  // the learner's course state: no answers' rightness, and the failed attempt's boards start the next attempt empty
  const state = await w.svc.state(ann, { itemId: AI_ITEM })
  assert.equal(state.components.g1, undefined)
  assert.equal(state.components.g2, undefined)
  assert.deepEqual([state.assessments[PATH_CHECK].used, state.assessments[PATH_CHECK].left, state.assessments[PATH_CHECK].attempt], [1, 2, 2])
  assert.ok(!JSON.stringify(state).includes('"alexnet":2012'))
})

test('one board moved after a failed attempt is not graded alone: the next attempt is the whole check answered again', async () => {
  const w = await world()
  const ann = person('ann')
  await w.svc.enroll(ann, { itemId: AI_ITEM })
  await attempt(w, ann, false)
  assert.equal(w.pathAttempts().length, 1)
  await again(w, ann)
  const moved = await answer(w, ann, 'g1', RIGHT.g1)
  assert.equal(moved.group.complete, false, 'attempt 2 has one of its two answers')
  assert.equal(w.pathAttempts().length, 1, 'no attempt used by one move')
  // a board answered in this attempt is shown back where the learner put it, and nothing about whether it is right
  const state = await w.svc.state(ann, { itemId: AI_ITEM })
  assert.deepEqual(state.components.g1.response, RIGHT.g1)
  assert.equal(state.components.g1.correct, null)
  assert.equal(state.components.g1.score, undefined)
  const passed = await answer(w, ann, 'g2', RIGHT.g2)
  assert.deepEqual([passed.group.passed, passed.correct, passed.assessment.passed], [true, true, true])
  assert.equal(w.pathAttempts().filter((a) => a.state === 'submitted').length, 2)
  assert.equal(passed.release.truth.t, 'parents', 'the truth comes back once passed')
})

test('three failed attempts, then a 24 hour cool-off held on the server; the next window opens on time (clock moved, never waited)', async () => {
  const w = await world()
  const ann = person('ann')
  await w.svc.enroll(ann, { itemId: AI_ITEM })
  for (let i = 1; i <= 3; i += 1) {
    const { last } = await attempt(w, ann, false)
    assert.equal(last.assessment.used, i)
    assert.equal(last.assessment.left, 3 - i)
    await again(w, ann)
    w.tick(10 * 60_000)
  }
  const third = w.pathAttempts().filter((a) => a.state === 'submitted').at(-1)
  assert.ok(w.pathAttempts().every((a) => a.counted === true), 'each attempt is counted under the rules')
  const state = await w.svc.state(ann, { itemId: AI_ITEM })
  const view = state.assessments[PATH_CHECK]
  assert.equal(view.locked, true)
  assert.equal(view.retryAt, new Date(new Date(third.submittedAt).getTime() + 24 * HOUR).toISOString())
  // any answer at the check, even its first board, is refused until then: 429 cool_off with when it opens
  const refused = await refusal(answer(w, ann, 'g1', RIGHT.g1))
  assert.equal(refused?.code, 'cool_off')
  assert.equal(refused.status, 429)
  assert.equal(refused.details.retryAt, view.retryAt)
  assert.match(refused.message, /You have used all 3 attempts at this badge check\. Your next attempt opens in 24 hours\./)
  assert.equal(w.responses.docs.find((r) => r.componentId === 'g1')?.response?.at?.alexnet, WRONG.g1.at.alexnet, 'nothing written during the cool-off')
  // an hour before: still refused; at the time: a fresh window of three
  w.tick(24 * HOUR - 10 * 60_000 - HOUR)
  assert.equal((await refusal(answer(w, ann, 'g1', RIGHT.g1)))?.code, 'cool_off')
  w.tick(HOUR)
  const reopened = await answer(w, ann, 'g1', RIGHT.g1)
  assert.deepEqual([reopened.assessment.used, reopened.assessment.left, reopened.assessment.locked], [0, 3, false])
  const passed = await answer(w, ann, 'g2', RIGHT.g2)
  assert.equal(passed.group.passed, true)
  // passed: answering again is practice, never locked and never another counted attempt
  const before = w.pathAttempts().length
  for (let i = 0; i < 4; i += 1) await attempt(w, ann, false)
  assert.equal(w.pathAttempts().length, before)
})

test('the course’s own rules: 2 attempts and a 1 hour cool-off', async () => {
  const w = await world({ completion: { attempts: 2, coolOffHours: 1 } })
  const ann = person('ann')
  await w.svc.enroll(ann, { itemId: AI_ITEM })
  await attempt(w, ann, false)
  await again(w, ann)
  const { last } = await attempt(w, ann, false)
  await again(w, ann)
  assert.deepEqual([last.assessment.of, last.assessment.locked, last.assessment.coolOffHours], [2, true, 1])
  assert.equal((await refusal(answer(w, ann, 'g1', RIGHT.g1)))?.code, 'cool_off')
  w.tick(HOUR)
  assert.equal((await answer(w, ann, 'g1', RIGHT.g1)).assessment.locked, false)
})

test('an agent’s attempts use up the person’s: no agent can practice on a badge check for them', async () => {
  const w = await world()
  await w.svc.enroll(person('ann'), { itemId: AI_ITEM })
  for (let i = 0; i < 3; i += 1) { await attempt(w, agent('ann'), false); await again(w, person('ann')) }
  assert.equal((await refusal(answer(w, person('ann'), 'g1', RIGHT.g1)))?.code, 'cool_off')
})

test('attempts from before the rules never lock a learner out', async () => {
  const w = await world()
  const ann = person('ann')
  await w.svc.enroll(ann, { itemId: AI_ITEM })
  // five old failed attempts at the path check, made before attempts were counted (no counted flag)
  for (let n = 1; n <= 5; n += 1) {
    w.attemptsCol.docs.push({ _id: 'old' + n, slateId: checkSlateId(AI_ITEM, PATH_CHECK), boardId: 'main', learner: 'user:ann', userId: 'ann', state: 'submitted', score: 0, max: 2, via: 'app', n, rev: 2, submittedAt: new Date(w.now() - HOUR) })
  }
  const out = await answer(w, ann, 'g1', WRONG.g1)
  assert.deepEqual([out.assessment.used, out.assessment.left, out.assessment.locked], [0, 3, false])
})

test('a practice board keeps unlimited tries, its score and its truth: the badge rules are for badge checks only', async () => {
  const w = await world()
  const ann = person('ann')
  await w.svc.enroll(ann, { itemId: AI_ITEM })
  for (let i = 0; i < 6; i += 1) {
    const out = await answer(w, ann, 'p1', WRONG.g1)
    assert.equal(out.assessment, undefined)
    assert.equal(out.correct, false)
    assert.ok(Number.isFinite(out.score))
  }
  assert.equal(isAssessment({ role: 'era-check' }), true)
  assert.equal(isAssessment({ role: 'check' }), false)
  assert.equal(isAssessment({ role: null }), false)
})

// ---- practice hints and Review ------------------------------------------------------------------------------------------

test('practice hints grow with each wrong try: a nudge (the author’s, else one for how it is answered), the stop that taught it, then rings', () => {
  const teaching = { stopId: 'm-alexnet', title: 'AlexNet wins ImageNet' }
  assert.equal(practiceHint({ wrongs: 0 }), null)
  const one = practiceHint({ wrongs: 1, hint: 'Deep learning took off before games did.', shape: 'values', teaching })
  assert.deepEqual(one, { level: 1, text: 'Hint: Deep learning took off before games did.', review: 'm-alexnet', showRight: false })
  assert.equal(practiceHint({ wrongs: 1, shape: hintShape({ shape: 'values' }) }).text, `Hint: ${DEFAULT_NUDGES.values}`)
  assert.equal(practiceHint({ wrongs: 1, shape: hintShape({ shape: 'placements', type: 'multi' }) }).text, `Hint: ${DEFAULT_NUDGES.multi}`)
  assert.equal(practiceHint({ wrongs: 2, shape: 'values', teaching }).text, 'Hint: review “AlexNet wins ImageNet”: it covers this.')
  const three = practiceHint({ wrongs: 5, teaching })
  assert.deepEqual([three.level, three.showRight, three.review], [3, true, 'm-alexnet'])
  // one answer to choose: nothing is ringed green while it is wrong, so the hint never says so; several say "Right" on them
  for (const shape of ['single', 'truefalse']) assert.equal(practiceHint({ wrongs: 3, shape, teaching }).text, 'Hint: review “AlexNet wins ImageNet”: it covers this.')
  assert.equal(practiceHint({ wrongs: 3, shape: 'multi', teaching }).text, 'Hint: the answers marked “Right” are right. Change the others.')
  // no hint ever names an answer: every default nudge is advice, never a value
  for (const text of Object.values(DEFAULT_NUDGES)) assert.doesNotMatch(text, /\d{3,}/)
})

test('the stop that taught it: the exhibit whose source the question cites, else the nearest lesson of its era', () => {
  const steps = [
    { id: 'c1', kind: 'chapter', era: 'e1', headline: 'The deep learning era' },
    { id: 'x1', kind: 'exhibit', era: 'e1', title: 'AlexNet', artifacts: [{ url: 'https://papers.example/alexnet' }] },
    { id: 'x2', kind: 'exhibit', era: 'e1', title: 'GANs', artifacts: [{ url: 'https://papers.example/gans' }] },
    { id: 'q1', kind: 'check', era: 'e1', cites: ['https://papers.example/alexnet'] },
    { id: 'q2', kind: 'timeline', era: 'e1' },
    { id: 'x3', kind: 'exhibit', era: 'e2', title: 'Transformers' },
    { id: 'q3', kind: 'check', era: 'e2' },
  ]
  assert.deepEqual(teachingStep(steps, 'q1'), { stepId: 'x1', title: 'AlexNet' })
  assert.deepEqual(teachingStep(steps, 'q2'), { stepId: 'x2', title: 'GANs' })
  assert.deepEqual(teachingStep(steps, 'q3'), { stepId: 'x3', title: 'Transformers' })
  assert.equal(teachingStep(steps, 'c1'), null)
  // the AI course's one-question check cites nothing: the lesson that shares its words is the one that taught it
  // ("Which 2017 paper proposed the Transformer?" → The transformer, never the nearer GPT-1 and BERT)
  assert.equal(teachingStep(AI.script.steps, 'q-check-transformer')?.stepId, 'x-transformer')
})

test('a badge check’s chips wait in a new order each attempt; the same order on every redraw; nothing else changes', () => {
  const board = { quiz: { tray: 'tray' }, lanes: [{ id: 'tray' }, { id: 'a' }], cards: ['c1', 'c2', 'c3', 'c4', 'c5'].map((id) => ({ id, laneId: 'tray' })).concat([{ id: 'placed', laneId: 'a' }]) }
  const one = shuffledForAttempt(board, 'g1:1')
  assert.deepEqual(one, shuffledForAttempt(board, 'g1:1'), 'the same on every redraw')
  assert.deepEqual(one.cards.map((c) => c.id).sort(), board.cards.map((c) => c.id).sort(), 'the same chips')
  assert.equal(one.cards.at(-1).id, 'placed', 'a placed chip stays put')
  const orders = new Set(['g1:1', 'g1:2', 'g1:3', 'g1:4'].map((seed) => shuffledForAttempt(board, seed).cards.map((c) => c.id).join()))
  assert.ok(orders.size > 1, 'attempts see different orders')
  const axis = { kind: 'axis', cards: [{ id: 'm', laneId: 'line' }] }
  assert.equal(shuffledForAttempt(axis, 'x'), axis)
})

test('wiring: the strip shows the hint with Review, the badge check words and Start attempt; the player flies to the lesson and back', () => {
  const bar = app('imports/ui/components/learn/CheckBar.jsx')
  assert.match(bar, /data-check-hint=\{tip\.level\}/)
  assert.match(bar, /data-check-review="" onClick=\{check\.review\}>Review<\/Button>/)
  assert.match(bar, /assessmentWords\(assessment, \{ graded: verdict \}\)/)
  assert.match(bar, /data-check-next-attempt="" onClick=\{check\.nextAttempt\}>\{nextAttemptWord\(assessment\)\}/)
  const hook = app('imports/ui/components/learn/useComponentTaking.js')
  assert.match(hook, /if \(fromRef\.current\?\.assessment\) return\n\s*triesRef\.current \+= 1/)
  assert.match(hook, /shuffledForAttempt\(workshop/)
  assert.match(hook, /practiceHint\(\{ wrongs: tries/)
  const player = app('imports/ui/components/learn/CourseSlatePlayer.jsx')
  assert.match(player, /const badgeCheck = Boolean\(spec && isAssessment\(spec\) && !recalling\)/)
  assert.match(player, /if \(courseRef\.current\.go\(i\)\) setReviewFrom\(from\)/)
  assert.match(player, />Back to the question<\/Button>/)
  assert.match(player, /if \(result\.assessment\?\.pathStepId\) setAssessments/)
})

// ---- the course format and the quality gate -------------------------------------------------------------------------

test('a hint is a short nudge on a practice question; a badge check (eraCheck) gives none; the gate warns on practice without one', () => {
  const script = structuredClone(AI.script || null)
  if (!script) return
  const check = script.steps.find((s) => s.kind === 'check')
  const era = script.steps.find((s) => s.kind === 'eraCheck')
  check.hint = 'Think about which came first.'
  assert.ok(!validateScript(script).problems.some((p) => p.code === 'hint'))
  check.hint = 'x'.repeat(161)
  assert.ok(validateScript(script).problems.some((p) => p.code === 'hint' && /160 characters/.test(p.message)))
  delete check.hint
  era.hint = 'A nudge'
  assert.ok(validateScript(script).problems.some((p) => p.code === 'hint' && /badge check \(eraCheck\) gives no hints/.test(p.message)))
  delete era.hint
  const quality = courseQuality({ script, minutes: 30, library: true })
  const item = quality.items.find((i) => i.id === 'practice-hints')
  assert.equal(item.severity, 'warn')
  assert.equal(item.pass, false)
  assert.match(item.detail, /No hint:/)
})

// ---- the credential -----------------------------------------------------------------------------------------------------

test('the credential states the rules, each check’s result is Completed, and the evidence names the attempt that passed and its date', async () => {
  const issued = []
  const t0 = Date.parse('2026-12-08T12:00:00Z')
  const user = { _id: 'ann', emails: [{ address: 'ann@example.com', verified: true }], profile: { name: 'Ann Lee' }, isAnonymous: false }
  const attempts = {
    mine: async () => [
      { _id: 'a1', n: 1, state: 'submitted', counted: true, via: 'app', score: 1, max: 4, submittedAt: new Date(t0) },
      { _id: 'a2', n: 2, state: 'submitted', counted: true, via: 'app', score: 4, max: 4, submittedAt: new Date(t0 + HOUR) },
    ],
  }
  const certificates = createCertificates({
    store: createCertificateStore({ collection: libraryCollection() }), users: { findOne: async () => user }, attempts, libraryCourse: async () => true,
    now: () => t0 + 2 * HOUR, origin: () => 'https://app.test',
    credentials: { ready: () => true, findByRef: async () => [], issueCredential: async (input) => { issued.push(input); return { id: 'vc1', url: 'https://app.test/credentials/vc1' } } },
  })
  const course = {
    title: 'AI 2010-2026', version: 3, completion: { allRequired: true, passMark: 80 },
    badge: { name: 'AI 2010-2026', criteria: 'Walk every era and pass its check.' },
    path: [{ stepId: 'era1', kind: 'check', title: 'Era 1 check', slateId: 'lib.era1', required: true }],
  }
  const out = await certificates.certify({ drive: { _id: 'lib:builtin-course-ai', name: 'AI', libraryCourse: { itemId: 'builtin-course-ai' } }, course, learner: { userId: 'ann' }, steps: { era1: { bestApp: { score: 4, max: 4 } } } })
  assert.ok(out.certificate, JSON.stringify(out))
  const [input] = issued
  const narrative = input.achievement.criteria.narrative
  assert.match(narrative, /^Walk every era and pass its check\. /)
  assert.match(narrative, /passed at 80% or more, graded on the server/)
  assert.match(narrative, /no hints/)
  assert.match(narrative, /At most 3 attempts, then a 24-hour wait before the next attempts\./)
  assert.match(narrative, /Taken by the holder, never by an agent\./)
  assert.deepEqual(input.results, [{ resultDescription: `urn:slatebox:course:lib:builtin-course-ai:check:era1`, value: '100', status: 'Completed' }])
  assert.equal(input.achievement.resultDescription[0].requiredValue, '80')
  assert.match(input.evidence[0].narrative, /Era 1 check 100% \(attempt 2, passed 2026-12-08\)/)
  // a project course's checks (ordinary slates, not held to the rules) never claim them
  const plain = credentialInput({ _id: 'r1', seq: 1, entryHash: 'e', chain: 'c', issuer: 'Walkers', issuedBy: { kind: 'team' }, orgId: 'o1', badge: { criteria: 'Pass it.' }, checks: [{ stepId: 's', title: 'Check', percent: 90, passMark: 80, attempt: 4 }], course: { projectId: 'p1', title: 'Security', version: 1 }, issuedAt: '2026-12-05T00:00:00.000Z' }, user, { verifyUrl: 'https://app.test/verify/r1' })
  assert.equal(plain.achievement.criteria.narrative, 'Pass it.')
  assert.equal(assessmentNarrative({ criteria: '', checks: [] }), 'Finished every required step of the course and passed its knowledge checks.')
})

test('no certificate rests on a pass made during a cool-off', async () => {
  const t0 = Date.parse('2026-12-08T12:00:00Z')
  const user = { _id: 'ann', emails: [{ address: 'ann@example.com', verified: true }], profile: { name: 'Ann Lee' }, isAnonymous: false }
  const fail = (id, h) => ({ _id: id, n: 1, state: 'submitted', counted: true, via: 'app', score: 1, max: 4, submittedAt: new Date(t0 + h * HOUR) })
  const attempts = { mine: async () => [fail('a1', 0), fail('a2', 1), fail('a3', 2), { _id: 'g1', n: 1, state: 'submitted', counted: true, via: 'app', score: 4, max: 4, submittedAt: new Date(t0 + 5 * HOUR) }] }
  const certificates = createCertificates({
    store: createCertificateStore({ collection: libraryCollection() }), users: { findOne: async () => user }, attempts, libraryCourse: async () => true,
    now: () => t0 + 6 * HOUR, origin: () => 'https://app.test',
  })
  const course = { title: 'AI', version: 3, completion: { allRequired: true, passMark: 80 }, path: [{ stepId: 'era1', kind: 'check', title: 'Era 1 check', slateId: 'lib.era1', required: true }] }
  const out = await certificates.certify({ drive: { _id: 'lib:builtin-course-ai', name: 'AI', libraryCourse: { itemId: 'builtin-course-ai' } }, course, learner: { userId: 'ann' }, steps: { era1: { bestApp: { score: 4, max: 4 } } } })
  assert.equal(out.certificate, undefined)
  assert.equal(out.refused, 'not_passed')
})

// ---- the guest ask ----------------------------------------------------------------------------------------------------

test('a visitor or a guest starts with no ask and is asked at the first badge check; a member never; continuing as a guest is remembered', () => {
  // owner 2026-12-10: the ask moved from the start to just before the first badge check (learn-course-ask-at-first-check)
  assert.equal(startAsk({ account: 'none' }), 'play')
  assert.equal(startAsk({ account: 'guest' }), 'play')
  assert.equal(startAsk({ account: 'member' }), 'play')
  assert.equal(startAsk({ account: 'loading' }), 'wait', 'nothing decided on a guess')
  const check = { id: 'ec-check~q1', kind: 'eraCheck' }
  assert.equal(checkAsk({ account: 'none', stop: check }), 'ask')
  assert.equal(checkAsk({ account: 'guest', stop: check }), 'ask')
  assert.equal(checkAsk({ account: 'guest', stop: { id: 'x-lesson', kind: 'exhibit' } }), 'play')
  assert.equal(checkAsk({ account: 'guest', chose: true, stop: check }), 'play')
  assert.equal(checkAsk({ account: 'member', stop: check }), 'play')
  assert.equal(GUEST_ASK_WORDS.title, 'Save your progress and earn the badge')
  assert.deepEqual([GUEST_ASK_WORDS.signIn, GUEST_ASK_WORDS.create, GUEST_ASK_WORDS.continue], ['Sign in', 'Create account', 'Continue as guest'])
  assert.equal(guestChoiceKey('eu-ai-act'), 'slatebox.courseGuest.eu-ai-act')
  // sign in and create account come back into the course at the stop asked for
  assert.equal(courseSignInPath('eu-ai-act', 'ec-check~q2'), '/login?course=eu-ai-act&step=ec-check~q2')
  assert.equal(courseSignInPath('bad slug'), '/login')
  assert.equal(loginDestination(new URLSearchParams('course=eu-ai-act&step=x1')), '/library/eu-ai-act/play?step=x1')
  assert.equal(courseSignupPath('eu-ai-act'), '/signup?course=eu-ai-act')
  // a guest who finished is asked to sign in to claim: their attempts come with them
  assert.equal(endCard({ guest: true, progress: { complete: true } }).state, 'account')
  const page = app('imports/ui/pages/CoursePlayer.jsx')
  assert.match(page, /if \(decision !== 'play'\) return undefined/)
  assert.doesNotMatch(page, /<GuestStartAsk /, 'never asked before the course starts')
  assert.match(app('imports/ui/components/learn/CourseSlatePlayer.jsx'), /<GuestStartAsk /)
  assert.match(app('imports/ui/components/learn/GuestStartAsk.jsx'), /data-course-guest-continue=""[^>]*>\{GUEST_ASK_WORDS\.continue\}/)
})

test('a guest’s attempts come with them when they sign up, and count toward the window', async () => {
  const w = await world()
  const guest = { kind: 'guest', userId: 'g1' }
  await w.svc.enroll(guest, { itemId: AI_ITEM })
  await attempt(w, guest, false)
  await again(w, guest)
  await attempt(w, guest, false)
  const store = createLearnAttempts({ collection: w.attemptsCol, now: w.now })
  await store.claimGuest('g1', 'ann')
  await w.svc.claimGuest('g1', 'ann')
  await again(w, person('ann'))
  const { last } = await attempt(w, person('ann'), false)
  assert.deepEqual([last.assessment.used, last.assessment.locked], [3, true])
})
