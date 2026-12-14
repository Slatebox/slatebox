// No unload listener on the app's pages (r15 walk, 2026-12-14): Chrome logged "Permissions policy violation: unload is
// not allowed in this document." on every page, PROD v2.43.0 and v2.44.0. Chrome refuses unload listeners by default
// now; the one asked for was SockJS's (Meteor's socket-stream-client bundles it), added on window as the bundle loads.
// The page's loader turns it into a pagehide listener (server/first-load/bundle-after-paint.mjs PAGEHIDE_FOR_UNLOAD).
//
// On /new, a slate's page (/canvas/<id>) and a library item's page, in a fresh guest's browser, after the app has
// loaded: no script reached the browser's addEventListener with 'unload', and the console has no unload violation.
//
// Against a running app:
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test no-unload.spec.mjs
// SLATEBOX_UNLOAD_SLATE (a slate's share id) and SLATEBOX_UNLOAD_ITEM (a library slug) name pages of that server; the
// defaults are PROD's (a public slate, an infographic). An unknown one still loads the whole app, which is what counts.
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

deleteDisposableAccounts(test)

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const SLATE = process.env.SLATEBOX_UNLOAD_SLATE || '55d34d54ef'
const ITEM = process.env.SLATEBOX_UNLOAD_ITEM || 'rag-vs-fine-tuning'
test.use({ ...(process.env.SLATEBOX_CHROMIUM && { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } }) })
test.setTimeout(120000)

for (const path of ['/new', `/canvas/${SLATE}`, `/library/${ITEM}`]) {
  test(`${path}: no unload listener reaches the browser`, async ({ browser }) => {
    const context = await browser.newContext()
    const page = await context.newPage()
    // the browser's own method, wrapped before any of the page's scripts: what reaches it, from any script or shim
    await page.addInitScript(() => {
      const add = EventTarget.prototype.addEventListener
      window.__sbUnload = []
      EventTarget.prototype.addEventListener = function (type, fn, opts) {
        if (type === 'unload') window.__sbUnload.push(String(new Error().stack).split('\n').slice(2, 5).join(' | '))
        return add.call(this, type, fn, opts)
      }
    })
    const violations = []
    page.on('console', (message) => { if (/permissions policy violation: unload/i.test(message.text())) violations.push(message.text()) })
    await page.goto(ORIGIN + path, { waitUntil: 'load' })
    // the bundle is asked for after the first paint: wait until Meteor has started (the place SockJS is loaded from)
    await page.waitForFunction(() => Boolean(window.Meteor && window.Package && window.Package['socket-stream-client']), null, { timeout: 60000 })
    await page.waitForTimeout(1500)
    expect(await page.evaluate(() => window.__sbUnload)).toEqual([])
    expect(violations).toEqual([])
    // the reason it was there still runs: leaving the page fires pagehide (not persisted) for the stand-in
    expect(await page.evaluate(() => {
      let ran = 0
      window.addEventListener('unload', () => { ran += 1 })
      window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false }))
      window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))
      return ran
    })).toBe(1)
    await context.close()
  })
}
