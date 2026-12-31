// A person takes back their own move of a card, whatever else has changed on the board since (2026-12-27: To do > Won't do,
// then another card renamed: the move could never be undone, "Cards move one column at a time"). Played through the
// methods the canvas calls, as Meteor runs them.
//   node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/board-undo-rules.test.mjs
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
await import('../web/app/server/methods/creative-slates.js')
await import('slateboxjs/workshops/rules')
const { validateWorkshop } = await import('slateboxjs/workshops/model')
const { rebaseBoardStep } = await import('../web/app/imports/api/common/board-undo.mjs')
const { createWorkshopOperations, createPersonWorkshopUndo } = await import('../web/app/server/workshop-operation-api.mjs')
const { createSlateSaveCore } = await import('../web/app/server/slate-save-core.mjs')
const { memoryCollection } = await import('./exec-test-world.mjs')
const { db } = meteor

const set = { by: 'Tim', at: '2026-11-21T10:00:00.000Z', via: 'chat' }
const rule = (id, body) => ({ id, on: true, severity: 'refuse', set, ...body })
const team = () => validateWorkshop({
  version: 1, title: 'Sprint',
  lanes: [{ id: 'todo', label: 'To do' }, { id: 'doing', label: 'Doing' }, { id: 'review', label: 'Review' }, { id: 'done', label: 'Done' }, { id: 'wont', label: 'Won’t do' }],
  cards: [{ id: 'billing', label: 'Billing', laneId: 'todo' }, { id: 'audit', label: 'Audit log', laneId: 'todo' }, { id: 'login', label: 'Login', laneId: 'todo' }],
  behaviour: { version: 1, rev: 1, rules: [rule('rule-1', { kind: 'path', from: 'any', noSkip: true }), rule('rule-2', { kind: 'bin', lane: 'wont' }), rule('rule-3', { kind: 'capacity', where: 'todo', max: 3 })] },
})

beforeEach(async () => {
  meteor.resetDb()
  await db.users.insertMany(['owner', 'mate'].map((id) => ({ _id: id, emails: [{ address: `${id}@example.com`, verified: true }], profile: { name: id } })))
  await db.slates.insertOne({ _id: 'team1', shareId: 'team1', userId: 'owner', orgId: null, lastSaved: 1, options: { name: 'Sprint', isPrivate: true }, nodes: [],
    creative: { revision: 0, model: { version: 1, kind: 'workshop', workshop: team() } } })
  await db.slateAccess.insertOne({ _id: 'private_mate_team1', slateId: 'team1', type: 'private', userId: 'mate', owningUserId: 'owner', slateAccessPermissionId: 'EDIT', accessKey: 'k-mate' })
})
const creative = async () => (await db.slates.findOne({ _id: 'team1' })).creative
const board = async () => (await creative()).model.workshop
const laneOf = async (id) => (await board()).cards.find((card) => card.id === id)?.laneId
/** A change made on the canvas: a step of that person's, as their page keeps it. */
async function play(userId, change) {
  const { previous, model } = await meteor.call('creativeSlates.play', { userId }, 'team1', [change])
  return { userId, before: previous.workshop, after: model.workshop }
}
const move = (userId, cardId, laneId, more = {}) => play(userId, { cardId, laneId, ...more })
const rename = (userId, cardId, label) => play(userId, { rename: { cardId, label } })
/** The step taken back (or made again), as the page does it: on the board as it stands (useWorkshopOnCanvas.js replay). */
async function replay({ userId, before, after }, { redo = false, how = { undo: true } } = {}) {
  const { model, revision } = await creative()
  const { board: next, changed, conflicts } = rebaseBoardStep({ from: redo ? before : after, to: redo ? after : before, current: model.workshop })
  if (!changed) return { conflicts }
  await meteor.call('creativeSlates.save', { userId }, 'team1', revision, { kind: 'workshop', version: 1, workshop: validateWorkshop(next) }, null, how)
  return { saved: true }
}
const refused = (words) => (error) => error?.error === 'refused' && words.test(error.reason)

