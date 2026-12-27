// Shared-link sign-up (2026-12-13), in a real browser against a deployed app: someone opening a slate shared with them
// meets the slate, not a dialog; the viewer card is on top and pressable; an edit-link joiner is in the live room at
// once and, after a change of theirs, gets "Keep what you made here" in the corner (and Not now is for good); at 390px
// nothing is stacked over it and it fits. Each test starts in a fresh context (no meteor_token).
//
//   cd scripts && SLATEBOX_ORIGIN=https://test.slatebox.com npx playwright test shared-link-signup.spec.mjs
//
// It makes one probe member (an @probe.invalid address, ?probe=1) with two slates (a view link and an edit link) and
// removes that account and its slates at the end. The viewer card is Slatebox Cloud's only: a local app needs
// public.edition "cloud" in its settings. SLATEBOX_CHROMIUM names a Chromium executable (else installed Chrome).
import { expect, test } from '@playwright/test'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const launch = process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : { channel: 'chrome' }
test.use({ ...launch })
test.describe.configure({ mode: 'serial' })
test.setTimeout(240000)

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
const call = (page, method, ...args) => page.evaluate(([m, a]) => window.Package.meteor.Meteor.callAsync(m, ...a), [method, args])
const slateReady = (page) => page.waitForFunction(() => window.slate && window.slate.nodes, null, { timeout: 90000 })
const dialogsUp = (page) => page.evaluate(() => [...document.querySelectorAll('.MuiDialog-root, [role="dialog"][aria-modal="true"]')]
  .filter((el) => el.getAttribute('aria-hidden') !== 'true' && el.getClientRects().length > 0).length)
// whether the element under the middle of a card is the card itself (nothing laid over it)
const onTop = (page, selector) => page.evaluate((sel) => {
  const card = document.querySelector(sel)
  if (!card) return 'missing'
  const box = card.getBoundingClientRect()
  const hit = document.elementFromPoint(box.left + box.width / 2, box.top + Math.min(24, box.height / 2))
  return card.contains(hit) ? 'card' : String(hit?.className || hit?.tagName || 'nothing').slice(0, 80)
}, selector)

let owner = null
let ownerState = null
const made = {}

