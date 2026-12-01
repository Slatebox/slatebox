// Slatebox Live's CallSession (enterprise/server/live/session.mjs) end to end, with no network:
//   - a real HTTP server with the voice relay's door on /live/ws (as api.addSocket mounts it), real
//     WebSockets for the browser and a fake Deepgram (a local WebSocket server) behind the real
//     adapter: a browser streams PCM, gets ready, and the pipeline sink receives normalized segments
//     with speaker labels; a reused ticket is refused; a rollout's drain hands the browser a ticket,
//     and the same session carries on at the next server with a gap marked;
//   - a fake browser socket with a hand-driven clock for the rules of time: the hello timeout, a
//     refusal of the plan, minute ticks taking listening minutes, the idle stop after 10 minutes,
//     the cap at 180 minutes, a warning a minute before each, the administrator's hold;
//   - and what is kept: no audio, no transcript, no caption in liveSessions.
// Run with --import ./scripts/enterprise-resolve.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { EventEmitter, once } from 'node:events'
import { createRequire } from 'node:module'
import { createVoiceRelay } from '../web/app/server/voice/relay.mjs'
import { createCallSession } from '../enterprise/server/live/session.mjs'
import { createListenTickets, memoryTicketStore } from '../enterprise/server/live/tickets.mjs'
import { createListenMeter } from '../enterprise/server/live/listen-meter.mjs'
import { openStream } from '../enterprise/server/live/stt/index.mjs'
import { createLiveUsageIo, createSessionRecord, SESSION_FIELDS } from '../enterprise/server/live/store.mjs'
import { allowanceFor, usageKeys } from '../enterprise/server/live/allowance.mjs'
import { liveConfig } from '../enterprise/live/config.mjs'
import { encodeMicFrame, parseServerMessage } from '../enterprise/common/live/protocol.mjs'
import { CLOSING_WORDS } from '../enterprise/common/live/words.mjs'
import { listenPrice } from '../web/app/server/metering/prices.mjs'
import { createMemoryCollection } from './fakes/mongo-memory.mjs'
import { isSegment } from '../enterprise/live/input.mjs'

const WebSocket = createRequire(new URL('../web/app/package.json', import.meta.url))('ws')
const { WebSocketServer } = WebSocket
const KEY = 'dg-live-test-key-00000000000000000000'
const quiet = { info() {}, warn() {}, error() {} }
const flush = async (n = 5) => { for (let i = 0; i < n; i++) await new Promise((resolve) => setImmediate(resolve)) }

// ---------- a fake Deepgram ----------
async function fakeDeepgram(t) {
  const wss = new WebSocketServer({ port: 0, host: '127.0.0.1' })
  await once(wss, 'listening')
  const connections = []
  const waiting = []
  wss.on('connection', (ws, req) => {
    const conn = { ws, url: req.url, headers: req.headers, audio: 0, text: [], waiters: [] }
    ws.on('message', (data, isBinary) => {
      if (isBinary) conn.audio += data.length
      else conn.text.push(JSON.parse(String(data)))
      for (const w of [...conn.waiters]) if (w.test(conn)) { conn.waiters.splice(conn.waiters.indexOf(w), 1); w.resolve() }
    })
    conn.until = (test) => (test(conn) ? Promise.resolve() : new Promise((resolve) => conn.waiters.push({ test, resolve })))
    conn.say = (msg) => ws.send(JSON.stringify(msg))
    connections.push(conn)
    for (const w of waiting.splice(0)) w()
  })
  t.after(() => wss.close())
  return {
    port: wss.address().port,
    connections,
    next: (index) => (connections[index] ? Promise.resolve(connections[index]) : new Promise((resolve) => waiting.push(() => connections[index] && resolve(connections[index])))),
  }
}

const results = (start, words, isFinal = true) => ({
  type: 'Results', is_final: isFinal, speech_final: isFinal, start, duration: 2,
  channel: { alternatives: [{ transcript: words.map((w) => w[0]).join(' '), words: words.map(([w, s, e, speaker]) => ({ word: w.toLowerCase(), punctuated_word: w, start: s, end: e, speaker })) }] },
})

