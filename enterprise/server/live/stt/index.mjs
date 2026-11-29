// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Speech to text for Slatebox Live, one shape whichever provider an administrator bound to
// Listening to calls (AI control's call.listen):
//   adapterFor(protocol)   the adapter: deepgram-listen, openai-transcription, whisper-http
//   openStream(deps)       one provider stream over the injected socket or fetch:
//     write(pcm)             PCM16 LE mono at stream.inRate (the session resamples to it)
//     close()                what is still being heard comes back, then the stream closes
//   and events through onEvent:
//     { type: 'ready' }                                          audio may flow
//     { type: 'segment', speakerLabel, text, final, t0, t1 }     t0, t1: ms from this stream's start
//     { type: 'speech' }                                         someone started speaking
//     { type: 'closed', unexpected, code? }                      the provider side is gone
//     { type: 'error', code }                                    a provider error the stream outlives
// A key goes in a header, never a URL; a provider's own messages never reach the browser. Pure apart
// from the injected connect (ws-like), fetch and timers.
import * as deepgram from './deepgram.mjs'
import * as openai from './openai.mjs'
import * as whisperHttp from './whisper-http.mjs'
import { concat, pcmMs, rms } from './pcm.mjs'

const ADAPTERS = Object.freeze({ [deepgram.PROTOCOL]: deepgram, [openai.PROTOCOL]: openai, [whisperHttp.PROTOCOL]: whisperHttp })
export const STT_PROTOCOLS = Object.freeze(Object.keys(ADAPTERS))

/** The adapter for a listening protocol, or null. */
export const adapterFor = (protocol) => (Object.hasOwn(ADAPTERS, protocol) ? ADAPTERS[protocol] : null)

const OPEN = 1
export const STREAM_TIMING = Object.freeze({
  // a provider that cannot keep up: the stream stops rather than queue without end (bytes)
  maxBuffer: 1024 * 1024,
  // how long close() waits for the last finals
  closeGraceMs: 2000,
  // an HTTP adapter's chunks waiting to be posted at most (older ones are dropped, with a gap)
  maxQueued: 3,
  requestMs: 30_000,
})

/**
 * deps: {
 *   protocol, connection: { baseUrl, apiKey, model, auth? }, rules (endpoint rules of the server level)
 *   connect(url, headers, { rules }) → ws-like socket (socket adapters)
 *   fetchFor(baseUrl, rules) → fetch (HTTP adapters: through the guarded lookup)
 *   onEvent(event), setTimer, clearTimer, setTick, clearTick, log
 * }
 * → { protocol, inRate, write(pcm), close(), state() } | throws for an unknown protocol
 */
export function openStream(deps) {
  const adapter = adapterFor(deps.protocol)
  if (!adapter) throw new Error(`${String(deps.protocol).slice(0, 40)} is not a listening protocol.`)
  const timing = { ...STREAM_TIMING, ...(deps.timing || {}) }
  const setTimer = deps.setTimer || setTimeout
  const clearTimer = deps.clearTimer || clearTimeout
  const setTick = deps.setTick || setInterval
  const clearTick = deps.clearTick || clearInterval
  const onEvent = deps.onEvent || (() => {})
  const log = deps.log || console
  return adapter.TRANSPORT === 'http'
    ? httpStream({ adapter, deps, timing, setTimer, clearTimer, onEvent, log })
    : socketStream({ adapter, deps, timing, setTimer, clearTimer, setTick, clearTick, onEvent, log })
}

function socketStream({ adapter, deps, timing, setTimer, clearTimer, setTick, clearTick, onEvent, log }) {
  const { connection } = deps
  const info = adapter.connectInfo({ baseUrl: connection.baseUrl, apiKey: connection.apiKey, model: connection.model, auth: connection.auth ?? null })
  const sock = deps.connect(info.url, info.headers, { rules: deps.rules ?? null })
  const read = adapter.reader()
  let state = 'connecting'
  let lastSentAt = 0
  let keepTimer = null
  let graceTimer = null
  const now = deps.now || Date.now
  const emit = (event) => { try { onEvent(event) } catch (error) { log.error?.(`[live] stt event: ${error?.message}`) } }
  const send = (items) => {
    if (sock.readyState !== OPEN) return
    for (const item of items) sock.send(item.data, { binary: item.binary })
  }
  const live = () => {
    if (state !== 'connecting') return
    state = 'ready'
    emit({ type: 'ready' })
  }
  sock.on('open', () => {
    send(adapter.setup({ model: connection.model }))
    if (adapter.READY_ON_OPEN) live()
    if (adapter.KEEPALIVE_MS) {
      keepTimer = setTick(() => {
        if (state !== 'ready' || now() - lastSentAt < adapter.KEEPALIVE_MS) return
        lastSentAt = now()
        send(adapter.keepAlive())
      }, adapter.KEEPALIVE_MS)
    }
  })
  sock.on('message', (data, isBinary) => {
    if (isBinary) return
    let msg
    try {
      msg = JSON.parse(typeof data === 'string' ? data : new TextDecoder().decode(data))
    } catch {
      return
    }
    for (const event of read(msg)) {
      if (event.type === 'ready') live()
      else emit(event)
    }
  })
  sock.on('error', () => {})
  sock.on('close', (code) => {
    const was = state
    state = 'closed'
    if (keepTimer) clearTick(keepTimer)
    if (graceTimer) clearTimer(graceTimer)
    emit({ type: 'closed', unexpected: was !== 'closing', code: Number.isInteger(code) ? code : null })
  })
  return {
    protocol: adapter.PROTOCOL,
    inRate: adapter.IN_RATE,
    state: () => state,
    write(pcm) {
      if (state !== 'ready' || sock.readyState !== OPEN) return false
      if ((sock.bufferedAmount || 0) > timing.maxBuffer) return false
      lastSentAt = now()
      send([adapter.audio(pcm)])
      return true
    },
    close() {
      if (state === 'closed' || state === 'closing') return
      const wasReady = state === 'ready'
      state = 'closing'
      if (keepTimer) clearTick(keepTimer)
      if (wasReady) send(adapter.finish())
      graceTimer = setTimer(() => { try { sock.close() } catch { /* gone */ } }, wasReady ? timing.closeGraceMs : 0)
    },
  }
}

