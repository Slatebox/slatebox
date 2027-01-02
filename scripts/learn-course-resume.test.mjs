// A7, stop and resume a course slate (a course IS a slate), as a guest or a member:
//   - learn.courseStep keeps the stop (a tour stop or a script step) and, when the learner left while exploring, the
//     camera ({ slateKey, viewbox }) on the server, for guests and members alike; close and reopen returns to the same
//     slate, stop and camera, and a second device reads the same place;
//   - a saved stop gone from the version played falls back to the nearest earlier stop;
//   - a guest who signs in keeps their enrollment, answers and place: every merge rule has a case here (the furthest
//     place by deck index with its camera, each component's latest answer except a graded right answer is never
//     replaced by a wrong one, the certificate if either earned it, the guest's rows deleted); a guest who signs up in
//     place (the same id) keeps everything;
//   - "Continue where you left off" names the era and the stop, on the course page, in Library and on My courses; My
//     slates shows none, the menu's "My courses (2)" counts the courses in flight (owner, 2026-12-07).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { gradeQuiz, readPlacements } from 'slateboxjs/workshops/model'
import { AI_2010_2026_CLASSIC } from './fixtures/classic-courses/index.mjs'
import { compileCourse } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { seedCoursePack } from '../web/app/server/learn/course-pack.mjs'
import { createLearnProgress } from '../web/app/server/learn/progress.mjs'
import { createLearnAttempts } from '../web/app/server/learn/attempts.mjs'
import { courseKey, createEnrollments } from '../web/app/server/learn/enrollments.mjs'
import { componentsOf, packCompiled } from '../web/app/server/learn/component-answers.mjs'
import { createCompiledFallback } from '../web/app/server/learn/course-compiled.mjs'
import enrollActions from '../web/app/server/actions/learn-enroll.mjs'
import {
  cleanCam, continuePlace, mergeAward, mergeEnrollment, mergePlace, nearestStop, pickAnswer, stepOfStop, stopOrder,
} from '../web/app/imports/api/common/learn/course-resume.mjs'
import { continueEntries, continueLabel } from '../web/app/imports/api/common/learn/course-continue.mjs'
import { inFlight, inFlightCount, inFlightNav } from '../web/app/imports/api/common/learn/in-flight.mjs'
import { libraryCollection, matches } from './library-test-stores.mjs'

// The server mechanics here are proven over every classic kind on the courses as they were before round 2 (frozen
// fixtures); the live round 2 courses play end to end in learn-course-slate-play.test.mjs and learn-round2-answers.
const AI = AI_2010_2026_CLASSIC
const ITEM = 'builtin-course-ai-2010-2026'
const COMPILED = compileCourse(AI.script, { path: AI.steps })
const TOUR = COMPILED.tour
const ORDER = TOUR.steps.map((s) => s.id)
const SLATE = TOUR.steps[0].slate
const at = (id) => ORDER.indexOf(id)
const COMPONENTS = componentsOf(packCompiled(COMPILED).content, packCompiled(COMPILED).secrets)
const read = (rel) => readFileSync(new URL('../web/app/' + rel, import.meta.url), 'utf8')
const person = (userId) => ({ kind: 'person', userId })
const guestOf = (userId) => ({ kind: 'guest', userId })
const VIEW = { x: 1520.25, y: 410, width: 640, height: 400 }

function store(rows = []) {
  const c = libraryCollection(rows)
  c.deleteMany = async (selector) => {
    const before = c.docs.length
    for (let i = c.docs.length - 1; i >= 0; i -= 1) if (matches(c.docs[i], selector)) c.docs.splice(i, 1)
    return { deletedCount: before - c.docs.length }
  }
  return c
}

async function world({ certificates: given = null } = {}) {
  let clock = Date.parse('2026-12-03T12:00:00Z')
  const now = () => clock
  const items = store(); const versions = store(); const events = store(); const secrets = store()
  let n = 0
  await seedCoursePack({ items, versions, events, secrets, newId: () => 'e' + (n += 1), now, courses: [AI] })
  const progressCol = store(); const attemptsCol = store(); const enrollments = store(); const responses = store()
  const progress = createLearnProgress({ collection: progressCol, now })
  const attempts = createLearnAttempts({ collection: attemptsCol, now })
  const certified = []
  const certificates = {
    async certify({ learner }) {
      certified.push(learner.key)
      return { certificate: { certificateId: 'cert-' + learner.key, verifyUrl: 'https://app.test/verify/x', issuedAt: new Date(clock).toISOString() }, issued: true }
    },
  }
  const svc = createEnrollments({
    enrollments, responses, items, versions, secrets, progress, attempts, certificates: given || certificates, grade: { read: readPlacements, quiz: gradeQuiz }, now,
    isReviewer: async () => false, appOrigin: () => 'https://app.test', compiledFallback: createCompiledFallback({ courses: [AI] }),
  })
  // what server/learn/meteor.js learn.claimGuest runs, in its order
  const claim = async (guestId, userId) => {
    const moved = (await attempts.claimGuest(guestId, userId)) + (await progress.claimGuest(guestId, userId))
    const enrolled = await svc.claimGuest(guestId, userId)
    if (moved || enrolled) await svc.awardClaimed(userId)
    return enrolled
  }
  return { svc, items, versions, enrollments, responses, progress, progressCol, attemptsCol, certified, claim, tick: (ms) => { clock += ms } }
}

const byKind = (kind) => [...COMPONENTS.values()].filter((c) => c.kind === kind)
const chipIn = (component, laneId) => ({ placements: [{ cardId: component.model.quiz.questions[0].cards[0], laneId, index: 0 }] })
function rightPlacements(workshop, keys) {
  const out = []
  const rule = workshop.behaviour.rules.find((r) => r.kind === 'answer')
  for (const q of workshop.quiz.questions) {
    const key = keys[rule.questions.find((x) => x.qid === q.qid).keyRef]
    if (key.lane) out.push({ cardId: q.cards[0], laneId: key.lane, index: 0 })
    else if (key.lanes && Array.isArray(key.lanes)) key.lanes.forEach((laneId) => out.push({ cardId: q.cards[q.lanes.indexOf(laneId)], laneId, index: 0 }))
    else if (key.order) key.order.forEach((cardId, j) => out.push({ cardId, laneId: q.lanes[j], index: 0 }))
    else Object.entries(key.pairs || key.lanes).forEach(([cardId, laneId]) => out.push({ cardId, laneId, index: 0 }))
  }
  return out
}
/** A one-question graded component answered right, or wrong. */
function choice(component, right) {
  const q = component.model.quiz.questions[0]
  const good = rightPlacements(component.model, component.keys)[0]
  const laneId = right ? good.laneId : q.lanes.find((l) => l !== good.laneId)
  return { placements: [{ cardId: good.cardId, laneId, index: 0 }] }
}

