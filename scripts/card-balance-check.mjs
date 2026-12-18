// The card-balance checks (owner 2026-12-17: "ensure all cards are well balanced"), shared by
// scripts/card-balance.spec.mjs and this file's own runner (the Mac's Playwright test runner hangs on Node 26 at
// 1.51; the library does not):
//   node scripts/card-balance-check.mjs [shots dir]      the card page at 390, 600, 768, 1280 and 1550 px, in Chromium
// Each check answers a list of problems, empty when every card is balanced.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

// 768: a tablet (2026-12-18: the architecture bar wrapped onto two lines there, 86 px); 600: the narrowest tablet, where
// the bar's one row is tightest (2026-12-18: Request to join a team with a long name ran past the bar's edge there)
export const WIDTHS = [390, 600, 768, 1280, 1550]
/** From this width up a bar is one row (a tablet's too: architecture-public.mjs ARCH_BAR_TABLET_QUERY). */
export const BAR_ONE_ROW_FROM = 600
export const CARD_KINDS = ['arch-bar', 'pro-offer', 'own-slate', 'joiner-keep', 'save-phone', 'grid-card']

/** The card page's HTML (scripts/card-balance-page.mjs, in its own process: it hooks the module loader). */
export function cardPageHtml() {
  const out = join(mkdtempSync(join(tmpdir(), 'card-balance-')), 'cards.html')
  execFileSync(process.execPath, [fileURLToPath(new URL('./card-balance-page.mjs', import.meta.url)), out], { stdio: 'pipe' })
  return readFileSync(out, 'utf8')
}

// What one card measures to, in the page (all px, viewport coordinates).
export function measure(card) {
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
  // (the close button's own room hangs into the padding by design: its glyph is what shows)
  const kids = [...card.querySelectorAll('*')].filter((el) => r(el).width > 0 && getComputedStyle(el).position !== 'absolute' && !(close && close.contains(el) && el !== glyph))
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

/** The cards `selector` finds, as they stand on the page, measured. */
export const measureCards = (page, selector = '[data-sb-card]') =>
  page.locator(selector).evaluateAll((els, fn) => els.map((el) => new Function(`return (${fn})`)()(el)), measure.toString())

/** One measured card at this width, checked. → problems (strings). */
export function cardProblems(c, width) {
  const problems = []
  const fail = (ok, what) => { if (!ok) problems.push(what) }
  const at = `${c.kind} at ${width}px`
  fail(!c.overflow, `${at}: something past its edges or the window`)
  fail(c.pad.left === c.pad.right, `${at}: padding left ${c.pad.left} != right ${c.pad.right}`)
  fail(Math.abs(c.pad.top - c.pad.bottom) <= 2, `${at}: padding top ${c.pad.top} vs bottom ${c.pad.bottom}`)
  if (c.gaps.left !== null) fail(Math.abs(c.gaps.left - c.pad.left) <= 1, `${at}: words start ${c.gaps.left}px in, padding ${c.pad.left}`)
  if (c.gaps.right !== null) fail(Math.abs(c.gaps.right - c.pad.right) <= 2, `${at}: the X's glyph ${c.gaps.right}px from the right, padding ${c.pad.right}`)
  fail(Math.abs(c.gaps.top - c.gaps.bottom) <= 2, `${at}: room above ${c.gaps.top.toFixed(1)} vs below ${c.gaps.bottom.toFixed(1)}`)
  fail(c.lefts.length > 0 && Math.max(...c.lefts) - Math.min(...c.lefts) <= 1, `${at}: not one left edge (${c.lefts})`)
  if (c.close) {
    fail(c.close.inRow, `${at}: the X is not in the title row`)
    fail(Boolean(c.firstLine), `${at}: no title line`)
    if (c.firstLine) {
      fail(c.close.top < c.firstLine.bottom, `${at}: the X starts below the first line`)
      const off = Math.abs(c.close.glyphMid - (c.firstLine.top + c.firstLine.bottom) / 2)
      fail(off <= (c.variant === 'bar' ? 6 : 2), `${at}: the X ${off.toFixed(1)}px off the first line's middle`)
    }
  }
  if (c.actions.length > 1) fail(c.actions[0].contained, `${at}: the main action not first (${c.actions.map((x) => x.text)})`)
  if (c.variant === 'bar' && width >= BAR_ONE_ROW_FROM) fail(c.rowHeight <= 46, `${at}: more than one row (${c.rowHeight}px)`)
  return problems
}

/** Every card on the card page at this width, measured and checked. → problems (strings). */
export async function checkCards(page, width) {
  const problems = []
  const fail = (ok, what) => { if (!ok) problems.push(what) }
  const cards = await measureCards(page)
  const kinds = cards.map((c) => c.kind)
  for (const k of CARD_KINDS) fail(kinds.includes(k), `the page draws ${k}`)
  fail(kinds.filter((k) => k === 'arch-bar').length === 3, 'the app\'s bar, the app\'s bar with Request to join, and the server\'s')
  for (const c of cards) problems.push(...cardProblems(c, width))
  const grid = await page.locator('[data-grid] [data-sb-card]').evaluateAll((els) => els.map((el) => {
    const b = el.getBoundingClientRect()
    const a = el.querySelector('[data-sb-card-actions]').getBoundingClientRect()
    return { top: b.top, height: b.height, actionsBottom: a.bottom }
  }))
  const rows = new Map()
  for (const g of grid) rows.set(Math.round(g.top), [...(rows.get(Math.round(g.top)) || []), g])
  for (const row of rows.values()) {
    fail(new Set(row.map((g) => Math.round(g.height))).size === 1, `${width}px: grid row heights ${row.map((g) => Math.round(g.height))}`)
    fail(new Set(row.map((g) => Math.round(g.actionsBottom))).size === 1, `${width}px: grid actions not pinned to the bottom`)
  }
  return problems
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { chromium } = await import('@playwright/test')
  const shots = process.argv[2] || ''
  const html = cardPageHtml()
  const browser = await chromium.launch(process.env.SLATEBOX_CHROMIUM ? { executablePath: process.env.SLATEBOX_CHROMIUM } : {})
  let bad = 0
  try {
    for (const width of WIDTHS) {
      const context = await browser.newContext({ viewport: { width, height: 1400 } })
      const page = await context.newPage()
      await page.setContent(html, { waitUntil: 'load' })
      const problems = await checkCards(page, width)
      if (shots) await page.screenshot({ path: join(shots, `cards-${width}.png`), fullPage: true })
      console.log(problems.length ? `✖ ${width}px\n  ${problems.join('\n  ')}` : `✔ ${width}px: every card balanced`)
      bad += problems.length
      await context.close()
    }
  } finally {
    await browser.close()
  }
  process.exit(bad ? 1 : 0)
}
