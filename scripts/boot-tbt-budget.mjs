// The main-thread budget of the public pages' start (public pages TBT, 2026-12-11), measured in a browser: total
// blocking time (each long task's time past 50 ms) and layout shift, on a phone-sized window with the CPU 4x slower, from
// the moment the page is asked for until 3 s after the app has drawn it. Lighthouse's mobile run (simulated) put /courses,
// /library and an item's page at TBT 0.8 s and /library's CLS at 0.11 before the start ran in slices
// (imports/api/client/boot-slices.mjs) and the library drew in one go.
//
//   node scripts/boot-tbt-budget.mjs <origin> [<path> ...]   e.g. http://localhost:3000 /courses /library
//                                                            (no path: BOOT_PATHS, the public pages: /, /new, /courses, /library)
//
// Each page is opened three times, in a fresh context each time (no cache, no session); the middle run counts (the
// best of two, as it was until 2026-12-12, flattered a page whose long tasks come and go). Fails (exit 1) when a page
// is over the budget. Needs Playwright's Chromium (or CHROME_PATH).
//
// 2026-12-12 (public pages TBT 3): the page's own chunk and the enterprise chunk now run in slices
// (imports/api/client/sliced-import.mjs), long lists draw a few cards a turn (in-turns.mjs), and the bundle is asked
// for after the first paint (server/first-load/bundle-after-paint.mjs). Measure a build that carries enterprise/ (as
// every image does: node scripts/enterprise-stage.mjs copy web/app before meteor build): without it the enterprise
// chunk, then 0.5 s of a phone's main thread, never loads and the numbers flatter the pages.
// scripts/boot-slices.test.mjs tests the arithmetic.
//
// 2026-12-13 (/new LCP): and where the largest paint (LCP) ended up. A page served with its words (#sb-ssr, or /new's
// question #sb-new) has to keep them as its largest paint: Chrome takes a later paint only when it is larger, and on
// /new the app's own heading, drawn after 1.5 MB of script, painted larger than the question (Lighthouse 9.5-10.8 s).
// Any run whose largest paint is the app's fails the page.
//
// 2026-12-14 (r12 walk D): /new?probe=1 measured LCP 9.4 s, /new 0.92 s. The question was served but its script kept it
// hidden for the probe tag, and a hidden question was never checked here (no server words shown, nothing to keep). A
// page that serves its words and leaves them hidden, with the app's paint the largest, now fails too, and /new?probe=1
// (the address the walks measure) is one of BOOT_PATHS.

// 2026-12-14 (canvas phone LCP): a slate's link on a phone. PROD's 60-note unlisted slate read LCP 11.2 s and TEST's
// 52-note public slate 9.5 s (Lighthouse mobile): the server's shell (#sb-canvas) painted first, then the app's
// view-mode box or a note the engine drew before its camera was fitted painted larger. A slate's page is measured too when
// one is named: --canvas <share id>, or SLATEBOX_BUDGET_SLATE, adds /canvas/<id> and a tagged arrival (?srsltid=x, a
// Google search click) to the pages, and the shell counts as the server's words: its largest paint must stay the server's.
//
//   node scripts/boot-tbt-budget.mjs <origin> --canvas <share id>   the public pages and the slate's (CANVAS_TAGS)

// 2026-12-14 (boot TBT budget): both budgets met on a local production build (4x CPU, middle of 3): a library item
// (/library/passkeys-explained) 724 -> 211 ms, PROD's 54-note public slate 1316 -> 479 ms (?srsltid=x 1201 -> 437 ms).
// The item's live slate loads in slices and places its words a few notes a slice (LibraryLiveSlate.jsx); its version line
// writes its date without Intl; a slate's load pieces draw one line each and a slice runs 15 ms (slate-load-slices.mjs);
// and the engine draws lines that waited for their end handles again a few per turn, each once (slateboxjs
// handlesLazy.js). The ship gate can hold these pages to the budget (SLATEBOX_BOOT_GATE=enforce).

import { SHOP, fragmentOf } from './draw-page-diagrams.mjs'

