// Agent places slice 3, in a browser: the + menu's Import rows from connected tools (import.from) and the short
// lists Import a diagram and Library > Recipes draw (PlaceList). Self-contained, no app: the real components
// (PlaceDockRows, PlaceList, IntegrationLogo) are rendered to HTML from server-shaped places.list rows, read through
// the real place-model.mjs (readEntry, placeEntries, rowLabel, rowHint, placeClick), and opened in Chromium at the
// desktop width and at 390px. On a phone every host leaves its place rows out (usePlaceItems disabled, so items is
// []): the 390px dock is drawn exactly so, with no rows.
// Run (any machine with Chromium):
//   cd scripts && NODE_OPTIONS="--import $PWD/enterprise-resolve.mjs" npx playwright test -c playwright.config.mjs places-import-rows.spec.mjs
// SLATEBOX_SHOTS: a folder for the screenshots. SLATEBOX_CHROMIUM names a Chromium executable (else Playwright's own).
import { expect, test } from '@playwright/test'
import { placeClick, placeEntries, readEntry } from '../enterprise/client/places/place-model.mjs'
import { IMPORT_ROWS, page } from './places-import-rows.harness.mjs'

const SHOTS = process.env.SLATEBOX_SHOTS || ''
test.use({ ...(process.env.SLATEBOX_CHROMIUM && { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } }) })
test.setTimeout(120000)

test('the + menu shows a connected tool\'s import ("From Canva") and a Connect row, never a tool with its own entry there', async ({ page: tab }) => {
  await tab.setViewportSize({ width: 1440, height: 900 })
  await tab.setContent(page({ phone: false }))
  const rows = tab.locator('[data-harness="dock"] [data-place-row]')
  await expect(rows).toHaveCount(2)
  await expect(rows.nth(0)).toHaveText('From Canva', { useInnerText: true })
  await expect(rows.nth(0)).toHaveAttribute('data-place-row', 'canva.canva-import')
  await expect(rows.nth(1)).toHaveText('Connect Miro', { useInnerText: true })
  await expect(rows.nth(1)).toHaveAttribute('title', 'Not connected yet')
  await expect(tab.locator('[data-place-row="zoom.zoom-meeting"]')).toHaveCount(0)
  // a Connect row has Hide beside it, as in the Present menu
  await expect(tab.locator('[data-harness="dock"] [data-place-dismiss]')).toHaveCount(1)
  await expect(tab.getByRole('button', { name: 'Hide Connect Miro' })).toHaveCount(1)
  // (inner text: the components' styles are inline <style> tags in this static render)
  // each row is a real button the keyboard reaches
  await tab.locator('[data-harness="dock"] [data-place-row]').first().focus()
  await expect(rows.nth(0)).toBeFocused()
  // what a click on each does (place-model.mjs): the picker for Canva's, Integrations for Miro's
  const read = placeEntries(IMPORT_ROWS, 'import.from')
  expect(read.map((e) => [e.id, placeClick(e)])).toEqual([['canva.canva-import', 'import'], ['zoom.zoom-meeting', 'import'], ['miroboard.miro-import', 'connect']])
  // Import a diagram's own list and Library > Recipes: words, one button each, Hide on a Connect row
  await expect(tab.locator('[data-place-list="import.from"] h3')).toHaveText('From your connected tools', { useInnerText: true })
  await expect(tab.locator('[data-place-list="import.from"] [data-place-dismiss]')).toHaveCount(1)
  await expect(tab.locator('[data-place-list="import.from"] [data-place-show-hidden]')).toHaveText(/^show 1 hidden$/i, { useInnerText: true })
  const recipes = tab.locator('[data-place-list="library.recipe"] [data-place-row]')
  await expect(recipes).toHaveCount(3)
  await expect(recipes.nth(0).getByRole('button')).toHaveText(/^set up$/i, { useInnerText: true })
  await expect(recipes.nth(2).getByRole('button', { name: 'Connect Slack', exact: true })).toHaveText(/^connect$/i, { useInnerText: true })
  expect(await tab.evaluate(() => document.body.innerText)).not.toMatch(/\bAI\b/)
  if (SHOTS) await tab.screenshot({ path: `${SHOTS}/places-import-rows-desktop.png`, fullPage: true })
})

test('390px: a phone gets no place rows (as the Present menu), and nothing runs off the screen', async ({ page: tab }) => {
  await tab.setViewportSize({ width: 390, height: 844 })
  await tab.setContent(page({ phone: true }))
  await expect(tab.locator('[data-place-row]')).toHaveCount(0)
  await expect(tab.locator('[data-place-list]')).toHaveCount(0)
  expect(await tab.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  if (SHOTS) await tab.screenshot({ path: `${SHOTS}/places-import-rows-390-phone.png`, fullPage: true })
  // the lists themselves still fit a narrow window where a host shows them (a narrow desktop window)
  await tab.setContent(page({ phone: false }))
  expect(await tab.evaluate(() => [...document.querySelectorAll('[data-place-list]')].every((el) => el.scrollWidth <= el.clientWidth + 1))).toBe(true)
  if (SHOTS) await tab.screenshot({ path: `${SHOTS}/places-import-rows-390-narrow-window.png`, fullPage: true })
})

// readEntry is the one reader: a row the server never sent the right shape for draws nothing.
test('a malformed row draws nothing', () => {
  expect(readEntry({ place: 'import.from', label: 'No id' })).toBe(null)
})
