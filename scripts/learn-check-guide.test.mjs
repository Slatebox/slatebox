// After an attempt at a badge check that did not pass (owner 2026-12-25: "i need more guidance during these courses on
// the things I got wrong ... if they can simply retry then there is no true testing of knowledge"). The ransomware course
// as published, over the real enrollments, attempts, certificates and slates on in-memory stores. Held here:
//   - the stops to look at again, the short practice at each, and only then the next attempt (the wait after the third stays)
//   - other questions in the next attempt where the course has them, else the choices in another order
//   - every question's answer and reason after a pass, never before
//   - no answer gets out early: to a guest, a student, someone else, an agent, a second tab, an old page; each with a
//     control that finds the same words once they may be read
//   - what was there before keeps working: old attempts, issued badges, an older version, a copy's team exercise
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import 'slateboxjs/workshops/behaviour'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { gradeQuiz, readPlacements, validateWorkshop } from 'slateboxjs/workshops/model'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { answerOfBoard } from '../web/app/imports/api/common/learn/component-taking.mjs'
import { checkCard } from '../web/app/imports/api/common/learn/course-cards.mjs'
import { groupSecretKey } from '../web/app/imports/api/common/learn/course-script.mjs'
import { assessmentNarrative, assessmentVerdict, assessmentWords } from '../web/app/imports/api/common/learn/assessment.mjs'
import { COURSE_PACK_PREFIX, coursePackContent, seedCoursePack } from '../web/app/server/learn/course-pack.mjs'
import { createCoursePublisher } from '../web/app/server/learn/course-publish.mjs'
import { createCheckQuestions, createCompiledFallback } from '../web/app/server/learn/course-compiled.mjs'
import { checkSlateId, courseKey, createEnrollments } from '../web/app/server/learn/enrollments.mjs'
import { componentsOf } from '../web/app/server/learn/component-answers.mjs'
import { credentialInput, SAID_BETWEEN_ATTEMPTS } from '../web/app/server/learn/certificates.mjs'
import { createLearnKeys } from '../web/app/server/learn/keys.mjs'
import { createLearnSessions } from '../web/app/server/learn/sessions.mjs'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import learnCheckActions from '../web/app/server/actions/learn-check.mjs'
import { componentForm, formFor, laneOrder, poolProblems } from '../web/app/server/learn/check-guide.mjs'
import { slateBoards } from '../web/app/imports/api/common/slate-boards.mjs'
import { libraryCollection } from './library-test-stores.mjs'
import { lookBack as lookBackAt } from './learn-look-back.mjs'
import { world as certWorld } from './learn-test-world.mjs'

const HOUR = 3_600_000
const PUBLISHED = LIBRARY_COURSES.find((entry) => entry.slug === 'ransomware-tabletop')
// the same course before it had other questions of its own: most of what is held here is what every course does without
// them, and pooled() adds its own; the published one is played in "the published course asks its own other questions"
const RW = { ...PUBLISHED, steps: PUBLISHED.steps.map((s) => (s.questions ? { ...s, questions: s.questions.map(({ alternates, ...q }) => q) } : s)) }
const ITEM = COURSE_PACK_PREFIX + RW.slug
const CHECK = 'check-prepare'
const person = (userId) => ({ kind: 'person', userId })
const guest = (userId) => ({ kind: 'guest', userId })
const agent = (userId) => ({ kind: 'agent', userId, scopes: ['projects:read'] })
const store = (rows = []) => { const c = libraryCollection(rows); c.deleteMany ||= async () => ({ deletedCount: 0 }); return c }
const refusal = async (promise) => { try { await promise } catch (error) { return error } return null }

/** The course with other questions beside its true or false statement and its four choices, in words found nowhere else. */
function pooled() {
  const entry = structuredClone(RW)
  const check = entry.steps.find((s) => s.stepId === CHECK)
  for (const q of check.questions) {
    if (q.type === 'truefalse') q.alternates = [{ type: 'truefalse', prompt: 'Zebra statement about the same thing.', answer: !q.answer, explain: 'Zebra reason.', factId: q.factId }]
    if (q.type === 'single') q.alternates = [{ type: 'single', prompt: 'Zebra question about the same thing?', choices: ['Zebra one', 'Zebra two', 'Zebra three'], answer: 'Zebra two', explain: 'Zebra cause.', factId: q.factId }]
  }
  return entry
}

async function world({ entry = RW, questions = true, signing = false } = {}) {
  const t = await certWorld({ signing })
  const now = t.clock.now
  const slates = store(), events = store(), access = store(), presentations = store()
  const keyDocs = store(), responses = store(), versions = store(), secrets = store(), enrollments = store(), buildStore = store(), runs = store()
  const keys = createLearnKeys({ collection: keyDocs, now })
  let share = 0, key = 0, n = 0
  const publisher = createCoursePublisher({
    saveCore: createSlateSaveCore({ slates, events, now }), slates, access, presentations, keys, generateShareId: async () => 'sh' + String(share += 1).padStart(6, '0'),
    applyPlan: applyPlanToJSON, validate: validateWorkshop, linkTo: (id) => `https://app.test/canvas/${id}`, newKey: () => 'k' + (key += 1), now,
  })
  const items = t.libraryItems
  const report = await seedCoursePack({ items, versions, events: store(), secrets, newId: () => 'e' + (n += 1), now, courses: [entry], publisher })
  assert.deepEqual(report.failed, [])
  const sessions = createLearnSessions({ collection: runs, newId: () => 'run' + (n += 1), now })
  const compiledFallback = createCompiledFallback({ courses: [entry] })
  const svc = createEnrollments({
    enrollments, responses, items, versions, secrets, progress: t.learn.progress, attempts: t.learn.attempts, certificates: t.learn.certificates, buildStore, sessions,
    grade: { read: readPlacements, quiz: gradeQuiz }, now, appOrigin: () => 'https://app.example', presentations, compiledFallback, isReviewer: async (id) => id === 'owner',
    ...(questions && { checkQuestions: createCheckQuestions({ courses: [entry] }) }), rate: { count: 1e6, windowMs: 1 },
  })
  const version = await versions.findOne({ itemId: ITEM, n: 1 })
  const made = await compiledFallback(await items.findOne({ _id: ITEM }), version)
  const comps = componentsOf(made.content, made.secrets)
  const group = (path = CHECK) => [...comps.values()].filter((c) => c.role === 'era-check' && c.pathStepId === path)
  const mine = (key, path = CHECK) => t.learn.attempts.mine(checkSlateId(ITEM, path), 'main', { key })
  return { t, svc, items, versions, secrets, slates, presentations, keys, responses, enrollments, buildStore, sessions, group, comps, mine, version, tick: (ms) => t.clock.add(ms), now }
}

