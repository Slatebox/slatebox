// The first-paint budget of the public pages (public pages first paint, 2026-12-11), without a browser or a trace.
// Lighthouse on a phone profile put the library item and /courses at LCP 9-10 s: their largest paint was the app's own
// hero art, drawn only after 1.4 MB of script. Now the page's words come in the HTML and are painted from it, so what
// the largest paint waits for is countable: the HTML up to the end of that page, and the requests that block the first
// render (stylesheets and scripts that hold the parser before it). Both are measured here, from the served HTML.
//
//   node scripts/public-paint-budget.mjs <url> [<url> ...]   fetches each page (and its blocking stylesheets) and
//                                                            fails when one is over the budget
// scripts/first-load.test.mjs runs the same rules on the page as the server composes it.
import { brotliCompressSync, constants as zlib } from 'node:zlib'

// LCP_BUDGET: what a public page may need before its words paint. Lighthouse's slow 4G (1.6 Mbit/s, 150 ms RTT)
// spends about 0.5 s on 40 KB and a round trip per blocking request; with 3 at most, the words paint well under 2.5 s.
export const PAINT_BUDGET = Object.freeze({ blockingRequests: 3, criticalBytesBr: 40_000, htmlBytesBr: 20_000 })

const br = (text) => brotliCompressSync(Buffer.from(text), { params: { [zlib.BROTLI_PARAM_QUALITY]: 11 } }).length
const attr = (tag, name) => new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag)?.slice(2).find((v) => v !== undefined) ?? null
const hasAttr = (tag, name) => new RegExp(`\\s${name}(\\s|=|>|/)`, 'i').test(tag)

/**
 * What the page's first paint of its own words waits for.
 * @param {string} html the served page
 * @returns {{ lcpInHtml: boolean, coversSplash: boolean, blocking: string[], htmlBeforeLcp: string }}
 */
export function firstPaintOf(html) {
  const text = String(html ?? '')
  const mainAt = text.indexOf('<main id="sb-ssr"')
  const mainEnd = mainAt >= 0 ? text.indexOf('</main>', mainAt) : -1
  const lcpInHtml = mainAt >= 0 && mainEnd > mainAt && /<h1>[^<]+<\/h1>/.test(text.slice(mainAt, mainEnd))
  const before = mainEnd > 0 ? text.slice(0, mainEnd + '</main>'.length) : text
  const blocking = []
  for (const m of before.matchAll(/<link\b[^>]*>/gi)) {
    const tag = m[0]
    if ((attr(tag, 'rel') || '').toLowerCase() !== 'stylesheet') continue
    const media = (attr(tag, 'media') || 'all').toLowerCase()
    if (media === 'print' || hasAttr(tag, 'disabled')) continue
    blocking.push(attr(tag, 'href'))
  }
  for (const m of before.matchAll(/<script\b[^>]*>/gi)) {
    const tag = m[0]
    // a module waits like defer; a type that is no JavaScript (text/plain: the app's bundle named before it is asked
    // for, server/first-load/bundle-after-paint.mjs) is never fetched at all
    const type = (attr(tag, 'type') || '').toLowerCase()
    const runs = !type || /^(text|application)\/(x-)?(java|ecma)script$/.test(type)
    if (!attr(tag, 'src') || hasAttr(tag, 'async') || hasAttr(tag, 'defer') || !runs) continue
    blocking.push(attr(tag, 'src'))
  }
  // drawn over the boot splash (z-index 1, client/main.html), hidden only once the app has drawn the page
  const style = before.slice(0, mainAt >= 0 ? mainAt : 0)
  const coversSplash = /#sb-ssr\{position:fixed;inset:0;z-index:([2-9]|\d\d)/.test(style) && /html\.sb-drawn #sb-ssr\{display:none\}/.test(style)
    && !/#react-target:not\(:empty\)~#sb-ssr/.test(style)
  return { lcpInHtml, coversSplash, blocking, htmlBeforeLcp: before }
}

/**
 * The budget's verdict. `sizes` gives each blocking request's bytes (brotli), as fetched; a request with no size
 * counts 0 bytes but still counts as a request.
 */
export function paintBudget(html, sizes = {}) {
  const paint = firstPaintOf(html)
  const htmlBytesBr = br(paint.htmlBeforeLcp)
  const criticalBytesBr = htmlBytesBr + paint.blocking.reduce((sum, href) => sum + (sizes[href] || 0), 0)
  const problems = []
  if (!paint.lcpInHtml) problems.push('the page\'s words are not in the HTML (no <main id="sb-ssr"> with an <h1>)')
  if (!paint.coversSplash) problems.push('the page\'s words sit under the boot splash, or go before the app has drawn the page')
  if (paint.blocking.length > PAINT_BUDGET.blockingRequests) problems.push(`${paint.blocking.length} requests block the first paint (budget ${PAINT_BUDGET.blockingRequests}): ${paint.blocking.join(', ')}`)
  if (htmlBytesBr > PAINT_BUDGET.htmlBytesBr) problems.push(`${htmlBytesBr} B (brotli) of HTML before the page's words end (budget ${PAINT_BUDGET.htmlBytesBr})`)
  if (criticalBytesBr > PAINT_BUDGET.criticalBytesBr) problems.push(`${criticalBytesBr} B (brotli) on the first paint's path (budget ${PAINT_BUDGET.criticalBytesBr})`)
  return { ok: problems.length === 0, problems, blocking: paint.blocking, htmlBytesBr, criticalBytesBr }
}

async function main(urls) {
  const UA = 'Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36'
  let failed = false
  for (const url of urls) {
    const html = await (await fetch(url, { headers: { 'user-agent': UA } })).text()
    const { blocking } = firstPaintOf(html)
    const sizes = {}
    for (const href of blocking) {
      try { sizes[href] = br(await (await fetch(new URL(href, url), { headers: { 'user-agent': UA } })).text()) } catch { sizes[href] = 0 }
    }
    const verdict = paintBudget(html, sizes)
    console.log(JSON.stringify({ url, ...verdict, sizes }))
    if (!verdict.ok) failed = true
  }
  process.exit(failed ? 1 : 0)
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv.slice(2))
