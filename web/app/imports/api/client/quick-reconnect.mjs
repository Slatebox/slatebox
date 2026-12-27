// A small, first-load-cheap reconnect helper for pages OUTSIDE the app shell (the class sign-in card ClassJoin, and
// the other top-level routes in client/main.jsx). They have no ConnectionStatus, so the full connection watch
// (connectionWatch.js) never runs there; without help a page that loaded offline falls back to Meteor's DEFAULT
// backoff (up to ~5 min) and does nothing when the browser says it is back online, so a sign-in can arrive long
// after the network returns — worst after a reload while offline.
//
// This module imports ONLY Meteor so it can sit on the first-load path without pulling connectionWatch.js /
// connection-notice.mjs in with it. It starts just the two things that shorten the wait: the tamed RETRY backoff
// and a reconnect the instant the browser fires 'online'. Where the full watch DOES run it stands down by itself
// (connectionWatch calls fullWatchTookOver), so there is never a second 'online' handler.
//
// RETRY/retryDelay are kept in step with connection-notice.mjs on purpose (duplicated, ~8 lines) rather than
// imported, so this stays self-contained and first-load stays tiny. Keep the two copies equal.
import { Meteor } from 'meteor/meteor'

const STEADY_TRIES = 10
export function retryDelay(count, random = Math.random) {
  if (count < 2) return 500
  if (count < 2 + STEADY_TRIES) return 1000 * (0.9 + 0.2 * random())
  return Math.min(30000, 1000 * 1.6 ** (count - 1 - STEADY_TRIES)) * (0.75 + 0.5 * random())
}
export const RETRY = Object.freeze({ minCount: 2, minTimeout: 500, maxTimeout: 30000, _timeout: (count) => retryDelay(count) })

let started = false
let stoodDown = false
let onlineHandler = null

// The full watch covers RETRY + 'online'→reconnect itself and, once up, serves the whole page for the rest of the
// session. connectionWatch.startConnectionWatch calls this so the small helper stops acting (and drops its handler).
export function fullWatchTookOver() {
  stoodDown = true
  if (onlineHandler) { window.removeEventListener('online', onlineHandler); onlineHandler = null }
  started = false
}

// Start the helper on a page outside the shell. Idempotent; returns a cleanup for unmount. Signs nothing in itself —
// the card sign-in is a queued login method, so it runs exactly once on the connection that returns.
export function startQuickReconnect() {
  if (!Meteor.isClient || stoodDown) return () => {}
  const retry = Meteor.connection?._stream?._retry // eslint-disable-line no-underscore-dangle
  if (retry) Object.assign(retry, RETRY)
  if (started) return () => {}
  started = true
  onlineHandler = () => { if (!Meteor.status().connected && Meteor.status().status !== 'offline') Meteor.reconnect() }
  window.addEventListener('online', onlineHandler)
  return () => { if (onlineHandler) window.removeEventListener('online', onlineHandler); onlineHandler = null; started = false }
}
