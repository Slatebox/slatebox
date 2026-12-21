// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Listen to a call, Tell the room and the Listening bar, as pure rules (the components are the
// wiring; scripts/live-ui-model.test.mjs runs these):
//   listenButtonState   what the canvas shows an editor: nothing, the button, or the gate notice
//   startTileState      the start page's "Turn a call into a slate": shown only where the slate it opens can listen or offer the try
//   nextSlateAskAction  what that new slate does with the start page's ask: open the dialog, open the notice, or nothing
//   dialogState         the dialog's sources and whether Start may be pressed (never before Tell the room)
//   liveReducer         a listening session as the page knows it, from the listen socket's messages
//   barState            the Listening bar's line and which controls work now
//   viewerBadge         what everyone else with the slate open sees (read-only)
//   carry               the reload hand-off (sessionStorage, about a minute)
// Words are enterprise/common/live/words.mjs; nothing here names a price, and minutes show only on
// Slatebox Cloud (gate-model.mjs minutesLine).
import { LIVE_PATH } from '../../common/live/protocol.mjs'
import { CLOSING_WORDS, NOTICE_WORDS, SETTINGS_WORDS, START_TILE_WORDS, UI_WORDS, ZOOM_WORDS, liveMessage, liveWords, roomNotice } from '../../common/live/words.mjs'
import { NOTICE_PATH } from '../../live/notice-page.mjs'
import { liveGate, minutesLine } from './gate-model.mjs'

export const DIALOG_SOURCES = Object.freeze(['tab', 'mic', 'zoom'])
// the closing reasons the agent adds its recap for (enterprise/live/recap.mjs RECAP_REASONS)
export const RECAPPED_REASONS = Object.freeze(['ended', 'idle', 'limit', 'plan', 'budget'])

// ---------- the button ----------

/**
 * What an editor sees on the canvas. status: live.status's answer (null while it loads).
 *   cloud        Slatebox Cloud; billingHere: Business is sold in the app (paymentsHere())
 *   canEdit      the person may edit the slate (only editors start listening)
 *   serverAdmin  a self-hosted server's administrator (told when no speech-to-text service is set)
 * → { kind: 'hidden' } | { kind: 'button', minutes } | { kind: 'gate', gate: liveGate's notice }
 * The administrator's switch off (turned-off) hides it: no control that does nothing.
 */
export function listenButtonState({ status, cloud = false, canEdit = false, serverAdmin = false, billingHere = false }) {
  if (!canEdit || !status) return { kind: 'hidden' }
  if (status.available) return { kind: 'button', minutes: minutesLine(status, { cloud }) }
  const code = status.code || 'turned-off'
  // a student account is never shown Slatebox Live, not even a notice
  if (code === 'turned-off' || code === 'no-edit' || code === 'student') return { kind: 'hidden' }
  if (code === 'no-provider' && !cloud && !serverAdmin) return { kind: 'hidden' }
  // a guest sees Listen to a call only where signing up opens a free try (Cloud, live.status tryMinutes)
  if (code === 'needs-account' && !(cloud && status.plan) && !(cloud && Number.isInteger(status.tryMinutes) && status.tryMinutes > 0)) return { kind: 'hidden' }
  const gate = liveGate({ status, cloud, ...(status.gate || {}), billingHere, serverAdmin })
  return gate ? { kind: 'gate', gate } : { kind: 'hidden' }
}

/**
 * The start page's "Turn a call into a slate" (growth tick 37). It opens a new slate with Listen to a call opened on it,
 * so it shows only where that slate offers something that works: listening now (with the minutes left on Cloud), or the
 * free try that signing up or confirming the address opens. Never the paid notice on the start page (calm), never on a
 * small screen (Listen to a call is desktop only), never where an administrator turned listening off.
 *   status    live.status with no slate (null while it loads, or before an account exists)
 *   signedIn  an account exists in this page (a guest counts); a first visit has none until it picks something
 *   wide      a medium screen or larger
 * → { show: false } | { show: true, title, lines: [string] }
 */
