// Coming back to a course (Slatebox Learn, public courses u08) on the course-is-a-slate design: a quick recall at +3 and
// +10 days from the learner's own check answers (pure recallDeck), played on the course's OWN slate (its check boards
// again, in learn mode: recallTour), shown under Continue learning and on the course page, never emailed; the finale's
// "Was this worth your time?" as a native rating board compiled onto the finale (answered like any board, through
// public courses u06's one rate: course-moderation.mjs, the courses.rate action, its store and rules); "Next course" (same topic, 15 minutes or less) drawn into the finale's slot for the learner;
// and the delight kit on answers, the rating, the recall and the finale. Pure rules first, then the compiler, then the
// enrollments service over the real library courses and in-memory stores, then the actions and the pages.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { gradeQuiz, readPlacements } from 'slateboxjs/workshops/model'
import { AI_2010_2026_CLASSIC, SECURITY_AWARENESS_CLASSIC } from './fixtures/classic-courses/index.mjs'
import { RATING_STATION, compileCourse, forClient } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { noteId } from '../web/app/imports/api/common/learn/course-layout.mjs'
import { scriptFromCourse, splitScript } from '../web/app/imports/api/common/learn/course-script.mjs'
import { nextNotes } from '../web/app/imports/api/common/learn/course-play.mjs'
import {
  NEXT_COURSE_MINUTES, RATING_PROMPT, RATING_WORDS, RECALL_DAYS, RECALL_SIZE, choicePlacements, nextCourse, nextCourseWords, ratingOf, readRecallAnswers,
  recallDeck, recallEntry, recallItems, recallLabel, recallPath, recallTour, recallWhen, starsOfPlacements,
} from '../web/app/imports/api/common/learn/recall.mjs'
import { delightFor, finaleDelightEvent, recallDelight } from '../web/app/imports/api/common/delight.mjs'
import { seedCoursePack } from '../web/app/server/learn/course-pack.mjs'
import { createLearnProgress } from '../web/app/server/learn/progress.mjs'
import { createLearnAttempts } from '../web/app/server/learn/attempts.mjs'
import { createEnrollments, enrollmentId } from '../web/app/server/learn/enrollments.mjs'
import { createCourseModeration } from '../web/app/server/learn/course-moderation.mjs'
import { learnerOf } from '../web/app/server/learn/attempts.mjs'
import { componentsOf, packCompiled } from '../web/app/server/learn/component-answers.mjs'
import { createCompiledFallback } from '../web/app/server/learn/course-compiled.mjs'
import { courseTourDeck } from '../web/app/server/learn/course-publish.mjs'
import { sanitizeBakedDeck } from '../web/app/server/methods/presentationDeck.mjs'
import retentionActions from '../web/app/server/actions/courses-retention.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { libraryCollection, matches } from './library-test-stores.mjs'

const DAY = 24 * 60 * 60 * 1000
const T0 = Date.parse('2026-12-03T12:00:00Z')
const src = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')
// The server mechanics here are proven over every classic kind on the courses as they were before round 2 (frozen
// fixtures); the live round 2 courses play end to end in learn-course-slate-play.test.mjs and learn-round2-answers.
const AI = AI_2010_2026_CLASSIC
const SEC = SECURITY_AWARENESS_CLASSIC
const scriptOf = (entry) => entry.script || scriptFromCourse(entry)
const ITEM = 'builtin-course-ai-2010-2026'
const grade = { read: readPlacements, quiz: gradeQuiz }
const COMPILED = compileCourse(scriptOf(AI), { path: AI.steps })
const PACKED = packCompiled(COMPILED)
const COMPONENTS = componentsOf(PACKED.content, PACKED.secrets)
const CHECKS = [...COMPONENTS.values()].filter((c) => c.kind === 'check')
const RATING = [...COMPONENTS.values()].find((c) => c.kind === 'rating')
const PUBLIC = splitScript(scriptOf(AI)).script

/** The placements that answer a one-question check board right (or wrong), from its keys. */
function checkAnswer(component, right = true) {
  const q = component.model.quiz.questions[0]
  const key = Object.values(component.keys)[0]
  const lane = right ? key.lane : q.lanes.find((l) => l !== key.lane)
  return { placements: [{ cardId: q.cards[0], laneId: lane, index: 0 }] }
}
/** The index of the right (or a wrong) choice of a one-question check board. */
const choiceOf = (component, right = true) => {
  const q = component.model.quiz.questions[0]
  const key = Object.values(component.keys)[0]
  return q.lanes.indexOf(right ? key.lane : q.lanes.find((l) => l !== key.lane))
}
const ratingChip = (stars) => ({ placements: [{ cardId: RATING.model.quiz.questions[0].cards[0], laneId: 'c' + stars, index: 0 }] })

// ---- the pure rules ----------------------------------------------------------------------------------------------

const publicChecks = () => PUBLIC.steps.filter((s) => s.kind === 'check')
const at0 = new Date(T0).toISOString()
const allAnswered = (extra = {}) => Object.fromEntries(publicChecks().map((s) => [s.interactionId, { kind: 'check', correct: true, at: at0, ...(extra[s.interactionId] || {}) }]))

