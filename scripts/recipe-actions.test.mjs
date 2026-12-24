// recipes.* in the action registry (enterprise/server/recipes/actions.mjs): every one is accepted
// by the app's registry, the scopes recipes need are exactly what these actions check, the
// admin ones and the team's switch are people-only Meteor methods, literal routes come before
// /recipes/{instanceId}, and the service's refusals reach callers with their codes.
// Run with: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-actions.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { recipeActions } from '../enterprise/server/recipes/actions.mjs'
import { installActions } from '../enterprise/server/recipes/install-actions.mjs'
import { auditEntry, registerRecipes } from '../enterprise/server/recipes/index.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { ENTERPRISE_ONLY_SCOPES } from '../web/app/server/api-token-core.mjs'
import { isNeverBound, boundActions } from '../web/app/server/actions/exec-binding.mjs'
import { buildEntry } from '../web/app/server/audit/events.mjs'
import { createEnterpriseHost } from '../web/app/server/enterprise-loader.mjs'
import * as testGraph from './fixtures/recipes/test-graph.mjs'
import { createRecipeWorld } from './fakes/recipe-world.mjs'

const build = (service = () => ({})) => createAppRegistry({ extraActions: recipeActions(service) })

test('every recipes action is accepted, with the scopes recipes add', () => {
  const registry = build()
  const ours = registry.list().filter((a) => a.id.startsWith('recipes.'))
  // 27 of the runtime, plus the switches the Recipes UI sets (project, owner, team, server) and its
  // pickers, plus a synced slate's line and its "Save to repo now", plus a recipe built from words
  // (recipes.draft) and a copy to another project (recipes.copyTo), and the Undo of Stop updating (recipes.keepUpdating),
  // and a cloud's read-only key for Living architecture: infrastructure (recipes.clouds.connect, .disconnect),
  // and Sync to GitHub (2026-12-06: recipes.setRepoSync, .checkRepoSync, .repoSyncStatus)
  // and what Undo this run takes back, for its window (recipes.undoPlan: people only, in the app)
  assert.equal(ours.length, 45)
  for (const id of ['recipes.draft', 'recipes.copyTo', 'recipes.pauseProject', 'recipes.mine', 'recipes.pauseMine', 'recipes.team.get', 'recipes.team.set', 'recipes.pickerOptions', 'recipes.admin.pauseAll', 'recipes.saveNow', 'recipes.syncedOn']) assert.ok(registry.get(id), id)
  const scopes = new Set(ours.map((a) => a.scope))
  for (const scope of ENTERPRISE_ONLY_SCOPES.filter((s) => s.startsWith('recipes:'))) assert.ok(scopes.has(scope), scope)
  // Restated (agent parity, 2026-11-30): Slatebox Live's live:read and live:write are enterprise-only too.
  assert.deepEqual(registry.neededScopes().filter((s) => s.startsWith('recipes:')), ENTERPRISE_ONLY_SCOPES.filter((s) => s.startsWith('recipes:')))
})

test('the server\'s and the team\'s switches: people only, in the app; permissions outside Slatebox reach the person\'s agent behind recipes:grant', () => {
  const registry = build()
  // Restated (agent parity 2, 2026-11-30): recipes.pauseMine and recipes.team.get reach agents (below); a team's
  // switch (recipes.team.set) stays a team admin's own, in the app, like every team-wide setting.
  for (const id of ['recipes.admin.setEnabled', 'recipes.admin.status', 'recipes.admin.pauseAll', 'recipes.team.set']) {
    const action = registry.get(id)
    assert.deepEqual(action.principals, ['person'], id)
    assert.equal(action.mounts.http, null, id)
    assert.ok(isNeverBound(id), id)
  }
  // Restated (owner decision 2026-11-30): an agent acting for its person may do what the person could in the app,
  // outside Slatebox too. A standing permission and an approval need recipes:grant; taking one back, recipes:write.
  // The guardrails are tested in recipe-agent-power.test.mjs.
  for (const [id, scope] of [['recipes.grant', 'recipes:grant'], ['recipes.revoke', 'recipes:write'], ['recipes.decideWrite', 'recipes:grant']]) {
    const action = registry.get(id)
    assert.deepEqual(action.principals, ['person', 'agent'], id)
    assert.ok(action.mounts.http, id)
    assert.equal(action.scope, scope, id)
    assert.equal(isNeverBound(id), false, id)
  }
  const bound = boundActions(registry).map((a) => a.id).filter((id) => id.startsWith('recipes.'))
  assert.ok(bound.includes('recipes.run') && bound.includes('recipes.hooks.add') && bound.includes('recipes.grant') && !bound.includes('recipes.team.set'))
  for (const action of boundActions(registry)) if (action.kind === 'write') assert.ok(['optional', 'required'].includes(action.idempotency), action.id)
})

