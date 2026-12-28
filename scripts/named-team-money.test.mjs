// What moves a team's money is asked for the team the page shows, and goes ahead only while that is still the person's
// current team: a top-up, a refund, getting, stopping and keeping Slatebox Business, its card and receipts.
// The real methods, on an in-memory database; the payment service is a stand-in in this process, so nothing leaves it.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/named-team-money.test.mjs
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { NAMED, flat } from './named-team.table.mjs'

const { Meteor, db } = meteor
// every call the payment service got that changes something or opens a page to pay on: [name, what it names]
const asked = []
const sessions = [] // what each payment page was made with
const price = { id: 'price_month', active: true, type: 'recurring', recurring: { interval: 'month', interval_count: 1 }, unit_amount: 800, currency: 'usd' }
class PaymentStandIn {
  prices = { retrieve: async () => price }
  customers = { create: async () => ({ id: 'cus_ana' }), retrieve: async (id) => ({ id, balance: 0 }) }
  checkout = { sessions: { create: async (params) => { asked.push(['session', params.metadata]); sessions.push(params); return { id: 'cs_standin', client_secret: 'standin', url: 'https://pay.example/cs_standin' } } } }
  subscriptions = {
    update: async (id, change) => { asked.push(['subscription', id, change]); return { id, status: 'active', cancel_at_period_end: change.cancel_at_period_end, customer: 'cus', items: { data: [] }, metadata: {} } },
    retrieve: async (id) => ({ id, status: 'active', items: { data: [] }, metadata: {} }),
  }
  billingPortal = { sessions: { create: async (params) => { asked.push(['portal', params.customer]); return { url: 'https://pay.example/portal' } } } }
  refunds = { create: async (params) => { asked.push(['refund', params.charge || params.payment_intent, params.amount]); return { id: 're_standin', amount: params.amount, status: 'succeeded' } }, list: async () => ({ data: [] }) }
}
meteor.mock('stripe', { default: PaymentStandIn })
meteor.mock('server/cloud-lock-meteor', { cloudOn: () => true, paymentsOn: () => true, requireCloudLicense() {} })
Meteor.settings.metering = { enabled: true }
Meteor.settings.stripePrivateKey = 'standin'
Meteor.settings.payments = { business: { monthly: 'price_month', yearly: 'price_year' } }
Meteor.settings.public.baseUrl = 'https://app.example'
await import('../web/app/server/methods/wallet.js')
const { proMoveStore } = await import('../web/app/server/methods/business.js')
const { isMemberOf } = await import('../web/app/server/teams/memberships.mjs')
const { default: CONSTANTS } = await import('../web/app/imports/api/common/constants.js')
const { TOP_UP_AMOUNTS } = await import('../web/app/imports/api/billing/top-up.mjs')
const { TEAM_NOT_NAMED, TEAM_SWITCHED } = await import('../web/app/server/teams/named-team.mjs')

const business = (team) => ({ source: 'stripe', status: 'active', stripeStatus: 'active', subscriptionId: `sub_${team}`, customerId: `cus_${team}`, currentPeriodEnd: Date.now() + 86_400_000, fetchedAt: 1 })
/** ana runs both teams; now is the one she is in at this moment. */
async function world({ now = 'A', billed = true } = {}) {
  meteor.resetDb()
  asked.length = 0
  sessions.length = 0
  await db.organizations.insertMany(['A', 'B'].map((_id) => ({ _id, name: `Team ${_id}`, ...(billed && { business: business(_id) }) })))
  await db.users.insertOne({ _id: 'ana', isAnonymous: false, ...(now && { orgId: now }), teams: [{ orgId: 'A', via: 'invite' }, { orgId: 'B', via: 'invite' }], emails: [{ address: 'ana@x.example', verified: true }] })
  await db.permissions.insertMany(['A', 'B'].map((orgId) => ({ _id: `p${orgId}`, userId: 'ana', orgId, claimId: CONSTANTS.claims.admin._id })))
  for (const wallet of ['org:A', 'org:B', 'user:ana']) {
    await db.wallets.insertOne({ _id: wallet, balanceMicros: 5_000_000, refundableMicros: 5_000_000, frozen: false, updated: 1 })
    await db.walletLedger.insertOne({ _id: `l-${wallet}`, walletId: wallet, type: 'topup', amountMicros: 5_000_000, created: 1, idempotencyKey: `topup:${wallet}`, stripe: { chargeId: `ch_${wallet}`, checkoutSessionId: `cs_${wallet}` } })
  }
}
const ana = { userId: 'ana', connection: { id: 'c-ana', clientAddress: '127.0.0.1' } }
const press = (name, input) => meteor.call(name, ana, input)
const kept = async () => JSON.stringify([await db.organizations.find({}).toArray(), await db.wallets.find({}).toArray(), await db.walletLedger.find({}).toArray()])
beforeEach(() => world())

