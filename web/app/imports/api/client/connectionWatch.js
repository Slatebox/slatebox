// The page's connection, as people are told about it (imports/api/common/connection-notice.mjs has the
// rules and why; ConnectionStatus.jsx and DeviceSlates.jsx show it).
//
// - Retries: Meteor's defaults tried twice 10 ms apart (both landing while a restarted server was still
//   in the proxy's list) and then waited 2.4 to 7.3 s, 10 s, 23 s, up to 5 min. RETRY tries twice after
//   half a second, then every second to about 11 s, then backs off to at most 30 s.
// - A tab that comes back into view, or the window back into focus, tries at once when it is not connected
//   (a laptop that woke, a background tab the browser froze), and its quiet time starts again.
// - Saves (trackSave, from saveSlateLite.js): after a notice, "All changes saved" once every save that
//   waited is answered; a save the server did not take says so, with Retry. A save that starts just after
//   the reconnect (LATE_SAVE_MS) counts too: edits a starting live document held back go out then.
// - After each disconnect, one anonymous line goes to the server (connection.report): how long, how
//   many tries, what kind (offline, asleep, hidden tab, server) and what was shown. No user, no slate.
import { Meteor } from 'meteor/meteor'
import { Tracker } from 'meteor/tracker'
import CONSTANTS from '../common/constants'
import { SLATE_CLOSED } from '../common/slate-closed.mjs'
import {
  connectionNotice, liveNotice, probeReach, afterReconnect, disconnectCause, RETRY,
  PROBE_EVERY_MS, SAVED_SHOW_MS, COLLAB_WAIT_MS, QUIET_MS, OFFLINE_AFTER_MS, LATE_SAVE_MS,
} from '../common/connection-notice.mjs'
import { fullWatchTookOver } from './quick-reconnect.mjs'

const now = () => Date.now()
// what a disconnect is reported as: the most it showed
const SEVERITY = { none: 0, reconnecting: 1, unreachable: 2, offline: 3 }
const listeners = new Set()

const state = {
  connected: false,
  everConnected: false,
  // this disconnect (null while connected)
  episode: null,
  probe: null,
  view: { kind: 'none', tryNow: false },
  // once connected again: 'none' | 'saving' | 'saved' | 'failed'
  after: 'none',
  afterSince: 0,
  pendingSaves: 0,
  failed: null,
  // after a reconnect that followed a notice with no save waiting: until when a new save is one that waited
  lateSavesUntil: 0,
  lateFrom: 0,
  // the open slate's live connection: gone since when, and whether the page says so
  live: { notLive: false, since: null },
}
let lateTimer = null
let snapshot = { kind: 'none', tryNow: false, after: 'none', notLive: false }
let waitingCheck = null
let viewTimer = null
let probeTimer = null
let afterTimer = null
let started = false
// when the browser last said it has no network (its 'offline' event), while it still says so
let offlineAt = null
let offlineTimer = null

function publish() {
  const next = { kind: state.view.kind, tryNow: state.view.tryNow, after: state.after, notLive: state.live.notLive }
  if (next.notLive === snapshot.notLive && next.kind === snapshot.kind && next.tryNow === snapshot.tryNow && next.after === snapshot.after) return
  snapshot = next
  listeners.forEach(fn => fn())
}

const onLine = () => (typeof navigator !== 'undefined' ? navigator.onLine : undefined)
const hidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden'

function probe() {
  clearTimeout(probeTimer)
  probeTimer = setTimeout(() => { probeTimer = null; if (!state.connected) probe() }, PROBE_EVERY_MS)
  probeReach({ fetch: (...args) => window.fetch(...args) }).then((answer) => {
    if (state.connected) return
    if (state.episode && answer === 'unreachable') state.episode.sawUnreachable = true
    state.probe = answer
    recompute() // eslint-disable-line no-use-before-define
  })
}

function recompute() {
  clearTimeout(viewTimer)
  const { episode } = state
  if (onLine() === false && episode) episode.sawOffline = true
  const view = connectionNotice({ connected: state.connected, onLine: onLine(), probe: state.probe, downSince: episode?.since, now: now() })
  state.view = view
  if (episode && view.kind !== 'none') {
    episode.shown = true
    if (!hidden()) episode.seenInView = true
    if (SEVERITY[view.kind] > SEVERITY[episode.notice ?? 'none']) episode.notice = view.kind
  }
  if (view.recheckIn != null) viewTimer = setTimeout(recompute, view.recheckIn)
  // Past the quiet time with the network there: is Slatebox reachable at all?
  if (episode && !state.connected && onLine() !== false && now() - episode.since >= QUIET_MS && !probeTimer) probe()
  publish()
}

