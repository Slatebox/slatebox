// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The listen protocol: what the browser and the server say to each other over Slatebox Live's
// listen-only WebSocket at /live/ws (enterprise/server/live/session.mjs). Shared by the browser and
// the server, so both validate the same shapes with the same limits. Listen-only: no audio comes
// back and there are no tools; the agent's work lands on the slate as notes, through the save core.
// Pure: no Meteor, no Node Buffer, no dependency beyond the voice protocol's frame format.
//
// Audio is binary frames, as voice sends them (imports/api/common/voice-protocol.mjs FRAME.MIC):
//   0x01 call audio, browser → server: PCM16 little-endian mono at ready.inRate, 20 to 250 ms a frame
// Everything else is one JSON object a text frame, with a type:
//
//   browser → server
//     hello     { ticket, v, source: 'device' | 'daily', captions? }   the first message, within 5 s;
//                                               captions: send what is heard back for a local preview
//     pause     {}                              the agent stops hearing (nothing is sent on) until resume
//     resume    {}
//     instruct  { text }                        a typed instruction for the agent ("make the venue a pro/con")
//     optout    { speaker? }                    stop hearing that speaker (by the label status lists),
//                                               or without one, the person who started the agent
//     undo      {}                              take back the agent's latest update
//     undoall   {}                              take back every update from this call, newest first
//     catchup   {}                              after people resumed agents on the slate: add what the
//                                               agent heard while they were paused (one update)
//     end       {}                              stop listening
//     handoff   {}                              the page is about to reload: the server hands back a
//                                               ticket to carry on (closing reason moving), so the
//                                               same session goes on after the reload (no recap)
//   server → browser
//     ready     { sessionId, v, inRate, resumed, limits: { sessionMinutes, idleSeconds }, optout?, elapsedMs? }
//                                               elapsedMs: how long the session has listened (carried
//                                               over a move or a reload)
//                                               optout: the no-account opt-out page's path
//                                               (/live/optout/<id>) to share with the room
//     status    { state, minutesLeft, speakers: [{ label, out }] }      minutesLeft null where not counted
//     caption   { speaker, text, final }        only with hello captions: never stored, never shown to others
//     saved     { receiptId, summary, counts }  the agent saved an update to the slate (undo takes it back)
//     undone    { ok, receiptId, message }      what undo (or catch up) did: ok false with the reason
//                                               (agents paused, nothing left); receiptId null then
//     steered   { ok, intent, message }         what a typed instruction did (steering.mjs): ok false
//                                               with the sentence when nothing changed
//     notice    { reason, seconds }             listening ends in that many seconds (limit, idle,
//                                               allowance), a moment of not hearing (gap), people
//                                               paused agents on the slate (agents-paused: the agent
//                                               keeps listening, saves nothing) or resumed them
//                                               (catch-up: the browser offers Catch up); an opt-out
//                                               it cannot carry out (optout-unknown: no speaker labels;
//                                               optout-unheard: the starter's name not heard) and
//                                               speaker numbers that started over (renumbered)
//     closing   { reason, message, reconnect? } the session ends; reconnect { ticket } to carry on
//                                               (reason moving), within its 60 s
// Keepalive is WebSocket ping and pong (the server pings every 20 s).
import { FRAME, decodeFrame, encodeMicFrame } from '/imports/api/common/voice-protocol.mjs'

export { FRAME, decodeFrame, encodeMicFrame }
export const LIVE_PROTOCOL_VERSION = 1
export const LIVE_PATH = '/live/ws'
// Where a browser's audio comes from: the person's device (a call's tab or their microphone), or a
// Slatebox huddle (Daily) on this slate.
export const BROWSER_SOURCES = Object.freeze(['device', 'daily'])
export const STATES = Object.freeze(['starting', 'listening', 'paused', 'reconnecting'])
// Why a session ends. As voice (ended, idle, moving, limit, busy, denied, unavailable, error), and:
// budget (Slatebox Cloud's daily budget, or an administrator's hold), plan (the person's plan does not
// include listening, or its minutes are used up) and blocked (an administrator's or team's switch,
// or the person can no longer edit the slate).
export const CLOSING_REASONS = Object.freeze(['ended', 'idle', 'moving', 'limit', 'busy', 'denied', 'unavailable', 'error', 'budget', 'plan', 'blocked'])
export const CLOSE_CODES = Object.freeze({
  ended: 1000, idle: 4003, moving: 4004, limit: 4005, busy: 4006, denied: 4401, unavailable: 4503, error: 1011,
  budget: 4007, plan: 4402, blocked: 4403,
})
export const NOTICE_REASONS = Object.freeze(['limit', 'idle', 'allowance', 'gap', 'agents-paused', 'catch-up', 'optout-unknown', 'optout-unheard', 'renumbered'])

export const LIMITS = Object.freeze({
  messageBytes: 8 * 1024,
  instruction: 500,
  speaker: 80,
  caption: 2000,
  summary: 300,
  message: 500,
  speakers: 50,
  // a mic frame at most 250 ms at 24 kHz, as voice
  micFrameBytes: 1 + 12000,
})

