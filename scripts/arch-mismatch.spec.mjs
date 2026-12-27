// A page whose User-Agent differs from its service worker's still loads every lazy page
// (imports/api/common/client-arch.mjs). Since the service worker (public/sw.js), a page after the first
// comes through the worker, fetched with the worker's User-Agent; its later import() requests carry the
// page's. Here the page claims Facebook's Android in-app browser (legacy by Meteor's list) while the
// worker sends this Chrome's own (modern): the case of a real Facebook or Instagram link on Android.
// Before the fix, /projects and /library failed with "Cannot find module '@babel/runtime/helpers/...'"
// and the Pen with React #306.
//
// Against a running app (a fresh guest per run, marked as a probe):
//   cd scripts && SLATEBOX_ORIGIN=https://test.slatebox.com npx playwright test arch-mismatch.spec.mjs
// SLATEBOX_CHROMIUM names a Chromium executable (else the installed Chrome).
import { expect, test } from '@playwright/test'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
// Meteor's list calls this legacy (FB_IAB); this Chrome's own User-Agent, which the worker sends, is modern.
const PAGE_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 ' +
  'Chrome/142.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/490.0.0.40.109;] slatebox-probe/1'

test.use({
  ...(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : { channel: 'chrome' }),
  viewport: { width: 1440, height: 900 },
})
test.setTimeout(240000)

test('a page fetched through the worker with another User-Agent opens /projects, /library and the Pen', async ({ page }) => {
  const failures = []
  page.on('pageerror', error => failures.push(error.message))
  page.on('console', message => { if (message.type() === 'error' && /Cannot find module|Minified React error #306/.test(message.text())) failures.push(message.text()) })
  // Each lazy page opens, with no page error on the way (a failure names what broke).
  const opens = async (name, locator) => {
    await locator.waitFor({ state: 'visible', timeout: 60000 })
      .catch(error => { throw new Error(`${name} did not open; page errors: ${JSON.stringify(failures)}\n${error.message}`) })
    expect(failures, name).toEqual([])
  }

  // The page alone claims the other browser. (Playwright's own userAgent option names it for the service worker too
  // since 1.66, and then the two would be the same.)
  const devtools = await page.context().newCDPSession(page)
  await devtools.send('Emulation.setUserAgentOverride', { userAgent: PAGE_UA })

  // First visit: a fresh guest with a blank slate; the worker installs and takes the page over.
  await page.goto(ORIGIN + '/new?empty=1&probe=1')
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+$/, { timeout: 90000 })
  const slateUrl = page.url()
  await page.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 60000 })

  // From here every page comes through the worker. The setup holds: the page claims a legacy browser,
  // yet it was served the modern build (by the worker's User-Agent).
  await page.goto(ORIGIN + '/projects')
  expect(await page.evaluate(() => navigator.userAgent)).toBe(PAGE_UA)
  expect(await page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true)
  expect(await page.evaluate(() => window.__meteor_runtime_config__.isModern)).toBe(true)
  // The page's own heading, drawn by the lazy Projects page in every state (loading, none yet, a list).
  await opens('/projects', page.getByRole('heading', { name: 'Projects', level: 1, exact: true }))

  await page.goto(ORIGIN + '/library')
  await opens('/library', page.getByRole('heading', { name: 'Library', level: 1 }))

  await page.goto(slateUrl)
  // Draw is in the + menu (owner 2026-12-02: not a button floating at the canvas's left).
  await page.locator('.MuiSpeedDial-fab').click({ timeout: 90000 })
  await page.getByRole('button', { name: 'Draw', exact: true }).click({ timeout: 90000 })
  await opens('the Pen', page.getByRole('toolbar', { name: 'Draw' }))
})
