// A course answer graded not quite right is answered again by moving a chip (owner, 2026-12-05 on TEST: "it should
// shake the message or something saying wrong, and then auto let the user try again"), and an answer given zoomed in
// brings the stop's question and reveal back into view. The pure rules here; the browser proof is
// learn-course-wrong-retry.spec.mjs (a real drag, wrong then right, no Try again; containment at 1440 and 390).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { buildQuizBoard } from '../web/app/imports/api/common/learn/quiz.mjs'
import { courseAttempt, reopenedAttempt, retriesOnMove, wrongWords } from '../web/app/imports/api/common/learn/component-taking.mjs'
import { answerCutOff } from '../web/app/imports/api/common/learn/course-play.mjs'

const app = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')

// one question, one chip: answered the moment it lands (a prediction, a single check)
const single = buildQuizBoard({ title: 'Your call', questions: [{ prompt: 'Is a 2 a.m. sign-in an incident?', type: 'single', choices: ['Yes, always', 'Not by itself', 'Only a manager'], answer: 1 }] })
// two questions: answered at Check or Submit
const several = buildQuizBoard({ title: 'Check', questions: [
  { prompt: 'One?', type: 'single', choices: ['a', 'b'], answer: 0 },
  { prompt: 'Two?', type: 'single', choices: ['c', 'd'], answer: 1 },
] })
const board = (built) => built.workshop ?? built.model ?? built.board ?? built

test('a graded answer that was not all right is answered again by a move; a right one, an open one, an ungraded one are not', () => {
  const b = board(single)
  const wrong = { attemptId: 'x', rev: 1, state: 'submitted', placements: [{ cardId: 'a', laneId: 'c1', index: 0 }], perQuestion: [{ qid: 'q1', marks: { a: false } }], score: 0, max: 1, scoreText: '0 of 1', correct: false }
  assert.equal(retriesOnMove(wrong, b), true)
  assert.equal(retriesOnMove({ ...wrong, score: 1, correct: true }, b), false, 'right: kept, as before')
  assert.equal(retriesOnMove({ ...wrong, state: 'open' }, b), false, 'open: nothing to reopen')
  assert.equal(retriesOnMove({ ...wrong, score: undefined, max: undefined, correct: false }, b), true, 'no score: its correct says')
  assert.equal(retriesOnMove({ ...wrong, score: undefined, max: undefined, correct: null }, b), false, 'a check group board waiting for its group: no')
  assert.equal(retriesOnMove(wrong, { kind: 'axis', axis: { mode: 'values' }, cards: [] }), false, 'an ungraded round 2 board has nothing to reopen (graded ones: learn-wrong-retry-all.test.mjs)')
  assert.equal(retriesOnMove(wrong, null), false)
})

test('the reopened answer keeps the chips where they are, graded nothing', () => {
  const b = board(single)
  const saved = { placements: [{ cardId: 'a', laneId: 'c1', index: 0 }], perQuestion: [{ qid: 'q1', marks: { a: false } }], score: 0, max: 1, correct: false }
  const graded = courseAttempt('comp', b, saved)
  assert.equal(graded.state, 'submitted')
  const open = reopenedAttempt(graded)
  assert.equal(open.state, 'open')
  assert.deepEqual(open.placements, saved.placements)
  assert.equal(open.perQuestion, null)
  for (const gone of ['score', 'max', 'scoreText', 'correct']) assert.equal(gone in open, false, gone)
  assert.equal(open.attemptId, 'comp')
})

test('the not-quite words: another column on a drop, the same button again on a board answered at Check or Submit', () => {
  assert.equal(wrongWords(board(single), { practice: true }), 'Not quite. Try another column.')
  assert.equal(wrongWords(board(single)), 'Not quite. Try another column.')
  assert.equal(wrongWords(board(several), { practice: true }), 'Not quite. Move your chips, then Check again.')
  assert.equal(wrongWords(board(several)), 'Not quite. Move your chips, then Submit again.')
  for (const words of [wrongWords(board(single)), wrongWords(board(several))]) assert.doesNotMatch(words, /[A-Z]{3,}|colour|analyse/, 'course voice, US spelling, no all-caps')
})

test('cut off: a question or reveal past the stage on any side', () => {
  const frame = { left: 0, top: 0, right: 1440, bottom: 900 }
  assert.equal(answerCutOff([{ left: 85, right: 1184, top: 290, bottom: 330 }], frame), false)
  assert.equal(answerCutOff([{ left: -727, right: 1599, top: 66, bottom: 161 }], frame), true, 'the owner\'s zoomed-in view')
  assert.equal(answerCutOff([{ left: 85, right: 1184, top: 290, bottom: 330 }, { left: 100, right: 1300, top: 850, bottom: 950 }], frame), true, 'a reveal below the screen')
  assert.equal(answerCutOff([{ left: 0, right: 0, top: 0, bottom: 0 }], frame), false, 'an empty box is not cut off')
  assert.equal(answerCutOff([], frame), false)
  assert.equal(answerCutOff([{ left: -50, right: 10, top: 0, bottom: 10 }], null), false)
})

test('wiring: the hook reopens on a move and says not quite; the strip hides Try again then, shakes once, says it aloud; the player reframes', () => {
  const hook = app('imports/ui/components/learn/useComponentTaking.js')
  assert.match(hook, /if \(course && qid && retriesOnMove\(now, whole, \{ release: releaseRef\.current \}\)\) \{\s*now = reopenedAttempt\(now\)\s*sync\.reset\(now\)/)
  assert.match(hook, /cheer\(attempt, true\)\s*sayWrong\(attempt\)/)
  assert.match(hook, /cheer\(graded, true\)\s*sayWrong\(graded\)/)
  assert.match(hook, /retry: Boolean\(course && retriesOnMove\(attempt, board, \{ release \}\)\)/)
  const strip = app('imports/ui/components/learn/CheckBar.jsx')
  assert.match(strip, /\{submitted && !retry && !once && <Button/)
  assert.match(strip, /role="status" aria-live="polite" aria-atomic="true"[^>]*data-check-wrong-said=""/)
  assert.match(strip, /'@media \(prefers-reduced-motion: reduce\)': \{ animation: 'none' \}/)
  const keys = app('imports/ui/components/learn/CheckKeys.jsx')
  assert.equal((keys.match(/attempt\?\.state !== 'open' && !check\.retry/g) || []).length, 2, 'the keyboard answers again too')
  const player = app('imports/ui/components/learn/CourseSlatePlayer.jsx')
  assert.match(player, /setTimeout\(\(\) => frameAnswer\(id\), 0\)/)
  // (asked of the presenter's settle, which waits for the finger: course-explanation-fits.test.mjs plays it)
  assert.match(player, /const frameAnswer = \(id\) => presenter\.current\?\.settle\?\.\(\(\) => \{[\s\S]{0,300}if \(id !== componentRef\.current [\s\S]{0,900}return answerCutOff\(rects, host\.getBoundingClientRect\(\)\)\n  \}, \{ back: true \}\)/)
})
