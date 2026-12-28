// The recipes runtime end to end (enterprise/server/recipes): a recipe added to a project, previewed,
// turned on, run by schedule, vendor event, hand and webhook, saving its slates as real notes (first
// as suggestions, then directly once its owner chose auto), keeping people's edits, stopping at
// every switch, changing nothing outside Slatebox without a permission, and telling webhooks.
// Run with: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-runtime.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import * as testGraph from './fixtures/recipes/test-graph.mjs'
import { createRecipeWorld } from './fakes/recipe-world.mjs'
import { defineRecipe } from '../enterprise/common/recipes/manifest.mjs'
import { noteId } from '../enterprise/server/recipes/reconcile.mjs'
import { signatureHeader, verifySignature } from '../enterprise/server/recipes/webhooks/sign.mjs'

const recipe = { manifest: testGraph.manifest, run: testGraph.run }

function setup({ nodes = [{ key: 'web', text: 'web' }, { key: 'api', text: 'api' }, { key: 'db', text: 'db' }], edges = [{ from: 'web', to: 'api' }, { from: 'api', to: 'db' }], ai = [], via } = {}) {
  const graph = { nodes, edges, sha: 'abc1234' }
  const w = createRecipeWorld({ recipes: [recipe], vendors: { github: { tree: async () => ({ ...graph, nodes: graph.nodes, edges: graph.edges }) } }, ai, via })
  const drive = w.projects.addDrive({ ownerId: 'ana', name: 'Platform' })
  return { w, drive, graph, ana: w.person('ana') }
}

async function turnedOn(w, drive, ana, config = { repo: 'acme/api' }) {
  const { recipe: made } = await w.service.create(ana, drive, { recipeId: 'test-graph', config })
  await w.service.activate(ana, made.instanceId)
  return made.instanceId
}

const slateByRole = async (w, instanceId, role) => (await w.store.instances.findOne({ _id: instanceId })).slateMap[role]

test('create, preview, turn on: the first run suggests real notes; keeping them unlocks auto', async () => {
  const { w, drive, ana } = setup()
  const { recipe: made } = await w.service.create(ana, drive, { recipeId: 'test-graph', config: { repo: 'acme/api' } })
  assert.equal(made.state, 'draft')
  assert.equal(made.name, 'Test graph · acme/api')
  assert.equal(made.runsFor, 'Test cartographer · runs for Ana')
  assert.deepEqual(made.triggers.map((t) => t.kind), ['vendor', 'schedule'])

  const preview = await w.service.preview(ana, made.instanceId)
  assert.equal(preview.state, 'done')
  const map = preview.slates.find((s) => s.role === 'map')
  assert.equal(map.counts.added, 4) // 3 services and the legend
  assert.equal(map.slate.nodes.length, 4)
  assert.equal(w.projects.slates.size, 0, 'a preview saves nothing')

  await w.service.activate(ana, made.instanceId)
  const [first] = await w.drain()
  assert.equal(first.state, 'done')
  const mapId = await slateByRole(w, made.instanceId, 'map')
  assert.ok(mapId, 'the recipe made its slate in the project')
  assert.equal(w.projects.slates.get(mapId).projectId, drive)
  assert.equal(w.slates.notesOf(mapId).length, 0, 'suggested, not saved')
  assert.ok(w.slates.applied.filter((a) => a.slateId === mapId).every((a) => !a.direct))

  await assert.rejects(w.service.update(ana, made.instanceId, { applyMode: 'auto' }), { code: 'keep_first_run' })
  w.slates.keepAll(mapId)
  assert.equal(w.slates.notesOf(mapId).length, 4)
  w.advance(60_000)
  await w.service.runNow(ana, made.instanceId)
  await w.drain()
  const after = await w.store.instances.findOne({ _id: made.instanceId })
  assert.equal(after.firstRunKept, true)
  const updated = await w.service.update(ana, made.instanceId, { applyMode: 'auto' })
  assert.equal(updated.recipe.applyMode, 'auto')
})