// a sink that keeps what it is handed (the window and fold are a later part)
function recordingSink() {
  const got = { segments: [], gaps: [], instructions: [], optouts: [], undos: 0, ended: [], sessions: [] }
  const pipelineFor = ({ session, emit }) => {
    got.sessions.push(session)
    return {
      segment: (seg) => got.segments.push(seg),
      gap: (gap) => got.gaps.push(gap),
      instruct: (text) => got.instructions.push(text),
      optout: (label) => got.optouts.push(label),
      undo: async () => { got.undos += 1; emit('saved', { receiptId: `undo-${got.undos}`, summary: 'Took back the last update', counts: { removed: 1 } }) },
      end: async ({ reason }) => got.ended.push(reason),
      windows: () => got.segments.filter((s) => s.final).length,
    }
  }
  return { got, pipelineFor }
}

// now: the clock prepare reads the month's allowance key at; a session on a fake clock passes its own
function world({ config = liveConfig({}), cloud = true, refuse = null, meterOpts = {}, now = Date.now } = {}) {
  const tickets = createListenTickets({ store: memoryTicketStore() })
  const io = createLiveUsageIo(createMemoryCollection('liveUsage'))
  const sessions = createMemoryCollection('liveSessions')
  const record = createSessionRecord(sessions)
  const meterLog = []
  const meter = {
    enabled: () => true,
    async begin(opts) { meterLog.push(['begin', opts.feature, opts.planPaid]); if (meterOpts.refuse) throw Object.assign(new Error('paused'), { error: 'ai-paused' }); return { actionId: `a${meterLog.length}` } },
    async record(action, entry) { meterLog.push(['record', entry.costMicros]); return { costMicros: entry.costMicros } },
    async finish(action) { meterLog.push(['finish', action.actionId]) },
  }
  const audits = []
  const access = { on: true, plan: 'pro', pool: null }
  const prepare = async (binding) => {
    if (refuse) return refuse
    return {
      protocol: 'deepgram-listen', connection: { baseUrl: 'wss://api.deepgram.com/v1/listen', apiKey: KEY, model: 'nova-3', auth: null }, rules: null,
      model: 'nova-3', provider: 'deepgram', price: listenPrice('nova-3'), plan: 'pro', orgId: 'team1',
      allowance: allowanceFor({ access, userId: binding.userId, config, now: now() }), slate: { id: binding.slateId, shareId: 'share-1' }, starterName: 'Ana Lopez',
    }
  }
  const sessionDeps = {
    redeem: (ticket) => tickets.redeem(ticket),
    prepare,
    meterFor: ({ binding, prepared, sessionId }) => createListenMeter({ meter, cloud, io, allowance: prepared.allowance, config: () => config, userId: binding.userId, sessionId, model: prepared.model, price: prepared.price }),
    mintReconnect: async ({ binding, resume }) => (await tickets.mint({ userId: binding.userId, surface: binding.surface, slateId: binding.slateId, resume, toldAt: binding.toldAt ?? null })).ticket,
    record,
    audit: { sessionStarted: async (e) => audits.push(['started', e]), sessionEnded: async (e) => audits.push(['ended', e]) },
    config: () => config,
    cloud,
    log: quiet,
  }
  return { tickets, io, sessions, record, meterLog, audits, sessionDeps, config }
}

// ---------- the app: an HTTP server with the listen socket on the voice relay's door ----------
async function app(t, w, { provider, sink, perPerson = 1 }) {
  const server = http.createServer((req, res) => res.end('ok'))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const origin = `http://127.0.0.1:${server.address().port}`
  let seq = 0
  const relay = createVoiceRelay({
    server, origins: [origin], path: '/live/ws', createSession: createCallSession, perPod: () => 5, perPerson: () => perPerson, log: quiet,
    openElsewhere: (userId, { except }) => w.record.openSessions(userId, { except }),
    sessionDeps: {
      ...w.sessionDeps,
      openStream: (opts) => openStream({ ...opts, connect: (url, headers) => new WebSocket(url.replace(/^wss:\/\/[^/]+/, `ws://127.0.0.1:${provider.port}`), { headers }), log: quiet }),
      pipelineFor: sink.pipelineFor,
      newId: () => `id${++seq}`,
      timing: { helloMs: 2000, connectMs: 3000 },
    },
  })
  t.after(() => { relay.close(); server.close() })
  return { origin, port: server.address().port, relay }
}

function browser(t, a, { origin = a.origin } = {}) {
  const ws = new WebSocket(`ws://127.0.0.1:${a.port}/live/ws`, { origin })
  const got = []
  const waiters = []
  ws.on('message', (data, isBinary) => {
    assert.ok(!isBinary, 'listen-only: no audio comes back')
    assert.ok(!String(data).includes(KEY), 'a key reached the browser')
    const msg = parseServerMessage(String(data))
    got.push(msg)
    for (const w of [...waiters]) if (w.test(msg)) { waiters.splice(waiters.indexOf(w), 1); w.resolve(msg) }
  })
  const next = (test) => {
    const found = got.find(test)
    if (found) return Promise.resolve(found)
    return new Promise((resolve) => waiters.push({ test, resolve }))
  }
  t.after(() => ws.terminate())
  return { ws, got, next, send: (msg) => ws.send(JSON.stringify(msg)), opened: once(ws, 'open') }
}

