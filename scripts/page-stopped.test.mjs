// When the page breaks and nothing caught it (2026-12-21: "Opening your slate…" for good): client/main.html's own script
// says so with a card and Reload, with no help from the app, which may be gone or may never have come. Run in jsdom.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { gzipSync } from 'node:zlib'
import { SSR_STYLE } from '../web/app/server/seo/library-crawl.mjs'
import { authShellHtml } from '../web/app/server/first-load/auth-shell.mjs'
import { same } from './dom-assert.mjs'

const app = new URL('../web/app/', import.meta.url)
const read = (path) => readFileSync(new URL(path, app), 'utf8')
const appRequire = createRequire(new URL('package.json', app))
const { JSDOM, VirtualConsole } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const html = read('client/main.html')

function open(path = '/canvas/a1b2c3', { storage = {}, systemDark = false, before = '' } = {}) {
  const dom = new JSDOM('<!DOCTYPE html><html>' + html.replace('<body>', `<body>${before}`) + '</html>', {
    url: 'https://app.slatebox.com' + path, runScripts: 'dangerously', virtualConsole: new VirtualConsole(),
    beforeParse(win) {
      for (const [key, value] of Object.entries(storage)) win.localStorage.setItem(key, value)
      win.matchMedia = (query) => ({ matches: systemDark && /dark/.test(query) })
    },
  })
  const win = dom.window
  const doc = win.document
  const broke = (error, filename = '/imports/ui/pages/Canvas.jsx') => win.dispatchEvent(new win.ErrorEvent('error', { error, filename, message: 'x' }))
  return { win, doc, page: win.sbPage, broke, card: () => doc.getElementById('sb-stopped') }
}
const words = (card) => [...card.querySelectorAll('h1, p')].map((one) => one.textContent)

