// An agent's move of a card on a board is saved at once; the people on the slate are told who moved it, in one quiet
// line with Undo, and see it later that day in the slate's activity:
//   - the line says who and what ("Claude moved 'Book the hill' to Done"; several in a row as one: "Claude moved 4 cards")
//   - the receipt the agent's own undo uses keeps the agent's name and what changed, and a person's Undo takes back that
//     very receipt, only while nothing on the board has changed since (a person's later change is never taken away),
//     and says so plainly when it can't
//   - only people who may edit get the line and Undo; the page is sent the receipt's public part only
//   - the part is loaded with the presence chunk (slicedImport), never in the first load, and takes its turn at the one
//     bottom place
// Run: node --import ./scripts/one-engine.mjs --test scripts/agent-board-moves.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { validateWorkshop } from 'slateboxjs/workshops/model'
import { createWorkshopOperations, createPersonWorkshopUndo } from '../web/app/server/workshop-operation-api.mjs'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import { boardActivity, boardChange, moveLine, movesToTell, TOGETHER_MS } from '../web/app/imports/api/common/agent-board-moves.mjs'
import { AGENT_MOVE_FIELDS, agentMoveShown, agentMovesSelector } from '../web/app/imports/api/common/agent-board-moves-shape.mjs'
import { BOTTOM_POPUPS, mayShow } from '../web/app/imports/api/common/bottom-popups.mjs'
import { memoryCollection } from './exec-test-world.mjs'

const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')

const plan = () => validateWorkshop({
  version: 1, title: 'Trip',
  lanes: [{ id: 'todo', label: 'To do' }, { id: 'doing', label: 'Doing' }, { id: 'done', label: 'Done' }],
  cards: [
    { id: 'hill', label: 'Book the hill', laneId: 'todo' },
    { id: 'bank', label: 'Ask the bank', laneId: 'todo' },
    { id: 'bus', label: 'Hire a bus', laneId: 'todo' },
    { id: 'food', label: 'Order food', laneId: 'todo' },
  ],
})

function world() {
  const slates = memoryCollection(), runs = memoryCollection()
  slates.docs.set('slate-1', { _id: 'slate-1', shareId: 'trip', userId: 'owner', orgId: null, options: { isPrivate: true }, nodes: [],
    creative: { revision: 3, model: { version: 1, kind: 'workshop', workshop: plan() } } })
  let clock = 1_000_000
  const now = () => (clock += 1000)
  const saveCore = createSlateSaveCore({ slates, events: { insertOne: async () => {} } })
  const stores = { slates, runs, saveCore, withTransaction: (action) => action({}), now }
  const agentRun = createWorkshopOperations(stores)
  const personUndo = createPersonWorkshopUndo(stores)
  const slate = () => structuredClone(slates.docs.get('slate-1'))
  const cards = () => Object.fromEntries(slate().creative.model.workshop.cards.map((card) => [card.id, card.laneId]))
  let n = 0
  const move = (cardId, laneId, { agent = { name: 'Claude', plain: 'Claude', agentId: 'agent-1' } } = {}) => agentRun({
    slate: slate(), token: { _id: 'token-1', userId: 'owner', name: 'Claude' }, key: `k${++n}`, agent,
    plan: { message: 'Move', operations: [{ kind: 'move_workshop_card', cardId, laneId, expectedRevision: slate().creative.revision }] },
  })
  const agentUndo = (receiptId) => agentRun({
    slate: slate(), token: { _id: 'token-1', userId: 'owner', name: 'Claude' }, key: `k${++n}`,
    plan: { message: 'Undo', operations: [{ kind: 'undo_workshop_edit', receiptId, expectedRevision: slate().creative.revision }] },
  })
  // A person's own change on the board (as the canvas saves it): a card moved by hand.
  const byHand = (cardId, laneId) => {
    const doc = slates.docs.get('slate-1')
    doc.creative.model.workshop = validateWorkshop({ ...doc.creative.model.workshop, cards: doc.creative.model.workshop.cards.map((card) => (card.id === cardId ? { ...card, laneId } : card)) })
    doc.creative.revision += 1
  }
  return { runs, slate, cards, move, agentUndo, byHand, undo: (receiptId, userId = 'teammate') => personUndo({ slate: slate(), userId, receiptId }) }
}

