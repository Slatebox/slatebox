// An agent acting for its person may do with recipes what that person could in the app (owner decision
// 2026-11-30): draft, change, schedule and turn on recipes (built from words, from the library, posting
// outside Slatebox), pause, resume and delete them, give a recipe a standing permission within the person's
// own connected accounts, and approve its waiting changes. What reaches outside Slatebox needs recipes:grant
// on the token, which the person chose when they made it or allowed the app. The guardrails, each tested here:
//   1. never past the token's scopes (recipes:grant) or the person's own rights (their recipes, their role)
//   2. the team's and the server's switches still win
//   3. everything is in the activity log, naming the agent and the person it acted for
//   4. everything stays pausable and can be taken back
//   5. a connected app keeps today's limits unless its consent included recipes:grant; an automation
//      service's sign-in and a recipe's own run never reach outside
// Run with: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-agent-power.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { recipeActions } from '../enterprise/server/recipes/actions.mjs'
import { auditEntry } from '../enterprise/server/recipes/index.mjs'
import { mayReachOutside, OUTSIDE_SCOPE } from '../enterprise/server/recipes/service.mjs'
import { recipePrincipal } from '../enterprise/server/recipes/principal.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { boundActions, isNeverBound } from '../web/app/server/actions/exec-binding.mjs'
import { API_TOKEN_SCOPES, ENTERPRISE_ONLY_SCOPES } from '../web/app/server/api-token-core.mjs'
import { tokenPermissions } from '../web/app/imports/api/common/token-permissions.mjs'
import { RECIPE_TEMPLATES } from '../web/app/imports/api/common/recipe-templates.mjs'
import { DEFAULT_SCOPES } from '../web/app/server/oauth/core.mjs'
import { completeEntry } from '../web/app/server/audit/recorder.mjs'
import { buildEntry } from '../web/app/server/audit/events.mjs'
import * as testGraph from './fixtures/recipes/test-graph.mjs'
import { createRecipeWorld } from './fakes/recipe-world.mjs'

const TEAM = '9f1c2d3e-1234-4abc-8def-0123456789ab'
const CHANNEL = 'C0123ABCD45'
const READ_WRITE = ['recipes:read', 'recipes:write', 'recipes:run']
const ALL = [...READ_WRITE, OUTSIDE_SCOPE]
const triage = () => structuredClone(RECIPE_TEMPLATES.find((t) => t.id === 'web-bugs-triage').spec)
// built from words, every part inside Slatebox: reads Linear, keeps a board, posts nothing
const inside = () => ({
  schema: 'slatebox.recipe/1', engine: 'custom', name: 'Urgent issues on the incident board', summary: 'Every urgent Linear issue of the team, as a card.',
  when: { kind: 'vendor', event: 'linear.issue', slot: 'team' },
  read: [{ op: 'linear.issues', slot: 'team', filter: { state: 'open', priority: 'urgent' }, as: 'issues' }],
  make: { kind: 'board', component: 'incident-review', lanesBy: 'status' },
  into: { slate: 'new', name: 'Incident board', per: 'run', merge: 'replace' },
  slots: { team: { picker: 'linear-teams', label: 'Team' } },
})
const token = (userId = 'ana', scopes = ALL, extra = {}) => ({ kind: 'agent', userId, tokenId: `t_${userId}`, tokenName: 'Claude', scopes, ...extra })

// One world: a built-in that proposes a change outside (a pull request comment), recipes built from words, and
// the activity log as the server keeps it (each entry completed with the running call's actor, then checked).
function world() {
  const w = createRecipeWorld({
    recipes: [{ manifest: testGraph.manifest, run: testGraph.run }],
    vendors: { github: { tree: async () => ({ sha: 'abc1234', nodes: [{ key: 'web', text: 'web' }, { key: 'api', text: 'api' }], edges: [{ from: 'web', to: 'api' }] }) }, linear: { teamIssues: async () => ({ issues: [], complete: true }) }, slack: { isMember: async () => true } },
  })
  const log = []
  w.audits.push = (entry) => {
    const full = completeEntry(auditEntry(entry))
    return log.push(buildEntry({ scope: 'org1', at: new Date(), ...full, actor: full.actor || { kind: 'system' } }))
  }
  const drive = w.projects.addDrive({ ownerId: 'ana', orgId: 'org1', name: 'Platform' })
  for (const userId of ['ana', 'ben']) w.state.members.add(`${userId}:org1`) // the team the project is in
  const registry = createAppRegistry({ extraActions: recipeActions(() => w.service) })
  return { w, drive, log, registry, run: (who, id, input) => registry.run(who, id, input) }
}

