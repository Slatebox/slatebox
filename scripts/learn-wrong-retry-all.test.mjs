// A wrong answer is answered again by a move on every course board, not only a board of columns (owner rule, memory
// learn-in-slatebox: "a wrong drop shakes, shows a short 'not quite' message, and lets the learner try again right
// away. Never a locked card that needs a 'Try again' button."). course/wrong-retry did it for boards of columns; here
// the round 2 boards, per type, on the real compiled courses (Incident response, AI 2010-2026):
//   a timeline (several moments at Submit, or one moment on its drop)  answered again by a move; the truth's spots
//                                                                      and drift lines come off with that move
//   a tree, a flow (at Submit)                                         answered again by a move; the truth comes off
//   an estimate (a point or a range) with its truth on the board       answered once, by design: "Answered: here's
//                                                                      the truth.", no Try again button
//   an estimate in a check group, its truth held back until the pass   answered again by a move (nothing gives it away)
//   a spectrum, a ranking (ungraded)                                   open as always: every move answers again
// The browser proof is learn-course-wrong-retry-all.spec.mjs (a real drag on each type at 1440 and 390).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import 'slateboxjs/workshops/behaviour'
import { seededLibraryCourses } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { compiledCourse } from '../web/app/server/learn/course-pack.mjs'
import { answeredOnce, attemptAfterRespond, isEstimate, ONCE_WORDS, reopenedAttempt, retriesOnMove, withoutTruth, wrongWords } from '../web/app/imports/api/common/learn/component-taking.mjs'
import { checkStripWords } from '../web/app/imports/api/common/learn/check-taking.mjs'
import { ROUND2_KEY_WORDS } from '../web/app/imports/api/common/learn/round2-keyboard.mjs'

const app = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')
const courses = Object.fromEntries(seededLibraryCourses('test').filter((e) => ['incident-response', 'ai-2010-2026'].includes(e.slug)).map((e) => [e.slug, compiledCourse(e)]))
const boardOf = (slug, id) => {
  for (const slate of courses[slug].slates) for (const b of slate.boards || []) if (b.id === id || b.stepId === id) return b.model
  throw new Error(`no board ${id} in ${slug}`)
}
// a graded answer as learn.respond hands it back: partly right, with the truth released (or held back in a group)
const graded = (board, { score = 1, max = 2, truth = { at: { x: 1 } } } = {}) => ({
  attempt: attemptAfterRespond('comp', board, [], { score, max, correct: score >= max, perQuestion: [{ qid: 'q1', points: score, max, sentence: 'Question 1: close. One of two in place.' }] }, { response: { t: 'values', at: {} }, drawn: { ...board, ...(truth && { truth }) } }),
  release: truth ? { truth } : null,
})

const TYPES = [
  ['a timeline of several moments, at Submit', 'incident-response', 'q-guide-history', 'Not quite. Move the moments, then Submit again.'],
  ['a timeline of one moment, on its drop', 'ai-2010-2026', 'q-timeline-chatgpt', 'Not quite. Drag the marker again.'],
  ['a tree, at Submit', 'incident-response', 'c-check-incidents', 'Not quite. Move the cards, then Submit again.'],
  // a slot holds one piece: the words say how a piece changes place (back to the board's own tray, "Pieces")
  ['a flow, at Submit', 'incident-response', 'c-check-recover', 'Not quite. Move a piece back to Pieces to swap it, then Submit again.'],
]

for (const [what, slug, id, words] of TYPES) {
  test(`${what}: a not-quite answer is answered again by a move, its truth off the board, the strip says what to move`, () => {
    const board = boardOf(slug, id)
    const { attempt, release } = graded(board)
    assert.equal(attempt.state, 'submitted')
    assert.equal(retriesOnMove(attempt, board, { release }), true, 'answered again by a move, no Try again')
    assert.equal(answeredOnce(attempt, board, { release }), false)
    const open = reopenedAttempt(attempt)
    assert.equal(open.state, 'open')
    assert.deepEqual(open.response, attempt.response, 'their answer stays where they left it')
    assert.equal('truth' in open.drawn, false, 'the truth comes off with the move')
    for (const gone of ['score', 'max', 'scoreText', 'correct']) assert.equal(gone in open, false, gone)
    assert.equal(wrongWords(board), words)
    assert.doesNotMatch(words, /[A-Z]{3,}|colour|analyse/, 'course voice, US spelling, no all-caps')
    // all right stays as it was
    assert.equal(retriesOnMove(graded(board, { score: 2, max: 2 }).attempt, board, { release }), false, 'right: kept')
  })
}

