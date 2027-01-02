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
import { BUNDLE_LOADER, bundleTag } from '../web/app/server/first-load/bundle-after-paint.mjs'
import { DRAW_FILES } from '../web/app/server/first-load/draw-files.mjs'
import { drawShellHtml } from '../web/app/server/first-load/draw-shell.mjs'

const app = new URL('../web/app/', import.meta.url)
const read = (path) => readFileSync(new URL(path, app), 'utf8')
const appRequire = createRequire(new URL('package.json', app))
const { JSDOM, VirtualConsole } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const html = read('client/main.html')

// (closed at the end: a page's own timers would keep this file running)
const opened = []
test.after(() => { for (const dom of opened) dom.window.close() })

function open(path = '/canvas/a1b2c3', { storage = {}, systemDark = false, before = '' } = {}) {
  const dom = new JSDOM('<!DOCTYPE html><html>' + html.replace('<body>', `<body>${before}`) + '</html>', {
    url: 'https://app.slatebox.com' + path, runScripts: 'dangerously', virtualConsole: new VirtualConsole(),
    beforeParse(win) {
      for (const [key, value] of Object.entries(storage)) win.localStorage.setItem(key, value)
      win.matchMedia = (query) => ({ matches: systemDark && /dark/.test(query) })
    },
  })
  opened.push(dom)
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

// The app's file as the page's own loader asks for it (server/first-load/bundle-after-paint.mjs); time passes when told to.
const APP = '/3aed.js?meteor_js_resource=true'
const timed = (path, { offline = false, count = 1, ...opts } = {}) => {
  const one = open(path, { ...opts, before: `${opts.before ?? ''}<script>window.waits = []; window.setTimeout = function (run, ms) { return window.waits.push([run, ms]) }; window.clearTimeout = function (n) { if (n) window.waits[n - 1] = null }</script>` })
  const { win, doc } = one
  Object.defineProperty(win.navigator, 'onLine', { value: !offline })
  for (let i = 0; i < count; i += 1) {
    const script = doc.createElement('script')
    Object.assign(script, { src: APP.replace('3', `${3 + i}`), integrity: 'sha512-S1', crossOrigin: 'anonymous' })
    script.async = false
    doc.body.append(script)
  }
  const scripts = () => [...doc.querySelectorAll('script[src*="meteor_js_resource=true"]')]
  return { ...one, scripts,
    fails: (script = scripts()[0]) => script.dispatchEvent(new win.Event('error')),
    waits: (ms) => win.waits.filter((wait) => wait?.[1] === ms).length,
    pass: (ms) => { win.waits.forEach((wait, i) => { if (wait?.[1] === ms) { win.waits[i] = null; wait[0]() } }) } }
}
const LOST = ['Slatebox did not finish loading', 'Check your connection, then reload the page.']

test('the app\'s file is lost once: asked for again by itself after a second, and nothing is said', () => {
  const { page, doc, card, scripts, fails, waits, pass } = timed()
  const [first] = scripts()
  fails()
  assert.equal(card(), null)
  assert.equal(doc.getElementById('sb-boot-line').textContent, 'Opening your slate…', 'the splash, as it was')
  assert.equal(scripts()[0], first, 'after a pause')
  assert.equal(waits(1000), 1)
  pass(1000)
  const [again, ...more] = scripts()
  assert.equal(more.length, 0, 'one script for the app, as before')
  assert.ok(again !== first, 'a script that was asked for never runs again: a new one')
  assert.deepEqual([again.src, again.integrity, again.crossOrigin, again.parentNode], [first.src, 'sha512-S1', 'anonymous', doc.body])
  assert.equal(card(), null)
  page.up()
  pass(90000)
  assert.equal(card(), null)
  // the app runs: whatever fails now is not its start
  fails(again)
  assert.equal(waits(1000), 0)
  assert.equal(card(), null)
})

test('lost twice: the card, and no third time; an app that starts in the pause is not asked for again', () => {
  const { page, card, scripts, fails, waits, pass } = timed()
  fails()
  pass(1000)
  fails()
  assert.deepEqual(words(card()), LOST)
  const [last] = scripts()
  fails()
  assert.equal(waits(1000), 0, 'never a loop')
  assert.equal(scripts()[0], last)
  page.up()
  assert.equal(card(), null, 'the app came after all')
})

test('not asked for again where that cannot help: offline (said at once), one of several files; /draw says it itself', () => {
  for (const [path, opts, draw] of [['/canvas/a1', { offline: true }], ['/canvas/a1', { count: 2 }], ['/draw', {}, true]]) {
    const { win, card, fails, waits } = timed(path, opts)
    if (draw) win.sbDrawStarts = true
    fails()
    assert.equal(waits(1000), 0, JSON.stringify([path, opts]))
    if (draw) assert.equal(card(), null, 'its own words, and the drawing, stay in sight')
    else assert.deepEqual(words(card()), LOST)
  }
  // an extension's or a chat's script is not the app
  const { doc, card, fails, waits } = timed()
  const other = doc.createElement('script')
  other.src = 'https://chat.example/sdk.js'
  doc.body.append(other)
  fails(other)
  assert.equal(waits(1000), 0)
  assert.equal(card(), null)
})

test('the app\'s file neither comes nor fails: the card after a minute and a half, gone when the app starts after all', () => {
  const { page, card, scripts, pass } = timed()
  const [first] = scripts()
  pass(90000)
  assert.deepEqual(words(card()), LOST)
  assert.equal(scripts()[0], first, 'not asked for again: both would run')
  page.up()
  assert.equal(card(), null)
  // whoever was typing in the page the server sent types on, once the app is here
  const typing = timed('/new', { before: '<input id="say">' })
  typing.doc.getElementById('say').focus()
  typing.pass(90000)
  assert.equal(typing.doc.activeElement.getAttribute('role'), 'alertdialog')
  typing.page.up()
  assert.equal(typing.doc.activeElement.id, 'say')
  typing.page.up()
  // the second time it hangs
  const late = timed()
  late.fails()
  late.pass(1000)
  late.pass(90000)
  assert.deepEqual(words(late.card()), LOST)
  // /draw asks for the app when someone presses Edit, and waits for it itself
  const draw = timed('/draw')
  draw.win.sbDrawStarts = true
  draw.pass(90000)
  assert.equal(draw.card(), null)
})

test('the sign-in form keeps what was typed while the app\'s file is asked for again, and is told only when that is lost too', () => {
  const { doc, card, fails, pass } = timed('/login', { before: authShellHtml('login', {}) })
  const email = doc.querySelector('[data-auth=email]')
  const again = doc.querySelector('[data-auth-again]')
  const late = doc.querySelector('[data-auth-late]')
  email.value = 'ana@example.com'
  fails()
  assert.equal(again.hidden, true)
  assert.equal(late.textContent, '')
  pass(1000)
  same(doc.querySelector('[data-auth=email]'), email)
  assert.equal(email.value, 'ana@example.com')
  assert.equal(again.hidden, true)
  fails()
  assert.equal(again.hidden, false)
  assert.match(late.textContent, /did not finish loading/)
  assert.equal(email.value, 'ana@example.com')
  assert.equal(card(), null, 'the form says it, not the card')
})

test('/draw: a lost or missing app is always said, by its own script or, when the app was let go before that came, by the page', () => {
  const draw = ({ layoutFails, lost }) => {
    const waits = [], workers = []
    let now = 0
    const dom = new JSDOM('<!DOCTYPE html><html>' + html.replace('<body>', `<body>${drawShellHtml()}`)
      .replace('</body>', `${bundleTag({ url: APP })}${BUNDLE_LOADER}</body>`) + '</html>', {
      url: 'https://app.slatebox.com/draw#x', runScripts: 'dangerously', virtualConsole: new VirtualConsole(),
      beforeParse(win) {
        Object.assign(win, {
          setTimeout: (run, ms = 0) => waits.push({ at: now + ms, run }), clearTimeout: (n) => { if (n) waits[n - 1].run = null },
          requestAnimationFrame: (run) => win.setTimeout(run, 16), matchMedia: () => ({ matches: false, addEventListener() {} }),
          Worker: class { constructor() { workers.push(this) } postMessage() {} terminate() {} },
          DecompressionStream: class {}, ResizeObserver: class { observe() {} disconnect() {} }, PointerEvent: win.MouseEvent,
        })
      },
    })
    opened.push(dom)
    const { document: doc, Event } = dom.window
    const pass = (ms) => {
      const end = now + ms
      for (let next; (next = waits.filter((wait) => wait.run && wait.at <= end).sort((a, b) => a.at - b.at)[0]);) { const { run } = next; next.run = null; now = next.at; run() }
      now = end
    }
    const scripts = () => [...doc.querySelectorAll('script[src*="meteor_js_resource"]:not([data-sb-bundle])')]
    doc.dispatchEvent(new Event('DOMContentLoaded'))
    pass(200)
    if (layoutFails) workers[0].onerror({ message: 'x', preventDefault() {} })
    pass(100)
    const own = doc.createElement('script') // (the page's script, late)
    own.textContent = read(`public${DRAW_FILES.page}`)
    doc.body.append(own)
    const asked = new Set()
    for (let second = 0; second < 150; second += 1) {
      pass(1000)
      for (const script of scripts()) if (!asked.has(script)) { asked.add(script); if (lost) script.dispatchEvent(new Event('error')) }
    }
    return { asked: asked.size, card: Boolean(doc.getElementById('sb-stopped')), said: doc.querySelector('[data-draw=problem]').textContent }
  }
  assert.deepEqual(draw({ layoutFails: true, lost: true }), { asked: 2, card: true, said: '' })
  assert.deepEqual(draw({ layoutFails: true, lost: false }), { asked: 1, card: true, said: '' }, 'it hangs')
  // (its own script asks twice more, draw-page/ask-script.mjs; the page does not ask on top of that)
  assert.deepEqual(draw({ layoutFails: false, lost: true }), { asked: 3, card: false, said: 'Slatebox did not load. Check your connection and reload the page.' })
})

test('the app broke before it started', () => {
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
