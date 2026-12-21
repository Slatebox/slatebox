// What a page keeps on this device, and when (offlineCanvas.js keepWhileOffline, offlineDevice.js), with the app's own
// retry times (connection-notice.mjs): within a couple of seconds of a dropped connection, also while the page tries to
// connect again every second; when the server stops answering on a connection that still looks open; and nothing extra
// while it answers. A browser that closed its database is asked again. (Browser case: offline-edits.spec.mjs.)
import test, { after, mock } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'

const API = new URL('../web/app/imports/api/', import.meta.url)
const stubs = {
  'meteor/meteor': 'export const Meteor = globalThis.__app.meteor',
  'meteor/random': 'export const Random = { id: () => Math.random().toString(36).slice(2) }',
  'meteor/tracker': 'export const Tracker = globalThis.__app.tracker',
  './connectionWatch': 'let waiting = 0; export const savesWaiting = () => waiting > 0; export const trackSave = (promise) => { waiting += 1; const done = () => { waiting -= 1 }; promise.then(done, done); return promise }',
  './letInAgain': 'export const letInAgain = async () => false',
  './offlineDevice': 'export const { deviceSlates, deviceUserId, forgetOwnName, getOpenPage, hasIndexedDB, setOpenPage, signingOut } = globalThis.__app.device',
}
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.startsWith(API.href)) {
      if (stubs[specifier]) return { url: `data:text/javascript,${encodeURIComponent(stubs[specifier])}`, shortCircuit: true }
      if (specifier.startsWith('.') && !/\.\w+$/.test(specifier)) {
        const url = new URL(`${specifier}.js`, context.parentURL)
        if (existsSync(fileURLToPath(url))) return { url: url.href, format: 'module', shortCircuit: true }
      }
    }
    return next(specifier, context)
  },
})
after(() => hooks.deregister())

mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: 1.8e12 })
const { memoryBackend, offlineSlates } = await import('../web/app/imports/api/common/offline-slates.mjs')
const { retryDelay } = await import('../web/app/imports/api/common/connection-notice.mjs')
const backend = memoryBackend()
let writes = 0
const { changePending } = backend
backend.changePending = (key, change) => changePending(key, (all) => { const done = change(all); if (done?.put) writes += 1; return done })
const deviceSlates = offlineSlates({ backend })

const watching = new Set()
let status = { connected: true, status: 'connected', retryCount: 0 }
let answer = () => new Promise(() => {})
const heard = {}
const target = { addEventListener: (type, fn) => { (heard[type] ??= new Set()).add(fn) }, removeEventListener: (type, fn) => heard[type]?.delete(fn) }
globalThis.window = target
globalThis.document = { ...target }
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true })
globalThis.__app = {
  meteor: { status: () => status, userId: () => 'ana', user: () => null, loggingIn: () => false, callAsync: () => answer() },
  tracker: { autorun(fn) { const run = () => fn(); watching.add(run); run(); return { stop: () => watching.delete(run) } }, nonreactive: (fn) => fn() },
  device: { deviceSlates, deviceUserId: () => 'ana', forgetOwnName() {}, getOpenPage: () => null, hasIndexedDB: () => true, setOpenPage() {}, signingOut: () => false },
}
const { keepWhileOffline, rememberLoaded, rememberSaved, saveUnsaved } = await import('../web/app/imports/api/client/offlineCanvas.js')
const { default: saveSlateLite, rememberSaveBase, unansweredFor } = await import('../web/app/imports/api/client/saveSlateLite.js')

const settle = async () => { for (let i = 0; i < 80; i += 1) await Promise.resolve() }
const pass = async (ms) => { for (let gone = 0; gone < ms; gone += 100) { mock.timers.tick(100); await settle() } }
const set = (next) => { status = next; [...watching].forEach((run) => run()) }
const connected = () => { navigator.onLine = true; set({ connected: true, status: 'connected', retryCount: 0 }) }
const hide = async () => { [...(heard.visibilitychange ?? []), ...(heard.pagehide ?? [])].forEach((fn) => fn()); await settle() }
let count = 0
async function page() {
  connected()
  count += 1
  const key = `k${count}`
  const drawing = { options: { id: `s${count}`, name: 'Plan' }, nodes: [{ options: { id: 'a', text: 'hello', xPos: 1, yPos: 1 } }] }
  const slate = { exportJSON: () => JSON.stringify(drawing) }
  rememberSaveBase(slate)
  await rememberLoaded({ key, slateBase: drawing, accessLevel: { isEditable: true }, isNew: true })
  const save = () => saveSlateLite({ slate, routeKey: key })
  const stops = [keepWhileOffline(key, () => slate), saveUnsaved(key, { getSlate: () => slate, save, look: async () => undefined, mayWrite: () => true, tell() {} })]
  await settle()
  return { key, slate, save, type: (words) => { drawing.nodes[0].options.text = words },
    kept: async () => { await settle(); return (await deviceSlates.pending(key, 'ana'))?.slate.nodes[0].options.text ?? null },
    close: () => stops.reverse().forEach((stop) => stop()) }
}
// The network goes, and the page tries again as the app does: each try changes the connection's status twice.
async function outage(ms, each = () => {}) {
  let tries = 0
  let next = retryDelay(0)
  navigator.onLine = false
  set({ connected: false, status: 'waiting', retryCount: 0 })
  for (let gone = 0; gone < ms; gone += 100) {
    await each(gone)
    await pass(100)
    if (gone + 100 >= next) {
      tries += 1
      set({ connected: false, status: 'connecting', retryCount: tries })
      set({ connected: false, status: 'waiting', retryCount: tries })
      next = gone + 100 + retryDelay(tries)
    }
  }
  return tries
}

