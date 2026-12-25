// Undo this run (enterprise/server/recipes/run-undo.mjs): it takes back what one run saved and nothing else, for a
// person who may manage the recipe and edit its slates; what anybody changed since stays; a second press changes nothing.
// The undo itself is the app's own: the suggestion store's over the runtime's test slates, and, at the end, the whole
// way a save and its undo go in the app (slates.applyOperations, undoAgentWork, the save core).
// Run with: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-run-undo.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import * as testGraph from './fixtures/recipes/test-graph.mjs'
import { createRecipeWorld } from './fakes/recipe-world.mjs'
import { createMemoryDb } from './fakes/mongo-memory.mjs'
import { memoryCollection, makeExecWorld } from './exec-test-world.mjs'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { createSuggestionStore } from '../web/app/server/agents/suggestions.mjs'
import { mayUndoFor, undoAgentWork } from '../web/app/server/actions/agent-suggestions.mjs'
import { applyToCanvas } from '../web/app/server/actions/slate-operations.mjs'
import { createRunUndo, slateForUndo } from '../enterprise/server/recipes/run-undo.mjs'
import { recipeActions } from '../enterprise/server/recipes/actions.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { createIdempotencyStore } from '../web/app/server/actions/idempotency.mjs'
import { createExecSystem } from '../web/app/server/exec/system.mjs'
import { typedToolText } from '../web/app/server/actions/agent-surface.mjs'
import { recipePrincipal } from '../enterprise/server/recipes/principal.mjs'
import { undoRunWords } from '../enterprise/client/recipes/recipesModel.mjs'
import { noteId } from '../enterprise/server/recipes/reconcile.mjs'

const id = (key) => noteId('tg', `node:${key}`)
const three = () => [{ key: 'web', text: 'web' }, { key: 'api', text: 'api' }, { key: 'db', text: 'db' }]

// A recipe that applies its updates by itself, and one such run: api renamed, web dropped, cache added.
async function autoRun({ propose = false } = {}) {
  const graph = { nodes: three(), edges: [{ from: 'web', to: 'api' }, { from: 'api', to: 'db' }], sha: 'abc1234' }
  const w = createRecipeWorld({ recipes: [{ manifest: testGraph.manifest, run: testGraph.run }], vendors: { github: { tree: async () => ({ ...graph }) } } })
  const drive = w.projects.addDrive({ ownerId: 'ana', name: 'Platform' })
  const ana = w.person('ana')
  const { recipe } = await w.service.create(ana, drive, { recipeId: 'test-graph', config: { repo: 'acme/api', ...(propose && { propose }) } })
  await w.service.activate(ana, recipe.instanceId)
  const [first] = await w.drain()
  const mapId = (await w.store.instances.findOne({ _id: recipe.instanceId })).slateMap.map
  w.slates.keepAll(mapId)
  const run = async () => {
    w.advance(60_000)
    await w.service.runNow(ana, recipe.instanceId)
    const [done] = await w.drain()
    return done.run
  }
  await run()
  await w.service.update(ana, recipe.instanceId, { applyMode: 'auto' })
  const before = structuredClone(w.projects.slates.get(mapId).nodes)
  graph.nodes = [{ key: 'api', text: 'api-gateway' }, { key: 'db', text: 'db' }, { key: 'cache', text: 'cache' }]
  graph.edges = [{ from: 'api', to: 'db' }, { from: 'api', to: 'cache' }]
  const last = await run()
  const nodes = () => w.projects.slates.get(mapId).nodes
  const note = (key) => w.slates.notesOf(mapId).find((n) => n.id === id(key))
  return { w, drive, graph, ana, mapId, run, last, first: first.run, before, nodes, note, instanceId: recipe.instanceId }
}
// a slate's notes and lines, whatever order they are kept in
const shape = (nodes) => Object.fromEntries(nodes.map((n) => [n.options.id, [n.options.text, n.options.xPos, n.options.yPos, n.options.width, n.options.height, (n.relationships?.associations || []).map((a) => `${a.childId}`).sort()]]).sort())
const refusedAndUntouched = async (r, who, expected, run = r.last) => {
  const was = structuredClone(r.w.projects.slates.get(r.mapId))
  await assert.rejects(r.w.service.undoRun(who, run._id), expected)
  assert.deepEqual(r.w.projects.slates.get(r.mapId), was, 'nothing was changed')
}

test('a person undoes a run: its slate is as it was before; a second press changes nothing', async () => {
  const r = await autoRun()
  assert.notDeepEqual(shape(r.nodes()), shape(r.before))
  const plan = await r.w.service.undoPlan(r.ana, r.last._id)
  assert.equal(plan.state, 'ready')
  assert.equal(plan.slates.length, 1)
  assert.ok(plan.slates[0].added >= 1 && plan.slates[0].changed >= 1 && plan.slates[0].removed === 1, JSON.stringify(plan.slates))
  const done = await r.w.service.undoRun(r.ana, r.last._id)
  assert.deepEqual(done.slates, [r.mapId])
  assert.deepEqual(shape(r.nodes()), shape(r.before))
  await refusedAndUntouched(r, r.ana, { status: 409, code: 'already_undone', message: 'This run was undone. Nothing was changed.' })
  assert.deepEqual([(await r.w.service.undoPlan(r.ana, r.last._id)).state, (await r.w.service.runsOf(r.ana, r.instanceId)).runs[0].changes.some((c) => c.undoable)], ['refused', false])
})

