// What a team pays when people or the team itself go (Slatebox Business, billed per member): a removal takes one seat off
// and leaves everybody else's, and a team that is deleted is paid for no more, also when its purchase is confirmed only
// while it goes or afterwards. The real server methods and billing rules, over the in-memory database, with Stripe stood in
// for: no payment is made. Run: node --import ./scripts/one-engine.mjs --test scripts/team-paid-seats.test.mjs
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

const { Meteor, db } = meteor
Meteor.settings.metering = { enabled: true }
Meteor.settings.payments = { ...Meteor.settings.payments, business: { monthly: 'price_month', yearly: 'price_year' } }
Meteor.settings.public.edition = 'cloud'
meteor.mock('server/cloud-lock-meteor', { cloudOn: () => true, paymentsOn: () => true, requireCloudLicense() {} })

const subs = new Map(), changes = [], cancels = [], refunds = [], given = new Set()
let refuses = false, paidAt = null, unread = false
const stripe = {
  subscriptions: {
    async retrieve(id) { if (unread) throw new Error('unreachable'); return structuredClone(subs.get(id)) },
    async update(id, params) { changes.push([id, params.items[0].quantity]); subs.get(id).items.data[0].quantity = params.items[0].quantity; return structuredClone(subs.get(id)) },
    async cancel(id) { if (refuses) throw new Error('unreachable'); cancels.push(id); subs.get(id).status = 'canceled'; return structuredClone(subs.get(id)) },
  },
  invoices: { async retrieve(id) { return { id, amount_paid: 2400, status_transitions: { paid_at: Math.floor((paidAt ?? Date.now()) / 1000) }, payments: { data: [{ status: 'paid', payment: { payment_intent: `pi_${id}` } }] } } } },
  refunds: { async create(params, { idempotencyKey } = {}) { if (idempotencyKey && given.has(idempotencyKey)) return { id: 're_1' }; given.add(idempotencyKey); refunds.push(params.payment_intent); return { id: 're_1' } } },
}
const sub = (id, quantity) => ({
  id, status: 'active', customer: `cus_${id}`, created: 1, livemode: true, metadata: { product: 'business', orgId: 'T', userId: 'olga' }, latest_invoice: `in_${id}`,
  items: { data: [{ id: `si_${id}`, quantity, price: { id: 'price_month', recurring: { interval: 'month' } }, current_period_start: 1, current_period_end: Math.floor(Date.now() / 1000) + 86_400 * 20 }] },
})
const wallet = await import('../web/app/server/methods/wallet.js')
meteor.mock('server/methods/wallet', { ...wallet, refundBalance: async () => ({ refundedCents: 0 }), stripeClient: () => stripe })
const uploads = await import('../web/app/server/upload-removal.js')
let part = async () => {} // what happens in the middle of a deletion
meteor.mock('server/upload-removal', { ...uploads, releaseUploadsOfSlates: async (...args) => { await part(); return uploads.releaseUploadsOfSlates(...args) } })
const { handleBusiness } = await import('../web/app/server/methods/business.js')
await import('../web/app/server/methods/organizations.js')
await import('../web/app/server/methods/team-member-slates.js')

const as = (userId) => ({ userId, connection: { id: `c-${userId}`, clientAddress: '127.0.0.1', httpHeaders: {} } })
const paid = (id) => handleBusiness({ type: 'checkout.session.completed', data: { object: { mode: 'subscription', subscription: id, metadata: { product: 'business', orgId: 'T' } } } })
const until = async (done) => { for (let i = 0; i < 200 && !done(); i += 1) await new Promise((resolve) => { setTimeout(resolve, 5) }) } // eslint-disable-line no-await-in-loop
const person = (_id, more = {}) => ({ _id, orgId: 'T', isOrgOwner: false, teams: [{ orgId: 'T', owner: false, via: 'invite' }], profile: { firstName: _id }, emails: [{ address: `${_id}@example.com`, verified: true }], services: { password: { bcrypt: 'x' } }, ...more })
const noOneElse = () => db.users.deleteMany({ _id: { $ne: 'olga' } })