test('words typed offline are on the device within a couple of seconds, though the page tries to connect again every second', async () => {
  const p = await page()
  p.type('typed offline')
  assert.ok(await outage(2300) >= 2, 'the page tried again meanwhile')
  assert.equal(await p.kept(), 'typed offline')
  p.close()
})

test('the browser says it has no network while the connection still looks open: kept as soon', async () => {
  const p = await page()
  p.type('no network')
  navigator.onLine = false
  await pass(2100)
  assert.equal(await p.kept(), 'no network')
  p.close()
})

test('typed without a pause: never more than a couple of seconds behind', async () => {
  const p = await page()
  let worst = 0
  await outage(12000, async (gone) => {
    p.type(`word ${gone}`)
    if (gone < 2300) return
    worst = Math.max(worst, gone - Number((await p.kept())?.slice(5) ?? -Infinity))
  })
  assert.ok(worst <= 2200, `behind by ${worst} ms`)
  p.close()
})

test('a connection that looks open and answers nothing: kept a few seconds after the save, and let go once it is answered', async () => {
  const p = await page()
  let reply
  answer = () => new Promise((resolve) => { reply = resolve })
  p.type('no answer')
  p.save()
  await pass(3500)
  assert.equal(await p.kept(), null, 'an answer may still be on its way')
  await pass(2800)
  assert.equal(await p.kept(), 'no answer')
  p.type('typed after')
  await pass(2100)
  assert.equal(await p.kept(), 'typed after')
  answer = async () => true
  reply(true)
  await pass(12000)
  assert.equal(unansweredFor(p.slate), 0)
  assert.equal(await p.kept(), null, 'the server has it all')
  // one that could not even be made does not count as on its way
  await assert.rejects(saveSlateLite({ slate: Object.assign(p.slate, { exportJSON() { throw new Error('not drawn') } }) }))
  await pass(200)
  assert.equal(unansweredFor(p.slate), 0)
  p.close()
})

test('hidden with a save unanswered, or closed inside the app on a dead connection: kept as it goes', async () => {
  answer = () => new Promise(() => {})
  const p = await page()
  p.type('hidden')
  p.save()
  await hide()
  assert.equal(await p.kept(), 'hidden')
  p.close()
  const q = await page()
  q.type('first')
  q.save()
  await pass(4500)
  q.type('and more')
  q.close()
  assert.equal(await q.kept(), 'and more')
})

test('hidden halfway through a trade of a note and a card: not kept while the server may refuse it, kept once its answer is late', async () => {
  answer = () => new Promise(() => {})
  const p = await page()
  p.slate.hasHeldChanges = () => true
  p.type('half a trade')
  await hide()
  assert.equal(await p.kept(), null)
  p.save()
  await pass(6100)
  assert.equal(await p.kept(), 'half a trade')
  p.close()
})

test('while the server answers, nothing extra is written on the device', async () => {
  answer = () => new Promise((resolve) => { setTimeout(resolve, 200, true) })
  const p = await page()
  writes = 0
  for (let i = 0; i < 60; i += 1) {
    p.type(`edit ${i}`)
    const done = p.save()
    await pass(500)
    await done
    rememberSaved(p.key, p.slate)
    if (i % 12 === 11) await hide()
    await pass(500)
  }
  assert.equal(writes, 0)
  p.close()
})

test('a database the browser closed by itself is opened again, once, and what was to be kept is kept', async () => {
  const source = readFileSync(new URL('client/offlineDevice.js', API), 'utf8')
  const body = source.slice(source.indexOf('function idbBackend()'), source.indexOf('/** Whether this browser can keep'))
  let opens = 0
  let closed = 0 // the connections up to this one are closed
  const stored = []
  const connection = () => {
    opens += 1
    const mine = opens
    return { transaction() {
      if (mine <= closed) throw new DOMException('The database connection is closing.', 'InvalidStateError')
      const tx = { objectStore: () => ({ put: (value) => { stored.push(value.key); return {} } }) }
      queueMicrotask(() => tx.oncomplete())
      return tx
    } }
  }
  const databases = []
  const indexedDB = { open() { const request = {}; queueMicrotask(() => { request.result = connection(); databases.push(request.result); request.onsuccess() }); return request } }
  const store = new Function('indexedDB', 'DB_NAME', 'STORES', 'idIsOf', 'slateOfId', `${body}; return idbBackend()`)(indexedDB, 'x', ['slates', 'pending'])
  await store.put('slates', { key: 'a' })
  closed = 1
  await store.put('slates', { key: 'b' }) // not told that it was closed
  await store.put('slates', { key: 'c' })
  assert.deepEqual([stored, opens], [['a', 'b', 'c'], 2])
  databases.at(-1).onclose() // told
  await store.put('slates', { key: 'd' })
  assert.deepEqual([stored.at(-1), opens], ['d', 3])
  closed = 99
  await assert.rejects(store.put('slates', { key: 'e' }), { name: 'InvalidStateError' })
  assert.equal(opens, 4, 'tried once more, not for ever')
})
