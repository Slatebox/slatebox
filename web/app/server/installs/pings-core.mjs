// The anonymous install count (Slatebox Cloud only): POST /api/install-ping.
//
// Self-hosted installs say, without any name or address, that an install started, finished or was
// upgraded (the installer, packages/slatebox/src/telemetry.mjs), and once a week that a server is
// still running (the server itself, server/installs/telemetry-meteor.js). It is on by default and
// off with --no-telemetry, SLATEBOX_TELEMETRY=0, DO_NOT_TRACK=1 or Admin › Registration on the
// server. docs/install-telemetry.md says exactly what is sent.
//
// A ping holds these fields and nothing else (readPing refuses any other):
//   event             install_previewed | install_started | install_completed | upgrade_completed | active
//                     (install_previewed: the installer showed an install's plan, before anyone approved it, so the
//                     count says how many looked and stopped; adoption metrics 2026-12-11)
//   version           the Slatebox version installed or running
//   installerVersion  the installer's version (not in a server's own 'active' ping)
//   method            npx | docker | compose
//   os, arch          the operating system and processor type of the computer that sent it
//   installId         a random UUID made where it was sent from, never derived from the computer
//   outcome, step     install_completed and upgrade_completed: ok or fail, and the failing step's name
//   reason, docker, disk  a fail only (installer 2026-12-17): why, as one code from REASONS (an
//                     unknown code is kept as 'other', never refused), the Docker version as major.minor,
//                     and the free disk as a range (DISKS). Never the error's text.
//   seats             active only: the people with an account, as a bucket (1, 2-10, 11-50, 51+)
// Slatebox Cloud adds when it arrived and the country Cloudflare names (CF-IPCountry), if any. The
// sender's IP address is used in memory to limit requests and is never stored; nor is a host name,
// email or anything about slates. Rows leave after RETENTION_DAYS (a TTL index), and only counts
// are ever read out (view).
//
// Pure: the Meteor glue (pings-meteor.js) hands in the store and the clock; tests hand in fakes.
import { requestBucket } from '../metering/client-address.mjs'
import { noteRefusal } from '../limit-refusals.mjs'
import { createLimiter, isInstallId } from './registrations-core.mjs'

export const PING_PATH = '/api/install-ping'
export const RETENTION_DAYS = 180
export const EVENTS = Object.freeze(['install_previewed', 'install_started', 'install_completed', 'upgrade_completed', 'active'])
export const METHODS = Object.freeze(['npx', 'docker', 'compose'])
export const SEATS = Object.freeze(['1', '2-10', '11-50', '51+'])
export const OUTCOMES = Object.freeze(['ok', 'fail'])
export const OSES = Object.freeze(['linux', 'darwin', 'win32', 'freebsd', 'openbsd', 'netbsd', 'sunos', 'aix', 'android', 'other'])
export const FIELDS = Object.freeze(['event', 'version', 'installerVersion', 'method', 'os', 'arch', 'installId', 'outcome', 'step', 'reason', 'docker', 'disk', 'seats'])
// Why an install or upgrade failed: the installer's fixed list (packages/slatebox/src/failure.mjs REASONS).
export const REASONS = Object.freeze(['docker_missing', 'docker_not_running', 'docker_permission', 'pull_timeout', 'pull_denied', 'disk_full', 'arch_unsupported', 'cpu_unsupported', 'network', 'port_in_use', 'image_invalid', 'unknown'])
export const DISKS = Object.freeze(['0-5', '5-20', '20-100', '100+'])
// Each address may send this many pings an hour (an install sends two or three).
export const PINGS_PER_HOUR = 30
// every address together, in one server process
export const PINGS_PER_HOUR_EVERYONE = 600
// One 'active' ping per install is counted in this window; a second is answered and dropped.
export const ACTIVE_DEDUPE_MS = 6 * 86_400_000
export const DAY_MS = 86_400_000

const VERSION = /^[0-9A-Za-z.+-]{1,40}$/
const ARCH = /^[a-z0-9_]{1,16}$/
const STEP = /^[a-z][a-z0-9-]{0,39}$/
const COUNTRY = /^[A-Z]{2}$/
const REASON = /^[a-z][a-z_]{0,31}$/
const DOCKER = /^\d{1,3}\.\d{1,3}$/

export class PingError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}
const bad = (field, message) => new PingError(400, 'invalid_request', `${field}: ${message}`)

/** The seat count as its bucket. */
export function seatBucket(count) {
  const n = Number(count)
  if (!Number.isFinite(n) || n <= 1) return '1'
  if (n <= 10) return '2-10'
  if (n <= 50) return '11-50'
  return '51+'
}

