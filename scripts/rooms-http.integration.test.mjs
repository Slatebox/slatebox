// Join by phone over HTTP against a real MongoDB (JP2): the phones' routes (web/app/server/rooms/http.mjs) and the
// host actions on /api/v1, served the way scripts/rooms-local-server.mjs serves them (one express app per pod, two
// pods on one database where it matters). The store's rules on in-memory collections: scripts/rooms-server.test.mjs.
//
// Runs against SLATEBOX_TEST_MONGO_PORT when it is set; otherwise it starts a throwaway mongod (SLATEBOX_TEST_MONGOD,
// or the one in the Meteor dev bundle). Skips when neither is available (scripts/rooms-mongo.mjs).
// SBLOAD=<path to ~/Projects/sbload> also runs the load harness's sse-seats mode against it with 200 seats.
import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { mongoUnavailable, openDatabase, roomCollectionsOf } from './rooms-mongo.mjs'
import { LOCAL_SHARE_ID, LOCAL_TOKEN, startPod } from './rooms-local-server.mjs'
import { createRooms, responseId } from '../web/app/server/rooms/core.mjs'
import { createRoomFeeds, pollWatch } from '../web/app/server/rooms/feed.mjs'
import { createRoomsRouter, ROOMS_FEEDS_PER_SEAT, ROOMS_PATH } from '../web/app/server/rooms/http.mjs'
import { ROOM_LIMITS } from '../web/app/imports/api/common/rooms/limits.mjs'
import { DEFAULT_MAX_SEATS } from '../web/app/imports/api/common/rooms/lifetime.mjs'

const skip = mongoUnavailable()
// renewBeforeSeconds: a whole token's life (20 minutes), so the first heartbeat renews it.
const fast = { heartbeatMs: 60, renewBeforeSeconds: 20 * 60, longPollMs: 150, longPollJitterMs: 1 }
const feedTiming = { batchMs: 20, tallyMs: 20, idleStopMs: 60_000 }