test('recallDeck: only the learner\'s own answered checks; nothing to recall before a check is answered', () => {
  assert.equal(recallDeck({ script: PUBLIC, answers: {}, now: T0 }), null)
  const one = publicChecks()[0].interactionId
  const answers = { [one]: { kind: 'check', correct: true, at: at0 }, 'q-start-poll': { kind: 'poll', correct: null, at: at0 } }
  assert.deepEqual(recallItems(PUBLIC, answers).map((i) => i.step.interactionId), [one])
  const deck = recallDeck({ script: PUBLIC, answers, now: T0 })
  assert.deepEqual(deck.rounds.map((r) => r.day), [...RECALL_DAYS])
  assert.deepEqual(deck.rounds[0].questions.map((q) => q.interactionId), [one])
  assert.equal(deck.rounds[0].questions[0].stopId, publicChecks()[0].id, 'each question names its stop on the course slate')
})

test('recallDeck: 3 questions, missed first, due at +3 and +10 days; never the answer key; stable for the learner', () => {
  const [a, b, c] = publicChecks().map((s) => s.interactionId)
  const answers = allAnswered({ [b]: { firstCorrect: false }, [c]: { correct: false } })
  const deck = recallDeck({ script: PUBLIC, answers, now: T0 + DAY, seed: 'lib:x:user:ann' })
  assert.equal(deck.anchorAt, at0)
  const [three, ten] = deck.rounds
  assert.equal(three.questions.length, RECALL_SIZE)
  for (const missed of [b, c]) assert.ok(three.questions.some((q) => q.interactionId === missed), `${missed} was missed first, so it comes back`)
  assert.equal(three.dueAt, new Date(T0 + 3 * DAY).toISOString())
  assert.equal(ten.dueAt, new Date(T0 + 10 * DAY).toISOString())
  assert.deepEqual([three.state, ten.state, deck.due], ['later', 'later', null])
  assert.equal(deck.nextAt, three.dueAt)
  assert.ok(ten.questions.some((q) => !three.questions.map((x) => x.interactionId).includes(q.interactionId)), 'day 10 asks what day 3 did not')
  assert.doesNotMatch(JSON.stringify(deck), /"answer"|explain/)
  assert.deepEqual(recallDeck({ script: PUBLIC, answers, now: T0 + DAY, seed: 'lib:x:user:ann' }).rounds, deck.rounds)
  const order = publicChecks().map((s) => s.interactionId)
  const ids = three.questions.map((q) => q.interactionId)
  assert.deepEqual(ids, [...ids].sort((x, y) => order.indexOf(x) - order.indexOf(y)), 'asked in the course\'s order')
  assert.ok(a)
})

test('recallDeck: answered a board at a time; done once all are; day 10 brings back the misses; one passed by is missed', () => {
  const answers = allAnswered()
  const due3 = recallDeck({ script: PUBLIC, answers, now: T0 + 3 * DAY, seed: 's' })
  assert.equal(due3.due.day, 3)
  const ids = due3.due.questions.map((q) => q.interactionId)
  // two of three answered: still due, the same questions, the answered ones named
  const part = { anchorAt: at0, 3: { asked: ids, results: { [ids[0]]: true, [ids[1]]: false } } }
  const mid = recallDeck({ script: PUBLIC, answers, done: part, now: T0 + 3 * DAY + 1000, seed: 'other seed' })
  assert.equal(mid.due.day, 3)
  assert.deepEqual(mid.due.questions.map((q) => q.interactionId), ids, 'a recall begun keeps its questions')
  assert.deepEqual(mid.due.answered, [ids[0], ids[1]])
  const done = { anchorAt: at0, 3: { asked: ids, results: { [ids[0]]: true, [ids[1]]: false, [ids[2]]: true }, doneAt: new Date(T0 + 3 * DAY).toISOString() } }
  const after = recallDeck({ script: PUBLIC, answers, done, now: T0 + 4 * DAY, seed: 's' })
  assert.deepEqual([after.rounds[0].state, after.rounds[0].score, after.rounds[0].max], ['done', 2, 3])
  assert.equal(after.due, null)
  assert.equal(after.nextAt, new Date(T0 + 10 * DAY).toISOString())
  assert.ok(after.rounds[1].questions.some((q) => q.interactionId === ids[1]), 'the miss comes back on day 10')
  // a later check answer does not move a clock already kept
  const moved = { ...answers, [ids[0]]: { kind: 'check', correct: true, at: new Date(T0 + 2 * DAY).toISOString() } }
  assert.equal(recallDeck({ script: PUBLIC, answers: moved, done, now: T0 + 4 * DAY }).anchorAt, at0)
  // away for 12 days: only day 10 is offered; day 3 is missed
  const late = recallDeck({ script: PUBLIC, answers, now: T0 + 12 * DAY, seed: 's' })
  assert.deepEqual(late.rounds.map((r) => r.state), ['missed', 'due'])
  assert.equal(late.due.day, 10)
  assert.equal(late.nextAt, null)
})

