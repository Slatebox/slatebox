// The one-click upgrade end to end over HTTP on this computer (owner, 2026-12-16): a self-hosted
// install's real Cloud Connect pairing (signed requests) against the real hub routes, with Cloud's
// server-upgrade.mjs over a fake Stripe. The install counts its people, Cloud makes the checkout, the
// payment is checked with Stripe (not the browser), and the license Cloud signs is verified and kept on
// the install. Unsigned or unpaired requests get nothing; a payment that is not paid moves nothing.
// Run: node --test scripts/selfhost-upgrade-connect.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { CONNECT_PATHS } from '../web/app/imports/api/common/connect-protocol.mjs'
import { createServerUpgrade } from '../web/app/server/licenses/server-upgrade.mjs'
import { createUpgradeService } from '../web/app/server/selfhost-options/upgrade.mjs'
import { signLicense } from '../web/app/server/enterprise-license.mjs'
import { ADMIN, cloudWithInstall, pair } from './connect-test-kit.mjs'
import { testSigner } from './fake-slatebox-cloud.mjs'

const signer = testSigner()
const ATTEMPT = '0b3f2c1e-8d4a-4f6b-9c2d-1e2f3a4b5c6d'
const PRICE = { id: 'price_bizmonth', active: true, type: 'recurring', recurring: { interval: 'month', interval_count: 1, usage_type: 'licensed' }, billing_scheme: 'per_unit', unit_amount: 800, currency: 'usd' }

function fakeStripe() {
  const sessions = new Map()
  const subs = new Map()
  return {
    sessions,
    subs,
    prices: { retrieve: async (id) => ({ ...PRICE, id, recurring: { ...PRICE.recurring, interval: id.endsWith('year') ? 'year' : 'month' } }) },
    checkout: { sessions: {
      create: async (params) => { const s = { id: `cs_test_${sessions.size + 1}`, client_secret: 'secret', status: 'open', payment_status: 'unpaid', metadata: params.metadata, params }; sessions.set(s.id, s); return s },
      retrieve: async (id) => sessions.get(id) || null,
    } },
    subscriptions: { retrieve: async (id) => structuredClone(subs.get(id)), update: async () => ({}) },
  }
}

function licensesStore() {
  const rows = new Map()
  const match = (d, q) => Object.entries(q).every(([k, v]) => (k === '$or' ? true : (d[k] ?? null) === v))
  return {
    rows,
    findOne: async (q) => [...rows.values()].find((d) => match(d, q)) || null,
    find: (q) => ({ toArray: async () => [...rows.values()].filter((d) => match(d, q)) }),
    updateOne: async (q, u) => { rows.set(q._id, { _id: q._id, ...rows.get(q._id), ...u.$set }) },
  }
}

async function world(t) {
  const { cloud, install, hub } = await cloudWithInstall()
  t.after(() => cloud.close())
  const stripe = fakeStripe()
  hub.state.upgrade = createServerUpgrade({
    stripe,
    licenses: licensesStore(),
    sign: (payload) => signLicense(payload, { kid: signer.kid, privateKey: signer.privateKey }),
    settings: () => ({ payments: { business: { monthly: 'price_bizmonth', yearly: 'price_bizyear' } } }),
    publishableKey: () => 'pk_test_1',
    teamOf: async () => ({ name: 'Acme', email: 'alice@acme.test', userId: 'cloudAlice0000001', business: null }),
  })
  const row = { value: null }
  const off = [] // who is turned off on this server
  const service = createUpgradeService({
    connection: async () => ({ paired: Boolean(await install.pairing.current()), client: install.pairing.client }),
    isServerAdmin: async (userId) => userId === ADMIN,
    countSeats: async () => 6,
    moveSeats: async () => ({ seats: 6 - off.length, turnedOff: off }),
    store: { get: async () => row.value, set: async (fields) => { row.value = { ...row.value, ...fields } } },
    host: 'slatebox.acme.internal',
    keys: signer.keys,
  })
  return { cloud, install, hub, stripe, service, off, row }
}

test('unpaired, nothing is asked of Cloud; an unsigned request to the upgrade routes is refused', async (t) => {
  const w = await world(t)
  await assert.rejects(w.service.checkout(ADMIN, { kind: 'server', interval: 'month', attemptId: ATTEMPT }), (e) => e.code === 'not_paired')
  for (const path of [CONNECT_PATHS.upgradeCheckout, CONNECT_PATHS.upgradeConfirm, CONNECT_PATHS.upgradeSeats]) {
    const response = await fetch(w.cloud.origin + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'server', interval: 'month', seats: 6, attemptId: ATTEMPT }) })
    assert.equal(response.status, 401, path)
  }
  assert.equal(w.stripe.sessions.size, 0)
})

