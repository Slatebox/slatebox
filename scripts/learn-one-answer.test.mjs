// One way to answer a course's question (owner, 2026-12-25: a tabletop seemed to have two ways to answer, and "Your
// answer" could be a check mark). The strip on top only says things; the one button at the lower right is quiet while the
// answer is missing, then Submit (Check in practice), then Next or the next attempt; and a choice is answered by a press
// that makes an answer's open mark a check. Held here on the real compiled library courses:
//   the view of a choice    every choice of every course, ids and grading as stored, a stored answer comes back as a check
//   what a press does       one answer moves, several are added and taken back, a piece is never placed by a press
//   what a screen shows     no column of waiting chips, nothing said that the board as it was did not say
//   the button's states     and the words a screen reader hears for them
// learn-one-answer-button.test.mjs holds the presenter's side; learn-one-answer.spec.mjs plays it in a browser.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import 'slateboxjs/workshops/behaviour'
import { validateWorkshop } from 'slateboxjs/workshops/model'
import { seededLibraryCourses } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { compiledCourse } from '../web/app/server/learn/course-pack.mjs'
import { courseAsGiven } from './lib/as-given.mjs'
import { ANSWER_MARKS, answerKind, answerLayout, answerNames, answerStage, answerStyle, asAnswers, drawnAsAnswers, drawnHeight, fitStations, pressedAnswer, unusedRoom } from '../web/app/imports/api/common/learn/answer-view.mjs'
import { answerProgress, missingWords, opensAt, unansweredStop, wayOf } from '../web/app/imports/api/common/learn/answer-way.mjs'
import { assessmentVerdict } from '../web/app/imports/api/common/learn/assessment.mjs'
import { checkStageView, placementsAfterMove } from '../web/app/imports/api/common/learn/check-taking.mjs'
import { phoneSlate } from '../web/app/imports/api/common/learn/course-phone-play.mjs'
import { answerBoards } from '../web/app/imports/ui/components/learn/answerBoards.mjs'
import { answersOnDrop, answersWhenWhole, changesOnMove, courseAttempt, isGraded, isRound2, writeRule } from '../web/app/imports/api/common/learn/component-taking.mjs'

const courses = seededLibraryCourses('test').filter((entry) => entry.script).map((entry) => ({ slug: entry.slug, compiled: compiledCourse(entry), given: courseAsGiven(entry) }))
const boards = courses.flatMap(({ slug, compiled }) => compiled.slates.flatMap((slate) => (slate.boards || []).map((spec) => ({ slug, slate, spec, board: spec.model })))).filter(({ board }) => board?.quiz?.questions?.length)
const choices = boards.flatMap((one) => one.board.quiz.questions.map((question) => ({ ...one, qid: question.qid, question, kind: answerKind(one.board, question.qid) })).filter((c) => c.kind))
const one = choices.find((c) => c.kind === 'one' && isGraded(c.board) && c.question.lanes.length > 2)
const many = choices.find((c) => c.kind === 'many')
const poll = choices.find((c) => c.kind === 'one' && !isGraded(c.board) && c.board.behaviour?.rules?.some((rule) => rule.kind === 'tally'))
const pieces = boards.find(({ board }) => isGraded(board) && !answerKind(board) && !board.kind && board.quiz.questions[0].cards.length > 2)
const placed = (c, laneId, cardId = c.question.cards[0]) => [{ cardId, laneId, index: 0 }]

test('the library has every kind of choice to hold', () => {
  assert.ok(courses.length > 10, `${courses.length} courses`)
  for (const [what, found] of Object.entries({ one, many, poll, pieces })) assert.ok(found, `a board with ${what}`)
  assert.ok(choices.length > 50, `${choices.length} choices`)
})

