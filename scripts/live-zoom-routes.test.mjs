// Zoom's webhooks into Slatebox Live (enterprise/server/live/zoom/routes.mjs and receiver.mjs): every
// request checked first (401 unsigned), answered 200 before any work, each event once; rtms_started
// starts a session only for a meeting the side panel made waiting, as that person and slate, and only
// with listening inside Zoom on; rtms_stopped ends it (the recap); a pause hands it on; a drop marks a
// gap; app_deauthorized deletes that Zoom user's connection, waiting streams and Zoom transcripts, and
// records it. Over in-memory collections and an in-memory Zoom. Run with --import ./scripts/enterprise-resolve.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { zoomRoutes, ZOOM_PATHS, PANEL_HEADERS } from '../enterprise/server/live/zoom/routes.mjs'
import { zoomSignatureOf } from '../enterprise/server/live/zoom/verify.mjs'
import { createZoomReceiver } from '../enterprise/server/live/zoom/receiver.mjs'
import { createZoomEvents, createZoomLinks, createZoomStreams } from '../enterprise/server/live/zoom/streams.mjs'
import { RTMS } from '../enterprise/server/live/zoom/rtms.mjs'
import { liveConfig } from '../enterprise/live/config.mjs'
import { createMemoryCollection } from './fakes/mongo-memory.mjs'

const SECRET = 'webhook-secret'
const APP = { clientId: 'cid', clientSecret: 'csecret', webhookSecret: SECRET }
const MEETING = 'meet/uuid=='
const until = async (fn, ms = 2000) => {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const v = await fn()
    if (v) return v
    await new Promise((r) => setTimeout(r, 5))
  }
  throw new Error('timed out')
}

// An in-memory Zoom: each socket answers the handshakes at once.
function memoryZoom() {
  const sockets = []
  const connect = (url) => {
    const ws = new EventEmitter()
    ws.readyState = 1
    ws.url = url
    ws.sent = []
    ws.send = (text) => {
      const msg = JSON.parse(text)
      ws.sent.push(msg)
      if (msg.msg_type === RTMS.signalingHandshake) setImmediate(() => ws.emit('message', JSON.stringify({ msg_type: 2, status_code: 0, media_server: { server_urls: { audio: 'wss://media.zoom.us/a' } } })))
      if (msg.msg_type === RTMS.mediaHandshake) setImmediate(() => ws.emit('message', JSON.stringify({ msg_type: 4, status_code: 0 })))
    }
    ws.close = () => { if (ws.readyState === 1) { ws.readyState = 3; setImmediate(() => ws.emit('close')) } }
    ws.drop = () => { ws.readyState = 3; ws.emit('close') }
    sockets.push(ws)
    setImmediate(() => ws.emit('open'))
    return ws
  }
  return { connect, sockets }
}

