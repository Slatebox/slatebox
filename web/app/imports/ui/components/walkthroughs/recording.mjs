// The browser side of a walkthrough, without React: which audio type this browser records, the step
// changes as the presenter moves, a recording cut into upload parts, and parts joined back for the player.
// Pure apart from the MediaRecorder class and btoa/atob it is given (the tests give their own).
import { AUDIO_TYPES, WALKTHROUGH_LIMITS } from '../../../api/common/walkthroughs.mjs'

// Opus first (small and clear), then what Safari records.
const CANDIDATES = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4', 'audio/webm']

/** The type to record in, or null when this browser cannot record audio Slatebox keeps. */
export function recordingType(Recorder = globalThis.MediaRecorder) {
  if (typeof Recorder !== 'function') return null
  if (typeof Recorder.isTypeSupported !== 'function') return 'audio/webm'
  return CANDIDATES.find((type) => Recorder.isTypeSupported(type) && AUDIO_TYPES.includes(type.split(';')[0])) || null
}

/** Whether this browser can record a walkthrough at all (a microphone API and an audio recorder). */
export const canRecord = (nav = globalThis.navigator, Recorder = globalThis.MediaRecorder) =>
  Boolean(nav?.mediaDevices?.getUserMedia && recordingType(Recorder))

/**
 * The step changes of one recording: start(step, now) at 0, then step(step, now) for each move; a move to
 * the step already showing is not a change. → { start, step, marks(), elapsed(now) }
 */
export function createMarks() {
  let begun = null
  const marks = []
  return {
    start(step, now) { begun = now; marks.length = 0; marks.push({ step, at: 0 }) },
    step(step, now) {
      if (begun === null || marks.at(-1)?.step === step) return
      marks.push({ step, at: Math.max(marks.at(-1).at, Math.round(now - begun)) })
    },
    marks: () => marks.slice(0, WALKTHROUGH_LIMITS.maxMarks),
    elapsed: (now) => (begun === null ? 0 : Math.max(0, now - begun)),
    started: () => begun !== null,
  }
}

/** A recording's bytes as base64 upload parts of at most partBytes each. */
export function toParts(bytes, partBytes = WALKTHROUGH_LIMITS.partBytes, encode = globalThis.btoa) {
  const parts = []
  for (let at = 0; at < bytes.byteLength; at += partBytes) {
    const slice = bytes.subarray(at, Math.min(at + partBytes, bytes.byteLength))
    let text = ''
    for (let i = 0; i < slice.length; i += 0x8000) text += String.fromCharCode(...slice.subarray(i, i + 0x8000))
    parts.push(encode(text))
  }
  return parts
}

/** Base64 parts back to one byte array, in order. */
export function fromParts(parts, decode = globalThis.atob) {
  const chunks = parts.map((part) => {
    const text = decode(part)
    const out = new Uint8Array(text.length)
    for (let i = 0; i < text.length; i += 1) out[i] = text.charCodeAt(i)
    return out
  })
  const all = new Uint8Array(chunks.reduce((n, c) => n + c.byteLength, 0))
  let at = 0
  for (const chunk of chunks) { all.set(chunk, at); at += chunk.byteLength }
  return all
}