/** A ping's body, checked. → the fields to store. Throws PingError(400) on anything else. */
export function readPing(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new PingError(400, 'invalid_request', 'Send the fields as one JSON object.')
  for (const key of Object.keys(body)) if (!FIELDS.includes(key)) throw bad(key, 'is not a field Slatebox takes.')
  if (!EVENTS.includes(body.event)) throw bad('event', `is one of ${EVENTS.join(', ')}.`)
  const out = { event: body.event }
  if (typeof body.version !== 'string' || !VERSION.test(body.version)) throw bad('version', 'is the Slatebox version, like 2.17.14.')
  out.version = body.version
  if (body.installerVersion !== undefined) {
    if (typeof body.installerVersion !== 'string' || !VERSION.test(body.installerVersion)) throw bad('installerVersion', 'is the installer version, like 0.5.7.')
    out.installerVersion = body.installerVersion
  }
  if (!METHODS.includes(body.method)) throw bad('method', `is one of ${METHODS.join(', ')}.`)
  out.method = body.method
  out.os = OSES.includes(body.os) ? body.os : 'other'
  if (typeof body.arch !== 'string' || !ARCH.test(body.arch)) throw bad('arch', 'is the processor type, like x64 or arm64.')
  out.arch = body.arch
  if (!isInstallId(body.installId)) throw bad('installId', 'is a random UUID (version 4).')
  out.installId = body.installId
  const completed = body.event === 'install_completed' || body.event === 'upgrade_completed'
  if (completed) {
    if (!OUTCOMES.includes(body.outcome)) throw bad('outcome', 'is ok or fail.')
    out.outcome = body.outcome
    if (body.step !== undefined) {
      if (body.outcome !== 'fail') throw bad('step', 'is sent only with outcome fail.')
      if (typeof body.step !== 'string' || !STEP.test(body.step)) throw bad('step', 'is the name of the step that failed, like pull or health.')
      out.step = body.step
    }
    for (const field of ['reason', 'docker', 'disk']) if (body[field] !== undefined && body.outcome !== 'fail') throw bad(field, 'is sent only with outcome fail.')
    if (body.reason !== undefined) {
      if (typeof body.reason !== 'string' || !REASON.test(body.reason)) throw bad('reason', `is a code like ${REASONS.slice(0, 3).join(', ')}.`)
      // A newer installer's code is counted as other, never refused: the count is never lost.
      out.reason = REASONS.includes(body.reason) ? body.reason : 'other'
    }
    if (body.docker !== undefined) {
      if (typeof body.docker !== 'string' || !DOCKER.test(body.docker)) throw bad('docker', 'is the Docker version as major.minor, like 29.4.')
      out.docker = body.docker
    }
    if (body.disk !== undefined) {
      if (!DISKS.includes(body.disk)) throw bad('disk', `is one of ${DISKS.join(', ')} (GB free).`)
      out.disk = body.disk
    }
  } else {
    for (const field of ['outcome', 'step', 'reason', 'docker', 'disk']) if (body[field] !== undefined) throw bad(field, `is sent only with install_completed or upgrade_completed.`)
  }
  if (body.event === 'active') {
    if (!SEATS.includes(body.seats)) throw bad('seats', `is one of ${SEATS.join(', ')}.`)
    out.seats = body.seats
  } else if (body.seats !== undefined) {
    throw bad('seats', 'is sent only with active.')
  }
  return out
}

/** The country Cloudflare names for the request (CF-IPCountry), or null. XX and T1 (Tor) are not countries. */
export function countryOf(headers) {
  const raw = headers?.['cf-ipcountry']
  const value = typeof raw === 'string' ? raw.trim().toUpperCase() : ''
  return COUNTRY.test(value) && value !== 'XX' && value !== 'T1' ? value : null
}

/** Tally rows, largest first. */
const sortTally = (rows) => (rows || []).filter((r) => r.value !== null && r.value !== undefined).map((r) => ({ value: String(r.value), count: r.count })).sort((a, b) => b.count - a.count || a.value.localeCompare(b.value))

/**
 * @param {object} options
 * @param {{ insert(doc): Promise<void>, recentActive(installId, since: Date): Promise<boolean>,
 *           count(filter): Promise<number>, tally(field, filter): Promise<[{ value, count }]>,
 *           distinct(field, filter): Promise<number> }} options.store
 *   filter: { event?: string|string[], outcome?: string, since?: Date }
 * @param {() => number} [options.now]
 */
