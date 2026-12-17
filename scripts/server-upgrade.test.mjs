// Slatebox Cloud's side of the self-hosted server's one-click upgrade (web/app/server/licenses/
// server-upgrade.mjs, owner 2026-12-16), with a fake Stripe:
// - the checkout: ui_mode elements, the Business price named in settings, quantity = the seats the
//   server counted, metadata that ties it to the paired server (never to Business for a server);
// - the license: a paid server subscription becomes a signed on-prem key (seats, term, the server's
//   host) that the existing offline verifier accepts, re-signed only when seats or the period change,
//   ended when the subscription ends; an older Stripe read never replaces a newer one;
// - confirm: only Stripe's word counts (an open or unpaid session answers paid false), and only for the
//   server that started it; a paid move answers paid and syncs Business;
// - seat changes prorate through Stripe; the webhook takes server upgrades and leaves Business/Pro alone;
// - Business never mistakes a server upgrade for Business, and a moved team keeps the seats it paid for.
// Run: node --test scripts/server-upgrade.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  MAX_SEATS, MOVE_HOLD_DAYS, UpgradeError, cleanUpgradeAsk, createServerUpgrade, licensePayloadFromSubscription, moveSeatFloor, saysServerUpgrade, upgradeCheckoutParams,
} from '../web/app/server/licenses/server-upgrade.mjs'
import { isBusinessSubscription, matchBusinessMembers } from '../web/app/server/business-billing.mjs'
import { signLicense, verifyLicense } from '../web/app/server/enterprise-license.mjs'
import { testSigner } from './fake-slatebox-cloud.mjs'

const signer = testSigner()
const NOW = Date.parse('2026-12-16T12:00:00Z')
const DAY = 86_400_000
const install = { _id: 'ci_abcdefghijklmnopqrstuvwx', orgId: 'org_cloud', origin: 'https://boards.acme.test' }
const settings = { payments: { business: { monthly: 'price_bizmonth', yearly: 'price_bizyear' } } }
const ATTEMPT = '0b3f2c1e-8d4a-4f6b-9c2d-1e2f3a4b5c6d'
const PRICES = {
  price_bizmonth: { id: 'price_bizmonth', active: true, type: 'recurring', recurring: { interval: 'month', interval_count: 1, usage_type: 'licensed' }, billing_scheme: 'per_unit', unit_amount: 800, currency: 'usd' },
  price_bizyear: { id: 'price_bizyear', active: true, type: 'recurring', recurring: { interval: 'year', interval_count: 1, usage_type: 'licensed' }, billing_scheme: 'per_unit', unit_amount: 8000, currency: 'usd' },
}

function licensesStore() {
  const rows = new Map()
  const match = (doc, q) => Object.entries(q).every(([k, v]) => {
    if (k === '$or') return v.some((part) => match(doc, part))
    if (v && typeof v === 'object' && '$lte' in v) return doc[k] <= v.$lte
    if (v && typeof v === 'object' && '$exists' in v) return (k in doc) === v.$exists
    return (doc[k] ?? null) === v
  })
  return {
    rows,
    findOne: async (q) => [...rows.values()].find((d) => match(d, q)) || null,
    find: (q) => ({ toArray: async () => [...rows.values()].filter((d) => match(d, q)) }),
    async updateOne(q, update, { upsert } = {}) {
      const doc = rows.get(q._id)
      if (doc && !match(doc, q)) throw Object.assign(new Error('dup'), { code: 11000 })
      if (!doc && !upsert) return
      rows.set(q._id, { _id: q._id, ...(doc ? {} : update.$setOnInsert), ...doc, ...update.$set })
    },
  }
}

function fakeStripe() {
  const calls = { sessions: [], updates: [] }
  const subs = new Map()
  const sessions = new Map()
  return {
    calls,
    subs,
    sessions,
    prices: { retrieve: async (id) => PRICES[id] || null },
    checkout: {
      sessions: {
        create: async (params, opts) => {
          calls.sessions.push({ params, opts })
          const s = { id: `cs_test_${calls.sessions.length}`, client_secret: `cs_secret_${calls.sessions.length}`, status: 'open', payment_status: 'unpaid', metadata: params.metadata }
          sessions.set(s.id, s)
          return s
        },
        retrieve: async (id) => sessions.get(id) || null,
      },
    },
    subscriptions: {
      retrieve: async (id) => structuredClone(subs.get(id)),
      update: async (id, body, opts) => {
        calls.updates.push({ id, body, opts })
        const sub = subs.get(id)
        sub.items.data[0].quantity = body.items[0].quantity
        return sub
      },
    },
  }
}