test('recallTour: the recall plays the course\'s own check stops, cut one after another, gated on an answer; answered ones are left out', () => {
  const tour = COMPILED.tour
  const checks = tour.steps.filter((s) => s.kind === 'check')
  const round = { day: 3, questions: checks.slice(0, 3).map((s) => ({ stopId: s.id, interactionId: s.id, prompt: 'P ' + s.id })), answered: [checks[1].id] }
  const deck = recallTour(tour, round)
  assert.equal(deck.version, 5)
  assert.deepEqual(deck.steps.map((s) => s.id), [checks[0].id, checks[2].id])
  for (const s of deck.steps) {
    const own = tour.steps.find((t) => t.id === s.id)
    assert.equal(s.via, 'cut')
    assert.equal(s.slate, own.slate, 'on the course\'s own slate')
    assert.deepEqual(s.box, own.box, 'framing the same station')
    assert.deepEqual(s.gate, { ...own.gate, need: 'answered' })
    assert.equal(s.kicker, 'Quick recall · day 3')
    assert.ok(!('drill' in s) && !('explore' in s))
  }
  assert.equal(recallTour(tour, { day: 3, questions: [{ stopId: 'gone', interactionId: 'x' }], answered: [] }), null)
  assert.equal(recallTour(tour, null), null)
})

test('recall words, entries and answers: when it is due; a Continue learning card that opens it; only the round\'s own questions', () => {
  assert.equal(recallWhen(new Date(T0).toISOString(), T0), 'Due now')
  assert.equal(recallWhen(new Date(T0 + DAY).toISOString(), T0), 'Tomorrow')
  assert.equal(recallWhen(new Date(T0 + 3 * DAY).toISOString(), T0 + 1000), 'In 3 days')
  assert.equal(recallPath('ai-2010-2026', 10), '/library/ai-2010-2026/play?recall=10')
  const entry = recallEntry({ itemId: 'i', slug: 'ai-2010-2026', title: 'AI', due: { day: 3, questions: [{}, {}, {}], answered: ['x'] } })
  assert.deepEqual([entry.recall, entry.step, entry.to, entry.span], [3, '2 questions', '/library/ai-2010-2026/play?recall=3', 'Quick recall'])
  assert.equal(recallLabel(entry), 'Quick recall for AI: 2 quick questions on what you learned')
  assert.equal(recallEntry({ slug: 's', due: null }), null)
  assert.equal(recallEntry({ slug: 's', due: { day: 3, questions: [{}], answered: ['a'] } }), null, 'nothing left to answer')
  const round = { questions: [{ interactionId: 'a', type: 'single', choices: ['x', 'y'] }, { interactionId: 'b', type: 'multi', choices: ['x', 'y', 'z'] }], answered: [] }
  assert.deepEqual(readRecallAnswers(round, { a: 1, b: [2, 0, 2] }), { a: 1, b: [0, 2] })
  assert.throws(() => readRecallAnswers(round, { a: 5 }), { code: 'invalid_request' })
  assert.throws(() => readRecallAnswers(round, { c: 0 }), /not in this recall/)
  assert.throws(() => readRecallAnswers(round, {}), /at least one/)
  assert.throws(() => readRecallAnswers({ ...round, answered: ['a'] }, { a: 0 }), { code: 'already_answered', status: 409 })
})

test('choice indexes become the check board\'s own chips; the rating board\'s column is the rating', () => {
  const single = CHECKS.find((c) => c.model.quiz.questions[0].cards.length === 1)
  assert.deepEqual(choicePlacements(single.model, 2), [{ cardId: single.model.quiz.questions[0].cards[0], laneId: 'c3', index: 0 }])
  const multi = { quiz: { questions: [{ cards: ['pick1', 'pick2', 'pick3'], lanes: ['c1', 'c2', 'c3'] }] } }
  assert.deepEqual(choicePlacements(multi, [0, 2]), [{ cardId: 'pick1', laneId: 'c1', index: 0 }, { cardId: 'pick3', laneId: 'c3', index: 0 }])
  assert.deepEqual(choicePlacements(single.model, 9), [])
  assert.equal(starsOfPlacements([{ cardId: 'me', laneId: 'c4' }]), 4)
  assert.equal(starsOfPlacements([{ cardId: 'me', laneId: 'tray' }]), null)
  assert.equal(starsOfPlacements([{ cardId: 'me', laneId: 'c6' }]), null, 'only the five columns')
  assert.equal(ratingOf({ ratingSum: 0, ratingCount: 0 }), null)
  assert.deepEqual(ratingOf({ ratingSum: 13, ratingCount: 3 }), { mean: 4.3, count: 3 })
})

