// An agent's link opened signed out (agent-made-slate-landing 2026-12-16). An agent hands its person a private slate's
// /canvas link, and the person opens it in a browser that is not signed in to Slatebox. The page goes to the sign-in page
// that comes back to the slate (/login?slate=<id>) and says signing in opens it if it is theirs or shared with them, with
// the invite-link way for a teammate. A private slate and a missing one are answered alike, so a made-up id walks it
// without an account. The unit side is scripts/agent-made-landing.test.mjs.
//
// Against a running app (a fresh context, nothing made):
//   SLATEBOX_ORIGIN=https://test.slatebox.com npx playwright test -c scripts/playwright.config.mjs agent-made-landing.spec.mjs
// SLATEBOX_CHROMIUM names a Chromium executable.
import { expect, test } from '@playwright/test'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
test.use({ viewport: { width: 1440, height: 900 }, ...(process.env.SLATEBOX_CHROMIUM && { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } }) })
test.setTimeout(120000)

test('a private slate\'s link opened signed out: sign in comes back to it, and the words say so', async ({ page }) => {
  const shareId = `nope${Date.now().toString(36)}`
  await page.goto(`${ORIGIN}/canvas/${shareId}`)
  await page.waitForURL(new RegExp(`/login\\?slate=${shareId}$`), { timeout: 60000 })
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('This slate is private', { timeout: 20000 })
  await expect(dialog).toContainText('If it is yours or shared with you, sign in to open it.')
  await expect(dialog).toContainText('ask them for an invite link')
  await dialog.getByRole('button', { name: 'Sign in' }).click()
  await expect(dialog).toHaveCount(0)
  // the sign-in page stays, with the way back to the slate in its address
  expect(new URL(page.url()).searchParams.get('slate')).toBe(shareId)
})
