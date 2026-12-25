// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// What the side panel inside a Zoom meeting shows and does (ZoomPanel.jsx and ZoomBar.jsx), apart
// from React, so the test reads it:
//   panelView     which one thing the panel shows: one honest sentence while Zoom has not turned
//                 listening inside meetings on (live.status zoom.panel and .rtms), outside Zoom, on a
//                 Zoom older than 6.5.5, outside a meeting; then sign in, then pick the slate
//   startListening  live.zoom.prepare first (every check, and the meeting bound by Zoom's app
//                 context), then the meeting chat's notice (sendMessageToChat), then zoomSdk.startRTMS():
//                 listening never starts unannounced. Where the chat refuses the notice nothing starts;
//                 the person posts it themselves and starts with told true
//   stopListening live.zoom.stop (pause or stop), then zoomSdk.stopRTMS()
//   zoomBar       live.zoom.state as the Listening bar's shape (ListeningBar.jsx)
// Pure.
import { ZOOM_WORDS, liveWords } from '../../common/live/words.mjs'
import { minutesLine } from './gate-model.mjs'

export const ZOOM_SDK_CAPABILITIES = Object.freeze(['startRTMS', 'stopRTMS', 'getMeetingContext', 'getMeetingUUID', 'getAppContext', 'sendMessageToChat', 'openUrl'])
export const ZOOM_MIN_CLIENT = Object.freeze([6, 5, 5])
// where the panel keeps the meeting it is in for this tab (the canvas reads it: ZoomBar)
export const ZOOM_PANEL_KEY = 'slatebox:zoom-panel'

/** Whether a Zoom client version ("6.5.5.1234", "6.6.0") is 6.5.5 or later. Unknown: false. */
export function clientSupported(version) {
  const parts = String(version || '').split('.').map((p) => Number.parseInt(p, 10))
  if (parts.length < 2 || parts.some((p, i) => i < 3 && !Number.isFinite(p))) return false
  for (let i = 0; i < 3; i += 1) {
    const have = parts[i] || 0
    if (have > ZOOM_MIN_CLIENT[i]) return true
    if (have < ZOOM_MIN_CLIENT[i]) return false
  }
  return true
}

/**
 * flags: live.status's zoom { rtms, panel } (null before it answered); zoom: { inZoom, runningContext,
 * clientVersion } (null before zoomSdk.config answered); signedIn: a person (not a guest);
 * silent: signing in by Zoom's app context alone (a Zoom user who paired by a code): 'trying' while
 * it runs, then 'failed' or null.
 * → { kind: 'loading' | 'off' | 'not-in-zoom' | 'old-client' | 'not-in-meeting' | 'sign-in' | 'pick', text?, code? }
 * sign-in's code: inside Zoom, also "Open Slatebox in my browser" and the code field (Google and some
 * single sign-on providers do not work in Zoom's window). not-in-zoom's code: signed in in a browser,
 * "Get a code for Zoom".
 */
export function panelView({ flags = null, zoom = null, signedIn = false, loggingIn = false, silent = null } = {}) {
  if (loggingIn || (!signedIn && silent === 'trying')) return { kind: 'loading' }
  if (!signedIn) return { kind: 'sign-in', text: ZOOM_WORDS.signIn, code: Boolean(zoom?.inZoom) }
  if (!flags) return { kind: 'loading' }
  if (!flags.panel || !flags.rtms) return { kind: 'off', text: ZOOM_WORDS.panelOff }
  if (!zoom) return { kind: 'loading' }
  if (!zoom.inZoom) return { kind: 'not-in-zoom', text: ZOOM_WORDS.notInZoom, code: true }
  if (!clientSupported(zoom.clientVersion)) return { kind: 'old-client', text: ZOOM_WORDS.oldClient }
  if (zoom.runningContext !== 'inMeeting') return { kind: 'not-in-meeting', text: ZOOM_WORDS.notInMeeting }
  return { kind: 'pick' }
}

/** The meeting chat's notice: who started the agent, the notice page, the slate, and how to keep out. */
export function chatNotice({ starterName = null, origin = '', shareId = null } = {}) {
  return ZOOM_WORDS.chatNotice({
    starter: starterName,
    noticeLink: origin ? `${origin}/live/notice` : null,
    slateLink: origin && shareId ? `${origin}/canvas/${encodeURIComponent(shareId)}` : null,
  })
}

const messageOf = (error) => String(error?.reason || error?.message || ZOOM_WORDS.notSetUp)

/**
 * Start listening: prepare (every check) → the chat notice → startRTMS (Zoom asks the host where it must).
 * told: the person posted the notice in the chat themselves (after step 'tell'): it is not sent again.
 * sdk: zoomSdk; call(method, input) → Meteor.callAsync.
 * → { ok: true, prepared, told, notice } | { ok: false, step, message, notice? } (step 'tell': the chat
 * refused the notice, nothing started, notice is the text to post)
 */
export async function startListening({ sdk, call, meetingUuid, shareId, origin = '', timeZone = null, told = false }) {
  let appContext
  try {
    appContext = (await sdk.getAppContext())?.context
  } catch {
    return { ok: false, step: 'context', message: ZOOM_WORDS.notThisMeeting }
  }
  let prepared
  try {
    prepared = await call('live.zoom.prepare', { shareId, meetingUuid, appContext, ...(timeZone && { timeZone }) })
  } catch (error) {
    return { ok: false, step: 'prepare', message: messageOf(error) }
  }
  const notice = chatNotice({ starterName: prepared.starterName, origin, shareId: prepared.shareId || shareId })
  // already streaming (another tab of the panel, or a resume): the room was told when it started
  if (prepared.state === 'running') return { ok: true, prepared, told: true, notice }
  if (!told) {
    try {
      await sdk.sendMessageToChat({ message: notice })
    } catch {
      await call('live.zoom.stop', { meetingUuid }).catch(() => {})
      return { ok: false, step: 'tell', message: ZOOM_WORDS.chatFailed, notice }
    }
  }
  try {
    await sdk.startRTMS()
  } catch (error) {
    await call('live.zoom.stop', { meetingUuid }).catch(() => {})
    return { ok: false, step: 'start', message: String(error?.message || ZOOM_WORDS.notThisMeeting) }
  }
  return { ok: true, prepared, told: true, notice }
}

