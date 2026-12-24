// A company's directory turns someone's account off: their recipes wait, in the team's projects and in their own, and so
// does what they had queued to send; both go on when the account is turned on again. The real directory call, the real
// recipe start, runner and webhook sender (to a receiver on this machine), over one database.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-account-off.test.mjs
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { createServer } from 'node:http'
import { registerHooks } from 'node:module'
import { after, before, test } from 'node:test'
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
const { createOutbound } = await import('../enterprise/server/recipes/webhooks/outbound.mjs')
const { loadMasterKey, seal } = await import('../web/app/server/metering/vault.mjs')
relaySeats.stop()
const { db } = meteor

const ran = []
const entry = {
  manifest: { ...testGraph.manifest, integration: null, needs: {}, outputs: [], intercepts: [], cost: { ...testGraph.manifest.cost, tokensPerRun: [0, 0] } },
  run: async () => { ran.push('ran'); return { desired: { slates: [] } } },
}
// where the webhooks go: a receiver on this machine, which a development server may reach
const received = []
const receiver = createServer((request, response) => { received.push(request.headers['slatebox-delivery']); request.resume(); response.end() })
await new Promise((resolve) => { receiver.listen(0, '127.0.0.1', resolve) })
receiver.unref()
after(() => receiver.close())
const origin = `http://127.0.0.1:${receiver.address().port}`
process.env.SLATEBOX_KEY_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64')
meteor.Meteor.isDevelopment = true
meteor.Meteor.settings.public.env = 'dev'
meteor.Meteor.settings.connectors = { devOrigins: [origin] }