test('every choice of every course: a valid board, an open mark in every answer, no waiting column in sight', () => {
  for (const { slug, spec, board, qid, question, kind } of choices) {
    const what = `${slug} ${spec.id} ${qid}`
    const view = answerStage(board, { qid })
    assert.ok(drawnAsAnswers(view), `${what}: drawn as answers`)
    assert.doesNotThrow(() => validateWorkshop(structuredClone(view)), what)
    const { tray } = board.quiz
    assert.equal(view.lanes.at(-1).id, tray, `${what}: the waiting column is last`)
    for (const laneId of question.lanes) assert.deepEqual(view.cards.filter((card) => card.laneId === laneId).map((card) => card.label), [ANSWER_MARKS[kind]], `${what} ${laneId}`)
    // the answers' words and ids, and the learner's own chips, are as stored
    const stored = checkStageView(board, { qid })
    for (const lane of view.lanes) assert.equal(lane.label, stored.lanes.find((was) => was.id === lane.id).label, what)
    for (const cardId of question.cards) assert.equal(view.cards.find((card) => card.id === cardId).laneId, tray, what)
    assert.doesNotMatch(view.title, /^Drag /, `${what}: "${view.title}"`)
    const css = answerStyle(view, spec.scope || 'b1')
    for (const part of ['column', 'lane', 'caption']) assert.ok(css.includes(`:${part}-${tray}"]`), `${what}: ${part} of the waiting column hidden`)
  }
})

test('nothing is told that the board did not tell: the view of an open question names no answer as right', () => {
  for (const { slug, board, qid } of choices) {
    const view = answerStage(board, { qid }), stored = checkStageView(board, { qid })
    assert.doesNotMatch(JSON.stringify(view.cards), /Right|Not quite|"look":\{[^}]*(2e7d32|c62828)/, slug)
    for (const key of ['truth', 'answers', 'key']) assert.equal(key in view, key in stored, `${slug} ${key}`)
  }
})

test('an answer placed before this view existed comes back as a check mark, with the same grade', () => {
  for (const c of [one, many, poll]) {
    const laneId = c.question.lanes[1]
    const view = answerStage(c.board, { qid: c.qid, placements: placed(c, laneId) })
    assert.deepEqual(view.cards.filter((card) => card.laneId === laneId).map((card) => [card.id, card.label]), [[c.question.cards[0], ANSWER_MARKS.chosen]])
    // what a drag on the drawn board hands back is the stored board's own answer: no open mark in it
    const back = placementsAfterMove(c.board, placed(c, laneId), view, c.qid)
    assert.ok(back.every((item) => c.board.cards.some((card) => card.id === item.cardId)), JSON.stringify(back))
    assert.equal(back.find((item) => item.cardId === c.question.cards[0])?.laneId, laneId)
  }
})

test('an open mark never reaches the grade', () => {
  const laneId = one.question.lanes[0]
  const press = pressedAnswer(one.board, { qid: one.qid, laneId })
  const answered = placementsAfterMove(one.board, [], asAnswers(press.drawn), one.qid)
  const plain = placementsAfterMove(one.board, [], press.drawn, one.qid)
  assert.deepEqual(answered, plain)
  assert.deepEqual(answered, placed(one, laneId))
})

test('a press: one answer moves, the chosen one stays; several are added and taken back; pieces are not placed by it', () => {
  const [a, b] = one.question.lanes
  const chip = one.question.cards[0]
  const first = pressedAnswer(one.board, { qid: one.qid, laneId: a })
  assert.deepEqual([first.cardId, first.laneId, first.taken], [chip, a, false])
  assert.equal(first.drawn.cards.find((card) => card.id === chip).laneId, a)
  const moved = pressedAnswer(one.board, { qid: one.qid, laneId: b, placements: placed(one, a) })
  assert.equal(moved.drawn.cards.find((card) => card.id === chip).laneId, b, 'the check moves')
  assert.equal(pressedAnswer(one.board, { qid: one.qid, laneId: a, placements: placed(one, a) }), null, 'the chosen one again: nothing')
  const pick = pressedAnswer(many.board, { qid: many.qid, laneId: many.question.lanes[0] })
  const at = pick.drawn.cards.filter((card) => card.laneId !== many.board.quiz.tray).map((card, index) => ({ cardId: card.id, laneId: card.laneId, index }))
  const second = pressedAnswer(many.board, { qid: many.qid, laneId: many.question.lanes[1], placements: at })
  assert.equal(second.drawn.cards.filter((card) => card.laneId !== many.board.quiz.tray).length, 2, 'a second pick is added')
  const back = pressedAnswer(many.board, { qid: many.qid, laneId: many.question.lanes[0], placements: at })
  assert.equal(back.taken, true)
  assert.ok(back.drawn.cards.every((card) => card.laneId === many.board.quiz.tray), 'and taken back')
  assert.equal(pressedAnswer(pieces.board, { qid: pieces.board.quiz.questions[0].qid, laneId: pieces.board.quiz.questions[0].lanes[0] }), null)
  assert.equal(pressedAnswer(one.board, { qid: one.qid, laneId: one.board.quiz.tray }), null, 'the waiting column is no answer')
})

