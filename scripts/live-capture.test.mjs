// The call's sound in the page (enterprise/client/live/capture.js) and a huddle as a source
// (enterprise/client/live/daily-source.js), on fake media: the mixing graph, a share with no sound,
// the microphone that cannot be had, pausing, and the frames the listen socket takes (20 to 250 ms).
// Run with --import ./scripts/enterprise-resolve.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import {
  CaptureError, DISPLAY_OPTIONS, FRAME_LIMITS_MS, LIVE_FRAME_MS, MIC_CONSTRAINTS, createLiveCapture, frameBytes, micErrorCode, shareErrorCode, tabCaptureSupported,
} from '../enterprise/client/live/capture.js'
import { followHuddle, huddleTracks } from '../enterprise/client/live/daily-source.js'
import { LIMITS, decodeAudioFrame, encodeMicFrame } from '../enterprise/common/live/protocol.mjs'
import { UI_WORDS } from '../enterprise/common/live/words.mjs'
import { WORKLET_URL } from '../web/app/imports/api/common/voice-client.mjs'

// ---------- fake media ----------
let ids = 0
class FakeTrack {
  constructor(kind) {
    this.kind = kind
    this.id = `${kind}-${(ids += 1)}`
    this.readyState = 'live'
    this.listeners = {}
  }

  stop() { this.readyState = 'ended' }
  addEventListener(name, fn) { (this.listeners[name] ||= []).push(fn) }
  fire(name) { for (const fn of this.listeners[name] || []) fn() }
}
class FakeStream {
  constructor(tracks = []) { this.tracks = [...tracks] }
  getTracks() { return [...this.tracks] }
  getAudioTracks() { return this.tracks.filter((t) => t.kind === 'audio') }
  getVideoTracks() { return this.tracks.filter((t) => t.kind === 'video') }
  removeTrack(track) { this.tracks = this.tracks.filter((t) => t !== track) }
}
class FakeNode {
  constructor(name, ctx) {
    this.name = name
    this.ctx = ctx
    this.to = []
    this.gain = { value: 1 }
    ctx.nodes.push(this)
  }

  connect(node) { this.to.push(node); return node }
  disconnect() { this.to = []; this.disconnected = true }
}

function fakeEnv({ display = () => new FakeStream([new FakeTrack('video'), new FakeTrack('audio')]), mic = () => new FakeStream([new FakeTrack('audio')]) } = {}) {
  const calls = []
  const contexts = []
  class AudioContext {
    constructor(opts) {
      this.opts = opts
      this.nodes = []
      this.destination = { name: 'destination' }
      this.modules = []
      this.audioWorklet = { addModule: async (url) => { this.modules.push(url) } }
      contexts.push(this)
    }

    resume() { this.resumed = true; return Promise.resolve() }
    close() { this.closed = true; return Promise.resolve() }
    createGain() { return new FakeNode('gain', this) }
    createMediaStreamSource(stream) { const node = new FakeNode('source', this); node.stream = stream; return node }
  }
  class AudioWorkletNode extends FakeNode {
    constructor(ctx, name, options) {
      super(name, ctx)
      this.options = options
      this.posted = []
      this.port = { onmessage: null, postMessage: (msg) => this.posted.push(msg) }
    }
  }
  const env = {
    AudioContext,
    AudioWorkletNode,
    MediaStream: FakeStream,
    navigator: {
      mediaDevices: {
        getDisplayMedia: (opts) => { calls.push(['display', opts]); return Promise.resolve().then(display) },
        getUserMedia: (opts) => { calls.push(['mic', opts]); return Promise.resolve().then(mic) },
      },
    },
  }
  return { env, calls, contexts }
}

const sources = (ctx) => ctx.nodes.filter((n) => n.name === 'source')
const mixerOf = (ctx) => ctx.nodes.find((n) => n.name === 'gain' && sources(ctx).some((s) => s.to.includes(n)))