function httpStream({ adapter, deps, timing, setTimer, clearTimer, onEvent, log }) {
  const { connection } = deps
  const fetch = deps.fetchFor(connection.baseUrl, deps.rules ?? null)
  const rate = adapter.IN_RATE
  const chunkBytes = Math.round(adapter.CHUNK_MS * rate / 1000) * 2
  let state = 'ready'
  let chunks = []
  let gathered = 0
  // ms of audio written so far: a chunk's times
  let writtenMs = 0
  let chunkStartMs = 0
  const queue = []
  let posting = null
  const emit = (event) => { try { onEvent(event) } catch (error) { log.error?.(`[live] stt event: ${error?.message}`) } }

  async function post(item) {
    const { url, init } = adapter.request({ baseUrl: connection.baseUrl, apiKey: connection.apiKey || null, model: connection.model, auth: connection.auth ?? null, pcm: item.pcm, rate })
    let timer = null
    const controller = typeof AbortController === 'function' ? new AbortController() : null
    try {
      timer = setTimer(() => controller?.abort(), timing.requestMs)
      const response = await fetch(url, { ...init, ...(controller && { signal: controller.signal }) })
      if (!response.ok) {
        emit({ type: 'error', code: `http-${response.status}` })
        return
      }
      const json = await response.json()
      for (const event of adapter.parse(json, { t0: item.t0, t1: item.t1 })) emit(event)
    } catch (error) {
      emit({ type: 'error', code: String(error?.name || 'request-failed').slice(0, 60) })
    } finally {
      if (timer) clearTimer(timer)
    }
  }
  function pump() {
    if (posting || !queue.length) return posting
    const item = queue.shift()
    posting = post(item).finally(() => {
      posting = null
      if (queue.length) pump()
      else if (state === 'closing' && !queue.length) finish()
    })
    return posting
  }
  function cut(force = false) {
    if (!gathered) return
    const pcm = concat(chunks)
    const t0 = chunkStartMs
    const t1 = writtenMs
    chunks = []
    gathered = 0
    chunkStartMs = writtenMs
    if (!force && pcmMs(pcm.byteLength, rate) < adapter.MIN_TAIL_MS) return
    if (rms(pcm) < adapter.SILENCE_RMS) return
    emit({ type: 'speech' })
    queue.push({ pcm, t0: Math.round(t0), t1: Math.round(t1) })
    while (queue.length > timing.maxQueued) {
      queue.shift()
      emit({ type: 'error', code: 'behind' })
    }
    pump()
  }
  let closedSent = false
  function finish() {
    if (closedSent) return
    closedSent = true
    state = 'closed'
    emit({ type: 'closed', unexpected: false, code: null })
  }
  // ready at once (no socket to open), after the caller has the stream
  Promise.resolve().then(() => { if (state === 'ready') emit({ type: 'ready' }) })
  return {
    protocol: adapter.PROTOCOL,
    inRate: rate,
    state: () => state,
    write(pcm) {
      if (state !== 'ready') return false
      chunks.push(pcm)
      gathered += pcm.byteLength
      writtenMs += pcmMs(pcm.byteLength, rate)
      if (gathered >= chunkBytes) cut(true)
      return true
    },
    close() {
      if (state !== 'ready') return
      cut(false)
      state = 'closing'
      if (!posting && !queue.length) return finish()
      // the last answers get a moment; past it the stream is closed anyway
      setTimer(finish, timing.closeGraceMs + timing.requestMs)
    },
  }
}
