import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  UNLINKED_URL, cancelUnlinked, probeBuyer, probeSubscription, reportUnlinked, stripeSubscriptionUrl, unlinkedAlert,
} from '../web/app/server/unlinked-subscriptions.mjs'
import { proCheckoutParams, refundTargetOfInvoice, syncSubscription } from '../web/app/server/pro-billing.mjs'
import { businessCheckoutParams, syncBusinessSubscription } from '../web/app/server/business-billing.mjs'

// Paid subscriptions with no account or team (owner 2026-12-02, screenshot 267: "A Slatebox Business
// subscription has no team: sub_… (cus_…)" from test-mode probe specs, several per subscription).
// Probes' test-mode subscriptions never alert; a held live one always does, in plain words, ids in
// the details, with a link to the Admin page that deals with it; an ended one alerts no one.

const NOW = Date.UTC(2026, 11, 2, 12)
const sec = ms => Math.floor(ms / 1000)
const read = path => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')

const proSub = (more = {}) => ({
  id: 'sub_pro1', object: 'subscription', status: 'active', customer: 'cus_p1', livemode: true, created: sec(NOW),
  metadata: { product: 'pro', userId: 'gone1' },
  items: { data: [{ price: { id: 'price_pro_monthly_usd_500', product: 'slatebox_pro', lookup_key: 'pro_monthly_usd_500', recurring: { interval: 'month' } }, current_period_start: sec(NOW), current_period_end: sec(NOW + 30 * 86_400_000) }] },
  ...more,
})
const bizSub = (more = {}) => ({
  id: 'sub_biz1', object: 'subscription', status: 'active', customer: 'cus_b1', livemode: true, created: sec(NOW),
  metadata: { product: 'business', orgId: 'gone-team', userId: 'gone1' },
  items: { data: [{ id: 'si_1', quantity: 3, price: { id: 'price_biz_month', recurring: { interval: 'month' } }, current_period_start: sec(NOW), current_period_end: sec(NOW + 30 * 86_400_000) }] },
  ...more,
})

function deps() {
  const alerts = [], noted = []
  return {
    alerts, noted,
    alert: async input => { alerts.push(input) },
    noteUnlinked: async record => { noted.push(record) },
    now: () => NOW,
    priceIds: { month: 'price_biz_month', year: 'price_biz_year' },
    stripe: { subscriptions: { async retrieve() { throw new Error('not read: given') } } },
    store: { async findProUser() { return null }, async findOrg() { return null } },
  }
}

test('a held live Business subscription with no team: plain headline, ids only in the details, the Admin link', async () => {
  const d = deps()
  const out = await syncBusinessSubscription(d, 'sub_biz1', { sub: bizSub(), fetchedAt: NOW })
  assert.equal(out.unlinked, 'alerted')
  assert.equal(d.alerts.length, 1)
  const [alert] = d.alerts
  assert.equal(alert.text, 'A paid Slatebox Business subscription is not linked to any team.')
  assert.doesNotMatch(alert.text, /sub_|cus_/, 'no raw ids in the headline')
  assert.match(alert.details, /Subscription sub_biz1 · customer cus_b1 · status active/)
  assert.match(alert.details, /for team gone-team/)
  assert.equal(alert.url, UNLINKED_URL)
  assert.equal(alert.key, 'unlinked:business:sub_biz1', 'one notification per subscription (admin-alerts.mjs bumps repeats)')
  assert.equal(d.noted[0]._id, 'business:sub_biz1')
  assert.equal(d.noted[0].livemode, true)
})

test('a held live Pro subscription with no account alerts the same way', async () => {
  const d = deps()
  const out = await syncSubscription(d, 'sub_pro1', { sub: proSub(), fetchedAt: NOW })
  assert.equal(out.unlinked, 'alerted')
  assert.equal(d.alerts[0].text, 'A paid Slatebox Pro subscription is not linked to any account.')
  assert.match(d.alerts[0].details, /Subscription sub_pro1 · customer cus_p1/)
  assert.equal(d.alerts[0].key, 'unlinked:pro:sub_pro1')
})

test('a probe\'s test-mode subscription never alerts, on either product', async () => {
  for (const [sync, sub] of [[syncBusinessSubscription, bizSub], [syncSubscription, proSub]]) {
    const d = deps()
    const given = sub({ livemode: false, metadata: { ...sub().metadata, probe: '1' } })
    const out = await sync(d, given.id, { sub: given, fetchedAt: NOW })
    assert.equal(out.unlinked, 'probe')
    assert.deepEqual(d.alerts, [])
    assert.deepEqual(d.noted, [])
  }
})

