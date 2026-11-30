// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// What Zoom's webhooks start and stop (routes.mjs hands each verified event here):
//   meeting.rtms_started  the meeting's pending row (made by the side panel's Start listening,
//                         live.zoom.prepare; any server) is taken by this server; with none, or with
//                         settings.live.zoom.rtms off, the event is ignored (its kind is logged, nothing
//                         else). Then the stream (rtms.mjs) is opened with the Zoom app's client id and
//                         secret, and a CallSession (session.mjs, source zoom.rtms) listens to it as the
//                         row's Slatebox person on the row's slate: every check of a browser session
//                         runs again at its start and each minute (plan, switches, edit rights,
//                         minutes, the provider). A row that carries resume (a pause, or a stream that
//                         dropped) goes on as the same call: same session id, one undoable run.
//   meeting.rtms_stopped  the row is asked to stop (unless the panel asked to pause): the server holding
//                         the stream ends the call and the agent adds its recap.
//   app_deauthorized      everything Slatebox keeps for that Zoom user: their Zoom connection (revoked
//                         at Zoom and forgotten, as Disconnect does), their pending and paused streams,
//                         everything kept of their Zoom calls (transcripts, ledgers, receipts, the
//                         agent's notes; their streams end first, with no recap), and the link; recorded as
//                         live.zoom.deauthorized for each Slatebox account.
// The server holding a stream reads its row every few seconds: the panel's Pause (the call is
// handed on: pending again with resume, for 30 minutes) or Stop (ended, with the recap), and a row
// that went (deauthorized) ends it. The stream's own end decides the rest: Zoom stopped it (a row
// that says pause hands it on, else it ends), or it dropped (a "Gap in listening" note, then handed
// on, so Start listening again carries on). This server stopping (SIGTERM) does the same as a drop.
// What the panel shows (live.zoom.state) is the row's view: labels and counts only.
// Pure apart from the injected stores, sockets and sessions.
import { createRtmsSource } from './rtms.mjs'
import { zoomStreamsAllowed } from '../../../live/config.mjs'

// forgetAgainMs: Zoom's app removed, what another server's stream wrote while it ended is deleted again then
export const RECEIVER_TIMING = Object.freeze({ pollMs: 3_000, settleMs: 4_000, forgetAgainMs: 30_000 })
const DROP = new Set(['dropped', 'failed'])

/**
 * deps: {
 *   streams, links       streams.mjs createZoomStreams / createZoomLinks
 *   config()             liveConfig now (zoom.rtms)
 *   app()                → the Zoom app { clientId, clientSecret } | null (Integration apps)
 *   connect(url)         → a ws-like socket (the stream's)
 *   startSession({ binding, source, handOff, onReport, onEvent }) → a CallSession (session.mjs, server feed)
 *   disconnect(userIds)  → Zoom connections of these people disconnected (service.mjs disconnectRef)
 *   forgetZoomCalls(userIds) → everything kept of their Zoom calls deleted (retention.mjs purgeCalls)
 *   audit?               audit.mjs liveAudit's (zoomDeauthorized)
 *   clock?               { now, setInterval, clearInterval, setTimeout }
 *   log?
 * }
 * → { started(payload), stopped(payload), deauthorized(payload), running(), terminate() }
 */
