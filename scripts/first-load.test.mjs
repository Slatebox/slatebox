// The first load of /new and a slate (2026-12-06, Show HN): the page paints a splash before any script, no
// third-party stylesheet holds it blank, the slate's chunks are fetched together at start, and the enterprise
// chunk waits until the slate has drawn.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { LAUNCH_WELCOMES, launchWelcome } from '../web/app/imports/api/common/first-slate-route.mjs'
import { welcomeLine } from '../web/app/imports/api/common/welcome-start.mjs'
import { HOME_CHUNKS, HOME_START_ATTR, SLATE_CHUNKS, afterFirstSlate, homeStart, opensHome, opensSlate, prefetchSlateChunks } from '../web/app/imports/api/client/first-load.mjs'
import { JOBS, STORAGE_KEY, asksStepTwo, cardAnswer, validWith } from '../web/app/imports/api/common/first-slate.mjs'
import { START_SAVE_KEY, creationRoute, linkedWords, startOrder } from '../web/app/imports/api/common/first-slate-route.mjs'
import { FROM_HOME_COOKIE, KNOWN_COOKIE, NEW_SHELL_FONT, NEW_SHELL_LAYOUT, NEW_SHELL_ORDER, NEW_SHELL_PHONE_TAP, NEW_SHELL_WORDS, bareCanvasRedirect, bareCanvasRedirectHandler, homeRedirect, homeRedirectHandler, newShellHead, newShellHtml, newShellScript, servesHomeShell, servesNewShell, shellJobHref } from '../web/app/server/first-load/new-shell.mjs'
import { SIGNED_OUT_KEY, noAccountTarget } from '../web/app/imports/api/common/sign-out.mjs'
import { DRAWN_CLASS, handOffAfter, hasServerPage, markPageDrawn, pageDrawn, serverItemTitle } from '../web/app/imports/api/client/page-drawn.mjs'
import { SSR_SCRIPT, coursesMainHtml, itemMainHtml, libraryIndexMainHtml } from '../web/app/server/seo/library-crawl.mjs'
import { withPageLead } from '../web/app/server/first-load/page-lead.mjs'
import { PAINT_BUDGET, PAINT_PATHS, SHOWN_FOR, firstPaintOf, paintBudget, paintUrls, questionShows } from './public-paint-budget.mjs'
import { BOOT_PATHS, DRAW_PATH, budgetPaths } from './boot-tbt-budget.mjs'
import { PAINT_BY_MS, bareCanvasReasons } from './bare-canvas-paint.mjs'
import { linkedFontsCss } from './fonts-css-hash.mjs'

const app = new URL('../web/app/', import.meta.url)
const read = (path) => readFileSync(new URL(path, app), 'utf8')
const html = read('client/main.html')
// the fonts stylesheet the page links, by its hashed name (scripts/fonts-css-hash.mjs)
const FONTS_CSS = linkedFontsCss(html)

// ---------- The splash in the page ----------

const splashScript = () => /<script>([\s\S]*?)<\/script>/.exec(html.slice(html.indexOf('<body>')))[1]
function bootLine({ path = '/new', search = '', referrer = '', welcomed = false, dark = false } = {}) {
  const els = { 'sb-boot': { className: '' }, 'sb-boot-line': { textContent: 'Opening Slatebox…' } }
  const context = {
    document: { getElementById: (id) => els[id] || null, referrer },
    location: { pathname: path, search },
    URLSearchParams, URL,
    localStorage: { getItem: (key) => (key === 'mui-mode' && dark ? 'dark' : null) },
    sessionStorage: { getItem: (key) => (key === 'slatebox.welcomed' && welcomed ? '1' : null) },
  }
  vm.runInNewContext(splashScript(), context)
  return { line: els['sb-boot-line'].textContent, dark: els['sb-boot'].className === 'sb-dark' }
}

