// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// PCM16 little-endian mono helpers for the speech-to-text adapters: how long a stretch is, a rate
// change (a source at 16 kHz into a provider that takes 24 kHz), a WAV wrapper for an HTTP upload and
// how loud a stretch is (an operator's Whisper server makes words up from silence). Pure.

/** Milliseconds of PCM16 mono audio in a number of bytes at a rate. */
export const pcmMs = (bytes, rate) => (rate > 0 ? (bytes / 2) * 1000 / rate : 0)

const samplesOf = (bytes) => new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2))
const aligned = (bytes) => (bytes.byteOffset % 2 === 0 ? bytes : new Uint8Array(bytes))

/**
 * The same audio at another rate, by linear interpolation (good enough for speech to text).
 * pcm: Uint8Array of PCM16 LE. → Uint8Array
 */
export function resample(pcm, fromRate, toRate) {
  if (!fromRate || !toRate || fromRate === toRate || !pcm?.byteLength) return pcm
  const input = samplesOf(aligned(pcm))
  const outLength = Math.max(1, Math.round(input.length * toRate / fromRate))
  const out = new Int16Array(outLength)
  const step = (input.length - 1) / Math.max(1, outLength - 1)
  for (let i = 0; i < outLength; i++) {
    const at = i * step
    const left = Math.floor(at)
    const right = Math.min(input.length - 1, left + 1)
    const frac = at - left
    out[i] = Math.round(input[left] * (1 - frac) + input[right] * frac)
  }
  return new Uint8Array(out.buffer)
}

/** How loud a stretch is: the root mean square of its samples, 0 to 32768. */
export function rms(pcm) {
  if (!pcm?.byteLength) return 0
  const samples = samplesOf(aligned(pcm))
  let sum = 0
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i]
  return Math.sqrt(sum / Math.max(1, samples.length))
}

/** PCM16 mono as a WAV file's bytes. → Uint8Array */
export function wav(pcm, rate) {
  const data = pcm.byteLength
  const out = new Uint8Array(44 + data)
  const view = new DataView(out.buffer)
  const ascii = (at, text) => { for (let i = 0; i < text.length; i++) out[at + i] = text.charCodeAt(i) }
  ascii(0, 'RIFF')
  view.setUint32(4, 36 + data, true)
  ascii(8, 'WAVE')
  ascii(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, rate, true)
  view.setUint32(28, rate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  ascii(36, 'data')
  view.setUint32(40, data, true)
  out.set(pcm, 44)
  return out
}

/** Several PCM chunks as one. */
export function concat(chunks) {
  const total = chunks.reduce((n, c) => n + c.byteLength, 0)
  const out = new Uint8Array(total)
  let at = 0
  for (const c of chunks) { out.set(c, at); at += c.byteLength }
  return out
}

/** Base64 of bytes, with or without Node's Buffer. */
export function base64(bytes) {
  if (typeof Buffer !== 'undefined') return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64')
  let s = ''
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i])
  return btoa(s)
}

/**
 * The header a provider takes its key in. auth: the route's { style: 'header', name, prefix? }, else
 * the adapter's own default. A key never goes in a URL.
 */
export function keyHeaders(auth, apiKey, fallback) {
  const a = auth && auth.style === 'header' && typeof auth.name === 'string' ? auth : fallback
  return { [a.name]: `${a.prefix ?? ''}${apiKey}` }
}