export function startTileState({ status = null, cloud = false, signedIn = false, wide = false } = {}) {
  if (!wide) return { show: false }
  const tile = (extra) => ({ show: true, title: START_TILE_WORDS.title, lines: [START_TILE_WORDS.line, extra].filter(Boolean) })
  // a first visit on Slatebox Cloud: the guest is made on the click, and the slate then offers the try that signing up opens
  if (!signedIn) return cloud ? tile(START_TILE_WORDS.signUpLine) : { show: false }
  if (!status) return { show: false }
  if (status.available) return tile(minutesLine(status, { cloud }))
  // a paid plan waiting only for a confirmed address, or for the account a guest paid for
  if (cloud && status.plan && (status.code === 'needs-account' || status.code === 'needs-confirmed-email')) return tile(liveMessage(status.code, { cloud, plan: status.plan }))
  const offer = cloud && Number.isInteger(status.tryMinutes) && status.tryMinutes > 0
  if (offer && (status.code === 'needs-account' || status.code === 'needs-confirmed-email')) return tile(liveMessage(status.code, { cloud, tryMinutes: status.tryMinutes }))
  return { show: false }
}

/** The start page's ask, on the slate it opened, once listenButtonState is known: 'dialog' | 'gate' | 'none'. */
export function nextSlateAskAction(view) {
  if (view?.kind === 'button') return 'dialog'
  if (view?.kind === 'gate') return 'gate'
  return 'none'
}

// ---------- the dialog ----------

/** Whether this browser runs on a Mac (the Zoom desktop app there shares no sound). */
export const onMac = (userAgent = '', platform = '') => /Mac/i.test(platform) || /Macintosh|Mac OS X/i.test(userAgent)

/**
 * The dialog's state.
 *   source       'tab' | 'mic' | 'zoom'
 *   told         Tell the room was clicked (its time is kept for live.open)
 *   starting     Start was pressed and listening is starting
 *   zoom         live.status's zoom { panel } (the side panel inside Zoom, behind Zoom's review)
 *   tabSupported the browser can share a tab's sound (getDisplayMedia)
 *   mac          onMac()
 *   meetingLink  what the person typed (optional)
 *   cloud        Slatebox Cloud: Zoom's side panel waits on Zoom's review of the Slatebox app; a
 *                self-hosted server's is off in its settings file until its administrator sets it up
 * → { canStart, hint, sources: [{ id, label, hint }], withMic, zoomLine, invite, macNote, linkProblem }
 */
export function dialogState({ source = 'tab', told = false, starting = false, zoom = {}, tabSupported = true, mac = false, meetingLink = '', cloud = false } = {}) {
  const linkProblem = meetingLinkProblem(meetingLink)
  const sources = [
    { id: 'tab', label: UI_WORDS.sourceTab, hint: tabSupported ? UI_WORDS.sourceTabHint : UI_WORDS.tabUnsupported },
    { id: 'mic', label: UI_WORDS.sourceMic, hint: UI_WORDS.sourceMicHint },
    { id: 'zoom', label: UI_WORDS.sourceZoom, hint: null },
  ]
  // Zoom: the side panel's link once it is on; until then one sentence, never a disabled button
  const zoomLine = zoom?.panel ? { kind: 'action', text: UI_WORDS.zoomPanel, hint: UI_WORDS.zoomPanelHint } : { kind: 'sentence', text: cloud ? UI_WORDS.zoomWaiting : UI_WORDS.zoomOffHere }
  const captures = source === 'mic' || (source === 'tab' && tabSupported)
  const canStart = Boolean(told) && !starting && captures && !linkProblem
  let hint = null
  if (!told) hint = UI_WORDS.tellFirst
  else if (linkProblem) hint = linkProblem
  else if (starting) hint = UI_WORDS.starting
  return {
    canStart, hint, sources, zoomLine,
    invite: inviteState({ zoom, cloud, tabSupported }),
    withMic: source === 'tab',
    macNote: mac && source !== 'mic' ? UI_WORDS.macZoom : null,
    linkProblem,
  }
}

/**
 * "Invite Slatebox to a Zoom meeting": live.status's zoom for this person.
 *   ready    the steps inside Zoom, and Add Slatebox to Zoom where the server names the app's page
 *   waiting  one honest sentence (Zoom's review on Cloud, not set up on a self-hosted server) and
 *            the way that works today: listen from this slate to Zoom in a browser tab
 * → { kind: 'ready', title, text, installUrl } | { kind: 'waiting', title, text, fallback: { source, label, hint } }
 */