test('nextCourse: same topic, 15 minutes or less, public, not hidden, not started; best rated first; none when nothing fits', () => {
  const c = (id, extra = {}) => ({ id, slug: id, title: id, topic: 'ai', minutes: 10, status: 'published', visibility: 'public', hidden: false, stats: {}, ...extra })
  const candidates = [
    c('long', { minutes: NEXT_COURSE_MINUTES + 1, stats: { ratingSum: 50, ratingCount: 10 } }),
    c('other-topic', { topic: 'history', stats: { ratingSum: 50, ratingCount: 10 } }),
    c('unlisted', { visibility: 'unlisted', stats: { ratingSum: 50, ratingCount: 10 } }),
    c('hidden', { hidden: true }), c('draft', { status: 'withdrawn' }), c('started', { stats: { ratingSum: 50, ratingCount: 10 } }),
    c('ok-3', { stats: { ratingSum: 9, ratingCount: 3 } }), c('ok-5', { minutes: 15, stats: { ratingSum: 20, ratingCount: 4 } }), c('this'),
  ]
  assert.deepEqual(nextCourse({ current: { id: 'this', topic: 'ai' }, candidates, started: ['started'] }), { id: 'ok-5', slug: 'ok-5', title: 'ok-5', minutes: 15, topic: 'ai' })
  assert.equal(nextCourse({ current: { id: 'this', topic: null }, candidates }), null, 'a course with no topic has no Next course')
  assert.equal(nextCourseWords({ slug: 'x', title: 'Prompting basics', minutes: 12 }), 'Next course: Prompting basics · 12 min →')
  assert.equal(nextCourseWords(null), '')
})

test('delight: the finale bursts big when the course is done, a rating pops, a recall all right bursts; nothing to celebrate with steps left', () => {
  assert.equal(delightFor('course', 'finish').burst, 'big')
  assert.equal(delightFor('course', 'credential').burst, 'big')
  assert.deepEqual(delightFor('course', 'rate'), { node: null, lane: null, sound: 'pop', burst: 'small' })
  assert.equal(delightFor('course', 'pass').burst, 'medium')
  // a board's own drop, right and wrong stay the knowledge check's (useComponentTaking plays them on every course board)
  assert.equal(delightFor('knowledge-check', 'drop').node, 'ripple')
  assert.equal(finaleDelightEvent({ complete: true, credential: { verifyUrl: 'https://x/verify/1' } }), 'credential')
  assert.equal(finaleDelightEvent({ complete: true }), 'finish')
  assert.equal(finaleDelightEvent({ complete: false, done: 3, required: 5 }), null)
  assert.equal(recallDelight({ done: true, score: 3, max: 3 }), 'pass')
  assert.equal(recallDelight({ done: true, score: 2, max: 3 }), null)
  assert.equal(recallDelight({ done: false, score: 1, max: 3 }), null)
})

// ---- the compiler: the finale's own pieces are the slate's -------------------------------------------------------

test('every finale carries a native rating board ("Was this worth your time?", 1 to 5) and an empty Next course slot', () => {
  for (const entry of [AI, SEC]) {
    const out = compileCourse(scriptOf(entry), { path: entry.steps })
    const finale = out.tour.steps.find((s) => s.kind === 'finale')
    const boards = out.slates.flatMap((s) => s.boards)
    const rating = boards.find((b) => b.role === 'rating')
    assert.ok(rating, entry.slug)
    assert.equal(rating.kind, RATING_STATION.kind, 'a scale from the component catalog')
    assert.equal(rating.stepId, finale.id)
    assert.deepEqual(finale.boards, [rating.id], 'it takes answers at the finale\'s stop')
    assert.equal(finale.gate, undefined, 'never holding anyone')
    assert.deepEqual(rating.model.lanes.slice(1).map((l) => l.label), RATING_WORDS.map((w, i) => `${i + 1} · ${w}`))
    assert.deepEqual(rating.model.behaviour.rules, [], 'no key and no tally: a rating is the learner\'s own')
    // course polish (the question once): a one-question board asks its instruction; the station heading asks the question
    assert.equal(rating.model.quiz.questions[0].prompt, 'Drag your chip to your answer')
    assert.ok(!(rating.id in (out.keys[Object.keys(out.keys)[0]] || {})) && !out.releases[rating.id])
    const slate = out.slates.find((s) => s.boards.includes(rating))
    const prompt = slate.nodes.find((n) => n.id === rating.prompt)
    assert.equal(prompt.text, RATING_PROMPT)
    const slot = slate.nodes.find((n) => n.id === noteId(finale.id, 'next'))
    assert.ok(slot, 'the Next course slot is a note on the slate')
    assert.equal(slot.text, '', 'empty on the slate: the player draws the learner\'s own next course')
    assert.deepEqual([slot.style.opacity, slot.style.borderOpacity, slot.style.locked], [0, 0, true])
    assert.deepEqual([...nextNotes(out.tour, noteId)], [[slot.id, finale.id]])
    // inside the finale's stop
    const box = finale.box
    for (const n of [slot, slate.nodes.find((x) => x.id === rating.plate)]) assert.ok(n.x >= box.x && n.y >= box.y && n.x + n.width <= box.x + box.width + 1 && n.y + n.height <= box.y + box.height + 1, n.id)
  }
  // the same script compiles the same, and the client half holds the board (it has no secrets)
  assert.deepEqual(compileCourse(scriptOf(AI), { path: AI.steps }), COMPILED)
  assert.ok(JSON.stringify(forClient(COMPILED)).includes(RATING.id))
})

