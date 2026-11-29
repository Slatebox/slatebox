// Slatebox Live's speech-to-text adapters (enterprise/server/live/stt): each one against recorded
// provider messages (the shapes in each provider's reference) produces the right segments: final
// against interim, diarized speakers as labels, punctuation kept; and the stream (stt/index.mjs)
// over a fake socket or fetch. No key ever goes in a URL. Run with --import ./scripts/enterprise-resolve.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import * as deepgram from '../enterprise/server/live/stt/deepgram.mjs'
import * as openai from '../enterprise/server/live/stt/openai.mjs'
import * as whisper from '../enterprise/server/live/stt/whisper-http.mjs'
import { STT_PROTOCOLS, adapterFor, openStream } from '../enterprise/server/live/stt/index.mjs'
import { concat, keyHeaders, pcmMs, resample, rms, wav } from '../enterprise/server/live/stt/pcm.mjs'
import { LISTEN_PROTOCOLS } from '../web/app/server/ai-control/providers.mjs'
import { PROVIDER_PRESETS } from '../web/app/server/ai-control/provider-presets.mjs'
import { DEEPGRAM_LISTEN_ROUTE } from '../web/app/server/ai-control/resolve.mjs'

const KEY = 'dg-secret-key-0000000000000000000000'
const segments = (events) => events.filter((e) => e.type === 'segment').map(({ type, ...rest }) => rest)

test('one adapter for each listening protocol AI control offers', () => {
  assert.deepEqual([...STT_PROTOCOLS].sort(), [...LISTEN_PROTOCOLS].sort())
  for (const protocol of LISTEN_PROTOCOLS) assert.equal(adapterFor(protocol).PROTOCOL, protocol)
  assert.equal(adapterFor('openai-realtime'), null)
  assert.equal(adapterFor('__proto__'), null)
  assert.equal(adapterFor('deepgram-listen').IN_RATE, 16000)
  assert.equal(adapterFor('openai-transcription').IN_RATE, 24000)
  assert.equal(adapterFor('whisper-http').IN_RATE, 16000)
})

test('Deepgram: the binding\'s model and the stream options in the address, the key in a header only', () => {
  const route = PROVIDER_PRESETS['deepgram-live']
  const info = deepgram.connectInfo({ baseUrl: route.baseUrl, apiKey: KEY, model: 'nova-3', auth: route.auth })
  const url = new URL(info.url)
  assert.equal(url.origin + url.pathname, 'wss://api.deepgram.com/v1/listen')
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    model: 'nova-3', encoding: 'linear16', sample_rate: '16000', channels: '1', diarize: 'true', punctuate: 'true', smart_format: 'true', interim_results: 'true', endpointing: '1500', mip_opt_out: 'true',
  })
  assert.deepEqual(info.headers, { Authorization: `Token ${KEY}` })
  assert.ok(!info.url.includes(KEY))
  // the Services key's route (no auth of its own) still sends it as Deepgram asks
  const services = deepgram.connectInfo({ baseUrl: DEEPGRAM_LISTEN_ROUTE.baseUrl, apiKey: KEY, model: 'nova-2', auth: DEEPGRAM_LISTEN_ROUTE.auth })
  assert.deepEqual(services.headers, { Authorization: `Token ${KEY}` })
  assert.equal(deepgram.connectInfo({ baseUrl: route.baseUrl, apiKey: KEY, model: 'nova-3' }).headers.Authorization, `Token ${KEY}`)
  assert.deepEqual(deepgram.setup(), [])
  assert.deepEqual(deepgram.keepAlive().map((m) => JSON.parse(m.data)), [{ type: 'KeepAlive' }])
  assert.deepEqual(deepgram.finish().map((m) => JSON.parse(m.data)), [{ type: 'CloseStream' }])
  const pcm = new Uint8Array([1, 0, 2, 0])
  assert.deepEqual(deepgram.audio(pcm), { data: pcm, binary: true })
})

