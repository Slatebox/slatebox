// An open page and a newer release (imports/api/client/release-reload.js): the page loads that release by itself only when
// nothing would be lost by it, and says so meanwhile. (Whose files a page takes: whole-page-after-release.test.mjs.)
// Run: node --import ./scripts/one-engine.mjs --test scripts/release-reload.test.mjs
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import { pathToFileURL } from 'node:url'
import vm from 'node:vm'
import { FRESH_MS, LEAVE_MS, LOOK_MS, QUIET_MS, WORDS, carried, releaseNotice, showing, waitsFor, watchHands, watchSaves } from '../web/app/imports/api/common/release-reload.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const source = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', { url: 'http://localhost/projects', pretendToBeVisual: true })
const win = dom.window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'sessionStorage', 'localStorage']) {
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
}
win.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })

const OTHER_RELEASE = 409 // (packages/dynamic-import server.js; whole-page-after-release.test.mjs asks it)

test('what a page waits for, and nothing else', () => {
  assert.equal(waitsFor({}), null)
  for (const name of ['showing', 'call', 'voice', 'offline', 'active', 'reading', 'typed', 'held', 'dialog', 'working', 'unsaved', 'unanswered']) assert.equal(waitsFor({ [name]: () => true }), name)
  assert.equal(waitsFor({ typed: () => true, unsaved: () => { throw new Error('asked for nothing') } }), 'typed')
  for (const pathname of ['/present/abc', '/library/security-awareness/play', '/library/x/play/']) assert.equal(showing({ pathname }), true, pathname)
  assert.equal(showing({ pathname: '/canvas/a', presenters: 1 }), true)
  for (const pathname of ['/library/x', '/canvas/a', '/projects']) assert.equal(showing({ pathname }), false, pathname)
})

test('words in a field count until they are sent or cleared; a search or a tick does not', () => {
  const own = new JSDOM('<div id="app"></div>')
  const { document, Event } = own.window
  let time = 1e6
  let at = '/a'
  const hands = watchHands(document, { now: () => time, place: () => at })
  const app = document.getElementById('app')
  const field = (html) => { app.innerHTML = html; return app.firstElementChild }
  const type = (element, words) => { if ('value' in element) element.value = words; else element.textContent = words; element.dispatchEvent(new Event('input', { bubbles: true })) }
  assert.deepEqual([hands.typed(), hands.active()], [false, true], 'just opened: somebody reads it')
  time += QUIET_MS
  assert.deepEqual([hands.typed(), hands.active()], [false, false])
  const message = field('<textarea></textarea>')
  type(message, 'Half a mess')
  assert.deepEqual([hands.typed(), hands.active()], [true, true])
  time += QUIET_MS
  assert.deepEqual([hands.typed(), hands.active()], [true, false])
  message.value = ''
  assert.equal(hands.typed(), false)
  type(field('<div contenteditable="true"></div>'), 'a note')
  assert.equal(hands.typed(), true)
  at = '/b' // (left with the page it was on)
  type(field('<input type="search">'), 'roadmap')
  type(field('<input type="checkbox">'), 'on')
  assert.equal(hands.typed(), false)
  time += QUIET_MS
  document.dispatchEvent(new Event('pointerdown')); time += 60000
  assert.equal(hands.active(), true, 'a drag still held')
  document.dispatchEvent(new Event('pointerup')); time += QUIET_MS
  assert.equal(hands.active(), false)
})

test('panning, zooming, scrolling and a drag of the browser\'s own are hands on the page, for two minutes after the last of them', () => {
  assert.ok(QUIET_MS >= 2 * 60 * 1000)
  const { document, Event } = new JSDOM('<div id="slate"></div>').window
  let time = 1e6
  const hands = watchHands(document, { now: () => time })
  const slate = document.getElementById('slate')
  time += QUIET_MS
  assert.deepEqual([hands.active(), hands.begun()], [false, false])
  slate.dispatchEvent(new Event('pointerdown', { bubbles: true })); slate.dispatchEvent(new Event('pointerup', { bubbles: true }))
  for (const type of ['wheel', 'pointermove', 'touchmove', 'scroll', 'drag', 'dragover', 'keydown']) {
    // (a scroll inside the page doesn't bubble)
    for (let i = 0; i < 40; i += 1) { time += QUIET_MS / 20; slate.dispatchEvent(new Event(type, { bubbles: type !== 'scroll' })); assert.equal(hands.active(), true, type) }
    time += QUIET_MS - 1
    assert.equal(hands.active(), true, type)
    time += 1
    assert.deepEqual([hands.active(), hands.begun()], [false, true], type)
  }
  document.dispatchEvent(new Event('visibilitychange'))
  assert.equal(hands.active(), true, 'back from another tab')
  slate.dispatchEvent(new Event('pointerdown', { bubbles: true }))
  document.dispatchEvent(new Event('visibilitychange')); time += QUIET_MS
  assert.equal(hands.active(), false, 'a press let go in another window')
})

