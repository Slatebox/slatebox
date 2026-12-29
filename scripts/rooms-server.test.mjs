// Join by phone, the room server (JP2): the store (web/app/server/rooms/core.mjs) on in-memory collections, the
// feed (feed.mjs) and the host actions (server/actions/rooms.mjs) through the action registry. The same store on a
// real MongoDB, behind its HTTP routes: scripts/rooms-http.integration.test.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRooms, responseId, tallyId } from '../web/app/server/rooms/core.mjs'
import { createRoomFeeds, pollWatch } from '../web/app/server/rooms/feed.mjs'
import { createRoomLimits } from '../web/app/imports/api/common/rooms/limits.mjs'
import { KEEP_AFTER_END_MS, KEEP_CLASS_ROOM_MS, LEASE_MS, SESSION_GRACE_MS } from '../web/app/imports/api/common/rooms/lifetime.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { principalFromUser } from '../web/app/server/actions/principal.mjs'
import { API_TOKEN_SCOPES } from '../web/app/server/api-token-core.mjs'
import { roomCollections } from './rooms-test-stores.mjs'

const KEY = 'test-server-key-rooms'
const SLATE = { _id: 'slate1', shareId: 'share1', orgId: null }
const HOST = 'host-user'

function world({ clock = { t: 1_000_000 }, ...options } = {}) {
  const collections = roomCollections()
  let n = 0
  const rooms = createRooms({
    collections,
    serverKey: KEY,
    now: () => clock.t,
    newId: () => `id${String(++n).padStart(10, '0')}`,
    origin: () => 'https://app.example',
    ...options,
  })
  return { rooms, collections, clock }
}

const codeOf = (opened) => opened.code.replace('-', '')
const kOf = (opened) => opened.link.split('#k=')[1]

async function opened(w, settings = {}, extra = {}) {
  const room = await w.rooms.open({ slate: SLATE, hostUserId: HOST, settings, ...extra })
  return room
}

const poll = { kind: 'poll', publicPart: { question: 'Which first?', options: ['Red', 'Blue', 'Green'] } }

