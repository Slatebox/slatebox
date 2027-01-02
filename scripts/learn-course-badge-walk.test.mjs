// The badge gate on the course slate (fix/course-slate-badge-2): a learner who walks every stop of the AI course in the
// slate player, reading at a person's pace (scrolling an exhibit pauses the path to explore and re-saves the stop with
// its camera; the player's heartbeat says the stop is still on screen), and passes the era checks, earns the badge: the
// meter reaches 100%, the certificate is issued with its Open Badges 3.0 credential record (unsigned, as on TEST, where
// no issuer key is set), and Claim opens it. Before the fix only the era checks counted (17% of the badge): a lesson
// needed one single visit of 18 s to its exhibit, and every explore pause restarted that clock. A guest walks the same
// way, then signs up: the progress comes over and the badge is issued to the account.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import 'slateboxjs/workshops/behaviour'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { gradeQuiz, readPlacements, validateWorkshop } from 'slateboxjs/workshops/model'
import { AI_2010_2026_CLASSIC } from './fixtures/classic-courses/index.mjs'
import { courseSaver } from '../web/app/imports/api/common/learn/course-bar.mjs'
import { endCard } from '../web/app/imports/api/common/learn/course-cards.mjs'
import { claimAction, componentGate, slateShareOf, stopComponent } from '../web/app/imports/api/common/learn/course-play.mjs'
import { READ_DWELL_SECONDS } from '../web/app/imports/api/common/learn/course-model.mjs'
import { COURSE_PACK_PREFIX, compiledCourse, seedCoursePack } from '../web/app/server/learn/course-pack.mjs'
import { createCoursePublisher } from '../web/app/server/learn/course-publish.mjs'
import { createCompiledFallback } from '../web/app/server/learn/course-compiled.mjs'
import { createEnrollments } from '../web/app/server/learn/enrollments.mjs'
import { createLearnKeys } from '../web/app/server/learn/keys.mjs'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import { readStepSlate } from '../web/app/server/methods/presentationStepSlateRead.mjs'
import { libraryCollection } from './library-test-stores.mjs'
import { createGrowthFunnel } from '../web/app/server/growth/funnel-core.mjs'
import { COURSE_STOP_MARKS, certificateCourseKind } from '../web/app/imports/api/common/growth.mjs'
import { world as certificateWorld } from './learn-test-world.mjs'

// The server mechanics here are proven over every classic kind on the courses as they were before round 2 (frozen
// fixtures); the live round 2 courses play end to end in learn-course-slate-play.test.mjs and learn-round2-answers.
const AI = AI_2010_2026_CLASSIC
const ITEM = COURSE_PACK_PREFIX + AI.slug

function store(rows = []) {
  const c = libraryCollection(rows)
  c.deleteMany = async () => ({ deletedCount: 0 })
  return c
}

/** The AI course published as slates (the real publisher), taken through the real enrollments and certificates (unsigned). */
async function world({ funnel = null, onIssued = null } = {}) {
  const t = await certificateWorld({ signing: false, onIssued })
  const now = t.clock.now
  const slates = store(); const events = store(); const access = store(); const presentations = store()
  let share = 0; let key = 0
  const publisher = createCoursePublisher({
    saveCore: createSlateSaveCore({ slates, events, now }), slates, access, presentations, keys: createLearnKeys({ collection: store(), now }),
    generateShareId: async () => 'sh' + String(share += 1).padStart(6, '0'),
    applyPlan: applyPlanToJSON, validate: validateWorkshop, linkTo: (id) => `https://app.test/canvas/${id}`, newKey: () => 'k' + (key += 1), now,
  })
  const items = t.libraryItems; const versions = store(); const secrets = store()
  let n = 0
  const report = await seedCoursePack({ items, versions, events: store(), secrets, newId: () => 'e' + (n += 1), now, courses: [AI], publisher })
  assert.deepEqual(report.failed, [])
  const svc = createEnrollments({
    enrollments: store(), responses: store(), items, versions, secrets, progress: t.learn.progress, attempts: t.learn.attempts,
    certificates: t.learn.certificates, buildStore: store(), grade: { read: readPlacements, quiz: gradeQuiz }, isReviewer: async () => false,
    now, appOrigin: () => 'https://app.example', presentations, compiledFallback: createCompiledFallback({ courses: [AI] }), funnel,
  })
  const stepSlate = (shareId) => readStepSlate({ findSlate: async (id) => slates.docs.find((d) => d.shareId === id) || null, canRead: async () => true }, { shareId })
  return { t, svc, stepSlate }
}

