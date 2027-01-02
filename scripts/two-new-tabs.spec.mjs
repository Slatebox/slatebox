// A visitor whose browser has never been here opens two new slates at once, in two tabs. Both are one guest's, and in each tab the slate
// can be worked on. On 2026-12-31 each tab made a guest of its own, one of them took the browser over, and the other tab's slate was
// refused as "Slate not found or unavailable" (web/app/imports/api/common/one-guest.mjs).
// Run against a built app: SLATEBOX_ORIGIN=http://127.0.0.1:<port> npx playwright test -c playwright.config.mjs two-new-tabs.spec.mjs
// SLATEBOX_CHROMIUM names a Chromium executable (else Playwright's own). SLATEBOX_BROWSER=webkit: the same in Playwright's WebKit, which shows what
// another tab stored a moment late.
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || ''
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(ORIGIN ? new URL(ORIGIN).hostname : ''), 'Disposable guests: a local app or test only.')
const browserName = process.env.SLATEBOX_BROWSER || 'chromium'
test.use({ browserName, viewport: { width: 1440, height: 900 }, ...(browserName === 'chromium' && process.env.SLATEBOX_CHROMIUM && { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } }) })
test.setTimeout(120000)
deleteDisposableAccounts(test)

const who = (page) => page.evaluate(() => window.Meteor.userId())

for (const turn of [1, 2, 3]) {
  test(`two new tabs at once are one guest, and each can bring a diagram into its slate (${turn})`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const tabs = [await context.newPage(), await context.newPage()]
    await Promise.all(tabs.map((page) => page.goto(`${ORIGIN}/new?empty=1&probe=1`)))
    for (const page of tabs) {
      await page.waitForURL(/\/canvas\//, { timeout: 60000 })
      await page.waitForFunction(() => Boolean(window.slate?.shareId && window.Meteor?.userId()), null, { timeout: 40000 })
    }
    const first = await Promise.all(tabs.map(who))
    expect(first[1], 'one guest in both tabs').toBe(first[0])
    await tabs[0].waitForTimeout(7000) // (each tab looks every 3 seconds for a sign-in stored by another)
    expect(await Promise.all(tabs.map(who)), 'and it stays that one').toEqual(first)
    for (const page of tabs) {
      await page.bringToFront()
      const answer = await page.evaluate(() => window.Meteor.callAsync('slates.importMermaid', { shareId: window.slate.shareId, mermaid: 'flowchart TD\n  a[Step 1] --> b[Step 2]' }).then(() => 'in', (error) => error.reason || error.message))
      expect(answer).toBe('in')
    }
    await context.close()
  })
}
