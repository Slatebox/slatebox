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
  './offlineDevice': 'export const { deviceSlates, deviceUserId, forgetOwnName, getOpenPage, hasIndexedDB, setLeavingAsks, setOpenPage, signingOut } = globalThis.__app.device',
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
  device: { deviceSlates, deviceUserId: () => 'ana', forgetOwnName() {}, getOpenPage: () => null, hasIndexedDB: () => true, setLeavingAsks() {}, setOpenPage() {}, signingOut: () => false },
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

// Slate.destroy: marked, then no notes (the canvas closed, or the slate is being drawn again)
const takeDown = (p) => { p.slate._destroyed = true; p.slate.exportJSON = () => JSON.stringify({ options: { id: 's' }, nodes: [] }) } // eslint-disable-line no-underscore-dangle
// (before the cases whose saves are never answered: the page waits for those first)
test('a slate taken down while the page waits for its room: nothing is sent, nobody is told, and the words that waited go once it is drawn again', async () => {
  const { openKept, unsavedDrawn } = await import('../web/app/imports/api/client/offlineCanvas.js')
  // (drawn again within the second in which the page tries once more, or much later: then the drawing says so)
  for (const down of [0, 500, 8000]) {
    // typed with no connection, then the page opens from what was kept and is connected again
    const p = await page()
    const room = JSON.parse(p.slate.exportJSON())
    p.type('typed offline')
    const drawing = JSON.parse(p.slate.exportJSON())
    await outage(2300)
    p.close()
    await settle()
    connected()
    const sent = []
    const told = []
    let drawn
    let shown = room // (the room puts back what it held before)
    p.slate.exportJSON = () => JSON.stringify(shown)
    const { exportJSON } = p.slate
    answer = async () => { sent.push('server'); return true }
    const live = { synced: true, applying: true, isCollabConnected: () => true, whenApplied: () => new Promise((resolve) => { drawn = () => { live.applying = null; resolve() } }) }
    Object.assign(p.slate, { collab: live, ownStep: (step) => step(), invoker: { onSlateReplaced({ data }) { shown = JSON.parse(data.snapshot) } }, broadcast() { sent.push('room') } })
    assert.ok(await openKept(p.key))
    const stop = saveUnsaved(p.key, { getSlate: () => p.slate, save: p.save, look: async () => undefined, mayWrite: () => true, tell: (what) => told.push(what) })
    unsavedDrawn(p.key, p.slate, drawing)
    await pass(8000)
    assert.ok(drawn, 'the page waits for its room')
    if (down) takeDown(p)
    drawn()
    await pass(down)
    if (down) {
      assert.deepEqual([sent, told], [[], []])
      Object.assign(p.slate, { _destroyed: false, exportJSON })
      if (down > 1000) unsavedDrawn(p.key, p.slate, drawing)
    }
    await pass(8000)
    assert.deepEqual([sent, told, shown.nodes[0].options.text], [['room', 'server'], [], 'typed offline'])
    stop()
  }
})

// What waits is kept with the save base it was made on. An agent's edit joins that base as it is drawn: the slate from before it
// must not count as this person's change then, or the whole room is shown the old place again.
test('an agent moves a note while words typed offline wait for the live room: the words go into the room, the old place does not', async () => {
  const { openKept, unsavedDrawn } = await import('../web/app/imports/api/client/offlineCanvas.js')
  const { foldIntoBase } = await import('../web/app/imports/api/common/slate-save-patch.mjs')
  const p = await page()
  let shown = JSON.parse(p.slate.exportJSON())
  const before = JSON.stringify(shown)
  p.close()
  await settle()
  const live = { synced: false, isCollabConnected: () => live.synced, whenApplied: async () => {} }
  const room = []
  const draw = ({ data }) => { shown = JSON.parse(data.snapshot) }
  Object.assign(p.slate, { exportJSON: () => JSON.stringify(shown), collab: live, ownStep: (step) => step(), invoker: { onSlateReplaced: draw }, broadcast(type, { snapshot }) { room.push(JSON.parse(snapshot).nodes[0].options) } })
  answer = async () => true
  await deviceSlates.remember({ key: p.key, userId: 'ana', slate: JSON.parse(before), access: 'edit' })
  assert.ok(await openKept(p.key))
  const stops = [keepWhileOffline(p.key, () => p.slate), saveUnsaved(p.key, { getSlate: () => p.slate, save: p.save, look: async () => undefined, mayWrite: () => true, tell() {} })]
  unsavedDrawn(p.key, p.slate, JSON.parse(before))
  shown.nodes[0].options.text = 'typed offline'
  await outage(2300)
  // the agent's edit arrives and is drawn, then the room, which still holds the slate from before both
  shown.nodes[0].options.xPos = 500
  foldIntoBase(p.slate.saveBase, [{ options: { ...JSON.parse(before).nodes[0].options, xPos: 500 } }])
  shown.nodes[0].options.text = 'hello'
  connected()
  live.synced = true
  await pass(20000)
  assert.deepEqual([shown.nodes[0].options.text, shown.nodes[0].options.xPos], ['typed offline', 500])
  assert.deepEqual(room.map(({ text, xPos }) => [text, xPos]), [['typed offline', 500]])
  stops.reverse().forEach((stop) => stop())
})

