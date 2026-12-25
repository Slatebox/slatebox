// Every page opens and works in a browser that refuses the page its session storage, its local storage or both (all
// cookies blocked, a frame on another site), and in one whose storage is full. What the page keeps then lasts until it is
// closed or loaded again (web/app/imports/api/client/page-storage.mjs; the rules without an app: page-storage.test.mjs).
//
//   cd scripts && SLATEBOX_ORIGIN=http://localhost:3896 npx playwright test storage-refused.spec.mjs
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(new URL(ORIGIN).hostname), 'Disposable accounts: a local app or test only.')
test.setTimeout(300000)
deleteDisposableAccounts(test)

const refuse = (names) => {
  for (const name of names) Object.defineProperty(window, name, { get: () => { throw new DOMException('denied', 'SecurityError') } })
}
const fill = () => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError') } }

/** Opens every kind of page and works in some; fails on any "This page stopped working" and on any script error. */
async function walk(page) {
  const broke = []
  page.on('pageerror', (error) => broke.push(`${new URL(page.url()).pathname}: ${error?.message ?? error}`))
  // what the page itself noted as broken: its React errors never reach the window (client/main.html, sbPage)
  const well = async (what) => {
    await expect(page.locator('#sb-stopped'), `${what} did not stop`).toHaveCount(0)
    await expect(page.getByText('stopped working'), `${what} did not stop`).toHaveCount(0)
    expect(broke, what).toEqual([])
    expect(await page.evaluate(() => (window.sbPage?.errors ?? []).map(({ how, error }) => `${how}: ${error?.message ?? error}`)), what).toEqual([])
  }
  const open = async (path, seen) => {
    await page.goto(ORIGIN + path)
    await expect(seen(), path).toBeVisible({ timeout: 60000 })
    await page.waitForTimeout(1500) // (effects and the parts that load after the page)
    await well(path)
  }

  // a new slate, a note on it, and the chat
  await page.goto(`${ORIGIN}/new?empty=1`)
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]{6,}/, { timeout: 90000 })
  await page.waitForFunction(() => Boolean(window.slate?.v2?.canvas), null, { timeout: 90000 })
  await page.locator('[data-cookie-notice] button').first().click({ timeout: 5000 }).catch(() => {})
  await well('a new slate')
  await expect(page.locator('[data-cookie-notice]'), 'the notice stays answered on this page').toHaveCount(0)
  await page.evaluate(() => { window.slate.v2.addNode({ id: 'kept', text: 'Still here', x: 200, y: 200, width: 220, height: 90 }) })
  await expect(page.getByText('Still here')).toBeVisible()
  const chat = page.getByRole('button', { name: /Ask Slatebox/ }).first()
  await chat.click({ timeout: 20000 })
  const words = page.getByRole('combobox', { name: 'Message Slatebox' })
  await words.fill('Add a note that says hello', { timeout: 20000 })
  await expect(words).toHaveValue('Add a note that says hello')
  await page.waitForTimeout(1500)
  await well('Ask Slatebox')

  const heading = () => page.getByRole('heading').first()
  await open('/library', heading)
  await open('/library/incident-response', heading)
  await open('/courses', heading)
  await open('/login', () => page.getByRole('textbox').first())
  await open('/signup', () => page.getByRole('textbox').first())
  await open('/team/slates', () => page.locator('main, [role="main"], #react-target > *').first())
}

for (const [how, script, names] of [
  ['refuses both storages', refuse, ['localStorage', 'sessionStorage']],
  ['refuses session storage', refuse, ['sessionStorage']],
  ['refuses local storage', refuse, ['localStorage']],
  ['has full storages', fill, []],
]) {
  test(`every page opens and works in a browser that ${how}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' })
    await context.addInitScript(script, names)
    const page = await context.newPage()
    await walk(page)
    await context.close()
  })
}

// Chromium's own setting "block all cookies" (the whole browser, channel 'chromium': the headless shell reads no profile): both storages throw, IndexedDB and caches too, and no cookie is kept.
test('every page opens and works in a browser that blocks all cookies', async ({ browserName, playwright }) => {
  test.skip(browserName !== 'chromium', 'The setting is written into a Chromium profile.')
  const profile = mkdtempSync(join(tmpdir(), 'storage-refused-'))
  mkdirSync(join(profile, 'Default'))
  writeFileSync(join(profile, 'Default', 'Preferences'), JSON.stringify({ profile: { default_content_setting_values: { cookies: 2 } } }))
  const context = await playwright.chromium.launchPersistentContext(profile, { channel: 'chromium', viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' })
  try {
    const page = await context.newPage()
    await page.goto(`${ORIGIN}/healthz`).catch(() => {})
    expect(await page.evaluate(() => { try { return typeof window.localStorage } catch (error) { return error.name } }), 'the browser refuses').toBe('SecurityError')
    await walk(page)
  } finally {
    await context.close()
    rmSync(profile, { recursive: true, force: true })
  }
})