test('two presses at once take it back once', async () => {
  const r = await autoRun()
  const was = r.w.projects.slates.get(r.mapId).revision
  const all = await Promise.allSettled([r.w.service.undoRun(r.ana, r.last._id), r.w.service.undoRun(r.ana, r.last._id)])
  assert.deepEqual(all.map((a) => a.status).sort(), ['fulfilled', 'rejected'])
  assert.equal(all.find((a) => a.status === 'rejected').reason.code, 'already_undone')
  assert.deepEqual(shape(r.nodes()), shape(r.before))
  assert.equal(r.w.projects.slates.get(r.mapId).revision - was, r.last.changes.filter((c) => c.outcome === 'saved').length)
})

for (const [what, change] of [
  ['words', (r) => r.w.slates.personEdit(r.mapId, [{ kind: 'update_nodes', target: { ids: [id('cache')] }, changes: { text: 'Redis, ours' } }])],
  ['place', (r) => r.w.slates.personEdit(r.mapId, [{ kind: 'update_nodes', target: { ids: [id('cache')] }, changes: { x: 4000 } }])],
  ['a line of their own to it', (r) => r.w.slates.personEdit(r.mapId, [{ kind: 'add_nodes', count: 1, ids: ['mine'], shape: 'rectangle', text: 'mine', x: 3000, y: 3000 }, { kind: 'connect_nodes', from: { ids: ['mine'] }, to: { ids: [id('cache')] } }])],
  ['a comment on it', (r) => r.w.slates.comments.push({ slateId: r.mapId, noteId: id('cache'), text: 'why?', by: 'person' })],
]) {
  test(`a new note somebody gave ${what} since stays, and the window says so`, async () => {
    const r = await autoRun()
    await change(r)
    const kept = structuredClone(r.nodes().find((n) => n.options.id === id('cache')))
    const plan = await r.w.service.undoPlan(r.ana, r.last._id)
    assert.ok(plan.stays.some((s) => s.kind === 'changed' && s.count >= 1), JSON.stringify(plan.stays))
    const done = await r.w.service.undoRun(r.ana, r.last._id)
    assert.ok(done.left >= 1)
    assert.deepEqual(r.nodes().find((n) => n.options.id === id('cache')).options, kept.options)
    assert.equal(r.note('api').text, 'api', 'the rest goes back')
    assert.ok(r.note('web'))
  })
}

test('words somebody gave a note the run changed stay', async () => {
  const r = await autoRun()
  r.w.slates.personEdit(r.mapId, [{ kind: 'update_nodes', target: { ids: [id('api')] }, changes: { text: 'Payments API' } }])
  await r.w.service.undoRun(r.ana, r.last._id)
  assert.equal(r.note('api').text, 'Payments API')
  assert.equal(r.note('cache'), undefined)
})

// A note somebody locked and another somebody changed: both stay, and what the window counted before the press is what the
// press takes back (the window asks the same undo, dry).
test('a note somebody locked and another somebody changed both stay, and the window counted what the press takes back', async () => {
  const r = await autoRun()
  const plain = await r.w.service.undoPlan(r.ana, r.last._id)
  r.w.slates.personEdit(r.mapId, [{ kind: 'update_nodes', target: { ids: [id('cache')] }, changes: { locked: true } }])
  r.w.slates.personEdit(r.mapId, [{ kind: 'update_nodes', target: { ids: [id('api')] }, changes: { text: 'Payments API' } }])
  assert.equal(r.nodes().find((n) => n.options.id === id('cache')).options.isLocked, true, 'locked')
  const plan = await r.w.service.undoPlan(r.ana, r.last._id)
  assert.deepEqual(plan.stays, [{ kind: 'changed', count: 2 }])
  assert.deepEqual([plain.slates[0].added - plan.slates[0].added, plain.slates[0].changed - plan.slates[0].changed, plan.slates[0].removed], [1, 1, plain.slates[0].removed])
  const done = await r.w.service.undoRun(r.ana, r.last._id)
  assert.equal(done.left, 2, 'the press leaves the same two')
  assert.deepEqual([Boolean(r.note('cache')), r.note('api').text, Boolean(r.note('web'))], [true, 'Payments API', true], 'they stay, the rest goes back')
})

