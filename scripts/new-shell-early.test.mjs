// What a visitor does on the served /new before the app is here (web/app/server/first-load/new-shell-early.mjs) and how the app
// takes it over (web/app/imports/ui/pages/shellHandover.mjs), on the real page under jsdom.
//   node --test scripts/new-shell-early.test.mjs
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import { same } from './dom-assert.mjs'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { gzipSync } from 'node:zlib'
import { pathToFileURL } from 'node:url'
import { EARLY_WORDS as W, SHELL_KEPT, SHELL_SEND_WAIT_MS, doorData } from '../web/app/server/first-load/new-shell-early.mjs'
import { newShellHtml, ownVisit } from '../web/app/server/first-load/new-shell.mjs'
import { SHELL_ART } from '../web/app/server/first-load/new-shell-art.mjs'
import { NEXT_MS, handNext, leaveShell, nextWords, ownWords, readShell, samePlace, shellBox, takeOver, unsend } from '../web/app/imports/ui/pages/shellHandover.mjs'
import { GROUPS, firstMakes, makeOf, makesIn } from '../web/app/imports/api/common/make/list.mjs'
import { pickedLine } from '../web/app/imports/api/common/make/picked-line.mjs'
import { shellArt, shellArtSource } from './new-shell-art.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const HTML = { door: newShellHtml({ door: true }), jobs: newShellHtml({ door: false }) }
const shown = HTML.door.match(/data-new-make="([^"]+)"/g).map((s) => s.slice(15, -1))
const AT_ONCE = shown.find((id) => makeOf(id).opens === 'job'), ASKS = shown.find((id) => makeOf(id).opens === 'design'), TOPIC = shown.find((id) => makeOf(id).opens === 'topic')

/** The page as a browser has it before the app: its own scripts have run. go: where it went to; timers: what it waits for. */
function open({ search = '', html = HTML.door, kept = {}, opened = 'navigate', known = false } = {}) {
  const timers = []
  const dom = new JSDOM('<!doctype html><html><body><div id="react-target"></div></body></html>', { url: 'http://localhost/new' + search, runScripts: 'outside-only', pretendToBeVisual: true })
  const { window: win } = dom, { document: doc } = win
  for (const [k, v] of Object.entries(kept)) win.sessionStorage.setItem(k, v)
  if (known) win.localStorage.setItem('Meteor.loginToken', 'x')
  win.performance.getEntriesByType = (kind) => (kind === 'navigation' ? [{ type: opened }] : [])
  win.setTimeout = (fn, ms) => timers.push({ fn, ms }); win.clearTimeout = (id) => { if (timers[id - 1]) timers[id - 1].fn = () => {} }
  let online = true
  Object.defineProperty(win.navigator, 'onLine', { get: () => online })
  doc.body.insertAdjacentHTML('beforeend', html.replace(/<script>[\s\S]*?<\/script>/g, ''))
  for (const [, code] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) win.eval(code)
  const el = doc.getElementById('sb-new'), q = (s) => el.querySelector(s), input = q('input')
  const left = []
  doc.addEventListener('click', (e) => { if (!e.defaultPrevented && e.target.closest('a')) left.push(e.target.closest('a').getAttribute('href')); e.preventDefault() })
  const press = (sel, more = {}) => q(sel).dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true, ...more }))
  const enter = (words) => { if (words !== undefined) input.value = words; q('form').dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true })) }
  return { win, doc, el, q, input, timers, left, press, enter, net: (on) => { online = on; win.dispatchEvent(new win.Event(on ? 'online' : 'offline')) }, text: (s) => q(s).textContent, pressed: () => [...el.querySelectorAll('li a[aria-pressed=true]')].filter((a) => !a.closest('[hidden]')).map((a) => a.dataset.newMake || a.dataset.newJob) }
}