test('the published tour keeps the finale stop\'s rating board: the saved presentation reads back byte for byte', () => {
  const shareIds = Object.fromEntries(COMPILED.slates.map((sl, i) => [sl.key, 'sh' + String(i + 1).padStart(6, '0')]))
  const deck = courseTourDeck(COMPILED, { itemId: ITEM, version: 1, shareIds })
  const finale = deck.steps.find((st) => st.kind === 'finale')
  assert.deepEqual(finale.boards, [RATING.id])
  assert.equal(JSON.stringify(sanitizeBakedDeck(structuredClone(deck))), JSON.stringify(deck))
  // a stop's boards are only ever board ids
  const odd = sanitizeBakedDeck({ ...structuredClone(deck), steps: deck.steps.map((st) => (st.kind === 'finale' ? { ...st, boards: [RATING.id, 'bad id!', RATING.id, 7] } : st)) })
  assert.deepEqual(odd.steps.find((st) => st.kind === 'finale').boards, [RATING.id])
})

// ---- the service over the real library course --------------------------------------------------------------------

function store(rows = []) {
  const c = libraryCollection(rows)
  c.deleteMany = async (selector) => {
    const before = c.docs.length
    for (let i = c.docs.length - 1; i >= 0; i -= 1) if (matches(c.docs[i], selector)) c.docs.splice(i, 1)
    return { deletedCount: before - c.docs.length }
  }
  return c
}

async function world({ ratingsStore = true } = {}) {
  let clock = T0
  const now = () => clock
  const items = store(); const versions = store(); const events = store(); const secrets = store()
  let n = 0
  await seedCoursePack({ items, versions, events, secrets, newId: () => 'e' + (n += 1), now, courses: [AI] })
  const ratings = store()
  const enrollments = store(); const responses = store()
  const svc = createEnrollments({
    enrollments, responses, items, versions, secrets, grade, now, appOrigin: () => 'https://app.test',
    progress: createLearnProgress({ collection: store(), now }), attempts: createLearnAttempts({ collection: store(), now }),
    compiledFallback: createCompiledFallback({ courses: [AI] }),
  })
  // the one rate (public courses u06), wired as public-courses-meteor.js wires it
  const moderation = createCourseModeration({
    items, events, secrets, reports: store(), ratings, newId: () => 'r' + (n += 1), now,
    isEnrolled: async (principal, item) => Boolean(await enrollments.findOne({ _id: enrollmentId(item._id, learnerOf(principal)) })),
  })
  if (ratingsStore) svc.connectRatings({ ratings, rate: (principal, input) => moderation.rate(principal, input) })
  return { svc, moderation, items, versions, ratings, enrollments, responses, tick: (ms) => { clock += ms } }
}
const person = (userId) => ({ kind: 'person', userId })
const guest = (userId) => ({ kind: 'guest', userId })
const agent = (userId) => ({ kind: 'agent', userId })
const FINALE = PUBLIC.steps.find((s) => s.kind === 'finale').id
const answerChecks = async (w, who, rightFor = () => true) => {
  for (const c of CHECKS) await w.svc.respond(who, { itemId: ITEM, componentId: c.id, stepId: c.stepId, answer: checkAnswer(c, rightFor(c)) })
}