test('the app went: a card in the splash\'s place, with what happened, what is true of the slate, and Reload', () => {
  const { doc, page, card } = open()
  assert.equal(card(), null, 'nothing while nothing broke')
  page.up()
  page.stopped()
  assert.deepEqual(words(card()), ['This page stopped working', 'Something in Slatebox broke. Reload the page to carry on.',
    'Slatebox saves a slate as you work. Check your last changes when it opens again.'])
  assert.deepEqual([...card().querySelectorAll('button')].map((one) => [one.type, one.textContent]), [['button', 'Reload']])
  // the mark, with as much room on each side of it (the splash's own has room for its dots)
  const [x, y, width, height] = card().querySelector('svg').getAttribute('viewBox').split(' ').map(Number)
  const sides = [...card().querySelectorAll('rect')].map((one) => ['x', 'y', 'width', 'height'].map((name) => Number(one.getAttribute(name))))
  assert.equal(sides.length, 5)
  const room = [Math.min(...sides.map((s) => s[0])) - x, x + width - Math.max(...sides.map((s) => s[0] + s[2])), Math.min(...sides.map((s) => s[1])) - y, y + height - Math.max(...sides.map((s) => s[1] + s[3]))]
  for (const side of room) assert.ok(side > 0 && side < 1.5, `even room: ${room}`)
  // over the splash and whatever else is left
  assert.match(html, /#sb-stopped \{[^}]*position: fixed; inset: 0; z-index: 2147483000;/s)
  // a screen reader: a dialog with a name and its words, and the keyboard in it, but not on the button (a key being typed)
  const dialog = card().querySelector('[role="alertdialog"]')
  assert.equal(doc.getElementById(dialog.getAttribute('aria-labelledby')).textContent, 'This page stopped working')
  assert.match(doc.getElementById(dialog.getAttribute('aria-describedby')).textContent, /Reload the page/)
  same(doc.activeElement, dialog)
  page.stopped()
  assert.equal(doc.querySelectorAll('#sb-stopped').length, 1, 'once')
})

test('a part of the page that could not be fetched: the connection, said so', () => {
  const { page, card } = open('/library')
  page.up()
  page.stopped(true)
  assert.deepEqual(words(card()), ['Slatebox did not finish loading', 'Check your connection, then reload the page.'])
})

test('every page carries this, so it stays small: the page itself within its own limit (check-client-bundle.mjs)', () => {
  const { measured, allowance } = JSON.parse(readFileSync(new URL('client-bundle-baseline.json', import.meta.url), 'utf8'))
  const now = gzipSync(html, { level: 9 }).length
  assert.ok(now <= measured.html + allowance.html, `${now} B gzipped, at most ${measured.html + allowance.html}`)
  assert.equal(measured.html, 2165, 'what it was before the card')
})

test('no word about a slate where there is none, plain words, and nothing of it in the page a search engine reads', () => {
  for (const path of ['/', '/library', '/new', '/profile', '/present/a1']) {
    const { page, card } = open(path)
    page.stopped()
    assert.deepEqual(words(card()), ['This page stopped working', 'Something in Slatebox broke. Reload the page to carry on.'], path)
  }
  const { doc } = open('/library')
  assert.doesNotMatch(doc.body.cloneNode(true).innerHTML.replace(/<script>[\s\S]*?<\/script>|<!--[\s\S]*?-->/g, ''), /stopped working|Reload/)
  const scripts = html.slice(html.indexOf('<body>')).match(/<script>[\s\S]*?<\/script>/g)
  assert.equal(scripts.length, 2)
  for (const script of scripts) assert.doesNotMatch(script.slice(8, -9), /</, 'the page compiler reads a script as text')
  assert.doesNotMatch(scripts[1], /\bAI\b|sorry|oops/i)
})

test('dark for someone who chose dark, or whose system is and who follows it', () => {
  const dark = (opts) => { const { page, card } = open('/canvas/a', opts); page.stopped(); return card().className }
  assert.equal(dark({}), '')
  assert.equal(dark({ systemDark: true }), '', 'the app is light unless asked')
  assert.equal(dark({ storage: { 'mui-mode': 'dark' } }), 'sb-dark')
  assert.equal(dark({ storage: { 'mui-mode': 'system' }, systemDark: true }), 'sb-dark')
  assert.equal(dark({ storage: { 'mui-mode': 'system' } }), '')
})

test('the app never came: its script could not be fetched, or broke before it started', () => {
  const late = (page) => { const script = page.doc.createElement('script'); script.src = '/3aed.js?meteor_js_resource=true'; page.doc.body.appendChild(script); script.dispatchEvent(new page.win.Event('error')) }
  const one = open()
  late(one)
  assert.deepEqual(words(one.card()), ['Slatebox did not finish loading', 'Check your connection, then reload the page.'])
  one.page.up()
  assert.equal(one.card(), null, 'the app came after all')
  late(one)
  assert.equal(one.card(), null, 'a script that fails later is not the app')

  const two = open()
  const timers = []
  two.win.setTimeout = (run, ms) => { timers.push([run, ms]); return timers.length }
  two.win.clearTimeout = (n) => { timers[n - 1] = null }
  // the page's own inline scripts carry its address, and an extension's its own: neither is the app failing to start
  for (const other of ['https://app.slatebox.com/canvas/a1b2c3', '', 'chrome-extension://abc/content.js', '/imports/ui/pages/Canvas.jsx']) two.broke(new two.win.Error('x'), other)
  assert.equal(timers.length, 0)
  two.broke(new two.win.TypeError('x'), 'https://app.slatebox.com/3aed.js?meteor_js_resource=true')
  assert.equal(two.card(), null, 'one error may be nothing: the app has ten seconds to start')
  assert.equal(timers[0][1], 10000)
  timers[0][0]()
  assert.deepEqual(words(two.card()), ['This page stopped working', 'Something in Slatebox broke. Reload the page to carry on.'], 'it came, and broke: not the connection, and no slate was open')
  const three = open()
  const kept = []
  three.win.setTimeout = (run) => kept.push(run)
  three.win.clearTimeout = () => { kept.length = 0 }
  three.broke(new three.win.TypeError('x'), 'https://app.slatebox.com/3aed.js?meteor_js_resource=true')
  assert.equal(kept.length, 1)
  three.page.up()
  assert.equal(kept.length, 0, 'it started: no card')
})

test('the sign-in form the server painted says it itself; put aside, the card does', () => {
  const { win, doc, page, card } = open('/login', { before: authShellHtml('login', {}) })
  assert.ok(doc.getElementById('sb-auth'))
  page.stopped()
  assert.equal(card(), null)
  let lost = 0
  win.sbAuth.lost = () => { lost += 1 }
  page.stopped(true)
  assert.equal(lost, 1, 'and it is told when the app never came')
  page.up()
  page.stopped(true)
  assert.equal(lost, 1, 'once the app has started, client/main.jsx tells it (authShellLost)')
  doc.getElementById('sb-auth').style.display = 'none'
  page.stopped()
  assert.ok(card())
})

test('a library page the server painted stays readable; once the app has drawn over it, the card shows', () => {
  const { win, doc, page, card } = open('/library/launch-plan', { before: `${SSR_STYLE}<main id="sb-ssr"><h1>Launch plan</h1><a href="/library">Library</a></main>` })
  page.stopped()
  assert.equal(win.getComputedStyle(card()).display, 'none')
  assert.notEqual(win.getComputedStyle(doc.getElementById('sb-ssr')).display, 'none')
  doc.documentElement.classList.add('sb-drawn')
  assert.equal(win.getComputedStyle(card()).display, 'flex')
})

test('what broke is kept until the app can tell the server: the app\'s own files, each error once, a few', () => {
  const { win, page, broke } = open()
  const error = new win.TypeError('someone\'s words')
  broke(error)
  broke(error)
  broke(null) // a browser's own notice ("ResizeObserver loop…") carries no error
  broke(new win.Error('x'), 'chrome-extension://abc/content.js')
  broke(new win.Error('x'), 'https://cdn.example.com/x.js')
  assert.equal(JSON.stringify(page.errors.map(({ how, path }) => [how, path])), '[["script","/canvas/a1b2c3"]]')
  // the root's own word first (React hands the same error on to the window): it counts as the page
  const last = new win.Error('gone')
  for (let i = 0; i < 9; i += 1) broke(new win.Error(String(i)))
  assert.equal(page.errors.length, 3)
  // a run of one sort leaves room for the others: a part that broke, a promise that nothing answered
  for (let i = 0; i < 5; i += 1) page.note('part', new win.Error('part'), 'at X')
  for (let i = 0; i < 5; i += 1) win.dispatchEvent(Object.assign(new win.Event('unhandledrejection'), { reason: new win.Error('promise') }))
  assert.equal(page.errors.map((one) => one.how).join(), 'script,script,script,part,part,part,promise,promise,promise')
  let told = 0
  page.send = () => { told += 1 }
  page.note('page', last, 'at AgentStarters (/imports/ui/components/AgentStarters.jsx:1:2)')
  broke(last)
  assert.equal(page.errors.length, 10)
  assert.equal(page.errors[9].how, 'page')
  assert.equal(told, 1)
})

test('wired: React\'s root says that it went, before anything else hears of the error', () => {
  const main = read('client/main.jsx')
  assert.match(main, /onUncaughtError: \(error, info\) => \{\n\s+authShellLost\(\)\n\s+window\.sbPage\?\.note\('page', error, info\?\.componentStack\)\n\s+window\.sbPage\?\.stopped\(unreached\(error\)\)\n\s+tellOfBreaks\(\)\n\s+if \(typeof window\.reportError/)
  assert.ok(main.indexOf('createRoot(document') < main.indexOf('window.sbPage?.up()'))
})
