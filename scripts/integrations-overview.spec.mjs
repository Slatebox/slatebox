// The Integrations page organized (owner, 2026-12-02, on /integrations: "could these be tabs? or
// something? hard to have a higher order view here"), in a real browser on a deployed app, at 1440
// and at 390 (a phone). One disposable account (marked as a probe, deleted at the end):
//   - a fresh member lands on Browse all (nothing connected yet); the overview strip and the tabs show
//     on every tab, and each tab changes the address (?tab=);
//   - "/" opens Browse all with its search focused, and searching "linear" finds Linear's tile;
//   - ?open=<tile> opens that tile's side sheet (a drawer from the right; a bottom sheet on a phone)
//     and Back closes it; a tile click opens it too;
//   - ?connect=zoom opens the Connect an integration walkthrough with the Agents tab behind it;
//   - a connected agent (Wolfram: no sign-in) is a tile on Connected and Agents (and no longer under
//     More to connect), #integration-<id> opens its sheet with every control, and Disconnect there
//     closes the sheet, says so, and puts it back under what is left to connect;
//   - Recipes paused (the person's own switch) is an amber chip whose click resumes them;
//   - the page never says "Business", "Slatebox Pro", "plans" or "license".
//
//   cd scripts && SLATEBOX_ORIGIN=https://test.slatebox.com SLATEBOX_SHOTS=<dir> npx playwright test -c playwright.config.mjs integrations-overview.spec.mjs
// SLATEBOX_CHROMIUM names a Chromium executable (else Playwright's own). SLATEBOX_SHOTS=<dir> saves pictures.
import { randomBytes } from 'node:crypto'
import { chromium, expect, test } from '@playwright/test'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const SHOTS = process.env.SLATEBOX_SHOTS
const host = new URL(ORIGIN).hostname
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(host), 'Makes and deletes an account: a local app or test.slatebox.com only.')
test.describe.configure({ mode: 'serial' })
test.setTimeout(300000)

const launch = process.env.SLATEBOX_CHROMIUM ? { executablePath: process.env.SLATEBOX_CHROMIUM } : {}
const NO_PLAN_WORDS = /Slatebox Pro|Business|licen[cs]e|plans/i
let browser = null
let userAgent = null
let member = null
let connectedId = null

const call = (page, method, args) => page.evaluate(async ([m, a]) => {
  try { return await window.Meteor.callAsync(m, ...(a === undefined ? [] : [a])) } catch (e) { return { thrown: true, error: e.error, reason: e.reason || e.message } }
}, [method, args])
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false }) }
const search = (page) => new URL(page.url()).search

test.beforeAll(async () => {
  browser = await chromium.launch(launch)
  // the browser's own user agent, marked (a spoofed one breaks the service worker's lazy pages)
  const page = await browser.newPage()
  userAgent = (await page.evaluate(() => navigator.userAgent)).replace('HeadlessChrome', 'Chrome') + ' slatebox-probe/1'
  await page.close()
  const context = await browser.newContext({ userAgent, viewport: { width: 1440, height: 900 } })
  const signIn = await context.newPage()
  await signIn.goto(`${ORIGIN}/login?probe=1`)
  await signIn.waitForFunction(() => Boolean(window.Meteor && window.Accounts), null, { timeout: 90000 })
  // a fresh session: never a login resumed from another test (the session-reuse hazard)
  await signIn.evaluate(() => { for (const key of Object.keys(localStorage)) if (/meteor/i.test(key)) localStorage.removeItem(key) })
  const email = `integrations-ia-${randomBytes(4).toString('hex')}@example.com`
  const password = randomBytes(18).toString('base64url')
  await signIn.evaluate(({ e, p }) => new Promise((resolve, reject) => window.Accounts.createUser({ email: e, password: p, profile: { firstName: 'Probe', lastName: 'Integrations' } }, (err) => (err ? reject(err) : resolve()))), { e: email, p: password })
  await signIn.waitForFunction(() => Boolean(window.Meteor.userId()), null, { timeout: 30000 })
  const storage = await context.storageState()
  await signIn.close()
  member = { context, storage, errors: [] }
})

