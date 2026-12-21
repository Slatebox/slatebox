// Join by phone: the phone's HTTP routes, all under /j/api, mounted on the app's express app (server/startup.js,
// beside /readyz). Plain HTTP, no DDP session per phone:
//
//   POST /j/api/join                          { code, k?, nickname? } → { roomId, seatToken, exp, nickname, room, view }
//                                             (room: phoneSettings; a room that asks people to sign in reads the
//                                             X-Slatebox-Login-Token header, and only then)
//   GET  /j/api/rooms/:id/me                  my answer to the open activity, my questions, what I upvoted, room
//   POST /j/api/rooms/:id/nickname            { nickname }: a nickname room's seat picks its own name
//   POST /j/api/rooms/:id/respond             { activityId, response }: my whole answer (the same twice is one)
//   POST /j/api/rooms/:id/ask                 { text }
//   POST /j/api/rooms/:id/questions/:qid/upvote  { up? = true }
//   POST /j/api/rooms/:id/react               { reaction }
//   GET  /j/api/rooms/:id/feed                Server-Sent Events: 'view' (the view's bytes), 'reactions', 'token'
//                                             (a renewed seat token before the old one runs out), 'gone'; a
//                                             heartbeat comment every 15 s
//   GET  /j/api/rooms/:id/view?rev=N          long-poll fallback: the same bytes for every phone, ETag, cacheable
//                                             for a second; 304 when nothing changed
//
// A seat is the 'Authorization: Seat <token>' header and nothing else: no cookies, so no CSRF surface, and no CORS
// headers (the phone page is same-origin). Referrer-Policy no-referrer. Nothing here logs a body, a token or an
// address; addresses only pick an in-memory rate-limit bucket (limits.mjs). Every route answers 404 ROOMS_OFF while
// the switch is off.
import express from 'express'
import { ROOMS_OFF, roomsHere } from '../../imports/api/common/rooms/flag.mjs'
import { ipBucket } from '../../imports/api/common/rooms/limits.mjs'
import { RoomError, ROOM_ID, phoneSettings } from './core.mjs'
import { requestAddress } from '../metering/client-address.mjs'
import { requestFault } from '../actions/errors.mjs'

export const ROOMS_HTTP_TIMING = Object.freeze({
  heartbeatMs: 15_000,
  // Renew a seat token when this little of it is left (tokens last 20 minutes).
  renewBeforeSeconds: 10 * 60,
  longPollMs: 25_000,
  longPollJitterMs: 3_000,
})
export const ROOMS_BODY_LIMIT = '4kb'
export const ROOMS_PATH = '/j/api'
// Feeds one seat may hold open on this pod at once (a second tab, a reconnect racing the old stream). One seat
// token cannot open streams without end: each holds a socket and a heartbeat that reads the database.
export const ROOMS_FEEDS_PER_SEAT = 3

/** Whether a path is one of the rooms routes (expressApp leaves their bodies to this router). */
export const isRoomsPath = (path) => typeof path === 'string' && (path === ROOMS_PATH || path.startsWith(`${ROOMS_PATH}/`))

const seatTokenOf = (req) => {
  const header = req.headers.authorization
  if (typeof header !== 'string') return null
  const match = /^Seat ([A-Za-z0-9_.-]{20,1024})$/.exec(header.trim())
  return match ? match[1] : null
}

function sendError(res, error, onError) {
  if (error instanceof RoomError || error?.name === 'RoomError') {
    if (error.status === 429 && error.details?.retryAfter) res.setHeader('Retry-After', String(error.details.retryAfter))
    res.status(error.status).json({
      error: error.code,
      message: error.message,
      ...(error.details?.roomId && { roomId: error.details.roomId }),
      ...(error.details?.classroom === true && { classroom: true }),
    })
    return
  }
  if (error?.type === 'entity.too.large') return res.status(413).json({ error: 'too_large', message: 'That is too long.' })
  if (error?.type === 'entity.parse.failed') return res.status(400).json({ error: 'invalid_request', message: 'Send JSON.' })
  const fault = requestFault(error)
  if (fault) return res.status(fault.status).json({ error: 'invalid_request', message: fault.message })
  onError(error)
  res.status(500).json({ error: 'failed', message: 'That did not work. Try again.' })
}

