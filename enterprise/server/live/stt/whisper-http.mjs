// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// An operator's own Whisper server (any OpenAI-compatible POST /audio/transcriptions) as a listening
// adapter. It does not stream: the stream (index.mjs) gathers CHUNK_MS of audio, skips a chunk that is
// only silence (Whisper makes words up from silence), and posts each one as a WAV file through the
// endpoint rules of the server's level (endpoint-policy.mjs, as every connection is). Each answer is
// one final segment for its chunk; there is no diarization. Pure: requests out, events in.
import { keyHeaders, wav } from './pcm.mjs'

export const PROTOCOL = 'whisper-http'
export const TRANSPORT = 'http'
export const IN_RATE = 16000
export const CHUNK_MS = 10_000
// the quietest a chunk may be and still be sent (RMS of PCM16): below it, nobody spoke
export const SILENCE_RMS = 120
// the shortest tail worth sending when the stream ends
export const MIN_TAIL_MS = 1000
const AUTH = Object.freeze({ style: 'header', name: 'Authorization', prefix: 'Bearer ' })

const BOUNDARY_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789'

/**
 * The request for one chunk: { url, init } for fetch. A multipart form with the WAV file and the
 * bound model; the key, when the operator set one, in the Authorization header.
 */
export function request({ baseUrl, apiKey = null, model, auth = null, pcm, rate = IN_RATE, random = Math.random }) {
  const url = `${String(baseUrl).replace(/\/+$/, '')}/audio/transcriptions`
  let boundary = 'slatebox-'
  for (let i = 0; i < 24; i++) boundary += BOUNDARY_CHARS[Math.floor(random() * BOUNDARY_CHARS.length)]
  const enc = new TextEncoder()
  const part = (name, value) => enc.encode(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`)
  const file = wav(pcm, rate)
  const head = enc.encode(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="chunk.wav"\r\nContent-Type: audio/wav\r\n\r\n`)
  const tail = enc.encode(`\r\n--${boundary}--\r\n`)
  const pieces = [part('model', String(model)), part('response_format', 'json'), head, file, tail]
  const body = new Uint8Array(pieces.reduce((n, p) => n + p.byteLength, 0))
  let at = 0
  for (const p of pieces) { body.set(p, at); at += p.byteLength }
  const headers = { 'Content-Type': `multipart/form-data; boundary=${boundary}`, ...(apiKey ? keyHeaders(auth, apiKey, AUTH) : {}) }
  return { url, init: { method: 'POST', headers, body } }
}

/** The answer to one chunk ({ text }) as events: one final segment over the chunk's times. */
export function parse(json, { t0, t1 }) {
  const text = String(json?.text ?? '').trim()
  return text ? [{ type: 'segment', speakerLabel: null, text, final: true, t0, t1 }] : []
}