test('practice boards say Check, not Submit', () => {
  assert.equal(wrongWords(boardOf('incident-response', 'c-check-recover'), { practice: true }), 'Not quite. Move a piece back to Pieces to swap it, then Check again.')
})

for (const [what, slug, id] of [['an estimate of one marker', 'incident-response', 'q-then-days'], ['an estimate of a range', 'ai-2010-2026', 'q-estimate-alexnet']]) {
  test(`${what}: with its truth on the board it is answered once, by design ("Answered: here's the truth."), no Try again`, () => {
    const board = boardOf(slug, id)
    assert.equal(isEstimate(board), true)
    const { attempt, release } = graded(board, { score: 0, max: 1 })
    assert.equal(answeredOnce(attempt, board, { release }), true)
    assert.equal(retriesOnMove(attempt, board, { release }), false, 'the truth is the point: nothing to try again')
    assert.equal(ONCE_WORDS.line, 'Answered: here’s the truth.')
    // the strip never says "try again" on it
    assert.doesNotMatch(checkStripWords({ count: 1, attempt, once: true }), /try again/i)
    assert.match(checkStripWords({ count: 1, attempt }), /try again/i, 'a board answered again still says it')
    // a check group holding the truth back until the group passes: nothing gives the answer away, so it is moved again
    const held = graded(board, { score: 0, max: 1, truth: null })
    assert.equal(answeredOnce(held.attempt, board, { release: held.release }), false)
    assert.equal(retriesOnMove(held.attempt, board, { release: held.release }), true)
  })
}

test('ungraded round 2 boards (a spectrum, a ranking) are never locked: nothing to reopen', () => {
  for (const id of ['q-start-ready', 'q-call-first']) {
    const board = boardOf('incident-response', id)
    const answered = attemptAfterRespond('comp', board, [], {}, {})
    assert.equal(answered.state, 'open')
    assert.equal(retriesOnMove(answered, board), false)
  }
})

test('withoutTruth: the drawn board less its released truth, the rest untouched', () => {
  assert.deepEqual(withoutTruth({ kind: 'nest', cards: [1], truth: { parent: {} } }), { kind: 'nest', cards: [1] })
  const plain = { kind: 'nest', cards: [] }
  assert.equal(withoutTruth(plain), plain)
  assert.equal(withoutTruth(null), null)
})

test('wiring: the hook reopens round 2 answers too and takes their truth off; the strip and the keys follow', () => {
  const hook = app('imports/ui/components/learn/useComponentTaking.js')
  assert.match(hook, /if \(course && qid && retriesOnMove\(now, whole, \{ release: releaseRef\.current \}\)\) \{\s*now = reopenedAttempt\(now\)\s*sync\.reset\(now\)/)
  assert.match(hook, /if \(isRound2\(whole\) && releaseRef\.current\?\.truth\) \{\s*releaseRef\.current = null\s*setRelease\(null\)\s*handlers\.current\.onRelease\?\.\(null, \[\]\)/)
  assert.match(hook, /const drawn = releaseRef\.current\?\.truth \? seen : withoutTruth\(seen\)/)
  assert.match(hook, /releaseRef\.current = result\.release\s*setRelease\(result\.release\)/, 'the grade is read against what it released, at once')
  assert.match(hook, /once: Boolean\(course && answeredOnce\(attempt, board, \{ release \}\)\)/)
  assert.doesNotMatch(hook, /isRound2\(board\) \|\| !checkQuestions/, 'round 2 boards no longer excluded')
  const strip = app('imports/ui/components/learn/CheckBar.jsx')
  assert.match(strip, /\{submitted && !retry && !once && <Button/)
  assert.match(strip, /else if \(once\) line = onceLine\(graded\)/)
  assert.match(strip, /else if \(once\) spoken = <span>\{ONCE_WORDS\.line\}<\/span>/, 'answered once is said aloud too')
  const keys = app('imports/ui/components/learn/Round2Keys.jsx')
  assert.match(keys, /attempt\?\.state !== 'open' && !check\.retry\) \{ setSaid\(check\.once \? W\.once : W\.submitted\)/)
  assert.equal(ROUND2_KEY_WORDS.once, 'Answered: here’s the truth. An estimate is answered once.')
})