const serverSub = (over = {}) => ({
  id: 'sub_srv1',
  status: 'active',
  current_period_end: Math.floor((NOW + 30 * DAY) / 1000),
  metadata: { product: 'onprem', orgId: install.orgId, installId: install._id, host: 'boards.acme.test', seats: '7' },
  items: { data: [{ id: 'si_1', quantity: 7, price: PRICES.price_bizmonth }] },
  ...over,
})

function world({ now = () => NOW, teamOf = async () => ({ name: 'Acme', email: 'owner@acme.test', userId: 'u_owner', business: null }) } = {}) {
  const stripe = fakeStripe()
  const licenses = licensesStore()
  const synced = []
  let signs = 0
  const upgrade = createServerUpgrade({
    stripe,
    licenses,
    sign: (payload) => { signs += 1; return signLicense(payload, { kid: signer.kid, privateKey: signer.privateKey }) },
    settings: () => settings,
    publishableKey: () => 'pk_test_123',
    teamOf,
    syncBusiness: async (subId, orgId) => { synced.push({ subId, orgId }) },
    now,
  })
  return { stripe, licenses, upgrade, synced, signs: () => signs }
}

test('the ask is checked: a kind, monthly or yearly, a whole number of people, an attempt', () => {
  assert.deepEqual(cleanUpgradeAsk({ kind: 'server', interval: 'year', seats: 7, attemptId: ATTEMPT }), { kind: 'server', interval: 'year', seats: 7, attemptId: ATTEMPT })
  for (const bad of [{ kind: 'pro' }, { kind: 'server', interval: 'week' }, { kind: 'server', interval: 'month', seats: 0 }, { kind: 'server', interval: 'month', seats: 2.5 }, { kind: 'server', interval: 'month', seats: MAX_SEATS + 1 }, { kind: 'server', interval: 'month', seats: 3, attemptId: 'x' }])
    assert.throws(() => cleanUpgradeAsk({ seats: 3, attemptId: ATTEMPT, ...bad }), UpgradeError, JSON.stringify(bad))
})

test('the server checkout: Business price, quantity = seats, tied to the paired server, payment fields in its own sheet', async () => {
  const w = world()
  const answer = await w.upgrade.checkout(install, { kind: 'server', interval: 'month', seats: 7, attemptId: ATTEMPT })
  assert.equal(answer.clientSecret, 'cs_secret_1')
  assert.equal(answer.publishableKey, 'pk_test_123')
  assert.deepEqual(answer.offer, { interval: 'month', unitAmount: 800, currency: 'usd', seats: 7 }, 'Stripe\'s amount, never ours')
  const { params, opts } = w.stripe.calls.sessions[0]
  assert.equal(params.ui_mode, 'elements')
  assert.equal(params.mode, 'subscription')
  assert.deepEqual(params.line_items, [{ price: 'price_bizmonth', quantity: 7 }])
  assert.equal(params.customer_email, 'owner@acme.test')
  assert.deepEqual(params.metadata, { product: 'onprem', orgId: 'org_cloud', installId: install._id, userId: 'u_owner', host: 'boards.acme.test', seats: '7' })
  assert.deepEqual(params.subscription_data.metadata, params.metadata)
  assert.equal(params.return_url, 'https://boards.acme.test/?upgrade={CHECKOUT_SESSION_ID}')
  assert.equal(opts.idempotencyKey, `upgrade:${install._id}:server:month:7:${ATTEMPT}`)
  // the same attempt is the same session at Stripe (a double click pays once)
  await w.upgrade.checkout(install, { kind: 'server', interval: 'month', seats: 7, attemptId: ATTEMPT })
  assert.equal(w.stripe.calls.sessions[1].opts.idempotencyKey, opts.idempotencyKey)
  // never Business: the Business handler leaves it alone even at the same price
  assert.equal(isBusinessSubscription({ metadata: params.subscription_data.metadata, items: { data: [{ price: 'price_bizmonth' }] } }, { month: 'price_bizmonth' }), false)
})

