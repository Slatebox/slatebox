// The page's connection watch (web/app/imports/api/client/connectionWatch.js), run against a stand-in
// Meteor connection, browser and clock: what a person sees through a server restart, a long outage, no
// network, a failed save and a tab in the background, and the one anonymous report each disconnect sends.
// Owner report 2026-12-02: "You are offline" on a good network, on every deploy.
import { strict as assert } from 'node:assert'
import test from 'node:test'
import { registerHooks } from 'node:module'

// Each page reads the stand-ins of its own test (the stub modules load once).
const stub = source => `data:text/javascript,${encodeURIComponent(source)}`
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'meteor/meteor') return { url: stub('export const Meteor = new Proxy({}, { get: (_, key) => globalThis.__meteor[key] })'), shortCircuit: true }
    if (specifier === 'meteor/tracker') return { url: stub('export const Tracker = new Proxy({}, { get: (_, key) => globalThis.__tracker[key] })'), shortCircuit: true }
    if (specifier === '../common/constants') return { url: stub("export default { methods: { connection: { report: 'connection.report' } } }"), shortCircuit: true }
    return next(specifier, context)
  },
  load(url, context, next) {
    if (url.includes('/imports/api/client/connectionWatch.js')) return { ...next(url, { ...context, format: 'module' }), format: 'module' }
    return next(url, context)
  },
})

let fresh = 0
async function page(t, { fetch = async () => ({ status: 502 }), starting = false } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_000_000 })
  const runs = []
  let status = starting ? { status: 'connecting', connected: false, retryCount: 0 } : { status: 'connected', connected: true, retryCount: 0 }
  const calls = []
  const reconnects = []
  const retry = {}
  globalThis.__tracker = {
    autorun(fn) { runs.push(fn); fn(); return { stop() {} } },
    nonreactive: fn => fn(),
  }
  globalThis.__meteor = {
    isClient: true,
    status: () => status,
    reconnect: (options) => reconnects.push({ at: Date.now(), ...options }),
    callAsync: async (name, payload) => { calls.push({ name, payload }); return null },
    connection: { _stream: { _retry: retry } },
  }
  const events = { window: {}, document: {} }
  const on = where => (name, fn) => { (events[where][name] ??= []).push(fn) }
  const browser = { onLine: true, visibility: 'visible' }
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { get onLine() { return browser.onLine } } })
  globalThis.document = { get visibilityState() { return browser.visibility }, addEventListener: on('document') }
  globalThis.window = { addEventListener: on('window'), fetch: (...args) => fetch(...args) }
  const watch = await import(`../web/app/imports/api/client/connectionWatch.js?page=${++fresh}`)
  watch.startConnectionWatch()
  const set = (next) => { status = { retryCount: 0, ...next }; runs.forEach(fn => fn()) }
  const settle = async () => { for (let i = 0; i < 5; i++) await new Promise(resolve => setImmediate(resolve)) }
  const fire = (where, name) => (events[where][name] ?? []).forEach(fn => fn())
  const seen = []
  watch.subscribeConnection(() => seen.push({ ...watch.connectionSnapshot() }))
  return {
    watch, calls, reconnects, retry, browser, seen, settle, fire,
    drop: () => set({ status: 'waiting', connected: false, retryCount: 1 }),
    back: () => set({ status: 'connected', connected: true }),
    tick: async (ms) => { t.mock.timers.tick(ms); await settle() },
    now: () => watch.connectionSnapshot(),
  }
}

