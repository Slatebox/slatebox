// The example the agent runs by itself on a guest's first library board (AgentStarters.jsx, growth tick 25): once its
// preview waits, the note above the conversation and the line beside Keep changes say what the agent made and what Keep
// does, the cards it adds are in sight (Goals & owners drew its new goals past the board's frame, under Ask Slatebox),
// and Keep or Discard is counted (growth.starter kept / discarded; abandoned when the page goes with it waiting).
//
// Against a deployed app (a fresh guest per test, marked as a probe with ?probe=1; the user agent stays the browser's own,
// see SHIP-RUNBOOK "never spoof the whole user agent"). The agent never runs by itself for an automated browser
// (navigator.webdriver), so these launch Chrome without that flag. Each test spends one free agent request.
//   cd scripts && SLATEBOX_ORIGIN=https://test.slatebox.com npx playwright test example-preview.spec.mjs
// It prints each guest's id ("guest: <id>") so the run's disposable guests can be removed afterwards.
// SLATEBOX_CHROMIUM names a Chromium executable (else the installed Chrome).
import { expect, test } from '@playwright/test'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'

test.use({
  ...(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM, args: ['--disable-blink-features=AutomationControlled'] } }
    : { channel: 'chrome', launchOptions: { args: ['--disable-blink-features=AutomationControlled'] } }),
  viewport: { width: 1440, height: 900 },
})
test.setTimeout(240000)

const panel = page => page.locator('aside[aria-label="Ask Slatebox"]')
const note = page => page.locator('[data-agent-starters="auto"]')

async function openBoard(page, slug) {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(`${ORIGIN}/library/${slug}?copy=1&probe=1`)
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+$/, { timeout: 120000 })
  expect(await page.evaluate(() => navigator.webdriver)).toBe(false)
  expect(await page.evaluate(() => window.Meteor?.user()?.isAnonymous ?? true)).toBe(true)
  console.log('guest:', await page.evaluate(() => window.Meteor.userId()))
  await page.getByRole('button', { name: 'Got it' }).click({ timeout: 3000 }).catch(() => {})
  // The agent's own run, said first; then its preview, said as the agent's example, with Keep beside the ask.
  await expect(note(page)).toBeVisible({ timeout: 30000 })
  const ready = page.locator('[data-agent-starters="auto"][data-ready]')
  await expect(ready).toBeVisible({ timeout: 90000 })
  await expect(ready.getByRole('heading', { name: 'The agent made an example on your board' })).toBeVisible()
  await expect(ready).toContainText('Keep changes adds it to your board. Discard puts the board back.')
  await expect(panel(page).getByText('The agent made this example for you. Keep it on your board?')).toBeVisible()
  await expect(panel(page).getByRole('button', { name: 'Keep changes' })).toBeInViewport()
  expect((await panel(page).innerText())).not.toMatch(/\bAI\b/)
  return errors
}

test('Goals & owners: the goals the example adds are in sight, and Keep keeps them', async ({ page }) => {
  const errors = await openBoard(page, 'goals-owners')
  // Every card the proposal outlines lies mostly inside the canvas left of Ask Slatebox.
  await page.waitForTimeout(1500)
  const cards = await page.evaluate(() => {
    const canvas = document.querySelector('#slateCanvas').getBoundingClientRect()
    return [...document.querySelectorAll('[data-workshop-proposed]')].map((el) => {
      const b = el.getBoundingClientRect()
      const w = Math.max(0, Math.min(b.right, canvas.right) - Math.max(b.left, canvas.left))
      const h = Math.max(0, Math.min(b.bottom, canvas.bottom) - Math.max(b.top, canvas.top))
      return { shown: b.width * b.height ? (w * h) / (b.width * b.height) : 0 }
    })
  })
  expect(cards.length).toBeGreaterThan(0)
  for (const card of cards) expect(card.shown).toBeGreaterThan(0.8)
  await panel(page).getByRole('button', { name: 'Keep changes' }).click()
  await expect(panel(page).getByText('Saved to the board.')).toBeVisible({ timeout: 30000 })
  await expect(note(page)).toHaveCount(0)
  expect(errors).toEqual([])
})

test('Sales pipeline: Discard puts the board back and the note goes', async ({ page }) => {
  const errors = await openBoard(page, 'sales-pipeline')
  await panel(page).getByRole('button', { name: 'Discard preview' }).click()
  await expect(panel(page).getByText('Discarded the preview.')).toBeVisible({ timeout: 10000 })
  await expect(page.locator('[data-workshop-proposed]')).toHaveCount(0)
  await expect(note(page)).toHaveCount(0)
  expect(errors).toEqual([])
})
