// The server never lets two sessions for one purchase be charged (server/open-payments.mjs, 2026-12-21). The real
// session-making code of Pro, Business and top-ups against Stripe Checkout as a stand-in (fixtures/stripe-checkout.mjs).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { closeSession, HOLD_MS, onePayment, pendingStatus, standing } from '../web/app/server/open-payments.mjs'
import { startProCheckout } from '../web/app/server/pro-billing.mjs'
import { startBusinessCheckout } from '../web/app/server/business-billing.mjs'
import { startTopUp } from '../web/app/server/wallet-stripe.mjs'
import { emptyWallet } from '../web/app/server/metering/ledger.mjs'
import { DEFAULT_METERING } from '../web/app/server/metering/policy.mjs'
import { memoryOpenPayments, standInCheckout } from './fixtures/stripe-checkout.mjs'

const NOW = Date.UTC(2026, 11, 21, 12)
function world() {
  const w = standInCheckout()
  const store = memoryOpenPayments()
  let clock = NOW
  let token = 0
  const settled = new Set()
  const one = (purchase) => onePayment({ stripe: w.stripe, store, now: () => clock, newToken: () => `t${token += 1}`, wait: () => new Promise((resolve) => { setTimeout(resolve, 1) }) }, purchase)
  const { stripe } = w
  return Object.assign(w, {
    store, settled, tick: (ms) => { clock += ms },
    pro: (attemptId = randomUUID(), interval = 'month') => startProCheckout({ stripe, one }, { userId: 'u1', email: 'a@example.test', price: { id: `price_${interval}` }, interval, baseUrl: 'https://app', ui: 'elements', attemptId, inApp: true, now: clock }),
    business: (attemptId = randomUUID(), userId = 'u1') => startBusinessCheckout({ stripe, one }, { orgId: 'team1', userId, email: 'a@example.test', price: { id: 'price_b' }, interval: 'month', members: 3, baseUrl: 'https://app', ui: 'elements', attemptId, inApp: true, now: clock }),
    topup: (attemptId = randomUUID(), amountCents = 1000) => startTopUp({ stripe, one, customerFor: async () => 'cus_1', settled: async (_, id) => settled.has(id) }, { user: { _id: 'u1' }, walletId: 'user:u1', wallet: emptyWallet(), settings: DEFAULT_METERING.topUp, amountCents, ui: 'elements', attemptId, baseUrl: 'https://app', inApp: true, now: clock }),
  })
}
const KINDS = ['pro', 'business', 'topup']
const PURCHASE = { pro: 'pro:u1', business: 'business:team1', topup: 'topup:user:u1:u1' }
const open = (sessionId) => (error) => error.error === 'pay-open' && error.details.sessionId === sessionId && /may still be going through\. We're checking\.$/.test(error.reason)

for (const kind of KINDS) {
  test(`${kind}: a new attempt closes the one before it, so only the last can be paid`, async () => {
    const w = world()
    const first = await w[kind]()
    const second = await w[kind]()
    assert.notEqual(first.sessionId, second.sessionId)
    assert.throws(() => w.charge(first.sessionId), /expired/)
    w.charge(second.sessionId)
    assert.deepEqual(w.charges, [second.sessionId])
  })

  test(`${kind}: refused while the one before is paid or under way`, async () => {
    for (const how of ['paid', 'processing']) {
      const w = world()
      const attempt = randomUUID()
      const { sessionId } = await w[kind](attempt)
      w.charge(sessionId, how)
      await assert.rejects(w[kind](), open(sessionId), how)
      await assert.rejects(w[kind](attempt), open(sessionId), `${how}, the same attempt`)
      assert.equal(w.calls.create, 1)
    }
  })

  test(`${kind}: refused while Stripe cannot say how the one before stands`, async () => {
    const w = world()
    const { sessionId } = await w[kind]()
    w.down = true
    await assert.rejects(w[kind](), open(sessionId))
    w.down = false
    await w[kind]()
  })

  test(`${kind}: the same attempt again is the same session, and calls at once make one that can be paid`, async () => {
    const w = world()
    const attempt = randomUUID()
    const [a, b] = await Promise.all([w[kind](attempt), w[kind](attempt)])
    assert.equal(a.sessionId, b.sessionId)
    w.tick(5 * 60_000)
    assert.equal((await w[kind](attempt)).sessionId, a.sessionId, 'minutes later too')
    assert.equal(w.calls.expire, 0)
    const made = await Promise.all([w[kind](), w[kind](), w[kind]()])
    assert.equal([a, ...made].filter(({ sessionId }) => w.sessions.get(sessionId).status === 'open').length, 1)
  })
}

test('a bank payment that was refused in the end, and Pro that has ended, may be bought again', async () => {
  const w = world()
  const topup = await w.topup()
  w.charge(topup.sessionId, 'processing')
  w.sessions.get(topup.sessionId).payment_intent.status = 'requires_payment_method'
  await w.topup()
  const pro = await w.pro()
  w.charge(pro.sessionId)
  await assert.rejects(w.pro(), open(pro.sessionId))
  w.sessions.get(pro.sessionId).subscription.status = 'canceled'
  await w.pro()
})

