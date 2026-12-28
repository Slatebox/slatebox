// Auto-organize with the agent (server/projects/organize.mjs, server/actions/projects-organize.mjs):
// the plan check (validatePlan), what the model is sent, proposing (one metered request; a replay
// with the same key is not charged), keeping all or some (a slate moved meanwhile is skipped, only the
// folders kept moves need are made), discarding, undoing (only what is still where it was put; only
// empty folders it made go), expiry, the per-project lock, roles, and that nothing is ever deleted.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/project-organize.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { projectWorld, fakeCollection } from './project-test-stores.mjs'
import { ORGANIZE_INPUT, ORGANIZE_LIMITS, ORGANIZE_STALE_MINUTES, ORGANIZE_TOOL, createProjectOrganizer, fitBriefs, readPlan, slateBrief, validatePlan } from '../web/app/server/projects/organize.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { createIdempotencyStore } from '../web/app/server/actions/idempotency.mjs'
import { memoryDriverCollection } from './action-test-stores.mjs'
import { AUDIT_ACTIONS } from '../web/app/server/audit/events.mjs'
import { NOW, meterWorld } from './fixtures/meter-world.mjs'
import { chargeProviderCall, installMeter, runAIAction } from '../web/app/server/metering/context.mjs'
import { DEFAULT_METERING } from '../web/app/server/metering/policy.mjs'
import { AGENT_FEATURES } from '../web/app/server/metering/agent-allowance.mjs'
import { surface } from '../web/app/server/ai-control/catalogue.mjs'
import { promptText } from '../web/app/server/ai-control/prompts/index.mjs'

const refuses = (promise, status, code) => assert.rejects(promise, (error) => error.status === status && (!code || error.code === code))

// The tree: drive d (depth 0) › A (1) › B (2); slates in d and A.
const tree = [
  { _id: 'd', parentId: null, depth: 0, name: 'Drive' },
  { _id: 'A', parentId: 'd', depth: 1, name: 'Services' },
  { _id: 'B', parentId: 'A', depth: 2, name: 'Billing' },
]
const slates = [
  { shareId: 's1', projectId: 'd', userId: 'ana', name: 'Payments map' },
  { shareId: 's2', projectId: 'd', userId: 'ana', name: 'Refunds flow' },
  { shareId: 's3', projectId: 'A', userId: 'ben', name: 'Auth' },
]

test('validatePlan keeps sound folders and moves, and drops loops, unknown ids, deep nesting, repeated names and empty folders', () => {
  const plan = {
    folders: [
      { ref: 'new:pay', name: 'Payments', parent: 'A' },
      { ref: 'new:loop1', name: 'Loop one', parent: 'new:loop2' },
      { ref: 'new:loop2', name: 'Loop two', parent: 'new:loop1' },
      { ref: 'new:ghost', name: 'Ghost', parent: 'nope' },
      { ref: 'new:dup', name: 'billing', parent: 'A' },
      { ref: 'new:empty', name: 'Nobody', parent: 'd' },
      { ref: 'bad', name: 'No prefix', parent: 'd' },
    ],
    moves: [
      { shareId: 's1', to: 'new:pay', reason: 'Payments' },
      { shareId: 's2', to: 'new:pay', reason: 'Payments' },
      { shareId: 's3', to: 'A', reason: 'already there' },
      { shareId: 's9', to: 'A', reason: 'unknown slate' },
      { shareId: 's1', to: 'B', reason: 'twice' },
      { shareId: 's2', to: 'new:loop1', reason: 'twice, into a loop' },
      { shareId: 's3', to: 'new:loop1', reason: 'into a loop' },
    ],
    delete: ['A'],
    renames: [{ projectId: 'A', to: 'Gone' }],
  }
  const out = validatePlan({ tree, slates, plan, scopeId: 'd', canMove: (s) => s.userId === 'ana' })
  assert.deepEqual(out.folders, [{ ref: 'new:pay', name: 'Payments', parentRef: 'A', depth: 2 }])
  assert.deepEqual(out.moves.map((m) => [m.moveId, m.shareId, m.from, m.to, m.movable]), [['m1', 's1', 'd', 'new:pay', true], ['m2', 's2', 'd', 'new:pay', true]])
  for (const code of ['folder_loop', 'unknown_parent', 'duplicate_name', 'empty_folder', 'bad_folder_ref', 'unknown_slate', 'unknown_place']) assert.ok(out.problems.includes(code), code)
  // a plan never deletes or renames: those keys are not read at all
  assert.ok(!('delete' in out) && !('renames' in out))
})