// the opt-out page's path (enterprise/server/live/optout-route.mjs) and a typed instruction's intents
// (enterprise/live/requests.mjs STEER_INTENTS, checked equal by live-protocol)
export const OPTOUT_PATH = /^\/live\/optout\/[a-z2-9]{10}$/
export const STEER_INTENT_NAMES = Object.freeze(['make-procon', 'group', 'rename', 'drop', 'focus-on', 'stop-topic', 'none'])
const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const TICKET = /^[A-Za-z0-9_-]{16,128}$/
const ID = /^[A-Za-z0-9_:-]{1,80}$/

export class LiveProtocolError extends Error {
  constructor(message) {
    super(message)
    this.name = 'LiveProtocolError'
  }
}

const textBytes = (text) => (typeof TextEncoder === 'function' ? new TextEncoder().encode(text).length : text.length * 3)
const toText = (data) => {
  if (typeof data === 'string') return data
  if (data instanceof Uint8Array || (typeof ArrayBuffer !== 'undefined' && data instanceof ArrayBuffer)) return new TextDecoder().decode(data)
  return null
}

function parseJson(data) {
  const text = toText(data)
  if (text === null) throw new LiveProtocolError('A message is JSON text.')
  if (textBytes(text) > LIMITS.messageBytes) throw new LiveProtocolError(`A message is at most ${LIMITS.messageBytes} bytes.`)
  let msg
  try {
    msg = JSON.parse(text)
  } catch {
    throw new LiveProtocolError('A message is JSON text.')
  }
  if (!isObject(msg) || typeof msg.type !== 'string') throw new LiveProtocolError('A message is an object with a type.')
  return msg
}

const only = (msg, keys) => {
  const extra = Object.keys(msg).find((key) => key !== 'type' && !keys.includes(key))
  if (extra) throw new LiveProtocolError(`${msg.type} takes no ${String(extra).slice(0, 40)}.`)
}

// one line, no control characters, trimmed
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g
const line = (value) => String(value).replace(CONTROL, ' ').replace(/\s+/g, ' ').trim()

/** A speaker label as the session keeps it: one line, at most LIMITS.speaker characters, or null. */
export const speakerLabel = (value) => {
  if (typeof value !== 'string') return null
  const out = line(value).slice(0, LIMITS.speaker)
  return out || null
}

// ---------- browser → server ----------
const CLIENT = {
  hello(msg) {
    only(msg, ['ticket', 'v', 'source', 'captions'])
    if (typeof msg.ticket !== 'string' || !TICKET.test(msg.ticket)) throw new LiveProtocolError('hello carries the ticket live.open gave.')
    if (msg.v !== LIVE_PROTOCOL_VERSION) throw new LiveProtocolError(`This server speaks listen protocol ${LIVE_PROTOCOL_VERSION}.`)
    const source = msg.source ?? 'device'
    if (!BROWSER_SOURCES.includes(source)) throw new LiveProtocolError(`source is one of ${BROWSER_SOURCES.join(', ')}.`)
    if (msg.captions !== undefined && typeof msg.captions !== 'boolean') throw new LiveProtocolError('captions is true or false.')
    return { type: 'hello', ticket: msg.ticket, v: msg.v, source, captions: msg.captions === true }
  },
  pause(msg) {
    only(msg, [])
    return { type: 'pause' }
  },
  resume(msg) {
    only(msg, [])
    return { type: 'resume' }
  },
  instruct(msg) {
    only(msg, ['text'])
    if (typeof msg.text !== 'string') throw new LiveProtocolError('instruct carries text.')
    const text = line(msg.text)
    if (!text) throw new LiveProtocolError('instruct carries text.')
    if (text.length > LIMITS.instruction) throw new LiveProtocolError(`An instruction is at most ${LIMITS.instruction} characters.`)
    return { type: 'instruct', text }
  },
  optout(msg) {
    only(msg, ['speaker'])
    if (msg.speaker === undefined || msg.speaker === null) return { type: 'optout', speaker: null }
    const speaker = speakerLabel(msg.speaker)
    if (!speaker || String(msg.speaker).length > LIMITS.speaker * 2) throw new LiveProtocolError(`speaker is a label of at most ${LIMITS.speaker} characters.`)
    return { type: 'optout', speaker }
  },
  undo(msg) {
    only(msg, [])
    return { type: 'undo' }
  },
  undoall(msg) {
    only(msg, [])
    return { type: 'undoall' }
  },
  catchup(msg) {
    only(msg, [])
    return { type: 'catchup' }
  },
  end(msg) {
    only(msg, [])
    return { type: 'end' }
  },
  handoff(msg) {
    only(msg, [])
    return { type: 'handoff' }
  },
}
export const CLIENT_TYPES = Object.freeze(Object.keys(CLIENT))

/** A browser message, checked. → the message with only its own fields. Throws LiveProtocolError. */
export function parseClientMessage(data) {
  const msg = parseJson(data)
  const read = Object.hasOwn(CLIENT, msg.type) ? CLIENT[msg.type] : null
  if (!read) throw new LiveProtocolError(`${String(msg.type).slice(0, 40)} is not a listen message.`)
  return read(msg)
}

