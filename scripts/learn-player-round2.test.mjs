// The course player answers round 2 boards (the player unit, 2026-12-04): a timeline, an estimate (a point or a
// range), a spectrum, a ranking, a tree and a flow each send their own QuizResponse, read off the board as the learner
// drew it, never just { placements }; a check group's boards are answered one stop at a time and graded together on the
// server; the truth the server releases is drawn for the learner alone (an axis board through setRelease, a ranking, a
// tree or a flow in its own view); the class's aggregate (a spread, a class order) and a paired spectrum's own earlier
// answer reach the board. Every shape is proven on the boards the live courses compile to: what the player sends is
// what the server grades, full marks for a right answer.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import 'slateboxjs/workshops/behaviour'
import { gradeQuiz, readPlacements, validateWorkshop, workshopToSlate } from 'slateboxjs/workshops/model'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { compiledCourse } from '../web/app/server/learn/course-pack.mjs'
import { componentsOf, gradeComponent, packCompiled, readComponentAnswer, responseTags } from '../web/app/server/learn/component-answers.mjs'
import {
  answerShape, answersOnDrop, answersWhenWhole, applyResponse, attemptAfterRespond, axisChips, courseAttempt, courseTransport, earlierOnBoard,
  flowSlots, isGraded, isRound2, rankedCards, responseAnswered, responseComplete, responseOfBoard, round2Qid, round2Shown, withTally, withTruth,
} from '../web/app/imports/api/common/learn/component-taking.mjs'
import { createAnswerSync, unansweredBoard } from '../web/app/imports/api/common/learn/check-taking.mjs'
import { ANSWER_EDITS, answerOfChange } from '../web/app/imports/api/common/learn/course-play.mjs'

const grade = { read: readPlacements, quiz: gradeQuiz }
const app = (p) => readFileSync(new URL('../web/app/' + p, import.meta.url), 'utf8')
const ROUND2 = ['timeline', 'estimate', 'spectrum', 'rank', 'tree', 'pipeline']

/** Every component of both live courses as the server joins them (board + keys), by id. */
const COMPONENTS = new Map()
for (const entry of LIBRARY_COURSES) {
  const packed = packCompiled(compiledCourse(entry))
  for (const [id, c] of componentsOf(packed.content, packed.secrets)) COMPONENTS.set(id, { ...c, course: entry.slug })
}
const round2 = [...COMPONENTS.values()].filter((c) => ROUND2.includes(c.component))
const ofKind = (kind) => round2.filter((c) => c.component === kind)
const keyOf = (c) => { const q = c.model.behaviour.rules.find((r) => r.kind === 'answer')?.questions?.[0]; return q ? c.keys[q.keyRef] : null }

/** A right answer for a graded round 2 board, from its key; an ungraded one's own pick. As a QuizResponse. */
function rightResponse(c) {
  const m = c.model
  const k = keyOf(c)
  const shape = answerShape(m)
  if (shape === 'values') {
    const chips = axisChips(m)
    if (!k) return { t: 'values', at: { [chips[0]]: m.axis.min + (m.axis.max - m.axis.min) / 2 } }
    return { t: 'values', at: k.at ? { ...k.at } : { [chips[0]]: k.value } }
  }
  if (shape === 'ranges') {
    const half = (k.tolerance.full || 0) * 0.4
    return { t: 'ranges', at: { [axisChips(m)[0]]: [Math.max(m.axis.min, k.value - half), Math.min(m.axis.max, k.value + half)] } }
  }
  if (shape === 'order') return { t: 'order', order: [...m.quiz.questions[0].cards].reverse() }
  if (shape === 'parents') return { t: 'parents', parent: { ...k.parent } }
  if (shape === 'slots') return { t: 'placements', placements: Object.entries(k.slot).map(([laneId, cardId]) => ({ cardId, laneId, index: 0 })) }
  return null
}

test('both live courses use every round 2 kind, and each board says the answer shape the server takes', () => {
  for (const kind of ROUND2) assert.ok(ofKind(kind).length > 0, `${kind}: on a live course`)
  const want = { timeline: ['values'], spectrum: ['values'], rank: ['order'], tree: ['parents'], pipeline: ['slots'] }
  for (const c of round2) {
    const shape = answerShape(c.model)
    assert.ok(isRound2(c.model), c.id)
    if (want[c.component]) assert.deepEqual([shape], want[c.component], c.id)
    if (c.component === 'estimate') assert.equal(shape, c.model.axis.range ? 'ranges' : 'values', c.id)
    // the player's shape is the one the server reads (a flow's slots are placements)
    assert.deepEqual(responseTags(c.model), [shape === 'slots' ? 'placements' : shape], c.id)
  }
  // a board of columns (a check, a poll, the rating) still answers with placements
  for (const c of COMPONENTS.values()) if (!ROUND2.includes(c.component)) assert.equal(answerShape(c.model), 'placements', c.id)
  assert.ok(ofKind('estimate').some((c) => c.model.axis.range), 'a range estimate is on a live course')
})