// The pages measured when none is named: the public pages a visitor or a crawler arrives on. / (the site's "Open app",
// 2026-12-13) shows a first visit the start page's question from the HTML and moves the address to /new before the app
// starts (server/first-load/new-shell.mjs), so it is measured as it arrives, from /.
//
// 2026-12-18 (/draw): a diagram link, the first page a stranger sees from an agent's drawing. It is measured with a real
// diagram in its fragment (DRAW_PATH) and held to the time its drawing shows, too (DRAW_BUDGET).
export const DRAW_PATH = `/draw${fragmentOf(SHOP, 'Shop')}`
export const BOOT_PATHS = Object.freeze(['/', '/new', '/new?probe=1', '/courses', '/library', DRAW_PATH, '/login', '/signup'])

/** The server's own page in the HTML: the library's and /courses' (#sb-ssr), /new's question, a slate's shell, a diagram link's page, the sign-in and sign-up forms. */
export const SERVER_PAGES = Object.freeze(['sb-ssr', 'sb-new', 'sb-canvas', 'sb-draw', 'sb-auth'])
/**
 * The server's paints outside its page that the app keeps on screen as its own: a Living architecture slate's viewer
 * bar (server/first-load/arch-bar-shell.mjs, 2026-12-14), which stays after the shell has gone.
 */
export const SERVER_PARTS = Object.freeze(['sb-arch-bar'])
const SERVER_SELECTOR = [...SERVER_PAGES, ...SERVER_PARTS].map((id) => `#${id}`).join(',')

/** How a slate's page is arrived at: as a link opens it, and from a Google search result (its click id, srsltid). */
export const CANVAS_TAGS = Object.freeze(['', '?srsltid=x'])

/** A slate's pages for a share id ([] for anything that is not one). */
export function canvasPaths(shareId) {
  const id = String(shareId ?? '').trim()
  return /^[A-Za-z0-9_-]{1,80}$/.test(id) ? CANVAS_TAGS.map((tag) => `/canvas/${id}${tag}`) : []
}

/** Asks for a private board's row too (ownBoardRow): it makes an account and a board on the app, so never by itself. */
export const OWN_BOARD_FLAG = '--private'

/**
 * The pages a run measures: the paths named, else BOOT_PATHS; and a slate's pages (canvasPaths) for --canvas <id> or
 * SLATEBOX_BUDGET_SLATE. → { origin, paths }
 */
export function budgetPaths(argv, env = {}) {
  const args = [...(argv || [])].filter((arg) => arg !== OWN_BOARD_FLAG)
  const at = args.indexOf('--canvas')
  const slate = at >= 0 ? args.splice(at, 2)[1] : env.SLATEBOX_BUDGET_SLATE
  const [origin, ...paths] = args
  return { origin, paths: [...(paths.length ? paths : BOOT_PATHS), ...canvasPaths(slate)] }
}

/** The budget: Lighthouse's own good marks (TBT 300 ms on a phone, CLS 0.1). */
export const BOOT_BUDGET = Object.freeze({ tbtMs: 300, cls: 0.1 })

/** Total blocking time of long tasks (`{ duration }` in ms): what each holds the thread past 50 ms. */
export const blockingTime = (tasks) => Math.round((tasks || []).reduce((sum, task) => sum + Math.max(0, (task.duration || 0) - 50), 0))

/** Layout shift as Lighthouse adds it up: the largest session window (gaps < 1 s, at most 5 s) of shifts not caused by input. */
export function layoutShift(shifts) {
  let best = 0
  let window = 0
  let first = -Infinity
  let last = -Infinity
  for (const shift of (shifts || []).filter((s) => !s.hadRecentInput).sort((a, b) => a.startTime - b.startTime)) {
    if (shift.startTime - last > 1000 || shift.startTime - first > 5000) {
      window = 0
      first = shift.startTime
    }
    window += shift.value
    last = shift.startTime
    best = Math.max(best, window)
  }
  return Math.round(best * 1000) / 1000
}

/** The middle of the runs' values (the lower middle of an even count). */
export const middle = (values) => {
  const sorted = [...(values || [])].sort((a, b) => a - b)
  return sorted.length ? sorted[Math.floor((sorted.length - 1) / 2)] : 0
}