test('a call tab and the microphone are mixed into the capture worklet; the picture stops at once', async () => {
  const { env, calls, contexts } = fakeEnv()
  const frames = []
  const capture = createLiveCapture({ mode: 'tab', withMic: true, onFrame: (pcm) => frames.push(pcm), env })
  // the picker is asked for inside the click, before anything is awaited
  assert.deepEqual(calls[0], ['display', DISPLAY_OPTIONS])
  assert.deepEqual(DISPLAY_OPTIONS, { video: true, audio: { suppressLocalAudioPlayback: false }, systemAudio: 'include', selfBrowserSurface: 'exclude', surfaceSwitching: 'include' })
  await capture.ready
  assert.deepEqual(calls[1], ['mic', { audio: MIC_CONSTRAINTS }])
  const ctx = contexts[0]
  assert.equal(ctx.resumed, true)
  assert.deepEqual(ctx.modules, [WORKLET_URL], 'the app\'s own worklet')
  const [tab, mic] = sources(ctx)
  assert.equal(tab.stream.getVideoTracks().length, 0, 'the video track is gone')
  assert.equal(tab.stream.getAudioTracks().length, 1)
  assert.equal(mic.stream.getAudioTracks().length, 1)
  const mixer = mixerOf(ctx)
  assert.ok(mixer, 'both sources feed one mixer')
  assert.ok(tab.to.includes(mixer) && mic.to.includes(mixer))
  assert.deepEqual(capture.inputs(), ['tab:0', 'tab:1'])
  // ready gave 16 kHz: the worklet starts at it, frames of LIVE_FRAME_MS, through a silent sink
  capture.start(16000)
  const worklet = ctx.nodes.find((n) => n.name === 'sb-voice-capture')
  assert.deepEqual(worklet.options.processorOptions, { rate: 16000, frameMs: LIVE_FRAME_MS })
  assert.ok(mixer.to.includes(worklet))
  const sink = worklet.to[0]
  assert.equal(sink.gain.value, 0, 'nothing is played')
  assert.ok(sink.to.includes(ctx.destination))
  // frames go out; paused, none leave the page
  worklet.port.onmessage({ data: { type: 'frame', pcm: new ArrayBuffer(3200) } })
  capture.setPaused(true)
  worklet.port.onmessage({ data: { type: 'frame', pcm: new ArrayBuffer(3200) } })
  capture.setPaused(false)
  worklet.port.onmessage({ data: { type: 'frame', pcm: new ArrayBuffer(3200) } })
  assert.equal(frames.length, 2)
  // a new ready's rate
  capture.start(24000)
  assert.deepEqual(worklet.port.postMessage ? worklet.posted.at(-1) : null, { type: 'rate', rate: 24000 })
  capture.close()
  assert.equal(ctx.closed, true)
  assert.ok(tab.stream.getTracks().every((t) => t.readyState === 'ended'), 'the share is stopped')
  assert.ok(mic.stream.getTracks().every((t) => t.readyState === 'ended'))
})

test('a share with no sound: refused with the words for "Share tab audio", everything stopped', async () => {
  const video = new FakeTrack('video')
  const { env, calls } = fakeEnv({ display: () => new FakeStream([video]) })
  const capture = createLiveCapture({ mode: 'tab', env, onFrame() {} })
  await assert.rejects(capture.ready, (error) => {
    assert.ok(error instanceof CaptureError)
    assert.equal(error.code, 'no-tab-audio')
    assert.equal(error.message, UI_WORDS.noTabAudio)
    assert.match(error.message, /Share tab audio/)
    return true
  })
  assert.equal(video.readyState, 'ended')
  assert.equal(calls.filter(([kind]) => kind === 'mic').length, 0, 'no microphone is asked for')
})