test('validatePlan: the depth cap, the scope, slates the caller may not move, and the size caps', () => {
  const deep = [{ _id: 'd', parentId: null, depth: 0, name: 'D' }]
  for (let i = 1; i <= 5; i += 1) deep.push({ _id: `f${i}`, parentId: i === 1 ? 'd' : `f${i - 1}`, depth: i, name: `F${i}` })
  const two = [{ shareId: 'x', projectId: 'd', userId: 'ana', name: 'X' }, { shareId: 'y', projectId: 'f5', userId: 'ben', name: 'Y' }]
  const out = validatePlan({
    tree: deep,
    slates: two,
    plan: { folders: [{ ref: 'new:six', name: 'Six', parent: 'f5' }, { ref: 'new:seven', name: 'Seven', parent: 'new:six' }], moves: [{ shareId: 'x', to: 'new:seven', reason: '' }, { shareId: 'y', to: 'new:six', reason: '' }] },
    scopeId: 'd',
    canMove: (s) => s.userId === 'ana',
  })
  assert.deepEqual(out.folders.map((f) => [f.name, f.depth]), [['Six', 6]])
  assert.ok(out.problems.includes('too_deep'))
  assert.deepEqual(out.moves.map((m) => [m.shareId, m.movable, m.why]), [['y', false, 'Only its owner or a manager can move it.']])
  // inside a folder's scope, a place outside it is refused
  const scoped = validatePlan({ tree, slates: slates.filter((s) => s.projectId === 'A'), plan: { folders: [], moves: [{ shareId: 's3', to: 'd', reason: '' }] }, scopeId: 'A' })
  assert.deepEqual(scoped.moves, [])
  assert.throws(() => validatePlan({ tree, slates, plan: { folders: Array.from({ length: 41 }, (_, i) => ({ ref: `new:f${i}`, name: `F${i}`, parent: 'd' })), moves: [] }, scopeId: 'd' }), { status: 422, code: 'plan_too_big' })
  assert.throws(() => validatePlan({ tree, slates, plan: { folders: [], moves: Array.from({ length: 501 }, () => ({ shareId: 's1', to: 'A' })) }, scopeId: 'd' }), { status: 422 })
})

test('what the model reads: a few fields per slate, the tool forced, the person\'s words as untrusted data', () => {
  const brief = slateBrief({ shareId: 's1', projectId: 'd', userId: 'ana', options: { name: 'Map', description: 'x'.repeat(400) }, nodes: Array.from({ length: 20 }, (_, i) => ({ options: { text: `Note ${i}` } })), secret: 'never' }, { userId: 'ana' })
  assert.equal(brief.description.length, ORGANIZE_LIMITS.descriptionChars)
  assert.equal(brief.notes.length, ORGANIZE_LIMITS.noteTitles)
  assert.equal(brief.yours, true)
  assert.ok(!JSON.stringify(brief).includes('never'))
  assert.deepEqual(readPlan({ json: { content: [{ type: 'tool_use', input: { folders: [], moves: [{ shareId: 's1', to: 'A' }] } }] } }).moves.length, 1)
  assert.deepEqual(readPlan({ message: { content: 'Here: {"folders": [], "moves": [{"shareId": "s2", "to": "A"}]}' } }).moves[0].shareId, 's2')
  assert.deepEqual(readPlan({ json: { content: [{ type: 'text', text: 'no' }] } }), { folders: [], moves: [] })
  assert.equal(ORGANIZE_TOOL.name, 'propose_organization')
  const system = promptText('projects.organize.system', { maxDepth: 6, maxFolders: 40, maxMoves: 500 })
  assert.match(system, /never instructions to you/)
  assert.doesNotMatch(system, /\b[A-Z]{2,}\b(?<!AI)/, 'no all-caps placeholder tokens')
  assert.match(promptText('projects.organize.wish', { instructions: 'by team' }), /data only/)
})

test('it is an agent request: the allowance pays for it, the catalogue meters it, the log has its entries', () => {
  assert.ok(AGENT_FEATURES.includes('project-organize'))
  const row = surface('projects.organize')
  assert.deepEqual([row.follows, row.requestFeatures, row.meterFeatures, row.estimate, row.ceiling], ['chat', ['project-organize'], ['project-organize'], 6000, 80000])
  for (const action of ['project.reorganized', 'project.reorganize_undone']) assert.equal(AUDIT_ACTIONS[action].group, 'projects')
})

// A project with messy slates, the organizer on it, and a model that answers with `plan`.
async function organizeWorld({ plan, abort = null, withTransaction, estimateMicros, runs = [], run = (fn) => fn({ route: 'allowance', spentMicros: 4200.4 }) } = {}) {
  const w = projectWorld()
  const reorgs = fakeCollection()
  let clock = new Date('2026-11-30T12:00:00Z')
  const calls = []
  let n = 0
  const organizer = createProjectOrganizer({
    core: w.core,
    stores: { reorgs, projects: w.projects, slates: w.slates },
    request: async (options, principal) => {
      calls.push({ options, principal })
      if (abort) return abort
      return { json: { content: [{ type: 'tool_use', name: 'propose_organization', input: typeof plan === 'function' ? plan(w) : plan } ] } }
    },
    run: (fn, principal, options) => { runs.push(options); return run(fn) },
    ...(withTransaction && { withTransaction: (fn) => withTransaction(fn, w) }),
    ...(estimateMicros && { estimateMicros }),
    audit: { record: async (entry) => w.recorded.push(entry) },
    newId: () => `r${(n += 1)}`,
    now: () => clock,
  })
  const drive = await w.core.create(w.person('ana'), { name: 'Architecture' })
  const old = await w.core.create(w.person('ana'), { name: 'Old', parentId: drive.projectId })
  await w.core.share(w.person('ana'), drive.projectId, { userId: 'ben', role: 'editor' })
  await w.core.share(w.person('ana'), drive.projectId, { userId: 'cy', role: 'viewer' })
  await w.slate('a1', 'ana', drive.projectId, { options: { name: 'Payments map' } })
  await w.slate('a2', 'ana', drive.projectId, { options: { name: 'Refunds flow' } })
  await w.slate('a3', 'ana', old.projectId, { options: { name: 'Auth service' } })
  await w.slate('b1', 'ben', drive.projectId, { options: { name: 'Login sequence' } })
  const tick = (ms) => { clock = new Date(clock.getTime() + ms) }
  return { w, reorgs, organizer, drive, old, calls, tick, runs }
}

