// P0 hotfix 2026-12-04: an era check of several questions on a course slate (owner on prod, security-awareness
// ?step=ec-check-phishing, step 6/17): question 2 never appeared (only a tiny "›"), Submit graded question 1 alone
// ("Score 4 of 10"), and Next stayed locked with nothing saying why. Now:
//   - a question done turns to the next one by itself ("Question 2 of 4"); the question controls are labeled buttons;
//   - Submit grades only once every question has an answer, and the strip says what is left ("Answer questions 2–4",
//     "Submit to grade"); graded, it says Passed or Not passed yet;
//   - Try again starts from nothing (no score, no rings, question 1) and the next Submit is a new graded attempt;
//   - Next unlocks (the stop's gate) once the whole group is submitted and passed.
// The owner's sequence is replayed against the real server service (learn.respond → gradeEraCheck) for the Security
// course's era checks and the AI course's c-check-era-1..3, through the same pure pieces the strip and hook use.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { gradeQuiz, readPlacements } from 'slateboxjs/workshops/model'
import { WALKED_LIBRARY_VERSIONS } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { compileCourse } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { scriptFromCourse } from '../web/app/imports/api/common/learn/course-script.mjs'
import { seedCoursePack } from '../web/app/server/learn/course-pack.mjs'
import { createLearnProgress } from '../web/app/server/learn/progress.mjs'
import { createLearnAttempts } from '../web/app/server/learn/attempts.mjs'
import { createEnrollments } from '../web/app/server/learn/enrollments.mjs'
import { componentsOf, packCompiled } from '../web/app/server/learn/component-answers.mjs'
import { createCompiledFallback } from '../web/app/server/learn/course-compiled.mjs'
import { courseAttempt, courseTransport } from '../web/app/imports/api/common/learn/component-taking.mjs'
import { componentGate } from '../web/app/imports/api/common/learn/course-play.mjs'
import {
  checkStripWords, createAnswerSync, nextQuestionIndex, questionDone, questionHint, questionsLeft, questionsLeftWords, questionType,
} from '../web/app/imports/api/common/learn/check-taking.mjs'
import { libraryCollection } from './library-test-stores.mjs'
import { lookBack } from './learn-look-back.mjs'

// the walked versions, where the owner met the bug (classic era checks: a quiz board of several questions). Production
// seeded them until the owner flipped it to the newest (2026-12-06, owner-authorized PROD course flip); learners still
// on them answer these boards until their next open moves them, so the walked versions stay the ones tested here (a
// rework's era checks are check groups, one question a stop)
const entry = (slug) => WALKED_LIBRARY_VERSIONS[slug]
const COURSES = { 'security-awareness': entry('security-awareness'), 'ai-2010-2026': entry('ai-2010-2026') }
const ITEM = (slug) => `builtin-course-${slug}`
const grade = { read: readPlacements, quiz: gradeQuiz }
const compiled = (e) => compileCourse(e.script || scriptFromCourse(e), { path: e.steps })
const PACKED = Object.fromEntries(Object.entries(COURSES).map(([slug, e]) => [slug, packCompiled(compiled(e))]))
const COMPONENTS = Object.fromEntries(Object.entries(PACKED).map(([slug, p]) => [slug, componentsOf(p.content, p.secrets)]))
const eraChecks = (slug) => [...COMPONENTS[slug].values()].filter((c) => c.kind === 'eraCheck')
const gateOf = (slug, componentId) => PACKED[slug].content.tour.steps.find((s) => s.gate?.component === componentId).gate

async function world(courses = Object.values(COURSES)) {
  const now = () => Date.parse('2026-12-04T12:00:00Z')
  const items = libraryCollection(); const versions = libraryCollection(); const events = libraryCollection(); const secrets = libraryCollection()
  let n = 0
  await seedCoursePack({ items, versions, events, secrets, newId: () => 'e' + (n += 1), now, courses })
  const svc = createEnrollments({
    enrollments: libraryCollection(), responses: libraryCollection(), items, versions, secrets,
    progress: createLearnProgress({ collection: libraryCollection(), now }), attempts: createLearnAttempts({ collection: libraryCollection(), now }),
    grade, now, isReviewer: async () => false, appOrigin: () => 'https://app.test', compiledFallback: createCompiledFallback({ courses }),
  })
  return svc
}

const keyOf = (board, keys, q) => keys[board.behaviour.rules.find((r) => r.kind === 'answer').questions.find((x) => x.qid === q.qid).keyRef]

