// Live: Slatebox Pro paid at once from the site's link, in a real browser against a locally started
// app with Stripe in TEST mode (card 4242 4242 4242 4242). Never production, never live keys.
//
//   SLATEBOX_APP_URL=http://localhost:3300 \
//   SLATEBOX_MONGO_URL=mongodb://127.0.0.1:3301/meteor \
//   STRIPE_TEST_KEY=<the app's sk_test_/rk_test_ key> \
//   PLAYWRIGHT_DIR=<a checkout with @playwright/test, e.g. ../slateboxjs-v2> \
//   SHOTS_DIR=<where screenshots go> \
//   node --test --test-concurrency=1 scripts/pro-instant-pay.live.test.mjs
//
// Without SLATEBOX_APP_URL every test is skipped. With STRIPE_TEST_KEY the guest test also reads Stripe's
// own list of Checkout sessions to prove none was made for a guest who only opened the sheet.
//
// Covers: a new visitor → /pro?plan=yearly → the sheet preselected on the account step (account first,
// 2026-12-09: Continue with Google, a passkey or the email form; no payment fields and no Checkout session
// until they are signed in); a signed-in member → the sheet at once, no email field, test card → Pro on.
// (The guest paying with an email typed in the sheet, server/pro-claim.mjs, is no longer offered by the sheet;
// its server rules stay covered by scripts/pro-instant-pay.test.mjs.)
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { randomBytes } from 'node:crypto'
import { registeredUser as probeUser, closeAll } from './ddp-client.mjs'

const base = (process.env.SLATEBOX_APP_URL || '').replace(/\/$/, '')
const mongoUrl = process.env.SLATEBOX_MONGO_URL || 'mongodb://127.0.0.1:3301/meteor'
const stripeKey = process.env.STRIPE_TEST_KEY || ''
const shots = resolve(process.env.SHOTS_DIR || 'pro-instant-pay-shots')
const live = { skip: base ? false : 'set SLATEBOX_APP_URL to a locally started app' }
if (base && /slatebox\.com/.test(base)) throw new Error('pro-instant-pay.live: never run against a hosted app')
if (stripeKey && !/^(sk|rk)_test_/.test(stripeKey)) throw new Error('pro-instant-pay.live: STRIPE_TEST_KEY must be a test-mode key')

const playwrightDir = resolve(process.env.PLAYWRIGHT_DIR || '../slateboxjs-v2')
let chromium
let browser
const tag = () => randomBytes(4).toString('hex')
// a registered account with a deliverable-looking address (the probe helper's .invalid ones are refused by the sheet)
async function registeredUser(label) {
  const email = `${label}-${tag()}@example.com`
  const client = await probeUser(label, { email })
  client.email = email
  return client
}

// ---- Mongo, through mongosh (no driver dependency in the app) ----
function mongo(expression) {
  const out = execFileSync('mongosh', [mongoUrl, '--quiet', '--eval', `EJSON.stringify(${expression}, { relaxed: true })`], { encoding: 'utf8' })
  return JSON.parse(out.trim() || 'null')
}
const userById = id => mongo(`db.users.findOne({ _id: ${JSON.stringify(id)} }, { isAnonymous: 1, emails: 1, pro: 1, checkoutClaim: 1, 'services.password': 1 })`)

// ---- Stripe, test mode: read only ----
async function stripeGet(path, params = {}) {
  const url = new URL(`https://api.stripe.com/v1/${path}`)
  for (const [k, v] of Object.entries(params)) url.searchParams.append(k, v)
  const res = await fetch(url, { headers: { Authorization: `Bearer ${stripeKey}` } })
  return res.json()
}

// ---- the browser ----
const shot = (page, name) => page.screenshot({ path: join(shots, `${name}.png`), fullPage: false })
async function freshPage() {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 } })
  const page = await context.newPage()
  page.on('pageerror', err => console.log('[page error]', err.message)) // eslint-disable-line no-console
  return { context, page }
}
const meteorUserId = page => page.evaluate(() => localStorage.getItem('Meteor.userId'))

async function payWithTestCard(page) {
  const frame = page.frameLocator('[data-pay-fields] iframe[title*="Secure payment input"]').first()
  const card = frame.locator('input[name="number"]')
  await card.waitFor({ timeout: 30000 })
  await card.fill('4242424242424242')
  await frame.locator('input[name="expiry"]').fill('12 / 34')
  await frame.locator('input[name="cvc"]').fill('123')
  const country = frame.locator('select[name="country"]')
  if (await country.count()) await country.selectOption('US')
  const zip = frame.locator('input[name="postalCode"]')
  if (await zip.count()) await zip.fill('10001')
}
const payButton = page => page.locator('.pay-sheet button').filter({ hasText: /^Pay / })