test('a top-up that is in the balance is over: another may be bought; a guest\'s Pro that moved to another account too', async () => {
  const w = world()
  const { sessionId } = await w.topup()
  w.charge(sessionId)
  await assert.rejects(w.topup(), open(sessionId))
  w.settled.add(sessionId)
  await w.topup()
  const pro = await w.pro()
  w.charge(pro.sessionId)
  w.sessions.get(pro.sessionId).subscription.metadata = { product: 'pro', userId: 'someone else' }
  await w.pro()
})

test('other purchases are not held up: Pro, a top-up and the team\'s Business side by side, each its own', async () => {
  const w = world()
  const made = [await w.pro(), await w.topup(), await w.business()]
  for (const { sessionId } of made) w.charge(sessionId)
  assert.equal(w.charges.length, 3)
  // two admins buy for the same team: one purchase
  const team = world()
  const a = await team.business(randomUUID(), 'u1')
  await team.business(randomUUID(), 'u2')
  assert.throws(() => team.charge(a.sessionId), /expired/)
})

test('a call that is too slow loses its turn, and the session it made is closed', async () => {
  const w = world()
  let slow = null
  w.onCreate = () => new Promise((resolve) => { slow = resolve })
  const first = w.pro()
  while (!slow) await new Promise((resolve) => { setTimeout(resolve, 1) })
  w.onCreate = null
  w.tick(HOLD_MS + 1)
  const second = await w.pro()
  slow()
  await assert.rejects(first, { error: 'pay-busy' })
  const able = [...w.sessions.values()].filter((one) => one.status === 'open').map((one) => one.id)
  assert.deepEqual(able, [second.sessionId])
})

test('a session that could not be made gives the purchase back at once', async () => {
  const w = world()
  w.down = true
  await assert.rejects(w.pro())
  w.down = false
  await w.pro()
})

test('what a confirm answers: uncharged only when nothing was charged and nothing can be', async () => {
  for (const kind of KINDS) {
    const w = world()
    const { sessionId } = await w[kind]()
    const ask = (more) => pendingStatus({ stripe: w.stripe, store: w.store }, { purchase: PURCHASE[kind], session: structuredClone(w.sessions.get(sessionId)), ...more })
    assert.equal(await ask(), 'pending', 'open: it may still be paid')
    assert.equal(await ask({ purchase: 'pro:someone-else', close: true }), 'pending', 'only the purchase\'s own session is closed')
    assert.equal(w.sessions.get(sessionId).status, 'open')
    // paid between the read and the close: Stripe refuses to close it
    const before = structuredClone(w.sessions.get(sessionId))
    w.charge(sessionId)
    assert.equal(await ask({ session: before, close: true }), 'pending')
    assert.equal(await closeSession(w.stripe, sessionId), false)
    const next = world()
    const other = await next[kind]()
    assert.equal(await pendingStatus({ stripe: next.stripe, store: next.store }, { purchase: PURCHASE[kind], session: { ...next.sessions.get(other.sessionId) }, close: true }), 'uncharged')
    assert.throws(() => next.charge(other.sessionId), /expired/)
  }
})

test('how a session stands', () => {
  assert.equal(standing(null), 'none')
  assert.equal(standing({ status: 'expired' }), 'none')
  assert.equal(standing({ status: 'open' }), 'open')
  const sub = (status) => standing({ status: 'complete', mode: 'subscription', payment_status: 'paid', subscription: status && { status } })
  assert.deepEqual(['active', 'past_due', 'paused', 'incomplete', 'incomplete_expired', 'canceled', null].map(sub), ['paid', 'paid', 'paid', 'under-way', 'none', 'none', 'under-way'])
  assert.equal(standing({ status: 'complete', mode: 'payment', payment_status: 'unpaid', payment_intent: 'pi_1' }), 'under-way', 'not read: not known')
})

test('every method that makes or confirms a payment goes through it', () => {
  const read = (file) => readFileSync(new URL(`../web/app/server/methods/${file}.js`, import.meta.url), 'utf8')
  const [pro, business, wallet] = ['pro', 'business', 'wallet'].map(read)
  assert.match(pro, /startProCheckout\(\{ stripe, one: payOnce\(stripe\) \}/)
  assert.match(business, /startBusinessCheckout\(\{ stripe, one: payOnce\(stripe\) \}/)
  assert.match(wallet, /startTopUp\(\{ stripe, customerFor: payerCustomer, one: payOnce\(stripe\), settled: settledTopUp \}/)
  assert.match(pro, /purchase: `pro:\$\{user\._id\}`, session, close/)
  assert.match(business, /purchase: `business:\$\{org\._id\}`, session, close: close && manager/)
  assert.match(wallet, /purchase: `topup:\$\{session\.metadata\.walletId\}:\$\{user\._id\}`, session, close/)
  assert.match(wallet, /new Meteor\.Error\(error\.error, error\.reason, error\.details\)/, 'the sheet hears which payment is open')
})