test('the first eight choices have their pictures in the page, the app\'s own, before any script or file', async () => {
  const main = /<main id="sb-new"[\s\S]*?<\/main>/.exec(HTML.door)[0]
  for (const { id } of firstMakes({ on: { designs: true } })) {
    assert.ok(main.includes(`<use href="#sb-a-${id}"/>`), id)
    assert.ok(main.includes(`<symbol id="sb-a-${id}"`), id)
  }
  assert.doesNotMatch(main, /<img|url\(/, 'nothing more to fetch')
  assert.equal(readFileSync(new URL('../web/app/server/first-load/new-shell-art.mjs', import.meta.url), 'utf8'), shellArtSource(await shellArt()), 'art.jsx has changed: run node scripts/new-shell-art.mjs')
  // every choice any filter shows has one
  for (const { id: group } of GROUPS) for (const { id } of makesIn(group, { designs: true, infographics: true })) assert.ok(SHELL_ART[id], id)
  assert.ok(gzipSync(HTML.door).length < 13000, `the page's question weighs ${gzipSync(HTML.door).length} bytes, under a tenth of a second on a slow phone`)
})

test('a press on a choice is taken at once: shown as pressed, said, and the page stays', () => {
  const page = open()
  page.press(`[data-new-make="${AT_ONCE}"]`)
  assert.deepEqual([page.pressed(), page.left], [[AT_ONCE], []])
  assert.equal(page.text('[data-new-line]'), `${makeOf(AT_ONCE).label}. ${W.opening}`)
  assert.equal(page.q('[data-new-line]').getAttribute('role'), 'status')
  assert.equal(readShell(shellBox(page.doc), page.doc).make, AT_ONCE)
  // a double click, or a second impatient tap, is the same wish (start-reader-2, 2026-12-28: it took the choice back without a word)
  page.press(`[data-new-make="${AT_ONCE}"]`)
  assert.deepEqual([page.pressed(), page.text('[data-new-line]'), readShell(shellBox(page.doc), page.doc).make], [[AT_ONCE], `${makeOf(AT_ONCE).label}. ${W.opening}`, AT_ONCE])
  // one that asks for words stands picked, says what the app says, and the cursor is in the box
  page.press(`[data-new-make="${ASKS}"]`)
  assert.deepEqual(page.pressed(), [ASKS], 'the last press counts')
  assert.equal(page.text('[data-new-line]'), pickedLine(makeOf(ASKS)))
  assert.equal(page.input.placeholder, makeOf(ASKS).ask)
  same(page.doc.activeElement, page.input)
  page.press(`[data-new-make="${ASKS}"]`)
  assert.deepEqual([page.pressed(), page.text('[data-new-line]'), readShell(shellBox(page.doc), page.doc).make], [[], '', null], 'pressed again it is let go')
  // a new tab is still a new tab
  page.press(`[data-new-make="${AT_ONCE}"]`, { metaKey: true })
  assert.equal(page.left.length, 1)
})

test('with the keyboard and a screen reader: buttons that say whether they are pressed, Space as Enter', () => {
  const page = open()
  for (const a of page.el.querySelectorAll('li a, nav a')) assert.deepEqual([a.getAttribute('role'), a.hasAttribute('aria-pressed'), a.tabIndex], ['button', true, 0])
  const a = page.q(`[data-new-make="${AT_ONCE}"]`)
  a.focus()
  a.dispatchEvent(new page.win.KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }))
  assert.deepEqual(page.pressed(), [AT_ONCE])
  assert.deepEqual(readShell(shellBox(page.doc), page.doc).at, { make: AT_ONCE })
})

test('the paperclip stands where the app has it and says that it waits', () => {
  const page = open()
  page.press('[data-new-clip]')
  assert.equal(page.text('[data-new-line]'), W.clip)
  assert.equal(page.el.hasAttribute('data-sb-sent'), false)
})