const SPEECH = new Int16Array(1600).map((_, i) => (i % 2 ? 2000 : -2000))

test('a browser streams a call through /live/ws: ready, then segments with speaker labels reach the pipeline', async (t) => {
  const w = world()
  const provider = await fakeDeepgram(t)
  const sink = recordingSink()
  const a = await app(t, w, { provider, sink })
  const { ticket } = await w.tickets.mint({ userId: 'ana', surface: 'call.listen', slateId: 'slate-1' })
  const b = browser(t, a)
  await b.opened
  b.send({ type: 'hello', ticket, v: 1, source: 'device', captions: true })
  const ready = await b.next((m) => m.type === 'ready')
  assert.equal(ready.inRate, 16000)
  assert.equal(ready.resumed, false)
  assert.deepEqual(ready.limits, { sessionMinutes: 180, idleSeconds: 600 })
  const dg = await provider.next(0)
  // the binding's model and Deepgram's options; the key in the header, never the address
  assert.match(dg.url, /^\/v1\/listen\?model=nova-3&encoding=linear16&sample_rate=16000&channels=1&diarize=true/)
  assert.ok(!dg.url.includes(KEY))
  assert.equal(dg.headers.authorization, `Token ${KEY}`)
  // the first minute was taken before anything was heard, on the plan route
  assert.equal((await w.io.get(usageKeys.user('ana', Date.now()))).milli, 1000)
  assert.deepEqual(w.meterLog[0], ['begin', 'call-listen', true])
  for (let i = 0; i < 5; i++) b.ws.send(encodeMicFrame(SPEECH))
  await dg.until((c) => c.audio >= 5 * SPEECH.byteLength)
  dg.say(results(1.0, [['We', 1.0, 1.2, 0], ['go', 1.2, 1.4, 0], ['with', 1.4, 1.6, 0]], false))
  dg.say(results(1.0, [['We', 1.0, 1.2, 0], ['go', 1.2, 1.4, 0], ['with', 1.4, 1.6, 0], ['March.', 1.6, 2.0, 0], ['I\'ll', 2.5, 2.7, 1], ['draft', 2.7, 3.0, 1], ['it.', 3.0, 3.3, 1]]))
  await b.next((m) => m.type === 'caption' && m.speaker === 'Speaker 2')
  const status = await b.next((m) => m.type === 'status' && m.speakers.length === 2)
  assert.deepEqual(status.speakers, [{ label: 'Speaker 1', out: false }, { label: 'Speaker 2', out: false }])
  assert.deepEqual(sink.got.segments.map((s) => [s.speakerLabel, s.text, s.final]), [
    ['Speaker 1', 'We go with', false],
    ['Speaker 1', 'We go with March.', true],
    ['Speaker 2', 'I\'ll draft it.', true],
  ])
  for (const seg of sink.got.segments) {
    assert.ok(isSegment(seg))
    assert.equal(seg.sessionId, ready.sessionId)
    assert.equal(seg.source, 'device')
  }
  assert.deepEqual(sink.got.segments[1].t0, 1000)
  // the pipeline acts as the person who started it, through the Slatebox agent's principal
  const principal = sink.got.sessions[0].principal('run-1')
  assert.deepEqual({ ...principal, scopes: [...principal.scopes] }, {
    kind: 'agent', userId: 'ana', tokenId: `agent:live:${ready.sessionId}`, tokenName: 'Slatebox agent', builtin: 'slatebox', scopes: ['slates:read', 'slates:write'], runId: 'run-1',
  })
  // controls reach the pipeline; undo's receipt reaches the browser
  b.send({ type: 'instruct', text: 'make the venue a pro/con' })
  b.send({ type: 'undo' })
  await b.next((m) => m.type === 'saved')
  assert.deepEqual(sink.got.instructions, ['make the venue a pro/con'])
  // an opted-out speaker is never heard again
  b.send({ type: 'optout', speaker: 'Speaker 2' })
  await b.next((m) => m.type === 'status' && m.speakers.some((s) => s.out))
  dg.say(results(4, [['Secret', 4.0, 4.4, 1], ['plans.', 4.4, 4.8, 1], ['Okay.', 5.0, 5.3, 0]]))
  await b.next((m) => m.type === 'caption' && m.text === 'Okay.')
  assert.deepEqual(sink.got.optouts, ['Speaker 2'])
  assert.ok(!sink.got.segments.some((s) => /Secret/.test(s.text)), 'an opted-out speaker reached the pipeline')
  // pause: nothing reaches the provider; resume: it flows again
  b.send({ type: 'pause' })
  await b.next((m) => m.type === 'status' && m.state === 'paused')
  const before = dg.audio
  b.ws.send(encodeMicFrame(SPEECH))
  await new Promise((resolve) => setTimeout(resolve, 50))
  assert.equal(dg.audio, before, 'audio reached the provider while paused')
  const seen = b.got.length
  b.send({ type: 'resume' })
  await b.next((m) => m.type === 'status' && m.state === 'listening' && b.got.indexOf(m) >= seen)
  b.ws.send(encodeMicFrame(SPEECH))
  await dg.until((c) => c.audio > before)
  b.send({ type: 'end' })
  const closing = await b.next((m) => m.type === 'closing')
  assert.equal(closing.reason, 'ended')
  assert.equal(closing.message, CLOSING_WORDS.ended)
  await dg.until((c) => c.text.some((m) => m.type === 'CloseStream'))
  // what was still being said comes back as a final after CloseStream: it reaches the pipeline before it ends
  dg.say(results(9, [['Thanks,', 9.0, 9.3, 0], ['all.', 9.3, 9.6, 0]]))
  await new Promise((resolve) => setTimeout(resolve, 30))
  assert.deepEqual(sink.got.ended, [], 'the pipeline waits for the last finals')
  dg.ws.close()
  await new Promise((resolve) => setTimeout(resolve, 50))
  assert.equal(sink.got.segments.at(-1).text, 'Thanks, all.')
  assert.deepEqual(sink.got.ended, ['ended'])
  // the activity log: started at hello, ended at the close, never what was said
  assert.deepEqual(w.audits.map(([kind]) => kind), ['started', 'ended'])
  assert.equal(w.audits[0][1].slate._id, 'share-1')
  assert.equal(w.audits[0][1].provider, 'deepgram')
  assert.deepEqual(w.audits[0][1].actor, { kind: 'person', userId: 'ana' })
  assert.equal(w.audits[1][1].windows, 4, 'the pipeline says how many updates it made')
  // the row: who, what, when and how much, never audio or words
  const row = await w.sessions.findOne({ _id: ready.sessionId })
  assert.equal(row.userId, 'ana')
  assert.equal(row.state, 'ended')
  assert.equal(row.reason, 'ended')
  assert.equal(row.minutes, 1)
  assert.equal(row.provider, 'deepgram')
  assert.equal(row.model, 'nova-3')
  assert.deepEqual(Object.keys(row).filter((key) => !SESSION_FIELDS.includes(key)), [])
  const stored = JSON.stringify(row)
  for (const said of ['March', 'draft', 'Secret', 'pro/con', 'Okay', 'Thanks']) assert.ok(!stored.includes(said), `${said} was stored`)
})