test('a server restart on a good network (a deploy): nothing is shown, and one report says so', async (t) => {
  const p = await page(t)
  assert.equal(p.retry.minTimeout, 500, 'Meteor\'s retry timing is set (connection-notice.mjs RETRY)')
  assert.equal(p.retry.maxTimeout, 30000)
  assert.equal(p.retry._timeout(2) >= 900 && p.retry._timeout(2) <= 1100, true, 'then a try every second (retryDelay)')
  p.drop()
  await p.tick(4900)
  assert.equal(p.now().kind, 'none')
  p.back()
  await p.tick(10000)
  assert.deepEqual(p.seen.filter(s => s.kind !== 'none' || s.after !== 'none'), [], 'nothing was ever shown')
  assert.equal(p.calls.length, 1)
  assert.equal(p.calls[0].name, 'connection.report')
  assert.deepEqual(Object.keys(p.calls[0].payload).sort(), ['cause', 'downMs', 'notice', 'retries', 'unreachable'])
  assert.equal(p.calls[0].payload.cause, 'server')
  assert.equal(p.calls[0].payload.notice, 'none')
  assert.equal(p.calls[0].payload.downMs, 4900)
})

test('a server that takes longer: "Reconnecting…" after 5 s, never "offline"; edits that waited end in "All changes saved"', async (t) => {
  const p = await page(t)
  p.drop()
  let answer
  const save = p.watch.trackSave(new Promise((resolve) => { answer = resolve }), () => {})
  await p.tick(5000)
  assert.equal(p.now().kind, 'reconnecting')
  assert.equal(p.now().tryNow, false)
  await p.tick(10000)
  assert.equal(p.now().kind, 'reconnecting', 'the probe got an HTTP answer (502): the network is there')
  assert.equal(p.now().tryNow, true)
  p.back()
  await p.settle()
  assert.equal(p.now().kind, 'none')
  assert.equal(p.now().after, 'saving', 'the save that waited is not answered yet')
  answer(true)
  await save
  await p.tick(300)
  assert.equal(p.now().after, 'saved')
  await p.tick(3000)
  assert.equal(p.now().after, 'none', 'it clears itself')
  assert.ok(!p.seen.some(s => s.kind === 'offline' || s.kind === 'unreachable'), 'never offline')
  assert.equal(p.calls[0].payload.notice, 'reconnecting')
})

test('edits a starting live document held back: their save goes out just after the reconnect and still ends in "All changes saved"', async (t) => {
  // TEST 2026-12-02 (connection-notice.spec, 12 s cut on a slate just opened): the slate's changes wait for
  // its live document, so the note made while cut off was saved 0.6 s after the reconnect, and nothing said so.
  const p = await page(t)
  p.drop()
  await p.tick(6000)
  assert.equal(p.now().kind, 'reconnecting')
  p.back()
  await p.settle()
  assert.equal(p.now().after, 'none', 'no save is known yet')
  await p.tick(600)
  let answer
  const save = p.watch.trackSave(new Promise((resolve) => { answer = resolve }), () => {})
  assert.equal(p.now().after, 'saving')
  answer(true)
  await save
  await p.tick(300)
  assert.equal(p.now().after, 'saved')
  await p.tick(3000)
  assert.equal(p.now().after, 'none')
})

test('a live document that is slow to start: its held edits are still counted when they go out', async (t) => {
  // LATE_SAVE_MS alone would miss a save the live document holds past 3 s (a slow link): the window stays
  // open while it is still starting, then LATE_SAVE_MS more.
  const p = await page(t)
  let starting = true
  p.watch.setWaitingCheck(() => starting)
  p.drop()
  await p.tick(6000)
  p.back()
  await p.settle()
  await p.tick(4500)
  starting = false
  await p.tick(600)
  let answer
  const save = p.watch.trackSave(new Promise((resolve) => { answer = resolve }), () => {})
  assert.equal(p.now().after, 'saving', '5.1 s after the reconnect, 0.6 s after the live document started')
  answer(true)
  await save
  await p.tick(300)
  assert.equal(p.now().after, 'saved')
})

test('a live document that never starts does not keep the window open past COLLAB_WAIT_MS', async (t) => {
  const p = await page(t)
  p.watch.setWaitingCheck(() => true)
  p.drop()
  await p.tick(6000)
  p.back()
  await p.settle()
  await p.tick(12000)
  await p.watch.trackSave(Promise.resolve(true), () => {})
  await p.tick(300)
  assert.equal(p.now().after, 'none')
})