test('a field counts only while its words differ from what it showed when opened, or was last saved', () => {
  const own = new JSDOM('<input id="name" value="Ada"><textarea id="about"></textarea>')
  const { document, Event } = own.window
  const hands = watchHands(document, { now: () => 0 })
  const field = document.getElementById('name')
  const about = document.getElementById('about')
  const type = (element, words) => { element.dispatchEvent(new Event('beforeinput', { bubbles: true })); element.value = words; element.dispatchEvent(new Event('input', { bubbles: true })) }
  field.dispatchEvent(new Event('focusin', { bubbles: true }))
  type(field, 'Ada L'); assert.equal(hands.typed(), true)
  type(field, 'Ada'); assert.equal(hands.typed(), false, 'back to what it showed')

  // a Meteor connection, as ddp-client keeps its calls
  const connection = { _methodInvokers: {}, sent: [], _send(message) { this.sent.push(message.id) } }
  watchSaves(connection, hands)
  let answers = 0
  const call = (id, method, ...params) => { connection._methodInvokers[id] = { _onResultReceived: () => { answers += 1 } }; connection._send({ msg: 'method', id, method, params }); return (error) => connection._methodInvokers[id]._onResultReceived(error) }
  type(field, 'Ada Lovelace')
  call('1', 'users.search', 'Ada Lovelace')()
  assert.equal(hands.typed(), true, 'a question keeps nothing')
  call('2', 'users.updateProfile', { firstName: 'Ada Lovelace' })(new Error('refused'))
  assert.equal(hands.typed(), true, 'a refused save keeps nothing')
  const answer = call('3', 'users.updateProfile', { firstName: ' Ada Lovelace ' })
  assert.equal(hands.typed(), true, 'not before the answer')
  answer()
  assert.equal(hands.typed(), false, 'saved, and still showing')
  type(field, 'Ada K')
  const late = call('4', 'users.updateProfile', { firstName: 'Ada K' })
  type(field, 'Ada King')
  late()
  assert.equal(hands.typed(), true, 'written on since the save left')
  type(about, 'half a')
  call('5', 'users.updateProfile', { firstName: 'Ada King' })()
  assert.equal(hands.typed(), true, 'another field was not in it')
  about.value = ''
  assert.equal(hands.typed(), false)
  assert.deepEqual([connection.sent, answers], [['1', '2', '3', '4', '5'], 5], 'every call goes on, and hears its answer')
  // a field the browser filled in and nobody opened
  const filled = document.body.appendChild(document.createElement('input'))
  filled.value = 'Ada'; filled.dispatchEvent(new Event('input', { bubbles: true }))
  assert.equal(hands.typed(), true)
  assert.deepEqual([...carried('team.save', [{ seats: 120, note: ['x'] }], new Set(['120', 'y']))], ['120'])
  assert.deepEqual([...carried('meter.setBudget', ['120'], new Set(['120']))], ['120'])
  assert.equal(carried('meter.setBudget', ['5'], new Set(['5'])).size, 0, 'too short to say whose it is')
  for (const asks of ['users.search', 'utils.urlExists', 'profile.sources.read', 'images.searchReady', 'organizations.nameTaken', 'users.isMember', 'growth.track']) assert.equal(carried(asks, ['Acme'], new Set(['Acme'])).size, 0, asks)
})

test('a field that has left the page still counts, until a call carries its words or the person goes elsewhere', () => {
  const own = new JSDOM('<div id="app"></div>')
  const { document, Event } = own.window
  let place = '/team'
  const hands = watchHands(document, { now: () => 0, place: () => place })
  const app = document.getElementById('app')
  const type = (html, words) => { app.innerHTML = html; const field = app.querySelector('input, [contenteditable]'); if (field.tagName === 'INPUT') field.value = words; else field.textContent = words; field.dispatchEvent(new Event('input', { bubbles: true })); app.innerHTML = '' }
  type('<input>', 'Bright Ideas') // Make a team, step 1, then Next
  assert.equal(hands.typed(), true)
  hands.sending('organizations.nameTaken', ['Bright Ideas'])?.()
  assert.equal(hands.typed(), true)
  hands.sending('organizations.create', [{ name: 'Bright Ideas' }])()
  assert.equal(hands.typed(), false, 'the team was made')
  type('<input>', 'Bright Ideas')
  place = '/projects'
  assert.equal(hands.typed(), false, 'left for another page')
  type('<svg><foreignObject><div contenteditable="true"></div></foreignObject></svg>', 'words of a note')
  assert.equal(hands.typed(), false, 'a note keeps its own words: the slate says whether they are saved')
})