test('recall end to end on the slate: check boards answered make a recall; day 3 plays those boards again, one at a time, graded on the server', async () => {
  const w = await world()
  const ann = person('ann')
  const start = await w.svc.enroll(ann, { itemId: ITEM })
  assert.equal(start.recall, null, 'no check answered yet')
  await answerChecks(w, ann, (c) => c !== CHECKS[0]) // the first one missed
  const state = await w.svc.state(ann, { itemId: ITEM })
  const three = state.recall.rounds[0]
  assert.equal(three.state, 'later')
  assert.ok(three.questions.some((q) => q.interactionId === CHECKS[0].interactionId), 'the missed one comes back')
  for (const q of three.questions) assert.equal(q.componentId, CHECKS.find((c) => c.interactionId === q.interactionId).id, 'each question names its board on the slate')
  assert.doesNotMatch(JSON.stringify(state.recall), /"answer"|"lane"|explain/)
  assert.deepEqual((await w.svc.recall(ann, {})).recalls, [], 'nothing due yet')
  await assert.rejects(w.svc.recallAnswer(ann, { itemId: ITEM, day: 3, componentId: three.questions[0].componentId, answer: checkAnswer(CHECKS[0]) }), { code: 'not_due' })

  w.tick(3 * DAY + 60_000)
  const [due] = (await w.svc.recall(ann, {})).recalls
  assert.equal(due.due.day, 3)
  assert.equal(due.url, 'https://app.test/library/ai-2010-2026')
  assert.equal(due.playUrl, 'https://app.test/library/ai-2010-2026/play?recall=3')
  const qs = due.due.questions
  const before = JSON.stringify(await w.responses.find({}).toArray())
  // the player: one board at a time, as learn.respond answers a board
  const first = await w.svc.recallAnswer(ann, { itemId: ITEM, day: 3, componentId: qs[0].componentId, answer: checkAnswer(COMPONENTS.get(qs[0].componentId)) })
  assert.deepEqual([first.componentId, first.kind, first.correct, first.score, first.max], [qs[0].componentId, 'check', true, 1, 1])
  assert.deepEqual(first.round, { day: 3, answered: 1, max: 3, score: 1, done: false, passed: false })
  assert.equal(JSON.stringify(await w.responses.find({}).toArray()), before, 'the course\'s own answers never change')
  await assert.rejects(w.svc.recallAnswer(ann, { itemId: ITEM, day: 3, componentId: qs[0].componentId, answer: checkAnswer(COMPONENTS.get(qs[0].componentId)) }), { code: 'already_answered' })
  await assert.rejects(w.svc.recallAnswer(ann, { itemId: ITEM, day: 3, componentId: 'not-a-board', answer: checkAnswer(CHECKS[0]) }), { code: 'not_found' })
  const mid = (await w.svc.recall(ann, { itemId: ITEM })).recalls[0]
  assert.deepEqual([mid.due.day, mid.due.answered], [3, [qs[0].interactionId]])
  // in conversation (an agent's tools, the API, the CLI): by choice index; an agent's answers are practice
  const practice = await w.svc.recallAnswer(agent('ann'), { itemId: ITEM, day: 3, answers: { [qs[1].interactionId]: choiceOf(COMPONENTS.get(qs[1].componentId)) } })
  assert.equal(practice.practice, true)
  assert.equal(practice.results[0].correct, true)
  assert.equal((await w.svc.recall(ann, { itemId: ITEM })).recalls[0].due.answered.length, 1, 'practice is not kept')
  const rest = Object.fromEntries(qs.slice(1).map((q, i) => [q.interactionId, choiceOf(COMPONENTS.get(q.componentId), i === 0)]))
  const out = await w.svc.recallAnswer(ann, { itemId: ITEM, day: 3, answers: rest })
  assert.deepEqual(out.round, { day: 3, answered: 3, max: 3, score: 2, done: true, passed: false })
  assert.doesNotMatch(JSON.stringify(out), /"lane"|keyRef/)
  await assert.rejects(w.svc.recallAnswer(ann, { itemId: ITEM, day: 3, answers: rest }), { code: 'not_due' }, 'taken once')
  await assert.rejects(w.svc.recallAnswer(ann, { itemId: ITEM, day: 4, answers: rest }), { code: 'not_found' })
  const mine = (await w.svc.recall(ann, { itemId: ITEM })).recalls[0]
  assert.deepEqual([mine.rounds[0].state, mine.rounds[0].score, mine.due], ['done', 2, null])
  assert.ok(mine.rounds[1].questions.some((q) => q.interactionId === qs[2].interactionId), 'what was missed comes back on day 10')

  w.tick(7 * DAY)
  const [ten] = (await w.svc.recall(ann, {})).recalls
  assert.equal(ten.due.day, 10)
  const all = Object.fromEntries(ten.due.questions.map((q) => [q.interactionId, choiceOf(COMPONENTS.get(q.componentId))]))
  const passed = await w.svc.recallAnswer(ann, { itemId: ITEM, day: 10, answers: all })
  assert.equal(passed.round.passed, true)
  assert.deepEqual((await w.svc.recall(ann, {})).recalls, [])
  await assert.rejects(w.svc.recall(person('bob'), { itemId: ITEM }), { code: 'not_enrolled' })
  await assert.rejects(w.svc.recallAnswer(person('bob'), { itemId: ITEM, day: 3, answers: all }), { code: 'not_enrolled' })
  await assert.rejects(w.svc.recallAnswer(ann, { itemId: ITEM, day: 10, componentId: ten.due.questions[0].componentId, answers: all }), { code: 'not_due' })
})

