// While an account's person has yet to look at what is on it (accountHold, server/account-review), nothing
// already there sends data out or acts by itself: webhooks, stored sign-ins, an own AI connection. Nothing is
// lost: it goes on once they have looked.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHookAuthority } from '../enterprise/server/recipes/webhooks/authority.mjs'
import { createInbound } from '../enterprise/server/recipes/webhooks/inbound.mjs'
import { createIntercepts } from '../enterprise/server/recipes/webhooks/intercept.mjs'
import { signatureHeader } from '../enterprise/server/recipes/webhooks/sign.mjs'
import { createOutbound } from '../enterprise/server/recipes/webhooks/outbound.mjs'
import { createVault, credentialId } from '../enterprise/server/credentials.mjs'
import { createAccountReview } from '../web/app/server/account-review/core.mjs'
import { createSocialHooks } from '../web/app/server/social-signin/hooks.mjs'

const NOW = Date.UTC(2026, 11, 21, 12)
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('what happens meanwhile is written for its webhooks, and a call to one is asked to come again later', async () => {
  const hook = { _id: 'hook1', ownerId: 'pat', state: 'active', direction: 'inbound', scope: { projectId: 'p', instanceId: 'i1' }, secrets: [{ id: 's', sealed: 'x', retiresAt: null }] }
  const allowed = createHookAuthority({ projects: { roleFor: async () => 'owner' } })
  assert.equal(await allowed(hook, { _id: 'i1', projectId: 'p' }), true)
  const seen = []
  const queued = []
  let held = true
  const collection = (doc) => ({ findOne: async () => doc, updateOne: async () => ({ modifiedCount: 1 }), insertOne: async (row) => { seen.push(row._id) }, countDocuments: async () => 0 })
  const inbound = createInbound({
    store: { hooks: collection(hook), instances: collection({ _id: 'i1', ownerId: 'pat', projectId: 'p', state: 'active' }), runs: collection(null), inbox: collection(null) },
    clock: () => NOW, sealer: { open: () => 'secret' }, manifestFor: () => ({ inputSchema: { type: 'object' } }), enqueue: async () => { queued.push(1); return { _id: 'r1' } }, hookAllowed: allowed, held: async () => held,
  })
  const rawBody = JSON.stringify({ data: {} })
  const post = () => inbound.handle({ hookId: 'hook1', rawBody, headers: { 'slatebox-signature': signatureHeader([{ plain: 'secret' }], rawBody, Math.floor(NOW / 1000)) } })
  const later = await post()
  assert.deepEqual([later.status, later.headers['Retry-After'], seen, queued], [503, '3600', [], []])
  held = false
  assert.equal((await post()).status, 202)
  assert.equal(queued.length, 1)
})

test('a queued webhook delivery waits, untried, and goes out later', async () => {
  let held = true
  const sent = []
  const row = { _id: 'd1', hookId: 'h1', body: '{}', event: 'x', attempt: 0, state: 'pending' }
  const store = {
    hooks: { findOne: async () => ({ _id: 'h1', ownerId: 'pat', state: 'active', url: 'https://example.test/hook', secrets: [{ id: 's', sealed: 'x', retiresAt: null }] }), updateOne: async () => {} },
    deliveries: { updateOne: async (_, change) => { Object.assign(row, change.$set) } },
  }
  const outbound = createOutbound({ store, clock: () => 1000, fetch: async (url) => { sent.push(url); return { status: 200 } }, sealer: { open: () => 'secret' }, held: async () => held })
  assert.equal((await outbound.deliver(row)).held, true)
  assert.deepEqual([sent, row.state, row.attempt], [[], 'pending', 0])
  assert.ok(row.nextAt > new Date(1000))
  held = false
  await outbound.deliver(row)
  assert.deepEqual([sent.length, row.state], [1, 'delivered'])
})

test('a stored sign-in is not handed out, and is not marked as ended', async () => {
  const address = 'https://mcp.example.test'
  const doc = { _id: credentialId('pat', address), ownerId: 'pat', address, status: 'active' }
  const updates = []
  const vault = createVault({ store: { get: async () => doc, update: async (...args) => { updates.push(args) } }, master: Buffer.alloc(32), fetch: async () => {}, held: async () => true })
  await assert.rejects(vault.tokenFor('pat', address), (error) => error.code === 'held')
  assert.deepEqual(updates, [])
})

test('Google, GitHub or Microsoft vouching for an address asks for the clearing before it is linked', async () => {
  const order = []
  const byEmail = { _id: 'pat', emails: [{ address: 'pat@gmail.com', verified: false }], services: { github: { id: 7 } } }
  const hooks = createSocialHooks({
    findUserByEmail: async () => { order.push('read'); return byEmail }, credentialCounts: async () => ({}), signInRefusal: async () => null, newAccountRefusal: async () => null,
    vouched: async (...args) => { order.push(args.join(' ')) }, refuse: (message) => new Error(message),
  })
  const found = await hooks.findUser({ serviceName: 'google', serviceData: { id: 'g', email: 'pat@gmail.com', verified_email: true } }).catch((error) => error)
  if (found instanceof Error) assert.deepEqual(order, ['read']) // refused: nothing was linked, and nothing changed
  else assert.deepEqual(order, ['read', 'pat pat@gmail.com', 'read'])
})