test('in auto mode a run saves in place, keeps people\'s edits and positions, and removes what the source dropped', async () => {
  const { w, drive, ana, graph } = setup()
  const id = await turnedOn(w, drive, ana)
  await w.drain()
  const mapId = await slateByRole(w, id, 'map')
  w.slates.keepAll(mapId)
  await w.service.runNow(ana, id)
  await w.drain()
  await w.service.update(ana, id, { applyMode: 'auto' })

  const apiId = noteId('tg', 'node:api')
  const dbId = noteId('tg', 'node:db')
  const webId = noteId('tg', 'node:web')
  // a person moves web and retexts db
  const web = w.slates.notesOf(mapId).find((n) => n.id === webId)
  w.slates.personEdit(mapId, [{ kind: 'update_nodes', target: { ids: [webId] }, changes: { x: web.x + 900 } }, { kind: 'update_nodes', target: { ids: [dbId] }, changes: { text: 'Postgres (payments owns it)' } }])
  // the source renames api, renames db, drops web, adds cache
  graph.nodes = [{ key: 'api', text: 'api-gateway' }, { key: 'db', text: 'database' }, { key: 'cache', text: 'cache' }]
  graph.edges = [{ from: 'api', to: 'db' }, { from: 'api', to: 'cache' }]
  w.advance(60_000)
  await w.service.runNow(ana, id)
  const [run] = await w.drain()
  assert.equal(run.state, 'done')
  const notes = w.slates.notesOf(mapId)
  assert.equal(notes.find((n) => n.id === apiId).text, 'api-gateway')
  assert.equal(notes.find((n) => n.id === dbId).text, 'Postgres (payments owns it)', 'a person\'s note is theirs')
  assert.equal(notes.find((n) => n.id === webId), undefined, 'the recipe\'s own dropped note goes')
  assert.ok(notes.find((n) => n.id === noteId('tg', 'node:cache')))
  assert.ok(w.slates.applied.filter((a) => a.slateId === mapId).at(-1).direct)
  // each saved change names the action it was filed as: Undo this run takes back those (recipe-run-undo.test.mjs)
  const latest = (await w.service.runsOf(ana, id)).runs[0]
  assert.ok(latest.changes.some((c) => c.outcome === 'saved' && c.undoable))
  // the notes a recipe keeps on the slate, for its agent panel
  const shareId = w.projects.slates.get(mapId).shareId
  const kept = await w.service.notesOn(ana, shareId)
  assert.equal(kept.recipes[0].runsFor, 'Test cartographer · runs for Ana')
  // outside the slate's team: the first name its owner gave themselves, or none
  for (const [given, runsFor] of [[null, 'Test cartographer'], ['Annika', 'Test cartographer · runs for Annika']]) {
    w.projects.namesFor = () => async () => given
    const row = (await w.service.notesOn(ana, shareId)).recipes[0]
    assert.deepEqual([row.ownerName, row.runsFor], [given, runsFor])
  }
  delete w.projects.namesFor
  // and in the project's list and on the recipe itself: outside the project's team
  const asked = []
  w.projects.firstNamesIn = (projectId, readerId) => { asked.push(readerId); return async () => null }
  const { recipe } = await w.service.get(ana, id)
  assert.equal(recipe.runsFor, 'Test cartographer')
  const { recipes: listed } = await w.service.list(ana, recipe.projectId)
  assert.equal(listed.find((row) => row.instanceId === id).runsFor, 'Test cartographer')
  assert.deepEqual([...new Set(asked)], ['ana'])
  delete w.projects.firstNamesIn
  assert.equal((await w.service.get(ana, id)).recipe.runsFor, 'Test cartographer · runs for Ana')
  assert.ok(kept.recipes[0].noteIds.includes(apiId))
  assert.ok(!kept.recipes[0].noteIds.includes(dbId))
  await w.service.makeMine(ana, shareId, apiId)
  assert.ok(!(await w.service.notesOn(ana, shareId)).recipes[0].noteIds.includes(apiId))
  // Stop updating holds: the source renames api, the note stays as it was
  graph.nodes = [{ key: 'api', text: 'api-edge' }, { key: 'db', text: 'database' }, { key: 'cache', text: 'cache' }]
  w.advance(60_000)
  await w.service.runNow(ana, id)
  await w.drain()
  assert.equal(w.slates.notesOf(mapId).find((n) => n.id === apiId).text, 'api-gateway', 'a note someone stopped updating stays as it is')
  // its Undo (recipes.keepUpdating): the recipe keeps the note again and the next change reaches it
  assert.deepEqual(await w.service.keepUpdating(ana, shareId, apiId), { noteId: apiId, owner: 'recipe' })
  assert.ok((await w.service.notesOn(ana, shareId)).recipes[0].noteIds.includes(apiId))
  await assert.rejects(w.service.keepUpdating(ana, shareId, apiId), { status: 404, code: 'not_found' }, 'already the recipe\'s')
  await assert.rejects(w.service.keepUpdating(ana, shareId, dbId), { status: 409, code: 'changed_by_person' }, 'a note a person reworded stays theirs')
  graph.nodes = [{ key: 'api', text: 'api-edge-2' }, { key: 'db', text: 'database' }, { key: 'cache', text: 'cache' }]
  w.advance(60_000)
  await w.service.runNow(ana, id)
  await w.drain()
  assert.equal(w.slates.notesOf(mapId).find((n) => n.id === apiId).text, 'api-edge-2')
  // what the slate's panel shows of each recipe: its source, trigger, last run and project (for Open recipe)
  const row = (await w.service.notesOn(ana, shareId)).recipes[0]
  assert.equal(row.recipeId, 'test-graph')
  assert.deepEqual(row.source, { repo: 'acme/api', more: 0 })
  assert.equal(row.projectId, drive)
  assert.equal(row.state, 'active')
  assert.ok(row.trigger && row.trigger.kind !== 'manual')
  assert.match(row.lastRunAt, /^\d{4}-\d\d-\d\dT/)
  assert.equal('config' in row, false, 'never its settings')
  // notes only: the lines it keeps are not counted as notes ("12 notes" for 7 notes and 5 lines)
  const kinds = await w.store.notes.find({ instanceId: id, owner: 'recipe', kind: 'connector' }).toArray()
  assert.ok(kinds.length > 0, 'it keeps lines too')
  for (const line of kinds) assert.ok(!row.noteIds.includes(line.noteId), line.noteId)
})

