// Send feedback for a visitor who is not signed in, on a public slate, in a real browser (2026-12-18: the button opened
// no dialog there; it was a link to slatebox.com in a new tab, and on a phone it was not offered at all). On a public
// slate of the spec's own (spec-public-slate.mjs), each visitor in a fresh context, at 390, 600, 768 and 1280 px:
//   - the dialog's code is not loaded before it is asked for; the header's button opens it (a phone's menu: Help and
//     support > Send feedback), on the page, with no new tab;
//   - it is the one popup on screen: the cookie notice waits behind it and comes back after;
//   - its card is balanced: the same room left and right and above and below (within 2 px), the X inline with the title,
//     nothing past its edges;
//   - opening it and typing make no account.
// Then one visitor sends: they are a guest, the server takes it, the thanks shows, and the slate is still on the page.
// The guest (with what it sent: an account's feedback goes with it) and the slate's owner are deleted at the end; the
// run fails if either is not.
//   cd scripts && SLATEBOX_ORIGIN=https://test.slatebox.com npx playwright test -c playwright.config.mjs feedback-signed-out.spec.mjs
// A local app or test.slatebox.com only: it makes accounts and sends feedback. SLATEBOX_SHOTS=<dir> saves pictures.
// Heavy (Chromium): run through scripts/heavy-lock.sh where agents share a machine.
import { join } from 'node:path'
import { chromium, expect, test } from '@playwright/test'
import { FEEDBACK_WORDS } from '../web/app/imports/api/common/feedback-words.mjs'
import { deleteAccountOn } from './spec-cleanup.mjs'
import { makePublicSlate } from './spec-public-slate.mjs'

const ORIGIN = (process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911').replace(/\/$/, '')
const SHOTS = process.env.SLATEBOX_SHOTS || ''
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(new URL(ORIGIN).hostname), 'Makes accounts and sends feedback: a local app or test.slatebox.com only.')
test.describe.configure({ mode: 'serial' })
test.setTimeout(240000)

let browser = null
let slate = null
test.beforeAll(async () => {
  browser = await chromium.launch(process.env.SLATEBOX_CHROMIUM ? { executablePath: process.env.SLATEBOX_CHROMIUM } : {})
  slate = await makePublicSlate(browser, ORIGIN, 'feedback')
})
test.afterAll(async () => {
  try { await slate?.remove() } finally { await browser?.close() }
})

const userId = (page) => page.evaluate(() => window.Meteor.userId())
const dialogOf = (page) => page.locator('[data-feedback-dialog] [role="dialog"]')
// the popups over the page that a person can see now
const POPUPS = ['[data-feedback-dialog] [role="dialog"]', '[data-cookie-notice]', '[data-pro-nudge]', '[data-arch-viewer-bar]', '[data-made-with-chip]', '[data-growth-card]']
const popupsUp = (page) => page.evaluate((selectors) => selectors.filter((selector) => [...document.querySelectorAll(selector)].some((el) => {
  const box = el.getBoundingClientRect()
  return box.width > 0 && box.height > 0 && el.checkVisibility({ visibilityProperty: true, opacityProperty: true })
})), POPUPS)

async function visitor(width) {
  const context = await browser.newContext({ viewport: { width, height: 900 } })
  const page = await context.newPage()
  await page.goto(`${ORIGIN}/canvas/${slate.shareId}?probe=1`)
  await page.waitForFunction(() => Boolean(window.Meteor?.status().connected && window.slate?.v2?.nodes?.allNodes?.length), null, { timeout: 90000 })
  expect(await userId(page), 'not signed in').toBeNull()
  await expect(page.locator('[data-cookie-notice]')).toBeVisible({ timeout: 30000 })
  await page.getByRole('dialog', { name: /welcome/i }).getByRole('button', { name: 'OK' }).click({ timeout: 2500 }).catch(() => {})
  return { context, page }
}

async function openFeedback(page, width) {
  if (width < 600) {
    await page.locator('.sb-board-nav').click()
    await page.locator('#help-menu-button').click()
    await page.locator('[data-help="feedback"]').click()
  } else await page.locator('[data-feedback-button]:visible').click()
  await expect(dialogOf(page)).toBeVisible({ timeout: 20000 })
  await expect(page.locator('[data-feedback-send]').first()).toBeVisible({ timeout: 20000 })
  await page.waitForTimeout(500) // the dialog's fade, and the menu's
}

