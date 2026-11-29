// Zoom's Realtime Media Streams over the WebSocket protocol (enterprise/server/live/zoom/rtms.mjs),
// against a fake Zoom: a real local signaling and media WebSocket server. The handshakes carry the
// HMAC-SHA256 signature of client id, meeting UUID and stream id; the media handshake asks for audio
// only (L16, 16 kHz, mono, the mixed stream); keep-alives are answered on both sockets; audio packets
// become PCM frames with the speaker's Zoom name; Zoom's stop ends the stream as stopped and a socket
// that drops ends it as dropped, and a CallSession fed by it marks the gap on the slate.
// Run with --import ./scripts/enterprise-resolve.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { createRequire } from 'node:module'
import { RTMS, RTMS_AUDIO, createRtmsSource, firstUrl, rtmsSignature } from '../enterprise/server/live/zoom/rtms.mjs'
import { createCallSession } from '../enterprise/server/live/session.mjs'
import { liveConfig } from '../enterprise/live/config.mjs'

const WebSocket = createRequire(new URL('../web/app/package.json', import.meta.url))('ws')
const { WebSocketServer } = WebSocket

const APP = { clientId: 'zoomClient', clientSecret: 'zoomSecret' }
const MEETING = 'mtg/UUID+1=='
const STREAM = 'stream-1'
const until = async (fn, ms = 3000) => {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const value = fn()
    if (value) return value
    await new Promise((r) => setTimeout(r, 10))
  }
  throw new Error('timed out')
}

// A fake Zoom: one server for signaling and media (paths /sig and /media), recording what it got.
async function fakeZoom({ refuseSignaling = false } = {}) {
  const wss = new WebSocketServer({ port: 0, host: '127.0.0.1' })
  await new Promise((r) => wss.on('listening', r))
  const base = `ws://127.0.0.1:${wss.address().port}`
  const zoom = { base, signaling: null, media: null, got: { signaling: [], media: [] }, close: () => new Promise((r) => { for (const c of wss.clients) c.terminate(); wss.close(() => r()) }) }
  wss.on('connection', (ws, req) => {
    const which = req.url.startsWith('/media') ? 'media' : 'signaling'
    zoom[which] = ws
    ws.on('message', (data) => {
      const msg = JSON.parse(data.toString())
      zoom.got[which].push(msg)
      if (which === 'signaling' && msg.msg_type === RTMS.signalingHandshake) {
        ws.send(JSON.stringify(refuseSignaling
          ? { msg_type: RTMS.signalingAnswer, status_code: 3 }
          : { msg_type: RTMS.signalingAnswer, protocol_version: 1, status_code: 0, media_server: { server_urls: { audio: `${base}/media`, all: `${base}/media` } } }))
      }
      if (which === 'media' && msg.msg_type === RTMS.mediaHandshake) ws.send(JSON.stringify({ msg_type: RTMS.mediaAnswer, protocol_version: 1, status_code: 0 }))
    })
  })
  return zoom
}

const connect = (url) => new WebSocket(url)
const pcm = (samples, value = 1000) => {
  const b = Buffer.alloc(samples * 2)
  for (let i = 0; i < samples; i += 1) b.writeInt16LE(value, i * 2)
  return b
}
const audioPacket = (name, buffer) => JSON.stringify({ msg_type: RTMS.audio, content: { user_id: 16778240, user_name: name, data: buffer.toString('base64'), timestamp: Date.now() } })

test('the signature is HMAC-SHA256(client secret, client id,meeting UUID,stream id)', () => {
  const expected = createHmac('sha256', APP.clientSecret).update(`${APP.clientId},${MEETING},${STREAM}`).digest('hex')
  assert.equal(rtmsSignature({ ...APP, meetingUuid: MEETING, streamId: STREAM }), expected)
  assert.equal(firstUrl('wss://a.zoom.us/x, wss://b.zoom.us/y'), 'wss://a.zoom.us/x')
  assert.equal(firstUrl(['https://not-ws', 'wss://c.zoom.us/z']), 'wss://c.zoom.us/z')
  assert.equal(firstUrl('nonsense'), null)
})