test('per shape: the answer read off the board as the learner drew it is what the server grades, full marks when right', () => {
  let graded = 0
  for (const c of round2) {
    const right = rightResponse(c)
    // the learner's board: their answer drawn on it (as the canvas has it after their drags)
    const drawn = validateWorkshop(applyResponse(c.model, right))
    const placements = right.t === 'placements' ? right.placements : []
    const sent = responseOfBoard(drawn, placements)
    assert.equal(sent.t, right.t, c.id)
    if (right.t === 'order') assert.deepEqual(sent.order, right.order, c.id)
    else if (right.t === 'placements') assert.deepEqual(new Set(sent.placements.map((p) => `${p.cardId}>${p.laneId}`)), new Set(right.placements.map((p) => `${p.cardId}>${p.laneId}`)), c.id)
    else assert.deepEqual(sent[right.t === 'parents' ? 'parent' : 'at'], right[right.t === 'parents' ? 'parent' : 'at'], c.id)
    assert.equal(responseComplete(c.model, sent), true, `${c.id}: whole`)
    assert.equal(responseAnswered(c.model, sent), 1)
    // the server reads it against the board and grades it
    const clean = readComponentAnswer(c, sent, grade)
    const marked = gradeComponent(c, clean, grade)
    if (!keyOf(c)) { assert.equal(marked, null, `${c.id}: ungraded`); continue }
    assert.equal(marked.score, marked.max, `${c.id}: full marks (${marked.score}/${marked.max})`)
    assert.ok(marked.truth, `${c.id}: graded with a truth to release`)
    graded += 1
  }
  assert.ok(graded >= 14, `graded round 2 boards proven: ${graded}`)
})

test('a round 2 board put back to unanswered is a board, and as nobody had tried it', () => {
  const places = (board) => workshopToSlate(board, { native: true, origin: { x: 0, y: 0 } }).nodes.map(({ options: { id, xPos, yPos, text } }) => [id, xPos, yPos, text])
  for (const c of round2) {
    const tried = validateWorkshop(applyResponse(c.model, rightResponse(c))), back = validateWorkshop(unansweredBoard(tried))
    assert.notDeepEqual(tried.cards, c.model.cards, c.id)
    assert.deepEqual(places(back), places(c.model), c.id)
    for (const { at, range, parentId, ...card } of back.cards) if (!c.model.cards.some((one) => one.id === card.id && one.laneId === card.laneId && one.at === at && one.parentId === parentId) || range) assert.fail(`${c.id}: ${card.id} says where it was`)
    assert.equal(unansweredBoard(back), back, 'nothing left to move')
    assert.equal(unansweredBoard(c.model), c.model)
  }
})

test('an answer is not whole until every part is placed; a graded board waits for Submit', () => {
  const timeline = ofKind('timeline').find((c) => axisChips(c.model).length > 1)
  const one = ofKind('timeline').find((c) => axisChips(c.model).length === 1)
  const range = ofKind('estimate').find((c) => c.model.axis.range)
  const point = ofKind('estimate').find((c) => !c.model.axis.range)
  const spectrum = ofKind('spectrum')[0]
  const rank = ofKind('rank')[0]
  const tree = ofKind('tree')[0]
  const flow = ofKind('pipeline')[0]
  const chips = axisChips(timeline.model)
  const half = { t: 'values', at: { [chips[0]]: timeline.model.axis.min } }
  assert.equal(responseComplete(timeline.model, half), false, 'a timeline half placed')
  assert.equal(responseComplete(rank.model, { t: 'order', order: rank.model.quiz.questions[0].cards.slice(0, 1) }), false, 'a ranking with places left')
  const parent = Object.fromEntries(Object.keys(keyOf(tree).parent).map((id, i) => [id, i ? null : keyOf(tree).parent[id]]))
  assert.equal(responseComplete(tree.model, { t: 'parents', parent }), false, 'a tree card still in the tray')
  const [slot, piece] = Object.entries(keyOf(flow).slot)[0]
  assert.equal(responseComplete(flow.model, { t: 'placements', placements: [{ cardId: piece, laneId: slot, index: 0 }] }), false, 'a flow slot empty')
  // what answers on the drop that makes it whole: an ungraded ranking or spectrum
  for (const c of [spectrum, rank]) assert.equal(answersWhenWhole(c.model), true, c.id)
  // what waits for Submit: everything graded, one marker too (an answer may change before it is graded; owner 2026-12-25:
  // one clear way to answer)
  for (const c of [one, point, timeline, range, tree, flow]) assert.equal(answersWhenWhole(c.model), false, c.id)
  // graded boards bring the strip; spectrum and ranking (opinions) do not
  for (const c of [timeline, range, point, tree, flow]) assert.equal(isGraded(c.model), true, c.id)
  for (const c of [spectrum, rank]) assert.equal(isGraded(c.model), false, c.id)
  // each board's results come back under its answer rule's question
  assert.equal(round2Qid(point.model), point.model.behaviour.rules.find((r) => r.kind === 'answer').questions[0].qid)
  assert.equal(round2Qid(rank.model), 'rank')
})

