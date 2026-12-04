// Offline in a normal browser tab, with nothing installed (docs/offline.md, 2026-12-03): a fresh guest opens a
// slate in a plain tab (never an installed window), the service worker takes the page, the slate is kept on this
// device; with the connection gone a reload still opens the app and the slate's note. The browser's install offer
// (stood in for by a beforeinstallprompt the page receives) is never shown by the app on its own, on the canvas or
// on My slates, past the time the old toast waited; Help and support lists "Install app", and picking it shows
// the browser's dialog once.
//
// Against a deployed app (a fresh guest, marked as a probe):
//   cd scripts && SLATEBOX_ORIGIN=https://test.slatebox.com npx playwright test offline-tab.spec.mjs
// It prints the guest's id ("guest: <id>") so the disposable guest can be removed afterwards.
import { expect, test } from '@playwright/test'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'

test.use({
  ...(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : { channel: 'chrome' }),
  viewport: { width: 1440, height: 900 },
})
test.setTimeout(300000)

// What the old toast said, and its mark.
const OFFER = /Install Slatebox on this computer|opens in its own window/
const offerShown = (page) => page.locator('[data-install-offer]').or(page.getByText(OFFER)).count()

// A stand-in for Chrome's beforeinstallprompt (headless Chrome never fires the real one): counts prompt() calls.
async function browserOffers(page) {
  await page.evaluate(() => {
    window.__installPrompts = 0
    const event = new Event('beforeinstallprompt', { cancelable: true })
    event.prompt = async () => { window.__installPrompts += 1 }
    event.userChoice = Promise.resolve({ outcome: 'dismissed' })
    window.dispatchEvent(event)
    window.__installPrevented = event.defaultPrevented
  })
}

const keptOnDevice = (page, shareId) => page.evaluate((key) => new Promise((resolve) => {
  const open = indexedDB.open('slatebox-offline')
  open.onerror = () => resolve(false)
  open.onsuccess = () => {
    const db = open.result
    if (!db.objectStoreNames.contains('slates')) { db.close(); resolve(false); return }
    const all = db.transaction('slates', 'readonly').objectStore('slates').getAll()
    all.onsuccess = () => { db.close(); resolve(all.result.some(row => JSON.stringify(row).includes(key))) }
    all.onerror = () => { db.close(); resolve(false) }
  }
}), shareId)

test('a plain tab opens a recent slate offline, and the app never offers to install by itself', async ({ browser }) => {
  const context = await browser.newContext()
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))

  await page.goto(ORIGIN + '/new?empty=1&probe=1')
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+$/, { timeout: 120000 })
  await page.waitForFunction(() => Boolean(window.Meteor?.userId()) && Boolean(window.slate?.v2?.addNode), null, { timeout: 120000 })
  console.log('guest:', await page.evaluate(() => window.Meteor.userId()))
  const shareId = new URL(page.url()).pathname.split('/').pop()
  await page.locator('[data-cookie-notice] button').click({ timeout: 2000 }).catch(() => {})
  expect(await page.evaluate(() => window.matchMedia('(display-mode: standalone)').matches), 'a normal tab, not an installed window').toBe(false)

  await browserOffers(page)
  expect(await page.evaluate(() => window.__installPrevented), 'the browser shows no install bar of its own').toBe(true)

  const text = `Kept for offline ${Date.now()}`
  await page.evaluate((t) => window.slate.v2.addNode({ id: 'offline-note', text: t, x: 120, y: 120, width: 240, height: 120 }), text)
  await expect.poll(() => page.evaluate((key) => window.Meteor.callAsync('slates.open', { shareId: key })
    .then((v) => (v?.slateBase?.nodes ?? []).length), shareId), { timeout: 30000 }).toBeGreaterThan(0)

  // The worker takes the page (a reload hands it the page if the first load ran before it), and the slate is kept.
  await page.reload()
  await page.waitForFunction(() => document.querySelectorAll('svg [data-node-id]').length > 0, null, { timeout: 90000 })
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker?.controller)), { timeout: 60000 }).toBe(true)
  await expect.poll(() => keptOnDevice(page, shareId), { timeout: 60000 }).toBe(true)

  // The old toast came 45 s into a slate once the browser had offered: wait past that, on the canvas.
  await browserOffers(page)
  await page.waitForTimeout(50000)
  expect(await offerShown(page), 'no install offer on the canvas').toBe(0)
  expect(await page.evaluate(() => window.__installPrompts), 'the install dialog never opens by itself').toBe(0)

  // Help and support lists Install app; picking it shows the browser's dialog once, then the item goes.
  await page.goto(ORIGIN + '/')
  await page.waitForFunction(() => Boolean(window.Meteor?.userId()), null, { timeout: 90000 })
  // Before the browser offers (a fresh page load), Help has no Install app item.
  await page.locator('#help-menu-button').click()
  await expect(page.locator('#help-menu')).toBeVisible()
  await expect(page.locator('[data-help="install-app"]')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.locator('#help-menu')).toBeHidden()
  await browserOffers(page)
  await page.waitForTimeout(3000)
  expect(await offerShown(page), 'no install offer on My slates').toBe(0)
  await page.locator('#help-menu-button').click()
  const item = page.locator('[data-help="install-app"]')
  await expect(item).toBeVisible()
  await expect(item).toContainText('Install app')
  await item.click()
  await expect.poll(() => page.evaluate(() => window.__installPrompts)).toBe(1)
  await page.locator('#help-menu-button').click()
  await expect(page.locator('#help-menu')).toBeVisible()
  await expect(item).toHaveCount(0)
  await page.keyboard.press('Escape')

  // Offline: a reload still opens the app and the kept slate, in the same plain tab.
  await page.goto(`${ORIGIN}/canvas/${shareId}`)
  await page.waitForFunction(() => document.querySelectorAll('svg [data-node-id]').length > 0, null, { timeout: 90000 })
  await context.setOffline(true)
  await page.reload({ waitUntil: 'domcontentloaded' })
  expect(await page.evaluate(() => navigator.onLine), 'the reload ran with no connection').toBe(false)
  await expect(page.locator('svg').getByText(text.split(' ').slice(0, 3).join(' ')).first()).toBeVisible({ timeout: 60000 })
  await page.screenshot({ path: process.env.OFFLINE_TAB_SHOT || 'test-results/offline-tab.png' })
  await context.setOffline(false)

  expect(errors.filter(e => !/Failed to fetch|NetworkError|WebSocket|offline/i.test(e)), 'no page errors').toEqual([])
  await context.close()
})