test('a graded check shows one mark: Right or Not quite in place of the check, never both', () => {
  const laneId = one.question.lanes[1], card = one.question.cards[0]
  for (const [right, label] of [[true, ANSWER_MARKS.right], [false, ANSWER_MARKS.wrong]]) {
    const view = answerStage(one.board, { qid: one.qid, placements: placed(one, laneId), submitted: true, perQuestion: [{ qid: one.qid, marks: { [card]: right } }] })
    assert.equal(view.cards.find((it) => it.id === card).label, label)
    assert.match(answerNames(view, one.board).get('card-' + card), right ? /: right$/ : /: not quite$/)
  }
})

test('boards of pieces, timelines, trees and written answers are drawn as they were', () => {
  for (const { board } of boards) {
    const qid = board.quiz.questions[0].qid
    if (answerKind(board, qid)) continue
    assert.deepEqual(answerStage(board, { qid }), checkStageView(board, { qid }))
  }
})

test('a reveal waits for Check: a check placed on a prediction does not open its explanation, once released it stays open', () => {
  const guess = choices.find((c) => isGraded(c.board) && c.board.behaviour?.rules?.some((rule) => rule.kind === 'reveal' && rule.after !== 'host'))
  if (!guess) return
  const after = (view) => view.behaviour.rules.filter((rule) => rule.kind === 'reveal').map((rule) => rule.after)
  const answer = { qid: guess.qid, placements: placed(guess, guess.question.lanes[0]) }
  assert.deepEqual([...new Set(after(answerStage(guess.board, { ...answer, hold: true })))], ['host'])
  assert.deepEqual(after(answerStage(guess.board, answer)), after(guess.board))
})

test('a poll counts the learner\'s own vote as one and an open mark as none, and the class\'s counts stay hidden till they come', () => {
  const [a] = poll.question.lanes
  const view = answerStage(poll.board, { qid: poll.qid, placements: placed(poll, a) })
  assert.deepEqual(view.tally.counts, Object.fromEntries(poll.question.lanes.map((id) => [id, id === a ? 1 : 0])))
})

test('a screen reader hears the answers and the choice, never the open marks', () => {
  const [a, b] = one.question.lanes
  const label = (id) => one.board.lanes.find((lane) => lane.id === id).label
  const names = answerNames(answerStage(one.board, { qid: one.qid, placements: placed(one, a) }), one.board)
  assert.equal(names.get('lane-' + a), `${label(a)}, your answer`)
  assert.equal(names.get('lane-' + b), label(b))
  assert.equal(names.get('card-open-' + b), null, 'hidden from it')
  assert.equal(names.get('card-' + one.question.cards[0]), `${one.board.cards.find((card) => card.id === one.question.cards[0]).label}, in ${label(a)}`)
})

test('a phone puts two or three answers to a row, a wide screen the room it had', () => {
  const model = one.board, n = one.question.lanes.length
  const view = answerStage(model, { qid: one.qid })
  const wide = answerLayout({ model, layout: null }, view)
  assert.equal(wide.lanesPerRow, n)
  assert.ok(wide.laneWidth >= 160 && wide.laneWidth <= 800)
  const phone = answerLayout({ model, layout: { lanesPerRow: 2, laneWidth: 244 } }, view)
  assert.ok(phone.lanesPerRow <= 3 && phone.laneWidth >= 160, JSON.stringify(phone))
  // and once drawn with it (kept: what was stored) the answer is the same
  assert.deepEqual(answerLayout({ model, layout: phone, kept: { lanesPerRow: 2, laneWidth: 244 } }, view), phone)
})