before(async () => {
  if (!base) return
  mkdirSync(shots, { recursive: true })
  chromium = createRequire(join(playwrightDir, 'package.json'))('@playwright/test').chromium
  browser = await chromium.launch()
  // the local app sells Pro as Slatebox Cloud does (the admin switch, settings.free.proRequiredFrom 'now'); the meter
  // reads its settings again within 15 s
  const was = mongo(`db.systemSettings.findOne({ _id: 'metering' }, { 'free.proRequiredFrom': 1 })`)?.free?.proRequiredFrom
  if (was !== 'now') {
    mongo(`db.systemSettings.updateOne({ _id: 'metering' }, { $set: { 'free.proRequiredFrom': 'now' } }, { upsert: true }).modifiedCount`)
    await new Promise(r => setTimeout(r, 16000))
  }
})
after(async () => { await browser?.close(); closeAll() })

test('a new visitor: site link → the account step on the plan picked, and no Checkout session until they sign in', live, async () => {
  const { context, page } = await freshPage()
  const since = Math.floor(Date.now() / 1000) - 5
  await page.goto(`${base}/pro?plan=yearly`)
  const sheet = page.locator('.pay-sheet[data-pay-stage="account"]')
  await sheet.waitFor({ timeout: 60000 })
  assert.equal(await page.evaluate(() => location.pathname), '/', 'the sheet opens over My Slates')
  const userId = await meteorUserId(page)
  assert.ok(userId, 'a guest was made for the visitor')
  assert.equal(userById(userId).isAnonymous, true)
  await page.locator('[data-pay-pane="pro"]').waitFor()
  assert.match(await page.locator('[data-pay-pane="pro"]').innerText(), /\$50 a year/)
  // the account step where Pay would be: no payment fields, no Pay button, no email field
  await page.locator('[data-pay-account]').waitFor({ timeout: 30000 })
  assert.equal(await page.locator('[data-pay-fields]').count(), 0)
  assert.equal(await payButton(page).count(), 0)
  assert.equal(await page.locator('input[data-pay-email]').count(), 0)
  assert.equal(await page.locator('[data-pay-account-email]').count(), 1, 'the email form is always a way in')
  await shot(page, '01-guest-account-step-yearly')
  // the old site link leads a visitor to the same account step
  await page.goto(`${base}/profile?tab=credits`)
  await page.locator('.pay-sheet[data-pay-stage="account"]').waitFor({ timeout: 60000 })
  await page.waitForTimeout(3000)
  // nothing was asked of the processor for this guest
  if (stripeKey) {
    const listed = await stripeGet('checkout/sessions', { 'created[gte]': String(since), limit: '100' })
    assert.equal((listed.data || []).filter(cs => cs.client_reference_id === userId).length, 0, 'no Checkout session for a guest who only opened the sheet')
  }
  await context.close()
})

test('a signed-in member: the site link opens the sheet at once, with no email field', live, async () => {
  const member = await registeredUser('member')
  const { context, page } = await freshPage()
  await page.goto(`${base}/login`)
  await page.evaluate(([id, token]) => { localStorage.setItem('Meteor.userId', id); localStorage.setItem('Meteor.loginToken', token); localStorage.setItem('Meteor.loginTokenExpires', new Date(Date.now() + 864e5).toString()) }, [member.userId, member.token])
  await page.goto(`${base}/pro?plan=monthly`)
  await page.locator('.pay-sheet[data-pay-stage="ready"]').waitFor({ timeout: 60000 })
  assert.equal(await meteorUserId(page), member.userId, 'no guest was made for a member')
  assert.equal(await page.locator('input[data-pay-email]').count(), 0, 'the member pays with their own address')
  assert.match(await page.locator('[data-pay-pane="pro"]').innerText(), /\$5 a month/)
  await payWithTestCard(page)
  await page.waitForFunction(() => [...document.querySelectorAll('.pay-sheet button')].some(b => /^Pay \$/.test(b.textContent) && !b.disabled && !/\+ tax/.test(b.textContent)), null, { timeout: 30000 })
  await shot(page, '05-member-sheet-monthly')
  await payButton(page).click()
  await page.locator('[data-pay-welcome="ready"]').waitFor({ timeout: 60000 })
  assert.equal(await page.locator('[data-pay-claim]').count(), 0, 'no claim step for a member')
  await page.waitForTimeout(1300)
  await shot(page, '06-member-welcome')
  const u = userById(member.userId)
  assert.equal(u.pro.status, 'active')
  assert.equal(u.emails[0].address, member.email)
  // the old site link sends a member to their own Credits tab, a guest or visitor to the sheet
  await page.goto(`${base}/profile?tab=credits`)
  await page.waitForTimeout(1500)
  assert.equal(await page.evaluate(() => location.pathname), '/profile')
  await context.close()
})

