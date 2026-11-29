// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// One CallSession: the agent listening to a call, modeled on the voice relay's session
// (web/app/server/voice/session.mjs). Audio comes in from one source, goes to the speech-to-text
// provider AI control binds to Listening to calls (stt/), and what is heard comes out as segments
// (enterprise/live/input.mjs) to the pipeline that builds the slate (pipeline.mjs). Listen-only: no
// audio goes back and there are no tools. Keys, the provider's messages and what was said stay
// here; the browser sees status, its own optional captions, what was saved and why it ended.
//
// Two ways in, one session:
//   a browser   on /live/ws (the voice relay's door, api.addSocket): hello { ticket, v, source }
//               within 5 s, the ticket taken once (tickets.mjs), then the relay's admit (the server's
//               and the person's limits). Pause, resume, instruct, optout, undo, catchup and end come from it.
//   a server    feed (Zoom's live meeting audio, zoom/receiver.mjs): no browser socket; the binding
//               is given, audio arrives through source { onFrame, onEnd }, and the same controls are
//               the returned session's methods. A frame may name its speaker ({ pcm, rate, speaker }:
//               Zoom names who is talking in each packet); the session keeps when each one started
//               and names what the provider heard by who was talking then, over the provider's own
//               "Speaker 2". What the browser would be told goes to onReport (the state, minutes
//               left, the speakers) and onEvent (saved, undone, notice) instead.
//
// The life of a session:
//   1. prepare(binding): who may listen (entitlement), the administrator's and team's switches, edit
//      rights on the slate, the hold, the budget and the minutes, and call.listen's provider with its
//      key opened (AI control: aiSettings.resolveFor({ feature: 'call-listen', forRequest: true })).
//   2. The first minute is taken (listen-meter.mjs: the person's listening minutes, and Slatebox's
//      spend on the plan route on Cloud), then the provider's stream opens.
//   3. ready; audio flows; each segment goes to the pipeline sink (speakers who opted out are
//      dropped here, before anything reads them, from the moment they did: enterprise/live/optout.mjs).
//      A final segment that says "Slatebox opt out" opts its speaker out; "Slatebox stop" ends the
//      session (neither reaches the pipeline). The opt-out page (/live/optout/<id>, the roster) is
//      opened here; who opts out there is read every few seconds.
//   4. Each minute: the session's own limits (180 minutes, a 10-minute idle stop, a warning a minute
//      before either), the person may still listen (signed in, switches, edit rights), and the next
//      minute is taken (none while paused).
//   5. moving: the server is stopping (SIGTERM): the browser gets a ticket to carry on at the next
//      server, the same session id (so its updates stay one undoable run), its time carried over,
//      and a gap marked where nothing was heard. A provider stream that drops reconnects the same way.
//
// What is kept (record: liveSessions): who, which slate and team, where the audio came from, the
// provider and model, when, why it ended, minutes, cost and how many updates. Never audio, never a
// caption or an instruction. The transcript (transcripts.mjs) is written apart, line by final line,
// only where the call's retention is above 0 (prepared.retentionDays) and never for a speaker who
// opted out; a call kept with none has its ledger forgotten as it ends (forget).
//
// Pure apart from the injected sockets, stores and timers, so the integration test runs it against
// a fake provider.
import {
  CLOSE_CODES, LIMITS, LIVE_PROTOCOL_VERSION, LiveProtocolError, decodeAudioFrame, parseClientMessage, serverMessage, speakerLabel,
} from '../../common/live/protocol.mjs'
import { CLOSING_WORDS, NOTICE_WORDS, OPTOUT_WORDS, STEER_WORDS, closingMessage } from '../../common/live/words.mjs'
import { CLOSING_WORDS as VOICE_WORDS } from '/imports/api/common/voice-protocol.mjs'
import { InputError, segment as toSegment } from '../../live/input.mjs'
import { createOptOuts, phraseIn, publicSessionId } from '../../live/optout.mjs'
import { sessionStop } from './allowance.mjs'
import { resample, pcmMs } from './stt/pcm.mjs'
import { livePrincipal } from './principal.mjs'

const OPEN = 1
const MIN = 60_000
// a server feed's speaker changes kept, and how early a sentence may start before its speaker's packets
const VOICE_KEEP = 4000
const VOICE_SLACK_MS = 400
export const SESSION_TIMING = Object.freeze({
  helloMs: 5_000, connectMs: 15_000, pingMs: 20_000, tickMs: 60_000,
  maxClientBuffer: 1024 * 1024, maxMessagesPerSecond: 20,
  // a provider stream that drops is opened again this many times in one session
  sttRetries: 3,
  // a minute check that fails this many times in a row ends the session
  allowedFailures: 2,
  warnMs: 60_000,
  // how long a closing session waits for the provider's last finals before the pipeline ends
  drainMs: 3_000,
  // how often the opt-out page's choices are read
  rosterMs: 5_000,
})

// a pipeline that keeps nothing (no sink given): what is heard goes nowhere
const NO_PIPELINE = Object.freeze({
  segment() {}, gap() {}, instruct: async () => ({ ok: false }), optout() {}, undo: async () => ({ ok: false }), undoAll: async () => ({ ok: false }), catchUp: async () => ({ ok: false }), end: async () => {}, windows: () => 0,
})

