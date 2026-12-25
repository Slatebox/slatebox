// Ask Slatebox for somebody who opened an edit link and is not signed in (2026-12-25), in a real browser against a running app:
// the panel's code comes after the slate, or at once when it is asked for. Pressed as soon as its button is there it opens, with
// Sign in; when its code cannot be fetched the page says so, and Try again brings it once the line is back.
//
//   SLATEBOX_ORIGIN=https://test.slatebox.com npx playwright test -c scripts/playwright.config.mjs ask-signed-out.spec.mjs
//
// The line is only there with the design studio on (settings.design.on): without it each test says that it was left out.
// It makes one probe member (an @probe.invalid address, ?probe=1) with one slate and an edit link, and removes both at the end.
// SLATEBOX_CHROMIUM names a Chromium executable (else installed Chrome); SLATEBOX_SHOTS a folder for pictures.
import { expect, test } from '@playwright/test'
import { join } from 'node:path'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const SHOTS = process.env.SLATEBOX_SHOTS || ''
test.use(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : { channel: 'chrome' })
test.describe.configure({ mode: 'serial' })
test.setTimeout(240000)

const SIZES = {
  1440: { viewport: { width: 1440, height: 900 } },
  390: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
}
const button = '[data-conversation-toggle]', panel = '[data-ask-after-sign-in]'
let ownerState = null, ownerEmail = null, key = null

test.beforeAll(async ({ browser }) => {
  test.setTimeout(240000)
  const ctx = await browser.newContext(), page = await ctx.newPage()
  await page.goto(`${ORIGIN}/signup?probe=1`, { waitUntil: 'domcontentloaded' })
  const email = `asksig-spec-${Math.random().toString(36).slice(2, 10)}@probe.invalid`
  await page.fill('input[name=email]', email, { timeout: 60000 })
  await page.fill('input[name=password]', `Pw-${Math.random().toString(36).slice(2)}X9!`)
  await page.click('button[type=submit]:has-text("Create account")')
  // (the account itself: a guest has a userId too, and no account to remove at the end)
  await page.waitForFunction((address) => window.Package?.meteor?.Meteor?.user?.()?.emails?.some((one) => one.address === address), email, { timeout: 60000 })
  ownerState = await ctx.storageState()
  ownerEmail = email
  await page.goto(`${ORIGIN}/new?empty=1&probe=1`, { waitUntil: 'domcontentloaded' })
  await page.waitForURL(/\/canvas\/[A-Za-z0-9_-]+/, { timeout: 90000 })
  await page.waitForFunction(() => window.slate?.nodes, null, { timeout: 90000 })
  await page.waitForTimeout(3000)
  await page.evaluate(() => { window.slate.nodes.add({ xPos: 300, yPos: 260, width: 160, height: 80, text: 'Spec note' }) })
  await page.waitForTimeout(5000)
  const shareId = page.url().split('/canvas/')[1].split(/[/?#]/)[0]
  key = await page.evaluate(async (id) => {
    const { Meteor } = window.Package.meteor
    const slateId = window.Meteor.connection._stores.slates._getCollection().findOne({ shareId: id })?._id
    return (await Meteor.callAsync('slateAccess.configureLink', { slateId, type: 'unlisted', permission: 'EDIT' })).accessKey
  }, shareId)
  await ctx.close()
})

test.afterAll(async ({ browser }) => {
  test.setTimeout(150000)
  if (!ownerState) return
  const ctx = await browser.newContext({ storageState: ownerState }), page = await ctx.newPage()
  await page.goto(`${ORIGIN}/profile`, { waitUntil: 'domcontentloaded' })
  await page.locator('button:has-text("Delete My Account")').click({ timeout: 60000 })
  await page.locator('text=Yes, remove my account and delete all my slates.').click({ timeout: 20000 })
  await page.waitForFunction((address) => !window.Meteor.user()?.emails?.some((one) => one.address === address), ownerEmail, { timeout: 30000 })
  await ctx.close()
})

/** The slate by its edit link, in a browser that has never signed in. blocked.on: the panel's own code is not reachable. */
async function arrive(browser, size) {
  const ctx = await browser.newContext(SIZES[size]), page = await ctx.newPage(), blocked = { on: false, asked: 0 }, errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/dynamic-import/fetch**', (route) => {
    if (!(route.request().postData() ?? '').includes('AskAfterSignIn')) return route.continue()
    blocked.asked += 1
    return blocked.on ? route.abort('connectionfailed') : route.continue()
  })
  await page.goto(`${ORIGIN}/canvas/${key}?probe=1`, { waitUntil: 'commit' })
  return { ctx, page, blocked, errors }
}
async function studioOn(page) {
  await page.waitForFunction(() => window.Package?.meteor?.Meteor?.settings?.public, null, { timeout: 60000 })
  test.skip(!(await page.evaluate(() => window.Package.meteor.Meteor.settings.public.design?.on === true)), 'the design studio is off on this server, so nobody signed out is shown Ask Slatebox')
  expect(await page.evaluate(() => window.Package.meteor.Meteor.userId())).toBeNull()
}
const seen = async (page, size) => {
  const box = await page.locator(panel).boundingBox(), { width, height } = SIZES[size].viewport
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(width)
  expect(box.y).toBeLessThan(height)
  await expect(page.locator(`${panel} [data-sign-in-to-ask]`)).toBeInViewport()
}

for (const size of [1440, 390]) {
  test(`${size}: pressed as soon as it is there, Ask Slatebox opens with Sign in; Close closes it`, async ({ browser }) => {
    const { ctx, page, blocked, errors } = await arrive(browser, size)
    await studioOn(page)
    await page.locator(button).first().click({ timeout: 60000 })
    const at = Date.now()
    await expect(page.locator(panel)).toBeVisible({ timeout: 15000 })
    console.log(`${size}: panel after ${Date.now() - at} ms, its code asked for ${blocked.asked} times`)
    await seen(page, size)
    if (SHOTS) await page.screenshot({ path: join(SHOTS, `ask-signed-out-${size}.png`) })
    await page.getByRole('button', { name: /^close/i }).filter({ visible: true }).first().click()
    await expect(page.locator(panel)).toBeHidden()
    // and it opens again
    await page.locator(button).first().click()
    await expect(page.locator(panel)).toBeVisible()
    expect(errors).toEqual([])
    await ctx.close()
  })

  test(`${size}: when its code cannot be fetched the page says so, and Try again brings it`, async ({ browser }) => {
    const { ctx, page, blocked } = await arrive(browser, size)
    blocked.on = true
    await studioOn(page)
    await page.locator(button).first().click({ timeout: 60000 })
    await expect(page.getByText(/Ask Slatebox did not load/)).toBeVisible({ timeout: 30000 })
    await expect(page.locator(panel)).toHaveCount(0)
    expect(await page.evaluate(() => window.slate.getAllNodes?.().length ?? window.slate.nodes.allNodes.length)).toBeGreaterThan(0)
    if (SHOTS) await page.screenshot({ path: join(SHOTS, `ask-signed-out-${size}-stopped.png`) })
    blocked.on = false
    await page.getByRole('button', { name: 'Try again' }).click()
    await expect(page.locator(panel)).toBeVisible({ timeout: 15000 })
    await seen(page, size)
    await ctx.close()
  })
}