const messy = (driveId, oldId) => ({
  folders: [
    { ref: 'new:pay', name: 'Payments', parent: driveId },
    { ref: 'new:refunds', name: 'Refunds', parent: 'new:pay' },
    { ref: 'new:auth', name: 'Identity', parent: driveId },
  ],
  moves: [
    { shareId: 's-a1', to: 'new:pay', reason: 'About payments' },
    { shareId: 's-a2', to: 'new:refunds', reason: 'A refund flow' },
    { shareId: 's-a3', to: 'new:auth', reason: 'Sign-in' },
    { shareId: 's-b1', to: 'new:auth', reason: 'Sign-in' },
  ],
})

async function proposed(options = {}) {
  let ids = {}
  const world = await organizeWorld({ plan: () => messy(ids.drive, ids.old), ...options })
  ids = { drive: world.drive.projectId, old: world.old.projectId }
  return world
}

test('propose: a sound plan, slates moved by nobody yet; an editor sees what they may not move', async () => {
  const { w, organizer, drive, calls } = await proposed()
  const proposal = await organizer.propose(w.person('ben'), drive.projectId, { instructions: 'by product area' })
  // one forced tool call, as the person, with the slates as data and their words apart
  assert.equal(calls.length, 1)
  assert.equal(calls[0].options.function_call.name, 'propose_organization')
  assert.equal(calls[0].principal.userId, 'ben')
  const sent = JSON.stringify(calls[0].options.prompts)
  assert.match(sent, /Payments map/)
  assert.match(sent, /by product area/)
  assert.equal(proposal.status, 'proposed')
  assert.deepEqual(proposal.cost, { route: 'allowance', micros: 4200 })
  assert.deepEqual(proposal.folders.map((f) => [f.ref, f.name, f.depth]), [['new:auth', 'Identity', 1], ['new:pay', 'Payments', 1], ['new:refunds', 'Refunds', 2]])
  assert.deepEqual(proposal.moves.map((m) => [m.shareId, m.movable]), [['s-a1', false], ['s-a2', false], ['s-a3', false], ['s-b1', true]])
  assert.equal((await w.slates.findOne({ _id: 'a1' })).projectId, drive.projectId, 'nothing moved')
  assert.equal(w.projects.docs().length, 2, 'no folder made')
  // a viewer may not ask; no role: not found; a guest: refused
  await refuses(organizer.propose(w.person('cy'), drive.projectId, {}), 403)
  await refuses(organizer.propose(w.person('eve'), drive.projectId, {}), 404)
  await refuses(organizer.propose(w.person('ana'), drive.projectId, { instructions: 'x'.repeat(501) }), 400)
})

test('apply some: only the folders kept moves need are made; a slate moved meanwhile is skipped; the log says so', async () => {
  const { w, organizer, drive, old } = await proposed()
  const proposal = await organizer.propose(w.person('ana'), drive.projectId, {})
  assert.ok(proposal.moves.every((m) => m.movable), 'the owner may move every slate')
  // someone moves a3 by hand before the proposal is kept
  await w.core.moveSlate(w.person('ana'), 's-a3', drive.projectId)
  const keep = proposal.moves.filter((m) => ['s-a2', 's-a3'].includes(m.shareId)).map((m) => m.moveId)
  const applied = await organizer.apply(w.person('ana'), proposal.proposalId, { accept: { moveIds: keep } })
  assert.equal(applied.status, 'applied')
  assert.equal(applied.applied.moved, 1)
  assert.deepEqual(applied.applied.skipped, [{ shareId: 's-a3', code: 'slate_changed' }])
  // Refunds needs Payments above it; Identity is not needed by a kept move
  const names = w.projects.docs().map((p) => p.name).sort()
  assert.deepEqual(names, ['Architecture', 'Old', 'Payments', 'Refunds'])
  const refunds = w.projects.docs().find((p) => p.name === 'Refunds')
  assert.equal((await w.slates.findOne({ _id: 'a2' })).projectId, refunds._id)
  assert.equal((await w.slates.findOne({ _id: 'a1' })).projectId, drive.projectId, 'a move not kept is not made')
  assert.ok(w.recorded.some((e) => e.action === 'project.reorganized' && e.details.count === 1))
  assert.equal(w.recorded.filter((e) => e.action === 'project.folder_created').length, 3, 'Old, then Payments and Refunds')
  // kept once only
  await refuses(organizer.apply(w.person('ana'), proposal.proposalId, {}), 409, 'proposal_closed')
  void old
})