test('a ticket is taken once, and a voice ticket never opens the listen socket', async (t) => {
  const w = world()
  const provider = await fakeDeepgram(t)
  const a = await app(t, w, { provider, sink: recordingSink(), perPerson: 2 })
  const { ticket } = await w.tickets.mint({ userId: 'ana', surface: 'call.listen', slateId: 'slate-1' })
  const first = browser(t, a)
  await first.opened
  first.send({ type: 'hello', ticket, v: 1, source: 'device' })
  await first.next((m) => m.type === 'ready')
  const again = browser(t, a)
  await again.opened
  again.send({ type: 'hello', ticket, v: 1, source: 'device' })
  const refused = await again.next((m) => m.type === 'closing')
  assert.equal(refused.reason, 'denied')
  await assert.rejects(w.tickets.mint({ userId: 'ana', surface: 'voice.chat' }), /not a part this ticket can be for/)
  // something other than hello first: denied
  const rude = browser(t, a)
  await rude.opened
  rude.send({ type: 'pause' })
  assert.equal((await rude.next((m) => m.type === 'closing')).reason, 'denied')
  // another origin never gets the socket
  const elsewhere = new WebSocket(`ws://127.0.0.1:${a.port}/live/ws`, { origin: 'https://evil.example' })
  const [error] = await once(elsewhere, 'error')
  assert.match(String(error.message), /403/)
})

