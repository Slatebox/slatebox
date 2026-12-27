// Presenting a quiz: every question is a step of its own, on a board of its own with the question written above it. The
// chips of all its questions are never on one step, nothing shows which answer is right, and a sequence kept from before
// plays the questions too. The plan made without a browser and the files read the same boards.
// Run: node --import ./scripts/one-engine.mjs --test scripts/shared-quiz-presented.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { applyPlacements } from 'slateboxjs/workshops/model'
import { buildQuizBoard } from '../web/app/imports/api/common/learn/quiz.mjs'
import { askedBoards, askedSlate, boardNotes, withQuestions } from '../web/app/imports/api/common/learn/asked-boards.mjs'
import { presentedSlateLayout, storedSlateLayout } from '../web/app/imports/api/common/slate-layout.mjs'
import { slatePreview } from '../web/app/imports/api/common/slate-preview.mjs'
import { lanesOnCanvas, lanesToDraw, presentedBoards, workshopScenes } from '../web/app/imports/ui/components/presentations/workshopScenes.mjs'
import buildFallbackPresentation, { reconcileViewpoints } from '../web/app/imports/ui/components/presentations/buildFallbackPresentation.mjs'
import { workshopDeck } from '../web/app/imports/ui/components/presentations/presentationPlan.mjs'
import { hideInFiles } from '../web/app/imports/ui/common/hiddenNotes.mjs'
import { waitingOn } from '../web/app/imports/api/common/waiting-notes.mjs'
import { stageCopy } from '../web/app/imports/ui/components/presentations/stageCopy.mjs'
import { presentationNodeParts } from '../web/app/imports/ui/components/presentations/presentationRuntime.mjs'

const PROMPTS = ['Which came first in the shop on Mill Street?', 'Who painted the door?', 'What was sold on the first day, before the baker had even found the key to the till, and who bought it?']
const { workshop } = buildQuizBoard({ title: 'Mill Street quiz', mode: 'graded', questions: [
  { type: 'single', prompt: PROMPTS[0], choices: ['The bread oven', 'The blue door'], answer: 'The blue door' },
  { type: 'single', prompt: PROMPTS[1], choices: ['The baker', 'The miller', 'The smith'], answer: 'The baker' },
  { type: 'match', prompt: PROMPTS[2], targets: ['The smith', 'The miller'], pairs: [{ item: 'Bread', target: 'The smith' }, { item: 'Milk', target: 'The miller' }] },
] })
const slateOf = (more = {}) => ({ options: { name: 'Quiz', workshopOrigin: { x: 40, y: 40 } }, nodes: [], creative: { revision: 1, model: { kind: 'workshop', workshop } }, ...more })
const own = (id, xPos, yPos) => ({ options: { id, text: id, xPos, yPos, width: 200, height: 80 }, relationships: { associations: [] } })
const ids = (layout) => { const out = []; const walk = (list) => list.forEach((node) => { out.push(node.nodeId); walk(node.childrenNodes) }); walk(layout.nodes); return out }
const words = (layout) => { const out = new Map(); const walk = (list) => list.forEach((node) => { out.set(node.nodeId, node.description.replace(/\s+/g, ' ')); walk(node.childrenNodes) }); walk(layout.nodes); return out }
const asked = askedBoards(workshop)
const chips = asked.map((one) => one.board.cards.map((card) => `${one.scope}:card-${card.id}`))

test('each question has its own board, its words above it, and its own chips alone', () => {
  assert.deepEqual(asked.map((one) => one.prompt), PROMPTS)
  assert.deepEqual(asked.map((one) => one.scope), ['b1001', 'b1002', 'b1003'])
  assert.deepEqual(asked.map((one) => one.label), ['Question 1 of 3', 'Question 2 of 3', 'Question 3 of 3'])
  assert.equal(new Set(chips.flat()).size, workshop.cards.length)
  const said = words(presentedSlateLayout(slateOf()))
  asked.forEach((one) => assert.equal(said.get(one.nodeIds[0]), one.prompt))
  assert.ok(!ids(presentedSlateLayout(slateOf())).some((id) => boardNotes(workshop).includes(id)), 'the board of all chips is not there')
})