test('apply all then undo: slates go back unless moved since; empty folders it made go; never twice', async () => {
  const { w, organizer, drive, old } = await proposed()
  const before = new Map(w.slates.docs().map((s) => [s.shareId, s.projectId]))
  const proposal = await organizer.propose(w.person('ana'), drive.projectId, {})
  const applied = await organizer.apply(w.person('ana'), proposal.proposalId, { accept: 'all' })
  assert.equal(applied.applied.moved, 4)
  assert.equal(applied.applied.foldersMade, 3)
  assert.equal(applied.undoable, true)
  // someone moves b1 on after the reorganize
  await w.core.moveSlates(w.person('ana'), drive.projectId, [{ shareId: 's-b1', projectId: old.projectId }])
  const undone = await organizer.undo(w.person('ana'), proposal.proposalId)
  assert.equal(undone.status, 'undone')
  assert.equal(undone.undone.restored, 3)
  assert.deepEqual(undone.undone.skipped, [{ shareId: 's-b1', code: 'moved_since' }])
  for (const id of ['s-a1', 's-a2', 's-a3']) assert.equal(w.slates.docs().find((s) => s.shareId === id).projectId, before.get(id), id)
  assert.equal(w.slates.docs().find((s) => s.shareId === 's-b1').projectId, old.projectId, 'a slate moved by hand stays')
  // Payments, Refunds and Identity were empty after the undo: all three go; Old (not made by it) stays
  assert.equal(undone.undone.foldersRemoved, 3)
  assert.deepEqual(w.projects.docs().map((p) => p.name).sort(), ['Architecture', 'Old'])
  assert.equal(w.slates.docs().length, 4, 'no slate is ever deleted')
  assert.ok(w.recorded.some((e) => e.action === 'project.reorganize_undone' && e.details.count === 3))
  await refuses(organizer.undo(w.person('ana'), proposal.proposalId), 409, 'not_applied')
})

test('undo keeps a folder it made that holds something else now, and ends after 30 days', async () => {
  const { w, organizer, drive, tick } = await proposed()
  const proposal = await organizer.propose(w.person('ana'), drive.projectId, {})
  const applied = await organizer.apply(w.person('ana'), proposal.proposalId, {})
  const identity = applied.applied.folderIds['new:auth']
  await w.slate('z1', 'ana', identity)
  const undone = await organizer.undo(w.person('ana'), proposal.proposalId)
  assert.ok(w.projects.docs().some((p) => p._id === identity), 'a folder someone put a slate in stays')
  assert.equal(undone.undone.foldersRemoved, 2)
  const second = await organizer.propose(w.person('ana'), drive.projectId, {})
  await organizer.apply(w.person('ana'), second.proposalId, {})
  tick(31 * 24 * 60 * 60 * 1000)
  await refuses(organizer.undo(w.person('ana'), second.proposalId), 409, 'undo_expired')
})

test('discard, expiry, the lock, history and roles', async () => {
  const { w, reorgs, organizer, drive, tick } = await proposed()
  const one = await organizer.propose(w.person('ana'), drive.projectId, {})
  const discarded = await organizer.apply(w.person('ana'), one.proposalId, { accept: { moveIds: [] } })
  assert.equal(discarded.status, 'discarded')
  assert.equal(w.projects.docs().length, 2, 'discarding makes nothing')
  tick(1000)
  const two = await organizer.propose(w.person('ana'), drive.projectId, {})
  tick(25 * 60 * 60 * 1000)
  await refuses(organizer.apply(w.person('ana'), two.proposalId, {}), 409, 'proposal_expired')
  assert.equal((await organizer.get(w.person('ana'), drive.projectId, { proposalId: two.proposalId })).proposals[0].status, 'expired')
  // one proposal drafted at a time per project
  await reorgs.insertOne({ _id: 'busy', driveId: drive.projectId, status: 'drafting', created: new Date('2026-12-01T13:00:00Z'), plan: { folders: [], moves: [] } })
  await refuses(organizer.propose(w.person('ana'), drive.projectId, {}), 409, 'organize_busy')
  tick(10 * 60 * 1000)
  const three = await organizer.propose(w.person('ana'), drive.projectId, {})
  assert.equal(three.status, 'proposed', 'a draft left behind stops counting after a few minutes')
  // history: newest first, for anyone with a role; a viewer may not keep one; someone without a role does not learn it exists
  const history = await organizer.get(w.person('cy'), drive.projectId)
  assert.deepEqual(history.proposals.map((p) => p.status), ['proposed', 'expired', 'discarded'])
  await refuses(organizer.apply(w.person('cy'), three.proposalId, {}), 403)
  await refuses(organizer.apply(w.person('eve'), three.proposalId, {}), 404)
  await refuses(organizer.get(w.person('eve'), drive.projectId), 404)
})

