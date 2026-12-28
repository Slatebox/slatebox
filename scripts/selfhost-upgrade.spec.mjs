// The one-click upgrade and the paid move with real Stripe test cards (owner, 2026-12-16): a local
// self-hosted build, already paired with Slatebox Cloud's TEST deployment (Admin › Slatebox Cloud
// Connect, or the sheet's own approval), where TEST sells Business with test-mode prices
// (settings.payments.business, scripts/stripe-business-test-prices.mjs) and has the signing key.
// Never production: these would be real payments there.
//   success  4242 4242 4242 4242: Upgrade this server → paid → "This server is upgraded", the
//            license checked on the server (selfhost.status upgrade.plan)
//   decline  4000 0000 0000 0002: Stripe's words in the sheet, no license; for the move, nothing moves
//   cancel   Cancel closes the payment: the one button is back, nothing charged, nothing moved
// Needs:
//   SLATEBOX_UPGRADE_ORIGIN  the self-hosted app (http://localhost:… or a test host)
//   SLATEBOX_UPGRADE_TOKEN   a Meteor login token of that server's administrator (a fresh session:
//                            set before the first page, never a browser profile's cookies)
//   SLATEBOX_UPGRADE_CLOUD   the Cloud it is paired with: https://test.slatebox.com (checked)
// Without them every test is skipped and says so.
// The self-hosted server itself must run with SLATEBOX_ACCEPT_TEST_LICENSES=1 in its environment: TEST signs
// with its own key (slatebox-test-2026-12), which installs trust only then (web/app/server/enterprise-license.mjs).
// Without it the paid upgrade ends in 'bad_license', which is exactly what a real install does with a TEST key.
//   cd scripts && SLATEBOX_UPGRADE_ORIGIN=… SLATEBOX_UPGRADE_TOKEN=… SLATEBOX_UPGRADE_CLOUD=https://test.slatebox.com npx playwright test -c playwright.config.mjs selfhost-upgrade.spec.mjs
// Run browser specs through the heavy lock (roscoe-k8s/scripts/heavy-lock.sh).
import { expect, test } from '@playwright/test'

const ORIGIN = (process.env.SLATEBOX_UPGRADE_ORIGIN || '').replace(/\/$/, '')
const TOKEN = process.env.SLATEBOX_UPGRADE_TOKEN || ''
const CLOUD = (process.env.SLATEBOX_UPGRADE_CLOUD || '').replace(/\/$/, '')
test.skip(!ORIGIN || !TOKEN || CLOUD !== 'https://test.slatebox.com', 'needs SLATEBOX_UPGRADE_ORIGIN, SLATEBOX_UPGRADE_TOKEN and SLATEBOX_UPGRADE_CLOUD=https://test.slatebox.com (Stripe test mode only)')
test.describe.configure({ mode: 'serial' })
test.setTimeout(240000)
test.use({ ...(process.env.SLATEBOX_CHROMIUM && { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } }) })

const sheet = (page) => page.getByTestId('selfhost-reasons-sheet')
const panel = (page) => page.getByTestId('move-to-cloud-panel')

async function admin(browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await context.addInitScript((token) => { window.localStorage.setItem('Meteor.loginToken', token) }, TOKEN)
  const page = await context.newPage()
  await page.goto(ORIGIN + '/')
  await expect.poll(() => page.evaluate(() => Boolean(window.Meteor?.userId())), { timeout: 60000 }).toBe(true)
  const status = await page.evaluate(() => window.Meteor.callAsync('selfhost.status'))
  expect(status.serverAdmin, 'an administrator of this server').toBe(true)
  expect(status.upgrade?.paired, 'paired with Slatebox Cloud TEST').toBe(true)
  return { context, page, status }
}

async function fillCard(scope, number) {
  const frame = scope.frameLocator('[data-pay-fields] iframe[title*="Secure payment input"]').first()
  const card = frame.locator('input[name="number"]')
  await card.waitFor({ timeout: 60000 })
  await card.fill(number)
  await frame.locator('input[name="expiry"]').fill('12 / 34')
  await frame.locator('input[name="cvc"]').fill('123')
  const country = frame.locator('select[name="country"]')
  if (await country.count()) await country.selectOption('US')
  const zip = frame.locator('input[name="postalCode"]')
  if (await zip.count()) await zip.fill('10001')
}
const payButton = (scope) => scope.getByRole('button', { name: /^Pay/ })

test('cancel: the one button comes back; nothing charged', async ({ browser }) => {
  const { context, page } = await admin(browser)
  await page.getByTestId('header-move-to-cloud').click()
  await sheet(page).getByTestId('upgrade-server').click()
  await expect(sheet(page).getByTestId('upgrade-checkout')).toBeVisible({ timeout: 60000 })
  await expect(sheet(page).getByTestId('upgrade-people')).toHaveAttribute('data-seats', /^\d+$/)
  await sheet(page).getByTestId('upgrade-cancel').click()
  await expect(sheet(page).getByTestId('upgrade-server')).toBeVisible()
  await context.close()
})

test('decline: Stripe\'s words, no license', async ({ browser }) => {
  const { context, page } = await admin(browser)
  await page.getByTestId('header-move-to-cloud').click()
  await sheet(page).getByTestId('upgrade-server').click()
  await fillCard(sheet(page), '4000000000000002')
  await payButton(sheet(page)).click()
  await expect(sheet(page).getByTestId('upgrade-checkout')).toContainText(/declined/i, { timeout: 60000 })
  const status = await page.evaluate(() => window.Meteor.callAsync('selfhost.status'))
  expect(status.upgrade.plan).toBeNull()
  await context.close()
})

test('the move: a declined card moves nothing', async ({ browser }) => {
  const { context, page } = await admin(browser)
  await page.getByTestId('header-move-to-cloud').click()
  await sheet(page).getByTestId('sheet-move').click()
  await fillCard(panel(page), '4000000000000002')
  await payButton(panel(page)).click()
  await expect(panel(page).getByTestId('upgrade-checkout')).toContainText(/nothing moved/i, { timeout: 60000 })
  await expect(panel(page).getByTestId('move-flow')).toHaveAttribute('data-state', 'idle')
  expect(await page.evaluate(() => window.Meteor.callAsync('selfhost.startMove', { teamId: window.Meteor.user().orgId }).then(() => 'started', (e) => e.error))).toBe('payment_required')
  await context.close()
})

test('success: paid with 4242, the server is upgraded and its license checks out', async ({ browser }) => {
  const { context, page } = await admin(browser)
  await page.getByTestId('header-move-to-cloud').click()
  await sheet(page).getByTestId('upgrade-server').click()
  await fillCard(sheet(page), '4242424242424242')
  await payButton(sheet(page)).click()
  await expect(sheet(page).getByTestId('here-upgraded')).toBeVisible({ timeout: 90000 })
  const status = await page.evaluate(() => window.Meteor.callAsync('selfhost.status'))
  expect(status.upgrade.plan).toMatchObject({ active: true })
  expect(status.upgrade.plan.seats).toBe(status.upgrade.seats)
  await context.close()
})