// How the dialog's card sits, in px.
const cardOf = (page) => dialogOf(page).evaluate((card) => {
  const box = (el) => el.getBoundingClientRect()
  const middle = (b) => (b.top + b.bottom) / 2
  const outer = box(card)
  const title = box(card.querySelector('#feedback-title'))
  const close = card.querySelector('[data-feedback-close]')
  const glyph = box(close.querySelector('svg'))
  const field = box(card.querySelector('[data-feedback-text]').closest('.MuiInputBase-root'))
  const buttons = [...card.querySelectorAll('.MuiDialogActions-root button')].map(box)
  return {
    words: title.left - outer.left, field: [field.left - outer.left, outer.right - field.right], glyph: outer.right - glyph.right, buttons: outer.right - Math.max(...buttons.map((b) => b.right)),
    above: title.top - outer.top, below: outer.bottom - Math.max(...buttons.map((b) => b.bottom)),
    closeOffTitle: Math.abs(middle(glyph) - middle(title)),
    window: [outer.left, document.documentElement.clientWidth - outer.right],
    overflow: card.scrollWidth > card.clientWidth + 1 || outer.left < 0 || outer.top < 0 || outer.right > innerWidth || outer.bottom > innerHeight,
  }
})

for (const width of [390, 600, 768, 1280]) {
  test(`${width}px: a visitor opens Send feedback: one balanced card, no account made`, async () => {
    const { context, page } = await visitor(width)
    try {
      const pages = context.pages().length
      const loaded = () => page.evaluate(() => performance.getEntriesByType('resource').map((entry) => entry.name).filter((name) => /dynamic-import|\/__meteor__\//.test(name)).length)
      const before = await loaded()
      await openFeedback(page, width)
      expect(await loaded(), "the dialog's code comes when it is asked for, not before").toBeGreaterThan(before)
      expect(context.pages().length, 'no new tab').toBe(pages)
      expect(await popupsUp(page), 'the one popup on screen').toEqual([POPUPS[0]])
      const card = await cardOf(page)
      if (SHOTS) await page.screenshot({ path: join(SHOTS, `feedback-${width}.png`) })
      const near = (a, b, what) => expect(Math.abs(a - b), `${what}: ${JSON.stringify(card)}`).toBeLessThanOrEqual(2)
      near(card.words, card.glyph, 'the X as far from the right as the title from the left')
      near(card.words, card.field[0], 'the title and the box on one left edge')
      near(card.field[0], card.field[1], 'the box: the same room left and right')
      near(card.words, card.buttons, 'the buttons end where the box does')
      near(card.above, card.below, 'the same room above and below')
      expect(card.closeOffTitle, 'the X centered on the title').toBeLessThanOrEqual(2)
      near(card.window[0], card.window[1], 'centered in the window')
      expect(card.overflow, 'nothing past an edge').toBe(false)
      await page.locator('[data-feedback-text]').first().fill('Only typing')
      expect(await userId(page), 'typing makes no account').toBeNull()
      await page.locator('[data-feedback-close]').click()
      await expect(dialogOf(page)).toHaveCount(0)
      await expect(page.locator('[data-cookie-notice]'), 'the cookie notice is back').toBeVisible()
    } finally {
      await context.close()
    }
  })
}

test('a visitor sends feedback: a guest from then on, the server takes it, the slate stays', async () => {
  const { context, page } = await visitor(1280)
  let gone = null
  try {
    await openFeedback(page, 1280)
    await page.locator('[data-feedback-kind="idea"]').click()
    await page.locator('[data-feedback-text]').first().fill('Browser test (feedback-signed-out.spec.mjs): please ignore.')
    // A self-hosted app (a local one) keeps it for its admin, so nothing leaves this machine; on Slatebox Cloud it goes to the team.
    const toAdmin = page.locator('[data-feedback-send="admin"]')
    const kept = await toAdmin.count() > 0
    await (kept ? toAdmin : page.locator('[data-feedback-send="slatebox"]')).click()
    await expect(page.locator('[data-feedback-sent]')).toHaveText(kept ? FEEDBACK_WORDS.thanksAdmin : FEEDBACK_WORDS.thanksSlatebox, { timeout: 30000 })
    expect(await userId(page), 'a guest now').not.toBeNull()
    if (SHOTS) await page.screenshot({ path: join(SHOTS, 'feedback-sent.png') })
    await page.locator('[data-feedback-close]').click()
    await expect(dialogOf(page)).toHaveCount(0)
    expect(new URL(page.url()).pathname).toBe(`/canvas/${slate.shareId}`)
    await page.waitForFunction(() => window.slate?.v2?.nodes?.allNodes?.length > 0, null, { timeout: 30000 })
  } finally {
    if (await userId(page).catch(() => null)) gone = await deleteAccountOn(page)
    await context.close()
  }
  expect(gone?.deleted, `the guest is deleted: ${JSON.stringify(gone)}`).toBe(true)
})