test('a save long after the reconnect, or after a disconnect nobody saw, is not announced', async (t) => {
  const p = await page(t)
  p.drop()
  await p.tick(6000)
  p.back()
  await p.settle()
  await p.tick(4000)
  await p.watch.trackSave(Promise.resolve(true), () => {})
  await p.tick(300)
  assert.equal(p.now().after, 'none', 'past LATE_SAVE_MS: an ordinary save')
  p.drop()
  await p.tick(2000)
  p.back()
  await p.settle()
  await p.watch.trackSave(Promise.resolve(true), () => {})
  await p.tick(300)
  assert.deepEqual(p.seen.filter(s => s.after !== 'none' && s.after !== undefined).map(s => s.after), [], 'a quiet restart stays quiet')
})

test('a notice with nothing waiting clears without a word', async (t) => {
  const p = await page(t)
  p.drop()
  await p.tick(6000)
  assert.equal(p.now().kind, 'reconnecting')
  p.back()
  await p.settle()
  assert.deepEqual(p.now(), { kind: 'none', tryNow: false, after: 'none', notLive: false })
})

test('no network (navigator.onLine false): "You are offline" after a moment; back online, it tries at once', async (t) => {
  const p = await page(t)
  p.browser.onLine = false
  p.fire('window', 'offline')
  p.drop()
  await p.tick(1000)
  assert.equal(p.now().kind, 'offline')
  p.browser.onLine = true
  p.fire('window', 'online')
  assert.ok(p.reconnects.length >= 1, 'online: Meteor.reconnect() at once')
  p.back()
  await p.settle()
  assert.equal(p.calls[0].payload.cause, 'offline')
  assert.equal(p.calls[0].payload.notice, 'offline')
})

test('nothing answers at all (network error): "Can\'t reach Slatebox", not "offline"', async (t) => {
  const p = await page(t, { fetch: async () => { throw new TypeError('Failed to fetch') } })
  p.drop()
  await p.tick(5000)
  await p.settle()
  assert.equal(p.now().kind, 'unreachable')
})

test('a save the server does not take after a disconnect says so; Retry saves again and then "All changes saved"', async (t) => {
  const p = await page(t)
  p.drop()
  let refuse
  let retried = 0
  const failing = p.watch.trackSave(new Promise((resolve, reject) => { refuse = reject }), () => { retried++; return p.watch.trackSave(Promise.resolve(true), () => {}) })
  failing.catch(() => {})
  await p.tick(6000)
  p.back()
  refuse(new Error('save-denied'))
  await p.settle()
  assert.equal(p.now().after, 'failed')
  p.watch.retryFailed()
  assert.equal(retried, 1)
  await p.tick(300)
  assert.equal(p.now().after, 'saved')
})

test('a tab back in view tries at once and starts its quiet time again (no notice flashes on return)', async (t) => {
  const p = await page(t)
  p.drop()
  p.browser.visibility = 'hidden'
  p.fire('document', 'visibilitychange')
  await p.tick(60000)
  p.browser.visibility = 'visible'
  p.fire('document', 'visibilitychange')
  assert.ok(p.reconnects.length >= 1, 'Meteor.reconnect() when it comes back into view')
  assert.equal(p.now().kind, 'none', 'quiet again from the moment it is seen')
  await p.tick(4000)
  assert.equal(p.now().kind, 'none')
  p.back()
  await p.settle()
  assert.equal(p.calls[0].payload.cause, 'hidden')
})

test('the page\'s first connection is quiet too, and sends no report', async (t) => {
  const p = await page(t, { starting: true })
  await p.tick(3000)
  assert.equal(p.now().kind, 'none')
  p.back()
  await p.tick(10000)
  assert.deepEqual(p.calls, [], 'a page starting up is not a disconnect')
  assert.deepEqual(p.seen.filter(s => s.kind !== 'none'), [])
})