test('a filter shows its choices from the page itself; the first ones come back with All', () => {
  const page = open()
  for (const group of Object.keys(doorData({ designs: true }).groups)) {
    page.press(`[data-new-group="${group}"]`)
    const ids = [...page.el.querySelectorAll('[data-new-under] a')].map((a) => a.dataset.newMake)
    const wanted = makesIn(group, { designs: true }).filter((row) => group !== 'boards' || ['steps', 'picture', 'empty'].includes(row.opens)).map(({ id }) => id)
    assert.deepEqual(ids, wanted, group)
    assert.equal(page.el.querySelectorAll('[data-new-under] svg use').length, ids.length, 'each with its picture')
    assert.deepEqual([page.q('ul:not([data-new-under])').hidden, page.q('[data-new-more]').hidden, page.el.getAttribute('data-sb-group')], [true, false, group])
    assert.deepEqual([...page.el.querySelectorAll('nav a[aria-pressed=true]')].map((a) => a.dataset.newGroup), [group])
  }
  page.press('[data-new-group="all"]')
  assert.deepEqual([page.q('ul:not([data-new-under])').hidden, page.q('[data-new-under]').hidden, page.el.hasAttribute('data-sb-group')], [false, true, false])
  assert.deepEqual(page.left, [])
})

test('Enter: the words stand as sent, the box is free for the next message, and nothing is sent twice', () => {
  const page = open()
  page.enter('  Plan our kickoff  ')
  assert.deepEqual([page.q('[data-new-sent]').hidden, page.text('[data-new-words]'), page.text('[data-new-wait]'), page.input.value], [false, 'Plan our kickoff', W.sent, ''])
  page.enter('and invite Ana')
  assert.deepEqual([page.text('[data-new-words]'), page.input.value], ['Plan our kickoff', 'and invite Ana'], 'the next one stays in the box')
  assert.ok(page.text('[data-new-wait]').includes(W.next))
  page.press(`[data-new-make="${AT_ONCE}"]`)
  assert.deepEqual([page.pressed(), page.text('[data-new-line]')], [[], W.first], 'what was sent stays sent')
  const read = readShell(shellBox(page.doc), page.doc)
  assert.deepEqual([read.sent, read.value], ['Plan our kickoff', 'and invite Ana'])
  page.press('[data-new-edit]')
  assert.deepEqual([page.input.value, page.q('[data-new-sent]').hidden, page.el.hasAttribute('data-sb-sent'), page.doc.activeElement], ['Plan our kickoff and invite Ana', true, false, page.input])
  // an empty box sends nothing, and words with a mark in them are words
  page.enter('   ')
  assert.equal(page.el.hasAttribute('data-sb-sent'), false)
  page.enter('<b>1 < 2</b>')
  assert.equal(page.text('[data-new-words]'), '<b>1 < 2</b>')
})

test('once the app has it, a message can no longer be taken back, and the next one can still be written', () => {
  const page = open()
  page.enter('Plan our kickoff')
  page.win.sbNew.taken()
  assert.equal(page.text('[data-new-wait]'), W.going)
  page.press('[data-new-edit]')
  page.enter('and invite Ana')
  assert.deepEqual([page.el.getAttribute('data-sb-sent'), page.input.value], ['Plan our kickoff', 'and invite Ana'])
  assert.ok(HTML.door.includes('#sb-new[data-sb-taken] [data-new-edit]{display:none!important}'))
  page.timers.filter(({ ms }) => ms === SHELL_SEND_WAIT_MS).forEach(({ fn }) => fn())
  assert.equal(page.q('[data-new-lost]').hidden, true)
})

test('a choice that asks goes with the words; a board pressed before them does not', () => {
  const page = open()
  page.press(`[data-new-make="${TOPIC}"]`)
  page.enter('The history of tea')
  assert.deepEqual([readShell(shellBox(page.doc), page.doc).make, readShell(shellBox(page.doc), page.doc).sent], [TOPIC, 'The history of tea'])
  const other = open()
  other.press(`[data-new-make="${AT_ONCE}"]`)
  other.enter('Something else')
  assert.equal(readShell(shellBox(other.doc), other.doc).make, null)
})