/** An answer to a component's board, right or wrong, from its key (the test may read it; nobody else may). */
function answerFor(c, right = true) {
  const rule = c.model.behaviour.rules.find((r) => r.kind === 'answer').questions[0]
  const key = c.keys[rule.keyRef]
  if (rule.type === 'estimate') return { t: 'values', at: { [c.model.cards[0].id]: right ? key.value : c.model.axis.max } }
  if (rule.type === 'tree') { const under = [...new Set(Object.values(key.parent))]; return { t: 'parents', parent: Object.fromEntries(Object.entries(key.parent).map(([id, p]) => [id, right ? p : under[(under.indexOf(p) + 1) % under.length]])) } }
  if (rule.type === 'slot') { const slots = Object.entries(key.slot); return { placements: slots.map(([laneId, cardId], i) => ({ laneId, cardId: right ? cardId : slots[(i + 1) % slots.length][1], index: 0 })) } }
  const stage = c.model.quiz.questions[0]
  if (key.lane) return { placements: [{ cardId: stage.cards[0], laneId: right ? key.lane : stage.lanes.find((l) => l !== key.lane), index: 0 }] }
  if (key.pairs) return { placements: Object.entries(key.pairs).map(([cardId, laneId], index) => ({ cardId, laneId: right ? laneId : stage.lanes[(stage.lanes.indexOf(laneId) + 1) % stage.lanes.length], index })) }
  throw new Error(`no answer for ${rule.type}`)
}
const respond = (w, who, c, answer) => w.svc.respond(who, { itemId: ITEM, componentId: c.id, answer })
/** One whole attempt; rights: right or not per board. → the last board's result. */
async function attempt(w, who, rights, path = CHECK, boards = w.group(path)) {
  let out
  for (const [i, c] of boards.entries()) out = await respond(w, who, c, answerFor(c, Array.isArray(rights) ? rights[i] : rights))
  return out
}
const card = (w, who, path = CHECK) => w.svc.checkCard(who, { itemId: ITEM, pathStepId: path })
const practice = (w, who, stopId, pick, path = CHECK) => w.svc.checkPractice(who, { itemId: ITEM, pathStepId: path, stopId, ...(pick !== undefined && { pick }) })
const lookBack = (w, who, path = CHECK) => lookBackAt(w.svc, who, ITEM, path)
const start = (w, who) => w.svc.enroll(who, { itemId: ITEM })

test('a missed attempt names its stops; the next attempt opens only once each was looked at again', async () => {
  for (const who of [guest('gina'), person('hal')]) {
    const w = await world()
    await start(w, who)
    const before = await card(w, who)
    assert.deepEqual([before.state, before.review, before.answers, before.last], ['ready', null, null, null])
    const out = await attempt(w, who, false)
    assert.equal(out.group.passed, false)
    const now = await card(w, who)
    assert.equal(now.state, 'review')
    assert.ok(now.review.stops.length >= 1 && now.review.stops.length <= 3)
    assert.equal(now.review.left, now.review.stops.length)
    assert.equal(now.last.attempt, 1)
    for (const stop of now.review.stops) { assert.ok(stop.title); assert.equal(stop.ask.choices.length, 3) }
    // no waiting, and no way past: from any board, and nothing is written
    const kept = JSON.stringify(w.responses.docs)
    for (const c of w.group()) {
      const refused = await refusal(respond(w, who, c, answerFor(c)))
      assert.deepEqual([refused?.status, refused?.code], [409, 'review_first'])
      assert.equal(refused.message, `Look again at ${now.review.left} ${now.review.left === 1 ? 'stop' : 'stops'} first: ${now.review.stops.map((s) => s.title).join(', ')}. Then attempt 2 opens. Reload this page to see ${now.review.left === 1 ? 'it' : 'them'}.`)
    }
    assert.equal(JSON.stringify(w.responses.docs), kept)
    assert.equal((await w.mine(who.kind === 'guest' ? 'guest:gina' : 'user:hal')).length, 1)
    // the practice: a wrong pick opens nothing, a right one does, one stop at a time
    for (const [i, stop] of now.review.stops.entries()) {
      const { right } = (await w.mine(who.kind === 'guest' ? 'guest:gina' : 'user:hal'))[0].review.stops.find((s) => s.stopId === stop.stopId).ask
      const left = now.review.stops.length - i
      for (const pick of [0, 1, 2].filter((n) => n !== right)) assert.deepEqual(await practice(w, who, stop.stopId, pick), { stopId: stop.stopId, right: false, done: false, left })
      assert.equal((await refusal(practice(w, who, stop.stopId, 3)))?.code, 'invalid_request')
      assert.equal((await refusal(practice(w, who, stop.stopId, undefined)))?.code, 'invalid_request', 'and being on the stop is not enough')
      assert.equal((await card(w, who)).review.left, left)
      assert.deepEqual(await practice(w, who, stop.stopId, right), { stopId: stop.stopId, right: true, done: true, left: left - 1 })
      if (i < now.review.stops.length - 1) assert.equal((await refusal(respond(w, who, w.group()[0], answerFor(w.group()[0]))))?.code, 'review_first')
    }
    assert.equal((await card(w, who)).state, 'ready')
    const passed = await attempt(w, who, true)
    assert.equal(passed.group.passed, true)
    assert.equal(passed.assessment.passed, true)
  }
})

test('a check with nothing missed, and one passed, hold nobody: no review after a pass, and practice never brings one back', async () => {
  const w = await world()
  const hal = person('hal')
  await start(w, hal)
  assert.equal((await attempt(w, hal, true)).group.passed, true)
  assert.equal((await attempt(w, hal, false)).group.passed, true, 'answered again after a pass is practice')
  const now = await card(w, hal)
  assert.deepEqual([now.state, now.review], ['passed', null])
  assert.equal((await refusal(practice(w, hal, 'x-during', 0)))?.code, 'nothing_to_review')
})

test('three missed attempts: the 24 hours stay; looking back is open meanwhile, and the next attempt needs both', async () => {
  const w = await world()
  const hal = person('hal')
  await start(w, hal)
  for (let i = 0; i < 3; i += 1) { await attempt(w, hal, false); if (i < 2) await lookBack(w, hal); w.tick(60_000) }
  const board = w.group()[0]
  assert.equal((await card(w, hal)).state, 'locked')
  assert.equal((await refusal(respond(w, hal, board, answerFor(board))))?.code, 'cool_off')
  w.tick(24 * HOUR)
  assert.equal((await refusal(respond(w, hal, board, answerFor(board))))?.code, 'review_first', 'the wait is over; the stops are still to look at')
  await lookBack(w, hal)
  assert.equal((await attempt(w, hal, true)).group.passed, true)
  // the other order: looked back during the wait
  const two = await world()
  await start(two, hal)
  for (let i = 0; i < 3; i += 1) { await attempt(two, hal, false); await lookBack(two, hal) }
  assert.equal((await refusal(respond(two, hal, board, answerFor(board))))?.code, 'cool_off')
  two.tick(24 * HOUR)
  assert.equal((await attempt(two, hal, true)).group.passed, true)
})

test('attempts made before these rules hold nobody back, and a version whose questions are gone still names its lessons', async () => {
  const w = await world()
  const hal = person('hal')
  await start(w, hal)
  await attempt(w, hal, false)
  const [old] = await w.mine('user:hal')
  delete old.review; delete old.rules; delete old.form
  for (const field of ['review', 'rules', 'form']) await w.t.learn.attempts.reviewed(old._id, { key: 'nobody' }, field)
  const docs = await w.mine('user:hal')
  for (const doc of docs) for (const field of ['review', 'rules', 'form']) delete doc[field]
  if ((await w.mine('user:hal'))[0].review === undefined) assert.equal((await card(w, hal)).state, 'ready')
  // no source for the questions (an older version of a built-in course): the boards' own words find the lessons
  const bare = await world({ questions: false })
  await start(bare, hal)
  await attempt(bare, hal, false)
  const now = await card(bare, hal)
  assert.equal(now.state, 'review')
  assert.ok(now.review.stops.length >= 1)
  await lookBack(bare, hal)
  assert.equal((await attempt(bare, hal, true)).group.passed, true)
})

