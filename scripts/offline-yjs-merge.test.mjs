// Offline edits on an open slate wait in its live document (Yjs) and merge on reconnect (docs/offline.md).
// Two pages hold the same slate through the engine's Collab, joined by a relay that behaves as
// y-websocket does: every update goes to the other connected pages, and a page that connects again
// exchanges with the relay what each is missing (sync steps 1 and 2).
import assert from 'node:assert/strict'
import test from 'node:test'
import { createRequire } from 'node:module'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const Y = appRequire('yjs')
const { Awareness } = appRequire('y-protocols/awareness')
const engine = await import(appRequire.resolve('slateboxjs'))
const Collab = engine.Collab ?? engine.default?.Collab

function relay() {
  const doc = new Y.Doc()
  const pages = new Set()
  doc.on('update', (update, origin) => {
    for (const page of pages) if (page !== origin && page.connected) Y.applyUpdate(page.doc, update, hub)
  })
  const hub = { doc, pages }
  class RelayProvider {
    constructor(url, room, pageDoc) {
      this.doc = pageDoc
      this.room = room
      this.awareness = new Awareness(pageDoc)
      this.listeners = {}
      this.connected = false
      this.synced = false
      pageDoc.on('update', (update, origin) => {
        if (origin !== hub && this.connected) Y.applyUpdate(doc, update, this)
      })
      pages.add(this)
      this.connect()
    }

    on(name, listener) { (this.listeners[name] ||= []).push(listener) }

    emit(name, event) { for (const listener of this.listeners[name] || []) listener(event) }

    connect() {
      this.connected = true
      Y.applyUpdate(doc, Y.encodeStateAsUpdate(this.doc, Y.encodeStateVector(doc)), this)
      Y.applyUpdate(this.doc, Y.encodeStateAsUpdate(doc, Y.encodeStateVector(this.doc)), hub)
      this.emit('status', { status: 'connected' })
      // as y-websocket says it, once the first exchange is done: the engine writes nothing to the room before
      this.setSynced(true)
    }

    setSynced(state) {
      if (this.synced === state) return
      this.synced = state
      this.emit('synced', state)
      this.emit('sync', state)
    }

    disconnect() {
      if (!this.connected) return
      this.connected = false
      this.setSynced(false)
      this.emit('status', { status: 'disconnected' })
    }

    destroy() { this.disconnect(); this.awareness.destroy(); pages.delete(this) }
  }
  return { ...hub, RelayProvider }
}

async function page(hub, name) {
  const applied = []
  const slate = {
    options: { events: { onInitCollaboration: async () => ({ websocketUrl: 'ws://relay.test', userName: name }) } },
    invoker: new Proxy({}, { get: (_, type) => (typeof type === 'string' ? (pkg) => { applied.push(pkg) } : undefined) }),
    beginRemoteApply() {}, endRemoteApply() {}, emitSlateChange() {}, recordUndoFor() {}, getZoom: () => 1,
  }
  const collab = new Collab(slate, { Y, WebsocketProvider: hub.RelayProvider, roomName: 'slate-1', cursorStaleMs: 1000 })
  await collab.init()
  const provider = [...hub.pages].at(-1)
  return {
    collab, applied, provider,
    send: (type, data) => collab.send({ type, data }),
    map: () => collab.doc.getMap('collabPackages').toJSON(),
    got: type => applied.filter(pkg => pkg.type === type).map(pkg => pkg.data),
    close: () => { provider.destroy(); collab.destroy() },
  }
}

const quiet = () => { const log = console.log; console.log = () => {}; return () => { console.log = log } }

test('edits made offline wait in the slate\'s live document and merge both ways on reconnect', async (t) => {
  const restore = quiet()
  const hub = relay()
  const a = await page(hub, 'A')
  const b = await page(hub, 'B')
  t.after(() => { a.close(); b.close(); restore() })

  a.send('onNodeAdded', { id: 'n1', text: 'first' })
  assert.deepEqual(b.got('onNodeAdded'), [{ id: 'n1', text: 'first' }], 'online: live')

  a.provider.disconnect()
  a.send('onNodeAdded', { id: 'n2', text: 'added offline' })
  a.send('onNodeColorChanged', { id: 'n1', color: '#f00' })
  b.send('onNodeAdded', { id: 'n3', text: 'added by B meanwhile' })
  assert.equal(b.got('onNodeAdded').length, 1, 'B has not seen A\'s offline edits yet')
  assert.equal(a.got('onNodeAdded').length, 0, 'A has not seen B\'s edit yet')
  assert.ok(Object.values(a.map()).some(pkg => pkg.data?.id === 'n2'), 'A\'s edits wait in its document')

  a.provider.connect()
  assert.deepEqual(b.got('onNodeAdded').map(data => data.id), ['n1', 'n2'])
  assert.deepEqual(b.got('onNodeColorChanged'), [{ id: 'n1', color: '#f00' }])
  assert.deepEqual(a.got('onNodeAdded').map(data => data.id), ['n3'])
  assert.deepEqual(a.map(), b.map(), 'both documents hold the same packages')
  assert.deepEqual(hub.doc.getMap('collabPackages').toJSON(), a.map(), 'and so does the relay (the next page to open replays it)')
})

test('the same note\'s words edited on both sides while one was offline end the same on both', async (t) => {
  const restore = quiet()
  const hub = relay()
  const a = await page(hub, 'A')
  const b = await page(hub, 'B')
  t.after(() => { a.close(); b.close(); restore() })

  a.send('onNodeAdded', { id: 'n1', text: 'start' })
  a.provider.disconnect()
  a.send('onNodeTextChanged', { id: 'n1', text: 'A offline' })
  b.send('onNodeTextChanged', { id: 'n1', text: 'B online' })
  a.provider.connect()

  const label = map => map['node-text:n1']?.data?.text
  assert.ok(['A offline', 'B online'].includes(label(a.map())))
  assert.equal(label(a.map()), label(b.map()), 'one label wins, the same on both pages')
  assert.equal(Object.keys(a.map()).filter(key => key.startsWith('onNodeTextChanged_')).length, 0, 'one label key per note, no replay of old words')
})

test('a note deleted offline stays deleted after the merge, on both pages and for the next to open', async (t) => {
  const restore = quiet()
  const hub = relay()
  const a = await page(hub, 'A')
  const b = await page(hub, 'B')
  t.after(() => { a.close(); b.close(); restore() })

  a.send('onNodeAdded', { id: 'gone', text: 'remove me' })
  b.provider.disconnect()
  b.send('onNodeDeleted', { id: 'gone' })
  b.provider.connect()

  assert.deepEqual(a.got('onNodeDeleted'), [{ id: 'gone' }])
  const replay = Object.values(hub.doc.getMap('collabPackages').toJSON())
  assert.ok(!replay.some(pkg => pkg.type === 'onNodeAdded' && pkg.data?.id === 'gone'), 'its add is gone from the replay')
})
