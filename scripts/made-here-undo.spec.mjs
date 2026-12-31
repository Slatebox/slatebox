// The first minute of a new slate: a diagram is brought in, and one Undo takes it off again, for good. On 2026-12-31 it came back half a
// second later on every slate that had not been opened again since it was made: its page did not know how far it had read the slate, and the server
// took the drawing for somebody else's (web/app/server/methods/native-slate-save.mjs, api/client/saveSlateLite.js ownRevision).
// Run against a built app: SLATEBOX_ORIGIN=http://127.0.0.1:<port> npx playwright test -c playwright.config.mjs made-here-undo.spec.mjs
// SLATEBOX_CHROMIUM names a Chromium executable (else Playwright's own).
import { expect, test } from '@playwright/test'

const ORIGIN = process.env.SLATEBOX_ORIGIN || ''
test.use({ viewport: { width: 1440, height: 900 }, ...(process.env.SLATEBOX_CHROMIUM && { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } }) })
test.setTimeout(90000)

const stands = (page) => page.evaluate(() => (window.slate?.v2?.nodes?.allNodes ?? []).filter((node) => /^Step \d$/.test(node?.options?.text ?? '')).length)
const drawn = async (page) => { await page.waitForFunction(() => Boolean(window.slate?.v2?.nodes), null, { timeout: 40000 }); await page.waitForTimeout(4000) }

test('one Undo takes off what was brought into a slate just made, and it stays off', async ({ page }) => {
  test.skip(!ORIGIN, 'SLATEBOX_ORIGIN names the app to try')
  const faults = []
  page.on('pageerror', (error) => faults.push(error.message))
  await page.goto(`${ORIGIN}/new?empty=1`)
  await page.waitForURL(/\/canvas\//)
  await drawn(page)
  await page.getByRole('button', { name: 'Slate settings and actions', exact: true }).first().click()
  await page.getByRole('menuitem', { name: /^Import and export/ }).first().click()
  await page.getByRole('menuitem', { name: /^Mermaid/ }).first().click()
  await page.getByRole('tab', { name: 'Import' }).click()
  await page.getByLabel('Mermaid to import').fill('flowchart TD\n  a[Step 1] --> b[Step 2]\n  b --> c[Step 3]\n  c --> d[Step 4]')
  await page.getByRole('button', { name: 'Add to this slate' }).click()
  await expect.poll(() => stands(page), { timeout: 15000 }).toBe(4)
  await page.waitForTimeout(2000)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: /^Undo/ }).first().click()
  await expect.poll(() => stands(page)).toBe(0)
  await page.waitForTimeout(5000) // (the save, and what the server says of it)
  expect(await stands(page), 'five seconds later').toBe(0)
  await page.reload()
  await drawn(page)
  expect(await stands(page), 'loaded again').toBe(0)
  await expect(page).toHaveURL(/\/canvas\//)
  expect(faults).toEqual([])
})