async function world(t, { pods = 1, timing = fast } = {}) {
  const { db, close } = await openDatabase()
  const started = []
  for (let i = 0; i < pods; i += 1) started.push(await startPod(db, { timing, feedTiming }))
  t.after(async () => {
    for (const pod of started) await pod.close()
    await close()
  })
  const call = (base) => async (path, { method = 'GET', body, seat, bearer, headers = {} } = {}) => {
    const response = await fetch(base + path, {
      method,
      headers: {
        ...(body !== undefined && { 'content-type': 'application/json' }),
        ...(seat && { authorization: `Seat ${seat}` }),
        ...(bearer && { authorization: `Bearer ${bearer}` }),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await response.text()
    let json = null
    try {
      json = text ? JSON.parse(text) : null
    } catch {}
    return { status: response.status, headers: response.headers, body: json, text }
  }
  const api = call(started[0].base)
  const host = (path, body, method = body === undefined ? 'GET' : 'POST') => api(`/api/v1${path}`, { method, body, bearer: LOCAL_TOKEN })
  const opened = await host('/rooms', { shareId: LOCAL_SHARE_ID })
  return { db, pods: started, call, api, host, opened }
}

const joinBody = (opened, extra = {}) => ({ code: opened.body.code, k: opened.body.link.split('#k=')[1], ...extra })

async function openRoom(w, settings) {
  const res = await w.host('/rooms', { shareId: LOCAL_SHARE_ID, settings })
  assert.equal(res.status, 201, JSON.stringify(res.body))
  return res
}

test('join by code and by #k; #k skips the typed limits; wrong codes answer 429', { skip }, async (t) => {
  const w = await world(t)
  assert.equal(w.opened.status, 201, JSON.stringify(w.opened.body))
  const roomId = w.opened.body.room.roomId
  const byCode = await w.api('/j/api/join', { method: 'POST', body: { code: w.opened.body.code.toLowerCase().replace('-', ' ') } })
  assert.equal(byCode.status, 201, JSON.stringify(byCode.body))
  assert.equal(byCode.body.roomId, roomId)
  assert.match(byCode.body.seatToken, /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/)
  assert.equal(byCode.body.view.status, 'open')
  assert.equal(byCode.headers.get('referrer-policy'), 'no-referrer')
  assert.equal(byCode.headers.get('access-control-allow-origin'), null)
  assert.equal(byCode.headers.get('set-cookie'), null)
  // The typed limit per address bucket is ROOM_LIMITS.typedJoin (300 a minute, sized for a lecture hall on one network;
  // coordinator 2026-12-03, was 10): the first join above and limit - 1 more get in, the next is 429.
  assert.equal(ROOM_LIMITS.typedJoin.limit, 300)
  for (let i = 0; i < ROOM_LIMITS.typedJoin.limit - 1; i += 1) assert.equal((await w.api('/j/api/join', { method: 'POST', body: { code: w.opened.body.code } })).status, 201)
  const limited = await w.api('/j/api/join', { method: 'POST', body: { code: w.opened.body.code } })
  assert.equal(limited.status, 429)
  assert.ok(Number(limited.headers.get('retry-after')) > 0)
  assert.equal((await w.api('/j/api/join', { method: 'POST', body: joinBody(w.opened) })).status, 201, 'the QR link still gets in')
  // Wrong codes, from a fresh pod (its own limits): ROOM_LIMITS.wrongCode (30 a minute, was 5) 404s, then 429.
  const other = await startPod(w.db, { timing: fast, feedTiming })
  t.after(() => other.close())
  const api2 = w.call(other.base)
  assert.equal(ROOM_LIMITS.wrongCode.limit, 30)
  for (let i = 0; i < ROOM_LIMITS.wrongCode.limit; i += 1) assert.equal((await api2('/j/api/join', { method: 'POST', body: { code: 'ZZZ-ZZZ' } })).status, 404)
  assert.equal((await api2('/j/api/join', { method: 'POST', body: { code: 'ZZZ-ZZZ' } })).status, 429)
  assert.equal((await api2('/j/api/join', { method: 'POST', body: joinBody(w.opened) })).status, 201, '#k is not limited')
})

test('lock, rotate, remove and end take effect at the next request', { skip }, async (t) => {
  const w = await world(t)
  const roomId = w.opened.body.room.roomId
  const a = (await w.api('/j/api/join', { method: 'POST', body: joinBody(w.opened) })).body
  const b = (await w.api('/j/api/join', { method: 'POST', body: joinBody(w.opened) })).body
  assert.equal((await w.host(`/rooms/${roomId}/activity`, { kind: 'poll', activityId: 'q1', publicPart: { question: 'Pick', options: ['A', 'B'] } })).status, 201)
  assert.equal((await w.host(`/rooms/${roomId}/lock`, {})).body.status, 'locked')
  assert.equal((await w.api('/j/api/join', { method: 'POST', body: joinBody(w.opened) })).status, 423)
  assert.equal((await w.api(`/j/api/rooms/${roomId}/respond`, { method: 'POST', seat: a.seatToken, body: { activityId: 'q1', response: { choices: [0] } } })).status, 200)
  await w.host(`/rooms/${roomId}/unlock`, {})
  const rotated = await w.host(`/rooms/${roomId}/code`, {})
  assert.equal(rotated.status, 201)
  assert.equal((await w.api('/j/api/join', { method: 'POST', body: joinBody(w.opened) })).status, 404, 'the old code and link fail')
  assert.equal((await w.api('/j/api/join', { method: 'POST', body: joinBody(rotated) })).status, 201)
  assert.equal((await w.api(`/j/api/rooms/${roomId}/me`, { seat: a.seatToken })).status, 200, 'joined seats keep working')
  const seatId = (await roomCollectionsOf(w.db).seats.findOne({ roomId, _id: { $ne: null } }, { sort: { joinedAt: 1 } }))._id
  assert.equal((await w.host(`/rooms/${roomId}/seats/${seatId}/remove`, {})).body.removed, true)
  const removed = await w.api(`/j/api/rooms/${roomId}/respond`, { method: 'POST', seat: a.seatToken, body: { activityId: 'q1', response: { choices: [1] } } })
  assert.deepEqual([removed.status, removed.body.error], [403, 'seat_removed'])
  assert.equal((await w.host(`/rooms/${roomId}/end`, {})).body.status, 'ended')
  const ended = await w.api(`/j/api/rooms/${roomId}/respond`, { method: 'POST', seat: b.seatToken, body: { activityId: 'q1', response: { choices: [1] } } })
  assert.deepEqual([ended.status, ended.body.error], [410, 'room_ended'])
  assert.equal((await w.api(`/j/api/rooms/${roomId}/me`)).status, 401, 'no token, no seat')
})

test('answers: -1/+1 on change, double POSTs idempotent, the recount on close equals the tally', { skip }, async (t) => {
  const w = await world(t)
  const roomId = w.opened.body.room.roomId
  const seats = []
  for (let i = 0; i < 8; i += 1) seats.push((await w.api('/j/api/join', { method: 'POST', body: joinBody(w.opened) })).body)
  await w.host(`/rooms/${roomId}/activity`, { kind: 'poll', activityId: 'q1', publicPart: { question: 'Pick', options: ['A', 'B', 'C'] } })
  const respond = (seat, choice) => w.api(`/j/api/rooms/${roomId}/respond`, { method: 'POST', seat: seat.seatToken, body: { activityId: 'q1', response: { choices: [choice] } } })
  const tally = async () => (await roomCollectionsOf(w.db).tallies.findOne({ _id: `${roomId}:q1` })).counts
  await respond(seats[0], 0)
  await respond(seats[0], 2)
  assert.deepEqual(await tally(), { responders: 1, c0: 0, c1: 0, c2: 1 })
  // The same answer posted three times at once.
  const burst = await Promise.all([1, 2, 3].map(() => respond(seats[1], 1)))
  assert.ok(burst.every((r) => r.status === 200))
  assert.equal(burst.filter((r) => r.body.changed).length, 1)
  await Promise.all(seats.slice(2).map((seat, i) => respond(seat, i % 3)))
  const live = await tally()
  assert.equal(live.responders, 8)
  const closed = await w.host(`/rooms/${roomId}/activity/close`, {})
  assert.equal(closed.status, 201)
  assert.deepEqual(await tally(), live, 'the recount equals the live tally')
  assert.deepEqual(closed.body.results.rows.map((r) => r.count), [live.c0, live.c1, live.c2])
  assert.equal((await w.host(`/rooms/${roomId}/results`)).body.results.responders, 8)
  assert.equal(await roomCollectionsOf(w.db).responses.countDocuments({ roomId }), 8)
})

test('an anonymous reveal nulls seatId; a seat cannot read another seat\'s /me', { skip }, async (t) => {
  const w = await world(t)
  const roomId = w.opened.body.room.roomId
  const pod = w.pods[0]
  const a = (await w.api('/j/api/join', { method: 'POST', body: joinBody(w.opened) })).body
  const b = (await w.api('/j/api/join', { method: 'POST', body: joinBody(w.opened) })).body
  await w.host(`/rooms/${roomId}/activity`, { kind: 'rating', activityId: 'r1', publicPart: { question: 'How was it?' } })
  await w.api(`/j/api/rooms/${roomId}/respond`, { method: 'POST', seat: a.seatToken, body: { activityId: 'r1', response: { value: 4 } } })
  const meB = await w.api(`/j/api/rooms/${roomId}/me`, { seat: b.seatToken })
  assert.equal(meB.body.answer, null)
  assert.deepEqual((await w.api(`/j/api/rooms/${roomId}/me`, { seat: a.seatToken })).body.answer, { activityId: 'r1', response: { value: 4 } })
  // b's token on another room id: refused.
  const other = await openRoom(w, undefined).catch(() => null)
  assert.equal(other, null, 'one live room per slate')
  assert.equal((await w.api(`/j/api/rooms/xxxxxxxxxxxxxxxxxxxxxx/me`, { seat: b.seatToken })).status, 401)
  const seatA = (await roomCollectionsOf(w.db).responses.findOne({ roomId })).seatId
  assert.ok(seatA)
  // The host's reveal (rooms.reveal draws notes in JP4; the store part is here).
  const shown = await pod.rooms.reveal(roomId, 'local-host')
  assert.equal(shown.results.average, 4)
  const stored = await roomCollectionsOf(w.db).responses.findOne({ _id: responseId(roomId, 'r1', seatA) })
  assert.equal(stored.seatId, null)
})

test('two pods on one database give the same rev and bytes; the long-poll answers 304 on an unchanged rev or ETag', { skip }, async (t) => {
  const w = await world(t, { pods: 2 })
  const roomId = w.opened.body.room.roomId
  const [api1, api2] = w.pods.map((p) => w.call(p.base))
  const a = (await api1('/j/api/join', { method: 'POST', body: joinBody(w.opened) })).body
  await w.host(`/rooms/${roomId}/activity`, { kind: 'pulse', activityId: 'p1' })
  await api2(`/j/api/rooms/${roomId}/respond`, { method: 'POST', seat: a.seatToken, body: { activityId: 'p1', response: { value: 'fast' } } })
  let one
  let two
  for (let i = 0; i < 100; i += 1) {
    ;[one, two] = await Promise.all([api1(`/j/api/rooms/${roomId}/view`), api2(`/j/api/rooms/${roomId}/view`)])
    if (one.body.activity?.responders === 1 && two.body.activity?.responders === 1) break
    await new Promise((r) => setTimeout(r, 30))
  }
  assert.equal(one.body.rev, two.body.rev)
  assert.equal(one.text, two.text)
  assert.equal(one.headers.get('etag'), two.headers.get('etag'))
  assert.equal(one.headers.get('cache-control'), 'public, max-age=1')
  assert.doesNotMatch(one.text, /seatId|nickname|codeHash|linkSecret|hostUserId/i)
  assert.ok(!one.text.includes(a.seatToken.split('.')[0]))
  const byRev = await api1(`/j/api/rooms/${roomId}/view?rev=${one.body.rev}`)
  assert.equal(byRev.status, 304)
  const byTag = await api2(`/j/api/rooms/${roomId}/view`, { headers: { 'if-none-match': one.headers.get('etag') } })
  assert.equal(byTag.status, 304)
  // A change while a long-poll waits: it answers the new view.
  const waiting = api1(`/j/api/rooms/${roomId}/view?rev=${one.body.rev}`)
  await w.host(`/rooms/${roomId}/lock`, {})
  const changed = await waiting
  assert.equal(changed.status, 200)
  assert.equal(changed.body.status, 'locked')
})

test('the SSE feed: the view at once, a heartbeat, a renewed token before exp, and gone when the seat is removed', { skip }, async (t) => {
  const w = await world(t)
  const roomId = w.opened.body.room.roomId
  const a = (await w.api('/j/api/join', { method: 'POST', body: joinBody(w.opened) })).body
  const controller = new AbortController()
  t.after(() => controller.abort())
  const response = await fetch(`${w.pods[0].base}/j/api/rooms/${roomId}/feed`, { headers: { authorization: `Seat ${a.seatToken}` }, signal: controller.signal })
  assert.equal(response.status, 200)
  assert.match(response.headers.get('content-type'), /text\/event-stream/)
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let text = ''
  const until = async (pattern, ms = 3000) => {
    const deadline = Date.now() + ms
    while (!pattern.test(text)) {
      if (Date.now() > deadline) throw new Error(`no ${pattern} in ${text.slice(-400)}`)
      const { value, done } = await reader.read()
      if (done) break
      text += decoder.decode(value)
    }
  }
  await until(/event: view\ndata: \{"v":1/)
  await until(/: hb \d+/)
  await until(/event: token\ndata: \{"seatToken":"[^"]+","exp":\d+\}/)
  const renewed = JSON.parse(/event: token\ndata: (.*)\n/.exec(text)[1])
  assert.notEqual(renewed.seatToken, a.seatToken)
  assert.equal((await w.api(`/j/api/rooms/${roomId}/me`, { seat: renewed.seatToken })).status, 200)
  // A view change reaches the stream.
  await w.host(`/rooms/${roomId}/activity`, { kind: 'pulse', activityId: 'p1' })
  await until(/"kind":"pulse"/)
  const seatId = (await roomCollectionsOf(w.db).seats.findOne({ roomId }))._id
  await w.host(`/rooms/${roomId}/seats/${seatId}/remove`, {})
  await until(/event: gone\ndata: \{"reason":"seat_removed"\}/)
})

test('one seat holds at most ROOMS_FEEDS_PER_SEAT feeds open on a pod; closing one frees its place', { skip }, async (t) => {
  const w = await world(t)
  const roomId = w.opened.body.room.roomId
  const a = (await w.api('/j/api/join', { method: 'POST', body: joinBody(w.opened) })).body
  const b = (await w.api('/j/api/join', { method: 'POST', body: joinBody(w.opened) })).body
  const open = (seat) => {
    const controller = new AbortController()
    t.after(() => controller.abort())
    return fetch(`${w.pods[0].base}/j/api/rooms/${roomId}/feed`, { headers: { authorization: `Seat ${seat}` }, signal: controller.signal }).then((response) => ({ response, controller }))
  }
  const held = []
  for (let i = 0; i < ROOMS_FEEDS_PER_SEAT; i += 1) {
    const feed = await open(a.seatToken)
    assert.equal(feed.response.status, 200)
    held.push(feed)
  }
  const over = await open(a.seatToken)
  assert.equal(over.response.status, 429)
  assert.equal((await over.response.json()).error, 'too_many_feeds')
  // Another seat in the same room is not affected.
  assert.equal((await open(b.seatToken)).response.status, 200)
  held[0].controller.abort()
  const deadline = Date.now() + 3000
  let again = null
  while (Date.now() < deadline) {
    again = await open(a.seatToken)
    if (again.response.status === 200) break
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  assert.equal(again.response.status, 200)
})

test('switched off, every /j/api route answers 404 ROOMS_OFF', { skip }, async (t) => {
  const { db, close } = await openDatabase()
  t.after(close)
  const rooms = createRooms({ collections: roomCollectionsOf(db), serverKey: 'k' })
  const feeds = createRoomFeeds({ store: rooms, watch: pollWatch(async () => 0) })
  t.after(() => feeds.stop())
  const app = express()
  app.use(ROOMS_PATH, createRoomsRouter({ store: rooms, feeds, on: () => false }))
  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const base = `http://127.0.0.1:${server.address().port}`
  for (const [method, path] of [
    ['POST', '/j/api/join'], ['GET', '/j/api/rooms/abcdefgh12/me'], ['POST', '/j/api/rooms/abcdefgh12/respond'], ['POST', '/j/api/rooms/abcdefgh12/ask'],
    ['POST', '/j/api/rooms/abcdefgh12/questions/qqqqqqqq12/upvote'], ['POST', '/j/api/rooms/abcdefgh12/react'], ['GET', '/j/api/rooms/abcdefgh12/feed'],
    ['GET', '/j/api/rooms/abcdefgh12/view'], ['GET', '/j/api/anything'],
  ]) {
    const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json' }, body: method === 'POST' ? '{}' : undefined })
    assert.equal(res.status, 404, path)
    assert.deepEqual(await res.json(), { error: 'ROOMS_OFF', message: 'Join by phone is not turned on on this server.' })
  }
})

test('TTL indexes and fields on the real server; the code index is unique over live rooms; classroom mode deletes at the end', { skip }, async (t) => {
  const w = await world(t)
  const c = roomCollectionsOf(w.db)
  for (const collection of Object.values(c)) {
    const ttl = (await collection.listIndexes().toArray()).find((index) => index.key.expiresAt === 1)
    assert.equal(ttl?.expireAfterSeconds, 0, collection.collectionName)
  }
  const code = (await c.rooms.listIndexes().toArray()).find((index) => index.name === 'live_code')
  assert.deepEqual([code.unique, code.partialFilterExpression], [true, { live: true }])
  const roomId = w.opened.body.room.roomId
  const a = (await w.api('/j/api/join', { method: 'POST', body: joinBody(w.opened) })).body
  await w.api(`/j/api/rooms/${roomId}/ask`, { method: 'POST', seat: a.seatToken, body: { text: 'Where are the slides?' } })
  for (const collection of [c.rooms, c.seats, c.questions]) assert.ok((await collection.findOne({ ...(collection === c.rooms ? { _id: roomId } : { roomId }) })).expiresAt instanceof Date)
  await w.host(`/rooms/${roomId}/end`, {})
  const kid = await openRoom(w, { classroom: true })
  const kidRoom = kid.body.room.roomId
  const seat = (await w.api('/j/api/join', { method: 'POST', body: joinBody(kid, { nickname: 'Real Name' }) })).body
  assert.notEqual(seat.nickname, 'Real Name')
  await w.host(`/rooms/${kidRoom}/activity`, { kind: 'pulse', activityId: 'p1' })
  await w.api(`/j/api/rooms/${kidRoom}/respond`, { method: 'POST', seat: seat.seatToken, body: { activityId: 'p1', response: { value: 'slow' } } })
  await w.host(`/rooms/${kidRoom}/end`, {})
  for (const collection of [c.seats, c.responses, c.tallies, c.questions]) assert.equal(await collection.countDocuments({ roomId: kidRoom }), 0, collection.collectionName)
})

test('host actions refuse anyone but an editor of the slate', { skip }, async (t) => {
  const w = await world(t)
  const refused = await w.api('/api/v1/rooms', { method: 'POST', body: { shareId: 'someone-elses' }, bearer: LOCAL_TOKEN })
  assert.equal(refused.status, 404)
  const noToken = await w.api('/api/v1/rooms', { method: 'POST', body: { shareId: LOCAL_SHARE_ID } })
  assert.equal(noToken.status, 401)
  assert.equal(w.opened.body.room.status, 'open')
})

// "Up to 500 phones a room": the cap is behaviour, not a constant. A lowered cap (the room's own maxSeats) over two
// pods with joins racing past it, then the default room seating 500 phones and refusing the 501st.
const joinAll = async (w, opened, count, { pods = [w.api], batch = 50 } = {}) => {
  const out = []
  for (let i = 0; i < count; i += batch) {
    const n = Math.min(batch, count - i)
    out.push(...(await Promise.all(Array.from({ length: n }, (_, j) => pods[(i + j) % pods.length]('/j/api/join', { method: 'POST', body: joinBody(opened) })))))
  }
  return out
}

test('a lowered cap holds over HTTP with joins racing past it on two pods: exactly maxSeats seated, the rest 409 room_full', { skip }, async (t) => {
  const w = await world(t, { pods: 2 })
  await w.host(`/rooms/${w.opened.body.room.roomId}/end`, {})
  const room = await openRoom(w, { maxSeats: 5 })
  assert.equal(room.body.room.settings.maxSeats, 5)
  const tries = await joinAll(w, room, 12, { pods: w.pods.map((pod) => w.call(pod.base)), batch: 12 })
  assert.equal(tries.filter((r) => r.status === 201).length, 5, JSON.stringify(tries.map((r) => r.status)))
  const refused = tries.filter((r) => r.status !== 201)
  assert.equal(refused.length, 7)
  for (const r of refused) assert.deepEqual([r.status, r.body.error], [409, 'room_full'])
  const { rooms, seats } = roomCollectionsOf(w.db)
  const roomId = room.body.room.roomId
  assert.equal((await rooms.findOne({ _id: roomId })).seatCount, 5)
  assert.equal(await seats.countDocuments({ roomId }), 5, 'no seat row past the cap')
})

test('the default room seats 500 phones; the 501st is refused (409 room_full)', { skip, timeout: 180_000 }, async (t) => {
  const w = await world(t)
  assert.equal(w.opened.body.room.settings.maxSeats, DEFAULT_MAX_SEATS)
  assert.equal(DEFAULT_MAX_SEATS, 500, 'the number the site promises')
  const seated = await joinAll(w, w.opened, 500)
  const statuses = new Set(seated.map((r) => r.status))
  assert.deepEqual([...statuses], [201], JSON.stringify(seated.find((r) => r.status !== 201)?.body))
  assert.equal(new Set(seated.map((r) => r.body.seatToken)).size, 500, 'each phone has its own seat')
  const extra = await w.api('/j/api/join', { method: 'POST', body: joinBody(w.opened) })
  assert.deepEqual([extra.status, extra.body.error], [409, 'room_full'])
  const roomId = w.opened.body.room.roomId
  assert.equal((await roomCollectionsOf(w.db).rooms.findOne({ _id: roomId })).seatCount, 500)
  // A seated phone still works at a full room.
  assert.equal((await w.api(`/j/api/rooms/${roomId}/me`, { seat: seated[499].body.seatToken })).status, 200)
})

const SBLOAD = process.env.SBLOAD
test('the load harness: sbload sse-seats with 200 seats loses no answers', { skip: skip || (!SBLOAD || !existsSync(join(SBLOAD, 'sse-seats.cjs')) ? 'SBLOAD not set' : false), timeout: 180_000 }, async (t) => {
  const { db, close } = await openDatabase()
  const pod = await startPod(db)
  t.after(async () => {
    await pod.close()
    await close()
  })
  const out = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [join(SBLOAD, 'sse-seats.cjs'), '--base', pod.base, '--token', LOCAL_TOKEN, '--share', LOCAL_SHARE_ID, '--seats', '200', '--json'], { stdio: ['ignore', 'pipe', 'inherit'] })
    let text = ''
    child.stdout.on('data', (chunk) => { text += chunk })
    child.on('error', reject)
    child.on('close', (code) => (code === 0 ? resolve(text) : reject(new Error(`sse-seats exited ${code}: ${text}`))))
  })
  const report = JSON.parse(out.trim().split('\n').at(-1))
  assert.equal(report.seats, 200)
  assert.equal(report.lost, 0, JSON.stringify(report))
  assert.equal(report.recount.responders, 200)
})

// The 1,000-phone load test (scripts/load/join-by-phone.mjs) kept in step with the routes: 60 phones over two pods
// join (five by typed code), follow, answer a poll, a rating and a pace check, react, ask and upvote; nothing is lost.
test('the load test: join-by-phone with 60 phones on two pods passes its own gate', { skip, timeout: 180_000 }, async (t) => {
  const { db, close } = await openDatabase()
  const pods = [await startPod(db), await startPod(db)]
  t.after(async () => {
    for (const pod of pods) await pod.close()
    await close()
  })
  const script = new URL('./load/join-by-phone.mjs', import.meta.url).pathname
  const args = ['--base', pods[0].base, '--bases', pods.map((p) => p.base).join(','), '--token', LOCAL_TOKEN, '--share', LOCAL_SHARE_ID, '--seats', '60', '--burst-seconds', '2', '--askers', '6', '--show', '3', '--max-minutes', '2', '--json']
  const out = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script, ...args], { stdio: ['ignore', 'pipe', 'pipe'] })
    let text = ''
    let err = ''
    child.stdout.on('data', (chunk) => { text += chunk })
    child.stderr.on('data', (chunk) => { err += chunk })
    child.on('error', reject)
    child.on('close', (code) => (code === 0 ? resolve(text) : reject(new Error(`join-by-phone exited ${code}: ${err}\n${text}`))))
  })
  const report = JSON.parse(out.trim().split('\n').at(-1))
  assert.equal(report.pass, true, JSON.stringify(report.gate))
  assert.equal(report.join.typed, 5)
  assert.equal(report.gate.lost, 0)
  assert.deepEqual(report.activities.map((a) => [a.kind, a.answered, a.recount.responders]), [['poll', 60, 60], ['rating', 60, 60], ['pulse', 60, 60]])
  assert.equal(report.questions.upvotes.accepted, 60)
  assert.equal(report.streamsAtEnd.toldRoomEnded, 60)
})