// ---- the pure rules ------------------------------------------------------------------------------------------------

test('a camera is only ever a box on a slate: anything else is refused', () => {
  assert.deepEqual(cleanCam({ slateKey: 'ai', viewbox: VIEW }), { slateKey: 'ai', viewbox: VIEW })
  assert.deepEqual(cleanCam({ viewbox: { x: 1.234, y: 2, width: 3, height: 4 } }), { slateKey: null, viewbox: { x: 1.23, y: 2, width: 3, height: 4 } })
  for (const bad of [null, 'x', [], {}, { viewbox: null }, { viewbox: { x: 0, y: 0, width: 0, height: 1 } }, { viewbox: { x: '1', y: 0, width: 1, height: 1 } },
    { viewbox: { x: Infinity, y: 0, width: 1, height: 1 } }, { viewbox: { x: 1e9, y: 0, width: 1, height: 1 } }, { slateKey: '../x', viewbox: VIEW }]) {
    assert.equal(cleanCam(bad), null, JSON.stringify(bad))
  }
  assert.equal(JSON.stringify(cleanCam({ viewbox: { ...VIEW, extra: 'no' }, other: 1 })).includes('extra'), false, 'nothing but the box is kept')
})

test('the nearest earlier stop: the same stop, else the stop before it that is still there, else its step', () => {
  const from = ['~overview', 'a', 'b~frame', 'b', 'c', 'd']
  assert.equal(nearestStop(['~overview', 'a', 'b', 'c'], 'c', { from }), 'c')
  assert.equal(nearestStop(['~overview', 'a', 'b', 'd'], 'c', { from }), 'b', 'c is gone: b came before it')
  assert.equal(nearestStop(['~overview', 'a', 'd'], 'c', { from }), 'a')
  assert.equal(nearestStop(['x', 'b'], 'b~frame'), 'b', 'a compiler stop falls back to its own step')
  assert.equal(nearestStop(['x', 'y'], 'gone', { atStep: 'y' }), 'y', 'the step it was saved with')
  assert.equal(nearestStop(['x', 'y'], 'gone'), null, 'nothing left: the start')
  assert.equal(nearestStop(['x'], null), null)
})

test('the step a stop stands for: itself, else the script step before it on the tour, else none (the overview)', () => {
  const scriptIds = new Set(AI.script.steps.map((s) => s.id))
  assert.equal(stepOfStop(ORDER, scriptIds, 'x-alexnet'), 'x-alexnet')
  assert.equal(stepOfStop(ORDER, scriptIds, 'ch-era-1~frame'), ORDER[at('ch-era-1~frame') - 1])
  assert.equal(stepOfStop(ORDER, scriptIds, '~overview'), null)
  assert.deepEqual(stopOrder({ tour: TOUR }), ORDER)
  assert.deepEqual(stopOrder({ script: AI.script }), AI.script.steps.map((s) => s.id), 'a course played as its script')
})

test('merge, place: the furthest stop by deck index wins with its camera; a tie keeps the most recent; a newer version is kept', () => {
  const orderOf = (v) => (v === 2 ? ORDER.filter((id) => id !== 'x-gans') : ORDER)
  const t = (s) => new Date(Date.parse('2026-12-03T12:00:00Z') + s * 1000)
  const account = { version: 1, at: 'x-deepmind', atStep: 'x-deepmind', cam: null, updatedAt: t(5) }
  const guest = { version: 1, at: 'x-alexnet', atStep: 'x-alexnet', cam: { slateKey: SLATE, viewbox: VIEW }, updatedAt: t(1) }
  assert.deepEqual(mergePlace(account, guest, orderOf), { version: 1, at: 'x-alexnet', atStep: 'x-alexnet', cam: guest.cam }, 'the guest went further')
  assert.deepEqual(mergePlace({ ...account, at: 'x-openai', atStep: 'x-openai', cam: { slateKey: SLATE, viewbox: { ...VIEW, x: 0 } } }, guest, orderOf),
    { version: 1, at: 'x-openai', atStep: 'x-openai', cam: { slateKey: SLATE, viewbox: { ...VIEW, x: 0 } } }, 'the account went further: its own camera stays')
  assert.equal(mergePlace({ ...account, at: 'x-alexnet', cam: null, updatedAt: t(0) }, guest, orderOf).cam, guest.cam, 'same stop: the most recent place (and camera)')
  assert.equal(mergePlace({ ...account, at: 'x-alexnet', cam: null, updatedAt: t(9) }, guest, orderOf).cam, null)
  // versions differ: the newer is kept; a stop gone from it is found by its nearest earlier stop
  const moved = mergePlace({ ...account, version: 2, at: 'x-watson', atStep: 'x-watson' }, { ...guest, at: 'x-gans', atStep: 'x-gans' }, orderOf)
  assert.equal(moved.version, 2)
  assert.equal(moved.at, ORDER[at('x-gans') - 1], 'the guest\'s x-gans is gone in v2: the stop before it')
  assert.equal(moved.cam, null, 'a fallback stop frames itself')
  assert.deepEqual(mergePlace({ version: 1, at: null }, { version: 1, at: null }, orderOf), { version: 1, at: null, atStep: null, cam: null })
})

test('merge, enrollment: every stop seen, time on each step added up, the earliest start, the clock stopped', () => {
  const out = mergeEnrollment(
    { version: 1, at: 'ch-open', seen: ['~overview', 'ch-open'], times: { 'ch-open': 1000 }, startedAt: new Date('2026-12-02'), migratedFrom: ['p1'], open: { stepId: 'ch-open' } },
    { version: 1, at: 'x-deepmind', seen: ['ch-open', 'x-deepmind'], times: { 'ch-open': 500, 'x-deepmind': 2000 }, startedAt: new Date('2026-12-01'), migratedFrom: ['p1', 'p2'] },
    () => ORDER)
  assert.equal(out.at, 'x-deepmind')
  assert.deepEqual(out.seen, ['~overview', 'ch-open', 'x-deepmind'])
  assert.deepEqual(out.times, { 'ch-open': 1500, 'x-deepmind': 2000 })
  assert.deepEqual(out.startedAt, new Date('2026-12-01'))
  assert.deepEqual(out.migratedFrom, ['p1', 'p2'])
  assert.equal(out.open, null)
})

