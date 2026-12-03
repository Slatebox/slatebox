// Taking a knowledge check on the canvas (Slatebox Learn): the learner sees one question at a time as the board itself
// (its prompt the title, its columns named for it, their own chips where they put them), drags the chips like any card,
// and submits from the check strip. Their placements go to their attempt (learn.answer), never to the board. The rules
// are pure (check-taking.mjs, over the engine's applyPlacements, quizStageBoard and markQuizResults); the drag is the
// engine's own (workshopCandidate); the wiring is checked in the source.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { buildQuizBoard } from '../web/app/imports/api/common/learn/quiz.mjs'
import { answeredCount, checkErrorWords, checkQuestions, checkStageView, checkStripWords, placementsAfterMove, questionSentence, takesCheck } from '../web/app/imports/api/common/learn/check-taking.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { validateWorkshop, workshopCandidate, gradeQuiz } = appRequire('slateboxjs/workshops/model')
appRequire('slateboxjs/workshops/behaviour')
const ui = (path) => readFileSync(new URL('../web/app/imports/ui/' + path, import.meta.url), 'utf8')

const { workshop, keys } = buildQuizBoard({ title: 'Era one', mode: 'graded', questions: [
  { type: 'single', prompt: 'Which network won ImageNet in 2012?', choices: ['AlexNet', 'VGG', 'ResNet'], answer: 'AlexNet', explain: 'AlexNet, by a wide margin.' },
  { type: 'truefalse', prompt: 'The transformer paper came out in 2017.', answer: true },
  { type: 'order', prompt: 'Earliest first.', items: ['Deep Blue', 'AlexNet', 'AlphaGo'] },
] })
const board = validateWorkshop(structuredClone(workshop))

test('who takes a check: anyone on a course check step, otherwise only someone who cannot edit it; never a board without questions', () => {
  assert.equal(takesCheck({ board, canEdit: false }), true)
  assert.equal(takesCheck({ board, canEdit: true }), false, 'the author edits their check outside a course')
  assert.equal(takesCheck({ board, canEdit: true, learnStepKind: 'check' }), true, 'in learn mode the author takes it as a learner would')
  assert.equal(takesCheck({ board: { ...board, quiz: undefined }, canEdit: false }), false)
  assert.equal(checkQuestions(null), null)
})

test('one question at a time: a board the engine draws, its prompt the title, its columns named for it, only its chips', () => {
  for (const question of board.quiz.questions) {
    const view = checkStageView(board, { placements: [], qid: question.qid })
    assert.doesNotThrow(() => validateWorkshop(structuredClone(view)), question.qid)
    assert.equal(view.title, question.prompt)
    assert.deepEqual(view.lanes.map((lane) => lane.id), ['answers', ...question.lanes])
    assert.deepEqual(view.lanes.slice(1).map((lane) => lane.label), question.labels)
    assert.deepEqual(view.cards.map((card) => card.id).sort(), [...question.cards].sort())
  }
  // An unknown question shows the first.
  assert.equal(checkStageView(board, { qid: 'nope' }).title, board.quiz.questions[0].prompt)
})

test('a drag on the canvas is the learner\'s answer: the engine moves the chip, the placements follow, the board never moves', () => {
  const frozen = structuredClone(board)
  let placements = []
  // Question 1: the chip dragged to AlexNet (c1), exactly as the engine's drop makes it.
  let view = checkStageView(board, { placements, qid: 'q1' })
  placements = placementsAfterMove(board, placements, workshopCandidate(view, 'q1-answer', 'c1'), 'q1')
  assert.deepEqual(placements, [{ cardId: 'q1-answer', laneId: 'c1', index: 0 }])
  assert.equal(answeredCount(board, placements), 1)
  // Question 2: True (c1). Question 1 keeps its answer.
  view = checkStageView(board, { placements, qid: 'q2' })
  placements = placementsAfterMove(board, placements, workshopCandidate(view, 'q2-answer', 'c1'), 'q2')
  assert.deepEqual(placements.map((p) => p.cardId).sort(), ['q1-answer', 'q2-answer'])
  // Question 3: each item into its slot, in the key's order.
  for (const [slot, cardId] of keys['k-q3'].order.entries()) {
    view = checkStageView(board, { placements, qid: 'q3' })
    const next = workshopCandidate(view, cardId, 'c' + (slot + 1))
    assert.ok(next, `${cardId} can go to slot ${slot + 1}`)
    placements = placementsAfterMove(board, placements, next, 'q3')
  }
  assert.equal(answeredCount(board, placements), 3)
  // The view shows the learner's chips where they put them; the board is as it was.
  assert.deepEqual(checkStageView(board, { placements, qid: 'q1' }).cards.map((c) => [c.id, c.laneId]), [['q1-answer', 'c1']])
  assert.deepEqual(board, frozen)
  // Graded on the server's key: all right; the view rings each chip.
  const grade = gradeQuiz(board, placements, keys)
  assert.equal(grade.score, grade.max)
  const ringed = checkStageView(board, { placements, perQuestion: grade.perQuestion, qid: 'q1' })
  assert.match(ringed.cards[0].label, /^✓ /)
  assert.equal(ringed.cards[0].look.borderColor, '#2e7d32')
  // A chip dragged back to the tray is unanswered again.
  view = checkStageView(board, { placements, qid: 'q1' })
  placements = placementsAfterMove(board, placements, workshopCandidate(view, 'q1-answer', 'answers'), 'q1')
  assert.equal(placements.some((p) => p.cardId === 'q1-answer'), false)
  assert.equal(answeredCount(board, placements), 2)
})