/** A slate's drawing and its boards, as the server hands them to the page. */
const pageOf = (given, slate) => { const { json, boards } = given.slates.find((one) => one.key === slate.key); return { json: structuredClone(json), boards: structuredClone(boards) } }
const nodeIn = (json, id) => json.nodes.find((n) => String(n.options.id) === String(id))?.options
// a board as the page has it: the server names no plate, no footprint (presentationStepSlateRead.mjs)
const onPage = ({ plate: _p, footprint: _f, prompt: _q, ...spec }) => { const shown = spec.model?.quiz?.questions?.length ? answerStage(spec.model, {}) : null; return { ...spec, ...(shown && { shown, layout: answerLayout(spec, shown), kept: spec.layout || null }) } }

test('a station is drawn shorter with its stop, its explanation follows, and the stored slate is not touched', () => {
  let checked = 0
  for (const { compiled, given, slug } of courses) for (const slate of compiled.slates) {
    const { json, boards: handed } = pageOf(given, slate)
    const before = JSON.stringify(json)
    const steps = compiled.tour.steps.map((step) => ({ ...step }))
    const specs = handed.map(onPage)
    const next = fitStations(json, specs, steps)
    assert.equal(JSON.stringify(json), before, slug)
    for (const [i, spec] of specs.entries()) {
      const what = `${slug} ${spec.id}`
      // the room is the very height the course was laid out with
      if (spec.origin) assert.deepEqual([spec.plate, spec.room], [slate.boards[i].plate, slate.boards[i].footprint.height], what)
      if (!spec.fit) continue
      checked += 1
      assert.equal(nodeIn(next, spec.plate).height, nodeIn(json, spec.plate).height - spec.fit, what)
      const step = steps.find((s) => s.gate?.component === spec.id || s.boards?.includes(spec.id))
      const was = compiled.tour.steps.find((s) => s.id === step?.id)
      if (step && was) assert.ok(was.box.height - step.box.height === spec.fit || was.box.height === step.box.height, what)
      if (spec.reveal?.note && nodeIn(json, spec.reveal.note)) assert.equal(nodeIn(next, spec.reveal.note).yPos, nodeIn(json, spec.reveal.note).yPos - spec.fit, what)
    }
  }
  assert.ok(checked > 10, `${checked} stations drawn shorter`)
})

test('a graded flow keeps its frame at its board: room for the words under its slots, no empty half below them', () => {
  let held = 0
  for (const { slug, spec, board } of boards) {
    const slots = board.lanes.filter((lane) => lane.station && lane.id !== board.quiz.tray)
    if (!slots.length || !isGraded(board)) continue
    const { cards } = board.quiz.questions[0]
    const put = { ...board, cards: board.cards.map((card) => { const i = cards.indexOf(card.id); return { ...card, laneId: slots[i]?.id ?? board.quiz.tray } }) }
    const truth = { t: 'slots', slot: Object.fromEntries(slots.map((lane, i) => [lane.id, cards[i]])), captions: Object.fromEntries(slots.map((lane) => [lane.id, 'What this step does, in a sentence.'])) }
    const at = { ...spec, room: 900 }
    const before = 900 - unusedRoom(at, put, spec.layout), after = 900 - unusedRoom(at, { ...put, truth }, spec.layout)
    assert.equal(before, drawnHeight(put, spec.layout), `${slug} ${spec.id}`)
    // the engine sets four lines at the caption's size, 10 under the slot
    assert.ok(after >= before + 10 + spec.style.captionFontSize * 1.3 * 4 && after <= before + 140, `${slug} ${spec.id}: ${before} then ${after}`)
    held += 1
  }
  assert.ok(held > 3, `${held} flows`)
  // a ranking's right order is drawn in the room it kept
  assert.equal(unusedRoom({ room: 900 }, { ...pieces.board, truth: { t: 'order', order: [] } }), 0)
})

