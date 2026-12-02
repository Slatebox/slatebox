// Profile › Models (owner, 2026-12-02: "can we clean this up and make it more professional"). A
// throwaway account (no keys, no team) opens /profile?tab=ai at 1440 and at 390 wide:
//   - the page title is "Your account" and the tab reads "Models" (the ?tab=ai address still works);
//   - "Models in use" is one bordered list, a row per feature, each with a status chip;
//   - a member never reads administrator wording ("Admin →", "administrator chooses");
//   - "Use your own key" with no key is an empty state with ONE contained button, and no selects;
//   - no team section for someone with no team key;
//   - on a phone nothing runs past the screen's edge.
// Screenshots go to SLATEBOX_SHOTS (default: the test's output folder). The account is deleted when the
// page closes (spec-cleanup.mjs), so it is safe on staging:
//   SLATEBOX_ORIGIN=https://test.slatebox.com npx playwright test -c scripts/playwright.config.mjs profile-agent-tab.spec.mjs
import { expect, test } from '@playwright/test'
import { randomBytes } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

deleteDisposableAccounts(test)

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
test.use({ ...(process.env.SLATEBOX_CHROMIUM && { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } }) })
test.setTimeout(180000)

async function signUp(page) {
  await page.goto(ORIGIN + '/login?probe=1')
  await page.waitForFunction(() => window.Accounts && window.Meteor.status().connected, null, { timeout: 60000 })
  const email = `models-${randomBytes(6).toString('hex')}@probe.invalid`
  await page.evaluate((c) => new Promise((resolve, reject) => window.Accounts.createUser(c, (e) => (e ? reject(e) : resolve()))),
    { email, password: randomBytes(18).toString('hex'), profile: { firstName: 'Models', lastName: 'Probe' } })
  await page.waitForFunction(() => Boolean(window.Meteor.userId()))
}

for (const width of [1440, 390]) {
  test(`Profile › Models reads cleanly at ${width} wide`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: width > 600 ? 900 : 844 })
    await signUp(page)
    await page.goto(ORIGIN + '/profile?tab=ai')
    const rows = page.locator('[data-ai-feature]')
    await expect(rows.first()).toBeVisible({ timeout: 60000 })

    await expect(page.getByRole('heading', { level: 1, name: 'Your account' })).toBeVisible()
    await expect(page.locator('#scrollable-auto-tab-ai')).toHaveText('Models')
    await expect(page.locator('#scrollable-auto-tab-ai')).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByRole('heading', { name: 'Models in use' })).toBeVisible()
    expect(await rows.count()).toBeGreaterThanOrEqual(8)
    // every feature row carries one status chip
    const features = await page.locator('[data-ai-feature]').evaluateAll((els) => els.map((el) => ({
      id: el.getAttribute('data-ai-feature'), status: el.querySelector(':scope > div [data-ai-status]')?.getAttribute('data-ai-status'),
    })))
    for (const f of features) expect(f.status, `status chip for ${f.id}`).toBeTruthy()

    const text = await page.locator('main').innerText()
    expect(text).not.toMatch(/Admin →|administrator chooses|No model is set for this part/)
    expect(text).not.toMatch(/Hi there\. You can manage your profile/)

    const mine = page.locator('[data-ai-level="me"]')
    await expect(mine.getByRole('heading', { name: 'Use your own key' })).toBeVisible()
    await expect(mine.locator('[data-ai-empty]')).toBeVisible()
    await expect(mine.locator('[role="combobox"]')).toHaveCount(0)
    await expect(mine.locator('.MuiButton-contained')).toHaveCount(1)
    await expect(mine.locator('[data-ai-connect]')).toHaveText('Connect a model')
    await expect(page.locator('[data-ai-level="team"]')).toHaveCount(0)

    // nothing wider than the screen
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(1)

    const dir = process.env.SLATEBOX_SHOTS || testInfo.outputPath('')
    mkdirSync(dir, { recursive: true })
    await page.screenshot({ path: join(dir, `profile-models-${width}.png`), fullPage: true })

    // the dialog opens from the one action, and is full screen on a phone
    await mine.locator('[data-ai-connect]').click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByText('Connect a model')).toBeVisible()
    if (width < 600) {
      const box = await dialog.boundingBox()
      expect(Math.round(box.width)).toBeGreaterThanOrEqual(width - 1)
    }
    await page.screenshot({ path: join(dir, `profile-models-dialog-${width}.png`) })
  })
}
