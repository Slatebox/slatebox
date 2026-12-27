// A place for a large request body, given before any of it is read (http.mjs): what is being received and handled together
// has a limit on this server. People take turns, and one that waits holds nothing but its connection.
// MIT, runs without Meteor (scripts/body-places.test.mjs).
import { turns } from '../common/picture-turns.mjs'
import { problem } from './errors.mjs'

const MB = 1024 * 1024
export const BODY_PLACES = Object.freeze({
  /** A body up to this size needs no place. */
  smallBytes: 512 * 1024,
  /** Most at once: of everyone together, and how many of one person's (more of theirs wait). */
  room: 128 * MB,
  atOnce: 2,
  /** How long to wait for a place. */
  waitMs: 15_000,
  /** How fast it has to come in, looked at every lookMs; the time for all of it is by its size, from leastMs to mostMs. */
  bytesPerSecond: 25 * 1024,
  lookMs: 10_000,
  leastMs: 120_000,
  mostMs: 360_000,
  /** How long what is still coming in after an answer is let pass (it is not kept). */
  drainMs: 2000,
})

/** '12mb' (express's way of saying it) in bytes. */
export function limitBytes(limit) {
  const [, number, unit = 'b'] = /^(\d+)(b|kb|mb)?$/.exec(String(limit)) ?? []
  if (!number) throw new Error(`Not a body limit: ${limit}`)
  return Number(number) * { b: 1, kb: 1024, mb: MB }[unit]
}

/** What this request says it brings: 0 when it needs no place; with no size given, or packed, the most it may bring. */
export function announced(req, limit) {
  const packed = !/^(identity)?$/i.test(req.headers['content-encoding'] ?? '')
  const size = packed || req.headers['transfer-encoding'] ? limit : Number(req.headers['content-length']) || 0
  // (past the limit it is refused by its size alone)
  return size > limit || size <= BODY_PLACES.smallBytes ? 0 : size
}

/**
 * Answers (an object as JSON, or words) a request whose body was not read (all of it). The answer goes out whole first; what still comes in is let pass,
 * not kept, for at most drainMs, and then the connection ends. (Ended at once, the caller would often see that and no answer.)
 */
export function answerUnread(req, res, status, body, { drainMs = BODY_PLACES.drainMs } = {}) {
  const text = typeof body === 'string'
  const bytes = Buffer.from(text ? body : JSON.stringify(body))
  res.status(status)
  res.setHeader('Content-Type', `${text ? 'text/plain' : 'application/json'}; charset=utf-8`)
  res.setHeader('Content-Length', String(bytes.length))
  res.write(bytes)
  let timer
  const done = () => {
    clearTimeout(timer)
    res.end(() => { if (!req.complete) req.destroy() })
  }
  if (req.readableEnded || req.destroyed) return done()
  timer = setTimeout(done, drainMs)
  req.once('end', done).once('error', () => {}).once('close', () => clearTimeout(timer)).resume()
}

/** How long a body of this size may take. */
export const timeFor = (size, { bytesPerSecond, leastMs, mostMs } = BODY_PLACES) => Math.min(mostMs, Math.max(leastMs, (size / bytesPerSecond) * 1000))

// The time a sender has is counted in steps, this many to a look. A step that takes more than twice as long means this server
// stood still (other work held it up): the sender is charged one step for it, not the pause.
const STEPS = 10

/** read() (the body parser), as long as the body keeps coming. */
async function arriving(req, read, size, { bytesPerSecond, lookMs, leastMs, mostMs }) {
  const { socket } = req
  const most = timeFor(size, { bytesPerSecond, leastMs, mostMs })
  // (a packed one says how much of it comes)
  const least = Math.min(bytesPerSecond * lookMs / 1000, Number(req.headers?.['content-length']) || Infinity)
  const step = lookMs / STEPS
  const came = () => socket?.bytesRead ?? 0
  let timer
  const slow = new Promise((_, reject) => {
    let last = performance.now(), spent = 0, look = { from: 0, bytes: came() }, excused = false
    const next = () => { timer = setTimeout(count, step) }
    const count = () => {
      const now = performance.now(), passed = now - last, stood = passed > 2 * step
      last = now
      spent += stood ? step : passed
      // What came in during the pause is not read yet: it is looked at a step later (once: the next step is judged as it is).
      excused = stood && !excused
      if (excused || (spent < most && spent - look.from < lookMs)) return next()
      if (spent >= most || came() - look.bytes < least) return reject(problem(408, 'too_slow', 'The upload stopped or was too slow. Try again.'))
      look = { from: spent, bytes: came() }
      next()
    }
    next()
  })
  try {
    return await Promise.race([read(), slow])
  } finally {
    clearTimeout(timer)
  }
}

export function createBodyPlaces(options = {}) {
  const set = { ...BODY_PLACES, ...options }
  const line = turns({ running: 1000, atOnce: set.atOnce, room: set.room, waitMs: set.waitMs, all: { count: 500 }, each: { count: 20 } })
  /** What work() gives, with a place for `size` bytes held until it ends. read: the body parser. */
  return async function withPlace(req, { who, size }, read, work) {
    try {
      return await line({ who, need: size }, async () => {
        await arriving(req, read, size, set)
        return work()
      })
    } catch (error) {
      throw error?.name === 'BusyError' ? problem(503, 'busy', 'Many large files are being sent right now. Try again shortly.', { retryAfter: 5 }) : error
    }
  }
}

/** The one count of places on this server. */
export const bodyPlace = createBodyPlaces()