/**
 * deps: {
 *   client?               the browser's ws-like socket (browser way in)
 *   source?, binding?     a server feed: { onFrame(fn({ pcm, rate, speaker? })), onEnd(fn(reason)) } and its
 *                         binding { userId, slateId, source, resume?, toldAt? } (server way in)
 *   onReport?(view), onEvent?(type, fields)   a server feed's: what a browser would be told
 *   endsWithSource?       false: the source's end does not close the session (its owner decides)
 *   admit?(binding)       → { ok } | { ok: false, reason, message } (the relay's limits)
 *   redeem(ticket)        → { userId, surface, slateId, resume } | null
 *   prepare(binding)      → prepared (see open.mjs prepare) | { error: closing reason, code?, message? }
 *   meterFor({ binding, prepared, sessionId }) → listen-meter.mjs createListenMeter
 *   openStream(opts)      → stt/index.mjs openStream with connect and fetchFor bound
 *   pipelineFor?({ session, emit, isOut, refreshOuts }) → sink { segment, gap, instruct, optout, undo, catchUp, end, windows }
 *                         (pipeline.mjs createLivePipeline's open; isOut(label, t0) and refreshOuts():
 *                         who opted out, so a window that closed before an opt-out was read drops them too)
 *   local?                { add(id, session), remove(id, session) }: this server's running sessions, so
 *                         an action (Zoom's panel, a typed "Slatebox stop") reaches the session itself
 *   mintReconnect({ binding, resume }) → ticket
 *   handOff?({ binding, resume })  a server feed's moving (no browser to hand a ticket to)
 *   allowed?(binding, prepared) → null | { reason: 'blocked' | 'plan' | 'budget' | 'denied', code?, message? }
 *   record?               { start(doc), tick(id, run, set, inc), end(id, run, set, inc) } (liveSessions)
 *   audit?                { sessionStarted(entry), sessionEnded(entry), optOut(entry) } (audit.mjs liveAudit)
 *   roster?               store.mjs createRoster (the opt-out page); newPublicId?() its page id
 *   transcriptFor?({ sessionId, slateId, orgId, retentionDays, runId, isOut }) → transcripts.mjs
 *                         createTranscriptWriter's writer, or null (retention 0)
 *   forget?(sessionId)    a call kept with no transcript ended: its ledger goes (retention.mjs forgetCall)
 *   config()              liveConfig as it stands now; cloud
 *   timing, now, setTimer, clearTimer, setTick, clearTick, newId, log
 * }
 * → { id, close(reason, message?), moving(), done, state(), userId(), admitted(), pause(), resume(),
 *     instruct(text), optout(speaker), undo(), undoAll(), catchUp(), end(), segments(), markGap(), elapsedMs() }
 */