test('a move over more than one column is taken back after another card was renamed, and made again', async () => {
  const step = await move('owner', 'billing', 'wont')
  await rename('owner', 'audit', 'Audit trail')
  assert.deepEqual(await replay(step), { saved: true })
  assert.equal(await laneOf('billing'), 'todo')
  assert.equal((await board()).cards.find((card) => card.id === 'audit').label, 'Audit trail', 'the other change stays')
  assert.equal((await board()).cards.find((card) => card.id === 'billing').override, undefined, 'it is no move made anyway')
  // redo, with one more change in between again
  await rename('owner', 'login', 'Sign in')
  await replay(step, { redo: true })
  assert.equal(await laneOf('billing'), 'wont')
  await rename('mate', 'login', 'Log in')
  await replay(step)
  assert.equal(await laneOf('billing'), 'todo')
})

test('several moves of one card are taken back one by one, each past the rules', async () => {
  const first = await move('owner', 'billing', 'wont')
  const second = await move('owner', 'billing', 'done')
  const third = await move('owner', 'billing', 'wont')
  await rename('owner', 'audit', 'Audit trail')
  for (const [step, lane] of [[third, 'done'], [second, 'wont'], [first, 'todo']]) {
    await replay(step)
    assert.equal(await laneOf('billing'), lane)
  }
})

test('no other forward rule stops it: the column it came from is full by now', async () => {
  const step = await move('owner', 'billing', 'doing')
  await play('mate', { edits: [{ kind: 'set_rule', rule: 'rule-3', max: 2 }] })
  await replay(step)
  assert.equal(await laneOf('billing'), 'todo')
})

test('somebody else moved the card since: it stays with them, also when a page says it is an undo', async () => {
  const step = await move('owner', 'billing', 'wont')
  await move('mate', 'billing', 'done')
  assert.deepEqual(await replay(step), { conflicts: 1 })
  // a page that sends it all the same, and one that calls a plain move an undo: the rules are asked
  const at = async (laneId) => ({ kind: 'workshop', version: 1, workshop: { ...(await board()), cards: (await board()).cards.map((card) => (card.id === 'billing' ? { ...card, laneId } : card)) } })
  const save = async (userId, laneId, how) => meteor.call('creativeSlates.save', { userId }, 'team1', (await creative()).revision, await at(laneId), null, how)
  await assert.rejects(save('owner', 'todo', { undo: true }), refused(/one column at a time/))
  await assert.rejects(save('mate', 'todo', { undo: true }), refused(/one column at a time/))
  assert.equal(await laneOf('billing'), 'done')
  // mate's own undo is mate's
  await rename('owner', 'audit', 'Audit trail')
  await save('mate', 'wont', { undo: true })
  assert.equal(await laneOf('billing'), 'wont')
})

test('only an undo goes past the rules: the same board as an ordinary save, or by hand, is refused', async () => {
  const step = await move('owner', 'billing', 'wont')
  await rename('owner', 'audit', 'Audit trail')
  for (const how of [null, {}, { undo: 'yes' }]) await assert.rejects(replay(step, { how }), refused(/one column at a time/))
  await assert.rejects(move('owner', 'billing', 'todo'), refused(/one column at a time/))
  // the card is gone: nothing is put back for it, and nothing else is changed
  await meteor.call('creativeSlates.save', { userId: 'owner' }, 'team1', (await creative()).revision, { kind: 'workshop', version: 1, workshop: { ...(await board()), behaviour: { ...(await board()).behaviour, rev: 2, rules: [] } } })
  await meteor.call('creativeSlates.save', { userId: 'mate' }, 'team1', (await creative()).revision, { kind: 'workshop', version: 1, workshop: { ...(await board()), cards: (await board()).cards.filter((card) => card.id !== 'billing') } })
  assert.deepEqual(await replay(step), { conflicts: 1 })
})

