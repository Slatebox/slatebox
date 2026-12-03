// The owner's check (2026-12-02): open /integrations and Ctrl-F "Gamma" must find it. A fresh member
// used to land on "Connected (0)" with only an empty message, so nothing was findable. In a real
// browser on a deployed app, with one disposable account (a probe: /login?probe=1 and a
// slatebox-probe user agent; deleted at the end):
//   - a fresh member opens /integrations (no ?tab=): Browse all is picked, and the browser's own find
//     (window.find, what Ctrl-F runs) finds "Gamma";
//   - ?tab=connected: the empty message, then "More to connect" with Gamma's tile and the same search;
//   - ?tab=agents: "Agents to connect" lists Gamma with its Connect;
//   - the tab a person picks is the one /integrations opens on next time (kept per person);
//   - a member with Gamma connected lands on Connected and sees Gamma there, not under More to
//     connect. A probe cannot sign in to Gamma (its own OAuth), so this case adds one active Gamma row
//     to the page's integrations.list answer in the browser; every other answer is the server's.
//
//   cd scripts && SLATEBOX_ORIGIN=https://test.slatebox.com SLATEBOX_SHOTS=<dir> npx playwright test -c playwright.config.mjs integrations-default-tab.spec.mjs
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
let browser = null
let userAgent = null
let member = null