test('the line says who changed which card, and a burst of changes is one line', () => {
  const before = plan()
  const after = validateWorkshop({ ...before, cards: before.cards.map((card) => (card.id === 'hill' ? { ...card, laneId: 'done' } : card)) })
  assert.deepEqual(boardChange(before, after), { moved: [{ id: 'hill', label: 'Book the hill', to: 'Done' }], added: [], removed: [] })
  assert.equal(moveLine('Claude', boardChange(before, after)), "Claude moved 'Book the hill' to Done")
  const four = ['hill', 'bank', 'bus', 'food'].map((id) => ({ moved: [{ id, label: id, to: 'Done' }], added: [], removed: [] }))
  assert.equal(moveLine('Claude', four), 'Claude moved 4 cards')
  assert.equal(moveLine('Claude', { moved: [], added: [{ id: 'x', label: 'Pack', to: 'Doing' }], removed: [] }), "Claude added 'Pack' to Doing")
  assert.equal(moveLine('Claude', { moved: [], added: [], removed: [{ id: 'x', label: 'Old idea' }] }), "Claude removed 'Old idea'")
  assert.equal(moveLine('Claude', [four[0], { moved: [], added: [], removed: [{ id: 'z', label: 'Old' }] }]), 'Claude changed 2 cards')
  // A card moved twice in a row is one card: where it went last.
  assert.equal(moveLine('Claude', [{ moved: [{ id: 'hill', label: 'Book the hill', to: 'Doing' }] }, { moved: [{ id: 'hill', label: 'Book the hill', to: 'Done' }] }]), "Claude moved 'Book the hill' to Done")

  const at = 50_000, change = four[0], agent = { name: 'Claude', agentId: 'a1' }
  const receipts = [
    { _id: 'r0', agent, change, createdAt: at - 10_000 }, // before the slate was opened: not told
    { _id: 'r1', agent, change: four[1], createdAt: at + 100 },
    { _id: 'r2', agent, change: four[2], createdAt: at + 100 + TOGETHER_MS - 1 },
    { _id: 'r3', agent: { name: 'Gemini', agentId: 'a2' }, change, createdAt: at + 5000 },
    { _id: 'r4', agent, change: four[3], createdAt: at + 20_000 },
    { _id: 'u4', agent, undoes: 'r4', change: { moved: [], added: [], removed: [] }, createdAt: at + 21_000 }, // taken back
  ]
  const lines = movesToTell(receipts, at)
  assert.deepEqual(lines.map((line) => line.text), ['Claude moved 2 cards', "Gemini moved 'hill' to Done"])
  assert.deepEqual(lines[0].receiptIds, ['r2', 'r1'], 'Undo takes the newest back first')
  // The day's activity keeps them all, the taken-back one marked.
  assert.deepEqual(boardActivity(receipts, { agentId: 'a1' }).map((line) => [line.id, line.undone]), [['r4', true], ['r2', false], ['r1', false], ['r0', false]])
})

test("the agent's receipt keeps who moved the card and what changed, and a person's Undo takes back that very receipt", async () => {
  const w = world()
  const moved = await w.move('hill', 'done')
  assert.equal(moved.status, 201)
  const receiptId = moved.body.receiptId
  const receipt = await w.runs.findOne({ _id: receiptId })
  assert.deepEqual(receipt.agent, { name: 'Claude', plain: 'Claude', agentId: 'agent-1' })
  assert.deepEqual(receipt.change.moved, [{ id: 'hill', label: 'Book the hill', to: 'Done' }])
  assert.equal(w.cards().hill, 'done')
  const done = await w.undo(receiptId)
  assert.deepEqual(done, { revision: 5, undone: receiptId })
  assert.equal(w.cards().hill, 'todo', 'the card is back where it was')
  assert.equal(w.slate().creative.revision, 5)
  // Taken back once: a second Undo says so, and the agent's own undo of it finds the board changed.
  await assert.rejects(w.undo(receiptId), { code: 'already_undone', message: 'That change was taken back already.' })
  await assert.rejects(w.agentUndo(receiptId), { code: 'slate_changed' })
})

test("Undo never takes away what a person did since: it says so plainly, and the person's change stays", async () => {
  const w = world()
  const moved = await w.move('hill', 'done')
  w.byHand('bank', 'doing')
  await assert.rejects(w.undo(moved.body.receiptId), {
    code: 'changed_since',
    message: 'The board changed after this, so Undo here would take that change away too. Move the card back yourself.',
  })
  assert.deepEqual([w.cards().hill, w.cards().bank], ['done', 'doing'], 'nothing changed')
})

test('the agent taking its own change back counts as taken back; an undo is nothing to undo itself; another slate\'s receipt is not here', async () => {
  const w = world()
  const moved = await w.move('hill', 'done')
  const back = await w.agentUndo(moved.body.receiptId)
  assert.equal(back.status, 201)
  const undoReceipt = await w.runs.findOne({ _id: back.body.receiptId })
  assert.equal(undoReceipt.undoes, moved.body.receiptId)
  await assert.rejects(w.undo(moved.body.receiptId), { code: 'already_undone' })
  await assert.rejects(w.undo(back.body.receiptId), { code: 'not_found' })
  await assert.rejects(w.undo('workshop-' + 'f'.repeat(64)), { code: 'not_found', message: 'That change is no longer here to undo.' })
  await assert.rejects(w.undo('not a receipt'), { code: 'not_found' })
  // Told of as nothing to tell: the change and its undo leave no line.
  const all = [await w.runs.findOne({ _id: moved.body.receiptId }), undoReceipt]
  assert.deepEqual(movesToTell(all, 0), [])
})