test('one step at a time, for a day, and never by the page’s word where the card was two moves ago', async () => {
  await move('owner', 'billing', 'doing')
  const last = await move('owner', 'billing', 'wont')
  await rename('owner', 'audit', 'Audit trail')
  const save = async (laneId) => meteor.call('creativeSlates.save', { userId: 'owner' }, 'team1', (await creative()).revision,
    { kind: 'workshop', version: 1, workshop: { ...(await board()), cards: (await board()).cards.map((card) => (card.id === 'billing' ? { ...card, laneId } : card)) } }, null, { undo: true })
  await assert.rejects(save('todo'), refused(/one column at a time/), 'two moves back in one')
  await assert.rejects(save('review'), refused(/one column at a time/), 'where it never was')
  const { moves } = (await creative()).undo
  assert.equal(moves.length, 1, 'one entry for one card')
  const aged = structuredClone(moves)
  for (const one of aged) for (const step of [...one.was, ...one.next]) step.on -= 25 * 60 * 60 * 1000
  await db.slates.updateOne({ _id: 'team1' }, { $set: { 'creative.undo.moves': aged } })
  await assert.rejects(replay(last), refused(/one column at a time/), 'a day later')
  await db.slates.updateOne({ _id: 'team1' }, { $set: { 'creative.undo.moves': moves } })
  await replay(last)
  assert.equal(await laneOf('billing'), 'doing')
})

test('a column full by its own limit takes the card back too, as one moved anyway', async () => {
  const { putBackAnyway } = await import('../web/app/imports/api/common/board-undo.mjs')
  const step = await move('owner', 'billing', 'wont')
  const { model, revision } = await creative()
  const now = { ...model.workshop, lanes: model.workshop.lanes.map((lane) => (lane.id === 'todo' ? { ...lane, capacity: 2 } : lane)),
    behaviour: { ...model.workshop.behaviour, rules: model.workshop.behaviour.rules.filter((one) => one.kind !== 'capacity') } }
  await db.slates.updateOne({ _id: 'team1' }, { $set: { 'creative.model.workshop': now } })
  const { board: next } = rebaseBoardStep({ from: step.after, to: step.before, current: now })
  assert.throws(() => validateWorkshop(next), /To do/)
  await meteor.call('creativeSlates.save', { userId: 'owner' }, 'team1', revision, { kind: 'workshop', version: 1, workshop: validateWorkshop(putBackAnyway(next, now)) }, null, { undo: true })
  assert.equal(await laneOf('billing'), 'todo')
  assert.equal((await board()).cards.find((card) => card.id === 'billing').override.by, 'owner')
})

test('what no undo goes past: a locked task, a poll or a check, a column a card’s issue may not be in', async () => {
  const { cardsPutBack, movesAfter } = await import('../web/app/server/methods/board-moves.mjs')
  const at = (laneId, more = {}, rules = null) => validateWorkshop({ ...team(), cards: team().cards.map((card) => (card.id === 'billing' ? { ...card, laneId, ...more } : card)), ...(rules && { behaviour: { version: 1, rev: 1, rules } }) })
  const kept = movesAfter(null, at('todo'), at('wont'), 'owner')
  assert.deepEqual([...cardsPutBack(kept, at('wont'), at('todo'), 'owner')], ['billing'])
  const bound = { allowedLaneIds: ['todo', 'doing', 'wont'] }
  const { replaceWorkshop: replaced } = await import('../web/app/server/methods/workshop-replace.mjs')
  const undone = (issue) => { const stored = at('wont', issue); return replaced(stored, { ...stored, cards: stored.cards.map((card) => (card.id === 'billing' ? { ...card, laneId: 'todo' } : card)) }, { revision: 3, userId: 'owner', actor: { by: 'Tim' }, undoing: true, undo: { moves: kept } }) }
  assert.equal(undone(bound).workshop?.cards.find((card) => card.id === 'billing').laneId, 'todo', 'a card bound to an issue goes back too')
  assert.ok(undone({ allowedLaneIds: ['doing', 'wont'] }).refused, 'never to a column its issue may not be in')
  const poll = [...team().behaviour.rules, { ...rule('rule-9', { kind: 'tally', show: 'always' }), severity: 'warn' }]
  assert.equal(cardsPutBack(kept, at('wont', {}, poll), at('todo', {}, poll), 'owner').size, 0)
  // a plan: the task is locked since
  const { launchPlanSample } = await import('slateboxjs/workshops/rules')
  const { applyWorkshopEdits } = await import('slateboxjs/workshops/model')
  const { replaceWorkshop } = await import('../web/app/server/methods/workshop-replace.mjs')
  const plan = validateWorkshop(launchPlanSample('2026-11-21')), actor = { actor: { by: 'Tim', via: 'chat' } }
  const later = applyWorkshopEdits(plan, [{ kind: 'set_task', card: { id: 'design' }, lag: 1 }], actor).workshop
  assert.ok(later)
  const moves = movesAfter(null, plan, later, 'owner')
  const locked = applyWorkshopEdits(later, [{ kind: 'add_rule', rule: { kind: 'locked', cards: ['design'] } }], actor).workshop
  const back = (stored) => replaceWorkshop(stored, { ...stored, cards: plan.cards }, { revision: 3, userId: 'owner', actor: { by: 'Tim' }, undoing: true, undo: { moves } })
  assert.ok(back(later).workshop)
  assert.match(back(locked).refused.reason, /locked/)
})