// --- the page itself: Meteor's own reload package, the real module and the notice --------------------------------------

let left = 0
let outstanding = false
let again = null
const install = () => {}
install.fetch = async () => { Package.reload.Reload._reload(); throw new Response('', { status: OTHER_RELEASE }) }
globalThis.Package = {
  modules: { meteorInstall: install },
  // as reload.js and packages/dynamic-import client.js: one reload at a time; a page that may not yet is asked again when it says so
  reload: { Reload: { _reload() { if (again) return; again = () => { if (window.sbMayReload(again)) left += 1 }; again() } } },
}
// The server's word that it is there (/readyz), the live connection, and a clock that can be set on.
let server = async () => ({ ok: true, status: 200 })
let connected = true
const asks = []
win.fetch = async (url) => { asks.push(url); return server() }
let ahead = 0
const clock = Date.now
Date.now = () => clock() + ahead
const answers = async () => { for (let i = 0; i < 20; i += 1) await new Promise(setImmediate) }
const leftAlone = () => { ahead += QUIET_MS }
globalThis.__paySheetTest = { settings: { public: {} }, userId: () => null, user: () => null, subscribe: () => ({ ready: () => true }), watch: () => () => {}, call: async () => null }
const { Meteor } = await import('meteor/meteor')
Object.assign(Meteor, { isClient: true, connection: { _anyMethodsAreOutstanding: () => outstanding }, status: () => ({ connected }) })
const page = await import('../web/app/imports/api/client/release-reload.js')
const { setOpenPage } = await import('../web/app/imports/api/client/offlineDevice.js')
const { ReleaseHold, holdRelease, useReleaseHold, useStageHold } = await import('../web/app/imports/api/client/release-hold.mjs')
const { registerVoice } = await import('../web/app/imports/ui/voice/voiceReload.js')
const { showsNotice } = await import('../web/app/imports/ui/components/ReleaseNotice.jsx').then((m) => ({ showsNotice: m.default }))
const fresh = () => { left = 0; again = null; outstanding = false; win.sessionStorage.clear(); setOpenPage(null) }

test('Meteor\'s own reload waits while anything would be lost', () => {
  fresh()
  assert.equal(page.waitingFor(), 'active', 'just opened')
  leftAlone()
  // (nothing else holds it: the server is asked, below)
  const idle = 'unanswered'
  assert.equal(page.waitingFor(), idle)
  const release = registerVoice({ pauseForReload: async () => {} })
  assert.equal(page.waitingFor(), 'voice')
  release()
  page.setReleaseScene({ presenters: 0, huddle: true })
  assert.equal(page.waitingFor(), 'call')
  page.setReleaseScene({ presenters: 1, huddle: false })
  assert.equal(page.waitingFor(), 'showing')
  page.setReleaseScene({ presenters: 0, huddle: false })
  outstanding = true
  assert.equal(page.waitingFor(), 'working')
  outstanding = false
  setOpenPage({ changed: () => true, save: async () => {} })
  assert.equal(page.waitingFor(), 'unsaved')
  setOpenPage({ changed: () => { throw new Error('mid-draw') } })
  assert.equal(page.waitingFor(), 'unsaved')
  setOpenPage(null)
  const holds = [holdRelease(), holdRelease()]
  holds[0](); holds[0]()
  assert.equal(page.waitingFor(), 'held', 'one let go twice is still one')
  holds[1]()
  const dialog = document.body.appendChild(document.createElement('div'))
  dialog.setAttribute('role', 'alertdialog')
  assert.equal(page.waitingFor(), 'dialog')
  dialog.setAttribute('aria-hidden', 'true')
  assert.equal(page.waitingFor(), idle, 'closed, and kept in the page')
  dialog.remove()
  assert.equal(page.waitingFor(), idle)
  connected = false
  assert.equal(page.waitingFor(), 'offline', 'the browser says there is a network, and the server cannot be reached')
  connected = true
})