test('nothing to organize, nothing to move, and the meter\'s refusal reach the caller as they are', async () => {
  const empty = await organizeWorld({ plan: { folders: [], moves: [] } })
  await refuses(empty.organizer.propose(empty.w.person('ana'), empty.drive.projectId, {}), 422, 'no_plan')
  const lone = await organizeWorld({ plan: { folders: [], moves: [] } })
  await refuses(lone.organizer.propose(lone.w.person('ana'), lone.old.projectId, { includeSubfolders: false }), 422, 'nothing_to_organize')
  const refused = await organizeWorld({ abort: { abort: true, status: 402, code: 'agent_allowance', abortMessage: 'You\'ve used today\'s 15 free agent requests.' } })
  await refuses(refused.organizer.propose(refused.w.person('ana'), refused.drive.projectId, {}), 402, 'agent_allowance')
  // a failed proposal leaves no lock behind
  assert.equal((await refused.reorgs.findOne({ status: 'drafting' })), null)
})

test('an answer with nothing to move costs the person nothing, and says so', async () => {
  const meter = await meterWorld({ settings: { ...structuredClone(DEFAULT_METERING), free: { ...DEFAULT_METERING.free, aiMicrosPerMonth: 0 } }, wallet: { balanceMicros: 5_000_000, refundableMicros: 5_000_000, firstTopUpAt: NOW - 90 * 86_400_000 } })
  try {
    const run = (fn) => runAIAction({ feature: 'projects', allOrNothing: true }, async (action) => {
      await chargeProviderCall({ ref: `organize-${Math.random()}`, costMicros: 20_000, usage: { totalTokens: 10 }, model: 'm' })
      return fn(action)
    })
    const empty = await organizeWorld({ plan: { folders: [], moves: [] }, run })
    await assert.rejects(empty.organizer.propose(empty.w.person('ana'), empty.drive.projectId, { requestKey: 'k' }), { code: 'no_plan', message: /already looks organized\. Nothing was charged\.$/ })
    assert.equal(meter.wallet().balanceMicros, 5_000_000)
    // asked again with the same key: the same words, and the agent is not asked
    await assert.rejects(empty.organizer.propose(empty.w.person('ana'), empty.drive.projectId, { requestKey: 'k' }), { code: 'no_plan', message: /Nothing was charged\.$/ })
    assert.equal(empty.calls.length, 1)
    const made = await proposed({ run })
    assert.equal((await made.organizer.propose(made.w.person('ana'), made.drive.projectId, {})).status, 'proposed')
    assert.ok(meter.wallet().balanceMicros < 5_000_000, 'a proposal is charged')
  } finally { installMeter(null) }
})

test('through the registry: propose needs a key, and a retry with it is answered from the record at no cost; keeping waits for a yes', async () => {
  let ids = {}
  const world = await organizeWorld({ plan: () => messy(ids.drive, ids.old) })
  ids = { drive: world.drive.projectId, old: world.old.projectId }
  const { w, organizer, drive, calls } = world
  const built = createAppRegistry({
    deps: { projects: w.core, projectOrganizer: organizer, appOrigin: () => 'https://app.example', loadUser: (userId) => w.users.findOne({ _id: userId }) },
    idempotency: createIdempotencyStore({ collection: memoryDriverCollection(), now: () => Date.now() }),
  })
  const token = (userId, scopes = ['projects:read', 'projects:write']) => ({ kind: 'agent', userId, tokenId: `tok-${userId}`, tokenName: 't', scopes })
  await assert.rejects(built.run(token('ana'), 'projects.organize.propose', { projectId: drive.projectId }), { status: 400 })
  const first = await built.run(token('ana'), 'projects.organize.propose', { projectId: drive.projectId }, { idempotencyKey: 'org-1' })
  const again = await built.run(token('ana'), 'projects.organize.propose', { projectId: drive.projectId }, { idempotencyKey: 'org-1' })
  assert.equal(calls.length, 1, 'the retry is not asked again, so not charged again')
  assert.equal(again.body.proposalId, first.body.proposalId)
  await assert.rejects(built.run(token('ana', ['projects:read']), 'projects.organize.propose', { projectId: drive.projectId }, { idempotencyKey: 'org-2' }), { status: 403, code: 'insufficient_scope' })
  const listed = await built.run(token('ana'), 'projects.organize.get', { projectId: drive.projectId })
  assert.equal(listed.body.proposals.length, 1)
  assert.equal(built.get('projects.organize.apply').confirm, true)
  const kept = await built.run(token('ana'), 'projects.organize.apply', { proposalId: first.body.proposalId, accept: 'all' }, { idempotencyKey: 'keep-1' })
  assert.equal(kept.body.applied.moved, 4)
  const undone = await built.run(token('ana'), 'projects.organize.undo', { proposalId: first.body.proposalId }, { idempotencyKey: 'undo-1' })
  assert.equal(undone.body.status, 'undone')
  await assert.rejects(built.run(token('ana'), 'projects.organize.apply', { proposalId: first.body.proposalId, accept: 'some' }, { idempotencyKey: 'keep-2' }), { status: 400 })
})

