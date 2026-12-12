// The canvas's cold-load budget (canvas cold load, 2026-12-13), measured in a browser: a guest opens a slate's link with
// nothing cached and no session, on a phone-sized window with the CPU 4x slower and a slow 4G link (Lighthouse's mobile
// profile, applied rather than simulated). Lighthouse mobile put a guest's cold /canvas at perf 58, LCP 4.83 s and TBT
// 1.10 s on PROD (2026-12-11), when the public pages were at 93-96; a local production build read LCP 10-11 s, TBT 1.2 s.
//
//   node scripts/canvas-cold-budget.mjs <origin> <path> [<path> ...]   e.g. http://localhost:3000 /canvas/<shareId>
//
// Each path is opened three times, in a fresh context each time; the middle run counts. Fails (exit 1) when the middle
// run is over the budget, or when a page served with the slate's name (#sb-canvas, server/first-load/canvas-shell.mjs)
// ends with the app's paint as its largest (the name must stay the LCP until the slate is drawn). LCP is the browser's
// own (largest-contentful-paint); TBT counts each long task's time past 50 ms from the first contentful paint until 3 s
// after the slate has drawn (or 90 s), as Lighthouse counts from FCP. Needs Playwright's Chromium (or CHROME_PATH).
// NETWORK=none measures with the CPU slowed only. scripts/canvas-cold.test.mjs tests the arithmetic.
import { blockingTime, largestPaintReasons, middle } from './boot-tbt-budget.mjs'

/** The budget: LCP within Lighthouse's good mark, TBT within twice its good mark (the editor runs the engine too). */
export const CANVAS_BUDGET = Object.freeze({ lcpMs: 2500, tbtMs: 600 })

// Lighthouse's mobile slow 4G, as DevTools applies it (lighthouse constants.throttling.mobileSlow4G, devtools values).
// How long a run waits for the slate to draw (on slow 4G a cold canvas downloads about 2 MB).
const DRAW_WAIT_MS = 90000

export const SLOW_4G = Object.freeze({ latency: 562.5, downloadThroughput: (1474.56 * 1024) / 8, uploadThroughput: (675 * 1024) / 8 })

/** Total blocking time of the tasks that start at or after the first contentful paint (`fcp` ms; null: all of them). */
export const blockingAfter = (tasks, fcp) => blockingTime((tasks || []).filter((task) => fcp == null || task.startTime + task.duration > fcp)
  .map((task) => (fcp != null && task.startTime < fcp ? { duration: task.duration - (fcp - task.startTime) } : task)))

/**
 * The verdict on a page's runs ({ lcpMs, tbtMs, paint: string[] }): the middle LCP and TBT, and why it is over, [] when within.
 */
export function canvasVerdict(runs, budget = CANVAS_BUDGET) {
  const list = runs || []
  const lcpMs = middle(list.map((run) => run.lcpMs ?? Infinity))
  const tbtMs = middle(list.map((run) => run.tbtMs ?? 0))
  const reasons = []
  if (!list.length) reasons.push('no runs')
  if (lcpMs > budget.lcpMs) reasons.push(`LCP ${Number.isFinite(lcpMs) ? lcpMs : 'none'} ms > ${budget.lcpMs} ms`)
  if (tbtMs > budget.tbtMs) reasons.push(`TBT ${tbtMs} ms > ${budget.tbtMs} ms`)
  reasons.push(...new Set(list.flatMap((run) => run.paint || [])))
  return { lcpMs, tbtMs, reasons }
}

