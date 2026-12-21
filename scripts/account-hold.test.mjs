// While an account's person has yet to look at what is on it (accountHold, server/account-review), nothing
// already there sends data out or acts by itself: webhooks, stored sign-ins, an own AI connection. Nothing is
// lost: it goes on once they have looked.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHookAuthority } from '../enterprise/server/recipes/webhooks/authority.mjs'
import { createOutbound } from '../enterprise/server/recipes/webhooks/outbound.mjs'
import { createVault, credentialId } from '../enterprise/server/credentials.mjs'
import { createAccountReview } from '../web/app/server/account-review/core.mjs'
import { createSocialHooks } from '../web/app/server/social-signin/hooks.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('a webhook speaks for nobody while its person has yet to look', async () => {
  const hook = { ownerId: 'pat', scope: { projectId: 'p' } }
  const projects = { roleFor: async () => 'owner' }
  assert.equal(await createHookAuthority({ projects })(hook, null), true)
  assert.equal(await createHookAuthority({ projects, held: async (id) => id === 'pat' })(hook, null), false)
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
  assert.equal(sso.match(/await confirmAddress\.vouched\(byEmail\._id, identity\.email\)\n\s+await Meteor\.users\.updateAsync\(\{ _id: byEmail\._id \}, linkModifier\(/g)?.length, 2)
})

test('recipes, outside agents and own connections read the hold', () => {
  assert.match(read('enterprise/server/recipes/meteor.js'), /user\?\.profile\?\.recipesPaused \|\| user\?\.accountHold/)
  assert.match(read('enterprise/server/meteor.js'), /if \(await accountHeld\(options\?\.ownerId\)\) throw new SignInNeeded\('held', HELD\)/)
  assert.match(read('web/app/server/methods/ai/ai-settings-core.mjs'), /!user\.isAnonymous && !user\.accountHold/)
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