function rig({ rtms = true } = {}) {
  const config = liveConfig({ live: { zoom: { rtms, panel: rtms } } })
  const streams = createZoomStreams(createMemoryCollection('liveZoomStreams'))
  const links = createZoomLinks(createMemoryCollection('liveZoomLinks'))
  const events = createZoomEvents(createMemoryCollection('liveZoomEvents'))
  const zoom = memoryZoom()
  const sessions = []
  const disconnected = []
  const forgotten = []
  const audited = []
  const receiver = createZoomReceiver({
    streams, links, config: () => config, app: async () => APP, connect: zoom.connect,
    startSession: ({ binding, source, handOff, onReport }) => {
      let resolveDone
      const s = {
        id: binding.resume?.sessionId || `sess${sessions.length + 1}`, binding, source, ended: null, gaps: [],
        done: new Promise((r) => { resolveDone = r }),
        end: async () => { s.ended = 'ended'; resolveDone({ reason: 'ended' }) },
        close: async (reason) => { s.ended = reason; resolveDone({ reason }) },
        moving: async () => { await handOff({ binding, resume: { sessionId: s.id, elapsedMs: 42_000 } }); s.ended = 'moving'; resolveDone({ reason: 'moving' }) },
        markGap: async (g) => { s.gaps.push(g) },
      }
      onReport({ state: 'listening', minutesLeft: 30, speakers: [{ label: 'Priya', out: false }] })
      sessions.push(s)
      return s
    },
    disconnect: async (userIds) => { disconnected.push(...userIds); return { disconnected: userIds.length } },
    forgetZoomCalls: async (userIds) => { forgotten.push(...userIds); return 1 },
    audit: { zoomDeauthorized: (entry) => audited.push(entry) },
    timing: { pollMs: 20, settleMs: 100, forgetAgainMs: 30 },
    // the receiver's polls never hold the test process open
    clock: { now: Date.now, setTimeout, clearInterval, setInterval: (fn, ms) => { const timer = setInterval(fn, ms); timer.unref?.(); return timer } },
    log: { info() {}, warn() {}, error() {} },
  })
  const later = []
  const logs = []
  const [events_, panel] = zoomRoutes({ secret: async () => SECRET, events, receiver: () => receiver, later: (fn) => later.push(fn), log: (e) => logs.push(e) })
  return { config, streams, links, events, zoom, sessions, disconnected, forgotten, audited, receiver, later, logs, route: events_, panel }
}

function request(body, { secret = SECRET, at = Date.now() } = {}) {
  const raw = Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))
  const ts = String(Math.floor(at / 1000))
  return { rawBody: raw, headers: { 'x-zm-request-timestamp': ts, 'x-zm-signature': zoomSignatureOf(secret, ts, raw) } }
}
function response() {
  const res = { statusCode: null, body: undefined, headers: {}, ended: false }
  res.status = (code) => { res.statusCode = code; return res }
  res.json = (body) => { res.body = body; res.ended = true; return res }
  res.end = () => { res.ended = true; return res }
  res.setHeader = (k, v) => { res.headers[k] = v }
  return res
}
const send = async (r, body, options) => {
  const res = response()
  await r.route.handler(request(body, options), res)
  return res
}
const runLater = async (r) => {
  while (r.later.length) await r.later.shift()()
}
// Zoom names who started the stream (operator_id): the Zoom user who opened the panel (the row's zoomUserId)
const started = (extra = {}) => ({ event: 'meeting.rtms_started', event_ts: Date.now(), payload: { meeting_uuid: MEETING, operator_id: 'zoomAna', rtms_stream_id: 'st1', server_urls: 'wss://sig.zoom.us/s', ...extra } })
const arm = (r, userId = 'ana') => r.streams.arm({ meetingUuid: MEETING, userId, slateId: 'slate1', shareId: 'share1', toldAt: Date.now(), timeZone: 'Europe/Berlin', starterName: 'Ana', zoomUserId: 'zoomAna', plan: 'pro' })

test('unsigned requests get 401; url_validation is answered; events get 200 before any work', async () => {
  const r = rig()
  assert.equal(r.route.path, ZOOM_PATHS.events)
  const unsigned = response()
  await r.route.handler({ rawBody: Buffer.from('{}'), headers: {} }, unsigned)
  assert.equal(unsigned.statusCode, 401)
  assert.equal((await send(r, started(), { secret: 'wrong' })).statusCode, 401)
  const v = await send(r, { event: 'endpoint.url_validation', payload: { plainToken: 'abc123' } })
  assert.equal(v.statusCode, 200)
  assert.equal(v.body.plainToken, 'abc123')
  assert.match(v.body.encryptedToken, /^[0-9a-f]{64}$/)
  await arm(r)
  const res = await send(r, started())
  // answered, and nothing done yet: the work waits for after the answer
  assert.equal(res.statusCode, 200)
  assert.equal(res.ended, true)
  assert.equal(r.sessions.length, 0)
  assert.equal(r.later.length, 1)
  await runLater(r)
  await until(() => r.sessions.length === 1)
})

