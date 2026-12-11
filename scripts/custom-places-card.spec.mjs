// Agent places, the confirm slice, in a browser: a custom agent's suggested places card (PlaceSuggestionsCard) in Ask
// Slatebox's column and on the Integrations sheet, at 390px (a phone) and at a desktop width. Self-contained, no app:
// the real component rendered to HTML from places.suggested-shaped data (custom-places-card.harness.mjs).
// Run (any machine with Chromium):
//   cd scripts && NODE_OPTIONS="--import $PWD/one-engine.mjs --import $PWD/enterprise-resolve.mjs" npx playwright test -c playwright.config.mjs custom-places-card.spec.mjs
// SLATEBOX_SHOTS: a folder for the screenshots. SLATEBOX_CHROMIUM names a Chromium executable (else Playwright's own).
import { expect, test } from '@playwright/test'
import { page } from './custom-places-card.harness.mjs'

const SHOTS = process.env.SLATEBOX_SHOTS || ''
test.use({ ...(process.env.SLATEBOX_CHROMIUM && { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } }) })
test.setTimeout(120000)

async function fits(tab) {
  // nothing runs off the screen, and no card's text is cut off sideways
  expect(await tab.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  expect(await tab.evaluate(() => [...document.querySelectorAll('[data-place-suggestions]')].every((el) => el.scrollWidth <= el.clientWidth + 1))).toBe(true)
  // every button and tick is on the screen, big enough to tap, and none overlap
  const boxes = await tab.evaluate(() => [...document.querySelectorAll('[data-place-suggestions] button, [data-place-suggestions] input[type=checkbox]')].map((el) => {
    const target = el.tagName === 'INPUT' ? el.parentElement : el
    const r = target.getBoundingClientRect()
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: r.width, h: r.height, name: target.textContent || el.getAttribute('data-place-suggestion-tick') }
  }))
  expect(boxes.length).toBeGreaterThan(0)
  const width = await tab.evaluate(() => window.innerWidth)
  for (const b of boxes) {
    expect(b.left, b.name).toBeGreaterThanOrEqual(0)
    expect(b.right, b.name).toBeLessThanOrEqual(width)
    expect(b.h, b.name).toBeGreaterThanOrEqual(30)
  }
  for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) {
    const overlap = a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1
    expect(overlap, `${a.name} / ${b.name}`).toBe(false)
  }
}

for (const [name, size] of [['390', { width: 390, height: 844 }], ['desktop', { width: 1280, height: 900 }]]) {
  test(`${name}: the confirm card lists each place ticked, with Keep all and Not now, and it fits`, async ({ page: tab }) => {
    await tab.setViewportSize(size)
    await tab.setContent(page())
    const chat = tab.locator('[data-harness="chat"] [data-place-suggestions]')
    await expect(chat.getByRole('heading', { name: 'Show Acme Research Workspace in your menus?' })).toBeVisible()
    await expect(chat.locator('[data-place-suggestion-tick]')).toHaveCount(4)
    for (const tick of await chat.locator('[data-place-suggestion-tick]').all()) await expect(tick).toBeChecked()
    await expect(chat.getByRole('button', { name: 'Keep all' })).toBeVisible()
    await expect(chat.getByRole('button', { name: 'Not now' })).toBeVisible()
    await expect(chat).toContainText('Present menu')
    await expect(chat).toContainText('Export > Save to')
    await expect(chat).toContainText('Nothing shows there until you keep them.')
    // the Integrations sheet: still to answer, what it shows in (Remove), what was answered Not now (Show here)
    const sheet = tab.locator('[data-harness="sheet"] [data-place-suggestions]')
    await expect(sheet.locator('[data-place-suggestion-tick]')).toHaveCount(2)
    await expect(sheet.getByRole('button', { name: 'Remove from Present menu' })).toBeVisible()
    await expect(sheet.getByRole('button', { name: 'Show in Export > Save to' })).toBeVisible()
    await expect(sheet.getByRole('status')).toContainText('Kept.')
    expect(await tab.evaluate(() => document.body.innerText)).not.toMatch(/\bAI\b/)
    await fits(tab)
    if (SHOTS) await tab.screenshot({ path: `${SHOTS}/custom-places-card-${name}.png`, fullPage: true })
  })
}