test('Sign out asks in the browser\'s own words when its dialog\'s code never comes', async (t) => {
  const code = source('imports/api/client/signOut.js')
  const part = (from, to) => code.slice(code.indexOf(from), code.indexOf(to, code.indexOf(from)))
  const run = `${part('const SAVE_LIMIT_MS', 'const unsavedHere')}${part('const ASK =', 'export async function mayLeave')}`.replaceAll('import(', 'load(')
  const { ask, limit } = vm.runInNewContext(`${run};({ ask: askToLeave, limit: CODE_LIMIT_MS })`, { load: () => new Promise(() => {}), window: { confirm: () => true }, setTimeout: (...a) => setTimeout(...a), clearTimeout: (id) => clearTimeout(id), Promise })
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let answer = null
  ask().then((said) => { answer = said })
  await new Promise(setImmediate)
  assert.equal(answer, null)
  t.mock.timers.tick(limit)
  for (let i = 0; i < 5; i += 1) await new Promise(setImmediate)
  assert.equal(answer, true)
})

test('a part of the page another release has says so in its place, and the rest of the page stays', async () => {
  const { stoppedLine } = await import('../web/app/imports/ui/common/PartStopped.jsx')
  assert.equal(stoppedLine('Comments', new Response('', { status: OTHER_RELEASE })), 'Comments did not load: Slatebox was updated. Reload the page when you’re ready.')
  assert.match(stoppedLine('Comments', new Response('', { status: 503 })), /Check your connection/)
  // it comes after the page: nothing of it is in what a visitor loads first
  const main = source('client/main.jsx')
  assert.match(main, /const ReleaseNotice = lazyQuiet\(\(\) => import\('\.\.\/imports\/ui\/components\/ReleaseNotice'\)\)/)
  assert.doesNotMatch(source('imports/ui/components/ConnectionStatus.jsx'), /release-reload|ReleaseNotice/)
})

test('a talk that is followed or recorded here, a chat about a design, and an interview hold the page', () => {
  const uses = (path, line) => assert.ok(source(path).includes(line), path)
  uses('imports/ui/components/presentations/FollowPresentation.jsx', 'useStageHold()')
  uses('imports/ui/components/walkthroughs/WalkthroughRecorder.jsx', 'useStageHold()')
  uses('imports/ui/components/design/ThingBar.jsx', 'useReleaseHold(crop)')
  uses('imports/ui/components/design/useDesignTalk.jsx', 'useReleaseHold(working || state.choice)')
  uses('imports/ui/components/learn/ExerciseBar.jsx', "useReleaseHold(session && session.state !== 'closed' && (session.facilitator || session.joined))")
  uses('imports/ui/components/profile/Interview.jsx', 'useReleaseHold(turns.length || waiting || saving)')
})

test('words begun before this was here, and a note that is open for writing, hold the page', () => {
  const own = new JSDOM('<input id="say" value=""><svg><foreignObject><div id="note" contenteditable="true" tabindex="0">Plan</div></foreignObject></svg>')
  const { document } = own.window
  const say = document.getElementById('say')
  say.value = 'a plan for spring'
  say.focus()
  const hands = watchHands(document, { now: () => 0, place: () => '/new' })
  assert.equal(hands.typed(), true)
  say.value = ''
  assert.equal(hands.typed(), false)
  document.getElementById('note').focus()
  assert.equal(document.activeElement.id, 'note')
  assert.equal(hands.typed(), true, 'its words are the slate\'s only once it closes')
  document.activeElement.blur()
  assert.equal(hands.typed(), false)
})

test('a server that answers 502 or 503 is asked again, and is never taken for another release', async () => {
  fresh()
  const { askAgain } = await import('../web/app/imports/api/client/chunk-retry.mjs')
  const go = async (...answers) => {
    let asked = 0
    const result = await askAgain(async () => { asked += 1; const status = answers.shift(); if (status) throw { status }; return 'tree' }, { wait: async () => {} }).catch((error) => error.status) // eslint-disable-line no-throw-literal
    return [result, asked]
  }
  assert.deepEqual(await go(502), ['tree', 2])
  assert.deepEqual(await go(502, 503, 502), ['tree', 4])
  assert.deepEqual(await go(502, 502, 502, 502), [502, 4])
  assert.deepEqual(await go(OTHER_RELEASE), [OTHER_RELEASE, 1], 'the package has asked every server it may already')
  assert.deepEqual([left, page.releaseSnapshot().refused], [0, false])
})