// "Stop updating" makes a note a person's: from then on the undo of a run leaves it as it is, whether the run made it
// (cache) or changed it (api), though nobody changed anything on it.
for (const [what, key] of [['made', 'cache'], ['changed', 'api']]) {
  test(`a note this run ${what} stays as it is once somebody stopped its updates, and the window says so`, async () => {
    const r = await autoRun()
    const theirs = () => structuredClone(r.nodes().find((n) => n.options.id === id(key))?.options)
    const plain = await r.w.service.undoPlan(r.ana, r.last._id)
    assert.deepEqual(plain.stays, [])
    const kept = theirs()
    await r.w.service.makeMine(r.ana, r.w.projects.slates.get(r.mapId).shareId, id(key))
    const plan = await r.w.service.undoPlan(r.ana, r.last._id)
    assert.deepEqual(plan.stays, [{ kind: 'changed', count: 1 }])
    assert.deepEqual([plain.slates[0].added - plan.slates[0].added, plain.slates[0].changed - plan.slates[0].changed], key === 'cache' ? [1, 0] : [0, 1])
    const done = await r.w.service.undoRun(r.ana, r.last._id)
    assert.equal(done.left, 1)
    assert.deepEqual(theirs(), kept)
    assert.ok(r.note('web'), 'the rest goes back')
    assert.equal(key === 'cache' ? r.note('api').text : r.note('cache'), key === 'cache' ? 'api' : undefined)
  })
}

test('a note whose updates somebody stopped and then allowed again goes back with its run', async () => {
  const r = await autoRun()
  const { shareId } = r.w.projects.slates.get(r.mapId)
  await r.w.service.makeMine(r.ana, shareId, id('cache'))
  await r.w.service.keepUpdating(r.ana, shareId, id('cache'))
  await r.w.service.undoRun(r.ana, r.last._id)
  assert.deepEqual(shape(r.nodes()), shape(r.before))
})

test('later runs leave alone what a person took back', async () => {
  const r = await autoRun()
  await r.w.service.undoRun(r.ana, r.last._id)
  const next = await r.run()
  assert.equal(next.state, 'done')
  assert.equal(r.note('cache'), undefined, 'not drawn again')
  assert.equal(r.note('api').text, 'api')
  assert.ok(r.note('web'))
})

test('only a person who may manage the recipe and edit its slates: nobody else sees it, and nothing changes', async () => {
  const r = await autoRun()
  r.w.projects.share(r.drive, 'ed', 'editor')
  r.w.projects.share(r.drive, 'max', 'manager')
  assert.equal((await r.w.service.undoPlan(r.w.person('ed'), r.last._id)).state, 'hidden')
  await refusedAndUntouched(r, r.w.person('ed'), { status: 403, code: 'forbidden' })
  await refusedAndUntouched(r, r.w.person('zoe'), { status: 404 })
  r.w.viewOnly.add(r.mapId)
  assert.deepEqual(await r.w.service.undoPlan(r.w.person('max'), r.last._id), { state: 'hidden', words: '', slates: [], stays: [] })
  await refusedAndUntouched(r, r.w.person('max'), { status: 403, code: 'edit_role_required' })
  r.w.viewOnly.clear()
  await r.w.service.undoRun(r.w.person('max'), r.last._id)
  assert.deepEqual(shape(r.nodes()), shape(r.before))
})

test('a run that does not name what it saved, or names somebody else\'s work, is refused whole', async () => {
  const r = await autoRun()
  const [saved] = r.last.changes.filter((c) => c.outcome === 'saved')
  const as = async (changes) => { await r.w.store.runs.updateOne({ _id: r.last._id }, { $set: { changes } }); return r.w.store.runs.findOne({ _id: r.last._id }) }
  // from before runs named their actions
  await as(r.last.changes.map(({ actionId: _gone, ...c }) => c))
  assert.deepEqual(await r.w.service.undoPlan(r.ana, r.last._id), { state: 'refused', words: 'This run can’t be undone here. On the slate, the recipe’s Activity takes back its updates one by one.', slates: [], stays: [] })
  await refusedAndUntouched(r, r.ana, { status: 409, code: 'run_not_undoable', message: /Nothing was changed\.$/ })
  // one change of two without a name: the other isn't undone alone
  await as([saved, { ...saved, actionId: null }])
  await refusedAndUntouched(r, r.ana, { status: 409, code: 'run_not_undoable' })
  // an action of another run
  await as(r.last.changes)
  r.graph.nodes = [...r.graph.nodes, { key: 'queue', text: 'queue' }]
  const other = await r.run()
  await as([{ ...saved, actionId: other.changes.find((c) => c.actionId).actionId }])
  await refusedAndUntouched(r, r.ana, { status: 409, code: 'run_not_undoable' })
  // and one kept no longer
  await as([{ ...saved, actionId: 'gone' }])
  await refusedAndUntouched(r, r.ana, { status: 409, code: 'expired', message: /7 days/ })
})

test('the window says what stays: suggestions, a slate it made, boards, what went outside', async () => {
  const r = await autoRun({ propose: true })
  assert.deepEqual(await r.w.service.undoPlan(r.ana, r.first._id), { state: 'refused', words: 'This run only made suggestions. Keep or discard them on the slate.', slates: [], stays: [] })
  await refusedAndUntouched(r, r.ana, { status: 409, code: 'nothing_to_undo' }, r.first)
  assert.ok(r.first.changes.every((c) => c.outcome !== 'suggested' || c.made), 'its slates are new')
  const [saved] = r.last.changes.filter((c) => c.outcome === 'saved')
  await r.w.store.runs.updateOne({ _id: r.last._id }, { $set: { changes: [{ ...saved, made: true }, { slateId: r.mapId, outcome: 'suggested', actionId: 'x' }, { slateId: r.mapId, outcome: 'board' }], writes: [{ kind: 'slack.post', state: 'done' }] } })
  const plan = await r.w.service.undoPlan(r.ana, r.last._id)
  assert.deepEqual(plan.stays, [{ kind: 'made', count: 1 }, { kind: 'suggested' }, { kind: 'boards' }, { kind: 'outside', count: 1 }])
})

