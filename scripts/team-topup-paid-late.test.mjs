// A team's top-up that is paid while its team is being deleted, or afterwards: the payment goes back to the card, once,
// however often Stripe tells us. The real webhook, wallet, deletion and return page over the in-memory database, with Stripe
// stood in for: no payment is made. Run: node --import ./scripts/one-engine.mjs --test scripts/team-topup-paid-late.test.mjs
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

const { Meteor, db } = meteor
Meteor.settings.metering = { enabled: true }
Meteor.settings.stripePrivateKey = 'sk_test_standin'
Meteor.settings.payments = { ...Meteor.settings.payments, business: { monthly: 'price_month', yearly: 'price_year' } }
Meteor.settings.public.edition = 'cloud'
meteor.mock('server/cloud-lock-meteor', { cloudOn: () => true, paymentsOn: () => true, requireCloudLicense() {} })

// Stripe, stood in for: sessions, events and refunds; a refund's key gives the same refund again
const sessions = new Map(), events = new Map(), given = new Map(), expired = []
let refuses = 0, made = 0
class Stripe {
  events = { retrieve: async (id) => { if (!events.has(id)) throw Object.assign(new Error('none'), { statusCode: 404 }); return structuredClone(events.get(id)) } }
  checkout = { sessions: {
    retrieve: async (id) => structuredClone(sessions.get(id)),
    create: async (params) => { made += 1; const id = `cs_new_${made}`; sessions.set(id, { id, status: 'open', payment_status: 'unpaid', ...params }); return { id, url: `https://pay.example/${id}` } },
    list: ({ status }) => [...sessions.values()].filter((one) => one.status === status),
    expire: async (id) => { expired.push(id); sessions.get(id).status = 'expired'; return { id } },
  } }
  customers = { create: async () => ({ id: 'cus_new' }) }
  subscriptions = { retrieve: async (id) => structuredClone(subs.get(id)), cancel: async (id) => { subs.get(id).status = 'canceled'; return structuredClone(subs.get(id)) } }
  invoices = { retrieve: async (id) => ({ id, amount_paid: 2400, status_transitions: { paid_at: Math.floor(Date.now() / 1000) + 1 }, payments: { data: [{ status: 'paid', payment: { payment_intent: `pi_${id}` } }] } }) }
  refunds = {
    list: async () => ({ data: [] }),
    create: async (params, { idempotencyKey }) => {
      if (refuses > 0) { refuses -= 1; throw new Error('the card network is down') }
      if (!given.has(idempotencyKey)) given.set(idempotencyKey, { id: `re_${given.size + 1}`, status: 'succeeded', ...params })
      return structuredClone(given.get(idempotencyKey))
    },
  }
}
const subs = new Map()
meteor.mock('stripe', { default: Stripe })
let hook = null
meteor.mock('server/expressApp', { default: { ...Object.fromEntries(['get', 'put', 'patch', 'delete', 'options', 'head', 'all', 'use', 'set'].map((verb) => [verb, () => {}])), post: (path, run) => { if (path === '/stripehooks') hook = run } } })
// (the self-hosted servers' own upgrade is asked first, and takes nothing here)
meteor.mock('server/licenses/meteor', { serverUpgradeNow: () => null })
const uploads = await import('../web/app/server/upload-removal.js')
let part = async () => {} // what happens in the middle of a deletion, after its refund
meteor.mock('server/upload-removal', { ...uploads, releaseUploadsOfSlates: async (...args) => { await part(); return uploads.releaseUploadsOfSlates(...args) } })

const { closeTeamBalance, finishTopUpRefunds, refundBalance, walletIo } = await import('../web/app/server/methods/wallet.js')
await import('../web/app/server/methods/business.js')
await import('../web/app/server/methods/organizations.js')
await import('../web/app/server/stripeHooks.js')
const told = []
walletIo.alert = async (alert) => { told.push(alert.text || alert) }
const { balanceGone } = walletIo