function settleAfter() {
  clearTimeout(afterTimer)
  if (state.after === 'none') { publish(); return }
  const collabWaiting = waitingCheck && now() - state.afterSince < COLLAB_WAIT_MS ? Boolean(waitingCheck()) : false
  const next = afterReconnect({
    shown: true,
    edited: true,
    pendingSaves: state.pendingSaves,
    failed: Boolean(state.failed),
    waiting: collabWaiting,
  })
  if (next === 'saved' && state.after !== 'saved') {
    state.after = 'saved'
    afterTimer = setTimeout(() => { if (state.after === 'saved') { state.after = 'none'; publish() } }, SAVED_SHOW_MS)
  } else if (next !== 'saved') {
    state.after = next
    if (next === 'saving') afterTimer = setTimeout(settleAfter, 300)
  }
  publish()
}

// The held edits go out once the live document has started, however long that takes after the reconnect:
// while it is still starting (at most COLLAB_WAIT_MS), the window stays open LATE_SAVE_MS past now.
function holdLateSaves() {
  clearTimeout(lateTimer); lateTimer = null
  if (!state.lateSavesUntil || now() - state.lateFrom >= COLLAB_WAIT_MS) return
  let starting = false
  try { starting = Boolean(waitingCheck?.()) } catch { starting = false }
  if (!starting) return
  state.lateSavesUntil = Math.max(state.lateSavesUntil, now() + LATE_SAVE_MS)
  lateTimer = setTimeout(holdLateSaves, 250)
}

function report(episode) {
  if (!state.everConnected) return
  const payload = {
    downMs: Math.round(now() - episode.started),
    retries: Math.max(0, Math.trunc(episode.retries) || 0),
    cause: disconnectCause(episode),
    notice: episode.notice ?? 'none',
    unreachable: Boolean(episode.sawUnreachable),
  }
  Meteor.callAsync(CONSTANTS.methods.connection.report, payload).catch(() => {})
}

function statusChanged(status) {
  const was = state.connected
  state.connected = Boolean(status.connected)
  if (state.episode) state.episode.retries = Math.max(state.episode.retries, status.retryCount ?? 0)
  if (was && !state.connected) {
    // a new disconnect
    // with no network since earlier (the socket was dropped for it, wentOffline), "offline" is due already
    const since = onLine() === false && offlineAt != null ? Math.min(now(), offlineAt) : now()
    state.episode = { started: now(), since, retries: 0, shown: false, notice: 'none', sawOffline: onLine() === false,
      hidden: hidden(), slept: false, sawUnreachable: false, edited: state.pendingSaves > 0 }
    state.probe = null
    clearTimeout(afterTimer)
    state.after = 'none'
    state.lateSavesUntil = 0
    clearTimeout(lateTimer); lateTimer = null
  } else if (!was && state.connected) {
    const { episode } = state
    state.episode = null
    state.probe = null
    clearTimeout(probeTimer); probeTimer = null
    if (episode) {
      report(episode)
      if (episode.shown && (episode.edited || state.pendingSaves > 0 || state.failed)) {
        state.after = 'saving'
        state.afterSince = now()
        settleAfter()
      } else if (episode.shown) {
        // Edits made meanwhile may not have reached a save yet (a page whose live document was still
        // starting holds them until it is): a save that starts in the next moments is theirs.
        state.lateFrom = now()
        state.lateSavesUntil = now() + LATE_SAVE_MS
        holdLateSaves()
      }
    }
    state.everConnected = true
  } else if (!state.connected && !state.episode) {
    // the page's first connection: quiet the same way (the page is starting, not offline)
    state.episode = { started: now(), since: now(), retries: 0, shown: false, notice: 'none', sawOffline: onLine() === false,
      hidden: hidden(), slept: false, sawUnreachable: false, edited: false }
  }
  recompute()
}

// Try at once, rather than at the next retry, when the page is looked at again.
function tryNow() {
  if (!Meteor.status().connected && Meteor.status().status !== 'offline') Meteor.reconnect()
}

// Back in view (a background tab, a laptop that woke) or back online: try at once. Its quiet time starts
// again only when no notice has been seen yet, so a chip the person is looking at never blinks out and
// back (review 2026-12-02: a click into the window hid "Reconnecting…" for 5 s, then showed it again).
function backInView() {
  if (state.connected) return
  if (state.episode && !state.episode.seenInView) state.episode.since = Math.max(state.episode.since, now())
  tryNow()
  recompute()
}

// The browser says it has no network. Meteor keeps the socket it had until its heartbeat runs out (17.5 s
// + 15 s), so the page would say nothing for half a minute: after OFFLINE_AFTER_MS (a network switch is
// quicker), drop the socket so the page says "You are offline" at once. Saves made meanwhile wait in
// Meteor's queue either way and are sent on the connection that comes back.
function wentOffline() {
  offlineAt = now()
  clearTimeout(offlineTimer)
  offlineTimer = setTimeout(() => {
    offlineTimer = null
    if (onLine() === false && Meteor.status().connected) Meteor.reconnect({ _force: true })
  }, OFFLINE_AFTER_MS)
  recompute()
}

