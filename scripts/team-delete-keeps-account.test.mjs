// Deleting a team keeps its owner's account (1224): the team, its balance (refunded), Slatebox Business and the owner's
// slates in it end, as deleteTeamOnly does; the account, its Pro, its own balance and its slates outside the team stay.
// The refund and the end of Business happen once, also when a first try stopped part way and the owner tries again; and
// the account's own Delete account (users.delete) then works. organizations.delete runs as Meteor runs it, over the
// in-memory database, with Stripe and the wallet stood in for.
// Run: node --import ./scripts/one-engine.mjs --test scripts/team-delete-keeps-account.test.mjs
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

const noop = async () => {}
const paid = []
const cancelled = []
const balances = new Map()
let stopOnce = false
const wallet = await import('../web/app/server/methods/wallet.js')
meteor.mock('server/methods/wallet', {
  ...wallet,
  // what refundBalanceOnce guarantees (wallet-stripe.mjs): what is left goes back, and nothing is left after
  refundBalance: async (walletId) => { const cents = balances.get(walletId) || 0; balances.set(walletId, 0); if (cents) paid.push([walletId, cents]); return { refundedCents: cents } },
  stripeClient: () => ({ subscriptions: { cancel: async (id) => { cancelled.push(id); return { id, status: 'canceled' } } } }),
})
const recorder = await import('../web/app/server/audit/recorder.mjs')
meteor.mock('server/audit/recorder', { ...recorder, audit: { ...recorder.audit, record: noop } })
const uploads = await import('../web/app/server/upload-removal.js')
// a first try that stops part way: after the refund and the end of Business, before anything is removed
meteor.mock('server/upload-removal', { ...uploads, releaseUploadsOfSlates: async (...args) => { if (stopOnce) { stopOnce = false; throw new Error('stopped') } return uploads.releaseUploadsOfSlates(...args) } })
await import('../web/app/server/methods/organizations.js')
await import('../web/app/server/methods/users.js')
const { db } = meteor

const as = (userId) => ({ userId, connection: { id: 'c', clientAddress: '127.0.0.1', httpHeaders: {} } })
const ids = async (name, query = {}) => (await db[name].find(query).toArray()).map((row) => row._id).sort()

beforeEach(async () => {
  meteor.resetDb()
  paid.length = 0
  cancelled.length = 0
  balances.clear()
  stopOnce = false
  await db.users.insertOne({ _id: 'olga', orgId: 'T', isOrgOwner: true, teams: [{ orgId: 'T', owner: true }], emails: [{ address: 'olga@example.com', verified: true }],
    profile: { firstName: 'Olga' }, pro: { subscriptionId: 'sub_pro', status: 'active' }, services: { password: { bcrypt: 'x' } } })
  await db.organizations.insertOne({ _id: 'T', name: 'Printers Guild', ownerId: 'olga', business: { source: 'stripe', subscriptionId: 'sub_biz', stripeStatus: 'active' } })
  await db.permissions.insertOne({ _id: 'p', userId: 'olga', orgId: 'T', claimId: 'admin' })
  await db.slates.insertMany([
    { _id: 'in-team', shareId: 'in-team', userId: 'olga', orgId: 'T', options: { name: 'Plan', isPrivate: false } },
    { _id: 'in-team-private', shareId: 'in-team-private', userId: 'olga', orgId: 'T', options: { name: 'Draft', isPrivate: true } },
    { _id: 'outside', shareId: 'outside', userId: 'olga', options: { name: 'Mine alone' } },
  ])
  balances.set('org:T', 1500)
  balances.set('user:olga', 700)
})

