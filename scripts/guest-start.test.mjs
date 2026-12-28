// A new guest's start never waits forever (guest tcxptJirv5PC3hWYB, TEST 2026-12-18 08:13Z: the account and its token were
// made, and the page then waited without an error). The real GetStarted.jsx, createAnonymousUser.js and startWait.js run
// here on a stand-in connection that can lose any one answer, as a server session stuck behind one method does: nothing
// on it is answered again until the page connects afresh, and then every unanswered method is sent again, as Meteor
// sends them. The guests are made by the server's own guest-start.mjs, so a second account would be seen.
// Run: node --import ./scripts/one-engine.mjs --test scripts/guest-start.test.mjs
import './pay-sheet-render-hooks.mjs'
import test, { mock } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire, registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'
import { none } from './dom-assert.mjs'
import { boundedWait, mayAskAgain, methodWait, ASLEEP_MS, CODE_MS, SLOW_LINE, STEP_MS } from '../web/app/imports/api/common/start-wait.mjs'
import { guestIdOf, guestStart, KEEP_MS, START_KEY } from '../web/app/server/common/guest-start.mjs'

const read = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')

// ---------- the page's modules, on a stand-in Meteor ----------

const STUB = 'guest-start-stub:'
const STUBS = {
  'meteor/meteor': 'export const Meteor = new Proxy({}, { get: (_, key) => globalThis.__guestStart.Meteor[key] })',
  'meteor/random': 'export const Random = { secret: () => globalThis.__guestStart.secret() }',
  'meteor/tracker': 'export const Tracker = { autorun: (fn) => globalThis.__guestStart.autorun(fn) }',
  '../router': 'export const useNavigate = () => globalThis.__guestStart.navigate; export const useSearchParams = () => [new URLSearchParams("empty=1")]',
  '../jotai/atoms': 'import { atom } from "jotai"; export const initialPrompt = atom(""); export const createSlateWithAIContent = atom(null)',
}
registerHooks({
  resolve(specifier, context, next) {
    // the page's router and atoms are stand-ins; its components' own are the app's
    const own = specifier.startsWith('../') && !String(context.parentURL || '').endsWith('/pages/GetStarted.jsx')
    if (Object.hasOwn(STUBS, specifier) && !own) return { url: STUB + encodeURIComponent(specifier), shortCircuit: true }
    if (specifier === '/imports/api/common/constants') return next(new URL('../web/app/imports/api/common/constants.js', import.meta.url).href, context)
    return next(specifier, { ...context, parentURL: context.parentURL?.startsWith(STUB) ? new URL('../web/app/package.json', import.meta.url).href : context.parentURL })
  },
  load(url, context, next) {
    if (url.startsWith(STUB)) return { format: 'module', source: STUBS[decodeURIComponent(url.slice(STUB.length))], shortCircuit: true }
    return next(url, context)
  },
})
const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/new?empty=1', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'getComputedStyle', 'MouseEvent', 'sessionStorage', 'localStorage']) {
  Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true, writable: true })
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const accounts = new Map()
let sharesAsked = 0
const NAMES = { create: 'users.createAnonymous', login: 'login', share: 'slates.generateShareId' }

/**
 * A page: `lose` names the method whose answer is lost on a connection (one per connection, in order); from there on
 * nothing on that connection is answered. `resuming`: a saved login is under way, its answer lost too.
 */