const call = (page, method, args) => page.evaluate(async ([m, a]) => {
  try { return await window.Meteor.callAsync(m, ...(a === undefined ? [] : [a])) } catch (e) { return { thrown: true, error: e.error, reason: e.reason || e.message } }
}, [method, args])
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/default-tab-${name}.png`, fullPage: false }) }
const params = (page) => new URL(page.url()).searchParams
// What Ctrl-F does: the browser's own find over the page as drawn, from the top.
const findOnPage = (page, words) => page.evaluate((w) => {
  window.getSelection()?.removeAllRanges()
  return window.find(w, false, false, true)
}, words)

test.beforeAll(async () => {
  browser = await chromium.launch(launch)
  const page = await browser.newPage()
  userAgent = (await page.evaluate(() => navigator.userAgent)).replace('HeadlessChrome', 'Chrome') + ' slatebox-probe/1'
  await page.close()
  const context = await browser.newContext({ userAgent, viewport: { width: 1440, height: 900 } })
  const signIn = await context.newPage()
  await signIn.goto(`${ORIGIN}/login?probe=1`)
  await signIn.waitForFunction(() => Boolean(window.Meteor && window.Accounts), null, { timeout: 90000 })
  // a fresh session: never a login resumed from another test (the session-reuse hazard)
  await signIn.evaluate(() => { for (const key of Object.keys(localStorage)) if (/meteor|integrations\.tab/i.test(key)) localStorage.removeItem(key) })
  const email = `integrations-default-${randomBytes(4).toString('hex')}@example.com`
  const password = randomBytes(18).toString('base64url')
  await signIn.evaluate(({ e, p }) => new Promise((resolve, reject) => window.Accounts.createUser({ email: e, password: p, profile: { firstName: 'Probe', lastName: 'Integrations' } }, (err) => (err ? reject(err) : resolve()))), { e: email, p: password })
  await signIn.waitForFunction(() => Boolean(window.Meteor.userId()), null, { timeout: 30000 })
  const id = await signIn.evaluate(() => window.Meteor.userId())
  const storage = await context.storageState()
  await signIn.close()
  member = { context, storage, id, errors: [] }
})

test.afterAll(async () => {
  if (!member) return
  const page = await member.context.newPage()
  await page.goto(`${ORIGIN}/integrations`)
  await page.waitForFunction(() => Boolean(window.Meteor?.userId()), null, { timeout: 60000 }).catch(() => {})
  const gone = await call(page, 'users.delete', {})
  console.log(`cleanup: account ${gone?.thrown ? `not deleted: ${gone.reason}` : 'deleted'}`)
  await member.context.close().catch(() => {})
  await browser?.close()
})

async function ready(page, path = '/integrations') {
  page.on('pageerror', (e) => member.errors.push(e.message))
  await page.goto(ORIGIN + path)
  await expect(page.locator('[data-integrations-page]')).toBeVisible({ timeout: 60000 })
  await expect(page.locator('[data-integrations-loading]')).toHaveCount(0, { timeout: 60000 })
}

test('a fresh member opens /integrations and Ctrl-F finds "Gamma"', async () => {
  const page = await member.context.newPage()
  await ready(page)
  expect(params(page).get('tab')).toBe(null)
  await expect(page.locator('[data-integrations-tab="browse"]')).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('[data-integrations-tab="connected"]')).toHaveText('Connected (0)')
  const gamma = page.locator('[data-integrations-panel="browse"] [data-integration-tile="gamma"]')
  await expect(gamma).toBeVisible()
  await expect(gamma).toContainText('Gamma')
  expect(await findOnPage(page, 'Gamma')).toBe(true)
  await shot(page, '01-fresh-browse')
  await page.close()
})

test('Connected lists "More to connect" (Gamma there, the same search); Agents lists Gamma to connect', async () => {
  const page = await member.context.newPage()
  await ready(page, '/integrations?tab=connected')
  await expect(page.locator('[data-integrations-tab="connected"]')).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('[data-integrations-empty="connected"]')).toBeVisible()
  const more = page.locator('[data-integrations-more="connected"]')
  await expect(more).toContainText('More to connect')
  await expect(more.locator('[data-integration-tile="gamma"]')).toBeVisible()
  expect(await findOnPage(page, 'Gamma')).toBe(true)
  await shot(page, '02-connected-more')
  // the same search as Browse all, on Connected
  await more.locator('[data-integrations-search]').fill('gamma')
  await expect(more.locator('[data-integration-tile]')).toHaveCount(1)
  await expect(more.locator('[data-integration-tile="gamma"]')).toBeVisible()
  expect(params(page).get('tab')).toBe('connected')
  expect(params(page).get('q')).toBe('gamma')
  await page.goto(`${ORIGIN}/integrations?tab=agents`)
  const agents = page.locator('[data-integrations-more="agents"]')
  await expect(agents.locator('[data-integration-tile="gamma"]')).toBeVisible({ timeout: 60000 })
  await expect(agents.locator('[data-integration-tile="gamma"] [data-integration-action="agent"]')).toHaveText('Connect')
  await shot(page, '03-agents-to-connect')
  await page.close()
})

test('the tab a person picks is the one /integrations opens on next time', async () => {
  const page = await member.context.newPage()
  await ready(page)
  await page.locator('[data-integrations-tab="agents"]').click()
  await expect(page.locator('[data-integrations-panel="agents"]')).toBeVisible()
  expect(await page.evaluate((id) => localStorage.getItem(`slatebox.integrations.tab.${id}`), member.id)).toBe('agents')
  await ready(page)
  expect(params(page).get('tab')).toBe(null)
  await expect(page.locator('[data-integrations-tab="agents"]')).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('[data-integrations-more="agents"] [data-integration-tile="gamma"]')).toBeVisible()
  // an address that names a tab still wins
  await ready(page, '/integrations?tab=browse&q=gamma')
  await expect(page.locator('[data-integrations-panel="browse"] [data-integration-tile="gamma"]')).toBeVisible()
  await page.close()
})

test('a member with Gamma connected lands on Connected and sees Gamma there', async () => {
  // a new browser for the same member: nothing remembered yet
  const context = await browser.newContext({ userAgent, viewport: { width: 1440, height: 900 }, storageState: member.storage })
  const row = {
    kind: 'mcp', integrationId: 'probe-gamma', galleryId: 'gamma', name: 'Gamma', host: 'mcp.gamma.app', status: 'active',
    rule: 'ask', slateCount: 0, slates: [], tools: [], signedIn: true,
  }
  await context.addInitScript((added) => {
    const wrap = () => {
      const M = window.Meteor
      if (!M?.callAsync) return false
      if (M.__probeGamma) return true
      const real = M.callAsync.bind(M)
      M.callAsync = async (name, ...args) => {
        const answer = await real(name, ...args)
        if (name !== 'integrations.list' || !Array.isArray(answer?.integrations)) return answer
        window.__probeGammaServed = (window.__probeGammaServed || 0) + 1
        return { ...answer, integrations: [...answer.integrations, added] }
      }
      M.__probeGamma = true
      return true
    }
    if (!wrap()) { const timer = setInterval(() => { if (wrap()) clearInterval(timer) }, 1) }
  }, row)
  const page = await context.newPage()
  await ready(page)
  expect(await page.evaluate(() => window.__probeGammaServed || 0)).toBeGreaterThan(0)
  expect(params(page).get('tab')).toBe(null)
  await expect(page.locator('[data-integrations-tab="connected"]')).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('[data-integrations-tab="connected"]')).toHaveText('Connected (1)')
  const tile = page.locator('[data-integrations-panel="connected"] [data-integrations-connected-list] [data-integration-tile="gamma"]')
  await expect(tile).toBeVisible()
  await expect(tile.locator('[data-integration-pill="connected"]')).toHaveText('Connected')
  await expect(page.locator('[data-integrations-more] [data-integration-tile="gamma"]')).toHaveCount(0)
  await expect(page.locator('[data-integrations-more="connected"]')).toBeVisible()
  expect(await findOnPage(page, 'Gamma')).toBe(true)
  await shot(page, '04-gamma-connected')
  await context.close()
  expect(member.errors.filter((text) => !/ResizeObserver/.test(text))).toEqual([])
})