const as = (userId) => ({ userId, connection: { id: `c-${userId}`, clientAddress: '127.0.0.1', httpHeaders: {} } })
const remove = (orgId = 'T') => meteor.call('organizations.deleteTeam', as('olga'), orgId)
/** A top-up of the team's balance, opened by its owner; paid once pay() says so. */
function page(id, cents = 1000) {
  sessions.set(id, { id, mode: 'payment', status: 'open', payment_status: 'unpaid', customer: 'cus_olga', amount_total: cents + 61, payment_intent: { id: `pi_${id}`, latest_charge: `ch_${id}` }, metadata: { walletId: 'org:T', ledgerKey: `k_${id}`, balanceCents: String(cents) } })
}
const pay = (id) => Object.assign(sessions.get(id), { status: 'complete', payment_status: 'paid' })
let count = 0
/** Stripe tells the server that it was paid. → the server's status code */
async function deliver(id, event = `evt_${count += 1}`) {
  events.set(event, { id: event, type: 'checkout.session.completed', created: 1, data: { object: { id } } })
  let code = 200
  await hook({ body: { id: event } }, { status(to) { code = to; return this }, json() { return this } })
  return code
}
const refunds = () => [...given.values()].map((one) => one.payment_intent || `${one.charge}:${one.amount}`)
const balance = async (id = 'org:T') => (await db.wallets.findOne({ _id: id }))?.balanceMicros || 0
const audits = async () => (await db.audit.find({ type: 'topup-refunded-gone' }).toArray()).map((row) => [row.sessionId, row.walletId])
const confirm = (id, who = 'olga') => meteor.call('wallet.confirmTopUp', as(who), { sessionId: id })
const GONE = (amountCents = 1000) => ({ status: 'refunded', amountCents, gone: true })

beforeEach(async () => {
  meteor.resetDb()
  // (the index that keeps a ledger entry to one)
  const { insertOne } = db.walletLedger
  db.walletLedger.insertOne = async function once(row) {
    if ([...this.docs.values()].some((one) => one.idempotencyKey === row.idempotencyKey)) throw Object.assign(new Error('duplicate'), { code: 11000 })
    return insertOne.call(this, row)
  }
  for (const map of [sessions, events, given, subs]) map.clear()
  expired.length = 0; told.length = 0
  refuses = 0
  part = async () => {}
  walletIo.balanceGone = balanceGone
  await db.organizations.insertMany([{ _id: 'T', name: 'Printers Guild' }, { _id: 'U', name: 'Bakers' }])
  await db.users.insertMany([
    { _id: 'olga', orgId: 'T', isOrgOwner: true, pro: { customerId: 'cus_olga' }, teams: [{ orgId: 'T', owner: true }], profile: { firstName: 'Olga' }, emails: [{ address: 'olga@example.com', verified: true }], services: { password: { bcrypt: 'x' } } },
    { _id: 'ben', orgId: 'U', isOrgOwner: true, pro: { customerId: 'cus_ben' }, teams: [{ orgId: 'U', owner: true }], emails: [{ address: 'ben@example.com', verified: true }], services: { password: { bcrypt: 'x' } } },
  ])
  await db.permissions.insertOne({ _id: 'p', userId: 'olga', orgId: 'T', claimId: 'admin' })
})

test('a team that stands: the top-up is in its balance, and what is left goes back when the team is deleted', async () => {
  page('cs_1'); pay('cs_1')
  assert.deepEqual([await deliver('cs_1'), await deliver('cs_1'), await balance(), refunds()], [200, 200, 10_000_000, []])
  assert.equal((await remove()).success, true)
  assert.deepEqual([await balance(), refunds(), await audits()], [0, ['ch_cs_1:1000'], []])
})

test('paid after the team was deleted: the whole payment goes back, once, and it is written down', async () => {
  page('cs_1')
  assert.equal((await remove()).success, true)
  pay('cs_1')
  assert.deepEqual([await deliver('cs_1'), await balance(), refunds(), await audits()], [200, 0, ['pi_cs_1'], [['cs_1', 'org:T']]])
  assert.deepEqual([await deliver('cs_1'), await deliver('cs_1'), refunds(), (await audits()).length], [200, 200, ['pi_cs_1'], 1], 'told again')
  assert.deepEqual((await db.walletLedger.find({}).toArray()).map((row) => [row.type, row.amountMicros]), [['topup', 10_000_000], ['topup-refused', -10_000_000]])
  assert.deepEqual((await db.wallets.findOne({ _id: 'org:T' })).refundsDue, [])
})

test('paid for the own balance of an account that was deleted meanwhile: it goes back the same way', async () => {
  page('cs_1')
  sessions.get('cs_1').metadata.walletId = 'user:zoe'
  pay('cs_1')
  assert.deepEqual([await deliver('cs_1'), await balance('user:zoe'), refunds(), await audits()], [200, 0, ['pi_cs_1'], [['cs_1', 'user:zoe']]])
})

test('told twice in the same moment, and by the return page as well: one refund', async () => {
  page('cs_1')
  await remove()
  pay('cs_1')
  await Promise.all([deliver('cs_1'), deliver('cs_1'), confirm('cs_1')])
  assert.deepEqual([refunds(), await balance(), (await audits()).length], [['pi_cs_1'], 0, 1])
})