test('merge, answers: the latest wins, except a graded right answer is never replaced by a wrong one', () => {
  const t = (s) => new Date(Date.parse('2026-12-03T12:00:00Z') + s * 1000)
  const row = (o) => ({ firstAt: o.answeredAt, firstAnswer: o.answer, firstCorrect: o.correct, changes: 0, ...o })
  const later = (a, b) => pickAnswer(row(a), row(b))
  assert.equal(later({ answer: 1, correct: null, answeredAt: t(1) }, { answer: 2, correct: null, answeredAt: t(2) }).answer, 2, 'ungraded: the guest\'s is newer')
  assert.equal(later({ answer: 1, correct: null, answeredAt: t(3) }, { answer: 2, correct: null, answeredAt: t(2) }).answer, 1, 'ungraded: the account\'s is newer')
  assert.equal(later({ answer: 1, correct: true, answeredAt: t(1) }, { answer: 2, correct: false, answeredAt: t(9) }).answer, 1, 'a right answer stays over a newer wrong one')
  assert.equal(later({ answer: 1, correct: false, answeredAt: t(9) }, { answer: 2, correct: true, answeredAt: t(1) }).answer, 2, 'the guest\'s right answer stays over the account\'s newer wrong one')
  assert.equal(later({ answer: 1, correct: false, answeredAt: t(1) }, { answer: 2, correct: false, answeredAt: t(2) }).answer, 2, 'both wrong: the newer')
  assert.equal(later({ answer: 1, correct: true, answeredAt: t(1) }, { answer: 2, correct: true, answeredAt: t(2) }).answer, 2, 'both right: the newer')
  const both = later({ answer: 1, correct: null, answeredAt: t(5), changes: 2 }, { answer: 2, correct: null, answeredAt: t(1), changes: 1 })
  assert.equal(both.firstAnswer, 2, 'the first answer is the earlier row\'s')
  assert.deepEqual(both.firstAt, t(1))
  assert.equal(both.changes, 4, 'the changes add up, and the merge is one more')
  assert.equal(pickAnswer(null, row({ answer: 3, answeredAt: t(1) })).answer, 3)
  assert.equal(pickAnswer(row({ answer: 4, answeredAt: t(1) }), null).answer, 4)
})

test('merge, certificate: kept if either earned it; the first completion stands', () => {
  assert.deepEqual(mergeAward({ credentialId: 'a' }, { credentialId: null }), { credentialId: 'a', completedAt: null })
  assert.deepEqual(mergeAward({ credentialId: null }, { credentialId: 'g', completedAt: new Date('2026-12-01') }), { credentialId: 'g', completedAt: new Date('2026-12-01') })
  assert.deepEqual(mergeAward({ completedAt: new Date('2026-12-02') }, { completedAt: new Date('2026-12-01') }).completedAt, new Date('2026-12-01'))
})

test('Continue names the era and the stop: a compiler stop by its era, the overview by name, a gone stop by the one before', () => {
  const eras = AI.script.eras
  assert.deepEqual(continuePlace({ tour: TOUR, eras, at: 'x-alexnet' }).era.title, 'Deep learning takes off')
  assert.match(continuePlace({ tour: TOUR, eras, at: 'x-alexnet' }).text, /^Deep learning takes off · /)
  assert.equal(continuePlace({ tour: TOUR, eras, at: 'ch-era-2~frame' }).text, 'Transformers and scale · The era opens')
  assert.equal(continuePlace({ tour: TOUR, eras, at: '~overview' }).text, 'The overview')
  assert.equal(continuePlace({ tour: TOUR, eras, at: 'ch-era-1~frame-gone' }).stopId, 'ch-era-1', 'a stop gone: its own step')
  assert.equal(continuePlace({ tour: TOUR, eras, at: null }), null)
  const p = continuePlace({ tour: TOUR, eras, at: 'x-alexnet' })
  assert.deepEqual([p.index, p.of], [at('x-alexnet'), ORDER.length])
  assert.equal(continuePlace({ script: AI.script, eras, at: 'x-alexnet' }).stopId, 'x-alexnet', 'a course played as its script')
})

// ---- on the server: stop, resume, second device --------------------------------------------------------------------

test('close and reopen returns to the same slate, stop and camera (member and guest alike); a move frames the stop again', async () => {
  const w = await world()
  for (const who of [person('ann'), guestOf('g-ann')]) {
    await w.svc.enroll(who, { itemId: ITEM })
    await w.svc.step(who, { itemId: ITEM, stepId: 'x-alexnet', stopId: 'x-alexnet' })
    w.tick(5_000)
    // an explore pause, then Close while still exploring
    await w.svc.step(who, { itemId: ITEM, stepId: 'x-alexnet', stopId: 'x-alexnet', cam: { slateKey: SLATE, viewbox: VIEW } })
    const left = await w.svc.step(who, { itemId: ITEM, stepId: 'x-alexnet', stopId: 'x-alexnet', cam: { slateKey: SLATE, viewbox: VIEW }, event: 'leave' })
    assert.equal(left.stopId, 'x-alexnet')
    assert.deepEqual(left.cam, { slateKey: SLATE, viewbox: VIEW })
    const back = await w.svc.state(who, { itemId: ITEM })
    assert.equal(back.enrollment.at, 'x-alexnet', who.kind)
    assert.equal(back.enrollment.atStep, 'x-alexnet')
    assert.deepEqual(back.enrollment.cam, { slateKey: SLATE, viewbox: VIEW })
    assert.equal(back.enrollment.place.era.title, 'Deep learning takes off')
    // the next stop frames itself: no camera
    await w.svc.step(who, { itemId: ITEM, stepId: 'x-gans', stopId: 'x-gans' })
    assert.equal((await w.svc.state(who, { itemId: ITEM })).enrollment.cam, null)
  }
  const doc = w.enrollments.docs.find((d) => d.guestId === 'g-ann')
  assert.equal(doc.learner, 'guest:g-ann', 'a guest\'s place is on the server too')
  assert.equal(doc.times['x-alexnet'], 5_000, 'an explore pause on the same stop keeps timing it')
})

test('a compiler stop is kept as itself (an era frame resumes on the frame, not one stop early); the overview is timed as no step', async () => {
  const w = await world()
  const ann = person('ann')
  await w.svc.enroll(ann, { itemId: ITEM })
  await w.svc.step(ann, { itemId: ITEM, stepId: 'ch-open', stopId: 'ch-open' })
  w.tick(4_000)
  const before = ORDER[at('ch-era-1~frame') - 1]
  await w.svc.step(ann, { itemId: ITEM, stepId: before, stopId: 'ch-era-1~frame' })
  let s = await w.svc.state(ann, { itemId: ITEM })
  assert.equal(s.enrollment.at, 'ch-era-1~frame')
  assert.equal(s.enrollment.atStep, before)
  assert.ok(s.enrollment.seen.includes('ch-era-1~frame'), 'the frame counts as reached on the bar')
  // the overview: its own stop id is the step sent; it times nothing and stops the clock on the step left open
  w.tick(3_000)
  await w.svc.step(ann, { itemId: ITEM, stepId: '~overview', stopId: '~overview', event: 'leave' })
  s = await w.svc.state(ann, { itemId: ITEM })
  assert.equal(s.enrollment.at, '~overview')
  assert.equal(s.enrollment.atStep, null)
  const doc = w.enrollments.docs[0]
  assert.equal(doc.open, null)
  assert.equal(doc.times[before], 3_000)
  await w.svc.step(ann, { itemId: ITEM, stepId: '~overview' })
  assert.equal(w.enrollments.docs[0].open, null, 'opening the overview opens no step')
})