test('not on sale without both Business prices, a publishable key, or a usable Stripe price', async () => {
  const w = world()
  const off = createServerUpgrade({ stripe: w.stripe, licenses: w.licenses, sign: async () => '', settings: () => ({}), publishableKey: () => 'pk_test_1', teamOf: async () => null })
  assert.equal(off.onSale(), false)
  await assert.rejects(off.checkout(install, { kind: 'server', interval: 'month', seats: 2, attemptId: ATTEMPT }), (e) => e.code === 'not_on_sale')
  const noKey = createServerUpgrade({ stripe: w.stripe, licenses: w.licenses, sign: async () => '', settings: () => settings, publishableKey: () => null, teamOf: async () => null })
  assert.equal(noKey.onSale(), false)
  const broken = { ...w.stripe, prices: { retrieve: async () => ({ ...PRICES.price_bizmonth, active: false }) } }
  const bad = createServerUpgrade({ stripe: broken, licenses: w.licenses, sign: async () => '', settings: () => settings, publishableKey: () => 'pk', teamOf: async () => null })
  await assert.rejects(bad.checkout(install, { kind: 'server', interval: 'month', seats: 2, attemptId: ATTEMPT }), (e) => e.code === 'not_on_sale')
})

test('the move checkout: Business seats for everyone moving, the paired Cloud team, a seat floor while people accept', async () => {
  const w = world()
  await w.upgrade.checkout(install, { kind: 'move', interval: 'year', seats: 12, attemptId: ATTEMPT })
  const { params } = w.stripe.calls.sessions[0]
  assert.deepEqual(params.line_items, [{ price: 'price_bizyear', quantity: 12 }])
  assert.equal(params.metadata.product, 'business')
  assert.equal(params.metadata.orgId, 'org_cloud')
  assert.equal(params.metadata.installId, install._id)
  assert.equal(params.metadata.moveSeats, '12')
  assert.equal(Number(params.metadata.moveHoldUntil), Math.floor((NOW + MOVE_HOLD_DAYS * DAY) / 1000))
  // a Cloud team that already has Business pays nothing more
  const covered = world({ teamOf: async () => ({ business: { status: 'active', source: 'stripe', stripeStatus: 'active', until: NOW + 10 * DAY } }) })
  const answer = await covered.upgrade.checkout(install, { kind: 'move', interval: 'year', seats: 12, attemptId: ATTEMPT })
  assert.equal(answer.covered, true)
  assert.equal(covered.stripe.calls.sessions.length, 0)
})