test('paid while the team is being deleted, after its balance went back: refunded, not added', async () => {
  page('cs_0'); pay('cs_0'); await deliver('cs_0')
  page('cs_1', 2500)
  part = async () => { part = async () => {}; pay('cs_1'); assert.equal(await deliver('cs_1'), 200) }
  assert.equal((await remove()).success, true)
  assert.deepEqual([refunds().sort(), await balance(), await audits()], [['ch_cs_0:1000', 'pi_cs_1'], 0, [['cs_1', 'org:T']]])
})

test('the deletion begins between the look at the team and the credit: the credit is refused in its own write', async () => {
  page('cs_1'); pay('cs_1')
  let looks = 0
  walletIo.balanceGone = async (id) => { looks += 1; if (looks > 1) return balanceGone(id); assert.equal(await balanceGone(id), false); await closeTeamBalance('T'); return false }
  assert.deepEqual([await deliver('cs_1'), await balance(), refunds(), await audits()], [200, 0, ['pi_cs_1'], [['cs_1', 'org:T']]])
})

test('the balance goes back to the cards that paid for it, never to a payment that is not in it yet', async () => {
  page('cs_1'); pay('cs_1'); await deliver('cs_1')
  await db.walletLedger.updateOne({ idempotencyKey: 'topup:cs_1' }, { $set: { created: Date.now() - 60_000 } }) // (the newest is refunded first)
  // a later one is written down, and its credit still to come, as the balance is refunded
  page('cs_2'); pay('cs_2')
  const { creditWalletIf } = walletIo
  try {
    walletIo.creditWalletIf = async (...args) => { await closeTeamBalance('T'); await refundBalance('org:T'); return creditWalletIf(...args) }
    await deliver('cs_2')
  } finally { walletIo.creditWalletIf = creditWalletIf }
  assert.deepEqual([refunds().sort(), await balance()], [['ch_cs_1:1000', 'pi_cs_2'], 0])
})

test('a refund that fails: Stripe is asked to tell us again, an administrator reads it, and the next time it goes back', async () => {
  page('cs_1')
  await remove()
  pay('cs_1')
  refuses = 1
  assert.deepEqual([await deliver('cs_1', 'evt_one'), refunds(), await audits(), told.length], [503, [], [], 1])
  assert.match(told[0], /could not be credited, and its refund failed/)
  assert.deepEqual(await confirm('cs_1'), { status: 'pending' }, 'nobody reads that it was refunded before it is')
  assert.deepEqual([await deliver('cs_1', 'evt_one'), refunds(), (await audits()).length, await confirm('cs_1')], [200, ['pi_cs_1'], 1, GONE()])
})

test('when Stripe tells us no more, the hourly job goes on until the refund is made', async () => {
  page('cs_1')
  await remove()
  pay('cs_1')
  refuses = 2
  await deliver('cs_1')
  await finishTopUpRefunds(Date.now())
  assert.deepEqual([refunds(), refuses], [[], 1], 'not in its first ten minutes')
  await finishTopUpRefunds(Date.now() + 11 * 60_000)
  assert.deepEqual([refunds(), told.length], [[], 2])
  await finishTopUpRefunds(Date.now() + 72 * 60_000)
  await finishTopUpRefunds(Date.now() + 133 * 60_000)
  assert.deepEqual([refunds(), (await audits()).length, told.length], [['pi_cs_1'], 1, 2])
})

test('the return page before Stripe has told us: the payer reads that it is on its way, then that it went back', async () => {
  page('cs_1')
  await remove()
  assert.equal((await db.users.findOne({ _id: 'olga' })).orgId, undefined)
  assert.deepEqual(await confirm('cs_1'), { status: 'pending' })
  pay('cs_1')
  assert.deepEqual([await confirm('cs_1'), refunds()], [GONE(), ['pi_cs_1']])
  assert.deepEqual([await deliver('cs_1'), refunds()], [200, ['pi_cs_1']])
  await assert.rejects(confirm('cs_1', null), { error: 'sign-in' })
  // somebody else's payment is still nobody else's to ask about
  page('cs_2')
  await assert.rejects(confirm('cs_2', 'ben'), { reason: 'This payment is not yours.' })
})

test('the payer went to another team meanwhile: the payment is still theirs to ask about, and is in the team it was for', async () => {
  page('cs_1'); pay('cs_1')
  await db.users.updateOne({ _id: 'olga' }, { $set: { orgId: 'U' } })
  assert.deepEqual([(await confirm('cs_1')).status, await balance()], ['paid', 10_000_000])
})