test.beforeAll(async ({ browser }) => {
  const ctx = await browser.newContext()
  const page = await ctx.newPage()
  const email = `slsig-spec-${Math.random().toString(36).slice(2, 10)}@probe.invalid`
  await page.goto(ORIGIN + '/signup?probe=1', { waitUntil: 'domcontentloaded' })
  await page.fill('input[name=email]', email, { timeout: 60000 })
  await page.fill('input[name=password]', `Pw-${Math.random().toString(36).slice(2)}X9!`)
  await page.click('button[type=submit]:has-text("Create account")')
  // the member's own account, by its address: a visitor to this page is a guest with an id already
  await page.waitForFunction((address) => window.Package?.meteor?.Meteor?.user?.()?.emails?.[0]?.address === address, email, { timeout: 60000 })
  owner = await page.evaluate(() => window.Package.meteor.Meteor.userId())
  console.log('probe member:', owner)
  for (const [label, permission] of [['view', 'READ'], ['edit', 'EDIT']]) {
    await page.goto(ORIGIN + '/new?empty=1&probe=1', { waitUntil: 'domcontentloaded' })
    await page.waitForURL(/\/canvas\/[A-Za-z0-9_-]+/, { timeout: 90000 })
    await slateReady(page)
    await page.waitForTimeout(3000)
    await page.evaluate((text) => { ['one', 'two', 'three'].forEach((t, i) => window.slate.nodes.add({ xPos: 300 + 220 * i, yPos: 260, width: 160, height: 80, text: `${text} ${t}` })) }, `Spec ${label}`)
    await page.waitForTimeout(5000)
    const shareId = page.url().split('/canvas/')[1].split(/[/?#]/)[0]
    const slateId = await page.evaluate((s) => window.Meteor.connection._stores.slates._getCollection().findOne({ shareId: s })?._id, shareId)
    const link = await call(page, 'slateAccess.configureLink', { slateId, type: 'unlisted', permission })
    made[label] = { shareId, key: link.accessKey }
  }
  ownerState = await ctx.storageState()
  await ctx.close()
})

test.afterAll(async ({ browser }) => {
  if (!ownerState) return
  const ctx = await browser.newContext({ storageState: ownerState })
  const page = await ctx.newPage()
  await page.goto(ORIGIN + '/profile', { waitUntil: 'domcontentloaded' })
  await page.locator('button:has-text("Delete My Account")').click({ timeout: 60000 })
  await page.locator('text=Yes, remove my account and delete all my slates.').click({ timeout: 20000 })
  await page.waitForTimeout(8000)
  console.log('probe member removed:', owner, (await page.evaluate(() => window.Meteor.userId())) === null)
  await ctx.close()
})

test('a view link on a desktop: no dialog, a status line, the room at once; the viewer card on top and pressable', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  await page.goto(`${ORIGIN}/canvas/${made.view.key}?probe=1`, { waitUntil: 'domcontentloaded' })
  expect(await page.evaluate(() => localStorage.getItem('meteor_token'))).toBeNull()
  await slateReady(page)
  await page.waitForTimeout(4000)
  expect(await dialogsUp(page)).toBe(0)
  await expect(page.locator('[data-shared-arrival]')).toContainText('You can view this slate')
  // the card shows by itself after 20 s and is the thing under the pointer, armed
  await expect(page.locator('[data-viewer-copy-card][data-viewer-copy-armed]')).toBeVisible({ timeout: 40000 })
  expect(await onTop(page, '[data-viewer-copy-card]')).toBe('card')
  // the header offers a slate of their own beside Sign in
  await expect(page.locator('a[data-try-free]')).toHaveAttribute('href', '/new?ref=shared-join&from=header')
  await ctx.close()
})

test('a view link at 390: no dialog and no status line (the banner says it); the viewer card fits and is on top', async ({ browser }) => {
  const ctx = await browser.newContext(PHONE)
  const page = await ctx.newPage()
  await page.goto(`${ORIGIN}/canvas/${made.view.key}?probe=1`, { waitUntil: 'domcontentloaded' })
  expect(await page.evaluate(() => localStorage.getItem('meteor_token'))).toBeNull()
  await slateReady(page)
  await page.waitForTimeout(4000)
  expect(await dialogsUp(page)).toBe(0)
  expect(await page.locator('[data-shared-arrival]').count()).toBe(0)
  const card = page.locator('[data-viewer-copy-card][data-viewer-copy-armed]')
  await expect(card).toBeVisible({ timeout: 40000 })
  const box = await card.boundingBox()
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(390)
  expect(await onTop(page, '[data-viewer-copy-card]')).toBe('card')
  await ctx.close()
})

test('an edit link with the owner there: both in the room with no input; after a change, Keep what you made here; Not now is for good', async ({ browser }) => {
  const own = await browser.newContext({ storageState: ownerState, viewport: { width: 1440, height: 900 } })
  const ownerPage = await own.newPage()
  await ownerPage.goto(`${ORIGIN}/canvas/${made.edit.shareId}`, { waitUntil: 'domcontentloaded' })
  await slateReady(ownerPage)
  await ownerPage.waitForTimeout(3000)

  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  await page.goto(`${ORIGIN}/canvas/${made.edit.key}?probe=1`, { waitUntil: 'domcontentloaded' })
  expect(await page.evaluate(() => localStorage.getItem('meteor_token'))).toBeNull()
  await slateReady(page)
  // no dialog to press: the owner is listed beside them within 5 s of the slate drawing, with no input at all
  expect(await dialogsUp(page)).toBe(0)
  await expect(page.locator('.sb-board-peers')).toBeVisible({ timeout: 5000 })
  // nothing asked on arrival
  await page.waitForTimeout(3000)
  expect(await page.locator('[data-joiner-keep-card]').count()).toBe(0)
  // a change of theirs: the card comes promptly, on top, with Keep this slate
  await page.evaluate(() => { window.slate.nodes.add({ xPos: 420, yPos: 520, width: 160, height: 80, text: 'Joiner idea' }) })
  const card = page.locator('[data-joiner-keep-card="edit"][data-joiner-keep-armed]')
  await expect(card).toBeVisible({ timeout: 15000 })
  await expect(card.locator('[data-joiner-keep-keep]')).toHaveText('Keep this slate')
  expect(await onTop(page, '[data-joiner-keep-card]')).toBe('card')
  // Not now: gone, and not again on this slate after a reload and another change
  await card.locator('[data-joiner-keep-dismiss]').click()
  await expect(page.locator('[data-joiner-keep-card]')).toHaveCount(0)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await slateReady(page)
  await page.waitForTimeout(3000)
  await page.evaluate(() => { window.slate.nodes.add({ xPos: 620, yPos: 520, width: 160, height: 80, text: 'Joiner idea two' }) })
  await page.waitForTimeout(10000)
  expect(await page.locator('[data-joiner-keep-card]').count()).toBe(0)
  await ctx.close()
  await own.close()
})

test('an edit link at 390: no dialog; after Edit and a change, the keep card fits the phone with 44px buttons', async ({ browser }) => {
  const ctx = await browser.newContext(PHONE)
  const page = await ctx.newPage()
  await page.goto(`${ORIGIN}/canvas/${made.edit.key}?probe=1`, { waitUntil: 'domcontentloaded' })
  expect(await page.evaluate(() => localStorage.getItem('meteor_token'))).toBeNull()
  await slateReady(page)
  await page.waitForTimeout(4000)
  expect(await dialogsUp(page)).toBe(0)
  await page.getByRole('button', { name: /^Edit/ }).first().tap()
  await page.waitForTimeout(1500)
  await page.evaluate(() => { window.slate.nodes.add({ xPos: 120, yPos: 420, width: 140, height: 70, text: 'Phone idea' }) })
  const card = page.locator('[data-joiner-keep-card="edit"][data-joiner-keep-armed]')
  await expect(card).toBeVisible({ timeout: 15000 })
  const box = await card.boundingBox()
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(390)
  for (const button of await card.locator('a.MuiButton-root, button.MuiButton-root').all()) expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(44)
  expect(await onTop(page, '[data-joiner-keep-card]')).toBe('card')
  await ctx.close()
})
