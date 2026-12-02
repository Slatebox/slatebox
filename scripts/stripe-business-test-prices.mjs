#!/usr/bin/env node
// TEST MODE ONLY: the two Slatebox Business prices test.slatebox.com sells, so the Pro → Business
// path can be tried end to end with test cards (scripts/business-upgrade.spec.mjs). Production's
// Business prices are made by the owner by hand (server/metering/README.md); this script refuses a
// live key whatever the options.
//
//   STRIPE_SECRET_KEY=sk_test_... node scripts/stripe-business-test-prices.mjs [--dry-run]
//
// Prices per member, recurring, licensed, tax-exclusive, at the pricing page's figures
// (business/catalog.mjs BUSINESS_PRICES), found again by lookup_key: a second run creates nothing.
// Prints the two price ids for the test deploy's settings (payments.business.monthly / .yearly).
// The key is read from STRIPE_SECRET_KEY only and never printed.
import { createRequire } from 'node:module'
import { BUSINESS_PRICES } from '../web/app/imports/api/business/catalog.mjs'
import { isEntryPoint } from './stripe-catalog.mjs'

export const TEST_PRODUCT = Object.freeze({ id: 'slatebox_business_test', name: 'Slatebox Business (test mode)' })
export const testLookupKey = interval => `business_${interval === 'year' ? 'yearly' : 'monthly'}_test`

/** Only a test-mode secret or restricted key. Throws without echoing the key. */
export function requireTestKey(key) {
  if (typeof key !== 'string' || !/^(sk|rk)_test_/.test(key)) throw new Error('Set STRIPE_SECRET_KEY to a TEST-mode Stripe key (sk_test_ or rk_test_). Live keys are refused.')
}

export async function ensureBusinessTestPrices(stripe, { dryRun = false } = {}) {
  const actions = []
  let product = await stripe.products.retrieve(TEST_PRODUCT.id).catch(error => {
    if (error?.statusCode === 404 || error?.code === 'resource_missing') return null
    throw error
  })
  if (!product) {
    actions.push({ create: 'product', id: TEST_PRODUCT.id })
    if (!dryRun) product = await stripe.products.create({ id: TEST_PRODUCT.id, name: TEST_PRODUCT.name, metadata: { product: 'business', mode: 'test' } })
  }
  const ids = {}
  for (const { interval, unitAmountPerSeat } of BUSINESS_PRICES) {
    const lookupKey = testLookupKey(interval)
    const listed = await stripe.prices.list({ lookup_keys: [lookupKey], active: true, limit: 1 })
    const have = listed?.data?.[0]
    if (have && have.unit_amount === unitAmountPerSeat && have.recurring?.interval === interval) {
      ids[interval] = have.id
      continue
    }
    actions.push({ create: 'price', lookupKey, interval, unitAmount: unitAmountPerSeat })
    if (dryRun) { ids[interval] = null; continue }
    const made = await stripe.prices.create({
      product: TEST_PRODUCT.id, currency: 'usd', unit_amount: unitAmountPerSeat, tax_behavior: 'exclusive',
      recurring: { interval, interval_count: 1, usage_type: 'licensed' }, billing_scheme: 'per_unit',
      lookup_key: lookupKey, transfer_lookup_key: true, nickname: `Slatebox Business, ${interval === 'year' ? 'yearly' : 'monthly'} (test)`,
      metadata: { product: 'business', mode: 'test' },
    })
    ids[interval] = made.id
  }
  return { dryRun, actions, settings: { payments: { business: { monthly: ids.month ?? null, yearly: ids.year ?? null } } } }
}

export async function main(argv = process.argv.slice(2), env = process.env, { makeStripe, log = console.log } = {}) {
  const key = env.STRIPE_SECRET_KEY
  requireTestKey(key)
  const dryRun = argv.includes('--dry-run')
  const stripe = makeStripe ? await makeStripe(key) : await (async () => {
    const require = createRequire(new URL('../web/app/package.json', import.meta.url))
    const { default: Stripe } = await import(require.resolve('stripe'))
    return new Stripe(key, { maxNetworkRetries: 2 })
  })()
  const out = await ensureBusinessTestPrices(stripe, { dryRun })
  log(JSON.stringify({ mode: 'test', ...out }, null, 2))
  return out
}

if (isEntryPoint(import.meta.url)) {
  main().catch(error => {
    console.error(error?.message || String(error))
    process.exit(1)
  })
}