test('the page is sent the receipt\'s public part only, and only someone who may edit gets it or Undo', () => {
  assert.deepEqual(Object.keys(AGENT_MOVE_FIELDS).sort(), ['_id', 'agent', 'boardId', 'change', 'createdAt', 'slateShareId', 'undoes'])
  const server = read('server/methods/agent-board-moves.js')
  // and it ends once its person may not edit the slate any more (publications-end.test.mjs names the watch)
  assert.match(server, /Meteor\.publish\('agentBoardMoves'[\s\S]*?await keepSlateReadable\(this, slate, \{ inPage: true, may: canEditSlate \}\)[\s\S]*?observeChangesAsync/)
  assert.match(server, /'agentBoardMoves\.undo'[\s\S]*?if \(!access\?\.canEdit\) throw/)
  assert.match(read('server/main.js'), /import '\.\/methods\/agent-board-moves'/)
  // the agent's name comes from who it is on the slate (presence), passed with the save
  assert.match(read('server/actions/slate-operations.mjs'), /deps\.presence\.identify\(principal, slate\)[\s\S]*?\.\.\.\(agent && \{ agent \}\)/)
})

test('the line is a later part of the canvas (the presence chunk), for editors, at the one bottom place, read out', () => {
  const canvas = read('imports/ui/pages/Canvas.jsx')
  assert.match(canvas, /!viewOnly && !commentOnly && <LaterPart load=\{loadPresence\} part="AgentBoardMoves"/)
  assert.match(canvas, /const loadPresence = loadOnce\(\(\) => slicedImport\(module, '\.\.\/components\/presence\/CanvasPresence'/)
  assert.doesNotMatch(canvas, /import AgentBoardMoves|from '\.\.\/components\/presence\/AgentBoardMoves'/, 'never in the first load')
  assert.match(read('imports/ui/components/presence/CanvasPresence.jsx'), /export \{ default as AgentBoardMoves \} from '\.\/AgentBoardMoves'/)
  const part = read('imports/ui/components/presence/AgentBoardMoves.jsx')
  assert.match(part, /useBottomTurn\('agentMove', up\)/)
  assert.match(part, /role=\{shown\.alert \? 'alert' : 'status'\}/)
  assert.match(part, /aria-live=/)
  assert.doesNotMatch(part, /<(Slide|Grow|Fade|Collapse)\b|transition:|animation:/, 'nothing moves, so reduced motion has nothing to calm')
  // one bottom popup at a time: it waits behind what the person just did, and comes before the quieter ones
  assert.ok(BOTTOM_POPUPS.includes('agentMove'))
  assert.equal(mayShow('agentMove', ['sizes']), false)
  assert.equal(mayShow('agentMove', ['cookie', 'madeWith']), true)
})

test('someone who may only view (or comment) is sent nothing at all; an editor is sent the day\'s receipts of that slate', () => {
  const slateBase = { _id: 'slate-1', shareId: 'trip' }
  assert.equal(agentMovesSelector({ slateBase, accessLevel: 'read', canEdit: false }), null, 'a viewer')
  assert.equal(agentMovesSelector({ slateBase, accessLevel: 'comment', canEdit: false }), null, 'a commenter')
  assert.equal(agentMovesSelector(null), null, 'someone who cannot open it')
  // the control: an editor
  const editor = agentMovesSelector({ slateBase, accessLevel: 'edit', canEdit: true }, 100_000_000)
  assert.equal(editor.slateShareId, 'trip')
  assert.deepEqual(editor.createdAt, { $gt: 100_000_000 - 24 * 60 * 60 * 1000 })
  assert.match(read('server/methods/agent-board-moves.js'), /const selector = agentMovesSelector\(access\)\n  if \(!selector\) return this\.ready\(\)/)
})

test("a class's student reads neither another person's name nor whose agent it is; in the team the name is as everyone sees it", async () => {
  const w = world()
  const moved = await w.move('hill', 'done', { agent: { name: "Ada's agent · Claude", plain: 'Claude', agentId: 'agent-1' } })
  const { _id, ...stored } = await w.runs.findOne({ _id: moved.body.receiptId })
  const sent = Object.fromEntries(Object.keys(AGENT_MOVE_FIELDS).filter((field) => field in stored).map((field) => [field, stored[field]]))
  // outside the slate's team (a class's students among them)
  const student = agentMoveShown(sent, { team: false })
  assert.deepEqual(student.agent, { name: 'Claude', agentId: 'agent-1' })
  assert.doesNotMatch(JSON.stringify(student), /Ada/)
  assert.equal(moveLine(student.agent.name, student.change), "Claude moved 'Book the hill' to Done")
  assert.deepEqual(agentMoveShown({ ...sent, agent: { name: "Ada's agent", plain: null, agentId: 'a' } }, { team: false }).agent.name, 'An agent')
  // the control: a teammate (an editor in the team)
  assert.deepEqual(agentMoveShown(sent, { team: true }).agent, { name: "Ada's agent · Claude", agentId: 'agent-1' })
  // the person's own Undo record names nobody
  await w.undo(moved.body.receiptId)
  const record = await w.runs.findOne({ undoes: moved.body.receiptId })
  assert.equal(record.agent, undefined)
  assert.deepEqual(Object.keys(AGENT_MOVE_FIELDS).filter((field) => field in record).sort(), ['_id', 'change', 'createdAt', 'slateShareId', 'undoes'])
})
