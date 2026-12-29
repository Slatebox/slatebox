// Linear cards, a person's click (enterprise/server/synced-cards/own-save.mjs): the save their click makes runs
// through the real registry, the real slates.applyOperations handler and the real save core, on a note and on a board.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/synced-cards-person.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { OWN_SAVE, ownSaveAction } from '../enterprise/server/synced-cards/own-save.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { makeExecWorld } from './exec-test-world.mjs'
import { slateWriteEntries } from '../web/app/server/audit/slate-entries.mjs'
import { applyWorkshopEdits } from 'slateboxjs/workshops/model'
import { sessionAuthorization } from '../web/app/server/exec/conversation.mjs'

test('a person\'s click saves as their own edit (slates.applyOperations refuses a person: it is an agent\'s action); no surface has that save', async (t) => {
  const w = makeExecWorld()
  t.after(() => w.close())
  const shareId = 'demo'
  const slate = structuredClone(w.slate(shareId))
  const person = { kind: 'person', userId: slate.userId, tokenId: null, tokenName: null, scopes: ['slates:read', 'slates:write'] }
  const plan = { message: 'Linked to Linear', operations: [{ kind: 'update_nodes', target: { ids: [slate.nodes[0].options.id] }, changes: { link: 'https://linear.app/acme/issue/WEB-1' } }] }
  await assert.rejects(w.registry.run(person, 'slates.applyOperations', { shareId, plan, expectedRevision: slate.revision ?? 0, mode: 'save' }), (e) => e.status === 403)
  const own = createAppRegistry({ deps: { ...w.deps, authorizeTokenForSlate: async () => ({ slate: structuredClone(w.slate(shareId)), authorized: true, access: { canEdit: true } }) }, idempotency: w.idempotency, extraActions: [ownSaveAction(w.registry.get('slates.applyOperations'))] })
  const { body } = await own.run(person, OWN_SAVE, { shareId, plan, expectedRevision: slate.revision ?? 0, mode: 'save' }, { idempotencyKey: 'k1' })
  assert.equal(body.outcome, undefined, 'saved, not offered as a suggestion')
  assert.match(JSON.stringify(w.slate(shareId).nodes[0].options.link), /WEB-1/)
  const { http, ddp } = own.get(OWN_SAVE).mounts
  assert.deepEqual([http, ddp, own.get(OWN_SAVE).tool], [null, false, null])
})

test('and a board\'s card the same way: the edits Linear cards makes, under a key of their own', async (t) => {
  const w = makeExecWorld()
  t.after(() => w.close())
  const slate = () => w.slate('workshop')
  const person = { kind: 'person', userId: 'owner', tokenId: null, tokenName: null, scopes: ['slates:read', 'slates:write'] }
  const own = createAppRegistry({ deps: { ...w.deps, authorizeTokenForSlate: async () => ({ slate: structuredClone(slate()), authorized: true, access: { canEdit: true } }) }, idempotency: w.idempotency, extraActions: [ownSaveAction(w.registry.get('slates.applyOperations'))] })
  const save = (edits, key) => own.run(person, OWN_SAVE, { shareId: 'workshop', plan: { message: 'Keep this board and Linear in step', operations: [{ kind: 'workshop_edits', boardId: 'main', edits, expectedRevision: slate().creative.revision }] }, mode: 'save' }, { idempotencyKey: key })
  const lane = slate().creative.model.workshop.lanes[0]
  await save([{ kind: 'rename_lane', lane: { id: lane.id }, label: 'Doing' }], 'k1')
  assert.equal(slate().creative.model.workshop.lanes[0].label, 'Doing')
  await save([{ kind: 'add_card', lane: { id: lane.id }, label: 'ENG-7 Fix refunds' }], 'k2')
  assert.ok(slate().creative.model.workshop.cards.some((c) => c.label === 'ENG-7 Fix refunds'))
})

test('who may only look at the slate is still refused, a person and an agent alike, and nothing on it changes', async (t) => {
  const w = makeExecWorld()
  t.after(() => w.close())
  const slate = () => w.slate('workshop')
  // the rights as the server reads them for this save (synced-cards/meteor.js)
  const opened = (accessLevel, canEdit) => ({ slateBase: structuredClone(slate()), accessLevel, canEdit })
  const before = JSON.stringify(slate())
  for (const [kind, role] of [['person', 'viewer'], ['person', null], ['agent', 'viewer']]) {
    const own = createAppRegistry({ deps: { ...w.deps, authorizeTokenForSlate: async (token, shareId, write = false) => sessionAuthorization(opened(role, false), token.userId, write) }, idempotency: w.idempotency, extraActions: [ownSaveAction(w.registry.get('slates.applyOperations'))] })
    const caller = { kind, userId: 'somebody', tokenId: kind === 'agent' ? 'connector:linear' : null, tokenName: null, scopes: ['slates:read', 'slates:write'], ...(kind === 'agent' && { agent: { name: 'Linear sync', onBehalfOf: 'somebody', colorIndex: 0 } }) }
    const plan = { message: 'Keep cards in step with Linear', operations: [{ kind: 'workshop_edits', boardId: 'main', edits: [{ kind: 'rename_lane', lane: { id: slate().creative.model.workshop.lanes[0].id }, label: 'Taken' }], expectedRevision: slate().creative.revision }] }
    await assert.rejects(own.run(caller, OWN_SAVE, { shareId: 'workshop', plan, mode: 'save' }, { idempotencyKey: `no-${kind}-${role}` }), { status: role ? 403 : 404 }) // (who can't open it isn't told that it is there)
  }
  assert.equal(JSON.stringify(slate()), before)
})

