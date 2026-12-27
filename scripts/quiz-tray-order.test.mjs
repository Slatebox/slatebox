// Whoever starts a quiz finds its answers in the tray in the order they had before its author tried it, whatever was tried and
// however it was put back, and no list of the board has them from first to last.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/quiz-tray-order.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import 'slateboxjs/workshops/behaviour'
import { applyWorkshopEdits, validateWorkshop } from 'slateboxjs/workshops/model'
import { isGraded, startingBoard, unansweredBoard, withQuestionsInOrder } from '../web/app/imports/api/common/learn/check-taking.mjs'
import { STATION_BUILDERS } from '../web/app/imports/api/common/learn/course-stations.mjs'
import { specBoard } from '../web/app/imports/api/common/component-add.mjs'
import { buildQuizBoard } from '../web/app/imports/api/common/learn/quiz.mjs'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { playWorkshopChanges, readWorkshopChanges } from '../web/app/server/methods/workshop-play.mjs'
import { quietBoard } from '../web/app/server/common/quiet-boards.mjs'
import { compiledCourse } from '../web/app/server/learn/course-pack.mjs'
import { componentsOf, packCompiled } from '../web/app/server/learn/component-answers.mjs'
import { createWorkshopOperations } from '../web/app/server/workshop-operation-api.mjs'

const ITEMS = ['Sow', 'Reap', 'Mill', 'Bake', 'Sell']
const edit = (board, one) => { const made = applyWorkshopEdits(board, [one]); assert.ok(made.workshop, JSON.stringify(made.refused)); return made.workshop }
/** A drag on the canvas, as the server plays it. */
const drag = (board, cardId, laneId) => { const made = playWorkshopChanges(board, readWorkshopChanges([{ cardId, laneId }]), [], {}, { id: 'u', name: 'Ada' }); assert.ok(!made.refused, JSON.stringify(made.refused)); return made.workshop }
const labels = (board) => board.cards.map(({ label }) => label).join(' ')
const asked = (board) => board.quiz.questions.map(({ cards }) => cards)

for (const top of [0, 3]) test(`a graded ranking${top ? ' of the top three' : ''}: solved, or solved and dragged back by hand, it starts as it did`, () => {
  const made = STATION_BUILDERS.rank({ prompt: 'x', title: 'What comes first?', kind: 'rank', items: ITEMS, answer: ITEMS, ...(top && { top }) }), order = made.keys.rank.order
  const built = specBoard('rank', { title: 'What comes first?', items: ITEMS, graded: true, ...(top && { top }) })
  for (const [open, ids] of [[made.model, order], [built, ITEMS.map((item) => built.cards.find(({ label }) => label === item).id).slice(0, top || 5)]]) {
    const solved = ids.reduce((board, id) => drag(board, id, 'ranked'), open), back = ids.reduce((board, id) => drag(board, id, 'rank-tray'), solved)
    assert.ok(back.cards.every(({ laneId }) => laneId === 'rank-tray'))
    assert.notEqual(labels(back), labels(open), 'the tray itself lists it as it was solved')
    for (const board of [solved, back]) for (const start of [startingBoard, quietBoard]) assert.deepEqual(start(board), start(open))
    assert.equal(startingBoard(open), open)
  }
})

test('a question an agent wrote from first to last: the tray stays mixed, and the question says no more than the tray', () => {
  const open = buildQuizBoard({ title: 'The mill', mode: 'graded', questions: [{ type: 'order', prompt: 'In what order?', items: ITEMS.slice(0, 4) }, { type: 'match', prompt: 'Who?', targets: ['Baked', 'Milled'], pairs: [{ item: 'Ada', target: 'Milled' }, { item: 'Ben', target: 'Baked' }, { item: 'Cy', target: 'Milled' }] }] }).workshop
  const right = ITEMS.slice(0, 4).map((item) => open.cards.find(({ label }) => label === item).id)
  const written = edit(open, { kind: 'set_quiz', questions: open.quiz.questions.map((one, i) => (i ? one : { ...one, cards: right })) })
  assert.deepEqual(asked(written)[0], right)
  const [first, second] = open.quiz.questions
  const tries = [written, drag(written, right[2], first.lanes[1]), right.reduce((board, id, i) => drag(board, id, first.lanes[i]), written), second.cards.reduce((board, id) => drag(board, id, second.lanes[0]), written)]
  for (const board of [...tries, right.reduce((now, id) => drag(now, id, 'answers'), tries[2])]) {
    assert.equal(labels(startingBoard(board)), labels(open))
    assert.deepEqual(asked(startingBoard(board)), asked(open))
  }
})

