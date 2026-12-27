// The course player on a big course, at 4x CPU throttling (course-perf 2026-12-07: the owner took gpt-from-scratch,
// 1,072 notes, and it felt sluggish; the view cull came on 22-29 s in, flights ran at 17-22 fps). Budgets:
//   1. the view cull is on before the first stop shows, with most of the slate set aside;
//   2. the first stop shows within LOAD_MS of the engine starting (the slate's load, its boards and the first cut);
//   3. Next flights: no read of the host's size per frame (at most a couple a press; 172 for 4 presses before), no walk
//      of the whole canvas for the tab order per redraw (at most a few a press, the landing's own; 105 before), at least
//      FLIGHT_FPS frames a second, and no task longer than FLIGHT_TASK_MS.
// Against a local app or TEST as a fresh guest, or the player harness (SLATEBOX_PLAY_PATH with {uid}):
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test course-player-perf.spec.mjs
// SLATEBOX_PLAY_PATH overrides the page (default /library/gpt-from-scratch/play; `step` is added).
// SLATEBOX_PERF_SCALE scales the time budgets for a slower machine (default 1: an Apple M-series, headless Chrome).
// SLATEBOX_CHROMIUM names a Chromium executable (else the installed Chrome).
import { expect, test } from '@playwright/test'
import { boardAhead, courseNotes, courseSlug, expectDrawnOnTheWay } from './lib/course-notes.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const host = new URL(ORIGIN).hostname
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(host), 'Guest probes: a local app or test only.')
const PLAY = process.env.SLATEBOX_PLAY_PATH || '/library/gpt-from-scratch/play'
const SCALE = Number(process.env.SLATEBOX_PERF_SCALE) || 1
const CPU = 4
// the player harness at 4x (roscoe, M3 Ultra, headless Chrome, 6 runs each): before 9.3-13.2 s (median 11.6), after
// 6.9-9.3 s (median 7.7) with the engine's load batching (slateboxjs fix/course-load-ordering): a cap on a shared
// machine, not the median (the cull on before the first stop is the check that holds the fix)
const LOAD_MS = 10500 * SCALE
// a floor, not a gain: a flight frame costs the viewBox relayout and restyle of what the view shows (19-31 fps before
// and after on the harness); the size reads and canvas walks above were forced early, not extra, work
const FLIGHT_FPS = 16 / SCALE
const FLIGHT_TASK_MS = 800 * SCALE
const STEP = process.env.SLATEBOX_PERF_STEP || 'ch-data~frame'
test.use(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : { channel: 'chrome' })
test.use({ viewport: { width: 1440, height: 900 } })
test.setTimeout(420000)
test.describe.configure({ mode: 'serial' })

const REACH = 'g[data-node-id], [tabindex], a[href]'

/** Counters the page keeps from its first script: when the engine, the cull and the first stop came; size reads; scans. */
function probe(reach) {
  const P = (window.__cp = { marks: {}, sizeReads: 0, scans: 0, frames: [], long: [], on: false })
  const width = Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth')
  Object.defineProperty(Element.prototype, 'clientWidth', {
    configurable: true,
    get() { if (P.on && this.querySelector?.(':scope > .sbp-host, :scope > div > .sbp-host')) P.sizeReads += 1; return width.get.call(this) },
  })
  const qsa = Element.prototype.querySelectorAll
  Element.prototype.querySelectorAll = function (sel) {
    if (P.on && sel === reach && this.classList?.contains('sbp-canvas')) P.scans += 1
    return qsa.call(this, sel)
  }
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (P.on) P.long.push(e.duration) }).observe({ type: 'longtask' }) } catch { /* no long tasks here */ }
  let last = ''
  const frame = (t) => {
    const h = document.querySelector('.sbp-host')
    const s = h?.sbpSlate
    const m = P.marks
    const now = performance.now()
    if (s && !m.engine) m.engine = now
    if (s?.viewCull?.enabled?.() && !m.cull) { m.cull = now; m.culledAtCull = s.viewCull.stats().culled }
    const roll = h?.querySelector('.sbp-roll')
    if (roll && s && roll.style.visibility !== 'hidden' && !m.seen) { m.seen = now; m.culledAtSeen = s.viewCull?.stats?.().culled ?? 0 }
    if (P.on) {
      // a flight moves the layer around the canvas, or its viewBox (common/gpuCamera.mjs)
      const svg = h?.querySelector('.sbp-canvas svg')
      const vb = (svg?.getAttribute('viewBox') || '') + '|' + (svg?.parentNode?.style?.transform || '')
      P.frames.push([t, vb !== last])
      last = vb
    }
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}