export function createPings({ store, now = Date.now }) {
  return {
    /** Store one ping. → { stored: boolean } (a repeated 'active' within ACTIVE_DEDUPE_MS is dropped). */
    async record(body, { country = null } = {}) {
      const ping = readPing(body)
      const at = new Date(now())
      if (ping.event === 'active' && (await store.recentActive(ping.installId, new Date(at.getTime() - ACTIVE_DEDUPE_MS)))) return { stored: false }
      await store.insert({ ...ping, ...(country ? { country } : {}), at })
      return { stored: true }
    },
    /** Counts only: today (UTC) and the last 7 days. */
    async view() {
      const t = now()
      const today = new Date(`${new Date(t).toISOString().slice(0, 10)}T00:00:00Z`)
      const week = new Date(t - 7 * DAY_MS)
      const window = async (since) => {
        const [previewed, started, completed, failed, upgrades, upgradeFailed] = await Promise.all([
          store.count({ event: 'install_previewed', since }),
          store.count({ event: 'install_started', since }),
          store.count({ event: 'install_completed', outcome: 'ok', since }),
          store.count({ event: 'install_completed', outcome: 'fail', since }),
          store.count({ event: 'upgrade_completed', outcome: 'ok', since }),
          store.count({ event: 'upgrade_completed', outcome: 'fail', since }),
        ])
        const [failedSteps, failedReasons] = await Promise.all([
          store.tally('step', { event: ['install_completed', 'upgrade_completed'], outcome: 'fail', since }),
          store.tally('reason', { event: ['install_completed', 'upgrade_completed'], outcome: 'fail', since }),
        ])
        return { previewed, started, completed, failed, upgrades, upgradeFailed, failedSteps: sortTally(failedSteps), failedReasons: sortTally(failedReasons) }
      }
      const [day, seven, active, byMethod, byVersion, bySeats, byCountry, byOs] = await Promise.all([
        window(today),
        window(week),
        store.distinct('installId', { event: 'active', since: week }),
        store.tally('method', { event: ['install_started', 'active'], since: week }),
        store.tally('version', { event: 'active', since: week }),
        store.tally('seats', { event: 'active', since: week }),
        store.tally('country', { since: week }),
        store.tally('os', { event: 'install_started', since: week }),
      ])
      return {
        on: true,
        today: day,
        week: { ...seven, active },
        byMethod: sortTally(byMethod),
        byVersion: sortTally(byVersion),
        bySeats: sortTally(bySeats),
        byCountry: sortTally(byCountry).slice(0, 10),
        byOs: sortTally(byOs),
        retentionDays: RETENTION_DAYS,
      }
    },
  }
}

/** A filter as the store takes it, as a MongoDB query. */
export function pingQuery(filter = {}) {
  const query = {}
  if (Array.isArray(filter.event)) query.event = { $in: filter.event }
  else if (filter.event) query.event = filter.event
  if (filter.outcome) query.outcome = filter.outcome
  if (filter.since) query.at = { $gte: filter.since }
  return query
}

/** The store createPings takes, over the installPings collection. */
export function mongoPingStore(raw) {
  return {
    insert: (doc) => raw().insertOne(doc).then(() => undefined),
    recentActive: async (installId, since) => Boolean(await raw().findOne({ event: 'active', installId, at: { $gte: since } }, { projection: { _id: 1 } })),
    count: (filter) => raw().countDocuments(pingQuery(filter)),
    tally: async (field, filter) => (await raw().aggregate([
      { $match: { ...pingQuery(filter), [field]: { $exists: true } } },
      { $group: { _id: `$${field}`, count: { $sum: 1 } } },
    ]).toArray()).map((row) => ({ value: row._id, count: row.count })),
    distinct: async (field, filter) => (await raw().distinct(field, pingQuery(filter))).length,
  }
}

const reply = (res, status, body) => {
  res.statusCode = status
  res.setHeader('Cache-Control', 'no-store')
  if (body === undefined) return res.end()
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  return res.end(JSON.stringify(body))
}
const fail = (res, status, code, message) => reply(res, status, { error: { code, message } })

/** The body, parsed by express.json already, or read here (at most 2 KB). */
function bodyOf(req, limit = 2048) {
  if (req.body !== undefined && req.body !== null && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return Promise.resolve(req.body)
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > limit) {
        reject(new PingError(413, 'payload_too_large', 'The request body is too large.'))
        req.destroy?.()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8')
      if (!text) {
        resolve({})
        return
      }
      try {
        resolve(JSON.parse(text))
      } catch {
        reject(new PingError(400, 'invalid_json', 'The request body is not valid JSON.'))
      }
    })
    req.on('error', reject)
  })
}

/**
 * The route: [{ method, path, handler(req, res) }]. POST /api/install-ping answers 204 (stored or
 * dropped as a repeat), 400 for any field it does not take, 429 past PINGS_PER_HOUR per address.
 * gate() is checked on every request: off Slatebox Cloud it is 404 and nothing is read.
 */
export function pingRoutes({ gate, service, address = requestBucket, log = () => {}, now = Date.now }) {
  const own = createLimiter({ limit: PINGS_PER_HOUR, now })
  const everyone = createLimiter({ limit: PINGS_PER_HOUR_EVERYONE, now })
  const limit = (key) => own(key) && everyone('everyone')
  const handler = async (req, res) => {
    if (!gate()) return fail(res, 404, 'unknown_route', 'There is no such route.')
    // The address is the limiter's key, in memory for an hour at most; it is never stored.
    if (!limit(address(req))) {
      noteRefusal('install ping')
      res.setHeader('Retry-After', '3600')
      return fail(res, 429, 'rate_limited', 'Too many requests from this address. Try again in an hour.')
    }
    try {
      await service().record(await bodyOf(req), { country: countryOf(req.headers) })
      return reply(res, 204)
    } catch (error) {
      if (error instanceof PingError) return fail(res, error.status, error.code, error.message)
      log(`[install-ping] failed: ${error?.name || 'Error'}`)
      return fail(res, 500, 'internal_error', 'The request could not be completed.')
    }
  }
  return [{ method: 'POST', path: PING_PATH, handler }]
}
