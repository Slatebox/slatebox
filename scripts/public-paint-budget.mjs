// The first-paint budget of the public pages (public pages first paint, 2026-12-11), without a browser or a trace.
// Lighthouse on a phone profile put the library item and /courses at LCP 9-10 s: their largest paint was the app's own
// hero art, drawn only after 1.4 MB of script. Now the page's words come in the HTML and are painted from it, so what
// the largest paint waits for is countable: the HTML up to the end of that page, and the requests that block the first
// render (stylesheets and scripts that hold the parser before it). Both are measured here, from the served HTML.
//
//   node scripts/public-paint-budget.mjs <url> [<url> ...]   fetches each page (its blocking stylesheets, its title's face) and
//                                                            fails when one is over the budget
//   node scripts/public-paint-budget.mjs --origin <origin>   the same for each of PAINT_PATHS on that origin
// Live, each blocking request must also be kept a year or say immutable (blockingCacheProblems, speed P2-5).
// scripts/first-load.test.mjs runs the same rules on the page as the server composes it.
//
// 2026-12-13 (/new LCP): /new's question (#sb-new, server/first-load/new-shell.mjs) painted first, then the app drew its
// own heading slightly larger after 1.5 MB of script, and Chrome took that as the LCP (Lighthouse mobile 9.5-10.8 s).
// A page whose title waits for its own face (font-display: block, so it never paints in a smaller fallback) must ask
// for that face from the <head>, and the face's bytes count on the first paint's path. On /new the title must wait so.
// scripts/boot-tbt-budget.mjs checks in a browser that the largest paint stays the server's words.
//
// 2026-12-14 (r12 walk D): /new?probe=1 (the walkers' own address) measured LCP 9.4 s against 0.92 s for /new: the
// question's script left it hidden for any tag it did not know (probe=1 among them), so the app's heading was the only
// large paint. The question's script is now run here for the addresses a first visit arrives with (SHOWN_FOR), on the
// page as served, and the page fails when one of them keeps the question hidden.
//
// 2026-12-14 (library item LCP): /library/rag-vs-fine-tuning read 0.93 s or 1.60 s run to run. The splash's line painted in
// one frame and the page's words in the next; Lighthouse puts a text LCP that misses the first paint's frame on a slower
// path. The library's pages and /courses must now open the body (server/first-load/page-lead.mjs).
//
// 2026-12-14 (canvas phone LCP): a slate's link on a phone read LCP 11.2 s (PROD, 60-note unlisted slate): the app's
// "Slates open in view mode here." box, drawn after the whole app, was larger than anything the shell had painted. A
// slate's shell (#sb-canvas) must carry that box (hidden until its script finds a phone), and SLATEBOX_PAINT_SLATE (a
// share id) adds that slate's /canvas page and a tagged arrival (?srsltid=x) on the first URL's origin to the pages checked.
import { runInNewContext } from 'node:vm'
import { brotliCompressSync, constants as zlib } from 'node:zlib'

// The public pages a visitor or a crawler arrives on, checked by --origin: / (the site's "Open app", 2026-12-13: a first
// visit reads the start page's question there, server/first-load/new-shell.mjs), /new, the library and the courses.
// (A library item's page needs a slug of that server's: name its URL.)
export const PAINT_PATHS = Object.freeze(['/', '/new', '/library', '/courses'])

/** A slate's pages: as its link opens it, and from a Google search result (boot-tbt-budget.mjs CANVAS_TAGS). */
export const SLATE_TAGS = Object.freeze(['', '?srsltid=x'])

/**
 * The URLs to check from the command line: each URL given, or each of PAINT_PATHS on --origin's origin; and with
 * SLATEBOX_PAINT_SLATE (a slate's share id), its /canvas pages (SLATE_TAGS) on the first URL's origin.
 */