function open({ lose = [], resuming = false, latency = 100 } = {}) {
  let connection = 0
  let stuck = false
  let connected = true
  let user = null
  let loggingIn = resuming
  let order = 0
  const runs = new Set()
  const waiting = []
  const sent = []
  const reports = []
  const changed = () => [...runs].forEach(run => run.go())
  // the server's side: what each method does, and what it answers
  const start = guestStart({
    find: async id => accounts.get(id),
    make: async (id) => { accounts.set(id, { _id: id, isAnonymous: true, createdAt: new Date(), emails: [{ address: `guest-${id}@x.invalid` }] }); return { userId: id, email: 'x' } },
    freshId: () => 'fresh' + accounts.size,
  })
  const server = {
    'users.createAnonymous': async ({ startKey }) => { const made = await start(startKey); return { token: 'token:' + made.userId } },
    login: async ({ resume }) => resume.slice(6),
    'slates.generateShareId': async () => 'share' + (sharesAsked += 1),
    'nativeCanvas.ask': () => new Promise(() => {}),
    'connection.report': async (line) => { reports.push(line.start); return null },
  }
  const losing = () => lose[connection]
  async function deliver(call) {
    call.sentMessage = true
    const on = connection
    sent.push(call._message.method)
    const answer = await server[call._message.method](...call.args)
    if (losing() === call._message.method && on === connection) stuck = true
    if (stuck || on !== connection) return
    setTimeout(() => {
      if (on !== connection || call._methodResult) return
      call._methodResult = [answer]
      waiting.splice(waiting.indexOf(call), 1)
      call.done(answer)
    }, latency)
  }
  const call = (name, args, done, fail) => {
    const entry = { _message: { method: name }, args, done, fail, at: order += 1, sentMessage: false }
    waiting.push(entry)
    // the method reaches the server even when nothing comes back (the guest's account and token were made)
    if (connected && !stuck) deliver(entry)
  }
  const Meteor = {
    isClient: true,
    startup: fn => fn(),
    settings: {},
    Error: class extends Error { constructor(error, reason) { super(`${reason} [${error}]`); this.error = error; this.reason = reason } },
    status: () => ({ connected, status: connected ? 'connected' : 'waiting' }),
    userId: () => user,
    loggingIn: () => loggingIn,
    callAsync: (name, ...args) => new Promise((resolve, reject) => { call(name, args, resolve, reject) }),
    loginWithToken: (token, cb) => {
      loggingIn = true
      changed()
      call('login', [{ resume: token }], (id) => { user = id; loggingIn = false; changed(); cb() }, cb)
    },
    disconnect: () => { connected = false },
    reconnect: () => {
      connection += 1; connected = true; stuck = false
      const again = [...waiting]
      again.forEach(deliver)
      if (resuming && loggingIn && !user) setTimeout(() => { loggingIn = false; changed() }, latency)
    },
    get connection() { return { _outstandingMethodBlocks: [{ methods: waiting }] } },
  }
  let secrets = 0
  const went = []
  globalThis.__guestStart = {
    Meteor,
    secret: () => `${'s'.repeat(40)}${Date.now()}${secrets += 1}`,
    autorun(fn) {
      const run = { stopped: false, go: () => { if (!run.stopped) fn(run) }, stop() { run.stopped = true; runs.delete(run) } }
      runs.add(run)
      run.go()
      return run
    },
    navigate: (to) => went.push(to),
  }
  return { went, sent, reports, waiting, Meteor, get user() { return user }, get connections() { return connection + 1 } }
}

const React = (await import('app:react')).default
const { act } = React
const { createRoot } = await import('app:react-dom/client')
open()
const { default: GetStarted } = await import('../web/app/imports/ui/pages/GetStarted.jsx')
const { default: RouteLoading } = await import('../web/app/imports/ui/components/RouteLoading.jsx')
const { dropSplash } = await import('../web/app/imports/api/client/boot-splash.mjs')

const settle = async () => { for (let i = 0; i < 30; i++) await new Promise(resolve => { setImmediate(resolve) }) }
const tick = (ms) => act(async () => { await settle(); mock.timers.tick(ms); await settle() })
/** Let `ms` of the page's time go by, in steps a method's answer can fall between. */
const pass = async (ms) => { for (let left = ms; left > 0; left -= 100) await tick(Math.min(100, left)) }

async function start(t, options, view = GetStarted) {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_700_000_000_000 })
  accounts.clear()
  sharesAsked = 0
  if (!options?.kept) sessionStorage.clear()
  const page = open(options)
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  await act(async () => { root.render(React.createElement(view)); await settle() })
  const end = async () => { await act(async () => root.unmount()); host.remove() }
  t.after(async () => { await end(); mock.timers.reset() })
  return Object.assign(page, { host, text: () => host.textContent, end })
}

// ---------- the start, one lost answer at a time ----------

test('a start that works: the slate opens as soon as the answers are in, with no reconnect, no message and nothing told', async (t) => {
  const page = await start(t)
  assert.match(page.text(), /Opening your slate…/)
  await pass(300) // three answers of 100 ms each
  assert.deepEqual(page.went, ['/canvas/share1'])
  assert.deepEqual(page.sent, [NAMES.create, NAMES.login, NAMES.share])
  await pass(3 * STEP_MS)
  assert.equal(page.connections, 1)
  assert.deepEqual(page.reports, [])
  assert.equal(accounts.size, 1)
  assert.doesNotMatch(page.text(), /Try again/)
})

