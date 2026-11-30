// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The side panel's actions (/zoom/panel inside a Zoom meeting, enterprise/client/live/ZoomPanel.jsx):
//   live.zoom.prepare  Start listening, before the panel asks Zoom to share the meeting's audio
//                      (zoomSdk.startRTMS): listening inside Zoom is on here (settings.live.zoom.rtms
//                      and .panel), the server's Zoom app is set up, Zoom's app context opens with the
//                      app's client secret and names this meeting (app-context.mjs), and every check of
//                      live.open passes (open.mjs vet: plan, switches, who may start, blocked domains,
//                      edit rights, minutes, the provider). Then a pending row (streams.mjs, 2 minutes)
//                      waits for Zoom's meeting.rtms_started, and the Zoom user is linked to the
//                      account (so Zoom's app_deauthorized finds whose data to delete).
//   live.zoom.state    what the panel shows: waiting, listening, paused, dropped or ended, with the
//                      speakers' labels, minutes left, the last update's summary and how many
//                      updates may be undone (never anything said)
//   live.zoom.stop     the panel's Pause or Stop (then zoomSdk.stopRTMS): the server holding the
//                      stream reads it within seconds
// Only the person who started the agent in a meeting may read or change its row.
// Pure apart from the injected lookups.
import { LiveError } from '../open.mjs'
import { ZOOM_WORDS } from '../../../common/live/words.mjs'
import { openAppContext } from './app-context.mjs'

// what the side panel's blocked-domain check reads as the call's address
export const ZOOM_MEETING_LINK = 'https://zoom.us/'
const TIME_ZONE = /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/

/**
 * deps: {
 *   config()       liveConfig now
 *   zoomOn(principal) → { rtms, panel, pilot } for this person (config.mjs zoomFor: on for everyone,
 *                  or through zoom.pilot); default: the switches for everyone
 *   app()          → the Zoom app { clientId, clientSecret } | null
 *   vet(principal, { slateId | shareId, meetingLink }) → { slate, plan, starterName } (open.mjs) or throws LiveError
 *   streams, links streams.mjs
 *   undoable(sessionId) → how many of the call's updates are not undone
 *   now()
 * }
 */
export function createZoomPanel({ config, zoomOn = null, app, vet, streams, links, undoable = async () => 0, now = Date.now }) {
  async function prepare(principal, { slateId = null, shareId = null, meetingUuid, appContext, timeZone = null } = {}) {
    const cfg = config()
    const on = zoomOn ? await zoomOn(principal) : { rtms: cfg.zoom.rtms, panel: cfg.zoom.panel, pilot: false }
    if (!on?.rtms || !on?.panel) throw new LiveError('zoom-off', ZOOM_WORDS.zoomOff, 409)
    const zoom = await Promise.resolve(app()).catch(() => null)
    if (!zoom?.clientId || !zoom?.clientSecret) throw new LiveError('not-set-up', ZOOM_WORDS.notSetUp, 503)
    const context = openAppContext(appContext, zoom.clientSecret, { now: now() })
    // Zoom's sealed context must say it is this meeting: a context opened outside a meeting (no mid)
    // binds no meeting, so no one arms a meeting they are not in
    if (!context || context.typ !== 'meeting' || !context.mid || context.mid !== meetingUuid) throw new LiveError('not-this-meeting', ZOOM_WORDS.notThisMeeting, 403)
    const vetted = await vet(principal, { slateId, shareId, meetingLink: ZOOM_MEETING_LINK })
    const armed = await streams.arm({
      meetingUuid, userId: principal.userId, slateId: vetted.slate._id, shareId: vetted.slate.shareId ?? null, toldAt: now(),
      timeZone: typeof timeZone === 'string' && TIME_ZONE.test(timeZone) ? timeZone : null, starterName: vetted.starterName,
      // the Zoom user who opened the panel: only their own start of the stream (rtms_started's operator) takes the row
      zoomUserId: context.uid, plan: vetted.plan ?? null,
      // on through zoom.pilot only: the receiver takes this row's stream while the switch is off for everyone
      ...(on.pilot && { pilot: true }),
    })
    if (!armed.ok) throw new LiveError('busy', ZOOM_WORDS.busy, 409)
    await links.link(context.uid, principal.userId, context.aid ?? null)
    return {
      meetingUuid, slateId: vetted.slate._id, shareId: vetted.slate.shareId ?? null, plan: vetted.plan ?? null,
      state: armed.running ? 'running' : 'pending', resumed: Boolean(armed.row?.resume), starterName: vetted.starterName ?? null,
      expiresAt: (armed.row?.expiresAt instanceof Date ? armed.row.expiresAt : new Date(now())).toISOString(),
    }
  }

  async function mine(principal, meetingUuid) {
    const row = await streams.get(meetingUuid)
    if (!row || row.userId !== principal?.userId) return null
    return row
  }

  async function state(principal, { meetingUuid } = {}) {
    const row = await mine(principal, meetingUuid)
    if (!row || row.expiresAt < new Date(now())) return { state: 'none' }
    const view = row.view || {}
    let shown = row.state === 'running' ? (view.state === 'paused' ? 'paused' : view.state === 'starting' ? 'waiting' : 'listening') : row.state === 'ended' ? 'ended' : 'waiting'
    if (row.state === 'pending' && row.resume) shown = view.gap ? 'dropped' : 'paused'
    return {
      state: shown, slateId: row.slateId, shareId: row.shareId ?? null, sessionId: row.sessionId ?? null,
      minutesLeft: Number.isInteger(view.minutesLeft) ? view.minutesLeft : null,
      speakers: Array.isArray(view.speakers) ? view.speakers : [],
      summary: view.summary ?? null, message: view.message ?? null, catchUp: Boolean(view.catchUp),
      startedAt: view.startedAt instanceof Date ? view.startedAt.toISOString() : null,
      undoable: row.sessionId ? await undoable(row.sessionId) : 0,
      endedReason: view.endedReason ?? null,
      plan: row.plan ?? null,
    }
  }

  async function stop(principal, { meetingUuid, pause = false } = {}) {
    const row = await mine(principal, meetingUuid)
    if (!row) throw new LiveError('not-yours', ZOOM_WORDS.notYours, 403)
    if (row.state === 'pending') {
      // nothing is streaming yet (or a paused call): Stop forgets it, Pause leaves it waiting
      if (!pause) await streams.finish(meetingUuid, null)
      return { ok: true, state: pause ? 'paused' : 'ended' }
    }
    const took = await streams.ask(meetingUuid, pause ? 'pause' : 'stop', { userId: principal.userId })
    return { ok: took, state: pause ? 'pausing' : 'stopping' }
  }

  return { prepare, state, stop }
}