test('a rollout\'s drain hands the browser a ticket; the same session carries on at the next server, with the gap marked', async (t) => {
  const w = world()
  const provider = await fakeDeepgram(t)
  const sink = recordingSink()
  const first = await app(t, w, { provider, sink })
  const { ticket } = await w.tickets.mint({ userId: 'ana', surface: 'call.listen', slateId: 'slate-1' })
  const b = browser(t, first)
  await b.opened
  b.send({ type: 'hello', ticket, v: 1, source: 'daily' })
  const ready = await b.next((m) => m.type === 'ready')
  await first.relay.drain()
  const moving = await b.next((m) => m.type === 'closing')
  assert.equal(moving.reason, 'moving')
  assert.ok(moving.reconnect?.ticket)
  await new Promise((resolve) => setTimeout(resolve, 30))
  assert.equal((await w.sessions.findOne({ _id: ready.sessionId })).state, 'moving')
  assert.deepEqual(sink.got.ended, ['moving'])
  // the next server
  const second = await app(t, w, { provider, sink })
  const c = browser(t, second)
  await c.opened
  c.send({ type: 'hello', ticket: moving.reconnect.ticket, v: 1, source: 'daily' })
  const again = await c.next((m) => m.type === 'ready')
  assert.equal(again.sessionId, ready.sessionId, 'the same session: its updates stay one undoable run')
  assert.equal(again.resumed, true)
  await c.next((m) => m.type === 'notice' && m.reason === 'gap')
  assert.equal(sink.got.gaps.length, 1)
  assert.equal(sink.got.gaps[0].reason, 'moving')
  assert.equal(sink.got.sessions[1].principal().tokenId, `agent:live:${ready.sessionId}`)
  const row = await w.sessions.findOne({ _id: ready.sessionId })
  assert.equal(row.state, 'open')
  assert.equal(row.moves, 1)
  assert.equal(row.source, 'daily')
  // started is recorded once, not again on the move
  assert.deepEqual(w.audits.map(([kind]) => kind), ['started'])
  c.send({ type: 'end' })
  await c.next((m) => m.type === 'closing')
})

test('a page that reloads hands the session over (handoff): no recap, the same session after, toldAt and paused kept on its row', async (t) => {
  const w = world()
  const provider = await fakeDeepgram(t)
  const sink = recordingSink()
  const a = await app(t, w, { provider, sink })
  const toldAt = Date.now() - 30_000
  const { ticket } = await w.tickets.mint({ userId: 'ana', surface: 'call.listen', slateId: 'slate-1', toldAt })
  const b = browser(t, a)
  await b.opened
  b.send({ type: 'hello', ticket, v: 1, source: 'device' })
  const ready = await b.next((m) => m.type === 'ready')
  assert.equal(ready.elapsedMs, 0)
  await new Promise((resolve) => setTimeout(resolve, 20))
  let row = await w.sessions.findOne({ _id: ready.sessionId })
  assert.equal(row.toldAt.getTime(), toldAt, 'when the room was told is kept with the session')
  assert.equal(row.paused, false)
  b.send({ type: 'pause' })
  await b.next((m) => m.type === 'status' && m.state === 'paused')
  await new Promise((resolve) => setTimeout(resolve, 20))
  assert.equal((await w.sessions.findOne({ _id: ready.sessionId })).paused, true, 'the Listening badge says paused')
  b.send({ type: 'resume' })
  await b.next((m) => m.type === 'status' && m.state === 'listening')
  b.send({ type: 'handoff' })
  const moving = await b.next((m) => m.type === 'closing')
  assert.equal(moving.reason, 'moving')
  assert.ok(moving.reconnect?.ticket)
  // the provider's last finals are waited for (at most drainMs), then the pipeline ends without a recap
  for (let i = 0; i < 80 && !sink.got.ended.length; i++) await new Promise((resolve) => setTimeout(resolve, 50))
  assert.deepEqual(sink.got.ended, ['moving'], 'no recap: the call goes on after the reload')
  const c = browser(t, a)
  await c.opened
  c.send({ type: 'hello', ticket: moving.reconnect.ticket, v: 1, source: 'device' })
  const again = await c.next((m) => m.type === 'ready')
  assert.equal(again.sessionId, ready.sessionId)
  assert.equal(again.resumed, true)
  row = await w.sessions.findOne({ _id: ready.sessionId })
  assert.equal(row.toldAt.getTime(), toldAt, 'the reconnect ticket carried toldAt')
  assert.deepEqual(Object.keys(row).filter((key) => !SESSION_FIELDS.includes(key)), [])
  c.send({ type: 'end' })
  await c.next((m) => m.type === 'closing')
})

