// The style bar over a SELECTED MAP LINE must hug the line, not a box Firefox draws too big. The bar is placed
// BAR_GAP (12px) from the frame StyleBar.jsx computes for the line (placeBar in note-style.mjs). The old StyleBar took
// that frame from the path's getBoundingClientRect, which Firefox inflates by ~2x the stroke on every side (a thick map
// route, ~48px, inflates ~96px/side); the bar then floats ~100px off the line in Firefox while Chromium is fine. The
// fix frames the line by getBBox x getScreenCTM, geometry-exact in both. So, with a real map line selected in the app:
// the gap from the bar to the line's TRUE geometry is ~12px in Firefox AND Chromium, at every zoom, for a straight and
// an angled line. Red on the old StyleBar.jsx (Firefox gap ~100px); green on the fix.
//
// Each test launches its own browser, so it runs under scripts/playwright.config.mjs as-is (one worker, no projects).
// Against a running app:  SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test -c scripts/playwright.config.mjs stylebar-map-line-frame.spec.mjs
import { chromium, firefox, expect, test } from '@playwright/test'
import { randomUUID, randomBytes } from 'node:crypto'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const LAUNCHERS = { chromium, firefox }
const BAR_GAP = 12 // note-style.mjs placeBar: the bar sits this far off the selected frame
const TOL = 6 // the fix lands ~12 in both browsers; the old code lands ~100 off in Firefox — far outside this
const hex = (n) => randomBytes(n).toString('hex')

// A map with one route start->next. angled: next sits a row down, so the route runs on a diagonal (tests that the
// 4-corner getBBox x getScreenCTM transform, not an axis box, frames a slanted line).
const mapModel = (angled) => ({
  version: 1, title: 'frame map', lanes: [
    { id: 'start', label: 'Start', station: { column: 0, row: 0, next: ['next'], outcome: 'The token is at the start.' } },
    { id: 'next', label: 'Next step', station: { column: 1, row: angled ? 1 : 0, next: [], outcome: 'The token has reached the next step.' } },
  ], cards: [{ id: 'token', label: 'Token', laneId: 'start' }],
})

async function seat(browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' })
  await context.route((u) => /^https?:$/.test(u.protocol) && u.hostname !== '127.0.0.1', (r) => r.fulfill({ status: 200, body: '' }))
  const page = await context.newPage(); page.setDefaultTimeout(45000)
  await page.goto(`${ORIGIN}/login?probe=1`, { timeout: 120000 })
  await page.waitForFunction(() => window.Accounts && window.Meteor?.status().connected, null, { timeout: 120000 })
  await page.evaluate(([e, p]) => new Promise((ok, no) => window.Accounts.createUser({ email: e, password: p, profile: { firstName: 'Mapper', lastName: 'L' } }, (x) => (x ? no(x) : ok()))), [`stylebar-${randomUUID()}@qa.slatebox.invalid`, hex(12)])
  await page.waitForFunction(() => Boolean(window.Meteor.userId() && window.Meteor.user()))
  return page
}
const makeMap = (page, angled) => page.evaluate(([draft, requestId]) => window.Meteor.callAsync('creativeSlates.create', 'workshop', draft, requestId).then((r) => r, (e) => { throw new Error('create: ' + (e.reason || e.error || e.message)) }),
  ['draft:' + JSON.stringify(mapModel(angled)), hex(9).slice(0, 17)])
const ready = (page) => page.waitForFunction(() => Boolean(window.slate?.v2) && document.documentElement.classList.contains('sb-drawn') && document.querySelector('#slateCanvas [data-board-link]'), null, { timeout: 90000 })
const setZoom = (page, level) => page.evaluate((lv) => { const pz = window.slate?.v2?.panZoom; if (pz?.canvas?.zoom) { pz.canvas.zoom(lv); return true } return false }, level)
// The screen midpoint of the route path, to click it.
const pathMid = (page) => page.evaluate(() => {
  const p = document.querySelector('#slateCanvas [data-board-link]'); const b = p.getBBox(); const m = p.getScreenCTM()
  const cx = b.x + b.width / 2, cy = b.y + b.height / 2
  return { x: m.a * cx + m.c * cy + m.e, y: m.b * cx + m.d * cy + m.f }
})
// The gap from the placed bar to the line's TRUE geometry (getBBox x getScreenCTM), on whichever side the bar sits.
const gapToLine = (page) => page.evaluate(() => {
  const p = document.querySelector('#slateCanvas [data-board-link]'); if (!p) return { placed: false }
  const b = p.getBBox(); const m = p.getScreenCTM()
  const cs = [[b.x, b.y], [b.x + b.width, b.y], [b.x, b.y + b.height], [b.x + b.width, b.y + b.height]].map(([x, y]) => ({ x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f }))
  const ys = cs.map((c) => c.y); const top = Math.min(...ys), bottom = Math.max(...ys), mid = (top + bottom) / 2
  const anchor = document.querySelector('.sb-style-bar')?.getBoundingClientRect() || document.querySelector('.sb-style-anchor')?.getBoundingClientRect()
  if (!anchor) return { placed: false }
  // placeBar puts the bar above the frame (or below when there's no room); measure on the side it actually sits.
  const gap = anchor.bottom <= mid ? top - anchor.bottom : anchor.top - bottom
  return { placed: true, gap: Math.round(gap * 10) / 10 }
})

for (const KIND of ['chromium', 'firefox']) {
  test(`${KIND}: the style bar hugs a selected map line, not its inflated box`, async () => {
    const browser = await LAUNCHERS[KIND].launch(KIND === 'firefox' ? { firefoxUserPrefs: { 'gfx.webrender.software': true } } : { channel: 'chromium', args: ['--force-device-scale-factor=1'] })
    try {
      const page = await seat(browser)
      for (const angled of [false, true]) {
        const label = angled ? 'angled' : 'straight'
        const shareId = await makeMap(page, angled)
        await page.goto(`${ORIGIN}/canvas/${shareId}?probe=1`)
        await ready(page); await page.waitForTimeout(2500)
        for (const level of [0.5, 1, 2]) {
          expect(await setZoom(page, level), `${label} @${level}x: engine zoom available`).toBe(true)
          await page.waitForTimeout(1200)
          const mid = await pathMid(page)
          await page.mouse.click(mid.x, mid.y)
          await page.waitForTimeout(1000)
          const r = await gapToLine(page)
          expect(r.placed, `${label} @${level}x: a style bar is placed for the selected line`).toBe(true)
          // ~12px off the TRUE line in both browsers. Old StyleBar.jsx: Firefox ~100px off here.
          expect(Math.abs(r.gap - BAR_GAP), `${label} @${level}x: bar is ${r.gap}px from the line, want ~${BAR_GAP}px`).toBeLessThanOrEqual(TOL)
          await page.keyboard.press('Escape'); await page.waitForTimeout(400)
        }
      }
    } finally { await browser.close() }
  })
}