test('the same place shows on a second device: the server is the only place it is kept', async () => {
  const w = await world()
  // two devices of one member: two sessions, nothing shared but the account
  const laptop = person('bea')
  const phone = { kind: 'person', userId: 'bea', via: 'phone' }
  await w.svc.enroll(laptop, { itemId: ITEM })
  await w.svc.step(laptop, { itemId: ITEM, stepId: 'x-watson', stopId: 'x-watson', cam: { slateKey: SLATE, viewbox: VIEW }, event: 'leave' })
  const there = await w.svc.enroll(phone, { itemId: ITEM })
  assert.equal(there.enrollment.at, 'x-watson')
  assert.deepEqual(there.enrollment.cam, { slateKey: SLATE, viewbox: VIEW })
  // and back: the phone moves on, the laptop picks it up
  await w.svc.step(phone, { itemId: ITEM, stepId: 'x-alexnet', stopId: 'x-alexnet' })
  const laptopAgain = await w.svc.state(laptop, { itemId: ITEM })
  assert.equal(laptopAgain.enrollment.at, 'x-alexnet')
  assert.equal(laptopAgain.enrollment.cam, null)
  const mine = await w.svc.mine(phone)
  assert.equal(mine.courses[0].at, 'x-alexnet')
  assert.equal(mine.courses[0].place.stopId, 'x-alexnet')
})

test('learn.courseStep refuses a stop or camera that is not in the course', async () => {
  const w = await world()
  const ann = person('ann')
  await w.svc.enroll(ann, { itemId: ITEM })
  await assert.rejects(w.svc.step(ann, { itemId: ITEM, stepId: 'x-alexnet', stopId: 'not-a-stop' }), { code: 'not_found' })
  await assert.rejects(w.svc.step(ann, { itemId: ITEM, stepId: 'nope~frame' }), { code: 'not_found' })
  await assert.rejects(w.svc.step(ann, { itemId: ITEM, stepId: 'x-alexnet', cam: { viewbox: { x: 0, y: 0, width: -5, height: 1 } } }), { code: 'invalid_request' })
  await assert.rejects(w.svc.step(ann, { itemId: ITEM, stepId: 'x-alexnet', cam: 'here' }), { code: 'invalid_request' })
  // the action's contract: a tour stop is a step id the HTTP path takes, a camera is a box
  const action = enrollActions.find((a) => a.id === 'learn.courseStep')
  const pattern = new RegExp(action.input.properties.stepId.pattern)
  for (const id of ['~overview', 'ch-era-1~frame', 'x-alexnet']) assert.ok(pattern.test(id), id)
  assert.ok(!pattern.test('../x') && !pattern.test('a b'))
  assert.deepEqual(action.input.properties.cam.required, ['viewbox'])
  assert.equal(action.input.properties.cam.additionalProperties, false)
  assert.equal(action.input.additionalProperties, false)
})

test('a saved stop gone from the version played falls back to the nearest earlier stop (moving to the latest version too)', async () => {
  const w = await world()
  const ann = person('ann')
  await w.svc.enroll(ann, { itemId: ITEM })
  await w.svc.step(ann, { itemId: ITEM, stepId: 'x-gans', stopId: 'x-gans', cam: { slateKey: SLATE, viewbox: VIEW } })
  // a version 2 without that exhibit (played as its script: no course slate compiled for it)
  const v1 = await w.versions.findOne({ itemId: ITEM, n: 1 })
  const script = { ...v1.content.script, steps: v1.content.script.steps.filter((s) => s.id !== 'x-gans') }
  await w.versions.insertOne({ ...structuredClone(v1), _id: 'v2', n: 2, content: { ...structuredClone(v1.content), script }, compiled: undefined })
  await w.items.updateOne({ _id: ITEM }, { $set: { publishedVersion: 2 } })
  const moved = await w.svc.enroll(ann, { itemId: ITEM, latest: true })
  assert.equal(moved.enrollment.version, 2)
  const gone = v1.content.script.steps.findIndex((s) => s.id === 'x-gans')
  // the stop before x-gans on the version 1 tour that version 2 still has
  const expected = nearestStop(script.steps.map((s) => s.id), 'x-gans', { from: ORDER })
  assert.equal(moved.enrollment.at, expected)
  assert.equal(script.steps.findIndex((s) => s.id === expected), gone - 1, 'the script step just before it')
  assert.equal(moved.enrollment.cam, null, 'the camera belonged to the stop that is gone')
})

// ---- a guest who signs in: every merge case ------------------------------------------------------------------------

test('merge: a guest with no account enrollment brings it all (place, camera, answers); the guest\'s rows are deleted', async () => {
  const w = await world()
  const g = guestOf('g1')
  await w.svc.enroll(g, { itemId: ITEM })
  await w.svc.step(g, { itemId: ITEM, stepId: 'x-alexnet', stopId: 'x-alexnet', cam: { slateKey: SLATE, viewbox: VIEW }, event: 'leave' })
  const poll = byKind('poll')[0]
  await w.svc.respond(g, { itemId: ITEM, componentId: poll.id, answer: chipIn(poll, poll.model.quiz.questions[0].lanes[1]) })
  assert.equal(await w.claim('g1', 'dee'), 1)
  const s = await w.svc.state(person('dee'), { itemId: ITEM })
  assert.equal(s.enrollment.at, 'x-alexnet')
  assert.deepEqual(s.enrollment.cam, { slateKey: SLATE, viewbox: VIEW })
  assert.equal(s.components[poll.id].placements[0].laneId, poll.model.quiz.questions[0].lanes[1])
  assert.equal(w.enrollments.docs.filter((d) => d.guestId === 'g1' || d._id.endsWith(':g1')).length, 0)
  assert.equal(w.responses.docs.filter((r) => r.guestId === 'g1' || r._id.includes(':g1:')).length, 0)
  assert.ok(w.responses.docs.every((r) => r.userId === 'dee' && r.learner === 'user:dee'))
})

