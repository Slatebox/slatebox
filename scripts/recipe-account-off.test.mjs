// A company's directory turns someone's account off: their recipes wait, in the team's projects and in their own, and go
// on when the account is turned on again. The real directory call, the real recipe start and runner, over one database.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-account-off.test.mjs
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import * as testGraph from './fixtures/recipes/test-graph.mjs'

meteor.Meteor.settings.slateboxAPI = { publicKey: 'pk-test', secretKey: 'sk-test-relay-secret' }
// no relay here
meteor.Meteor.settings.public = { ...meteor.Meteor.settings.public, wsUrl: 'ws://relay.invalid' }
const realFetch = globalThis.fetch
globalThis.fetch = async (url, options) => (String(url).startsWith('http://relay.invalid') ? { status: 200, text: async () => '{"ok":true,"control":1}' } : realFetch(url, options))
// the script runner finds its worker in the built app; no script runs here
meteor.mock('server/exec/meteor', { createMeteorExec: () => ({}), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null })
// nothing here saves a slate or asks an agent: the parts of the app a recipe does that with stay out
meteor.mock('server/actions/mount', { deps: {}, idempotency: {} })
meteor.mock('server/agents/suggestions-meteor', { suggestions: {} })
meteor.mock('server/methods/creative-slates', { presentationRights: async () => null, resolvePresentationSlate: async () => null })
meteor.mock('server/library/meteor', { seedLibraryRecipes: async () => {} })
// enterprise code names the app's files as Meteor does, some without their ending
const app = new URL('../web/app/', import.meta.url)
registerHooks({
  resolve(specifier, context, next) {
    if (!/^\/(server|imports)\//.test(specifier)) return next(specifier, context)
    const found = ['', '.js', '.mjs', '/index.js', '/index.mjs'].map((ending) => new URL(`.${specifier}${ending}`, app)).find((url) => /\.m?js$/.test(url.pathname) && existsSync(url))
    return next(found ? found.href : specifier, context)
  },
})
const { scimService } = await import('../web/app/server/scim/meteor.js')
const { projectsCore } = await import('../web/app/server/projects/meteor.js')
const { createProjectsApi } = await import('../web/app/server/projects/api.mjs')
const { relaySeats } = await import('../web/app/server/common/relay-seats-meteor.js')
const { startRecipes } = await import('../enterprise/server/recipes/meteor.js')
relaySeats.stop()
const { db } = meteor

const ran = []
const entry = {
  manifest: { ...testGraph.manifest, integration: null, needs: {}, outputs: [], intercepts: [], cost: { ...testGraph.manifest.cost, tokensPerRun: [0, 0] } },
  run: async () => { ran.push('ran'); return { desired: { slates: [] } } },
}
const { queue, runner, store } = startRecipes({
  via: 'cloud', projects: createProjectsApi(projectsCore), recipeFor: () => entry, catalog: () => [entry.manifest], log() {}, audit: async () => {},
})
const turn = (active) => scimService.patchUser('A', 'person', { Operations: [{ op: 'replace', path: 'active', value: active }] }, 'https://app.example/scim/v2')

/** One run of this recipe, as a server's worker takes it. → [whether the recipe itself ran, the run, the recipe after it] */
async function runNow(instanceId) {
  const before = ran.length
  await queue.enqueue(await store.instances.findOne({ _id: instanceId }), { kind: 'schedule' })
  const claimed = await queue.claim()
  assert.equal(claimed?.instance._id, instanceId)
  await runner.runOne(claimed)
  return [ran.length > before, await store.runs.findOne({ _id: claimed.run._id }), await store.instances.findOne({ _id: instanceId })]
}

test('an account a directory turned off: its recipes wait, and go on when it is turned on again', async () => {
  await db.organizations.insertOne({ _id: 'A', name: 'Acme' })
  const member = (_id, owner) => ({ _id, orgId: 'A', isOrgOwner: owner, teams: [{ orgId: 'A', owner, via: 'invite' }], emails: [{ address: `${_id}@a.example`, verified: true }], profile: {}, services: {} })
  await db.users.insertMany([member('owner', true), member('person', false)])
  await db.ssoConnections.insertOne({ _id: 'sso-a', orgId: 'A', enabled: true, protocol: 'oidc', domains: [{ domain: 'a.example', verifiedAt: new Date() }] })
  const drive = (_id, ownerId, orgId) => ({ _id, rootId: _id, parentId: null, depth: 0, name: _id, ownerId, orgId })
  await db.projects.insertMany([drive('teams', 'owner', 'A'), drive('own', 'person', null)])
  await db.projectAccess.insertOne({ _id: 'g1', kind: 'user', projectId: 'teams', userId: 'person', orgId: null, role: 'editor' })
  const recipe = (_id, projectId, orgId) => ({ _id, recipeId: entry.manifest.id, name: _id, ownerId: 'person', projectId, orgId, state: 'active', config: {}, slateMap: {}, triggers: [], lock: null })
  await store.instances.insertMany([recipe('in-teams', 'teams', 'A'), recipe('in-own', 'own', null)])

  for (const id of ['in-teams', 'in-own']) assert.equal((await runNow(id))[0], true, `${id}: it runs`)

  await turn(false)
  assert.equal((await db.users.findOne({ _id: 'person' })).isDisabled, true)
  for (const id of ['in-teams', 'in-own']) {
    const [did, run, instance] = await runNow(id)
    assert.deepEqual([did, run.state, run.skippedReason, instance.state], [false, 'skipped', 'paused', 'active'], `${id}: it waits, and stays on`)
  }

  await turn(true)
  assert.notEqual((await db.users.findOne({ _id: 'person' })).isDisabled, true)
  for (const id of ['in-teams', 'in-own']) assert.equal((await runNow(id))[0], true, `${id}: it runs again`)
})
