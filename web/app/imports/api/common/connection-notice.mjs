// What the page says about its connection (imports/ui/components/ConnectionStatus.jsx, docs/offline.md).
//
// Owner report 2026-12-02: "You are offline" showed "quite often" on a good network. It watched only
// Meteor.status().connected, so every server restart said "offline": each deploy closes every open
// connection, and Meteor's next try came 2.4 to 7.3 s later, past the notice's 2.5 s. Now:
// - the browser has no network (navigator.onLine false): "You are offline";
// - the network is there but Slatebox cannot be reached at all (a fetch of /readyz fails as a network
//   error, not an HTTP answer): "Can't reach Slatebox", which is true whether the device or the site is
//   the cause;
// - otherwise the server is coming back (a restart, a deploy, a laptop that woke): nothing for the
//   first QUIET_MS, then a calm "Reconnecting…" that clears itself, with "Try now" after TRY_NOW_MS.
// After a notice, edits that waited are sent; "All changes saved" says so once they are, and a save that
// failed says so with Retry. Plain functions, no Meteor: scripts/connection-notice.test.mjs.

export const QUIET_MS = 5000
export const TRY_NOW_MS = 15000
// navigator.onLine false is the browser's own word: said after a moment, not at once (a network switch).
export const OFFLINE_AFTER_MS = 1000
// How often the page asks whether Slatebox can be reached while it is not connected.
export const PROBE_EVERY_MS = 10000
export const PROBE_TIMEOUT_MS = 3000
export const SAVED_SHOW_MS = 3000

export const WORDS = Object.freeze({
  offline: 'You are offline. Keep working: your changes are saved when you are back online.',
  unreachable: "Can't reach Slatebox right now. Keep working: your changes are saved when the connection is back.",
  reconnecting: 'Reconnecting…',
  saving: 'Saving your changes…',
  saved: 'All changes saved',
  failed: "Some changes couldn't be saved.",
})

/**
 * While the page is not connected: what it shows now.
 *   connected   Meteor.status().connected
 *   onLine      navigator.onLine (undefined when the browser does not say)
 *   probe       the last reachability answer: 'reachable' | 'unreachable' | 'unknown' | null
 *   downSince   when this disconnect started (ms), or since the tab came back into view
 *   now         ms
 * Answers { kind: 'none' | 'reconnecting' | 'unreachable' | 'offline', tryNow, recheckIn }:
 * recheckIn is when the answer next changes by itself (ms), or null.
 */
export function connectionNotice({ connected, onLine, probe = null, downSince, now }) {
  if (connected) return { kind: 'none', tryNow: false, recheckIn: null }
  const since = Number.isFinite(downSince) ? Math.max(0, now - downSince) : 0
  if (onLine === false) {
    if (since < OFFLINE_AFTER_MS) return { kind: 'none', tryNow: false, recheckIn: OFFLINE_AFTER_MS - since }
    return { kind: 'offline', tryNow: true, recheckIn: null }
  }
  if (since < QUIET_MS) return { kind: 'none', tryNow: false, recheckIn: QUIET_MS - since }
  if (probe === 'unreachable') return { kind: 'unreachable', tryNow: true, recheckIn: null }
  const tryNow = since >= TRY_NOW_MS
  return { kind: 'reconnecting', tryNow, recheckIn: tryNow ? null : TRY_NOW_MS - since }
}

/**
 * Can this page reach Slatebox? Any HTTP answer, even a 502 from the proxy while a server restarts, is
 * 'reachable' (the network works; the server is coming back). Only a network error is 'unreachable'.
 * No answer within the timeout is 'unknown' (a slow network is not called offline).
 */
export async function probeReach({ fetch, url = '/readyz', timeoutMs = PROBE_TIMEOUT_MS, setTimer = setTimeout, clearTimer = clearTimeout }) {
  const controller = typeof AbortController === 'function' ? new AbortController() : null
  let timer = null
  const timedOut = new Promise((resolve) => { timer = setTimer(() => { controller?.abort(); resolve('unknown') }, timeoutMs) })
  const asked = Promise.resolve()
    .then(() => fetch(url, { cache: 'no-store', credentials: 'omit', ...(controller && { signal: controller.signal }) }))
    .then(() => 'reachable', error => (error?.name === 'AbortError' ? 'unknown' : 'unreachable'))
  try {
    return await Promise.race([asked, timedOut])
  } finally {
    clearTimer(timer)
  }
}

/**
 * After a disconnect the person was told about: what the page says once it is connected again.
 *   shown         a notice was on screen during the disconnect
 *   edited        a save was made, or waited, during the disconnect or since
 *   pendingSaves  saves sent and not answered yet
 *   failed        a save the server did not take since the disconnect (cleared by a later save)
 *   waiting       something else still to send (the live document not back yet)
 * Answers 'none' | 'saving' | 'saved' | 'failed'.
 */
export function afterReconnect({ shown, edited, pendingSaves = 0, failed = false, waiting = false }) {
  if (failed) return 'failed'
  if (!shown || !edited) return 'none'
  if (pendingSaves > 0 || waiting) return 'saving'
  return 'saved'
}

/**
 * The anonymous line a page sends once it is connected again (server/metrics/connection-metrics.mjs):
 * what kind of disconnect it was, never who or which slate.
 *   downMs, retries, onLine (false at any time), hidden (at any time), slept (timers stalled), notice
 */
// A tab in the background also stalls its timers (the browser throttles it), so a hidden tab is 'hidden'
// and 'asleep' is a page in view whose timers stopped (a laptop that slept with the page open).
export function disconnectCause({ sawOffline, hidden, slept }) {
  if (sawOffline) return 'offline'
  if (hidden) return 'hidden'
  if (slept) return 'asleep'
  return 'server'
}

// Meteor's reconnect timing (the `retry` package's Retry, set on Meteor.connection._stream._retry): two
// quick tries half a second apart (a restarted server's replacement is answering by then), then 1 s x
// 1.6^n with Meteor's own +-25% spread, at most 30 s. The defaults were 10 ms, then 1 s x 2.2^n up to 5 min.
export const RETRY = Object.freeze({ minCount: 2, minTimeout: 500, baseTimeout: 1000, exponent: 1.6, maxTimeout: 30000 })
// After a disconnect, how long "All changes saved" waits for the slate's live document to be back too.
export const COLLAB_WAIT_MS = 8000
