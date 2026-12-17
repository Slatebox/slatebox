// Every card balanced (owner 2026-12-17: "ensure all cards are well balanced", after the bottom of PROD
// /canvas/4a3f28d306 showed a bar whose X wrapped onto a line of its own, a standing team-join error and a Pro offer over
// the Made with mark).
//   H  The card page (scripts/card-balance-page.mjs: the app's own card components, drawn under jsdom with the app's theme)
//      in a real browser at 390, 1280 and 1550 px: for each card, the same padding left and right and top and bottom
//      (within 2 px), the close X inline on the title's first line and its glyph as far from the edge as the words are
//      from the other, title, words and actions on one left edge, the main action first, nothing overflowing, a bar one
//      row from 1280 px up, and equal heights in a grid with the actions pinned to the bottom. Needs no app.
//   L  On a deployed app (SLATEBOX_ORIGIN, SLATEBOX_ARCH_SLATE: a public architecture slate's share id), a guest and a
//      signed-in member who is in a team: the bar one row with its X inline (1280, 1550), no team-join words, no Pro
//      offer (no checkout was cancelled), and at most one bottom popup at 390, 1280 and 1550. The member is a disposable
//      account, deleted at the end.
//   cd scripts && npx playwright test -c playwright.config.mjs card-balance.spec.mjs
//   (L: SLATEBOX_ORIGIN=https://test.slatebox.com SLATEBOX_ARCH_SLATE=<share id> …; never production: L makes an account)
// Heavy (Chromium): run through scripts/heavy-lock.sh where agents share a machine.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomBytes } from 'node:crypto'
import { chromium, expect, test } from '@playwright/test'

const WIDTHS = [390, 1280, 1550]
const ORIGIN = (process.env.SLATEBOX_ORIGIN || '').replace(/\/$/, '')
const ARCH = process.env.SLATEBOX_ARCH_SLATE || ''
const SHOTS = process.env.SLATEBOX_CARD_SHOTS || ''
const launch = process.env.SLATEBOX_CHROMIUM ? { executablePath: process.env.SLATEBOX_CHROMIUM } : {}
test.describe.configure({ mode: 'serial' })
test.setTimeout(240000)

let browser = null
let html = ''
test.beforeAll(async () => {
  browser = await chromium.launch(launch)
  const out = join(mkdtempSync(join(tmpdir(), 'card-balance-')), 'cards.html')
  execFileSync(process.execPath, [fileURLToPath(new URL('./card-balance-page.mjs', import.meta.url)), out], { stdio: 'pipe' })
  html = readFileSync(out, 'utf8')
})
test.afterAll(async () => { await browser?.close() })

// What one card measures to, in the page (all px, viewport coordinates).
function measure(card) {
  const r = (el) => el.getBoundingClientRect()
  const cs = getComputedStyle(card)
  const box = r(card)
  const px = (v) => parseFloat(v) || 0
  const inner = { left: box.left + px(cs.borderLeftWidth), right: box.right - px(cs.borderRightWidth), top: box.top + px(cs.borderTopWidth), bottom: box.bottom - px(cs.borderBottomWidth) }
  const close = card.querySelector('[data-sb-card-close]')
  const glyph = close?.querySelector('svg')
  // the first line of the title (or the bar's first words): a range over its text
  const titleEl = card.querySelector('[data-sb-card-title]') || card.querySelector('[data-sb-card-row] > :first-child')
  let firstLine = null
  if (titleEl) {
    const range = document.createRange()
    range.selectNodeContents(titleEl)
    const rects = [...range.getClientRects()].filter((x) => x.width > 0 && x.height > 0)
    if (rects.length) {
      const top = Math.min(...rects.map((x) => x.top))
      const line = rects.filter((x) => x.top < top + 4)
      firstLine = { top, bottom: Math.max(...line.map((x) => x.bottom)), left: Math.min(...rects.map((x) => x.left)) }
    }
  }
  const lefts = []
  for (const sel of ['[data-sb-card-title]', '[data-sb-card-body]', '[data-sb-card-actions] > :first-child', '[data-sb-card-row] > :first-child']) {
    const el = card.querySelector(sel)
    if (el && r(el).width > 0) lefts.push(Math.round(r(el).left))
  }
  // everything inside, for the bottom edge: the lowest child box
  const kids = [...card.querySelectorAll('*')].filter((el) => r(el).width > 0 && getComputedStyle(el).position !== 'absolute')
  const contentBottom = Math.max(...kids.map((el) => r(el).bottom))
  const contentTop = Math.min(...kids.map((el) => r(el).top))
  const actions = [...card.querySelectorAll('[data-sb-card-actions] button, [data-sb-card-actions] a')].map((b) => ({ text: b.textContent.trim(), contained: /MuiButton-contained/.test(b.className) }))
  return {
    kind: card.getAttribute('data-sb-card') || card.id, variant: card.getAttribute('data-sb-card-variant'),
    box: { left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width, height: box.height },
    pad: { left: px(cs.paddingLeft), right: px(cs.paddingRight), top: px(cs.paddingTop), bottom: px(cs.paddingBottom) },
    gaps: { top: contentTop - inner.top, bottom: inner.bottom - contentBottom, left: lefts.length ? Math.min(...lefts) - inner.left : null, right: glyph ? inner.right - r(glyph).right : null },
    close: close ? { inRow: close.parentElement === card || close.parentElement?.hasAttribute('data-sb-card-head'), top: r(close).top, bottom: r(close).bottom, glyphMid: (r(glyph).top + r(glyph).bottom) / 2, right: r(close).right } : null,
    firstLine, lefts, actions,
    overflow: card.scrollWidth > card.clientWidth + 1 || box.right > window.innerWidth + 0.5 || box.left < -0.5,
    rowHeight: card.querySelector('[data-sb-card-row]') ? r(card.querySelector('[data-sb-card-row]')).height : null,
  }
}