/**
 * Where the largest paint ended up. `entries`: the page's LCP entries in order ({ startTime, from: 'server' | 'app',
 * label }); `serverPage`: the page showed the server's words; `served`: the HTML carried them (shown or not).
 * → the reasons, [] when fine.
 */
export function largestPaintReasons(entries, { serverPage = false, served = false } = {}) {
  const last = (entries || []).at(-1)
  if (!last || last.from === 'server') return []
  if (serverPage) return [`largest paint is the app's ${last.label || 'element'} at ${Math.round(last.startTime)} ms, not the server's words`]
  if (served) return [`the server's words were served but stayed hidden, so the largest paint is the app's ${last.label || 'element'} at ${Math.round(last.startTime)} ms`]
  return []
}

/**
 * A slate's page runs the canvas and its engine too: its main-thread budget is its own; its layout shift and largest
 * paint are held as every page's.
 *
 * 2026-12-17 (canvas boot TBT): 450 ms, down from the cold canvas's 600 (canvas-cold-budget.mjs CANVAS_BUDGET, which
 * counts a slow 4G download too). The ship gate measures PROD's 54-note public slate from roscoe: r33 (v2.58.1) read
 * 250/304/273 and 290/304/341 ms, ?srsltid 310/258/316 and 334/302/362 ms; r34 (v2.59.0) 235/263/269 and ?srsltid
 * 274/261/247 ms. The canvas's chrome now renders in slices once the slate is drawn (useBoardLoaded.mjs) and the corner
 * dock measures in the next frame (CanvasCornerDock.jsx). 450 keeps the slowest middle run seen (362 ms) inside, with
 * room for roscoe's noise, and fails a page that is back near the old ceiling.
 */
export const CANVAS_PAGE_BUDGET = Object.freeze({ ...BOOT_BUDGET, tbtMs: 450 })

// 2026-12-15 (/library LCP): the library's index read Lighthouse mobile LCP 5.4 s on TEST and PROD: its largest paint
// was the app's own lead (the line under its title, five 16 px lines on a phone), drawn once the whole app and the first
// list were in. The server's page carries that lead now, set larger (seo/library-crawl.mjs libraryIndexMainHtml), so
// the largest paint stays the server's. Its budget is its own, measured with this script (4x CPU) on the Mac:
//   before: TEST through a proxy, the app's lead the largest paint at 1616/1836/2364 ms (Lighthouse mobile x5 med 15.2 s
//           through the proxy; 5.4 s on TEST itself); a local production build (recipes off there, so the lead is
//           shorter and a list line was the largest): server's words at 68-104 ms, TBT 108-142 ms
//   after:  TEST through the proxy with the lead, the server's lead at 120/152/172 ms, TBT 123-127 ms (Lighthouse
//           mobile x5 med 1.24 s, CLS 0); the local build likewise (see the 2026-12-15 HANDOFF)
// lcpMs 600: over three times the slowest server paint seen, a third of the fastest app paint (1616 ms), so a run where
// the app's lead paints last fails on time as well as on whose paint it was. TBT stays at every page's 300 ms: the ship
// gate measures from roscoe, where a library item's TBT reads about twice the Mac's (241-388 ms on PROD, r18-r20).
export const LIBRARY_INDEX_BUDGET = Object.freeze({ ...BOOT_BUDGET, lcpMs: 600 })

/**
 * A diagram link's page (server/first-load/draw-shell.mjs): its words from the HTML, its diagram laid out in a worker and
 * painted with no app. drawnMs runs from the page being asked for to its diagram on the screen. With the app drawing the
 * link, as it did until 2026-12-18: TBT 222-328 ms on TEST, the app's words the largest paint, the diagram at 1740-1835 ms
 * on a local production build. With the first page, on the same build: TBT 0, the diagram at 177-203 ms.
 */
export const DRAW_BUDGET = Object.freeze({ tbtMs: 200, cls: 0.005, lcpMs: 600, drawnMs: 1500 })

/**
 * /login and /signup (server/first-load/auth-shell.mjs): the heading and the form from the HTML, then the app's own form
 * in their place. Until 2026-12-19 the app drew both, /signup over My slates; this script (4x CPU) on a local production
 * build of the Mac then read the app's heading as the largest paint at 1060 ms (/login) and 1696 ms (/signup), TBT 130 and
 * 214. With the form in the HTML: 60 and 48 ms, TBT 103 and 86 (Lighthouse mobile: LCP 6.9 and 9.3 s to 0.9 s).
 * Nothing may move as the app takes over, so the layout shift is held where it was measured, not at the 0.1 of other pages.
 */