test('the app does not come: said plainly, everything kept, Try again brings it all back', () => {
  const page = open()
  page.press('[data-new-group="designs"]')
  page.press('[data-new-under] [data-new-make="poster"]')
  page.enter('Autumn fair')
  page.input.value = 'on the 9th'
  const late = page.timers.filter(({ ms }) => ms === SHELL_SEND_WAIT_MS).at(-1)
  late.fn()
  assert.deepEqual([page.q('[data-new-lost]').hidden, page.text('[data-new-lost] p')], [false, `${W.slow} ${W.kept}`])
  assert.equal(page.win.sbNew.lost(), true, 'client/main.html asks first')
  assert.equal(page.text('[data-new-lost] p'), `${W.lost} ${W.kept}`)
  page.net(false)
  page.win.sbNew.lost()
  assert.equal(page.text('[data-new-lost] p'), `${W.offline} ${W.kept}`)
  page.press('[data-new-again]')
  assert.equal(page.win.sessionStorage.getItem(SHELL_KEPT), null, 'no reload without a connection: the browser would show its own error')
  page.win.sbNew.keep()
  const kept = Object.fromEntries([SHELL_KEPT, 'sb.startWords'].map((k) => [k, page.win.sessionStorage.getItem(k)]))
  const again = open({ kept })
  assert.deepEqual([again.text('[data-new-words]'), again.input.value, again.el.getAttribute('data-sb-group'), readShell(shellBox(again.doc), again.doc).make], ['Autumn fair', 'on the 9th', 'designs', 'poster'])
  assert.equal(again.win.sessionStorage.getItem(SHELL_KEPT), null, 'once')
  const old = JSON.stringify({ ...JSON.parse(kept[SHELL_KEPT]), at: Date.now() - 3600000 })
  assert.equal(open({ kept: { [SHELL_KEPT]: old } }).el.hasAttribute('data-sb-sent'), false, 'not an hour later')
  // the page of a start that takes long gives back only what the app has not taken
  assert.match(readFileSync(new URL('../web/app/imports/ui/pages/FirstSlate.jsx', import.meta.url), 'utf8'), /served\.shell\.hasAttribute\('data-sb-ask'\) \|\| served\.shell\.hasAttribute\('data-sb-taken'\)\) return/)
  assert.match(readFileSync(new URL('../web/app/client/main.html', import.meta.url), 'utf8'), /!started && w\.sbNew && w\.sbNew\.lost\(\)/)
})

test('a page nobody has touched waits quietly, and says so only when the app is lost', () => {
  const page = open()
  assert.equal(page.timers.filter(({ ms }) => ms === SHELL_SEND_WAIT_MS).length, 0)
  page.win.sbNew.lost()
  assert.equal(page.text('[data-new-lost] p'), W.lost)
})

test('a link to a filter or a choice, or one of our pages a visitor came from, stands so at once', () => {
  assert.equal(open({ search: '?ref=courses' }).el.getAttribute('data-sb-group'), 'courses')
  assert.equal(open({ search: '?group=talks' }).el.getAttribute('data-sb-group'), 'presentations')
  const page = open({ search: '?make=' + ASKS })
  assert.deepEqual([page.el.hidden, page.pressed()], [false, [ASKS]])
  assert.equal(open({ search: '?make=' + AT_ONCE }).el.hasAttribute('data-sb-make'), false, 'a link opens nothing by itself')
  assert.equal(open({ search: '?template=x' }).el.hidden, true)
})

test('an address or a note that names no choice of the list picks nothing', () => {
  const hint = open().input.placeholder
  const quiet = page => assert.deepEqual([page.el.hasAttribute('data-sb-make'), page.el.hasAttribute('data-sb-group'), page.pressed(), page.input.placeholder, page.q('[data-new-under]').hidden], [false, false, [], hint, true])
  for (const word of ['constructor', '__proto__', 'toString', 'nothing']) {
    for (const search of [`?make=${word}`, `?group=${word}`]) quiet(open({ search }))
    quiet(open({ kept: { [SHELL_KEPT]: JSON.stringify({ make: word, group: word, at: Date.now() }) } }))
    assert.equal(open({ html: HTML.jobs, kept: { [SHELL_KEPT]: JSON.stringify({ make: word, group: 'all', at: Date.now() }) } }).el.hasAttribute('data-sb-make'), false)
  }
})