// A built-in turned on by its person whose first run proposes a pull request comment: one card waiting.
async function waitingCard(t, who = t.w.person('ana')) {
  const { recipe } = await t.w.service.create(who, t.drive, { recipeId: 'test-graph', config: { repo: 'acme/api', propose: true } })
  await t.w.service.activate(who, recipe.instanceId)
  await t.w.drain()
  const card = await t.w.store.cards.findOne({ instanceId: recipe.instanceId, state: 'waiting' })
  assert.ok(card, 'a change waits for approval')
  return { instanceId: recipe.instanceId, card }
}

test('the contract: recipes:grant is a token permission, and grant, revoke and decideWrite are an agent\'s (HTTP, exec, MCP)', () => {
  assert.equal(OUTSIDE_SCOPE, 'recipes:grant')
  assert.ok(API_TOKEN_SCOPES.includes('recipes:grant') && ENTERPRISE_ONLY_SCOPES.includes('recipes:grant'))
  const words = tokenPermissions.find((p) => p.scope === 'recipes:grant')
  assert.ok(words && /outside Slatebox/.test(words.label) && /activity log/.test(words.explain), 'the token form and the consent page say what it allows')
  assert.doesNotMatch(`${words.label} ${words.explain}`, /\bAI\b/, 'copy says agent')
  const { registry } = world()
  assert.ok(registry.neededScopes().includes('recipes:grant'), 'MCP\'s challenge and the OAuth metadata offer it')
  const expect = {
    'recipes.grant': ['POST', '/recipes/{instanceId}/permissions', 'recipes:grant', 'recipes_grant'],
    'recipes.revoke': ['DELETE', '/recipe-permissions/{grantId}', 'recipes:write', 'recipes_revoke'],
    'recipes.decideWrite': ['POST', '/recipe-cards/{cardId}/decision', 'recipes:grant', 'recipes_decide_write'],
  }
  const bound = boundActions(registry).map((a) => a.id)
  for (const [id, [method, path, scope, tool]] of Object.entries(expect)) {
    const action = registry.get(id)
    assert.deepEqual(action.principals, ['person', 'agent'], id)
    assert.deepEqual([action.mounts.http.method, action.mounts.http.path, action.scope, action.tool.name], [method, path, scope, tool], id)
    assert.equal(action.idempotency, 'optional', `${id}: a bound write declares idempotency`)
    assert.equal(isNeverBound(id), false, id)
    assert.ok(bound.includes(id), `${id} is in the exec client`)
  }
  // what reaches outside says so to a host
  assert.equal(registry.get('recipes.grant').openWorld, true)
  assert.equal(registry.get('recipes.decideWrite').openWorld, true)
  assert.equal(registry.get('recipes.grant').tool.annotations.destructiveHint, true)
  // turning on and auto apply declare the scope they may also need
  for (const id of ['recipes.activate', 'recipes.update']) assert.deepEqual(registry.get(id).alsoScopes, ['recipes:grant'], id)
  // a team's and the server's switches stay a team admin's and an administrator's, in the app
  for (const id of ['recipes.team.set', 'recipes.admin.setEnabled', 'recipes.admin.pauseAll', 'recipes.admin.status']) {
    assert.deepEqual(registry.get(id).principals, ['person'], id)
    assert.equal(isNeverBound(id), true, id)
  }
})

