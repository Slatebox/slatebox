// The strip a sign-in page shows while the app is still on its way, in a real browser, with every way to sign in: in sight
// at the bottom of the screen, never over the button that was pressed, nothing wider than the screen, and the page's last words
// can be read above it. The server's own HTML, no app behind it: no account, nothing to start.
//   npx playwright test -c scripts/playwright.config.mjs auth-shell-strip.spec.mjs    SLATEBOX_SHOTS=<folder> keeps pictures
import { expect, test } from '@playwright/test'
import { AGAIN_MS, LATE_MS, LATE_WORDS, authShellHtml } from '../web/app/server/first-load/auth-shell.mjs'

const SHOTS = process.env.SLATEBOX_SHOTS || ''
test.use({ ...(process.env.SLATEBOX_CHROMIUM && { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } }) })
const ways = { social: ['google', 'github', 'microsoft'], school: ['clever', 'classlink'], passkeys: true }

for (const name of ['login', 'signup']) for (const [width, height] of [[1440, 1300], [1440, 900], [390, 664], [320, 568]]) for (const dark of [false, true])
  test(`${name} at ${width} by ${height}${dark ? ', dark' : ''}: the strip is in sight and covers nothing that was pressed`, async ({ page }) => {
    await page.clock.install()
    await page.route('**/*', (route) => (route.request().isNavigationRequest()
      ? route.fulfill({ contentType: 'text/html', body: `<!DOCTYPE html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0">${authShellHtml(name, { ways })}<div id="react-target"></div></body></html>` })
      : route.abort()))
    await page.addInitScript((mode) => localStorage.setItem('mui-mode', mode), dark ? 'dark' : 'light')
    await page.setViewportSize({ width, height })
    await page.goto(`http://auth.test/${name}`)
    const shot = (when) => SHOTS && page.screenshot({ path: `${SHOTS}/strip-${name}-${width}x${height}${dark ? '-dark' : ''}-${when}.png` })
    const strip = page.locator('[data-auth-strip]')
    const sent = page.locator('[data-auth="submit"]')
    expect((await strip.boundingBox()).height).toBe(0)
    await sent.click()
    const pressed = await sent.boundingBox()
    for (const [ms, words, again] of [[LATE_MS, LATE_WORDS.slow, false], [AGAIN_MS - LATE_MS, LATE_WORDS.stuck, true]]) {
      await page.clock.runFor(ms)
      await expect(strip).toContainText(words)
      await expect(page.locator('[data-auth-again]')).toBeVisible({ visible: again })
      const at = await strip.boundingBox()
      expect(Math.round(at.y + at.height)).toBe(height)
      const button = await sent.boundingBox()
      expect(button.y + button.height).toBeLessThanOrEqual(at.y)
      expect(button.y).toBeGreaterThanOrEqual(0)
      await shot(again ? 'again' : 'slow')
    }
    expect(await page.evaluate(() => document.querySelector('[data-auth-page]').scrollWidth <= window.innerWidth)).toBe(true)
    // at the end of the page, the last thing above the strip is clear of it
    await page.evaluate(() => { const shell = document.querySelector('[data-auth-page]'); shell.scrollTop = shell.scrollHeight })
    const [end, last] = [await strip.boundingBox(), await page.locator('[data-auth-page] main > :last-child').boundingBox()]
    expect(last.y + last.height).toBeLessThanOrEqual(end.y)
    await shot('end')
    expect(pressed.height).toBeGreaterThan(0)
  })