async function measure(browser, url, { network = true } = {}) {
  const context = await browser.newContext({ viewport: { width: 412, height: 823 }, deviceScaleFactor: 1.75, isMobile: true, hasTouch: true })
  const page = await context.newPage()
  const cdp = await context.newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  if (network) {
    await cdp.send('Network.enable')
    await cdp.send('Network.emulateNetworkConditions', { offline: false, ...SLOW_4G })
  }
  await page.addInitScript(() => {
    window.__cold = { tasks: [], paints: [], fcp: null, serverPage: false }
    document.addEventListener('DOMContentLoaded', () => {
      const words = document.getElementById('sb-canvas')
      window.__cold.serverPage = Boolean(words && !words.hidden)
    })
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) {
          const el = e.element
          window.__cold.paints.push({ startTime: e.startTime, from: el?.closest?.('#sb-canvas') ? 'server' : 'app', label: el ? el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') : null })
        }
      }).observe({ type: 'largest-contentful-paint', buffered: true })
      new PerformanceObserver((list) => { for (const e of list.getEntries()) window.__cold.tasks.push({ startTime: e.startTime, duration: e.duration }) }).observe({ type: 'longtask', buffered: true })
      new PerformanceObserver((list) => { for (const e of list.getEntries()) if (e.name === 'first-contentful-paint') window.__cold.fcp = e.startTime }).observe({ type: 'paint', buffered: true })
    } catch { /* an old browser: nothing measured */ }
  })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  // the page's own load event can wait on the app's live connection: the run waits for the slate instead
  await page.goto(url, { waitUntil: 'commit', timeout: 60000 })
  // drawn: the slate's notes are on the canvas and the app has handed off (html.sb-drawn, Canvas.jsx; a build from
  // before the hand-off never marks it, so the notes alone count after 5 s more)
  const notes = () => document.querySelectorAll('#slateCanvas [data-node-id]').length > 0
  const drawn = await page.waitForFunction(() => document.querySelectorAll('#slateCanvas [data-node-id]').length > 0, null, { timeout: DRAW_WAIT_MS })
    .then(() => page.waitForFunction(() => document.documentElement.classList.contains('sb-drawn'), null, { timeout: 5000 }).catch(() => null))
    .then(() => page.evaluate(notes), () => false)
  await page.waitForTimeout(3000)
  const seen = await page.evaluate(() => window.__cold)
  await context.close()
  const lcp = seen.paints.at(-1)
  return { lcpMs: lcp ? Math.round(lcp.startTime) : null, lcpFrom: lcp?.from ?? null, tbtMs: blockingAfter(seen.tasks, seen.fcp),
    longest: Math.round(Math.max(0, ...seen.tasks.map((t) => t.duration))), drawn, errors, paint: largestPaintReasons(seen.paints, { serverPage: seen.serverPage }) }
}

async function main(argv) {
  const [origin, ...paths] = argv
  if (!origin || !paths.length) {
    console.error('usage: node scripts/canvas-cold-budget.mjs <origin> <path> [<path> ...]')
    return 2
  }
  const { chromium } = await import('playwright')
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})
  const network = process.env.NETWORK !== 'none'
  let failed = 0
  try {
    for (const path of paths) {
      const runs = []
      for (let i = 0; i < 3; i += 1) {
        runs.push(await measure(browser, origin + path, { network }).catch((error) => ({ lcpMs: null, tbtMs: 0, longest: 0, drawn: false, errors: [String(error?.message || error).split('\n')[0]], paint: [] })))
      }
      const verdict = canvasVerdict(runs)
      if (runs.some((r) => !r.drawn)) verdict.reasons.push(`the slate did not draw within ${DRAW_WAIT_MS / 1000} s`)
      const errors = [...new Set(runs.flatMap((r) => r.errors))]
      if (errors.length) verdict.reasons.push(`page errors: ${errors.slice(0, 3).join(' | ')}`)
      if (verdict.reasons.length) failed += 1
      console.log(`${verdict.reasons.length ? 'FAIL' : 'ok  '} ${path}  LCP ${runs.map((r) => `${r.lcpMs}${r.lcpFrom === 'app' ? '(app)' : ''}`).join('/')} ms  TBT ${runs.map((r) => r.tbtMs).join('/')} ms  longest ${runs.map((r) => r.longest).join('/')} ms${verdict.reasons.length ? '  ' + verdict.reasons.join('; ') : ''}`)
    }
  } finally {
    await browser.close()
  }
  return failed ? 1 : 0
}

if (import.meta.url === `file://${process.argv[1]}`) process.exitCode = await main(process.argv.slice(2))