test('nothing shows which answer is right, wherever the author left the chips', () => {
  const [question] = workshop.quiz.questions
  const tried = applyPlacements(workshop, [{ cardId: question.cards[0], laneId: question.lanes[1], index: 0 }])
  assert.notDeepEqual(tried.cards, workshop.cards)
  assert.ok(askedBoards(tried).every((one) => one.board.cards.every((card) => card.laneId === tried.quiz.tray)))
})

test('a scene for each question frames its whole board and waits for the quiz on the canvas', () => {
  const scenes = workshopScenes(workshop)
  assert.deepEqual(scenes.map((scene) => scene.nodeIds), asked.map((one) => one.nodeIds))
  assert.deepEqual(scenes.map((scene) => scene.narrative), asked.map((one) => one.label))
  const [first] = lanesToDraw(workshop)
  assert.equal(first, `lane-${workshop.lanes[0].id}`)
  assert.equal(lanesOnCanvas({ nodes: { one: (id) => (id === first ? {} : null) } }, workshop), true)
  assert.equal(lanesOnCanvas({ nodes: { one: () => null } }, workshop), false)
})

const laid = presentedSlateLayout(slateOf()), scenes = workshopScenes(workshop)
/** The questions whose chips are on a step. */
const onStep = (step) => chips.map((own, i) => (own.some((id) => step.nodeIds.includes(id)) ? i : -1)).filter((i) => i >= 0)

test('the sequence: every question in order, each on a step alone', () => {
  const deck = workshopDeck(buildFallbackPresentation(laid, 'Quiz', { scenes }).viewpoints, laid, { name: 'Quiz', scenes })
  const alone = deck.viewpoints.filter((step) => onStep(step).length === 1)
  assert.deepEqual(alone.map((step) => onStep(step)[0]), [0, 1, 2])
  alone.forEach((step, i) => assert.deepEqual(new Set(step.nodeIds), new Set(asked[i].nodeIds)))
  const again = workshopDeck(deck.viewpoints, laid, { name: 'Quiz', scenes })
  assert.deepEqual(again.viewpoints, deck.viewpoints)
})

test('a sequence kept from before names the quiz\'s own columns: its questions take their place', () => {
  const before = boardNotes(workshop).filter((id) => /^(lane|card)-/.test(id)), known = presentedSlateLayout(slateOf({ nodes: [own('map', 1800, 40)] }))
  const kept = [{ nodeIds: ['map', ...before], narrative: 'All of it' }, { nodeIds: before.slice(0, 1), narrative: 'Your answer' }, { nodeIds: ['map'], narrative: 'The map' }, { nodeIds: before.slice(1, 2), narrative: 'A' }]
  const now = reconcileViewpoints(kept, known, scenes, { inOrder: true })
  assert.deepEqual(now.map((step) => step.narrative), ['All of it', 'Question 1 of 3', 'Question 2 of 3', 'Question 3 of 3', 'The map'])
  assert.deepEqual(now[0].nodeIds, ['map'])
  assert.deepEqual(reconcileViewpoints(now, known, scenes, { inOrder: true }), now)
  assert.equal(reconcileViewpoints(kept.slice(1, 2), known, scenes, { inOrder: true }).length, 3, 'never empty')
})

test('the boards lie clear of each other and of everything else on the slate', () => {
  const box = (node) => node.options
  const slate = slateOf({ nodes: [own('beside', 1100, 60)] }), drawn = askedSlate(slate, slatePreview(slate).nodes)
  const groups = [...asked.map((one) => drawn.filter((node) => node.options.id.startsWith(`${one.scope}:`))), drawn.filter((node) => node.options.id === 'beside')]
    .map((nodes) => ({ x: Math.min(...nodes.map((n) => box(n).xPos)), y: Math.min(...nodes.map((n) => box(n).yPos)), r: Math.max(...nodes.map((n) => box(n).xPos + box(n).width)), b: Math.max(...nodes.map((n) => box(n).yPos + box(n).height)) }))
  groups.forEach((a, i) => groups.slice(i + 1).forEach((b) => assert.ok(a.r <= b.x || b.r <= a.x || a.b <= b.y || b.b <= a.y, 'two of them overlap')))
})