test('a graded column board waits for Submit, one chip or several; an ungraded one of one chip answers on the drop', () => {
  const columns = [...COMPONENTS.values()].filter((c) => c.model.quiz && answerShape(c.model) === 'placements' && c.model.behaviour.rules.some((r) => r.kind === 'answer'))
  const single = columns.find((c) => c.model.quiz.questions.length === 1 && c.model.quiz.questions[0].cards.length === 1)
  const multi = columns.find((c) => c.model.quiz.questions.length === 1 && c.model.quiz.questions[0].cards.length > 1)
  const poll = [...COMPONENTS.values()].find((c) => c.model.quiz && answerShape(c.model) === 'placements' && !isGraded(c.model) && c.model.quiz.questions.length === 1 && c.model.quiz.questions[0].cards.length === 1)
  assert.ok(single && multi && poll)
  assert.equal(answersOnDrop(single.model), false, 'an answer is sent by Submit, never by the drop')
  assert.equal(answersOnDrop(poll.model), true)
  assert.equal(answersOnDrop(multi.model), false, `${multi.id}: its first chip is never graded alone`)
})

test('the transport sends each board\'s own answer (QuizResponse), at the drop that makes it whole (ungraded) or at Submit', async () => {
  const sent = []
  const respond = async (input) => { sent.push(input); return { componentId: input.componentId, correct: null } }
  // an ungraded spectrum: whole on the drop, sent as values, still open (moving it answers again)
  const spectrum = ofKind('spectrum')[0]
  const me = axisChips(spectrum.model)[0]
  const heard = []
  const t1 = courseTransport({ componentId: spectrum.id, stopId: spectrum.stepId, board: spectrum.model, respond, onAnswered: (r, s) => heard.push(s) })
  const empty = await t1.send({ placements: [], response: { t: 'values', at: {} } })
  assert.equal(sent.length, 0, 'nothing placed: nothing sent')
  assert.equal(empty.state, 'open')
  const drawn = applyResponse(spectrum.model, { t: 'values', at: { [me]: 60 } })
  const out = await t1.send({ placements: [], response: { t: 'values', at: { [me]: 60 } }, drawn })
  assert.deepEqual(sent.at(-1), { componentId: spectrum.id, stepId: spectrum.stepId, answer: { t: 'values', at: { [me]: 60 } } })
  assert.deepEqual(heard.at(-1), { t: 'values', at: { [me]: 60 } }, 'the host hears what was sent')
  assert.equal(out.state, 'open')
  assert.deepEqual(out.response, { t: 'values', at: { [me]: 60 } })
  assert.equal(out.drawn, drawn, 'the board as the learner drew it is kept with the answer')
  // a graded tree: whole, but it waits for Submit; Submit sends parents and the graded attempt keeps them
  const tree = ofKind('tree')[0]
  const right = rightResponse(tree)
  const graded = { componentId: tree.id, correct: null, score: 6, max: 6, perQuestion: [{ qid: 'tree', correct: true }], group: { checkStepId: tree.checkStepId, answered: 1, of: 3, complete: false } }
  const t2 = courseTransport({ componentId: tree.id, stopId: tree.stepId, board: tree.model, respond: async (input) => { sent.push(input); return graded } })
  const before = sent.length
  const held = await t2.send({ placements: [], response: right, drawn: applyResponse(tree.model, right) })
  assert.equal(sent.length, before, 'a tree is never graded on a drop')
  assert.equal(held.state, 'open')
  const done = await t2.submit([], { response: right })
  assert.deepEqual(sent.at(-1).answer, right)
  assert.equal(done.state, 'submitted')
  assert.deepEqual(done.response, right)
  assert.deepEqual(done.group, graded.group, 'a check group board says how much of its group is answered')
  // an estimate hears whether it came closer than most (the server's yes or no)
  const point = ofKind('estimate').find((c) => !c.model.axis.range)
  const after = attemptAfterRespond(point.id, point.model, [], { correct: true, score: 1, max: 1, perQuestion: [], delight: { closerThanMost: true } }, { response: rightResponse(point) })
  assert.equal(after.closerThanMost, true)
  // a graded board of columns waits for Submit too, and sends its placements
  const check = [...COMPONENTS.values()].find((c) => c.component === 'quiz' && c.model.quiz.questions[0].cards.length === 1 && c.keys)
  const t3 = courseTransport({ componentId: check.id, board: check.model, respond: async (input) => { sent.push(input); return { correct: true, score: 1, max: 1 } } })
  const q = check.model.quiz.questions[0]
  const drops = sent.length
  await t3.send({ placements: [{ cardId: q.cards[0], laneId: q.lanes[0], index: 0 }] })
  assert.equal(sent.length, drops, 'the drop sends nothing')
  await t3.submit([{ cardId: q.cards[0], laneId: q.lanes[0], index: 0 }])
  assert.deepEqual(sent.at(-1).answer, { placements: [{ cardId: q.cards[0], laneId: q.lanes[0], index: 0 }] })
})