export function paintUrls(argv, env = {}) {
  const args = [...(argv || [])]
  const at = args.indexOf('--origin')
  let urls = args
  if (at !== -1) {
    const origin = String(args[at + 1] || '').replace(/\/+$/, '')
    if (!origin) return []
    args.splice(at, 2)
    urls = [...PAINT_PATHS.map((path) => origin + path), ...args]
  }
  const slate = String(env?.SLATEBOX_PAINT_SLATE ?? '').trim()
  if (!urls.length || !/^[A-Za-z0-9_-]{1,80}$/.test(slate)) return urls
  let origin = null
  try { origin = new URL(urls[0]).origin } catch { return urls }
  return [...urls, ...SLATE_TAGS.map((tag) => `${origin}/canvas/${slate}${tag}`)]
}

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
  // the library's pages and /courses (#sb-ssr), /new's question (#sb-new), or a public slate's name (#sb-canvas)
  const found = /<main id="(sb-ssr|sb-new|sb-canvas)"/.exec(text)
  const id = found ? found[1] : null
  const mainAt = found ? found.index : -1
  const mainEnd = mainAt >= 0 ? text.indexOf('</main>', mainAt) : -1
  const lcpInHtml = mainAt >= 0 && mainEnd > mainAt && /<h1(\s[^>]*)?>[^<]+<\/h1>/.test(text.slice(mainAt, mainEnd))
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
  // drawn over the boot splash (z-index 1, client/main.html); the library's pages are hidden only once the app has drawn
  // the page; /new's question when the app draws anything (what it draws first is smaller, and the question's title is
  // kept the largest paint by its face below)
  const style = before.slice(0, mainAt >= 0 ? mainAt : 0)
  // a public slate's name (server/first-load/canvas-shell.mjs): over the splash, and hidden only once the app has drawn the slate
  const coversSplash = id === 'sb-new'
    ? /#sb-new\{position:fixed;inset:0;z-index:([2-9]|\d\d)/.test(style) && /#react-target:not\(:empty\)~#sb-new:not\(:focus-within\):not\(\[data-sb-sent\]\)\{display:none\}/.test(style)
    : id === 'sb-canvas'
    ? /#sb-canvas\{position:fixed;inset:0;z-index:([2-9]|\d\d)/.test(style) && /html\.sb-drawn #sb-canvas\{display:none\}/.test(style)
      && !/#react-target:not\(:empty\)~#sb-canvas/.test(style)
    : /#sb-ssr\{position:fixed;inset:0;z-index:([2-9]|\d\d)/.test(style) && /html\.sb-drawn #sb-ssr\{display:none\}/.test(style)
      && !/#react-target:not\(:empty\)~#sb-ssr/.test(style)
  // the title's face: one that blocks (never a fallback paint) is waited for, so it has to be asked for from the head
  const family = id ? new RegExp(`#${id} h1\\{[^}]*font-family:\\s*([^,;}]+)`).exec(style)?.[1]?.trim().replace(/^["']|["']$/g, '') : null
  let titleFace = null
  for (const m of style.matchAll(/@font-face\{([^}]*)\}/g)) {
    const rule = m[1]
    const name = /font-family:\s*([^;]+)/.exec(rule)?.[1]?.trim().replace(/^["']|["']$/g, '')
    if (!family || name !== family || !/font-display:\s*block/.test(rule)) continue
    titleFace = /src:\s*url\(["']?([^"')]+)["']?\)/.exec(rule)?.[1] ?? null
  }
  const head = text.slice(0, Math.max(0, text.indexOf('</head>')))
  const titleFacePreloaded = Boolean(titleFace) && [...head.matchAll(/<link\b[^>]*>/gi)].some(({ 0: tag }) =>
    (attr(tag, 'rel') || '').toLowerCase() === 'preload' && (attr(tag, 'as') || '').toLowerCase() === 'font' && attr(tag, 'href') === titleFace && hasAttr(tag, 'crossorigin'))
  // the library's pages and /courses (#sb-ssr) open the body: nothing of the static body (the boot splash and its inline
  // script, which waits for the stylesheets) goes before them, so no frame paints the splash alone first
  const bodyAt = text.search(/<body[\s>]/i)
  const leadsBody = bodyAt >= 0 && mainAt > bodyAt && !/id="sb-boot"|<script\b/i.test(text.slice(bodyAt, mainAt))
  return { page: id, lcpInHtml, coversSplash, leadsBody, blocking, titleFace, titleFacePreloaded, htmlBeforeLcp: before }
}

// The addresses a fresh visitor reaches /new or /start with that open the plain start page (creationRoute 'first'), so
// the question must show for each: none, our own probe mark (the walks measure /new?probe=1), campaign tags and the ad
// and search click ids.
export const SHOWN_FOR = Object.freeze(['', '?probe=1', '?ref=slatebox.com&utm_source=x', '?gclid=1', '?gad_source=1&gbraid=x', '?srsltid=x', '?fbclid=x'])

/**
 * Whether /new's question shows for a fresh visitor (no storage, no cookie, no referrer) at `search`: the page's own
 * script for #sb-new, run as the browser would before any app script. → true | false | null (no such script)
 */
export function questionShows(html, search = '', pathname = '/new') {
  const text = String(html ?? '')
  const mainEnd = text.indexOf('</main>', Math.max(0, text.indexOf('<main id="sb-new"')))
  if (!/<main id="sb-new"/.test(text) || mainEnd < 0) return null
  const script = /^<script>([\s\S]*?)<\/script>/.exec(text.slice(mainEnd + '</main>'.length))?.[1]
  if (!script) return null
  const el = { hidden: true, className: '' }
  const store = { getItem: () => null, key: () => null, length: 0 }
  try {
    runInNewContext(script, {
      document: { getElementById: (id) => (id === 'sb-new' ? el : null), referrer: '', cookie: '', documentElement: { setAttribute() {} } },
      location: { protocol: 'https:', pathname, search, hash: '', replace() {} },
      URLSearchParams, URL, localStorage: store, sessionStorage: store,
    }, { timeout: 1000 })
  } catch { return null }
  return el.hidden === false
}

/**
 * The budget's verdict. `sizes` gives each blocking request's bytes (brotli), as fetched; a request with no size
 * counts 0 bytes but still counts as a request. `path`: the page's path; on /new and /start the question must show for
 * each of SHOWN_FOR.
 */
export function paintBudget(html, sizes = {}, { path = '' } = {}) {
  const paint = firstPaintOf(html)
  const htmlBytesBr = br(paint.htmlBeforeLcp)
  // the title's face is on the path when the title waits for it (woff2: its own bytes, already compressed)
  const criticalBytesBr = htmlBytesBr + paint.blocking.reduce((sum, href) => sum + (sizes[href] || 0), 0) + (paint.titleFace ? sizes[paint.titleFace] || 0 : 0)
  const problems = []
  if (!paint.lcpInHtml) problems.push('the page\'s words are not in the HTML (no <main id="sb-ssr">, <main id="sb-new"> or <main id="sb-canvas"> with an <h1>)')
  if (paint.page === 'sb-new' && !paint.titleFace) problems.push('/new\'s title paints in whatever face is there first, so the app\'s own heading can paint larger and become the LCP (no font-display: block face for #sb-new h1)')
  if (paint.titleFace && !paint.titleFacePreloaded) problems.push(`the title waits for ${paint.titleFace}, which nothing asks for from the <head> (<link rel="preload" as="font" crossorigin>)`)
  if (paint.page === 'sb-new' && ['/new', '/start'].includes(String(path).replace(/\/+$/, ''))) {
    const hidden = SHOWN_FOR.filter((search) => questionShows(html, search, path) !== true)
    if (hidden.length) problems.push(`/new's question stays hidden for a first visit at ${hidden.map((q) => path + q).join(', ')}, so the app's heading, drawn after the whole bundle, is the LCP`)
  }
  if (paint.page === 'sb-canvas' && !/<div class="sb-canvas-notice" hidden>(<p>[^<]+<\/p>)+<\/div>/.test(paint.htmlBeforeLcp)) {
    problems.push('the slate\'s shell has no phone view-mode box (#sb-canvas .sb-canvas-notice), so on a phone the app\'s box, drawn after the whole app, can be the largest paint')
  }
  if (paint.page === 'sb-ssr' && !paint.leadsBody) problems.push('the page\'s words come after the boot splash or a script in the body, so a frame can paint the splash alone and the words a frame later, which Lighthouse counts on its slow LCP path (server/first-load/page-lead.mjs)')
  if (!paint.coversSplash) problems.push('the page\'s words sit under the boot splash, or go before the app has drawn the page')
  if (paint.blocking.length > PAINT_BUDGET.blockingRequests) problems.push(`${paint.blocking.length} requests block the first paint (budget ${PAINT_BUDGET.blockingRequests}): ${paint.blocking.join(', ')}`)
  if (htmlBytesBr > PAINT_BUDGET.htmlBytesBr) problems.push(`${htmlBytesBr} B (brotli) of HTML before the page's words end (budget ${PAINT_BUDGET.htmlBytesBr})`)
  if (criticalBytesBr > PAINT_BUDGET.criticalBytesBr) problems.push(`${criticalBytesBr} B (brotli) on the first paint's path (budget ${PAINT_BUDGET.criticalBytesBr})`)
  return { ok: problems.length === 0, problems, blocking: paint.blocking, htmlBytesBr, criticalBytesBr }
}

/**
 * The blocking requests a CDN or browser may not keep: every stylesheet or script in front of the first paint is asked
 * for on each visit unless its Cache-Control keeps it a year (max-age of 31536000 or more) or says immutable. A name that
 * changes with the content (the fonts stylesheet, scripts/fonts-css-hash.mjs; Meteor's bundle) makes that safe.
 * @param {Record<string, string|null>} cacheControlByHref each blocking href's Cache-Control header
 */
export function blockingCacheProblems(cacheControlByHref) {
  const problems = []
  for (const [href, value] of Object.entries(cacheControlByHref || {})) {
    const header = String(value || '').toLowerCase()
    const maxAge = Number(/(?:^|[,\s])max-age=(\d+)/.exec(header)?.[1] || 0)
    if (/(?:^|[,\s])immutable(?:$|[,\s])/.test(header) || maxAge >= 31536000) continue
    problems.push(`${href} blocks the first paint and is kept only "${value || 'no Cache-Control'}" (name it by its content and keep it a year, immutable)`)
  }
  return problems
}

async function main(urls) {
  const UA = 'Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36'
  let failed = false
  for (const url of urls) {
    const html = await (await fetch(url, { headers: { 'user-agent': UA } })).text()
    const { blocking, titleFace } = firstPaintOf(html)
    const sizes = {}
    const caching = {}
    for (const href of blocking) {
      try {
        const response = await fetch(new URL(href, url), { headers: { 'user-agent': UA } })
        caching[href] = response.headers.get('cache-control')
        sizes[href] = br(await response.text())
      } catch { sizes[href] = 0; caching[href] = null }
    }
    if (titleFace) {
      try { sizes[titleFace] = (await (await fetch(new URL(titleFace, url), { headers: { 'user-agent': UA } })).arrayBuffer()).byteLength } catch { sizes[titleFace] = 0 }
    }
    const budget = paintBudget(html, sizes, { path: new URL(url).pathname })
    const problems = [...budget.problems, ...blockingCacheProblems(caching)]
    const verdict = { ...budget, ok: problems.length === 0, problems }
    console.log(JSON.stringify({ url, ...verdict, sizes, caching }))
    if (!verdict.ok) failed = true
  }
  process.exit(failed ? 1 : 0)
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const urls = paintUrls(process.argv.slice(2), process.env)
  if (!urls.length) {
    console.error('usage: node scripts/public-paint-budget.mjs <url> [<url> ...] | --origin <origin>')
    process.exit(2)
  }
  main(urls)
}