// ---------- the rules of time, on a fake socket and a hand-driven clock ----------
function fakeClient() {
  const client = new EventEmitter()
  client.readyState = 1
  client.bufferedAmount = 0
  client.got = []
  client.send = (data) => { if (typeof data === 'string') client.got.push(JSON.parse(data)) }
  client.close = (code, reason) => { client.readyState = 3; client.closed = { code, reason } }
  client.ping = () => {}
  client.say = (msg) => client.emit('message', Buffer.from(JSON.stringify(msg)), false)
  client.frame = (pcm) => client.emit('message', Buffer.from(encodeMicFrame(pcm)), true)
  return client
}
function fakeStt() {
  const streams = []
  const openStreamFake = (opts) => {
    const stream = { inRate: 16000, written: 0, closed: false, opts, write(pcm) { stream.written += pcm.byteLength; return true }, close() { stream.closed = true } }
    stream.emit = (event) => opts.onEvent(event)
    streams.push(stream)
    return stream
  }
  return { streams, openStream: openStreamFake }
}
function clock(start = Date.parse('2026-11-29T15:00:00Z')) {
  let at = start
  const timers = []
  return {
    now: () => at,
    advance: (ms) => { at += ms },
    setTimer: (fn, ms) => { const h = { fn, ms, at: at + ms }; timers.push(h); return h },
    clearTimer: (h) => { const i = timers.indexOf(h); if (i >= 0) timers.splice(i, 1) },
    setTick: (fn, ms) => { const h = { fn, ms, tick: true }; timers.push(h); return h },
    clearTick: (h) => { const i = timers.indexOf(h); if (i >= 0) timers.splice(i, 1) },
    fire: (ms) => { for (const h of timers.filter((x) => !x.tick && x.ms === ms)) { timers.splice(timers.indexOf(h), 1); h.fn() } },
    minute: async function () { at += 60_000; for (const h of timers.filter((x) => x.tick && x.ms === 60_000)) h.fn(); await flush(8) },
  }
}

async function liveSession(t, { world: worldOpts = {}, config, prepare, allowed } = {}) {
  const c = clock()
  const w = world({ ...worldOpts, now: c.now })
  const stt = fakeStt()
  const sink = recordingSink()
  const client = fakeClient()
  const cfg = config || w.config
  let seq = 0
  const session = createCallSession({
    ...w.sessionDeps, ...(prepare && { prepare }), ...(allowed && { allowed }), config: () => cfg,
    meterFor: ({ binding, prepared, sessionId }) => createListenMeter({ meter: null, cloud: false, io: w.io, allowance: prepared.allowance, config: () => cfg, userId: binding.userId, sessionId, model: prepared.model, price: prepared.price, now: c.now }),
    client, openStream: stt.openStream, pipelineFor: sink.pipelineFor, newId: () => `s${++seq}`,
    now: c.now, setTimer: c.setTimer, clearTimer: c.clearTimer, setTick: c.setTick, clearTick: c.clearTick,
  })
  const { ticket } = await w.tickets.mint({ userId: 'ana', surface: 'call.listen', slateId: 'slate-1' })
  return { w, c, stt, sink, client, session, ticket, cfg }
}
async function goLive(s) {
  s.client.say({ type: 'hello', ticket: s.ticket, v: 1, source: 'device' })
  await flush()
  s.stt.streams[0].emit({ type: 'ready' })
  await flush()
  assert.equal(s.client.got.find((m) => m.type === 'ready')?.type, 'ready')
}
const closingOf = (client) => client.got.find((m) => m.type === 'closing')
const notices = (client) => client.got.filter((m) => m.type === 'notice').map((m) => m.reason)

test('no hello within 5 seconds: closed as denied', async (t) => {
  const s = await liveSession(t)
  s.c.fire(5000)
  await flush()
  assert.equal(closingOf(s.client).reason, 'denied')
  assert.equal(s.client.closed.code, 4401)
  assert.equal(s.stt.streams.length, 0)
})