test('paired: checkout for the counted people, not paid until Stripe says so, then a verified license on the install', async (t) => {
  const w = await world(t)
  await pair(w.install, w.cloud)
  const prices = await w.service.prices(ADMIN)
  assert.deepEqual(prices.prices.map((p) => [p.interval, p.unitAmount]), [['month', 800], ['year', 800]])
  const checkout = await w.service.checkout(ADMIN, { kind: 'server', interval: 'month', attemptId: ATTEMPT })
  assert.equal(checkout.publishableKey, 'pk_test_1')
  const session = w.stripe.sessions.get(checkout.sessionId)
  assert.deepEqual(session.params.line_items, [{ price: 'price_bizmonth', quantity: 6 }])
  const installId = (await w.install.pairing.current()).installId
  assert.equal(session.metadata.installId, installId, 'tied to the server that signed the request')
  assert.equal(session.metadata.host, 'slatebox.acme.internal')
  // the browser says done; Stripe says open: nothing kept
  assert.deepEqual(await w.service.confirm(ADMIN, { kind: 'server', sessionId: checkout.sessionId }), { paid: false, status: 'open' })
  assert.equal(await w.service.plan(), null)
  // paid at Stripe
  w.stripe.subs.set('sub_1', { id: 'sub_1', status: 'active', current_period_end: Math.floor(Date.now() / 1000) + 30 * 86400, metadata: session.metadata, items: { data: [{ id: 'si_1', quantity: 6, price: PRICE }] } })
  Object.assign(session, { status: 'complete', payment_status: 'paid', subscription: 'sub_1' })
  const done = await w.service.confirm(ADMIN, { kind: 'server', sessionId: checkout.sessionId })
  assert.equal(done.paid, true)
  assert.equal(done.plan.seats, 6)
  assert.equal((await w.service.plan()).active, true)
  // renewals come from the license route
  assert.equal((await w.service.refresh()).seats, 6)
  // the paid team is open to Connect's services from now on (hub paidOrg is the Meteor side's)
})

test('the move pays first: no paid session, no move; paid, the move may start', async (t) => {
  const w = await world(t)
  await pair(w.install, w.cloud)
  const checkout = await w.service.checkout(ADMIN, { kind: 'move', interval: 'month', attemptId: ATTEMPT })
  assert.equal(w.stripe.sessions.get(checkout.sessionId).metadata.product, 'business')
  assert.equal((await w.service.confirm(ADMIN, { kind: 'move', sessionId: checkout.sessionId })).paid, false)
  assert.equal(await w.service.movePaid(), false)
  Object.assign(w.stripe.sessions.get(checkout.sessionId), { status: 'complete', payment_status: 'paid', subscription: 'sub_m' })
  assert.deepEqual(await w.service.confirm(ADMIN, { kind: 'move', sessionId: checkout.sessionId }), { paid: true, kind: 'move' })
  assert.equal(await w.service.movePaid(), true)
})

test('a move is paid for the people who aren\'t turned off: the number shown, the number charged and the number kept are one', async (t) => {
  const w = await world(t)
  await pair(w.install, w.cloud)
  w.off.push({ name: 'Bob B', email: 'bob@acme.test' }, { name: '', email: 'cara@acme.test' })
  const ask = { kind: 'move', interval: 'month', attemptId: ATTEMPT }
  const shown = await w.service.checkout(ADMIN, ask)
  const session = w.stripe.sessions.get(shown.sessionId)
  assert.deepEqual([shown.seats, shown.offer.seats, session.params.line_items[0].quantity, session.metadata.moveSeats], [4, 4, 4, '4'])
  assert.deepEqual(shown.notCharged, { count: 2, names: ['Bob B', 'cara@acme.test'] })
  assert.ok(!/bob|cara/i.test(JSON.stringify(session)), 'who is turned off stays on this server')
  // Bob is turned on before the payment: what is on the screen is still what is charged
  w.off.shift()
  Object.assign(session, { status: 'complete', payment_status: 'paid', subscription: 'sub_m' })
  assert.equal((await w.service.confirm(ADMIN, { kind: 'move', sessionId: shown.sessionId })).paid, true)
  assert.deepEqual([w.row.value.move.seats, session.params.line_items[0].quantity], [4, 4])
  // a page opened after that counts again, and shows the new number before anything is paid
  const next = await w.service.checkout(ADMIN, ask)
  assert.deepEqual([next.seats, w.stripe.sessions.get(next.sessionId).params.line_items[0].quantity, next.notCharged.count], [5, 5, 1])
})

test('a team not on the Connect allow-list can still pair to buy the upgrade, and pairing alone turns no service on', async (t) => {
  const w = await world(t)
  w.hub.state.settings = { cloudConnect: { ...w.hub.state.settings.cloudConnect, orgs: [] } }
  await pair(w.install, w.cloud)
  assert.ok(await w.install.pairing.current(), 'paired while the upgrade is on sale')
  const status = await w.install.pairing.client.get(CONNECT_PATHS.status)
  assert.deepEqual(status.services, { models: false, listen: false, broker: false }, 'no service comes with pairing')
  const checkout = await w.service.checkout(ADMIN, { kind: 'server', interval: 'month', attemptId: ATTEMPT })
  assert.ok(w.stripe.sessions.get(checkout.sessionId))
})
