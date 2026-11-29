// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Zoom's Realtime Media Streams (RTMS), read over its WebSocket protocol directly (no native SDK):
//   1. signaling   a socket to the meeting's server_urls (from meeting.rtms_started); handshake
//                  msg_type 1 { protocol_version, meeting_uuid, rtms_stream_id, sequence, signature },
//                  signature = HMAC-SHA256(client secret, client id + "," + meeting_uuid + "," + rtms_stream_id), hex.
//                  msg_type 2 answers with status_code 0 and media_server.server_urls (audio, or all).
//   2. media       a socket to the audio address; handshake msg_type 3 for audio only (media_type 1):
//                  raw L16, 16 kHz, mono (content_type 2, sample_rate 1, channel 1, codec 1), the mixed
//                  stream (data_opt 1) so one speech-to-text stream hears the whole call, with the
//                  speaker Zoom names in each packet (its user_name: Zoom's per-participant streams
//                  would need one speech-to-text stream per person, at that many times the cost).
//                  msg_type 4 answers with status_code 0; then msg_type 7 on signaling (client ready)
//                  starts the stream.
//   3. audio       msg_type 14 { content: { user_id, user_name, data (base64 PCM), timestamp } } →
//                  a frame { pcm, rate: 16000, speaker } for the CallSession's audio source.
//   keep-alive     msg_type 12 on either socket is answered with 13 at once (Zoom drops a stream
//                  that does not answer).
//   state          msg_type 8 (stream state: terminated, or a reason) and 9 (session state: stopped)
//                  end the stream as stopped; a socket that closes on its own ends it as dropped. A
//                  dropped stream cannot be resumed: the caller marks the gap on the slate.
// Nothing is kept: frames go to the session and are forgotten. The client secret only signs here.
// Pure apart from the injected socket maker (ws), so the test runs it against a fake Zoom.
import { createHmac } from 'node:crypto'

export const RTMS = Object.freeze({
  signalingHandshake: 1, signalingAnswer: 2, mediaHandshake: 3, mediaAnswer: 4, eventSubscription: 5, eventUpdate: 6,
  clientReady: 7, streamState: 8, sessionState: 9, keepAlive: 12, keepAliveAnswer: 13, audio: 14,
})
export const RTMS_STATUS_OK = 0
// msg_type 8's states, and 9's: what ends the stream
const STREAM_ENDED = new Set([3, 4]) // terminating, terminated
const SESSION_STOPPED = new Set([3, 4]) // stopped, and Zoom's older "terminated"
export const RTMS_AUDIO = Object.freeze({ content_type: 2, sample_rate: 1, channel: 1, codec: 1, data_opt: 1, send_rate: 100 })
export const RTMS_RATE = 16000
export const RTMS_TIMING = Object.freeze({ handshakeMs: 15_000 })
const OPEN = 1

/** The handshake's signature: HMAC-SHA256(clientSecret, clientId + ',' + meetingUuid + ',' + streamId), hex. */
export const rtmsSignature = ({ clientId, clientSecret, meetingUuid, streamId }) =>
  createHmac('sha256', String(clientSecret)).update(`${clientId},${meetingUuid},${streamId}`).digest('hex')

/** The first wss address of server_urls (a string, a comma list, or a list). */
export function firstUrl(urls) {
  const list = Array.isArray(urls) ? urls : String(urls || '').split(',')
  for (const raw of list) {
    const text = String(raw || '').trim()
    try {
      const url = new URL(text)
      if (url.protocol === 'wss:' || url.protocol === 'ws:') return url.href
    } catch { /* not an address */ }
  }
  return null
}

/**
 * deps: {
 *   connect(url) → a ws-like socket (on('open' | 'message' | 'close' | 'error'), send, close, readyState)
 *   clientId, clientSecret   the Zoom app's (Integration apps › Zoom)
 *   meetingUuid, streamId, serverUrls   meeting.rtms_started's meeting_uuid, rtms_stream_id and server_urls
 *   timing?, setTimer?, clearTimer?, log?
 * }
 * → {
 *   onFrame(fn({ pcm, rate, speaker })), onEnd(fn(reason: 'stopped' | 'dropped' | 'refused' | 'failed'))
 *                                    the CallSession's audio source
 *   start() → Promise<void>          resolves once audio may flow, rejects when the handshake fails
 *   stop()                           closes both sockets (ends as stopped)
 *   state() → 'idle' | 'signaling' | 'media' | 'streaming' | 'ended'
 *   sequence                         the handshake's sequence number
 * }
 */
