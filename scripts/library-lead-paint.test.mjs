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