test('merge: a hand-over that broke off anywhere and is asked for again adds no time and no change twice', async () => {
  const taken = async (alsoTheirs, breaks) => {
    const w = await world(), dee = person('dee'), g = guestOf('g1'), poll = byKind('poll')[0], lanes = poll.model.quiz.questions[0].lanes
    for (const [who, ms] of alsoTheirs ? [[dee, 2_000], [g, 3_000]] : [[g, 3_000]]) {
      await w.svc.enroll(who, { itemId: ITEM })
      await w.svc.step(who, { itemId: ITEM, stepId: 'x-deepmind', stopId: 'x-deepmind' })
      w.tick(ms)
      await w.svc.step(who, { itemId: ITEM, stepId: 'x-deepmind', stopId: 'x-deepmind', event: 'leave' })
      await w.svc.respond(who, { itemId: ITEM, componentId: poll.id, answer: chipIn(poll, lanes[1]) })
    }
    if (breaks) {
      const { deleteOne } = w[breaks]
      w[breaks].deleteOne = async () => { throw new Error('the server stopped') }
      await assert.rejects(w.claim('g1', 'dee'), /stopped/)
      w[breaks].deleteOne = deleteOne
    }
    await w.claim('g1', 'dee')
    assert.equal(w.enrollments.docs.length, 1)
    return [w.enrollments.docs[0].times, w.enrollments.docs[0].seen, w.responses.docs.map((r) => [r._id, r.changes])]
  }
  for (const alsoTheirs of [false, true]) {
    const once = await taken(alsoTheirs)
    assert.equal(once[0]['x-deepmind'], alsoTheirs ? 5_000 : 3_000)
    for (const breaks of ['responses', 'enrollments']) assert.deepEqual(await taken(alsoTheirs, breaks), once, `${breaks}, ${alsoTheirs}`)
  }
})

test('merge: both took the course; the guest went further: the guest\'s place and camera, every stop seen, the times added', async () => {
  const w = await world()
  const dee = person('dee'); const g = guestOf('g2')
  await w.svc.enroll(dee, { itemId: ITEM })
  await w.svc.step(dee, { itemId: ITEM, stepId: 'x-deepmind', stopId: 'x-deepmind' })
  w.tick(2_000)
  await w.svc.step(dee, { itemId: ITEM, stepId: 'x-deepmind', stopId: 'x-deepmind', event: 'leave' })
  await w.svc.enroll(g, { itemId: ITEM })
  await w.svc.step(g, { itemId: ITEM, stepId: 'x-deepmind', stopId: 'x-deepmind' })
  w.tick(3_000)
  await w.svc.step(g, { itemId: ITEM, stepId: 'x-alexnet', stopId: 'x-alexnet' })
  await w.svc.step(g, { itemId: ITEM, stepId: 'x-alexnet', stopId: 'x-alexnet', cam: { slateKey: SLATE, viewbox: VIEW }, event: 'leave' })
  await w.claim('g2', 'dee')
  const doc = w.enrollments.docs.find((d) => d.userId === 'dee')
  assert.equal(w.enrollments.docs.length, 1)
  assert.equal(doc.at, 'x-alexnet')
  assert.deepEqual(doc.cam, { slateKey: SLATE, viewbox: VIEW })
  assert.equal(doc.times['x-deepmind'], 5_000)
  assert.ok(doc.seen.includes('x-deepmind') && doc.seen.includes('x-alexnet'))
})

test('merge: the account went further: its own place and camera stay', async () => {
  const w = await world()
  const dee = person('dee'); const g = guestOf('g3')
  await w.svc.enroll(g, { itemId: ITEM })
  await w.svc.step(g, { itemId: ITEM, stepId: 'x-deepmind', stopId: 'x-deepmind', cam: { slateKey: SLATE, viewbox: VIEW } })
  w.tick(1_000)
  await w.svc.enroll(dee, { itemId: ITEM })
  await w.svc.step(dee, { itemId: ITEM, stepId: 'x-openai', stopId: 'x-openai', cam: { slateKey: SLATE, viewbox: { ...VIEW, x: 9 } } })
  await w.claim('g3', 'dee')
  const s = await w.svc.state(dee, { itemId: ITEM })
  assert.equal(s.enrollment.at, 'x-openai')
  assert.deepEqual(s.enrollment.cam.viewbox, { ...VIEW, x: 9 })
})

test('merge: the same stop on both: the most recent place and its camera', async () => {
  const w = await world()
  const dee = person('dee'); const g = guestOf('g4')
  await w.svc.enroll(dee, { itemId: ITEM })
  await w.svc.step(dee, { itemId: ITEM, stepId: 'x-watson', stopId: 'x-watson' })
  w.tick(1_000)
  await w.svc.enroll(g, { itemId: ITEM })
  await w.svc.step(g, { itemId: ITEM, stepId: 'x-watson', stopId: 'x-watson', cam: { slateKey: SLATE, viewbox: VIEW } })
  await w.claim('g4', 'dee')
  assert.deepEqual((await w.svc.state(dee, { itemId: ITEM })).enrollment.cam, { slateKey: SLATE, viewbox: VIEW }, 'the guest\'s was the latest')
})

test('merge: answers per component: the latest, a right answer never replaced by a wrong one, an untouched one kept', async () => {
  const w = await world()
  const dee = person('dee'); const g = guestOf('g5')
  const [p1, p2] = byKind('predict')
  const [c1] = byKind('check')
  const poll = byKind('poll')[0]
  const lanes = poll.model.quiz.questions[0].lanes
  await w.svc.enroll(dee, { itemId: ITEM })
  await w.svc.enroll(g, { itemId: ITEM })
  // p1: the account right first, the guest wrong later: right stays
  await w.svc.respond(dee, { itemId: ITEM, componentId: p1.id, answer: choice(p1, true) })
  w.tick(1_000)
  await w.svc.respond(g, { itemId: ITEM, componentId: p1.id, answer: choice(p1, false) })
  // p2: the guest right first, the account wrong later: the guest's right answer comes over
  await w.svc.respond(g, { itemId: ITEM, componentId: p2.id, answer: choice(p2, true) })
  w.tick(1_000)
  await w.svc.respond(dee, { itemId: ITEM, componentId: p2.id, answer: choice(p2, false) })
  // c1: both wrong; the account's is newer: the account's
  await w.svc.respond(g, { itemId: ITEM, componentId: c1.id, answer: choice(c1, false) })
  w.tick(1_000)
  await w.svc.respond(dee, { itemId: ITEM, componentId: c1.id, answer: choice(c1, false) })
  // the poll (ungraded): the account first, the guest later: the guest's
  await w.svc.respond(dee, { itemId: ITEM, componentId: poll.id, answer: chipIn(poll, lanes[0]) })
  w.tick(1_000)
  await w.svc.respond(g, { itemId: ITEM, componentId: poll.id, answer: chipIn(poll, lanes[1]) })
  // a reflection only the guest wrote
  const reflect = byKind('reflect')[0]
  if (reflect) await w.svc.respond(g, { itemId: ITEM, componentId: reflect.id, answer: { text: 'Mine as a guest.' } })
  const deeC1At = w.responses.docs.find((r) => r._id === `${courseKey(ITEM)}:dee:${c1.id}`).answeredAt
  await w.claim('g5', 'dee')
  const s = await w.svc.state(dee, { itemId: ITEM })
  assert.equal(s.components[p1.id].correct, true, 'p1: the right answer stays over a newer wrong one')
  assert.equal(s.components[p2.id].correct, true, 'p2: the guest\'s right answer stays over the account\'s newer wrong one')
  assert.deepEqual(new Date(s.components[c1.id].at), new Date(deeC1At), 'c1: both wrong, the newer (the account\'s)')
  assert.equal(s.components[poll.id].placements[0].laneId, lanes[1], 'poll: the newer (the guest\'s)')
  if (reflect) assert.equal(s.components[reflect.id].text, 'Mine as a guest.')
  const row = w.responses.docs.find((r) => r._id === `${courseKey(ITEM)}:dee:${poll.id}`)
  assert.equal(row.changes, 1, 'the changes add up (0 + 0), the merge one more')
  assert.equal(row.firstAnswer !== undefined, true)
  assert.equal(w.responses.docs.filter((r) => r.guestId === 'g5').length, 0, 'the guest\'s rows are deleted')
})