for (const width of WIDTHS) {
  test(`H ${width}px: every card is balanced`, async () => {
    const context = await browser.newContext({ viewport: { width, height: 1400 } })
    const page = await context.newPage()
    try {
      await page.setContent(html, { waitUntil: 'load' })
      const cards = await page.locator('[data-sb-card]').evaluateAll((els, fn) => els.map((el) => new Function(`return (${fn})`)()(el)), measure.toString())
      const kinds = cards.map((c) => c.kind)
      for (const k of ['arch-bar', 'pro-offer', 'own-slate', 'joiner-keep', 'grid-card']) expect(kinds, `the page draws ${k}`).toContain(k)
      expect(kinds.filter((k) => k === 'arch-bar').length, 'the app\'s bar and the server\'s').toBe(2)
      for (const c of cards) {
        const at = `${c.kind} at ${width}px`
        expect(c.overflow, `${at}: nothing past its edges or the window`).toBe(false)
        expect(c.pad.left, `${at}: padding left = right`).toBe(c.pad.right)
        expect(Math.abs(c.pad.top - c.pad.bottom), `${at}: padding top ~ bottom`).toBeLessThanOrEqual(2)
        // the words start where the padding ends, and the X's glyph sits as far in from the right
        if (c.gaps.left !== null) expect(Math.abs(c.gaps.left - c.pad.left), `${at}: words on the padding's edge`).toBeLessThanOrEqual(1)
        if (c.gaps.right !== null) expect(Math.abs(c.gaps.right - c.pad.right), `${at}: the X's glyph as far in as the words (${c.gaps.right} vs ${c.pad.right})`).toBeLessThanOrEqual(2)
        expect(Math.abs(c.gaps.top - c.gaps.bottom), `${at}: as much room above the content as below (${c.gaps.top} vs ${c.gaps.bottom})`).toBeLessThanOrEqual(2)
        // one left edge for the title, the words and the actions
        expect(Math.max(...c.lefts) - Math.min(...c.lefts), `${at}: one left edge ${c.lefts}`).toBeLessThanOrEqual(1)
        if (c.close) {
          expect(c.close.inRow, `${at}: the X is in the title row`).toBe(true)
          expect(c.firstLine, `${at}: a title line`).toBeTruthy()
          // inline: on the title's first line, centered on it
          expect(c.close.top, `${at}: the X starts on the first line`).toBeLessThan(c.firstLine.bottom)
          expect(Math.abs(c.close.glyphMid - (c.firstLine.top + c.firstLine.bottom) / 2), `${at}: the X centered on the first line`).toBeLessThanOrEqual(c.variant === 'bar' ? 6 : 2)
        }
        if (c.actions.length > 1) expect(c.actions[0].contained, `${at}: the main action first (${c.actions.map((a) => a.text)})`).toBe(true)
        // a bar is one row where the window has room
        if (c.variant === 'bar' && width >= 1280) expect(c.rowHeight, `${at}: one row`).toBeLessThanOrEqual(46)
      }
      // a grid's cards: one height, the actions on one line at the bottom
      const grid = await page.locator('[data-grid] [data-sb-card]').evaluateAll((els) => els.map((el) => {
        const b = el.getBoundingClientRect()
        const a = el.querySelector('[data-sb-card-actions]').getBoundingClientRect()
        return { top: b.top, height: b.height, actionsBottom: a.bottom, bottom: b.bottom }
      }))
      const rows = new Map()
      for (const g of grid) rows.set(Math.round(g.top), [...(rows.get(Math.round(g.top)) || []), g])
      for (const row of rows.values()) {
        expect(new Set(row.map((g) => Math.round(g.height))).size, `${width}px: one height in a grid row`).toBe(1)
        expect(new Set(row.map((g) => Math.round(g.actionsBottom))).size, `${width}px: the actions pinned to the bottom`).toBe(1)
      }
      if (SHOTS) await page.screenshot({ path: join(SHOTS, `cards-after-${width}.png`), fullPage: true })
    } finally {
      await context.close()
    }
  })
}

// --- L: the deployed public architecture slate --------------------------------------------------------------------