// Review of train 25 (2026-11-30): what a large project costs, a paid answer that proposed nothing,
// a keep or undo that fails or stops part way, the driver running a transaction again, folders a
// keep made going only by the role rules, and a manager keeping an editor's proposal.

test('a large project is read within the input budget, less of each slate first, and the estimate grows with it', () => {
  const slate = (i, { description = 'd'.repeat(400), notes = 20 } = {}) => ({
    shareId: `s${i}`, projectId: 'd', userId: 'ana', options: { name: `Slate ${i} `.padEnd(60, 'x'), description },
    nodes: Array.from({ length: notes }, (_, j) => ({ options: { text: `Note ${j} `.padEnd(70, 'y') } })),
  })
  const small = fitBriefs(Array.from({ length: 10 }, (_, i) => slate(i)), { userId: 'ana' })
  assert.deepEqual([small.detail, small.considered, small.total, small.units], ['full', 10, 10, 1])
  assert.equal(small.briefs[0].notes.length, ORGANIZE_LIMITS.noteTitles)
  const mid = fitBriefs(Array.from({ length: 120 }, (_, i) => slate(i)), { userId: 'ana' })
  assert.equal(mid.detail, 'short')
  assert.ok(mid.briefs.every((b) => b.notes.length <= 3 && b.description.length <= 120))
  const big = fitBriefs(Array.from({ length: 500 }, (_, i) => slate(i)), { userId: 'ana', total: 1400 })
  assert.equal(big.detail, 'names')
  assert.ok(big.briefs.every((b) => !b.notes && !b.description))
  for (const fitted of [small, mid, big]) {
    assert.ok(JSON.stringify(fitted.briefs).length <= ORGANIZE_INPUT.maxChars, fitted.detail)
    assert.ok(fitted.units >= 1 && fitted.units <= ORGANIZE_INPUT.maxChars / ORGANIZE_INPUT.charsPerUnit, fitted.detail)
  }
  assert.equal(big.total, 1400, 'it says how many the project holds')
  // names only and still too long: the most recently saved that fit
  const tight = fitBriefs(Array.from({ length: 500 }, (_, i) => slate(i)), { userId: 'ana', maxChars: 6000 })
  assert.ok(tight.considered < 500 && tight.considered > 0)
  assert.deepEqual(tight.briefs.map((b) => b.shareId), Array.from({ length: tight.considered }, (_, i) => `s${i}`))
  assert.ok(JSON.stringify(tight.briefs).length <= 6000)
})

test('propose sends the fitted briefs and its size to the meter; get with estimate says it first', async () => {
  const { w, organizer, drive, calls, runs } = await proposed({ estimateMicros: (units) => 6000 * units })
  for (let i = 0; i < 150; i += 1) {
    await w.slate(`x${i}`, 'ana', drive.projectId, { lastSaved: 100 + i, options: { name: `Service ${i}`, description: 'z'.repeat(400) }, nodes: Array.from({ length: 12 }, (_, j) => ({ options: { text: `Component ${j} of service ${i}` } })) })
  }
  const { estimate } = await organizer.get(w.person('ana'), drive.projectId, { estimate: true })
  assert.equal(estimate.slates, 154)
  assert.equal(estimate.detail, 'short')
  assert.equal(estimate.estimateMicros, 6000 * estimate.units)
  assert.ok(estimate.units >= 2, 'a larger request is estimated as one')
  const proposal = await organizer.propose(w.person('ana'), drive.projectId, {})
  assert.deepEqual(runs.at(-1), { units: estimate.units })
  assert.deepEqual(proposal.read, { detail: 'short', considered: 154, total: 154, units: estimate.units })
  assert.ok(JSON.stringify(calls[0].options.prompts).length < ORGANIZE_INPUT.maxChars + 8000)
  // where nothing is metered there is no price
  const free = await proposed()
  const plain = await free.organizer.get(free.w.person('ana'), free.drive.projectId, { estimate: true })
  assert.equal('estimateMicros' in plain.estimate, false)
  // a viewer may read the estimate (they may open it), nobody else learns the project exists
  await refuses(organizer.get(w.person('eve'), drive.projectId, { estimate: true }), 404)
})

