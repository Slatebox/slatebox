// Readiness (posture 2026-12-11, speed P1-5): /readyz says whether this server should get new browsers, and nothing
// else. It used to read Mongo on every probe, so one short database stall marked every pod NotReady at once and the
// whole site (static pages, /llms.txt, the busy page) answered 502 though most of it needs no database.
//
// Now:
//   - ready = the event loop is alive (its heartbeat is recent) and the server is not stopping (shutdown.mjs);
//   - the database is watched on its own (createMongoWatch): its state goes in /readyz's body for people and
//     scripts to read, and an outage past alertMs is an alert (a log line launch-watch reads, and one admin
//     notification when it ends), never a reason to take the server out of the Service.
// Pure: no Meteor (startup.js wires it). Unit-tested in scripts/server-shutdown.test.mjs.

export const READINESS = Object.freeze({
  // the heartbeat: a timer every tickMs; a beat older than loopStallMs means the loop was starved that long
  tickMs: 1000,
  loopStallMs: 10_000,
  // the database: pinged every mongoEveryMs, a ping slower than mongoTimeoutMs counts as a failure
  mongoEveryMs: 5000,
  mongoTimeoutMs: 3000,
  // failing this long is an outage: alerted once, and once more when it ends
  mongoAlertMs: 20_000,
})

const SERVICE = 'slatebox-app'

/**
 * The database as the watch saw it: 'up', 'slow' (failing for less than alertMs: a hiccup), 'down' (failing for
 * alertMs or more) or 'unknown' (not pinged yet). mongo: { lastOkAt, failingSince } (ms or null).
 */
export function mongoState(mongo, now, limits = READINESS) {
  if (!mongo || (mongo.lastOkAt == null && mongo.failingSince == null)) return 'unknown'
  if (mongo.failingSince == null) return 'up'
  return now - mongo.failingSince >= limits.mongoAlertMs ? 'down' : 'slow'
}

/**
 * The readiness decision table. → { status, body }
 *   stopping                         → 503 { stopping: true }
 *   heartbeat older than loopStallMs → 503 { stalled: true }
 *   anything else                    → 200, whatever the database says (its state is in the body)
 */
export function readinessAnswer({ stopping = false, now = Date.now(), lastTickAt = null, mongo = null, limits = READINESS } = {}) {
  if (stopping) return { status: 503, body: { ok: false, stopping: true, service: SERVICE } }
  if (lastTickAt != null && now - lastTickAt > limits.loopStallMs) {
    return { status: 503, body: { ok: false, stalled: true, service: SERVICE } }
  }
  return { status: 200, body: { ok: true, service: SERVICE, mongo: mongoState(mongo, now, limits) } }
}

/** The event loop's heartbeat: beat() from a timer; lastAt() the last one (ms). */
export function createHeartbeat({ now = Date.now, setTimer = setInterval, clearTimer = clearInterval, limits = READINESS } = {}) {
  let last = now()
  let timer = null
  return {
    start() {
      if (timer) return
      timer = setTimer(() => { last = now() }, limits.tickMs)
      timer?.unref?.()
    },
    stop() { if (timer) clearTimer(timer); timer = null },
    lastAt: () => last,
  }
}

const secondsOf = (ms) => Math.round(ms / 1000)

/**
 * The database watch. ping() → a promise that settles when the database answered (findOne on an indexed field).
 * log(line): the alert line (console.error in production: launch-watch greps "[alert] mongo"). alert(input): the
 * admin notification (metering/meteor.js alert, keyed so every pod's report is one notification a day).
 * → { check(), start(), stop(), state() }
 */
export function createMongoWatch({ ping, now = Date.now, log = () => {}, alert = async () => {}, setTimer = setInterval, clearTimer = clearInterval, wait = (ms) => new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error('timeout')), ms); t?.unref?.() }), limits = READINESS } = {}) {
  const seen = { lastOkAt: null, failingSince: null }
  let alerted = false
  let timer = null
  let running = false

  async function check() {
    if (running) return mongoState(seen, now(), limits)
    running = true
    try {
      await Promise.race([Promise.resolve().then(ping), wait(limits.mongoTimeoutMs)])
      const at = now()
      if (seen.failingSince != null && alerted) {
        const lasted = at - seen.failingSince
        log(`[alert] mongo reachable again after ${secondsOf(lasted)} s`)
        await Promise.resolve(alert({
          key: 'mongo-unreachable',
          text: `The database was unreachable for ${secondsOf(lasted)} seconds. Pages kept serving; anything that saves waited or failed.`,
          details: `From ${new Date(seen.failingSince).toISOString()} to ${new Date(at).toISOString()}.`,
          url: '/admin',
        })).catch(() => {})
      }
      seen.lastOkAt = at
      seen.failingSince = null
      alerted = false
    } catch (error) {
      const at = now()
      seen.failingSince ??= at
      if (!alerted && at - seen.failingSince >= limits.mongoAlertMs) {
        alerted = true
        log(`[alert] mongo unreachable for ${secondsOf(at - seen.failingSince)} s: ${String(error?.message || error).slice(0, 120)}`)
      }
    } finally {
      running = false
    }
    return mongoState(seen, now(), limits)
  }

  return {
    check,
    start() {
      if (timer) return
      timer = setTimer(() => { check().catch(() => {}) }, limits.mongoEveryMs)
      timer?.unref?.()
      check().catch(() => {})
    },
    stop() { if (timer) clearTimer(timer); timer = null },
    state: () => ({ ...seen }),
  }
}

/**
 * /readyz, and /healthz with the same JSON (speed P2-4, 2026-12-13: /healthz fell through to the app's page, so a
 * monitor reading it got HTML with a 200 whatever the server's state). answer() → { status, body }.
 */
export const READINESS_PATHS = Object.freeze(['/readyz', '/healthz'])
export function mountReadiness(app, answer) {
  const handler = (_req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    const { status, body } = answer()
    res.status(status).json(body)
  }
  for (const path of READINESS_PATHS) app.get(path, handler)
}