test('the check strip: which question, how many answered, the score and the question\'s sentence once graded', () => {
  assert.equal(checkStripWords({ index: 1, count: 3, attempt: { state: 'open' }, answered: 2 }), 'Question 2 of 3 · 2 of 3 answered')
  assert.equal(checkStripWords({ index: 0, count: 3, attempt: { state: 'submitted', scoreText: '4 of 5' } }), 'Question 1 of 3 · Score 4 of 5')
  const graded = { state: 'submitted', perQuestion: [{ qid: 'q1', sentence: 'Question 1: right. AlexNet, by a wide margin.' }] }
  assert.equal(questionSentence(graded, 'q1'), 'Question 1: right. AlexNet, by a wide margin.')
  assert.equal(questionSentence({ state: 'open' }, 'q1'), '')
  assert.match(checkErrorWords({ error: 'stale' }), /another tab/)
  assert.equal(checkErrorWords({ error: 'unauthorized', reason: 'Sign in, or open the slate as a guest, to take a knowledge check.' }), 'Sign in, or open the slate as a guest, to take a knowledge check.')
})

test('the wiring: the canvas draws the learner\'s view, their moves go to learn.answer, the strip submits, the course bar hears the grade', () => {
  const hook = ui('components/workshop/useWorkshopOnCanvas.js')
  assert.match(hook, /check = null \}\) \{/)
  assert.match(hook, /\.\.\.\(checkRef\.current && \{ answering: true \}\)/)
  assert.match(hook, /const wanted = drawnModel\(known\.current\.model\.workshop\)/)
  assert.match(hook, /return Promise\.resolve\(checkRef\.current\.onMove\(_next, change\)\)/)
  assert.match(hook, /controller\?\.setReadOnly\(!\(editable \|\| taking\)\)/)
  assert.match(hook, /editable && !taking && controlsMode !== 'off'/)
  const taking = ui('components/learn/useCheckTaking.js')
  for (const call of ["'learn.startAttempt'", "'learn.answer'", "'learn.submit'"]) assert.ok(taking.includes(call), call)
  const strip = ui('components/learn/CheckBar.jsx')
  for (const marker of ['data-check-submit', 'data-check-again', 'data-check-next', 'data-check-prev', 'onClick={check.submit}', 'onClick={check.again}']) assert.ok(strip.includes(marker), marker)
  const canvas = ui('pages/Canvas.jsx')
  assert.match(canvas, /const checkTaking = useCheckTaking\(\{ shareId: id, enabled: Boolean\(workshopSlate && !asEmbed\), learnStepKind: learnMode\.place\?\.step\.kind \?\? null \}\)/)
  assert.match(canvas, /check: checkTaking\.check,/)
  assert.match(canvas, /<LearnBar shareId=\{slate\.current\.shareId \?\? id\} mode=\{learnMode\} check=\{checkTaking\}/)
  assert.match(canvas, /!learnMode\.place && \(\s*<CheckBar check=\{checkTaking\}/)
  const bar = ui('components/learn/LearnBar.jsx')
  assert.match(bar, /kind === 'check' && <CheckBar check=\{check\}/)
  assert.match(bar, /if \(graded\.credential\?\.verifyUrl\) setEarned\(graded\.credential\)/)
  // plain words, US spelling, "agent" not "AI"
  for (const text of [strip, taking]) assert.doesNotMatch(text, /\bAI\b|colour|behaviour(?!s?\b.*slateboxjs)/)
})