test('company sign-on clears before it links, on a team\'s connection and on the server\'s own', () => {
  const sso = read('web/app/server/sso/index.js')
  assert.equal(sso.match(/await confirmAddress\.vouched\(byEmail\._id, identity\.email\)\n\s+await Meteor\.users\.updateAsync\(\{ _id: byEmail\._id \}, linkModifier\(await Meteor\.users\.findOneAsync\(\{ _id: byEmail\._id \}\) \|\| byEmail, /g)?.length, 2)
})

test('recipes, outside agents and own connections read the hold', () => {
  assert.match(read('enterprise/server/recipes/meteor.js'), /user\?\.profile\?\.recipesPaused \|\| user\?\.accountHold/)
  assert.match(read('enterprise/server/meteor.js'), /const why = await appsHeld\(options\?\.ownerId\)\s+if \(why\) throw new SignInNeeded\('held', why === true \? HELD : why\)/)
  // appsHeld: this hold first, then a student account's (classroom/outside-apps-meteor.js)
  assert.match(read('web/app/server/classroom/outside-apps-meteor.js'), /appsHeld = async \(userId\) => \(await accountHeld\(userId\)\) \|\|/)
  assert.match(read('enterprise/server/recipes/meteor.js'), /const ownerWaits = async \(userId, hook = null\) => Boolean\(await appsHeld\(userId\)\)\n\s+\|\| /)
  for (const kind of ['intercept', 'inbound', 'outbound']) assert.match(read('enterprise/server/recipes/meteor.js'), new RegExp({ inbound: 'createInbound\\(\\{ store, clock, sealer, hookAllowed, held: ownerWaits', intercept: 'createIntercepts\\(\\{[^\\n]*held: ownerWaits', outbound: 'createOutbound\\(\\{[^\\n]*held: ownerWaits' }[kind]))
})

test('a step a webhook must approve is not taken while its person has yet to look, and nothing is sent', async () => {
  const sent = []
  const intercepts = (failMode) => createIntercepts({
    store: { hooks: { find: () => ({ toArray: async () => [{ _id: 'h1', ownerId: 'pat', failMode, url: 'https://example.test', secrets: [{ id: 's', sealed: 'x', retiresAt: null }], scope: { instanceId: 'i1' } }] }) } },
    fetch: async (url) => { sent.push(url) }, sealer: { open: () => 'secret' }, held: async () => true,
  })
  await assert.rejects(intercepts('closed').call('output.ready', { instance: { _id: 'i1' } }), (error) => error.code === 'hook_failed')
  assert.equal(await intercepts('open').call('output.ready', { instance: { _id: 'i1' } }), null)
  assert.deepEqual(sent, [])
})

test('the meter: an own key waits; a team\'s waits only for the owner who set it up, never for a member', () => {
  const meter = read('web/app/server/metering/meteor.js')
  assert.match(meter, /user && !user\.accountHold \? keyAvailability\('user'/)
  assert.match(meter, /user\?\.orgId && !\(user\.accountHold && ownsTeam\(user, user\.orgId\)\) \? keyAvailability\('org'/)
  assert.match(meter, /accountHold: 1, isOrgOwner: 1, teams: 1/)
  assert.match(read('web/app/server/methods/ai/ai-settings.js'), /accountHold: 1, isOrgOwner: 1, teams: 1/)
})

test('the review: each thing kept or removed, the hold ends with the last, and only what is listed can be removed', async () => {
  let user = { _id: 'pat', accountHold: { since: new Date(), kept: [] } }
  const users = {
    findOne: async () => (user.accountHold ? user : null),
    updateOne: async (_, change) => { if (change.$unset) delete user.accountHold; else user.accountHold.kept.push(change.$addToSet['accountHold.kept']) },
  }
  const review = createAccountReview({ users })
  let things = ['a', 'b']
  review.addSource({ kind: 'recipe', list: async () => things.map((id) => ({ id, title: id, waits: true })), remove: async (_, id) => { things = things.filter((one) => one !== id) } })
  review.addSource({ kind: 'team', list: async () => [{ id: 't', title: 'T', removable: false, href: '/team' }] })
  assert.equal((await review.list('pat')).items.length, 3)
  await review.decide('pat', { kind: 'recipe', id: 'elsewhere', keep: false })
  assert.equal(things.length, 2)
  await assert.rejects(review.decide('pat', { kind: 'team', id: 't', keep: false }), (error) => error.code === 'not-here')
  await review.decide('pat', { kind: 'recipe', id: 'a', keep: false })
  await review.decide('pat', { kind: 'team', id: 't', keep: true })
  assert.ok(user.accountHold)
  assert.equal((await review.decide('pat', { kind: 'recipe', id: 'b', keep: true })).done, true)
  assert.deepEqual([things, user.accountHold], [['b'], undefined])
  // nothing held: nothing listed
  user = { _id: 'pat' }
  assert.deepEqual((await review.list('pat')).items, [])
})

test('only something that acts by itself holds an account: a team, a share or a saved thing alone does not', async () => {
  const review = createAccountReview({ users: { findOne: async () => null } })
  review.addSource({ kind: 'team', list: async () => [{ id: 't', title: 'T', removable: false, href: '/team' }] })
  assert.equal(await review.actsAlone('pat'), false)
  review.addSource({ kind: 'webhook', list: async () => [{ id: 'w', title: 'W', waits: true }], remove: async () => {} })
  assert.equal(await review.actsAlone('pat'), true)
})