test('the column it came from is gone: refused, and said', async () => {
  const { laneGone, bringsBack } = await import('../web/app/imports/api/common/board-undo.mjs')
  const step = await move('owner', 'billing', 'wont'), now = await board()
  const current = { ...now, lanes: now.lanes.filter((lane) => lane.id !== 'todo'), cards: now.cards.filter((card) => card.laneId !== 'todo') }
  const { board: next } = rebaseBoardStep({ from: step.after, to: step.before, current })
  assert.equal(laneGone(next), true)
  assert.equal(laneGone(now), false)
  assert.throws(() => validateWorkshop(next))
  // a card that is not on the board now does not "stay where it is": it is said another way
  assert.equal(bringsBack(now, now), false)
  assert.equal(bringsBack({ ...now, cards: [...now.cards, { id: 'gone', label: 'Gone', laneId: 'todo' }] }, now), true)
})

test('who may no longer edit takes nothing back', async () => {
  const step = await move('mate', 'billing', 'wont')
  await rename('owner', 'audit', 'Audit trail')
  await db.slateAccess.deleteOne({ _id: 'private_mate_team1' })
  await assert.rejects(replay(step), (error) => error?.error === 'unavailable')
  assert.equal(await laneOf('billing'), 'wont')
})

test('who moved what stays on the server: pages get the board without it, a copy starts without it', async () => {
  const { boardRecords } = await import('../web/app/imports/api/common/slate-boards.mjs')
  await move('mate', 'billing', 'wont')
  const slateBase = await db.slates.findOne({ _id: 'team1' })
  assert.deepEqual(slateBase.creative.undo.moves.map(({ id, by }) => [id, by]), [['billing', 'mate']])
  const [, [, record]] = boardRecords({ slateBase, canEdit: true, canJoin: true }, 'team1')
  assert.equal(record.undo.moves, undefined)
  assert.ok(record.undo.workshop)
})

test('an agent and a person take back an agent’s move past a rule', async () => {
  const slates = memoryCollection(), runs = memoryCollection()
  slates.docs.set('team1', await db.slates.findOne({ _id: 'team1' }))
  let clock = 1_000_000, n = 0
  const stores = { slates, runs, withTransaction: (action) => action({}), now: () => (clock += 1000), saveCore: createSlateSaveCore({ slates, events: { insertOne: async () => {} } }) }
  const slate = () => structuredClone(slates.docs.get('team1'))
  const run = async (operation) => (await createWorkshopOperations(stores)({ slate: slate(), token: { _id: 't1', userId: 'owner', name: 'Claude' }, key: `k${++n}`, agent: { name: 'Claude', plain: 'Claude', agentId: 'a1' },
    plan: { message: 'A change', operations: [{ ...operation, expectedRevision: slate().creative.revision }] } })).body
  const lane = () => slate().creative.model.workshop.cards.find((card) => card.id === 'billing').laneId
  const moved = await run({ kind: 'move_workshop_card', cardId: 'billing', laneId: 'wont' })
  await run({ kind: 'undo_workshop_edit', receiptId: moved.receiptId })
  assert.equal(lane(), 'todo')
  const again = await run({ kind: 'move_workshop_card', cardId: 'billing', laneId: 'wont' })
  await createPersonWorkshopUndo(stores)({ slate: slate(), userId: 'mate', receiptId: again.receiptId })
  assert.equal(lane(), 'todo')
})
