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
// p50 / p95 of how long and how many tries.
// starts (only when there were any): openings of a slate that went past a step's limit (imports/api/common/start-wait.mjs),
//   {"n":1,"rows":[{"step":"login","how":"recovered","waitedMs":15210,"connected":true,"state":"queued","behind":["slates.open"]}]}
// how: the answer came after the page connected afresh ("recovered"), or Try again was shown ("stalled"). state and behind:
// where Meteor's queue held the step's own method when the page gave up waiting (methodWait). Never a user id, an address, a slate or a page.
// landings (only when there were any): saved drawings that did not come onto an open page by its feed, so the page fetched them
// (imports/api/client/standsHere.mjs), {"n":2,"how":{"refused":2},"end":{"drawn":2},"waitedMs":[210,480],"lacked":0}. how: the feed's edit never came
// ("late"), the engine refused it or drew only part ("refused"), the notes stood and went ("emptied"), they were not stored ("missing").
// end: it came after all, was drawn from the stored slate, was put there once more, or nothing helped. lacked: notes still not shown.
// Plain Node, no Meteor (server/metrics/connection.js wires it).

import { percentile, WINDOW_MS } from './method-timing.mjs'
import { STEPS } from '../../imports/api/common/start-wait.mjs'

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

const ENDS = Object.freeze(['recovered', 'stalled'])
const STATES = Object.freeze(['none', 'queued', 'sent', 'answered'])
// Stalled starts written out per window; past this they are only counted.
export const START_ROWS = 20

/** A browser's stalled start, checked: the fields below and nothing else, or null. Only names of this server's own methods. */
export function cleanStart(start, isMethod) {
  if (!start || typeof start !== 'object' || Array.isArray(start)) return null
  const { step, how, waitedMs, connected, state, behind } = start
  if (!STEPS.includes(step) || !ENDS.includes(how) || !STATES.includes(state)) return null
  if (!Number.isFinite(waitedMs) || waitedMs < 0) return null
  if (!Array.isArray(behind) || behind.length > 5) return null
  return {
    step, how, waitedMs: Math.min(Math.round(waitedMs), MAX_DOWN_MS), connected: connected === true, state,
    behind: behind.map((name) => (typeof name === 'string' && isMethod(name) ? name : 'other')),
  }
}

export const LANDING_HOW = Object.freeze(['late', 'refused', 'emptied', 'missing'])
export const LANDING_ENDS = Object.freeze(['came', 'drawn', 'again', 'failed'])
/** A browser's landing that did not come by itself, checked: these numbers and nothing else, or null. */
export function cleanLanding(landing) {
  if (!landing || typeof landing !== 'object' || Array.isArray(landing)) return null
  const { how, end, waitedMs, notes, here } = landing
  if (!LANDING_HOW.includes(how) || !LANDING_ENDS.includes(end)) return null
  if (![waitedMs, notes, here].every((one) => Number.isFinite(one) && one >= 0)) return null
  return { how, end, waitedMs: Math.min(Math.round(waitedMs), MAX_DOWN_MS), lacked: Math.min(Math.max(0, Math.round(notes - here)), 10_000) }
}

export function createConnectionMetrics({ now = () => Date.now(), log = console.log, random = Math.random, isMethod = () => false } = {}) {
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
    starts: { n: 0, rows: [] },
    landings: { n: 0, how: {}, end: {}, waited: [], lacked: 0 },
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
      if (raw?.start) {
        const start = cleanStart(raw.start, isMethod)
        if (!start) return false
        const { starts } = current()
        starts.n += 1
        if (starts.rows.length < START_ROWS) starts.rows.push(start)
        return true
      }
      if (raw?.landing) {
        const landing = cleanLanding(raw.landing)
        if (!landing) return false
        const { landings } = current()
        landings.n += 1
        landings.how[landing.how] = (landings.how[landing.how] ?? 0) + 1
        landings.end[landing.end] = (landings.end[landing.end] ?? 0) + 1
        landings.lacked += landing.lacked
        if (landings.waited.length < SAMPLES) landings.waited.push(landing.waitedMs)
        return true
      }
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
      if (!w || (!w.open && !w.closed.shutdown && !w.closed.other && !w.n && !w.starts.n && !w.landings.n)) return null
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
        ...(w.starts.n && { starts: w.starts }),
        ...(w.landings.n && { landings: { n: w.landings.n, how: w.landings.how, end: w.landings.end, waitedMs: p(w.landings.waited), lacked: w.landings.lacked } }),
      }
      log(`[connections] ${JSON.stringify(line)}`)
      return line
    },
  }
}