test('kept as the page closes, a teammate\'s old place in it: opened again, the page puts back the words of its person, not that place', async () => {
  const { drewChange } = await import('../web/app/imports/api/client/saveSlateLite.js')
  const { stillMine } = await import('../web/app/imports/api/common/offline-slates.mjs')
  answer = () => new Promise(() => {})
  const p = await page()
  const stored = JSON.parse(p.slate.exportJSON())
  const shown = JSON.parse(p.slate.exportJSON())
  p.slate.exportJSON = () => JSON.stringify(shown)
  shown.nodes[0].options.xPos = 900
  drewChange(p.slate, { type: 'onNodesMove', data: { nodes: [{ id: 'a', x: 900, y: 1 }] } }, false)
  await outage(2300)
  assert.equal(stillMine(stored, await deviceSlates.waits(p.key, 'ana')), null)
  shown.nodes[0].options.text = 'hers'
  drewChange(p.slate, { type: 'onNodeTextChanged', data: { id: 'a', text: 'hers' } }, true)
  await outage(2300)
  const [{ options }] = stillMine(stored, await deviceSlates.waits(p.key, 'ana')).nodes
  assert.deepEqual([options.text, options.xPos], ['hers', 1])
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

test('a slate taken down is not kept: it has no notes, and they are not removed ones', async () => {
  answer = () => new Promise(() => {})
  const p = await page()
  p.type('before')
  takeDown(p)
  await outage(4000)
  await hide()
  p.close()
  await settle()
  assert.equal(await deviceSlates.pending(p.key, 'ana') ?? null, null)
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

// No team on either side (offline-slates.mjs teamlessGuest).
test('no team on either side: a student, a viewer or a commenter keeps no copy, and one kept before goes as the slate opens; changes waiting stay', async () => {
  const meteor = globalThis.__app.meteor
  const was = meteor.user
  const teacher = { options: { id: 'st1', name: 'Class plan' }, userId: 'teacher', nodes: [{ options: { id: 'a', text: 'hello' } }] }
  try {
    for (const [who, user, accessLevel, waits] of [['a student', { _id: 'ana', classroom: { student: true } }, { isEditable: true }, true], ['a viewer', { _id: 'ana' }, { isReadOnly: true }, false], ['a commenter', { _id: 'ana' }, { isCommentOnly: true }, false]]) {
      const key = `teamless-${who}`
      // kept by an earlier release (the student with a change of theirs still waiting)
      meteor.user = () => null
      await deviceSlates.remember({ key, userId: 'ana', slate: teacher, access: 'edit' })
      const { saveBaseOf } = await import('../web/app/imports/api/common/slate-save-patch.mjs')
      if (waits) await deviceSlates.keepPending({ key, userId: 'ana', slate: { ...teacher, nodes: [{ options: { id: 'a', text: 'hello, offline' } }] }, saveBase: saveBaseOf(teacher) })
      assert.ok(await backend.get('slates', key), `${who}: kept before`)
      meteor.user = () => user
      assert.equal(await rememberLoaded({ key, slateBase: teacher, accessLevel, requiresTracking: false }), false, who)
      if (waits) {
        // nothing unsent is lost: the copy stays beside the change until the server has it (dropCopies), then goes at the next opening
        assert.ok(await deviceSlates.pending(key, 'ana'), `${who}: what waited stays`)
        assert.ok(await backend.get('slates', key), `${who}: and the copy beside it`)
        await deviceSlates.flush(key, 'ana', async () => Date.now())
        assert.equal(await deviceSlates.pending(key, 'ana'), null, `${who}: sent`)
        // (what was sent is kept a little while for the room, then let go)
        await backend.changePending(key, (all) => ({ drop: all.map((entry) => entry.key) }))
        await rememberLoaded({ key, slateBase: teacher, accessLevel, requiresTracking: false })
      }
      assert.equal(await backend.get('slates', key), undefined, `${who}: the copy went`)
    }
    // the owner with no team, and an editor with no team: as today
    for (const [who, user] of [['the owner', { _id: 'ana' }], ['an editor', { _id: 'ana-editor' }]]) {
      meteor.user = () => user
      const key = `teamless-own-${who}`
      assert.equal(await rememberLoaded({ key, slateBase: { ...teacher, userId: who === 'the owner' ? 'ana' : 'teacher' }, accessLevel: { isEditable: true }, requiresTracking: false }), true, who)
      assert.ok(await backend.get('slates', key), `${who}: kept`)
    }
  } finally { meteor.user = was }
})

// A comment typed and not posted yet is kept apart (comment-drafts.mjs, the tab's session storage): it outlives the copy going.
test('no team on either side: a commenter\'s comment written offline and not posted yet survives the copy going', async () => {
  const { draftKey, keepDraft, readDraft } = await import('../web/app/imports/ui/components/comment-drafts.mjs')
  const session = new Map()
  const storage = { getItem: (k) => session.get(k) ?? null, setItem: (k, v) => session.set(k, v), removeItem: (k) => session.delete(k), get length() { return session.size }, key: (i) => [...session.keys()][i] }
  const meteor = globalThis.__app.meteor
  const was = meteor.user
  const slateBase = { options: { id: 'cm1', name: 'Plan' }, userId: 'teacher', nodes: [{ options: { id: 'a', text: 'hello' } }] }
  const draft = draftKey({ userId: 'ana', slateId: 'cm1', nodeId: 'a' })
  try {
    meteor.user = () => null
    await deviceSlates.remember({ key: 'comment-here', userId: 'ana', slate: slateBase, access: 'comment' })
    keepDraft(draft, 'my comment, offline', storage)
    meteor.user = () => ({ _id: 'ana' })
    await rememberLoaded({ key: 'comment-here', slateBase, accessLevel: { isCommentOnly: true }, requiresTracking: false })
    assert.equal(await backend.get('slates', 'comment-here'), undefined, 'the copy went')
    assert.equal(readDraft(draft, storage), 'my comment, offline')
    assert.equal(session.get(draft), 'my comment, offline', 'still in the tab\'s storage, for a reload')
  } finally { meteor.user = was }
})
