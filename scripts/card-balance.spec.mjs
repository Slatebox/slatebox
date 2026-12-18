// Every card balanced (owner 2026-12-17: "ensure all cards are well balanced", after the bottom of PROD
// /canvas/4a3f28d306 showed a bar whose X wrapped onto a line of its own, a standing team-join error and a Pro offer over
// the Made with mark).
//   H  The card page (scripts/card-balance-page.mjs: the app's own card components, drawn under jsdom with the app's theme)
//      in a real browser at 390, 600, 768, 1280 and 1550 px: for each card, the same padding left and right and top and bottom
//      (within 2 px), the close X inline on the title's first line and its glyph as far from the edge as the words are
//      from the other, title, words and actions on one left edge, the main action first, nothing overflowing, a bar one
//      row from 600 px up (a tablet's too), and equal heights in a grid with the actions pinned to the bottom. Needs no app.
//   L  On a deployed app (SLATEBOX_ORIGIN), a visitor not signed in and a signed-in member who is in a team, on a public
//      architecture slate: the bar balanced as H measures it, one row with its X inline (600, 768, 1280, 1550), no team-join
//      words, no Pro offer (no checkout was cancelled), and at most one bottom popup at 390, 600, 768, 1280 and 1550.
//      It needs no data made by hand: the slate is the spec's own (spec-public-slate.mjs: a disposable account's, made
//      public by the app's own methods), with the recipe's answer about it stood in for, because only the Slatebox GitHub
//      App on a real repository gives one. SLATEBOX_ARCH_SLATE=<share id> names a real architecture slate instead, and
//      then nothing is stood in. Every account is deleted at the end, and the run fails if one is not.
//   cd scripts && npx playwright test -c playwright.config.mjs card-balance.spec.mjs
//   (L: SLATEBOX_ORIGIN=https://test.slatebox.com …; never production: L makes an account)
// Heavy (Chromium): run through scripts/heavy-lock.sh where agents share a machine.
import { join } from 'node:path'
import { chromium, expect, test } from '@playwright/test'
import { BAR_ONE_ROW_FROM, WIDTHS, cardPageHtml, cardProblems, checkCards, measureCards } from './card-balance-check.mjs'
import { asDisposable, makePublicSlate, standInArchitecture } from './spec-public-slate.mjs'

const ORIGIN = (process.env.SLATEBOX_ORIGIN || '').replace(/\/$/, '')
const ARCH = process.env.SLATEBOX_ARCH_SLATE || ''
const SHOTS = process.env.SLATEBOX_CARD_SHOTS || ''
// LocalNetworkAccessChecks: on a local app, Chromium takes the page whose HTML L adds the bar to for a public site, and
// keeps it from its own server on this machine.
const launch = { ...(process.env.SLATEBOX_CHROMIUM ? { executablePath: process.env.SLATEBOX_CHROMIUM } : {}), args: ['--disable-features=LocalNetworkAccessChecks'] }
test.describe.configure({ mode: 'serial' })
test.setTimeout(240000)

let browser = null
let html = ''
test.beforeAll(async () => {
  browser = await chromium.launch(launch)
  html = cardPageHtml()
})
// the spec's own public slate, made by the first L test that runs
let own = null
test.afterAll(async () => {
  try { await own?.remove() } finally { await browser?.close() }
})

for (const width of WIDTHS) {
  test(`H ${width}px: every card is balanced`, async () => {
    const context = await browser.newContext({ viewport: { width, height: 1400 } })
    const page = await context.newPage()
    try {
      await page.setContent(html, { waitUntil: 'load' })
      expect(await checkCards(page, width)).toEqual([])
      if (SHOTS) await page.screenshot({ path: join(SHOTS, `cards-after-${width}.png`), fullPage: true })
    } finally {
      await context.close()
    }
  })
}

// --- L: the deployed public architecture slate --------------------------------------------------------------------

const live = () => Boolean(ORIGIN) && ['localhost', '127.0.0.1', 'test.slatebox.com'].includes(new URL(ORIGIN).hostname)
const LIVE_NEEDS = 'SLATEBOX_ORIGIN names a local app or test.slatebox.com (L makes accounts).'