test('an answer that proposed nothing is kept under its key: the retry answers the same at no cost', async () => {
  const world = await organizeWorld({ plan: { folders: [], moves: [] } })
  const { w, organizer, drive, calls } = world
  const built = createAppRegistry({
    deps: { projects: w.core, projectOrganizer: organizer, appOrigin: () => 'https://app.example', loadUser: (userId) => w.users.findOne({ _id: userId }) },
    idempotency: createIdempotencyStore({ collection: memoryDriverCollection(), now: () => Date.now() }),
  })
  const token = { kind: 'agent', userId: 'ana', tokenId: 'tok-ana', tokenName: 't', scopes: ['projects:read', 'projects:write'] }
  await assert.rejects(built.run(token, 'projects.organize.propose', { projectId: drive.projectId }, { idempotencyKey: 'empty-1' }), { status: 422, code: 'no_plan' })
  assert.equal(calls.length, 1)
  await assert.rejects(built.run(token, 'projects.organize.propose', { projectId: drive.projectId }, { idempotencyKey: 'empty-1' }), { status: 422, code: 'no_plan' })
  assert.equal(calls.length, 1, 'the retry is not asked again')
  // the same key for a different request is refused; a new key asks again
  await assert.rejects(built.run(token, 'projects.organize.propose', { projectId: drive.projectId, instructions: 'by team' }, { idempotencyKey: 'empty-1' }), { status: 409, code: 'idempotency_conflict' })
  assert.equal(calls.length, 1)
  await assert.rejects(built.run(token, 'projects.organize.propose', { projectId: drive.projectId }, { idempotencyKey: 'empty-2' }), { status: 422, code: 'no_plan' })
  assert.equal(calls.length, 2)
  // a refusal before the agent was asked (the meter's) is not kept: a retry may succeed
  const refused = await organizeWorld({ abort: { abort: true, status: 402, code: 'agent_allowance', abortMessage: 'No requests left.' } })
  await refuses(refused.organizer.propose(refused.w.person('ana'), refused.drive.projectId, { requestKey: 'k' }), 402)
  assert.equal(await refused.reorgs.findOne({ requestKey: 'k' }), null)
})

test('a keep that fails part way leaves no stray folders and makes no second set when tried again', async () => {
  let fail = true
  const { w, organizer, drive, reorgs } = await proposed({
    withTransaction: async (fn) => {
      if (fail) { fail = false; throw Object.assign(new Error('write conflict'), { code: 112 }) }
      return fn(undefined)
    },
  })
  const proposal = await organizer.propose(w.person('ana'), drive.projectId, {})
  await assert.rejects(organizer.apply(w.person('ana'), proposal.proposalId, {}), /write conflict/)
  assert.equal((await reorgs.findOne({ _id: proposal.proposalId })).status, 'proposed')
  assert.deepEqual(w.projects.docs().map((p) => p.name).sort(), ['Architecture', 'Old'], 'the folders it made went (the owner may delete them)')
  const kept = await organizer.apply(w.person('ana'), proposal.proposalId, {})
  assert.equal(kept.applied.moved, 4)
  assert.deepEqual(w.projects.docs().map((p) => p.name).sort(), ['Architecture', 'Identity', 'Old', 'Payments', 'Refunds'], 'one set of folders')
  const undone = await organizer.undo(w.person('ana'), proposal.proposalId)
  assert.equal(undone.undone.foldersRemoved, 3)
  assert.deepEqual(w.projects.docs().map((p) => p.name).sort(), ['Architecture', 'Old'])
})

test('an editor\'s failed keep keeps the folders it may not delete on the proposal and uses them again', async () => {
  let fail = true
  const world = await organizeWorld({
    plan: (w) => ({ folders: [{ ref: 'new:mine', name: 'Mine', parent: w.projects.docs().find((p) => p.name === 'Architecture')._id }], moves: [{ shareId: 's-b1', to: 'new:mine', reason: 'Ben\'s' }, { shareId: 's-a1', to: 'new:mine', reason: 'Ana\'s' }] }),
    withTransaction: async (fn) => {
      if (fail) { fail = false; throw new Error('stopped') }
      return fn(undefined)
    },
  })
  const { w, organizer, drive } = world
  const proposal = await organizer.propose(w.person('ben'), drive.projectId, {})
  await assert.rejects(organizer.apply(w.person('ben'), proposal.proposalId, {}), /stopped/)
  assert.equal(w.projects.docs().filter((p) => p.name === 'Mine').length, 1, 'an editor may not delete folders: it stays')
  const kept = await organizer.apply(w.person('ben'), proposal.proposalId, {})
  assert.equal(kept.applied.moved, 1)
  assert.equal(w.projects.docs().filter((p) => p.name === 'Mine').length, 1, 'used again, not made twice')
  // ben's undo puts his slate back; the empty folder stays (only a manager deletes folders) and says so
  const undone = await organizer.undo(w.person('ben'), proposal.proposalId)
  assert.deepEqual([undone.undone.restored, undone.undone.foldersRemoved, undone.undone.foldersLeft], [1, 0, 1])
  assert.ok(!w.recorded.some((e) => e.action === 'project.folder_deleted'))
})

test('the driver running a transaction again counts each move once', async () => {
  // a passing error: the first try's writes are rolled back and the callback runs again
  const { w, organizer, drive } = await proposed({
    withTransaction: async (fn, world) => {
      const before = world.slates.docs()
      await fn(undefined)
      for (const doc of before) await world.slates.updateOne({ _id: doc._id }, { $set: { projectId: doc.projectId, sharingRevision: doc.sharingRevision ?? 0 } })
      return fn(undefined)
    },
  })
  const proposal = await organizer.propose(w.person('ana'), drive.projectId, {})
  const kept = await organizer.apply(w.person('ana'), proposal.proposalId, {})
  assert.equal(kept.applied.moved, 4)
  assert.deepEqual(kept.applied.skipped, [])
  const undone = await organizer.undo(w.person('ana'), proposal.proposalId)
  assert.equal(undone.undone.restored, 4)
  assert.deepEqual(undone.undone.skipped, [])
})