test('open: a code shown as K7Q-4MZ and a QR link; only their hashes are kept; one live room per slate', async () => {
  const w = world()
  const room = await opened(w)
  assert.match(room.code, /^[A-HJKMNP-Z2-9]{3}-[A-HJKMNP-Z2-9]{3}$/)
  assert.match(room.link, /^https:\/\/app\.example\/j\/[A-HJKMNP-Z2-9]{6}#k=[A-Za-z0-9_-]{22}$/)
  const stored = w.collections.rooms.docs.get(room.room.roomId)
  assert.ok(stored.codeHash && stored.linkSecretHash)
  assert.doesNotMatch(JSON.stringify(stored), new RegExp(codeOf(room)))
  assert.doesNotMatch(JSON.stringify(stored), new RegExp(kOf(room)))
  assert.equal(room.room.settings.identity, 'anonymous')
  assert.equal(room.room.settings.maxSeats, 500)
  await assert.rejects(opened(w), { code: 'room_open', status: 409, details: { roomId: room.room.roomId } })
})

test('join by code and by the QR link; the link skips the typed limits; wrong codes are limited (429)', async () => {
  const w = world({ limits: createRoomLimits() })
  const room = await opened(w)
  const byCode = await w.rooms.join({ code: room.code.toLowerCase(), bucket: 'b1' })
  assert.equal(byCode.via, 'code')
  assert.equal(byCode.room._id, room.room.roomId)
  assert.ok(byCode.token)
  // 300 typed joins a minute per address bucket (one hall shares a network): the 301st is refused, a QR scan still gets in.
  for (let i = 0; i < 300; i += 1) await w.rooms.join({ code: codeOf(room), bucket: 'b2' })
  await assert.rejects(w.rooms.join({ code: codeOf(room), bucket: 'b2' }), { status: 429, code: 'rate_limited' })
  const byLink = await w.rooms.join({ code: codeOf(room), k: kOf(room), bucket: 'b2' })
  assert.equal(byLink.via, 'link')
  // A wrong #k is a typed join (still limited).
  await assert.rejects(w.rooms.join({ code: codeOf(room), k: 'A'.repeat(22), bucket: 'b2' }), { status: 429 })
  // Thirty wrong codes a minute, then the 31st and the right code from that bucket are refused.
  for (let i = 0; i < 30; i += 1) await assert.rejects(w.rooms.join({ code: 'ZZZ-ZZZ', bucket: 'b3' }), { status: 404, code: 'room_not_found' })
  await assert.rejects(w.rooms.join({ code: 'ZZZ-ZZZ', bucket: 'b3' }), { status: 429 })
  await assert.rejects(w.rooms.join({ code: codeOf(room), bucket: 'b3' }), { status: 429 })
  assert.equal(w.collections.rooms.docs.get(room.room.roomId).seatCount, 302)
})

test('lock stops new seats, seats in keep answering; unlock lets people in again; the cap is the room\'s size', async () => {
  const w = world()
  const room = await opened(w, { maxSeats: 2 })
  const a = await w.rooms.join({ code: codeOf(room), k: kOf(room) })
  await w.rooms.openActivity(room.room.roomId, HOST, { activity: { id: 'q1', ...poll } })
  await w.rooms.lock(room.room.roomId, HOST)
  await assert.rejects(w.rooms.join({ code: codeOf(room), k: kOf(room) }), { status: 423, code: 'room_locked' })
  assert.deepEqual(await w.rooms.respond(room.room.roomId, a.token, { activityId: 'q1', response: { choices: [0] } }), { changed: true, activityId: 'q1' })
  await w.rooms.unlock(room.room.roomId, HOST)
  await w.rooms.join({ code: codeOf(room), k: kOf(room) })
  await assert.rejects(w.rooms.join({ code: codeOf(room), k: kOf(room) }), { status: 409, code: 'room_full' })
})

test('rotate: the old code and link fail, seats already in keep working', async () => {
  const w = world()
  const room = await opened(w)
  const a = await w.rooms.join({ code: codeOf(room), k: kOf(room) })
  const rotated = await w.rooms.rotateCode(room.room.roomId, HOST)
  assert.notEqual(rotated.code, room.code)
  await assert.rejects(w.rooms.join({ code: codeOf(room), bucket: 'x' }), { status: 404 })
  await assert.rejects(w.rooms.join({ code: codeOf(room), k: kOf(room), bucket: 'x' }), { status: 404 })
  assert.equal((await w.rooms.join({ code: codeOf(rotated), k: kOf(rotated) })).via, 'link')
  await w.rooms.openActivity(room.room.roomId, HOST, { activity: { id: 'q1', ...poll } })
  assert.equal((await w.rooms.respond(room.room.roomId, a.token, { activityId: 'q1', response: { choices: [1] } })).changed, true)
})

test('a removed seat and an ended room refuse the next write; the token alone is not enough', async () => {
  const w = world()
  const room = await opened(w)
  const a = await w.rooms.join({ code: codeOf(room), k: kOf(room) })
  const b = await w.rooms.join({ code: codeOf(room), k: kOf(room) })
  await w.rooms.openActivity(room.room.roomId, HOST, { activity: { id: 'q1', ...poll } })
  assert.deepEqual(await w.rooms.removeSeat(room.room.roomId, HOST, a.seat._id), { removed: true })
  await assert.rejects(w.rooms.respond(room.room.roomId, a.token, { activityId: 'q1', response: { choices: [0] } }), { status: 403, code: 'seat_removed' })
  await assert.rejects(w.rooms.ask(room.room.roomId, a.token, 'Hello?'), { status: 403, code: 'seat_removed' })
  await w.rooms.end(room.room.roomId, HOST)
  await assert.rejects(w.rooms.respond(room.room.roomId, b.token, { activityId: 'q1', response: { choices: [0] } }), { status: 410, code: 'room_ended' })
  await assert.rejects(w.rooms.react(room.room.roomId, b.token, 'like'), { status: 410 })
  await assert.rejects(w.rooms.join({ code: codeOf(room), k: kOf(room) }), { status: 404 })
  // A token for another room, or a made-up one.
  await assert.rejects(w.rooms.me('otherroom0001', b.token), { status: 401 })
  await assert.rejects(w.rooms.me(room.room.roomId, 'nonsense'), { status: 401 })
})

test('answers: a change moves the tally -1/+1, the same answer twice changes nothing, the recount on close equals the tally', async () => {
  const w = world()
  const room = await opened(w)
  const roomId = room.room.roomId
  const seats = []
  for (let i = 0; i < 6; i += 1) seats.push(await w.rooms.join({ code: codeOf(room), k: kOf(room) }))
  await w.rooms.openActivity(roomId, HOST, { activity: { id: 'q1', ...poll } })
  const counts = () => w.collections.tallies.docs.get(tallyId(roomId, 'q1')).counts
  await w.rooms.respond(roomId, seats[0].token, { activityId: 'q1', response: { choices: [0] } })
  assert.deepEqual(counts(), { responders: 1, c0: 1, c1: 0, c2: 0 })
  await w.rooms.respond(roomId, seats[0].token, { activityId: 'q1', response: { choices: [2] } })
  assert.deepEqual(counts(), { responders: 1, c0: 0, c1: 0, c2: 1 })
  // Double POSTs (a retry, a double tap), at once and one after the other.
  const twice = await Promise.all([1, 2].map(() => w.rooms.respond(roomId, seats[1].token, { activityId: 'q1', response: { choices: [1] } })))
  assert.equal(twice.filter((r) => r.changed).length, 1)
  assert.equal((await w.rooms.respond(roomId, seats[1].token, { activityId: 'q1', response: { choices: [1] } })).changed, false)
  for (const [i, c] of [[2, 1], [3, 1], [4, 0], [5, 2]]) await w.rooms.respond(roomId, seats[i].token, { activityId: 'q1', response: { choices: [c] } })
  const live = { ...counts() }
  assert.deepEqual(live, { responders: 6, c0: 1, c1: 3, c2: 2 })
  assert.equal(w.collections.responses.docs.size, 6, 'one record per seat per activity')
  const closed = await w.rooms.closeActivity(roomId, HOST)
  assert.deepEqual(counts(), live, 'the recount equals the live tally')
  assert.deepEqual(closed.results.rows.map((r) => r.count), [1, 3, 2])
  await assert.rejects(w.rooms.respond(roomId, seats[0].token, { activityId: 'q1', response: { choices: [1] } }), { status: 409, code: 'activity_closed' })
  // Refusals: a wrong activity, an answer the poll does not have.
  await w.rooms.openActivity(roomId, HOST, { activity: { id: 'q2', kind: 'rating', publicPart: { question: 'How was it?' } } })
  await assert.rejects(w.rooms.respond(roomId, seats[0].token, { activityId: 'q1', response: { value: 3 } }), { code: 'activity_closed' })
  await assert.rejects(w.rooms.respond(roomId, seats[0].token, { activityId: 'q2', response: { value: 9 } }), { status: 400, code: 'invalid_answer' })
})

test('a timer closes answers; changing an answer fast is limited', async () => {
  const w = world()
  const room = await opened(w)
  const a = await w.rooms.join({ code: codeOf(room), k: kOf(room) })
  await w.rooms.openActivity(room.room.roomId, HOST, { activity: { id: 'p', kind: 'pulse', closesAt: w.clock.t + 10_000 } })
  const answers = ['slow', 'right', 'fast']
  for (let i = 0; i < 20; i += 1) await w.rooms.respond(room.room.roomId, a.token, { activityId: 'p', response: { value: answers[i % 3] } })
  await assert.rejects(w.rooms.respond(room.room.roomId, a.token, { activityId: 'p', response: { value: answers[20 % 3] } }), { status: 429 })
  w.clock.t += 10_000
  await assert.rejects(w.rooms.respond(room.room.roomId, a.token, { activityId: 'p', response: { value: 'slow' } }), { code: 'activity_closed' })
})

test('reveal: an anonymous room\'s answers lose their seat; a nickname room keeps it', async () => {
  for (const [identity, keeps] of [['anonymous', false], ['nickname', true]]) {
    const w = world()
    const room = await opened(w, { identity })
    const a = await w.rooms.join({ code: codeOf(room), k: kOf(room), nickname: 'Sam' })
    assert.equal(a.seat.nickname, identity === 'nickname' ? 'Sam' : null)
    await w.rooms.openActivity(room.room.roomId, HOST, { activity: { id: 'q1', ...poll } })
    await w.rooms.respond(room.room.roomId, a.token, { activityId: 'q1', response: { choices: [1] } })
    const shown = await w.rooms.reveal(room.room.roomId, HOST)
    assert.equal(shown.room.activity.status, 'revealed')
    assert.deepEqual(shown.results.rows.map((r) => r.count), [0, 1, 0])
    const stored = w.collections.responses.docs.get(responseId(room.room.roomId, 'q1', a.seat._id))
    assert.equal(stored.seatId, keeps ? a.seat._id : null)
    // The seat still reads its own answer (its record's id is a one-way hash of its seat).
    assert.deepEqual((await w.rooms.me(room.room.roomId, a.token)).answer, { activityId: 'q1', response: { choices: [1] } })
  }
})

test('me: a seat reads its own answer and questions, never another seat\'s', async () => {
  const w = world()
  const room = await opened(w, { moderated: false })
  const roomId = room.room.roomId
  const a = await w.rooms.join({ code: codeOf(room), k: kOf(room) })
  const b = await w.rooms.join({ code: codeOf(room), k: kOf(room) })
  await w.rooms.openActivity(roomId, HOST, { activity: { id: 'q1', ...poll } })
  await w.rooms.respond(roomId, a.token, { activityId: 'q1', response: { choices: [2] } })
  const asked = await w.rooms.ask(roomId, a.token, 'When is the break?')
  assert.equal(asked.status, 'shown')
  const meA = await w.rooms.me(roomId, a.token)
  const meB = await w.rooms.me(roomId, b.token)
  assert.deepEqual(meA.answer.response, { choices: [2] })
  assert.equal(meA.questions.length, 1)
  assert.equal(meB.answer, null)
  assert.deepEqual(meB.questions, [])
  assert.doesNotMatch(JSON.stringify(meB), /break|choices/)
})

test('questions: moderated by default, one upvote per seat, the host shows, answers and hides them', async () => {
  const w = world()
  const room = await opened(w)
  const roomId = room.room.roomId
  const a = await w.rooms.join({ code: codeOf(room), k: kOf(room) })
  const b = await w.rooms.join({ code: codeOf(room), k: kOf(room) })
  const q = await w.rooms.ask(roomId, a.token, 'Can we get the slides?')
  assert.equal(q.status, 'pending')
  await assert.rejects(w.rooms.upvote(roomId, b.token, q.id, true), { status: 409, code: 'question_closed' })
  assert.equal((await w.rooms.viewState(roomId)).questions.length, 0, 'pending questions stay out of the view')
  await w.rooms.moderateQuestion(roomId, HOST, q.id, 'shown')
  assert.deepEqual(await w.rooms.upvote(roomId, b.token, q.id, true), { changed: true })
  assert.deepEqual(await w.rooms.upvote(roomId, b.token, q.id, true), { changed: false })
  await w.rooms.upvote(roomId, a.token, q.id, true)
  assert.equal((await w.rooms.viewState(roomId)).questions[0].upvotes, 2)
  await w.rooms.upvote(roomId, a.token, q.id, false)
  assert.equal((await w.rooms.viewState(roomId)).questions[0].upvotes, 1)
  await assert.rejects(w.rooms.moderateQuestion(roomId, HOST, q.id, 'pending'), { status: 409 })
  await w.rooms.moderateQuestion(roomId, HOST, q.id, 'hidden')
  assert.equal((await w.rooms.viewState(roomId)).questions.length, 0)
  await assert.rejects(w.rooms.ask(roomId, a.token, 'you b.a.s.t.a.r.d'), { status: 400, code: 'invalid_question' })
  await w.rooms.ask(roomId, a.token, 'Two')
  await w.rooms.ask(roomId, a.token, 'Three')
  await assert.rejects(w.rooms.ask(roomId, a.token, 'Four'), { status: 429 })
})

test('TTL: every record carries expiresAt; ending moves it to a day after; classroom mode deletes at the end', async () => {
  const w = world()
  const room = await opened(w)
  const roomId = room.room.roomId
  const a = await w.rooms.join({ code: codeOf(room), k: kOf(room) })
  await w.rooms.openActivity(roomId, HOST, { activity: { id: 'q1', ...poll } })
  await w.rooms.respond(roomId, a.token, { activityId: 'q1', response: { choices: [0] } })
  await w.rooms.ask(roomId, a.token, 'Hi?')
  for (const c of Object.values(w.collections)) for (const doc of c.docs.values()) assert.ok(doc.expiresAt instanceof Date, `${c.name} carries expiresAt`)
  w.clock.t += 5000
  await w.rooms.end(roomId, HOST)
  const until = w.clock.t + KEEP_AFTER_END_MS
  for (const c of Object.values(w.collections)) for (const doc of c.docs.values()) assert.equal(doc.expiresAt.getTime(), until, c.name)
  const ended = w.collections.rooms.docs.get(roomId)
  assert.equal(ended.codeHash, undefined)
  assert.equal(ended.live, undefined)

  const k = world()
  // Typed questions are off in classroom mode until the teacher turns them on (freeText).
  const quiet = world()
  const closed = await opened(quiet, { classroom: true, identity: 'nickname' })
  const pupil = await quiet.rooms.join({ code: codeOf(closed), k: kOf(closed) })
  await assert.rejects(quiet.rooms.ask(closed.room.roomId, pupil.token, 'Why?'), { code: 'questions_off' })
  const kid = await opened(k, { classroom: true, identity: 'nickname', freeText: true })
  const seat = await k.rooms.join({ code: codeOf(kid), k: kOf(kid), nickname: 'Real Name' })
  assert.match(seat.seat.nickname, /^[A-Z][a-z]+ [A-Z][a-z]+ \d{2}$/, 'classroom mode makes nicknames up')
  assert.equal((await k.rooms.ask(kid.room.roomId, seat.token, 'Why?')).status, 'pending')
  await k.rooms.end(kid.room.roomId, HOST)
  for (const name of ['seats', 'responses', 'tallies', 'questions']) assert.equal(k.collections[name].docs.size, 0, name)
  assert.equal(k.collections.rooms.docs.get(kid.room.roomId).expiresAt.getTime(), k.clock.t + KEEP_CLASS_ROOM_MS, 'its row, without a word of theirs, an hour more: the sweep looks once more')
})

test('lifetime: a room following a live session ends 10 minutes after its lease lapses; others after 2 idle hours', async () => {
  let session = { sessionId: 's1', expiresAt: 1_000_000 + LEASE_MS }
  const w = world({ sessionOf: async () => session })
  const room = await opened(w, {}, { sessionId: 's1' })
  const lone = await w.rooms.open({ slate: { ...SLATE, _id: 'slate2', shareId: 'share2' }, hostUserId: HOST })
  w.clock.t += 60_000
  session = { sessionId: 's1', expiresAt: w.clock.t + LEASE_MS }
  assert.deepEqual(await w.rooms.sweep(), [])
  const lastLease = w.clock.t
  session = null // the presenter ended it
  w.clock.t = lastLease + LEASE_MS + SESSION_GRACE_MS - 1
  assert.deepEqual(await w.rooms.sweep(), [])
  w.clock.t += 1
  assert.deepEqual(await w.rooms.sweep(), [room.room.roomId])
  assert.equal(w.collections.rooms.docs.get(room.room.roomId).endReason, 'lease-lapsed')
  w.clock.t = 1_000_000 + 2 * 60 * 60 * 1000
  assert.deepEqual(await w.rooms.sweep(), [lone.room.roomId])
})

test('lifetime: a room ends when its host may no longer open one on the slate; a check that fails ends nothing', async () => {
  let may = async () => true
  const w = world({ mayHost: (room) => may(room) })
  const room = await opened(w)
  assert.deepEqual(await w.rooms.sweep(), [])
  may = async () => { throw new Error('database down') }
  assert.deepEqual(await w.rooms.sweep(), [])
  may = async ({ hostUserId, slateId }) => !(hostUserId === HOST && slateId === SLATE._id)
  assert.deepEqual(await w.rooms.sweep(), [room.room.roomId])
  const stored = w.collections.rooms.docs.get(room.room.roomId)
  assert.deepEqual([stored.status, stored.endReason, stored.live], ['ended', 'access', undefined])
  await assert.rejects(w.rooms.join({ code: room.code, bucket: 'b1' }))
})

test('accounts only: with the admin setting off, nobody without an account joins; a sign-in room refuses phones in wave 1', async () => {
  let guests = false
  const w = world({ guestsAllowed: () => guests })
  const room = await opened(w)
  await assert.rejects(w.rooms.join({ code: codeOf(room), k: kOf(room) }), { status: 403, code: 'accounts_only' })
  guests = true
  await w.rooms.join({ code: codeOf(room), k: kOf(room) })
  const signed = await w.rooms.open({ slate: { ...SLATE, _id: 'slate3' }, hostUserId: HOST, settings: { identity: 'signedIn' } })
  await assert.rejects(w.rooms.join({ code: codeOf(signed), k: kOf(signed) }), { status: 403, code: 'sign_in_required' })
})

test('feed: two feeds (two pods) watching one room deliver the same rev and bytes; reactions are their own event', async (t) => {
  const w = world({ clock: { t: Date.now() } })
  const room = await opened(w)
  const roomId = room.room.roomId
  const timing = { batchMs: 10, tallyMs: 10, idleStopMs: 60_000 }
  const watch = pollWatch(async (id) => (await w.collections.rooms.findOne({ _id: id }))?.rev ?? null, { intervalMs: 10 })
  const pods = [createRoomFeeds({ store: w.rooms, watch, timing }), createRoomFeeds({ store: w.rooms, watch, timing })]
  t.after(() => pods.forEach((p) => p.stop()))
  const seen = pods.map(() => [])
  for (const [i, pod] of pods.entries()) await pod.subscribe(roomId, { send: (event, data) => seen[i].push([event, data]) })
  const a = await w.rooms.join({ code: codeOf(room), k: kOf(room) })
  await w.rooms.openActivity(roomId, HOST, { activity: { id: 'q1', ...poll } })
  await w.rooms.respond(roomId, a.token, { activityId: 'q1', response: { choices: [1] } })
  const settled = async () => {
    for (let i = 0; i < 100; i += 1) {
      const [x, y] = await Promise.all(pods.map((p) => p.current(roomId)))
      if (x.rev === y.rev && JSON.parse(x.bytes).activity?.responders === 1) return [x, y]
      await new Promise((r) => setTimeout(r, 10))
    }
    throw new Error('the feeds did not settle')
  }
  const [x, y] = await settled()
  assert.equal(x.bytes, y.bytes)
  assert.equal(x.etag, y.etag)
  const view = JSON.parse(x.bytes)
  assert.equal(view.activity.results, undefined, 'no results before the reveal')
  assert.doesNotMatch(x.bytes, new RegExp(a.seat._id))
  const lastViews = seen.map((list) => list.filter(([e]) => e === 'view').at(-1)[1])
  assert.equal(lastViews[0], lastViews[1])
  pods[0].react(roomId, 'clap')
  await new Promise((r) => setTimeout(r, 2100))
  const reactions = seen[0].filter(([e]) => e === 'reactions')
  assert.equal(reactions.length, 1)
  assert.equal(reactions[0][1].counts.clap, 1)
  assert.ok(seen[0].filter(([e]) => e === 'view').every(([, bytes]) => !bytes.includes('clap')), 'reactions never enter the view')
})

test('host actions: only an editor opens a room, only its host runs it; off, rooms.* refuse and are not listed', async () => {
  const w = world()
  const slates = { share1: { slate: { ...SLATE, livePresentation: null }, canRead: true, canEdit: true } }
  const deps = {
    rooms: w.rooms,
    resolveSlateForUser: async (shareId, userId) => (userId === 'reader' ? { ...slates[shareId], canEdit: false } : slates[shareId] || null),
  }
  const on = createAppRegistry({ rooms: true, deps })
  const person = (id) => principalFromUser({ _id: id }, API_TOKEN_SCOPES)
  await assert.rejects(on.run(person('reader'), 'rooms.open', { shareId: 'share1' }), { status: 403, code: 'edit_role_required' })
  const openedRoom = (await on.run(person(HOST), 'rooms.open', { shareId: 'share1', settings: { use: 'workshop' } })).body
  assert.equal(openedRoom.room.settings.identity, 'nickname')
  assert.match(openedRoom.code, /^[A-Z2-9]{3}-[A-Z2-9]{3}$/)
  const roomId = openedRoom.room.roomId
  await assert.rejects(on.run(person('someone'), 'rooms.get', { roomId }), { status: 404 })
  await assert.rejects(on.run(person('someone'), 'rooms.end', { roomId }), { status: 404 })
  const act = (await on.run(person(HOST), 'rooms.openActivity', { roomId, kind: 'poll', publicPart: { question: 'Pick', options: ['A', 'B'] } })).body
  assert.equal(act.activity.status, 'open')
  assert.equal((await on.run(person(HOST), 'rooms.results', { roomId })).body.results.responders, 0)
  assert.equal((await on.run(person(HOST), 'rooms.lock', { roomId })).body.status, 'locked')
  assert.equal((await on.run(person(HOST), 'rooms.unlock', { roomId })).body.status, 'open')
  assert.match((await on.run(person(HOST), 'rooms.rotateCode', { roomId })).body.link, /#k=/)
  assert.equal((await on.run(person(HOST), 'rooms.closeActivity', { roomId })).body.results.responders, 0)
  assert.equal((await on.run(person(HOST), 'rooms.end', { roomId })).body.status, 'ended')
  const off = createAppRegistry({ rooms: false, deps })
  for (const id of ['rooms.open', 'rooms.get', 'rooms.end']) await assert.rejects(off.run(person(HOST), id, id === 'rooms.open' ? { shareId: 'share1' } : { roomId }), { status: 501, message: /Join by phone is not turned on/ })
  assert.equal(off.available().filter((a) => a.id.startsWith('rooms.')).length, 0)
  assert.equal(on.available().filter((a) => a.id.startsWith('rooms.')).length, 18)
  // A seat is never a principal of a host action.
  await assert.rejects(on.run({ kind: 'seat', userId: null, roomId, seatId: 'x', scopes: ['respond'] }, 'rooms.get', { roomId }), { code: 'seat_not_allowed' })
})

test('the sweep asks for the right that opening a room asks for', async () => {
  const { readFile } = await import('node:fs/promises')
  const source = await readFile(new URL('../web/app/server/rooms/meteor.js', import.meta.url), 'utf8')
  assert.match(source, /mayHost: async \(room\) => canEditSlate\(room\.hostUserId, await findSlate\(\{ slateId: room\.slateId \}\), \{ inPage: room\.inPage === true \}\)/)
})