// this server's own Add Slatebox to Zoom address (enterprise/server/routes.mjs INSTALL_PATHS.zoom)
const OWN_INSTALL = /^https?:\/\/[a-z0-9.-]+(:\d{1,5})?\/connectors\/oauth\/install\/zoom$/i
export function inviteState({ zoom = {}, cloud = false, tabSupported = true } = {}) {
  const title = ZOOM_WORDS.inviteTitle
  const ready = zoom?.invite ? zoom.invite === 'ready' : Boolean(zoom?.panel && zoom?.rtms)
  if (ready) {
    // the app's Marketplace page (on zoom.us), or this server's own install address
    const url = typeof zoom.installUrl === 'string' && (/^https:\/\/([a-z0-9-]+\.)*zoom\.us(\/|$)/i.test(zoom.installUrl) || OWN_INSTALL.test(zoom.installUrl)) ? zoom.installUrl : null
    return { kind: 'ready', title, text: ZOOM_WORDS.inviteReady, installUrl: url }
  }
  return {
    kind: 'waiting', title, text: cloud ? UI_WORDS.zoomWaiting : UI_WORDS.zoomOffHere,
    fallback: { source: tabSupported ? 'tab' : 'mic', label: ZOOM_WORDS.inviteFallback, hint: ZOOM_WORDS.inviteFallbackHint },
  }
}

/** A meeting link's problem (the sentence), or null: empty is fine, else an http(s) address. */
export function meetingLinkProblem(value) {
  if (typeof value !== 'string' || !value.trim()) return null
  try {
    const url = new URL(value.trim())
    return (url.protocol === 'https:' || url.protocol === 'http:') && value.trim().length <= 500 ? null : UI_WORDS.meetingLinkBad
  } catch {
    return UI_WORDS.meetingLinkBad
  }
}

/** The person's first name for the notice, from Meteor.user(). */
export function starterName(user) {
  const p = user?.profile || {}
  const name = (typeof p.firstName === 'string' && p.firstName.trim()) || (typeof p.name === 'string' && p.name.trim()) || ''
  return name ? name.split(/\s+/)[0] : null
}

/** The links the notice carries: the notice page and the slate, on this server. */
export function noticeLinks(location, shareId) {
  const origin = location?.origin || `${location?.protocol || 'https:'}//${location?.host || ''}`
  return { noticeLink: `${origin}${NOTICE_PATH}`, slateLink: shareId ? `${origin}/canvas/${encodeURIComponent(shareId)}` : null }
}

/** The notice Tell the room copies (optOutPath: ready.optout, once listening started). */
export function tellTheRoomText({ user, location, shareId, optOutPath = null }) {
  const links = noticeLinks(location, shareId)
  const origin = location?.origin || ''
  return roomNotice({ starter: starterName(user), ...links, optOutLink: optOutPath ? `${origin}${optOutPath}` : null })
}

// ---------- the session ----------

export const initialLiveState = Object.freeze({
  phase: 'idle', // idle | opening | connecting | live | reconnecting | ended | failed
  listen: 'starting', // the server's status state: starting | listening | paused | reconnecting
  sessionId: null,
  startedAt: null,
  minutesLeft: null,
  speakers: Object.freeze([]),
  optoutPath: null,
  saves: 0,
  undoable: 0,
  message: null,
  agentsPaused: false,
  catchUp: false,
  error: null,
  closing: null,
  source: null,
  // after the call: Undo everything's answer, and whether it took everything back
  endedNote: null,
  undoneAll: false,
})

const stopping = (phase) => phase === 'ended' || phase === 'failed' || phase === 'idle'

/**
 * A listening session, as the page knows it. events:
 *   { type: 'start', source }      Start pressed
 *   { type: 'connecting' }         the ticket came: the socket opens
 *   { type: 'server', msg }        a listen socket message (parseServerMessage's)
 *   { type: 'failed', error: { code, message } }
 *   { type: 'socket-closed', code } the socket closed with no closing message
 *   { type: 'stop' }               Stop pressed (the server runs the recap)
 *   { type: 'dismiss' }            the ended line closed
 */