test('merge: the certificate: a course finished as the guest earns the member theirs; one the account earned is kept', async () => {
  const w = await world()
  const g = guestOf('g6')
  await w.svc.enroll(g, { itemId: ITEM })
  for (const c of byKind('eraCheck')) {
    const out = await w.svc.respond(g, { itemId: ITEM, componentId: c.id, answer: { placements: rightPlacements(c.model, c.keys) } })
    assert.equal(out.percent, 100, c.id)
  }
  for (const step of AI.script.steps) {
    await w.svc.step(g, { itemId: ITEM, stepId: step.id })
    w.tick(21_000)
  }
  const last = await w.svc.step(g, { itemId: ITEM, stepId: AI.script.steps.at(-1).id, event: 'leave' })
  assert.equal(last.progress.complete, true, 'finished as the guest')
  assert.equal(last.progress.credential, null, 'a guest earns no certificate')
  assert.deepEqual(w.certified, [])
  await w.claim('g6', 'eve')
  assert.deepEqual(w.certified, ['user:eve'], 'signed in: the certificate is the member\'s')
  const kept = await w.progress.get(courseKey(ITEM), { userId: 'eve', guestId: null, key: 'user:eve' })
  assert.equal(kept.credentialId, 'cert-user:eve')
  assert.ok(kept.completedAt)
  // an account that already earned it keeps it when a guest with less signs in
  const g2 = guestOf('g7')
  await w.svc.enroll(g2, { itemId: ITEM })
  await w.svc.step(g2, { itemId: ITEM, stepId: 'x-deepmind', stopId: 'x-deepmind' })
  await w.claim('g7', 'eve')
  assert.equal((await w.progress.get(courseKey(ITEM), { userId: 'eve', guestId: null, key: 'user:eve' })).credentialId, 'cert-user:eve')
  assert.ok((await w.svc.state(person('eve'), { itemId: ITEM })).progress.complete)
})

test('a finished course whose certificate the rules hold: the learner reads why, on the last step and when it opens again', async () => {
  const policy = { problems: [{ code: 'reserved_word', field: 'badgeName', message: 'Badge names may not say official.' }] }
  const certificates = {
    async certify({ learner }) {
      // as certificates.mjs certify: a guest is asked to make an account before any other rule
      if (!learner?.userId) return { refused: 'registration_required', message: 'Create an account to earn the certificate. Your progress comes with you.' }
      return { refused: 'certificate_policy', message: `This course's certificate can't be issued until its author changes it: ${policy.problems[0].message}`, problems: policy.problems }
    },
    async policyOf() { return policy },
  }
  const w = await world({ certificates })
  const me = person('eve')
  await w.svc.enroll(me, { itemId: ITEM })
  for (const c of byKind('eraCheck')) await w.svc.respond(me, { itemId: ITEM, componentId: c.id, answer: { placements: rightPlacements(c.model, c.keys) } })
  for (const step of AI.script.steps) {
    await w.svc.step(me, { itemId: ITEM, stepId: step.id })
    w.tick(21_000)
  }
  const last = await w.svc.step(me, { itemId: ITEM, stepId: AI.script.steps.at(-1).id, event: 'leave' })
  assert.equal(last.progress.complete, true)
  assert.equal(last.progress.credential, null)
  assert.deepEqual(last.progress.certificateHeld, { code: 'certificate_policy', message: "This course's certificate can't be issued until its author changes it: Badge names may not say official." })
  // reopened (learn.enrollment state): the same reason, read from the rules, not kept anywhere
  const reopened = await w.svc.state(me, { itemId: ITEM })
  assert.equal(reopened.progress.certificateHeld.code, 'certificate_policy')
  assert.match(reopened.progress.certificateHeld.message, /Badge names may not say official\./)
  // a guest who finished is asked to make an account (the player's Claim your badge), never told of the rules: not on
  // the last step and not when the course opens again
  const guest = guestOf('g-held')
  await w.svc.enroll(guest, { itemId: ITEM })
  for (const c of byKind('eraCheck')) await w.svc.respond(guest, { itemId: ITEM, componentId: c.id, answer: { placements: rightPlacements(c.model, c.keys) } })
  for (const step of AI.script.steps) {
    await w.svc.step(guest, { itemId: ITEM, stepId: step.id })
    w.tick(21_000)
  }
  const guestLast = await w.svc.step(guest, { itemId: ITEM, stepId: AI.script.steps.at(-1).id, event: 'leave' })
  assert.equal(guestLast.progress.complete, true)
  assert.equal(guestLast.progress.certificateHeld, undefined)
  assert.equal((await w.svc.state(guest, { itemId: ITEM })).progress.certificateHeld, undefined)
  // the author fixed it: nothing held any more
  policy.problems = []
  assert.equal((await w.svc.state(me, { itemId: ITEM })).progress.certificateHeld, undefined)
  // the contract names it for agents (MCP, CLI and API read the same reason)
  for (const id of ['learn.course', 'learn.courseStep']) {
    const progressSchema = enrollActions.find((a) => a.id === id).output.properties.progress
    assert.deepEqual(progressSchema.properties.certificateHeld.required, ['code', 'message'], id)
  }
})