test('on a phone too: the station is as tall as its answers, no answer runs past it', () => {
  let fitted = 0
  for (const { compiled, given, slug } of courses) for (const slate of compiled.slates) {
    const page = pageOf(given, slate)
    const { json, specs: laid, stops } = phoneSlate(page.json, page.boards)
    const specs = laid.map(onPage)
    const next = fitStations(json, specs, compiled.tour.steps.map((step) => ({ ...step, ...(stops[step.id] && { box: stops[step.id] }) })), { phone: true })
    for (const spec of specs.filter((s) => s.shown && s.phone)) {
      const height = drawnHeight(spec.shown, spec.layout)
      const what = `${slug} ${spec.id}`
      if (height !== null) assert.ok(height <= spec.room - (spec.fit || 0), `${what}: ${height} in ${spec.room - (spec.fit || 0)}`)
      if (!spec.fit) continue
      fitted += 1
      assert.equal(nodeIn(next, spec.plate).height, nodeIn(json, spec.plate).height - spec.fit, what)
      if (spec.reveal?.note) assert.ok(nodeIn(next, spec.reveal.note).yPos >= spec.origin.y + height, `${what}: its explanation is clear of its answers`)
    }
  }
  assert.ok(fitted > 50, `${fitted} stations fitted`)
})

// ---- the one button --------------------------------------------------------------------------------------------------------

const at = (c, more = {}) => ({ taking: true, board: c.board, qid: c.qid ?? c.board.quiz.questions[0].qid, count: 1, left: [], attempt: { state: 'open', placements: [] }, ...more })
const button = (check, opts) => { const way = wayOf(check, opts); return way && [way.state, way.words, way.press] }

test('the button of a choice: quiet, then Submit, then Next; Check in practice', () => {
  const answered = { state: 'open', placements: placed(one, one.question.lanes[0]) }
  assert.deepEqual(button(at(one)), ['held', 'Choose an answer', null])
  assert.deepEqual(button(at(one, { attempt: answered })), ['submit', 'Submit', 'submit'])
  assert.deepEqual(button(at(one, { attempt: answered, practice: true })), ['submit', 'Check', 'submit'])
  assert.deepEqual(button(at(one, { attempt: answered, busy: true })), ['busy', 'Submitting…', null])
  assert.deepEqual(button(at(one, { attempt: answered, failed: true })), ['submit', 'Submit again', 'submit'], 'an answer that did not reach the server')
  assert.deepEqual(button(at(one, { attempt: { ...answered, state: 'submitted', correct: true } }), { met: true }), ['next', 'Next', null])
  assert.deepEqual(button(at(one, { attempt: { ...answered, state: 'submitted', correct: false }, retry: true })), ['held', 'Choose another answer', null])
  assert.deepEqual(button(at(many)), ['held', 'Choose your answers', null])
  assert.deepEqual(button(at(one, { attempt: null })), ['held', 'Choose an answer', null], 'before the attempt is open')
  // been here, passed: Next at once, and a changed answer may be sent again
  assert.deepEqual(button(at(one), { met: true }), ['next', 'Next', null])
  assert.deepEqual(button(at(one, { attempt: answered }), { met: true }), ['submit', 'Submit', 'submit'])
  assert.equal(wayOf({ taking: false }), null)
  assert.equal(wayOf(at(one)).name, 'Next, not ready: choose an answer', 'what a screen reader hears')
  assert.equal(wayOf(at(one, { attempt: answered })).name, 'Submit your answer')
})

test('pieces to place: how many are left, Submit only when every one is placed', () => {
  const { cards, lanes, qid } = pieces.board.quiz.questions[0]
  const some = (n) => ({ state: 'open', placements: cards.slice(0, n).map((cardId, index) => ({ cardId, laneId: lanes[0], index })) })
  assert.deepEqual(button(at(pieces)), ['held', 'Place the pieces', null])
  assert.deepEqual(button(at(pieces, { attempt: some(1) })), ['held', `Place ${cards.length - 1} more`, null])
  assert.equal(button(at(pieces, { attempt: some(cards.length) }))[0], 'submit')
  assert.deepEqual(answerProgress(pieces.board, some(2), qid), { whole: false, left: cards.length - 2, some: true })
})