/** Pause (pause true) or Stop: the server first, then Zoom stops sharing the audio. → { ok } */
export async function stopListening({ sdk, call, meetingUuid, pause = false }) {
  let ok = true
  try {
    await call('live.zoom.stop', { meetingUuid, pause })
  } catch {
    ok = false
  }
  try {
    await sdk.stopRTMS()
  } catch { /* Zoom stopped it already */ }
  return { ok }
}

/**
 * live.zoom.state as the Listening bar's bar (ListeningBar.jsx), or a line for the states the bar
 * does not show. → { kind: 'start' | 'waiting' | 'bar' | 'ended', bar?, text?, undoAll? } (undoAll: the
 * ended call still has updates Undo everything can take back)
 */
export function zoomBar(state, { cloud = false, now = Date.now() } = {}) {
  const words = liveWords({ cloud })
  const s = state?.state || 'none'
  if (s === 'none') return { kind: 'start' }
  if (s === 'waiting') return { kind: 'waiting', text: ZOOM_WORDS.waiting }
  if (s === 'ended') return { kind: 'ended', text: state.message || ZOOM_WORDS.stopped, undoAll: Boolean(state.sessionId) && state.undoable > 0 }
  if (s === 'dropped') return { kind: 'start', text: ZOOM_WORDS.dropped, resume: true }
  const paused = s === 'paused'
  const started = state.startedAt ? Date.parse(state.startedAt) : null
  const seconds = Number.isFinite(started) ? Math.max(0, Math.floor((now - started) / 1000)) : null
  return {
    kind: 'bar',
    bar: {
      label: paused ? words.paused : words.listening,
      elapsed: seconds === null ? null : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`,
      // a Business team's minutes are pooled: said as the team's
      minutes: cloud && Number.isInteger(state.minutesLeft) ? minutesLine({ available: true, plan: state.plan ?? null, minutesLeft: state.minutesLeft }, { cloud }) : null,
      controls: { pause: !paused, resume: paused, stop: true, undo: state.undoable > 0, undoAll: state.undoable > 0, instruct: !paused, optOut: !paused },
      speakers: Array.isArray(state.speakers) ? state.speakers : [],
      message: state.summary || state.message || (paused ? ZOOM_WORDS.paused : null),
      catchUp: Boolean(state.catchUp),
      optoutPath: null,
      ended: null,
    },
  }
}

/** The panel's meeting for this tab, as the canvas reads it: { meetingUuid, at } | null (12 hours at most). */
export function readPanel(storage, now = Date.now()) {
  try {
    const value = JSON.parse(storage?.getItem(ZOOM_PANEL_KEY) || 'null')
    if (!value || typeof value.meetingUuid !== 'string' || !Number.isFinite(value.at) || now - value.at > 12 * 3600_000) return null
    return value
  } catch {
    return null
  }
}

export function savePanel(storage, { meetingUuid }, now = Date.now()) {
  try {
    storage?.setItem(ZOOM_PANEL_KEY, JSON.stringify({ meetingUuid, at: now }))
  } catch { /* storage off: the panel asks again */ }
}

/**
 * Sign in inside Zoom by Zoom's app context: with a code from the person's browser (it pairs), or
 * without (a Zoom user who paired before). login(options) → Accounts.callLoginMethod's promise.
 * A code without confirm uses nothing: it answers code 'confirm-account' with the account's email
 * (the panel asks "This signs Zoom in as <email>. Continue?"); with confirm true it signs in.
 * → { ok: true } | { ok: false, code, message, email? }
 */
export async function zoomSignIn({ sdk, login, code = null, confirm = false }) {
  let appContext
  try {
    appContext = (await sdk.getAppContext())?.context
  } catch {
    appContext = null
  }
  if (typeof appContext !== 'string' || !appContext) return { ok: false, code: 'not-in-zoom', message: ZOOM_WORDS.notInZoom }
  try {
    await login({ zoomPanel: { appContext, ...(code && { code: String(code).trim(), ...(confirm && { confirm: true }) }) } })
    return { ok: true }
  } catch (error) {
    const email = typeof error?.details?.email === 'string' ? error.details.email : null
    return { ok: false, code: String(error?.error || 'failed'), message: String(error?.reason || error?.message || ZOOM_WORDS.signInBadCode), ...(email && { email }) }
  }
}

/**
 * "Not you? Sign out and forget this Zoom": live.zoom.forget by Zoom's app context, then sign out. Someone else goes on here,
 * so the account's unsaved changes are asked about first (mayGo): on a no, nothing is forgotten and nobody is signed out.
 * → { ok } or { stayed: true }
 */
export async function forgetThisZoom({ sdk, call, logout, mayGo = async () => true }) {
  if (!await mayGo()) return { stayed: true }
  let ok = true
  try {
    const appContext = (await sdk.getAppContext())?.context
    await call('live.zoom.forget', { appContext })
  } catch {
    ok = false
  }
  // signed out either way: the person said it is not them
  await Promise.resolve(logout()).catch(() => {})
  return { ok }
}