test('an author\'s published course is certified with its author as issuer; a built-in one as Slatebox\'s library course', async () => {
  const drives = []
  const certificates = { async certify({ drive }) { drives.push(drive); return { refused: 'not_passed', message: 'Pass every knowledge check first.' } } }
  const finishAs = async (w, userId, change = async () => {}) => {
    const me = person(userId)
    await w.svc.enroll(me, { itemId: ITEM })
    for (const c of byKind('eraCheck')) await w.svc.respond(me, { itemId: ITEM, componentId: c.id, answer: { placements: rightPlacements(c.model, c.keys) } })
    await change()
    for (const step of AI.script.steps) { await w.svc.step(me, { itemId: ITEM, stepId: step.id }); w.tick(21_000) }
    return w.svc.step(me, { itemId: ITEM, stepId: AI.script.steps.at(-1).id, event: 'leave' })
  }
  const built = await world({ certificates })
  await finishAs(built, 'eve')
  assert.deepEqual(drives.at(-1).libraryCourse, { itemId: ITEM })
  assert.equal(drives.at(-1).ownerId, undefined)
  // the same course published by a person (origin user): their name issues it, through the badge and issuer rules
  const authored = await world({ certificates })
  // (the item turns into an author's after the answers: the stub pack's components are served for built-in items)
  const last = await finishAs(authored, 'eve', () => authored.items.updateOne({ _id: ITEM }, { $set: { origin: 'user', authorId: 'ana', team: { orgId: 'org-ana' } } }))
  assert.equal(drives.at(-1).libraryCourse, undefined, 'only a built-in course is Slatebox\'s')
  assert.equal(drives.at(-1).ownerId, 'ana')
  assert.equal(drives.at(-1).orgId, 'org-ana')
  assert.deepEqual(last.progress.certificateHeld, { code: 'not_passed', message: 'Pass every knowledge check first.' })
})

test('merge: a guest certificate id in progress is kept when the account has none (progress store)', async () => {
  const w = await world()
  const guest = { userId: null, guestId: 'g8', key: 'guest:g8' }
  await w.progress.update(courseKey(ITEM), guest, () => ({ steps: {}, credentialId: 'cert-old', completedAt: new Date('2026-12-01') }), { limit: false })
  await w.progress.update(courseKey(ITEM), { userId: 'fay', guestId: null, key: 'user:fay' }, () => ({ steps: {} , completedAt: new Date('2026-12-02') }), { limit: false })
  await w.progress.claimGuest('g8', 'fay')
  const doc = await w.progress.get(courseKey(ITEM), { userId: 'fay', guestId: null, key: 'user:fay' })
  assert.equal(doc.credentialId, 'cert-old')
  assert.deepEqual(new Date(doc.completedAt), new Date('2026-12-01'), 'the first completion stands')
  assert.equal(w.progressCol.docs.filter((d) => d.guestId === 'g8').length, 0)
})

test('merge: versions differ: the newer is kept and the guest\'s place is found in it', async () => {
  const w = await world()
  const dee = person('dee'); const g = guestOf('g9')
  await w.svc.enroll(g, { itemId: ITEM })
  await w.svc.step(g, { itemId: ITEM, stepId: 'x-openai', stopId: 'x-openai' })
  const v1 = await w.versions.findOne({ itemId: ITEM, n: 1 })
  await w.versions.insertOne({ ...structuredClone(v1), _id: 'v2', n: 2, content: structuredClone(v1.content) })
  await w.items.updateOne({ _id: ITEM }, { $set: { publishedVersion: 2 } })
  await w.svc.enroll(dee, { itemId: ITEM })
  await w.svc.step(dee, { itemId: ITEM, stepId: 'x-deepmind', stopId: 'x-deepmind' })
  await w.claim('g9', 'dee')
  const s = await w.svc.state(dee, { itemId: ITEM })
  assert.equal(s.enrollment.version, 2)
  assert.equal(s.enrollment.at, 'x-openai')
})

test('sign-up in place (the same id): everything stays, now the member\'s; My learning lists it before and after', async () => {
  const w = await world()
  const g = guestOf('same')
  await w.svc.enroll(g, { itemId: ITEM })
  await w.svc.step(g, { itemId: ITEM, stepId: 'x-alexnet', stopId: 'x-alexnet', cam: { slateKey: SLATE, viewbox: VIEW } })
  const poll = byKind('poll')[0]
  await w.svc.respond(g, { itemId: ITEM, componentId: poll.id, answer: chipIn(poll, poll.model.quiz.questions[0].lanes[0]) })
  const member = person('same')
  assert.equal((await w.svc.mine(member)).courses.length, 1, 'listed even before the records are marked the member\'s')
  // every sign-up runs this: answers are found by their enrollment (indexed), never by scanning on guestId
  const asked = []
  const find = w.responses.find.bind(w.responses)
  w.responses.find = (query, ...rest) => { asked.push(query); return find(query, ...rest) }
  assert.equal(await w.claim('same', 'same'), 1)
  w.responses.find = find
  assert.ok(asked.length > 0 && asked.every((q) => Object.keys(q).join() === 'enrollmentId'), JSON.stringify(asked))
  assert.equal(w.enrollments.docs.length, 1)
  assert.equal(w.enrollments.docs[0].userId, 'same')
  assert.equal(w.enrollments.docs[0].guestId, null)
  assert.ok(w.responses.docs.every((r) => r.userId === 'same' && r.guestId === null))
  const s = await w.svc.state(member, { itemId: ITEM })
  assert.equal(s.enrollment.at, 'x-alexnet')
  assert.deepEqual(s.enrollment.cam, { slateKey: SLATE, viewbox: VIEW })
  assert.ok(s.components[poll.id])
})

test('the wiring: sign-in hands over (users.handOverGuest → learn.claimGuest) and sign-up in place keeps it (identify, passkey, checkout)', () => {
  assert.match(read('server/methods/guest-handover.js'), /name: 'learning', move: \(fromId, toId\) => learn\.claimGuest\(fromId, toId\)/)
  const meteor = read('server/learn/meteor.js')
  assert.match(meteor, /progress\.claimGuest\(guestId, userId\)\)\s*\n\s*const enrolled = await learn\.enrollments\.claimGuest\(guestId, userId\)/, 'progress merges before the enrollments award')
  assert.match(meteor, /learn\.enrollments\.awardClaimed\(userId\)/)
  assert.match(read('server/methods/users.js'), /if \(user\.isAnonymous\) adoptGuestLearning\(user\._id\)/)
  assert.match(read('server/passkeys/meteor.js'), /if \(updated === 1\) adoptGuestLearning\(id\)/)
  assert.match(read('server/methods/pro.js'), /adoptGuestLearning\(userId\)/)
  assert.match(read('server/learn/adopt-guest.js'), /learn\.claimGuest\(userId, userId\)/)
})

// ---- Continue where you left off -----------------------------------------------------------------------------------

test('My learning names where each course was left: the era and the stop, and the address resumes there', async () => {
  const w = await world()
  const ann = person('ann')
  await w.svc.enroll(ann, { itemId: ITEM })
  await w.svc.step(ann, { itemId: ITEM, stepId: ORDER[at('ch-era-2~frame') - 1], stopId: 'ch-era-2~frame' })
  const [c] = (await w.svc.mine(ann)).courses
  assert.equal(c.at, 'ch-era-2~frame')
  assert.equal(c.place.text, 'Transformers and scale · The era opens')
  assert.equal(c.url, `https://app.test/library/ai-2010-2026/play?step=${encodeURIComponent(c.atStep)}`)
})