test('the page paints the Slatebox mark and a line before any script, and hides it once the app draws', () => {
  const body = html.slice(html.indexOf('<body>'))
  assert.ok(body.indexOf('id="react-target"') < body.indexOf('id="sb-boot"'), 'the splash follows #react-target, so the CSS sibling rule can hide it')
  assert.match(html, /#react-target:not\(:empty\) ~ #sb-boot \{ display: none; \}/)
  assert.match(body, /id="sb-boot" role="status" aria-live="polite"/)
  assert.equal((body.match(/<rect /g) || []).length, 5, 'the tile mark')
  assert.match(html, /prefers-reduced-motion: reduce/)
  assert.doesNotMatch(splashScript(), /</, 'the page compiler reads the script as text: no angle brackets in it')
  const main = read('client/main.jsx')
  assert.match(main, /useEffect\(\(\) => dropSplash\(\), \[\]\)/)
})

test('the splash greets a launch-day arrival by the same name as the app, and only where the app would', () => {
  const cases = [
    { search: '?ref=hn' }, { search: '?ref=Show-HN' }, { search: '?ref=producthunt' }, { search: '?ref=news.ycombinator.com' },
    { referrer: 'https://news.ycombinator.com/item?id=1' }, { referrer: 'https://www.producthunt.com/posts/slatebox' },
    { search: '?ref=hn&say=a%20plan' }, { search: '?ref=hn', welcomed: true }, { search: '?ref=twitter' }, { search: '' },
  ]
  for (const c of cases) {
    const expected = launchWelcome({ search: c.search, referrer: c.referrer, welcomed: c.welcomed })
    const { line } = bootLine({ ...c })
    // the app asks them first (growth/funnel-dropoffs-1216): the splash promises no slate
    if (expected) assert.equal(line, `Welcome, ${expected.name}. Opening Slatebox, no sign-up…`, JSON.stringify(c))
    else assert.equal(line, 'Opening your slate…', JSON.stringify(c))
    if (expected) assert.ok(welcomeLine(expected.name).startsWith(`Welcome, ${expected.name}. `), 'the app greets with the same words first')
  }
  for (const [key, welcome] of Object.entries(LAUNCH_WELCOMES)) {
    for (const ref of welcome.refs) assert.match(bootLine({ search: `?ref=${ref}` }).line, new RegExp(`Welcome, ${welcome.name}\\.`), `${key} ${ref}`)
  }
  assert.equal(bootLine({ path: '/canvas/abc', search: '?ref=hn' }).line, 'Opening your slate…', 'a slate already made: no welcome')
  assert.equal(bootLine({ path: '/login' }).line, 'Opening Slatebox…')
  assert.equal(bootLine({ dark: true }).dark, true)
})

// ---------- Nothing third-party holds the page ----------

test('no page head links a third-party stylesheet; the upload area brings its own with the uploader', () => {
  const startup = read('server/startup.js')
  assert.doesNotMatch(startup, /unpkg\.com/)
  assert.doesNotMatch(html, /https?:\/\/[^"']+\.css/)
  assert.match(read('imports/ui/common/confirm/Confirm.jsx'), /import\('dropzone\/dist\/dropzone\.css'\)/)
})

// ---------- The slate's chunks, together ----------

test('pages that open a slate', () => {
  for (const path of ['/new', '/new/', '/start', '/canvas/new', '/canvas/abc123']) assert.ok(opensSlate(path), path)
  for (const path of ['/', '/login', '/library/x', '/present/x', '/newsletter', '/projects']) assert.ok(!opensSlate(path), path)
})

test('the prefetched chunks are the ones the slate asks for, and every app file named exists', () => {
  for (const id of SLATE_CHUNKS.filter((id) => id.startsWith('../'))) {
    const base = new URL(id.replace(/^\.\.\//, ''), app)
    assert.ok(['', '.jsx', '.js', '.mjs'].some((ext) => existsSync(new URL(base.href + ext))), id)
  }
  const canvas = read('imports/ui/pages/Canvas.jsx')
  for (const chunk of ['NativeCanvasConversation', 'workshop/WorkshopConversation', 'UndoRedoControls']) assert.ok(canvas.includes(`import('../components/${chunk}')`), chunk)
  assert.match(read('client/main.jsx'), /import '\.\/canvas-prefetch'/)
  // each id is also a literal import() in that file, so the bundler gives the prefetch the chunk's whole tree
  const prefetcher = read('client/canvas-prefetch.js')
  for (const id of SLATE_CHUNKS) assert.ok(prefetcher.includes(`'${id}': () => import('${id}')`), id)
  assert.match(prefetcher, /prefetchSlateChunks\(module, SLATE_CHUNKS\)/)
})

test('prefetch asks for every chunk in one tick and never throws', async () => {
  const asked = []
  let ticks = 0
  const mod = { prefetch: (id) => { asked.push([id, ticks]); if (id === 'yjs') throw new Error('not here'); return id === 'y-websocket' ? Promise.reject(new Error('offline')) : Promise.resolve(id) } }
  const pending = prefetchSlateChunks(mod)
  ticks++
  assert.deepEqual(asked.map(([id]) => id), [...SLATE_CHUNKS])
  assert.ok(asked.every(([, tick]) => tick === 0), 'all asked before the first await: Meteor makes one request of them')
  assert.equal(await pending, SLATE_CHUNKS.length - 2)
  assert.equal(await prefetchSlateChunks({}), 0, 'no module.prefetch: nothing asked')
})

// ---------- Public routes leave the canvas out; slates fetch it at start (2026-12-11) ----------

test('a slate fetches the start page, the canvas page, its toolbar and a brief\'s slate first; My Slates fetches the list and the canvas for someone signed in', () => {
  assert.deepEqual(SLATE_CHUNKS.slice(0, 4), ['../imports/ui/pages/FirstSlate', '../imports/ui/pages/Canvas', '../imports/ui/components/CanvasToolbar', '../imports/ui/pages/NewCreativeSlate'])
  assert.deepEqual([...HOME_CHUNKS], ['../imports/ui/pages/MySlates', '../imports/ui/pages/Canvas', '../imports/ui/components/CanvasToolbar',
    '../imports/ui/components/AccountMenu', '../imports/ui/components/billing/pay/PaySheetHost'])
  for (const id of HOME_CHUNKS) {
    const base = new URL(id.replace(/^\.\.\//, ''), app)
    assert.ok(['', '.jsx', '.js', '.mjs'].some((ext) => existsSync(new URL(base.href + ext))), id)
  }
  const signedIn = { getItem: (key) => (key === 'Meteor.loginToken' ? 'token' : null) }
  const signedOut = { getItem: () => null }
  assert.equal(opensHome('/', signedIn), true)
  assert.equal(opensHome('/', () => signedIn), true, 'a getter, as the page passes it')
  assert.equal(opensHome('/', signedOut), false, 'someone signed out goes to sign in: no engine for them')
  assert.equal(opensHome('/', () => { throw new Error('storage blocked') }), false)
  for (const path of ['/library', '/library/x', '/courses', '/login', '/new', '/canvas/abc']) assert.equal(opensHome(path, signedIn), false, path)
  const prefetcher = read('client/canvas-prefetch.js')
  for (const id of HOME_CHUNKS) assert.ok(prefetcher.includes(`'${id}': () => import('${id}')`), id)
  assert.match(prefetcher, /else if \(opensHome\(window\.location\.pathname, \(\) => window\.localStorage\)\) prefetchSlateChunks\(module, HOME_CHUNKS\)/)
})

// ---------- /new's question in the served HTML ----------

const shellMain = () => /<main id="sb-new"[\s\S]*?<\/main>/.exec(newShellHtml())[0]
/** Runs the shell's script in a fake page and says whether the question shows. */
function shellShows({ search = '', hash = '', referrer = '', local = {}, session = {}, dark = false } = {}) {
  const line = { textContent: NEW_SHELL_WORDS.line }
  const el = { hidden: true, className: '', querySelector: (sel) => (sel === '.sb-new-line' ? line : null) }
  const store = (values) => ({ getItem: (key) => (Object.hasOwn(values, key) ? values[key] : null) })
  const context = {
    document: { getElementById: (id) => (id === 'sb-new' ? el : null), referrer },
    location: { pathname: '/new', search, hash },
    URLSearchParams, URL,
    localStorage: store({ ...local, ...(dark && { 'mui-mode': 'dark' }) }),
    sessionStorage: store(session),
  }
  vm.runInNewContext(/<script>([\s\S]*?)<\/script>/.exec(newShellScript())[1], context)
  return { shown: el.hidden === false, dark: el.className === 'sb-dark', line: line.textContent }
}

test('/new and /start carry the start page\'s question in the HTML: the same words as the page, and every job as a link', () => {
  for (const path of ['/new', '/start']) assert.ok(servesNewShell(path), path)
  for (const path of ['/', '/library', '/library/x', '/canvas/new', '/new/mindmap', '/courses', '/login']) assert.ok(!servesNewShell(path), path)
  const page = read('imports/ui/pages/FirstSlate.jsx')
  assert.ok(page.includes(`'${NEW_SHELL_WORDS.title}'`), 'the page asks the same question')
  assert.ok(page.includes(`'${NEW_SHELL_WORDS.line}'`), 'the page says the same line under it')
  assert.ok(page.includes(`'${NEW_SHELL_WORDS.jobs}'`), 'the page names the jobs the same way')
  const main = shellMain()
  assert.match(main, /^<main id="sb-new" hidden /, 'hidden until its script decides')
  assert.ok(main.includes(`<h1 id="sb-new-title">${NEW_SHELL_WORDS.title}</h1>`))
  for (const job of JOBS) {
    assert.ok(main.includes(`<a href="${shellJobHref(job.id).replaceAll('&', '&amp;')}" data-new-job="${job.id}">`), job.id)
    assert.ok(main.includes(job.title.replaceAll('&', '&amp;')), job.title)
    // the deep link opens the same start page on that job (first-slate-route.mjs)
    assert.equal(creationRoute({ search: `?job=${job.id}` }), 'first', job.id)
  }
  assert.ok(newShellHtml().includes('#react-target:not(:empty)~#sb-new:not(:focus-within):not([data-sb-sent]){display:none}'), 'hidden the moment the app draws, unless someone is typing in it or sent it (the start page takes it over)')
  assert.ok(newShellHtml().includes('#sb-new[data-sb-stalled]{display:none}'), 'out of the way of the app\'s Try again, whoever is in it')
  assert.match(readFileSync(new URL('../web/app/imports/ui/components/StartStalled.jsx', import.meta.url), 'utf8'), /getElementById\('sb-new'\)[\s\S]*setAttribute\('data-sb-stalled', ''\)[\s\S]*removeAttribute\('data-sb-stalled'\)/, 'the Try again marks it while it shows')
  assert.doesNotMatch(newShellScript().replace(/^<script>|<\/script>$/g, ''), /</, 'no angle brackets inside the script')
  // wired: the page's server appends it to /new and /start (after the static body, so the sibling rule applies)
  const startup = read('server/startup.js')
  assert.match(startup, /if \(servesNewShell\(pathname\)\) \{\s+sink\.appendToHead\(newShellHead\(\)\)\s+sink\.appendToBody\(newShellHtml\(\{ own: ownVisit\(sink\.request\), query: sink\.request\?\.url\?\.query \}\)\)\s+\}/)
})

// fun 12-14 P1-2: on a phone the app took over with Learn, Present and three course cards above the jobs, so the card a
// visitor reached for in the shell moved ~850 px. The shell and the app now draw the same blocks in the same order.
test('/new\'s shell draws its blocks in the app\'s phone order: their own words, then the jobs; a job link builds what a card tap builds', () => {
  const main = shellMain()
  // the blocks in the shell's HTML, in order
  const at = { say: main.indexOf('<form action="/new" method="get" data-new-say="">'), jobs: main.indexOf(`<h2>${NEW_SHELL_WORDS.jobs}</h2>`) }
  assert.ok(main.indexOf(`<p class="sb-new-line">${NEW_SHELL_WORDS.line}</p>`) < at.say)
  assert.deepEqual(Object.keys(at).filter((k) => at[k] >= 0).sort((a, b) => at[a] - at[b]), [...NEW_SHELL_ORDER])
  // the app's phone order starts with the shell's, and only a visitor from the site's courses gets anything else first
  for (const search of ['', '?ref=presentations', '?utm_source=x', '?ref=hn']) assert.deepEqual(startOrder({ search, phone: true }).slice(0, NEW_SHELL_ORDER.length), [...NEW_SHELL_ORDER], search)
  assert.deepEqual(startOrder({ search: '?ref=courses', phone: true }), ['say', 'extras', 'quick', 'jobs'])
  assert.deepEqual(startOrder({ search: '', phone: false }), ['say', 'extras', 'quick', 'jobs'])
  // the form: the field the page fills from ?say= (never sent on its own), one line, which cuts nothing: the page's own box says when it is too long
  assert.match(main, /<input id="sb-new-say" name="say" type="text" required enterkeyhint="go" autocomplete="off" placeholder="Tell Slatebox what you need">/)
  assert.match(main, /<label class="sb-new-vh" for="sb-new-say">Tell Slatebox what you need<\/label>/)
  assert.equal(linkedWords('?say=Explain+how+k12.io+works'), 'Explain how k12.io works')
  assert.equal(creationRoute({ search: '?say=Explain+how+k12.io+works' }), 'first')
  const page = read('imports/ui/pages/FirstSlate.jsx')
  assert.match(page, /linkedWords\(params\.toString\(\)\) \|\| shellWords\(\)/, 'words typed into the shell before the app took over are kept')
  assert.match(page, /#sb-new input\[name="say"\]/)
  // each job's link: the same answer a card tap gives (cardAnswer), so the deep link builds at once rather than asking step two
  for (const job of JOBS) {
    const href = /href="([^"]+)" data-new-job="([^"]+)"/g
    const found = [...main.matchAll(href)].find((m) => m[2] === job.id)
    assert.ok(found, job.id)
    const url = new URL(found[1].replaceAll('&amp;', '&'), 'https://app.slatebox.com')
    assert.equal(url.pathname, '/new')
    const answer = cardAnswer(job.id)
    assert.deepEqual({ job: url.searchParams.get('job'), with: url.searchParams.get('with') }, answer, job.id)
    if (asksStepTwo(job.id)) assert.ok(validWith(job.id, url.searchParams.get('with')), job.id)
    assert.equal(creationRoute({ search: url.search }), 'first', job.id)
  }
})

// /new LCP (2026-12-13): Chrome takes a later paint as the LCP only when it is strictly larger. The question painted in
// the fallback face (333x76) and the app's heading, after 1.5 MB of script, in Manrope (346x82): LCP 9.5 s on TEST.
test('/new\'s question stays the largest paint: laid out as the page\'s heading, in its face only, a hair larger', () => {
  const page = read('imports/ui/pages/FirstSlate.jsx')
  const sizes = (sx) => { const m = /fontSize: \{ xs: (\d+), sm: (\d+), md: (\d+) \}/.exec(sx); return m ? m.slice(1).map(Number) : null }
  const heading = /<Typography component="h1" variant="h2"\s+sx=\{\{([^}]*\{[^}]*\}[^}]*)\}\}>\{returning \? 'What should this slate do\?' : 'What should your first slate do\?'\}/.exec(page)
  assert.ok(heading, 'the start page\'s heading')
  assert.match(heading[1], /fontWeight: 800, letterSpacing: '-\.035em', lineHeight: 1\.05/)
  // the heading's sizes, the question a quarter pixel larger at each width: never smaller, no visible difference
  assert.deepEqual(NEW_SHELL_LAYOUT.title, sizes(heading[1]))
  assert.ok(NEW_SHELL_LAYOUT.lift > 0 && NEW_SHELL_LAYOUT.lift <= 0.5)
  const html = newShellHtml()
  const css = html.slice(0, html.indexOf('</style>'))
  assert.ok(css.includes(`#sb-new h1{font-size:${NEW_SHELL_LAYOUT.title[0] + NEW_SHELL_LAYOUT.lift}px}`))
  assert.ok(css.includes(`@media (min-width:600px){#sb-new{padding:80px 24px 64px}#sb-new h1{font-size:${NEW_SHELL_LAYOUT.title[1] + NEW_SHELL_LAYOUT.lift}px}`))
  assert.ok(css.includes(`@media (min-width:900px){#sb-new{padding:112px 48px 64px}#sb-new h1{font-size:${NEW_SHELL_LAYOUT.title[2] + NEW_SHELL_LAYOUT.lift}px}}`))
  assert.match(css, /#sb-new h1\{margin:0;font-family:sb-new-title,Manrope,system-ui,sans-serif;font-weight:800;letter-spacing:-\.035em;line-height:1\.05\}/)
  // the same width as the heading: the page's side margins (space.group, block, page = 16, 24, 48) and its column
  assert.match(page, /px: \{ xs: space\.group, sm: space\.block, md: space\.page \}, py: \{ xs: space\.block, md: space\.page \}/)
  assert.match(read('imports/ui/common/account-space.mjs'), /group: 2,[\s\S]*block: 3,[\s\S]*page: 6,/)
  assert.deepEqual(NEW_SHELL_LAYOUT.side, [16, 24, 48])
  assert.match(page, /const column = \{ maxWidth: (\d+), mx: 'auto' \}/)
  assert.equal(NEW_SHELL_LAYOUT.column, Number(/const column = \{ maxWidth: (\d+), mx: 'auto' \}/.exec(page)[1]))
  assert.ok(css.includes(`#sb-new .sb-new-col{max-width:${NEW_SHELL_LAYOUT.column}px;margin:0 auto}`))
  // where the heading sits: the page's top margin, then the row of buttons above it (48 px, then 8, or 16 from md)
  assert.deepEqual(NEW_SHELL_LAYOUT.top, [24 + 48 + 8, 24 + 48 + 8, 48 + 48 + 16])
  // a finger on a phone: the theme's tap rule makes the row's button PHONE_TAP_MIN tall, so the heading sits higher
  const theme = read('imports/ui/common/muiThemes.js')
  assert.equal(NEW_SHELL_PHONE_TAP, /export const PHONE_TAP = '([^']+)'/.exec(theme)[1])
  assert.match(theme, /MuiButton: \{ styleOverrides: \{ root: \{[^}]*\[PHONE_TAP\]: \{ minHeight: PHONE_TAP_MIN \}/)
  assert.equal(NEW_SHELL_LAYOUT.tapTop, 24 + Number(/export const PHONE_TAP_MIN = (\d+)/.exec(theme)[1]) + 8)
  assert.ok(css.includes(`${NEW_SHELL_PHONE_TAP}{#sb-new{padding-top:${NEW_SHELL_LAYOUT.tapTop}px}}@media (min-width:600px)`))
  // the row is that tall with a member's buttons in it and with none, or the heading drops 4 px as the page takes over
  assert.match(page, /mb: \{ xs: space\.tight, md: space\.group \}, height: 48, \[PHONE_TAP\]: \{ height: PHONE_TAP_MIN \} \}\}/)
  // its own face, which never paints a fallback (block), the app's own Manrope file, asked for from the head
  assert.ok(existsSync(new URL(`public${NEW_SHELL_FONT}`, app)), NEW_SHELL_FONT)
  assert.match(read('public/fonts/fonts.css'), /font-family: 'Manrope';[\s\S]*?src: url\('manrope\/manrope-latin-wght-normal\.woff2'\)/)
  assert.ok(css.includes(`@font-face{font-family:sb-new-title;font-style:normal;font-weight:200 800;font-display:block;src:url(${NEW_SHELL_FONT}) format("woff2");`))
  assert.equal(newShellHead(), `<link rel="preload" href="${NEW_SHELL_FONT}" as="font" type="font/woff2" crossorigin>`)
  // the line under it: as the page's
  assert.match(page, /<Typography sx=\{\{ color: 'text\.secondary', fontSize: \{ xs: 17, sm: 20 \}, mt: space\.text, maxWidth: 640 \}\}>/)
  assert.ok(css.includes('#sb-new .sb-new-line{margin:12px 0 32px;max-width:640px;font-size:17px;'))
})

test('the question shows only to someone the app will ask it of: a first visit with nothing started here', () => {
  assert.deepEqual(shellShows(), { shown: true, dark: false, line: NEW_SHELL_WORDS.line })
  assert.equal(shellShows({ dark: true }).dark, true)
  // what the app opens for each of these is the same start page (creationRoute 'first' for someone with no session)
  for (const search of ['?ref=slatebox.com', '?utm_source=x&utm_campaign=y', '?gclid=1', '?ref=twitter']) {
    assert.equal(shellShows({ search }).shown, true, search)
    assert.equal(creationRoute({ search, member: false }), 'first', search)
  }
  // a session (a guest's too), a slate started in this browser, a Save your work return, a link with a job, words, a
  // template, an empty slate or a brief: the boot splash, as before
  const hidden = [
    { local: { 'Meteor.loginToken': 't' } }, { local: { [STORAGE_KEY]: '{"via":"card"}' } }, { session: { [START_SAVE_KEY]: String(Date.now()) } },
    { search: '?ref=hn&job=ship' }, { search: '?ref=producthunt&say=a%20plan' }, { search: '?job=ship' },
    { search: '?say=plan%20a%20retro' }, { search: '?template=x' }, { search: '?empty=1' }, { search: '?talk=1' }, { hash: '#brief=a%20->%20b' },
  ]
  for (const c of hidden) assert.equal(shellShows(c).shown, false, JSON.stringify(c))
  // storage blocked: nothing shows, nothing throws
  const el = { hidden: true }
  vm.runInNewContext(/<script>([\s\S]*?)<\/script>/.exec(newShellScript())[1], {
    document: { getElementById: () => el, referrer: '' }, location: { pathname: '/new', search: '', hash: '' }, URLSearchParams, URL,
    get localStorage() { throw new Error('blocked') }, sessionStorage: { getItem: () => null },
  })
  assert.equal(el.hidden, true)
})

// ---------- app.slatebox.com/ for a first visit (2026-12-13, posture-1213 W1-6) ----------

/** Runs the home's script in a fake page: whether the question shows, and where it says the app goes (null: nowhere). */
function homeShows({ search = '', hash = '', referrer = '', local = {}, session = {} } = {}) {
  const el = { hidden: true, className: '' }
  const keys = Object.keys(local)
  const moved = []
  const marks = {}
  const context = {
    document: { getElementById: (id) => (id === 'sb-new' ? el : null), referrer,
      documentElement: { setAttribute: (name, value) => { marks[name] = value; moved.push(value) } } },
    location: { pathname: '/', search, hash },
    // the address is never moved by the page itself (Lighthouse then counted the bundle on the way to the LCP)
    history: { state: null, replaceState: () => { throw new Error('the page moved the address') } },
    URLSearchParams, URL,
    localStorage: { getItem: (key) => (Object.hasOwn(local, key) ? local[key] : null), get length() { return keys.length }, key: (i) => keys[i] ?? null },
    sessionStorage: { getItem: (key) => (Object.hasOwn(session, key) ? session[key] : null) },
  }
  vm.runInNewContext(/<script>([\s\S]*?)<\/script>/.exec(newShellScript({ home: true }))[1], context)
  const to = moved.length ? marks[HOME_START_ATTR] ?? null : null
  // what the app reads back from the mark (client/main.jsx HomeStart, client/canvas-prefetch.js)
  if (to !== null) assert.equal(homeStart({ documentElement: { getAttribute: (name) => marks[name] ?? null } }, '/'), to)
  return { shown: el.hidden === false, to, moves: moved.length }
}

test('/ carries the start page\'s question for a first visit, served from the HTML like /new', () => {
  // the server's pathname has its trailing slash taken off: the home arrives as ''
  for (const path of ['/', '']) assert.ok(servesHomeShell(path), JSON.stringify(path))
  for (const path of ['/new', '/start', '/library', '/courses', '/login', '/profile', '/canvas/x']) assert.ok(!servesHomeShell(path), path)
  assert.ok(!servesNewShell('/'), 'the plain /new shell is still only /new and /start')
  const home = newShellHtml({ home: true })
  // the same question, jobs and style as /new; only its script differs
  assert.equal(/<main id="sb-new"[\s\S]*?<\/main>/.exec(home)[0], shellMain())
  assert.equal(home.slice(0, home.indexOf('</style>')), newShellHtml().slice(0, newShellHtml().indexOf('</style>')))
  assert.doesNotMatch(newShellScript({ home: true }).replace(/^<script>|<\/script>$/g, ''), /</, 'no angle brackets inside the script')
  // (r2w2-1213: /new's script reads the signed-out flag too now, to flag a known browser for the server and send one
  // the server redirected from / back there; it still never rewrites the address in place)
  assert.doesNotMatch(newShellScript(), /replaceState|pushState/, '/new\'s own script never rewrites the address in place')
  const startup = read('server/startup.js')
  assert.match(startup, /if \(servesHomeShell\(pathname\)\) \{\s+sink\.appendToHead\(newShellHead\(\)\)\s+sink\.appendToBody\(newShellHtml\(\{ home: true, query: sink\.request\?\.url\?\.query \}\)\)\s+\}/)
  // and in the page budget: its words in the HTML, over the splash, its face asked for from the head
  const page = served(home).replace('</head>', `${newShellHead()}</head>`)
  const font = readFileSync(new URL(`public${NEW_SHELL_FONT}`, app)).length
  assert.deepEqual(paintBudget(page, { [FONTS_CSS]: 1400, '/app.css?meteor_css_resource=true': 600, [NEW_SHELL_FONT]: font }).problems, [])
})

test('/ shows the question only where the app would send the visit to /new, and names that address for the app', () => {
  // the app's own way for someone with no session: / -> signedOutTarget (/start with the arrival tags) -> /new
  const appWay = (search) => noAccountTarget({ getItem: () => null }, search).replace(/^\/start/, '/new')
  for (const search of ['', '?ref=slatebox.com', '?utm_source=x&utm_campaign=y', '?gclid=1', '?ref=twitter&fbclid=2', '?utm_medium=email']) {
    const seen = homeShows({ search })
    assert.equal(seen.shown, true, search)
    assert.equal(seen.to, appWay(search), search)
    assert.equal(seen.moves, 1)
    assert.equal(creationRoute({ search: seen.to.slice('/new'.length), member: false }), 'first', search)
  }
  // a session (a namespaced token too), a member who signed out here (the app sends them to sign in), a slate started
  // here, a Save your work return, a hash, an unknown parameter: the boot splash, the address kept
  const hidden = [
    { local: { 'Meteor.loginToken': 't' } }, { local: { 'Meteor.loginToken:/:/app': 't' } }, { local: { [SIGNED_OUT_KEY]: '1' } },
    { local: { [STORAGE_KEY]: '{"via":"card"}' } }, { session: { [START_SAVE_KEY]: String(Date.now()) } },
    { hash: '#x' }, { search: '?pay=pro' }, { search: '?probe=1' }, { search: '?offer=agent-limit.pro' },
  ]
  for (const c of hidden) assert.deepEqual(homeShows(c), { shown: false, to: null, moves: 0 }, JSON.stringify(c))
  // a preference or a remembered member alone is no session: still a first visit as far as the app goes
  assert.equal(homeShows({ local: { 'mui-mode': 'dark' } }).shown, true)
  // storage blocked: nothing shows, nothing moves, nothing throws
  const el = { hidden: true }
  const moved = []
  vm.runInNewContext(/<script>([\s\S]*?)<\/script>/.exec(newShellScript({ home: true }))[1], {
    document: { getElementById: () => el, referrer: '', documentElement: { setAttribute: (n, v) => moved.push(v) } }, location: { pathname: '/', search: '', hash: '' }, URLSearchParams, URL,
    get localStorage() { throw new Error('blocked') }, sessionStorage: { getItem: () => null },
  })
  assert.equal(el.hidden, true)
  assert.deepEqual(moved, [])
  // the app reads the mark only on /, and only an address on /new
  const doc = (value) => ({ documentElement: { getAttribute: (name) => (name === HOME_START_ATTR ? value : null) } })
  assert.equal(homeStart(doc('/new?ref=x'), '/'), '/new?ref=x')
  assert.equal(homeStart(doc('/new'), ''), '/new')
  assert.equal(homeStart(doc('/new?ref=x'), '/library'), null, 'any other page')
  for (const bad of ['https://evil.example/new', '//evil.example/new', '/canvas/x', '/newsletter', '/new#x', null, '']) assert.equal(homeStart(doc(bad), '/'), null, String(bad))
  assert.equal(homeStart(null, '/'), null)
  assert.equal(homeStart({ get documentElement() { throw new Error('x') } }, '/'), null)
  // wired: the app goes straight there before it draws (outside the routes' Suspense, so nothing of My slates draws
  // first), once; and the slate's chunks are fetched at start, as on /new
  const entry = read('client/main.jsx')
  assert.match(entry, /if \(start\.current === undefined\) start\.current = homeStart\(document, pathname\)/)
  assert.match(entry, /useEffect\(\(\) => \{ if \(pathname !== '\/'\) start\.current = null \}, \[pathname\]\)/)
  assert.match(entry, /if \(start\.current && pathname === '\/'\) return <Navigate replace to=\{start\.current\} \/>/)
  assert.match(entry, /<HomeStart>\s*<Suspense fallback=\{<RouteLoading \/>\}>\s*<Routes>/)
  // (the start page's own files first, then the slate's: new-shell-early.test.mjs)
  assert.match(read('client/canvas-prefetch.js'), /const slate = opensSlate\(window\.location\.pathname\) \|\| homeStart\(document, window\.location\.pathname\)[\s\S]*const canvas = \(\) => \{[\s\S]*prefetchSlateChunks\(module, SLATE_CHUNKS\)[\s\S]*if \(slate && opensStartPage\(window, \{ designs \}\)\) startPageFirst\([\s\S]*, canvas, startPage, \{ designs \}\)\s+else if \(slate\) canvas\(\)/)
  assert.doesNotMatch(newShellScript({ home: true }), /replaceState|pushState/, 'the page never moves the address itself')
  // the server's page reads it from common/ (Meteor leaves every client/ folder out of the server's bundle: a server
  // import from one fails at start with "Cannot find module")
  for (const file of ['server/first-load/new-shell.mjs', 'imports/api/common/home-start.mjs', 'imports/api/common/sign-out.mjs']) {
    assert.doesNotMatch(read(file), /^\s*(import|export)\s[^\n]*from\s+'[^']*\/client\//m, file)
  }
})

// ---------- app.slatebox.com/ redirects a browser with no session to /new on the server (r2w2-1213, owner) ----------

test('the server sends / to /new for a browser it does not know, with the tags the app keeps; a known browser keeps /', () => {
  // the app's own way for someone with no session: / -> signedOutTarget (/start with the arrival tags) -> /new
  const appWay = (search) => noAccountTarget({ getItem: () => null }, search).replace(/^\/start/, '/new')
  for (const pathname of ['/', '']) {
    for (const search of ['', '?ref=slatebox.com', '?utm_source=x&utm_campaign=y', '?gclid=1', '?ref=twitter&fbclid=2', '?utm_medium=email']) {
      const to = homeRedirect({ pathname, search })
      assert.equal(to, appWay(search), `${pathname} ${search}`)
      assert.equal(creationRoute({ search: to.slice('/new'.length), member: false }), 'first', search)
    }
  }
  assert.equal(homeRedirect({ method: 'HEAD', pathname: '/' }), '/new')
  // a page load only: a browser's navigation, or a client that sends no Sec-Fetch headers
  assert.equal(homeRedirect({ pathname: '/', fetchMode: 'navigate', fetchDest: 'document' }), '/new')
  for (const c of [{ fetchMode: 'cors' }, { fetchMode: 'same-origin' }, { fetchMode: 'no-cors', fetchDest: 'empty' }, { fetchMode: 'navigate', fetchDest: 'iframe' }])
    assert.equal(homeRedirect({ pathname: '/', ...c }), null, 'a fetch of / is never redirected: ' + JSON.stringify(c))
  assert.equal(homeRedirect({ pathname: '/', cookie: 'CookieConsent=true; _ga=1' }), '/new', 'other cookies say nothing about a session')
  // known (the flag the shell sets), not a GET, another page, a job, a template, an offer, a probe
  for (const c of [
    { cookie: `${KNOWN_COOKIE}=1` }, { cookie: `a=b; ${KNOWN_COOKIE}=1; c=d` }, { method: 'POST' }, { pathname: '/library' }, { pathname: '/new' },
    { pathname: '/canvas/x' }, { search: '?job=ship' }, { search: '?template=x' }, { search: '?offer=agent-limit.pro' },
    { search: '?pay=pro' }, { search: '?probe=1' },
  ]) assert.equal(homeRedirect({ pathname: '/', ...c }), null, JSON.stringify(c))
})

test('the redirect is a 302 nobody caches, marking itself for /new; everything else goes on to the app', () => {
  const run = (req) => {
    const headers = {}
    let next = false
    const res = { statusCode: 200, setHeader: (k, v) => { headers[k] = v }, end: () => {} }
    homeRedirectHandler()(req, res, () => { next = true })
    return { next, status: res.statusCode, headers }
  }
  const first = run({ method: 'GET', path: '/', originalUrl: '/?ref=slatebox.com&fbclid=9', headers: { 'x-forwarded-proto': 'https' } })
  assert.deepEqual(first, { next: false, status: 302, headers: { Location: '/new?ref=slatebox.com', 'Cache-Control': 'no-store', Vary: 'Cookie', 'Set-Cookie': `${FROM_HOME_COOKIE}=1; Path=/; Max-Age=120; SameSite=Lax; Secure` } })
  assert.equal(run({ method: 'GET', path: '/', originalUrl: '/', headers: {} }).headers['Set-Cookie'], `${FROM_HOME_COOKIE}=1; Path=/; Max-Age=120; SameSite=Lax`, 'plain http: no Secure')
  for (const req of [
    { method: 'GET', path: '/', originalUrl: '/', headers: { cookie: `${KNOWN_COOKIE}=1` } },
    { method: 'GET', path: '/library', originalUrl: '/library', headers: {} },
    { method: 'POST', path: '/', originalUrl: '/', headers: {} },
    // the offline worker's fetch of / (TEST v2.28.0: it took the redirect's mark, and a guest's next /start went to /)
    { method: 'GET', path: '/', originalUrl: '/', headers: { 'sec-fetch-mode': 'same-origin', 'sec-fetch-dest': 'empty' } },
  ]) assert.deepEqual(run(req), { next: true, status: 200, headers: {} }, JSON.stringify(req))
  assert.equal(run({ method: 'GET', path: '/', originalUrl: '/', headers: { 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' } }).status, 302)
  // wired before Meteor serves the page
  const startup = read('server/startup.js')
  const at = startup.indexOf('app.use(homeRedirectHandler())')
  assert.ok(at > 0 && at < startup.indexOf('WebApp.connectHandlers.use(app)'))
})

// ---------- bare /canvas: a 302 to /new, never a blank page (r10 walk, 2026-12-14) ----------

test('bare /canvas names no slate: the server sends it to /new with its query; a slate\'s address is left alone', () => {
  for (const pathname of ['/canvas', '/canvas/', '/canvas//']) {
    assert.equal(bareCanvasRedirect({ pathname }), '/new', pathname)
    assert.equal(bareCanvasRedirect({ method: 'HEAD', pathname }), '/new', pathname)
  }
  assert.equal(bareCanvasRedirect({ pathname: '/canvas', search: '?ref=slatebox.com&utm_source=x' }), '/new?ref=slatebox.com&utm_source=x')
  assert.equal(bareCanvasRedirect({ pathname: '/canvas', search: '?' }), '/new')
  for (const c of [{ pathname: '/canvas/abc123' }, { pathname: '/canvas/new' }, { pathname: '/canvas/abc/n1/embed' }, { pathname: '/canvases' }, { pathname: '/' }, { pathname: '/new' }, { method: 'POST', pathname: '/canvas' }])
    assert.equal(bareCanvasRedirect(c), null, JSON.stringify(c))
  // only a path and a query reach the Location header: never another origin
  assert.ok(bareCanvasRedirect({ pathname: '/canvas', search: '?next=//evil.example' }).startsWith('/new?'))
})

test('the bare /canvas redirect is a 302 nobody caches, wired before Meteor serves the page; the app does the same on its own', () => {
  const run = (req) => {
    const headers = {}
    let next = false
    const res = { statusCode: 200, setHeader: (k, v) => { headers[k] = v }, end: () => {} }
    bareCanvasRedirectHandler()(req, res, () => { next = true })
    return { next, status: res.statusCode, headers }
  }
  assert.deepEqual(run({ method: 'GET', path: '/canvas', originalUrl: '/canvas?ref=x', headers: {} }), { next: false, status: 302, headers: { Location: '/new?ref=x', 'Cache-Control': 'no-store' } })
  assert.equal(run({ method: 'GET', path: '/canvas/', originalUrl: '/canvas/', headers: {} }).headers.Location, '/new')
  // a member too: bare /canvas has nothing to open for anyone
  assert.equal(run({ method: 'GET', path: '/canvas', originalUrl: '/canvas', headers: { cookie: `${KNOWN_COOKIE}=1` } }).status, 302)
  for (const req of [
    { method: 'GET', path: '/canvas/abc123', originalUrl: '/canvas/abc123', headers: {} },
    { method: 'POST', path: '/canvas', originalUrl: '/canvas', headers: {} },
  ]) assert.deepEqual(run(req), { next: true, status: 200, headers: {} }, JSON.stringify(req))
  const startup = read('server/startup.js')
  const at = startup.indexOf('app.use(bareCanvasRedirectHandler())')
  assert.ok(at > 0 && at < startup.indexOf('WebApp.connectHandlers.use(app)'))
  // a client-side visit (the offline worker's kept page, a link inside the app): the route sends it on to /new too
  const routes = read('imports/ui/SBRoutes.jsx')
  const route = routes.slice(routes.indexOf('function CanvasForSlate()'), routes.indexOf('return <Canvas key={id} />'))
  assert.ok(route.includes("if (!id) return <Navigate replace to={'/new' + search} />"), route)
})

test('the browser check of bare /canvas fails the walk\'s blank page and passes /new\'s painted question', () => {
  // the r10 walk (TEST v2.39.0): stayed on /canvas, the cookie line its only paint at 4.57 s, then empty
  const blank = { path: '/canvas', lcpMs: 4570, lcpText: 'Cookies keep you signed in. Got it', samples: [{ at: 1500, text: '' }, { at: 3000, text: '' }, { at: 6000, text: '' }] }
  const said = bareCanvasReasons(blank)
  assert.ok(said.some((r) => /still on bare \/canvas/.test(r)), said.join('; '))
  assert.ok(said.some((r) => /no words of the page painted/.test(r)))
  assert.ok(said.some((r) => /blank at 6000 ms/.test(r)))
  assert.ok(bareCanvasReasons({ path: '/canvas', lcpMs: null, lcpText: '', samples: [] }).length >= 2)
  // sent on to /new: the question painted from the HTML at 0.9 s and still there
  const ok = { path: '/new', lcpMs: 920, lcpText: NEW_SHELL_WORDS.title, samples: [1500, 3000, 6000].map((at) => ({ at, text: NEW_SHELL_WORDS.title })) }
  assert.deepEqual(bareCanvasReasons(ok), [])
  assert.deepEqual(bareCanvasReasons({ ...ok, lcpMs: PAINT_BY_MS + 1 }), [`its words painted at ${PAINT_BY_MS + 1} ms (budget ${PAINT_BY_MS} ms)`])
  assert.deepEqual(bareCanvasReasons({ ...ok, samples: [...ok.samples, { at: 9000, text: ' ' }] }), ['blank at 9000 ms'])
})

/** The shell's script on a page with a cookie jar: what it flags, whether it sends the browser back to /. */
function shellCookies({ path = '/new', home = false, cookies = {}, local = {}, session = {}, search = '' } = {}) {
  const jar = { ...cookies }
  const set = []
  const replaced = []
  const keys = Object.keys(local)
  const el = { hidden: true, className: '' }
  const document = {
    getElementById: (id) => (id === 'sb-new' ? el : null), referrer: '', documentElement: { setAttribute() {} },
    get cookie() { return Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') },
    set cookie(line) {
      set.push(line)
      const [pair, ...attrs] = line.split('; ')
      const [name, value] = pair.split('=')
      if (attrs.includes('Max-Age=0')) delete jar[name]
      else jar[name] = value
    },
  }
  vm.runInNewContext(/<script>([\s\S]*?)<\/script>/.exec(newShellScript({ home }))[1], {
    document, location: { pathname: path, search, hash: '', protocol: 'https:', replace: (to) => replaced.push(to) }, URLSearchParams, URL,
    localStorage: { getItem: (key) => (Object.hasOwn(local, key) ? local[key] : null), get length() { return keys.length }, key: (i) => keys[i] ?? null },
    sessionStorage: { getItem: (key) => (Object.hasOwn(session, key) ? session[key] : null) },
  })
  return { jar, set, replaced, shown: el.hidden === false }
}

test('a known browser is flagged for the server; one the redirect sent to /new goes straight back to /, once', () => {
  const known = [
    { local: { 'Meteor.loginToken': 't' } }, { local: { 'Meteor.loginToken:/:/app': 't' } }, { local: { [SIGNED_OUT_KEY]: '1' } },
    { local: { [STORAGE_KEY]: '{"via":"card"}' } }, { session: { [START_SAVE_KEY]: '1' } },
  ]
  for (const c of known) {
    // a member's first visit since the redirect shipped: sent to /new, straight back to / (tags kept), flagged, mark gone
    const back = shellCookies({ ...c, cookies: { [FROM_HOME_COOKIE]: '1' }, search: '?ref=slatebox.com' })
    assert.deepEqual(back.replaced, ['/?ref=slatebox.com'], JSON.stringify(c))
    assert.deepEqual(back.jar, { [KNOWN_COOKIE]: '1' }, JSON.stringify(c))
    assert.ok(back.set.includes(`${KNOWN_COOKIE}=1; Path=/; Max-Age=34560000; SameSite=Lax; Secure`))
    assert.equal(back.shown, false, 'the question never shows on the way back')
    // a known browser that came to /new itself: flagged, stays
    for (const home of [false, true]) {
      const here = shellCookies({ ...c, home, path: home ? '/' : '/new' })
      assert.deepEqual([here.replaced, here.jar], [[], { [KNOWN_COOKIE]: '1' }], JSON.stringify({ ...c, home }))
    }
  }
  // a first visit the redirect sent: the mark goes, it is not flagged, it stays on /new and sees the question
  const first = shellCookies({ cookies: { [FROM_HOME_COOKIE]: '1' }, search: '?ref=slatebox.com' })
  assert.deepEqual([first.replaced, first.jar, first.shown], [[], {}, true])
  // the script still holds no angle bracket (it sits in the page's HTML)
  for (const home of [false, true]) assert.doesNotMatch(newShellScript({ home }).replace(/^<script>|<\/script>$/g, ''), /</)
})

test('nothing a job says can break the page', () => {
  const html = newShellHtml()
  assert.equal((html.match(/<main /g) || []).length, 1)
  assert.equal((html.match(/<\/main>/g) || []).length, 1)
  assert.equal((html.match(/<a /g) || []).length, JOBS.length + 2, 'the jobs, our mark and Sign in')
})

// ---------- The enterprise chunk waits for the slate ----------

function fakeWindow(pathname) {
  const timers = new Map()
  let id = 0
  let now = 0
  const listeners = new Map()
  const realNow = Date.now
  const win = {
    location: { pathname },
    drawn: false,
    svgOnly: false,
    picker: false,
    ssr: false,
    classes: new Set(),
    document: {
      getElementById: (id) => (id === 'sb-ssr' && win.ssr ? {} : null),
      documentElement: { classList: { add: (c) => win.classes.add(c), contains: (c) => win.classes.has(c) } },
      querySelector: (sel) => {
        if (sel === '[data-start-talk]') return win.picker ? {} : null
        return sel === '#slateCanvas svg' && (win.drawn || win.svgOnly) ? { querySelectorAll: () => ({ length: win.drawn ? 200 : 3 }) } : null
      },
    },
    setTimeout: (fn, ms) => { timers.set(++id, { fn, at: now + ms }); return id },
    clearTimeout: (t) => timers.delete(t),
    requestIdleCallback: (fn) => win.setTimeout(fn, 1),
    addEventListener: (type, fn) => listeners.set(type, fn),
    removeEventListener: (type) => listeners.delete(type),
    press: (type) => listeners.get(type)?.(),
    listening: () => listeners.size,
    advance(ms) {
      const until = now + ms
      for (;;) {
        const next = [...timers.entries()].sort((a, b) => a[1].at - b[1].at)[0]
        if (!next || next[1].at > until) break
        timers.delete(next[0])
        now = next[1].at
        next[1].fn()
      }
      now = until
    },
  }
  Date.now = () => now
  win.restore = () => { Date.now = realNow }
  return win
}

test('a page that opens no slate loads the enterprise chunk at once', () => {
  const win = fakeWindow('/projects/p1')
  let runs = 0
  afterFirstSlate(win, () => runs++)
  win.restore()
  assert.equal(runs, 1)
  assert.equal(win.listening(), 0)
})

test('on /new it waits for the slate to draw, then the next idle moment, and runs once', () => {
  const win = fakeWindow('/new')
  let runs = 0
  afterFirstSlate(win, () => runs++)
  win.advance(5000)
  assert.equal(runs, 0, 'no slate yet')
  win.drawn = true
  win.advance(300)
  win.advance(5000)
  win.press('keydown')
  win.restore()
  assert.equal(runs, 1)
  assert.equal(win.listening(), 0)
})

test('an empty slate SVG is not a drawn slate; one that stands without notes counts after it settles', () => {
  const win = fakeWindow('/new')
  let runs = 0
  afterFirstSlate(win, () => runs++)
  win.svgOnly = true
  win.advance(2000)
  assert.equal(runs, 0, 'the SVG is there, the board is not yet')
  win.advance(4500)
  win.restore()
  assert.equal(runs, 1, 'a slate with few notes: after it has stood 6 s')
})

test('the start page job picker on /new is not kept waiting: its enterprise card arrives with the page, not 15 s later', () => {
  const win = fakeWindow('/new')
  let runs = 0
  afterFirstSlate(win, () => runs++)
  win.advance(1000)
  assert.equal(runs, 0, 'nothing drawn yet')
  win.picker = true
  win.advance(300)
  win.restore()
  assert.equal(runs, 1)
  assert.equal(win.listening(), 0)
})

test('a first visit on / (going to /new) waits for the job picker like /new; / for anyone else loads it at once', () => {
  const win = fakeWindow('/')
  win.document.documentElement.getAttribute = (name) => (name === HOME_START_ATTR ? '/new?ref=slatebox.com' : null)
  let runs = 0
  afterFirstSlate(win, () => runs++)
  win.advance(1000)
  assert.equal(runs, 0, 'the enterprise chunk does not share the start with the question\'s page')
  win.picker = true
  win.advance(300)
  win.restore()
  assert.equal(runs, 1)
  const mine = fakeWindow('/')
  let mineRuns = 0
  afterFirstSlate(mine, () => mineRuns++)
  mine.restore()
  assert.equal(mineRuns, 1, 'My slates for someone signed in, as before')
})

test('the start page\'s canvas is here: a press there opens a slate, and the chunk waits until that slate has drawn', () => {
  for (const drawn of [true, false]) {
    const win = fakeWindow('/new')
    let runs = 0
    afterFirstSlate(win, () => runs++, { press: false })
    win.press('pointerdown')
    win.press('keydown')
    win.location.pathname = '/canvas/abc'
    win.advance(3000)
    assert.equal(runs, 0, 'the slate asks for its own later files first')
    if (drawn) { win.drawn = true; win.advance(300) } else win.advance(12500)
    win.restore()
    assert.equal(runs, 1, drawn ? 'the slate stands' : 'the wait ends it')
    assert.equal(win.listening(), 0)
  }
  // still looking at the start page: its own card needs the chunk, no press asked for
  const win = fakeWindow('/new')
  let runs = 0
  afterFirstSlate(win, () => runs++, { press: false })
  win.picker = true
  win.advance(300)
  win.restore()
  assert.equal(runs, 1)
})

test('a key or a click before the slate draws loads it at once; without a slate it loads after the wait', () => {
  const pressed = fakeWindow('/canvas/abc')
  let runs = 0
  afterFirstSlate(pressed, () => runs++)
  pressed.advance(1000)
  pressed.press('pointerdown')
  pressed.advance(20000)
  pressed.restore()
  assert.equal(runs, 1)
  const slow = fakeWindow('/new')
  let late = 0
  afterFirstSlate(slow, () => late++, { wait: 15000 })
  slow.advance(14000)
  assert.equal(late, 0)
  slow.advance(2000)
  slow.restore()
  assert.equal(late, 1)
})

// ---------- Public pages served with their words (public pages first paint, 2026-12-11) ----------

test('the library, an item page or /courses with the server page: the enterprise chunk waits until the app has drawn the page', () => {
  const win = fakeWindow('/library/your-first-week-here')
  win.ssr = true
  let runs = 0
  afterFirstSlate(win, () => runs++)
  win.advance(5000)
  assert.equal(runs, 0, 'the page has not drawn: its own chunk has the link to itself')
  markPageDrawn(win.document)
  win.advance(300)
  win.press('keydown')
  win.advance(20000)
  win.restore()
  assert.equal(runs, 1)
  assert.equal(win.listening(), 0)
})

test('a server page that never says it drew still gets the chunk after the wait, and a key or click loads it at once', () => {
  const slow = fakeWindow('/courses')
  slow.ssr = true
  let late = 0
  afterFirstSlate(slow, () => late++, { wait: 15000 })
  slow.advance(14000)
  assert.equal(late, 0)
  slow.advance(2000)
  slow.restore()
  assert.equal(late, 1)
  const pressed = fakeWindow('/library')
  pressed.ssr = true
  let runs = 0
  afterFirstSlate(pressed, () => runs++)
  pressed.advance(500)
  pressed.press('pointerdown')
  pressed.restore()
  assert.equal(runs, 1)
})

test('a page drawn already, or one without the server page, loads the chunk at once', () => {
  const drawn = fakeWindow('/library')
  drawn.ssr = true
  markPageDrawn(drawn.document)
  let runs = 0
  afterFirstSlate(drawn, () => runs++)
  drawn.restore()
  assert.equal(runs, 1)
  const plain = fakeWindow('/courses/mine')
  afterFirstSlate(plain, () => runs++)
  plain.restore()
  assert.equal(runs, 2)
})

test('page-drawn: the class on <html>, idempotent, and the 12 s safety net', () => {
  const win = fakeWindow('/library/x')
  win.ssr = true
  assert.equal(hasServerPage(win.document), true)
  assert.equal(hasServerPage({ getElementById: () => null }), false)
  assert.equal(pageDrawn(win.document), false)
  const cancel = handOffAfter(win)
  win.advance(11000)
  assert.equal(pageDrawn(win.document), false)
  win.advance(1500)
  assert.equal(pageDrawn(win.document), true)
  assert.deepEqual([...win.classes], [DRAWN_CLASS])
  markPageDrawn(win.document)
  assert.equal(win.classes.size, 1)
  cancel()
  const kept = fakeWindow('/library/y')
  handOffAfter(kept)()
  kept.advance(20000)
  kept.restore()
  win.restore()
  assert.equal(pageDrawn(kept.document), false, 'cancelled: the page itself decides')
  // nothing breaks without a document (server, tests)
  markPageDrawn(null)
  assert.equal(pageDrawn(null), false)
})

test('the app hands off from the server page: leaving the first address or 12 s, and the root renders in a transition', () => {
  const main = read('client/main.jsx')
  assert.match(main, /function ServerPageHandOff\(\) \{[\s\S]*?useEffect\(\(\) => handOffAfter\(window\), \[\]\)[\s\S]*?if \(pathname !== first\.current\) markPageDrawn\(\)/)
  assert.match(main, /startTransition\(\(\) => \{\s+root\.render\(/)
})

test('a visitor with no session subscribes to nothing the server would answer with nothing (slate access, system messages)', () => {
  assert.match(read('imports/ui/Main.jsx'), /if \(Meteor\.userId\(\)\) Meteor\.subscribe\(CONSTANTS\.publications\.slateAccess, \{\}\)/)
  assert.match(read('imports/ui/components/MessageListener.jsx'), /if \(Meteor\.userId\(\)\) \{\s+Meteor\.subscribe\(CONSTANTS\.publications\.messages,/)
  // and the server indeed answers a visitor with nothing (so skipping is no change for them)
  const pubs = read('server/publications.js')
  assert.match(pubs, /publications\.slateAccess, async function \(opts\) \{\s+if \(this\.userId\) \{[\s\S]*?\}\s+this\.ready\(\)/)
  assert.match(pubs, /publications\.messages, async function \(opts\) \{\s+if \(!this\.userId \|\|/)
})

// ---------- The first-paint budget of the public pages (scripts/public-paint-budget.mjs) ----------

// The page as Meteor serves it: its stylesheet first in the head, then client/main.html's head and anything the server
// appends; the static body (after the server's page when it leads the body: first-load/page-lead.mjs), what onPageLoad
// appends, then the runtime config and the app's one script at the end.
function served(appended, lead = '') {
  const head = /<head>([\s\S]*?)<\/head>/.exec(html)[1]
  const data = { body: /<body>([\s\S]*?)<\/body>/.exec(html)[1] }
  withPageLead(data, lead)
  return '<!DOCTYPE html>\n<html>\n<head>\n<link rel="stylesheet" type="text/css" class="__meteor-css__" href="/app.css?meteor_css_resource=true">'
    + head + '</head>\n<body>' + data.body + appended
    + '<script type="text/javascript">__meteor_runtime_config__ = {}</script><script type="text/javascript" src="/app.js?meteor_js_resource=true"></script></body></html>'
}
const APP_ORIGIN = 'https://app.example'
const ITEM = { _id: 'i1', kind: 'slate', origin: 'builtin', status: 'published', slug: 'sprint-retro', title: 'Sprint retro', summary: 'What went well, what did not, and what to try next.', publishedAt: new Date('2026-12-01'), updatedAt: new Date('2026-12-02') }
const ENTRIES = [
  { kind: 'course', type: 'Free course', url: `${APP_ORIGIN}/library/ai-2010-2026`, title: 'AI from 2010 to 2026', summary: 'Sixteen years in twelve stops.' },
  { kind: 'slate', type: 'Slate', url: `${APP_ORIGIN}/library/sprint-retro`, title: 'Sprint retro', summary: 'What went well.' },
]

test('budget: the library, an item page and /courses paint their words from the HTML, over the splash, with 2 blocking requests', () => {
  const pages = {
    item: served('', itemMainHtml(ITEM, { appOrigin: APP_ORIGIN }) + SSR_SCRIPT),
    library: served('', libraryIndexMainHtml(ENTRIES, { appOrigin: APP_ORIGIN }) + SSR_SCRIPT),
    courses: served('', coursesMainHtml(ENTRIES) + SSR_SCRIPT),
  }
  for (const [name, page] of Object.entries(pages)) {
    const paint = firstPaintOf(page)
    assert.equal(paint.lcpInHtml, true, name)
    assert.equal(paint.coversSplash, true, name)
    assert.equal(paint.leadsBody, true, name)
    // the app's stylesheet and the fonts, nothing else: the app's script comes after the words
    assert.deepEqual(paint.blocking, ['/app.css?meteor_css_resource=true', FONTS_CSS], name)
    const verdict = paintBudget(page, { [FONTS_CSS]: 1400, '/app.css?meteor_css_resource=true': 600 })
    assert.deepEqual(verdict.problems, [], name)
    assert.ok(verdict.criticalBytesBr <= PAINT_BUDGET.criticalBytesBr, `${name}: ${verdict.criticalBytesBr} B`)
  }
})

// library item LCP (2026-12-14): PROD /library/rag-vs-fine-tuning read Lighthouse LCP 1.60 s in 5 of 5 runs (0.93 s on
// others before): the splash's "Opening Slatebox…" painted one frame, the page's paragraph the next, and Lighthouse puts a
// text LCP that misses the first paint's frame on a path that waits for every request before it. The words now open
// the body, so the first frame painted is theirs.
test('budget: the library\'s pages and /courses open the body, before the boot splash and its script', () => {
  const lead = itemMainHtml(ITEM, { appOrigin: APP_ORIGIN }) + SSR_SCRIPT
  const page = served('', lead)
  assert.match(page, /<body><style>#sb-ssr\{[\s\S]*?<\/main><script>/)
  assert.ok(page.indexOf('<main id="sb-ssr">') < page.indexOf('<div id="sb-boot"'))
  assert.deepEqual(paintBudget(page, { [FONTS_CSS]: 1400, '/app.css?meteor_css_resource=true': 600 }).problems, [])
  // as it was served before: appended after the static body (the splash, its inline script)
  const after = paintBudget(served(lead), { [FONTS_CSS]: 1400, '/app.css?meteor_css_resource=true': 600 })
  assert.equal(firstPaintOf(served(lead)).leadsBody, false)
  assert.ok(after.problems.some((p) => /come after the boot splash or a script in the body/.test(p)), after.problems.join('; '))
  // a script of its own in front of it fails too; /new's question (after #react-target, for its sibling rule) is not held to it
  assert.equal(firstPaintOf(served('', '<script>x()</script>' + lead)).leadsBody, false)
  const newPage = served(newShellHtml()).replace('</head>', `${newShellHead()}</head>`)
  assert.equal(firstPaintOf(newPage).leadsBody, false)
  assert.ok(!paintBudget(newPage).problems.some((p) => /come after the boot splash/.test(p)))
  // the request's own data: the lead goes first once, nothing for no lead
  const data = { body: '<div id="react-target"></div>' }
  assert.equal(withPageLead(data, '<main id="sb-ssr"></main>'), true)
  assert.equal(data.body, '<main id="sb-ssr"></main><div id="react-target"></div>')
  assert.equal(withPageLead(data, undefined), false)
  assert.equal(withPageLead(null, 'x'), false)
  // the server wires it: each #sb-ssr page goes through the lead, and a boilerplate callback puts it first
  const startup = read('server/startup.js')
  assert.match(startup, /WebAppInternals\.registerBoilerplateDataCallback\('slatebox\/page-lead', \(request, data\) => withPageLead\(data, pageLeads\.get\(request\)\)\)/)
  assert.match(startup, /if \(sink\.request\) pageLeads\.set\(sink\.request, html\)/)
  assert.equal((startup.match(/leadBody\(sink, [^\n]*SSR_SCRIPT\)/g) || []).length, 3, 'the library, an item page, /courses')
  assert.doesNotMatch(startup, /sink\.appendToBody\([^\n]*SSR_SCRIPT\)/)
})

test('budget: /new paints its question from the HTML, over the splash, its title in its own face asked for from the head', () => {
  const page = served(newShellHtml()).replace('</head>', `${newShellHead()}</head>`)
  const paint = firstPaintOf(page)
  assert.equal(paint.page, 'sb-new')
  assert.equal(paint.lcpInHtml, true)
  assert.equal(paint.coversSplash, true)
  assert.equal(paint.titleFace, NEW_SHELL_FONT)
  assert.equal(paint.titleFacePreloaded, true)
  assert.deepEqual(paint.blocking, ['/app.css?meteor_css_resource=true', FONTS_CSS])
  const font = readFileSync(new URL(`public${NEW_SHELL_FONT}`, app)).length
  const verdict = paintBudget(page, { [FONTS_CSS]: 1400, '/app.css?meteor_css_resource=true': 600, [NEW_SHELL_FONT]: font })
  assert.deepEqual(verdict.problems, [])
  assert.ok(verdict.criticalBytesBr >= font, 'the face counts on the path')
  assert.ok(verdict.criticalBytesBr <= PAINT_BUDGET.criticalBytesBr, `${verdict.criticalBytesBr} B`)
  // as it was: the title in a swap face (painted first in a smaller fallback), or its face never asked for from the head
  const swap = served(newShellHtml().replace(/@font-face\{[^}]*\}/, '').replace('font-family:sb-new-title,', 'font-family:'))
  assert.ok(paintBudget(swap).problems.some((p) => /app's own heading can paint larger/.test(p)), paintBudget(swap).problems.join('; '))
  const unasked = paintBudget(served(newShellHtml()))
  assert.ok(unasked.problems.some((p) => /nothing asks for from the <head>/.test(p)), unasked.problems.join('; '))
  const noCors = paintBudget(served(newShellHtml()).replace('</head>', `${newShellHead().replace(' crossorigin', '')}</head>`))
  assert.ok(noCors.problems.some((p) => /nothing asks for from the <head>/.test(p)), 'a font preload without crossorigin is fetched twice')
})

// r12 walk D (2026-12-14): Lighthouse mobile on /new?probe=1 gave LCP 9.4 s (score 71) against 0.92 s for /new. The question's
// script knew only ref, utm_*, fbclid, gclid and msclkid, so for ?probe=1 it stayed hidden and the app's heading, drawn after
// the whole bundle, was the page's only large paint. The app opens the same start page for each of these addresses.
test('/new\'s question shows for our probe mark and the ad and search click ids, as the app opens the start page for them', () => {
  for (const search of ['?probe=1', '?probe=1&utm_source=x', '?gad_source=1&gbraid=x', '?wbraid=x', '?gad_campaignid=1', '?dclid=1', '?srsltid=x', '?ttclid=x', '?twclid=x', '?li_fat_id=x', '?igshid=x', '?mc_cid=x&mc_eid=y', '?yclid=x', '?_gl=x']) {
    assert.equal(shellShows({ search }).shown, true, search)
    assert.equal(creationRoute({ search, member: false }), 'first', search)
  }
  // a tag the app reads still keeps the boot splash, the probe mark beside it too
  for (const search of ['?probe=1&job=ship', '?probe=1&empty=1', '?pay=pro']) assert.equal(shellShows({ search }).shown, false, search)
})

test('ship paint budget: /new fails when its question stays hidden for an address a first visit arrives with', () => {
  const page = served(newShellHtml()).replace('</head>', `${newShellHead()}</head>`)
  const sizes = { [FONTS_CSS]: 1400, '/app.css?meteor_css_resource=true': 600, [NEW_SHELL_FONT]: 25000 }
  assert.ok(SHOWN_FOR.includes('?probe=1') && SHOWN_FOR.includes(''))
  for (const search of SHOWN_FOR) assert.equal(questionShows(page, search, '/new'), true, search)
  assert.deepEqual(paintBudget(page, sizes, { path: '/new' }).problems, [])
  assert.deepEqual(paintBudget(page, sizes, { path: '/start' }).problems, [])
  // the script as it was on TEST v2.41.1: only ref, utm_*, fbclid, gclid and msclkid
  const old = page.replace(/s\.forEach\(function\(v,k\)\{if\(!\/[^/]+\/\.test\(k\)\)/, 's.forEach(function(v,k){if(!/^(ref|utm_[a-z_]+|fbclid|gclid|msclkid)$/.test(k))')
  assert.notEqual(old, page)
  assert.equal(questionShows(old, '?probe=1', '/new'), false)
  const verdict = paintBudget(old, sizes, { path: '/new' })
  assert.ok(verdict.problems.some((p) => /stays hidden for a first visit at \/new\?probe=1/.test(p)), verdict.problems.join('; '))
  // a question that never shows (its script gone) fails for every address
  const scriptless = page.replace(/(<\/main>)<script>[\s\S]*?<\/script>/, '$1')
  assert.ok(paintBudget(scriptless, sizes, { path: '/new' }).problems.some((p) => /stays hidden for a first visit at \/new,/.test(p)))
  // the ship's gate passes each URL's own path (slatebox-ship-gates.sh paint_budget_gate runs it on <origin>/new)
  assert.match(readFileSync(new URL('./public-paint-budget.mjs', import.meta.url), 'utf8'), /paintBudget\(html, sizes, \{ path: new URL\(url\)\.pathname \}\)/)
})

test('budget: / is one of the public pages both budgets check by default', () => {
  assert.deepEqual([...PAINT_PATHS], ['/', '/new', '/library', '/courses'])
  assert.deepEqual([...BOOT_PATHS], ['/', '/new', '/new?probe=1', '/courses', '/library', DRAW_PATH, '/login', '/signup'])
  assert.deepEqual(paintUrls(['--origin', 'https://test.example/']), PAINT_PATHS.map((path) => 'https://test.example' + path))
  assert.deepEqual(paintUrls(['--origin', 'https://t.example', 'https://t.example/library/x']), [...PAINT_PATHS.map((path) => 'https://t.example' + path), 'https://t.example/library/x'])
  assert.deepEqual(paintUrls(['https://a.example/new']), ['https://a.example/new'])
  assert.deepEqual(paintUrls(['--origin']), [])
  assert.deepEqual(budgetPaths(['https://t.example']), { origin: 'https://t.example', paths: [...BOOT_PATHS] })
  assert.deepEqual(budgetPaths(['https://t.example', '/new']).paths, ['/new'])
  assert.match(readFileSync(new URL('./boot-tbt-budget.mjs', import.meta.url), 'utf8'), /const \{ origin, paths \} = budgetPaths\(argv, process\.env\)[\s\S]*for \(const path of paths\)/)
})

test('budget: it fails a page whose words wait for the app, sit under the splash, or wait behind a script', () => {
  // no server page (how /courses was served before 2026-12-11): the words come from the app's 540 KB script
  const bare = paintBudget(served(''), { '/app.js?meteor_js_resource=true': 542_317 })
  assert.equal(bare.ok, false)
  assert.ok(bare.problems.some((p) => /not in the HTML/.test(p)))
  assert.ok(bare.problems.some((p) => /on the first paint's path/.test(p)), bare.problems.join('; '))
  // the page as it was: under the splash, hidden as soon as the app's shell drew
  const under = itemMainHtml(ITEM, { appOrigin: APP_ORIGIN })
    .replace(/#sb-ssr\{position:fixed;inset:0;z-index:2;/, '#sb-ssr{position:absolute;inset:0;')
    .replace('html.sb-drawn #sb-ssr{display:none}', '#react-target:not(:empty)~#sb-ssr{display:none}')
  assert.ok(paintBudget(served(under)).problems.some((p) => /under the boot splash/.test(p)))
  // a script in the head that holds the parser, or one more stylesheet past the budget
  const scripted = served(itemMainHtml(ITEM, { appOrigin: APP_ORIGIN })).replace('</head>', '<script src="/slow.js"></script><link rel="stylesheet" href="/b.css"></head>')
  const verdict = paintBudget(scripted)
  assert.deepEqual(verdict.blocking, ['/app.css?meteor_css_resource=true', FONTS_CSS, '/b.css', '/slow.js'])
  assert.ok(verdict.problems.some((p) => /4 requests block the first paint/.test(p)))
  // async, defer, module and print stylesheets do not block
  const fine = served(itemMainHtml(ITEM, { appOrigin: APP_ORIGIN })).replace('</head>', '<script async src="/a.js"></script><script defer src="/d.js"></script><script type="module" src="/m.js"></script><link rel="stylesheet" media="print" href="/p.css"></head>')
  assert.equal(paintBudget(fine).blocking.length, 2)
})

test('client/enterprise.js defers only where enterprise code is unlocked', () => {
  const loader = read('client/enterprise.js')
  assert.match(loader, /if \(!enterpriseState\(Meteor\.settings\)\.unlocked\) load\(\)\s+else afterFirstSlate\(window, \(\) => startPage\.slate\(\)\.then\(\(came\) => \(came \? afterFirstSlate\(window, load, \{ press: false \}\) : load\(\)\)\)\)/)
})

// ---------- An infographic slate is an ordinary slate: no listener; Facts and sources loads when first opened ----------

test('the canvas loads nothing for an infographic slate until Facts and sources is opened, and follows no edit', async () => {
  const canvas = read('imports/ui/pages/Canvas.jsx')
  assert.doesNotMatch(canvas, /useInfographicSections|infographicSections/)
  assert.match(canvas, /import LazyFactsPanel from '\.\.\/components\/infographics\/LazyFactsPanel'/)
  const lazyPanel = read('imports/ui/components/infographics/LazyFactsPanel.jsx')
  assert.match(lazyPanel, /const FactsPanel = lazy\(\(\) => import\('\.\/FactsPanel'\)\)/)
  assert.match(lazyPanel, /\{asked && \(/, 'the panel loads only once asked for')
  // the canvas's check is light: it imports nothing
  const model = read('imports/ui/components/infographics/factsModel.mjs')
  assert.doesNotMatch(model, /^import /m)
  const { slateCarriesFacts } = await import('../web/app/imports/ui/components/infographics/factsModel.mjs')
  const { SLATE_KEY, CITE_KEY } = await import('../web/app/imports/api/common/infographics/contract.mjs')
  assert.equal(slateCarriesFacts({ options: {}, nodes: [] }), false)
  assert.equal(slateCarriesFacts({ options: { [SLATE_KEY]: { v: 2, provenance: {} } }, nodes: [] }), true, 'the same slate key as the contract')
  assert.equal(slateCarriesFacts({ options: {}, nodes: [{ options: { [CITE_KEY]: { facts: [{ id: 'f' }] } } }] }), true, 'the same note key as the contract')
})

test('/library holds still after the hand-off: the stats are in before it, the count line and the search box keep their place', () => {
  // TEST walk 2026-12-11: Lighthouse mobile /library CLS 0.103, the MUI search box moving once the counts and the
  // category chips landed. Nothing that arrives late may move what is already drawn.
  const page = read('imports/ui/pages/Library.jsx')
  // the server's page gives way only once the list, library.stats and (where they are drawn) the featured quick runs
  // have answered (or failed)
  assert.match(page, /const showsQuickRuns = !filters\.q && \(!filters\.kind \|\| filters\.kind === 'course'\)/)
  assert.match(page, /const listed = drawn \|\| \(\(!loading \|\| Boolean\(error\)\) && statsSettled && \(quickRuns\.settled \|\| !showsQuickRuns\)\)/)
  assert.match(page, /libraryApi\.stats\(\)\.then\(setStats, \(\) => setStats\(null\)\)\.finally\(\(\) => setStatsSettled\(true\)\)/)
  // the count line is always drawn, a blank line of the same height until the counts come
  assert.match(page, /<Typography variant="body2"[^>]*minHeight: '1\.43em'[^>]*data-library-count-line[^>]*>\{stats \? countLine\(stats\) : '\\u00a0'\}<\/Typography>/)
  assert.doesNotMatch(page, /\{stats && <Typography[^>]*data-library-count-line/)
  // the filter row: the search box is above the chips on a phone and held to the row's top on a wide screen
  const filters = page.slice(page.indexOf('data-library-filters'), page.indexOf('</Stack>\n\n      {error'))
  assert.match(page, /<Stack direction=\{\{ xs: 'column', md: 'row' \}\} useFlexGap spacing=\{2\} sx=\{\{ mb: 2\.5, alignItems: \{ md: 'flex-start' \} \}\} data-library-filters="">/)
  assert.match(filters, /aria-label="Category" sx=\{\{[^}]*order: \{ xs: 2, md: 0 \}/)
  assert.match(filters, /<TextField[\s\S]*?minHeight: 40, flexShrink: 0[\s\S]*?data-library-search=""/)
  assert.match(filters, /<ToggleButtonGroup sx=\{\{ order: \{ xs: 1, md: 0 \}/)
  assert.doesNotMatch(filters, /alignItems: \{ md: 'center' \}/)
})

// Library item CLS (2026-12-14): Lighthouse mobile read CLS 0.02 on /library/rag-vs-fine-tuning. On one column the item's
// side section showed placeholder lines under the first column's placeholder; when the item came, the first column grew
// and the lines moved down. The server's page covers the app's until it has drawn, so the app needs no placeholder there.
test('the library item\'s page comes in place: no placeholder that moves, the server page\'s title while it loads', () => {
  const item = read('imports/ui/pages/LibraryItem.jsx')
  const section = /<Box component="section" aria-labelledby="item-title"[\s\S]*?\n        <\/Box>/.exec(item)?.[0] ?? ''
  assert.ok(section.includes('{item ? ('), 'the section draws the item')
  assert.doesNotMatch(section, /Skeleton/, 'and nothing while it loads')
  assert.match(item, /const \[arrivalTitle\] = useState\(\(\) => serverItemTitle\(slug\)\)/)
  assert.match(item, /title=\{item \? item\.title : \(arrivalTitle \|\| <Skeleton width="40%" \/>\)\}/)
  // the title of the server's page for this address only
  const docOf = (href, title) => ({ getElementById: (id) => (id === 'sb-ssr' ? {
    querySelector: (sel) => (sel === 'a.sb-ssr-open' ? { getAttribute: () => href } : sel === 'h1' ? { textContent: title } : null),
  } : null) })
  const doc = docOf('https://app.example/library/rag-vs-fine-tuning?copy=1', '  RAG vs\n fine-tuning ')
  assert.equal(serverItemTitle('rag-vs-fine-tuning', doc), 'RAG vs fine-tuning')
  assert.equal(serverItemTitle('another-item', doc), null)
  // a deck's first action is Play, a course's its run (library-crawl.mjs itemActions): the same item's page
  assert.equal(serverItemTitle('deck-one', docOf('https://app.example/library/deck-one/play', 'Deck one')), 'Deck one')
  assert.equal(serverItemTitle('course-one', docOf('https://app.example/library/course-one/play?run=quick', 'Course one')), 'Course one')
  assert.equal(serverItemTitle('deck-one', docOf('https://app.example/library/deck-two/play', 'Deck two')), null)
  assert.equal(serverItemTitle('rag-vs-fine-tuning', { getElementById: () => null }), null)
  assert.equal(serverItemTitle('', doc), null)
  assert.equal(serverItemTitle('x', docOf('/library/x', '')), null)
})

// review of growth/funnel-dropoffs-1216: the app now asks a Show HN or Product Hunt arrival "What should your first
// slate do?" instead of opening "Where Slatebox fits" for them, so the question is in their first paint too (it was kept
// hidden for them, the boot splash promising a slate, until the whole app had drawn the question), greeted by name as
// the app greets them; / sends them on to /new like any first visit.
test('a launch-day welcome sees the question at first paint, greeted by name as the app greets them', () => {
  const cases = [
    { search: '?ref=hn' }, { search: '?ref=Show-HN' }, { search: '?ref=producthunt' }, { search: '?ref=www.producthunt.com' },
    { referrer: 'https://news.ycombinator.com/item?id=1' }, { referrer: 'https://www.producthunt.com/posts/slatebox' },
    { search: '?probe=1&ref=hn' }, { search: '?ref=hn', session: { 'slatebox.welcomed': '1' } }, { search: '?ref=twitter' },
    { search: '?ref=twitter', referrer: 'https://news.ycombinator.com/' },
  ]
  for (const c of cases) {
    const seen = shellShows(c)
    assert.equal(seen.shown, true, JSON.stringify(c))
    const welcome = launchWelcome({ search: c.search, referrer: c.referrer, welcomed: c.session?.['slatebox.welcomed'] === '1' })
    assert.equal(seen.line, welcome ? welcomeLine(welcome.name) : NEW_SHELL_WORDS.line, JSON.stringify(c))  // the start page's own line (welcome-start.mjs)
    assert.equal(creationRoute({ search: c.search, member: false }), 'first', JSON.stringify(c))
  }
  assert.equal(shellShows({ search: '?ref=producthunt' }).line, 'Welcome, Product Hunt. Say what you need, or pick a job below. No account needed.')
  assert.doesNotMatch(newShellScript().replace(/^<script>|<\/script>$/g, ''), /</, 'no angle brackets inside the script')
  // a session still keeps the splash, welcome or not
  assert.equal(shellShows({ search: '?ref=hn', local: { 'Meteor.loginToken': 't' } }).shown, false)
  // on /: the question, and the app goes on to /new with their ref (the referrer stays with the page)
  for (const search of ['?ref=hn', '?ref=producthunt']) assert.deepEqual(homeShows({ search }), { shown: true, to: `/new${search}`, moves: 1 }, search)
  assert.deepEqual(homeShows({ referrer: 'https://www.producthunt.com/' }), { shown: true, to: '/new', moves: 1 })
  // and the server sends a first visit there itself
  assert.equal(homeRedirect({ pathname: '/', search: '?ref=hn' }), '/new?ref=hn')
  assert.equal(homeRedirect({ pathname: '/', search: '?ref=ProductHunt' }), '/new?ref=ProductHunt')
  assert.equal(homeRedirect({ pathname: '/', referer: 'https://news.ycombinator.com/item?id=1' }), '/new')
})