test('a provider that never comes up: closed as unavailable, and the minute taken is given back', async (t) => {
  const s = await liveSession(t)
  s.client.say({ type: 'hello', ticket: s.ticket, v: 1, source: 'device' })
  await flush()
  const key = usageKeys.user('ana', s.c.now())
  assert.equal((await s.w.io.get(key)).milli, 1000)
  s.c.fire(15000)
  await flush()
  assert.equal(closingOf(s.client).reason, 'unavailable')
  assert.equal((await s.w.io.get(key)).milli, 0, 'nothing was heard: the minute is back')
  assert.equal(await s.w.sessions.countDocuments({}), 0)
})

test('a person whose plan does not include listening is closed with plan, in Cloud\'s words; nothing opens', async (t) => {
  const s = await liveSession(t, { prepare: async () => ({ error: 'plan', code: 'needs-plan' }) })
  s.client.say({ type: 'hello', ticket: s.ticket, v: 1, source: 'device' })
  await flush()
  const closing = closingOf(s.client)
  assert.equal(closing.reason, 'plan')
  assert.match(closing.message, /part of Slatebox Pro and Business/)
  assert.equal(s.client.closed.code, 4402)
  assert.equal(s.stt.streams.length, 0)
  assert.equal(await s.w.sessions.countDocuments({}), 0)
  // the minutes used up: plan too, with the month's words
  const used = await liveSession(t, { prepare: async () => ({ error: 'plan', code: 'allowance-used', plan: 'pro' }) })
  used.client.say({ type: 'hello', ticket: used.ticket, v: 1, source: 'device' })
  await flush()
  assert.match(closingOf(used.client).message, /listening minutes are used up/)
  // the daily budget: budget
  const budget = await liveSession(t, { prepare: async () => ({ error: 'budget', code: 'budget' }) })
  budget.client.say({ type: 'hello', ticket: budget.ticket, v: 1, source: 'device' })
  await flush()
  assert.equal(closingOf(budget.client).reason, 'budget')
})

test('each minute takes a listening minute; the last one is announced; past the allowance it closes with plan', async (t) => {
  const config = liveConfig({ live: { allowances: { proMinutesPerMonth: 3 } } })
  const s = await liveSession(t, { world: { config }, config })
  await goLive(s)
  const key = usageKeys.user('ana', s.c.now())
  assert.equal((await s.w.io.get(key)).milli, 1000, 'the first minute is taken at the start')
  s.stt.streams[0].emit({ type: 'segment', speakerLabel: 'Speaker 1', text: 'Hello.', final: true, t0: 0, t1: 500 })
  await s.c.minute()
  assert.equal((await s.w.io.get(key)).milli, 2000)
  await s.c.minute()
  assert.equal((await s.w.io.get(key)).milli, 3000)
  assert.deepEqual(notices(s.client), ['allowance'])
  assert.equal(s.client.got.filter((m) => m.type === 'status').at(-1).minutesLeft, 0)
  await s.c.minute()
  const closing = closingOf(s.client)
  assert.equal(closing.reason, 'plan')
  assert.match(closing.message, /used up/)
  assert.equal(s.stt.streams[0].closed, true)
  const row = await s.w.sessions.findOne({ _id: 's1' })
  assert.equal(row.minutes, 3)
  assert.equal(row.reason, 'plan')
})

test('a paused minute takes nothing; resuming takes the minute it listens in', async (t) => {
  const s = await liveSession(t)
  await goLive(s)
  const key = usageKeys.user('ana', s.c.now())
  s.client.say({ type: 'pause' })
  await flush()
  s.client.frame(SPEECH)
  assert.equal(s.stt.streams[0].written, 0, 'audio went on while paused')
  await s.c.minute()
  await s.c.minute()
  assert.equal((await s.w.io.get(key)).milli, 1000)
  s.client.say({ type: 'resume' })
  await flush()
  assert.equal((await s.w.io.get(key)).milli, 2000)
  s.client.frame(SPEECH)
  assert.equal(s.stt.streams[0].written, SPEECH.byteLength)
})

test('nobody speaks for 10 minutes: a warning at 9, then the idle stop', async (t) => {
  const s = await liveSession(t)
  await goLive(s)
  for (let i = 0; i < 8; i++) await s.c.minute()
  assert.deepEqual(notices(s.client), [])
  await s.c.minute()
  assert.deepEqual(notices(s.client), ['idle'])
  assert.equal(s.client.got.find((m) => m.type === 'notice').seconds, 60)
  await s.c.minute()
  assert.equal(closingOf(s.client).reason, 'idle')
  assert.equal(s.client.closed.code, 4003)
})

