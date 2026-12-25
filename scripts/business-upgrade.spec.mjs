// Pro → Business, end to end on a deployed app with Stripe in TEST mode (owner ask 2026-12-02: "is pro->business easy
// enough with an upgrade path?"). Disposable members only, deleted at the end (organizations.delete ends Business and
// Pro and removes the account; users.delete for a member without a team). Test cards: 4242… pays, 4000 0000 0000 0002
// is declined. Never production: Business would be a real payment there.
//   A  Pro with no team: Profile › Move to Business → name the team in the sheet → "End my Pro" on, with the unused
//      time Stripe previews → pay → Business on (team page Active), Pro ended, the credit on the team's account, SSO
//      settings unlocked; then Stop renewing → Ending → Keep Business.
//   B  The same with "End my Pro" unticked: Pro keeps running, the team pays one seat, the team page says why.
//   C  A declined card leaves Pro and the team as they were; a visitor's /team?pay=business shows the price and asks them to sign in; nothing to pay.
// Needs test.slatebox.com to sell Business: settings.payments.business.monthly / .yearly naming test-mode prices
// (scripts/stripe-business-test-prices.mjs makes them); without that every test is skipped and says so.
// The traffic is marked: ?probe=1 on the first page and the browser's own user agent plus " slatebox-probe/1".
//   cd scripts && SLATEBOX_ORIGIN=https://test.slatebox.com npx playwright test -c playwright.config.mjs business-upgrade.spec.mjs
// Run it from roscoe (the Mac's Playwright hangs); SLATEBOX_CHROMIUM names a Chromium if the bundled one is not installed.
import { randomBytes } from 'node:crypto'
import { chromium, expect, test } from '@playwright/test'
import { deleteTeamOn } from './spec-cleanup.mjs'

const ORIGIN = (process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911').replace(/\/$/, '')
const host = new URL(ORIGIN).hostname
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(host), 'Real payments elsewhere: a local app or test.slatebox.com only.')
test.describe.configure({ mode: 'serial' })
test.setTimeout(240000)

const launch = process.env.SLATEBOX_CHROMIUM ? { executablePath: process.env.SLATEBOX_CHROMIUM } : {}
let userAgent = null
let onSale = null

test.beforeAll(async () => {
  // the browser's own user agent, marked (a spoofed one breaks the service worker's lazy pages)
  const browser = await chromium.launch(launch)
  try {
    const page = await browser.newPage()
    userAgent = (await page.evaluate(() => navigator.userAgent)).replace('HeadlessChrome', 'Chrome') + ' slatebox-probe/1'
    await page.close()
    // whether this server sells Business: instance.describe's capabilities, read as a signed-in member (deleted at once)
    const probe = await freshMember(browser, 'probe')
    const described = await call(probe.page, 'instance.describe', {})
    onSale = described?.capabilities?.businessCheckout ?? null
    await cleanup(probe)
  } finally {
    await browser.close()
  }
})

const tag = () => randomBytes(4).toString('hex')
const call = (page, method, args) => page.evaluate(async ([m, a]) => {
  try { return await window.Meteor.callAsync(m, ...(a === undefined ? [] : [a])) } catch (e) { return { thrown: true, error: e.error, reason: e.reason || e.message } }
}, [method, args])
const sheet = page => page.locator('.pay-sheet')
const ready = page => page.locator('.pay-sheet[data-pay-stage="ready"]')
const payButton = page => page.locator('.pay-sheet button').filter({ hasText: /^Pay / })

async function freshMember(browser, label) {
  const context = await browser.newContext({ userAgent, viewport: { width: 1280, height: 900 } })
  const page = await context.newPage()
  page.errors = []
  page.on('pageerror', err => page.errors.push(err.message))
  await page.goto(`${ORIGIN}/login?probe=1`)
  await page.waitForFunction(() => Boolean(window.Meteor && window.Accounts), null, { timeout: 90000 })
  // a fresh session: never a login resumed from another test (the session-reuse hazard)
  await page.evaluate(() => { for (const key of Object.keys(localStorage)) if (/meteor/i.test(key)) localStorage.removeItem(key) })
  const email = `pro2biz-${label}-${tag()}@example.com`
  const password = randomBytes(18).toString('base64url')
  await page.evaluate(({ email: e, password: p }) => new Promise((resolve, reject) => window.Accounts.createUser({ email: e, password: p, profile: { firstName: 'Probe', lastName: 'Pro2Biz' } }, err => (err ? reject(err) : resolve()))), { email, password })
  await page.waitForFunction(() => Boolean(window.Meteor.userId()), null, { timeout: 30000 })
  return { context, page, email }
}

// Removes everything the member made: the team (ends Business; the account stays), then the account (ends Pro).
async function cleanup(member) {
  if (!member) return
  const { page } = member
  const user = await page.evaluate(() => window.Meteor.user()).catch(() => null)
  if (user?.orgId && user.isOrgOwner) await deleteTeamOn(page)
  await call(page, 'users.delete', {})
  await member.context.close().catch(() => {})
}

