// A guest who keeps an agent change is asked to save their work right then (growth tick 24): the save nudge
// (GuestSaveNudge.jsx, imports/api/common/guest-save.mjs nudgeDue kept), once per slate, non-blocking.
//
// Against a deployed app (a fresh guest per run, marked as a probe with ?probe=1; the user agent stays the browser's
// own, see SHIP-RUNBOOK "never spoof the whole user agent"):
//   cd scripts && SLATEBOX_ORIGIN=https://test.slatebox.com npx playwright test save-after-keep.spec.mjs
// It prints the guest's id ("guest: <id>") so the run's disposable guest can be removed afterwards.
// SLATEBOX_CHROMIUM names a Chromium executable (else the installed Chrome).
import { expect, test } from '@playwright/test'
import { onSlate } from './on-slate.mjs'
import { askBox } from './ask-box.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'

test.use({
  ...(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : { channel: 'chrome' }),
  viewport: { width: 1440, height: 900 },
})
test.setTimeout(240000)

const panel = page => page.locator('aside[aria-label="Ask Slatebox"]')
const nudge = page => page.locator('[data-guest-save-nudge]')

test('a guest keeps a change from Ask Slatebox and is asked once to save their work, without being blocked', async ({ page }) => {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(ORIGIN + '/new?empty=1&probe=1')
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+$/, { timeout: 120000 })
  expect(await page.evaluate(() => window.Meteor?.user()?.isAnonymous ?? true)).toBe(true)
  console.log('guest:', await page.evaluate(() => window.Meteor.userId()))
  // The cookie notice is left alone, as many people leave it: the save card used to wait behind it for good.
  const notice = page.locator('[data-cookie-notice]')
  await expect(notice).toBeVisible({ timeout: 30000 })

  // A blank slate asks nothing before a Keep.
  await expect(nudge(page)).toHaveCount(0)
  if (!(await panel(page).isVisible().catch(() => false))) await page.locator('[data-conversation-toggle]').first().click()
  await expect(panel(page)).toBeVisible()
  // The message box: a combobox while it offers @mentions, a plain textbox once a Keep has changed the panel (seen on
  // test, train 66h). Either is the same box.
  const box = askBox(panel(page)).first()
  await box.fill('Add a launch plan')
  await box.press('Enter')
  // The first thing on an empty slate is on it at once: nothing they did yet, so nothing is asked for it.
  expect(await onSlate(panel(page), { timeout: 90000 })).toBe('landed')
  await page.waitForTimeout(3000)
  await expect(page.locator('[data-guest-save-nudge="kept"]')).toHaveCount(0)
  await box.fill('Add a card called Tell the team to Done')
  await box.press('Enter')

  // Right after the Keep: the after-Keep nudge, with the meter's numbers on Cloud (or the plain line without a meter).
  const card = page.locator('[data-guest-save-nudge="kept"]')
  await expect(card).toBeVisible({ timeout: 20000 })
  await expect(notice, 'one popup at the foot at a time').toBeHidden()
  // save-v2: the slate's own name (or 'this slate' for an untitled one)
  await expect(card.getByRole('heading', { name: /^Keep (this slate|\u201c.+\u201d)$/ })).toBeVisible()
  const body = await card.innerText()
  // One-click save (growth t69): where Google or a passkey can save here, the card says so and offers them itself;
  // elsewhere the plain Save your work card.
  const oneClick = await card.evaluate(el => el.hasAttribute('data-guest-save-one-click'))
  if (oneClick) {
    expect(body).toMatch(/The agent's work is yours now, but only in this browser\. Save it to open it on your phone and invite your team\.( You'll also get \d+ agent requests a day instead of \d+\.)?/)
    await expect(card.getByRole('button', { name: 'More ways' })).toBeVisible()
  } else {
    expect(body).toMatch(/The agent's work is yours now, but only in this browser\./)
    await expect(card.getByRole('button', { name: 'Save your work' })).toBeVisible()
  }
  expect(body).not.toMatch(/\bAI\b/)
  // Non-blocking: the canvas and the conversation still take input while it shows.
  await expect(box).toBeEditable()
  await card.getByRole('button', { name: 'Not now' }).click()
  await expect(nudge(page)).toHaveCount(0)
  await expect(notice, 'the notice is back once the card is gone').toBeVisible()
  // save-v2: Not now folds it into a small Save button, which opens it again
  const pill = page.locator('[data-guest-save-pill]')
  await expect(pill).toBeVisible()
  await pill.click()
  await expect(nudge(page)).toHaveCount(1)
  await nudge(page).getByRole('button', { name: 'Not now' }).click()

  // Once per slate: a reload does not ask again.
  await page.reload()
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+$/, { timeout: 60000 })
  await page.waitForTimeout(5000)
  await expect(nudge(page)).toHaveCount(0)
  expect(errors).toEqual([])
})