test('a check missed before attempts were numbered: its answers are not the new attempt’s, on the page or in the grade', async () => {
  const w = await world()
  const ida = person('ida')
  await start(w, ida)
  await attempt(w, ida, false)
  const ids = w.group(CHECK).map((c) => c.id), rows = async () => (await w.responses.find({}).toArray()).filter((r) => ids.includes(r.componentId))
  for (const row of await rows()) { assert.ok(row.group, 'graded as a group'); await w.responses.updateOne({ _id: row._id }, { $unset: { attemptN: '' } }) }
  assert.ok((await rows()).every((r) => r.attemptN === undefined))
  const back = await w.svc.state(ida, { itemId: ITEM })
  assert.equal(back.assessments[CHECK].attempt, 2)
  assert.deepEqual(ids.filter((id) => back.components[id]), [], 'the new attempt starts empty: the card between two attempts shows, and Start attempt 2 starts it')
  await lookBack(w, ida)
  // the first answer of the new attempt is one answer, not a whole attempt made up with the old ones
  const boards = w.group(CHECK), first = await respond(w, ida, boards[0], answerFor(boards[0], true))
  assert.ok(!first.group?.complete)
  assert.equal((await w.svc.state(ida, { itemId: ITEM })).assessments[CHECK].attempt, 2, 'no attempt is used up')
  for (const b of boards.slice(1, -1)) await respond(w, ida, b, answerFor(b, true))
  assert.equal((await respond(w, ida, boards.at(-1), answerFor(boards.at(-1), true))).group.passed, true)
})

// ---- no answer gets out early ------------------------------------------------------------------------------------------

