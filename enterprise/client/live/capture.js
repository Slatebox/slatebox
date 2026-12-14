// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The call's sound in the page, for the listen socket: one AudioContext that mixes every source
// into the app's own capture worklet (public/voice/voice-worklet.js, sb-voice-capture), which
// resamples to the rate the socket's ready gave (16 kHz) and posts PCM16 frames of LIVE_FRAME_MS.
// Nothing comes back: listening plays nothing.
//
//   tab    a call in another tab: getDisplayMedia with the tab's sound (the video track is stopped
//          at once). A share with no sound is refused with the words for "Share tab audio". A tab's
//          sound leaves out the person's own voice, so their microphone is mixed in too (withMic,
//          on by default; if it cannot be had, listening goes on with the tab and says so).
//   mic    the person's microphone only (a call on another device, or in a desktop app).
//   daily  a Slatebox huddle: its participants' audio tracks (the local one and every remote one),
//          added and removed as people come and go (addTrack, removeTrack).
//
// Made inside the click that starts listening: the context and the share picker need it (the
// picker is asked for before anything is awaited). Pure apart from the injected env (window by
// default), so scripts/live-capture.test.mjs builds the graph with fake media.
import { WORKLET_URL } from '/imports/api/common/voice-client.mjs'
import { UI_WORDS } from '../../common/live/words.mjs'

// 100 ms frames: within the listen socket's 20 to 250 ms, and a tenth of the messages 20 ms would make
export const LIVE_FRAME_MS = 100
export const FRAME_LIMITS_MS = Object.freeze({ min: 20, max: 250 })
export const CAPTURE_MODES = Object.freeze(['tab', 'mic', 'daily'])

// Chrome and Edge: the current tab is left out of the picker, the person may switch tabs while
// sharing, and the tab's sound keeps playing for them.
export const DISPLAY_OPTIONS = Object.freeze({
  video: true,
  audio: Object.freeze({ suppressLocalAudioPlayback: false }),
  systemAudio: 'include',
  selfBrowserSurface: 'exclude',
  surfaceSwitching: 'include',
})
export const MIC_CONSTRAINTS = Object.freeze({ echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 })

export class CaptureError extends Error {
  constructor(code, message = CAPTURE_WORDS[code] || UI_WORDS.failed) {
    super(message)
    this.name = 'CaptureError'
    this.code = code
  }
}

export const CAPTURE_WORDS = Object.freeze({
  'no-tab-audio': UI_WORDS.noTabAudio,
  'share-canceled': UI_WORDS.shareCanceled,
  'share-blocked': UI_WORDS.shareBlocked,
  'tab-unsupported': UI_WORDS.tabUnsupported,
  'mic-blocked': UI_WORDS.micBlocked,
  'mic-missing': UI_WORDS.micMissing,
  'mic-busy': UI_WORDS.micBusy,
  unsupported: UI_WORDS.unsupported,
  insecure: UI_WORDS.insecure,
  failed: UI_WORDS.failed,
})

/** The bytes of one frame on the socket: its kind byte and PCM16 mono at rate for frameMs. */
export const frameBytes = (rate, frameMs = LIVE_FRAME_MS) => 1 + 2 * Math.round((rate * frameMs) / 1000)

/** A getUserMedia failure → its code. */
export function micErrorCode(error) {
  const name = error?.name || ''
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'mic-blocked'
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'mic-missing'
  if (name === 'NotReadableError' || name === 'AbortError') return 'mic-busy'
  return 'failed'
}

/** A getDisplayMedia failure → its code (Chrome says "by system" when the computer blocks sharing). */
export function shareErrorCode(error) {
  const name = error?.name || ''
  if (name === 'NotAllowedError') return /system/i.test(error?.message || '') ? 'share-blocked' : 'share-canceled';
  if (name === 'SecurityError') return 'share-blocked'
  if (name === 'NotSupportedError' || name === 'TypeError') return 'tab-unsupported'
  if (name === 'AbortError') return 'share-canceled'
  return 'failed'
}

/** Whether this browser can share a tab's sound at all. */
export const tabCaptureSupported = (env = globalThis) => typeof env?.navigator?.mediaDevices?.getDisplayMedia === 'function'
/** Whether this browser can listen at all (an AudioWorklet and a WebSocket), and over https. */
export const listenSupported = (env = globalThis) => typeof env?.AudioWorkletNode === 'function' && typeof env?.WebSocket === 'function' && typeof env?.AudioContext === 'function'
export const secureHere = (env = globalThis) => Boolean(env?.isSecureContext && env?.navigator?.mediaDevices?.getUserMedia)

const stopAll = (stream) => {
  try { stream?.getTracks?.().forEach((t) => t.stop()) } catch { /* stopped */ }
}

/**
 * mode: 'tab' | 'mic' | 'daily'; withMic: mix the microphone in (tab only); tracks: a huddle's
 * audio tracks (daily); onFrame(ArrayBuffer of PCM16 LE); onEnded(code): the share stopped
 * (tab-ended); onWarning(code): listening goes on with less (mic-skipped).
 * → { ready: Promise (the sources are on and the worklet loaded), start(rate), setRate(rate),
 *     setPaused(bool), addTrack(track), removeTrack(trackId), inputs(), close() }
 */