test('each event is handled once (Zoom\'s retries are dropped)', async () => {
  const r = rig()
  await arm(r)
  const body = started()
  await send(r, body)
  await send(r, body)
  assert.equal(r.later.length, 1)
  await runLater(r)
  await until(() => r.sessions.length === 1)
})

test('rtms_started with no waiting meeting, or with listening inside Zoom off, is ignored', async () => {
  const r = rig()
  await send(r, started())
  await runLater(r)
  assert.equal(r.sessions.length, 0)
  assert.equal(r.logs.find((e) => e.kind === 'zoom_handled').reason, 'no-row')
  const off = rig({ rtms: false })
  await arm(off)
  await send(off, started())
  await runLater(off)
  assert.equal(off.sessions.length, 0)
  assert.equal(off.zoom.sockets.length, 0)
  assert.equal((await off.streams.get(MEETING)).state, 'pending')
})

test('a stream someone else started in the meeting (another operator, or none named) never takes the waiting row', async () => {
  const r = rig()
  await arm(r)
  await send(r, started({ operator_id: 'zoomMallory' }))
  await send(r, started({ operator_id: undefined, rtms_stream_id: 'st9' }))
  await runLater(r)
  assert.equal(r.sessions.length, 0)
  assert.equal(r.zoom.sockets.length, 0)
  assert.equal((await r.streams.get(MEETING)).state, 'pending', 'the row still waits for its own Zoom user')
})

test('with a waiting meeting it starts a session as that person, on that slate, from Zoom', async () => {
  const r = rig()
  await arm(r)
  await send(r, started())
  await runLater(r)
  const s = await until(() => r.sessions[0])
  assert.equal(s.binding.userId, 'ana')
  assert.equal(s.binding.slateId, 'slate1')
  assert.equal(s.binding.source, 'zoom.rtms')
  const row = await r.streams.get(MEETING)
  assert.equal(row.state, 'running')
  assert.equal(row.streamId, 'st1')
  // the signaling socket went to Zoom's address with the signed handshake
  assert.equal(r.zoom.sockets[0].url, 'wss://sig.zoom.us/s')
  assert.match(r.zoom.sockets[0].sent[0].signature, /^[0-9a-f]{64}$/)
  // the panel's view: labels and counts only
  await until(async () => (await r.streams.get(MEETING)).view.speakers?.length)
  assert.deepEqual((await r.streams.get(MEETING)).view.speakers, [{ label: 'Priya', out: false }])
  // another rtms_started for the meeting while it runs starts nothing more
  await send(r, started({ rtms_stream_id: 'st2' }))
  await runLater(r)
  assert.equal(r.sessions.length, 1)
})

test('rtms_stopped ends the call (the recap runs), and the meeting is ended', async () => {
  const r = rig()
  await arm(r)
  await send(r, started())
  await runLater(r)
  const s = await until(() => r.sessions[0])
  await send(r, { event: 'meeting.rtms_stopped', event_ts: Date.now(), payload: { meeting_uuid: MEETING, rtms_stream_id: 'st1' } })
  await runLater(r)
  await until(() => s.ended === 'ended')
  await until(async () => (await r.streams.get(MEETING)).state === 'ended')
  assert.equal(r.receiver.running(), 0)
})

test('the panel\'s pause hands the call on; Start again carries the same session on', async () => {
  const r = rig()
  await arm(r)
  await send(r, started())
  await runLater(r)
  const s = await until(() => r.sessions[0])
  assert.equal(await r.streams.ask(MEETING, 'pause', { userId: 'ana' }), true)
  await until(() => s.ended === 'moving')
  const row = await until(async () => { const x = await r.streams.get(MEETING); return x.state === 'pending' ? x : null })
  assert.deepEqual(row.resume, { sessionId: s.id, elapsedMs: 42_000 })
  // Zoom's own stop after a pause stays a pause
  assert.equal((await r.streams.get(MEETING)).intent, null)
  // Start listening again: the same session, resumed
  await arm(r)
  await send(r, started({ rtms_stream_id: 'st3' }))
  await runLater(r)
  const again = await until(() => r.sessions[1])
  assert.equal(again.binding.resume.sessionId, s.id)
})