test('Deepgram: interim then final results, diarized speakers as labels, punctuation kept', () => {
  const read = deepgram.reader()
  const word = (w, start, end, speaker) => ({ word: w.toLowerCase().replace(/[.,?]/g, ''), punctuated_word: w, start, end, speaker, confidence: 0.98 })
  assert.deepEqual(read({ type: 'Metadata', request_id: 'r1' }), [])
  assert.deepEqual(read({ type: 'SpeechStarted', timestamp: 1.2 }), [{ type: 'speech' }])
  const interim = read({
    type: 'Results', is_final: false, speech_final: false, start: 1.2, duration: 1.1,
    channel: { alternatives: [{ transcript: 'we go with', words: [word('we', 1.2, 1.4, 0), word('go', 1.4, 1.6, 0), word('with', 1.6, 1.9, 0)] }] },
  })
  assert.deepEqual(segments(interim), [{ speakerLabel: 'Speaker 1', text: 'we go with', final: false, t0: 1200, t1: 1900 }])
  const final = read({
    type: 'Results', is_final: true, speech_final: true, start: 1.2, duration: 4.0,
    channel: {
      alternatives: [{
        transcript: 'We go with March. I\'ll draft the press note.',
        words: [word('We', 1.2, 1.4, 0), word('go', 1.4, 1.6, 0), word('with', 1.6, 1.9, 0), word('March.', 1.9, 2.4, 0), word('I\'ll', 3.0, 3.2, 1), word('draft', 3.2, 3.5, 1), word('the', 3.5, 3.6, 1), word('press', 3.6, 3.9, 1), word('note.', 3.9, 4.2, 1)],
      }],
    },
  })
  assert.deepEqual(segments(final), [
    { speakerLabel: 'Speaker 1', text: 'We go with March.', final: true, t0: 1200, t1: 2400 },
    { speakerLabel: 'Speaker 2', text: 'I\'ll draft the press note.', final: true, t0: 3000, t1: 4200 },
  ])
  // no words (diarization off): the transcript alone, no speaker
  assert.deepEqual(segments(read({ type: 'Results', is_final: true, start: 5, duration: 1.5, channel: { alternatives: [{ transcript: 'Thanks, everyone.', words: [] }] } })), [{ speakerLabel: null, text: 'Thanks, everyone.', final: true, t0: 5000, t1: 6500 }])
  // silence comes back as empty results: nothing
  assert.deepEqual(read({ type: 'Results', is_final: true, start: 7, duration: 1, channel: { alternatives: [{ transcript: '', words: [] }] } }), [])
  assert.deepEqual(read({ type: 'UtteranceEnd', last_word_end: 4.2 }), [])
  assert.deepEqual(read(null), [])
})

test('OpenAI transcription: a transcription session with the bound model, deltas and completed items as segments', () => {
  const preset = PROVIDER_PRESETS['openai-transcribe']
  const info = openai.connectInfo({ baseUrl: preset.baseUrl, apiKey: 'sk-test-0000000000000000' })
  assert.equal(info.url, 'wss://api.openai.com/v1/realtime?intent=transcription')
  assert.deepEqual(info.headers, { Authorization: 'Bearer sk-test-0000000000000000' })
  assert.equal(openai.connectInfo({ baseUrl: 'wss://proxy.example/v1/realtime', apiKey: 'k' }).url, 'wss://proxy.example/v1/realtime?intent=transcription')
  const [setup] = openai.setup({ model: 'gpt-4o-transcribe' })
  const session = JSON.parse(setup.data)
  assert.equal(session.type, 'session.update')
  assert.equal(session.session.type, 'transcription')
  assert.deepEqual(session.session.audio.input.transcription, { model: 'gpt-4o-transcribe' })
  assert.deepEqual(session.session.audio.input.format, { type: 'audio/pcm', rate: 24000 })
  assert.equal(session.session.audio.input.turn_detection.type, 'server_vad')
  const append = JSON.parse(openai.audio(new Uint8Array([1, 0, 2, 0])).data)
  assert.deepEqual(append, { type: 'input_audio_buffer.append', audio: 'AQACAA==' })
  const read = openai.reader()
  assert.deepEqual(read({ type: 'session.created' }), [])
  assert.deepEqual(read({ type: 'session.updated' }), [{ type: 'ready' }])
  assert.deepEqual(read({ type: 'input_audio_buffer.speech_started', audio_start_ms: 1500, item_id: 'i1' }), [{ type: 'speech' }])
  assert.deepEqual(segments(read({ type: 'conversation.item.input_audio_transcription.delta', item_id: 'i1', delta: 'The venue' })), [{ speakerLabel: null, text: 'The venue', final: false, t0: 1500, t1: 1500 }])
  assert.deepEqual(segments(read({ type: 'conversation.item.input_audio_transcription.delta', item_id: 'i1', delta: ' is open' })), [{ speakerLabel: null, text: 'The venue is open', final: false, t0: 1500, t1: 1500 }])
  read({ type: 'input_audio_buffer.speech_stopped', audio_end_ms: 3900, item_id: 'i1' })
  assert.deepEqual(segments(read({ type: 'conversation.item.input_audio_transcription.completed', item_id: 'i1', transcript: 'The venue is open, right?' })), [{ speakerLabel: null, text: 'The venue is open, right?', final: true, t0: 1500, t1: 3900 }])
  assert.deepEqual(read({ type: 'conversation.item.input_audio_transcription.completed', item_id: 'i2', transcript: '  ' }), [])
  assert.deepEqual(read({ type: 'error', error: { code: 'invalid_api_key', message: 'Incorrect API key provided: sk-test' } }), [{ type: 'error', code: 'invalid_api_key' }])
})