test('a slow start that works (4 s an answer, 12 s in all) is not cut off', async (t) => {
  const page = await start(t, { latency: 4000 })
  await pass(12000)
  assert.deepEqual(page.went, ['/canvas/share1'])
  assert.equal(page.connections, 1)
  assert.deepEqual(page.reports, [])
})

for (const step of ['create', 'login', 'share']) {
  test(`the answer to "${step}" is lost: one fresh connection after ${STEP_MS / 1000} s, the same guest, one account, the slate opens`, async (t) => {
    const page = await start(t, { lose: [NAMES[step]] })
    await pass(STEP_MS)
    assert.deepEqual(page.went, [], 'still waiting at the limit')
    assert.equal(accounts.size, 1, 'the guest was made')
    await pass(1500)
    assert.equal(page.connections, 2)
    assert.equal(page.went.length, 1)
    assert.match(page.went[0], /^\/canvas\/share\d$/)
    assert.equal(accounts.size, 1, 'no second account')
    assert.equal(page.user, [...accounts.keys()][0], 'signed in as that guest')
    assert.doesNotMatch(page.text(), /Try again/)
    assert.deepEqual(page.reports.map(({ waitedMs, ...line }) => line), [{ step, how: 'recovered', connected: true, state: 'sent', behind: [] }])
    assert.ok(page.reports[0].waitedMs >= STEP_MS && page.reports[0].waitedMs < STEP_MS + 1000)
    assert.equal(sessionStorage.getItem('sb.guestStart'), null, 'the start key is forgotten once signed in')
    assert.equal(sessionStorage.getItem('sb.startStall'), null)
  })

  test(`"${step}" is lost again on the fresh connection: Try again, in plain words, and a late answer still opens the slate`, async (t) => {
    const page = await start(t, { lose: [NAMES[step], NAMES[step]] })
    await pass(2 * STEP_MS + 1000)
    assert.ok(page.text().includes(SLOW_LINE), page.text())
    assert.match(page.text(), /Try again/)
    assert.deepEqual(page.went, [])
    assert.equal(page.connections, 2, 'once by itself, never in a loop')
    const kept = JSON.parse(sessionStorage.getItem('sb.startStall'))
    assert.equal(kept.step, step)
    assert.equal(kept.how, 'stalled')
    // Meteor's own heartbeat finds the dead connection and connects again
    page.Meteor.reconnect()
    await pass(1500)
    assert.equal(page.went.length, 1)
    assert.equal(accounts.size, 1, 'no second account')
    assert.equal(page.reports.length, 1, 'the line kept in the tab went with the new connection')
  })
}

test('a saved login that is never answered: a fresh connection, then the start goes on', async (t) => {
  const page = await start(t, { resuming: true })
  await pass(STEP_MS)
  assert.deepEqual(page.sent, [], 'no guest is made over a sign-in under way')
  await pass(1500)
  assert.equal(page.went.length, 1)
  assert.equal(page.connections, 2)
  assert.equal(page.reports[0].step, 'resume')
})

test('something else the page asked for that is not safe to ask twice: never connected afresh for it, Try again instead', async (t) => {
  const page = await start(t, { lose: [NAMES.share] })
  page.Meteor.callAsync('nativeCanvas.ask', 'a drawing').catch(() => {})
  await pass(2 * STEP_MS + 1000)
  assert.equal(page.connections, 1)
  assert.equal(page.sent.filter(name => name === 'nativeCanvas.ask').length, 1, 'asked once')
  assert.match(page.text(), /Try again/)
})

test('Try again with a connection starts the page over, and the same guest comes back; with none it connects again', async (t) => {
  const page = await start(t, { lose: [NAMES.create, NAMES.create] })
  await pass(2 * STEP_MS + 500)
  const guest = [...accounts.keys()][0]
  const key = sessionStorage.getItem('sb.guestStart')
  assert.match(key, START_KEY)
  await page.end()
  assert.equal(guestIdOf(key), guest, 'the reloaded tab names the same start')
  const again = open()
  const host = document.createElement('div')
  const root = createRoot(host)
  await act(async () => { root.render(React.createElement(GetStarted)); await settle() })
  await pass(300)
  assert.equal(again.user, guest)
  assert.equal(accounts.size, 1)
  await act(async () => root.unmount())
  const view = read('imports/ui/components/StartStalled.jsx')
  assert.match(view, /if \(Meteor\.status\(\)\.connected\) \{ keepShellWords\(\); window\.location\.reload\(\); return \}\n\s+Meteor\.reconnect\(\)/)
})