test('a dropped stream marks a gap (in the panel\'s time zone) and hands the call on', async () => {
  const r = rig()
  await arm(r)
  await send(r, started())
  await runLater(r)
  const s = await until(() => r.sessions[0])
  await until(() => r.zoom.sockets.length === 2)
  r.zoom.sockets[1].drop()
  await until(() => s.ended === 'moving')
  assert.deepEqual(s.gaps, [{ reason: 'dropped', timeZone: 'Europe/Berlin' }])
  const row = await r.streams.get(MEETING)
  assert.equal(row.state, 'pending')
  assert.equal(row.view.gap, true)
})

test('app_deauthorized deletes that Zoom user\'s connection, streams and Zoom transcripts, and records it', async () => {
  const r = rig()
  await r.links.link('zoomUser1', 'ana', 'acct1')
  await r.links.link('zoomUser1', 'ana2')
  await r.links.link('zoomUser2', 'ben')
  await arm(r)
  await send(r, { event: 'app_deauthorized', event_ts: Date.now(), payload: { account_id: 'acct1', user_id: 'zoomUser1', deauthorization_time: '2026-11-29T15:00:00Z', client_id: 'cid' } })
  await runLater(r)
  assert.deepEqual(r.disconnected.sort(), ['ana', 'ana2'])
  assert.deepEqual(r.forgotten.sort(), ['ana', 'ana2'])
  assert.equal(await r.streams.get(MEETING), null)
  assert.deepEqual(await r.links.usersOf('zoomUser1'), [])
  assert.deepEqual(await r.links.usersOf('zoomUser2'), ['ben'])
  assert.equal(r.audited.length, 2)
  assert.deepEqual(r.audited.map((e) => e.actor.userId).sort(), ['ana', 'ana2'])
})

test('app_deauthorized ends a running stream first, with no recap, then deletes, and deletes again later', async () => {
  const r = rig()
  await r.links.link('zoomAna', 'ana')
  await arm(r)
  await send(r, started())
  await runLater(r)
  const s = await until(() => r.sessions[0])
  const order = []
  const forget = r.forgotten
  const push = forget.push.bind(forget)
  forget.push = (...ids) => { order.push(`forget:${s.ended}`); return push(...ids) }
  await send(r, { event: 'app_deauthorized', event_ts: Date.now(), payload: { user_id: 'zoomAna' } })
  await runLater(r)
  assert.equal(s.ended, 'blocked', 'closed with a reason that adds no recap')
  assert.equal(order[0], 'forget:blocked', 'the stream had ended before anything was deleted')
  // once more, for what another server's stream wrote while it ended
  await until(() => r.forgotten.length === 2, 1000)
  assert.equal(r.receiver.running(), 0)
})

test('the panel page gets the headers Zoom requires, then the app\'s own page', () => {
  const r = rig()
  assert.equal(r.panel.method, 'GET')
  assert.equal(r.panel.path, '/zoom/panel')
  const res = response()
  let passed = false
  r.panel.handler({}, res, () => { passed = true })
  assert.equal(passed, true)
  for (const name of ['Strict-Transport-Security', 'X-Content-Type-Options', 'Content-Security-Policy', 'Referrer-Policy']) assert.ok(res.headers[name], name)
  assert.match(res.headers['Content-Security-Policy'], /appssdk\.zoom\.us/)
  assert.equal(res.headers['X-Content-Type-Options'], 'nosniff')
  assert.deepEqual(Object.keys(PANEL_HEADERS).sort(), Object.keys(res.headers).sort())
})