async function fillCard(page, number = '4242424242424242') {
  const frame = page.frameLocator('[data-pay-fields] iframe[title*="Secure payment input"]').first()
  const card = frame.locator('input[name="number"]')
  await card.waitFor({ timeout: 60000 })
  await card.fill(number)
  await frame.locator('input[name="expiry"]').fill('12 / 34')
  await frame.locator('input[name="cvc"]').fill('123')
  const country = frame.locator('select[name="country"]')
  if (await country.count()) await country.selectOption('US')
  const zip = frame.locator('input[name="postalCode"]')
  if (await zip.count()) await zip.fill('10001')
  // the total with Stripe Tax's answer, not "+ tax"
  await page.waitForFunction(() => [...document.querySelectorAll('.pay-sheet button')].some(b => /^Pay \$/.test(b.textContent) && !b.disabled && !/\+ tax/.test(b.textContent)), null, { timeout: 60000 })
}

async function payAndWelcome(page) {
  await payButton(page).click()
  await page.locator('[data-pay-welcome="ready"]').waitFor({ timeout: 90000 })
  await page.locator('[data-pay-welcome-go]').click()
  await expect(sheet(page)).toHaveCount(0, { timeout: 15000 })
}

async function buyPro(page) {
  await page.goto(`${ORIGIN}/?pay=pro&plan=monthly`)
  await ready(page).waitFor({ timeout: 90000 })
  await fillCard(page)
  await payAndWelcome(page)
  await expect.poll(async () => (await call(page, 'meter.summary'))?.proState?.active, { timeout: 60000 }).toBe(true)
}

// From Profile › Credits: the one way into Business, the team named in the sheet.
async function moveToBusiness(page, teamName) {
  await page.goto(`${ORIGIN}/profile?tab=credits`)
  const move = page.locator('[data-move-business]').first()
  await move.waitFor({ timeout: 60000 })
  await expect(move).toHaveText('Move to Business for a team')
  await move.click()
  await page.locator('[data-business-team-step]').waitFor({ timeout: 60000 })
  await page.locator('[data-business-team-name]').fill(teamName)
  await page.locator('[data-business-team-make]').click()
  await page.locator('.pay-sheet[data-pay-stage="ready"] [data-pay-pane="business"], .pay-sheet[data-pay-stage="ready"]').first().waitFor({ timeout: 90000 })
  await page.locator('[data-business-end-pro]').waitFor({ timeout: 60000 })
}

const offerOf = page => call(page, 'business.offer')

test('A: Pro with no team → name the team → End my Pro → pay → Business on, Pro ended, credit on the team, SSO open', async () => {
  test.skip(onSale !== true, `test.slatebox.com does not sell Business (capabilities.businessCheckout ${onSale}): set payments.business to test-mode prices first.`)
  const browser = await chromium.launch(launch)
  let member = null
  try {
    member = await freshMember(browser, 'a')
    const { page } = member
    await buyPro(page)
    const proBefore = (await call(page, 'meter.summary')).proState
    await moveToBusiness(page, `Probe team ${tag()}`)
    // the choice: on by default, with the unused time from Stripe's preview and one person to pay for today
    await expect(page.locator('[data-business-end-pro]')).toHaveAttribute('data-business-end-pro', 'on')
    const credit = Number(await page.locator('[data-business-pro-credit]').getAttribute('data-business-pro-credit'))
    expect(credit).toBeGreaterThan(0)
    await expect(page.locator('[data-business-pro-credit]')).toContainText("Today's payment is for 1 person.")
    await expect(page.locator('.pay-sheet')).not.toContainText(/\bAI\b/)
    // before: SSO waits for Business
    const offerBefore = await offerOf(page)
    expect(offerBefore.manager).toBe(true)
    expect(offerBefore.pro?.active).toBe(true)
    expect(offerBefore.membersWithYou).toBe(1)
    await fillCard(page)
    await payAndWelcome(page)
    // after: Business on for the team, the buyer's Pro ended, the credit on the team's own account
    await expect.poll(async () => (await offerOf(page))?.summary?.active, { timeout: 90000 }).toBe(true)
    await expect.poll(async () => (await call(page, 'meter.summary'))?.proState?.active ?? false, { timeout: 90000 }).toBe(false)
    const after = await offerOf(page)
    expect(after.summary.source).toBe('stripe')
    expect(after.summary.members).toBe(1)
    expect(after.pro).toBeNull()
    // Stripe's own figure at the moment Pro ended: at most what the sheet previewed, at most a month of Pro before tax
    expect(after.credit?.cents ?? 0).toBeGreaterThan(0)
    expect(after.credit.cents).toBeLessThanOrEqual(credit)
    expect(proBefore?.interval).toBe('month')
    await page.goto(`${ORIGIN}/team/settings?section=billing`)
    await expect(page.locator('[data-business-panel="stripe"] [data-business-status="on"]')).toBeVisible({ timeout: 60000 })
    await expect(page.locator('[data-business-panel="stripe"]')).toContainText('Credit on the next payment')
    await page.goto(`${ORIGIN}/team/settings?section=security`)
    await page.waitForTimeout(4000)
    await expect(page.locator('[data-business-gate="sso"]')).toHaveCount(0)
    // stop and keep: the team keeps it to the period end
    await page.goto(`${ORIGIN}/team/settings?section=billing`)
    await page.locator('[data-business-panel="stripe"] button', { hasText: 'Stop renewing' }).click()
    await expect(page.locator('[data-business-status="warn"]')).toBeVisible({ timeout: 60000 })
    await page.locator('[data-business-panel="stripe"] button', { hasText: 'Keep Business' }).click()
    await expect(page.locator('[data-business-status="on"]')).toBeVisible({ timeout: 60000 })
    expect(page.errors).toEqual([])
  } finally {
    await cleanup(member)
    await browser.close()
  }
})