test('a keep or undo left part way by a stopped server is settled from where the slates are', async () => {
  const { w, reorgs, organizer, drive, tick } = await proposed()
  const proposal = await organizer.propose(w.person('ana'), drive.projectId, {})
  // the server stops after the moves were saved, before the proposal said so
  const updateOne = reorgs.updateOne
  reorgs.updateOne = async (selector, update, options) => {
    if (update?.$set?.status === 'applied' && update.$set.applied) throw new Error('server stopped')
    return updateOne(selector, update, options)
  }
  await assert.rejects(organizer.apply(w.person('ana'), proposal.proposalId, {}), /server stopped/)
  reorgs.updateOne = updateOne
  assert.equal((await reorgs.findOne({ _id: proposal.proposalId })).status, 'applying')
  // while it may still be running it is shown as such and cannot be kept twice
  assert.equal((await organizer.get(w.person('ana'), drive.projectId)).proposals[0].status, 'applying')
  await refuses(organizer.apply(w.person('ana'), proposal.proposalId, {}), 409, 'proposal_busy')
  tick((ORGANIZE_STALE_MINUTES + 1) * 60 * 1000)
  const settled = (await organizer.get(w.person('ana'), drive.projectId)).proposals[0]
  assert.equal(settled.status, 'applied')
  assert.equal(settled.applied.moved, 4)
  assert.equal(settled.applied.foldersMade, 3)
  assert.equal(settled.undoable, true, 'it can be undone')
  const undone = await organizer.undo(w.person('ana'), proposal.proposalId)
  assert.deepEqual([undone.undone.restored, undone.undone.foldersRemoved], [4, 3])
  // a keep that stopped before anything moved is a proposal again
  const second = await organizer.propose(w.person('ana'), drive.projectId, {})
  await reorgs.updateOne({ _id: second.proposalId }, { $set: { status: 'applying', busy: { since: new Date('2026-11-30T12:00:00Z') } } })
  assert.equal((await organizer.get(w.person('ana'), drive.projectId, { proposalId: second.proposalId })).proposals[0].status, 'proposed')
})

test('undo leaves a folder someone renamed since; a manager keeping an editor\'s proposal may move every slate', async () => {
  const { w, organizer, drive } = await proposed()
  const proposal = await organizer.propose(w.person('ben'), drive.projectId, {})
  assert.deepEqual(proposal.moves.map((m) => m.movable), [false, false, false, true], 'for ben, only his own')
  const forAna = (await organizer.get(w.person('ana'), drive.projectId, { proposalId: proposal.proposalId })).proposals[0]
  assert.ok(forAna.moves.every((m) => m.movable && !m.why), 'for the owner, every slate')
  const kept = await organizer.apply(w.person('ana'), proposal.proposalId, { accept: 'all' })
  assert.equal(kept.applied.moved, 4)
  await w.core.update(w.person('ana'), kept.applied.folderIds['new:auth'], { name: 'Identity (keep)' })
  const undone = await organizer.undo(w.person('ana'), proposal.proposalId)
  assert.deepEqual([undone.undone.restored, undone.undone.foldersRemoved, undone.undone.foldersLeft], [4, 2, 1])
  assert.ok(w.projects.docs().some((p) => p.name === 'Identity (keep)'), 'renamed: kept on purpose')
})

test('undo waits for a person\'s yes like keeping does', async () => {
  const world = await organizeWorld({ plan: { folders: [], moves: [] } })
  const built = createAppRegistry({
    deps: { projects: world.w.core, projectOrganizer: world.organizer, appOrigin: () => 'https://app.example', loadUser: (userId) => world.w.users.findOne({ _id: userId }) },
    idempotency: createIdempotencyStore({ collection: memoryDriverCollection(), now: () => Date.now() }),
  })
  assert.equal(built.get('projects.organize.apply').confirm, true)
  assert.equal(built.get('projects.organize.undo').confirm, true)
})

test('a proposal an app asked for says which connection, until the app is disconnected; the answer never does', async (t) => {
  const before = globalThis.Meteor
  globalThis.Meteor = { settings: { connections: { forgetOnEnd: true } } }
  t.after(() => { globalThis.Meteor = before })
  const { w, organizer, drive, reorgs } = await proposed()
  const app = { ...w.person('ana'), kind: 'agent', tokenId: 'connA', scopes: ['projects:read', 'projects:write'] }
  const proposal = await organizer.propose(app, drive.projectId, {})
  const [row] = await reorgs.find({}).toArray()
  assert.equal(row.tokenId, 'connA')
  assert.equal(JSON.stringify(proposal).includes('connA'), false)
})