test('the answer sync carries a round 2 answer with its placements, and keeps the newest when a drop comes mid-flight', async () => {
  const seen = []
  let release
  const sync = createAnswerSync({
    send: async (input) => { seen.push(input); if (seen.length === 1) await new Promise((ok) => { release = ok }); return { attemptId: 'a', rev: 1, state: 'open', placements: input.placements, ...(input.response && { response: input.response }) } },
    reread: async () => null,
  })
  sync.reset({ attemptId: 'a', rev: 0, state: 'open', placements: [] })
  sync.move([], { response: { t: 'values', at: { me: 40 } } })
  assert.deepEqual(sync.current().response, { t: 'values', at: { me: 40 } }, 'drawn at once')
  await new Promise((ok) => setTimeout(ok, 5))
  // moved again before the first answer came back: same (empty) placements, a different value
  sync.move([], { response: { t: 'values', at: { me: 70 } } })
  release()
  await sync.idle()
  assert.equal(seen.length, 2, 'the newer value is sent too (placements alone would have looked the same)')
  assert.deepEqual(seen[1].response, { t: 'values', at: { me: 70 } })
  assert.deepEqual(sync.current().response, { t: 'values', at: { me: 70 } })
})

test('answerOfChange reads every change shape a round 2 board reports, and nothing that is not an answer', () => {
  const model = { cards: [] }
  // a marker placed on a timeline, a range set, a card nested in a tree: the engine reports edits
  assert.deepEqual(answerOfChange(model, { cardId: 'alexnet', laneId: 'line', edits: [{ kind: 'place_card', card: { id: 'alexnet' }, at: 2012 }] }).move, { cardId: 'alexnet', laneId: 'line', edits: [{ kind: 'place_card', card: { id: 'alexnet' }, at: 2012 }] })
  assert.equal(answerOfChange(model, { edits: [{ kind: 'set_value', card: { id: 'guess' }, low: 12, high: 18 }] }).move.cardId, 'guess', 'a grip names its card in the edit')
  assert.equal(answerOfChange(model, { cardId: 'card-a', edits: [{ kind: 'nest_card', card: { id: 'card-a' }, under: { id: 'node-phishing' } }] }).move.cardId, 'card-a')
  // a card taking a place in a ranking
  assert.deepEqual(answerOfChange(model, { cardId: 'email', laneId: 'ranked', index: 2 }).move, { cardId: 'email', laneId: 'ranked', index: 2 })
  // the board itself is never the learner's to change
  assert.equal(answerOfChange(model, { edits: [{ kind: 'set_axis', min: 0, max: 10 }] }), null)
  assert.equal(answerOfChange(model, { cardId: 'x', edits: [{ kind: 'place_card', card: { id: 'x' }, at: 1 }, { kind: 'rename_card', card: { id: 'x' }, label: 'y' }] }), null)
  assert.equal(answerOfChange(model, { rename: { cardId: 'x', label: 'y' } }), null)
  assert.equal(answerOfChange(model, { line: { remove: 'l1' } }), null)
  assert.equal(answerOfChange(model, { edits: [] }), null)
  assert.deepEqual([...ANSWER_EDITS], ['place_card', 'set_value', 'nest_card', 'move_card'])
  // words and chips as before
  assert.deepEqual(answerOfChange(model, { write: { cardId: 'w', text: 'hi' } }), { write: 'hi' })
  assert.deepEqual(answerOfChange(model, { cardId: 'c', laneId: 'l' }).move, { cardId: 'c', laneId: 'l' })
})