test('the install wizard\'s methods: people in the app only, never a token, a script or MCP', () => {
  const registry = createAppRegistry({ extraActions: [...recipeActions(() => ({})), ...installActions(() => ({}))] })
  const ours = registry.list().filter((a) => a.id.startsWith('recipes.install.'))
  assert.deepEqual(ours.map((a) => a.id).sort(), ['recipes.install.abandon', 'recipes.install.describe', 'recipes.install.get', 'recipes.install.preview', 'recipes.install.set', 'recipes.install.start', 'recipes.install.turnOn'])
  for (const action of ours) {
    assert.deepEqual(action.principals, ['person'], action.id)
    assert.equal(action.mounts.http, null, action.id)
    assert.equal(action.tool ?? null, null, action.id)
  }
  assert.ok(!boundActions(registry).some((a) => a.id.startsWith('recipes.install.')))
})

test('literal routes come before /recipes/{instanceId}', () => {
  const paths = recipeActions(() => ({})).filter((a) => a.mounts.http).map((a) => `${a.mounts.http.method} ${a.mounts.http.path}`)
  assert.ok(paths.indexOf('GET /recipes/catalog') < paths.indexOf('GET /recipes/{instanceId}'))
  assert.ok(paths.indexOf('GET /recipes/hooks') < paths.indexOf('GET /recipes/{instanceId}'))
  assert.ok(paths.indexOf('GET /recipes/mine') < paths.indexOf('GET /recipes/{instanceId}'))
  assert.ok(paths.indexOf('GET /recipes/picker-options') < paths.indexOf('GET /recipes/{instanceId}'))
})

test('a token runs a recipe through the registry; refusals keep their codes; grant needs recipes:grant', async () => {
  const w = createRecipeWorld({ recipes: [{ manifest: testGraph.manifest, run: testGraph.run }], vendors: { github: { tree: async () => ({ sha: 's', nodes: [{ key: 'a', text: 'a' }], edges: [] }) } } })
  const drive = w.projects.addDrive({ ownerId: 'ana' })
  const registry = build(() => w.service)
  const token = { kind: 'agent', userId: 'ana', tokenId: 't1', scopes: ['recipes:read', 'recipes:write', 'recipes:run'] }
  const made = await registry.run(token, 'recipes.create', { projectId: drive, recipeId: 'test-graph', config: { repo: 'acme/api' } })
  const instanceId = made.body.recipe.instanceId
  await registry.run(token, 'recipes.activate', { instanceId })
  const ran = await registry.run(token, 'recipes.run', { instanceId, data: { nodes: [{ key: 'x', text: 'x' }] } })
  assert.equal(ran.body.state, 'queued')
  await assert.rejects(registry.run(token, 'recipes.run', { instanceId, data: { nodes: 'no' } }), { status: 400, code: 'bad_payload' })
  await assert.rejects(registry.run({ ...token, scopes: ['recipes:read'] }, 'recipes.run', { instanceId }), { status: 403, code: 'insufficient_scope' })
  // Restated (owner decision 2026-11-30): a token grants as its person would, when it holds recipes:grant
  await assert.rejects(registry.run(token, 'recipes.grant', { instanceId, kind: 'github.pr_comment', scope: { repos: ['acme/api'] } }), { status: 403, code: 'insufficient_scope', details: { requiredScope: 'recipes:grant' } })
  const granted = await registry.run({ ...token, scopes: [...token.scopes, 'recipes:grant'] }, 'recipes.grant', { instanceId, kind: 'github.pr_comment', scope: { repos: ['acme/api'] } })
  assert.equal(granted.body.describe, 'Comment on pull requests in acme/api')
  const listed = await registry.run(token, 'recipes.list', { projectId: drive })
  assert.equal(listed.body.recipes[0].runsFor, 'Test cartographer · runs for Ana')
})

test('what the runtime records reads as a valid activity log entry', () => {
  const instance = { _id: 'inst1', name: 'Living architecture · acme/api', orgId: 'org1' }
  for (const [action, details] of [['recipe.created', { instanceId: 'inst1', recipeId: 'github-architecture' }], ['recipe.run', { instanceId: 'inst1', runId: 'r1', outcome: 'done', count: 2 }], ['recipe.outside_write', { kind: 'github.pull_request', instanceId: 'inst1', runId: 'r1', outcome: 'grant' }], ['recipe.hook_added', { hookId: 'rh_1', kind: 'outbound' }]]) {
    const entry = buildEntry({ scope: 'org1', at: new Date(), via: 'system', actor: { kind: 'integration', label: 'GitHub architect' }, ...auditEntry({ action, instance, details }) })
    assert.equal(entry.action, action)
    assert.equal(entry.target.type, 'recipe')
  }
  const server = buildEntry({ scope: 'server', at: new Date(), via: 'app', actor: { kind: 'person', userId: 'admin' }, ...auditEntry({ action: 'recipe.install_enabled', server: true, details: { outcome: 'on' } }) })
  assert.equal(server.scope, 'server')
})