test('the Continue entries: unfinished courses with a place, newest first, labeled with the era and the stop', () => {
  const courses = [
    { itemId: 'a', slug: 'a', title: 'A', percent: 40, complete: false, at: 'x-alexnet', place: { text: 'Deep learning takes off · AlexNet', stop: 'AlexNet', era: { title: 'Deep learning takes off' }, index: 9, of: 70 }, updatedAt: '2026-12-03T10:00:00Z' },
    { itemId: 'b', slug: 'b', title: 'B', percent: 100, complete: true, at: 'finale', place: { text: 'Finish' }, updatedAt: '2026-12-03T11:00:00Z' },
    { itemId: 'c', slug: 'c', title: 'C', percent: 0, complete: false, at: null, place: null, updatedAt: '2026-12-03T12:00:00Z' },
    { itemId: 'd', slug: 'd', title: 'D', percent: 5, complete: false, at: '~overview', place: { text: 'The overview', stop: 'The overview', era: null, index: 0, of: 70 }, updatedAt: '2026-12-03T12:30:00Z' },
  ]
  const out = continueEntries(courses)
  assert.deepEqual(out.map((e) => e.itemId), ['d', 'a'], 'finished and never-opened courses are not offered; newest first')
  assert.equal(out[1].to, '/library/a/play')
  assert.equal(out[1].line, 'Deep learning takes off · AlexNet')
  assert.equal(continueLabel(out[1]), 'Continue where you left off in A: Deep learning takes off · AlexNet, stop 10 of 70, 40% done')
  assert.equal(out[1].step, 'Stop 10 of 70')
  assert.equal(out[1].along, 14)
  // the card's track counts what the badge counts, where the server says it
  assert.equal(continueEntries([{ ...courses[0], done: 2, required: 5 }])[0].along, 40)
  assert.deepEqual(continueEntries(courses, { itemId: 'a' }).map((e) => e.itemId), ['a'], 'the course page: only its own')
  assert.deepEqual(continueEntries(courses, { limit: 1 }).map((e) => e.itemId), ['d'])
  // the menu's count reads the same rule: in flight = what Continue would offer, with no cap
  assert.equal(inFlightCount(courses), continueEntries(courses, { limit: 99 }).length)
  assert.equal(inFlightCount(courses), 2)
  assert.deepEqual(courses.filter(inFlight).map((c) => c.itemId).sort(), ['a', 'd'])
  assert.equal(inFlightCount(null), 0)
})

test('the menu says how many courses are in flight: "My courses (2)", heard as "2 in progress"; nothing at 0', () => {
  assert.deepEqual(inFlightNav('My courses', 2), { text: 'My courses (2)', label: 'My courses, 2 in progress' })
  assert.deepEqual(inFlightNav('My courses', 1), { text: 'My courses (1)', label: 'My courses, 1 in progress' })
  for (const none of [0, -1, null, undefined, 1.5, '2']) assert.deepEqual(inFlightNav('My courses', none), { text: 'My courses', label: null }, String(none))
})

test('mine with ids reads only those enrollments, and only the learner\'s own (the in-flight count rereads what changed)', async () => {
  const w = await world()
  const ann = person('ann')
  const bea = person('bea')
  await w.svc.enroll(ann, { itemId: ITEM })
  await w.svc.step(ann, { itemId: ITEM, stepId: 'x-alexnet', stopId: 'x-alexnet' })
  await w.svc.enroll(bea, { itemId: ITEM })
  await w.svc.step(bea, { itemId: ITEM, stepId: 'x-alexnet', stopId: 'x-alexnet' })
  const annId = `${courseKey(ITEM)}:ann`
  const beaId = `${courseKey(ITEM)}:bea`
  assert.equal((await w.svc.mine(ann, { ids: [annId] })).courses.length, 1)
  assert.equal(inFlightCount((await w.svc.mine(ann, { ids: [annId] })).courses), 1, 'started, not finished: in flight')
  assert.equal((await w.svc.mine(ann, { ids: [beaId] })).courses.length, 0, 'never another learner\'s, even by id')
  assert.equal((await w.svc.mine(ann, { ids: [] })).courses.length, 0)
  assert.equal((await w.svc.mine(ann)).courses.length, 1, 'no ids: all of them, as before')
})

test('a guest who saves their account in place keeps their count: the in-flight reader matches the id either way', async () => {
  // learn.inFlight keeps running across users.identify (same id, no rerun): it reads as a member, whose rows the claim
  // rewrites from { guestId: id } to { userId: id }; the same reader finds the guest's rows before the claim too
  const w = await world()
  const reader = person('g-saved')
  const own = { $or: [{ userId: 'g-saved' }, { guestId: 'g-saved' }] }
  await w.svc.enroll(guestOf('g-saved'), { itemId: ITEM })
  await w.svc.step(guestOf('g-saved'), { itemId: ITEM, stepId: 'x-alexnet', stopId: 'x-alexnet' })
  const id = `${courseKey(ITEM)}:g-saved`
  const before = w.enrollments.docs.filter((d) => matches(d, own)).map((d) => d._id)
  assert.deepEqual(before, [id], 'the guest\'s row is in the watch')
  assert.equal(inFlightCount((await w.svc.mine(reader, { ids: before })).courses), 1, 'counted while a guest')
  await w.claim('g-saved', 'g-saved')
  const after = w.enrollments.docs.filter((d) => matches(d, own)).map((d) => d._id)
  assert.deepEqual(after, [id], 'still in the watch after the claim')
  assert.equal(w.enrollments.docs.find((d) => d._id === id).guestId, null, 'the claim did move it to the member')
  assert.equal(inFlightCount((await w.svc.mine(reader, { ids: after })).courses), 1, 'still counted as a member')
  assert.ok(w.progressCol.docs.some((d) => matches(d, own)), 'the course\'s progress stays in the watch too')
})

test('the entries are on the course page and in Library, not on My slates (no dead control: shown only with a place)', () => {
  assert.match(read('imports/ui/pages/Library.jsx'), /<ContinueCourses surface="library"/)
  // owner, 2026-12-07: My slates leads with slates; the menu's "My courses (2)" says what is in flight
  assert.doesNotMatch(read('imports/ui/pages/MySlates.jsx'), /ContinueCourses|ContinueCards/)
  const page = read('imports/ui/components/learn/coursePage/coursePageModel.mjs')
  assert.match(page, /Continue where you left off/)
  const comp = read('imports/ui/components/learn/ContinueCourses.jsx')
  assert.match(comp, /if \(!entries\.length\) return null/)
  assert.match(comp, /learnApi\.player\.mine\(\)/)
})