test('a page\'s code that does not arrive: nothing shown while it may still come, then Try again', async (t) => {
  const page = await start(t, {}, RouteLoading)
  await pass(CODE_MS - 100)
  assert.equal(page.host.innerHTML, '', 'the boot splash stays, as before')
  await pass(200)
  assert.match(page.text(), /Try again/)
  assert.equal(page.connections, 1, 'a download is never cut off')
  assert.equal(page.reports[0].step, 'code')
})

test('leaving the page ends the wait without a word', async (t) => {
  const page = await start(t, {}, RouteLoading)
  await page.end()
  await pass(2 * CODE_MS)
  assert.deepEqual(page.reports, [])
})

// ---------- the boot splash while a page's code loads ----------

/** The app as client/main.html and main.jsx have it: the splash after #react-target, a header, and under it a page whose code loads. */
async function page(t) {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_700_000_000_000 })
  open()
  const html = read('client/main.html')
  document.head.innerHTML = `<style>${/<style>([\s\S]*?)<\/style>/.exec(html)[1]}</style>`
  document.body.innerHTML = '<div id="react-target"></div><div id="sb-boot" role="status"><p>Opening Slatebox…</p></div>'
  const codes = {}
  const lazy = (name) => React.lazy(() => new Promise((resolve) => { codes[name] = (view) => resolve({ default: view }) }))
  const h = React.createElement
  const waiting = (child) => h(React.Suspense, { fallback: h(RouteLoading) }, child)
  const Page = lazy('page')
  const App = () => { React.useEffect(() => dropSplash(), []); return h(React.Fragment, null, h('header', null, 'Slatebox'), waiting(h(Page))) }
  const root = createRoot(document.getElementById('react-target'))
  await act(async () => { root.render(h(App)); await settle() })
  t.after(async () => { await act(async () => root.unmount()); document.head.innerHTML = ''; document.body.innerHTML = ''; mock.timers.reset() })
  const splash = () => { const boot = document.getElementById('sb-boot'); return Boolean(boot && getComputedStyle(boot).display !== 'none') }
  return { h, codes, lazy, waiting, splash, arrive: (name, view) => act(async () => { codes[name](view); await settle() }), text: () => document.getElementById('react-target').textContent }
}

test('the splash stays behind the header until the page\'s code has come and the page is drawn: never an empty page between', async (t) => {
  const { h, lazy, waiting, splash, arrive, text } = await page(t)
  assert.equal(text(), 'Slatebox', 'the header is drawn, the page is not')
  assert.ok(splash(), 'the splash is still on screen under it')
  await pass(1000)
  assert.ok(splash())
  // the page's code has come, and a part of it asks for code of its own the same way: held on
  const Part = lazy('part')
  await arrive('page', () => waiting(h(Part)))
  assert.equal(text(), 'Slatebox')
  assert.ok(splash(), 'the next wait holds it on')
  // what each change of the page leaves on screen, seen before the browser could paint it
  const seen = []
  const watch = new window.MutationObserver(() => seen.push(splash() || text() !== 'Slatebox'))
  watch.observe(document.body, { childList: true, subtree: true, attributes: true })
  await arrive('part', () => h('main', null, 'The page'))
  watch.disconnect()
  assert.equal(text(), 'SlateboxThe page')
  assert.ok(seen.length && seen.every(Boolean), 'the splash or the page, at every change')
  none(document.getElementById('sb-boot'), 'and it is gone for good')
})

test('a page\'s code that does not arrive: the splash makes way for Try again', async (t) => {
  const { splash, text } = await page(t)
  await pass(CODE_MS - 100)
  assert.ok(splash())
  await pass(200)
  assert.match(text(), /Try again/)
  none(document.getElementById('sb-boot'))
})

// ---------- the wait itself ----------

const clock = () => {
  let at = 0
  let timers = []
  return {
    now: () => at,
    setTimer: (fn, ms) => { const timer = { fn, due: at + ms }; timers.push(timer); return timer },
    clearTimer: (timer) => { timers = timers.filter(each => each !== timer) },
    async go(ms, { asleep = false } = {}) {
      at += ms
      for (const timer of timers.filter(each => each.due <= at)) { timers = timers.filter(each => each !== timer); if (!asleep) timer.due = at; timer.fn() }
      await settle()
    },
    get armed() { return timers.length },
  }
}