test('several questions on a board: the button leads to the one with no answer, then submits them together', () => {
  const answered = { state: 'open', placements: placed(one, one.question.lanes[0]) }
  const way = wayOf(at(one, { attempt: answered, count: 3, left: [2, 3] }))
  assert.deepEqual([way.state, way.words, way.name, way.press], ['turn', 'Next question', 'Go to question 2', 'turn'])
  assert.deepEqual(button(at(one, { attempt: answered, count: 3, left: [] })), ['submit', 'Submit', 'submit'])
})

test('the badge check: the next attempt from the same button, the clock time while it is not open, no way round it', () => {
  const failed = { state: 'submitted', correct: false, placements: placed(one, one.question.lanes[0]), group: { complete: true, passed: false, correct: 1, count: 3 } }
  const assessment = { used: 1, of: 3, left: 2, passMark: 0.8 }
  const start = wayOf(at(one, { attempt: failed, assessment }))
  assert.deepEqual([start.state, start.words, start.press], ['start', 'Start attempt 2', 'start'])
  const locked = wayOf(at(one, { attempt: failed, assessment: { ...assessment, locked: true, retryAt: '2026-12-25T20:40:00Z' } }), { now: Date.parse('2026-12-25T20:10:00Z') })
  assert.equal(locked.state, 'held')
  assert.match(locked.words, /^Try again at \d{1,2}:40/)
  assert.equal(locked.press, null)
  // graded and failed: answered again only by a new attempt; sent and not graded yet: changed by a move
  assert.equal(changesOnMove(failed, assessment), false)
  assert.equal(changesOnMove({ state: 'submitted', correct: null, placements: [] }, assessment), true)
  assert.match(opensAt('2026-12-27T20:40:00Z', Date.parse('2026-12-25T20:10:00Z'), 'en-US'), /Dec 2\d/)
})

test('a passed check opened again says the check\'s score, never the one question\'s', () => {
  const group = { checkStepId: 'c', score: 4, max: 5, percent: 80, passed: true }
  const back = courseAttempt('x', one.board, { placements: placed(one, one.question.lanes[0]), correct: true, score: 0, max: 1, group })
  assert.deepEqual(assessmentVerdict(back), { percent: 80, passed: true })
  assert.deepEqual(button(at(one, { attempt: back, assessment: { passed: true, used: 1, of: 3, left: 2 } }), { met: true }), ['next', 'Next', null])
})

test('a poll or a scale goes as it is given: the button says what is missing, then Next; a soft stop never holds', () => {
  assert.deepEqual(button(at(poll)), ['held', 'Choose an answer', null])
  assert.deepEqual(button(at(poll), { soft: true }), ['next', 'Next', null])
  assert.deepEqual(button(at(poll, { attempt: { state: 'submitted', placements: placed(poll, poll.question.lanes[0]) } }), { met: true }), ['next', 'Next', null])
  const write = boards.find(({ board }) => writeRule(board))
  if (write) assert.equal(missingWords(write.board), 'Write your answer')
})

test('a graded answer is never sent by placing it: only the button sends it', () => {
  for (const { slug, spec, board } of boards) if (isGraded(board)) assert.equal(isRound2(board) ? answersWhenWhole(board) : answersOnDrop(board), false, `${slug} ${spec.id}`)
})

