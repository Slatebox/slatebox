// GET /stored-photo?of=<address>: a picture this app keeps, handed to its own page so that an export can read the pixels
// (imports/api/common/stored-photo.mjs says why). The same bytes the picture's public address gives anyone, so nobody
// signs in for it: a guest and a phone export too.
//   - Only a picture this app stored (keyOf + isUpload), never a path from the request, never another site.
//   - Its type is told from its first bytes, never from its name: PNG, JPEG, GIF or WebP, what an upload may be. An SVG is
//     refused (uploads turn one into a PNG): it is a document, and could run on this app's own address.
//   - It is passed on as it is read, a part at a time, and never kept here whole.
//   - One address can be a whole school: 30 people exporting a slate of 45 photos at once are 1,350 requests. They wait in
//     line for a place (PHOTO_DESK). One address never has more than its share of the places, and a free one goes to the
//     address that has the fewest, so who comes alone is next. Beyond that, so many a minute for one address and for
//     everyone (take), a large picture counting for more.
//   - Whoever stops reading, and a store that stops answering, gives the place back after some seconds.
//   - A wait that is too long is answered 503 with Retry-After, and whether the line moves (LINE_HEADER): the page asks again.
//   - Every refusal of a file is the same 404, whether it is gone, too large, of another kind or not ours. One that breaks
//     off closes the connection: the page sees it is not whole.
//   - A browser may keep a photo for an hour (its own person's browser only); this server and shared caches keep none, so
//     a photo that was removed is gone from here at once.
// Pure Node, no Meteor (stored-photo-route.js mounts it).
import { createHash } from 'node:crypto'
import { LINE_HEADER } from '../../imports/api/common/stored-photo.mjs'

const MB = 1024 * 1024
export const MAX_PHOTO = 25 * MB
// places: photos on their way at once in one server process, and for one address; how many may wait, in all and for one
// address, and how long. How long the store may send nothing, a reader may take nothing, and one photo may take in all.
// (The page waits longer for a first answer than waitMs + readMs: exportPictures.mjs PICTURE_LIMITS.oursQuietMs.)
export const PHOTO_DESK = Object.freeze({ places: 160, perAddress: 20, waiting: 4000, perAddressWaiting: 3000, waitMs: 12_000, readMs: 10_000, stallMs: 10_000, sendMs: 180_000 })
// A minute's requests, for one server process (address-limit.mjs). A class behind one school address exports a slate of 45
// photos together, then again: 2,700, and as many as three times that when the photos are large.
export const PHOTO_RATE = Object.freeze({ perAddress: 9000, everyone: 24_000, busy: 18_000 })
/** What one of them counts: this much of a picture. */
const SHARE = 4 * MB
/** Handed to the reader at once: small, so that a slow one is seen to be reading. */
const PART = 64 * 1024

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
 * So many places: enter(who, gone) → { leave() }, or { moving } when the line is full, the wait too long, or who asked has
 * gone (gone: a promise). moving: whether somebody of that address was let in within twice the time one may wait.
 */
export function createDesk({ places, perAddress, waiting, perAddressWaiting = waiting, waitMs, now = Date.now }) {
  const held = new Map()
  const lines = new Map() // an address → those of it who wait, in the order they came
  const last = new Map() // an address that waits → when somebody of it was last let in
  let all = 0
  let inLine = 0
  const admit = (who) => {
    all += 1
    held.set(who, (held.get(who) || 0) + 1)
    last.set(who, now())
    let here = true
    return () => {
      if (!here) return
      here = false
      all -= 1
      const left = held.get(who) - 1
      if (left) held.set(who, left)
      else held.delete(who)
      next()
      forget(who)
    }
  }
  const forget = (who) => { if (!held.has(who) && !lines.has(who)) last.delete(who) }
  const refused = (who) => ({ moving: now() - (last.get(who) ?? -Infinity) <= 2 * waitMs })
  const out = (who, one) => {
    const line = lines.get(who)
    if (!line?.delete(one)) return false
    clearTimeout(one.timer)
    inLine -= 1
    if (!line.size) lines.delete(who)
    return true
  }
  const next = () => {
    while (all < places && lines.size) {
      let who = null
      let fewest = perAddress
      for (const address of lines.keys()) {
        const has = held.get(address) || 0
        if (has < fewest) { fewest = has; who = address }
        if (!fewest) break
      }
      if (who === null) return
      const [one] = lines.get(who)
      out(who, one)
      one.done({ leave: admit(who) })
    }
  }
  return {
    enter(who, gone) {
      if (!lines.has(who) && all < places && (held.get(who) || 0) < perAddress) return Promise.resolve({ leave: admit(who) })
      if (inLine >= waiting || (lines.get(who)?.size || 0) >= perAddressWaiting) return Promise.resolve(refused(who))
      return new Promise((done) => {
        const one = { done }
        const give = () => { if (out(who, one)) { done(refused(who)); forget(who) } }
        one.timer = setTimeout(give, waitMs)
        if (!lines.has(who)) lines.set(who, new Set())
        lines.get(who).add(one)
        inLine += 1
        gone?.then(give)
      })
    },
  }
}

