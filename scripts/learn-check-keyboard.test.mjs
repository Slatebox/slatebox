// Answering a knowledge check by keyboard (Slatebox Learn, check-keyboard.mjs and CheckKeys.jsx): arrow keys or Tab
// to a chip, Enter to pick it up, arrow keys to a column, Enter to put it there; the same placements a drag makes, and
// the grade that follows; every step said through a live region. The rules are pure; the wiring is checked in the source.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { buildQuizBoard } from '../web/app/imports/api/common/learn/quiz.mjs'
import { answeredCount, checkStageView, placementsAfterMove } from '../web/app/imports/api/common/learn/check-taking.mjs'
import { KEYBOARD_WORDS, drawnAfterKeyboard, keyboardStage, rovingIndex } from '../web/app/imports/api/common/learn/check-keyboard.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { validateWorkshop, workshopCandidate, gradeQuiz } = appRequire('slateboxjs/workshops/model')
appRequire('slateboxjs/workshops/behaviour')
const ui = (path) => readFileSync(new URL('../web/app/imports/ui/' + path, import.meta.url), 'utf8')

const { workshop, keys } = buildQuizBoard({ title: 'Era one', mode: 'graded', questions: [
  { type: 'single', prompt: 'Which network won ImageNet in 2012?', choices: ['AlexNet', 'VGG', 'ResNet'], answer: 'AlexNet' },
  { type: 'truefalse', prompt: 'The transformer paper came out in 2017.', answer: true },
  { type: 'order', prompt: 'Earliest first.', items: ['Deep Blue', 'AlexNet', 'AlphaGo'] },
] })
const board = validateWorkshop(structuredClone(workshop))

test('the keyboard row reads the shown question: its chips with where they are, its columns with the tray first as "Not answered"', () => {
  const stage = keyboardStage(board, { placements: [], qid: 'q1' })
  assert.equal(stage.prompt, 'Which network won ImageNet in 2012?')
  assert.deepEqual(stage.lanes.map((lane) => lane.label), ['Not answered', 'AlexNet', 'VGG', 'ResNet'])
  assert.deepEqual(stage.chips.map((chip) => [chip.id, chip.placed, chip.laneLabel]), [['q1-answer', false, 'Not answered']])
  assert.equal(keyboardStage({ lanes: [], cards: [] }, { qid: 'q1' }), null, 'not a check')
})

test('a keyboard placement is the same answer a drag makes, and grades the same', () => {
  const frozen = structuredClone(board)
  let byKeys = []
  let byDrag = []
  const answer = (qid, cardId, laneId) => {
    byKeys = placementsAfterMove(board, byKeys, drawnAfterKeyboard(board, { placements: byKeys, qid, cardId, laneId }), qid)
    byDrag = placementsAfterMove(board, byDrag, workshopCandidate(checkStageView(board, { placements: byDrag, qid }), cardId, laneId), qid)
  }
  answer('q1', 'q1-answer', 'c1')
  answer('q2', 'q2-answer', 'c1')
  for (const [slot, cardId] of keys['k-q3'].order.entries()) answer('q3', cardId, board.quiz.questions[2].lanes[slot])
  assert.deepEqual(byKeys, byDrag)
  assert.equal(answeredCount(board, byKeys), 3)
  const grade = gradeQuiz(board, byKeys, keys)
  assert.equal(grade.score, grade.max, 'all right by keyboard')
  // the row says where each chip went
  assert.equal(keyboardStage(board, { placements: byKeys, qid: 'q1' }).chips[0].laneLabel, 'AlexNet')
  // back to the tray: not answered
  byKeys = placementsAfterMove(board, byKeys, drawnAfterKeyboard(board, { placements: byKeys, qid: 'q1', cardId: 'q1-answer', laneId: board.quiz.tray }), 'q1')
  assert.equal(answeredCount(board, byKeys), 2)
  assert.deepEqual(board, frozen, 'the board everyone sees never moves')
  // a chip or a column of another question: nothing
  assert.equal(drawnAfterKeyboard(board, { placements: [], qid: 'q1', cardId: 'q2-answer', laneId: 'c1' }), null)
  assert.equal(drawnAfterKeyboard(board, { placements: [], qid: 'q1', cardId: 'q1-answer', laneId: 'nope' }), null)
})

test('arrow keys wrap, Home and End jump, other keys do nothing; the words said at each step', () => {
  assert.equal(rovingIndex(0, 'ArrowRight', 3), 1)
  assert.equal(rovingIndex(2, 'ArrowDown', 3), 0)
  assert.equal(rovingIndex(0, 'ArrowLeft', 3), 2)
  assert.equal(rovingIndex(1, 'Home', 3), 0)
  assert.equal(rovingIndex(0, 'End', 3), 2)
  assert.equal(rovingIndex(0, 'a', 3), null)
  assert.equal(rovingIndex(0, 'ArrowRight', 0), null)
  const chip = { label: 'Answer', placed: false, laneLabel: 'Not answered' }
  assert.equal(KEYBOARD_WORDS.chip(chip), 'Answer, not answered.')
  assert.equal(KEYBOARD_WORDS.placed(chip, { label: 'AlexNet', tray: false }), 'Answer placed in AlexNet.')
  assert.equal(KEYBOARD_WORDS.placed(chip, { label: 'Not answered', tray: true }), 'Answer taken back: not answered.')
})

test('the wiring: the strip carries the keyboard row, which answers through the drag\'s own path and says each step politely', () => {
  const bar = ui('components/learn/CheckBar.jsx')
  assert.match(bar, /<CheckKeys check=\{check\} \/>/)
  const hook = ui('components/learn/useComponentTaking.js')
  assert.match(hook, /\n    board,\n/, 'the hook hands the whole board to the keyboard row')
  const keysUi = ui('components/learn/CheckKeys.jsx')
  assert.match(keysUi, /check\.check\.onMove\(drawn\)/, 'a placement goes where a drag goes (learn.answer)')
  assert.match(keysUi, /role="toolbar"/)
  assert.match(keysUi, /aria-live="polite"/)
  assert.match(keysUi, /tabIndex=\{index === at \? 0 : -1\}/, 'one tab stop: a roving tabindex')
  assert.match(keysUi, /'Escape'/)
  assert.match(keysUi, /'&:not\(:focus-within\)': tucked/, 'out of sight until focused, never out of a screen reader')
})