// the same recipe, with a step a webhook must approve
const approved = { ...entry, manifest: { ...entry.manifest, intercepts: ['graph.ready'] } }
const { queue, runner, store, outbound, inbound } = startRecipes({
  via: 'cloud', projects: createProjectsApi(projectsCore), recipeFor: (instance) => (instance?._id === 'in-owners' ? approved : entry), catalog: () => [entry.manifest], log() {}, audit: async () => {},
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

before(async () => {
  await db.organizations.insertOne({ _id: 'A', name: 'Acme' })
  const member = (_id, owner) => ({ _id, orgId: 'A', isOrgOwner: owner, teams: [{ orgId: 'A', owner, via: 'invite' }], emails: [{ address: `${_id}@a.example`, verified: true }], profile: {}, services: {} })
  await db.users.insertMany([member('owner', true), member('person', false), { ...member('other', false), orgId: 'B', teams: [{ orgId: 'B', owner: false, via: 'invite' }] }])
  await db.ssoConnections.insertOne({ _id: 'sso-a', orgId: 'A', enabled: true, protocol: 'oidc', domains: [{ domain: 'a.example', verifiedAt: new Date() }] })
  const drive = (_id, ownerId, orgId) => ({ _id, rootId: _id, parentId: null, depth: 0, name: _id, ownerId, orgId })
  await db.projects.insertMany([drive('teams', 'owner', 'A'), drive('own', 'person', null), drive('others', 'other', 'B')])
  await db.projectAccess.insertOne({ _id: 'g1', kind: 'user', projectId: 'teams', userId: 'person', orgId: null, role: 'editor' })
  const recipe = (_id, projectId, orgId) => ({ _id, recipeId: entry.manifest.id, name: _id, ownerId: 'person', projectId, orgId, state: 'active', config: {}, slateMap: {}, triggers: [], lock: null })
  await store.instances.insertMany([recipe('in-teams', 'teams', 'A'), recipe('in-own', 'own', null), { ...recipe('in-others', 'others', 'B'), ownerId: 'other' }])
  const secret = (id) => ({ id: 's', sealed: seal({ master: loadMasterKey(), owner: { ownerType: 'recipeHook', ownerId: id, provider: 'webhook' }, plaintext: 'whsec_test' }), created: new Date(), retiresAt: null })
  const hook = (instanceId, ownerId, projectId) => ({ _id: `hook-${instanceId}`, ownerId, direction: 'outbound', state: 'active', url: `${origin}/${instanceId}`, events: ['*'], scope: { instanceId, projectId }, secrets: [secret(`hook-${instanceId}`)], failures: 0 })
  await store.hooks.insertMany([hook('in-teams', 'person', 'teams'), hook('in-own', 'person', 'own'), hook('in-others', 'other', 'others')])
})

test('an account a directory turned off: its recipes wait, and go on when it is turned on again', async () => {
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

/** Something these recipes say to their webhook, queued. → the deliveries' ids */
async function queued(...ids) {
  await store.deliveries.deleteMany({}) // (the runs before said things of their own)
  const written = await Promise.all(ids.map(async (id) => outbound.emit({ type: 'ping', instance: await store.instances.findOne({ _id: id }), data: { hookId: `hook-${id}` } })))
  assert.deepEqual(written.map((one) => one.length), ids.map(() => 1))
  return written.map(([one]) => one._id)
}
/** The time of what waits has come (it is looked at again ten minutes later). */
const later = () => store.deliveries.updateMany({ state: 'pending' }, { $set: { nextAt: new Date(Date.now() - 1000) } })

test('what they had queued to send waits too, and leaves once when the account is turned on again; nobody else\'s waits', async () => {
  const [teams, own, others] = await queued('in-teams', 'in-own', 'in-others')
  await turn(false)
  for (let look = 0; look < 3; look += 1) {
    await outbound.deliverDue()
    await later()
  }
  assert.deepEqual(received, [others], 'only what someone else sends has left')
  for (const id of [teams, own]) {
    const row = await store.deliveries.findOne({ _id: id })
    assert.deepEqual([row.state, row.attempt, row.leaseUntil], ['pending', 0, null], `${id}: it waits, and no try is used up`)
  }
  assert.equal((await store.hooks.findOne({ _id: 'hook-in-own' })).failures, 0, 'nothing counts against the webhook')

  await turn(true)
  await Promise.all([outbound.deliverDue(), outbound.deliverDue()]) // two servers look at the same moment
  await later()
  await outbound.deliverDue()
  assert.deepEqual([...received].sort(), [teams, own, others].sort(), 'each left once')
  for (const id of [teams, own]) assert.equal((await store.deliveries.findOne({ _id: id })).state, 'delivered', id)
})

test('one that was being sent at that moment arrives, and is not sent again', async () => {
  received.length = 0
  const [id] = await queued('in-own')
  let off = false
  // the account goes off right after the sender found it on: its request is on its way
  const real = meteor.Meteor.users.findOneAsync
  meteor.Meteor.users.findOneAsync = async function find(selector, ...rest) {
    const found = await real.call(this, selector, ...rest)
    if (!off && selector?.isDisabled === true && selector._id === 'person') { off = true; await turn(false) }
    return found
  }
  try { await outbound.deliverDue() } finally { meteor.Meteor.users.findOneAsync = real }
  assert.deepEqual([off, received], [true, [id]])
  await turn(true)
  await later()
  await outbound.deliverDue()
  assert.deepEqual(received, [id])
})

test('an inbound webhook of theirs says to send again later, and keeps nothing', async () => {
  await store.hooks.insertOne({ ...await store.hooks.findOne({ _id: 'hook-in-own' }), _id: 'hook-inbound', direction: 'inbound' })
  const { signatureHeader } = await import('../enterprise/server/recipes/webhooks/sign.mjs')
  const sealed = seal({ master: loadMasterKey(), owner: { ownerType: 'recipeHook', ownerId: 'hook-inbound', provider: 'webhook' }, plaintext: 'whsec_in' })
  await store.hooks.updateOne({ _id: 'hook-inbound' }, { $set: { secrets: [{ id: 's', sealed, created: new Date(), retiresAt: null }] } })
  const rawBody = JSON.stringify({ data: {} })
  const post = () => inbound.handle({ hookId: 'hook-inbound', rawBody, headers: { 'slatebox-signature': signatureHeader([{ plain: 'whsec_in' }], rawBody, Math.floor(Date.now() / 1000)) } })
  await turn(false)
  const answer = await post()
  assert.deepEqual([answer.status, answer.headers['Retry-After']], [503, '3600'])
  await turn(true)
  assert.notEqual((await post()).status, 503, 'taken again')
})

test('a teammate\'s recipe their webhook must approve is skipped, and says why; one that may go on without it goes on', async () => {
  const { SKIP_WORDS } = await import('../enterprise/common/recipes/words.mjs')
  const { SKIPPED_WORDS } = await import('../enterprise/client/recipes/recipesModel.mjs')
  await store.instances.insertOne({ ...await store.instances.findOne({ _id: 'in-teams' }), _id: 'in-owners', ownerId: 'owner', lock: null })
  await db.projectAccess.updateOne({ _id: 'g1' }, { $set: { role: 'manager' } }) // who may add a webhook to a teammate's recipe
  await store.hooks.insertOne({ ...await store.hooks.findOne({ _id: 'hook-in-teams' }), _id: 'hook-approves', direction: 'intercept', point: 'graph.ready', failMode: 'closed', scope: { instanceId: 'in-owners', projectId: 'teams' } })
  await turn(false)
  const [, run] = await runNow('in-owners')
  assert.deepEqual([run.state, run.skippedReason], ['skipped', 'hook_waits'])
  assert.ok(run.log.some((line) => /waits: the account of the person who added it is paused/.test(JSON.stringify(line))), 'in the run\'s log')
  for (const words of [SKIP_WORDS, SKIPPED_WORDS]) assert.match(words[run.skippedReason], /account of the person who added .+ webhook is paused/)
  await store.hooks.updateOne({ _id: 'hook-approves' }, { $set: { failMode: 'open' } })
  assert.equal((await runNow('in-owners'))[1].skippedReason ?? null, null, 'goes on without it')
  await turn(true)
})

test('turned off in one of their teams: only that team\'s deliveries wait, and leave if the webhook is still theirs', async () => {
  received.length = 0
  const drive = (_id, ownerId, orgId) => ({ _id, rootId: _id, parentId: null, depth: 0, name: _id, ownerId, orgId })
  await db.users.updateOne({ _id: 'person' }, { $set: { teams: [{ orgId: 'A', owner: false, via: 'invite' }, { orgId: 'B', owner: false, via: 'invite' }] } })
  await db.projects.insertMany([drive('open-to-team', 'owner', 'A'), drive('in-b', 'person', 'B')])
  await db.projectAccess.insertOne({ _id: 'g-team', kind: 'team', projectId: 'open-to-team', userId: null, orgId: 'A', role: 'editor' })
  const like = async (_id, projectId, orgId) => {
    await store.instances.insertOne({ ...await store.instances.findOne({ _id: 'in-teams' }), _id, projectId, orgId, lock: null, state: 'active' })
    const sealed = seal({ master: loadMasterKey(), owner: { ownerType: 'recipeHook', ownerId: `hook-${_id}`, provider: 'webhook' }, plaintext: 'whsec_test' })
    await store.hooks.insertOne({ ...await store.hooks.findOne({ _id: 'hook-in-teams' }), _id: `hook-${_id}`, scope: { instanceId: _id, projectId }, secrets: [{ id: 's', sealed, created: new Date(), retiresAt: null }] })
  }
  await like('team-shared', 'open-to-team', 'A')
  await like('by-name', 'teams', 'A') // shared with them by name: that share ends with the membership
  await like('other-team', 'in-b', 'B')
  const [shared, byName, other, own] = await queued('team-shared', 'by-name', 'other-team', 'in-own')

  await turn(false)
  const person = await db.users.findOne({ _id: 'person' })
  assert.deepEqual([person.isDisabled === true, person.teams.map((one) => Boolean(one.disabled))], [false, [true, false]], 'off in that team only')
  for (let look = 0; look < 3; look += 1) {
    await outbound.deliverDue()
    await later()
  }
  assert.deepEqual([...received].sort(), [other, own].sort(), 'the other team\'s and their own leave at once')
  for (const id of [shared, byName]) {
    const row = await store.deliveries.findOne({ _id: id })
    assert.deepEqual([row.state, row.attempt], ['pending', 0], id)
  }

  await turn(true)
  await later()
  await outbound.deliverDue()
  assert.equal((await db.users.findOne({ _id: 'person' })).orgId, 'B', 'they have their other team open: that loses nothing')
  assert.deepEqual([...received].sort(), [other, own, shared].sort(), 'the project is open to them again: it leaves, once')
  assert.equal((await store.deliveries.findOne({ _id: byName })).state, 'dead', 'not theirs any more: never sent')
})

test('the wait does not use up the days a delivery is kept, and ends after 90 days', async () => {
  const DAY = 86400e3
  const start = Date.now()
  let now = start
  let off = true
  const sent = []
  const sender = createOutbound({ store, clock: () => now, fetch: async (url, { headers }) => { sent.push(headers['Slatebox-Delivery'] || headers['slatebox-delivery']); return { status: sent.length > 1 ? 200 : 500 } }, sealer: { open: () => 'whsec_test' }, held: async () => off })
  const row = { _id: 'evt_long.hook-in-own', eventId: 'evt_long', hookId: 'hook-in-own', ownerId: 'person', event: 'ping', body: '{}', attempt: 0, nextAt: new Date(start), state: 'pending', responseCode: null, durationMs: null, leaseUntil: null, created: new Date(start) }
  const read = () => store.deliveries.findOne({ _id: row._id })
  const kept = async () => (now - (await read()).created) / DAY // the days that count (14: it is deleted)
  const wait = async (days) => { for (const until = now + days * DAY; now < until; now += 10 * 60_000) await sender.deliver(await read()) }

  await store.deliveries.insertOne(row)
  await wait(60)
  assert.ok(await kept() < 1, `after 60 days: ${await kept()}`)
  assert.deepEqual([sent, (await read()).attempt, +(await read()).queuedAt], [[], 0, start], 'untried, and it still says when it was queued')
  off = false
  await sender.deliver(await read()) // the receiver is down
  assert.deepEqual([(await read()).state, (await read()).attempt], ['pending', 1], 'every try is still there')
  await sender.deliver(await read())
  assert.deepEqual([sent.length, (await read()).state], [2, 'delivered'])

  now = start
  off = true
  await store.deliveries.replaceOne({ _id: row._id }, row)
  await wait(105)
  assert.ok(await kept() > 14, `after 105 days it is past what is kept: ${await kept()}`)
})
