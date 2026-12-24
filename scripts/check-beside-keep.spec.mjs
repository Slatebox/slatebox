// What to check on a drawing (a contact or a price that is not theirs, a sum the agent worked out) is in sight beside
// Keep changes, however long the reply above it is and however small the screen. The real panel and message box in a
// browser, no app needed (check-beside-keep.harness.mjs).
//   npx playwright test -c scripts/playwright.config.mjs check-beside-keep.spec.mjs
// SLATEBOX_SHOTS: a folder for the screenshots. SLATEBOX_CHROMIUM names a Chromium executable (else Playwright's own).
import { expect, test } from '@playwright/test'
import { page as pageOf } from './check-beside-keep.harness.mjs'

test.use({ ...(process.env.SLATEBOX_CHROMIUM && { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } }) })
const SHOTS = process.env.SLATEBOX_SHOTS || ''
const ONE = 'Worked out: $39.'
const TWO = 'Check it before you use it: £5, 020 7946 0958 are not on it; it shows £100, which you did not give.'
const MANY = `Check it before you use it: 612 555 0142 is not on it; it shows ${Array.from({ length: 16 }, (_, i) => `$${i + 6}`).join(', ')}, which you did not give.`

/** Whether all of an element is on the screen, and in every part of the page that scrolls and holds it. */
const inSight = (locator) => locator.evaluate((el) => {
  const r = el.getBoundingClientRect()
  let top = 0
  let bottom = window.innerHeight
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (getComputedStyle(p).overflowY === 'visible') continue
    const b = p.getBoundingClientRect()
    top = Math.max(top, b.top)
    bottom = Math.min(bottom, b.bottom)
  }
  return r.height > 0 && r.top >= top - 1 && r.bottom <= bottom + 1 && r.left >= 0 && r.right <= window.innerWidth
})

const SCREENS = [[390, 844, [ONE, TWO, MANY]], [390, 664, [ONE, TWO]], [360, 640, [ONE, TWO]], [320, 568, [ONE]], [844, 390, [ONE, TWO]], [667, 375, [ONE, TWO]], [768, 1024, [ONE, TWO, MANY]], [1440, 900, [ONE, TWO, MANY]]]
for (const [width, height, said] of SCREENS) {
  test(`${width}x${height}: what to check is in sight with Keep, over three notes and over forty`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    for (const check of said) for (const rows of [3, 40]) {
      await page.setContent(pageOf({ rows, check }))
      const line = page.locator('[data-preview-check]')
      const keep = page.getByRole('button', { name: 'Keep changes' })
      await expect(line).toHaveText(check)
      expect.soft(await inSight(line), `${rows} notes: ${check}`).toBe(true)
      expect.soft(await inSight(keep), `${rows} notes, Keep: ${check}`).toBe(true)
      const note = await line.boundingBox()
      expect(note.y + note.height).toBeLessThanOrEqual((await keep.boundingBox()).y)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
      // part of the conversation stays in sight too
      if (height > 500) expect.soft((await page.locator('[data-conversation-history]').boundingBox()).height).toBeGreaterThanOrEqual(44)
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/check-${width}x${height}-${rows}-${said.indexOf(check)}.png` })
    }
  })
}