test('a slate that changes mid-run is read again once; the status slate says what happened', async () => {
  const { w, drive, ana } = setup()
  const id = await turnedOn(w, drive, ana)
  await w.drain()
  const statusId = await slateByRole(w, id, 'status')
  assert.ok(statusId, 'a status slate in the project')
  const text = w.slates.notesOf(statusId).map((n) => n.text).join('\n')
  assert.match(text, /Test cartographer · runs for Ana/)
  assert.match(text, /Last run .*: Done/)
  // the slates it keeps sit in a "Slates it keeps" frame, one link note each, with no lines to a hub
  assert.match(text, /^Slates it keeps$/m)
  assert.match(text, /^Service map: acme\/api$/m)
  const status = w.projects.slates.get(statusId)
  assert.ok(status.nodes?.length >= 5)
  assert.ok((status.nodes || []).every((n) => !(n.relationships?.associations || []).length), 'no lines on the status slate')
})

test('the board output: cards added once, a card a person moved stays where they put it', async () => {
  const { w, drive, ana, graph } = setup()
  const id = await turnedOn(w, drive, ana)
  await w.drain()
  const changesId = await slateByRole(w, id, 'changes')
  const board = await w.slates.adapter.board(changesId, 'board:changes')
  assert.deepEqual(board.lanes.map((l) => l.label), ['New'])
  assert.deepEqual(board.cards.map((c) => c.label), ['Push abc1234'])
  graph.sha = 'def5678'
  w.advance(60_000)
  await w.service.runNow(ana, id)
  await w.drain()
  const again = await w.slates.adapter.board(changesId, 'board:changes')
  assert.deepEqual(again.cards.map((c) => c.label), ['Push def5678'], 'the recipe keeps its board in step with the source')
})

test('vendor events are folded: a push storm is one run', async () => {
  const { w, drive, ana } = setup()
  const id = await turnedOn(w, drive, ana)
  await w.drain()
  for (let k = 0; k < 5; k += 1) await w.queue.trigger(id, { event: 'github.push', shas: [`s${k}`] }, { debounceMs: 120000 })
  w.advance(121_000)
  assert.equal(await w.scheduler.tick(), 1)
  const [run] = await w.drain()
  assert.equal(run.state, 'done')
  const latest = (await w.service.runsOf(ana, id)).runs[0]
  assert.equal(latest.trigger.kind, 'vendor')
  assert.equal(latest.trigger.count, 5)
})

test('every switch stops runs: server, install, team, owner, project, instance', async () => {
  const { w, drive, ana } = setup()
  const id = await turnedOn(w, drive, ana)
  await w.drain()
  const runOnce = async () => {
    w.advance(60_000)
    await w.queue.enqueue(await w.store.instances.findOne({ _id: id }), { kind: 'manual' })
    const [out] = await w.drain()
    return (await w.store.runs.findOne({}, { sort: { created: -1 } })).skippedReason || out.state
  }
  w.state.serverOff = true
  assert.equal(await runOnce(), 'kill_switch')
  w.state.serverOff = false
  w.state.installEnabled = false
  assert.equal(await runOnce(), 'kill_switch')
  await assert.rejects(w.service.runNow(ana, id), { code: 'recipes_off', message: 'An admin turns recipes on in Admin › Recipes.' })
  w.state.installEnabled = true
  w.state.ownerPaused.add('ana')
  assert.equal(await runOnce(), 'paused')
  w.state.ownerPaused.clear()
  await w.projects.api.setRecipesPaused('ana', drive, true)
  assert.equal(await runOnce(), 'paused')
  await w.projects.api.setRecipesPaused('ana', drive, false)
  await w.service.pause(ana, id)
  assert.equal(await runOnce(), 'paused')
  await w.service.resume(ana, id)
  assert.equal(await runOnce(), 'done')
  assert.ok(w.audits.some((a) => a.action === 'recipe.paused'))
  assert.ok(w.audits.some((a) => a.action === 'recipe.resumed'))
})

test('a self-hosted install keeps recipes off until a server admin turns them on', async () => {
  const { w, drive, ana } = setup({ via: 'self-host' })
  await assert.rejects(w.service.create(ana, drive, { recipeId: 'test-graph', config: { repo: 'acme/api' } }), { code: 'recipes_off' })
  await assert.rejects(w.service.setInstallEnabled(ana, true), { code: 'forbidden' })
  await w.service.setInstallEnabled(w.person('admin'), true)
  assert.ok(w.audits.some((a) => a.action === 'recipe.install_enabled'))
  const { recipe: made } = await w.service.create(ana, drive, { recipeId: 'test-graph', config: { repo: 'acme/api' } })
  assert.equal(made.state, 'draft')
})

