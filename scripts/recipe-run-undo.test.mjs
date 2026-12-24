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
import { undoAgentWork } from '../web/app/server/actions/agent-suggestions.mjs'
import { applyToCanvas } from '../web/app/server/actions/slate-operations.mjs'
import { createRunUndo } from '../enterprise/server/recipes/run-undo.mjs'
import { recipePrincipal } from '../enterprise/server/recipes/principal.mjs'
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
  await refusedAndUntouched(r, r.w.agent('ana'), { status: 403, code: 'people_only', message: /Only a person.*Nothing was changed\./ })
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

// ---- the whole way in the app ----------------------------------------------------------------

function appWorld(t) {
  const w = makeExecWorld()
  t.after(() => w.close())
  let n = 0
  const actions = createMemoryDb().agentSuggestions
  w.deps.suggestions = createSuggestionStore({ collection: actions, controls: memoryCollection(), identify: w.presence.identify, applyPlan: async () => { throw new Error('not used') }, findName: async () => 'Ada', newId: () => `s${++n}` })
  w.deps.agentOptions = { editDirectly: () => true }
  w.deps.resolveSlateForUser = async (shareId, userId) => { const slate = w.slate(shareId); return slate ? { slate, canRead: true, canEdit: slate.userId === userId } : null }
  const save = (who, operations) => w.registry.run(who, 'slates.applyOperations', { shareId: 'demo', expectedRevision: w.slate('demo').revision ?? 0, mode: 'save', plan: { message: 'Edit', operations } })
  const runs = createMemoryDb().recipeRuns
  const undoer = createRunUndo({
    runs, findAction: (slateId, actionId) => actions.findOne({ _id: actionId, slateId }),
    slateOf: async (principal) => ({ shareId: 'demo', name: 'Demo', canEdit: w.slate('demo').userId === principal.userId, slate: w.slate('demo') }),
    undoWork: (principal, choice) => undoAgentWork(principal, choice, { deps: w.deps, now: () => new Date() }),
    applyPreview: (slate, plan) => applyPlanToJSON(slate, plan, { requireMatches: false }).slate,
  })
  return { w, actions, save, runs, undoer, ids: () => w.slate('demo').nodes.map((node) => node.options.id) }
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
  // what an agent of theirs may not do, whichever way it asks
  await assert.rejects(undoAgentWork(agent, { shareId: 'demo', actionId: action._id }, { deps: w.deps, now: () => new Date() }), { code: 'people_only' })
  assert.equal((await undoer.look({ ...owner, userId: 'stranger' }, run)).state, 'hidden')
  assert.deepEqual((await undoer.look(owner, run)).slates, [{ slateId: w.slate('demo')._id, name: 'Demo', added: 1, changed: 0, removed: 0, lines: 0 }])
  assert.deepEqual(ids(), [...was, 'recipes', 'agents', 'mine'], 'looking changes nothing')
  await undoer.undo(owner, run)
  assert.deepEqual(ids(), [...was, 'agents', 'mine'])
  await assert.rejects(undoer.undo(owner, await runs.findOne({ _id: 'run1' })), { code: 'already_undone' })
  assert.deepEqual(ids(), [...was, 'agents', 'mine'])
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