function rightPlacements(workshop, keys) {
  const out = []
  const rule = workshop.behaviour.rules.find((r) => r.kind === 'answer')
  for (const q of workshop.quiz.questions) {
    const k = keys[rule.questions.find((x) => x.qid === q.qid).keyRef]
    if (k.lane) out.push({ cardId: q.cards[0], laneId: k.lane, index: 0 })
    else if (k.lanes && Array.isArray(k.lanes)) k.lanes.forEach((laneId) => out.push({ cardId: q.cards[q.lanes.indexOf(laneId)], laneId, index: 0 }))
    else if (k.order) k.order.forEach((cardId, j) => out.push({ cardId, laneId: q.lanes[j], index: 0 }))
    else Object.entries(k.pairs).forEach(([cardId, laneId]) => out.push({ cardId, laneId, index: 0 }))
  }
  return out
}

/**
 * Walk every stop as the slate player does (courseSaver over learn.courseStep): an exhibit is read for 20 s with a
 * scroll (an explore pause re-saves the stop with its camera) and a heartbeat in between; every other stop 6 s. Every
 * gate is answered (the era checks right). → the last progress the server answered.
 */
async function walk(w, principal) {
  const state = await w.svc.enroll(principal, { itemId: AI.slug })
  const tour = state.slates.tour
  const compiled = compiledCourse(AI)
  const keysOf = (id) => { for (const slate of Object.values(compiled.keys)) if (slate[id]) return slate[id]; return null }
  const boards = new Map()
  for (const k of new Set(tour.steps.map((s) => s.slate))) for (const b of (await w.stepSlate(slateShareOf(state.slates, k))).boards) boards.set(b.id, b)
  let progress = state.progress
  const call = async (input) => { const out = await w.svc.step(principal, input); progress = out.progress; return out }
  const save = courseSaver({ call, itemId: ITEM, tour, stepIds: state.script.steps.map((s) => s.id) })
  const tick = (ms) => w.t.clock.add(ms)
  for (let i = 0; i < tour.steps.length; i += 1) {
    const stop = tour.steps[i]
    await save(i)
    if (stop.kind === 'exhibit') {
      tick(5_000)
      await save(i, { cam: { viewbox: { x: 10, y: 400, width: 1600, height: 900 } } }) // a scroll: the explore pause
      tick(10_000)
      await save(i, { stay: true }) // the heartbeat
      tick(5_000)
    } else tick(6_000)
    if (!stop.gate) continue
    const id = stopComponent(tour, i)
    const board = boards.get(id)
    let answer
    if (stop.kind === 'reflect') answer = { text: 'It changed how I work.' }
    else if (board.model.behaviour.rules.some((r) => r.kind === 'answer')) answer = { placements: rightPlacements(board.model, keysOf(id)) }
    else answer = { placements: [{ cardId: board.model.quiz.questions[0].cards[0], laneId: board.model.quiz.questions[0].lanes[0], index: 0 }] }
    const out = await w.svc.respond(principal, { itemId: ITEM, componentId: id, stepId: stop.id, answer })
    assert.ok(stop.gate.need === 'passed' ? componentGate({ correct: out.correct ?? null }, 'passed').passed : true, `${stop.id}: passed`)
    if (out.progress) progress = out.progress
  }
  return { state, tour, progress, save }
}

