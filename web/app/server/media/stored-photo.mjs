// GET /stored-photo?of=<address>: a picture this app keeps, handed to its own page so that an export can read the pixels
// (imports/api/common/stored-photo.mjs says why). The same bytes the picture's public address gives anyone, so nobody
// signs in for it: a guest and a phone export too.
//   - Only a picture this app stored (keyOf + isUpload), never a path from the request, never another site.
//   - Its type is told from its bytes, never from its name: PNG, JPEG, GIF or WebP, what an upload may be. An SVG is
//     refused (uploads turn one into a PNG): it is a document, and could run on this app's own address.
//   - One address can be a whole school: 30 people exporting a slate of 45 photos at once are 1,350 requests. They wait
//     in line; what is limited is the memory the photos take here together (PHOTO_DESK.room), and one address never has
//     all of it. Beyond that, so many a minute for one address and for everyone (take), a large picture counting for more.
//     A line that is too long, or slow, answers 503 with Retry-After, and the page asks again.
//   - Nobody holds a picture in memory by reading it slowly, and a store that never answers does not keep its place.
//   - Every refusal of a file is the same 404, whether it is gone, too large, of another kind or not ours.
//   - A browser may keep a photo for an hour (its own person's browser only); this server and shared caches keep none, so
//     a photo that was removed is gone from here at once.
// Pure Node, no Meteor (stored-photo-route.js mounts it).
import { createHash } from 'node:crypto'

const MB = 1024 * 1024
export const MAX_PHOTO = 25 * MB
// room: bytes of photos in memory at once in one server process, and for one address (a photo takes MAX_PHOTO until its
// size is known); how many may wait, in all and for one address, and how long; how long a read and a send may take
export const PHOTO_DESK = Object.freeze({ room: 240 * MB, perAddress: 180 * MB, waiting: 4000, perAddressWaiting: 3000, waitMs: 25_000, readMs: 20_000, sendMs: 60_000 })
// A minute's requests, for one server process (address-limit.mjs). A class behind one school address exports a slate of 45
// photos together, then again: 2,700, and as many as three times that when the photos are large.
export const PHOTO_RATE = Object.freeze({ perAddress: 9000, everyone: 24_000, busy: 18_000 })
/** What one of them counts: this much of a picture. */
const SHARE = 4 * MB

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

/**
 * Room for so many bytes: enter(who, size, gone) → { fits(bytes), leave() }, or null when the line is full, the wait too
 * long, or who asked has gone (gone: a promise). fits: it needs only this much, so others may come in.
 */
export function createDesk({ room, perAddress, waiting, perAddressWaiting = waiting, waitMs }) {
  const held = new Map()
  const inLine = new Map()
  const line = new Set()
  let all = 0
  const count = (map, who, by) => { const n = (map.get(who) || 0) + by; if (n > 0) map.set(who, n); else map.delete(who) }
  const open = (who, size) => all + size <= room && (held.get(who) || 0) + size <= perAddress
  const out = (one) => { if (line.delete(one)) { clearTimeout(one.timer); count(inLine, one.who, -1) } }
  const next = () => {
    const full = new Set()
    for (const one of line) {
      if (all >= room) return
      // first come, first served within an address
      if (full.has(one.who)) continue
      if (!open(one.who, one.size)) { full.add(one.who); continue }
      out(one)
      one.done(admit(one.who, one.size))
    }
  }
  const admit = (who, size) => {
    let mine = size
    all += size
    count(held, who, size)
    const fits = (bytes) => {
      if (bytes >= mine) return
      all -= mine - bytes
      count(held, who, bytes - mine)
      mine = bytes
      next()
    }
    return { fits, leave: () => fits(0) }
  }
  return {
    enter(who, size, gone) {
      if (!inLine.get(who) && open(who, size)) return Promise.resolve(admit(who, size))
      if (line.size >= waiting || (inLine.get(who) || 0) >= perAddressWaiting) return Promise.resolve(null)
      return new Promise((done) => {
        const one = { who, size, done }
        const give = () => { out(one); done(null) }
        one.timer = setTimeout(give, waitMs)
        line.add(one)
        count(inLine, who, 1)
        gone?.then(give)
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
    const sent = new Promise((done) => { res.once('close', done) })
    const place = await desk.enter(who, MAX_PHOTO, sent)
    if (res.destroyed) return place?.leave()
    if (!place) return refuse(503, 2)

    // The place is given up once the read is over and the answer is sent, or given up on: the bytes are in memory until
    // then. A read that never ends has no bytes to speak of.
    const reading = Promise.resolve().then(() => read(key, MAX_PHOTO))
    const never = setTimeout(place.leave, limits.readMs * 2)
    reading.catch(() => {}).then(() => clearTimeout(never))
    Promise.allSettled([reading, sent]).then(place.leave)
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
    if (bytes.length > MAX_PHOTO) return refuse(404)
    place.fits(bytes.length)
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