export function createZoomReceiver(deps) {
  const { streams, links, config, app, connect, startSession, disconnect = async () => ({}), forgetZoomCalls = async () => 0, audit = null, log = console } = deps
  const clock = deps.clock || {}
  const now = clock.now || Date.now
  const setTick = clock.setInterval || setInterval
  const clearTick = clock.clearInterval || clearInterval
  const later = clock.setTimeout || setTimeout
  const timing = { ...RECEIVER_TIMING, ...(deps.timing || {}) }
  // meetingUuid → { session, source, streamId, row, poll, done }
  const running = new Map()

  const wait = (ms) => new Promise((resolve) => later(resolve, ms))

  /** meeting.rtms_started. → { outcome: 'ignored' | 'started' | 'failed', reason? } */
  async function started(payload = {}) {
    const meetingUuid = typeof payload.meeting_uuid === 'string' ? payload.meeting_uuid : null
    const streamId = typeof payload.rtms_stream_id === 'string' ? payload.rtms_stream_id : null
    if (!meetingUuid || !streamId) return { outcome: 'ignored', reason: 'shape' }
    // off for everyone and no pilot (config.mjs zoom.pilot): nothing is taken
    if (!zoomStreamsAllowed(config())) {
      log.info?.('[live] zoom: rtms_started ignored: listening inside Zoom is off here')
      return { outcome: 'ignored', reason: 'off' }
    }
    if (running.has(meetingUuid)) return { outcome: 'ignored', reason: 'running' }
    // only the stream the person who opened the panel started (Zoom's operator_id) takes their row
    const operatorId = typeof payload.operator_id === 'string' ? payload.operator_id : null
    const row = await streams.claim(meetingUuid, streamId, operatorId)
    if (!row) {
      log.info?.('[live] zoom: rtms_started ignored: no one in this meeting asked the agent to listen to it')
      return { outcome: 'ignored', reason: 'no-row' }
    }
    // while the switch is off for everyone, only a row armed through the pilot is taken
    if (!config().zoom.rtms && row.pilot !== true) {
      await streams.finish(meetingUuid, streamId, { view: { endedReason: 'off' } })
      return { outcome: 'ignored', reason: 'off' }
    }
    const zoom = await Promise.resolve(app()).catch(() => null)
    if (!zoom?.clientId || !zoom?.clientSecret) {
      await streams.finish(meetingUuid, streamId, { view: { endedReason: 'not-set-up' } })
      log.warn?.('[live] zoom: rtms_started for a waiting meeting, but the Zoom app has no client id and secret here')
      return { outcome: 'failed', reason: 'not-set-up' }
    }
    const source = createRtmsSource({ connect, clientId: zoom.clientId, clientSecret: zoom.clientSecret, meetingUuid, streamId, serverUrls: payload.server_urls, log })
    try {
      await source.start()
    } catch (error) {
      log.warn?.(`[live] zoom: the stream did not start (${String(error?.code || 'failed').slice(0, 20)})`)
      await streams.release(meetingUuid, streamId, { resume: row.resume ?? null, view: { gap: true, endedReason: 'stream' } })
      return { outcome: 'failed', reason: 'stream' }
    }
    const entry = { source, streamId, row, session: null, poll: null, ending: null, view: {} }
    running.set(meetingUuid, entry)
    const binding = {
      userId: row.userId, slateId: row.slateId, source: 'zoom.rtms',
      toldAt: row.toldAt instanceof Date ? row.toldAt.getTime() : Number(row.toldAt) || now(),
      ...(row.resume?.sessionId && { resume: { sessionId: row.resume.sessionId, elapsedMs: Number(row.resume.elapsedMs) || 0 } }),
    }
    const report = (patch) => {
      entry.view = { ...entry.view, ...patch }
      Promise.resolve(streams.report(meetingUuid, streamId, { sessionId: entry.session?.id ?? null, view: entry.view })).catch(() => {})
    }
    entry.session = startSession({
      binding,
      source,
      // a pause or a drop: pending again, carrying the call on
      handOff: ({ resume }) => streams.release(meetingUuid, streamId, { resume, view: { ...entry.view, state: entry.ending === 'pause' ? 'paused' : 'dropped', gap: entry.ending !== 'pause' } }),
      onReport: (v) => report({ state: v.state, minutesLeft: v.minutesLeft, speakers: v.speakers, startedAt: entry.startedAt ?? null }),
      onEvent: (type, fields) => {
        if (type === 'saved') report({ summary: fields.summary || null, catchUp: false })
        else if (type === 'notice' && fields.reason === 'catch-up') report({ catchUp: true })
        else if (type === 'undone') report({ message: fields.message || null })
        else if (type === 'closing' && fields.reason !== 'moving') report({ message: fields.message || null, endedReason: fields.reason })
      },
    })
    entry.startedAt = new Date(now())
    // the session's own end (limits, plan, Slatebox stop): the stream goes too
    Promise.resolve(entry.session.done).then(({ reason } = {}) => finished(meetingUuid, entry, reason)).catch(() => {})
    // the stream's end: Zoom stopped it, or it dropped
    source.onEnd((reason) => { streamEnded(meetingUuid, entry, reason).catch((error) => log.error?.(`[live] zoom: ${error?.message}`)) })
    entry.poll = setTick(() => { pollRow(meetingUuid, entry).catch(() => {}) }, timing.pollMs)
    return { outcome: 'started' }
  }

  function forget(meetingUuid, entry) {
    if (entry.poll) clearTick(entry.poll)
    entry.poll = null
    if (running.get(meetingUuid) === entry) running.delete(meetingUuid)
  }

  async function finished(meetingUuid, entry, reason) {
    forget(meetingUuid, entry)
    if (entry.source.state() !== 'ended') entry.source.stop()
    if (reason !== 'moving') await streams.finish(meetingUuid, entry.streamId, { view: { ...entry.view, endedReason: reason || 'ended' } }).catch(() => {})
  }

  // the panel's Pause hands the call on; Stop (or Zoom's rtms_stopped) ends it with the recap
  async function act(meetingUuid, entry, intent) {
    if (entry.ending) return
    entry.ending = intent
    if (intent === 'pause') await entry.session.moving()
    else await entry.session.end()
  }

  async function pollRow(meetingUuid, entry) {
    if (entry.ending) return
    const row = await streams.get(meetingUuid)
    // gone (Zoom's app removed, or the account deleted): it ends with no recap, nothing more is written
    if (!row) {
      entry.ending = 'stop'
      await entry.session.close('blocked')
      return
    }
    // taken by another stream, or ended: this one ends
    if (row.streamId !== entry.streamId || row.state !== 'running') {
      entry.ending = 'stop'
      await entry.session.end()
      return
    }
    if (row.intent) await act(meetingUuid, entry, row.intent)
  }

  async function streamEnded(meetingUuid, entry, reason) {
    if (entry.ending) return
    if (DROP.has(reason)) {
      // cannot be resumed: the moment is marked on the slate, and the call is handed on
      entry.ending = 'drop'
      await entry.session.markGap({ reason: 'dropped', timeZone: entry.row.timeZone ?? null })
      await entry.session.moving()
      return
    }
    // Zoom stopped it: the panel's pause, or a stop (its rtms_stopped may come a moment after)
    let row = await streams.get(meetingUuid)
    const deadline = now() + timing.settleMs
    while (row && row.state === 'running' && !row.intent && now() < deadline) {
      await wait(500)
      row = await streams.get(meetingUuid)
    }
    await act(meetingUuid, entry, row?.intent === 'pause' ? 'pause' : 'stop')
  }

  /** meeting.rtms_stopped: the meeting's row is asked to stop (a pause asked for stays a pause). */
  async function stopped(payload = {}) {
    const meetingUuid = typeof payload.meeting_uuid === 'string' ? payload.meeting_uuid : null
    if (!meetingUuid) return { outcome: 'ignored', reason: 'shape' }
    const took = await streams.ask(meetingUuid, 'stop')
    const entry = running.get(meetingUuid)
    if (entry) await pollRow(meetingUuid, entry)
    return { outcome: took ? 'stopping' : 'ignored' }
  }

  /** app_deauthorized: everything kept for that Zoom user goes. → { users, disconnected } */
  async function deauthorized(payload = {}) {
    const zoomUserId = typeof payload.user_id === 'string' ? payload.user_id : null
    if (!zoomUserId) return { users: 0, disconnected: 0 }
    const userIds = await links.usersOf(zoomUserId)
    if (userIds.length) {
      // their streams end first (no recap): others see their row gone within seconds, this server's now
      await streams.removeForUsers(userIds)
      const ending = []
      for (const [meetingUuid, entry] of [...running]) {
        if (!userIds.includes(entry.row.userId)) continue
        await pollRow(meetingUuid, entry).catch(() => {})
        ending.push(Promise.resolve(entry.session.done).catch(() => {}))
      }
      await Promise.all(ending)
    }
    const out = userIds.length ? await Promise.resolve(disconnect(userIds)).catch(() => ({ disconnected: 0 })) : { disconnected: 0 }
    if (userIds.length) {
      // then everything of their Zoom calls goes, and once more after another server's stream ended
      await forgetZoomCalls(userIds)
      later(() => { Promise.resolve(forgetZoomCalls(userIds)).catch(() => {}) }, timing.forgetAgainMs)
    }
    await links.removeZoomUser(zoomUserId)
    for (const userId of userIds) {
      await Promise.resolve(audit?.zoomDeauthorized?.({ orgId: null, actor: { kind: 'person', userId } })).catch(() => {})
    }
    log.info?.(`[live] zoom: app removed by a Zoom user: ${userIds.length} account(s), ${out?.disconnected ?? 0} connection(s) ended`)
    return { users: userIds.length, disconnected: out?.disconnected ?? 0 }
  }

  /** This server is stopping: each stream it holds is marked as a gap and handed on (Start listening carries on). */
  async function terminate() {
    await Promise.all([...running].map(async ([meetingUuid, entry]) => {
      if (entry.ending) return
      entry.ending = 'drop'
      await entry.session.markGap({ reason: 'moving', timeZone: entry.row.timeZone ?? null }).catch(() => {})
      await entry.session.moving().catch(() => {})
      forget(meetingUuid, entry)
    }))
  }

  return { started, stopped, deauthorized, terminate, running: () => running.size }
}
