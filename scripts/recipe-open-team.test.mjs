// A recipe runs on in its own team's project when the person it runs for looks at another of their teams: their right is asked
// in the recipe's team, never in the open one. It stops when they really left.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-open-team.test.mjs
import './enterprise-resolve.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import * as testGraph from './fixtures/recipes/test-graph.mjs'
import { createRecipeWorld } from './fakes/recipe-world.mjs'
import { projectWorld } from './project-test-stores.mjs'
import { createProjectsApi } from '../web/app/server/projects/api.mjs'
import * as memberships from '../web/app/server/teams/memberships.mjs'

const wiring = readFileSync(new URL('../enterprise/server/recipes/meteor.js', import.meta.url), 'utf8')
// the server's own question, as it stands in the file (plain node cannot load it), asked of these accounts
const line = wiring.match(/^ {4}isMember: (async .*),$/m)[1]
const askedOf = (users) => new Function('Meteor', 'MEMBERSHIP_FIELDS', 'isMemberOf', `return ${line}`)({ users: { findOneAsync: async ({ _id }) => users[_id] ?? null } }, memberships.MEMBERSHIP_FIELDS, memberships.isMemberOf) // eslint-disable-line no-new-func

async function running() {
  const w = createRecipeWorld({ recipes: [{ manifest: testGraph.manifest, run: testGraph.run }], vendors: { github: { tree: async () => ({ nodes: [{ key: 'web', text: 'web' }], edges: [], sha: 'abc1234' }) } } })
  const users = { ana: { _id: 'ana', orgId: 'A', teams: [{ orgId: 'A', owner: true }, { orgId: 'B' }] } }
  const isMember = askedOf(users)
  w.state.members = { has: (key) => isMember(...key.split(':')) }
  const drive = w.projects.addDrive({ ownerId: 'ana', orgId: 'A', name: 'Platform' })
  const ana = w.person('ana')
  const { recipe } = await w.service.create(ana, drive, { recipeId: 'test-graph', config: { repo: 'acme/api' } })
  await w.service.activate(ana, recipe.instanceId)
  await w.drain()
  const run = async () => {
    w.advance(60_000)
    await w.queue.enqueue(await w.store.instances.findOne({ _id: recipe.instanceId }), { kind: 'schedule' })
    return (await w.drain())[0]
  }
  return { w, users, ana, id: recipe.instanceId, run, row: () => w.store.instances.findOne({ _id: recipe.instanceId }) }
}

test('its owner has another team open: the recipe runs', async () => {
  const r = await running()
  r.users.ana.orgId = 'B'
  assert.equal((await r.run()).state, 'done')
  assert.equal((await r.row()).state, 'active')
  assert.deepEqual(r.w.pauseMails, [])
})

test('its owner really left the team: it stops, and they are told', async () => {
  const r = await running()
  r.users.ana = { _id: 'ana', orgId: 'B', teams: [{ orgId: 'B' }] }
  assert.equal((await r.run()).run.skippedReason, 'blocked_access')
  assert.deepEqual([(await r.row()).state, (await r.row()).pausedReason], ['blocked_access', 'access'])
  assert.equal(r.w.pauseMails.length, 1)
})