export function liveReducer(state, event, now = Date.now()) {
  switch (event?.type) {
    case 'start':
      return { ...initialLiveState, phase: 'opening', source: event.source || 'tab' }
    case 'connecting':
      return stopping(state.phase) && state.phase !== 'idle' ? state : { ...state, phase: state.phase === 'live' ? 'reconnecting' : 'connecting' }
    case 'failed':
      return { ...state, phase: 'failed', error: event.error || { code: 'failed', message: UI_WORDS.failed } }
    case 'socket-closed':
      if (stopping(state.phase)) return state
      return { ...state, phase: 'ended', closing: { reason: 'error', message: CLOSING_WORDS.error } }
    case 'stop':
      if (stopping(state.phase)) return state
      return { ...state, phase: 'ended', closing: { reason: 'ended', message: CLOSING_WORDS.ended } }
    case 'dismiss':
      return stopping(state.phase) ? { ...initialLiveState } : state
    case 'server':
      return onServer(state, event.msg || {}, now)
    default:
      return state
  }
}

function onServer(state, msg, now) {
  if (stopping(state.phase)) return state
  switch (msg.type) {
    case 'ready':
      return {
        ...state, phase: 'live', listen: 'listening', sessionId: msg.sessionId,
        // a session carried over a move or a reload keeps its time
        startedAt: state.startedAt && msg.resumed ? state.startedAt : now - (Number.isInteger(msg.elapsedMs) ? msg.elapsedMs : 0),
        optoutPath: msg.optout || state.optoutPath,
        message: msg.resumed ? state.message : null,
      }
    case 'status':
      return { ...state, listen: msg.state, minutesLeft: msg.minutesLeft ?? null, speakers: msg.speakers || [] }
    case 'saved':
      return { ...state, saves: state.saves + 1, undoable: state.undoable + 1, message: UI_WORDS.saved(msg.summary), agentsPaused: false }
    case 'undone':
      return { ...state, undoable: msg.ok ? Math.max(0, state.undoable - 1) : state.undoable, message: msg.message }
    case 'steered':
      return { ...state, message: msg.message }
    case 'notice':
      if (msg.reason === 'catch-up') return { ...state, catchUp: true, agentsPaused: false, message: NOTICE_WORDS['catch-up'] }
      if (msg.reason === 'agents-paused') return { ...state, agentsPaused: true, catchUp: false, message: NOTICE_WORDS['agents-paused'] }
      return { ...state, message: NOTICE_WORDS[msg.reason] || state.message }
    case 'closing':
      if (msg.reason === 'moving' && msg.reconnect?.ticket) return { ...state, phase: 'reconnecting', listen: 'reconnecting', message: CLOSING_WORDS.moving }
      return { ...state, phase: 'ended', closing: { reason: msg.reason, message: msg.message } }
    default:
      return state
  }
}

/**
 * After Undo everything: how many came back (the action's answer). On a call that ended, the answer
 * is the ended bar's note, and the button goes once it took everything back.
 */
export const afterUndoAll = (state, out) => (state.phase === 'ended'
  ? { ...state, endedNote: out?.message || null, undoneAll: Boolean(out?.ok) || out?.code === 'nothing_to_undo' }
  : { ...state, undoable: out?.ok ? 0 : state.undoable, message: out?.message || state.message })
/** After Catch up: the offer is taken (the update's own saved message follows). */
export const afterCatchUp = (state, out) => ({ ...state, catchUp: out?.ok === false && out?.code === 'agents_paused' ? state.catchUp : false, message: out?.message || state.message })