test('an agent with recipes:grant does what its person could: turn on posting and library recipes, grant, approve, auto apply, pause, resume, delete', async () => {
  const t = world()
  const agent = token()
  // built from words, posting to Slack: drafted spec added and turned on by the agent
  const posts = await t.run(agent, 'recipes.create', { projectId: t.drive, recipeId: 'custom', spec: triage(), config: { team: [TEAM], channel: [CHANNEL] } })
  const postsId = posts.body.recipe.instanceId
  assert.ok(triage().write?.length, 'it posts outside Slatebox')
  assert.equal((await t.run(agent, 'recipes.activate', { instanceId: postsId })).body.recipe.state, 'active')
  // from the library (someone else's words): the agent turns it on too
  const fromLibrary = await t.w.service.create(agent, t.drive, { recipeId: 'custom', spec: triage(), config: { team: [TEAM], channel: [CHANNEL] }, libraryItemId: 'item1', libraryVersion: 1 })
  assert.equal((await t.run(agent, 'recipes.activate', { instanceId: fromLibrary.recipe.instanceId })).body.recipe.state, 'active')
  // scheduled
  const scheduled = await t.run(agent, 'recipes.update', { instanceId: postsId, triggers: [{ kind: 'schedule', cron: '0 9 * * 1', tz: 'America/Puerto_Rico' }] })
  assert.deepEqual(scheduled.body.recipe.triggers.map((x) => x.kind), ['schedule'])

  // a built-in waiting on a change outside: the agent approves it, made once through the person's connection
  const { instanceId, card } = await waitingCard(t)
  const done = await t.run(agent, 'recipes.decideWrite', { cardId: card._id, decision: 'approve' })
  assert.equal(done.body.state, 'done')
  assert.equal(t.w.performed.length, 1)
  // a standing permission: the next run makes it without a card
  const granted = await t.run(agent, 'recipes.grant', { instanceId, kind: 'github.pr_comment', scope: { repos: ['acme/api'] } })
  assert.equal(granted.body.describe, 'Comment on pull requests in acme/api')
  assert.equal((await t.w.store.grants.findOne({ _id: granted.body.grantId })).grantedBy, 'ana', 'granted for the person, as theirs')
  await t.w.store.cards.deleteMany({})
  t.w.advance(60_000)
  await t.w.service.runNow(t.w.person('ana'), instanceId)
  await t.w.drain()
  assert.equal(t.w.performed.length, 2, 'the permission made the change')
  // auto apply, once the first run was kept
  const mapId = (await t.w.store.instances.findOne({ _id: instanceId })).slateMap.map
  t.w.slates.keepAll(mapId)
  assert.equal((await t.run(agent, 'recipes.update', { instanceId, applyMode: 'auto' })).body.recipe.applyMode, 'auto')
  // pause, resume, delete
  assert.equal((await t.run(agent, 'recipes.pause', { instanceId: postsId })).body.recipe.state, 'paused')
  assert.equal((await t.run(agent, 'recipes.resume', { instanceId: postsId })).body.recipe.state, 'active')
  assert.equal((await t.run(agent, 'recipes.delete', { instanceId: postsId })).body.deleted, true)
  assert.equal(await t.w.store.instances.findOne({ _id: postsId }), null)
})

test('guardrail, scopes: without recipes:grant a token is told the permission it lacks, and nothing reaches outside', async () => {
  const t = world()
  const plain = token('ana', READ_WRITE)
  const lacks = (error) => error.status === 403 && error.code === 'insufficient_scope' && error.details?.requiredScope === 'recipes:grant' && /Create a token that has it/.test(error.message)
  const posts = await t.run(plain, 'recipes.create', { projectId: t.drive, recipeId: 'custom', spec: triage(), config: { team: [TEAM], channel: [CHANNEL] } })
  await assert.rejects(t.run(plain, 'recipes.activate', { instanceId: posts.body.recipe.instanceId }), lacks)
  assert.equal((await t.w.store.instances.findOne({ _id: posts.body.recipe.instanceId })).state, 'draft', 'still a draft')
  const { instanceId, card } = await waitingCard(t)
  await assert.rejects(t.run(plain, 'recipes.grant', { instanceId, kind: 'github.pr_comment', scope: { repos: ['acme/api'] } }), lacks)
  await assert.rejects(t.run(plain, 'recipes.decideWrite', { cardId: card._id, decision: 'approve' }), lacks)
  assert.equal(await t.w.store.grants.countDocuments({}), 0, 'no permission given')
  assert.equal((await t.w.store.cards.findOne({ _id: card._id })).state, 'waiting', 'the change still waits')
  assert.equal(t.w.performed.length, 0, 'nothing changed outside Slatebox')
  const mapId = (await t.w.store.instances.findOne({ _id: instanceId })).slateMap.map
  t.w.slates.keepAll(mapId)
  await assert.rejects(t.run(plain, 'recipes.update', { instanceId, applyMode: 'auto' }), lacks)
  // what stays inside Slatebox needs no more than recipes:write (agent parity 2 stands)
  assert.equal(inside().write, undefined)
  const kept = await t.run(plain, 'recipes.create', { projectId: t.drive, recipeId: 'custom', spec: inside(), config: { team: [TEAM] } })
  assert.equal((await t.run(plain, 'recipes.activate', { instanceId: kept.body.recipe.instanceId })).body.recipe.state, 'active')
})