export function createCallSession(deps) {
  const {
    client = null, redeem, prepare, meterFor, openStream, mintReconnect, admit = async () => ({ ok: true }),
    allowed = async () => null, record = null, audit = null, pipelineFor = null, handOff = null, config, roster = null,
    transcriptFor = null, forget = null, onReport = null, onEvent = null, local = null,
    cloud = false, now = Date.now, newId, log = console,
  } = deps
  const newPublicId = deps.newPublicId || (() => publicSessionId(globalThis.crypto.getRandomValues(new Uint8Array(10))))
  const timing = { ...SESSION_TIMING, ...(deps.timing || {}) }
  const setTimer = deps.setTimer || setTimeout
  const clearTimer = deps.clearTimer || clearTimeout
  const setTick = deps.setTick || setInterval
  const clearTick = deps.clearTick || clearInterval
  const serverFeed = !client

  let id = newId()
  const run = newId()
  let phase = 'hello'
  let binding = null
  let prepared = null
  let meter = null
  let stream = null
  let sink = NO_PIPELINE
  let source = 'device'
  let captions = false
  let startedAt = null
  let lastSpeechAt = null
  let streamOffset = 0
  let sttRetries = 0
  let paused = false
  let allowFails = 0
  let meterFails = 0
  let ticker = null
  let pingTimer = null
  let awaitingPong = false
  let windowAt = 0
  let windowCount = 0
  let resumed = false
  let recorded = { minutes: 0, cost: 0 }
  let heardSegments = 0
  // closing: the provider's last finals may still come (they go to the pipeline before it ends)
  let draining = false
  let drained = null
  const warned = new Set()
  const speakers = new Map()
  const optedOut = createOptOuts()
  let rosterId = null
  let rosterTimer = null
  // whether the provider has named any speaker, and the labels it named (its own "Speaker 2", which
  // starts over when its stream opens again), apart from a server feed's names
  let sawLabel = false
  const providerLabels = new Set()
  let transcript = null
  // a server feed's speakers by when they started talking, in the provider stream's own time
  let voices = []
  let audioMs = 0
  const timers = new Set()
  let doneResolve
  const done = new Promise((resolve) => { doneResolve = resolve })

  const later = (fn, ms) => {
    const handle = setTimer(() => { timers.delete(handle); fn() }, ms)
    timers.add(handle)
    return handle
  }
  const cancelTimer = (handle) => {
    if (!handle) return
    clearTimer(handle)
    timers.delete(handle)
  }
  const limits = () => config().limits

  // ---------- to the browser ----------
  const clientOpen = () => Boolean(client) && client.readyState === OPEN
  function toClient(type, fields) {
    if (!clientOpen()) return
    if ((client.bufferedAmount || 0) > timing.maxClientBuffer) {
      close('error', CLOSING_WORDS.slow)
      return
    }
    client.send(serverMessage(type, fields))
  }
  const speakerList = () => [...speakers.keys()].slice(0, LIMITS.speakers).map((label) => ({ label, out: optedOut.has(label) }))
  const status = () => {
    const view = {
      state: phase === 'live' ? (paused ? 'paused' : 'listening') : phase === 'reconnecting' ? 'reconnecting' : 'starting',
      minutesLeft: meter?.leftMinutes?.() ?? null,
      speakers: speakerList(),
    }
    if (serverFeed && onReport) {
      try { onReport(view) } catch { /* the feed's own */ }
    }
    return toClient('status', view)
  }
  const told = (type, fields) => {
    if (serverFeed && onEvent) {
      try { onEvent(type, fields) } catch { /* the feed's own */ }
    }
  }
  const notice = (reason, seconds) => {
    const fields = { reason, seconds: Math.max(0, Math.round(seconds)) }
    told('notice', fields)
    return toClient('notice', fields)
  }

  // ---------- the pipeline's view of the session ----------
  const sessionView = () => Object.freeze({
    id, starterId: binding.userId, slateId: binding.slateId, shareId: prepared.slate?.shareId ?? null, orgId: prepared.orgId ?? null,
    source, plan: prepared.plan ?? null, startedAt, resumed,
    principal: (runId) => livePrincipal({ id, starterId: binding.userId }, runId),
  })
  // what the pipeline may say to the browser: saved and undone updates and notices, never anything it heard
  function emit(type, fields) {
    if (type !== 'saved' && type !== 'undone' && type !== 'notice' && type !== 'status') return
    if (type === 'status') return status()
    told(type, fields)
    try {
      toClient(type, fields)
    } catch (error) {
      log.warn?.(`[live] ${id}: the pipeline sent a ${type} the browser could not read: ${error?.message}`)
    }
  }
  const quietly = async (fn) => {
    try {
      return await fn()
    } catch (error) {
      log.error?.(`[live] ${id}: the pipeline failed: ${error?.message}`)
      return undefined
    }
  }

  // ---------- speech to text ----------
  function openProvider() {
    // the provider's times start again with each stream
    voices = []
    audioMs = 0
    const opened = openStream({
      protocol: prepared.protocol, connection: prepared.connection, rules: prepared.rules ?? null,
      onEvent: (event) => onSttEvent(event, opened),
    })
    return opened
  }

  function onSttEvent(event, from) {
    if (from !== stream) return undefined
    if (phase === 'closed') {
      if (draining && event.type === 'segment') heard(event)
      if (event.type === 'closed') drained?.()
      return undefined
    }
    switch (event.type) {
      case 'ready':
        if (phase === 'connecting') return goLive()
        if (phase === 'reconnecting') {
          // the new stream's times start now: audio sent while it was opening was not heard
          streamOffset = elapsed()
          phase = 'live'
          status()
        }
        return undefined
      case 'speech':
        lastSpeechAt = now()
        return undefined
      case 'segment':
        return heard(event)
      case 'closed':
        if (!event.unexpected || phase === 'closing') return undefined
        return providerLost()
      case 'error':
        log.warn?.(`[live] ${id}: the listening provider reported ${String(event.code || 'an error').slice(0, 60)}`)
        return undefined
      default:
        return undefined
    }
  }

  function heard(event) {
    if (phase !== 'live' && phase !== 'reconnecting' && !draining) return
    // a server feed names its speakers (who was talking when this was said), over the provider's labels
    const named = voices.length ? voiceAt(Number(event.t0) || 0) : null
    const label = speakerLabel(named ?? event.speakerLabel ?? '') || null
    if (label) {
      sawLabel = true
      if (!named) providerLabels.add(label)
    }
    // a speaker who opted out is dropped before anything reads what they said, from that moment on
    if (label && optedOut.drops(label, streamOffset + (Number(event.t0) || 0))) return
    let seg
    try {
      seg = toSegment({
        sessionId: id, source, speakerLabel: label, text: event.text, final: Boolean(event.final),
        t0: streamOffset + (Number(event.t0) || 0), t1: streamOffset + Math.max(Number(event.t0) || 0, Number(event.t1) || 0),
      })
    } catch (error) {
      if (error instanceof InputError) return
      throw error
    }
    lastSpeechAt = now()
    warned.delete('idle')
    // the spoken phrases: "Slatebox stop" ends the session, "Slatebox opt out" opts its speaker out.
    // Neither reaches the pipeline (a speaker without a label cannot be told apart, so is not opted out).
    if (seg.final && !draining) {
      const phrase = phraseIn(seg.text)
      if (phrase === 'stop') {
        close('ended')
        return
      }
      if (phrase === 'optout') {
        // a provider that does not tell speakers apart gives no label: the starter is told so, and
        // nothing is said to be done that is not
        if (label) optout(label, { at: seg.t0, via: 'spoken' }).catch(() => {})
        else notice('optout-unknown', 0)
        return
      }
    }
    if (label && !speakers.has(label) && speakers.size < LIMITS.speakers) {
      speakers.set(label, true)
      if (rosterId) Promise.resolve(roster.speakers(rosterId, [label])).catch(() => {})
      status()
    }
    if (seg.final) heardSegments += 1
    // the transcript (retention above 0 only): the final line, never an opted-out speaker's
    if (seg.final && transcript) transcript.add(seg).catch((error) => log.warn?.(`[live] ${id}: a transcript line was not kept: ${error?.message}`))
    if (captions) toClient('caption', { speaker: label, text: seg.text.slice(0, LIMITS.caption), final: seg.final })
    quietly(() => sink.segment(seg))
  }

  // The provider's stream dropped: opened again (a gap is marked where nothing was heard), a few times.
  function providerLost() {
    if (phase !== 'live' && phase !== 'reconnecting') return
    sttRetries += 1
    if (sttRetries > timing.sttRetries) {
      close('unavailable')
      return
    }
    phase = 'reconnecting'
    status()
    const at = elapsed()
    quietly(() => sink.gap({ at, reason: 'provider' }))
    notice('gap', 0)
    streamOffset = at
    // the provider's own numbers start over with the new stream: the ones that opted out stay out,
    // and the starter is told that whoever opted out should do it again
    if (optedOut.labels().some((label) => providerLabels.has(label))) notice('renumbered', 0)
    providerLabels.clear()
    stream = openProvider()
    const opened = stream
    later(() => { if (stream === opened && phase === 'reconnecting') close('unavailable') }, timing.connectMs)
  }

  const elapsed = () => (startedAt === null ? 0 : Math.max(0, now() - startedAt))

  // who was talking at t (ms in the provider stream's time): the last one who started by then
  function voiceAt(t) {
    let found = null
    for (const voice of voices) {
      if (voice.at > t + VOICE_SLACK_MS) break
      found = voice.label
    }
    return found
  }

  // ---------- audio in ----------
  function onAudio({ pcm, rate, speaker = null }) {
    if (phase !== 'live' || paused || !stream) return
    const inRate = stream.inRate
    const given = rate || inRate
    const bytes = given === inRate ? pcm : resample(pcm, given, inRate)
    if (serverFeed && speaker) {
      const label = speakerLabel(String(speaker))
      if (label && voices.at(-1)?.label !== label) {
        voices.push({ at: audioMs, label })
        if (voices.length > VOICE_KEEP) voices = voices.slice(-VOICE_KEEP)
      }
    }
    const ms = pcmMs(pcm.byteLength, given)
    if (stream.write(bytes)) {
      audioMs += ms
      meter?.heard(ms)
    }
  }

  // ---------- browser messages ----------
  async function onClientMessage(data, isBinary) {
    if (phase === 'closed' || phase === 'closing') return undefined
    if (isBinary) {
      if (phase !== 'live') return undefined
      let frame
      try {
        frame = decodeAudioFrame(data)
      } catch {
        return close('error', CLOSING_WORDS.unreadable)
      }
      return onAudio({ pcm: frame.pcm, rate: stream?.inRate })
    }
    let msg
    try {
      msg = parseClientMessage(data)
    } catch (error) {
      if (error instanceof LiveProtocolError) return close(phase === 'hello' ? 'denied' : 'error', phase === 'hello' ? CLOSING_WORDS.denied : CLOSING_WORDS.unreadable)
      throw error
    }
    if (phase === 'hello') {
      if (msg.type !== 'hello') return close('denied', CLOSING_WORDS.denied)
      return hello(msg)
    }
    const at = now()
    if (at - windowAt >= 1000) { windowAt = at; windowCount = 0 }
    windowCount += 1
    if (windowCount > timing.maxMessagesPerSecond) return close('error', CLOSING_WORDS.flood)
    if (msg.type === 'end') return close('ended')
    if (phase !== 'live' && phase !== 'reconnecting') return undefined
    switch (msg.type) {
      case 'pause': return pause()
      case 'resume': return resume()
      case 'instruct': return instruct(msg.text)
      case 'optout': return optout(msg.speaker)
      case 'undo': return undo()
      case 'undoall': return undoAll()
      case 'catchup': return catchUp()
      // the page reloads: a ticket to carry on after it, as when the server moves
      case 'handoff': return moving()
      default: return undefined
    }
  }

  async function hello(msg) {
    phase = 'preparing'
    const taken = await Promise.resolve(redeem(msg.ticket)).catch(() => null)
    if (!taken) return close('denied', CLOSING_WORDS.denied)
    source = msg.source
    captions = msg.captions
    return begin({ ...taken, source })
  }

  async function begin(given) {
    binding = given
    if (binding.resume?.sessionId) {
      id = binding.resume.sessionId
      resumed = true
    }
    const admitted = await Promise.resolve(admit(binding)).catch(() => ({ ok: false, reason: 'unavailable' }))
    if (phase !== 'preparing') return undefined
    if (!admitted?.ok) {
      const reason = admitted?.reason === 'busy' ? 'busy' : (admitted?.reason || 'busy')
      const message = admitted?.message === VOICE_WORDS.another ? CLOSING_WORDS.another : (CLOSING_WORDS[reason] || CLOSING_WORDS.busy)
      return close(reason, message)
    }
    const ready = await Promise.resolve(prepare(binding)).catch((error) => {
      log.error?.(`[live] ${id}: prepare failed: ${error?.message}`)
      return { error: 'unavailable' }
    })
    if (phase !== 'preparing') return undefined
    if (!ready || ready.error) return close(ready?.error || 'unavailable', ready?.message || closingMessage(ready?.error || 'unavailable', { cloud, code: ready?.code ?? null, plan: ready?.plan ?? null }))
    prepared = ready
    meter = meterFor({ binding, prepared, sessionId: id })
    const first = await meter.start()
    if (phase !== 'preparing') return undefined
    if (!first.ok) return close(first.close, closingMessage(first.close, { cloud, code: first.close === 'plan' ? 'allowance-used' : null, plan: prepared.plan ?? null }))
    sink = pipelineFor ? (pipelineFor({
      session: sessionView(), emit,
      isOut: (label, t0) => optedOut.drops(label, t0),
      refreshOuts: () => readRoster(),
    }) || NO_PIPELINE) : NO_PIPELINE
    // the opt-out page (a session that moved keeps its own)
    if (roster) rosterId = await Promise.resolve(roster.open(id, newPublicId)).catch((error) => { log.warn?.(`[live] ${id}: no opt-out page: ${error?.message}`); return null })
    if (phase !== 'preparing') return undefined
    // who opted out before (a session that moved or a page that reloaded): out from its first word here
    if (rosterId) {
      const outs = await Promise.resolve(roster.outs(rosterId)).catch(() => [])
      for (const { label } of outs || []) {
        if (optedOut.add(label, 0) && !speakers.has(label) && speakers.size < LIMITS.speakers) speakers.set(label, true)
      }
    }
    if (phase !== 'preparing') return undefined
    try { local?.add(id, api) } catch { /* the registry's own */ }
    phase = 'connecting'
    try {
      stream = openProvider()
    } catch (error) {
      log.error?.(`[live] ${id}: no listening stream: ${error?.message}`)
      return close('unavailable')
    }
    const opening = stream
    later(() => { if (phase === 'connecting' && stream === opening) close('unavailable') }, timing.connectMs)
    return undefined
  }

  function goLive() {
    phase = 'live'
    const at = now()
    const carried = Number.isInteger(binding.resume?.elapsedMs) ? Math.max(0, Math.min(binding.resume.elapsedMs, limits().sessionMinutes * MIN)) : 0
    startedAt = at - carried
    streamOffset = carried
    lastSpeechAt = at
    toClient('ready', {
      sessionId: id, v: LIVE_PROTOCOL_VERSION, inRate: stream.inRate, resumed,
      limits: { sessionMinutes: limits().sessionMinutes, idleSeconds: limits().idleMinutes * 60 },
      ...(rosterId && { optout: `/live/optout/${rosterId}` }),
      elapsedMs: Math.round(carried),
    })
    status()
    try {
      transcript = transcriptFor ? transcriptFor({
        sessionId: id, slateId: binding.slateId, orgId: prepared.orgId ?? null, retentionDays: Number.isInteger(prepared.retentionDays) ? prepared.retentionDays : 0,
        runId: run, isOut: (label, t0) => optedOut.drops(label, t0),
      }) : null
    } catch (error) {
      log.warn?.(`[live] ${id}: no transcript: ${error?.message}`)
      transcript = null
    }
    // every few seconds: who opted out on the page, and a stop asked from another server
    rosterTimer = setTick(() => {
      readRoster().catch((error) => log.warn?.(`[live] ${id}: the opt-out page could not be read: ${error?.message}`))
      stopAsked().catch(() => {})
    }, timing.rosterMs)
    record?.start({
      _id: id, run, userId: binding.userId, slateId: binding.slateId, shareId: prepared.slate?.shareId ?? null, orgId: prepared.orgId ?? null,
      source, plan: prepared.plan ?? null, provider: prepared.provider ?? null, model: prepared.model ?? null,
      startedAt: new Date(startedAt), lastTickAt: new Date(at), resumed, paused: false,
      // when the person told the room (Tell the room, before Start): kept with the session
      ...(Number.isFinite(binding.toldAt) && { toldAt: new Date(binding.toldAt) }),
    }).catch((error) => log.warn?.(`[live] ${id}: session not recorded: ${error?.message}`))
    if (resumed) {
      // the moment between the old server and this one was not heard
      quietly(() => sink.gap({ at: carried, reason: 'moving' }))
      notice('gap', 0)
    } else {
      Promise.resolve(audit?.sessionStarted?.({
        slate: { _id: prepared.slate?.shareId ?? binding.slateId, name: prepared.slate?.name }, orgId: prepared.orgId ?? null, source,
        provider: prepared.provider ?? null, actor: { kind: 'person', userId: binding.userId },
      })).catch(() => {})
    }
    ticker = setTick(() => { tick().catch((error) => log.error?.(`[live] ${id}: tick failed: ${error?.message}`)) }, timing.tickMs)
  }

  async function tick() {
    if (phase !== 'live' && phase !== 'reconnecting') return undefined
    const at = now()
    const lim = limits()
    const stop = sessionStop({ startedAt, lastSpeechAt, now: at, limits: lim })
    if (stop === 'session-limit') return close('limit')
    if (stop === 'idle') return close('idle')
    // a minute before the end: said once (the quiet one again after someone speaks)
    const toLimit = lim.sessionMinutes * MIN - (at - startedAt)
    const toIdle = lim.idleMinutes * MIN - (at - (lastSpeechAt ?? startedAt))
    if (toLimit <= timing.warnMs && !warned.has('limit')) {
      warned.add('limit')
      notice('limit', toLimit / 1000)
    } else if (toIdle <= timing.warnMs && !warned.has('idle')) {
      warned.add('idle')
      notice('idle', toIdle / 1000)
    }
    // the person may still listen here (signed in, the switches, edit rights): a check that fails twice ends it
    let refusal
    try {
      refusal = await allowed(binding, prepared)
      allowFails = 0
    } catch (error) {
      allowFails += 1
      log.warn?.(`[live] ${id}: the minute check failed: ${error?.message}`)
      refusal = allowFails < timing.allowedFailures ? null : { reason: 'error' }
    }
    if (phase !== 'live' && phase !== 'reconnecting') return undefined
    if (refusal) return close(refusal.reason, refusal.message || closingMessage(refusal.reason, { cloud, code: refusal.code ?? null, plan: prepared.plan ?? null }))
    if (config().hold === 'all') return close('budget', closingMessage('budget', { cloud, code: 'held' }))
    // a minute that cannot be counted is not listened to for long: twice in a row ends the session
    let next
    try {
      next = paused ? await meter.rest() : await meter.tick()
      meterFails = 0
    } catch (error) {
      meterFails += 1
      log.warn?.(`[live] ${id}: the minute could not be counted: ${error?.message}`)
      if (phase !== 'live' && phase !== 'reconnecting') return undefined
      if (meterFails >= timing.allowedFailures) return close('unavailable')
      return undefined
    }
    if (phase !== 'live' && phase !== 'reconnecting') return undefined
    if (!next.ok) return close(next.close, closingMessage(next.close, { cloud, code: next.close === 'plan' ? 'allowance-used' : null, plan: prepared.plan ?? null }))
    if (!paused && next.leftMinutes === 0 && !warned.has('allowance')) {
      warned.add('allowance')
      notice('allowance', timing.tickMs / 1000)
    }
    writeTick()
    status()
    return undefined
  }

  function writeTick() {
    if (!record || !meter) return
    const minutes = meter.minutes()
    const cost = meter.costMicros()
    const inc = { minutes: minutes - recorded.minutes, costMicros: cost - recorded.cost }
    recorded = { minutes, cost }
    record.tick(id, run, { lastTickAt: new Date(now()), windows: sink.windows?.() ?? 0 }, inc).catch(() => {})
  }

  // ---------- controls (the browser's messages, or a server feed's own calls) ----------
  async function pause() {
    if (phase !== 'live' || paused) return
    paused = true
    status()
    // the Listening badge others see says paused too (liveSessions: no transcript, only the state)
    if (record) Promise.resolve().then(() => record.tick(id, run, { paused: true })).catch(() => {})
  }
  async function resume() {
    if (phase !== 'live' || !paused) return undefined
    // heard again at once; the minute it listens in is taken, or the session closes
    paused = false
    lastSpeechAt = now()
    const next = await meter.resume()
    if (!next.ok) return close(next.close, closingMessage(next.close, { cloud, code: next.close === 'plan' ? 'allowance-used' : null, plan: prepared.plan ?? null }))
    status()
    if (record) Promise.resolve().then(() => record.tick(id, run, { paused: false })).catch(() => {})
    return undefined
  }
  async function instruct(text) {
    if (phase !== 'live' && phase !== 'reconnecting') return { ok: false, intent: 'none', receiptId: null, code: 'not_listening', message: STEER_WORDS.notListening }
    // the phrases typed: the person who typed them (the one who started the agent); never sent to the model
    const phrase = phraseIn(text)
    if (phrase === 'stop') {
      close('ended')
      return { ok: true, intent: 'none', receiptId: null, code: 'stopped', message: CLOSING_WORDS.ended }
    }
    if (phrase === 'optout') {
      const out = await optout(null, { via: 'typed' })
      return { ok: Boolean(out?.ok), intent: 'none', receiptId: null, code: out?.ok ? 'opted_out' : 'unknown_speaker', message: out?.message || NOTICE_WORDS['optout-unknown'] }
    }
    return quietly(() => sink.instruct(text, { at: Math.round(elapsed()) }))
  }
  /**
   * A speaker opted out (typed, spoken or on the page): what they say from `at` (ms from the call's
   * start; now when not given) is dropped. Without a label: the person who started the agent, by the
   * name the call labels them with (Daily and Zoom label people so), and only once the agent has heard
   * that name: a label this call never gave is never marked out (the starter is told instead).
   * → { ok, message }
   */
  async function optout(speaker = null, { at = null, via = 'typed' } = {}) {
    if (phase !== 'live' && phase !== 'reconnecting') return { ok: false, message: STEER_WORDS.notListening }
    let label = speakerLabel(speaker ?? '') || null
    if (!label) {
      const own = speakerLabel(prepared.starterName ?? '') || null
      if (!own || !speakers.has(own)) {
        const reason = sawLabel ? 'optout-unheard' : 'optout-unknown'
        notice(reason, 0)
        return { ok: false, message: NOTICE_WORDS[reason] }
      }
      label = own
    }
    const from = Number.isFinite(at) ? at : Math.round(elapsed())
    if (!optedOut.add(label, from)) return { ok: optedOut.has(label), message: OPTOUT_WORDS.done(label) }
    if (!speakers.has(label) && speakers.size < LIMITS.speakers) speakers.set(label, true)
    await quietly(() => sink.optout(label, from))
    // a line of theirs written in the moment before the opt-out reached here goes too
    if (transcript) await Promise.resolve(transcript.dropFrom(label, from)).catch(() => {})
    if (rosterId && via !== 'page') {
      await Promise.resolve(roster.speakers(rosterId, [label])).catch(() => {})
      await Promise.resolve(roster.optOut(rosterId, label)).catch(() => {})
    }
    // the activity log: that someone opted out and how many have, never who
    Promise.resolve(audit?.optOut?.({
      slate: { _id: prepared.slate?.shareId ?? binding.slateId, name: prepared.slate?.name }, orgId: prepared.orgId ?? null, source, count: optedOut.size,
      actor: { kind: 'person', userId: binding.userId },
    })).catch(() => {})
    status()
    return { ok: true, message: OPTOUT_WORDS.done(label) }
  }
  // a stop asked through another server (the row's stopAsked)
  async function stopAsked() {
    if (!record?.get || (phase !== 'live' && phase !== 'reconnecting')) return
    const row = await record.get(id)
    if (row?.stopAsked && (phase === 'live' || phase === 'reconnecting')) close('ended')
  }
  // who opted out on the page since: from the moment they did
  async function readRoster() {
    if (!rosterId || (phase !== 'live' && phase !== 'reconnecting')) return
    const outs = await roster.outs(rosterId)
    for (const { label, at } of outs) {
      if (optedOut.has(label)) continue
      const wall = at instanceof Date ? at.getTime() : Number(at)
      await optout(label, { at: Number.isFinite(wall) && startedAt !== null ? Math.max(0, wall - startedAt) : null, via: 'page' })
    }
  }
  async function undo() {
    if (phase !== 'live' && phase !== 'reconnecting') return undefined
    return quietly(() => sink.undo())
  }
  async function undoAll() {
    if (phase !== 'live' && phase !== 'reconnecting') return undefined
    return quietly(() => sink.undoAll?.())
  }
  async function catchUp() {
    if (phase !== 'live' && phase !== 'reconnecting') return undefined
    return quietly(() => sink.catchUp?.())
  }

  /**
   * A server feed's stream dropped and cannot be resumed (Zoom's): the moment is marked on the slate
   * (a "Gap in listening at 2:41 PM" note, in the call's own time zone where known), before the
   * session closes.
   */
  async function markGap({ reason = 'dropped', timeZone = null } = {}) {
    if (phase !== 'live' && phase !== 'reconnecting') return undefined
    const at = Math.round(elapsed())
    notice('gap', 0)
    return quietly(() => sink.gap({ at, reason, note: true, wallAt: now(), timeZone }))
  }

  // ---------- the end ----------
  /** This server is stopping (SIGTERM): a ticket to carry on at the next one. */
  async function moving() {
    if (phase === 'closing' || phase === 'closed') return undefined
    if ((phase !== 'live' && phase !== 'reconnecting') || !binding) return close('moving')
    const wasPhase = phase
    phase = 'closing'
    const resume = { sessionId: id, elapsedMs: Math.round(elapsed()) }
    let ticket = null
    try {
      if (serverFeed) await handOff?.({ binding, resume })
      else ticket = await mintReconnect({ binding, resume })
    } catch (error) {
      log.warn?.(`[live] ${id}: no reconnect ticket: ${error?.message}`)
    }
    phase = wasPhase
    return close('moving', CLOSING_WORDS.moving, ticket ? { reconnect: { ticket } } : {})
  }

  function close(reason, message = closingMessage(reason, { cloud }), extra = {}) {
    if (phase === 'closed') return done
    if (phase === 'closing' && reason !== 'moving') return done
    const wasLive = startedAt !== null
    phase = 'closed'
    told('closing', { reason, message: String(message).slice(0, LIMITS.message) })
    for (const handle of timers) clearTimer(handle)
    timers.clear()
    if (ticker) clearTick(ticker)
    ticker = null
    if (pingTimer) clearTick(pingTimer)
    pingTimer = null
    if (rosterTimer) clearTick(rosterTimer)
    rosterTimer = null
    try { local?.remove(id, api) } catch { /* the registry's own */ }
    // the page goes with the session (a session that moves keeps it for the next server)
    if (rosterId && reason !== 'moving') Promise.resolve(roster.close(rosterId)).catch(() => {})
    try {
      if (clientOpen()) {
        client.send(serverMessage('closing', { reason, message: String(message).slice(0, LIMITS.message), ...extra }))
        client.close(CLOSE_CODES[reason] ?? 1011, reason)
      }
    } catch { /* the browser is gone */ }
    // what was being said when it stopped still reaches the pipeline (a stream that says when it is closed)
    const waitsForFinals = wasLive && typeof stream?.state === 'function' && stream.state() === 'ready'
    const lastFinals = waitsForFinals
      ? new Promise((resolve) => {
        draining = true
        const timer = setTimer(() => resolve(), timing.drainMs)
        drained = () => { clearTimer(timer); resolve() }
      })
      : Promise.resolve()
    try { stream?.close() } catch { /* already closed */ }
    const finished = (async () => {
      await lastFinals
      draining = false
      if (meter) await meter.end({ heard: wasLive, reason }).catch(() => ({ ok: false }))
      if (prepared) await quietly(() => sink.end({ reason }))
      // kept with no transcript: nothing of what was said outlives the call (a call that moves keeps it for the next server)
      if (prepared && reason !== 'moving' && !(prepared.retentionDays > 0) && forget) await quietly(() => forget(id))
      if (!wasLive) return
      const ran = elapsed()
      if (record && meter) {
        const inc = { minutes: meter.minutes() - recorded.minutes, costMicros: meter.costMicros() - recorded.cost }
        recorded = { minutes: meter.minutes(), cost: meter.costMicros() }
        await record.end(id, run, { state: reason === 'moving' ? 'moving' : 'ended', endedAt: new Date(now()), reason, windows: sink.windows?.() ?? 0 }, inc).catch(() => {})
      }
      if (reason !== 'moving') {
        await Promise.resolve(audit?.sessionEnded?.({
          slate: { _id: prepared.slate?.shareId ?? binding.slateId, name: prepared.slate?.name }, orgId: prepared.orgId ?? null, source,
          provider: prepared.provider ?? null, minutes: Math.ceil(ran / MIN), windows: sink.windows?.() ?? 0, actor: { kind: 'person', userId: binding.userId },
        })).catch(() => {})
      }
    })()
    finished.catch((error) => log.error?.(`[live] ${id}: closing: ${error?.message}`)).finally(() => doneResolve({ reason }))
    return done
  }

  const api = {
    get id() { return id },
    close, moving, done,
    state: () => phase,
    userId: () => binding?.userId ?? null,
    admitted: () => binding !== null,
    pause, resume, instruct, optout, undo, undoAll, catchUp,
    end: () => close('ended'),
    segments: () => heardSegments,
    markGap,
    elapsedMs: () => Math.round(elapsed()),
  }

  // ---------- wiring ----------
  if (client) {
    const helloTimer = later(() => { if (phase === 'hello') close('denied', CLOSING_WORDS.denied) }, timing.helloMs)
    client.on('message', (data, isBinary) => {
      onClientMessage(data, isBinary).catch((error) => {
        log.error?.(`[live] ${id}: ${error?.message}`)
        close('error')
      })
    })
    client.on('close', () => {
      cancelTimer(helloTimer)
      if (phase !== 'closed') close('ended')
    })
    client.on('pong', () => { awaitingPong = false })
    client.on('error', () => {})
    pingTimer = setTick(() => {
      if (!clientOpen()) return
      if (awaitingPong) {
        try { client.terminate?.() } catch { /* gone */ }
        close('error')
        return
      }
      awaitingPong = true
      try { client.ping?.() } catch { /* gone */ }
    }, timing.pingMs)
  } else {
    // a server feed: its binding is given, its audio comes through the source
    if (!deps.binding || !deps.source) throw new Error('A call session needs a browser socket, or a binding and an audio source.')
    source = deps.binding.source || 'zoom.rtms'
    deps.source.onFrame((frame) => onAudio(frame))
    // the feed's owner may decide what the source's end means (Zoom's receiver: a pause, a stop, a drop)
    if (deps.endsWithSource !== false) deps.source.onEnd((reason) => { if (phase !== 'closed') close(reason === 'moving' ? 'moving' : 'ended') })
    phase = 'preparing'
    Promise.resolve().then(() => begin({ ...deps.binding, surface: 'call.listen' })).catch((error) => {
      log.error?.(`[live] ${id}: ${error?.message}`)
      close('error')
    })
  }

  return api
}