test('a check group opened at its last question leads back to the one with no answer', () => {
  const found = courses.flatMap(({ compiled }) => { const all = compiled.slates.flatMap((slate) => slate.boards || []); return all.filter((b) => b.checkStepId && b.group?.of > 1 && b.group.index === b.group.of - 1).map((b) => ({ last: b, all, steps: compiled.tour.steps })) })[0]
  const { last, all, steps } = found
  const mine = all.filter((b) => b.checkStepId === last.checkStepId)
  const open = unansweredStop(steps, all, { [last.id]: {} }, last)
  assert.equal(open.number, 1)
  assert.ok(steps[open.index].gate?.component === mine[0].id || steps[open.index].boards.includes(mine[0].id))
  const check = at({ board: last.model }, { group: last.group, assessment: { attempt: 1, limit: 3, used: 0, of: 3, left: 3 }, attempt: { state: 'submitted', placements: [] } })
  const way = wayOf(check, { met: false, open })
  assert.deepEqual([way.state, way.words, way.press], ['turn', 'Answer question 1', 'open'])
  // every question answered, or a question of no group: nothing to go back to
  assert.equal(unansweredStop(steps, all, Object.fromEntries(mine.map((b) => [b.id, {}])), last), null)
  assert.equal(unansweredStop(steps, all, {}, { id: 'x' }), null)
})

test('practice: the one answer that was not right says so on the answer, as the strip does; several picks say nothing more', () => {
  const model = one.board, [first] = one.question.lanes, chip = one.question.cards[0]
  const placements = [{ cardId: chip, laneId: first }]
  const staged = checkStageView(model, { placements, qid: one.qid, submitted: true })
  const label = (view) => view.cards.find((card) => card.id === chip).label
  assert.equal(label(asAnswers(staged, {})), ANSWER_MARKS.chosen)
  assert.equal(label(asAnswers(staged, { missed: true })), ANSWER_MARKS.wrong)
  const several = boards.find((b) => answerKind(b.board) === 'many')
  if (several) {
    const question = several.board.quiz.questions[0]
    const view = asAnswers(checkStageView(several.board, { placements: [{ cardId: question.cards[0], laneId: question.lanes[0] }], qid: question.qid, submitted: true }), { missed: true })
    assert.ok(!view.cards.some((card) => card.label === ANSWER_MARKS.wrong))
  }
})

test('the page draws every answer and the words over them in front of the station, also a phone\'s second row', () => {
  const { JSDOM } = createRequire(new URL('../web/app/package.json', import.meta.url))('jsdom')
  const { window } = new JSDOM('<!doctype html><div id="host"><svg></svg></div>')
  const host = window.document.getElementById('host')
  const layer = host.querySelector('svg')
  const add = (attributes) => { const g = window.document.createElementNS('http://www.w3.org/2000/svg', 'g'); for (const [k, v] of Object.entries(attributes)) g.setAttribute(k, v); layer.append(g); return g }
  const view = answerStage(one.board, { qid: one.qid })
  const spec = { id: 'q__board', scope: 'q-board', plate: 'q__plate', model: one.board }
  // as the engine leaves them when the station was shorter: the last answer and the waiting column under the plate
  const last = view.lanes.at(-2).id
  const under = [last, view.quiz.tray]
  add({ 'data-board-chrome': '', 'data-board-scope': 'q-board' })
  for (const id of under) add({ 'data-node-id': `q-board:column-${id}` })
  const plate = add({ 'data-node-id': 'q__plate' })
  for (const lane of view.lanes) if (!under.includes(lane.id)) add({ 'data-node-id': `q-board:column-${lane.id}` })
  for (const card of view.cards) add({ 'data-node-id': `q-board:card-${card.id}` })
  const page = answerBoards(host)
  page.dress(spec, view)
  const order = [...layer.children]
  assert.equal(order[0], plate)
  assert.ok(order[1].hasAttribute('data-board-chrome'), 'the words come next')
  for (const card of view.cards) assert.ok(order.indexOf(layer.querySelector(`[data-node-id="q-board:card-${card.id}"]`)) > order.indexOf(layer.querySelector(`[data-node-id="q-board:column-${last}"]`)), 'a mark stays over its answer')
  page.destroy()
})