test('B: "End my Pro" unticked: Pro keeps running, the team pays its one-seat minimum, the sheet and team page say both are paid', async () => {
  test.skip(onSale !== true, `test.slatebox.com does not sell Business (capabilities.businessCheckout ${onSale}).`)
  const browser = await chromium.launch(launch)
  let member = null
  try {
    member = await freshMember(browser, 'b')
    const { page } = member
    await buyPro(page)
    await moveToBusiness(page, `Probe team ${tag()}`)
    await page.locator('[data-business-end-pro-box]').uncheck()
    await expect(page.locator('[data-business-end-pro]')).toHaveAttribute('data-business-end-pro', 'off')
    // the only member: Business's one-member minimum is paid either way, so the sheet says Pro and Business are both paid
    await expect(page.locator('[data-business-pro-credit]')).toContainText('you pay for both')
    await ready(page).waitFor({ timeout: 60000 })
    await fillCard(page)
    await payAndWelcome(page)
    await expect.poll(async () => (await offerOf(page))?.summary?.active, { timeout: 90000 }).toBe(true)
    const after = await offerOf(page)
    expect(after.summary.members).toBe(1)
    expect(after.pro?.active).toBe(true)
    expect((await call(page, 'meter.summary'))?.proState?.active).toBe(true)
    await page.goto(`${ORIGIN}/team/settings?section=billing`)
    await expect(page.locator('[data-business-own-pro]')).toContainText('while you are the only member, you pay for both', { timeout: 60000 })
    expect(page.errors).toEqual([])
  } finally {
    await cleanup(member)
    await browser.close()
  }
})

test('C: a declined card leaves Pro and the team as they were; a visitor\'s link shows the price, and nothing to pay', async () => {
  test.skip(onSale !== true, `test.slatebox.com does not sell Business (capabilities.businessCheckout ${onSale}).`)
  const browser = await chromium.launch(launch)
  let member = null
  let guest = null
  try {
    member = await freshMember(browser, 'c')
    const { page } = member
    await buyPro(page)
    await moveToBusiness(page, `Probe team ${tag()}`)
    await fillCard(page, '4000000000000002')
    await payButton(page).click()
    await expect(page.locator('.pay-sheet')).toContainText(/declined/i, { timeout: 60000 })
    expect((await offerOf(page))?.summary?.active ?? false).toBe(false)
    expect((await call(page, 'meter.summary'))?.proState?.active).toBe(true)
    // closing mid-way changes nothing either
    await page.keyboard.press('Escape')
    await page.waitForTimeout(3000)
    expect((await call(page, 'meter.summary'))?.proState?.active).toBe(true)
    // a visitor: the price first, then sign in; no payment session, nothing to pay
    const context = await browser.newContext({ userAgent })
    guest = await context.newPage()
    await guest.goto(`${ORIGIN}/new?probe=1`)
    // (a visitor has no guest account until they do something, so there may be nobody signed in at all)
    await guest.goto(`${ORIGIN}/team?pay=business`)
    await expect(guest.locator('.pay-sheet')).toContainText(/\$[\d.]+ .*per member/i, { timeout: 60000 })
    await expect(guest.locator('.pay-sheet')).toContainText('First, sign in')
    await expect(payButton(guest)).toHaveCount(0)
    expect(new URL(guest.url()).pathname).toBe('/team')
    const refused = await call(guest, 'business.checkout', { interval: 'month', ui: 'elements', endPro: true })
    expect(refused.thrown).toBe(true)
    expect(refused.error).toBe('sign-in')
  } finally {
    await cleanup(member)
    if (guest) { if (await guest.evaluate(() => Boolean(window.Meteor?.userId())).catch(() => false)) await call(guest, 'users.delete', {}); await guest.context().close().catch(() => {}) }
    await browser.close()
  }
})
