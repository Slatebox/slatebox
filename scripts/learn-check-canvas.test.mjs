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
import { answeredCount, checkErrorWords, checkQuestions, checkStageView, checkStripWords, createAnswerSync, placementsAfterMove, questionSentence, questionsToShow, submittedBoard, takesCheck } from '../web/app/imports/api/common/learn/check-taking.mjs'
import { cardBar } from '../web/app/imports/api/common/note-style.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { validateWorkshop, workshopCandidate, gradeQuiz, revealRule } = appRequire('slateboxjs/workshops/model')
const { revealDue } = appRequire('slateboxjs/workshops/learn')
appRequire('slateboxjs/workshops/behaviour')
const { catalogPreset } = appRequire('slateboxjs/catalog')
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

test('whoever does not take the check sees what it asks and what its columns mean, never the answer', () => {
  assert.deepEqual(questionsToShow([null, board]), [
    { prompt: 'Which network won ImageNet in 2012?', columns: ['A: AlexNet', 'B: VGG', 'C: ResNet'] },
    { prompt: 'The transformer paper came out in 2017.', columns: ['A: True', 'B: False'] },
    { prompt: 'Earliest first.', columns: ['A: 1st', 'B: 2nd', 'C: 3rd'] },
  ])
  const titled = { ...board, title: board.quiz.questions[1].prompt }
  assert.equal(questionsToShow([titled]).some(({ prompt }) => prompt === titled.title), false, 'the title says it already')
  assert.deepEqual(questionsToShow([catalogPreset('predict'), catalogPreset('graded-sort'), catalogPreset('quick-poll')]), [], 'their boards draw the question')
  assert.deepEqual(questionsToShow([{ ...board, behaviour: undefined }, { ...board, quiz: undefined }]), [], 'a poll, a plain board')
  assert.deepEqual(questionsToShow(undefined), [])
  assert.deepEqual(questionsToShow([board, { ...board, title: 'A second check' }]), [], 'two checks on a slate: never the question of one over the other')
  assert.equal(questionsToShow([board, catalogPreset('quick-poll')]).length, questionsToShow([board]).length, 'a poll beside it is no second check')
  const canvas = ui('pages/Canvas.jsx')
  // the board goes below the strip, which comes after it, only where the strip would lie over it, and no view a person took or kept moves
  const hook = readFileSync(new URL('../web/app/imports/ui/components/workshop/useWorkshopOnCanvas.js', import.meta.url), 'utf8')
  assert.ok(hook.includes("document.querySelector(checkRef.current ? '[data-check-bar]' : '[data-question-strip]')"))
  assert.match(hook, /const unstrip = canvasReserve\.subscribe\(\(\) => \{[\s\S]{0,200}if \(live\.current === board && !viewIsTheirs && !stays && !inView\(bounds\(viewNow\(engine\)\?\.zoom\)\)\) fitSoon\(\)/)
  assert.ok(canvas.includes('workshopSlate && !asEmbed && !overlayKind && slate.current && !learnMode.projectId && !checksTaken.length && !nativeBoard?.library?.mode && (\n              <Guarded what="The question" again={id}><QuestionHere boards={boardModels} shareId={id} canvas={canvasRef.current} top={trailOn && (slateTrail.trail.length > 1 || slateTrail.links.length > 0) ? 52 : 12} /></Guarded>'), 'on the canvas, never beside the check strip')
  assert.ok(ui('components/learn/learnStripsClear.mjs').includes('[data-question-strip]'), 'the facilitation bars go under it')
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
  const taking = ui('components/learn/useComponentTaking.js')
  for (const call of ["'learn.startAttempt'", "'learn.answer'", "'learn.submit'"]) assert.ok(taking.includes(call), call)
  const strip = ui('components/learn/CheckBar.jsx')
  for (const marker of ['data-check-submit', 'data-check-again', 'data-check-next', 'data-check-prev', 'onClick={check.submit}', 'onClick={check.again}']) assert.ok(strip.includes(marker), marker)
  const canvas = ui('pages/Canvas.jsx')
  assert.match(canvas, /const checkOptions = \{ shareId: id, enabled: Boolean\(workshopSlate && !asEmbed\), engine: getCheckEngine,[^\n]*\s*(?:\/\/[^\n]*\s*)?onSubmitted: \(\) => \{\s*setChecksAnswered\(\(n\) => n \+ 1\)\s*if \(!checkCopy\.current/)
  assert.match(canvas, /const checkTaking = useComponentTaking\(\{ \.\.\.checkOptions, boardId: checkBoard, learnStepKind: learnMode\.place\?\.step\.kind \?\? null, passMark: learnMode\.place\?\.step\.passMark \?\? null \}\)/)
  // Restated (deleting a board, 2026-12-30): a course's step asks the first board still on its slate, 'main' until that is deleted
  assert.match(canvas, /const checkBoard = firstGone && learnMode\.projectId \? furtherIds\[0\] : 'main'/)
  assert.match(canvas, /check: checkBoard === 'main' \? checkTaking\.check : null,/)
  assert.match(canvas, /const checkOn = \(slot\) => \(checkBoard !== 'main' && boardIds\[slot\] === checkBoard \? checkTaking : furtherChecks\[slot - 1\]\)\.check/)
  // every further board is handed its own quiz, none in a course (its step is the slate's first board)
  assert.match(canvas, /const furtherChecks = useFurtherChecks\(boardIds, \{ \.\.\.checkOptions, enabled: checkOptions\.enabled && !learnMode\.projectId \}\)/)
  for (let slot = 1; slot < 8; slot += 1) assert.ok(canvas.includes(`useWorkshopOnCanvas({ ...boardOptions(boardIds[${slot}]), check: checkOn(${slot}) })`), `board ${slot + 1}`)
  assert.match(canvas, /<LearnBar shareId=\{slate\.current\.shareId \?\? id\} mode=\{learnMode\} check=\{checkTaking\}/)
  // Restated (first load, 2026-12-06): the strip loads when a check is taken (CheckBar is null until then), still
  // outside a course step only.
  assert.match(canvas, /!learnMode\.place && checksTaken\.length > 0 && \(\s*<React\.Suspense fallback=\{null\}><CheckStrip shareId=\{id\} checks=\{checksTaken\}/)
  const bar = ui('components/learn/LearnBar.jsx')
  assert.match(bar, /kind === 'check' && <CheckBar check=\{check\}/)
  assert.match(bar, /if \(graded\.credential\?\.verifyUrl\) setEarned\(graded\.credential\)/)
  // plain words, US spelling, "agent" not "AI"
  for (const text of [strip, taking]) assert.doesNotMatch(text, /\bAI\b|colour|behaviour(?!s?\b.*slateboxjs)/)
})

// A server with a slow learn.answer (owner 2026-12-03 on TEST: "the nodes flip back to the answers column every time i
// drop them"): each call waits until the test lets it answer, and a stale rev is refused as the server refuses it.
function slowServer(attempt) {
  const state = { ...attempt }
  const waiting = []
  const calls = []
  const send = (input) => {
    calls.push(input)
    return new Promise((resolve, reject) => waiting.push(() => {
      if (input.rev !== state.rev) return reject(Object.assign(new Error('stale'), { error: 'stale' }))
      Object.assign(state, { rev: state.rev + 1, placements: input.placements })
      resolve({ ...state })
    }))
  }
  const answerOne = async () => { waiting.shift()?.(); for (let i = 0; i < 5; i++) await Promise.resolve() }
  return { state, send, calls, answerOne, reread: async () => ({ ...state }) }
}
const open1 = { attemptId: 'a1', state: 'open', rev: 1, placements: [] }

test('a dropped chip stays where it was let go while its answer is on the way, and after (the snapback)', async () => {
  const server = slowServer(open1)
  const shown = []
  const sync = createAnswerSync({ send: server.send, reread: server.reread, onShown: (a) => shown.push(a) })
  sync.reset({ ...open1 })
  // q1's chip to AlexNet: drawn there at once, before the server has answered.
  let view = checkStageView(board, { placements: sync.current().placements, qid: 'q1' })
  assert.equal(sync.move(placementsAfterMove(board, sync.current().placements, workshopCandidate(view, 'q1-answer', 'c1'), 'q1')), true)
  // The canvas redraws (the pointer let go, the subscription delivered the board): the chip is still in c1.
  view = checkStageView(board, { placements: sync.current().placements, qid: 'q1' })
  assert.deepEqual(view.cards.map((c) => [c.id, c.laneId]), [['q1-answer', 'c1']])
  assert.equal(sync.pending, true)
  await server.answerOne()
  assert.equal(sync.pending, false)
  assert.deepEqual(sync.current().placements, [{ cardId: 'q1-answer', laneId: 'c1', index: 0 }])
  assert.equal(sync.current().rev, 2)
  assert.ok(shown.length >= 2)
})

test('a second drop while the first answer is on the way is never refused as stale: it goes next, on the new revision', async () => {
  const server = slowServer(open1)
  const refused = []
  const sync = createAnswerSync({ send: server.send, reread: server.reread, onRefused: (e) => refused.push(e) })
  sync.reset({ ...open1 })
  const two = keys['k-q3'].order.slice(0, 2)
  for (const [slot, cardId] of two.entries()) {
    const view = checkStageView(board, { placements: sync.current().placements, qid: 'q3' })
    sync.move(placementsAfterMove(board, sync.current().placements, workshopCandidate(view, cardId, 'c' + (slot + 1)), 'q3'))
  }
  // Both chips drawn where they were let go, one answer in flight.
  assert.deepEqual(sync.current().placements.map((p) => p.cardId).sort(), [...two].sort())
  assert.equal(server.calls.length, 1)
  await server.answerOne()
  assert.equal(server.calls.length, 2)
  assert.equal(server.calls[1].rev, 2, 'sent on the revision the first answer came back with')
  await server.answerOne()
  await sync.idle()
  assert.deepEqual(refused, [])
  assert.deepEqual(server.state.placements.map((p) => p.cardId).sort(), [...two].sort())
})

test('another tab moved the attempt on: read again and the learner\'s latest placements sent on it; a refusal puts the chips back', async () => {
  const server = slowServer(open1)
  const refused = []
  const sync = createAnswerSync({ send: server.send, reread: server.reread, onRefused: (e) => refused.push(e) })
  sync.reset({ ...open1 })
  server.state.rev = 5 // another tab answered meanwhile
  const view = checkStageView(board, { placements: [], qid: 'q1' })
  sync.move(placementsAfterMove(board, [], workshopCandidate(view, 'q1-answer', 'c2'), 'q1'))
  await server.answerOne() // stale
  await server.answerOne() // sent again on rev 5
  await sync.idle()
  assert.deepEqual(refused, [])
  assert.deepEqual(server.state.placements, [{ cardId: 'q1-answer', laneId: 'c2', index: 0 }])
  // A refusal that is not stale: the chips go back to where the server has them, and the strip says why.
  const failing = createAnswerSync({ send: () => Promise.reject(Object.assign(new Error('no'), { error: 'rate_limited' })), reread: server.reread, onRefused: (e) => refused.push(e) })
  failing.reset({ ...open1 })
  failing.move([{ cardId: 'q1-answer', laneId: 'c1', index: 0 }])
  await failing.idle()
  assert.deepEqual(failing.current().placements, [])
  assert.equal(refused.at(-1).error, 'rate_limited')
  // No open attempt: nothing to answer, the chip goes back.
  const closed = createAnswerSync({ send: server.send, reread: server.reread })
  closed.reset({ ...open1, state: 'submitted' })
  assert.equal(closed.move([{ cardId: 'q1-answer', laneId: 'c1', index: 0 }]), false)
})

test('submit grades every chip let go: the answers on their way are answered first, and a right answer counts as right', async () => {
  const server = slowServer(open1)
  const sync = createAnswerSync({ send: server.send, reread: server.reread })
  sync.reset({ ...open1 })
  let placements = []
  for (const [qid, cardId, lane] of [['q1', 'q1-answer', 'c1'], ['q2', 'q2-answer', 'c1']]) {
    const view = checkStageView(board, { placements, qid })
    placements = placementsAfterMove(board, placements, workshopCandidate(view, cardId, lane), qid)
    sync.move(placements)
  }
  const idle = sync.idle()
  await server.answerOne()
  await server.answerOne()
  await idle
  const grade = gradeQuiz(board, server.state.placements, keys)
  const [q1, q2] = grade.perQuestion
  assert.equal(q1.correct, true, 'AlexNet in c1 is right')
  assert.equal(q2.correct, true, 'True in c1 is right')
  assert.equal(q1.points, 1)
})

test('the card bar of an answer chip: Move to only, never rename, Ask or remove (the author taking their own check too)', () => {
  const view = checkStageView(board, { placements: [], qid: 'q1' })
  const destinations = (w, id) => w.lanes.filter((l) => workshopCandidate(w, id, l.id))
  const bar = cardBar({ workshop: view, cardId: 'q1-answer', destinations, asksFirst: () => true, editable: true, canEdit: true, author: true, conversation: true, answering: true })
  assert.deepEqual(bar.controls, ['move'])
  assert.ok(bar.lanes.length > 1)
  assert.ok(bar.lanes.every((l) => !l.asks))
  const owner = cardBar({ workshop: view, cardId: 'q1-answer', destinations, asksFirst: () => false, editable: true, canEdit: true, author: true, conversation: true })
  assert.ok(owner.controls.includes('remove'), 'editing the check outside a course keeps the author\'s bar')
})

test('the wiring of the fix: drops go through createAnswerSync, submit waits for it, a Move to while taking is the learner\'s answer', () => {
  const taking = ui('components/learn/useComponentTaking.js')
  assert.match(taking, /createAnswerSync\(\{/)
  assert.match(taking, /await sync\.idle\(\)\s*\n\s*const now = attemptRef\.current/)
  assert.match(taking, /const next = placementsAfterMove\(whole, now\.placements, drawn, qid\)\s*\n\s*const moved = sync\.move\(next\)/)
  const hook = ui('components/workshop/useWorkshopOnCanvas.js')
  assert.match(hook, /const editsBoard = editable && !taking/)
  assert.match(hook, /editable: editsBoard,/)
  assert.match(hook, /if \(taking && checkRef\.current && board && current\) \{/)
  assert.match(ui('components/stylebar/StyleBar.jsx'), /answering: Boolean\(workshop\.taking\),/)
})

test('notes that wait for every chip come once the attempt is submitted with an answer to every question, whatever stays in the tray', () => {
  const several = buildQuizBoard({ title: 'Several', mode: 'graded', questions: [{ type: 'multi', prompt: 'Which are transformers?', choices: ['BERT', 'AlexNet', 'GPT-2'], answer: ['BERT', 'GPT-2'] }, { type: 'truefalse', prompt: 'One?', answer: true }] })
  const reveal = (after) => ({ id: 'show', kind: 'reveal', on: true, severity: 'warn', set: { by: 'Ada', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after, notes: ['answer'] })
  const withRule = (after) => ({ ...several.workshop, behaviour: { ...several.workshop.behaviour, rules: [...several.workshop.behaviour.rules, reveal(after)] } })
  const waiting = validateWorkshop(withRule('all-placed')), before = structuredClone(waiting)
  const [first, second] = waiting.quiz.questions, key = Object.values(several.keys)[0]
  const right = first.cards.map((cardId, i) => ({ cardId, laneId: key.lanes[i], index: 0 })).filter((one) => one.laneId)
  const wrong = [{ cardId: first.cards.find((id) => !right.some((one) => one.cardId === id)), laneId: right[0].laneId, index: 0 }]
  assert.equal(right.length, 2, 'the third chip is part of no right answer')
  const due = (placements, qid, submitted) => { const view = checkStageView(waiting, { placements, qid, submitted }); return revealDue(view, revealRule(view).after, false) }
  for (const placements of [right, wrong]) {
    assert.equal(due(placements, first.qid, false), false, 'not before it is submitted')
    assert.equal(due(placements, first.qid, true), true)
    assert.equal(due(placements, second.qid, true), false, 'a question without an answer keeps them back')
  }
  assert.equal(due([], first.qid, true), false)
  assert.doesNotThrow(() => validateWorkshop(checkStageView(waiting, { placements: right, qid: first.qid, submitted: true })))
  assert.deepEqual(waiting, before, 'the stored board keeps its rule')
  for (const after of ['answer', 'host', 'arrive']) { const own = withRule(after); assert.equal(submittedBoard(own), own) }
  const cards = { ...waiting, quiz: undefined }
  assert.equal(submittedBoard(cards), cards, 'a workshop board keeps today\'s rule')
})

test('the question strip reads the same in either theme and its buttons wrap in a narrow frame', () => {
  const src = readFileSync(new URL('../web/app/imports/ui/components/learn/QuestionStrip.jsx', import.meta.url), 'utf8')
  assert.match(src, /bgcolor: '#ffffff', color: '#1f2a37'/)
  assert.match(src, /color: '#1d4ed8', borderColor: 'rgba\(45,108,223,0.5\)', bgcolor: '#ffffff'/)
  assert.match(src, /'&.Mui-disabled': \{ color: '#6b7280', borderColor: '#d1d5db' \}/)
  assert.match(src, /<Box sx=\{\{ display: 'flex', flexWrap: 'wrap', gap: 0.75 \}\}>/)
  assert.match(src, /minWidth: 0, flexShrink: 0,/)
})
