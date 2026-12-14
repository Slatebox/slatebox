// A fresh guest at bare /canvas gets a painted page, never a blank one (r10 walk, 2026-12-14: TEST v2.39.0 and PROD
// v2.38.0 showed a fresh guest a blank white page there, LCP 4.6 s on the cookie notice). The server now sends bare
// /canvas to /new (server/first-load/new-shell.mjs bareCanvasRedirect), whose question is painted from the HTML.
//
//   node scripts/bare-canvas-paint.mjs <origin>     e.g. https://test.slatebox.com or http://localhost:3000
//
// Opens <origin>/canvas three times, each in a fresh context (no cache, no cookies, no session) on a phone-sized
// window, and fails (exit 1) when a run is left on /canvas, paints no words of its own by PAINT_BY_MS, or goes blank
// later (the walk's page painted the cookie line at 0.5 s and was empty from 1.5 s on). Needs Playwright's Chromium
// (or CHROME_PATH). scripts/first-load.test.mjs tests the verdict.

/** When the page's own words must be painted by (Lighthouse's good LCP is 2.5 s; /new paints its question in ~0.9 s). */
export const PAINT_BY_MS = 2500
/** When the page is read again for words after the first paint (the blank page emptied itself by 1.5 s). */
export const SAMPLE_AT_MS = Object.freeze([1500, 3000, 6000])
/** Words that are not the page's own: the cookie notice is all the blank page ever painted. */
const NOT_THE_PAGE = /^\s*(cookies keep you signed in\.?\s*got it\.?)?\s*$/i

/**
 * One run's verdict. run: { path (where it ended up), lcpMs (the largest paint, or null), lcpText (its words),
 * samples: [{ at, text }] (the page's visible words at each moment) }. → the reasons, [] when fine. Pure.
 */
export function bareCanvasReasons(run) {
  const reasons = []
  const path = String(run?.path || '').replace(/\/+$/, '')
  if (path === '/canvas') reasons.push('still on bare /canvas: nothing sent it on')
  if (!Number.isFinite(run?.lcpMs) || NOT_THE_PAGE.test(String(run?.lcpText || ''))) reasons.push('no words of the page painted (only the cookie notice, or nothing)')
  else if (run.lcpMs > PAINT_BY_MS) reasons.push(`its words painted at ${Math.round(run.lcpMs)} ms (budget ${PAINT_BY_MS} ms)`)
  for (const sample of run?.samples || []) {
    if (NOT_THE_PAGE.test(String(sample.text || ''))) reasons.push(`blank at ${sample.at} ms`)
  }
  return reasons
}

async function measure(browser, url) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true })
  const page = await context.newPage()
  await page.addInitScript(() => {
    window.__paints = []
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) window.__paints.push({ startTime: e.startTime, text: (e.element?.innerText || e.element?.textContent || '').trim().slice(0, 200) })
      }).observe({ type: 'largest-contentful-paint', buffered: true })
    } catch { /* an old browser: nothing measured */ }
  })
  const started = Date.now()
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 })
  const samples = []
  for (const at of SAMPLE_AT_MS) {
    const wait = at - (Date.now() - started)
    if (wait > 0) await page.waitForTimeout(wait)
    // the page's own words, the cookie notice left out
    const text = await page.evaluate(() => (document.body
      ? [...document.body.querySelectorAll('h1, h2, p, a, button, label, li')].filter((el) => !el.closest('.CookieConsent') && el.offsetParent !== null).map((el) => el.innerText.trim()).filter(Boolean).join(' ').slice(0, 400)
      : '')).catch(() => '')
    samples.push({ at, text })
  }
  const paints = await page.evaluate(() => window.__paints || []).catch(() => [])
  const last = paints.at(-1)
  const run = { path: new URL(page.url()).pathname, lcpMs: last ? last.startTime : null, lcpText: last?.text || '', samples }
  await context.close()
  return run
}

async function main(argv) {
  const origin = String(argv[0] || '').replace(/\/+$/, '')
  if (!origin) {
    console.error('usage: node scripts/bare-canvas-paint.mjs <origin>')
    return 2
  }
  const { chromium } = await import('playwright')
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})
  let failed = 0
  try {
    for (let i = 0; i < 3; i += 1) {
      const run = await measure(browser, origin + '/canvas')
      const reasons = bareCanvasReasons(run)
      if (reasons.length) failed += 1
      console.log(`${reasons.length ? 'FAIL' : 'ok  '} /canvas -> ${run.path}  LCP ${run.lcpMs === null ? 'none' : Math.round(run.lcpMs) + ' ms'} "${run.lcpText.slice(0, 60)}"  words at ${run.samples.map((s) => `${s.at}:${s.text ? s.text.length : 0}`).join(' ')}${reasons.length ? '  ' + reasons.join('; ') : ''}`)
    }
  } finally {
    await browser.close()
  }
  return failed ? 1 : 0
}

if (import.meta.url === `file://${process.argv[1]}`) process.exitCode = await main(process.argv.slice(2))
