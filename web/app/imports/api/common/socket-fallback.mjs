/* eslint-disable no-underscore-dangle, no-param-reassign */
// A network that drops WebSockets without a word (a school's filter), and is slow too. The connection tries a WebSocket
// first and plain requests after it, but waits for the WebSocket eight times the server's answer time; Meteor gives the
// whole attempt 10 s and starts again, with the WebSocket. From about 1 s an answer, the plain requests never got their
// turn, and the page never connected (measured 2026-12-21). So an attempt that ran out of time after the server had
// answered its first question makes the next one go straight to plain requests, for a while, in this tab. The first
// attempt is always as it was. Plain JavaScript, no Meteor: `stream` is Meteor's (client/socketFallback.js).

export const PLAIN_KEY = 'sb.plainRequests'
// How long this tab goes on with plain requests before it tries a WebSocket first again: a little while the first time (one
// slow start on a network where WebSockets work), longer when it happens again before one has got through.
export const PLAIN_MS = 2 * 60000
export const PLAIN_AGAIN_MS = 10 * 60000
export const PLAIN_TRANSPORTS = Object.freeze(['xdr-polling', 'xhr-polling', 'iframe-xhr-polling', 'jsonp-polling'])
// A connection lost this soon after it opened was no good: plain requests that reach another copy of the server each time.
export const SHORT_MS = 10000
// And so were this many in a row that each ended within BRIEF_MS: something on the way cuts them.
export const BRIEF_MS = 45000
export const BRIEF_MOST = 3
const TIMED_OUT = 'DDP connection timed out'
const ASLEEP_MS = 2000
const CLOSED = 3

/** Makes `stream` remember, for this tab, that WebSockets do not get through. Answers whether it does so now. */
export function plainWhenDropped(stream, { storage = null, now = () => Date.now(), onLine = () => true } = {}) {
  if (!stream?.options || typeof stream._launchConnection !== 'function' || typeof stream._lostConnection !== 'function') return () => false
  let until = 0
  let times = 0 // it happened, since a WebSocket last got through
  try { [until = 0, times = 0] = String(storage?.getItem(PLAIN_KEY) ?? '').split(' ').map((n) => Number(n) || 0) } catch { /* no storage: this page only */ }
  if (until > now() + PLAIN_AGAIN_MS) until = 0
  const keep = (next) => {
    until = next
    try { if (times) storage?.setItem(PLAIN_KEY, `${next} ${times}`); else storage?.removeItem(PLAIN_KEY) } catch { /* this page only */ }
  }
  const plain = () => now() < until
  const { transports: usual, ...given } = stream.options._sockjsOptions ?? {}
  let tryingPlain = false // (what is under way as this starts tries a WebSocket first)
  let launched = now()

  const launch = stream._launchConnection
  stream._launchConnection = function launchConnection(...args) {
    tryingPlain = plain()
    launched = now()
    stream.options._sockjsOptions = { ...given, ...(tryingPlain ? { transports: [...PLAIN_TRANSPORTS] } : usual && { transports: usual }) }
    return launch.apply(this, args)
  }
  let opened = 0
  let brief = 0 // connections in a row that did not last
  const connected = stream._connected
  if (typeof connected === 'function') stream._connected = function nowConnected(...args) {
    opened = now()
    if (times && stream.socket?.transport === 'websocket') { times = 0; keep(0) }
    return connected.apply(this, args)
  }
  const lost = stream._lostConnection
  stream._lostConnection = function lostConnection(error, ...rest) {
    const was = Boolean(stream.currentStatus?.connected)
    const timedOut = error?.message === TIMED_OUT
    if (tryingPlain) {
      // it did not connect, or not for long: the next one tries a WebSocket first again (never stuck with either)
      if (was && onLine() !== false) brief = now() - opened < BRIEF_MS ? brief + 1 : 0
      if (was ? now() - opened < SHORT_MS || brief >= BRIEF_MOST : timedOut || stream.socket?.readyState === CLOSED) { brief = 0; keep(0) }
    } else if (!was && timedOut && stream.socket?._rto > 0 && onLine() !== false &&
      now() - launched < (stream.CONNECT_TIMEOUT ?? 10000) + ASLEEP_MS) {
      times += 1
      keep(now() + (times > 1 ? PLAIN_AGAIN_MS : PLAIN_MS))
    }
    return lost.call(this, error, ...rest)
  }
  // Remembered from the page before: the attempt Meteor began as this page loaded would only wait for the WebSocket again.
  if (plain() && !stream.currentStatus?.connected && stream.currentStatus?.status === 'connecting') stream.reconnect()
  return plain
}