// The load test run with its own flags against pods; answers { code, out, err, report }.
async function runLoadTest(pods, extra = []) {
  const script = new URL('./load/join-by-phone.mjs', import.meta.url).pathname
  const args = ['--base', pods[0].base, '--bases', pods.map((p) => p.base).join(','), '--token', LOCAL_TOKEN, '--share', LOCAL_SHARE_ID, '--seats', '20', '--burst-seconds', '1', '--askers', '4', '--show', '2', '--max-minutes', '2', '--json', ...extra]
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script, ...args], { stdio: ['ignore', 'pipe', 'pipe'] })
    let out = ''
    let err = ''
    child.stdout.on('data', (chunk) => { out += chunk })
    child.stderr.on('data', (chunk) => { err += chunk })
    child.on('error', reject)
    child.on('close', (code) => {
      let report = null
      try {
        report = JSON.parse(out.trim().split('\n').at(-1))
      } catch {}
      resolve({ code, out, err, report })
    })
  })
}

// TEST's run (2026-12-03, 1867b792c) reported 100 lost answers: all 100 were questions the host's list "did not have",
// because the token had slates:write only and GET /rooms/:id/questions (slates:read) answered 403 insufficient_scope,
// which the script read as an empty list. A token the server refuses is a run that could not be checked (exit 2), named
// before any room opens, never lost answers.
test('the load test: a host token without slates:read cannot run it (exit 2 naming the scope), never lost answers', { skip, timeout: 120_000 }, async (t) => {
  const { db, close } = await openDatabase()
  const pods = [await startPod(db, { scopes: ['slates:write'] })]
  t.after(async () => {
    for (const pod of pods) await pod.close()
    await close()
  })
  const run = await runLoadTest(pods)
  assert.equal(run.code, 2, `exit ${run.code}: ${run.err}\n${run.out.slice(-2000)}`)
  assert.match(run.err, /lacks slates:read/)
  assert.match(run.err, /slates:read and slates:write/)
  assert.doesNotMatch(run.out, /"lostAsks"/)
  assert.equal(await roomCollectionsOf(db).rooms.countDocuments({}), 0, 'no room is opened for a run that cannot be checked')
})