test('the only team of its owner: the team, Business, its balance and their slates in it go; the account and the rest stay', async () => {
  const answer = await meteor.call('organizations.delete', as('olga'))
  assert.deepEqual(answer, { success: true, teamOnly: true, reason: 'The team and your slates in it are removed. Your account stays. To delete it too, open Profile and choose Delete account.' })
  const olga = await db.users.findOne({ _id: 'olga' })
  assert.ok(olga, 'the account stays')
  assert.deepEqual([olga.orgId, olga.isOrgOwner, olga.teams], [undefined, undefined, []], 'in no team now')
  assert.deepEqual(olga.pro, { subscriptionId: 'sub_pro', status: 'active' }, 'their Pro stays')
  assert.equal(await db.organizations.findOne({ _id: 'T' }), null)
  assert.deepEqual(await ids('slates'), ['outside'], 'their slates in it go, private ones too; the one outside stays')
  assert.deepEqual(await ids('permissions', { orgId: 'T' }), [], 'their roles in it end')
  assert.deepEqual(paid, [['org:T', 1500]], 'the team\'s balance back to the card; their own stays')
  assert.equal(balances.get('user:olga'), 700)
  assert.deepEqual(cancelled, ['sub_biz'], 'Business ends; Pro never')
})

test('stopped part way, then tried again: the refund and the end of Business happen once', async () => {
  stopOnce = true
  await assert.rejects(meteor.call('organizations.delete', as('olga')), /stopped/)
  assert.ok(await db.organizations.findOne({ _id: 'T' }), 'the team is still there')
  assert.ok((await db.organizations.findOne({ _id: 'T' })).business.endedForRemovalAt, 'Business ended, and written down')
  const again = await meteor.call('organizations.getCancellationImplications', as('olga'))
  assert.deepEqual(again.ends, { balance: false, business: false }, 'the window no longer says either will happen')
  assert.equal((await meteor.call('organizations.delete', as('olga'))).success, true)
  assert.deepEqual(paid, [['org:T', 1500]], 'refunded once')
  assert.deepEqual(cancelled, ['sub_biz'], 'ended once')
  assert.ok(await db.users.findOne({ _id: 'olga' }))
})

test('the account goes only by its own Delete account in Profile, which works once the team is gone', async () => {
  assert.equal(await meteor.call('users.delete', as('olga')), false, 'never while in a team')
  await meteor.call('organizations.delete', as('olga'))
  assert.equal(await meteor.call('users.delete', as('olga')), true)
  assert.equal(await db.users.findOne({ _id: 'olga' }), null)
  assert.deepEqual(await ids('slates'), [], 'and with it the slate outside the team')
  assert.deepEqual(paid, [['org:T', 1500], ['user:olga', 700]], 'their own balance back to the card then')
})

test('in other teams too: the account and those teams stay, and the current team moves to one of them', async () => {
  await db.users.updateOne({ _id: 'olga' }, { $set: { teams: [{ orgId: 'T', owner: true }, { orgId: 'U', owner: false }] } })
  await db.organizations.insertOne({ _id: 'U', name: 'Bakers', ownerId: 'someone' })
  const answer = await meteor.call('organizations.delete', as('olga'))
  assert.equal(answer.reason, 'The team and your slates in it are removed. Your account and your other teams stay.')
  const olga = await db.users.findOne({ _id: 'olga' })
  assert.deepEqual([olga.orgId, olga.teams.map((m) => m.orgId)], ['U', ['U']])
})

test('someone else left in the team: nothing is removed, the account least of all', async () => {
  await db.users.insertOne({ _id: 'ben', orgId: 'T', teams: [{ orgId: 'T', owner: false }], emails: [{ address: 'ben@example.com', verified: true }], services: { password: { bcrypt: 'x' } } })
  assert.equal((await meteor.call('organizations.delete', as('olga'))).success, false)
  assert.ok(await db.organizations.findOne({ _id: 'T' }))
  assert.deepEqual([paid, cancelled], [[], []])
})

test('Profile tells a team owner the true way: delete the team, the account stays, then Delete account here', async () => {
  const { readFileSync } = await import('node:fs')
  const profile = readFileSync(new URL('../web/app/imports/ui/pages/Profile.jsx', import.meta.url), 'utf8')
  assert.match(profile, /\{Meteor\.user\(\)\?\.isOrgOwner && \(\n\s*<>&nbsp;Delete your team in Team settings first \(your account stays\), then delete your account here\.<\/>/)
  // the Delete account button is there once they are in no team (users.delete's own rule)
  assert.match(profile, /\{user && !user\?\.orgId \? \(/)
})