function cameOnline() {
  offlineAt = null
  clearTimeout(offlineTimer); offlineTimer = null
  if (state.episode) state.episode.seenInView = false // offline to "Reconnecting…": a quiet moment first
  backInView()
}

// Timers that stall for a long time: the laptop slept (or the browser froze the tab).
let lastTick = now()
function tick() {
  const at = now()
  if (at - lastTick > 15000) {
    if (state.episode) state.episode.slept = true
    else state.sleptAt = at
  }
  lastTick = at
}

/** Start watching (once per page). */
export function startConnectionWatch() {
  if (started || !Meteor.isClient) return
  started = true
  // the small outside-shell helper (quick-reconnect.mjs) covers RETRY + 'online' on pages without this watch; once
  // this watch is up it serves the whole page, so the small one stands down (drops its 'online' handler).
  fullWatchTookOver()
  const retry = Meteor.connection?._stream?._retry // eslint-disable-line no-underscore-dangle
  if (retry) Object.assign(retry, RETRY)
  Tracker.autorun(() => {
    const status = Meteor.status()
    Tracker.nonreactive(() => {
      statusChanged(status)
      // a disconnect noticed right after the timers stalled: the laptop slept
      if (state.episode && state.sleptAt && now() - state.sleptAt < 60000) state.episode.slept = true
    })
  })
  document.addEventListener('visibilitychange', () => {
    if (hidden()) { if (state.episode) state.episode.hidden = true; return }
    backInView()
  })
  // focus only tries at once: the page was in view already, its quiet time is not restarted
  window.addEventListener('focus', () => { if (!state.connected) { tryNow(); recompute() } })
  window.addEventListener('online', cameOnline)
  window.addEventListener('offline', wentOffline)
  setInterval(tick, 5000)
}

export function subscribeConnection(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
export const connectionSnapshot = () => snapshot

/** "Try now": ask again at once. */
export function reconnectNow() {
  state.probe = null
  tryNow()
}

/**
 * A save of the page's slate (saveSlateLite.js). `retry` saves again; it runs from the notice's Retry.
 * Answers the same promise.
 */
export function trackSave(promise, retry) {
  state.pendingSaves += 1
  if (state.episode) state.episode.edited = true
  else if (state.after === 'none' && now() < state.lateSavesUntil) {
    state.lateSavesUntil = 0
    clearTimeout(lateTimer); lateTimer = null
    state.after = 'saving'
    state.afterSince = now()
    settleAfter()
  }
  return Promise.resolve(promise).then((value) => {
    state.pendingSaves -= 1
    state.failed = null
    if (state.after !== 'none') settleAfter()
    return value
  }, (error) => {
    state.pendingSaves -= 1
    // (its slate closed first: neither saved nor to be tried again)
    if (error?.error === SLATE_CLOSED) {
      if (state.after !== 'none' && !state.pendingSaves && !state.failed) { clearTimeout(afterTimer); state.after = 'none'; publish() }
      throw error
    }
    // Only a save that waited through a disconnect, or was made while the page says so, is this
    // notice's to report (the canvas has its own word for a save refused at other times).
    if (state.episode || state.after !== 'none') {
      state.failed = { retry }
      state.after = 'failed'
      settleAfter()
    }
    throw error
  })
}

/** Whether a save of the page's slate is still unanswered. */
export const savesWaiting = () => state.pendingSaves > 0
/** Once no save is unanswered, or after `most` ms: whether all of them were answered. */
export async function savesAnswered(most) {
  for (const until = now() + most; savesWaiting() && now() < until;) await new Promise((done) => { setTimeout(done, 50) }) // eslint-disable-line no-await-in-loop -- one look at a time
  return !savesWaiting()
}

/** Retry what was not saved. */
export function retryFailed() {
  const { failed } = state
  state.failed = null
  state.after = 'saving'
  state.afterSince = now()
  // At once, so the save it makes is counted before the notice looks again.
  if (failed?.retry) {
    try { Promise.resolve(failed.retry()).catch(() => {}) } catch { /* settleAfter says so again */ }
  }
  settleAfter()
}

const LOOK_LIVE_MS = 2000
let liveLook = null
/**
 * The open slate's own live connection (the canvas): `check()` answers true, false, or null when none is open yet. The page
 * says when it is gone while the server is there: nothing else would tell (ConnectionStatus.jsx).
 */
export function setLiveCheck(check) {
  clearInterval(liveLook)
  const look = () => {
    let live = null
    try { live = check() } catch { live = null }
    state.live = liveNotice({ connected: state.connected, live, since: state.live.since, now: now() })
    publish()
  }
  const mine = setInterval(look, LOOK_LIVE_MS)
  liveLook = mine
  return () => {
    clearInterval(mine)
    if (liveLook !== mine) return
    liveLook = null
    state.live = { notLive: false, since: null }
    publish()
  }
}

/** Something else that must be back before "All changes saved" (the canvas: its live document). */
export function setWaitingCheck(fn) {
  waitingCheck = fn
  return () => { if (waitingCheck === fn) waitingCheck = null }
}