test('the share picker canceled or blocked, and a browser with no tab sharing', async () => {
  const canceled = fakeEnv({ display: () => { throw Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' }) } })
  await assert.rejects(createLiveCapture({ mode: 'tab', env: canceled.env }).ready, { code: 'share-canceled' })
  assert.equal(shareErrorCode({ name: 'NotAllowedError', message: 'Permission denied by system' }), 'share-blocked')
  assert.equal(shareErrorCode({ name: 'NotSupportedError' }), 'tab-unsupported')
  const { env } = fakeEnv()
  delete env.navigator.mediaDevices.getDisplayMedia
  assert.equal(tabCaptureSupported(env), false)
  assert.throws(() => createLiveCapture({ mode: 'tab', env }), { code: 'tab-unsupported' })
})

test('the microphone that cannot be had: a tab goes on without it; mic-only mode says why', async () => {
  const denied = () => { throw Object.assign(new Error('no'), { name: 'NotAllowedError' }) }
  const warned = []
  const tab = fakeEnv({ mic: denied })
  const capture = createLiveCapture({ mode: 'tab', withMic: true, env: tab.env, onWarning: (code) => warned.push(code) })
  await capture.ready
  assert.deepEqual(warned, ['mic-skipped'])
  assert.equal(sources(tab.contexts[0]).length, 1, 'the tab alone')
  const micOnly = fakeEnv({ mic: denied })
  await assert.rejects(createLiveCapture({ mode: 'mic', env: micOnly.env }).ready, { code: 'mic-blocked', message: UI_WORDS.micBlocked })
  assert.equal(micErrorCode({ name: 'NotFoundError' }), 'mic-missing')
  assert.equal(micErrorCode({ name: 'NotReadableError' }), 'mic-busy')
  // microphone only: no share picker
  const plain = fakeEnv()
  await createLiveCapture({ mode: 'mic', env: plain.env }).ready
  assert.deepEqual(plain.calls.map(([kind]) => kind), ['mic'])
  // without the mic box ticked, a tab is the tab alone
  const alone = fakeEnv()
  await createLiveCapture({ mode: 'tab', withMic: false, env: alone.env }).ready
  assert.deepEqual(alone.calls.map(([kind]) => kind), ['display'])
})

test('the person stops sharing the tab: the session is told', async () => {
  const audio = new FakeTrack('audio')
  const { env } = fakeEnv({ display: () => new FakeStream([new FakeTrack('video'), audio]) })
  const ended = []
  const capture = createLiveCapture({ mode: 'tab', withMic: false, env, onEnded: (code) => ended.push(code) })
  await capture.ready
  audio.fire('ended')
  assert.deepEqual(ended, ['tab-ended'])
  capture.close()
  audio.fire('ended')
  assert.deepEqual(ended, ['tab-ended'], 'not after close')
})

test('frame sizes: 20 to 250 ms only, and the socket takes every one', () => {
  assert.ok(LIVE_FRAME_MS >= FRAME_LIMITS_MS.min && LIVE_FRAME_MS <= FRAME_LIMITS_MS.max)
  assert.deepEqual(FRAME_LIMITS_MS, { min: 20, max: 250 })
  for (const ms of [20, LIVE_FRAME_MS, 250]) {
    for (const rate of [16000, 24000]) {
      const bytes = frameBytes(rate, ms)
      assert.ok(bytes <= LIMITS.micFrameBytes, `${ms} ms at ${rate} fits the socket's frame limit`)
      const frame = encodeMicFrame(new Uint8Array(bytes - 1))
      assert.equal(decodeAudioFrame(frame).pcm.byteLength, bytes - 1)
    }
  }
  assert.equal(frameBytes(16000, 100), 3201)
  const { env } = fakeEnv()
  assert.throws(() => createLiveCapture({ mode: 'mic', env, frameMs: 10 }), CaptureError)
  assert.throws(() => createLiveCapture({ mode: 'mic', env, frameMs: 300 }), CaptureError)
  // the worklet's own framer makes frames of exactly that length at 16 kHz
  const sandbox = { globalThis: {} }
  vm.runInNewContext(readFileSync(new URL('../web/app/public/voice/voice-worklet.js', import.meta.url), 'utf8'), sandbox)
  const { Framer } = sandbox.globalThis.SlateboxVoiceAudio
  const framer = new Framer(16000, LIVE_FRAME_MS)
  const out = framer.push(new Float32Array(16000))
  assert.equal(out.length, 10, 'ten 100 ms frames a second')
  assert.equal(out[0].byteLength + 1, frameBytes(16000, LIVE_FRAME_MS))
})

test('a huddle: everyone\'s sound, the person\'s own included, followed as people come and go', async () => {
  const handlers = {}
  const local = new FakeTrack('audio')
  const remote = new FakeTrack('audio')
  let people = {
    local: { local: true, tracks: { audio: { state: 'sendable', persistentTrack: local } } },
    p2: { local: false, tracks: { audio: { state: 'playable', persistentTrack: remote } } },
    p3: { local: false, tracks: { audio: { state: 'off', persistentTrack: null } } },
  }
  const call = { participants: () => people, on: (name, fn) => { (handlers[name] ||= []).push(fn) }, off: (name, fn) => { handlers[name] = (handlers[name] || []).filter((f) => f !== fn) } }
  assert.deepEqual(huddleTracks(call).map((t) => t.id), [local.id, remote.id])
  const { env, contexts } = fakeEnv()
  const capture = createLiveCapture({ mode: 'daily', env })
  const added = []
  const removed = []
  const stop = followHuddle(call, { add: (t) => { added.push(t.id); capture.addTrack(t) }, remove: (id) => { removed.push(id); capture.removeTrack(id) } })
  await capture.ready
  assert.deepEqual(added, [local.id, remote.id])
  assert.equal(sources(contexts[0]).length, 2, 'each track is a source')
  const mixer = mixerOf(contexts[0])
  assert.ok(sources(contexts[0]).every((s) => s.to.includes(mixer)), 'tracks added while the worklet loaded are mixed in')
  // someone joins with their mic on; another leaves
  const third = new FakeTrack('audio')
  people = { local: people.local, p3: { local: false, tracks: { audio: { state: 'playable', persistentTrack: third } } } }
  for (const fn of handlers['participant-left']) fn()
  assert.deepEqual(removed, [remote.id])
  assert.deepEqual(added, [local.id, remote.id, third.id])
  assert.deepEqual(capture.inputs(), [`track:${local.id}`, `track:${third.id}`])
  stop()
  assert.ok(Object.values(handlers).every((list) => list.length === 0), 'no handler left on the call')
  capture.close()
})