/** The words and numbers of a check's answers: every reason, and the fields a grade says them in. */
function answersOf(w, path = CHECK) {
  const reasons = w.group(path).flatMap((c) => Object.values(c.release?.explain || {}))
  assert.ok(reasons.length, 'the check gives reasons')
  return (value) => {
    const said = JSON.stringify(value)
    return [...reasons.filter((r) => said.includes(JSON.stringify(r).slice(1, -1))), ...['"truth"', '"ownCorrect"', '"heldTruth"', '"keyRef":"k-q1","lane"', '"right":true,"componentId"', '"factIds"', '"closerThanMost"'].filter((f) => said.includes(f)),
      ...(/"perQuestion":\[\{/.test(said) ? ['perQuestion'] : [])]
  }
}

test('nothing says an answer before the pass: a guest, a student, someone else, an agent, on every road; and the control finds them after it', async () => {
  const w = await world()
  const found = answersOf(w)
  const gina = guest('gina'), hal = person('hal'), bot = agent('hal'), eve = person('eve')
  for (const who of [gina, hal, eve]) await start(w, who)
  const heard = []
  const hear = async (promise) => { try { const out = await promise; heard.push(out); return out } catch (error) { heard.push({ code: error.code, message: error.message, details: error.details ?? null }); return null } }
  for (const who of [gina, hal]) {
    for (const [i, c] of w.group().entries()) {
      await hear(respond(w, who, c, answerFor(c, i > 0)))
      await hear(w.svc.state(who, { itemId: ITEM }))
      await hear(w.svc.tally(who, { itemId: ITEM, componentId: c.id }))
    }
    const now = await hear(card(w, who))
    // the statements themselves carry no mark of which one is right
    assert.deepEqual(Object.keys(now.review.stops[0].ask).sort(), ['choices', 'prompt'])
    await hear(w.svc.enroll(who, { itemId: ITEM, latest: true }))
    await hear(w.svc.recall(who, { itemId: ITEM }))
    await hear(w.svc.mine(who))
    await hear(w.svc.results(who, { itemId: ITEM }))
    for (let pick = 0; pick < 3; pick += 1) await hear(practice(w, who, now.review.stops[0].stopId, pick))
    await hear(respond(w, who, w.group()[0], answerFor(w.group()[0])))
  }
  for (const c of w.group()) { await hear(respond(w, bot, c, answerFor(c, false))); await hear(w.svc.tally(bot, { itemId: ITEM, componentId: c.id })) }
  await hear(w.svc.state(bot, { itemId: ITEM }))
  assert.equal((await refusal(card(w, bot)))?.code, 'forbidden', 'an agent gets no card')
  assert.equal((await refusal(practice(w, bot, 'x', 0)))?.code, 'forbidden')
  // someone else's card is their own: nothing of hal's attempt
  assert.deepEqual([(await hear(card(w, eve))).last, (await card(w, eve)).review], [null, null])
  assert.deepEqual(heard.flatMap((said, i) => found(said).map((f) => [i, f, JSON.stringify(said).slice(0, 700)])), [])
  assert.ok(heard.length > 30)
  // the control: the same search finds every reason once hal passed, on the card and nowhere before it
  await lookBack(w, hal)
  assert.equal((await attempt(w, hal, true)).group.passed, true)
  const after = await card(w, hal)
  assert.equal(after.state, 'passed')
  assert.ok(found(after).length >= w.group().length - 1, 'the search does find answers')
  assert.deepEqual(found(await card(w, gina)), [], 'hal passed, gina did not')
})

test('an estimate on a badge check gives no "closer than most" and no class spread before the pass; both come after it, and the owner sees the spread', async () => {
  const w = await world()
  const path = 'check-during'
  const estimate = w.group(path).find((c) => c.kind === 'estimate')
  for (const id of ['a1', 'a2', 'a3']) { await start(w, person(id)); await respond(w, person(id), estimate, answerFor(estimate, false)) }
  const hal = person('hal')
  await start(w, hal)
  const out = await respond(w, hal, estimate, answerFor(estimate))
  assert.equal(out.delight, undefined, 'a right estimate says nothing')
  assert.equal((await refusal(w.svc.tally(hal, { itemId: ITEM, componentId: estimate.id })))?.code, 'pass_first')
  await start(w, person('owner'))
  assert.ok((await w.svc.tally(person('owner'), { itemId: ITEM, componentId: estimate.id })).total >= 4)
  for (const c of w.group(path)) if (c !== estimate) await respond(w, hal, c, answerFor(c))
  assert.equal((await card(w, hal, path)).state, 'passed')
  // the control: with the check passed, the same calls say it
  assert.equal((await w.svc.tally(hal, { itemId: ITEM, componentId: estimate.id })).closerThanMost, true)
  assert.deepEqual((await respond(w, hal, estimate, answerFor(estimate))).delight, { closerThanMost: true })
})

test('a second tab: a board of the last attempt sent after it was graded is refused, and marks nothing', async () => {
  const w = await world()
  const hal = person('hal')
  await start(w, hal)
  const [first, ...others] = w.group()
  await respond(w, hal, first, answerFor(first, false))
  for (const c of others) await respond(w, hal, c, answerFor(c, false))
  assert.equal((await refusal(respond(w, hal, others.at(-1), answerFor(others.at(-1)))))?.code, 'review_first')
  assert.equal((await w.mine('user:hal')).length, 1)
  // looked back in one tab: the other tab's answer begins attempt 2, alone
  await lookBack(w, hal)
  const moved = await respond(w, hal, others.at(-1), answerFor(others.at(-1)))
  assert.deepEqual([moved.group.complete, moved.correct, moved.score], [false, null, undefined])
})

test('the slate’s own knowledge check calls grade no board of a course: they would mark one question at a time, without limit', async () => {
  const w = await world()
  const hal = { ...person('hal'), scopes: ['slates:read', 'slates:write'] }
  const built = createAppRegistry({ deps: { learn: { keys: w.keys, attempts: w.t.learn.attempts, enrollments: w.svc }, resolveSlateForUser: async (shareId) => ({ slate: await w.slates.findOne({ shareId }), canRead: true, canEdit: false }) } })
  const classic = w.group().filter((c) => c.model.quiz && !c.model.lanes.some((l) => l.station))
  assert.ok(classic.length >= 2)
  const placed = (id) => w.slates.docs.flatMap((s) => [['main', s.creative], ...Object.entries(s.boards || {})].map(([boardId, record]) => ({ s, boardId, record }))).find(({ record }) => record?.learn?.componentId === id)
  const graded = async (shareId, boardId, c) => {
    const open = (await built.run(hal, 'learn.startAttempt', { shareId, boardId })).body
    const sent = (await built.run(hal, 'learn.answer', { shareId, boardId, attemptId: open.attemptId, rev: open.rev, placements: answerFor(c, false).placements })).body
    return (await built.run(hal, 'learn.submit', { shareId, boardId, attemptId: sent.attemptId })).body
  }
  for (const c of classic) {
    const at = placed(c.id)
    assert.ok(at, `${c.id} is on a slate`)
    assert.equal((await refusal(graded(at.s.shareId, at.boardId, c)))?.code, 'no_key', `${c.id} was graded`)
    assert.equal((await refusal(graded(at.s.shareId, c.id, c)))?.code, 'invalid_request')
  }
  // the control: the same calls do grade a board whose answers they may read
  const { s, boardId } = placed(classic[0].id)
  await w.keys.set(s._id, boardId, classic[0].keys)
  assert.equal((await graded(s.shareId, boardId, classic[0])).score, 0)
})

test('the older whole-check road does not pass a check on some of its questions', async () => {
  const w = await world()
  const hal = person('hal')
  await start(w, hal)
  const step = w.version.content.script.steps.find((s) => s.kind === 'eraCheck' && s.pathStepId === CHECK)
  const board = w.version.content.steps[CHECK].slate.creative.model.workshop
  const keys = (await w.secrets.findOne({ _id: `${ITEM}:1` })).keys[CHECK]
  const placements = board.quiz.questions.map((q) => ({ cardId: q.cards[0], laneId: keys[`k-${q.qid}`].lane, index: 0 }))
  assert.ok(placements.length < w.group().length, 'that board holds only some of the questions')
  assert.equal((await refusal(w.svc.respond(hal, { itemId: ITEM, stepId: step.id, answer: { placements } })))?.code, 'answer_each_question')
  assert.equal((await card(w, hal)).state, 'ready')
})

test('an agent that answers a check as a whole hears how to go on, finds each question on the course slate, and answers them one by one', async () => {
  const w = await world()
  const hal = person('hal'), bot = agent('hal'), found = answersOf(w)
  await start(w, hal)
  const step = w.version.content.script.steps.find((s) => s.kind === 'eraCheck' && s.pathStepId === CHECK)
  const ids = w.group().map((c) => c.id)
  const whole = (who) => refusal(w.svc.respond(who, { itemId: ITEM, stepId: step.id, answer: { placements: [] } }))
  const told = await whole(bot)
  assert.deepEqual([told.status, told.code, told.details], [409, 'answer_each_question', { componentIds: ids }])
  assert.ok(told.message.includes(ids.join(', ')) && /learn\.respond once for each/.test(told.message), told.message)
  assert.match(told.message, /Ask your person first: an attempt counts as one of theirs, and yours earns no certificate\.$/)
  assert.equal((await whole(hal)).message, 'This check is answered one question at a time, on the course slate. Open the course to take it.')
  // the slates learn.course names have those boards, each under its componentId, and no answer
  const { slates } = await w.svc.state(bot, { itemId: ITEM })
  const named = Object.values(slates.slates).map((s) => w.slates.docs.find((doc) => doc.shareId === s.shareId))
  const boards = named.flatMap((slate) => slateBoards(slate))
  for (const id of ids) assert.equal(boards.filter((b) => b.learn?.componentId === id).length, 1, id)
  const said = JSON.stringify([told.message, told.details, slates, named])
  // (a board says that the truth is drawn once it is graded: "truth":true, never what it is)
  assert.deepEqual(found(JSON.parse(said.replaceAll('"truth":true', '"drawn":true'))), [])
  for (const c of w.group()) for (const key of Object.values(c.keys)) assert.ok(!said.includes(JSON.stringify(key).slice(1, -1)), c.id)
  let last
  for (const [i, componentId] of told.details.componentIds.entries()) last = await w.svc.respond(bot, { itemId: ITEM, stepId: step.id, componentId, answer: answerFor(w.group()[i]) })
  assert.deepEqual([last.group.checkStepId, last.group.answered, last.group.of, last.group.complete, last.group.passed], [step.id, ids.length, ids.length, true, false])
  assert.deepEqual(last.assessment.agent, { percent: 100, attempt: 1 }, 'it reached the pass mark, and passes nothing for its person')
})

// ---- whose attempt it is ------------------------------------------------------------------------------------------------

const attemptsOf = async (w, key = 'user:hal') => (await w.mine(key)).map((d) => [d.n, d.via, d.score === d.max])
const stepOf = async (w, who) => (await w.svc.state(who, { itemId: ITEM })).progress.steps.find((s) => s.stepId === CHECK)
const OWN_LINE = 'An agent answered this check: 100%. Take it yourself for the badge. You have 2 attempts left.'

test('a check an agent passed is not passed: no answer is shown to either, the card says whose it was, and the person\'s own attempt is open and counts', async () => {
  const w = await world(), hal = person('hal'), bot = agent('hal'), found = answersOf(w)
  await start(w, hal)
  const out = await attempt(w, bot, true)
  assert.deepEqual([out.correct, out.group.passed, out.group.percent, out.assessment.passed, out.assessment.left], [false, false, 100, false, 2])
  const now = await card(w, hal), state = await w.svc.state(hal, { itemId: ITEM })
  assert.deepEqual([now.state, now.answers, now.review, now.last.byAgent, now.assessment.agent], ['ready', null, null, true, { percent: 100, attempt: 1 }])
  for (const heard of [out, now, state, await w.svc.state(bot, { itemId: ITEM })]) assert.deepEqual(found(heard), [])
  assert.ok(w.group().every((c) => !state.components[c.id]), 'their own attempt starts empty')
  const shown = checkCard(now, { progress: state.progress })
  assert.deepEqual([shown.headline, shown.line, shown.rows, shown.wait.split('.')[0], shown.start], ['Your own try is open', OWN_LINE, [], 'Attempt 2 is ready', { label: 'Start attempt 2', open: true }])
  assert.deepEqual(await attemptsOf(w), [[1, 'agent', true]])
  assert.deepEqual([(await stepOf(w, hal)).done, (await stepOf(w, hal)).best.via], [false, 'agent'], 'a list of results says the same')
  // (the certificate, and the course owner's results)
  const course = { ...(await w.items.findOne({ _id: ITEM })).course, path: w.version.content.course?.path || RW.steps }
  const certify = async () => (await w.t.learn.certificates.certify({ drive: { _id: courseKey(ITEM), name: RW.title, libraryCourse: { itemId: ITEM } }, course: { ...course, path: course.path.map((p) => ({ ...p, slateId: checkSlateId(ITEM, p.stepId) })) }, learner: { userId: 'hal', guestId: null, key: 'user:hal' }, steps: {}, via: 'app' })).refused
  const results = async () => (await w.svc.results(person('owner'), { itemId: ITEM })).steps.find((s) => s.stepId === 'c-' + CHECK).passed
  assert.deepEqual([await certify(), await results()], ['agent_attempt', 0])
  // (a) their own right answers are an attempt of theirs, and pass it
  const mine = await attempt(w, hal, true)
  assert.deepEqual([mine.group.passed, mine.assessment.passed, mine.assessment.agent], [true, true, undefined])
  assert.deepEqual(await attemptsOf(w), [[1, 'agent', true], [2, 'app', true]])
  assert.equal((await stepOf(w, hal)).done, true)
  assert.notEqual(await certify(), 'agent_attempt')
  assert.ok(await results() > 0)
  const passed = await card(w, hal)
  assert.deepEqual([passed.state, passed.last.attempt, passed.last.byAgent, passed.answers.length], ['passed', 2, undefined, w.group().length])
  // from then on an agent's answers change nothing of it
  await attempt(w, bot, false)
  assert.deepEqual([(await card(w, hal)).state, (await attemptsOf(w)).length, (await stepOf(w, hal)).done], ['passed', 2, true])
})

test('one answer of an agent makes the attempt the agent\'s, whoever gave the last one; answered over by the person, it is theirs', async () => {
  const w = await world(), hal = person('hal'), bot = agent('hal'), boards = w.group()
  await start(w, hal)
  // (d) all but the last by the agent, the last by the person
  let out
  for (const [i, c] of boards.entries()) out = await respond(w, i < boards.length - 1 ? bot : hal, c, answerFor(c))
  assert.deepEqual([out.group.percent, out.group.passed, out.group.byAgent, out.assessment.passed], [100, false, true, false])
  assert.deepEqual([await attemptsOf(w), (await stepOf(w, hal)).done], [[[1, 'agent', true]], false])
  // (the strip, in the moment before the card comes)
  assert.equal(assessmentWords(out.assessment, { graded: assessmentVerdict({ state: 'submitted', group: out.group }) }), 'An agent answered this check: 100%. Take it yourself for the badge. 2 attempts left.')
  // the other way around: the agent answers over one the person had answered
  for (const c of boards.slice(0, -1)) await respond(w, hal, c, answerFor(c))
  await respond(w, bot, boards[0], answerFor(boards[0]))
  assert.equal((await respond(w, hal, boards.at(-1), answerFor(boards.at(-1)))).group.passed, false)
  assert.deepEqual((await attemptsOf(w)).at(-1), [2, 'agent', true])
  // and the person over the agent's, before the last one: answered whole themselves
  await respond(w, bot, boards[0], answerFor(boards[0], false))
  for (const c of boards) out = await respond(w, hal, c, answerFor(c))
  assert.deepEqual([out.group.passed, (await attemptsOf(w)).at(-1)], [true, [3, 'app', true]])
})

test('once its learner passed it, an agent\'s practice leaves the owner\'s results, and the score shown is their own', async () => {
  const entry = structuredClone(RW)
  entry.steps.find((s) => s.stepId === CHECK).passMark = 30
  const w = await world({ entry }), hal = person('hal'), bot = agent('hal'), boards = w.group()
  await start(w, hal)
  await attempt(w, bot, true)
  await attempt(w, hal, boards.map((c, i) => i > 0))
  const { best, done } = await stepOf(w, hal)
  assert.deepEqual([(await card(w, hal)).state, done, best.via, best.score < best.max], ['passed', true, 'app', true], 'theirs, though the agent had more points')
  const results = async () => { const { steps, people } = await w.svc.results(person('owner'), { itemId: ITEM }); return { steps, people } }
  const before = await results()
  assert.ok(before.steps.find((step) => step.stepId === 'c-' + CHECK).passed > 0)
  for (const right of [true, false]) {
    await attempt(w, bot, right)
    const after = await results(), marks = ({ steps, people }) => JSON.stringify([steps.map(({ stepId, passed }) => [stepId, passed]), people.map(({ answers, percent }) => [percent, Object.entries(answers).map(([id, { correct }]) => [id, correct])])])
    assert.equal(marks(after), marks(before))
  }
})

test('a person and their agent who answer in the same moment: everybody hears what was kept', async () => {
  const kept = new Set()
  for (let wait = 0; wait <= 48; wait += 2) {
    const w = await world(), hal = person('hal'), bot = agent('hal'), boards = w.group()
    await start(w, hal)
    for (const c of boards.slice(0, -1)) await respond(w, hal, c, answerFor(c))
    const late = async () => { for (let i = 0; i < wait; i += 1) await null; return respond(w, bot, boards[0], answerFor(boards[0])) }
    const [mine] = await Promise.allSettled([respond(w, hal, boards.at(-1), answerFor(boards.at(-1))), late()])
    const now = await card(w, hal), state = await w.svc.state(hal, { itemId: ITEM }), passed = now.state === 'passed'
    kept.add((await attemptsOf(w))[0]?.[1])
    if (mine.value?.group.complete) assert.equal(mine.value.group.passed, passed, `told, ${wait}`)
    // (an answer of the agent that came just after the pass is one not graded, never one that did not pass)
    if (passed) assert.ok(boards.every((c) => state.components[c.id] && state.components[c.id].correct !== false && state.components[c.id].group?.passed !== false), `their rows, ${wait}`)
    else assert.ok(boards.every((c) => state.components[c.id]?.group?.passed !== true), `their rows, ${wait}`)
  }
  assert.deepEqual([...kept].filter(Boolean).sort(), ['agent', 'app'], 'both orders were played')
})

test('the limits stay: an agent\'s attempts use the person\'s up, and one that reached the pass mark leaves them their own', async () => {
  const w = await world(), hal = person('hal'), bot = agent('hal')
  await start(w, hal)
  for (let i = 0; i < 2; i += 1) { await attempt(w, bot, false); await lookBack(w, hal) }
  assert.match(checkCard(await card(w, hal)).line, /^An agent answered this check: 0%\. The pass mark is 80%\. You have 1 attempt left\.$/)
  const third = await attempt(w, bot, true)
  assert.deepEqual([third.assessment.locked, third.assessment.used, third.assessment.left], [false, 2, 1])
  const missed = await attempt(w, hal, false)
  assert.deepEqual([missed.assessment.locked, missed.assessment.left, missed.assessment.agent], [true, 0, undefined], 'missed by the person: the wait is as long as ever')
  assert.equal((await refusal(attempt(w, hal, true)))?.code, 'cool_off')
  w.tick(24 * HOUR)
  await lookBack(w, hal)
  assert.equal((await attempt(w, hal, true)).group.passed, true)
})

test('what the server before this one kept: an agent\'s pass is no pass, and an attempt begun there is finished here', async () => {
  const w = await world(), hal = person('hal'), bot = agent('hal'), found = answersOf(w), boards = w.group()
  await start(w, hal)
  await attempt(w, bot, true)
  // as it was kept: every row says the group passed, with its truth given; then the person answered one again, as practice
  for (const row of w.responses.docs.filter((r) => r.attemptN)) await w.responses.updateOne({ _id: row._id }, { $set: { correct: true, group: { ...row.group, passed: true }, release: { ...boards.find((c) => c.id === row.componentId).release, truth: row.heldTruth } } })
  assert.equal((await w.svc.results(person('owner'), { itemId: ITEM })).steps.find((step) => step.stepId === 'c-' + CHECK).passed, 0)
  const one = w.responses.docs.find((r) => r.componentId === boards[0].id)
  await w.responses.updateOne({ _id: one._id }, { $set: { via: 'app', attemptN: 2 } })
  const state = await w.svc.state(hal, { itemId: ITEM })
  assert.deepEqual([(await card(w, hal)).state, found(state), boards.filter((c) => state.components[c.id]).length], ['ready', [], 0])
  for (const [i, c] of boards.entries()) assert.equal((await respond(w, hal, c, answerFor(c))).group.answered, i + 1, 'practice is no answer of the new attempt')
  assert.deepEqual(await attemptsOf(w), [[1, 'agent', true], [2, 'app', true]])
  // an attempt of the person's own, half done there (rows as they are kept on both)
  const v = await world(), ina = person('ina')
  await start(v, ina)
  await respond(v, ina, v.group()[0], answerFor(v.group()[0]))
  const row = v.responses.docs.find((r) => r.attemptN)
  assert.deepEqual([row.via, row.attemptN, row.group], ['app', 1, undefined])
  let out
  for (const c of v.group().slice(1)) out = await respond(v, ina, c, answerFor(c))
  assert.equal(out.group.passed, true)
})

test('a guest\'s answers brought into an account: with the account\'s own they are the person\'s, with its agent\'s the agent\'s', async () => {
  for (const [last, passed] of [[person('ann'), true], [agent('ann'), false]]) {
    const w = await world(), gina = guest('gina'), ann = person('ann'), boards = w.group()
    await start(w, gina)
    await start(w, ann)
    for (const c of boards.slice(0, -1)) await respond(w, gina, c, answerFor(c))
    await w.t.learn.attempts.claimGuest('gina', 'ann')
    await w.t.learn.progress.claimGuest('gina', 'ann')
    await w.svc.claimGuest('gina', 'ann')
    const out = await respond(w, last, boards.at(-1), answerFor(boards.at(-1)))
    assert.deepEqual([out.group.complete, out.group.passed], [true, passed])
    assert.deepEqual(await attemptsOf(w, 'user:ann'), [[1, passed ? 'app' : 'agent', true]])
  }
})

test('on a later attempt with other questions an agent hears that only its person can take it', async () => {
  const w = await world({ entry: pooled() }), hal = person('hal'), bot = agent('hal')
  await start(w, hal)
  await attempt(w, hal, false)
  await lookBack(w, hal)
  const step = w.version.content.script.steps.find((s) => s.kind === 'eraCheck' && s.pathStepId === CHECK)
  const whole = await refusal(w.svc.respond(bot, { itemId: ITEM, stepId: step.id, answer: { placements: [] } }))
  assert.deepEqual([whole.code, whole.message], ['answer_each_question', 'This check is answered one question at a time. This attempt asks other questions than the course slate shows, and only your person can take it, in the course.'])
  const other = (await card(w, hal)).boards.find((b) => b.form), c = w.group().find((g) => g.id === other.componentId)
  const words = async (who) => (await refusal(respond(w, who, c, answerFor(c)))).message
  assert.deepEqual([await words(bot), await words(hal)], ['This attempt asks other questions than the course slate shows, and only your person can take it, in the course.', 'This attempt asks another question here. Reload this page to see it.'])
})

// ---- other questions ----------------------------------------------------------------------------------------------------

test('a course with other questions asks them in the next attempt; what the first one asked no longer answers it', async () => {
  const entry = pooled()
  const w = await world({ entry })
  // nothing of them where anyone can read: the published version, its slates, its presentation
  const open = [w.versions.docs, w.slates.docs, w.presentations.docs, await w.items.find({}).toArray()]
  assert.ok(!open.some((docs) => JSON.stringify(docs).includes('Zebra')), 'the other questions stay on the server')
  assert.ok(JSON.stringify(coursePackContent(RW).content).length > 1000 && JSON.stringify(entry).includes('Zebra'), 'the control: the search does find them in the source')
  const hal = person('hal'), bot = agent('hal')
  await start(w, hal)
  assert.ok(!JSON.stringify([await card(w, hal), await w.svc.state(hal, { itemId: ITEM })]).includes('Zebra'), 'nor before the attempt that asks them')
  await attempt(w, hal, false)
  assert.ok(!JSON.stringify(await card(w, hal)).includes('Zebra'), 'nor while there are stops to look at')
  await lookBack(w, hal)
  const now = await card(w, hal)
  const other = now.boards.filter((b) => b.form)
  assert.equal(other.length, 2)
  assert.ok(other.every((b) => b.prompt.includes('Zebra') && b.model.quiz))
  assert.ok(!/Zebra (reason|cause)|"answer":(true|false|"Zebra)|"lane":/.test(JSON.stringify(now)), 'its board says neither its answer nor its reason')
  // an old page, a second tab, or an agent still showing the first question
  for (const who of [hal, bot]) for (const b of other) {
    const c = w.group().find((g) => g.id === b.componentId)
    const refused = await refusal(respond(w, who, c, answerFor(c)))
    assert.deepEqual([refused?.status, refused?.code], [409, 'other_question'])
  }
  assert.equal((await w.mine('user:hal')).length, 1)
  // answered on its own board, and graded against its own answer: the first question's answer is wrong here
  const boards = w.group().map((c) => {
    const b = other.find((o) => o.componentId === c.id)
    if (!b) return c
    const lane = b.prompt.includes('statement') ? (entry.steps.find((s) => s.stepId === CHECK).questions.find((q) => q.type === 'truefalse').answer ? 'c2' : 'c1') : 'c2'
    return { ...c, model: b.model, keys: { [b.model.behaviour.rules.find((r) => r.kind === 'answer').questions[0].keyRef]: { lane } } }
  })
  const passed = await attempt(w, hal, true, CHECK, boards)
  assert.equal(passed.group.passed, true)
  const after = await card(w, hal)
  assert.deepEqual(after.answers.filter((a) => a.prompt.includes('Zebra')).map((a) => [a.right, a.reason, a.missedIn]).sort((a, b) => (a[1] < b[1] ? -1 : 1)), [[['Zebra two'], 'Zebra cause.', []], [[lane2(entry)], 'Zebra reason.', []]])
  assert.equal(after.answers.filter((a) => a.missedIn.includes(1) && !a.prompt.includes('Zebra')).length, 3, 'and the first attempt’s questions, missed then')
  assert.ok(after.answers.every((a) => Boolean(a.earlier) === (a.missedIn.includes(1) && other.some((o) => o.componentId === a.componentId) && !a.prompt.includes('Zebra'))), 'the ones the pass did not ask say so')
  // after the pass the same boards stay
  assert.equal((await card(w, hal)).boards.filter((b) => b.form).length, 2)
})
const lane2 = (entry) => (entry.steps.find((s) => s.stepId === CHECK).questions.find((q) => q.type === 'truefalse').answer ? 'False' : 'True')

test('the published course asks its own other questions: the second attempt and the third each pass on their own answers', async () => {
  const w = await world({ entry: PUBLISHED })
  const ann = person('ann')
  await start(w, ann)
  // which question an answer and its truth are of: the slate's own board refuses the truth of another one
  const ofItsOwn = async (path, n, i) => {
    const step = PUBLISHED.steps.find((s) => s.stepId === path), slates = w.group(path)[i], at = `${path}, attempt ${n}, ${slates.id}`
    const saved = (await w.svc.state(ann, { itemId: ITEM })).components[slates.id]
    assert.ok(saved, at)
    assert.equal(answerOfBoard(componentForm(slates, { step, questions: step.questions, picks: formFor(step.questions, n), index: i }), saved), saved, at)
    assert.equal(answerOfBoard(slates, saved), n === 1 ? saved : null, `${at}: on the slate's own question`)
    return saved
  }
  for (const step of PUBLISHED.steps.filter((s) => s.kind === 'check')) {
    const path = step.stepId
    const asked = (n) => w.group(path).map((c, index) => componentForm(c, { step, questions: step.questions, picks: formFor(step.questions, n), index }))
    const last = path === CHECK ? 3 : 2
    for (let n = 1; n <= last; n += 1) {
      const now = await card(w, ann, path)
      assert.deepEqual(now.boards.map((b) => b.prompt).filter(Boolean), n === 1 ? [] : step.questions.map((q) => q.alternates[n - 2].prompt), `${path}, attempt ${n}`)
      await respond(w, ann, asked(n)[0], answerFor(asked(n)[0], n === last))
      await ofItsOwn(path, n, 0)
      const out = await attempt(w, ann, n === last, path, asked(n))
      assert.equal(out.group.passed, n === last, `${path}, attempt ${n}`)
      if (n === last) for (const i of asked(n).keys()) assert.ok((await ofItsOwn(path, n, i)).release, `${path}, attempt ${n}: its reason is there`)
      if (n < last) await lookBack(w, ann, path)
    }
    assert.ok((await card(w, ann, path)).answers.length >= step.questions.length * last, 'then every question of every attempt has its answer')
  }
})

test('the player draws a saved answer only on the board that asks its question: as the course opens, and once the card names the question', () => {
  const player = readFileSync(new URL('../web/app/imports/ui/components/learn/CourseSlatePlayer.jsx', import.meta.url), 'utf8')
  assert.match(player, /const saved = Object\.fromEntries\(boards\.map\(\(b\) => \[b\.id, answerOfBoard\(b, componentsRef\.current\[b\.id\]\)\]\)\)/)
  assert.match(player, /if \(answerOfBoard\(b, mine\) && Array\.isArray\(mine\.placements\)/)
  assert.match(player, /const saved = mine && \(card\.assessment\.passed \|\| !gradedWhole\(mine\)\) \? answerOfBoard\(b, mine\) : null/)
  // an answer given now is kept with its question too
  assert.match(player, /\.\.\.answer, form: specs\.current\.get\(id\)\?\.form \|\| null,/)
  const first = { id: 'b', form: null }, other = { id: 'b', form: '1' }
  assert.equal(answerOfBoard(first, { form: '1' }), null)
  assert.equal(answerOfBoard(other, {}), null)
  assert.equal(answerOfBoard(first, null), null)
  assert.deepEqual([answerOfBoard(first, { correct: true }), answerOfBoard(other, { form: '1' })], [{ correct: true }, { form: '1' }])
})

test('the author’s other questions are checked: the same kind, the same facts, whole; leaving them out is fine', () => {
  const q = { type: 'truefalse', prompt: 'One.', answer: true, factId: 'a-f1' }
  assert.deepEqual(poolProblems(q, 'Check'), [])
  assert.deepEqual(poolProblems({ ...q, alternates: [{ ...q, prompt: 'Two.' }] }, 'Check'), [])
  assert.match(poolProblems({ ...q, alternates: [{ ...q, factId: 'b-f1' }] }, 'Check')[0], /the same facts or sources/)
  assert.match(poolProblems({ ...q, alternates: [{ type: 'single', prompt: 'x', choices: ['a', 'b'], answer: 'a', factId: 'a-f1' }] }, 'Check')[0], /of the same kind/)
  assert.match(poolProblems({ ...q, alternates: [{ type: 'truefalse', prompt: 'Two.', factId: 'a-f1' }] }, 'Check')[0], /true or false/)
  assert.match(poolProblems({ ...q, alternates: [] }, 'Check')[0], /list of 1 to/)
  // a question whose columns the board refuses would leave the last question's board on the page under its own words
  const pairs = (names) => ({ type: 'match', prompt: names.join(' '), targets: names, pairs: names.map((target, i) => ({ item: `Item ${i + 1}`, target })), factId: 'a-f1' })
  assert.deepEqual(poolProblems({ ...pairs(['One', 'Two']), alternates: [pairs(['Three', 'Four'])] }, 'Check'), [])
  assert.match(poolProblems({ ...pairs(['One', 'Two']), alternates: [pairs(['<<<<<<< HEAD', '>>>>>>>'])] }, 'Check')[0], /plain text/)
  assert.deepEqual([1, 2, 3, 4].map((n) => formFor([{ alternates: [1, 2] }, {}], n)), [[0, 0], [1, 0], [2, 0], [0, 0]])
  const entry = pooled()
  entry.steps.find((s) => s.stepId === CHECK).questions.find((x) => x.alternates).alternates[0].factId = 'nowhere-f9'
  assert.throws(() => coursePackContent(entry), /has problems/)
})

test('a broken other question in a course an older server kept: the next attempt asks the first one again, and nothing stops', async () => {
  const q = { type: 'truefalse', prompt: 'One.', answer: true, factId: 'a-f1' }, good = { ...q, prompt: 'Two.' }, broken = { type: 'truefalse', prompt: 'Two.', factId: 'a-f1' }
  const entry = structuredClone(RW), check = entry.steps.find((s) => s.stepId === CHECK)
  check.questions = [{ ...q, alternates: [good] }, { ...q, alternates: [good, broken] }]
  const of = createCheckQuestions({ courses: [] }), version = { n: 1, content: {} }
  const kept = await of({ _id: 'somebodys', origin: 'user' }, version, { entry }, CHECK)
  assert.deepEqual(kept.questions.map((one) => one.alternates), [[good], undefined])
  assert.deepEqual(formFor(kept.questions, 2), [1, 0])
  const step = kept.step, script = { [groupSecretKey(step.id)]: { questions: check.questions } }
  const bare = await of({ _id: 'somebodys', origin: 'user' }, { n: 1, content: { script: { steps: [step] } } }, { script }, CHECK)
  assert.deepEqual(bare.questions.map((one) => one.alternates), [[good], undefined])
})

test('without other questions the choices stand in another order each time; true and false and an order’s places keep theirs', () => {
  const board = (type, lanes) => ({ quiz: { questions: [{ qid: 'q1', lanes, cards: ['x'] }] }, behaviour: { rules: [{ kind: 'answer', questions: [{ qid: 'q1', type, keyRef: 'k' }] }] } })
  const lanes = ['c1', 'c2', 'c3', 'c4']
  let last = lanes
  assert.deepEqual(laneOrder(board('single', lanes), 1, 's').q1, lanes)
  for (let n = 2; n <= 6; n += 1) {
    const next = laneOrder(board('single', lanes), n, 's').q1
    assert.notDeepEqual(next, last)
    assert.deepEqual([...next].sort(), lanes)
    assert.deepEqual(laneOrder(board('single', lanes), n, 's').q1, next, 'the same on every redraw')
    last = next
  }
  assert.deepEqual(laneOrder(board('truefalse', ['c1', 'c2']), 3, 's'), {})
  assert.deepEqual(laneOrder(board('order', lanes), 3, 's'), {})
})

// ---- after the pass ------------------------------------------------------------------------------------------------------

test('after a pass every question has its right answer in words and its reason, and says which attempts missed it', async () => {
  const w = await world()
  const hal = person('hal')
  await start(w, hal)
  await attempt(w, hal, [false, false, true])
  await lookBack(w, hal)
  await attempt(w, hal, true)
  const { answers, last, boards } = await card(w, hal)
  const questions = RW.steps.find((s) => s.stepId === CHECK).questions
  assert.deepEqual(answers.map((a) => a.prompt), questions.map((q) => q.prompt))
  assert.deepEqual(answers.map((a) => a.reason), questions.map((q) => q.explain))
  assert.deepEqual(answers.map((a) => a.missedIn), [[1], [1], []])
  assert.equal(last.attempt, 2)
  assert.ok(boards.every((b) => !b.model))
  for (const [i, q] of questions.entries()) {
    if (q.type === 'truefalse') assert.deepEqual(answers[i].right, [q.answer ? 'True' : 'False'])
    if (q.type === 'single') assert.deepEqual(answers[i].right, [typeof q.answer === 'number' ? q.choices[q.answer] : q.answer])
    if (q.type === 'slot') assert.deepEqual(answers[i].right, q.slots.map((s, n) => `${s.label || `Step ${n + 1}`}: ${q.pieces.find((p) => p.slot === s.id).label}`))
  }
  // the kinds of the other checks say theirs too, and never an empty line
  for (const path of ['check-during', 'check-after']) { await attempt(w, hal, true, path); for (const a of (await card(w, hal, path)).answers) assert.ok(a.right.length && a.right.every((line) => line.trim() && !/undefined|: $/.test(line)), `${path}: ${JSON.stringify(a.right)}`) }
})

test('a new badge says the lessons were named; one with an attempt from before says what it always did', async () => {
  const said = async (old) => {
    const w = await world({ signing: true })
    const hal = person('hal')
    await start(w, hal)
    for (const path of ['check-prepare', 'check-during', 'check-after']) {
      await attempt(w, hal, false, path)
      if (old && path === 'check-prepare') await w.t.learn.attempts.submit({ _id: checkSlateId(ITEM, path) }, { userId: 'hal', guestId: null, key: 'user:hal' }, { attemptId: (await w.t.learn.attempts.start({ _id: checkSlateId(ITEM, path), shareId: null }, 'main', { userId: 'hal', guestId: null, key: 'user:hal' }, { counted: true }))._id, boardId: 'main' }, async () => ({ score: 0, max: 5, perQuestion: [], keyRev: 1 }))
      w.tick(1000)
      await lookBack(w, hal, path)
      await attempt(w, hal, true, path)
    }
    const course = { ...w.version.content.course, version: 1, path: w.version.content.course.path.filter((s) => s.kind === 'check').map((s) => ({ ...s, slateId: checkSlateId(ITEM, s.stepId) })) }
    const steps = (await w.t.learn.progress.get(courseKey(ITEM), { userId: 'hal', key: 'user:hal' })).steps
    const out = await w.t.learn.certificates.certify({ drive: { _id: courseKey(ITEM), name: RW.title, libraryCourse: { itemId: ITEM } }, course, learner: { userId: 'hal', guestId: null, key: 'user:hal' }, steps, via: 'app' })
    const row = await w.t.store.byId(out.certificate.certificateId)
    return { row, text: credentialInput(row, null, { verifyUrl: 'https://app.example/verify/r1' }).achievement?.criteria?.narrative }
  }
  const fresh = await said(false)
  assert.ok(fresh.row.checks.every((c) => c.review === true))
  assert.ok(fresh.text.includes(SAID_BETWEEN_ATTEMPTS))
  assert.ok(!fresh.text.includes('say only the score'), 'which would no longer be true')
  const old = await said(true)
  assert.equal(old.row.checks.filter((c) => c.review).length, 2)
  assert.ok(old.text.includes('Badge checks give no hints and say only the score until they are passed.'))
  // an issued badge's own text, word for word
  assert.equal(assessmentNarrative({ criteria: 'C.', checks: [{ passMark: 80, attempts: 3, coolOffHours: 24 }] }), 'C. Each of the 1 knowledge check was passed at 80% or more, graded on the server. Badge checks give no hints and say only the score until they are passed. At most 3 attempts, then a 24-hour wait before the next attempts. Taken by the holder, never by an agent. Every attempt is kept on the server.')
})

// ---- a guest who signs up, a team ------------------------------------------------------------------------------------------

test('a guest who signs up between a missed attempt and the next keeps the stops, and what was done of them', async () => {
  const w = await world()
  const gina = guest('gina'), hal = person('hal')
  await start(w, gina)
  await attempt(w, gina, false, 'check-after')
  const before = await card(w, gina, 'check-after')
  const [first] = before.review.stops
  for (let pick = 0; pick < 3; pick += 1) if ((await practice(w, gina, first.stopId, first.ask ? pick : undefined, 'check-after').catch(() => ({}))).done) break
  await w.t.learn.attempts.claimGuest('gina', 'hal')
  await w.t.learn.progress.claimGuest('gina', 'hal')
  await w.svc.claimGuest('gina', 'hal')
  const after = await card(w, hal, 'check-after')
  assert.deepEqual(after.review.stops.map((s) => [s.stopId, s.done]), before.review.stops.map((s, i) => [s.stopId, i === 0]))
  assert.equal(after.last.attempt, 1)
  await lookBack(w, hal, 'check-after')
  assert.equal((await attempt(w, hal, true, 'check-after')).group.passed, true)
})

test('an agent’s missed attempt names stops too, and only the person opens the next one', async () => {
  const w = await world()
  await start(w, person('hal'))
  await attempt(w, agent('hal'), false)
  assert.equal((await refusal(respond(w, agent('hal'), w.group()[0], answerFor(w.group()[0]))))?.code, 'review_first')
  await lookBack(w, person('hal'))
  assert.equal((await attempt(w, person('hal'), true)).group.passed, true)
})

test('a team exercise run in a copy counts in the library course for everyone credited, when enough took part', async () => {
  const w = await world()
  const TEAM = RW.steps.find((s) => s.kind === 'exercise' && s.required !== false).stepId
  const credited = async (who) => Boolean((await w.t.learn.progress.get(courseKey(ITEM), who.kind === 'guest' ? { key: 'guest:' + who.userId, guestId: who.userId, userId: null } : { key: 'user:' + who.userId, userId: who.userId, guestId: null }))?.steps?.[TEAM]?.credited)
  const learnerOf = (who) => (who.kind === 'guest' ? { userId: null, guestId: who.userId, key: 'guest:' + who.userId } : { userId: who.userId, guestId: null, key: 'user:' + who.userId })
  const copy = async (id, from = ITEM) => w.buildStore.insertOne({ _id: id, steps: Object.fromEntries(RW.steps.map((s) => [s.stepId, { fromLibrary: from }])), rev: 1 })
  /** A run in a copy: each person joins and takes part; the copy credits them, as learn.exercise.close does. */
  const run = async (id, people, { tell = true } = {}) => {
    const { session: { _id } } = await w.sessions.open({ slate: { _id: 's-' + id, shareId: 'x' + id }, projectId: id, stepId: TEAM, format: 'incident-tabletop', facilitatorId: people[0].userId })
    for (const who of people) await w.sessions.join(_id, { userId: who.userId, guest: who.kind === 'guest' })
    w.tick(200_000)
    const out = await w.sessions.close(_id, { moves: Object.fromEntries(people.map((p) => [p.userId, 3])) })
    assert.equal(out.credited.length, people.length)
    for (const who of people) await w.t.learn.progress.update(id, learnerOf(who), (m) => ({ steps: { ...m.steps, [TEAM]: { credited: true } } }), { limit: false })
    if (tell) await w.svc.creditTeam({ projectId: id, stepId: TEAM, credited: out.credited })
  }
  const hal = person('hal'), gina = guest('gina'), bea = person('bea'), cy = person('cy')
  await start(w, hal); await start(w, gina)
  await copy('copy1')
  await run('copy1', [hal, gina])
  assert.deepEqual([await credited(hal), await credited(gina)], [true, true])
  // alone is no team: not at the end of the run, not when the course opens, not when it is started later
  await copy('copy2')
  await start(w, bea)
  await run('copy2', [bea])
  await w.svc.state(bea, { itemId: ITEM })
  await copy('copy3')
  await run('copy3', [cy])
  await start(w, cy)
  assert.deepEqual([await credited(bea), await credited(cy)], [false, false])
  // a run that ended before: counted as the course opens, for a learner and for one who starts it later
  await copy('copy4')
  const dan = person('dan')
  await run('copy4', [bea, dan], { tell: false })
  await w.svc.state(bea, { itemId: ITEM })
  await start(w, dan)
  assert.deepEqual([await credited(bea), await credited(dan)], [true, true])
  // another course's copy counts for that course only
  await copy('copy5', 'builtin-course-other')
  const eli = person('eli')
  await start(w, eli)
  await run('copy5', [eli, hal])
  assert.equal(await credited(eli), false)
})

test('the two new calls are the course player’s: for a person or a guest, no tool, no REST route', () => {
  assert.deepEqual(learnCheckActions.map((a) => a.id), ['learn.checkCard', 'learn.checkPractice'])
  for (const action of learnCheckActions) {
    assert.deepEqual([...action.principals].sort(), ['guest', 'person'])
    assert.equal(action.tool ?? null, null)
    assert.equal(action.mounts.http ?? null, null)
    assert.equal(action.mounts.ddp, true)
  }
})