/**
 * store: core.mjs's createRooms. feeds: feed.mjs's createRoomFeeds. on(): the switch (roomsHere by default).
 * bucketOf(req): the typed-code limits' bucket of the phone's own address, not a proxy's
 * (never stored). userOf(req): the signed-in person's id from the X-Slatebox-Login-Token header, or null;
 * asked only when a room asks people to sign in.
 */
export function createRoomsRouter({
  store,
  feeds,
  on = roomsHere,
  timing = ROOMS_HTTP_TIMING,
  timers = globalThis,
  now = () => Date.now(),
  bucketOf = (req) => ipBucket(requestAddress(req)),
  userOf = async () => null,
  onError = () => {},
}) {
  const router = express.Router()
  const t = { ...ROOMS_HTTP_TIMING, ...timing }
  // Open feeds per seat on this pod (ROOMS_FEEDS_PER_SEAT).
  const feedsOpen = new Map()

  router.use((req, res, next) => {
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cache-Control', 'no-store')
    if (!on()) {
      res.status(404).json({ error: 'ROOMS_OFF', message: ROOMS_OFF })
      return
    }
    next()
  })
  router.use(express.json({ limit: ROOMS_BODY_LIMIT }))

  const handle = (fn) => async (req, res) => {
    try {
      await fn(req, res)
    } catch (error) {
      if (!res.headersSent) sendError(res, error, onError)
      else res.end()
    }
  }
  const body = (req) => (req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {})
  const roomParam = (req) => {
    const id = req.params.id
    if (typeof id !== 'string' || !ROOM_ID.test(id)) throw new RoomError(404, 'room_not_found', 'That room is not here.')
    return id
  }

  router.post('/join', handle(async (req, res) => {
    const { code, k, nickname } = body(req)
    if (typeof code !== 'string' || (k != null && typeof k !== 'string') || (nickname != null && typeof nickname !== 'string'))
      throw new RoomError(400, 'invalid_request', 'Type the code on the screen.')
    const ask = { code, k: k || null, nickname: nickname || '', bucket: bucketOf(req) }
    let joined
    try {
      joined = await store.join(ask)
    } catch (error) {
      // Only a room that asks people to sign in reads who is signed in; every other join stays anonymous.
      if (error?.code !== 'sign_in_required' || !req.headers['x-slatebox-login-token']) throw error
      const userId = await userOf(req)
      if (!userId) throw error
      joined = await store.join({ ...ask, userId })
    }
    feeds.poke(joined.room._id)
    const view = await feeds.current(joined.room._id)
    res.status(201).json({
      roomId: joined.room._id,
      seatToken: joined.token,
      exp: joined.exp,
      nickname: joined.seat.nickname ?? null,
      room: phoneSettings(joined.room),
      view: view ? JSON.parse(view.bytes) : null,
    })
  }))

  router.get('/rooms/:id/me', handle(async (req, res) => {
    res.json(await store.me(roomParam(req), seatTokenOf(req)))
  }))

  router.post('/rooms/:id/nickname', handle(async (req, res) => {
    const roomId = roomParam(req)
    res.json(await store.rename(roomId, seatTokenOf(req), body(req).nickname))
  }))

  router.post('/rooms/:id/respond', handle(async (req, res) => {
    const { activityId, response } = body(req)
    if (typeof activityId !== 'string') throw new RoomError(400, 'invalid_request', 'Say which question you are answering.')
    res.json(await store.respond(roomParam(req), seatTokenOf(req), { activityId, response }))
  }))

  router.post('/rooms/:id/ask', handle(async (req, res) => {
    const roomId = roomParam(req)
    const asked = await store.ask(roomId, seatTokenOf(req), body(req).text)
    feeds.poke(roomId)
    res.status(201).json(asked)
  }))

  router.post('/rooms/:id/questions/:qid/upvote', handle(async (req, res) => {
    const roomId = roomParam(req)
    const up = body(req).up !== false
    const done = await store.upvote(roomId, seatTokenOf(req), req.params.qid, up)
    if (done.changed) feeds.poke(roomId)
    res.json(done)
  }))

  router.post('/rooms/:id/react', handle(async (req, res) => {
    const roomId = roomParam(req)
    const reaction = body(req).reaction
    await store.react(roomId, seatTokenOf(req), reaction)
    feeds.react(roomId, reaction)
    res.status(202).json({ ok: true })
  }))

  // Server-Sent Events. A phone opens it with fetch (the token goes in a header, which EventSource cannot send).
  router.get('/rooms/:id/feed', handle(async (req, res) => {
    const roomId = roomParam(req)
    let token = seatTokenOf(req)
    const { claims } = await store.seatFor(roomId, token)
    let exp = claims.exp
    const seatKey = `${roomId}:${claims.seat}`
    if ((feedsOpen.get(seatKey) || 0) >= ROOMS_FEEDS_PER_SEAT) {
      res.setHeader('Retry-After', '5')
      throw new RoomError(429, 'too_many_feeds', 'This phone has the room open too many times. Close the other tabs.')
    }
    feedsOpen.set(seatKey, (feedsOpen.get(seatKey) || 0) + 1)
    res.status(200)
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store, no-transform')
    res.setHeader('X-Accel-Buffering', 'no')
    res.flushHeaders?.()
    let closed = false
    let unsubscribe = null
    let beat = null
    const write = (chunk) => {
      if (!closed) res.write(chunk)
    }
    const send = (event, data) => write(`event: ${event}\ndata: ${typeof data === 'string' ? data : JSON.stringify(data)}\n\n`)
    const close = () => {
      if (closed) return
      closed = true
      const left = (feedsOpen.get(seatKey) || 1) - 1
      if (left > 0) feedsOpen.set(seatKey, left)
      else feedsOpen.delete(seatKey)
      if (beat) timers.clearInterval(beat)
      unsubscribe?.()
      res.end()
    }
    req.on('close', close)
    write('retry: 3000\n\n')
    unsubscribe = await feeds.subscribe(roomId, {
      send(event, data) {
        send(event, data)
        if (event === 'view' && /"status":"ended"/.test(data)) {
          send('gone', { reason: 'room_ended' })
          close()
        }
      },
    })
    if (!unsubscribe) return close()
    if (closed) return unsubscribe()
    // The heartbeat: a comment through every proxy, the seat checked again (removed, room ended), and the token
    // renewed before it runs out.
    beat = timers.setInterval(async () => { // per-pod: this connection's heartbeat
      try {
        write(`: hb ${now()}\n\n`)
        await store.seatFor(roomId, token)
        if (exp - Math.floor(now() / 1000) <= t.renewBeforeSeconds) {
          const renewed = await store.renew(roomId, token)
          token = renewed.token
          exp = renewed.exp
          send('token', { seatToken: renewed.token, exp: renewed.exp })
        }
      } catch (error) {
        send('gone', { reason: error?.code || 'failed' })
        close()
      }
    }, t.heartbeatMs)
  }))

  // Long-poll: the view, the same bytes for every phone; with ?rev=N it waits for a newer rev, then 304.
  router.get('/rooms/:id/view', handle(async (req, res) => {
    const roomId = roomParam(req)
    let view = await feeds.current(roomId)
    if (!view) throw new RoomError(404, 'room_not_found', 'That room is not here.')
    const rev = req.query.rev !== undefined ? Number(req.query.rev) : null
    const tag = req.headers['if-none-match']
    if (rev !== null && Number.isInteger(rev) && rev === view.rev && view.status !== 'ended') {
      const wait = t.longPollMs + Math.floor(Math.random() * t.longPollJitterMs)
      view = (await feeds.waitFor(roomId, rev, wait)) || view
    }
    res.setHeader('Cache-Control', 'public, max-age=1')
    res.setHeader('ETag', view.etag)
    if ((rev !== null && rev === view.rev) || (typeof tag === 'string' && tag === view.etag)) {
      res.status(304).end()
      return
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.status(200).send(view.bytes)
  }))

  router.use((req, res) => res.status(404).json({ error: 'not_found', message: 'There is nothing here.' }))
  // Errors from the body parser (too large, not JSON) reach here.
  // eslint-disable-next-line no-unused-vars
  router.use((error, req, res, _next) => sendError(res, error, onError))
  return router
}