test('Whisper on the operator\'s server: a WAV upload per chunk, the key in a header, one final segment per answer', () => {
  const pcm = new Uint8Array(3200).fill(0x10)
  const { url, init } = whisper.request({ baseUrl: 'http://whisper.internal:8000/v1/', apiKey: 'op-key', model: 'whisper-large-v3', pcm, random: () => 0 })
  assert.equal(url, 'http://whisper.internal:8000/v1/audio/transcriptions')
  assert.equal(init.method, 'POST')
  assert.equal(init.headers.Authorization, 'Bearer op-key')
  assert.match(init.headers['Content-Type'], /^multipart\/form-data; boundary=slatebox-/)
  const body = new TextDecoder('latin1').decode(init.body)
  assert.match(body, /name="model"\r\n\r\nwhisper-large-v3\r\n/)
  assert.match(body, /name="file"; filename="chunk.wav"\r\nContent-Type: audio\/wav/)
  assert.match(body, /RIFF/)
  assert.ok(!url.includes('op-key'))
  // an operator's server with no key: no Authorization at all
  assert.equal(whisper.request({ baseUrl: 'http://w', model: 'm', pcm }).init.headers.Authorization, undefined)
  assert.deepEqual(whisper.parse({ text: ' We go with March. ' }, { t0: 0, t1: 10000 }), [{ type: 'segment', speakerLabel: null, text: 'We go with March.', final: true, t0: 0, t1: 10000 }])
  assert.deepEqual(whisper.parse({ text: '' }, { t0: 0, t1: 1 }), [])
})

test('PCM helpers: length, a rate change, loudness, WAV and the key header', () => {
  assert.equal(pcmMs(32000, 16000), 1000)
  const tone = new Int16Array(160).map((_, i) => Math.round(Math.sin(i / 5) * 8000))
  const up = resample(new Uint8Array(tone.buffer), 16000, 24000)
  assert.equal(up.byteLength / 2, 240)
  assert.equal(resample(new Uint8Array(tone.buffer), 16000, 16000).byteLength, 320)
  assert.ok(rms(new Uint8Array(tone.buffer)) > 4000)
  assert.equal(rms(new Uint8Array(320)), 0)
  const file = wav(new Uint8Array(8), 16000)
  assert.equal(file.byteLength, 52)
  assert.equal(new DataView(file.buffer).getUint32(24, true), 16000)
  assert.equal(concat([new Uint8Array([1]), new Uint8Array([2, 3])]).join(','), '1,2,3')
  assert.deepEqual(keyHeaders(null, 'k', { style: 'header', name: 'Authorization', prefix: 'Bearer ' }), { Authorization: 'Bearer k' })
  assert.deepEqual(keyHeaders({ style: 'header', name: 'x-api-key' }, 'k', { name: 'Authorization' }), { 'x-api-key': 'k' })
})

// ---------- the stream over a fake socket ----------
function fakeSocket() {
  const sock = new EventEmitter()
  sock.readyState = 0
  sock.sent = []
  sock.send = (data, opts) => sock.sent.push({ data, binary: Boolean(opts?.binary) })
  sock.close = () => { sock.readyState = 3; sock.emit('close', 1000) }
  sock.open = () => { sock.readyState = 1; sock.emit('open') }
  sock.say = (msg) => sock.emit('message', Buffer.from(JSON.stringify(msg)), false)
  return sock
}
const manualTimers = () => {
  const timers = []
  return {
    timers,
    setTimer: (fn, ms) => { const t = { fn, ms }; timers.push(t); return t },
    clearTimer: (t) => { const i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1) },
    setTick: (fn, ms) => { const t = { fn, ms, tick: true }; timers.push(t); return t },
    clearTick: (t) => { const i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1) },
    run: (pred = () => true) => { for (const t of timers.filter(pred)) t.fn() },
  }
}