test('the finale\'s rating board: answered like any board, through the one rate (courses.rate), back on the board next time; the course keeps the sum and count', async () => {
  const w = await world()
  const ann = person('ann')
  await w.svc.enroll(ann, { itemId: ITEM })
  const out = await w.svc.respond(ann, { itemId: ITEM, componentId: RATING.id, stepId: FINALE, answer: ratingChip(4) })
  assert.deepEqual([out.kind, out.stars, out.rating, out.correct], ['rating', 4, { mean: 4, count: 1 }, null])
  assert.equal((await w.responses.find({}).toArray()).length, 0, 'a rating is not an answer row (the owner\'s results never list it)')
  assert.deepEqual(w.ratings.docs.map((r) => [r._id, r.stars]), [[`${ITEM}:ann`, 4]], 'one store: courses.rate\'s own row')
  await assert.rejects(w.svc.respond(ann, { itemId: ITEM, componentId: RATING.id, answer: { placements: [{ cardId: 'me', laneId: 'tray' }] } }), { code: 'invalid_request' })
  // courses.rate (u06) changes the same rating: not counted twice
  assert.deepEqual(await w.moderation.rate(ann, { itemId: ITEM, stars: 2 }), { itemId: ITEM, stars: 2, average: 2, count: 1 })
  const state = await w.svc.state(ann, { itemId: ITEM })
  assert.deepEqual(state.rating, { mine: 2, canRate: true, course: { mean: 2, count: 1 } })
  assert.deepEqual(state.components[RATING.id].placements, ratingChip(2).placements, 'their chip is back in its column')
  // the board refuses whoever courses.rate refuses: someone who never started the course
  await assert.rejects(w.svc.respond(person('zed'), { itemId: ITEM, componentId: RATING.id, answer: ratingChip(5) }), { code: 'not_enrolled' })
  await w.svc.enroll(guest('g1'), { itemId: ITEM })
  await w.svc.respond(guest('g1'), { itemId: ITEM, componentId: RATING.id, answer: ratingChip(5) })
  // the guest signs up: their rating is the account's
  await w.svc.claimGuest('g1', 'gail')
  assert.equal((await w.svc.state(person('gail'), { itemId: ITEM })).rating.mine, 5)
  assert.equal(w.ratings.docs.filter((r) => r.userId === 'g1').length, 0)
  // a guest who signs into an account that already rated: the account's stays, nobody counts twice
  await w.svc.enroll(guest('g2'), { itemId: ITEM })
  await w.svc.respond(guest('g2'), { itemId: ITEM, componentId: RATING.id, answer: ratingChip(1) })
  assert.equal((await w.items.findOne({ _id: ITEM })).course.stats.ratingCount, 3)
  await w.svc.claimGuest('g2', 'ann')
  let stats = (await w.items.findOne({ _id: ITEM })).course.stats
  assert.deepEqual([stats.ratingSum, stats.ratingCount], [7, 2])
  assert.equal((await w.svc.state(ann, { itemId: ITEM })).rating.mine, 2)
  // a guest who signs up in place (the same id) keeps their rating under the account
  await w.svc.enroll(guest('g3'), { itemId: ITEM })
  await w.svc.respond(guest('g3'), { itemId: ITEM, componentId: RATING.id, answer: ratingChip(3) })
  await w.svc.claimGuest('g3', 'g3')
  assert.equal((await w.svc.state(person('g3'), { itemId: ITEM })).rating.mine, 3)
  await w.svc.removeLearner('ann')
  assert.equal(w.ratings.docs.filter((r) => r.userId === 'ann').length, 0)
  stats = (await w.items.findOne({ _id: ITEM })).course.stats
  assert.deepEqual([stats.ratingSum, stats.ratingCount], [8, 2], 'a deleted account\'s rating leaves the course\'s totals')
  // a course being checked after reports takes no rating
  await w.items.updateOne({ _id: ITEM }, { $set: { status: 'hidden' } })
  await assert.rejects(w.moderation.rate(person('gail'), { itemId: ITEM, stars: 1 }), { code: 'course_checking' })
  const off = await world({ ratingsStore: false })
  await off.svc.enroll(ann, { itemId: ITEM })
  await assert.rejects(off.svc.respond(ann, { itemId: ITEM, componentId: RATING.id, answer: ratingChip(3) }), { code: 'not_available' })
  assert.equal((await off.svc.state(ann, { itemId: ITEM })).rating.canRate, false, 'no rate on this server: the board is not offered as rateable')
})

test('a course\'s author never rates it', async () => {
  const w = await world()
  await w.items.updateOne({ _id: ITEM }, { $set: { authorId: 'ada' } })
  const ada = person('ada')
  await w.svc.enroll(ada, { itemId: ITEM })
  await assert.rejects(w.svc.respond(ada, { itemId: ITEM, componentId: RATING.id, answer: ratingChip(5) }), { code: 'own_course', status: 409 })
  assert.equal((await w.svc.state(ada, { itemId: ITEM })).rating.canRate, false)
  // a guest's own published course: theirs too
  await w.items.updateOne({ _id: ITEM }, { $set: { authorId: 'g9' } })
  await w.svc.enroll(guest('g9'), { itemId: ITEM })
  assert.equal((await w.svc.state(guest('g9'), { itemId: ITEM })).rating.canRate, false)
  await assert.rejects(w.svc.respond(guest('g9'), { itemId: ITEM, componentId: RATING.id, answer: ratingChip(5) }), { code: 'own_course' })
  assert.equal((await w.items.findOne({ _id: ITEM })).course?.stats?.ratingCount ?? 0, 0)
})

test('Continue learning skips a course that was withdrawn or hidden after reports', async () => {
  const w = await world()
  const ann = person('ann')
  await w.svc.enroll(ann, { itemId: ITEM })
  await w.svc.respond(ann, { itemId: ITEM, componentId: CHECKS[0].id, answer: checkAnswer(CHECKS[0]) })
  w.tick(3 * DAY + 60_000)
  assert.equal((await w.svc.recall(ann, {})).recalls.length, 1)
  await w.items.updateOne({ _id: ITEM }, { $set: { 'course.reports.hiddenAt': new Date(T0) } })
  assert.deepEqual((await w.svc.recall(ann, {})).recalls, [])
  await w.items.updateOne({ _id: ITEM }, { $set: { 'course.reports.hiddenAt': null, status: 'withdrawn' } })
  assert.deepEqual((await w.svc.recall(ann, {})).recalls, [])
})