// The lead's decision of 2026-12-28: words sent with the button on slatebox.com's home page start in /new without a second press.
const FROM = { 'sec-fetch-site': 'same-site', 'sec-fetch-mode': 'navigate', referer: 'https://slatebox.com/' }
const SAID = 'Plan a kickoff for "six" & more\nin May', SEARCH = '?' + new URLSearchParams({ ref: 'site', say: SAID })
const visit = (headers, say = SAID) => ownVisit({ headers, url: { query: { say } } })

test('words sent on our home page: only the browser itself can say that they were', () => {
  assert.deepEqual(visit(FROM), { say: SAID, words: SAID })
  assert.deepEqual(visit({ ...FROM, referer: 'https://www.slatebox.com' })?.words, SAID)
  for (const other of [{ 'sec-fetch-site': 'cross-site' }, { 'sec-fetch-site': 'none' }, { 'sec-fetch-site': 'same-origin' }, { 'sec-fetch-site': undefined }, { 'sec-fetch-mode': 'no-cors' }, { referer: undefined },
    { referer: 'https://app.slatebox.com/canvas/x' }, { referer: 'https://docs.slatebox.com/' }, { referer: 'https://blog.slatebox.com/a' }, { referer: 'http://slatebox.com/' }, { referer: 'https://slatebox.com.example.org/' }, { referer: 'https://example.org/?https://slatebox.com/' }, { 'sec-purpose': 'prefetch' }]) assert.equal(visit({ ...FROM, ...other }), null, JSON.stringify(other))
  assert.equal(visit(FROM, '  \n '), null)
  assert.equal(ownVisit(), null)
  assert.deepEqual([ownVisit({}), ownVisit({ headers: FROM })], [null, null])
})

test('words sent on our home page stand as sent at once, for this one opening, and can be taken back', () => {
  for (const door of [true, false]) {
    const html = newShellHtml({ door, own: visit(FROM) }), page = open({ html, search: SEARCH })
    assert.deepEqual([page.el.hidden, page.text('[data-new-words]'), page.input.value, page.win.location.search], [false, SAID, '', '?ref=site'])
    assert.equal(readShell(shellBox(page.doc), page.doc).sent, SAID)
    assert.equal(ownWords({ search: SEARCH, doc: page.doc, opened: () => 'navigate' }), null, 'the app does not start them a second time')
    page.press('[data-new-edit]')
    assert.deepEqual([page.el.hasAttribute('data-sb-sent'), page.input.value.startsWith('Plan a kickoff')], [false, true])
    // a reload, Back, or the same page kept from before under another address: the words wait in the app's box, as from any link
    for (const again of [{ opened: 'reload' }, { opened: 'back_forward' }, { search: '?say=Something+else' }]) assert.deepEqual([open({ html, search: SEARCH, ...again }).el.hidden, open({ html, search: SEARCH, ...again }).el.hasAttribute('data-sb-sent')], [true, false], JSON.stringify(again))
    assert.equal(open({ html: newShellHtml({ door }), search: SEARCH }).el.hidden, true, 'the same link from anywhere else')
  }
})

test('left or reloaded before the app had them, sent words come back into the box and wait', () => {
  const page = open(), hide = () => page.win.dispatchEvent(new page.win.Event('pagehide'))
  hide()
  assert.equal(page.win.sessionStorage.getItem('sb.startWords'), null)
  page.enter('Autumn fair')
  page.input.value = 'on the 9th'
  hide()
  const kept = { 'sb.startWords': page.win.sessionStorage.getItem('sb.startWords') }, again = open({ kept })
  assert.deepEqual([again.input.value, again.el.hasAttribute('data-sb-sent')], ['Autumn fair on the 9th', false])
  page.win.dispatchEvent(Object.assign(new page.win.Event('pageshow'), { persisted: true }))
  assert.equal(page.win.sessionStorage.getItem('sb.startWords'), null, 'the very same page came back, with its message')
})

