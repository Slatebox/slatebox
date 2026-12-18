// The library's pictures and Pros and cons in a real browser (owner 2026-12-02 on /library: "pro con seems like it
// should be a smart component? and the others maybe have rogue nodes in them?"):
//   - every card's picture on the Slates and Smart components tabs is fitted to what it shows: the drawn content is
//     centred in its card and fills a sane part of it (the threat model, CRA and FDA slates drew as a small picture in
//     the bottom-right corner, fitted to a frame stretched to the canvas origin by the lines' arrowhead markers);
//   - the Slates tab no longer lists "Pro/Con Analysis": it is the Pros and cons smart component, whose picture says
//     which way it leans;
//   - a visitor adds Pros and cons to a new slate: the board weighs Pros against Cons, with Criteria and Costs, and
//     says its lean on the canvas. The guest it made is deleted at the end ("cleanup:" line).
// Fresh context per test, no login token asserted first (AGENTS.md session-reuse hazard); traffic marked probe=1 and with
// the browser's own user agent plus " slatebox-probe/1" (never a spoofed one: the service worker).
//   cd scripts && SLATEBOX_ORIGIN=https://test.slatebox.com npx playwright test -c playwright.config.mjs library-clean.spec.mjs
// SLATEBOX_SHOTS names a folder for screenshots.
import { expect, test } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const SHOTS = process.env.SLATEBOX_SHOTS || ''
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
test.use({ ...(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : { channel: 'chrome' }), viewport: { width: 1440, height: 1000 } })
test.setTimeout(180000)

const shot = (page, name) => (SHOTS ? page.screenshot({ path: join(SHOTS, name + '.png') }) : null)

/** A fresh context whose user agent is the browser's own, marked as our probe. */
async function probePage(browser) {
  const scratch = await browser.newPage()
  const real = await scratch.evaluate(() => navigator.userAgent)
  await scratch.close()
  const context = await browser.newContext({ userAgent: real.replace('HeadlessChrome', 'Chrome') + ' slatebox-probe/1', viewport: { width: 1440, height: 1000 } })
  return { context, page: await context.newPage() }
}

/** No login token and no user: a true visitor (or fails the test before it starts). */
async function assertVisitor(page) {
  await page.evaluate(() => { localStorage.removeItem('Meteor.loginToken'); localStorage.removeItem('meteor_token') })
  await page.reload()
  await page.waitForFunction(() => window.Package?.meteor?.Meteor?.status?.().connected)
  expect(await page.evaluate(() => localStorage.getItem('Meteor.loginToken'))).toBeNull()
  expect(await page.evaluate(() => window.Package.meteor.Meteor.userId())).toBeNull()
}

/**
 * Each drawn card picture: its box, and the box of what is drawn in it (every shape outside defs, markers, clips,
 * masks, patterns and gradients, with a size), both in page pixels, clipped to the card.
 */
const pictures = page => page.evaluate(() => [...document.querySelectorAll('[data-library-still][data-state="drawn"]')].map((el) => {
  const card = el.getBoundingClientRect()
  let x = Infinity, y = Infinity, r = -Infinity, b = -Infinity
  for (const shape of el.querySelectorAll('svg rect, svg text, svg path, svg image, svg circle, svg ellipse, svg line, svg polygon, svg polyline, svg foreignObject')) {
    if (shape.closest('defs, marker, clipPath, mask, pattern, symbol, linearGradient, radialGradient, filter')) continue
    if (shape.closest('[display="none"], [visibility="hidden"]')) continue
    const box = shape.getBoundingClientRect()
    if (!box.width && !box.height) continue
    // The canvas's own backdrop fills the card: not content.
    if (box.width >= card.width - 1 && box.height >= card.height - 1) continue
    x = Math.min(x, box.left); y = Math.min(y, box.top); r = Math.max(r, box.right); b = Math.max(b, box.bottom)
  }
  x = Math.max(x, card.left); y = Math.max(y, card.top); r = Math.min(r, card.right); b = Math.min(b, card.bottom)
  const width = r - x, height = b - y
  return {
    id: el.dataset.libraryStill, card: { width: card.width, height: card.height },
    fill: Math.max(width / card.width, height / card.height),
    offset: { x: (x + width / 2 - (card.left + card.width / 2)) / card.width, y: (y + height / 2 - (card.top + card.height / 2)) / card.height },
    words: [...el.querySelectorAll('svg text')].map(t => t.textContent).join(' '),
  }
}))

async function drawAll(page) {
  // Pictures draw as they near the viewport: scroll the whole list past once.
  for (let i = 0; i < 12; i++) { await page.mouse.wheel(0, 700); await page.waitForTimeout(400) }
  await page.evaluate(() => window.scrollTo(0, 0))
  await expect.poll(() => page.locator('[data-library-still][data-state="waiting"]').count(), { timeout: 60000 }).toBe(0)
}