test('code only another release has: the page waits with its notice, then reloads by itself', async (t) => {
  fresh()
  const React = appRequire('react')
  const { createRoot } = appRequire('react-dom/client')
  const { act } = React
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const { MemoryRouter } = await import('../web/app/imports/ui/router.js')
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  await act(async () => root.render(React.createElement(MemoryRouter, null, React.createElement(showsNotice))))
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] })
  let changed = true
  setOpenPage({ changed: () => changed, save: async () => {} })
  let settled = false
  const reload = install.fetch({ '/page.js': {} })
  reload.then(() => { settled = true }, (error) => { settled = error.status })
  for (let i = 0; i < 5; i += 1) await new Promise(setImmediate)
  assert.deepEqual([left, settled, page.releaseSnapshot().refused], [0, OTHER_RELEASE, true], 'its caller hears it, and the page stays')
  const notice = () => document.querySelector('[data-release-notice]')
  assert.ok(!notice(), 'not in the first moment')
  await act(async () => { t.mock.timers.tick(3000) })
  assert.ok(notice().textContent.startsWith(WORDS.line))
  assert.equal(left, 0)
  changed = false
  await act(async () => { t.mock.timers.tick(2000) })
  await answers()
  assert.equal(left, 1)

  // the button: asked for, so it goes even with words in a field, once what can be saved is saved
  fresh()
  const order = []
  setOpenPage({ changed: () => true, save: async () => { order.push('saved') } })
  Package.reload.Reload._reload()
  assert.equal(left, 0)
  await act(async () => { notice().querySelector('button').click() })
  for (let i = 0; i < 10; i += 1) await new Promise(setImmediate)
  order.push(left)
  assert.deepEqual(order, ['saved', 1])

  // a voice session that never hands itself over holds the button only so long
  t.mock.timers.tick(1000)
  fresh()
  const stuck = registerVoice({ pauseForReload: () => new Promise(() => {}) })
  Package.reload.Reload._reload()
  await act(async () => { notice().querySelector('button').click() })
  await act(async () => { t.mock.timers.tick(LEAVE_MS - 1) })
  assert.equal(left, 0)
  await act(async () => { t.mock.timers.tick(1) })
  for (let i = 0; i < 10; i += 1) await new Promise(setImmediate)
  assert.equal(left, 1)
  stuck()
  t.mock.timers.tick(LOOK_MS)
  await answers() // (and it is gone: nothing looks any more)

  // a screen that holds something: only while it does, and not after it has gone
  fresh()
  const Preview = ({ draft }) => { useReleaseHold(draft); return null }
  await act(async () => root.render(React.createElement(Preview, { draft: { nodes: [] } })))
  assert.equal(page.waitingFor(), 'held')
  ahead += FRESH_MS + 1
  await act(async () => root.render(React.createElement(Preview, { draft: null })))
  assert.equal(page.waitingFor(), 'unanswered')
  await act(async () => root.render(React.createElement(ReleaseHold, { on: 1 })))
  assert.equal(page.waitingFor(), 'held', 'the element does the same')
  const Followed = () => { useStageHold(); return null }
  await act(async () => root.render(React.createElement(Followed)))
  assert.equal(page.waitingFor(), 'showing', 'a talk followed here')
  await act(async () => root.render(React.createElement(Preview, { draft: 'x' })))
  t.mock.timers.reset()
  await act(async () => root.unmount())
  assert.equal(page.waitingFor(), 'unanswered')
})

// what a release does to an open page: Meteor asks, and the page looks again every LOOK_MS
const released = async (t) => { t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] }); fresh(); Package.reload.Reload._reload(); await answers() }
const looks = async (t, times = 1) => { for (let i = 0; i < times; i += 1) { t.mock.timers.tick(LOOK_MS); await answers() } }

test('the page goes only when the server has just answered', async (t) => {
  ahead += FRESH_MS + 1
  leftAlone()
  const ready = server
  t.after(() => { server = ready; connected = true })
  // Wi-Fi without internet: the browser says it has a network, the live connection has not noticed yet
  server = async () => { throw new TypeError('Failed to fetch') }
  await released(t)
  await looks(t, 3)
  assert.equal(left, 0)
  assert.equal(asks.at(-1), '/readyz')
  server = async () => ({ ok: false, status: 502 }) // it restarts, behind its proxy
  await looks(t, 3)
  assert.equal(left, 0)
  connected = false
  server = ready
  const before = asks.length
  await looks(t, 3)
  assert.deepEqual([left, asks.length], [0, before], 'no live connection: nothing is asked')
  connected = true
  await looks(t)
  assert.equal(left, 1)
})