test('somebody who has been here sees no served page: the app starts them, once', () => {
  const html = newShellHtml({ door: true, own: visit(FROM) }), page = open({ html, search: SEARCH, known: true }), ask = (more) => ownWords({ search: SEARCH, doc: page.doc, opened: () => 'navigate', ...more })
  assert.equal(page.el.hidden, true)
  assert.deepEqual([ask({ opened: () => 'reload' }), ask({ opened: () => 'back_forward' }), ask({ opened: () => undefined }), ask({ search: '?say=other' }), ask({ search: '' })], [null, null, null, null, null])
  const own = ask()
  assert.equal(own.words, SAID)
  assert.deepEqual([own.take(), own.take(), ask()], [true, false, null])
  const src = (name) => readFileSync(new URL('../web/app/imports/ui/' + name, import.meta.url), 'utf8')
  assert.match(src('pages/useShell.mjs'), /if \(own\?\.take\(\)\) \{ const go = send\(own\.words, /)
  assert.match(src('pages/FirstSlate.jsx'), /own: doors \? null : own, box[\s\S]* own=\{doors \? own : null\}/)
  assert.match(src('components/make/DoorPage.jsx'), /useShell\(\{ on: shell, own, box/)
})

test('the page of jobs, where designs are off: a job pressed waits for the app too', () => {
  const page = open({ html: HTML.jobs })
  page.press('[data-new-job="week"]')
  page.press('[data-new-job="week"]')
  assert.deepEqual([page.pressed(), page.left, page.text('[data-new-line]')], [['week'], [], W.opening])
  page.enter('Bugs to fix')
  assert.equal(page.el.getAttribute('data-sb-sent'), 'Bugs to fix')
})

test('the served page stays in sight while the app draws, until it is taken over', () => {
  const page = open()
  assert.ok(page.el.hasAttribute('data-sb-hold'))
  assert.ok(HTML.door.includes('#react-target:not(:empty)~#sb-new[data-sb-hold]:not([hidden]):not([data-sb-stalled]){display:block}'))
  const box = page.doc.body.appendChild(page.doc.createElement('textarea'))
  page.input.value = 'abc'
  page.input.focus()
  page.input.setSelectionRange(1, 2)
  takeOver(shellBox(page.doc), box, readShell(shellBox(page.doc), page.doc))
  box.value = 'abc'
  assert.deepEqual([page.el.hidden, page.el.hasAttribute('data-sb-hold'), page.doc.activeElement], [true, false, box])
  assert.equal(shellBox(page.doc), null)
})

test('the keyboard and the page are where they were', () => {
  const { doc } = open(), moved = []
  doc.body.insertAdjacentHTML('beforeend', '<button data-make="week"></button><button data-make-group="boards"></button>')
  const win = { scrollTo: (...at) => moved.push(at) }
  samePlace({ at: { group: 'boards' }, scroll: 120 }, { doc, win })
  assert.equal(doc.activeElement.dataset.makeGroup, 'boards')
  samePlace({ at: { make: 'week' }, scroll: 0 }, { doc, win })
  assert.equal(doc.activeElement.dataset.make, 'week')
  assert.deepEqual(moved, [[0, 120]])
})

test('the next message goes on in Ask Slatebox\'s box with its cursor, and the served page goes in that moment', () => {
  const page = open(), frames = [], run = () => { const f = frames.splice(0); f.forEach((fn) => fn()) }
  page.enter('Plan our kickoff')
  page.input.value = 'and invite'
  leaveShell({ doc: page.doc, later: (fn, ms) => page.timers.push({ fn, ms }) })
  assert.equal(page.el.hidden, false, 'still being written')
  let box = null
  handNext({ box: () => box, set: (words) => { box.value = words }, doc: page.doc, frame: (fn) => frames.push(fn) })
  run()
  page.input.value = 'and invite Ana'
  page.input.focus()
  page.input.setSelectionRange(3, 3)
  box = page.doc.body.appendChild(page.doc.createElement('textarea'))
  run(); run()
  assert.deepEqual([page.el.hidden, box.value, page.doc.activeElement === box, box.selectionStart], [true, 'and invite Ana', true, 3])
  // with nothing begun it goes at once; with a slate whose conversation never opens the words are handed back
  const plain = open()
  plain.enter('Plan our kickoff')
  leaveShell({ doc: plain.doc })
  assert.equal(plain.el.hidden, true)
  const alone = open(), lost = []
  alone.enter('Plan our kickoff')
  alone.input.value = 'next'
  leaveShell({ doc: alone.doc, lost: (words) => lost.push(words), later: (fn, ms) => { assert.equal(ms, NEXT_MS); fn() } })
  assert.deepEqual([alone.el.hidden, lost, nextWords(alone.doc)], [true, ['next'], null])
})

test('more words than are read at once go back into the box, before what came after them', () => {
  const page = open()
  page.enter('first')
  page.input.value = 'second'
  unsend(shellBox(page.doc))
  assert.deepEqual([page.input.value, page.el.hasAttribute('data-sb-sent')], ['first second', false])
})

test('the start page\'s own files come first and alone; the canvas once the page stands, also when the first ones fail', async () => {
  const { START_CHUNKS, startLine, startPageFirst } = await import('../web/app/imports/api/client/first-load.mjs')
  const turn = () => new Promise((resolve) => { setImmediate(resolve) })
  for (const end of ['resolve', 'reject']) {
    for (const by of ['the page', 'the limit']) {
      const asked = [], limits = []
      let done, here
      const line = startLine({ limit: 6000, wait: (go, ms) => limits.push([go, ms]) })
      startPageFirst((ids) => { asked.push(...ids); return new Promise((resolve, reject) => { done = { resolve, reject }[end] }) }, () => { asked.push('canvas'); return new Promise((resolve) => { here = resolve }) }, line)
      // the enterprise chunk (client/enterprise.js), asked for while the canvas is not here
      line.slate().then((came) => asked.push(came && 'enterprise'))
      await turn()
      assert.deepEqual(asked, [...START_CHUNKS])
      done(new Error('offline'))
      await turn()
      // Meteor answers imports in order: asked for now, the canvas would hold back what the page itself still asks for
      assert.deepEqual(asked, [...START_CHUNKS], 'the page does not stand yet')
      assert.deepEqual(limits.map(([, ms]) => ms), [6000])
      if (by === 'the page') line.stands(); else limits[0][0]()
      await turn()
      assert.deepEqual(asked, [...START_CHUNKS, 'canvas'])
      here()
      await turn()
      assert.deepEqual(asked, [...START_CHUNKS, 'canvas', 'enterprise'])
    }
  }
  // another page than the start page said so before the files were here: the canvas waits no longer than they do
  const asked = [], line = startLine({ wait: () => {} })
  line.stands()
  await startPageFirst(() => Promise.resolve(), () => asked.push('canvas'), line)
  assert.deepEqual(asked, ['canvas'])
  // designs off: the start page has no part of its own beside it, and comes first all the same
  const plain = []
  await startPageFirst((ids) => { plain.push(...ids); return Promise.resolve() }, () => plain.push('canvas'), line, { designs: false })
  assert.deepEqual(plain, [START_CHUNKS[0], 'canvas'])
  // no start page here (a slate's own address): nothing to wait for
  assert.equal(await startLine().slate(), false)
  const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
  assert.match(read('client/canvas-prefetch.js'), /if \(slate && opensStartPage\(window, \{ designs \}\)\) startPageFirst\(\(ids\) => prefetchSlateChunks\(module, ids\), canvas, startPage, \{ designs \}\)\n  else if \(slate\) canvas\(\)/)
  assert.match(read('client/canvas-prefetch.js'), /return prefetchSlateChunks\(module, SLATE_CHUNKS\)/)
  assert.match(read('client/enterprise.js'), /afterFirstSlate\(window, \(\) => startPage\.slate\(\)\.then\(\(came\) => \(came \? afterFirstSlate\(window, load, \{ press: false \}\) : load\(\)\)\)\)/)
  assert.match(read('client/main.jsx'), /if \(!account\.loading && route !== 'first'\) startPage\.stands\(\)/)
  assert.match(read('imports/ui/components/make/DoorPage.jsx'), /useEffect\(\(\) => \{ if \(drawn\) startPage\.stands\(\) \}, \[drawn\]\)/)
  assert.match(read('imports/ui/pages/FirstSlate.jsx'), /async function create\(answer\) \{\n\s+startPage\.stands\(\)/)
  assert.match(read('imports/ui/pages/FirstSlate.jsx'), /if \(!doors\) startPage\.stands\(\)/)
})

test('the start page comes first only for somebody who gets to see it: a blank slate never waits for it', async () => {
  const { opensStartPage } = await import('../web/app/imports/api/client/start-arrival.mjs')
  const { HOME_START_ATTR } = await import('../web/app/imports/api/common/home-start.mjs')
  const { STORAGE_KEY } = await import('../web/app/imports/api/common/first-slate-stored.mjs')
  const { START_SAVE_KEY } = await import('../web/app/imports/api/common/first-slate-route.mjs')
  const visit = ({ path = '/new', search = '', hash = '', local = {}, session = {}, home = null, wide = false } = {}) => {
    const store = (kept) => ({ getItem: (key) => kept[key] ?? null })
    return { location: { pathname: path, search, hash }, localStorage: store(local), sessionStorage: store(session), matchMedia: () => ({ matches: wide }),
      document: { referrer: '', documentElement: { getAttribute: (name) => (name === HOME_START_ATTR ? home : null) } } }
  }
  const answered = { [STORAGE_KEY]: '{"v":1}' }
  for (const [name, at, asks] of [
    ['a first visit', {}, true], ['/new/', { path: '/new/' }, true], ['/start', { path: '/start' }, true], ['a job named in the link', { search: '?job=week' }, true],
    ['their words in the link', { search: '?say=plan%20a%20retro', local: answered }, true], ['a first visit on /', { path: '/', home: '/new?ref=slatebox.com' }, true],
    ['an answered browser on /', { path: '/', home: '/new', local: answered }, false], ['/ for anyone else', { path: '/' }, false], ['answered before', { local: answered }, false],
    ['an empty slate', { search: '?empty=1' }, false], ['a brief', { hash: '#brief=plan' }, false], ['a session', { local: { 'Meteor.loginToken': 'x' } }, false],
    ['a slate', { path: '/canvas/abc' }, false], ['a call, on a wide screen', { search: '?live=start', wide: true }, false], ['back from saving', { session: { [START_SAVE_KEY]: String(Date.now()) } }, false],
  ]) assert.equal(opensStartPage(visit(at)), asks, name)
  // "What should we make?" (designs on) opens for everyone, every time; another page says itself that the canvas needn't wait (client/main.jsx)
  for (const [name, at, asks] of [['answered before', { local: answered }, true], ['a session', { local: { 'Meteor.loginToken': 'x' } }, true], ['a slate', { path: '/canvas/abc' }, false], ['/ for anyone else', { path: '/' }, false]]) {
    assert.equal(opensStartPage(visit(at), { designs: true }), asks, `designs on: ${name}`)
  }
  const blocked = visit()
  Object.defineProperty(blocked, 'localStorage', { get() { throw new Error('storage blocked') } })
  assert.equal(opensStartPage(blocked), true, 'storage blocked: nobody is signed in')
})

test('a press on the served page does not fetch the enterprise files before the app is here', async () => {
  const { afterFirstSlate } = await import('../web/app/imports/api/client/first-load.mjs')
  const page = open()
  let runs = 0
  afterFirstSlate(page.win, () => { runs += 1 })
  page.win.dispatchEvent(new page.win.Event('pointerdown'))
  assert.equal(runs, 0)
  takeOver(shellBox(page.doc), null, readShell(shellBox(page.doc), page.doc))
  page.win.dispatchEvent(new page.win.Event('pointerdown'))
  assert.equal(runs, 1)
})