/** One question's placements: right from its key, or wrong (a wrong column; a choose-all left at one choice). */
function placementsFor(board, keys, q, right) {
  const key = keyOf(board, keys, q)
  if (key.lane) return [{ cardId: q.cards[0], laneId: right ? key.lane : q.lanes.find((l) => l !== key.lane), index: 0 }]
  if (Array.isArray(key.lanes)) {
    if (right) return key.lanes.map((laneId) => ({ cardId: q.cards[q.lanes.indexOf(laneId)], laneId, index: 0 }))
    const wrong = q.lanes.find((l) => !key.lanes.includes(l)) ?? q.lanes[0]
    return [{ cardId: q.cards[q.lanes.indexOf(wrong)], laneId: wrong, index: 0 }]
  }
  if (key.order) {
    const order = right ? key.order : [...key.order].reverse()
    return order.map((cardId, j) => ({ cardId, laneId: q.lanes[j], index: 0 }))
  }
  const pairs = Object.entries(key.pairs)
  return pairs.map(([cardId, laneId], j) => ({ cardId, laneId: right ? laneId : pairs[(j + 1) % pairs.length][1], index: 0 }))
}

// ---- the strip's words ----------------------------------------------------------------------------------------------

test('the strip says exactly what is left: which questions, Submit to grade, Passed or Not passed yet', () => {
  assert.equal(questionsLeftWords([2, 3, 4]), 'Answer questions 2–4')
  assert.equal(questionsLeftWords([3]), 'Answer question 3')
  assert.equal(questionsLeftWords([2, 4]), 'Answer questions 2 and 4')
  assert.equal(questionsLeftWords([1, 3, 4]), 'Answer questions 1, 3 and 4')
  assert.equal(questionsLeftWords([]), 'Submit to grade')
  const open = { state: 'open', placements: [] }
  assert.equal(checkStripWords({ index: 0, count: 4, attempt: open, left: [2, 3, 4] }), 'Question 1 of 4 · Answer questions 2–4')
  assert.equal(checkStripWords({ index: 3, count: 4, attempt: open, left: [] }), 'Question 4 of 4 · Submit to grade')
  assert.equal(checkStripWords({ index: 0, count: 4, attempt: { state: 'submitted', scoreText: '4 of 10', correct: false } }), 'Question 1 of 4 · Score 4 of 10 · Not passed yet: try again')
  assert.equal(checkStripWords({ index: 0, count: 4, attempt: { state: 'submitted', scoreText: '10 of 10', correct: true } }), 'Question 1 of 4 · Score 10 of 10 · Passed')
  // a slate's own check (no left handed in, no pass on the attempt) reads as before
  assert.equal(checkStripWords({ index: 1, count: 3, attempt: open, answered: 2 }), 'Question 2 of 3 · 2 of 3 answered')
})

test('a question is done by its type: one chip for single and true/false, every chip otherwise; the next one is the first left', () => {
  const ec = eraChecks('security-awareness').find((c) => c.stepId === 'ec-check-phishing')
  const board = ec.model
  const [q1, q2, q3, q4] = board.quiz.questions
  assert.deepEqual([q1, q2, q3, q4].map((q) => questionType(board, q.qid)), ['multi', 'truefalse', 'single', 'multi'])
  // the owner's question 1: three right picks of a choose-all are not "every chip", so it never turns by itself...
  const q1Right = placementsFor(board, ec.keys, q1, true)
  assert.equal(q1Right.length, 3)
  assert.equal(questionDone(board, q1Right, q1.qid), false)
  assert.match(questionHint(board, q1.qid, { count: 4, last: false }), /every answer that fits, then choose Next question/)
  // ...but the strip names what is left and Next question turns to question 2
  assert.deepEqual(questionsLeft(board, q1Right), [2, 3, 4])
  assert.equal(nextQuestionIndex(board, q1Right, 0), 1)
  // a true/false is done with its one chip, and the next one left follows
  const two = [...q1Right, ...placementsFor(board, ec.keys, q2, true)]
  assert.equal(questionDone(board, two, q2.qid), true)
  assert.equal(nextQuestionIndex(board, two, 1), 2)
  // answering out of order: the next one is the first still left, around to the start
  const onlyQ3 = placementsFor(board, ec.keys, q3, true)
  assert.equal(nextQuestionIndex(board, onlyQ3, 2), 3)
  assert.equal(nextQuestionIndex(board, [...onlyQ3, ...placementsFor(board, ec.keys, q4, true)], 3), 0)
})

// ---- the owner's sequence, against the server ----------------------------------------------------------------------

/**
 * The learner's side as the hook drives it: an attempt (courseAttempt), the answer sync over the course transport
 * (learn.respond with the componentId), the strip's words, and the stop's gate from every answer (CourseSlatePlayer
 * onAnswered → componentGate).
 */