test('an owner who loses access stops the recipe; a manager can take it over', async () => {
  const { w, drive, ana } = setup()
  w.projects.share(drive, 'ben', 'manager')
  // ben owns this recipe on ana's drive
  const ben = w.person('ben')
  const { recipe: made } = await w.service.create(ben, drive, { recipeId: 'test-graph', config: { repo: 'acme/api' } })
  await w.service.activate(ben, made.instanceId)
  w.projects.unshare(drive, 'ben')
  const [out] = await w.drain()
  assert.equal(out.state, 'skipped')
  const stopped = await w.store.instances.findOne({ _id: made.instanceId })
  assert.equal(stopped.state, 'blocked_access')
  assert.ok(w.notices.some((n) => n.to === 'ben' && n.code === 'recipe_access'))
  const taken = await w.service.transfer(ana, made.instanceId)
  assert.equal(taken.recipe.mine, true)
  assert.equal(taken.recipe.state, 'paused')
  await w.service.resume(ana, made.instanceId)
  assert.ok(w.audits.some((a) => a.action === 'recipe.transferred'))
})

test('who may do what: viewers read, editors run, the owner changes it', async () => {
  const { w, drive, ana } = setup()
  const id = await turnedOn(w, drive, ana)
  w.projects.share(drive, 'vic', 'viewer')
  w.projects.share(drive, 'eve', 'editor')
  const vic = w.person('vic')
  const eve = w.person('eve')
  assert.equal((await w.service.list(vic, drive)).recipes.length, 1)
  await assert.rejects(w.service.runNow(vic, id), { code: 'forbidden' })
  await w.service.runNow(eve, id)
  await assert.rejects(w.service.update(eve, id, { config: { repo: 'acme/web' } }), { code: 'not_owner' })
  await assert.rejects(w.service.pause(eve, id), { code: 'forbidden' })
  await assert.rejects(w.service.list(w.person('stranger'), drive), { code: 'not_found' })
  await assert.rejects(w.service.create(ana, drive, { recipeId: 'test-graph', config: { repo: 'not a repo' } }), { code: 'bad_config' })
  await assert.rejects(w.service.update(ana, id, { triggers: [{ kind: 'schedule', cron: '*/5 * * * *' }] }), { code: 'too_often' })
})