export const AUTH_BUDGET = Object.freeze({ tbtMs: 200, cls: 0.005, lcpMs: 600 })

/**
 * A private board opened again by its own signed-in person (server/first-load/own-name-shell.mjs): its name comes from this
 * person's device, before the app. Its main-thread budget is every slate's; its largest paint and layout shift are held
 * to the server-painted forms' (AUTH_BUDGET). Measured (4x CPU, medians of 3): without the name, LCP 1272 ms (the app's own
 * title), TBT 254 and layout shift 0.002; with it, 56 ms, 251 and 0.001.
 */
export const OWN_BOARD_BUDGET = Object.freeze({ ...CANVAS_PAGE_BUDGET, cls: 0.005, lcpMs: 600 })

/** Over the time a page's diagram has to show in? → the reasons, [] when within or when the page draws none. */
export function overDrawn(drawnMs, budget) {
  if (!Number.isFinite(budget.drawnMs)) return []
  if (!Number.isFinite(drawnMs)) return [`the diagram never showed (budget ${budget.drawnMs} ms)`]
  return drawnMs > budget.drawnMs ? [`diagram at ${drawnMs} ms > ${budget.drawnMs} ms`] : []
}

/** The budget a page is held to: a slate's page, the library's index, a diagram link's, or every other public page's. */
export function budgetFor(path) {
  const at = String(path)
  if (/^\/canvas\//.test(at)) return CANVAS_PAGE_BUDGET
  if (/^\/library(\?|$)/.test(at)) return LIBRARY_INDEX_BUDGET
  if (/^\/draw(\?|#|$)/.test(at)) return DRAW_BUDGET
  if (/^\/(login|signup)(\?|$)/.test(at)) return AUTH_BUDGET
  return BOOT_BUDGET
}

/** Over the budget? → the reasons, [] when within. A budget with lcpMs holds the largest paint's time too. */
export function overBudget({ tbtMs, cls, lcpMs = null }, budget = BOOT_BUDGET) {
  const reasons = []
  if (tbtMs > budget.tbtMs) reasons.push(`TBT ${tbtMs} ms > ${budget.tbtMs} ms`)
  if (cls > budget.cls) reasons.push(`CLS ${cls} > ${budget.cls}`)
  if (Number.isFinite(budget.lcpMs) && !(Number.isFinite(lcpMs) && lcpMs <= budget.lcpMs)) reasons.push(!Number.isFinite(lcpMs) ? `no LCP measured (budget ${budget.lcpMs} ms)` : `LCP ${lcpMs} ms > ${budget.lcpMs} ms`)
  return reasons
}

const showsDiagram = (path) => /\/draw(\?[^#]*)?#./.test(path)

async function measure(browser, url, { storageState } = {}) {
  const context = await browser.newContext({ ...(storageState && { storageState }), viewport: { width: 412, height: 823 }, deviceScaleFactor: 1.75, isMobile: true, hasTouch: true })
  const page = await context.newPage()
  const cdp = await context.newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  await page.addInitScript((selector) => {
    window.__boot = { tasks: [], shifts: [], paints: [], serverPage: false, served: false }
    // the server's words, if this page showed them (shown before any app script runs)
    document.addEventListener('DOMContentLoaded', () => {
      const words = document.getElementById('sb-ssr') || document.getElementById('sb-new') || document.getElementById('sb-canvas') || document.getElementById('sb-draw') || document.getElementById('sb-auth')
      window.__boot.form = words?.id === 'sb-auth'
      window.__boot.served = Boolean(words)
      window.__boot.serverPage = Boolean(words && !words.hidden)
    })
    // a diagram link's drawing: when it is whole on the screen
    if (window.location.pathname === '/draw') {
      const look = () => {
        if (document.querySelector('[data-testid="draw-link-drawing"][data-state="drawn"]')) window.requestAnimationFrame(() => { window.__boot.drawn = window.performance.now() })
        else window.requestAnimationFrame(look)
      }
      window.requestAnimationFrame(look)
    }
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) {
          const el = e.element
          window.__boot.paints.push({ startTime: e.startTime, size: e.size, from: el?.closest?.(selector) ? 'server' : 'app', label: el ? el.tagName.toLowerCase() + (el.id ? '#' + el.id : el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : '') : null })
        }
      }).observe({ type: 'largest-contentful-paint', buffered: true })
      new PerformanceObserver((list) => { for (const e of list.getEntries()) window.__boot.tasks.push({ startTime: e.startTime, duration: e.duration }) }).observe({ type: 'longtask', buffered: true })
      new PerformanceObserver((list) => { for (const e of list.getEntries()) window.__boot.shifts.push({ startTime: e.startTime, value: e.value, hadRecentInput: e.hadRecentInput }) }).observe({ type: 'layout-shift', buffered: true })
    } catch { /* an old browser: nothing measured */ }
  }, SERVER_SELECTOR)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  // the app keeps a live connection open, so "network idle" may never come: the page's load, then its hand-off (the app
  // has drawn the page: html.sb-drawn, imports/api/client/page-drawn.mjs; on /new, the start page's own heading) or
  // 15 s, then 3 s more
  await page.goto(url, { waitUntil: 'load', timeout: 60000 })
  if (showsDiagram(url)) await page.waitForFunction(() => window.__boot.drawn, null, { timeout: 30000 }).catch(() => {})
  else await page.waitForFunction(() => document.documentElement.classList.contains('sb-drawn')
    || Boolean(document.getElementById('sb-new') && document.querySelector('#react-target h1'))
    // the sign-in and sign-up forms: the app's own has taken over
    || Boolean(window.__boot.form && !document.getElementById('sb-auth')), null, { timeout: 15000 }).catch(() => {})
  await page.waitForTimeout(3000)
  const seen = await page.evaluate(() => window.__boot)
  await context.close()
  const lcp = seen.paints.at(-1)
  return { tbtMs: blockingTime(seen.tasks), cls: layoutShift(seen.shifts), longest: Math.round(Math.max(0, ...seen.tasks.map((t) => t.duration))), tasks: seen.tasks.length, errors,
    drawnMs: Number.isFinite(seen.drawn) ? Math.round(seen.drawn) : null,
    lcpMs: lcp ? Math.round(lcp.startTime) : null, lcpFrom: lcp?.from ?? null, lcpLabel: lcp?.label ?? null, paint: largestPaintReasons(seen.paints, { serverPage: seen.serverPage, served: seen.served }) }
}

/**
 * A made-up account with a private board of its own, opened once more so that this browser knows its name: the board's
 * path and the browser's storage, for measuring the openings after that.
 */
async function makeOwnBoard(browser, origin) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const page = await context.newPage()
  await page.goto(`${origin}/login?probe=1`)
  await page.waitForFunction(() => window.Accounts && window.Meteor?.status().connected, null, { timeout: 60000 })
  await page.evaluate(() => new Promise((ok, no) => {
    window.Accounts.createUser({ email: `budget-${window.crypto.randomUUID()}@qa.slatebox.invalid`, password: window.crypto.randomUUID(), profile: { firstName: 'Budget', lastName: 'Check' } }, (error) => (error ? no(error) : ok()))
  }))
  await page.goto(`${origin}/new?empty=1`)
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 120000 })
  const key = new URL(page.url()).pathname.split('/')[2]
  await page.waitForFunction(() => Boolean(window.slate?.v2?.addNode), null, { timeout: 90000 })
  await page.evaluate(() => window.slate.v2.addNode({ xPos: 200, yPos: 200, width: 220, height: 90, text: 'A note on a private board' }))
  await page.waitForTimeout(4000)
  // a board made here is kept on the device from its next opening on
  await page.goto(`${origin}/canvas/${key}`)
  await page.waitForFunction((id) => (window.localStorage.getItem('slatebox:own-names') || '').includes(id), key, { timeout: 30000 })
    .catch(() => { throw new Error('the private board\'s name was not kept on its person\'s device') })
  await page.waitForTimeout(2000)
  const storageState = await context.storageState()
  await context.close()
  return { path: `/canvas/${key}`, storageState }
}