// ---- an agent, for a person who could press the button -------------------------------------------

const EDITS = ['recipes:read', 'recipes:write', 'recipes:run', 'slates:read', 'slates:write']
// the call as it comes over the API, MCP and a script: through the exec gate, which holds it for the person's yes
function gateOf(w) {
  const idempotency = createIdempotencyStore({ collection: memoryCollection() })
  const registry = createAppRegistry({ extraActions: recipeActions(() => w.service), idempotency })
  const { gate } = createExecSystem({ registry, idempotency, collections: { runs: memoryCollection(), confirmations: memoryCollection(), locks: memoryCollection() }, readSlate: async () => null, audienceOf: () => 'private', childPath: 'unused', runEntry: 'unused' })
  return (who, runId, options) => gate.directCall(who, 'recipes.undoRun', { runId }, options)
}
const answer = (promise) => promise.then((value) => value, (error) => error)

test('an agent undoes a run for its person: first the agreement, which says what goes back and what stays; then the same undo', async () => {
  const r = await autoRun()
  r.w.slates.comments.push({ slateId: r.mapId, noteId: id('cache'), text: 'why?', by: 'person' })
  const call = gateOf(r.w)
  const agent = r.w.agent('ana', EDITS)
  const was = structuredClone(r.w.projects.slates.get(r.mapId))
  const held = await answer(call(agent, r.last._id))
  assert.equal(held.code, 'confirmation_required')
  const [reason] = held.details.reasons
  assert.equal(held.details.reasons.length, 1)
  assert.deepEqual([reason.rule, reason.shareId], ['removes', was.shareId])
  assert.match(reason.rules.join(' '), /^Undoes the recipe's run: .*put back as it was.* Stays: what somebody changed, commented on or stopped updating since \(\d+\)\. It can be undone until 20\d\d-\d\d-\d\d\. Later runs leave the notes it takes back alone\.$/)
  assert.deepEqual(r.w.projects.slates.get(r.mapId), was, 'asking changes nothing')
  // what the agent reads to its person
  assert.match(typedToolText({ name: 'recipes_undo_run' }, { status: 'confirmation_required', confirmation: { id: 'cf', reasons: held.details.reasons }, idempotencyKey: 'k' }), /Undoes the recipe's run: .*Stays: /)
  const done = await call(agent, r.last._id, { confirm: held.details.confirmationId })
  assert.deepEqual(done.body.slates, [r.mapId])
  assert.equal(r.note('api').text, 'api')
  assert.ok(r.note('web') && r.note('cache'), 'the note with a comment stays')
  assert.equal((await r.w.store.runs.findOne({ _id: r.last._id })).undoneBy, 'ana')
  const after = structuredClone(r.w.projects.slates.get(r.mapId))
  assert.equal((await answer(call(agent, r.last._id))).code, 'already_undone')
  assert.deepEqual(r.w.projects.slates.get(r.mapId), after)
})

test('an agreement holds only for what it named: somebody changes a note in between, and the agent asks again', async () => {
  const r = await autoRun()
  const call = gateOf(r.w)
  const agent = r.w.agent('ana', EDITS)
  const held = await answer(call(agent, r.last._id))
  r.w.slates.personEdit(r.mapId, [{ kind: 'update_nodes', target: { ids: [id('api')] }, changes: { text: 'Payments API' } }])
  const was = structuredClone(r.w.projects.slates.get(r.mapId))
  assert.equal((await answer(call(agent, r.last._id, { confirm: held.details.confirmationId }))).code, 'confirmation_invalid')
  assert.deepEqual(r.w.projects.slates.get(r.mapId), was)
  const again = await answer(call(agent, r.last._id))
  await call(agent, r.last._id, { confirm: again.details.confirmationId })
  assert.equal(r.note('api').text, 'Payments API')
})

test('an agent leaves a note whose updates somebody stopped, and asks again when that happens after the agreement', async () => {
  const r = await autoRun()
  const call = gateOf(r.w)
  const agent = r.w.agent('ana', EDITS)
  const held = await answer(call(agent, r.last._id))
  await r.w.service.makeMine(r.ana, r.w.projects.slates.get(r.mapId).shareId, id('cache'))
  const was = structuredClone(r.w.projects.slates.get(r.mapId))
  assert.equal((await answer(call(agent, r.last._id, { confirm: held.details.confirmationId }))).code, 'confirmation_invalid')
  assert.deepEqual(r.w.projects.slates.get(r.mapId), was)
  const again = await answer(call(agent, r.last._id))
  assert.match(again.details.reasons[0].rules.join(' '), /Stays: .*\(1\)\./)
  await call(agent, r.last._id, { confirm: again.details.confirmationId })
  assert.ok(r.note('cache'))
  assert.equal(r.note('api').text, 'api')
})

test('an agreement holds only for the notes it was given for: as many others in their place, and the agent asks again', async () => {
  const r = await autoRun()
  r.graph.nodes = [...r.graph.nodes, { key: 'k1', text: 'k1' }, { key: 'k2', text: 'k2' }]
  r.last = await r.run()
  const call = gateOf(r.w)
  const agent = r.w.agent('ana', EDITS)
  const { shareId } = r.w.projects.slates.get(r.mapId)
  await r.w.service.makeMine(r.ana, shareId, id('k1'))
  const held = await answer(call(agent, r.last._id))
  await r.w.service.keepUpdating(r.ana, shareId, id('k1'))
  await r.w.service.makeMine(r.ana, shareId, id('k2'))
  const was = structuredClone(r.w.projects.slates.get(r.mapId))
  assert.equal((await answer(call(agent, r.last._id, { confirm: held.details.confirmationId }))).code, 'confirmation_invalid')
  assert.deepEqual(r.w.projects.slates.get(r.mapId), was, 'nothing was changed')
  const again = await answer(call(agent, r.last._id))
  assert.deepEqual(again.details.reasons[0].rules, held.details.reasons[0].rules, 'the same counts, other notes')
  await call(agent, r.last._id, { confirm: again.details.confirmationId })
  assert.ok(!r.note('k1') && r.note('k2'))
})

test('an agreement holds only for what happens to each note: less of the same note goes back, and the agent asks again', async () => {
  const r = await autoRun()
  // the run changed two things of one note; somebody then changes one of them
  const action = await r.w.slates.actions.findOne({ _id: r.last.changes.find((row) => row.slateId === r.mapId && row.actionId).actionId })
  const item = action.items.find((one) => one.kind === 'update' && one.nodeId === id('api'))
  r.w.slates.personEdit(r.mapId, [{ kind: 'update_nodes', target: { ids: [id('api')] }, changes: { opacity: 0.5 } }])
  item.changes.opacity = 0.5
  item.undo[0].changes.opacity = 1
  await r.w.slates.actions.updateOne({ _id: action._id }, { $set: { items: action.items } })
  const call = gateOf(r.w)
  const agent = r.w.agent('ana', EDITS)
  const held = await answer(call(agent, r.last._id))
  r.w.slates.personEdit(r.mapId, [{ kind: 'update_nodes', target: { ids: [id('api')] }, changes: { opacity: 0.7 } }])
  const was = structuredClone(r.w.projects.slates.get(r.mapId))
  assert.equal((await answer(call(agent, r.last._id, { confirm: held.details.confirmationId }))).code, 'confirmation_invalid')
  assert.deepEqual(r.w.projects.slates.get(r.mapId), was, 'nothing was changed')
})

test('an agreement still holds when somebody changes a note the run never touched', async () => {
  const r = await autoRun()
  const call = gateOf(r.w)
  const agent = r.w.agent('ana', EDITS)
  const held = await answer(call(agent, r.last._id))
  r.w.slates.personEdit(r.mapId, [{ kind: 'update_nodes', target: { ids: [id('db')] }, changes: { text: 'Our database' } }])
  await call(agent, r.last._id, { confirm: held.details.confirmationId })
  assert.equal(r.note('api').text, 'api')
  assert.equal(r.note('db').text, 'Our database')
})

test('a note of the same id whose updates somebody stopped on another slate does not hold this one back', async () => {
  const r = await autoRun()
  const [row] = await r.w.store.notes.find({ slateId: r.mapId, noteId: id('cache') }).toArray()
  await r.w.store.notes.insertOne({ ...row, _id: 'elsewhere', slateId: 'another-slate', owner: 'person', personProps: ['claimed'] })
  await r.w.service.undoRun(r.ana, r.last._id)
  assert.equal(r.note('cache'), undefined)
})

test('one agreement, one undo: not twice, not at once, not for another run', async () => {
  const r = await autoRun()
  const call = gateOf(r.w)
  const agent = r.w.agent('ana', EDITS)
  r.graph.nodes = [...r.graph.nodes, { key: 'queue', text: 'queue' }]
  const other = await r.run()
  const { details } = await answer(call(agent, r.last._id))
  const was = structuredClone(r.w.projects.slates.get(r.mapId))
  assert.equal((await answer(call(agent, other._id, { confirm: details.confirmationId }))).code, 'confirmation_invalid')
  assert.deepEqual(r.w.projects.slates.get(r.mapId), was)
  const again = await answer(call(agent, other._id))
  const both = await Promise.all([1, 2].map(() => answer(call(agent, other._id, { confirm: again.details.confirmationId }))))
  assert.equal(both.filter((one) => one.status === 200 || one.body?.undone).length, 1, JSON.stringify(both.map((one) => one.code || one.body)))
  const after = structuredClone(r.w.projects.slates.get(r.mapId))
  assert.ok((await answer(call(agent, other._id, { confirm: again.details.confirmationId }))) instanceof Error)
  assert.deepEqual(r.w.projects.slates.get(r.mapId), after)
})

test('the run\'s page says who undid it: a person, or which agent for whom', async () => {
  const r = await autoRun()
  r.w.projects.share(r.drive, 'max', 'manager')
  await r.w.service.undoRun({ ...r.w.agent('ana', EDITS), tokenName: 'Helper' }, r.last._id)
  const says = async (userId, runId = r.last._id) => (await r.w.service.undoPlan(r.w.person(userId), runId)).words
  assert.equal(await says('ana'), 'Helper, an agent, undid this run for you.')
  assert.equal(await says('max'), 'Helper, an agent, undid this run for Ana.')
  const s = await autoRun()
  await s.w.service.undoRun(s.ana, s.last._id)
  assert.equal((await s.w.service.undoPlan(s.ana, s.last._id)).words, 'You undid this run.')
})

test('what goes back could not be read: the call is held, never saved without the agreement', async () => {
  const r = await autoRun()
  const was = structuredClone(r.w.projects.slates.get(r.mapId))
  const real = r.w.service.peekUndoRun
  r.w.service.peekUndoRun = async () => { throw new Error('the database is away') }
  const held = await answer(gateOf(r.w)(r.w.agent('ana', EDITS), r.last._id))
  r.w.service.peekUndoRun = real
  assert.equal(held.code, 'confirmation_required')
  assert.deepEqual(r.w.projects.slates.get(r.mapId), was)
})

test('later runs leave alone what an agent took back for its person', async () => {
  const r = await autoRun()
  await r.w.service.undoRun(r.w.agent('ana', EDITS), r.last._id)
  await r.run()
  assert.equal(r.note('cache'), undefined)
  assert.equal(r.note('api').text, 'api')
})

test('who may not: each is refused before any agreement, with a plain sentence, and nothing changes', async () => {
  const r = await autoRun()
  const call = gateOf(r.w)
  r.w.projects.share(r.drive, 'ed', 'editor')
  r.w.projects.share(r.drive, 'max', 'manager')
  const agent = (userId, more = {}) => ({ ...r.w.agent(userId, EDITS), ...more })
  r.w.suggestOnly.add('tok_suggests')
  const no = async (who, status, code) => {
    const was = structuredClone(r.w.projects.slates.get(r.mapId))
    for (const ask of [() => r.w.service.undoRun(who, r.last._id), ...(who.kind === 'agent' ? [() => call(who, r.last._id)] : [])]) {
      const error = await answer(ask())
      assert.deepEqual([error.status, error.code], [status, code], error.message)
      assert.ok(error.message.length > 20)
    }
    assert.deepEqual(r.w.projects.slates.get(r.mapId), was, 'nothing was changed')
  }
  await no(agent('ed'), 403, 'forbidden')
  await no(agent('zoe'), 404, 'not_found')
  await no(agent('ana', { tokenId: 'tok_suggests' }), 403, 'suggests_only')
  await no({ ...agent('ana'), scopes: ['recipes:read', 'recipes:write', 'recipes:run'] }, 403, 'insufficient_scope')
  const noRecipes = { ...agent('ana'), scopes: ['recipes:read', 'slates:read', 'slates:write'] }
  assert.equal((await answer(call(noRecipes, r.last._id))).code, 'insufficient_scope', 'the recipes\' own permission is needed too')
  await no(agent('ana', { builtin: 'recipe', direct: true }), 403, 'people_only')
  await no(agent('ana', { firstParty: 'zapier', onlyActions: ['recipes.undoRun'] }), 403, 'people_only')
  // a guest's, a student's or a turned-off account: neither the person nor their agent
  r.w.notOwn.add('max')
  await no(r.w.person('max'), 403, 'account_required')
  await no(agent('max'), 403, 'account_required')
  assert.equal((await r.w.service.undoPlan(r.w.person('max'), r.last._id)).state, 'hidden')
  r.w.notOwn.clear()
  r.w.viewOnly.add(r.mapId)
  await no(agent('max'), 403, 'edit_role_required')
  r.w.viewOnly.clear()
  const held = await answer(call(agent('max'), r.last._id))
  await call(agent('max'), r.last._id, { confirm: held.details.confirmationId })
  assert.deepEqual(shape(r.nodes()), shape(r.before), 'a manager\'s agent may')
})

test('the window says until when a run can be undone', async () => {
  const r = await autoRun()
  const plan = await r.w.service.undoPlan(r.ana, r.last._id)
  const ends = (await r.w.slates.actions.find({ runId: r.last._id }).toArray()).map((a) => +new Date(a.expiresAt))
  assert.equal(+new Date(plan.until), Math.min(...ends))
  const words = undoRunWords(plan)
  const day = new Date(plan.until).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
  assert.deepEqual(words.later, ['Later runs leave the notes you take back alone.', `You can undo this run until ${day}.`])
  assert.match(words.back[0].text, /put back as it was/)
})

// ---- the whole way in the app ----------------------------------------------------------------

function appWorld(t, { grants = [], roles = {} } = {}) {
  const w = makeExecWorld({ grants })
  t.after(() => w.close())
  let n = 0
  const actions = createMemoryDb().agentSuggestions
  w.deps.suggestions = createSuggestionStore({ collection: actions, controls: memoryCollection(), identify: w.presence.identify, applyPlan: async () => { throw new Error('not used') }, findName: async () => 'Ada', newId: () => `s${++n}` })
  w.deps.agentOptions = { editDirectly: () => true }
  w.deps.resolveSlateForUser = async (shareId, userId) => { const slate = w.slate(shareId); return slate ? { slate, canRead: true, canEdit: slate.userId === userId } : null }
  const save = (who, operations) => w.registry.run(who, 'slates.applyOperations', { shareId: 'demo', expectedRevision: w.slate('demo').revision ?? 0, mode: 'save', plan: { message: 'Edit', operations } })
  const runs = createMemoryDb().recipeRuns
  const taken = []
  const undoer = createRunUndo({
    takenNotes: async () => taken,
    runs, findAction: (slateId, actionId) => actions.findOne({ _id: actionId, slateId }),
    slateOf: slateForUndo({ read: async () => ({ shareId: 'demo', name: 'Demo', slate: w.slate('demo') }), deps: w.deps, roleFor: async (userId) => roles[userId] || null, mayUndoFor }),
    undoWork: (principal, choice) => undoAgentWork(principal, choice, { deps: w.deps, now: () => new Date() }),
    applyPreview: (slate, plan) => applyPlanToJSON(slate, plan, { requireMatches: false }).slate,
  })
  return { w, actions, save, runs, undoer, taken, ids: () => w.slate('demo').nodes.map((node) => node.options.id) }
}
const adds = (name) => [{ kind: 'add_nodes', count: 1, ids: [name], shape: 'rectangle', text: name, x: 900, y: 900 }]
const owner = { kind: 'person', userId: 'owner', tokenId: null, scopes: ['slates:read', 'slates:write'] }

test('in the app: the run\'s note goes, and the later edits of a person and of an agent of theirs stay', async (t) => {
  const { w, actions, save, runs, undoer, ids } = appWorld(t)
  const recipe = recipePrincipal({ _id: 'inst1', ownerId: 'owner', recipeId: 'tg' }, 'run1', { agentName: 'Cartographer' }, { direct: true })
  const agent = await w.principalFor(['slates:read', 'slates:write', 'recipes:write'])
  await w.deps.suggestions.setMode(w.slate('demo')._id, (await w.presence.identify(agent, w.slate('demo'))).agentId, 'direct')
  const was = ids()
  const { body } = await save(recipe, adds('recipes'))
  await save(agent, adds('agents'))
  await applyToCanvas(owner, { plan: { message: 'Mine', operations: adds('mine') }, expectedRevision: w.slate('demo').revision }, { deps: w.deps, mode: 'save', now: () => new Date(), idempotencyKey: null, resource: w.slate('demo') })
  const action = await actions.findOne({ slateId: w.slate('demo')._id, runId: 'run1', mode: 'direct', 'items.revision': body.revision })
  assert.ok(action, 'the save is filed under its run and revision, as meteor.js looks it up')
  const run = { _id: 'run1', state: 'done', changes: [{ slateId: w.slate('demo')._id, outcome: 'saved', actionId: action._id }] }
  await runs.insertOne(run)
  // the recipe itself never takes work back, and an agent people let only suggest doesn't either
  const as = (who) => undoAgentWork(who, { shareId: 'demo', actionId: action._id }, { deps: w.deps, now: () => new Date() })
  await assert.rejects(as(recipe), { code: 'people_only' })
  const back = await w.principalFor(['slates:read', 'slates:write'])
  await w.deps.suggestions.setMode(w.slate('demo')._id, (await w.presence.identify(back, w.slate('demo'))).agentId, 'suggest', owner)
  await assert.rejects(as(back), { code: 'suggests_only' })
  assert.equal((await undoer.look({ ...owner, userId: 'stranger' }, run)).state, 'hidden')
  assert.deepEqual((await undoer.look(owner, run)).slates, [{ slateId: w.slate('demo')._id, shareId: 'demo', name: 'Demo', added: 1, changed: 0, removed: 0, lines: 0 }])
  assert.deepEqual(ids(), [...was, 'recipes', 'agents', 'mine'], 'looking changes nothing')
  await undoer.undo(owner, run)
  assert.deepEqual(ids(), [...was, 'agents', 'mine'])
  await assert.rejects(undoer.undo(owner, await runs.findOne({ _id: 'run1' })), { code: 'already_undone' })
  assert.deepEqual(ids(), [...was, 'agents', 'mine'])
})

test('in the app: a note of the run whose updates somebody stopped stays, whether the run made it or changed it', async (t) => {
  const { w, actions, save, runs, undoer, taken, ids } = appWorld(t)
  const recipe = recipePrincipal({ _id: 'inst1', ownerId: 'owner', recipeId: 'tg' }, 'run1', { agentName: 'Cartographer' }, { direct: true })
  await save(recipe, [...adds('one'), ...adds('two')])
  await save(recipe, [{ kind: 'update_nodes', target: { ids: ['one'] }, changes: { text: 'renamed' } }])
  const filed = await actions.find({ runId: 'run1' }).toArray()
  const run = { _id: 'run1', state: 'done', changes: filed.map((action) => ({ slateId: w.slate('demo')._id, outcome: 'saved', actionId: action._id })) }
  await runs.insertOne(run)
  taken.push('one')
  assert.deepEqual((await undoer.look(owner, run)).stays, [{ kind: 'changed', count: 2 }])
  await undoer.undo(owner, run)
  assert.ok(ids().includes('one') && !ids().includes('two'))
  assert.equal(w.slate('demo').nodes.find((n) => n.options.id === 'one').options.text, 'renamed')
})

test('in the app: a slate that changed at that moment is said plainly, and the next press goes on', async (t) => {
  const { w, actions, save, runs, undoer, ids } = appWorld(t)
  const recipe = recipePrincipal({ _id: 'inst1', ownerId: 'owner', recipeId: 'tg' }, 'run1', { agentName: 'Cartographer' }, { direct: true })
  await save(recipe, adds('one'))
  await save(recipe, adds('two'))
  const filed = await actions.find({ runId: 'run1' }).toArray()
  const run = { _id: 'run1', state: 'done', changes: filed.map((a) => ({ slateId: a.slateId, outcome: 'saved', actionId: a._id })) }
  await runs.insertOne(run)
  const { save: stored } = w.deps.saveCore
  let saves = 0
  w.deps.saveCore = { ...w.deps.saveCore, save: (...args) => { saves += 1; if (saves === 2) throw Object.assign(new Error('changed'), { code: 'slate_changed' }); return stored(...args) } }
  await assert.rejects(undoer.undo(owner, run), { status: 409, code: 'slate_changed', message: /take back the rest/ })
  assert.deepEqual([ids().includes('one'), ids().includes('two')], [true, false])
  await undoer.undo(owner, await runs.findOne({ _id: 'run1' }))
  assert.equal(ids().includes('one'), false)
})

test('in the app: an agent nobody set takes back the run\'s note and no more; what a person chose for agents holds', async (t) => {
  const { w, actions, save, runs, undoer, ids } = appWorld(t)
  w.deps.agentOptions = { editDirectly: () => false } // as a server is by default: every agent's own edits are suggestions
  const slateId = w.slate('demo')._id
  const recipe = recipePrincipal({ _id: 'inst1', ownerId: 'owner', recipeId: 'tg' }, 'run1', { agentName: 'Cartographer' }, { direct: true })
  const agent = { ...(await w.principalFor(['slates:read', 'slates:write', 'recipes:write'])), tokenName: 'Helper' }
  const { agentId, label } = await w.presence.identify(agent, w.slate('demo'))
  const was = ids()
  await save(recipe, adds('recipes'))
  const run = { _id: 'run1', state: 'done', changes: [{ slateId, outcome: 'saved', actionId: (await actions.findOne({ runId: 'run1' }))._id }] }
  await runs.insertOne(run)
  const no = (who, status, code) => assert.rejects(undoer.undo(who, run), { status, code, message: /The person can press Undo this run themselves.*Nothing was changed\.$/ })
  const { suggestions } = w.deps
  await suggestions.setMode(slateId, agentId, 'suggest', owner)
  await no(agent, 403, 'suggests_only')
  await suggestions.setMode(slateId, agentId, 'direct', owner)
  assert.deepEqual((await suggestions.controlsOf(slateId)).suggestOnly, {}, 'let edit again: the choice is gone')
  await no({ ...agent, onlyOwnerSees: true }, 403, 'suggests_only')
  await no({ ...agent, suggest: true }, 403, 'suggests_only')
  await suggestions.pause(slateId, true, owner)
  await no(agent, 423, 'agents_paused')
  await suggestions.pause(slateId, false, owner)
  w.deps.outsideAgentsRefused = async () => true
  await no(agent, 403, 'agents_off')
  w.deps.outsideAgentsRefused = async () => false
  assert.deepEqual(ids(), [...was, 'recipes'])
  await undoer.undo(agent, run)
  assert.deepEqual(ids(), was)
  // the slate's history and the run say which agent did it, and for whom
  const action = await actions.findOne({ runId: 'run1' })
  assert.equal(action.undoneBy, `${label}, for Ada`)
  const done = await runs.findOne({ _id: 'run1' })
  assert.deepEqual([done.undoneBy, done.undoneByAgent], ['owner', 'Helper'])
  const entry = w.runs.at(-1)
  assert.deepEqual([entry.userId, entry.tokenId], ['owner', agent.tokenId])
})

test('in the app: the edit right is a person\'s own, never only a public link\'s', async (t) => {
  const link = { slateId: 'slate-5', type: 'public', slateAccessPermissionId: 'EDIT' }
  const { w } = appWorld(t, { grants: [link, { slateId: 'slate-5', type: 'public', userId: 'named', accessKey: 'k1', slateAccessPermissionId: 'EDIT' }] })
  w.deps.resolveSlateForUser = async (shareId) => ({ slate: w.slate(shareId), canRead: true, canEdit: true }) // the link opens it for editing
  w.slate('open').projectId = 'p1'
  const slateOf = slateForUndo({ read: async () => ({ shareId: 'open', name: 'Open', slate: w.slate('open') }), deps: w.deps, roleFor: async (userId) => (userId === 'editor' ? 'editor' : null), mayUndoFor: async () => null })
  for (const [userId, may] of [['owner', true], ['named', true], ['editor', true], ['passer-by', false]])
    for (const kind of ['person', 'agent']) assert.equal((await slateOf({ kind, userId }, 'slate-5')).canEdit, may, `${kind} ${userId}`)
})