beforeEach(async () => {
  meteor.resetDb()
  subs.clear(); changes.length = 0; cancels.length = 0; refunds.length = 0; given.clear()
  refuses = false; paidAt = null; unread = false
  part = async () => {}
  await db.organizations.insertMany([{ _id: 'T', name: 'Printers Guild' }, { _id: 'U', name: 'Bakers' }])
  await db.users.insertMany([
    person('olga', { isOrgOwner: true, teams: [{ orgId: 'T', owner: true }] }),
    person('ben'),
    // joined, but never pressed the link in the mail: a seat like any other
    person('cara', { emails: [{ address: 'cara@example.com', verified: false }] }),
    person('dan', { teams: [{ orgId: 'T', owner: false }, { orgId: 'U', owner: false }] }),
    // invited, not joined: no seat
    person('eve', { emails: [{ address: 'eve@example.com', verified: false }], services: {} }),
  ])
  await db.permissions.insertOne({ _id: 'p', userId: 'olga', orgId: 'T', claimId: 'admin' })
  await db.slates.insertOne({ _id: 'plan', shareId: 'plan', userId: 'olga', orgId: 'T', options: { name: 'Plan' } })
})

test('removing somebody in a paid seat: one seat fewer is paid, and whoever stays keeps theirs', async () => {
  subs.set('sub_1', sub('sub_1', 4))
  await paid('sub_1')
  assert.deepEqual(changes, [], 'olga, ben, cara and dan')
  await meteor.call('organizations.removeMember', as('olga'), 'ben', { teamId: 'T' })
  await until(() => changes.length)
  assert.deepEqual(changes, [['sub_1', 3]])
  await meteor.call('organizations.removeMember', as('olga'), 'dan', { teamId: 'T' })
  await until(() => changes.length > 1)
  assert.deepEqual([changes, cancels], [[['sub_1', 3], ['sub_1', 2]], []])
  assert.deepEqual((await db.users.find({ 'teams.orgId': 'T' }).toArray()).map((one) => one._id).sort(), ['cara', 'eve', 'olga'])
})

test('a paid seat whose person has not confirmed their address: theirs while they are in the team, paid no more once they are not', async () => {
  subs.set('sub_1', sub('sub_1', 4))
  await paid('sub_1')
  await meteor.call('organizations.removeMember', as('olga'), 'ben', { teamId: 'T' })
  await until(() => changes.length)
  assert.deepEqual(changes, [['sub_1', 3]], 'cara\'s stays')
  await meteor.call('organizations.removeMember', as('olga'), 'cara', { teamId: 'T' })
  await until(() => changes.length > 1)
  assert.deepEqual(changes[1], ['sub_1', 2])
})

test('deleting a team with a paid plan: the plan ends, once, and no event brings it back', async () => {
  await noOneElse()
  subs.set('sub_1', sub('sub_1', 1))
  await paid('sub_1')
  assert.equal((await db.organizations.findOne({ _id: 'T' })).business.subscriptionId, 'sub_1')
  assert.equal((await meteor.call('organizations.deleteTeam', as('olga'), 'T')).success, true)
  await handleBusiness({ type: 'customer.subscription.deleted', data: { object: subs.get('sub_1') } })
  assert.deepEqual([cancels, refunds, await db.organizations.findOne({ _id: 'T' })], [['sub_1'], [], null])
})

test('the plan cannot be ended: the team stays, with its plan', async () => {
  await noOneElse()
  subs.set('sub_1', sub('sub_1', 1))
  await paid('sub_1')
  refuses = true
  await assert.rejects(meteor.call('organizations.deleteTeam', as('olga'), 'T'), (error) => error.error === 'business-end-failed')
  assert.deepEqual([(await db.organizations.findOne({ _id: 'T' })).business.stripeStatus, Boolean(await db.slates.findOne({ _id: 'plan' }))], ['active', true])
})