test('handshakes, audio-only media, keep-alives, audio frames with names, then Zoom stops it', async () => {
  const zoom = await fakeZoom()
  const source = createRtmsSource({ connect, ...APP, meetingUuid: MEETING, streamId: STREAM, serverUrls: `${zoom.base}/sig`, sequence: 7 })
  const frames = []
  const ends = []
  source.onFrame((f) => frames.push(f))
  source.onEnd((reason) => ends.push(reason))
  await source.start()
  assert.equal(source.state(), 'streaming')
  const signature = rtmsSignature({ ...APP, meetingUuid: MEETING, streamId: STREAM })
  // 1: the signaling handshake
  assert.deepEqual(zoom.got.signaling[0], { msg_type: 1, protocol_version: 1, sequence: 7, meeting_uuid: MEETING, rtms_stream_id: STREAM, signature })
  // 3: audio only, L16 16 kHz mono, the mixed stream
  const media = zoom.got.media[0]
  assert.equal(media.msg_type, 3)
  assert.equal(media.signature, signature)
  assert.equal(media.media_type, 1)
  assert.deepEqual(Object.keys(media.media_params), ['audio'])
  assert.deepEqual(media.media_params.audio, { ...RTMS_AUDIO })
  assert.deepEqual([media.media_params.audio.codec, media.media_params.audio.sample_rate, media.media_params.audio.channel], [1, 1, 1])
  // 7: client ready on signaling, once the media answered
  await until(() => zoom.got.signaling.find((m) => m.msg_type === RTMS.clientReady))
  assert.deepEqual(zoom.got.signaling.find((m) => m.msg_type === RTMS.clientReady), { msg_type: 7, rtms_stream_id: STREAM })
  // keep-alive 12 → 13 on both sockets
  zoom.signaling.send(JSON.stringify({ msg_type: RTMS.keepAlive, timestamp: 111 }))
  zoom.media.send(JSON.stringify({ msg_type: RTMS.keepAlive, timestamp: 222 }))
  await until(() => zoom.got.signaling.some((m) => m.msg_type === 13) && zoom.got.media.some((m) => m.msg_type === 13))
  assert.equal(zoom.got.signaling.find((m) => m.msg_type === 13).timestamp, 111)
  assert.equal(zoom.got.media.find((m) => m.msg_type === 13).timestamp, 222)
  // 14: audio, as PCM frames with the speaker's name
  zoom.media.send(audioPacket('Priya Shah', pcm(320)))
  zoom.media.send(audioPacket('Ben', pcm(160, -5)))
  await until(() => frames.length === 2)
  assert.equal(frames[0].rate, 16000)
  assert.equal(frames[0].speaker, 'Priya Shah')
  assert.equal(frames[0].pcm.length, 640)
  assert.equal(frames[0].pcm.readInt16LE(0), 1000)
  assert.equal(frames[1].speaker, 'Ben')
  // a broken packet is skipped, not a crash
  zoom.media.send(JSON.stringify({ msg_type: RTMS.audio, content: { data: 'AQ', user_name: 'X' } }))
  zoom.media.send('not json')
  // Zoom stops the stream (stream state terminated)
  zoom.signaling.send(JSON.stringify({ msg_type: RTMS.streamState, rtms_stream_id: STREAM, state: 4, reason: 6 }))
  await until(() => ends.length)
  assert.deepEqual(ends, ['stopped'])
  assert.equal(frames.length, 2)
  await zoom.close()
})

test('a refused handshake rejects start; a socket that drops ends the stream as dropped', async () => {
  const refusing = await fakeZoom({ refuseSignaling: true })
  const refused = createRtmsSource({ connect, ...APP, meetingUuid: MEETING, streamId: STREAM, serverUrls: `${refusing.base}/sig` })
  await assert.rejects(refused.start(), (error) => error.code === 'refused')
  await refusing.close()

  const zoom = await fakeZoom()
  const source = createRtmsSource({ connect, ...APP, meetingUuid: MEETING, streamId: STREAM, serverUrls: `${zoom.base}/sig` })
  const ends = []
  source.onEnd((reason) => ends.push(reason))
  await source.start()
  zoom.media.terminate()
  await until(() => ends.length)
  assert.deepEqual(ends, ['dropped'])
  await zoom.close()
  // no app, no address: it does not start
  await assert.rejects(createRtmsSource({ connect, clientId: '', clientSecret: '', meetingUuid: MEETING, streamId: STREAM, serverUrls: 'wss://x.zoom.us' }).start())
})