test('the team\'s open payment pages are ended as its deletion begins, nobody else\'s; and no new one opens', async () => {
  page('cs_1'); page('cs_2')
  sessions.get('cs_2').metadata.walletId = 'org:U'
  sessions.set('cs_3', { id: 'cs_3', status: 'open', metadata: { product: 'business', orgId: 'T' } })
  sessions.set('cs_4', { id: 'cs_4', status: 'open', metadata: { product: 'business', orgId: 'U' } })
  part = async () => {
    part = async () => {}
    await assert.rejects(meteor.call('wallet.createTopUp', as('olga'), { amountCents: 1000, wallet: 'team', teamId: 'T' }), { error: 'closed', reason: 'This team is being deleted, so its balance cannot be topped up.' })
  }
  assert.equal((await remove()).success, true)
  assert.deepEqual([expired, made], [['cs_1', 'cs_3'], 0])
})

test('a deletion that is refused leaves the balance open', async () => {
  page('cs_1'); pay('cs_1'); await deliver('cs_1')
  refuses = 1
  await assert.rejects(remove(), { error: 'refund-failed' })
  page('cs_2'); pay('cs_2')
  assert.deepEqual([await deliver('cs_2'), await balance(), refunds()], [200, 20_000_000, []])
})

test('a deletion that stopped part way keeps it closed until the team is gone', async () => {
  part = async () => { throw new Error('stopped') }
  await assert.rejects(remove(), /stopped/)
  page('cs_1'); pay('cs_1')
  assert.deepEqual([await deliver('cs_1'), refunds(), await balance()], [200, ['pi_cs_1'], 0])
})

test('added by a server from before, after the team was gone: the hourly job gives it back', async () => {
  await remove()
  await db.wallets.updateOne({ _id: 'org:T' }, { $set: { balanceMicros: 5_000_000, refundableMicros: 5_000_000 } })
  await db.walletLedger.insertOne({ _id: 'old', walletId: 'org:T', type: 'topup', idempotencyKey: 'topup:cs_old', amountMicros: 5_000_000, refundableDeltaMicros: 5_000_000, stripe: { checkoutSessionId: 'cs_old', chargeId: 'ch_old' }, created: 1 })
  await finishTopUpRefunds()
  assert.deepEqual([refunds(), await balance()], [['ch_old:500'], 0])
})

test('Slatebox Business bought for a team that was deleted meanwhile: the buyer reads that it ended and the payment goes back', async () => {
  await remove()
  subs.set('sub_1', { id: 'sub_1', status: 'active', customer: 'cus_olga', created: 1, metadata: { product: 'business', orgId: 'T', userId: 'olga' }, latest_invoice: 'in_1', items: { data: [{ id: 'si', quantity: 1, price: { id: 'price_month', recurring: { interval: 'month' } } }] } })
  sessions.set('cs_b', { id: 'cs_b', status: 'open', mode: 'subscription', metadata: { product: 'business', orgId: 'T', userId: 'olga' } })
  const ask = (who = 'olga') => meteor.call('business.confirm', as(who), { sessionId: 'cs_b' })
  assert.deepEqual(await ask(), { status: 'pending' })
  Object.assign(sessions.get('cs_b'), { status: 'complete', subscription: 'sub_1' })
  assert.deepEqual([await ask(), subs.get('sub_1').status, refunds()], [{ status: 'ended', reason: 'The team this was for has been deleted, so Slatebox Business has ended and the payment goes back to your card.' }, 'canceled', ['pi_in_1']])
  assert.deepEqual([(await ask()).status, refunds().length], ['ended', 1])
  await assert.rejects(ask('ben'), { reason: 'This payment is not for your team.' })
})

test('the list of charges names each row: a top-up that went back because of the deletion, one over the limits, and a type it does not know', async () => {
  const rows = [['topup', 10_000_000], ['topup-refused', -10_000_000, { gone: true }], ['topup-refused', -5_000_000], ['another', 1_000_000], ['spend', -1500, { note: 'Agent' }]]
  await db.walletLedger.insertMany(rows.map(([type, amountMicros, more], at) => ({ _id: `row${at}`, idempotencyKey: `row${at}`, walletId: 'org:T', type, amountMicros, created: 100 - at, ...more })))
  assert.deepEqual(await meteor.call('wallet.charges', as('olga'), { wallet: 'team' }), [
    { at: 100, label: 'Top-up', amount: 10 },
    { at: 99, label: 'Top-up while the team was being deleted, refunded', amount: -10 },
    { at: 98, label: 'Top-up over the limit, refunded', amount: -5 },
    { at: 97, label: 'Balance change', amount: 1 },
    { at: 96, label: 'Agent (balance)', amount: -0.0015 },
  ])
})