/** m:ss, or h:mm:ss from an hour. */
export function formatElapsed(ms) {
  const total = Math.max(0, Math.floor((Number(ms) || 0) / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = String(total % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}

/**
 * The Listening bar (plan: live.status's, for the minutes line's words). → null (not shown) | { label, elapsed, minutes, controls, speakers, message,
 * catchUp, ended } (minutes: Cloud only; ended: the closing sentence, with Undo everything while the
 * call's updates can still be taken back, and Close)
 */
export function barState(state, { cloud = false, plan = null, now = Date.now() } = {}) {
  const words = liveWords({ cloud })
  if (!state || state.phase === 'idle' || state.phase === 'opening' || state.phase === 'failed') return null
  if (state.phase === 'ended') {
    // the agent's work stays undoable after the call: Undo everything stays on the ended bar
    const saved = state.saves > 0 || RECAPPED_REASONS.includes(state.closing?.reason)
    return {
      ended: state.closing?.message || UI_WORDS.stopped, note: state.endedNote || null, speakers: [], label: UI_WORDS.stopped,
      controls: { undoAll: Boolean(state.sessionId) && saved && !state.undoneAll },
    }
  }
  const live = state.phase === 'live'
  const paused = live && state.listen === 'paused'
  const label = state.phase === 'connecting' ? UI_WORDS.starting : state.phase === 'reconnecting' || state.listen === 'reconnecting' ? UI_WORDS.reconnecting : paused ? words.paused : words.listening
  const minutes = cloud && Number.isInteger(state.minutesLeft) ? minutesLine({ available: true, plan, minutesLeft: state.minutesLeft }, { cloud }) : null
  return {
    label,
    elapsed: state.startedAt ? formatElapsed(now - state.startedAt) : null,
    minutes,
    controls: {
      pause: live && !paused,
      resume: paused,
      stop: true,
      undo: live && state.undoable > 0,
      undoAll: live && state.undoable > 0,
      instruct: live,
      optOut: live,
    },
    speakers: state.speakers || [],
    // a free try's last minute: the try's own words, never "the last listening minute this month" (growth tick 45)
    message: cloud && plan === 'try' && state.message === NOTICE_WORDS.allowance ? words.tryLastMinute : state.message,
    catchUp: live && state.catchUp,
    optoutPath: state.optoutPath,
    ended: null,
  }
}

/**
 * What someone else with the slate open sees: rows of the liveListening collection (listening.mjs).
 * Their own session shows as their bar, not a badge. → null | { text, paused, count }
 */
export function viewerBadge(rows = []) {
  const others = (rows || []).filter((row) => row && !row.mine)
  if (!others.length) return null
  const first = others.find((row) => !row.paused) || others[0]
  return { text: first.paused ? UI_WORDS.viewerPaused(first.starterName) : UI_WORDS.viewer(first.starterName), paused: Boolean(first.paused), count: others.length }
}

// ---------- the socket and the reload hand-off ----------

/** The listen socket's address on this server. */
export function liveSocketUrl(location) {
  const secure = location?.protocol === 'https:'
  return `${secure ? 'wss' : 'ws'}://${location?.host || ''}${LIVE_PATH}`
}

export const CARRY_KEY = 'slatebox:live-carry'
// a reconnect ticket lasts 60 s: the carry stops a little before
export const CARRY_MS = 55_000

/** Keep a reload's ticket for this tab: { shareId, ticket, source, withMic, startedAt }. */
export function saveCarry(storage, { shareId, ticket, source, withMic = true, startedAt = null }, now = Date.now()) {
  try {
    storage?.setItem(CARRY_KEY, JSON.stringify({ shareId, ticket, source, withMic: Boolean(withMic), startedAt, at: now }))
  } catch { /* storage full or off: the reload starts afresh */ }
}

/** The carry for this slate, still good, or null (peek leaves it; take removes it). */
export function peekCarry(storage, { shareId }, now = Date.now()) {
  let carry = null
  try {
    carry = JSON.parse(storage?.getItem(CARRY_KEY) || 'null')
  } catch {
    carry = null
  }
  if (!carry || carry.shareId !== shareId || typeof carry.ticket !== 'string' || !(now - carry.at < CARRY_MS)) return null
  return carry
}
export function takeCarry(storage, { shareId }, now = Date.now()) {
  const carry = peekCarry(storage, { shareId }, now)
  try { storage?.removeItem(CARRY_KEY) } catch { /* off */ }
  return carry
}

/** live.zoom.pairings as Profile's lines: [{ id, text }] (dates as the person's locale says them). */
export function pairingLines(rows = [], { locale = undefined } = {}) {
  const day = (iso) => {
    const at = iso ? new Date(iso) : null
    return at && Number.isFinite(at.getTime()) ? at.toLocaleDateString(locale, { year: 'numeric', month: 'short', day: 'numeric' }) : null
  }
  return (Array.isArray(rows) ? rows : []).filter((row) => typeof row?.id === 'string' && row.id)
    .map((row) => ({ id: row.id, text: SETTINGS_WORDS.zoomPairingLine(day(row.pairedAt), day(row.until)) }))
}