test('Next course on the finale: same topic, 15 minutes or less, not started; none for a course with no topic', async () => {
  const w = await world()
  const ann = person('ann')
  assert.equal((await w.svc.enroll(ann, { itemId: ITEM })).next, null, 'the built-in course has no topic yet')
  await w.items.updateOne({ _id: ITEM }, { $set: { 'course.topic': 'ai' } })
  const add = (id, course, status = 'published') => w.items.insertOne({ _id: id, slug: id, title: `Course ${id}`, kind: 'course', status, publishedVersion: 1, course })
  await add('quick', { topic: 'ai', minutes: 12 })
  await add('long', { topic: 'ai', minutes: 30 })
  await add('history', { topic: 'history', minutes: 10 })
  await add('pulled', { topic: 'ai', minutes: 10 }, 'withdrawn')
  await add('unlisted', { topic: 'ai', minutes: 8, visibility: 'unlisted' })
  await add('versioned', { topic: 'ai', stats: { ratingSum: 10, ratingCount: 2 } })
  await w.versions.insertOne({ _id: 'versioned:1', itemId: 'versioned', n: 1, content: { kind: 'course', course: { minutes: 14 } } })
  assert.deepEqual((await w.svc.state(ann, { itemId: ITEM })).next, { id: 'versioned', slug: 'versioned', title: 'Course versioned', minutes: 14, topic: 'ai' })
})

// ---- the actions and the pages -----------------------------------------------------------------------------------

test('the actions: courses.recall and courses.recallAnswer on every surface (MCP, CLI, API) through the generated client, never audited; courses.rate stays u06\'s one action', () => {
  assert.deepEqual(retentionActions.map((a) => a.id), ['courses.recall', 'courses.recallAnswer'])
  assert.deepEqual(retentionActions.map((a) => a.tool.name), ['list_course_recalls', 'answer_course_recall'])
  for (const action of retentionActions) {
    assert.ok(action.mounts.ddp && action.mounts.http, action.id)
    assert.deepEqual(action.principals, ['person', 'guest', 'agent'], action.id)
    if (action.kind === 'write') assert.ok(action.audit?.off, action.id)
    assert.doesNotMatch(action.description + action.tool.description, /\bAI\b|colour|favourite|behaviour|email(?!ed)/)
  }
  // in conversation a recall is answered by choice index; on the slate by the board's chips
  const answer = retentionActions[1].input.properties
  assert.ok(answer.answers && answer.componentId && answer.answer)
  const registry = createAppRegistry()
  for (const id of ['courses.recall', 'courses.recallAnswer', 'courses.rate']) assert.ok(registry.get(id), id)
  // one rating action and one rating store: the finale's board answers through course-moderation.mjs rate
  assert.equal(registry.list().filter((a) => a.id === 'courses.rate').length, 1)
  assert.doesNotMatch(src('server/learn/meteor.js'), /new Mongo\.Collection\('courseRatings'\)/, 'courseRatings is declared once, in public-courses-meteor.js')
  assert.match(src('server/learn/public-courses-meteor.js'), /learn\.enrollments\.connectRatings\(\{ ratings: raw\(CourseRatings\), rate: /)
  const generated = src('server/actions/generated/client.json')
  for (const id of ['courses.recall', 'courses.recallAnswer', 'courses.rate']) assert.ok(generated.includes(`"id": "${id}"`), `${id} is in the generated client`)
  const pkg = readFileSync(new URL('../packages/slatebox-mcp/generated/client.json', import.meta.url), 'utf8')
  for (const name of ['list_course_recalls', 'answer_course_recall', 'rate_course']) assert.ok(pkg.includes(`"name": "${name}"`), `the MCP package carries ${name}`)
})

test('the pages: Continue learning and the course page offer the recall; the player plays it on the slate; the finale draws Next course and celebrates; no React quiz widget, no email', () => {
  const cont = src('imports/ui/components/learn/ContinueCourses.jsx')
  assert.match(cont, /learnApi\.player\.recall\(\{\}\)/)
  assert.match(cont, /recallEntry/)
  assert.match(cont, /'Continue learning'/)
  assert.match(cont, /export function CourseRecall/)
  assert.match(src('imports/ui/components/learn/coursePage/CoursePage.jsx'), /<CourseRecall item=\{item\} recall=\{enrollment\?\.recall\} \/>/)
  assert.match(src('imports/ui/pages/CoursePlayer.jsx'), /get\('recall'\)[\s\S]*recall=\{recall\}/)
  const player = src('imports/ui/components/learn/CourseSlatePlayer.jsx')
  assert.match(player, /recallTour\(state\.slates\.tour, recall\)/)
  assert.match(player, /learnApi\.player\.recallAnswer\(\{ itemId, day: recall\.day, componentId: input\.componentId, answer: input\.answer \}\)/)
  assert.match(player, /finaleDelightEvent\(progressRef\.current\)/)
  assert.match(player, /nextCourseWords\(state\.next\)/)
  assert.match(player, /cheer\('rate'\)/)
  assert.match(player, /recalling \? null : courseSaver/, 'a recall never moves the course\'s place')
  assert.match(src('imports/ui/components/learn/useComponentTaking.js'), /fromRef\.current\.respond \?/)
  for (const path of ['imports/ui/components/learn/ContinueCourses.jsx', 'imports/ui/components/learn/CourseSlatePlayer.jsx', 'imports/api/common/learn/recall.mjs', 'server/actions/courses-retention.mjs']) {
    const text = src(path)
    assert.doesNotMatch(text, /colour|favourite|\bAI\b/, path)
    assert.doesNotMatch(text, /sendEmail|mailer|Email\./, `${path}: recalls are never emailed`)
    assert.doesNotMatch(text, /role="radiogroup"|<input type="radio"/, `${path}: the rating is a board on the slate, not a widget`)
  }
})