// ---------- server → browser ----------
const minutesLeft = (value) => value === null || (Number.isInteger(value) && value >= 0)
const SERVER = {
  ready(msg) {
    if (typeof msg.sessionId !== 'string' || !ID.test(msg.sessionId)) throw new LiveProtocolError('ready names the session.')
    if (!Number.isInteger(msg.inRate) || msg.inRate < 8000 || msg.inRate > 48000) throw new LiveProtocolError('ready gives the audio rate.')
    if (!isObject(msg.limits) || !Number.isInteger(msg.limits.sessionMinutes) || !Number.isInteger(msg.limits.idleSeconds)) throw new LiveProtocolError('ready gives the limits.')
    if (msg.optout !== undefined && (typeof msg.optout !== 'string' || !OPTOUT_PATH.test(msg.optout))) throw new LiveProtocolError('ready optout is the opt-out page\'s path.')
    if (msg.elapsedMs !== undefined && (!Number.isInteger(msg.elapsedMs) || msg.elapsedMs < 0)) throw new LiveProtocolError('ready elapsedMs is a whole number of milliseconds.')
    return msg
  },
  status(msg) {
    if (!STATES.includes(msg.state) || !minutesLeft(msg.minutesLeft) || !Array.isArray(msg.speakers) || msg.speakers.length > LIMITS.speakers) throw new LiveProtocolError('status is { state, minutesLeft, speakers }.')
    for (const s of msg.speakers) if (!isObject(s) || typeof s.label !== 'string' || typeof s.out !== 'boolean') throw new LiveProtocolError('a speaker is { label, out }.')
    return msg
  },
  caption(msg) {
    if ((msg.speaker !== null && typeof msg.speaker !== 'string') || typeof msg.text !== 'string' || msg.text.length > LIMITS.caption || typeof msg.final !== 'boolean') throw new LiveProtocolError('caption is { speaker, text, final }.')
    return msg
  },
  saved(msg) {
    if (typeof msg.receiptId !== 'string' || !ID.test(msg.receiptId) || typeof msg.summary !== 'string' || msg.summary.length > LIMITS.summary || !isObject(msg.counts)) throw new LiveProtocolError('saved is { receiptId, summary, counts }.')
    return msg
  },
  undone(msg) {
    if (typeof msg.ok !== 'boolean' || (msg.receiptId !== null && (typeof msg.receiptId !== 'string' || !ID.test(msg.receiptId))) || typeof msg.message !== 'string' || msg.message.length > LIMITS.message) throw new LiveProtocolError('undone is { ok, receiptId, message }.')
    return msg
  },
  steered(msg) {
    if (typeof msg.ok !== 'boolean' || !STEER_INTENT_NAMES.includes(msg.intent) || typeof msg.message !== 'string' || msg.message.length > LIMITS.message) throw new LiveProtocolError('steered is { ok, intent, message }.')
    return msg
  },
  notice(msg) {
    if (!NOTICE_REASONS.includes(msg.reason) || !Number.isInteger(msg.seconds) || msg.seconds < 0) throw new LiveProtocolError('notice is { reason, seconds }.')
    return msg
  },
  closing(msg) {
    if (!CLOSING_REASONS.includes(msg.reason) || typeof msg.message !== 'string') throw new LiveProtocolError('closing is { reason, message }.')
    if (msg.reconnect !== undefined && !(isObject(msg.reconnect) && typeof msg.reconnect.ticket === 'string' && TICKET.test(msg.reconnect.ticket))) throw new LiveProtocolError('closing reconnect is { ticket }.')
    return msg
  },
}
export const SERVER_TYPES = Object.freeze(Object.keys(SERVER))

/** A server message as the browser reads it, checked. Throws LiveProtocolError. */
export function parseServerMessage(data) {
  const msg = parseJson(data)
  const read = Object.hasOwn(SERVER, msg.type) ? SERVER[msg.type] : null
  if (!read) throw new LiveProtocolError(`${String(msg.type).slice(0, 40)} is not a listen message.`)
  return read(msg)
}

/** A server message as JSON text, checked first (the server never sends a shape the browser refuses). */
export function serverMessage(type, fields = {}) {
  const msg = { type, ...fields }
  const read = Object.hasOwn(SERVER, type) ? SERVER[type] : null
  if (!read) throw new LiveProtocolError(`${String(type).slice(0, 40)} is not a listen message.`)
  read(msg)
  return JSON.stringify(msg)
}

/** A call-audio frame, checked: { pcm } (PCM16 bytes). Throws LiveProtocolError for anything else. */
export function decodeAudioFrame(data) {
  let frame
  try {
    frame = decodeFrame(data)
  } catch (error) {
    throw new LiveProtocolError(error?.message || 'An audio frame could not be read.')
  }
  if (frame.kind !== 'mic') throw new LiveProtocolError('The browser sends call audio only.')
  return { pcm: frame.pcm }
}

// Sending a call's action items to an issue tracker (live.actions.push): at most this many at a time (the
// outside agents' cards a single ask proposes), and the words saying where they go.
export const PUSH_LIMITS = Object.freeze({ perPush: 3, where: 120, request: 1000 })
