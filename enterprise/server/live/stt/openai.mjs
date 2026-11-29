// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// OpenAI's realtime transcription (wss://api.openai.com/v1/realtime?intent=transcription) as a
// listening adapter. Pure: messages in, events out; the stream (index.mjs) owns the socket. Source of
// the shapes: the Realtime transcription guide and the server event reference
// (https://platform.openai.com/docs/guides/realtime-transcription, read 2026-11-29).
//   up:   session.update { type: 'transcription', audio.input { format pcm 24 kHz, transcription
//         { model }, turn_detection server_vad } } first; input_audio_buffer.append (base64);
//         input_audio_buffer.commit at the end
//   down: session.updated (ready), input_audio_buffer.speech_started / speech_stopped (times),
//         conversation.item.input_audio_transcription.delta / .completed, error
// The key goes in the Authorization header (Bearer …). There is no diarization: segments carry no
// speaker label.
import { base64, keyHeaders } from './pcm.mjs'

export const PROTOCOL = 'openai-transcription'
export const TRANSPORT = 'socket'
export const IN_RATE = 24000
export const READY_ON_OPEN = false
export const KEEPALIVE_MS = 0
const AUTH = Object.freeze({ style: 'header', name: 'Authorization', prefix: 'Bearer ' })
// how long a pause ends what someone said (server VAD)
const SILENCE_MS = 700

/** Where to connect: { url, headers }. baseUrl: wss://…/v1/realtime?intent=transcription. */
export function connectInfo({ baseUrl, apiKey, auth = null }) {
  const url = new URL(baseUrl)
  if (!url.searchParams.has('intent')) url.searchParams.set('intent', 'transcription')
  return { url: url.href, headers: keyHeaders(auth, apiKey, AUTH) }
}

/** The first message: a transcription session with the bound model and server VAD. */
export function setup({ model }) {
  return [{
    data: JSON.stringify({
      type: 'session.update',
      session: {
        type: 'transcription',
        audio: {
          input: {
            format: { type: 'audio/pcm', rate: IN_RATE },
            transcription: { model: String(model) },
            turn_detection: { type: 'server_vad', silence_duration_ms: SILENCE_MS },
            noise_reduction: { type: 'far_field' },
          },
        },
      },
    }),
    binary: false,
  }]
}
export const audio = (pcm) => ({ data: JSON.stringify({ type: 'input_audio_buffer.append', audio: base64(pcm) }), binary: false })
export const keepAlive = () => []
export const finish = () => [{ data: JSON.stringify({ type: 'input_audio_buffer.commit' }), binary: false }]

/** A reader for one stream: (message) → events (see index.mjs). */
export function reader() {
  // per item: what the deltas said so far and when it began and ended
  const items = new Map()
  let lastEnd = 0
  const item = (id) => {
    const key = String(id ?? '')
    if (!items.has(key)) items.set(key, { text: '', t0: lastEnd, t1: null })
    return items.get(key)
  }
  return function read(msg) {
    if (!msg || typeof msg.type !== 'string') return []
    switch (msg.type) {
      case 'session.updated':
      case 'transcription_session.updated':
        return [{ type: 'ready' }]
      case 'input_audio_buffer.speech_started': {
        const it = item(msg.item_id)
        if (Number.isFinite(msg.audio_start_ms)) it.t0 = msg.audio_start_ms
        return [{ type: 'speech' }]
      }
      case 'input_audio_buffer.speech_stopped': {
        const it = item(msg.item_id)
        if (Number.isFinite(msg.audio_end_ms)) { it.t1 = msg.audio_end_ms; lastEnd = msg.audio_end_ms }
        return []
      }
      case 'conversation.item.input_audio_transcription.delta': {
        if (!msg.delta) return []
        const it = item(msg.item_id)
        it.text += msg.delta
        const text = it.text.trim()
        return text ? [{ type: 'segment', speakerLabel: null, text, final: false, t0: it.t0, t1: Math.max(it.t0, it.t1 ?? it.t0) }] : []
      }
      case 'conversation.item.input_audio_transcription.completed': {
        const it = item(msg.item_id)
        items.delete(String(msg.item_id ?? ''))
        const text = String(msg.transcript ?? it.text).trim()
        return text ? [{ type: 'segment', speakerLabel: null, text, final: true, t0: it.t0, t1: Math.max(it.t0, it.t1 ?? it.t0) }] : []
      }
      case 'error':
        // the code only: an error's message can quote what it was sent
        return [{ type: 'error', code: String(msg.error?.code || msg.error?.type || 'error').slice(0, 60) }]
      default:
        return []
    }
  }
}