test('settings.recipes.off adds nothing: no actions, no routes', () => {
  const host = createEnterpriseHost()
  registerRecipes(host.api, { settings: { recipes: { off: true } } })
  assert.equal(host.isEmpty(), true)
  const on = createEnterpriseHost()
  registerRecipes(on.api, { settings: {} })
  assert.ok(on.actions.some((a) => a.id === 'recipes.run'))
  assert.ok(on.routes.some((r) => r.method === 'POST' && r.path === '/hooks/recipes/:hookId'))
})

test('testing a webhook reaches an outside server, so its tool is not a read-only hint', async () => {
  const { buildClientManifest, renderExecTool } = await import('../web/app/server/actions/client-render.mjs')
  const registry = build()
  const tool = renderExecTool(buildClientManifest(registry)).typed.find((t) => t.name === 'recipes_hooks_test')
  assert.deepEqual(
    { readOnlyHint: tool.annotations.readOnlyHint, destructiveHint: tool.annotations.destructiveHint, idempotentHint: tool.annotations.idempotentHint, openWorldHint: tool.annotations.openWorldHint },
    { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true }
  )
  // The gate still reads the action: a write that saves nothing here.
  assert.equal(registry.get('recipes.hooks.test').readOnly, true)
})

// Agent parity 2 (2026-11-30): an agent pauses or resumes everything that runs for its person (recipes:write), and
// reads whether its person's team allows recipes (recipes:read). Never more than the person: their own recipes, their
// own team; never a guest; the token's scope first.
test('an agent pauses and resumes all its person\'s recipes, and reads its team\'s switch; refusals keep their codes', async () => {
  const registry = build()
  const pauseMine = registry.get('recipes.pauseMine')
  assert.deepEqual(pauseMine.principals, ['person', 'agent'])
  assert.deepEqual(pauseMine.mounts.http, { method: 'POST', path: '/me/recipes/pause', operationId: 'pauseMyRecipes' })
  assert.equal(pauseMine.scope, 'recipes:write')
  assert.equal(pauseMine.idempotency, 'optional', 'a bound write declares idempotency (the server will not start otherwise)')
  assert.equal(pauseMine.destructive, false)
  assert.equal(pauseMine.tool.name, 'recipes_pause_mine')
  const teamGet = registry.get('recipes.team.get')
  assert.deepEqual([teamGet.kind, teamGet.scope, teamGet.mounts.http.method, teamGet.mounts.http.path], ['read', 'recipes:read', 'GET', '/teams/{orgId}/recipes'])
  const bound = boundActions(registry).map((a) => a.id)
  assert.ok(bound.includes('recipes.pauseMine') && bound.includes('recipes.team.get') && !bound.includes('recipes.team.set'))

  const w = createRecipeWorld({ recipes: [{ manifest: testGraph.manifest, run: testGraph.run }], vendors: { github: { tree: async () => ({ sha: 's', nodes: [{ key: 'a', text: 'a' }], edges: [] }) } } })
  const live = build(() => w.service)
  const token = { kind: 'agent', userId: 'ana', tokenId: 't1', scopes: ['recipes:read', 'recipes:write'] }
  await assert.rejects(live.run({ ...token, scopes: ['recipes:read'] }, 'recipes.pauseMine', { paused: true }), { status: 403, code: 'insufficient_scope' })
  assert.equal(w.state.ownerPaused.has('ana'), false, 'nothing paused without the permission')
  assert.equal((await live.run(token, 'recipes.pauseMine', { paused: true })).body.paused, true)
  assert.ok(w.state.ownerPaused.has('ana') && !w.state.ownerPaused.has('bo'), 'its own person only')
  assert.equal((await live.run(token, 'recipes.pauseMine', { paused: false })).body.paused, false)
  assert.equal(w.state.ownerPaused.has('ana'), false)
  await assert.rejects(live.run({ kind: 'guest', userId: 'gus' }, 'recipes.pauseMine', { paused: true }), { status: 403 })
  // the team switch: a member's agent reads it; anyone else's is told the team is not theirs
  w.state.members.add('ana:team1')
  w.state.orgOff.add('team1')
  assert.deepEqual((await live.run(token, 'recipes.team.get', { orgId: 'team1' })).body, { orgId: 'team1', allowed: false })
  await assert.rejects(live.run({ ...token, userId: 'bo' }, 'recipes.team.get', { orgId: 'team1' }), { status: 404, code: 'not_found' })
  await assert.rejects(live.run({ ...token, scopes: ['slates:read'] }, 'recipes.team.get', { orgId: 'team1' }), { status: 403, code: 'insufficient_scope' })
  // changing it stays a team admin's, in the app
  await assert.rejects(live.run(token, 'recipes.team.set', { orgId: 'team1', allowed: true }), { status: 403, code: 'session_required' })
})