test('a saved change to the questions keeps their lists in the tray\'s order, on a ranking that stands solved too', async () => {
  const { model: open, keys } = STATION_BUILDERS.rank({ prompt: 'x', title: 'What comes first?', kind: 'rank', items: ITEMS, answer: ITEMS }), order = keys.rank.order
  const solved = order.reduce((board, id) => drag(board, id, 'ranked'), open)
  for (const board of [open, solved]) {
    const slate = { _id: 's', shareId: 'mill', userId: 'ada', options: { name: 'Mill' }, nodes: [], creative: { revision: 1, model: { version: 1, kind: 'workshop', workshop: board } } }
    const apply = createWorkshopOperations({ slates: { findOne: async () => slate }, runs: { findOne: async () => null }, saveCore: {}, withTransaction: async (run) => run(null) })
    const { body } = await apply({ slate, token: { _id: 't', userId: 'ada', name: 'Planner' }, dryRun: true, plan: { message: 'Ask it again', operations: [{ kind: 'workshop_edits', expectedRevision: 1, edits: [{ kind: 'set_quiz', questions: open.quiz.questions.map((one) => ({ ...one, prompt: 'Which first?', cards: order })) }] }] } })
    assert.equal(JSON.stringify(body.workshop.quiz.questions[0].cards.map((card) => card.id ?? card)), JSON.stringify(asked(open)[0]))
  }
  const same = edit(open, { kind: 'rename_workshop', title: 'Another' })
  assert.equal(withQuestionsInOrder(open, same), same)
})

test('every quiz of the library\'s courses, tried by hand and left or put back: it starts as an untried one', () => {
  let seed = 7
  const chance = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648, pick = (list) => list[Math.floor(chance() * list.length)]
  // (a tree's keys are its own: what counts is the order they put its cards in)
  const plain = (board) => (board.kind !== 'nest' ? board : { ...board, cards: board.cards.map(({ order, ...card }) => card), drawn: [...board.cards].sort((a, b) => ((a.order ?? '') < (b.order ?? '') ? -1 : 1)).filter(({ laneId }) => laneId === board.quiz.tray).map(({ id }) => id) })
  let count = 0
  for (const course of LIBRARY_COURSES) {
    const pack = packCompiled(compiledCourse(course))
    for (const [id, { model }] of componentsOf(pack.content, pack.secrets)) {
      if (!model?.quiz || !isGraded(model)) continue
      count += 1
      const { tray, questions } = model.quiz, chips = questions.flatMap(({ cards }) => cards), stands = model.cards.filter(({ laneId }) => laneId !== tray).map((card) => card.id)
      const tryOne = (board, chip, home) => {
        const one = model.kind === 'nest' ? { kind: 'nest_card', card: { id: chip }, ...(home ? { lane: { id: tray } } : { under: { id: pick([...stands, ...chips]) } }) } : { kind: 'move_card', card: { id: chip }, lane: { id: home ? tray : pick(questions.find(({ cards }) => cards.includes(chip)).lanes) } }
        return applyWorkshopEdits(board, [one]).workshop ?? board
      }
      const left = [...chips].reverse().reduce((board, chip) => (chance() < 0.8 ? tryOne(board, chip) : board), model), back = [...chips].sort(() => chance() - 0.5).reduce((board, chip) => tryOne(board, chip, true), left)
      for (const board of [left, back]) assert.deepEqual(plain(validateWorkshop(startingBoard(board))), plain(startingBoard(model)), `${course.slug} ${id}`)
    }
  }
  assert.ok(count > 200, String(count))
})

test('a card somebody put under an answer goes to the tray with it', () => {
  const [tree] = LIBRARY_COURSES.flatMap((course) => { const pack = packCompiled(compiledCourse(course)); return [...componentsOf(pack.content, pack.secrets)].map(([, { model }]) => model).filter((model) => model?.kind === 'nest' && model.quiz) })
  const [chip] = tree.quiz.questions[0].cards, parent = tree.cards.find(({ laneId }) => laneId !== tree.quiz.tray)
  const placed = edit(tree, { kind: 'nest_card', card: { id: chip }, under: { id: parent.id } }), at = placed.cards.find(({ id }) => id === chip)
  const board = unansweredBoard({ ...placed, cards: [...placed.cards, { id: 'extra', label: 'A leaf', laneId: at.laneId, parentId: chip, order: 'V' }] })
  for (const id of [chip, 'extra']) { const card = board.cards.find((one) => one.id === id); assert.deepEqual([card.laneId, card.parentId], [tree.quiz.tray, undefined]) }
})