test('a wait that is answered, or refused, passes it on at once and leaves no timer', async () => {
  const time = clock()
  assert.equal(await boundedWait(async () => 'yes', { ...time }), 'yes')
  await assert.rejects(boundedWait(async () => { throw new Error('no') }, { ...time }), /no/)
  await assert.rejects(boundedWait(() => { throw new Error('at once') }, { ...time }), /at once/)
  assert.equal(time.armed, 0)
})

test('without onStalled the wait ends at the second limit with the plain line, for the pages that show their own retry', async () => {
  const time = clock()
  let recovered = 0
  const wait = boundedWait(() => new Promise(() => {}), { ...time, recover: () => { recovered += 1 } })
  const ended = assert.rejects(wait, error => error.message === SLOW_LINE)
  await time.go(STEP_MS)
  assert.equal(recovered, 1)
  await time.go(STEP_MS)
  await ended
  assert.equal(recovered, 1)
})

test('a page that was asleep gets its whole limit again: nothing could have arrived meanwhile', async () => {
  const time = clock()
  let recovered = 0
  boundedWait(() => new Promise(() => {}), { ...time, recover: () => { recovered += 1 }, onStalled: () => {} })
  await time.go(STEP_MS + ASLEEP_MS + 1)
  assert.equal(recovered, 0)
  await time.go(STEP_MS)
  assert.equal(recovered, 1)
})

test('what the queue says of a method: sent, queued behind others, answered, or not there', () => {
  const waiting = (method, more) => ({ _message: { method, params: ['secret'] }, ...more })
  const blocks = [{ methods: [waiting('slates.open', { sentMessage: true })] }, { wait: true, methods: [waiting('login')] }]
  assert.deepEqual(methodWait(blocks, 'login'), { state: 'queued', behind: ['slates.open'] })
  assert.deepEqual(methodWait(blocks, 'slates.open'), { state: 'sent', behind: [] })
  assert.deepEqual(methodWait([{ methods: [waiting('login', { sentMessage: true, _methodResult: [null] })] }], 'login'), { state: 'answered', behind: [] })
  assert.deepEqual(methodWait(undefined, 'login'), { state: 'none', behind: [] })
  assert.doesNotMatch(JSON.stringify(methodWait(blocks, 'login')), /secret/)
})

test('what a fresh connection may ask again: only what is named, or was never sent, or is answered', () => {
  const block = (method, more) => [{ methods: [{ _message: { method }, sentMessage: true, ...more }] }]
  assert.equal(mayAskAgain(undefined), true)
  assert.equal(mayAskAgain([...block('login'), ...block('slates.open'), ...block('users.createAnonymous')]), true)
  for (const unsafe of ['slates.copy', 'start.tiles.build', 'users.delete', 'something.new']) assert.equal(mayAskAgain([...block('login'), ...block(unsafe)]), false, unsafe)
  assert.equal(mayAskAgain(block('slates.copy', { sentMessage: false })), true)
  assert.equal(mayAskAgain(block('slates.copy', { _methodResult: [null] })), true)
  assert.equal(mayAskAgain(block('slates.open', { noRetry: true })), false, 'Meteor would fail it on a new connection')
})

test('words typed into the served question survive Try again, in this tab only', async () => {
  const { forgetShellWords, keepOnReload, keepShellWords, keptShellWords } = await import('../web/app/imports/api/client/startWait.js')
  document.body.innerHTML = '<div id="sb-new"><input name="say" value="plan our launch"></div>'
  keepShellWords()
  document.body.innerHTML = ''
  assert.equal(keptShellWords(), 'plan our launch', 'after the reload')
  forgetShellWords()
  assert.equal(keptShellWords(), '')
  // the page loading itself again, once the app has drawn its own box (packages/dynamic-import client.js)
  let now = 'plan our'
  const stop = keepOnReload(() => now)
  now = 'plan our launch'
  window.dispatchEvent(new window.Event('sb:reload'))
  assert.equal(keptShellWords(), 'plan our launch')
  forgetShellWords(); stop()
  window.dispatchEvent(new window.Event('sb:reload'))
  assert.equal(keptShellWords(), '')
  const page = read('imports/ui/pages/FirstSlate.jsx')
  assert.match(page, /useEffect\(\(\) => keepOnReload\(\(\) => text\), \[text\]\)/)
  assert.match(page, /<DoorPage [^>]*text=\{text\} setText=\{setText\}/, 'the door of the design studio is given the same words')
  assert.match(page, /\?\.value \|\| keptShellWords\(\) \|\| leftDoor\(\)\?\.text/)
  assert.match(page, /useEffect\(forgetShellWords, \[\]\)/)
})