test('guardrail, the person\'s own rights: another person\'s agent, even a manager\'s, never grants, approves or turns on what is not theirs', async () => {
  const t = world()
  t.w.projects.share(t.drive, 'ben', 'manager')
  const ben = token('ben')
  const { instanceId, card } = await waitingCard(t)
  await assert.rejects(t.run(ben, 'recipes.grant', { instanceId, kind: 'github.pr_comment', scope: { repos: ['acme/api'] } }), { status: 403, code: 'not_owner' })
  await assert.rejects(t.run(ben, 'recipes.decideWrite', { cardId: card._id, decision: 'approve' }), { status: 403, code: 'not_owner' })
  const draft = await t.w.service.create(t.w.person('ana'), t.drive, { recipeId: 'custom', spec: triage(), config: { team: [TEAM], channel: [CHANNEL] } })
  await assert.rejects(t.run(ben, 'recipes.activate', { instanceId: draft.recipe.instanceId }), { status: 403, code: 'not_owner' })
  // a stranger's agent does not see the recipe at all
  await assert.rejects(t.run(token('cy'), 'recipes.grant', { instanceId, kind: 'github.pr_comment', scope: { repos: ['acme/api'] } }), { status: 404 })
  // the hard limits and the recipe's own offer bound the agent exactly as they bound the person
  await assert.rejects(t.run(token(), 'recipes.grant', { instanceId, kind: 'github.pull_request', scope: {} }), { status: 400, code: 'not_offered' })
  // an agent never adds to a project its person cannot see
  const dees = t.w.projects.addDrive({ ownerId: 'dee', orgId: 'org1' })
  await assert.rejects(t.run(token(), 'recipes.create', { projectId: dees, recipeId: 'test-graph', config: { repo: 'acme/api' } }), { status: 404 })
  // once the person no longer edits the project, their agent cannot approve its changes either
  t.w.projects.share(dees, 'ana', 'editor')
  const theirs = await waitingCard({ ...t, drive: dees })
  t.w.projects.unshare(dees, 'ana')
  await assert.rejects(t.run(token(), 'recipes.decideWrite', { cardId: theirs.card._id, decision: 'approve' }), { status: 403, code: 'forbidden' })
  assert.equal(t.w.performed.length, 0)
  assert.equal(await t.w.store.grants.countDocuments({}), 0)
})

test('guardrail, the team\'s and the server\'s switches win over the agent', async () => {
  const t = world()
  const agent = token()
  const { instanceId, card } = await waitingCard(t)
  const draft = await t.run(agent, 'recipes.create', { projectId: t.drive, recipeId: 'custom', spec: triage(), config: { team: [TEAM], channel: [CHANNEL] } })
  t.w.state.orgOff.add('org1') // a team admin stopped recipes for the team
  const off = { status: 409, code: 'recipes_off' }
  await assert.rejects(t.run(agent, 'recipes.grant', { instanceId, kind: 'github.pr_comment', scope: { repos: ['acme/api'] } }), off)
  await assert.rejects(t.run(agent, 'recipes.decideWrite', { cardId: card._id, decision: 'approve' }), off)
  await assert.rejects(t.run(agent, 'recipes.activate', { instanceId: draft.body.recipe.instanceId }), off)
  // and changing the team's switch stays the team admin's, in the app
  t.w.state.members.add('ana:org1:admin')
  await assert.rejects(t.run(agent, 'recipes.team.set', { orgId: 'org1', allowed: true }), { status: 403, code: 'session_required' })
  t.w.state.orgOff.delete('org1')
  t.w.state.installEnabled = false // the server's install switch
  await assert.rejects(t.run(agent, 'recipes.grant', { instanceId, kind: 'github.pr_comment', scope: { repos: ['acme/api'] } }), off)
  await assert.rejects(t.run(agent, 'recipes.decideWrite', { cardId: card._id, decision: 'approve' }), off)
  assert.equal(await t.w.store.grants.countDocuments({}), 0)
  assert.equal(t.w.performed.length, 0)
  assert.equal((await t.w.store.cards.findOne({ _id: card._id })).state, 'waiting')
})