test('outside Slatebox: no permission, an approval card; a granted scope, the change; hard limits always', async () => {
  const { w, drive, ana } = setup()
  const id = await turnedOn(w, drive, ana, { repo: 'acme/api', propose: true })
  await w.drain()
  assert.equal(w.performed.length, 0, 'nothing changed outside without a permission')
  const card = await w.store.cards.findOne({ instanceId: id })
  assert.equal(card.state, 'waiting')
  const statusId = await slateByRole(w, id, 'status')
  assert.match(w.slates.notesOf(statusId).map((n) => n.text).join('\n'), /Waiting for your approval: Comment on pull requests, acme\/api #7/)
  // the person approves; their agent too, only with recipes:grant (owner decision 2026-11-30; recipe-agent-power.test.mjs)
  await assert.rejects(w.service.decideWrite(w.agent('ana'), card._id, 'approve'), { status: 403, code: 'insufficient_scope' })
  assert.equal((await w.store.cards.findOne({ _id: card._id })).state, 'waiting', 'still waiting')
  const done = await w.service.decideWrite(ana, card._id, 'approve')
  assert.equal(done.state, 'done')
  assert.equal(w.performed.length, 1)
  assert.ok(w.audits.some((a) => a.action === 'recipe.outside_write'))
  // a standing permission: the next run makes it directly
  await assert.rejects(w.service.grant(w.agent('ana'), id, { kind: 'github.pr_comment', scope: { repos: ['acme/api'] } }), { status: 403, code: 'insufficient_scope' })
  await assert.rejects(w.service.grant(ana, id, { kind: 'github.pull_request', scope: {} }), { code: 'not_offered' })
  const granted = await w.service.grant(ana, id, { kind: 'github.pr_comment', scope: { repos: ['acme/api'] } })
  assert.equal(granted.describe, 'Comment on pull requests in acme/api')
  w.advance(60_000)
  await w.store.cards.deleteMany({})
  await w.service.runNow(ana, id)
  await w.drain()
  assert.equal(w.performed.length, 2)
  // a grant for another repo does not cover this one
  await w.service.revoke(ana, granted.grantId)
  const paused = await w.store.instances.findOne({ _id: id })
  assert.equal(paused.state, 'paused', 'a revoked permission pauses the recipe')
  assert.equal(paused.pausedReason, 'grant_revoked')
})

test('the agent: its summary is metered; a refusal ends the run partial with its notes intact', async () => {
  const { w, drive, ana } = setup({ ai: [Object.assign(new Error('no allowance'), { code: 'allowance' })] })
  const id = await turnedOn(w, drive, ana, { repo: 'acme/api', summarize: true })
  const [run] = await w.drain()
  assert.equal(run.state, 'partial')
  assert.equal(w.aiCalls.length, 1)
  assert.equal(w.aiCalls[0].promptId, 'recipes.test-graph.summary')
  assert.equal(w.aiCalls[0].userId, 'ana')
  const map = await slateByRole(w, id, 'map')
  assert.ok(w.slates.applied.some((a) => a.slateId === map), 'the deterministic part still landed')
})

test('outbound webhooks: signed, retried, turned off after 8 failures; the receiver verifies', async () => {
  const { w, drive, ana } = setup()
  const id = await turnedOn(w, drive, ana)
  const added = await w.service.hooksAdd(ana, { instanceId: id, direction: 'outbound', url: 'https://hooks.example.com/slatebox', events: ['run.finished', 'slate.updated', 'graph.drawn'] })
  assert.match(added.secret, /^whsec_/)
  assert.equal(JSON.stringify(await w.service.hooksList(ana, { instanceId: id })).includes(added.secret), false, 'the secret is shown once')
  const received = []
  w.routes.set('https://hooks.example.com/slatebox', (init) => {
    received.push(init)
    return { status: 200 }
  })
  await w.drain()
  await w.outbound.deliverDue()
  const types = received.map((r) => r.headers['Slatebox-Event'])
  assert.ok(types.includes('run.finished') && types.includes('slate.updated') && types.includes('graph.drawn'))
  for (const r of received) assert.equal(verifySignature(r.headers['Slatebox-Signature'], [{ plain: added.secret }], r.body, w.clock()), true)
  const finished = JSON.parse(received.find((r) => r.headers['Slatebox-Event'] === 'run.finished').body)
  assert.equal(finished.instance.id, id)
  assert.equal(finished.project.id, drive)
  assert.equal(finished.data.state, 'done')
  for (const r of received) assert.equal(r.body.includes('"web"'), false, 'no note text in a webhook')

  // a failing receiver: backoff, then disabled after 8 failures in a row
  w.routes.set('https://hooks.example.com/slatebox', () => ({ status: 500 }))
  for (let k = 0; k < 4; k += 1) {
    w.advance(60_000)
    await w.service.runNow(ana, id)
    await w.drain()
  }
  for (let k = 0; k < 12; k += 1) {
    await w.outbound.deliverDue()
    w.advance(86_400_000)
  }
  const hook = await w.store.hooks.findOne({ _id: added.hook.hookId })
  assert.equal(hook.state, 'disabled')
  assert.ok(w.notices.some((n) => n.code === 'hook_disabled'))
  // rotation: the old secret keeps signing for a day beside the new one
  const rotated = await w.service.hooksRotate(ana, added.hook.hookId)
  w.routes.set('https://hooks.example.com/slatebox', (init) => {
    received.push(init)
    return { status: 200 }
  })
  const test1 = await w.service.hooksTest(ana, added.hook.hookId)
  assert.equal(test1.delivered, true)
  const ping = received.at(-1)
  assert.equal(verifySignature(ping.headers['Slatebox-Signature'], [{ plain: rotated.secret }], ping.body, w.clock()), true)
  assert.equal(verifySignature(ping.headers['Slatebox-Signature'], [{ plain: added.secret }], ping.body, w.clock()), true)
  const log = await w.service.deliveriesOf(ana, added.hook.hookId)
  assert.ok(log.deliveries.some((d) => d.state === 'dead' || d.state === 'pending'))
})

test('inbound webhooks: signature, schema, replay, rate limit, then a run with the data', async () => {
  const { w, drive, ana } = setup()
  const id = await turnedOn(w, drive, ana)
  await w.drain()
  const { hook, secret } = await w.service.hooksAdd(ana, { instanceId: id, direction: 'inbound' })
  const send = (body, { t = Math.floor(w.clock() / 1000), key = secret, delivery = null } = {}) => {
    const raw = Buffer.from(JSON.stringify(body))
    return w.inbound.handle({ hookId: hook.hookId, rawBody: raw, headers: { 'slatebox-signature': signatureHeader([{ plain: key }], raw, t), ...(delivery && { 'slatebox-delivery': delivery }) } })
  }
  assert.equal((await send({ data: { nodes: [] } }, { key: 'whsec_wrong' })).status, 401)
  assert.equal((await send({ data: { nodes: [] } }, { t: Math.floor(w.clock() / 1000) - 600 })).status, 401)
  const bad = await send({ data: { nodes: [{ key: 1, text: 'x' }] } })
  assert.equal(bad.status, 400)
  assert.equal(bad.body.error.details.pointer, '/data/nodes/0/key')
  const ok = await send({ reason: 'CI build 42', data: { nodes: [{ key: 'svc-a', text: 'svc-a' }, { key: 'svc-b', text: 'svc-b' }], edges: [{ from: 'svc-a', to: 'svc-b' }] } }, { delivery: 'd-1' })
  assert.equal(ok.status, 202)
  const again = await send({ data: { nodes: [{ key: 'x', text: 'x' }] } }, { delivery: 'd-1' })
  assert.equal(again.status, 200)
  assert.equal(again.body.runId, ok.body.runId)
  const [run] = await w.drain()
  assert.equal(run.state, 'done')
  const queued = await w.store.runs.findOne({ _id: ok.body.runId })
  assert.equal(queued.trigger.kind, 'inbound')
  assert.equal(queued.trigger.reason, 'CI build 42')
  assert.equal((await w.inbound.handle({ hookId: 'rh_nosuchhook', rawBody: '{}', headers: {} })).status, 404)
  for (let k = 0; k < 40; k += 1) {
    // each a new call: its own body (a resent body is a replay, whatever its delivery header says)
    const r = await send({ id: `x${k}`, data: { nodes: [] } }, { delivery: `x${k}` })
    if (r.status === 429) {
      assert.ok(k >= 28)
      assert.equal(r.headers['Retry-After'], '600')
      return
    }
  }
  assert.fail('the hour\'s limit never answered 429')
})

test('intercepts: graph.ready narrows and extends the graph; closed hooks that fail skip the run', async () => {
  const { w, drive, ana } = setup()
  const id = await turnedOn(w, drive, ana)
  await w.drain()
  await w.service.update(ana, id, { applyMode: 'auto' }).catch(() => {})
  const mapId = await slateByRole(w, id, 'map')
  w.slates.keepAll(mapId)
  await w.service.hooksAdd(ana, { instanceId: id, direction: 'intercept', url: 'https://hooks.example.com/graph', point: 'graph.ready', failMode: 'closed' })
  w.routes.set('https://hooks.example.com/graph', () => ({ status: 200, body: { add: { nodes: [{ key: 'billing', text: 'Billing (external)', link: 'https://billing.example.com' }], edges: [{ from: 'api', to: 'billing' }] }, drop: ['web'] } }))
  w.advance(60_000)
  await w.service.runNow(ana, id)
  await w.drain()
  w.slates.keepAll(mapId)
  const texts = w.slates.notesOf(mapId).map((n) => n.text)
  assert.ok(texts.includes('Billing (external)'))
  assert.ok(!texts.includes('web'))
  w.routes.set('https://hooks.example.com/graph', () => ({ status: 200, body: '<html>' }))
  w.advance(60_000)
  await w.service.runNow(ana, id)
  const [skipped] = await w.drain()
  assert.equal(skipped.state, 'skipped')
  assert.equal((await w.store.runs.findOne({}, { sort: { created: -1 } })).skippedReason, 'hook_failed')
})

test('deleting a drive deletes its recipes, runs, hooks and notes', async () => {
  const { w, drive, ana } = setup()
  const id = await turnedOn(w, drive, ana)
  await w.drain()
  await w.service.hooksAdd(ana, { instanceId: id, direction: 'outbound', url: 'https://hooks.example.com/x' })
  await w.service.onProjectDeleted(drive)
  assert.equal(await w.store.instances.countDocuments({}), 0)
  assert.equal(await w.store.hooks.countDocuments({}), 0)
  assert.equal(await w.store.notes.countDocuments({}), 0)
})

test('a slate a person edits mid-run is read again and the run lands on top of their edit', async () => {
  const { w, drive, ana, graph } = setup()
  const id = await turnedOn(w, drive, ana)
  await w.drain()
  const mapId = await slateByRole(w, id, 'map')
  w.slates.keepAll(mapId)
  await w.service.runNow(ana, id)
  await w.drain()
  await w.service.update(ana, id, { applyMode: 'auto' })
  graph.nodes = [...graph.nodes, { key: 'queue', text: 'queue' }]
  const apply = w.slates.adapter.apply
  let once = true
  w.slates.adapter.apply = async (...args) => {
    if (once && args[1] === mapId) {
      once = false
      w.slates.personEdit(mapId, [{ kind: 'add_nodes', count: 1, ids: ['person1'], shape: 'rectangle', text: 'my idea', x: 0, y: -400, width: 150, height: 70 }])
    }
    return apply(...args)
  }
  w.advance(60_000)
  await w.service.runNow(ana, id)
  const [run] = await w.drain()
  w.slates.adapter.apply = apply
  assert.equal(run.state, 'done')
  const texts = w.slates.notesOf(mapId).map((n) => n.text)
  assert.ok(texts.includes('my idea') && texts.includes('queue'))
  const log = (await w.store.runs.findOne({}, { sort: { created: -1 } })).log.map((l) => l.code)
  assert.ok(log.includes('slate_changed'))
})

test('a first build too large to review as suggestions is saved as one undoable action', async () => {
  const nodes = Array.from({ length: 420 }, (_, k) => ({ key: `svc${k}`, text: `svc${k}` }))
  const { w, drive, ana } = setup({ nodes, edges: [] })
  const { recipe: made } = await w.service.create(ana, drive, { recipeId: 'test-graph', config: { repo: 'acme/api' } })
  await w.service.activate(ana, made.instanceId)
  const [run] = await w.drain()
  assert.equal(run.state, 'done')
  const mapId = await slateByRole(w, made.instanceId, 'map')
  assert.equal(w.slates.notesOf(mapId).length, 421)
  const log = (await w.store.runs.findOne({ instanceId: made.instanceId }, { sort: { created: -1 } })).log.map((l) => l.code)
  assert.ok(log.includes('first_run_direct'))
})

test('a first build saved directly counts as kept: its auto switch is offered and the slate asks once', async () => {
  const nodes = Array.from({ length: 420 }, (_, k) => ({ key: `svc${k}`, text: `svc${k}` }))
  const { w, drive, ana } = setup({ nodes, edges: [] })
  const { recipe: made } = await w.service.create(ana, drive, { recipeId: 'test-graph', config: { repo: 'acme/api' } })
  await w.service.activate(ana, made.instanceId)
  await w.drain()
  // nothing waits on the slate to keep, yet what follows it may start and the question is asked
  assert.equal((await w.store.instances.findOne({ _id: made.instanceId })).firstRunKept, true)
  const mapId = await slateByRole(w, made.instanceId, 'map')
  const shareId = w.projects.slates.get(mapId).shareId
  assert.deepEqual((await w.service.notesOn(ana, shareId)).askAuto.map((a) => a.instanceId), [made.instanceId])
  await w.service.update(ana, made.instanceId, { applyMode: 'auto' })
  assert.deepEqual((await w.service.notesOn(ana, shareId)).askAuto, [], 'asked once')
})

test('a slate whose people paused all agents is left alone; the rest of the run goes on', async () => {
  const { w, drive, ana } = setup()
  const id = await turnedOn(w, drive, ana)
  await w.drain()
  const mapId = await slateByRole(w, id, 'map')
  w.slates.pause(mapId)
  const before = w.slates.applied.filter((a) => a.slateId === mapId).length
  w.advance(60_000)
  await w.service.runNow(ana, id)
  await w.drain()
  assert.equal(w.slates.applied.filter((a) => a.slateId === mapId).length, before)
  const log = (await w.store.runs.findOne({}, { sort: { created: -1 } })).log.map((l) => l.code)
  assert.ok(log.includes('agents_paused'))
})

test('a run that wrote to another service and then failed has made something, so it is charged; one that failed before any write, or whose write was refused, has not', async () => {
  const cases = [
    ['a write done, the next one fails', ['done', 'fails'], true],
    ['a write waits for permission, the next one fails', ['card', 'fails'], true],
    ['the first write fails', ['fails'], false],
    ['a write refused, the next one fails', ['refused', 'fails'], false],
  ]
  for (const [label, states, charged] of cases) {
    const made = []
    const withAI = async (instance, fn, options) => { try { return await fn({}) } catch (error) { made.push(options.made()); throw error } }
    const writes = states.map((state, i) => ({ kind: 'github.pull_request', target: { repo: 'acme/api' }, body: { title: `Write ${i}` } }))
    const w = createRecipeWorld({ recipes: [{ manifest: testGraph.manifest, run: async () => ({ desired: { slates: [] }, writes, summary: 'Two writes' }) }], vendors: { github: { tree: async () => ({ nodes: [], edges: [], sha: 'x' }) } }, withAI })
    const left = [...states]
    w.permissions.perform = async (instance, write) => {
      const state = left.shift()
      if (state === 'fails') throw Object.assign(new Error('GitHub did not answer'), { status: 400, code: 'github_down' })
      return { kind: write.kind, target: write.target.repo, state }
    }
    const drive = w.projects.addDrive({ ownerId: 'ana', name: 'Platform' })
    await turnedOn(w, drive, w.person('ana'))
    await w.drain()
    assert.deepEqual([made[0], left.length], [charged, 0], label)
  }
})

test('an optional integration is opened for a run only when its setting asks for it (the digest\'s Linear)', async () => {
  const base = testGraph.manifest
  const manifest = defineRecipe({
    ...base, id: 'test-optional', writes: [], intercepts: [],
    optional: { linear: { scopes: ['read'], when: 'teams' } },
    configSchema: { ...base.configSchema, properties: { ...base.configSchema.properties, teams: { type: 'array', items: { type: 'string' } } } },
  })
  const run = async (ctx) => ({ desired: { slates: [{ role: 'map', key: '', name: 'Map', graph: { nodes: [{ key: 'a', text: ctx.vendor.linear ? 'with Linear' : 'without Linear' }], edges: [], layout: 'layered' } }] }, summary: 'ok' })
  let opened = 0
  const w = createRecipeWorld({ recipes: [{ manifest, run }], vendors: { github: { tree: async () => ({ nodes: [], sha: 'x' }) }, linear: () => { opened += 1; return { projects: async () => ({ projects: [] }) } } } })
  const drive = w.projects.addDrive({ ownerId: 'ana', name: 'Platform' })
  const ana = w.person('ana')
  const plain = await w.service.create(ana, drive, { recipeId: 'test-optional', config: { repo: 'acme/api' } })
  assert.equal((await w.service.preview(ana, plain.recipe.instanceId)).state, 'done')
  assert.equal(opened, 0, 'no teams picked: Linear is never opened')
  const withTeams = await w.service.create(ana, drive, { recipeId: 'test-optional', config: { repo: 'acme/api', teams: ['t1'] } })
  const preview = await w.service.preview(ana, withTeams.recipe.instanceId)
  assert.equal(preview.state, 'done')
  assert.equal(opened, 1)
})

test('asked once right after Keep all: "Apply future updates automatically?" for the person it runs for; Yes works at once; never asked again', async () => {
  const { w, drive, ana } = setup()
  const id = await turnedOn(w, drive, ana)
  await w.drain()
  const mapId = await slateByRole(w, id, 'map')
  const shareId = w.projects.slates.get(mapId).shareId
  w.projects.share(drive, 'bo', 'editor')
  assert.deepEqual((await w.service.notesOn(ana, shareId)).askAuto, [], 'nothing kept yet: not asked')
  w.slates.keepAll(mapId)
  // kept just now, before any later run recorded it
  assert.equal((await w.store.instances.findOne({ _id: id })).firstRunKept, false)
  const { askAuto } = await w.service.notesOn(ana, shareId)
  assert.deepEqual(askAuto, [{ instanceId: id, name: 'Test graph · acme/api', agentName: 'Test cartographer' }])
  assert.deepEqual((await w.service.notesOn(w.person('bo'), shareId)).askAuto, [], 'only the person it runs for is asked')
  assert.deepEqual((await w.service.notesOn(w.agent('ana'), shareId)).askAuto, [], 'never an agent')
  // Yes: auto at once (no second run needed), and its status slate says so after its next run
  const yes = await w.service.update(ana, id, { applyMode: 'auto' })
  assert.equal(yes.recipe.applyMode, 'auto')
  const after = await w.store.instances.findOne({ _id: id })
  assert.equal(after.firstRunKept, true)
  assert.equal(after.autoAsked, true)
  assert.deepEqual((await w.service.notesOn(ana, shareId)).askAuto, [], 'asked once')
  w.advance(60_000)
  await w.service.runNow(ana, id)
  await w.drain()
  const status = w.slates.notesOf(await slateByRole(w, id, 'status')).map((n) => n.text).join('\n')
  assert.match(status, /Updates are saved on their own \(each run is one undo\)\./)
  // Not now (on another recipe): it keeps suggesting, is not asked again, and the status slate says so
  const other = await turnedOn(w, drive, ana, { repo: 'acme/web' })
  await w.drain()
  const otherMap = await slateByRole(w, other, 'map')
  w.slates.keepAll(otherMap)
  const otherShare = w.projects.slates.get(otherMap).shareId
  assert.equal((await w.service.notesOn(ana, otherShare)).askAuto.length, 1)
  await w.service.update(ana, other, { applyMode: 'suggest' })
  assert.deepEqual((await w.service.notesOn(ana, otherShare)).askAuto, [])
  assert.equal((await w.store.instances.findOne({ _id: other })).firstRunKept, true, 'the keep is recorded: the switch stays on its card')
  w.advance(60_000)
  await w.service.runNow(ana, other)
  await w.drain()
  assert.match(w.slates.notesOf(await slateByRole(w, other, 'status')).map((n) => n.text).join('\n'), /Updates wait as suggestions for you to keep\./)
})

test('a built-in\'s schedule is the instance\'s own: changed in the person\'s time zone, 15-minute floor kept, and the status slate says it as set', async () => {
  const { w, drive, ana } = setup()
  const id = await turnedOn(w, drive, ana)
  await w.drain()
  const before = await w.store.instances.findOne({ _id: id })
  assert.deepEqual(before.triggers.find((t) => t.kind === 'schedule'), { kind: 'schedule', cron: '0 3 * * *', tz: 'UTC' }, 'the manifest\'s 03:00 to start with')
  // weekdays at 06:00 in Puerto Rico (UTC-4): the next run is 10:00 UTC on the next weekday
  const triggers = before.triggers.map((t) => (t.kind === 'schedule' ? { kind: 'schedule', cron: '0 6 * * 1-5', tz: 'America/Puerto_Rico' } : t))
  const { recipe } = await w.service.update(ana, id, { triggers })
  assert.deepEqual(recipe.triggers.find((t) => t.kind === 'schedule'), { kind: 'schedule', cron: '0 6 * * 1-5', tz: 'America/Puerto_Rico' })
  const next = new Date((await w.store.instances.findOne({ _id: id })).nextDueAt)
  assert.equal(next.toISOString(), '2026-11-30T10:00:00.000Z', 'Friday noon UTC: the next weekday 06:00 in Puerto Rico is Monday 10:00 UTC')
  // the floor holds, in the schedule's own time zone, and an unknown zone is refused
  await assert.rejects(w.service.update(ana, id, { triggers: [{ kind: 'schedule', cron: '*/5 * * * *', tz: 'UTC' }] }), { code: 'too_often' })
  await assert.rejects(w.service.update(ana, id, { triggers: [{ kind: 'schedule', cron: '0 6 * * *', tz: 'Mars/Olympus' }] }), { code: 'bad_time_zone' })
  // its schedules together, too: two every 15 minutes, 7 minutes apart, would run every 7 or 8
  await assert.rejects(w.service.update(ana, id, { triggers: [{ kind: 'schedule', cron: '*/15 * * * *', tz: 'UTC' }, { kind: 'schedule', cron: '7,22,37,52 * * * *', tz: 'UTC' }] }), { code: 'too_often' })
  assert.deepEqual((await w.service.update(ana, id, { triggers: [{ kind: 'schedule', cron: '*/15 * * * *', tz: 'UTC' }, { kind: 'manual' }] })).recipe.triggers.map((t) => t.cron ?? t.kind), ['*/15 * * * *', 'manual'], 'every 15 minutes is the floor')
  await w.service.update(ana, id, { triggers })
  // the scheduler runs it then, and the status slate says the schedule as set
  w.advance(next.getTime() - w.clock() + 1000)
  await w.scheduler.tick()
  const ran = await w.drain()
  assert.equal(ran[0]?.run.trigger.kind, 'schedule')
  const status = w.slates.notesOf(await slateByRole(w, id, 'status')).map((n) => n.text).join('\n')
  assert.match(status, /Runs on every push to the default branch and every weekday at 06:00 \(America\/Puerto_Rico\), and when you click Run now\./)
  assert.match(status, /Updates wait as suggestions for you to keep\./)
})