test('a walked course at a reader\'s pace: every lesson counts, the meter reaches 100% and the badge issues (unsigned OB 3.0 record, as on TEST)', async () => {
  const w = await world()
  const hal = { kind: 'person', userId: 'hal' }
  const { state, progress } = await walk(w, hal)
  assert.ok(READ_DWELL_SECONDS > 15, 'the 20 s reading rule stays (no single visit had it)')
  assert.equal(progress.percent, 100, `the meter: ${progress.done}/${progress.required}`)
  assert.equal(progress.complete, true)
  const after = await w.svc.state(hal, { itemId: ITEM })
  assert.equal(after.progress.percent, 100)
  // the badge: the certificate row and its OB 3.0 credential, unsigned (no issuer key on TEST)
  const row = w.t.certCollection.docs().find((d) => d.userId === 'hal' || d.learner === 'user:hal') || w.t.certCollection.docs()[0]
  assert.ok(row, 'a certificate was issued')
  const { certificate } = await w.t.learn.certificates.get(hal, { certificateId: row._id })
  assert.equal(certificate.badge.name, 'AI history: 2010 to 2026')
  assert.equal(certificate.steps, progress.required, 'the certificate counts the steps the meter counts')
  assert.deepEqual(certificate.checks.map((c) => c.percent), [100, 100, 100], 'each era check passed')
  assert.equal(certificate.credential, null, 'the OB 3.0 credential is unsigned on TEST (no issuer key): issued once a key is set')
  assert.match(certificate.badgeUrls.svg, /\/verify\/cert\w+\/badge\.svg$/, 'the badge itself is there')
  assert.equal(after.progress.credential?.certificateId, row._id, 'after a reload the course knows its badge')
  // Claim opens it; the meter, Claim and the finale card say one rule
  const said = claimAction({ progress: after.progress })
  assert.match(String(said.open || ''), /^https?:\/\//, 'Claim your badge opens the certificate')
  const finale = state.script.steps.find((s) => s.kind === 'finale')
  assert.equal(finale.body, after.course.badge.criteria, 'the finale card says the badge criteria')
})

test('before the badge: there is no certificate to open, and the end card says not yet, how many steps, and what is left first', async () => {
  const w = await world()
  const ann = { kind: 'person', userId: 'ann' }
  const state = await w.svc.enroll(ann, { itemId: AI.slug })
  assert.equal(claimAction({ progress: state.progress }), null)
  const card = endCard({ progress: state.progress, path: state.course.path, tour: state.slates.tour, script: state.script, assessments: state.assessments })
  assert.deepEqual([card.state, card.earned, card.steps.done, card.steps.of], ['left', false, 0, state.progress.required])
  assert.equal(card.left[0].stepId, state.progress.next, 'the first button goes where the server says the badge is waiting')
})

test('a quick glance is not reading: an exhibit seen for 6 s in all leaves its lesson unread; the server clock adds up visits', async () => {
  const w = await world()
  const ann = { kind: 'person', userId: 'ann' }
  const state = await w.svc.enroll(ann, { itemId: AI.slug })
  const exhibit = state.script.steps.find((s) => s.kind === 'exhibit' && !state.script.steps.some((o) => o !== s && o.pathStepId === s.pathStepId))
    || state.script.steps.find((s) => s.kind === 'exhibit')
  const close = state.script.steps.find((s) => s.kind === 'finale')
  await w.svc.step(ann, { itemId: ITEM, stepId: exhibit.id })
  w.t.clock.add(6_000)
  let out = await w.svc.step(ann, { itemId: ITEM, stepId: close.id })
  assert.equal(out.progress.steps?.[exhibit.pathStepId]?.done ?? false, false, 'six seconds is a glance')
  // back for two more short visits (an explore pause in between): 6 + 7 + 7 = 20 s in all reads it
  await w.svc.step(ann, { itemId: ITEM, stepId: exhibit.id })
  w.t.clock.add(7_000)
  await w.svc.step(ann, { itemId: ITEM, stepId: exhibit.id, cam: { slateKey: null, viewbox: { x: 0, y: 300, width: 1000, height: 800 } } })
  w.t.clock.add(7_000)
  out = await w.svc.step(ann, { itemId: ITEM, stepId: exhibit.id, event: 'stay' })
  const facts = (await w.t.learn.progress.get(`lib:${ITEM}`, { userId: 'ann', guestId: null, key: 'user:ann' }))?.steps || {}
  assert.ok(facts[exhibit.pathStepId]?.dwellAt, 'the visits add up on the server clock')
})

test('a guest walks the whole course, then signs up: the progress comes over and the badge is issued to the account', async () => {
  const w = await world()
  const guest = { kind: 'guest', userId: 'gina' }
  const { progress } = await walk(w, guest)
  assert.equal(progress.percent, 100)
  assert.equal(endCard({ progress, guest: true }).state, 'account', 'a guest is asked to make a free account')
  assert.equal(w.t.certCollection.docs().length, 0, 'no certificate for a guest')
  // sign-up (server/learn/meteor.js claimGuest): attempts, progress and the enrollment become the account's, then award
  await w.t.learn.attempts.claimGuest('gina', 'hal')
  assert.ok(await w.t.learn.progress.claimGuest('gina', 'hal') >= 1)
  assert.equal(await w.svc.claimGuest('gina', 'hal'), 1)
  assert.equal(await w.svc.awardClaimed('hal'), 1, 'the badge is issued once the progress is the account\'s')
  assert.equal(w.t.certCollection.docs().length, 1)
  const hal = { kind: 'person', userId: 'hal' }
  const after = await w.svc.state(hal, { itemId: ITEM })
  assert.equal(after.progress.percent, 100)
  assert.equal(after.progress.complete, true)
  assert.match(String(claimAction({ progress: after.progress }).open || ''), /^https?:\/\//)
})

// --- the growth funnel's course steps (growth course funnel, 2026-12-04) -------------------------------------------
// The real enrollments and certificates, wired to the real funnel recorder as learn/meteor.js wires growthStep: each
// step once per account per course, under the account's own source, kind the course's library item id; a failing
// recorder never stops the course.
function memory() {
  const rows = new Map()
  let next = 0
  const pick = (doc, path) => path.split('.').reduce((v, k) => (v == null ? undefined : v[k]), doc)
  const put = (doc, path, value) => { const keys = path.split('.'); let at = doc; for (const k of keys.slice(0, -1)) at = at[k] ??= {}; at[keys.at(-1)] = value }
  const fits = (doc, filter) => Object.entries(filter).every(([path, want]) => (want && typeof want === 'object' && '$exists' in want ? (pick(doc, path) !== undefined) === want.$exists : pick(doc, path) === want))
  return {
    rows,
    async insertOne(doc) { const _id = doc._id ?? `r${++next}`; rows.set(_id, { ...structuredClone(doc), _id }) },
    async findOne(filter) { return [...rows.values()].find((d) => fits(d, filter)) ?? null },
    async updateOne(filter, update, options = {}) {
      let doc = [...rows.values()].find((d) => fits(d, filter))
      if (!doc) {
        if (!options.upsert) return { matchedCount: 0, modifiedCount: 0 }
        doc = { _id: filter._id ?? `r${++next}` }
        for (const [k, v] of Object.entries(update.$setOnInsert || {})) put(doc, k, structuredClone(v))
        rows.set(doc._id, doc)
      }
      for (const [k, v] of Object.entries(update.$set || {})) put(doc, k, v)
      for (const [k, v] of Object.entries(update.$inc || {})) put(doc, k, (pick(doc, k) || 0) + v)
      return { matchedCount: 1, modifiedCount: 1 }
    },
  }
}

function growthWorld(people) {
  const stores = { events: memory(), days: memory(), people: memory() }
  for (const [id, source] of Object.entries(people)) stores.people.rows.set(id, { _id: id, source, campaign: null, firstDay: '2026-12-03', steps: {} })
  const recorder = createGrowthFunnel({ ...stores, io: { account: async () => null, state: async () => null }, on: () => true, log: { warn() {} } })
  const calls = []
  // growth/meteor.js growthStep: fire and forget
  const growthStep = (userId, step, kind) => { calls.push(recorder.step({ userId, step, kind })) }
  const settle = () => Promise.all(calls)
  const events = (step) => [...stores.events.rows.values()].filter((r) => r.step === step)
  return { stores, growthStep, settle, events }
}

test('growth: a course started, finished and its certificate issued, once each, under the account\'s source', async () => {
  const g = growthWorld({ hal: 'show-hn' })
  const w = await world({
    funnel: (accountId, step, itemId) => g.growthStep(accountId, step, itemId),
    onIssued: ({ drive, userId }) => g.growthStep(userId, 'certificate-issued', certificateCourseKind(drive)),
  })
  const hal = { kind: 'person', userId: 'hal' }
  const { progress } = await walk(w, hal)
  assert.equal(progress.complete, true)
  // again: enroll, the finale, a reload: nothing counts twice
  await w.svc.enroll(hal, { itemId: AI.slug })
  await w.svc.state(hal, { itemId: ITEM })
  await g.settle()
  for (const step of ['course-start', 'course-finish', 'certificate-issued']) {
    const rows = g.events(step)
    assert.equal(rows.length, 1, `${step} once`)
    assert.equal(rows[0].source, 'show-hn', `${step} carries the account's source`)
    assert.equal(rows[0].kind, ITEM, `${step} names the course by its library item id`)
    // nothing about the learner in the raw row
    assert.deepEqual(Object.keys(rows[0]).sort(), ['_id', 'at', 'campaign', 'day', 'kind', 'source', 'step', 'week'])
  }
  assert.ok(g.stores.people.rows.get('hal').steps[`course-start:${ITEM}`], 'the once-per-course mark is on the account\'s row')
})

test('growth: a guest\'s course start counts under the guest; the certificate after sign-in counts under the account', async () => {
  const g = growthWorld({ gina: 'compare-miro', hal: 'direct' })
  const w = await world({
    funnel: (accountId, step, itemId) => g.growthStep(accountId, step, itemId),
    onIssued: ({ drive, userId }) => g.growthStep(userId, 'certificate-issued', certificateCourseKind(drive)),
  })
  await walk(w, { kind: 'guest', userId: 'gina' })
  await g.settle()
  assert.deepEqual(g.events('course-start').map((r) => r.source), ['compare-miro'], 'the guest\'s own row, as every guest step')
  assert.deepEqual(g.events('course-finish').map((r) => r.source), ['compare-miro'])
  assert.equal(g.events('certificate-issued').length, 0, 'no certificate for a guest')
  // the guest signs in to another account (learn.claimGuest then awardClaimed): the certificate is the account's
  await w.t.learn.attempts.claimGuest('gina', 'hal')
  await w.t.learn.progress.claimGuest('gina', 'hal')
  await w.svc.claimGuest('gina', 'hal')
  assert.equal(await w.svc.awardClaimed('hal'), 1)
  await g.settle()
  assert.deepEqual(g.events('certificate-issued').map((r) => [r.source, r.kind]), [['direct', ITEM]])
  assert.equal(g.events('course-start').length, 1, 'the enrollment that came over is not a second start')
})

test('growth: course-stop at each mark of different stops reached, once each, never for an agent', async () => {
  const g = growthWorld({ hal: 'show-hn', ada: 'direct' })
  const w = await world({ funnel: (accountId, step, report) => g.growthStep(accountId, step, report) })
  const hal = { kind: 'person', userId: 'hal' }
  const { tour, save } = await walk(w, hal)
  // back over stops already reached, and a heartbeat and a leave: nothing new
  await save(0)
  await save(3)
  await save(3, { stay: true })
  await save(2, { leave: true })
  await g.settle()
  const want = COURSE_STOP_MARKS.filter((n) => n <= tour.steps.length).map((n) => `stop-${n}`)
  const got = g.events('course-stop')
  assert.deepEqual(got.map((r) => r.kind), want, `one per mark up to ${tour.steps.length} stops`)
  assert.ok(got.every((r) => r.source === 'show-hn'))
  // an agent taking the course through the API is not a learner reaching stops
  const before = g.events('course-stop').length
  const agent = { kind: 'agent', userId: 'ada' }
  await w.svc.enroll(agent, { itemId: AI.slug })
  await w.svc.step(agent, { itemId: ITEM, stepId: tour.steps[0].id, stopId: tour.steps[0].id, event: 'open' })
  await g.settle()
  assert.equal(g.events('course-stop').length, before)
})

// 2026-12-13 (PROD): a guest is made when a visitor presses Start and opens its first stops at once; the page's report
// that makes the account's people row comes a moment later, and a step for an account with no row is not counted. A
// learner who opened 8 stops was counted from stop 7, and most had no course-start or course-stop at all. The report
// that makes the row now catches up (funnel-core.mjs catchUpCourses, enrollments reachedStops).
test('growth: a guest who opens stops before its people row exists is caught up when the row is made, once each', async () => {
  const stores = { events: memory(), days: memory(), people: memory() }
  let w = null
  const accounts = { gina: { createdAt: new Date(), isAnonymous: true } }
  const recorder = createGrowthFunnel({
    ...stores, on: () => true, log: { warn() {} },
    io: { account: async (id) => accounts[id] ?? null, state: async () => null, courseReached: (id) => w.svc.reachedStops(id) },
  })
  const calls = []
  w = await world({ funnel: (accountId, step, kind) => { calls.push(recorder.step({ userId: accountId, step, kind })) } })
  const events = (step) => [...stores.events.rows.values()].filter((r) => r.step === step)
  const gina = { kind: 'guest', userId: 'gina' }
  const state = await w.svc.enroll(gina, { itemId: AI.slug })
  const tour = state.slates.tour
  const save = courseSaver({ call: (input) => w.svc.step(gina, input), itemId: ITEM, tour, stepIds: state.script.steps.map((s) => s.id) })
  for (let i = 0; i < 6; i += 1) await save(i)
  await Promise.all(calls)
  assert.equal(events('course-start').length + events('course-stop').length, 0, 'no people row yet: nothing counted (the PROD loss)')
  assert.deepEqual(await w.svc.reachedStops('gina'), [{ itemId: ITEM, stops: 6 }])
  // the page's report with the guest's id makes the row: the start and stops 1 to 6 are counted then
  const since = new Date().toISOString().slice(0, 10)
  const out = await recorder.visit({ userId: 'gina', input: { source: 'chatgpt.com', first: true, since } })
  assert.deepEqual(events('course-start').map((r) => [r.kind, r.source]), [[ITEM, 'chatgpt.com']])
  assert.deepEqual(events('course-stop').map((r) => r.kind), ['stop-1', 'stop-2', 'stop-3', 'stop-4', 'stop-5', 'stop-6'])
  assert.ok(out.counted.includes('course-stop'))
  // from now on the server counts each new stop as it is opened; a later report counts nothing twice
  await save(6)
  await save(7)
  await Promise.all(calls)
  await recorder.visit({ userId: 'gina', input: { source: 'chatgpt.com', first: false, since } })
  assert.deepEqual(events('course-stop').map((r) => r.kind), ['stop-1', 'stop-2', 'stop-3', 'stop-4', 'stop-5', 'stop-6', 'stop-7', 'stop-8'])
  assert.equal(events('course-start').length, 1)
  // an account with no enrollments, or one that cannot be read, reports as before
  assert.deepEqual(await w.svc.reachedStops('nobody'), [])
  assert.deepEqual(await w.svc.reachedStops(''), [])
})

test('growth: a recorder that throws or fails never stops the course', async () => {
  for (const funnel of [() => { throw new Error('down') }, async () => { throw new Error('down') }]) {
    const w = await world({ funnel, onIssued: () => { throw new Error('down') } })
    const hal = { kind: 'person', userId: 'hal' }
    const { progress } = await walk(w, hal)
    assert.equal(progress.complete, true)
    assert.equal(w.t.certCollection.docs().length, 1, 'the certificate is still issued')
  }
})