test('speech keeps it going; at 180 minutes it stops, with a warning a minute before', async (t) => {
  const s = await liveSession(t)
  await goLive(s)
  for (let i = 0; i < 178; i++) {
    s.stt.streams[0].emit({ type: 'speech' })
    await s.c.minute()
  }
  assert.ok(!closingOf(s.client))
  assert.deepEqual(notices(s.client), [])
  s.stt.streams[0].emit({ type: 'speech' })
  await s.c.minute()
  assert.deepEqual(notices(s.client), ['limit'])
  s.stt.streams[0].emit({ type: 'speech' })
  await s.c.minute()
  assert.equal(closingOf(s.client).reason, 'limit')
  assert.equal((await s.w.sessions.findOne({ _id: 's1' })).minutes, 180)
})

test('the administrator\'s hold on everything closes a running session at its next minute; a switch closes it blocked', async (t) => {
  const held = liveConfig({ live: { hold: 'all' } })
  let cfg = liveConfig({})
  const s = await liveSession(t, { config: { get limits() { return cfg.limits }, get hold() { return cfg.hold }, get allowances() { return cfg.allowances } } })
  await goLive(s)
  cfg = held
  await s.c.minute()
  assert.equal(closingOf(s.client).reason, 'budget')
  const blocked = await liveSession(t, { allowed: async () => ({ reason: 'blocked', code: 'no-edit' }) })
  await goLive(blocked)
  await blocked.c.minute()
  const closing = closingOf(blocked.client)
  assert.equal(closing.reason, 'blocked')
  assert.match(closing.message, /edit this slate/)
})

test('the provider\'s stream drops: it is opened again with the gap marked, and after too many drops the session ends', async (t) => {
  const s = await liveSession(t)
  await goLive(s)
  s.stt.streams[0].emit({ type: 'closed', unexpected: true, code: 1011 })
  await flush()
  assert.equal(s.stt.streams.length, 2)
  assert.equal(s.client.got.filter((m) => m.type === 'status').at(-1).state, 'reconnecting')
  s.stt.streams[1].emit({ type: 'ready' })
  s.stt.streams[1].emit({ type: 'segment', speakerLabel: null, text: 'Back again.', final: true, t0: 100, t1: 900 })
  await flush()
  assert.equal(s.sink.got.gaps[0].reason, 'provider')
  assert.equal(s.sink.got.segments.at(-1).text, 'Back again.')
  for (let i = 1; i <= 3; i++) {
    s.stt.streams[i].emit({ type: 'closed', unexpected: true, code: 1006 })
    await flush()
    if (s.stt.streams[i + 1]) s.stt.streams[i + 1].emit({ type: 'ready' })
  }
  assert.equal(closingOf(s.client).reason, 'unavailable')
})

test('a server feed (Zoom\'s live audio, a later part) runs the same session with no browser socket', async (t) => {
  const w = world()
  const stt = fakeStt()
  const sink = recordingSink()
  const frames = []
  const ends = []
  const session = createCallSession({
    ...w.sessionDeps, openStream: stt.openStream, pipelineFor: sink.pipelineFor, newId: () => 'feed1',
    binding: { userId: 'ana', slateId: 'slate-1', source: 'zoom.rtms' },
    source: { onFrame: (fn) => frames.push(fn), onEnd: (fn) => ends.push(fn) },
  })
  await flush()
  stt.streams[0].emit({ type: 'ready' })
  await flush()
  assert.equal(session.state(), 'live')
  // 16 kHz in, 16 kHz out; another rate is converted first
  frames[0]({ pcm: new Uint8Array(SPEECH.buffer), rate: 16000 })
  frames[0]({ pcm: new Uint8Array(SPEECH.buffer), rate: 8000 })
  assert.equal(stt.streams[0].written, SPEECH.byteLength * 3)
  stt.streams[0].emit({ type: 'segment', speakerLabel: 'Ana Lopez', text: 'Let us start.', final: true, t0: 0, t1: 800 })
  await session.optout()
  stt.streams[0].emit({ type: 'segment', speakerLabel: 'Ana Lopez', text: 'Private.', final: true, t0: 900, t1: 1200 })
  assert.deepEqual(sink.got.segments.map((s) => [s.source, s.speakerLabel, s.text]), [['zoom.rtms', 'Ana Lopez', 'Let us start.']])
  assert.deepEqual(sink.got.optouts, ['Ana Lopez'], 'without a label, the person who started it')
  ends[0]('ended')
  await session.done
  assert.deepEqual(sink.got.ended, ['ended'])
  assert.equal((await w.sessions.findOne({ _id: 'feed1' })).source, 'zoom.rtms')
})