/** A private board opened again by its own person, three times: → 1 when over OWN_BOARD_BUDGET, else 0. */
async function ownBoardRow(browser, origin) {
  const { path, storageState } = await makeOwnBoard(browser, origin)
  const runs = []
  for (let i = 0; i < 3; i += 1) runs.push(await measure(browser, origin + path, { storageState }))
  const lcps = runs.map((r) => r.lcpMs).filter(Number.isFinite)
  const reasons = overBudget({ tbtMs: middle(runs.map((r) => r.tbtMs)), cls: middle(runs.map((r) => r.cls)), lcpMs: lcps.length === runs.length ? middle(lcps) : null }, OWN_BOARD_BUDGET)
  // in every run the name has to be there from this device, and stay the largest paint
  if (runs.some((r) => r.lcpFrom !== 'server')) reasons.push('the largest paint is the app\'s, not the name kept on this device')
  const errors = [...new Set(runs.flatMap((r) => r.errors))]
  if (errors.length) reasons.push(`page errors: ${errors.slice(0, 3).join(' | ')}`)
  console.log(`${reasons.length ? 'FAIL' : 'ok  '} private board, again  TBT ${runs.map((r) => r.tbtMs).join('/')} ms  longest ${runs.map((r) => r.longest).join('/')} ms  CLS ${runs.map((r) => r.cls).join('/')}  LCP ${runs.map((r) => `${r.lcpMs}${r.lcpFrom === 'app' ? `(app ${r.lcpLabel})` : ''}`).join('/')} ms${reasons.length ? '  ' + reasons.join('; ') : ''}`)
  return reasons.length ? 1 : 0
}