test('a page in view that somebody has used stays, with its notice; out of view, or never touched, it goes after two minutes', async (t) => {
  let visibility = 'visible'
  Object.defineProperty(win.document, 'visibilityState', { configurable: true, get: () => visibility })
  t.after(() => { delete win.document.visibilityState })
  const turn = (to) => { visibility = to; win.document.dispatchEvent(new win.Event('visibilitychange')) }
  // nobody has touched it since it was opened: a reload gives back what is there
  leftAlone()
  await released(t)
  assert.equal(left, 1)
  // panned, then read with a still hand: the place on the slate would not come back
  win.document.body.dispatchEvent(new win.Event('wheel', { bubbles: true }))
  fresh(); Package.reload.Reload._reload(); await answers()
  assert.equal(page.waitingFor(), 'active')
  leftAlone()
  await looks(t, 3)
  assert.deepEqual([left, page.waitingFor(), page.releaseSnapshot().waiting], [0, 'reading', true])
  turn('hidden')
  await looks(t, 3)
  assert.equal(left, 0, 'a look at another tab')
  turn('visible'); leftAlone()
  await looks(t, 3)
  assert.equal(left, 0, 'and back')
  turn('hidden'); leftAlone()
  await looks(t)
  assert.equal(left, 1)
})

test('a page whose own code is still on its way has nothing to lose: it goes at once', async (t) => {
  const { holdSplash } = await import('../web/app/imports/api/client/boot-splash.mjs')
  win.document.body.dispatchEvent(new win.Event('pointerdown', { bubbles: true }))
  win.document.body.dispatchEvent(new win.Event('pointerup', { bubbles: true })) // (the press on My slates)
  assert.equal(page.waitingFor(), 'active')
  const drawn = holdSplash(win.document)
  t.after(() => { drawn(); win.close() }) // (the last test of the page: the window would keep the process open)
  const typed = holdRelease()
  assert.equal(page.waitingFor(), 'held', 'what a screen holds still does')
  typed()
  await released(t)
  assert.equal(left, 1)
})

test('one message at the top of the page: a waiting release and a slate that is not live are said in one line', () => {
  const says = (page) => releaseNotice({ waiting: true, refused: false, onStage: false, ...page })
  assert.equal(releaseNotice({ waiting: false, connection: { notLive: true } }), null)
  assert.deepEqual(says({}), { line: WORDS.line, place: 'top' })
  assert.deepEqual(says({ connection: { kind: 'none', after: 'none', notLive: true } }), { line: WORDS.notLiveToo, place: 'top' })
  // the connection's own words come first
  for (const connection of [{ kind: 'offline' }, { kind: 'reconnecting', notLive: true }, { kind: 'none', after: 'saving' }, { kind: 'none', after: 'failed' }]) assert.equal(says({ connection }), null)
  // over something being shown: only when the page needs code it cannot get, and out of the way
  assert.equal(says({ onStage: true }), null)
  assert.deepEqual(says({ onStage: true, refused: true, connection: { notLive: true } }), { line: WORDS.line, place: 'foot' })
  // the "not live" line leaves the place to it
  assert.match(source('imports/ui/components/ConnectionStatus.jsx'), /const release = useReleaseOnTop\(\)[\s\S]*if \(notLive && !release\)/)
  assert.match(source('imports/ui/components/ReleaseNotice.jsx'), /setReleaseOnTop\(top\)/)
  // and neither lies over the header's buttons
  for (const name of ['ReleaseNotice', 'ConnectionStatus']) assert.match(source(`imports/ui/components/${name}.jsx`), /top: \{ xs: 68, sm: 76 \}/, name)
})

test('what a first page can do without comes after it', () => {
  const eager = (path) => [...source(path).matchAll(/^import [^\n]*?'([^']+)'$/gm)].map((one) => one[1].replace(/^.*\//, ''))
  for (const [path, later] of [['client/main.jsx', ['ReleaseNotice']], ['imports/api/client/socketFallback.js', ['socket-fallback.mjs']],
    ['imports/api/client/startWait.js', ['largeSlate']], ['imports/ui/components/ConnectionStatus.jsx', ['release-hold.mjs']]]) {
    assert.deepEqual(eager(path).filter((name) => later.includes(name)), [], path)
  }
})