export function createLiveCapture({ mode = 'tab', withMic = true, tracks = [], onFrame, onEnded = () => {}, onWarning = () => {}, env = globalThis, frameMs = LIVE_FRAME_MS } = {}) {
  if (!CAPTURE_MODES.includes(mode)) throw new CaptureError('failed')
  if (!(frameMs >= FRAME_LIMITS_MS.min && frameMs <= FRAME_LIMITS_MS.max)) throw new CaptureError('failed')
  const devices = env.navigator?.mediaDevices
  if (mode === 'tab' && !tabCaptureSupported(env)) throw new CaptureError('tab-unsupported')
  const ctx = new env.AudioContext({ latencyHint: 'interactive' })
  // started in the click: a context made outside one starts suspended
  Promise.resolve(ctx.resume?.()).catch(() => {})
  // the share picker opens now, inside the click (a browser refuses it after an await)
  let display = null
  if (mode === 'tab') {
    try {
      display = Promise.resolve(devices.getDisplayMedia(DISPLAY_OPTIONS))
    } catch (error) {
      display = Promise.reject(error)
    }
  }
  const streams = []
  // inputs: id → { stream, node, kind }
  const inputs = new Map()
  let mixer = null
  let capture = null
  let sink = null
  let closed = false
  let paused = false

  const connectInput = (id, stream, kind) => {
    if (closed || inputs.has(id)) return
    const node = ctx.createMediaStreamSource(stream)
    if (mixer) node.connect(mixer)
    inputs.set(id, { stream, node, kind })
  }

  const ready = (async () => {
    if (mode === 'tab') {
      let shared
      try {
        shared = await display
      } catch (error) {
        throw new CaptureError(shareErrorCode(error))
      }
      if (closed) { stopAll(shared); throw Object.assign(new Error('closed'), { name: 'AbortError' }) }
      // only the sound: the picture is never used, so it stops at once
      for (const track of shared.getVideoTracks?.() || []) {
        try { track.stop() } catch { /* stopped */ }
        try { shared.removeTrack?.(track) } catch { /* gone */ }
      }
      const audio = shared.getAudioTracks?.() || []
      if (!audio.length) {
        stopAll(shared)
        throw new CaptureError('no-tab-audio')
      }
      streams.push(shared)
      for (const track of audio) track.addEventListener?.('ended', () => { if (!closed) onEnded('tab-ended') })
    }
    if (mode === 'mic' || (mode === 'tab' && withMic)) {
      try {
        const mic = await devices.getUserMedia({ audio: MIC_CONSTRAINTS })
        if (closed) { stopAll(mic); throw Object.assign(new Error('closed'), { name: 'AbortError' }) }
        streams.push(mic)
      } catch (error) {
        if (error?.name === 'AbortError' && closed) throw error
        if (mode === 'mic') throw new CaptureError(micErrorCode(error))
        onWarning('mic-skipped')
      }
    }
    await ctx.audioWorklet.addModule(WORKLET_URL)
    if (closed) throw Object.assign(new Error('closed'), { name: 'AbortError' })
    mixer = ctx.createGain()
    mixer.gain.value = 1
    // tracks a huddle added while the worklet loaded
    for (const { node } of inputs.values()) node.connect(mixer)
    streams.forEach((stream, i) => connectInput(`${mode}:${i}`, stream, i === 0 && mode === 'tab' ? 'tab' : 'mic'))
    for (const track of tracks || []) addTrack(track)
  })()

  /** The socket's ready gave the rate: frames start at it. */
  function start(rate) {
    if (closed) return
    if (capture) { setRate(rate); return }
    capture = new env.AudioWorkletNode(ctx, 'sb-voice-capture', {
      numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], processorOptions: { rate, frameMs },
    })
    capture.port.onmessage = (event) => {
      if (closed || paused || event.data?.type !== 'frame') return
      onFrame?.(event.data.pcm)
    }
    // a node is pulled only when it leads to the speakers: through a silent gain (nothing is played)
    sink = ctx.createGain()
    sink.gain.value = 0
    mixer.connect(capture)
    capture.connect(sink)
    sink.connect(ctx.destination)
  }
  function setRate(rate) {
    capture?.port.postMessage({ type: 'rate', rate })
  }
  /** Paused: no frame leaves the page (the server hears nothing either way). */
  function setPaused(value) {
    paused = Boolean(value)
  }
  /** A huddle's audio track (a person joined, or turned their mic on). */
  function addTrack(track) {
    if (!track || track.kind !== 'audio' || closed) return
    const Stream = env.MediaStream
    connectInput(`track:${track.id}`, new Stream([track]), 'daily')
  }
  function removeTrack(trackId) {
    const input = inputs.get(`track:${trackId}`)
    if (!input) return
    try { input.node.disconnect() } catch { /* disconnected */ }
    inputs.delete(`track:${trackId}`)
  }

  function close() {
    if (closed) return
    closed = true
    // a share still being picked is stopped once it comes
    display?.then((shared) => stopAll(shared), () => {})
    for (const stream of streams) stopAll(stream)
    for (const { node } of inputs.values()) try { node.disconnect() } catch { /* disconnected */ }
    inputs.clear()
    for (const node of [mixer, capture, sink]) try { node?.disconnect() } catch { /* disconnected */ }
    if (capture) capture.port.onmessage = null
    Promise.resolve(ctx.close?.()).catch(() => {})
  }

  return { ready, start, setRate, setPaused, addTrack, removeTrack, inputs: () => [...inputs.keys()], close, context: ctx }
}