test('confirm: only Stripe\'s word, only for this server; a paid server upgrade answers a license the verifier accepts', async () => {
  const w = world()
  const { sessionId } = await w.upgrade.checkout(install, { kind: 'server', interval: 'month', seats: 7, attemptId: ATTEMPT })
  // the browser said done, Stripe says open: not paid, no license
  assert.deepEqual(await w.upgrade.confirm(install, { sessionId }), { paid: false, status: 'open' })
  assert.equal(w.licenses.rows.size, 0)
  // a declined card leaves it open and unpaid too
  Object.assign(w.stripe.sessions.get(sessionId), { status: 'complete', payment_status: 'unpaid', subscription: null })
  assert.equal((await w.upgrade.confirm(install, { sessionId })).paid, false)
  // another server cannot claim it
  await assert.rejects(w.upgrade.confirm({ ...install, _id: 'ci_otherotherotherotherothe' }, { sessionId }), (e) => e.code === 'not_yours')
  await assert.rejects(w.upgrade.confirm(install, { sessionId: 'nope' }), (e) => e.code === 'invalid_request')
  // paid
  w.stripe.subs.set('sub_srv1', serverSub())
  Object.assign(w.stripe.sessions.get(sessionId), { status: 'complete', payment_status: 'paid', subscription: 'sub_srv1' })
  const answer = await w.upgrade.confirm(install, { sessionId })
  assert.equal(answer.paid, true)
  assert.equal(answer.kind, 'server')
  assert.equal(answer.license.seats, 7)
  const checked = verifyLicense(answer.license.key, { keys: signer.keys, host: 'boards.acme.test', now: NOW })
  assert.equal(checked.valid, true)
  assert.equal(checked.license.kind, 'on-prem')
  assert.equal(checked.license.id, 'onprem_sub_srv1')
  assert.equal(verifyLicense(answer.license.key, { keys: signer.keys, host: 'evil.test', now: NOW }).reason, 'wrong_host', 'bound to this server')
  const row = w.licenses.rows.get('onprem_sub_srv1')
  assert.equal(row.source, 'purchase')
  assert.equal(row.installId, install._id)
  // upgraded: a second server checkout (another tab, a stale sheet) is refused, never a second subscription
  const sessionsBefore = w.stripe.calls.sessions.length
  await assert.rejects(w.upgrade.checkout(install, { kind: 'server', interval: 'year', seats: 7, attemptId: '2b3f2c1e-8d4a-4f6b-9c2d-1e2f3a4b5c6d' }), (e) => e.status === 409 && e.code === 'already_upgraded')
  assert.equal(w.stripe.calls.sessions.length, sessionsBefore)
  // a paid move answers paid and writes Business at once
  const move = await w.upgrade.checkout(install, { kind: 'move', interval: 'month', seats: 4, attemptId: '1b3f2c1e-8d4a-4f6b-9c2d-1e2f3a4b5c6d' })
  Object.assign(w.stripe.sessions.get(move.sessionId), { status: 'complete', payment_status: 'paid', subscription: 'sub_move1' })
  assert.deepEqual(await w.upgrade.confirm(install, { sessionId: move.sessionId }), { paid: true, kind: 'move', seats: 4 })
  assert.deepEqual(w.synced, [{ subId: 'sub_move1', orgId: 'org_cloud' }])
})

test('the license follows the subscription: same period keeps the key, seats or renewal re-sign, an end revokes, an older read never wins', async () => {
  let clock = NOW
  const w = world({ now: () => clock })
  w.stripe.subs.set('sub_srv1', serverSub())
  const first = await w.upgrade.sync('sub_srv1')
  assert.equal(w.signs(), 1)
  clock += 1000
  await w.upgrade.sync('sub_srv1')
  assert.equal(w.signs(), 1, 'the same seats and period keep the key')
  assert.equal(w.licenses.rows.get('onprem_sub_srv1').key, first.key)
  clock += 1000
  w.stripe.subs.get('sub_srv1').items.data[0].quantity = 9
  const more = await w.upgrade.sync('sub_srv1')
  assert.equal(w.signs(), 2)
  assert.equal(more.seats, 9)
  assert.notEqual(more.key, first.key)
  // the license served to the server is the current one
  assert.equal((await w.upgrade.license(install)).license.key, more.key)
  // canceled: revoked, and the server gets none
  clock += 1000
  w.stripe.subs.get('sub_srv1').status = 'canceled'
  const ended = await w.upgrade.sync('sub_srv1')
  assert.ok(ended.revokedAt)
  assert.equal((await w.upgrade.license(install)).license, null)
  // a read taken before the last write never replaces it
  const stale = world({ now: () => NOW })
  stale.licenses.rows.set('onprem_sub_srv1', { ...w.licenses.rows.get('onprem_sub_srv1') })
  stale.stripe.subs.set('sub_srv1', serverSub())
  await stale.upgrade.sync('sub_srv1')
  assert.ok(stale.licenses.rows.get('onprem_sub_srv1').revokedAt, 'the newer canceled state stands')
})

test('the payload: kind on-prem, seats, term, the host; nothing for Business, Pro or an unpaid subscription', () => {
  const payload = licensePayloadFromSubscription(serverSub({ items: { data: [{ quantity: 5, price: PRICES.price_bizyear }] } }), { licensee: 'Acme', now: NOW })
  assert.deepEqual(payload, { id: 'onprem_sub_srv1', licensee: 'Acme', kind: 'on-prem', seats: 5, term: 'year', issuedAt: '2026-12-16', expiresAt: '2027-01-15', hosts: ['boards.acme.test'], install: install._id })
  assert.equal(licensePayloadFromSubscription(serverSub({ metadata: { product: 'business' } })), null)
  assert.equal(licensePayloadFromSubscription(serverSub({ status: 'incomplete' })), null)
  assert.equal(licensePayloadFromSubscription(serverSub({ status: 'canceled' })), null)
})

