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
async function world() {
  const t = await certificateWorld({ signing: false })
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
    now, appOrigin: () => 'https://app.example', presentations, compiledFallback: createCompiledFallback({ courses: [AI] }),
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
  const said = claimAction({ progress: after.progress, criteria: after.course.badge.criteria, path: after.course.path })
  assert.match(String(said.open || ''), /^https?:\/\//, 'Claim your badge opens the certificate')
  const finale = state.script.steps.find((s) => s.kind === 'finale')
  assert.equal(finale.body, after.course.badge.criteria, 'the finale card says the badge criteria')
})

test('before the badge: Claim quotes the badge criteria (the finale card words), the meter\'s percent and the next step left', async () => {
  const w = await world()
  const ann = { kind: 'person', userId: 'ann' }
  const state = await w.svc.enroll(ann, { itemId: AI.slug })
  const said = claimAction({ progress: state.progress, criteria: state.course.badge.criteria, path: state.course.path })
  assert.ok(said.say.includes(`"${state.course.badge.criteria}"`), said.say)
  assert.match(said.say, /You are 0% of the way there\. Next: /)
  assert.doesNotMatch(said.say, /Finish every lesson/)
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
  assert.equal(claimAction({ progress, guest: true }).signup, true, 'a guest is asked to make a free account')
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