/** A context on the architecture slate, and its share id: the named one, or the spec's own with the recipe's answer. */
async function archContext({ member = false } = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' })
  if (ARCH) return { context, shareId: ARCH }
  own ||= await makePublicSlate(browser, ORIGIN, 'cardbalance')
  await standInArchitecture(context, ORIGIN, { shareId: own.shareId, repo: 'Slatebox/slatebox', member })
  return { context, shareId: own.shareId }
}
// the cookie notice counts (review 2026-12-17: it showed beside the bar); waiting, it is hidden, so not counted
const BOTTOM = ['[data-pro-nudge]', '[data-arch-viewer-bar]', '[data-made-with-chip]', '[data-growth-card]:not([style*="display: none"])', '[data-cookie-notice]']
// the canvas's corner controls the bar must never lie over (review 2026-12-17: at 1280 the one-row bar covered the zoom
// pill's Fit and zoom-out, at 390 the zoom column's zoom in and out, and a member's Undo/Redo and presence pill)
const CORNER = ['.slatebox-zoom-slider', '.sb-undo-redo', '[data-corner-presence]', '[data-corner-dock-item]']
// the foot's widths: the card widths and a tablet's (600-1000 px: the bar and the corner row closest)
const FOOT_WIDTHS = [...new Set([...WIDTHS, 768])].sort((a, b) => a - b)