test('a probe mark never hides a LIVE subscription, and a test-mode one without the mark still alerts', async () => {
  const live = deps()
  await syncBusinessSubscription(live, 'sub_biz1', { sub: bizSub({ metadata: { ...bizSub().metadata, probe: '1' } }), fetchedAt: NOW })
  assert.equal(live.alerts.length, 1, 'real money is never hidden')
  const unmarked = deps()
  await syncBusinessSubscription(unmarked, 'sub_biz1', { sub: bizSub({ livemode: false }), fetchedAt: NOW })
  assert.equal(unmarked.alerts.length, 1)
  assert.match(unmarked.alerts[0].details, /Stripe test mode/)
})

test('an ended subscription with no account or team alerts no one: nobody is charged for it', async () => {
  for (const status of ['canceled', 'incomplete_expired']) {
    const d = deps()
    const out = await syncBusinessSubscription(d, 'sub_biz1', { sub: bizSub({ status }), fetchedAt: NOW })
    assert.equal(out.unlinked, 'ended')
    assert.deepEqual(d.alerts, [])
  }
  for (const status of ['past_due', 'unpaid', 'trialing']) {
    const d = deps()
    await syncSubscription(d, 'sub_pro1', { sub: proSub({ status }), fetchedAt: NOW })
    assert.equal(d.alerts.length, 1, `${status} is still charged`)
  }
})

test('probeSubscription: the mark on the subscription or its (expanded) customer, in test mode only', () => {
  assert.equal(probeSubscription({ livemode: false, metadata: { probe: '1' } }), true)
  assert.equal(probeSubscription({ livemode: false, metadata: {}, customer: { id: 'cus', metadata: { probe: '1' } } }), true)
  assert.equal(probeSubscription({ livemode: true, metadata: { probe: '1' } }), false)
  assert.equal(probeSubscription({ metadata: { probe: '1' } }), false, 'unknown mode counts as live')
  assert.equal(probeSubscription({ livemode: false, metadata: {} }), false)
})

test('probeBuyer: ?probe=1 kept on the account, the probe user agent, or a probe .invalid address', () => {
  assert.equal(probeBuyer({ user: { firstTouch: { probe: true } } }), true)
  assert.equal(probeBuyer({ user: { emails: [{ address: 'probe-x@slatebox.invalid' }] } }), true)
  assert.equal(probeBuyer({ user: { emails: [{ address: 'a@example.com' }] }, headers: { 'user-agent': 'Mozilla/5.0 Chrome/131 slatebox-probe/1' } }), true)
  assert.equal(probeBuyer({ user: { emails: [{ address: 'a@example.com' }] }, headers: { 'user-agent': 'Mozilla/5.0 Chrome/131' } }), false)
  assert.equal(probeBuyer({ user: { emails: [{ address: 'guest@anonymous.slatebox.invalid' }] } }), false, 'a guest is not a probe')
  assert.equal(probeBuyer({}), false)
})

test('a probe\'s checkout marks the session and its subscription; anyone else\'s carries no mark', () => {
  const base = { userId: 'u1', email: 'a@example.com', priceId: 'price_x', baseUrl: 'https://test.slatebox.com', now: NOW }
  const probe = proCheckoutParams({ ...base, probe: true })
  assert.equal(probe.metadata.probe, '1')
  assert.equal(probe.subscription_data.metadata.probe, '1')
  const plain = proCheckoutParams(base)
  assert.equal('probe' in plain.metadata, false)
  assert.equal('probe' in plain.subscription_data.metadata, false)
  const biz = businessCheckoutParams({ ...base, orgId: 'o1', members: 2, probe: true })
  assert.equal(biz.subscription_data.metadata.probe, '1')
  assert.equal('probe' in businessCheckoutParams({ ...base, orgId: 'o1', members: 2 }).subscription_data.metadata, false)
})

test('the checkout methods pass probeBuyer from the account and the connection\'s user agent; a payer customer is marked too', () => {
  for (const file of ['server/methods/pro.js', 'server/methods/business.js']) {
    // worked out once, then given to the session's metadata (and to the pay funnel's checkout-started)
    assert.match(read(file), /const probe = probeBuyer\(\{ user, headers: this\.connection\?\.httpHeaders \}\)\n\s*const session = await managed\([\s\S]*?now: Date\.now\(\), probe,\n\s*\}\)\)/, file)
    assert.match(read(file), /noteUnlinked/, file)
  }
  assert.match(read('server/methods/wallet.js'), /metadata: \{ userId: user\._id, \.\.\.probeMetadata\(probeBuyer\(\{ user \}\)\) \}/)
})