test('the load test: a host token without slates:write cannot run it (exit 2 naming the scope)', { skip, timeout: 120_000 }, async (t) => {
  const { db, close } = await openDatabase()
  const pods = [await startPod(db, { scopes: ['slates:read'] })]
  t.after(async () => {
    for (const pod of pods) await pod.close()
    await close()
  })
  const run = await runLoadTest(pods)
  assert.equal(run.code, 2, `exit ${run.code}: ${run.err}`)
  assert.match(run.err, /lacks slates:write/)
  assert.equal(await roomCollectionsOf(db).rooms.countDocuments({}), 0)
})

// The same run left its room open on TEST: Cloud holds an API token's rooms.end for a yes (409 confirmation_required),
// and the script never sent the yes. And --end-existing read the room_open id from body.details (it is
// body.error.details), so a room left open could not be ended either.
test('the load test: ends a room left open (--end-existing) and its own room where ending waits for a yes', { skip, timeout: 180_000 }, async (t) => {
  const { db, close } = await openDatabase()
  const pods = [await startPod(db, { holdEnds: true }), await startPod(db, { holdEnds: true })]
  t.after(async () => {
    for (const pod of pods) await pod.close()
    await close()
  })
  const left = await fetch(`${pods[0].base}/api/v1/rooms`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${LOCAL_TOKEN}` },
    body: JSON.stringify({ shareId: LOCAL_SHARE_ID }),
  })
  assert.equal(left.status, 201)
  const leftId = (await left.json()).room.roomId
  const run = await runLoadTest(pods, ['--end-existing'])
  assert.equal(run.code, 0, `exit ${run.code}: ${run.err}\n${JSON.stringify(run.report?.gate)}`)
  assert.equal(run.report.pass, true)
  assert.equal(run.report.gate.lost, 0)
  assert.equal(run.report.questions.listed, 4)
  assert.ok([200, 201].includes(run.report.room.ended), `ended ${run.report.room.ended}`)
  assert.deepEqual(run.report.errors?.byCode?.['409 confirmation_required'], undefined)
  const rooms = await roomCollectionsOf(db).rooms.find({}).toArray()
  assert.equal(rooms.length, 2)
  assert.ok(rooms.every((r) => r.status === 'ended'), JSON.stringify(rooms.map((r) => [r._id, r.status])))
  assert.ok(rooms.some((r) => r._id === leftId))
})