// a project of team A, open to the whole team for editing; ben belongs to A and B
async function teamProject() {
  const w = projectWorld()
  const core = w.core
  const at = (orgId, teams) => w.users.updateOne({ _id: 'ben' }, { $set: { orgId, teams: teams.map((one) => ({ orgId: one })) } })
  await w.projects.insertOne({ _id: 'pA', name: 'Plan', ownerId: 'ana', orgId: 'A', rootId: 'pA', parentId: null, depth: 0, sharingRevision: 1 })
  await w.projectAccess.insertOne({ _id: 'g1', projectId: 'pA', kind: 'team', userId: null, orgId: 'A', role: 'editor', accessKey: null })
  return { w, at, api: createProjectsApi(core) }
}
test('a run\'s own way to the project asks for its owner in the project\'s team; a page\'s way is as it was', async () => {
  const { w, at, api } = await teamProject()
  await at('A', ['A', 'B'])
  assert.deepEqual([await api.roleFor('ben', 'pA'), await api.inItsTeam.roleFor('ben', 'pA')], ['editor', 'editor'])
  await at('B', ['A', 'B'])
  assert.deepEqual([await api.roleFor('ben', 'pA'), await api.inItsTeam.roleFor('ben', 'pA')], [null, 'editor'])
  const folder = await api.inItsTeam.ensureManagedFolder('ben', 'pA', { key: 'maps', name: 'Maps', instanceId: 'i1' })
  assert.ok(folder?._id)
  await assert.rejects(api.ensureFolder('ben', 'pA', 'By a page'))
  await w.slates.insertOne({ _id: 's1', shareId: 'share-s1', userId: 'ana', orgId: 'A', projectId: 'pA', options: { id: 's1', name: 'Map' }, lastSaved: 1 })
  // which of its slates they may open is asked for them in the team that way stands for
  const asked = []
  const spied = createProjectsApi({ ...w.core, listed: (who, ids) => { asked.push(who.user.orgId); return w.core.listed(who, ids) } })
  for (const from of [spied, spied.inItsTeam]) assert.deepEqual((await from.listSlates('pA', { userId: 'ben' })).map((row) => row._id), ['s1'])
  assert.deepEqual(asked, ['B', 'A'])
  await at('B', ['B'])
  assert.equal(await api.inItsTeam.roleFor('ben', 'pA'), null, 'out of the team: nothing of it is theirs')
  await assert.rejects(api.inItsTeam.ensureFolder('ben', 'pA', 'More'))
})

test('the server\'s runs go that way, and save with it', () => {
  assert.match(wiring, /createRunner\(\{\s+reader,\s+store, queue, clock, recipeFor, projects: projects\.inItsTeam,/)
  assert.match(wiring, /resolvePresentationSlate\(shareId, token\.userId, true, null, \{ inItsTeam: true \}\)/)
})

test('somebody loses a right elsewhere while another team is open: their recipe goes on, its own team still gives them the project', async () => {
  const r = await running()
  r.w.projects.elsewhere.add('ana')
  assert.equal(await r.w.projects.api.roleFor('ana', (await r.row()).projectId), null)
  assert.deepEqual(await r.w.service.ownerLostAccess('ana'), { stopped: 0 })
  assert.equal((await r.row()).state, 'active')
})

test('undoing a run asks for its project and every slate it saved, before anything goes back', async () => {
  const r = await running()
  const run = (await r.w.store.runs.find({ instanceId: r.id }).toArray()).find((one) => one.changes?.length)
  let asked = null
  await assert.rejects(r.w.service.undoRun(r.ana, run._id, { mayChange: async (find) => { asked = await find(); throw new Error('no') } }), /^Error: no$/)
  assert.deepEqual(asked, [{ projectId: (await r.row()).projectId }, ...new Set(run.changes.map((one) => one.slateId))].map((one) => (typeof one === 'string' ? { slateId: one } : one)))
  assert.deepEqual(await r.w.store.runs.findOne({ _id: run._id }), run, 'nothing went back')
})

test('where a recipe is, by its own id, its webhook\'s, permission\'s or waiting change\'s: said to who may open the project', async () => {
  const { w, id } = await running()
  const { projectId } = await w.store.instances.findOne({ _id: id })
  await w.store.hooks.insertOne({ _id: 'hookofone', scope: { instanceId: id, projectId } })
  await w.store.hooks.insertOne({ _id: 'hookofall', scope: { instanceId: null, projectId } })
  await w.store.grants.insertOne({ _id: 'grant1', instanceId: id })
  await w.store.cards.insertOne({ _id: 'card1', instanceId: id })
  const names = [{ instanceId: id }, { hookId: 'hookofone' }, { hookId: 'hookofall' }, { grantId: 'grant1' }, { cardId: 'card1' }]
  for (const name of names) {
    assert.deepEqual(await w.service.placeOf(w.person('ana'), name), { projectId }, JSON.stringify(name))
    assert.equal(await w.service.placeOf(w.person('eve'), name), null, `a stranger, ${JSON.stringify(name)}`)
  }
  for (const name of [{ instanceId: 'nobody' }, { hookId: 'nobody' }, { grantId: { $ne: 1 } }, {}]) assert.equal(await w.service.placeOf(w.person('ana'), name), null)
})