function assertFitted(found) {
  expect(found.length).toBeGreaterThan(0)
  for (const picture of found) {
    // Fitted: the content reaches across most of the card one way (a wide slate is short, a tall one narrow) …
    expect([picture.id, picture.fill >= 0.55]).toEqual([picture.id, true])
    // … and sits in its middle, never pushed to a corner.
    expect([picture.id, Math.abs(picture.offset.x) <= 0.12, Math.abs(picture.offset.y) <= 0.12]).toEqual([picture.id, true, true])
  }
}

test('every card picture on the Slates and Smart components tabs is centred and fills its card', async ({ browser }) => {
  const { context, page } = await probePage(browser)
  try {
    await page.goto(ORIGIN + '/library?probe=1')
    await assertVisitor(page)
    await page.getByRole('tab', { name: /^Slates/ }).click()
    await expect(page).toHaveURL(/kind=slate/)
    await expect(page.locator('[data-library-still][data-state="drawn"]').first()).toBeVisible({ timeout: 60000 })
    await drawAll(page)
    await shot(page, 'after-library-slates-1440')
    const slates = await pictures(page)
    console.log('slates:', JSON.stringify(slates.map(({ id, fill, offset }) => ({ id, fill: +fill.toFixed(2), x: +offset.x.toFixed(2), y: +offset.y.toFixed(2) }))))
    assertFitted(slates)
    // The three security slates are among them, and the Pro/Con Analysis slate is not: it is a smart component now.
    for (const id of ['builtin-slate-threat-model-data-flow-diagram', 'builtin-slate-eu-cyber-resilience-act-annex-vii', 'builtin-slate-fda-premarket-security-architecture-views']) {
      expect(slates.map(picture => picture.id)).toContain(id)
    }
    await expect(page.locator('[data-library-card]').filter({ hasText: 'Pro/Con Analysis' })).toHaveCount(0)

    await page.getByRole('tab', { name: /^Smart components/ }).click()
    await expect(page).toHaveURL(/kind=component/)
    await expect(page.locator('[data-library-card="pros-cons"]')).toBeVisible({ timeout: 60000 })
    await drawAll(page)
    await shot(page, 'after-library-components-1440')
    const boards = await pictures(page)
    assertFitted(boards)
    const prosCons = boards.find(picture => picture.id === 'builtin-pros-cons')
    expect(prosCons.words).toContain('Leans Pros, 4 to 2')
    for (const lane of ['Pros', 'Cons', 'Criteria', 'Costs']) expect(prosCons.words).toContain(lane)
  } finally {
    await context.close()
  }
})

test('a visitor adds Pros and cons to a new slate: Pros weigh against Cons, and the board says its lean', async ({ browser }) => {
  const { context, page } = await probePage(browser)
  let guest = null
  try {
    await page.goto(ORIGIN + '/library?probe=1')
    await assertVisitor(page)
    await page.goto(ORIGIN + '/library/pros-cons')
    await expect(page.getByRole('heading', { name: 'Pros and cons', level: 1 })).toBeVisible()
    await expect(page.locator('[data-library-still="builtin-pros-cons"][data-state="drawn"]')).toBeVisible({ timeout: 60000 })
    await shot(page, 'after-item-pros-cons-1440')
    await page.locator('[data-library-use]').click()
    await page.locator('[data-add-target="new"]').click()
    await page.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 60000 })
    await page.waitForSelector('[data-board-layer]', { timeout: 60000 })
    guest = await page.evaluate(() => window.Package.meteor.Meteor.userId())
    const shareId = new URL(page.url()).pathname.split('/')[2]
    const board = await page.evaluate(async id => (await window.Package.meteor.Meteor.callAsync('slates.open', { shareId: id }))?.slateBase?.creative?.model?.workshop ?? null, shareId)
    expect(board.lanes.map(lane => lane.label)).toEqual(['Pros', 'Cons', 'Criteria', 'Costs'])
    expect(board.weigh).toEqual({ for: 'pros', against: 'cons' })
    // The canvas draws the lean as the board's first legend chip, and the weighed columns' counters.
    await expect(page.locator('#slateCanvas svg text').filter({ hasText: /^Leans Pros, 4 to 2$/ }).first()).toBeAttached({ timeout: 30000 })
    await expect(page.locator('#slateCanvas svg text').filter({ hasText: /^\+4$/ }).first()).toBeAttached()
    await shot(page, 'after-canvas-pros-cons-1440')
  } finally {
    if (guest) {
      const deleted = await page.evaluate(() => window.Package.meteor.Meteor.callAsync('users.delete').then((answer) => answer === true, () => false)).catch(() => false)
      console.log('cleanup:', JSON.stringify({ guest, deleted }))
    }
    await context.close()
  }
})