const live = () => {
  if (!ORIGIN || !ARCH) return false
  return ['localhost', '127.0.0.1', 'test.slatebox.com'].includes(new URL(ORIGIN).hostname)
}
const BOTTOM = ['[data-pro-nudge]', '[data-arch-viewer-bar]', '[data-made-with-chip]', '[data-growth-card]:not([style*="display: none"])']

async function footOf(page) {
  return page.evaluate((selectors) => {
    const shown = (el) => { const b = el.getBoundingClientRect(); const s = getComputedStyle(el); return b.width > 0 && b.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' }
    const up = selectors.filter((sel) => [...document.querySelectorAll(sel)].some(shown))
    const bar = [...document.querySelectorAll('[data-arch-viewer-bar]')].find(shown)
    const close = bar?.querySelector('[data-sb-card-close]')
    const row = bar?.querySelector('[data-sb-card-row]')
    return {
      up,
      text: bar?.textContent || '',
      bar: bar ? (() => { const b = bar.getBoundingClientRect(); const c = close.getBoundingClientRect(); const r = row.getBoundingClientRect(); return { height: b.height, rowHeight: r.height, closeTop: c.top, rowTop: r.top, closeInBar: close.parentElement === bar } })() : null,
      pro: Boolean(document.querySelector('[data-pro-nudge]')),
      joinState: Boolean(document.querySelector('[data-arch-join-state]')),
    }
  }, BOTTOM)
}

async function checkFoot(page, who) {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 })
    await page.waitForTimeout(1500)
    const foot = await footOf(page)
    expect(foot.up.length, `${who} ${width}px: at most one bottom popup (${foot.up})`).toBeLessThanOrEqual(1)
    expect(foot.pro, `${who} ${width}px: no Pro offer without a cancelled checkout`).toBe(false)
    expect(foot.joinState, `${who} ${width}px: no team-join words`).toBe(false)
    expect(foot.text).not.toMatch(/another team|Leave it first/i)
    if (foot.bar) {
      expect(foot.bar.closeInBar, `${who} ${width}px: the X is the bar's own, beside its row`).toBe(true)
      expect(Math.abs(foot.bar.closeTop - foot.bar.rowTop), `${who} ${width}px: the X on the first line`).toBeLessThanOrEqual(8)
      if (width >= 1280) expect(foot.bar.rowHeight, `${who} ${width}px: one row`).toBeLessThanOrEqual(46)
    }
    if (SHOTS) await page.screenshot({ path: join(SHOTS, `live-${who}-${width}.png`) })
  }
}

test('L guest: the public architecture slate\'s foot is one bar, one row, no join words, no Pro offer', async () => {
  test.skip(!live(), 'SLATEBOX_ORIGIN (local or test) and SLATEBOX_ARCH_SLATE name a public architecture slate.')
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const page = await context.newPage()
  try {
    await page.goto(`${ORIGIN}/canvas/${ARCH}?probe=1`)
    await page.waitForFunction(() => Boolean(window.Meteor), null, { timeout: 90000 })
    expect(await page.evaluate(() => window.Meteor.userId())).toBeNull()
    await expect(page.locator('[data-arch-viewer-bar]')).toBeVisible({ timeout: 60000 })
    await page.waitForTimeout(10000) // longer than any old page-load offer waited
    await checkFoot(page, 'guest')
  } finally {
    await context.close()
  }
})

test('L member in a team: no join words, no Pro offer, one bottom popup', async () => {
  test.skip(!live(), 'SLATEBOX_ORIGIN (local or test) and SLATEBOX_ARCH_SLATE name a public architecture slate.')
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const page = await context.newPage()
  const call = (method, ...args) => page.evaluate(async ([m, a]) => { try { return await window.Meteor.callAsync(m, ...a) } catch (e) { return { thrown: true, error: e.error } } }, [method, args])
  try {
    await page.goto(`${ORIGIN}/login?probe=1`)
    await page.waitForFunction(() => Boolean(window.Meteor && window.Accounts), null, { timeout: 90000 })
    const email = `cardbalance-${randomBytes(4).toString('hex')}@example.com`
    const password = randomBytes(18).toString('base64url')
    await page.evaluate(({ e, p }) => new Promise((resolve, reject) => window.Accounts.createUser({ email: e, password: p, profile: { firstName: 'Probe', lastName: 'Cards' } }, (err) => (err ? reject(err) : resolve()))), { e: email, p: password })
    await page.waitForFunction(() => Boolean(window.Meteor.userId()), null, { timeout: 30000 })
    expect((await call('organizations.create', { name: `Probe cards ${randomBytes(3).toString('hex')}` }))?.thrown).toBeFalsy()
    await page.goto(`${ORIGIN}/canvas/${ARCH}?probe=1`)
    await expect(page.locator('[data-arch-viewer-bar]')).toBeVisible({ timeout: 60000 })
    await page.waitForTimeout(10000)
    await checkFoot(page, 'member')
  } finally {
    const user = await page.evaluate(() => window.Meteor?.user?.()).catch(() => null)
    if (user?.orgId && user.isOrgOwner) await call('organizations.delete').catch(() => {})
    if (user) await call('users.delete', {}).catch(() => {})
    await context.close()
  }
})