test.afterAll(async () => {
  if (!member) return
  const page = await member.context.newPage()
  await page.goto(`${ORIGIN}/integrations`)
  await page.waitForFunction(() => Boolean(window.Meteor?.userId()), null, { timeout: 60000 }).catch(() => {})
  if (connectedId) await call(page, 'integrations.disconnect', { integrationId: connectedId })
  await call(page, 'recipes.pauseMine', { paused: false })
  const gone = await call(page, 'users.delete', {})
  console.log(`cleanup: account ${gone?.thrown ? `not deleted: ${gone.reason}` : 'deleted'}`)
  await member.context.close().catch(() => {})
  await browser?.close()
})

async function open(viewport) {
  const context = viewport.width === 1440 ? member.context : await browser.newContext({ userAgent, viewport, storageState: member.storage, isMobile: true, hasTouch: true })
  const page = await context.newPage()
  page.on('pageerror', (e) => member.errors.push(e.message))
  return { page, context }
}

async function ready(page, path = '/integrations') {
  await page.goto(ORIGIN + path)
  await expect(page.locator('[data-integrations-page]')).toBeVisible({ timeout: 60000 })
  await expect(page.locator('[data-integrations-overview]')).toBeVisible()
  await expect(page.locator('[data-integrations-loading]')).toHaveCount(0, { timeout: 60000 })
}