async function open(page, step = STEP) {
  await page.addInitScript(probe, REACH)
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU })
  const path = PLAY.replace('{uid}', 'cp-' + Math.random().toString(36).slice(2, 10))
  await page.goto(ORIGIN + path + (path.includes('?') ? '&' : '?') + `step=${encodeURIComponent(step)}&probe=1`, { timeout: 240000 })
  await page.waitForFunction(() => window.__cp?.marks?.seen && window.__cp.marks.cull, null, { timeout: 240000, polling: 250 })
  await page.waitForTimeout(3000)
  return cdp
}

const COURSE = courseNotes(courseSlug(PLAY, 'gpt-from-scratch'))
let opened = null

test('the cull is on before the first stop shows, and the first stop shows within the load budget', async ({ page }) => {
  await open(page)
  const m = await page.evaluate(() => ({ ...window.__cp.marks, notes: document.querySelector('.sbp-host').sbpSlate.nodes.allNodes.length }))
  opened = m
  console.log(`course load at ${CPU}x: engine ${Math.round(m.engine)} ms, cull ${Math.round(m.cull)} ms, first stop ${Math.round(m.seen)} ms (${Math.round(m.seen - m.engine)} ms after the engine), ${m.culledAtSeen} of ${m.notes} set aside`)
  // The course is a really big one, read from its own data: until 2026-12-13 every board was drawn at the start and its notes
  // counted here. Since then (0a2c190024, a quicker first stop) a board is drawn when a move needs it, so the page holds
  // every note of the slate's own from the start, and the boards' only as they are reached (the test after this one).
  expect(COURSE.notes, 'the notes of the whole course').toBeGreaterThan(1000)
  expect(m.notes, 'every note of the slate\'s own is on the page').toBeGreaterThanOrEqual(COURSE.own)
  expect(m.cull).toBeLessThanOrEqual(m.seen)
  expect(m.culledAtSeen).toBeGreaterThan(500)
  expect(m.culledAtSeen).toBeGreaterThan(m.notes * 0.7)
  expect(m.seen - m.engine).toBeLessThanOrEqual(LOAD_MS)
})

test('a board not yet reached is drawn when its move needs it', async ({ page }) => {
  await open(page, boardAhead(COURSE).before)
  await expectDrawnOnTheWay(page, COURSE)
})

test('Next flights: no size read per frame, no whole-canvas walk per redraw, a frames-a-second floor, a long-task cap', async ({ page }) => {
  await open(page)
  const presses = 4
  await page.evaluate(() => { const P = window.__cp; P.frames = []; P.long = []; P.sizeReads = 0; P.scans = 0; P.on = true })
  for (let i = 0; i < presses; i++) {
    await page.locator('[data-learn-next]').first().click({ timeout: 15000, force: true })
    await page.waitForTimeout(3500)
  }
  const r = await page.evaluate(() => { const P = window.__cp; P.on = false; return { frames: P.frames, long: P.long, sizeReads: P.sizeReads, scans: P.scans } })
  const moving = []
  for (let i = 1; i < r.frames.length; i++) if (r.frames[i][1]) moving.push(r.frames[i][0] - r.frames[i - 1][0])
  const fps = moving.length / (moving.reduce((a, b) => a + b, 0) / 1000 || 1)
  const longest = Math.max(0, ...r.long)
  console.log(`${presses} Next at ${CPU}x: ${moving.length} moving frames, ${fps.toFixed(1)} fps, longest task ${Math.round(longest)} ms, ${r.sizeReads} host size reads, ${r.scans} whole-canvas tab-order walks`)
  expect(moving.length).toBeGreaterThan(20)
  expect(r.sizeReads).toBeLessThanOrEqual(2 * presses)
  expect(r.scans).toBeLessThanOrEqual(4 * presses)
  expect(fps).toBeGreaterThanOrEqual(FLIGHT_FPS)
  expect(longest).toBeLessThanOrEqual(FLIGHT_TASK_MS)
})