test('paid, and confirmed only after the team was deleted: ended at once and refunded, once', async () => {
  await noOneElse()
  assert.equal((await meteor.call('organizations.deleteTeam', as('olga'), 'T')).success, true)
  subs.set('sub_late', sub('sub_late', 1))
  await paid('sub_late')
  await handleBusiness({ type: 'customer.subscription.updated', data: { object: subs.get('sub_late') } })
  assert.deepEqual([cancels, refunds, subs.get('sub_late').status], [['sub_late'], ['pi_in_sub_late'], 'canceled'])
})

test('paid, and confirmed while the team is being deleted: ended with it and refunded', async () => {
  await noOneElse()
  subs.set('sub_late', sub('sub_late', 1))
  part = () => paid('sub_late')
  assert.equal((await meteor.call('organizations.deleteTeam', as('olga'), 'T')).success, true)
  assert.deepEqual([cancels, refunds, await db.organizations.findOne({ _id: 'T' })], [['sub_late'], ['pi_in_sub_late'], null])
})

test('paid for a team this server never deleted: nothing is ended by itself, a person looks at it', async () => {
  subs.set('sub_other', { ...sub('sub_other', 1), metadata: { product: 'business', orgId: 'elsewhere' } })
  await paid('sub_other')
  assert.deepEqual([cancels, refunds], [[], []])
  assert.equal((await db.unlinkedSubscriptions.findOne({ _id: 'business:sub_other' }))?.orgId, 'elsewhere')
})

test('it cannot be ended just then: written down for a person, and ended at the next event', async () => {
  await noOneElse()
  await meteor.call('organizations.deleteTeam', as('olga'), 'T')
  subs.set('sub_late', sub('sub_late', 1))
  refuses = true
  await paid('sub_late')
  assert.ok(await db.unlinkedSubscriptions.findOne({ _id: 'business:sub_late' }))
  refuses = false
  await paid('sub_late')
  assert.deepEqual([cancels, refunds], [['sub_late'], ['pi_in_sub_late']])
})

test('an event read just before the deletion ended the plan, and handled just after: nothing is refunded', async () => {
  await noOneElse()
  subs.set('sub_1', sub('sub_1', 1))
  await paid('sub_1')
  const { syncBusinessSubscription } = await import('../web/app/server/business-billing.mjs')
  const { businessDeps } = await import('../web/app/server/methods/business.js')
  const before = structuredClone(subs.get('sub_1'))
  await meteor.call('organizations.deleteTeam', as('olga'), 'T')
  const out = await syncBusinessSubscription(businessDeps(), 'sub_1', { sub: before, fetchedAt: Date.now() })
  assert.deepEqual([out.unlinked, cancels, refunds], ['ended', ['sub_1'], []])
})

test('paid long before the deletion and never on the team: ended, and a person decides about the money', async () => {
  await noOneElse()
  await meteor.call('organizations.deleteTeam', as('olga'), 'T')
  subs.set('sub_old', sub('sub_old', 1))
  paidAt = Date.now() - 200 * 86_400_000
  await handleBusiness({ type: 'customer.subscription.updated', data: { object: subs.get('sub_old') } })
  assert.deepEqual([cancels, refunds], [['sub_old'], []])
  assert.equal((await db.unlinkedSubscriptions.findOne({ _id: 'business:sub_old' }))?.orgId, 'T')
})

test('confirmed while the team goes, and Stripe cannot be read just then: a person is told at once', async () => {
  await noOneElse()
  subs.set('sub_late', sub('sub_late', 1))
  part = async () => { await paid('sub_late'); unread = true }
  assert.equal((await meteor.call('organizations.deleteTeam', as('olga'), 'T')).success, true)
  assert.deepEqual([cancels, (await db.unlinkedSubscriptions.findOne({ _id: 'business:sub_late' }))?.customerId], [[], 'cus_sub_late'])
})

test('two events about it at the same moment: the payment goes back once', async () => {
  await noOneElse()
  await meteor.call('organizations.deleteTeam', as('olga'), 'T')
  subs.set('sub_late', sub('sub_late', 1))
  await Promise.all([paid('sub_late'), paid('sub_late')])
  assert.deepEqual([refunds, given.size], [['pi_in_sub_late'], 1])
})