async function noPlanWords(page) {
  await expect(page.locator('[data-integrations-page]')).not.toContainText(NO_PLAN_WORDS)
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  const at = viewport.width
  test(`at ${at}: the strip and tabs on every tab, each tab its address; "/" searches Browse all; a sheet opens by address and Back closes it`, async () => {
    const { page, context } = await open(viewport)
    await ready(page)
    expect(search(page)).toBe('')
    // nothing connected yet: Browse all, every integration's name on the page as opened
    await expect(page.locator('[data-integrations-tab="browse"]')).toHaveAttribute('aria-selected', 'true')
    await expect(page.locator('[data-integrations-panel="browse"]')).toBeVisible()
    await expect(page.locator('[data-integrations-connect]')).toBeVisible()
    await shot(page, `${at}-01-connected`)
    await noPlanWords(page)
    const tabs = await page.locator('[data-integrations-tab]').evaluateAll((els) => els.map((el) => el.getAttribute('data-integrations-tab')))
    expect(tabs[0]).toBe('connected')
    expect(tabs).toContain('agents')
    expect(tabs.at(-1)).toBe('browse')
    for (const tab of tabs) {
      await page.locator(`[data-integrations-tab="${tab}"]`).click()
      await expect(page.locator(`[data-integrations-panel="${tab}"]`)).toBeVisible()
      expect(new URLSearchParams(search(page)).get('tab')).toBe(tab)
      await expect(page.locator('[data-integrations-overview]')).toBeVisible()
      await expect(page.locator('[data-integrations-connect]')).toBeVisible()
      await noPlanWords(page)
      await shot(page, `${at}-02-tab-${tab}`)
    }
    // "/" on Connected: its own search box (over "More to connect") is focused, and the tab stays
    await page.locator('[data-integrations-tab="connected"]').click()
    await expect(page.locator('[data-integrations-panel="connected"]')).toBeVisible()
    await page.locator('[data-integrations-overview-line]').click()
    await page.keyboard.press('/')
    await expect(page.locator('[data-integrations-search]')).toBeFocused()
    await expect(page.locator('[data-integrations-panel="connected"]')).toBeVisible()
    // "/" from another tab: Browse all, its search box focused; "linear" finds Linear
    await page.locator('[data-integrations-tab="agents"]').click()
    await page.locator('[data-integrations-overview-line]').click()
    await page.keyboard.press('/')
    await expect(page.locator('[data-integrations-panel="browse"]')).toBeVisible()
    await expect(page.locator('[data-integrations-search]')).toBeFocused()
    await page.keyboard.type('linear')
    await expect(page.locator('[data-integration-tile="linear"]')).toBeVisible()
    await expect.poll(() => new URLSearchParams(search(page)).get('q')).toBe('linear')
    await shot(page, `${at}-03-search-linear`)
    await page.keyboard.press('Escape')
    await expect(page.locator('[data-integrations-search]')).toHaveValue('')
    // typed fast, with a space: every letter stays, in the box and in the address
    await page.keyboard.type('google docs')
    await expect(page.locator('[data-integrations-search]')).toHaveValue('google docs')
    await expect.poll(() => new URLSearchParams(search(page)).get('q')).toBe('google docs')
    await page.keyboard.press('Escape')
    await expect(page.locator('[data-integrations-search]')).toHaveValue('')
    // on a phone a tile is a full-width row
    const tile = page.locator('[data-integrations-category] [data-integration-tile]').first()
    const box = await tile.boundingBox()
    if (at === 390) {
      expect(box.width).toBeGreaterThan(300)
      expect(box.height).toBeGreaterThanOrEqual(56)
      expect(box.height).toBeLessThanOrEqual(90)
    } else expect(box.width).toBeLessThan(500)

    // a tile click opens its sheet; Back closes it
    const id = await tile.getAttribute('data-integration-tile')
    await tile.locator('[data-integration-tile-open]').click()
    const sheet = page.locator(`[data-integration-sheet="${id}"]`)
    await expect(sheet).toBeVisible()
    await expect(sheet).toHaveAttribute('role', 'dialog')
    expect(new URLSearchParams(search(page)).get('open')).toBe(id)
    const sheetBox = await sheet.boundingBox()
    if (at === 390) expect(sheetBox.y + sheetBox.height).toBeGreaterThan(viewport.height - 4)
    else expect(Math.round(sheetBox.width)).toBe(480)
    await shot(page, `${at}-04-sheet-${id}`)
    await page.goBack()
    await expect(sheet).toHaveCount(0)
    expect(new URLSearchParams(search(page)).get('open')).toBe(null)

    // ?open= by address (Google where it is set up, else that same tile), then Back
    const googleThere = await page.evaluate(async () => (await window.Meteor.callAsync('google.status', {}).catch(() => null))?.enabled === true)
    const wanted = googleThere ? 'google' : id
    await page.goto(`${ORIGIN}/integrations`)
    await page.goto(`${ORIGIN}/integrations?open=${encodeURIComponent(wanted)}`)
    await expect(page.locator(`[data-integration-sheet="${wanted}"]`)).toBeVisible({ timeout: 60000 })
    await shot(page, `${at}-05-open-${wanted}`)
    await page.locator('[data-integration-sheet-close]').first().click()
    await expect(page.locator(`[data-integration-sheet="${wanted}"]`)).toHaveCount(0)

    // ?connect=zoom: the walkthrough, the Agents tab behind it, the query gone
    await page.goto(`${ORIGIN}/integrations?connect=zoom`)
    await expect(page.getByRole('dialog', { name: 'Connect an integration' })).toBeVisible({ timeout: 60000 })
    expect(new URLSearchParams(search(page)).get('connect')).toBe(null)
    expect(new URLSearchParams(search(page)).get('tab')).toBe('agents')
    await shot(page, `${at}-06-connect-zoom`)
    await page.keyboard.press('Escape')

    // older fragments still land: #agents is the Agents tab
    await page.goto(`${ORIGIN}/integrations#agents`)
    await expect(page.locator('[data-integrations-panel="agents"]')).toBeVisible({ timeout: 60000 })
    expect(new URLSearchParams(search(page)).get('tab')).toBe('agents')
    if (context !== member.context) await context.close()
  })
}