test('a further board plays its questions in its own names, and any other board as before', () => {
  const poll = { ...workshop, behaviour: undefined, quiz: undefined }
  const both = workshopScenes([{ id: 'main', workshop: poll }, { id: 'b3', workshop }])
  assert.equal(both.length, poll.lanes.length + 3)
  assert.ok(both.slice(0, poll.lanes.length).every((scene) => !scene.was && scene.nodeIds[0].startsWith('lane-')))
  assert.ok(both.at(-1).nodeIds.every((id) => id.startsWith('b3003:')) && both.at(-1).was.every((id) => id.startsWith('b3:')))
  const plain = { options: {}, nodes: [own('a', 0, 0), own('b', 300, 0)] }
  assert.deepEqual(presentedSlateLayout(plain), storedSlateLayout(plain))
})

test('a lane of a further board brings its column and counter, as the first board\'s does', () => {
  assert.deepEqual(presentationNodeParts('b2:lane-now'), ['b2:lane-now', 'b2:column-now', 'b2:caption-now', 'b2:image-now'])
  assert.deepEqual(presentationNodeParts('lane-now'), ['lane-now', 'column-now', 'caption-now', 'image-now'])
  assert.deepEqual(presentationNodeParts('b2:card-x'), ['b2:card-x'])
})

test('a board beside the quiz brings the place it stands at, so the presenter asks the page for nothing', () => {
  const record = (boardId) => ({ boardId, model: { kind: 'workshop', workshop } }), at = { x: 900, y: 40 }
  assert.deepEqual(presentedBoards(record('main'), [record('b2')], [{ id: 'main', origin: { x: 0, y: 0 } }, { id: 'b2', origin: at }]).map(({ id, origin }) => [id, origin]), [['main', { x: 0, y: 0 }], ['b2', at]])
  assert.deepEqual(presentedBoards(record('main'), [record('b2')]).map((board) => Object.keys(board)), [['id', 'workshop'], ['id', 'workshop']])
  assert.equal(presentedBoards(record('main'), [], [{ id: 'main', origin: at }]), workshop, 'one board is its workshop, as it was')
})

test('a note the quiz keeps back until it is answered: none of its words are in what is presented before that', () => {
  const reveal = { id: 'kept', kind: 'reveal', on: true, severity: 'warn', set: { by: 'own', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes: ['why'] }
  const quiz = { ...workshop, behaviour: { ...workshop.behaviour, rules: [...workshop.behaviour.rules, reveal] } }
  const why = own('why', 1800, 40), map = own('map', 1800, 400); why.options.text = 'Quokka paint'; map.relationships.associations = [{ id: 'l', parentId: 'map', childId: 'why', label: 'quokka line' }]
  const nodes = [why, map], live = { nodes: { allNodes: nodes, one: (id) => nodes.find((node) => node.options.id === id) }, options: {}, exportJSON: () => JSON.stringify({ options: { name: 'Quiz' }, nodes }) }
  const drawn = () => JSON.stringify(withQuestions(JSON.parse(stageCopy(live)).nodes, [{ id: 'main', workshop: quiz, origin: { x: 40, y: 40 } }]))
  assert.match(drawn(), /Quokka paint/, 'the drawing takes the notes of the slate')
  const stop = hideInFiles(live, 'main', () => waitingOn(quiz))
  assert.match(drawn(), /Who painted the door/); assert.match(drawn(), /"map"/)
  assert.doesNotMatch(drawn(), /quokka/i, 'presented from the page')
  stop()
  // as a plan and a file are made of it without a page
  const planned = JSON.stringify(presentedSlateLayout(slateOf({ nodes, creative: { revision: 1, model: { kind: 'workshop', workshop: quiz } } })))
  assert.match(planned, /Who painted the door/); assert.doesNotMatch(planned, /quokka/i, 'planned on the server')
})