function learner(svc, slug, ec) {
  const who = { kind: 'person', userId: 'owner' }
  let shown = null
  let gate = componentGate(null, gateOf(slug, ec.id).need)
  const transport = courseTransport({
    componentId: ec.id, stopId: ec.stepId, board: ec.model,
    respond: (input) => svc.respond(who, { itemId: ITEM(slug), ...input }),
    onAnswered: (result) => { gate = componentGate({ correct: result.correct ?? null }, gateOf(slug, ec.id).need) },
  })
  const sync = createAnswerSync({ send: (input) => transport.send(input), reread: async () => courseAttempt(ec.id, ec.model, null), onShown: (a) => { shown = a } })
  const count = ec.model.quiz.questions.length
  let index = 0
  const api = {
    who,
    get attempt() { return shown },
    get gate() { return gate },
    get index() { return index },
    words: () => checkStripWords({ index, count, attempt: shown, left: questionsLeft(ec.model, shown?.placements) }),
    start: (fresh) => { sync.reset(courseAttempt(ec.id, ec.model, null)); index = 0; void fresh },
    /** Answer the question shown, as the hook's onMove does, and turn as it would (by itself when done, else Next question). */
    async answer(right) {
      const q = ec.model.quiz.questions[index]
      const before = shown.placements
      const next = [...before.filter((p) => !q.cards.includes(p.cardId)), ...placementsFor(ec.model, ec.keys, q, right)]
      assert.equal(sync.move(next), true, 'an open attempt takes the move')
      await sync.idle()
      const to = nextQuestionIndex(ec.model, next, index)
      if (to !== null) index = to
    },
    /** Submit as the hook does: refused (and turned to the first left) while a question has no answer. */
    async submit() {
      const left = questionsLeft(ec.model, shown.placements)
      if (left.length) { index = left[0] - 1; return { refused: questionsLeftWords(left) } }
      await sync.idle()
      const graded = await transport.submit(shown.placements)
      sync.reset(graded)
      return graded
    },
  }
  return api
}

async function ownerSequence(slug, ec) {
  const svc = await world()
  const me = learner(svc, slug, ec)
  await svc.enroll(me.who, { itemId: ITEM(slug) })
  const count = ec.model.quiz.questions.length
  me.start()
  assert.equal(me.words(), `Question 1 of ${count} · ${questionsLeftWords(Array.from({ length: count }, (_, i) => i + 1))}`)
  // question 1 only, then Submit: refused, and the strip says what is left (prod graded "Score 4 of 10" here)
  await me.answer(false)
  assert.equal(me.index, 1, `${ec.id}: question 2 follows question 1`)
  const early = await me.submit()
  assert.equal(early.refused, `Answer questions 2–${count}`)
  assert.equal(me.attempt.state, 'open', 'nothing was graded')
  assert.equal(me.index, 1, 'the strip turned to the first question left')
  // the rest wrong, Submit: graded, not passed, Next stays locked and the strip says why
  while (questionsLeft(ec.model, me.attempt.placements).length) await me.answer(false)
  assert.match(me.words(), /Submit to grade$/)
  const failed = await me.submit()
  assert.equal(failed.state, 'submitted')
  assert.equal(failed.correct, false, `${ec.id}: all wrong does not pass`)
  assert.match(me.words(), /Score \d+ of \d+ · Not passed yet: try again$/)
  assert.deepEqual(me.gate, { answered: true, passed: false }, 'Next stays locked')
  // the stops that taught what was missed first (owner 2026-12-25: attempt 2 opens once they were looked at again)
  assert.equal((await svc.checkCard(me.who, { itemId: ITEM(slug), pathStepId: ec.pathStepId })).state, 'review')
  await lookBack(svc, me.who, ITEM(slug), ec.pathStepId)
  // Try again: nothing of the failed attempt is left
  me.start(true)
  assert.equal(me.attempt.state, 'open')
  assert.deepEqual(me.attempt.placements, [])
  assert.equal(me.attempt.score, undefined)
  assert.equal(me.attempt.perQuestion, null)
  assert.equal(me.index, 0)
  assert.doesNotMatch(me.words(), /Score/)
  // every question right, one after another (each turns to the next), Submit: passed, Next unlocks
  for (let i = 0; i < count; i += 1) {
    assert.equal(me.index, i, `${ec.id}: question ${i + 1} is shown in turn`)
    await me.answer(true)
  }
  assert.match(me.words(), /Submit to grade$/)
  const passed = await me.submit()
  assert.equal(passed.state, 'submitted')
  assert.equal(passed.correct, true, `${ec.id}: all right passes`)
  assert.equal(passed.score, passed.max)
  assert.match(me.words(), /· Passed$/)
  assert.deepEqual(me.gate, { answered: true, passed: true }, 'Next unlocks')
}