test('the network goes while Meteor still holds its socket: "You are offline" within moments, not after the heartbeat', async (t) => {
  const p = await page(t)
  p.browser.onLine = false
  p.fire('window', 'offline')
  await p.tick(900)
  assert.equal(p.now().kind, 'none', 'a network switch is quicker than a second: nothing yet')
  assert.equal(p.reconnects.length, 0)
  await p.tick(100)
  assert.deepEqual(p.reconnects.map(r => r._force), [true], 'the dead socket is dropped at once (Meteor would wait ~30 s)')
  p.drop() // what Meteor.reconnect({ _force: true }) does to its status
  await p.settle()
  assert.equal(p.now().kind, 'offline', 'said at once: the browser said so a second ago')
})

test('a network that comes back within a second never shows "offline" and keeps the socket', async (t) => {
  const p = await page(t)
  p.browser.onLine = false
  p.fire('window', 'offline')
  await p.tick(500)
  p.browser.onLine = true
  p.fire('window', 'online')
  await p.tick(5000)
  assert.equal(p.reconnects.length, 0)
  assert.deepEqual(p.seen.filter(s => s.kind !== 'none'), [])
})

test('"Reconnecting…" in view does not blink out when the window gets focus (no flapping)', async (t) => {
  const p = await page(t)
  p.drop()
  await p.tick(6000)
  assert.equal(p.now().kind, 'reconnecting')
  p.fire('window', 'focus')
  assert.ok(p.reconnects.length >= 1, 'focus tries at once')
  assert.equal(p.now().kind, 'reconnecting', 'still shown')
  p.browser.visibility = 'hidden'
  p.fire('document', 'visibilitychange')
  p.browser.visibility = 'visible'
  p.fire('document', 'visibilitychange')
  assert.equal(p.now().kind, 'reconnecting', 'a quick tab switch does not hide and re-show it')
  const kinds = p.seen.map(s => s.kind).filter((k, i, all) => i === 0 || k !== all[i - 1])
  assert.deepEqual(kinds, ['reconnecting'])
})

test('a save whose slate closed before it was read is not called saved, and has no Retry', async (t) => {
  const p = await page(t)
  p.drop()
  await p.tick(6000)
  let end
  const save = p.watch.trackSave(new Promise((resolve, reject) => { end = () => reject(Object.assign(new Error('closed'), { error: 'slate-closed' })) }), () => {}).catch((error) => error.error)
  p.back()
  await p.settle()
  assert.equal(p.now().after, 'saving')
  const from = p.seen.length
  end()
  assert.equal(await save, 'slate-closed')
  await p.tick(5000)
  assert.equal(p.now().after, 'none')
  assert.deepEqual(p.seen.slice(from).filter((s) => s.after !== 'none'), [])
  assert.equal(p.watch.savesWaiting(), false)
})

test('the server is there and the slate\'s live connection is not: said after 10 s, until it is back', async (t) => {
  const p = await page(t)
  let live = null
  const stop = p.watch.setLiveCheck(() => { if (live === 'throws') throw new Error('mid-draw'); return live })
  await p.tick(2000); await p.tick(30000)
  assert.equal(p.now().notLive, false, 'no slate open yet')
  live = false
  for (let i = 0; i < 5; i++) await p.tick(2000)
  assert.equal(p.now().notLive, false, 'a live connection that is starting, or whose relay restarts')
  await p.tick(2000)
  assert.equal(p.now().notLive, true)
  live = true
  await p.tick(2000)
  assert.equal(p.now().notLive, false)
  // the page itself is disconnected: that has its own line, and the wait starts again after it
  live = false
  for (let i = 0; i < 6; i++) await p.tick(2000)
  assert.equal(p.now().notLive, true)
  p.drop(); await p.tick(2000)
  assert.equal(p.now().notLive, false)
  p.back(); await p.tick(2000)
  assert.equal(p.now().notLive, false)
  for (let i = 0; i < 5; i++) await p.tick(2000)
  assert.equal(p.now().notLive, true)
  stop()
  assert.equal(p.now().notLive, false, 'the slate was closed')
  await p.tick(20000)
  assert.equal(p.now().notLive, false)
})