test('a CallSession fed by the stream: segments named by who Zoom said was talking, and a drop marks the gap', async () => {
  const zoom = await fakeZoom()
  const source = createRtmsSource({ connect, ...APP, meetingUuid: MEETING, streamId: STREAM, serverUrls: `${zoom.base}/sig` })
  await source.start()
  // a fake speech-to-text stream: each 0.1 s of audio is "heard" as a final line at that audio time
  let sttEvents = null
  let written = 0
  const stream = {
    inRate: 16000,
    write(bytes) {
      const t0 = Math.round((written / 2 / 16000) * 1000)
      written += bytes.length
      const t1 = Math.round((written / 2 / 16000) * 1000)
      sttEvents({ type: 'segment', text: `line at ${t0}`, final: true, t0, t1, speakerLabel: 'Speaker 1' })
      return true
    },
    close() { sttEvents?.({ type: 'closed', unexpected: false }) },
    state: () => 'ready',
  }
  const sink = { segments: [], gaps: [], ended: null }
  const session = createCallSession({
    binding: { userId: 'ana', slateId: 'slate1', source: 'zoom.rtms', toldAt: Date.now() },
    source,
    endsWithSource: false,
    redeem: async () => null,
    prepare: async () => ({ protocol: 'deepgram-listen', connection: {}, model: 'nova-3', provider: 'deepgram', allowance: null, plan: 'self-host', orgId: null, slate: { id: 'slate1', shareId: 'share1' }, starterName: 'Ana Lima', retentionDays: 0 }),
    meterFor: () => ({ start: async () => ({ ok: true }), tick: async () => ({ ok: true, leftMinutes: null }), rest: async () => ({ ok: true }), resume: async () => ({ ok: true }), end: async () => ({ ok: true }), heard() {}, minutes: () => 0, costMicros: () => 0, leftMinutes: () => null }),
    openStream: ({ onEvent }) => {
      sttEvents = onEvent
      Promise.resolve().then(() => onEvent({ type: 'ready' }))
      return stream
    },
    pipelineFor: () => ({
      segment: (seg) => sink.segments.push(seg), gap: (g) => { sink.gaps.push(g) }, instruct: async () => ({}), optout() {}, undo: async () => ({}), end: async ({ reason }) => { sink.ended = reason }, windows: () => 0,
    }),
    mintReconnect: async () => 'ticket',
    handOff: async ({ resume }) => { sink.handedOff = resume },
    config: () => liveConfig({}),
    newId: (() => { let n = 0; return () => `id${(n += 1)}` })(),
    log: { warn() {}, error() {}, info() {} },
  })
  await until(() => session.state() === 'live')
  // Priya talks for 0.2 s, then Ben for 0.1 s: each line is Priya's or Ben's, not "Speaker 1"
  zoom.media.send(audioPacket('Priya Shah', pcm(1600)))
  zoom.media.send(audioPacket('Priya Shah', pcm(1600)))
  zoom.media.send(audioPacket('Ben', pcm(1600)))
  await until(() => sink.segments.length === 3)
  assert.deepEqual(sink.segments.map((s) => s.speakerLabel), ['Priya Shah', 'Priya Shah', 'Ben'])
  assert.ok(sink.segments.every((s) => s.source === 'zoom.rtms'))
  // the stream drops: the gap is marked as a note, then the call is handed on (no recap)
  zoom.media.terminate()
  await until(() => source.state() === 'ended')
  await session.markGap({ reason: 'dropped', timeZone: 'America/New_York' })
  await session.moving()
  await session.done
  assert.equal(sink.gaps.length, 1)
  assert.equal(sink.gaps[0].note, true)
  assert.equal(sink.gaps[0].timeZone, 'America/New_York')
  assert.equal(sink.ended, 'moving')
  assert.equal(sink.handedOff.sessionId, session.id)
  await zoom.close()
})