test('the last card\'s next course stands under its rating, never over an answer, on a desktop and on a phone', () => {
  let checked = 0
  for (const { compiled, given, slug } of courses) for (const slate of compiled.slates) {
    const id = slate.boards?.find((spec) => /-rating__board$/.test(spec.id))?.id
    const slot = id?.replace(/-rating__board$/, '__next')
    if (!id || !slate.nodes.some((node) => node.id === slot)) continue
    for (const phone of [false, true]) {
      const page = pageOf(given, slate)
      const { json, specs, stops } = phone ? phoneSlate(page.json, page.boards) : { json: page.json, specs: page.boards, stops: {} }
      const steps = compiled.tour.steps.map((step) => ({ ...step, ...(stops[step.id] && { box: stops[step.id] }) }))
      const next = fitStations(json, specs.map(onPage), steps, { phone })
      const plate = nodeIn(next, id.replace(/board$/, 'plate')), under = nodeIn(next, slot), was = [nodeIn(json, id.replace(/board$/, 'plate')), nodeIn(json, slot)]
      const what = `${slug} ${phone ? 'phone' : 'desktop'}`
      assert.equal(under.yPos - plate.yPos - plate.height, was[1].yPos - was[0].yPos - was[0].height, `${what}: as far under the rating as it was laid out`)
      const box = steps.find((step) => step.boards?.includes(id) || `${step.id}-rating__board` === id).box
      assert.ok(Math.abs(box.y + box.height - under.yPos - under.height) <= 2, `${what}: the stop ends with it`)
      checked += 1
    }
  }
  assert.ok(checked > 20, `${checked} last cards`)
})

test('the player measures its stations only once the boards\' rules are there: a slate read before them kept every station at its stored size', async () => {
  // the engine draws no board with rules before slateboxjs/workshops/behaviour is loaded, so such a board has no height yet
  const { execFileSync } = await import('node:child_process')
  const ask = `import { answerStage, drawnHeight } from './web/app/imports/api/common/learn/answer-view.mjs'
    import { LIBRARY_COURSES } from './web/app/imports/api/common/learn/library-courses/index.mjs'
    import { compileCourse, forClient } from './web/app/imports/api/common/learn/course-compile.mjs'
    const course = LIBRARY_COURSES.find((one) => one.slug === 'ransomware-tabletop')
    const board = forClient(compileCourse(course.script, { path: course.steps })).slates[0].boards.find((one) => one.id === 'f-badge-rating__board')
    const shown = answerStage(board.model, {})
    const before = drawnHeight(shown, board.layout)
    if (process.argv.includes('rules')) await import('slateboxjs/workshops/behaviour')
    console.log(JSON.stringify([before, drawnHeight(shown, board.layout)]))`
  const [before, after] = JSON.parse(execFileSync(process.execPath, [...process.execArgv.filter((one) => !/^--test/.test(one)), '--input-type=module', '-e', ask, 'rules'], { cwd: new URL('..', import.meta.url), encoding: 'utf8' }).trim().split('\n').at(-1))
  assert.equal(before, null)
  assert.ok(after > 0)
  const player = readFileSync(new URL('../web/app/imports/ui/components/learn/CourseSlatePlayer.jsx', import.meta.url), 'utf8')
  assert.match(player.slice(player.indexOf('const loadSlate = async'), player.indexOf('json = fitStations(')), /await COURSE_CHUNKS\.behaviour\(\)/)
  const preview = readFileSync(new URL('../web/app/imports/ui/components/learn/builder/CoursePreviewPlayer.jsx', import.meta.url), 'utf8')
  assert.ok(preview.indexOf("import('slateboxjs/workshops/behaviour')") < preview.indexOf('await loadSlate(first)'))
})

test('the page\'s style holds nothing an id could bring into it', () => {
  const { board } = boards.find(({ board: one }) => answerStyle(answerStage(one, {}), 'q'))
  const view = structuredClone(answerStage(board, {})), bad = 'x"]{}body{display:none}[a="'
  const lane = view.lanes.find((one) => one.id !== view.quiz.tray)
  for (const card of view.cards) if (card.laneId === lane.id) card.laneId = bad
  lane.id = bad
  const css = answerStyle(view, 'q')
  assert.ok(css.includes('cursor:pointer'), 'the other answers keep theirs')
  assert.ok(!css.includes('body'), css)
})