async function main(argv) {
  const { origin, paths } = budgetPaths(argv, process.env)
  const ownBoard = argv.includes(OWN_BOARD_FLAG)
  if (!origin) {
    console.error('usage: node scripts/boot-tbt-budget.mjs <origin> [<path> ...] [--canvas <share id>] [--private]')
    return 2
  }
  const { chromium } = await import('playwright')
  // CHROME_PATH: a Chromium of your own, where Playwright's is not installed
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})
  let failed = 0
  try {
    for (const path of paths) {
      const runs = []
      for (let i = 0; i < 3; i += 1) runs.push(await measure(browser, origin + path))
      const lcps = runs.map((r) => r.lcpMs).filter(Number.isFinite)
      const counted = { tbtMs: middle(runs.map((r) => r.tbtMs)), cls: middle(runs.map((r) => r.cls)), lcpMs: lcps.length === runs.length ? middle(lcps) : null }
      const reasons = overBudget(counted, budgetFor(path))
      // (every run has to show it: a diagram that came once in three is not there)
      if (showsDiagram(path)) reasons.push(...overDrawn(runs.every((r) => Number.isFinite(r.drawnMs)) ? middle(runs.map((r) => r.drawnMs)) : null, budgetFor(path)))
      const paint = [...new Set(runs.flatMap((r) => r.paint))]
      if (paint.length) reasons.push(...paint)
      const errors = [...new Set(runs.flatMap((r) => r.errors))]
      if (errors.length) reasons.push(`page errors: ${errors.slice(0, 3).join(' | ')}`)
      if (reasons.length) failed += 1
      console.log(`${reasons.length ? 'FAIL' : 'ok  '} ${path.length > 40 ? `${path.slice(0, 24)}…` : path}  TBT ${runs.map((r) => r.tbtMs).join('/')} ms  longest ${runs.map((r) => r.longest).join('/')} ms  CLS ${runs.map((r) => r.cls).join('/')}  LCP ${runs.map((r) => `${r.lcpMs}${r.lcpFrom === 'app' ? `(app ${r.lcpLabel})` : ''}`).join('/')} ms${showsDiagram(path) ? `  diagram ${runs.map((r) => r.drawnMs).join('/')} ms` : ''}${reasons.length ? '  ' + reasons.join('; ') : ''}`)
    }
    if (ownBoard) failed += await ownBoardRow(browser, origin)
  } finally {
    await browser.close()
  }
  return failed ? 1 : 0
}

if (import.meta.url === `file://${process.argv[1]}`) process.exitCode = await main(process.argv.slice(2))