test('seat changes later prorate through Stripe and re-issue the license', async () => {
  const w = world()
  w.stripe.subs.set('sub_srv1', serverSub())
  await w.upgrade.sync('sub_srv1')
  const out = await w.upgrade.seats(install, { seats: 10 })
  assert.equal(out.license.seats, 10)
  assert.equal(w.stripe.calls.updates.length, 1)
  assert.deepEqual(w.stripe.calls.updates[0].body, { items: [{ id: 'si_1', quantity: 10 }], proration_behavior: 'create_prorations' })
  await assert.rejects(w.upgrade.seats(install, { seats: 0 }), (e) => e.code === 'invalid_request')
  await assert.rejects(w.upgrade.seats({ ...install, _id: 'ci_none' }, { seats: 3 }), (e) => e.code === 'not_found')
})

test('the webhook takes server upgrades only: subscriptions, invoices and checkouts that say onprem', async () => {
  const w = world()
  w.stripe.subs.set('sub_srv1', serverSub())
  assert.equal((await w.upgrade.handleEvent({ type: 'customer.subscription.updated', data: { object: serverSub() } })).handled, true)
  assert.equal((await w.upgrade.handleEvent({ type: 'invoice.paid', data: { object: { subscription: 'sub_srv1', parent: { subscription_details: { metadata: { product: 'onprem' } } } } } })).handled, true)
  assert.equal((await w.upgrade.handleEvent({ type: 'checkout.session.completed', data: { object: { mode: 'subscription', subscription: 'sub_srv1', metadata: { product: 'onprem' } } } })).handled, true)
  for (const object of [{ metadata: { product: 'business' } }, { metadata: {} }, { id: 'sub_pro' }])
    assert.equal((await w.upgrade.handleEvent({ type: 'customer.subscription.updated', data: { object } })).handled, false)
  assert.equal((await w.upgrade.handleEvent({ type: 'charge.refunded', data: { object: {} } })).handled, false)
  assert.equal(saysServerUpgrade({ subscription_details: { metadata: { product: 'onprem' } } }), true)
})

test('a moved team keeps the seats it paid for while its people accept, then the member count rules', async () => {
  const sub = { id: 'sub_m', status: 'active', metadata: { product: 'business', moveSeats: '12', moveHoldUntil: String(Math.floor((NOW + 5 * DAY) / 1000)) }, items: { data: [{ id: 'si_m', quantity: 12, price: PRICES.price_bizmonth }] } }
  assert.equal(moveSeatFloor(sub, NOW), 12)
  assert.equal(moveSeatFloor(sub, NOW + 6 * DAY), 0)
  assert.equal(moveSeatFloor({ metadata: {} }, NOW), 0)
  const updates = []
  const deps = (now) => ({
    now: () => now,
    stripe: { subscriptions: { retrieve: async () => sub, update: async (...a) => updates.push(a) } },
    store: { findOrg: async () => ({ business: { source: 'stripe', subscriptionId: 'sub_m', itemId: 'si_m', stripeStatus: 'active', members: 12 } }), countMembers: async () => 1, audit: async () => {} },
  })
  assert.deepEqual(await matchBusinessMembers(deps(NOW), 'org_cloud', { sub }), { changed: false }, 'held at 12 while people accept')
  assert.equal(updates.length, 0)
  const after = await matchBusinessMembers(deps(NOW + 6 * DAY), 'org_cloud', { sub })
  assert.deepEqual(after, { changed: true, from: 12, to: 1 })
})

test('the checkout params name no amount of their own', () => {
  const params = upgradeCheckoutParams({ kind: 'server', install, priceId: 'price_bizmonth', seats: 3, now: NOW })
  assert.doesNotMatch(JSON.stringify(params), /unit_amount|\b800\b|\$8/)
})