export function createRtmsSource(deps) {
  const { connect, clientId, clientSecret, meetingUuid, streamId, serverUrls, log = console } = deps
  const timing = { ...RTMS_TIMING, ...(deps.timing || {}) }
  const setTimer = deps.setTimer || setTimeout
  const clearTimer = deps.clearTimer || clearTimeout
  const sequence = deps.sequence ?? Math.floor(Math.random() * 1e9)
  const frameFns = []
  const endFns = []
  let phase = 'idle'
  let signaling = null
  let media = null
  let handshakeTimer = null
  let settle = null
  const signature = () => rtmsSignature({ clientId, clientSecret, meetingUuid, streamId })

  const send = (socket, msg) => {
    if (socket && socket.readyState === OPEN) socket.send(JSON.stringify(msg))
  }
  const parse = (data) => {
    try {
      const msg = JSON.parse(Buffer.isBuffer(data) ? data.toString('utf8') : String(data))
      return msg && typeof msg === 'object' ? msg : null
    } catch {
      return null
    }
  }

  function end(reason) {
    if (phase === 'ended') return
    phase = 'ended'
    if (handshakeTimer) clearTimer(handshakeTimer)
    handshakeTimer = null
    for (const socket of [media, signaling]) {
      try { socket?.close?.(1000) } catch { /* gone */ }
    }
    if (settle) {
      const s = settle
      settle = null
      s.reject(Object.assign(new Error(`The Zoom stream did not start (${reason}).`), { code: reason }))
    }
    for (const fn of endFns) {
      try { fn(reason) } catch (error) { log.warn?.(`[live] zoom: ${error?.message}`) }
    }
  }

  function keepAlive(socket, msg) {
    send(socket, { msg_type: RTMS.keepAliveAnswer, timestamp: msg.timestamp ?? Date.now() })
  }

  function onSignaling(data) {
    const msg = parse(data)
    if (!msg) return
    switch (msg.msg_type) {
      case RTMS.signalingAnswer: {
        if (msg.status_code !== RTMS_STATUS_OK) return end('refused')
        const urls = msg.media_server?.server_urls || {}
        const url = firstUrl(urls.audio || urls.all || null)
        if (!url) return end('refused')
        return openMedia(url)
      }
      case RTMS.keepAlive: return keepAlive(signaling, msg)
      case RTMS.streamState:
        if (STREAM_ENDED.has(Number(msg.state))) return end('stopped')
        return undefined
      case RTMS.sessionState:
        if (SESSION_STOPPED.has(Number(msg.state))) return end('stopped')
        return undefined
      default: return undefined
    }
  }

  function onMedia(data) {
    const msg = parse(data)
    if (!msg) return
    switch (msg.msg_type) {
      case RTMS.mediaAnswer:
        if (msg.status_code !== RTMS_STATUS_OK) return end('refused')
        // the client is ready: Zoom starts the stream
        send(signaling, { msg_type: RTMS.clientReady, rtms_stream_id: streamId })
        phase = 'streaming'
        if (handshakeTimer) clearTimer(handshakeTimer)
        handshakeTimer = null
        if (settle) {
          const s = settle
          settle = null
          s.resolve()
        }
        return undefined
      case RTMS.keepAlive: return keepAlive(media, msg)
      case RTMS.audio: {
        if (phase !== 'streaming') return undefined
        const content = msg.content || {}
        if (typeof content.data !== 'string' || !content.data) return undefined
        const pcm = Buffer.from(content.data, 'base64')
        if (!pcm.length || pcm.length % 2) return undefined
        const speaker = typeof content.user_name === 'string' && content.user_name.trim() ? content.user_name.trim().slice(0, 80) : null
        const frame = { pcm, rate: RTMS_RATE, speaker }
        for (const fn of frameFns) fn(frame)
        return undefined
      }
      default: return undefined
    }
  }

  function wire(socket, onMessage, onOpen) {
    socket.on('open', onOpen)
    socket.on('message', (data) => {
      try {
        onMessage(data)
      } catch (error) {
        log.warn?.(`[live] zoom: a stream message could not be read: ${error?.message}`)
      }
    })
    socket.on('close', () => end(phase === 'streaming' || phase === 'media' || phase === 'signaling' ? 'dropped' : 'failed'))
    socket.on('error', () => {})
  }

  function openMedia(url) {
    if (phase === 'ended') return
    phase = 'media'
    media = connect(url)
    wire(media, onMedia, () => send(media, {
      msg_type: RTMS.mediaHandshake, protocol_version: 1, sequence, meeting_uuid: meetingUuid, rtms_stream_id: streamId,
      signature: signature(), media_type: 1, payload_encryption: false, media_params: { audio: { ...RTMS_AUDIO } },
    }))
  }

  return {
    sequence,
    onFrame: (fn) => { frameFns.push(fn) },
    onEnd: (fn) => { endFns.push(fn) },
    state: () => phase,
    start() {
      if (phase !== 'idle') return Promise.reject(new Error('This stream was started already.'))
      const url = firstUrl(serverUrls)
      if (!url || !clientId || !clientSecret || !meetingUuid || !streamId) {
        phase = 'ended'
        return Promise.reject(Object.assign(new Error('The Zoom stream cannot start: its address or the Zoom app is missing.'), { code: 'refused' }))
      }
      const started = new Promise((resolve, reject) => { settle = { resolve, reject } })
      phase = 'signaling'
      handshakeTimer = setTimer(() => end('failed'), timing.handshakeMs)
      signaling = connect(url)
      wire(signaling, onSignaling, () => send(signaling, {
        msg_type: RTMS.signalingHandshake, protocol_version: 1, sequence, meeting_uuid: meetingUuid, rtms_stream_id: streamId, signature: signature(),
      }))
      return started
    },
    stop: () => end('stopped'),
  }
}