for (const ec of eraChecks('security-awareness')) {
  test(`owner's sequence on the Security course ${ec.stepId}: wrong, Submit, Try again, all right, Next unlocks`, () => ownerSequence('security-awareness', ec))
}
for (const ec of eraChecks('ai-2010-2026')) {
  test(`owner's sequence on the AI course ${ec.stepId}: wrong, Submit, Try again, all right, Next unlocks`, () => ownerSequence('ai-2010-2026', ec))
}

test('an era check with two chips of the same words is passed whichever lies in which of their columns', async () => {
  const course = structuredClone(entry('security-awareness')), same = { type: 'match', prompt: 'Match each.', targets: ['X', 'Y'], pairs: [{ item: 'Lab', target: 'X' }, { item: 'Lab', target: 'Y' }] }
  course.steps.find((step) => step.stepId === 'check-phishing').questions = [same]
  const { content, secrets } = packCompiled(compiled(course)), ec = [...componentsOf(content, secrets).values()].find((c) => c.stepId === 'ec-check-phishing')
  const svc = await world([course]), itemId = ITEM('security-awareness'), [one, two] = ec.model.quiz.questions[0].cards
  for (const [who, lanes, correct] of [['ada', ['c1', 'c2'], true], ['ben', ['c2', 'c1'], true], ['cy', ['c1', 'c1'], false]]) {
    const person = { kind: 'person', userId: who, tokenId: null, scopes: [] }
    await svc.enroll(person, { itemId })
    const placements = [one, two].map((cardId, i) => ({ cardId, laneId: lanes[i], index: 0 }))
    const out = await svc.respond(person, { itemId, stepId: ec.stepId, componentId: ec.id, answer: { placements } })
    assert.equal(out.result?.correct ?? out.correct, correct, `${lanes}: ${JSON.stringify(out).slice(0, 300)}`)
  }
})

test('the AI and Security era checks are the ones the owner named', () => {
  assert.deepEqual(eraChecks('ai-2010-2026').map((c) => c.stepId), ['c-check-era-1', 'c-check-era-2', 'c-check-era-3'])
  assert.ok(eraChecks('security-awareness').some((c) => c.stepId === 'ec-check-phishing'))
  assert.equal(gateOf('security-awareness', 'ec-check-phishing__board').need, 'passed')
})

// ---- the strip and the hook are wired to these pieces --------------------------------------------------------------

test('the strip shows labeled question controls and the hook turns, gates Submit and resets on Try again', () => {
  const read = (path) => readFileSync(new URL(`../web/app/imports/ui/components/learn/${path}`, import.meta.url), 'utf8')
  const bar = read('CheckBar.jsx')
  assert.match(bar, />‹ Previous question<\/Button>/)
  assert.match(bar, />Next question ›<\/Button>/)
  assert.match(bar, /aria-label="Next question"/)
  assert.match(bar, /checkStripWords\(\{ index, count, attempt, answered, left, group, practice, once \}\)/)
  const hook = read('useComponentTaking.js')
  // a done question turns to the next by itself, said in the strip
  assert.match(hook, /questionDone\(whole, next, qid\) && !questionDone\(whole, now\.placements, qid\)/)
  assert.match(hook, /setNote\(`Question \$\{to \+ 1\} of \$\{count\}`\)/)
  // Submit waits for every question
  assert.match(hook, /const left = count > 1 \? questionsLeft\(boardRef\.current, attemptRef\.current\.placements\) : \[\]\s*\n\s*if \(left\.length\)/)
  // Try again: a fresh attempt, question 1, nothing turning
  assert.match(hook, /await start\(true\)\s*\n\s*lastState\.current = attemptRef\.current\?\.state \?\? null\s*\n\s*setIndex\(0\)/)
  // the player keeps what was sent (a check's placements) with the score, and an era slate read later draws the answers
  // as they are now
  const player = read('CourseSlatePlayer.jsx')
  assert.match(player, /onAnswered: \(result, sent\) =>/)
  assert.match(player, /Array\.isArray\(sent\.placements\) \? \{ placements: sent\.placements \}/)
  assert.match(player, /const saved = Object\.fromEntries\(boards\.map\(\(b\) => \[b\.id, answerOfBoard\(b, componentsRef\.current\[b\.id\]\)\]\)\)/)
})
