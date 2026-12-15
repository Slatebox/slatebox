// The library item page's lead (the item's summary) stays a larger paint than the app's own line of the same words
// (app-drawn LCP, 2026-12-14). PROD /library/reorg-sandbox: the server's lead, 18 px in the fallback face, made 2
// lines narrower than the app's 16 px Manrope ones (15732 px²), so the app's summary, drawn after the whole app, was
// the LCP (Lighthouse mobile x5 median 5.59 s on PROD v2.46.0). The lead is set SSR_LEAD_PX now, a fifth larger
// than the app's line.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { SSR_LEAD_PX, SSR_STYLE, itemMainHtml } from '../web/app/server/seo/library-crawl.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const APP_SUMMARY_PX = 16 // MUI body1 at the theme's fontSize 14 (1rem)

test('the server\'s lead is set a fifth larger than the app\'s line of the same summary', () => {
  const page = read('web/app/imports/ui/pages/LibraryItem.jsx')
  // the app sets the summary as plain body1
  assert.match(page, /<Typography>\{item\.summary\}<\/Typography>/)
  assert.match(read('web/app/imports/ui/common/muiThemes.js'), /typography: \{\n\s+fontSize: 14,/)
  assert.ok(SSR_LEAD_PX >= APP_SUMMARY_PX * 1.2, `${SSR_LEAD_PX}px`)
  assert.ok(SSR_STYLE.includes(`#sb-ssr .sb-ssr-lead{font-size:${SSR_LEAD_PX}px}`))
  // and the lead is the summary
  const html = itemMainHtml({ id: 'i1', slug: 'reorg-sandbox', kind: 'component', status: 'published', title: 'Reorg & hiring sandbox', summary: 'Try who reports to whom before you announce it' }, { appOrigin: 'https://app.slatebox.com' })
  assert.ok(html.includes('<p class="sb-ssr-lead">Try who reports to whom before you announce it</p>'), html.slice(0, 300))
})

// library lead CLS (2026-12-14): at 20 px the lead, painted first in the fallback face, wrapped again when Manrope
// (fonts.css, font-display: swap) came, and the column under it moved: Lighthouse mobile CLS 0.025 on
// /library/roadmap-bets. The page is set in a face of its own, font-display: optional, asked for from the <head>.
test('the server\'s page paints once: its own optional face, preloaded from the head, with no swapping fallback', async () => {
  const { SSR_FACE, SSR_FONT, ssrHead } = await import('../web/app/server/seo/library-crawl.mjs')
  const { NEW_SHELL_FONT } = await import('../web/app/server/first-load/new-shell.mjs')
  // the same file the app's Manrope (latin) is, and /new's question: no new bytes, only asked for sooner
  assert.equal(SSR_FONT, NEW_SHELL_FONT)
  assert.match(read('web/app/public/fonts/fonts.css'), /font-family: 'Manrope';[^}]*src: url\('manrope\/manrope-latin-wght-normal\.woff2'\)/)
  assert.ok(readFileSync(new URL(`../web/app/public${SSR_FONT}`, import.meta.url)).length > 0)
  // the face: optional (never swaps once painted), the whole weight range the page uses (400 to 800)
  const face = [...SSR_STYLE.matchAll(/@font-face\{([^}]*)\}/g)].map((m) => m[1]).find((rule) => rule.includes(`font-family:${SSR_FACE};`))
  assert.ok(face, 'no @font-face for the page\'s own face')
  assert.match(face, /font-display:optional;/)
  assert.ok(face.includes(`src:url(${SSR_FONT}) format("woff2")`), face)
  assert.match(face, /font-weight:200 800;/)
  // the page is set in it, and its fallback is never the app's swapping Manrope family
  const family = /#sb-ssr\{[^}]*font:16px\/1\.55 ([^;}]+)/.exec(SSR_STYLE)?.[1]
  assert.equal(family, `${SSR_FACE},system-ui,sans-serif`)
  assert.doesNotMatch(SSR_STYLE, /font-family:[^;}]*Manrope|font:[^;}]*Manrope/)
  // no rule inside the page sets another family
  assert.equal([...SSR_STYLE.matchAll(/font-family:/g)].length, 1)
  // asked for from the head, crossorigin (a font preload without it is fetched twice), wherever the page is served
  assert.equal(ssrHead(), `<link rel="preload" href="${SSR_FONT}" as="font" type="font/woff2" crossorigin>`)
  const startup = read('web/app/server/startup.js')
  assert.match(startup, /const leadBody = \(sink, html\) => \{\n\s+sink\.appendToHead\(ssrHead\(\)\)/)
  // every #sb-ssr page goes through leadBody (the library, /courses and an item's page), and nothing else serves one
  for (const page of ['libraryIndexMainHtml', 'coursesMainHtml', 'itemMainHtml']) assert.match(startup, new RegExp(`\\b${page}\\(`), page)
  assert.ok([...startup.matchAll(/leadBody\(sink, /g)].length >= 3)
  assert.doesNotMatch(startup, /appendToBody\([^)]*(itemMainHtml|coursesMainHtml|libraryIndexMainHtml)/)
})

// library item CLS (2026-12-14, Lighthouse mobile 0.019 on /library/reorg-sandbox): after the app drew the page, the
// fitted picture grew 260 -> 280 px on a phone, and "Say it like this" stretched the one-column grid past the window.
test('an item page keeps its boxes on a phone once drawn: the picture\'s height and the column\'s width', () => {
  const still = read('web/app/imports/ui/components/library/gallery/LibraryStill.jsx')
  // drawn: FIT_PHONE_HEIGHT on a phone; waiting: the same, for a fitted picture
  assert.match(still, /shape \? \{ height: \{ xs: FIT_PHONE_HEIGHT, sm: 'auto' \}/)
  assert.match(still, /: \{ height: fitShape \? phoneHeight\(height, FIT_PHONE_HEIGHT\) : height \}/)
  assert.match(still, /export const FIT_PHONE_HEIGHT = 280\n/)
  assert.match(still, /export const phoneHeight = \(height, xs\) => \(height && typeof height === 'object' \? \{ \.\.\.height, xs \} : \{ xs, sm: height \}\)/)
  // (a .jsx file: its helper is read out of the source and run as it is written there)
  const phoneHeight = new Function(`return ${/export const phoneHeight = (\(height, xs\) => [^\n]+)/.exec(still)[1]}`)()
  assert.deepEqual(phoneHeight({ xs: 260, sm: 380, md: 480 }, 280), { xs: 280, sm: 380, md: 480 })
  assert.deepEqual(phoneHeight(180, 280), { xs: 280, sm: 180 })
  const page = read('web/app/imports/ui/pages/LibraryItem.jsx')
  assert.match(page, /<LibraryStill [^>]*height=\{\{ xs: 260, sm: 380, md: 480 \}\} eager fitShape \/>/)
  // one column never grows past the window for a late, wide child (1fr is minmax(auto, 1fr))
  assert.match(page, /gridTemplateColumns: \{ xs: 'minmax\(0, 1fr\)', md: 'minmax\(0, 3fr\) minmax\(280px, 2fr\)' \}/)
  // and a long phrase wraps in its chip rather than widening the page
  assert.match(page, /label=\{`“\$\{move\.text\}”`\} sx=\{\{ maxWidth: '100%', height: 'auto'[^}]*'& \.MuiChip-label': \{ whiteSpace: 'normal'/)
})