test('unlinkedAlert names Stripe test mode and who started it, in the details', () => {
  const alert = unlinkedAlert('pro', proSub({ livemode: false }))
  assert.match(alert.details, /Stripe test mode/)
  assert.match(alert.details, /started by account gone1/)
  assert.match(alert.details, /Admin › Unlinked subscriptions/)
})

test('Stripe links open the subscription in the mode it was made in', () => {
  assert.equal(stripeSubscriptionUrl('sub_1', true), 'https://dashboard.stripe.com/subscriptions/sub_1')
  assert.equal(stripeSubscriptionUrl('sub_1', false), 'https://dashboard.stripe.com/test/subscriptions/sub_1')
})

function fakeStripe({ status = 'active', amountPaid = 1800, refundError = null } = {}) {
  const calls = { cancels: [], refunds: [] }
  const sub = { id: 'sub_1', status, latest_invoice: 'in_1' }
  return {
    calls,
    stripe: {
      subscriptions: {
        async retrieve() { return { ...sub } },
        async cancel(id, params, opts) { calls.cancels.push({ id, params, key: opts.idempotencyKey }); sub.status = 'canceled' },
      },
      invoices: { async retrieve(id) { return { id, amount_paid: amountPaid, payments: { data: [{ status: 'paid', payment: { payment_intent: 'pi_1' } }] } } } },
      refunds: { async create(params, opts) { if (refundError) throw refundError; calls.refunds.push({ params, key: opts.idempotencyKey }) } },
    },
  }
}

test('Cancel and refund: ends it at once (no proration, no new invoice) and refunds the latest payment in full', async () => {
  const f = fakeStripe()
  const out = await cancelUnlinked({ stripe: f.stripe, refundTargetOfInvoice }, 'sub_1')
  assert.deepEqual(out, { cancelled: true, refunded: true, alreadyRefunded: false })
  assert.deepEqual(f.calls.cancels, [{ id: 'sub_1', params: { invoice_now: false, prorate: false }, key: 'unlinked:sub_1:cancel' }])
  assert.deepEqual(f.calls.refunds[0].params.payment_intent, 'pi_1')
  assert.equal(f.calls.refunds[0].key, 'unlinked:sub_1:refund')
})

test('Cancel and refund on one already ended, unpaid or already refunded does not fail', async () => {
  const ended = fakeStripe({ status: 'canceled', amountPaid: 0 })
  assert.deepEqual(await cancelUnlinked({ stripe: ended.stripe, refundTargetOfInvoice }, 'sub_1'), { cancelled: false, refunded: false, alreadyRefunded: false })
  assert.equal(ended.calls.cancels.length, 0)
  const refunded = fakeStripe({ refundError: Object.assign(new Error('already'), { code: 'charge_already_refunded' }) })
  assert.deepEqual(await cancelUnlinked({ stripe: refunded.stripe, refundTargetOfInvoice }, 'sub_1'), { cancelled: true, refunded: false, alreadyRefunded: true })
  const broken = fakeStripe({ refundError: new Error('Stripe is down') })
  await assert.rejects(cancelUnlinked({ stripe: broken.stripe, refundTargetOfInvoice }, 'sub_1'), /Stripe is down/)
})

test('Admin › Unlinked subscriptions: the administrator only, linked ones settle by themselves, the card is where the alert links', () => {
  const server = read('server/admin/unlinked-meteor.js')
  for (const name of ['list', 'cancel', 'resolve']) {
    const at = server.indexOf(`[CONSTANTS.methods.admin.unlinked.${name}]`)
    assert.ok(at > 0, name)
    assert.match(server.slice(at, at + 400), /await requireAdmin\(this\.userId\)/, `${name} checks the administrator`)
  }
  assert.match(server, /isInstanceAdmin\(userId\)/)
  assert.match(server, /linkedNow\(row\)/)
  assert.match(read('server/main.js'), /import '\.\/admin\/unlinked-meteor'/)
  const card = read('imports/ui/pages/admin/UnlinkedSubscriptions.jsx')
  assert.match(card, /id="unlinked-subscriptions"/)
  assert.equal(UNLINKED_URL, '/admin#unlinked-subscriptions')
  assert.match(read('imports/ui/pages/AdminTools.jsx'), /<UnlinkedSubscriptions \/>/)
})