test('a Deepgram stream: ready on open, audio as binary frames, KeepAlive when quiet, finals then close', () => {
  const sock = fakeSocket()
  const events = []
  const clock = manualTimers()
  let at = 0
  const asked = []
  const stream = openStream({
    protocol: 'deepgram-listen', connection: { baseUrl: 'wss://api.deepgram.com/v1/listen', apiKey: KEY, model: 'nova-3' }, rules: { level: 'server' },
    connect: (url, headers, opts) => { asked.push({ url, headers, opts }); return sock },
    onEvent: (e) => events.push(e), now: () => at, ...clock,
  })
  assert.equal(stream.inRate, 16000)
  assert.ok(!asked[0].url.includes(KEY), 'no key in the address')
  assert.equal(asked[0].headers.Authorization, `Token ${KEY}`)
  assert.deepEqual(asked[0].opts, { rules: { level: 'server' } })
  assert.equal(stream.write(new Uint8Array(4)), false, 'nothing is sent before the socket opens')
  sock.open()
  assert.deepEqual(events, [{ type: 'ready' }])
  assert.equal(stream.write(new Uint8Array([1, 0])), true)
  assert.equal(sock.sent[0].binary, true)
  at = 6000
  clock.run((t) => t.tick)
  assert.deepEqual(JSON.parse(sock.sent[1].data), { type: 'KeepAlive' })
  sock.say({ type: 'Results', is_final: true, start: 0, duration: 1, channel: { alternatives: [{ transcript: 'Hello there.', words: [{ word: 'hello', punctuated_word: 'Hello', start: 0, end: 0.4, speaker: 0 }, { word: 'there', punctuated_word: 'there.', start: 0.4, end: 0.9, speaker: 0 }] }] } })
  assert.deepEqual(events[1], { type: 'segment', speakerLabel: 'Speaker 1', text: 'Hello there.', final: true, t0: 0, t1: 900 })
  stream.close()
  assert.deepEqual(JSON.parse(sock.sent.at(-1).data), { type: 'CloseStream' })
  clock.run((t) => !t.tick)
  assert.deepEqual(events.at(-1), { type: 'closed', unexpected: false, code: 1000 })
  // a provider that drops the socket: unexpected
  const other = fakeSocket()
  const seen = []
  openStream({ protocol: 'deepgram-listen', connection: { baseUrl: 'wss://x/v1/listen', apiKey: KEY, model: 'nova-3' }, connect: () => other, onEvent: (e) => seen.push(e), ...manualTimers() })
  other.open()
  other.readyState = 3
  other.emit('close', 1011)
  assert.deepEqual(seen.at(-1), { type: 'closed', unexpected: true, code: 1011 })
})

test('an OpenAI stream: the session set up first, ready when OpenAI says so, audio as JSON', () => {
  const sock = fakeSocket()
  const events = []
  const stream = openStream({ protocol: 'openai-transcription', connection: { baseUrl: 'wss://api.openai.com/v1/realtime?intent=transcription', apiKey: 'sk-x', model: 'gpt-4o-mini-transcribe' }, connect: () => sock, onEvent: (e) => events.push(e), ...manualTimers() })
  sock.open()
  assert.equal(JSON.parse(sock.sent[0].data).type, 'session.update')
  assert.equal(stream.write(new Uint8Array(2)), false, 'not ready until session.updated')
  sock.say({ type: 'session.updated' })
  assert.deepEqual(events, [{ type: 'ready' }])
  assert.equal(stream.write(new Uint8Array(2)), true)
  assert.equal(JSON.parse(sock.sent[1].data).type, 'input_audio_buffer.append')
  assert.equal(sock.sent[1].binary, false)
})

test('a Whisper stream: 10-second chunks posted through the guarded fetch, silence skipped, the tail on close', async () => {
  const posts = []
  const fetchFor = (baseUrl, rules) => {
    posts.push({ baseUrl, rules })
    return async (url, init) => {
      posts.push({ url, size: init.body.byteLength, auth: init.headers.Authorization })
      return { ok: true, status: 200, json: async () => ({ text: `chunk ${posts.length - 1}` }) }
    }
  }
  const events = []
  const stream = openStream({ protocol: 'whisper-http', connection: { baseUrl: 'http://whisper.local/v1', apiKey: null, model: 'whisper-large-v3' }, rules: { level: 'server' }, fetchFor, onEvent: (e) => events.push(e), ...manualTimers() })
  assert.deepEqual(posts[0], { baseUrl: 'http://whisper.local/v1', rules: { level: 'server' } })
  await Promise.resolve()
  assert.deepEqual(events, [{ type: 'ready' }])
  const loud = new Int16Array(16000).map((_, i) => (i % 2 ? 3000 : -3000))
  const second = new Uint8Array(loud.buffer)
  // ten seconds of speech: one post
  for (let i = 0; i < 10; i++) stream.write(second)
  // ten seconds of silence: nothing posted
  for (let i = 0; i < 10; i++) stream.write(new Uint8Array(32000))
  // a two-second tail, posted on close
  stream.write(second); stream.write(second)
  await new Promise((resolve) => setTimeout(resolve, 10))
  stream.close()
  await new Promise((resolve) => setTimeout(resolve, 10))
  const calls = posts.filter((p) => p.url)
  assert.equal(calls.length, 2)
  assert.ok(calls.every((c) => c.url === 'http://whisper.local/v1/audio/transcriptions' && c.auth === undefined))
  const segs = segments(events)
  assert.deepEqual(segs.map((s) => [s.t0, s.t1, s.final]), [[0, 10000, true], [20000, 22000, true]])
  assert.deepEqual(events.at(-1), { type: 'closed', unexpected: false, code: null })
})