/** A promise's answer, or an error when it takes longer than ms. */
async function within(ms, promise) {
  let timer
  try {
    return await Promise.race([promise, new Promise((_, no) => { timer = setTimeout(() => no(new Error('late')), ms) })])
  } finally {
    clearTimeout(timer)
  }
}

/**
 * on: () => whether it is offered; keyOf(address) → a stored file's key or null; isUpload(key); open(key, { signal }) →
 * { size, tag, body } (body: its bytes, in parts; tag: changes when they do) or null; addressOf(req) → who asks;
 * take(who) → { ok, retryAfter } (address-limit.mjs).
 * → an Express handler (GET, and HEAD through it).
 */
export function createStoredPhoto({ on = () => true, keyOf, isUpload, open, addressOf = () => '', take = () => ({ ok: true }), limits = PHOTO_DESK }) {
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
    let closed = false
    const gone = new Promise((done) => { res.once('close', () => { closed = true; done() }) })
    const { leave, moving } = await desk.enter(who, gone)
    if (closed) return leave?.()
    if (!leave) {
      if (moving) res.setHeader(LINE_HEADER, 'moving')
      return refuse(503, 2)
    }

    const stop = new AbortController()
    gone.then(() => stop.abort())
    let parts = null
    let file = null
    let longest = null
    try {
      let head = Buffer.alloc(0)
      try {
        const opening = Promise.resolve().then(() => open(key, { signal: stop.signal }))
        // (one that opens after it was given up on is closed again)
        opening.then((late) => { if (stop.signal.aborted) end(late?.body) }, () => {})
        file = await within(limits.readMs, opening)
        if (!file) return refuse(404)
        parts = file.body[Symbol.asyncIterator]()
        if (!(file.size <= MAX_PHOTO)) return refuse(404)
        while (head.length < 12) {
          const { done, value } = await within(limits.readMs, parts.next())
          if (done) break
          head = head.length ? Buffer.concat([head, value]) : value
        }
      } catch {
        return closed ? undefined : refuse(502)
      }
      const type = photoType(head)
      if (!type) return refuse(404)
      for (let more = SHARE; more < file.size; more += SHARE) take(who)

      const etag = `"${createHash('sha256').update(`${key} ${file.size} ${file.tag ?? ''}`).digest('base64url').slice(0, 27)}"`
      res.setHeader('Cache-Control', 'private, max-age=3600')
      res.setHeader('ETag', etag)
      if (req.headers?.['if-none-match'] === etag) return res.status(304).end()
      res.setHeader('Content-Type', type)
      res.setHeader('Content-Length', String(file.size))
      res.status(200)
      if (req.method === 'HEAD') return res.end()

      longest = setTimeout(() => res.destroy(), limits.sendMs)
      gone.then(() => clearTimeout(longest))
      // (a part is asked of the store only when the one before it has been taken)
      const send = (bytes) => within(limits.stallMs, Promise.race([gone, new Promise((done, no) => { res.write(bytes, (error) => (error ? no(error) : done())) })]))
      let sent = 0
      for (let part = head; part;) {
        sent += part.length
        if (sent > file.size) throw new Error('larger than it said')
        for (let at = 0; at < part.length && !closed; at += PART) await send(part.subarray(at, at + PART))
        if (closed) return undefined
        const { done, value } = await within(limits.readMs, parts.next())
        part = done ? null : value
      }
      if (sent !== file.size) throw new Error('not whole')
      return res.end()
    } catch {
      // it has begun: closing the connection is the only way to say that this is not all of it
      return res.destroy()
    } finally {
      stop.abort()
      end(file?.body)
      end(parts)
      leave()
    }
  }
}

/** Closes what a photo is read from, whether it is being read or not. */
function end(body) {
  try {
    body?.destroy?.()
    Promise.resolve(body?.return?.()).catch(() => {})
  } catch { /* closed already */ }
}