test('what the board shows the learner: their answer back, the truth for them alone, the class aggregate, how far they moved', () => {
  const rank = ofKind('rank')[0]
  const order = [...rank.model.quiz.questions[0].cards].reverse()
  const ranked = applyResponse(rank.model, { t: 'order', order })
  assert.deepEqual(rankedCards(validateWorkshop(ranked)), order, 'a ranking comes back in its order')
  // the class's order (learn.tally as rank) and an axis board's spread (as distribution) as Workshop.tally
  const points = Object.fromEntries(order.map((id, i) => [id, 10 - i]))
  assert.deepEqual(withTally(ranked, { as: 'rank', tally: { as: 'rank', points, n: 4 }, total: 4 }).tally, { as: 'rank', points, n: 4 })
  const spectrum = ofKind('spectrum')[0]
  const spread = { as: 'distribution', bins: Array.from({ length: 20 }, (_, i) => (i === 9 ? 3 : 0)), n: 3, median: 45 }
  assert.deepEqual(withTally(spectrum.model, { as: 'distribution', tally: spread, total: 3 }).tally, spread)
  assert.equal(withTally(spectrum.model, { as: 'rank', tally: { as: 'distribution' } }), spectrum.model, 'a mismatched aggregate is not drawn')
  // the truth: in the view of a ranking, a tree or a flow; an axis board takes it through setRelease, never its model
  const tree = ofKind('tree')[0]
  const truth = { t: 'parents', parent: keyOf(tree).parent }
  assert.deepEqual(withTruth(tree.model, { truth }).truth, truth)
  assert.equal(withTruth(spectrum.model, { truth: { t: 'values', at: { me: 1 } } }), spectrum.model)
  assert.equal(withTruth(tree.model, null), tree.model, 'nothing released: nothing drawn')
  // a returning learner: their tree drawn back with its truth
  const shown = round2Shown(tree.model, { response: rightResponse(tree), release: { truth } })
  assert.deepEqual(shown.truth, truth)
  assert.ok(Object.entries(keyOf(tree).parent).every(([id, p]) => shown.cards.find((c) => c.id === id).parentId === p))
  assert.equal(round2Shown(tree.model, null), null)
  // a paired spectrum: the server's paired answer on this board's own marker
  const end = ofKind('spectrum').find((c) => c.pairsWith)
  assert.ok(end, 'a spectrum on a live course pairs with an earlier one')
  assert.deepEqual(earlierOnBoard(end.model, { interactionId: end.pairsWith, at: { me: 45 } }), { [axisChips(end.model)[0]]: 45 })
  assert.deepEqual(earlierOnBoard(end.model, { at: { other: 30 } }), { [axisChips(end.model)[0]]: 30 }, 'one marker each: its value')
  assert.equal(earlierOnBoard(end.model, null), null)
  // a flow's slots are its stations less the tray of pieces
  const flow = ofKind('pipeline')[0]
  assert.deepEqual(new Set(flowSlots(flow.model)), new Set(Object.keys(keyOf(flow).slot)))
  // a saved round 2 answer opens drawn as it was left
  const saved = courseAttempt(spectrum.id, spectrum.model, { response: { t: 'values', at: { me: 60 } }, correct: null })
  assert.equal(saved.drawn.cards.find((c) => c.id === 'me').at, 60)
})