// Who a board's change is recorded for: the row the sign-off's list is made from, and the activity log's entry
const recorded = (w) => ({
  row: [...w.slateEvents.docs.values()].at(-1).actor,
  entry: slateWriteEntries(w.slateWrites.at(-1)).at(-1)[0].actor,
})

test('a person\'s own click on a board is recorded as theirs; what a press only brings in, and an agent\'s call, stay an agent\'s, for them', async (t) => {
  const w = makeExecWorld()
  t.after(() => w.close())
  const slate = () => w.slate('workshop')
  const own = createAppRegistry({ deps: { ...w.deps, authorizeTokenForSlate: async () => ({ slate: structuredClone(slate()), authorized: true, access: { canEdit: true } }) }, idempotency: w.idempotency, extraActions: [ownSaveAction(w.registry.get('slates.applyOperations'))] })
  let n = 0
  const save = (principal, edits) => own.run(principal, OWN_SAVE, { shareId: 'workshop', plan: { message: 'Keep cards in step with Linear', operations: [{ kind: 'workshop_edits', boardId: 'main', edits, expectedRevision: slate().creative.revision }] }, mode: 'save' }, { idempotencyKey: `who-${n += 1}` })
  const add = (label) => [{ kind: 'add_card', lane: { id: slate().creative.model.workshop.lanes[0].id }, label }]
  const person = { kind: 'person', userId: 'owner', tokenId: null, tokenName: null, scopes: ['slates:read', 'slates:write'] }
  // Add a Linear issue, Make issue
  await save({ ...person, ownWork: { name: 'Ada' } }, add('ENG-7 Fix refunds'))
  assert.deepEqual(recorded(w), { row: { kind: 'person', userId: 'owner' }, entry: { kind: 'person', userId: 'owner' } })
  // Sync now: the same person's press, other people's changes
  await save(person, add('ENG-8 Audit log'))
  assert.deepEqual(recorded(w), { row: { kind: 'agent', userId: 'owner' }, entry: { kind: 'agent', userId: 'owner' } })
  // the sync with nobody there, and a call that says it is a person's own work but is an agent's
  const sync = { kind: 'agent', builtin: 'recipe', userId: 'owner', tokenId: 'cards:linear', scopes: ['slates:read', 'slates:write'], agent: { name: 'Linear sync', onBehalfOf: 'owner', colorIndex: 0 } }
  for (const principal of [sync, { ...sync, ownWork: { name: 'Ada' } }]) {
    await save(principal, add(`ENG-${n} Pager`))
    assert.deepEqual(recorded(w), { row: { kind: 'agent', userId: 'owner', tokenId: 'cards:linear' }, entry: { kind: 'agent', userId: 'owner', tokenId: 'cards:linear' } })
  }
})

test('a card a person\'s click takes past a board\'s rule names them as a board does; an agent\'s says an agent', async (t) => {
  const taken = async (principal) => {
    const w = makeExecWorld()
    t.after(() => w.close())
    const slate = () => w.slate('workshop')
    const own = createAppRegistry({ deps: { ...w.deps, authorizeTokenForSlate: async () => ({ slate: structuredClone(slate()), authorized: true, access: { canEdit: true } }) }, idempotency: w.idempotency, extraActions: [ownSaveAction(w.registry.get('slates.applyOperations'))] })
    const board = () => slate().creative.model.workshop
    // a full second column: one more card there is a move past its rule
    const [from, to] = board().lanes
    const full = applyWorkshopEdits(board(), [{ kind: 'add_card', lane: { id: from.id }, label: 'ENG-7' }, { kind: 'add_card', lane: { id: to.id }, label: 'Here first' }, { kind: 'set_lane_capacity', lane: { id: to.id }, capacity: board().cards.filter((c) => c.laneId === to.id).length + 1 }], {})
    assert.ok(!full.refused, full.refused?.reason)
    slate().creative.model.workshop = full.workshop
    const { id } = full.workshop.cards.find((c) => c.label === 'ENG-7')
    await own.run(principal, OWN_SAVE, { shareId: 'workshop', plan: { message: 'Keep cards in step with Linear', operations: [{ kind: 'workshop_edits', boardId: 'main', edits: [{ kind: 'move_card', card: { id }, lane: { id: to.id }, override: true }], expectedRevision: slate().creative.revision }] }, mode: 'save' }, { idempotencyKey: 'k' })
    return board().cards.find((c) => c.id === id).override?.by
  }
  const scopes = ['slates:read', 'slates:write']
  assert.equal(await taken({ kind: 'person', userId: 'owner', tokenId: null, tokenName: null, scopes, ownWork: { name: 'Ada' } }), 'Ada')
  assert.equal(await taken({ kind: 'agent', userId: 'owner', tokenId: 'cards:linear', tokenName: null, scopes }), 'an agent')
})
