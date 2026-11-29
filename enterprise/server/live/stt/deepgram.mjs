// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Deepgram's live speech to text (wss://api.deepgram.com/v1/listen) as a listening adapter. Pure:
// messages in, events out; the stream (index.mjs) owns the socket. Source of the shapes: Deepgram's
// live streaming reference (https://developers.deepgram.com/reference/speech-to-text/listen-streaming,
// read 2026-11-29).
//   up:   binary PCM16 frames (linear16, 16 kHz, mono), KeepAlive while nothing is sent, CloseStream
//   down: Results { channel.alternatives[0] { transcript, words[{ word, punctuated_word, start, end,
//         speaker }] }, is_final, speech_final, start, duration }, SpeechStarted, UtteranceEnd, Metadata
// The key goes in the Authorization header (Token …), never in the URL. Diarization gives each word
// a speaker number: a result with more than one speaker becomes one segment per run of words.
import { diarizedLabel } from '../../../live/input.mjs'
import { keyHeaders } from './pcm.mjs'

export const PROTOCOL = 'deepgram-listen'
export const TRANSPORT = 'socket'
export const IN_RATE = 16000
// Deepgram's stream takes audio as soon as the socket is open: no setup message to wait on
export const READY_ON_OPEN = true
// Deepgram closes a stream that hears nothing for 10 s: a KeepAlive is sent every few seconds then
export const KEEPALIVE_MS = 5000
const AUTH = Object.freeze({ style: 'header', name: 'Authorization', prefix: 'Token ' })

// mip_opt_out: Deepgram's documented opt-out of its Model Improvement Program, so no call it hears
// is kept to train its models (Slatebox never uses a call to train models)
const OPTIONS = Object.freeze({
  encoding: 'linear16', sample_rate: String(IN_RATE), channels: '1', diarize: 'true', punctuate: 'true', smart_format: 'true',
  interim_results: 'true', endpointing: '1500', mip_opt_out: 'true',
})

/** Where to connect: { url, headers }. baseUrl: wss://…/v1/listen. The model is the binding's. */
export function connectInfo({ baseUrl, apiKey, model, auth = null }) {
  const url = new URL(baseUrl)
  const params = new URLSearchParams({ model: String(model), ...OPTIONS })
  for (const [k, v] of params) url.searchParams.set(k, v)
  return { url: url.href, headers: keyHeaders(auth, apiKey, AUTH) }
}

/** Nothing to set up: everything is in the address. */
export const setup = () => []
export const audio = (pcm) => ({ data: pcm, binary: true })
export const keepAlive = () => [{ data: JSON.stringify({ type: 'KeepAlive' }), binary: false }]
// what is still being heard comes back as finals, then Deepgram closes the socket
export const finish = () => [{ data: JSON.stringify({ type: 'CloseStream' }), binary: false }]

const wordText = (w) => String(w?.punctuated_word ?? w?.word ?? '').trim()
const ms = (seconds) => Math.max(0, Math.round((Number(seconds) || 0) * 1000))

/** A reader for one stream: (message) → events (see index.mjs). */
export function reader() {
  return function read(msg) {
    if (!msg || typeof msg !== 'object') return []
    if (msg.type === 'SpeechStarted') return [{ type: 'speech' }]
    if (msg.type !== 'Results') return []
    const alt = msg.channel?.alternatives?.[0]
    if (!alt) return []
    const final = msg.is_final === true
    const words = Array.isArray(alt.words) ? alt.words.filter((w) => wordText(w)) : []
    if (!words.length) {
      const text = String(alt.transcript || '').trim()
      if (!text) return []
      const t0 = ms(msg.start)
      return [{ type: 'segment', speakerLabel: null, text, final, t0, t1: Math.max(t0, ms((Number(msg.start) || 0) + (Number(msg.duration) || 0))) }]
    }
    // runs of words by the same speaker
    const runs = []
    for (const w of words) {
      const speaker = Number.isInteger(w.speaker) ? w.speaker : null
      const last = runs[runs.length - 1]
      if (last && last.speaker === speaker) last.words.push(w)
      else runs.push({ speaker, words: [w] })
    }
    return runs.map((run) => {
      const t0 = ms(run.words[0].start)
      return {
        type: 'segment', speakerLabel: diarizedLabel(run.speaker), text: run.words.map(wordText).join(' '), final,
        t0, t1: Math.max(t0, ms(run.words[run.words.length - 1].end)),
      }
    })
  }
}