test('wiring: the presenter finds a kit by the board\'s own kind; the player hands in kits, truth, earlier answers and group passes', () => {
  const presenter = app('imports/ui/components/presentations/livePresenter.mjs')
  assert.match(presenter, /const kind = spec\?\.model\?\.kind/)
  assert.match(presenter, /KIT_KINDS = Object\.freeze\(new Set\(\[[^\]]*'axis'[^\]]*\]\)\)/)
  assert.doesNotMatch(presenter, /kitFor\(spec\.kind\)/, 'never the catalog kind (a timeline is an axis board)')
  assert.match(presenter, /\.\.\.\(spec\.earlier && \{ earlier: spec\.earlier \}\)/)
  const player = app('imports/ui/components/learn/CourseSlatePlayer.jsx')
  assert.match(player, /kitFor: \(kind\) => \(kitFor\.current \? kitFor\.current\(kind\) : null\)/)
  assert.match(player, /setRelease\?\.\(\{ truth: release\.truth \}\)/)
  assert.match(player, /setEarlier\?\.\(values\)/)
  assert.match(player, /s\.gate\.group === result\.group\.checkStepId/)
  assert.match(player, /learnApi\.player\.course\(\{ itemId \}\)/)
  const kits = app('imports/ui/components/learn/courseKits.js')
  assert.match(kits, /import\('slateboxjs\/boards\/axis'\)/)
  assert.match(kits, /import\('slateboxjs\/boards\/nest'\)/)
  const hook = app('imports/ui/components/learn/useComponentTaking.js')
  assert.match(hook, /responseOfBoard\(drawn, placed\)/)
  assert.match(hook, /sync\.move\(placed, \{ response, drawn \}\)/)
  assert.doesNotMatch(hook, /\.keys\b|gradeQuiz|keyRef/)
  // the builder's preview plays round 2 boards the same way
  const preview = app('imports/ui/components/learn/builder/CoursePreviewPlayer.jsx')
  assert.match(preview, /import \{ kitsFor \} from '\.\.\/courseKits'/)
})

// ---- learn-mode polish (2026-12-04, the owner: "beautiful and art-directed") --------------------------------------
// The player attaches every course board in the engine's learn mode (lesson): no editor rule chips over a board, an
// emptied tray folded, headers in the course's display face. Present mode (no learn options) attaches no boards at all,
// and the course builder's live slate (an editor's view) keeps its chips: lesson is the player's alone.
test('learn mode: the player attaches its boards with lesson, in the course display face; the builder slate does not', () => {
  const presenter = app('imports/ui/components/presentations/livePresenter.mjs')
  const attach = presenter.slice(presenter.indexOf('const board = attach(slate'), presenter.indexOf('onChange: (model, change) => answer(id, model, change)'))
  assert.match(attach, /readOnly: true, answering: true, controls: 'off', chrome: true,[\s\S]*lesson: true,/)
  assert.match(presenter, /root\.style\.setProperty\('--slatebox-board-display-font', display\)/)
  const builder = app('imports/ui/components/learn/builder/CourseLiveSlate.jsx')
  assert.doesNotMatch(builder, /lesson: true/)
})

test('learn mode: every round 2 board wears the course display face for its headers; a ranking and a flow are a size up', () => {
  for (const entry of LIBRARY_COURSES) {
    for (const slate of compiledCourse(entry).slates) {
      for (const b of slate.boards || []) {
        if (!b.model) continue
        assert.ok(b.style?.headerFontFamily && b.style.headerFontFamily !== b.style.fontFamily, `${b.id}: headers in the display face`)
        const kind = b.model.rank ? 'rank' : b.model.lanes.some((l) => l.station) && b.model.quiz ? 'pipeline' : null
        if (kind) assert.equal(b.style.fontSize, 26, `${b.id}: a ${kind} a size up`)
        if (kind === 'rank') assert.equal(b.layout?.laneWidth, 420, `${b.id}: a ranking's columns hold its words`)
      }
    }
  }
})

test('learn mode: a flow\'s pieces wait on its left, on its row, and its slots follow left to right (one row to frame)', () => {
  const flows = ofKind('pipeline')
  assert.ok(flows.length >= 4)
  for (const c of flows) {
    const tray = c.model.quiz.tray
    const lanes = c.model.lanes
    assert.deepEqual(lanes.find((l) => l.id === tray).station, { ...lanes.find((l) => l.id === tray).station, column: 0, row: 0 }, c.id)
    const slots = lanes.filter((l) => l.id !== tray)
    slots.forEach((l, i) => { assert.equal(l.station.row, 0, c.id); assert.equal(l.station.column, i + 1, c.id) })
    // the arrows still run slot to slot (a loop's last one back to the first), never through the pieces
    for (const l of slots) for (const next of l.station.next) assert.notEqual(next, tray, c.id)
  }
})