const { wallet, business: plan } = CONSTANTS.methods
const PRESSES = {
  'a refund of the team balance': [wallet.refund, { wallet: 'team' }, () => [['refund', 'ch_org:A', 500]]],
  'a top-up of the team balance': [wallet.createTopUp, { wallet: 'team', amountCents: TOP_UP_AMOUNTS[0], attemptId: randomUUID() }, () => [['session', 'org:A']]],
  'getting Business': [plan.checkout, { interval: 'month', attemptId: randomUUID() }, () => [['session', 'A']], { billed: false }],
  'Stop renewing': [plan.renewal, { renew: false, attemptId: randomUUID() }, () => [['subscription', 'sub_A', { cancel_at_period_end: true }]]],
  'Keep Business': [plan.renewal, { renew: true, attemptId: randomUUID() }, () => [['subscription', 'sub_A', { cancel_at_period_end: false }]]],
  'Card and receipts': [plan.portal, {}, () => [['portal', 'cus_A']]],
}
// what the payment service was asked, by the team it names
const seen = () => asked.map(([name, what, ...rest]) => [name, typeof what === 'object' ? what.walletId || what.orgId : what, ...rest])

for (const [what, [name, input, expected, options]] of Object.entries(PRESSES)) {
  test(`${what}: for the team the page shows, never for the one switched to since, and not when no team is named`, async () => {
    await world(options)
    await press(name, { ...input, teamId: 'A' })
    assert.deepEqual(seen(), expected(), 'the team the page shows is still the current one')

    // she switched to B in another tab; this page still shows A
    await world({ ...options, now: 'B' })
    let before = await kept()
    await assert.rejects(press(name, { ...input, teamId: 'A' }), { error: 'team_switched', reason: TEAM_SWITCHED })
    // a page from before the update names none
    await assert.rejects(press(name, input), { error: 'team_not_named', reason: TEAM_NOT_NAMED })
    assert.deepEqual(asked, [], 'nothing asked of the payment service')
    assert.equal(await kept(), before, 'nothing written, in either team')

    // out of every team since
    await world({ ...options, now: null })
    before = await kept()
    await assert.rejects(press(name, { ...input, teamId: 'A' }), { error: 'team_switched' })
    assert.deepEqual(asked, [])
    assert.equal(await kept(), before)
  })
}

test('each method the table names for money is pressed here', () => {
  assert.deepEqual([...new Set(Object.values(PRESSES).map(([name]) => name))].sort(), flat(NAMED.money).sort())
})

test('a person\'s own balance needs no team named, whichever team they are in', async () => {
  await press(wallet.refund, { wallet: 'me' })
  await press(wallet.createTopUp, { wallet: 'me', amountCents: TOP_UP_AMOUNTS[0], attemptId: randomUUID() })
  assert.deepEqual(seen(), [['refund', 'ch_user:ana', 500], ['session', 'user:ana']])
})

test('someone in no team who asks for Business is told to name a team first, as the sheet needs to know', async () => {
  await world({ now: null, billed: false })
  await assert.rejects(press(plan.checkout, { interval: 'month', teamId: null }), { error: 'business-no-team' })
  assert.deepEqual(asked, [])
})