test('guardrail, the activity log: each of the agent\'s steps is recorded as the agent\'s, for its person', async () => {
  const t = world()
  const agent = token()
  const { instanceId, card } = await waitingCard(t)
  const posts = await t.run(agent, 'recipes.create', { projectId: t.drive, recipeId: 'custom', spec: triage(), config: { team: [TEAM], channel: [CHANNEL] } })
  t.log.length = 0
  await t.run(agent, 'recipes.activate', { instanceId: posts.body.recipe.instanceId })
  await t.run(agent, 'recipes.decideWrite', { cardId: card._id, decision: 'approve' })
  const granted = await t.run(agent, 'recipes.grant', { instanceId, kind: 'github.pr_comment', scope: { repos: ['acme/api'] } })
  await t.run(agent, 'recipes.revoke', { grantId: granted.body.grantId })
  await t.run(agent, 'recipes.pause', { instanceId: posts.body.recipe.instanceId })
  await t.run(agent, 'recipes.delete', { instanceId: posts.body.recipe.instanceId })
  const actions = t.log.map((e) => e.action)
  for (const action of ['recipe.enabled', 'recipe.outside_write', 'recipe.permission_granted', 'recipe.permission_revoked', 'recipe.paused', 'recipe.deleted'])
    assert.ok(actions.includes(action), `${action} is recorded`)
  for (const entry of t.log) {
    assert.equal(entry.actor.kind, 'agent', `${entry.action}: done by an agent`)
    assert.equal(entry.actor.userId, 'ana', `${entry.action}: for its person`)
    assert.equal(entry.actor.tokenName, 'Claude', `${entry.action}: naming the agent`)
    assert.equal(entry.via, 'api')
  }
  // over MCP it says so
  t.log.length = 0
  const second = await waitingCard(t)
  t.log.length = 0
  await t.run({ ...agent, via: 'mcp' }, 'recipes.decideWrite', { cardId: second.card._id, decision: 'decline' })
  await t.run({ ...agent, via: 'mcp' }, 'recipes.grant', { instanceId: second.instanceId, kind: 'github.pr_comment', scope: { repos: ['acme/api'] } })
  assert.ok(t.log.length && t.log.every((e) => e.via === 'mcp' && e.actor.kind === 'agent' && e.actor.userId === 'ana'))
})

test('guardrail, pausable and undoable: the person (or the agent) pauses everything and takes any permission back', async () => {
  const t = world()
  const agent = token()
  const ana = t.w.person('ana')
  const { instanceId, card } = await waitingCard(t)
  const granted = await t.run(agent, 'recipes.grant', { instanceId, kind: 'github.pr_comment', scope: { repos: ['acme/api'] } })
  // the person takes the agent's permission back in the app: the recipe stops until resumed
  await t.w.service.revoke(ana, granted.body.grantId)
  assert.equal((await t.w.store.instances.findOne({ _id: instanceId })).state, 'paused', 'a revoked permission pauses the recipe')
  assert.equal((await t.w.permissions.liveGrants(instanceId)).length, 0)
  // a revoke needs only recipes:write: any agent of the person may narrow
  const again = await t.run(agent, 'recipes.grant', { instanceId, kind: 'github.pr_comment', scope: { repos: ['acme/api'] } })
  assert.equal((await t.run(token('ana', READ_WRITE), 'recipes.revoke', { grantId: again.body.grantId })).body.revoked, true)
  // "pause all my recipes": while paused, the agent's approval is refused too
  await t.w.service.resume(ana, instanceId)
  await t.w.service.pauseMine(ana, true)
  await assert.rejects(t.run(agent, 'recipes.decideWrite', { cardId: card._id, decision: 'approve' }), { status: 409, code: 'recipes_paused' })
  await t.w.service.pauseMine(ana, false)
  // a changed spec ends every standing permission the agent gave a recipe built from words
  const posts = await t.run(agent, 'recipes.create', { projectId: t.drive, recipeId: 'custom', spec: triage(), config: { team: [TEAM], channel: [CHANNEL] } })
  const postsId = posts.body.recipe.instanceId
  await t.run(agent, 'recipes.grant', { instanceId: postsId, kind: 'slack.post', scope: { channels: [CHANNEL] } })
  assert.equal((await t.w.permissions.liveGrants(postsId)).length, 1)
  const changed = triage()
  changed.read[0].filter.label = 'Urgent'
  const updated = await t.run(agent, 'recipes.update', { instanceId: postsId, spec: changed })
  assert.equal(updated.body.permissionsCancelled, 1)
  // auto apply the agent turned on is switched back by the person
  const mapId = (await t.w.store.instances.findOne({ _id: instanceId })).slateMap.map
  t.w.slates.keepAll(mapId)
  await t.run(agent, 'recipes.update', { instanceId, applyMode: 'auto' })
  assert.equal((await t.w.service.update(ana, instanceId, { applyMode: 'suggest' })).recipe.applyMode, 'suggest')
})