async function footOf(page) {
  return page.evaluate(([selectors, corner]) => {
    const shown = (el) => { const b = el.getBoundingClientRect(); const s = getComputedStyle(el); return b.width > 0 && b.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' }
    const up = selectors.filter((sel) => [...document.querySelectorAll(sel)].some(shown))
    const bar = [...document.querySelectorAll('[data-arch-viewer-bar]')].find(shown)
    const meets = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1
    const box = bar?.getBoundingClientRect()
    const covers = !box ? [] : corner.flatMap((sel) => [...document.querySelectorAll(sel)].filter(shown).filter((el) => meets(box, el.getBoundingClientRect())).map(() => sel))
    const close = bar?.querySelector('[data-sb-card-close]')
    const row = bar?.querySelector('[data-sb-card-row]')
    return {
      up,
      text: bar?.textContent || '',
      bar: bar ? (() => { const b = bar.getBoundingClientRect(); const c = close.getBoundingClientRect(); const r = row.getBoundingClientRect(); return { height: b.height, rowHeight: r.height, closeTop: c.top, rowTop: r.top, closeInBar: close.parentElement === bar } })() : null,
      pro: Boolean(document.querySelector('[data-pro-nudge]')),
      joinState: Boolean(document.querySelector('[data-arch-join-state]')),
      covers,
    }
  }, [BOTTOM, CORNER])
}

// Owner 2026-12-17: the cookie notice shows first for a first-time visitor, and the bar waits until it is answered.
async function cookieFirst(page, who) {
  const notice = page.locator('[data-cookie-notice]')
  await expect(notice, `${who}: the cookie notice shows first`).toBeVisible({ timeout: 60000 })
  await page.waitForTimeout(3000)
  const foot = await footOf(page)
  expect(foot.up, `${who}: the cookie notice alone at the foot`).toEqual(['[data-cookie-notice]'])
  await page.locator('#rcc-confirm-button').click()
  await expect(notice).toHaveCount(0)
}

// On Slatebox Cloud a visitor who has looked around is offered their own copy (ViewerCopyCard.jsx), and that card goes
// before the bar (bottom-popups.mjs saveCard): it is alone at the foot, balanced, and the bar is back once it is put away.
async function putCopyOfferAway(page, who) {
  const offer = page.locator('[data-viewer-copy-card]')
  // on Slatebox Cloud a visitor always gets it, so this check is never skipped there unsaid
  const cloud = await page.evaluate(() => window.Meteor.settings.public.edition === 'cloud')
  if (cloud && who === 'guest') await expect(offer, `${who}: the offer of a copy comes up`).toBeVisible({ timeout: 30000 })
  if (!await offer.isVisible()) return
  const foot = await footOf(page)
  expect(foot.up, `${who}: the offer of a copy alone at the foot`).toEqual([BOTTOM.find((sel) => sel.startsWith('[data-growth-card]'))])
  for (const card of await measureCards(page, '[data-viewer-copy-card]')) expect(cardProblems(card, 1280), `${who}: the offer of a copy is balanced`).toEqual([])
  await page.locator('[data-viewer-copy-dismiss]').click()
  await expect(offer).toHaveCount(0)
  await expect(page.locator('[data-arch-viewer-bar]'), `${who}: the bar is back`).toBeVisible()
}

async function checkFoot(page, who) {
  for (const width of FOOT_WIDTHS) {
    await page.setViewportSize({ width, height: 900 })
    await page.waitForTimeout(1500)
    const foot = await footOf(page)
    expect(foot.up.length, `${who} ${width}px: at most one bottom popup (${foot.up})`).toBeLessThanOrEqual(1)
    expect(foot.pro, `${who} ${width}px: no Pro offer without a cancelled checkout`).toBe(false)
    expect(foot.joinState, `${who} ${width}px: no team-join words`).toBe(false)
    expect(foot.text).not.toMatch(/another team|Leave it first/i)
    expect(foot.covers, `${who} ${width}px: the bar lies over no corner control`).toEqual([])
    expect(foot.bar, `${who} ${width}px: the bar is up (at the foot: ${foot.up.join(", ") || "nothing"})`).toBeTruthy()
    for (const card of await measureCards(page, '[data-arch-viewer-bar]')) expect(cardProblems(card, width), `${who} ${width}px: the bar is balanced`).toEqual([])
    if (foot.bar) {
      expect(foot.bar.closeInBar, `${who} ${width}px: the X is the bar's own, beside its row`).toBe(true)
      expect(Math.abs(foot.bar.closeTop - foot.bar.rowTop), `${who} ${width}px: the X on the first line`).toBeLessThanOrEqual(8)
      if (width >= BAR_ONE_ROW_FROM) expect(foot.bar.rowHeight, `${who} ${width}px: one row`).toBeLessThanOrEqual(46)
      // owner 2026-12-17: compact on a phone, one line plus an action, about 64 px at most
      if (width < 600) expect(foot.bar.height, `${who} ${width}px: a compact bar on a phone`).toBeLessThanOrEqual(64)
    }
    if (SHOTS) await page.screenshot({ path: join(SHOTS, `live-${who}-${width}.png`) })
  }
}

test('L visitor, not signed in: the cookie notice first, then the public architecture slate\'s foot is one bar, one row, no join words, no Pro offer', async () => {
  test.skip(!live(), LIVE_NEEDS)
  const { context, shareId } = await archContext()
  const page = await context.newPage()
  try {
    await page.goto(`${ORIGIN}/canvas/${shareId}?probe=1`)
    await page.waitForFunction(() => Boolean(window.Meteor), null, { timeout: 90000 })
    expect(await page.evaluate(() => window.Meteor.userId())).toBeNull()
    await cookieFirst(page, 'guest')
    await expect(page.locator('[data-arch-viewer-bar]')).toBeVisible({ timeout: 60000 })
    await page.waitForTimeout(10000) // longer than any old page-load offer waited
    await putCopyOfferAway(page, 'guest')
    await checkFoot(page, 'guest')
  } finally {
    await context.close()
  }
})

test('L member in a team: no join words, no Pro offer, one bottom popup', async () => {
  test.skip(!live(), LIVE_NEEDS)
  const { context, shareId } = await archContext({ member: true })
  const page = await context.newPage()
  try {
    await asDisposable(page, ORIGIN, 'cardbalance', { team: 'Probe cards' }, async () => {
      await page.goto(`${ORIGIN}/canvas/${shareId}?probe=1`)
      await cookieFirst(page, 'member')
      await expect(page.locator('[data-arch-viewer-bar]')).toBeVisible({ timeout: 60000 })
      await page.waitForTimeout(10000)
      await putCopyOfferAway(page, 'member')
      await checkFoot(page, 'member')
    })
  } finally {
    await context.close()
  }
})
