// How often browsers lose this server, and what they were shown (owner report 2026-12-02: a false
// "You are offline" seen "quite often"). One compact log line per 5-minute window, only when something
// happened:
//
//   [connections] {"at":"2026-12-02T01:05:00.000Z","s":300,"open":41,"closed":{"shutdown":38,"other":3},
//     "reports":{"n":36,"cause":{"server":33,"hidden":2,"offline":1},"notice":{"none":34,"reconnecting":1,"offline":1},
//     "unreachable":0,"downMs":[640,4100],"retries":[1,3]}}
//
// closed: connections this server closed or lost, "shutdown" while it was stopping (a rollout) and
// "other" otherwise (a browser left, a network dropped, a heartbeat ran out).
// reports: the browsers' own line once they were connected again (imports/api/client/connectionWatch.js):
// the cause they saw (offline, asleep, a hidden tab, else the server), the most they were shown, and the
// p50 / p95 of how long and how many tries. Never a user id, an address, a slate or a page.
// Plain Node, no Meteor (server/metrics/connection.js wires it).

import { percentile, WINDOW_MS } from './method-timing.mjs'

export { WINDOW_MS }
export const CAUSES = Object.freeze(['server', 'hidden', 'asleep', 'offline'])
export const NOTICES = Object.freeze(['none', 'reconnecting', 'unreachable', 'offline'])
// Samples kept per window for the percentiles (a uniform reservoir past this).
export const SAMPLES = 1000
const MAX_DOWN_MS = 24 * 60 * 60 * 1000

/** A browser's report, checked: the fields below and nothing else, or null. */
export function cleanReport(report) {
  if (!report || typeof report !== 'object' || Array.isArray(report)) return null
  const { downMs, retries, cause, notice, unreachable } = report
  if (!Number.isFinite(downMs) || downMs < 0) return null
  if (!Number.isInteger(retries) || retries < 0) return null
  if (!CAUSES.includes(cause) || !NOTICES.includes(notice)) return null
  return {
    downMs: Math.min(Math.round(downMs), MAX_DOWN_MS),
    retries: Math.min(retries, 1000),
    cause,
    notice,
    unreachable: unreachable === true,
  }
}

export function createConnectionMetrics({ now = () => Date.now(), log = console.log, random = Math.random } = {}) {
  let win = null
  const fresh = () => ({
    start: now(),
    open: 0,
    closed: { shutdown: 0, other: 0 },
    n: 0,
    cause: {},
    notice: {},
    unreachable: 0,
    downMs: [],
    retries: [],
  })
  const current = () => {
    if (!win) win = fresh()
    return win
  }
  // a uniform reservoir of SAMPLES values (`seen` so far) in w[name]
  const keep = (w, name, value, seen) => {
    const list = w[name]
    if (list.length < SAMPLES) list.push(value)
    else {
      const at = Math.floor(random() * seen)
      if (at < SAMPLES) list[at] = value
    }
  }

  return {
    opened() { current().open += 1 },
    closed(stopping) { current().closed[stopping ? 'shutdown' : 'other'] += 1 },
    /** A browser's report; answers whether it was taken. */
    report(raw) {
      const report = cleanReport(raw)
      if (!report) return false
      const w = current()
      w.n += 1
      w.cause[report.cause] = (w.cause[report.cause] ?? 0) + 1
      w.notice[report.notice] = (w.notice[report.notice] ?? 0) + 1
      if (report.unreachable) w.unreachable += 1
      keep(w, 'downMs', report.downMs, w.n)
      keep(w, 'retries', report.retries, w.n)
      return true
    },
    /** Write the window's line (when anything happened) and start the next. Answers the line or null. */
    flush() {
      const w = win
      win = null
      if (!w || (!w.open && !w.closed.shutdown && !w.closed.other && !w.n)) return null
      const p = (list) => {
        const sorted = [...list].sort((a, b) => a - b)
        return [percentile(sorted, 50), percentile(sorted, 95)]
      }
      const line = {
        at: new Date(w.start).toISOString(),
        s: Math.round((now() - w.start) / 1000),
        open: w.open,
        closed: w.closed,
        reports: { n: w.n, cause: w.cause, notice: w.notice, unreachable: w.unreachable, downMs: p(w.downMs), retries: p(w.retries) },
      }
      log(`[connections] ${JSON.stringify(line)}`)
      return line
    },
  }
}
