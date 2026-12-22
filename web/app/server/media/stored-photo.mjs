// GET /stored-photo?of=<address>: a picture this app keeps, handed to its own page so that an export can read the pixels
// (imports/api/common/stored-photo.mjs says why). The same bytes the picture's public address gives anyone, so nobody
// signs in for it: a guest and a phone export too.
//   - Only a picture this app stored (keyOf + isUpload), never a path from the request, never another site.
//   - Its type is told from its bytes, never from its name: PNG, JPEG, GIF or WebP, what an upload may be. An SVG is
//     refused (uploads turn one into a PNG): it is a document, and could run on this app's own address.
//   - A stranger cannot tie the server up: so many a minute for one address and for everyone (take), a large picture
//     counting for more; only a few read at once, the rest wait their turn briefly; and nobody holds a picture in
//     memory by reading it slowly.
// Pure Node, no Meteor (stored-photo-route.js mounts it).
import { createHash } from 'node:crypto'

export const MAX_PHOTO = 25 * 1024 * 1024
// at once in one server process, and for one address; how many may wait, and how long; how long a read and a send may take
export const PHOTO_DESK = Object.freeze({ together: 6, perAddress: 4, waiting: 60, waitMs: 8000, readMs: 20_000, sendMs: 60_000 })
/** What one a minute counts: this much of a picture. */
const SHARE = 4 * 1024 * 1024

/** 'image/png' and so on when these bytes are a photo a browser can read, else null. */
export function photoType(bytes) {
  const head = Buffer.from(bytes.subarray(0, 12))
  if (head.length < 12) return null
  if (head.readUInt32BE(0) === 0x89504e47) return 'image/png'
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'image/jpeg'
  if (/^GIF8[79]a/.test(head.toString('latin1'))) return 'image/gif'
  if (head.toString('latin1', 0, 4) === 'RIFF' && head.toString('latin1', 8, 12) === 'WEBP') return 'image/webp'
  return null
}

/** A few at a time: enter(who) → a function that leaves, or null when the line is full or the wait too long. */
export function createDesk({ together, perAddress, waiting, waitMs }) {
  const inside = new Map()
  const line = []
  let count = 0
  const fits = (who) => count < together && (inside.get(who) || 0) < perAddress
  const admit = (who) => {
    count += 1
    inside.set(who, (inside.get(who) || 0) + 1)
    let left = false
    return () => {
      if (left) return
      left = true
      count -= 1
      if (inside.get(who) > 1) inside.set(who, inside.get(who) - 1)
      else inside.delete(who)
      for (let i = line.findIndex((one) => fits(one.who)); i >= 0; i = line.findIndex((one) => fits(one.who))) {
        const [next] = line.splice(i, 1)
        clearTimeout(next.timer)
        next.done(admit(next.who))
      }
    }
  }
  return {
    enter(who) {
      if (fits(who)) return Promise.resolve(admit(who))
      if (line.length >= waiting) return Promise.resolve(null)
      return new Promise((done) => {
        const one = { who, done }
        one.timer = setTimeout(() => { line.splice(line.indexOf(one), 1); done(null) }, waitMs)
        line.push(one)
      })
    },
  }
}

/**
 * on: () => whether it is offered; keyOf(address) → a stored file's key or null; isUpload(key); read(key, max) → bytes,
 * null, or max + 1 bytes when larger; addressOf(req) → who asks; take(who) → { ok, retryAfter } (address-limit.mjs).
 * → an Express handler (GET, and HEAD through it).
 */
export function createStoredPhoto({ on = () => true, keyOf, isUpload, read, addressOf = () => '', take = () => ({ ok: true }), limits = PHOTO_DESK }) {
  const desk = createDesk(limits)
  return async function photo(req, res) {
    const refuse = (status, retryAfter) => {
      res.setHeader('Cache-Control', 'no-store')
      if (retryAfter) res.setHeader('Retry-After', String(retryAfter))
      res.status(status).end()
    }
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox")
    const key = on() && typeof req.query?.of === 'string' ? keyOf(req.query.of) : null
    if (!key || !isUpload(key)) return refuse(404)
    const who = addressOf(req)
    const turn = take(who)
    if (!turn.ok) return refuse(429, turn.retryAfter)
    const leave = await desk.enter(who)
    if (!leave) return refuse(503, 2)
    // gone while waiting
    if (res.destroyed) return leave()

    // The place is given up once the read is over and the answer is sent, or given up on: the bytes are in memory until then.
    const sent = new Promise((done) => { res.once('close', done) })
    const reading = Promise.resolve().then(() => read(key, MAX_PHOTO))
    Promise.allSettled([reading, sent]).then(leave)
    let late
    let bytes
    try {
      bytes = await Promise.race([reading, new Promise((_, no) => { late = setTimeout(() => no(new Error('late')), limits.readMs) })])
    } catch {
      return refuse(502)
    } finally {
      clearTimeout(late)
    }
    if (!bytes) return refuse(404)
    if (bytes.length > MAX_PHOTO) return refuse(413)
    const type = photoType(bytes)
    if (!type) return refuse(404)
    for (let more = SHARE; more < bytes.length; more += SHARE) take(who)

    const etag = `"${createHash('sha256').update(bytes).digest('base64url').slice(0, 27)}"`
    res.setHeader('Cache-Control', 'private, max-age=3600')
    res.setHeader('ETag', etag)
    if (req.headers?.['if-none-match'] === etag) return res.status(304).end()
    res.setHeader('Content-Type', type)
    res.setHeader('Content-Length', String(bytes.length))
    const slow = setTimeout(() => res.destroy(), limits.sendMs)
    sent.then(() => clearTimeout(slow))
    res.status(200)
    return req.method === 'HEAD' ? res.end() : res.end(bytes)
  }
}