test('guardrail, connected apps: an app keeps today\'s limits unless its consent included recipes:grant; automation sign-ins and a recipe\'s own run never reach outside', async () => {
  const t = world()
  // a third-party app connected over OAuth gets recipes:grant only by asking for it and the person allowing it
  assert.equal(DEFAULT_SCOPES.includes('recipes:grant'), false)
  const app = token('ana', READ_WRITE, { oauth: true, tokenName: 'Some app' })
  const { instanceId, card } = await waitingCard(t)
  await assert.rejects(t.run(app, 'recipes.grant', { instanceId, kind: 'github.pr_comment', scope: { repos: ['acme/api'] } }), (e) => e.code === 'insufficient_scope' && /Reconnect the app and allow recipes:grant/.test(e.message))
  await assert.rejects(t.run(app, 'recipes.decideWrite', { cardId: card._id, decision: 'approve' }), { code: 'insufficient_scope' })
  const posts = await t.run(app, 'recipes.create', { projectId: t.drive, recipeId: 'custom', spec: triage(), config: { team: [TEAM], channel: [CHANNEL] } })
  await assert.rejects(t.run(app, 'recipes.activate', { instanceId: posts.body.recipe.instanceId }), (e) => e.code === 'insufficient_scope' && /Reconnect the app/.test(e.message))
  // allowed at consent: as the person's own agent
  const consented = { ...app, scopes: ALL }
  assert.equal((await t.run(consented, 'recipes.decideWrite', { cardId: card._id, decision: 'approve' })).body.state, 'done')
  // an automation service's sign-in (Zapier, Make) reaches only its own actions, whatever its scopes
  const zapier = token('ana', ALL, { oauth: true, onlyActions: ['recipes.list'], firstParty: 'zapier' })
  assert.equal(mayReachOutside(zapier), false)
  await assert.rejects(t.run(zapier, 'recipes.grant', { instanceId, kind: 'github.pr_comment', scope: { repos: ['acme/api'] } }), { status: 403, code: 'token_not_for_this' })
  await assert.rejects(t.w.service.grant(zapier, instanceId, { kind: 'github.pr_comment', scope: { repos: ['acme/api'] } }), { status: 403, code: 'session_required' })
  // a recipe's own run acts with its owner's rights on slates, never for them outside Slatebox
  const own = recipePrincipal({ _id: instanceId, ownerId: 'ana', recipeId: 'test-graph', colorIndex: 0 }, 'run1', testGraph.manifest)
  assert.equal(mayReachOutside({ ...own, scopes: [...own.scopes, 'recipes:grant'] }), false)
  await assert.rejects(t.w.service.grant(own, instanceId, { kind: 'github.pr_comment', scope: { repos: ['acme/api'] } }), { status: 403, code: 'session_required' })
  // a guest never
  assert.equal(mayReachOutside({ kind: 'guest', userId: 'gus', scopes: ALL }), false)
  assert.equal(await t.w.store.grants.countDocuments({}), 0)
})