// ---------- the server: one start, one guest ----------

test('the same start key answers the same guest, also when asked twice at once; another key, another guest', async () => {
  const rows = new Map()
  let now = 1000
  const make = async (id) => {
    await settle()
    if (rows.has(id)) throw new Error('E11000 duplicate key')
    rows.set(id, { _id: id, isAnonymous: true, createdAt: new Date(now), emails: [{ address: id }] })
    return { userId: id, email: id }
  }
  const guest = guestStart({ find: async id => rows.get(id), make, freshId: () => 'fresh' + rows.size, now: () => now })
  const key = 'k'.repeat(43)
  const [a, b] = await Promise.all([guest(key), guest(key)])
  assert.deepEqual(a, b)
  assert.deepEqual(await guest(key), a)
  assert.equal(rows.size, 1)
  assert.match(a.userId, /^[23456789A-HJ-NP-TW-Za-km-z]{17}$/)
  assert.notEqual((await guest('m'.repeat(43))).userId, a.userId)
  assert.notEqual((await guest(null)).userId, a.userId)

  // only a guest, only moments ago, never one in a team or handed over to an account
  for (const change of [{ isAnonymous: false }, { orgId: 'o1' }, { handedOverTo: 'm1' }, { createdAt: new Date(now - KEEP_MS) }]) {
    const before = { ...rows.get(a.userId) }
    rows.set(a.userId, { ...before, ...change })
    const other = await guest(key)
    assert.match(other.userId, /^fresh/, JSON.stringify(change))
    rows.set(a.userId, before)
  }
  // a real failure is not taken for a guest
  now += 1
  const broken = guestStart({ find: async () => null, make: async () => { throw new Error('database away') }, freshId: () => 'x' })
  await assert.rejects(broken(key), /database away/)
})

test('wired: the key is checked and never kept, and every wait on the way to the slate has its limit', () => {
  const users = read('server/methods/users.js')
  assert.match(users, /startKey: Match\.Maybe\(Match\.Where\(isStartKey\)\)/)
  const made = read('server/common/accounts.js')
  assert.match(made, /if \(fields\.isAnonymous === true && typeof fields\.userId === 'string'\) muser\._id = fields\.userId/)
  for (const short of ['', 'k'.repeat(31), 'k'.repeat(129), 'k'.repeat(40) + '$']) assert.doesNotMatch(short, START_KEY)

  const canvas = read('imports/ui/pages/Canvas.jsx')
  assert.match(canvas, /await startWait\('open', \(\) => Meteor\.callAsync\(CONSTANTS\.methods\.slates\.open/)
  assert.match(canvas, /await startWait\('draw', \(\) => loadSlate\(/)
  assert.match(canvas, /startWait\('account', \(\) => account, /)
  assert.match(canvas, /!wasMadeHere\(id\) && \{ limitMs: DATA_MS, recover: null \}/, 'a slate that may be large is never asked again by itself')
  assert.match(canvas, /\{!boardDrawn && !asEmbed && openStalled && <StartStalled fill=\{false\} \{\.\.\.\(openStalled !== true && \{ line: openStalled \}\)\} \/>\}/)
  assert.match(canvas, /const refused = error\?\.error !== 500 && error\?\.reason\n\s+if \(active\) setOpenStalled\(refused \|\| 'Could not open this slate\. Try again\.'\)/, 'a refusal says why, not that it took too long')
  assert.match(made, /fields: \{ isAnonymous: 1, orgId: 1, createdAt: 1, emails: 1, handedOverTo: 1 \}/)
  const first = read('imports/ui/pages/FirstSlate.jsx')
  assert.match(first, /await startWait\('talk', \(\) => Meteor\.callAsync\(CONSTANTS\.methods\.firstSlate\.open, /)
  assert.match(first, /await startWait\('first', \(\) => Meteor\.callAsync\(CONSTANTS\.methods\.firstSlate\.create, /)
  const main = read('client/main.jsx')
  assert.match(main, /useStartWait\(Boolean\(account\.loading\) && !alias && !decided\.current, 'account'\)/)
  assert.match(main, /<Suspense fallback=\{<RouteLoading \/>\}>\s*<Routes>/)
  assert.match(read('imports/ui/SBRoutes.jsx'), /<Suspense fallback=\{<RouteLoading \/>\}>\s*<Routes>/)
})