test('a connected agent: a tile on Connected and Agents, #integration-<id> opens its sheet with every control, Disconnect closes it', async () => {
  const { page } = await open({ width: 1440, height: 900 })
  await ready(page, '/integrations?tab=connected')
  await expect(page.locator('[data-integrations-more="connected"] [data-integration-tile="wolfram"]')).toBeVisible()
  await page.locator('[data-integrations-connect]').click()
  const dialog = page.getByRole('dialog', { name: 'Connect an integration' })
  await expect(dialog).toBeVisible()
  await dialog.locator('[data-invite-tab="existing"]').click()
  await dialog.locator('[data-gallery-search]').fill('Wolfram')
  await dialog.locator('[data-gallery-card="wolfram"]').click()
  const consent = dialog.locator('[data-invite-consent]')
  const reached = await consent.waitFor({ state: 'visible', timeout: 60000 }).then(() => true, () => false)
  test.skip(!reached, 'Wolfram\'s server could not be reached from test just now')
  await dialog.locator('[data-invite-go]').click()
  await expect(dialog.locator('[data-invite-done]')).toBeVisible({ timeout: 60000 })
  await dialog.locator('[data-invite-close]').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const tile = page.locator('[data-integrations-panel="connected"] [data-integrations-connected-list] [data-integration-tile="wolfram"]')
  await expect(tile).toBeVisible({ timeout: 30000 })
  await expect(page.locator('[data-integrations-more] [data-integration-tile="wolfram"]')).toHaveCount(0)
  await expect(tile.locator('[data-integration-pill="connected"]')).toHaveText('Connected')
  await expect(page.locator('[data-integrations-overview-line]')).toContainText('1 connected')
  const rows = await call(page, 'integrations.list', {})
  connectedId = rows.integrations.find((r) => r.galleryId === 'wolfram')?.integrationId
  expect(connectedId).toBeTruthy()
  await expect(tile).toHaveAttribute('id', `integration-${connectedId}`)
  await page.locator('[data-integrations-tab="agents"]').click()
  await expect(page.locator('[data-integrations-panel="agents"] [data-integrations-connected-list] [data-integration-tile="wolfram"]')).toBeVisible()
  await expect(page.locator('[data-integrations-more] [data-integration-tile="wolfram"]')).toHaveCount(0)
  await shot(page, '1440-07-agents-connected')
  // the older anchor opens its sheet, with the agent's controls
  await page.goto(`${ORIGIN}/integrations#integration-${connectedId}`)
  const sheet = page.locator('[data-integration-sheet="wolfram"]')
  await expect(sheet).toBeVisible({ timeout: 60000 })
  expect(new URLSearchParams(search(page)).get('open')).toBe(connectedId)
  for (const control of ['[data-integration-row]', '[data-integration-rule]', '[data-integration-review-open]', '[data-integration-disconnect]']) await expect(sheet.locator(control)).toHaveCount(1)
  await shot(page, '1440-08-agent-sheet')
  await sheet.locator('[data-integration-disconnect]').click()
  await sheet.locator('[data-integration-disconnect-yes]').click()
  await expect(sheet).toHaveCount(0, { timeout: 30000 })
  await expect(page.locator('[data-integrations-notice]')).toContainText('Wolfram is disconnected.')
  connectedId = null
  await expect(page.locator('[data-integrations-panel] [data-integrations-connected-list] [data-integration-tile="wolfram"]')).toHaveCount(0)
  await expect(page.locator('[data-integrations-more] [data-integration-tile="wolfram"]')).toBeVisible({ timeout: 30000 })
})

test('Recipes paused is an amber chip whose click resumes them', async () => {
  const { page } = await open({ width: 1440, height: 900 })
  await ready(page)
  test.skip(await page.locator('[data-integrations-tab="recipes"]').count() === 0, 'recipes are off here')
  const paused = await call(page, 'recipes.pauseMine', { paused: true })
  expect(paused?.thrown).toBeFalsy()
  await ready(page)
  const chip = page.locator('[data-integrations-attention-chip="resume"]')
  await expect(chip).toBeVisible({ timeout: 30000 })
  await expect(chip).toContainText('Recipes paused · Resume')
  await shot(page, '1440-09-attention-paused')
  await chip.click()
  await expect(chip).toHaveCount(0, { timeout: 30000 })
  expect((await call(page, 'recipes.mine', {})).paused).toBe(false)
  await expect(page.locator('[data-integrations-overview-line]')).toBeVisible()
  expect(member.errors.filter((text) => !/ResizeObserver/.test(text))).toEqual([])
})
