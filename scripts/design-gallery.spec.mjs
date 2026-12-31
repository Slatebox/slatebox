// Looking through the finished pages, walked as a person walks it (Order S-4): from the start page, from the library and by saying
// "Show me your newsletters" on a slate. No agent is bound here, and none is needed: a press lays the page out on the server.
//   cd scripts && SLATEBOX_ORIGIN=... npx playwright test design-gallery.spec.mjs
// SLATEBOX_WIDTH=390 walks it on a phone. SLATEBOX_SHOTS=<folder> keeps a picture of each step. Needs the design studio on (SLATEBOX_DESIGN=1).
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

deleteDisposableAccounts(test)
const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911', SHOTS = process.env.SLATEBOX_SHOTS, PHONE = process.env.SLATEBOX_WIDTH === '390', TAG = PHONE ? '390' : '1440'
test.use({ ...(PHONE ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport: { width: 1440, height: 900 } }), actionTimeout: 30000 })
test.setTimeout(300000)

const shot = async (page, name, wait = 900) => { if (SHOTS) { await page.waitForTimeout(wait); await page.screenshot({ path: `${SHOTS}/gallery-${name}-${TAG}.png` }) } }
const press = (locator) => (PHONE ? locator.tap() : locator.click())
const watch = (page) => { const seen = { errors: [], pictures: [], made: [] }; page.on('pageerror', (error) => seen.errors.push(error.message)); page.on('request', (request) => { if (/\/finished\//.test(request.url())) seen.pictures.push(request.url()) }); return seen }
const quiet = async (page) => { const ok = page.getByRole('button', { name: 'Got it' }).first(); if (await ok.isVisible().catch(() => false)) await press(ok).catch(() => {}) }
const onCanvas = async (page) => {
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 120000 })
  await expect(page.locator('#slateCanvas svg[viewBox]').first()).toBeVisible({ timeout: 120000 })
  await page.waitForFunction(() => window.slate?.v2?.getAllNodes, null, { timeout: 60000 })
}
const notes = (page) => page.evaluate(() => window.slate.v2.getAllNodes().map(({ options: o }) => ({ id: o.id, text: String(o.text ?? '').replace(/\s+/g, ' ').trim(), page: o.page ?? null })))
const pagesOf = async (page) => (await notes(page)).filter((one) => one.page).length
const words = async (page) => (await notes(page)).map(({ text }) => text).filter(Boolean).join(' | ')
const card = (page, id) => page.locator(`[data-ready-page="${id}"]`).first()
/** Every picture in sight has come, and nothing is wider than the window. */
async function whole(page) {
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('[data-ready-picture]')].filter((img) => { const box = img.getBoundingClientRect(); return box.top < innerHeight && box.bottom > 0 }).every((img) => img.complete && img.naturalWidth > 0)), { timeout: 30000 }).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'no sideways scroll').toBeLessThanOrEqual(0)
}

test('the start page: look through them, by family, and open one', async ({ page }) => {
  const seen = watch(page)
  await page.goto(`${ORIGIN}/new`)
  const look = page.locator('[data-start-look]')
  await expect(look).toBeVisible({ timeout: 60000 })
  await quiet(page)
  await page.waitForTimeout(1500)
  expect(seen.pictures, 'no picture of a page comes with the start page').toEqual([])
  await shot(page, '1-door')
  await press(look)
  await expect(card(page, 'news/hillside')).toBeVisible()
  await whole(page)
  await shot(page, '2-newsletters')
  await press(page.locator('[data-ready-family="invite"]'))
  await expect(card(page, 'invite/sprig')).toBeVisible()
  await whole(page)
  await shot(page, '3-invitations')
  for (const [family, one] of [['business', 'business/the-trade'], ['resume', 'resume/clear-line']]) {
    await press(page.locator(`[data-ready-family="${family}"]`))
    await expect(card(page, one)).toBeVisible()
    await whole(page)
    await shot(page, `3-${family}`)
  }
  await press(page.locator('[data-ready-family="news"]'))
  await press(card(page, 'news/hillside'))
  await onCanvas(page)
  await expect.poll(() => pagesOf(page), { timeout: 60000 }).toBe(1)
  expect(await words(page)).toMatch(/Your Newsletter/)
  await quiet(page)
  await shot(page, '4-opened', 2500)
  expect(seen.errors).toEqual([])
})

test('the start page reads "show me your menus", and words typed first go on the page', async ({ page }) => {
  const seen = watch(page), text = page.locator('textarea[data-first-text]')
  await page.goto(`${ORIGIN}/new`)
  await expect(text).toBeVisible({ timeout: 60000 })
  await quiet(page)
  await text.fill('show me your menus')
  await text.press('Enter')
  await expect(card(page, 'list/bistro')).toBeVisible()
  await shot(page, '5-menus')
  await press(page.locator('[data-ready-family="event"]'))
  await text.fill('Summer fair, Saturday June 6, 2 pm, Mill Lane Park')
  await press(card(page, 'event/over-the-hill'))
  await onCanvas(page)
  await expect.poll(() => words(page), { timeout: 60000 }).toMatch(/summer fair/i)
  expect(await words(page)).toMatch(/June 6.*Mill Lane Park|Mill Lane Park.*June 6/i)
  await shot(page, '6-worded', 2500)
  expect(seen.errors).toEqual([])
})

test('the library has them under Designs', async ({ page }) => {
  const seen = watch(page)
  await page.goto(`${ORIGIN}/library`)
  const tab = page.getByRole('tab', { name: 'Designs' })
  await expect(tab).toBeVisible({ timeout: 60000 })
  await quiet(page)
  await press(tab)
  await expect(card(page, 'news/hillside')).toBeVisible()
  await whole(page)
  await shot(page, '7-library')
  await press(page.locator('[data-ready-family="cover"]'))
  await press(card(page, 'cover/form'))
  await onCanvas(page)
  await expect.poll(() => pagesOf(page), { timeout: 60000 }).toBe(1)
  await shot(page, '8-cover', 2500)
  expect(seen.errors).toEqual([])
})

test('"Show me your newsletters" on a slate: a press puts one there, and Undo takes it off', async ({ page }) => {
  const seen = watch(page)
  await page.goto(`${ORIGIN}/new?empty=1`)
  await onCanvas(page)
  await quiet(page)
  const field = page.locator('form[aria-label="Message Slatebox"] textarea:not([aria-hidden])').first()
  if (!(await field.isVisible())) await press(page.locator('[data-conversation-toggle]').first())
  await expect(field).toBeEnabled({ timeout: 90000 })
  await field.fill('Show me your newsletters')
  await field.press('Enter')
  const shown = page.locator('[data-chat-card="ready"]')
  await expect(shown).toBeVisible({ timeout: 60000 })
  await whole(page)
  await shot(page, '9-chat')
  await press(shown.locator('[data-ready-page="news/cut-paper"]'))
  await expect.poll(() => pagesOf(page), { timeout: 60000 }).toBe(1)
  await expect(page.locator('aside[aria-label="Ask Slatebox"]')).toContainText(/sample/i)
  await shot(page, '10-put', 2500)
  if (!PHONE) {
    await page.evaluate(() => document.activeElement?.blur())
    await page.locator('[aria-label^="Undo"]').first().click()
    await expect.poll(() => pagesOf(page), { timeout: 30000 }).toBe(0)
  }
  expect(seen.errors).toEqual([])
})
