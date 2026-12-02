// The test-mode Business prices for test.slatebox.com (scripts/stripe-business-test-prices.mjs):
// live keys refused, prices at the pricing page's figures, a second run creates nothing. No network.
import test from 'node:test'
import assert from 'node:assert/strict'
import { checkBusinessPrice } from '../web/app/server/business-billing.mjs'
import { BUSINESS_PRICES } from '../web/app/imports/api/business/catalog.mjs'
import { TEST_PRODUCT, ensureBusinessTestPrices, main, requireTestKey, testLookupKey } from './stripe-business-test-prices.mjs'

function fakeStripe() {
  const products = new Map()
  const prices = []
  const writes = []
  return {
    writes, made: prices,
    products: {
      async retrieve(id) { if (!products.has(id)) throw Object.assign(new Error('No such product'), { statusCode: 404 }); return products.get(id) },
      async create(p) { writes.push(['product', p.id]); products.set(p.id, { ...p }); return products.get(p.id) },
    },
    prices: {
      async list({ lookup_keys: [key] }) { return { data: prices.filter(p => p.lookup_key === key && p.active) } },
      async create(p) { writes.push(['price', p.lookup_key]); const made = { id: `price_${prices.length + 1}`, object: 'price', active: true, type: 'recurring', ...p }; prices.push(made); return made },
    },
  }
}

test('only a test-mode key; a live key is refused without being echoed', () => {
  for (const key of ['sk_live_abc123', 'rk_live_x', '', undefined, 'pk_test_x']) {
    assert.throws(() => requireTestKey(key), err => /TEST-mode/.test(err.message) && !err.message.includes('abc123'))
  }
  assert.doesNotThrow(() => requireTestKey('sk_test_x'))
  assert.doesNotThrow(() => requireTestKey('rk_test_x'))
})

test('makes the product and both prices once, at the pricing page\'s figures, usable by the Business checkout', async () => {
  const stripe = fakeStripe()
  const first = await ensureBusinessTestPrices(stripe)
  assert.deepEqual(stripe.writes, [['product', TEST_PRODUCT.id], ['price', testLookupKey('month')], ['price', testLookupKey('year')]])
  assert.deepEqual(first.settings, { payments: { business: { monthly: 'price_1', yearly: 'price_2' } } })
  for (const price of stripe.made) {
    const interval = price.recurring.interval
    assert.equal(checkBusinessPrice(price, interval), null, 'a price the server sells')
    assert.equal(price.unit_amount, BUSINESS_PRICES.find(p => p.interval === interval).unitAmountPerSeat)
    assert.equal(price.tax_behavior, 'exclusive')
  }
  const again = await ensureBusinessTestPrices(stripe)
  assert.equal(stripe.writes.length, 3, 'a second run creates nothing')
  assert.deepEqual(again.settings, first.settings)
  assert.deepEqual(again.actions, [])
  // a dry run writes nothing
  const dry = fakeStripe()
  const planned = await ensureBusinessTestPrices(dry, { dryRun: true })
  assert.deepEqual(dry.writes, [])
  assert.equal(planned.actions.length, 3)
})

test('main refuses a live key before any Stripe call', async () => {
  let made = false
  await assert.rejects(main([], { STRIPE_SECRET_KEY: 'sk_live_nope' }, { makeStripe: () => { made = true }, log: () => {} }), /TEST-mode/)
  assert.equal(made, false)
  const out = await main(['--dry-run'], { STRIPE_SECRET_KEY: 'sk_test_ok' }, { makeStripe: fakeStripe, log: () => {} })
  assert.equal(out.dryRun, true)
})
