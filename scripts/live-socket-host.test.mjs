// The enterprise host's socket door (web/app/server/enterprise-loader.mjs api.addSocket and
// mountSockets): Slatebox Live's listen-only socket reuses the voice relay (server/voice/relay.mjs)
// on a path of its own, under /live/ only, so it can never take /voice/ws, DDP's /websocket and
// /sockjs or anything the MIT app answers. Each socket is drained on a rollout's SIGTERM like the
// voice relay, and a connection after Cloud's key ended is closed at once. Voice tickets can be minted
// for another socket's own parts (createTickets surfaces), never across.
import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { createEnterpriseHost, loadEnterprise, mountSockets, SOCKET_PREFIX } from '../web/app/server/enterprise-loader.mjs'
import { createVoiceRelay } from '../web/app/server/voice/relay.mjs'
import { createTickets, memoryTicketStore } from '../web/app/server/voice/tickets.mjs'
import { VOICE_SURFACES } from '../web/app/server/ai-control/catalogue.mjs'

const session = () => ({ id: 's1', done: new Promise(() => {}), admitted: () => true, state: () => 'ready', userId: () => 'ana', moving: async () => {} })

test('api.addSocket takes a path under /live/ only, once, with its session factory', () => {
  const host = createEnterpriseHost()
  assert.equal(SOCKET_PREFIX, '/live/')
  for (const path of ['/voice/ws', '/websocket', '/sockjs/info', '/live', '/live/', 'live/ws', '/livestream/ws', '/live/../voice/ws', '/live/WS', '/api/v1/live/ws', 42, undefined]) {
    assert.throws(() => host.api.addSocket({ path, createSession: session }), /under \/live\//, String(path))
  }
  assert.throws(() => host.api.addSocket({ path: '/live/ws' }), /needs createSession/)
  assert.throws(() => host.api.addSocket({ path: '/live/ws', createSession: session, perPod: 20 }), /perPod as a function/)
  host.api.addSocket({ path: '/live/ws', createSession: session, sessionDeps: { tickets: 'x' }, perPod: () => 20, perPerson: () => 1 })
  assert.throws(() => host.api.addSocket({ path: '/live/ws', createSession: session }), /twice/)
  assert.equal(host.sockets.length, 1)
  assert.equal(host.sockets[0].path, '/live/ws')
  assert.equal(host.isEmpty(), false, 'a socket alone is something registered')
})

test('mountSockets builds the voice relay on the given path, with the socket\'s own limits, and drains it on terminate', () => {
  const host = createEnterpriseHost()
  host.api.addSocket({ path: '/live/ws', createSession: session, sessionDeps: { tickets: 'live' }, perPod: () => 20, perPerson: () => 1, openElsewhere: async () => 0 })
  const built = []
  const terminators = []
  const relay = { drained: 0, drain: async () => { relay.drained += 1 } }
  const relays = mountSockets({
    host, server: { name: 'http' }, origins: ['https://slatebox.com'], forwardedCount: 1,
    createRelay: (deps) => { built.push(deps); return relay },
    onTerminate: (fn) => terminators.push(fn),
  })
  assert.deepEqual(Object.keys(relays), ['/live/ws'])
  assert.equal(built.length, 1)
  assert.equal(built[0].path, '/live/ws')
  assert.deepEqual(built[0].server, { name: 'http' })
  assert.deepEqual(built[0].origins, ['https://slatebox.com'])
  assert.equal(built[0].forwardedCount, 1)
  assert.equal(built[0].createSession, host.sockets[0].createSession)
  assert.deepEqual(built[0].sessionDeps, { tickets: 'live' })
  assert.equal(built[0].perPod(), 20)
  assert.equal(built[0].perPerson(), 1)
  assert.equal(terminators.length, 1)
  terminators[0]('SIGTERM')
  assert.equal(relay.drained, 1, 'a rollout\'s SIGTERM drains the socket')
  assert.throws(() => mountSockets({ host, server: {}, origins: [] }), /createRelay/)
})

test('the real relay on a fake server: only its own path is taken, other origins are refused, and drain hands each session on', async () => {
  const server = new EventEmitter()
  const host = createEnterpriseHost()
  const opened = []
  const createSession = (deps) => {
    const s = { ...session(), moved: 0, deps, moving: async () => { s.moved += 1 } }
    opened.push(s)
    return s
  }
  host.api.addSocket({ path: '/live/ws', createSession, sessionDeps: { kind: 'listen' } })
  const terminators = []
  const relays = mountSockets({ host, server, origins: ['https://app.example.com'], createRelay: createVoiceRelay, onTerminate: (fn) => terminators.push(fn), log: { info() {} } })
  const relay = relays['/live/ws']
  assert.equal(server.listenerCount('upgrade'), 1)
  const socket = () => {
    const s = new EventEmitter()
    s.written = ''
    s.destroyed = false
    s.write = (text) => { s.written += text }
    s.destroy = () => { s.destroyed = true }
    s.remoteAddress = '203.0.113.9'
    return s
  }
  // the voice relay's path and every other path are left alone
  const voice = socket()
  server.emit('upgrade', { url: '/voice/ws', headers: { origin: 'https://app.example.com' }, socket: voice }, voice, Buffer.alloc(0))
  assert.equal(voice.written, '')
  assert.equal(voice.destroyed, false)
  // its own path from another origin is refused before the upgrade
  const elsewhere = socket()
  server.emit('upgrade', { url: '/live/ws', headers: { origin: 'https://evil.example.com' }, socket: elsewhere }, elsewhere, Buffer.alloc(0))
  assert.match(elsewhere.written, /^HTTP\/1\.1 403 Forbidden/)
  assert.equal(opened.length, 0)
  // a session it holds is handed on when the server stops
  const held = createSession({})
  relay.sessions.add(held)
  await terminators[0]('SIGTERM')
  assert.equal(held.moved, 1)
  // draining: a new connection is refused
  const late = socket()
  server.emit('upgrade', { url: '/live/ws', headers: { origin: 'https://app.example.com' }, socket: late }, late, Buffer.alloc(0))
  assert.match(late.written, /^HTTP\/1\.1 503/)
  relay.close()
  assert.equal(server.listenerCount('upgrade'), 0)
})

test('on Cloud a connection after the key ended is closed at once, through the guarded api', () => {
  const host = createEnterpriseHost()
  let unlocked = true
  const mod = { register: (api) => api.addSocket({ path: '/live/ws', createSession: (deps) => ({ ...session(), deps }) }) }
  const result = loadEnterprise({ settings: { public: { edition: 'self-host' } }, load: () => mod, host, access: () => ({ unlocked, via: 'self-host', reason: unlocked ? null : 'cloud_no_key' }) })
  assert.equal(result.loaded, true)
  const closed = []
  const client = { close: (code, reason) => closed.push([code, reason]) }
  assert.equal(host.sockets[0].createSession({ client }).id, 's1')
  assert.equal(closed.length, 0)
  // the key is read again at most once an hour: here it is read on the first call only, so a locked first read is the case to show
  const lockedHost = createEnterpriseHost()
  unlocked = true
  let calls = 0
  loadEnterprise({ settings: { public: { edition: 'cloud' } }, load: () => mod, host: lockedHost, access: () => (calls++ === 0 ? { unlocked: true, via: 'cloud' } : { unlocked: false, reason: 'cloud_no_key' }) })
  const realNow = Date.now
  Date.now = () => realNow() + 2 * 3_600_000
  try {
    const out = lockedHost.sockets[0].createSession({ client })
    assert.equal(out.admitted(), false)
    assert.equal(out.state(), 'closed')
    assert.equal(closed.length, 1)
    assert.equal(closed[0][0], 1008)
  } finally {
    Date.now = realNow
  }
})

test('voice tickets: the voice parts by default; another socket names its own parts, and a ticket never opens the other', async () => {
  const store = memoryTicketStore()
  const voice = createTickets({ store })
  const live = createTickets({ store, surfaces: ['call.listen'] })
  await assert.rejects(voice.mint({ userId: 'ana', surface: 'call.listen' }), /is not a voice part/)
  await assert.rejects(live.mint({ userId: 'ana', surface: VOICE_SURFACES[0] }), /not a part this ticket can be for/)
  const fromVoice = await voice.mint({ userId: 'ana', surface: VOICE_SURFACES[0], slateId: 'slate1' })
  const fromLive = await live.mint({ userId: 'ana', surface: 'call.listen', slateId: 'slate1' })
  assert.equal(await live.redeem(fromVoice.ticket), null, 'a voice ticket never opens the listen socket')
  assert.deepEqual(await live.redeem(fromLive.ticket), { userId: 'ana', surface: 'call.listen', slateId: 'slate1', resume: null })
  assert.equal(await live.redeem(fromLive.ticket), null, 'once')
  assert.throws(() => createTickets({ store, surfaces: [] }), /surfaces is a list/)
})