test('the answers the pages draw say which team they are about', async () => {
  assert.equal((await press(plan.offer)).teamId, 'A')
  assert.equal((await press(CONSTANTS.methods.meter.summary)).teamId, 'A')
  await world({ now: null })
  assert.equal((await press(CONSTANTS.methods.meter.summary)).teamId, null)
})

// Get Business with "End my Pro when Business starts": what the payment page is made with, by the real method
const joined = { isAnonymous: false, services: { password: { bcrypt: 'x' } }, emails: [{ address: 'x@x.example', verified: true }] }
const livePro = { status: 'active', source: 'stripe', subscriptionId: 'sub_pro', customerId: 'cus_ana_pro', currentPeriodEnd: Date.now() + 86_400_000 }
async function checkoutWith({ pro = null, endPro }) {
  await world()
  await db.organizations.updateOne({ _id: 'A' }, { $set: { business: { ...business('A'), status: 'ended', stripeStatus: 'canceled' } } })
  await db.users.updateOne({ _id: 'ana' }, { $set: { ...joined, ...(pro && { pro }) } })
  await db.users.insertOne({ _id: 'bea', orgId: 'A', teams: [{ orgId: 'A', via: 'invite' }], ...joined })
  await press(plan.checkout, { interval: 'month', attemptId: randomUUID(), endPro, teamId: 'A' })
  const [{ metadata, customer, line_items: [{ quantity }] }] = sessions
  return { endPro: metadata.endPro, customer, quantity }
}

test('End my Pro: the buyer\'s own live Pro, read by the server, and a seat for the buyer; the customer is always the team\'s', async () => {
  assert.deepEqual(await checkoutWith({ pro: livePro, endPro: true }), { endPro: 'sub_pro', customer: 'cus_A', quantity: 2 })
  assert.deepEqual(await checkoutWith({ pro: livePro, endPro: false }), { endPro: undefined, customer: 'cus_A', quantity: 1 }, 'their Pro runs on: it is no seat')
  assert.deepEqual(await checkoutWith({ pro: { ...livePro, status: 'canceled', currentPeriodEnd: 1 }, endPro: true }), { endPro: undefined, customer: 'cus_A', quantity: 2 }, 'an ended Pro has nothing to end')
  assert.deepEqual(await checkoutWith({ endPro: true }), { endPro: undefined, customer: 'cus_A', quantity: 2 })
  await assert.rejects(press(plan.checkout, { interval: 'month', endPro: 'sub_other', teamId: 'A' }), 'the page says yes or no, never which')
})

test('End my Pro after a switch: what the store reads of the buyer tells which teams they are in', async () => {
  await world({ now: 'B' })
  // MongoDB answers with the fields asked for only; the stand-in's findOne gives the whole row
  const { findOne } = db.users
  db.users.findOne = async function read(selector, options) {
    const row = await findOne.call(this, selector, options)
    return row && Object.fromEntries(Object.entries(row).filter(([key]) => key === '_id' || options.projection[key]))
  }
  let buyer
  try { buyer = await proMoveStore.findUser('ana') } finally { db.users.findOne = findOne }
  assert.deepEqual(['A', 'B', 'C'].map((team) => isMemberOf(buyer, team)), [true, true, false])
})

test('a member who runs nothing, a guest and someone signed out change nothing of the team\'s money', async () => {
  for (const [name, input, , options] of Object.values(PRESSES)) {
    await world(options)
    await db.users.insertMany([{ _id: 'bea', orgId: 'A', teams: [{ orgId: 'A', via: 'invite' }], ...joined }, { _id: 'guest', orgId: 'A', isAnonymous: true }])
    const before = await kept()
    const as = (userId) => meteor.call(name, { ...ana, userId }, { ...input, teamId: 'A' })
    await assert.rejects(as('bea'), { error: name.startsWith('wallet') ? 'team-admin' : 'business-not-admin' }, name)
    for (const userId of ['guest', null]) await assert.rejects(as(userId), { error: 'sign-in' }, name)
    assert.deepEqual(asked, [])
    assert.equal(await kept(), before)
  }
})
