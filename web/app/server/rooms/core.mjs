// Join by phone: the room store. No Meteor here (server/rooms/meteor.js gives it MongoDB driver collections), the
// way server/voting/core.mjs is built, so scripts/rooms-server.test.mjs runs it on fake stores and
// scripts/rooms-http.integration.test.mjs on a real MongoDB.
//
// Collections (every record carries expiresAt, a TTL index removes it):
//   rooms          one per room. codeHash (HMAC of the typed code) and linkSecretHash (sha256 of the QR's #k) are the
//                  only traces of the way in; live: true while open or locked (a partial unique index on codeHash
//                  over live rooms). status open | locked | ended, settings, activity (one at a time), rev,
//                  seatCount, sessionId (the live presentation it follows) or null.
//   roomSeats      one per seat: never an account, only a nickname when the room asks for one.
//   roomResponses  one per seat per activity, _id = hash(roomId, activityId, seatId): no shared CAS document. A
//                  phone sends its whole answer; the old one comes back from findOneAndUpdate and the tally moves
//                  by one $inc of -1/+1.
//   roomTallies    one per activity: counts moved by $inc only, rev. Display only: closing the activity recounts
//                  from roomResponses, and the recount is the result.
//   roomQuestions  questions from the room: votes and the set of seats that voted (one vote per seat).
//
// Every phone write reads the room's status and the seat record first, so locking (no new seats), rotating the
// code (old code refused, joined seats keep going), removing a seat and ending the room take effect at the next
// request whatever the token says.
import { createHash, randomBytes } from 'node:crypto'
import { noteRefusal } from '../limit-refusals.mjs'
import { ACTIVITY_KINDS, checkActivity, publicActivity, roundId } from '../../imports/api/common/rooms/activity.mjs'
import { linkSecretHash, linkSecretMatches, newLinkSecret, newRoomCode, normalizeRoomCode, roomCodeHash, formatRoomCode } from '../../imports/api/common/rooms/code.mjs'
import { canMoveQuestion, cleanQuestion, initialQuestionStatus, questionVisible } from '../../imports/api/common/rooms/questions.mjs'
import { isReaction } from '../../imports/api/common/rooms/reactions.mjs'
import { createRoomLimits } from '../../imports/api/common/rooms/limits.mjs'
import { renewSeatToken, signSeatToken, verifySeatToken } from '../../imports/api/common/rooms/token.mjs'
import { LEASE_MS, MAX_ROOM_MS, KEEP_AFTER_END_MS, KEEP_CLASS_ROOM_MS, dataExpiresAt, generatedNickname, isGeneratedNickname, roomEnded, roomSettings, seatNickname } from '../../imports/api/common/rooms/lifetime.mjs'
import { plainWords } from '../../imports/api/common/private-ideas.mjs'

export class RoomError extends Error {
  constructor(status, code, message, details) {
    super(message)
    this.name = 'RoomError'
    this.status = status
    this.code = code
    if (details) this.details = details
  }
}

const refuse = (status, code, message, details) => {
  throw new RoomError(status, code, message, details)
}

export const ROOM_ID = /^[A-Za-z0-9_-]{8,64}$/
const SEAT_ID = /^[A-Za-z0-9_-]{8,64}$/
const QUESTION_ID = /^[A-Za-z0-9_-]{8,64}$/
// How often a room's last-activity time is written at most (it decides when an idle room ends): never on every answer.
const ACTIVE_WRITE_MS = 60 * 1000
const CODE_TRIES = 6
const QUESTIONS_IN_VIEW = 50
// A reveal's claim lapses after this, so a reveal that died mid-save does not hold the activity for good.
export const REVEAL_CLAIM_MS = 30 * 1000
// No request that read a room before it ended is still writing after this.
const LAST_WRITE_MS = 60 * 1000
export const ROOM_MODES = Object.freeze(['present', 'workshop'])

const LIVE_STATUSES = ['open', 'locked']
const SAFE_ROOM_FIELDS = Object.freeze({ codeHash: 0, linkSecretHash: 0 })

/** The response record's id: one per seat per activity. */
export const responseId = (roomId, activityId, seatId) => createHash('sha256').update(`${roomId}\n${activityId}\n${seatId}`).digest('base64url').slice(0, 32)
export const tallyId = (roomId, activityId) => `${roomId}:${activityId}`
const randomId = () => randomBytes(16).toString('base64url')

// MongoDB drivers before 6 answer findOneAndUpdate with { value }; 6 with the document (includeResultMetadata false).
const docOf = (result) => (result && typeof result === 'object' && 'value' in result && 'ok' in result ? result.value : result)
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

function joinLink(origin, code, secret) {
  const base = String(origin || '').replace(/\/+$/, '')
  return `${base}/j/${code}#k=${secret}`
}

/**
 * collections: { rooms, seats, responses, tallies, questions } (MongoDB driver collections, or fakes).
 * serverKey: the key codes are hashed and tokens signed with (a string or Buffer), or an async function giving it.
 * guestsAllowed(): whether people without an account may join (Admin setting; default on). blocklist(): extra words.
 * mayHost(room): whether the room's host may still open one on its slate (the lifetime sweep asks).
 * ofClass(slateId): whether the slate is a class's. A room on one is in classroom mode, whatever whoever opens it says; it
 * throws when that cannot be read.
 * sessionOf(slateId): the slate's live presentation as visibleLiveSession gives it, or null (for the lifetime sweep).
 * origin(): the server's address, for join links.
 */
/**
 * What a phone needs to know about a room's settings (in the join answer and /me, never in the view): how seats are
 * named, classroom mode, whether questions, typed text and reactions are on. Typed text (asking a question) is off
 * in classroom mode unless the teacher turns it on (settings.freeText).
 */
export function phoneSettings(room) {
  const settings = room?.settings || {}
  const classroom = room?.classroom === true
  return {
    identity: settings.identity || 'anonymous',
    classroom,
    qa: settings.qa !== false,
    freeText: classroom ? settings.freeText === true : settings.freeText !== false,
    reactions: settings.reactions !== false,
  }
}

export function createRooms({
  collections,
  serverKey,
  now = () => Date.now(),
  newId = randomId,
  kinds = ACTIVITY_KINDS,
  limits = createRoomLimits(),
  guestsAllowed = () => true,
  blocklist = () => [],
  sessionOf = null,
  mayHost = null,
  ofClass = null,
  origin = () => '',
}) {
  const { rooms, seats, responses, tallies, questions } = collections || {}
  if (!rooms || !seats || !responses || !tallies || !questions) throw new Error('createRooms needs rooms, seats, responses, tallies and questions')
  let keyCache = null
  async function key() {
    if (keyCache) return keyCache
    const value = typeof serverKey === 'function' ? await serverKey() : serverKey
    if (!value) throw new Error('createRooms needs the server key')
    keyCache = value
    return value
  }
  const at = () => now()
  const expiry = (ms) => new Date(ms)

  async function ensureIndexes() {
    await rooms.createIndex({ codeHash: 1 }, { unique: true, partialFilterExpression: { live: true }, name: 'live_code' })
    await rooms.createIndex({ slateId: 1, live: 1 })
    await rooms.createIndex({ live: 1 })
    for (const collection of [rooms, seats, responses, tallies, questions]) await collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
    await seats.createIndex({ roomId: 1 })
    await responses.createIndex({ roomId: 1, activityId: 1 })
    await tallies.createIndex({ roomId: 1 })
    await questions.createIndex({ roomId: 1, status: 1, votes: -1 })
  }

  const readRoom = (roomId) => (typeof roomId === 'string' && ROOM_ID.test(roomId) ? rooms.findOne({ _id: roomId }) : null)

  const onClassSlate = async (slateId) => Boolean(ofClass && (await ofClass(slateId)))

  // ── Phones ────────────────────────────────────────────────────────────────────────────────────────────────

  /** The seat a token stands for, and its room, checked: the room not ended, the seat still in it. */
  async function seatFor(roomId, token) {
    if (typeof roomId !== 'string' || !ROOM_ID.test(roomId)) refuse(404, 'room_not_found', 'That room is not here.')
    const claims = verifySeatToken(token, { serverKey: await key(), room: roomId, now: at() })
    if (!claims) refuse(401, 'seat_token', 'Join the room again.')
    const [room, seat] = await Promise.all([readRoom(roomId), seats.findOne({ _id: claims.seat })])
    if (!room) refuse(404, 'room_not_found', 'That room is not here.')
    if (room.status === 'ended') refuse(410, 'room_ended', 'This room has ended.')
    if (!seat || seat.roomId !== roomId) refuse(401, 'seat_token', 'Join the room again.')
    if (seat.status !== 'active') refuse(403, 'seat_removed', 'The host took you out of this room.')
    return { room, seat, claims }
  }

  // Idle rooms end two hours after the last answer, question or host action: written at most once a minute.
  async function touch(room) {
    const t = at()
    if (Number.isFinite(room.lastActiveAt) && t - room.lastActiveAt < ACTIVE_WRITE_MS) return
    await rooms.updateOne({ _id: room._id, lastActiveAt: { $lt: t - ACTIVE_WRITE_MS } }, { $set: { lastActiveAt: t } })
  }

  async function findLiveByCode(code) {
    const hash = roomCodeHash(await key(), code)
    return hash ? rooms.findOne({ codeHash: hash, live: true }) : null
  }

  /**
   * A phone joins. code: what was typed or scanned; k: the QR link's secret (skips the typed-code limits when it
   * matches); bucket: the address bucket the typed limits count (limits.ipBucket); userId: the signed-in person,
   * read only when the room asks people to sign in (identity signedIn), else never kept. → { room, seat, token, exp }.
   */
  async function join({ code, k = null, nickname = '', bucket = 'unknown', userId = null } = {}) {
    const t = at()
    let room = null
    let via = 'code'
    if (typeof k === 'string' && k) {
      room = await findLiveByCode(code)
      if (room && linkSecretMatches(k, room.linkSecretHash)) via = 'link'
      else room = null
    }
    if (via === 'code') {
      const allowed = limits.join({ via, bucket, now: t })
      if (!allowed.ok) {
        noteRefusal('room code')
        refuse(429, 'rate_limited', 'Too many tries. Wait a minute and try again.', { retryAfter: Math.ceil(allowed.retryAfterMs / 1000) })
      }
      room = await findLiveByCode(code)
      if (!room) {
        const wrong = limits.wrongCode({ bucket, now: t })
        if (!wrong.ok) refuse(429, 'rate_limited', 'Too many tries. Wait a minute and try again.', { retryAfter: Math.ceil(wrong.retryAfterMs / 1000) })
        refuse(404, 'room_not_found', 'No open room has that code. Check the code on the screen.')
      }
    }
    if (room.status === 'locked') refuse(423, 'room_locked', 'This room is not taking new people right now.')
    if (room.status !== 'open') refuse(410, 'room_ended', 'This room has ended.')
    const settings = room.settings || {}
    const signedIn = settings.identity === 'signedIn'
    if (signedIn && !userId) refuse(403, 'sign_in_required', 'This room asks people to sign in to Slatebox first.', { classroom: room.classroom === true })
    if (!signedIn && !(await guestsAllowed())) refuse(403, 'accounts_only', 'This server lets only people with an account join rooms.')
    // One more seat, only while there is room and the room is open: one $inc, no read-then-write.
    const counted = docOf(await rooms.findOneAndUpdate(
      { _id: room._id, status: 'open', seatCount: { $lt: settings.maxSeats || 500 } },
      { $inc: { seatCount: 1, rev: 1 } },
      { returnDocument: 'after', includeResultMetadata: false, projection: { seatCount: 1, status: 1, classroom: 1 } },
    ))
    if (!counted) {
      const again = await readRoom(room._id)
      if (again?.status === 'locked') refuse(423, 'room_locked', 'This room is not taking new people right now.')
      if (again?.status !== 'open') refuse(410, 'room_ended', 'This room has ended.')
      refuse(409, 'room_full', 'This room is full.')
    }
    const seat = {
      _id: newId(),
      roomId: room._id,
      kind: signedIn ? 'user' : 'anon',
      userId: signedIn ? String(userId) : null,
      nickname: seatNickname({ identity: settings.identity, typed: nickname, classroom: counted.classroom === true, blocklist: await blocklist() }),
      status: 'active',
      device: 'web',
      joinedAt: t,
      expiresAt: room.expiresAt,
    }
    await seats.insertOne(seat)
    const { token, exp } = signSeatToken({ serverKey: await key(), room: room._id, seat: seat._id, now: t })
    return { room: { ...room, seatCount: counted.seatCount }, seat, token, exp, via }
  }

  /** A fresh token for a seat whose token still verifies and who is still in the room. */
  async function renew(roomId, token) {
    await seatFor(roomId, token)
    const renewed = renewSeatToken(token, { serverKey: await key(), room: roomId, now: at() })
    if (!renewed) refuse(401, 'seat_token', 'Join the room again.')
    return renewed
  }

  /** A whole answer to the open activity. The same answer twice changes nothing. → { changed, activityId }. */
  async function respond(roomId, token, { activityId, response } = {}) {
    const { room, seat } = await seatFor(roomId, token)
    const activity = room.activity
    if (!activity || activity.id !== activityId) refuse(409, 'activity_closed', 'That question has moved on.')
    if (activity.status !== 'open' || (Number.isFinite(activity.closesAt) && at() >= activity.closesAt)) refuse(409, 'activity_closed', 'Answers are closed for this question.')
    const def = kinds.get(activity.kind)
    if (!def) refuse(409, 'activity_closed', 'That question has moved on.')
    const checked = def.validateResponse(response, activity.publicPart)
    if (!checked.ok) refuse(400, 'invalid_answer', checked.error)
    const id = responseId(roomId, activity.id, seat._id)
    const stored = await responses.findOne({ _id: id }, { projection: { response: 1 } })
    if (stored && same(stored.response, checked.value)) return { changed: false, activityId: activity.id }
    const allowed = limits.answerChange({ seat: seat._id, now: at() })
    if (!allowed.ok) refuse(429, 'rate_limited', 'You are changing your answer very fast. Wait a moment.', { retryAfter: Math.ceil(allowed.retryAfterMs / 1000) })
    const update = {
      $set: { roomId, activityId: activity.id, seatId: seat._id, response: checked.value, at: at() },
      $inc: { changes: 1 },
      $setOnInsert: { expiresAt: room.expiresAt },
    }
    let before
    try {
      before = docOf(await responses.findOneAndUpdate({ _id: id }, update, { upsert: true, returnDocument: 'before', includeResultMetadata: false }))
    } catch (error) {
      // Two requests inserted the same record at once: the second is an update of the first.
      if (error?.code !== 11000) throw error
      before = docOf(await responses.findOneAndUpdate({ _id: id }, update, { returnDocument: 'before', includeResultMetadata: false }))
    }
    const deltas = def.applyChange(before?.response ?? null, checked.value, activity.publicPart)
    const inc = Object.fromEntries(Object.entries(deltas).map(([k, d]) => [`counts.${k}`, d]))
    if (Object.keys(inc).length) await tallies.updateOne({ _id: tallyId(roomId, activity.id), final: { $ne: true } }, { $inc: { ...inc, rev: 1 } })
    await touch(room)
    return { changed: Object.keys(inc).length > 0, activityId: activity.id }
  }

  /** This seat's own answer to the open activity, and its own questions. Never another seat's. */
  async function me(roomId, token) {
    const { room, seat } = await seatFor(roomId, token)
    const activity = room.activity
    const answer = activity ? await responses.findOne({ _id: responseId(roomId, activity.id, seat._id) }, { projection: { response: 1, activityId: 1 } }) : null
    const mine = await questions.find({ roomId, seatId: seat._id }, { projection: { text: 1, status: 1, votes: 1, at: 1 } }).sort({ at: 1 }).limit(20).toArray()
    const voted = await questions.find({ roomId, voters: seat._id }, { projection: { _id: 1 } }).limit(200).toArray()
    return {
      room: phoneSettings(room),
      seat: { nickname: seat.nickname ?? null },
      answer: answer ? { activityId: answer.activityId, response: answer.response } : null,
      questions: mine.map((q) => ({ id: q._id, text: q.text, status: q.status, upvotes: q.votes || 0 })),
      upvoted: voted.map((q) => q._id),
    }
  }

  /** A question from the room. Waits for the host when the room is moderated (the default; always in classroom mode). */
  async function ask(roomId, token, text) {
    const { room, seat } = await seatFor(roomId, token)
    if (room.settings?.qa === false || !phoneSettings(room).freeText) refuse(409, 'questions_off', 'This room is not taking questions.')
    const cleaned = cleanQuestion(text, { blocklist: await blocklist() })
    if (!cleaned.ok) refuse(400, 'invalid_question', cleaned.error)
    const allowed = limits.question({ seat: seat._id, now: at() })
    if (!allowed.ok) refuse(429, 'rate_limited', 'You can ask 3 questions every 5 minutes.', { retryAfter: Math.ceil(allowed.retryAfterMs / 1000) })
    const status = initialQuestionStatus({ moderated: room.settings?.moderated !== false, classroom: room.classroom === true })
    const question = { _id: newId(), roomId, text: cleaned.text, seatId: seat._id, status, votes: 0, voters: [], at: at(), expiresAt: room.expiresAt }
    await questions.insertOne(question)
    // A question the room sees changes the view; a pending one only the host's list.
    await rooms.updateOne({ _id: roomId }, { $inc: { rev: status === 'shown' ? 1 : 0, questionRev: 1 } })
    await touch(room)
    return { id: question._id, status }
  }

  /** One vote per seat per question the room sees; up: false takes it back. */
  async function upvote(roomId, token, questionId, up = true) {
    const { room, seat } = await seatFor(roomId, token)
    if (typeof questionId !== 'string' || !QUESTION_ID.test(questionId)) refuse(404, 'question_not_found', 'That question is not here.')
    const visible = { _id: questionId, roomId, status: { $in: ['shown', 'answered'] } }
    const result = up
      ? await questions.updateOne({ ...visible, voters: { $ne: seat._id } }, { $addToSet: { voters: seat._id }, $inc: { votes: 1 } })
      : await questions.updateOne({ ...visible, voters: seat._id }, { $pull: { voters: seat._id }, $inc: { votes: -1 } })
    if (result.matchedCount) {
      await rooms.updateOne({ _id: roomId }, { $inc: { rev: 1 } })
      await touch(room)
      return { changed: true }
    }
    const found = await questions.findOne({ _id: questionId, roomId }, { projection: { status: 1 } })
    if (!found || !questionVisible(found)) refuse(409, 'question_closed', 'That question is not open for votes.')
    return { changed: false }
  }

  /** A nickname room's seat picks its own name (the made-up one stays in classroom mode). → { nickname }. */
  async function rename(roomId, token, typed) {
    const { room, seat } = await seatFor(roomId, token)
    const settings = room.settings || {}
    if (settings.identity !== 'nickname' || room.classroom === true) refuse(409, 'names_off', 'This room picks names for you.')
    if (typeof typed !== 'string' || !typed.trim()) refuse(400, 'invalid_name', 'Type a name.')
    const allowed = limits.answerChange({ seat: seat._id, now: at() })
    if (!allowed.ok) refuse(429, 'rate_limited', 'You are changing your name very fast. Wait a moment.', { retryAfter: Math.ceil(allowed.retryAfterMs / 1000) })
    const nickname = seatNickname({ identity: 'nickname', typed, classroom: false, blocklist: await blocklist() })
    await seats.updateOne({ _id: seat._id, roomId, status: 'active' }, { $set: { nickname } })
    return { nickname }
  }

  /** A reaction: checked and counted against the seat's limit here; the feed counts it (in memory, never saved). */
  async function react(roomId, token, reaction) {
    const { room, seat } = await seatFor(roomId, token)
    if (room.settings?.reactions === false) refuse(409, 'reactions_off', 'Reactions are off in this room.')
    if (!isReaction(reaction)) refuse(400, 'invalid_reaction', 'That reaction is not one of the six.')
    const allowed = limits.reaction({ seat: seat._id, now: at() })
    if (!allowed.ok) refuse(429, 'rate_limited', 'One reaction a second.', { retryAfter: 1 })
    return { ok: true }
  }

  /** What the room view is built from (the feed reads it). */
  async function viewState(roomId) {
    const room = await readRoom(roomId)
    if (!room) return null
    const activity = room.activity || null
    const tally = activity ? await tallies.findOne({ _id: tallyId(roomId, activity.id) }) : null
    const shown = await questions
      .find({ roomId, status: { $in: ['shown', 'answered'] } }, { projection: { text: 1, status: 1, votes: 1, at: 1 } })
      .sort({ votes: -1, at: 1 })
      .limit(QUESTIONS_IN_VIEW)
      .toArray()
    return {
      room: { status: room.status, stepIndex: room.stepIndex ?? 0, caption: room.caption ?? null, seatCount: room.seatCount || 0, rev: (room.rev || 0) + (tally?.rev || 0), updatedAt: room.updatedAt ?? room.createdAt },
      activity,
      tally: tally ? { ...tally.counts } : null,
      tallyRev: tally?.rev || 0,
      questions: shown.map((q) => ({ id: q._id, text: q.text, status: q.status, upvotes: q.votes || 0, createdAt: q.at })),
    }
  }

  /** The tally's rev alone (the feed checks it every 250 ms while an activity is open). */
  async function tallyRev(roomId, activityId) {
    const tally = await tallies.findOne({ _id: tallyId(roomId, activityId) }, { projection: { rev: 1 } })
    return tally?.rev || 0
  }

  // ── Host ──────────────────────────────────────────────────────────────────────────────────────────────────

  /** What the host sees of a room: never its hashes. */
  function hostView(room) {
    if (!room) return null
    const { codeHash: _c, linkSecretHash: _l, live: _live, ...rest } = room
    return {
      roomId: rest._id,
      shareId: rest.shareId,
      status: rest.status,
      mode: rest.mode,
      classroom: rest.classroom === true,
      settings: rest.settings,
      sessionId: rest.sessionId ?? null,
      seatCount: rest.seatCount || 0,
      activity: publicActivity(rest.activity),
      createdAt: rest.createdAt,
      endedAt: rest.endedAt ?? null,
    }
  }

  /** The room a host names, refused unless they opened it. */
  async function hostRoom(roomId, userId) {
    const room = await readRoom(roomId)
    if (!room || !userId || room.hostUserId !== userId) refuse(404, 'room_not_found', 'That room is not here.')
    return room
  }

  /** A host's change to a live room (status open or locked), with rev moved on. null when the room is not live. */
  async function hostWrite(room, update, extra = {}) {
    const t = at()
    const result = docOf(await rooms.findOneAndUpdate(
      { _id: room._id, status: { $in: LIVE_STATUSES }, ...extra },
      { ...update, $set: { ...(update.$set || {}), updatedAt: t, lastActiveAt: t }, $inc: { ...(update.$inc || {}), rev: 1 } },
      { returnDocument: 'after', includeResultMetadata: false },
    ))
    return result
  }

  async function newCode(write) {
    for (let attempt = 0; attempt < CODE_TRIES; attempt += 1) {
      const code = newRoomCode()
      const secret = newLinkSecret()
      try {
        const done = await write({ codeHash: roomCodeHash(await key(), code), linkSecretHash: linkSecretHash(secret) })
        return { code, secret, done }
      } catch (error) {
        if (error?.code !== 11000) throw error
      }
    }
    refuse(503, 'busy', 'Could not make a room code. Try again.')
  }

  const linkFor = (code, secret) => ({ code: formatRoomCode(code), link: joinLink(origin(), code, secret) })

  /**
   * Opens a room on a slate the host may edit or present (the action checks that, once). One live room per slate:
   * a second open is refused with the live room's id. inPage: opened from the slate's page, which the lifetime sweep
   * asks as (mayHost). → { room (host view), code, link }.
   */
  async function open({ slate, hostUserId, settings = {}, mode = 'present', sessionId = null, caption = null, inPage = false } = {}) {
    if (!slate?._id || !hostUserId) refuse(400, 'invalid_request', 'A room needs a slate and a host.')
    const existing = await rooms.findOne({ slateId: slate._id, live: true }, { projection: { _id: 1 } })
    if (existing) refuse(409, 'room_open', 'This slate has a room open already. End it, or get a new code for it.', { roomId: existing._id })
    const t = at()
    const use = mode === 'workshop' ? 'workshop' : 'presentation'
    // asked of the slate, here where every way to open a room comes by
    const classroom = settings.classroom === true || (await onClassSlate(slate._id).catch(() => refuse(503, 'try_again', 'This slate could not be read just now. Try again in a moment.')))
    const filled = roomSettings({ ...settings, use, classroom })
    const room = {
      _id: newId(),
      slateId: slate._id,
      shareId: slate.shareId,
      hostUserId,
      ...(inPage && { inPage: true }),
      orgId: slate.orgId ?? null,
      projectId: slate.projectId ?? null,
      sessionId: sessionId || null,
      leaseAt: sessionId ? t : null,
      live: true,
      status: 'open',
      mode: ROOM_MODES.includes(mode) ? mode : 'present',
      classroom: filled.classroom,
      settings: {
        ...filled,
        qa: settings.qa !== false,
        reactions: settings.reactions !== false,
        // Typed questions: on, except in classroom mode, where the teacher turns them on.
        freeText: filled.classroom ? settings.freeText === true : settings.freeText !== false,
      },
      activity: null,
      stepIndex: 0,
      caption: plainWords(caption ?? '', 140) || null,
      rev: 1,
      questionRev: 0,
      seatCount: 0,
      createdAt: t,
      updatedAt: t,
      lastActiveAt: t,
      endedAt: null,
      // Until it ends: the longest a room can run, and a day after.
      expiresAt: expiry(t + MAX_ROOM_MS + KEEP_AFTER_END_MS),
    }
    const { code, secret } = await newCode((hashes) => rooms.insertOne({ ...room, ...hashes }))
    return { room: hostView(room), ...linkFor(code, secret) }
  }

  const get = async (roomId, userId) => hostView(await hostRoom(roomId, userId))

  /** The live room on a slate, for its host (null when there is none, or it is someone else's). */
  async function liveOnSlate(slateId, userId) {
    const room = await rooms.findOne({ slateId, live: true })
    return room && room.hostUserId === userId ? hostView(room) : null
  }

  async function setLocked(roomId, userId, locked) {
    const room = await hostRoom(roomId, userId)
    if (room.status === 'ended') refuse(410, 'room_ended', 'This room has ended.')
    if (room.status === (locked ? 'locked' : 'open')) return hostView(room)
    return hostView(await hostWrite(room, { $set: { status: locked ? 'locked' : 'open' } }))
  }

  /** A new code and QR secret: the old ones stop working at once; seats already in keep going. */
  async function rotateCode(roomId, userId) {
    const room = await hostRoom(roomId, userId)
    if (!LIVE_STATUSES.includes(room.status)) refuse(410, 'room_ended', 'This room has ended.')
    let after = null
    const { code, secret } = await newCode(async (hashes) => {
      after = await hostWrite(room, { $set: hashes })
      if (!after) refuse(410, 'room_ended', 'This room has ended.')
    })
    return { room: hostView(after), ...linkFor(code, secret) }
  }

  /** Takes a seat out: its next request is refused. */
  async function removeSeat(roomId, userId, seatId) {
    const room = await hostRoom(roomId, userId)
    if (typeof seatId !== 'string' || !SEAT_ID.test(seatId)) refuse(404, 'seat_not_found', 'That seat is not in this room.')
    const result = await seats.updateOne({ _id: seatId, roomId: room._id, status: 'active' }, { $set: { status: 'removed', removedAt: at() } })
    if (!result.matchedCount) {
      const seat = await seats.findOne({ _id: seatId, roomId: room._id }, { projection: { status: 1 } })
      if (!seat) refuse(404, 'seat_not_found', 'That seat is not in this room.')
      return { removed: false }
    }
    await rooms.updateOne({ _id: room._id }, { $inc: { seatCount: -1, rev: 1 }, $set: { updatedAt: at() } })
    return { removed: true }
  }

  const clearRoom = (roomId) => Promise.all([seats, responses, tallies, questions].map((c) => c.deleteMany({ roomId })))

  /**
   * Ends a room: no more answers, no codes. Its data goes a day later, or at once in classroom mode, where only the room's row stays a
   * while: the sweep finds the room by it and clears once more what was on its way (settleEnded).
   */
  async function endRoom(room, reason = 'host') {
    const t = at()
    const classroom = room.classroom === true || (await onClassSlate(room.slateId))
    const ended = docOf(await rooms.findOneAndUpdate(
      { _id: room._id, status: { $ne: 'ended' } },
      { $set: { status: 'ended', endedAt: t, endReason: reason, updatedAt: t, expiresAt: expiry(t + (classroom ? KEEP_CLASS_ROOM_MS : KEEP_AFTER_END_MS)), ...(classroom && { classroom }) }, $unset: { live: '', codeHash: '', linkSecretHash: '' }, $inc: { rev: 1 } },
      { returnDocument: 'after', includeResultMetadata: false },
    ))
    if (!ended) return null
    // their date first, in classroom mode too: MongoDB takes them by it should this server stop before it clears them
    const until = expiry(dataExpiresAt(t, { classroom: ended.classroom === true }))
    await Promise.all([seats, responses, tallies, questions].map((c) => c.updateMany({ roomId: room._id }, { $set: { expiresAt: until } })))
    if (ended.classroom === true) await clearRoom(room._id)
    else await rooms.updateOne({ _id: room._id }, { $set: { classAsked: true } })
    return ended
  }

  async function end(roomId, userId) {
    const room = await hostRoom(roomId, userId)
    if (room.status === 'ended') return hostView(room)
    return hostView((await endRoom(room, 'host')) || (await readRoom(roomId)))
  }

  /**
   * Opens an activity (and closes the one before it). → the host view; for a question kept with the slate also message:
   * whether a new round started or the last one went on.
   */
  async function openActivity(roomId, userId, { activity, caption } = {}, tries = 3) {
    const room = await hostRoom(roomId, userId)
    if (!LIVE_STATUSES.includes(room.status)) refuse(410, 'room_ended', 'This room has ended.')
    const opening = activity?.askId ? await roundToOpen(room, activity.askId, activity.id) : null
    const round = opening?.round ?? null
    const checked = checkActivity({ ...activity, id: round ? roundId(activity.askId, round) : activity?.id || newId(), status: 'open', privatePart: activity?.privatePart ?? null }, kinds)
    if (!checked.ok) refuse(400, 'invalid_activity', checked.error)
    const next = { ...checked.value, ...(round && { askId: activity.askId, round }), status: 'open', openedAt: at() }
    if (room.activity?.status === 'open' && room.activity.id !== next.id) await closeActivityOf(room)
    const def = kinds.get(next.kind)
    await tallies.updateOne(
      { _id: tallyId(room._id, next.id) },
      { $setOnInsert: { roomId: room._id, activityId: next.id, counts: def.emptyTally(next.publicPart), rev: 0, final: false, expiresAt: room.expiresAt } },
      { upsert: true },
    )
    // Opened again, also after another question was open: answers count again, from the recount it closed with.
    await tallies.updateOne({ _id: tallyId(room._id, next.id), final: true }, { $set: { final: false } })
    const set = { activity: next, stepIndex: next.stepIndex }
    if (caption !== undefined) set.caption = plainWords(caption ?? '', 140) || null
    // a round is counted once: written only over the count it was worked out from
    const counted = round ? `asked.${next.askId}` : null
    const before = room.asked?.[next.askId]
    const after = await hostWrite(room, { $set: { ...set, ...(counted && { [counted]: round, [`askedAs.${next.askId}`]: opening.name }) } }, counted ? { [counted]: before === undefined ? { $exists: false } : before } : {})
    if (after) return { ...hostView(after), ...(opening && { message: opening.message }) }
    const now = counted && tries > 0 ? await readRoom(roomId) : null
    if (now && LIVE_STATUSES.includes(now.status)) return openActivity(roomId, userId, { activity, caption }, tries - 1)
    return refuse(410, 'room_ended', 'This room has ended.')
  }

  // How the last round of a question kept with the slate ended: empty (nobody answered), closed or revealed. The presenter's
  // screen offers by it: open, take more answers, ask again (room-chrome.mjs pressesFor).
  const lastRoundIs = (activity, state) => (activity.askId ? { [`lastRound.${activity.askId}`]: state } : {})

  // Which round of a question kept with the slate to open (room.asked: how many each had here). → { round, name, message }.
  // Answers nobody was shown yet are never left behind by default: the last round goes on. A new one starts when the last was
  // revealed, or when the caller asks for one: with an id (activityId) that no round has yet, its own or the next round's.
  // room.askedAs keeps the caller's own id for the last round, so the same id opens it again.
  async function roundToOpen(room, askId, named) {
    const tallyOf = (n) => tallies.findOne({ _id: tallyId(room._id, roundId(askId, n)) }, { projection: { counts: 1 } })
    // a room opened before rounds were counted: the question's own id was its one round
    const last = room.asked?.[askId] ?? ((await tallyOf(1)) ? 1 : 0)
    const next = roundId(askId, last + 1)
    const known = Array.from({ length: last }, (_, i) => roundId(askId, i + 1)).includes(named)
    const own = named && !known && named !== next ? named : null
    if (!last) return { round: 1, name: own, message: 'Opened: this room is asked this question for the first time.' }
    const id = roundId(askId, last)
    const name = room.askedAs?.[askId] ?? null
    const answers = (await tallyOf(last))?.counts?.responders || 0
    if (!answers) return { round: last, name: own ?? name, message: `Opened again: nobody has answered round ${last} yet, so no new round was started.` }
    const isLast = named === id || (own !== null && own === name)
    const shown = isShown(room, askId, id)
    if (isLast || ((!named || known) && !shown)) {
      const afresh = shown ? 'open the question without an activityId' : `reveal it first, or open the question with activityId "${next}"`
      return { round: last, name, message: `Went on with round ${last}, no new round was started: its ${answers === 1 ? 'answer still counts' : `${answers} answers still count`}. To ask afresh, ${afresh}.` }
    }
    return { round: last + 1, name: own, message: `Started round ${last + 1}: everyone answers afresh. The answers to round ${last} are kept.` }
  }

  // Whether the last round of a question was shown to the room, or is being drawn now.
  function isShown(room, askId, id) {
    const { activity } = room
    if (activity?.id !== id) return room.lastRound?.[askId] === 'revealed'
    return activity.status === 'revealed' || (activity.claimAt != null && activity.claimAt >= at() - REVEAL_CLAIM_MS)
  }

  /** The round before this one of the same question, for the picture beside it: { round, results }, or null. */
  async function roundBefore(room, activity) {
    if (!activity.askId || !(activity.round > 1)) return null
    const round = activity.round - 1
    const tally = await tallies.findOne({ _id: tallyId(room._id, roundId(activity.askId, round)) })
    return tally ? { round, results: kinds.get(activity.kind).resultRows(tally.counts, activity.publicPart) } : null
  }

  // Close and recount: the recount from roomResponses is the result (the live tally was for display).
  async function closeActivityOf(room, status = 'closed') {
    const activity = room.activity
    const def = kinds.get(activity.kind)
    const list = await responses.find({ roomId: room._id, activityId: activity.id }, { projection: { response: 1 } }).toArray()
    const counts = def.recount(list.map((r) => r.response), activity.publicPart)
    await tallies.updateOne({ _id: tallyId(room._id, activity.id) }, { $set: { counts, final: true }, $inc: { rev: 1 } }, { upsert: true })
    const after = await hostWrite(room, { $set: { 'activity.status': status, 'activity.closedAt': at(), ...lastRoundIs(activity, counts.responders > 0 ? 'closed' : 'empty') } }, { 'activity.id': activity.id })
    return { after, counts, results: def.resultRows(counts, activity.publicPart) }
  }

  async function closeActivity(roomId, userId) {
    const room = await hostRoom(roomId, userId)
    if (!room.activity) refuse(409, 'no_activity', 'Nothing is open in this room.')
    if (room.activity.status !== 'open') return results(roomId, userId)
    const { after, results: rows } = await closeActivityOf(room)
    return { room: hostView(after || (await readRoom(roomId))), results: rows }
  }

  // ── Reveal ────────────────────────────────────────────────────────────────────────────────────────────────
  // rooms.reveal (server/rooms/reveal.mjs) is claim, recount, draw (one save), finish: the claim marks the
  // activity being revealed, so two reveals at once draw once (the ideas/core.mjs claimReveal pattern); a claim
  // left by a reveal that died lapses after REVEAL_CLAIM_MS.

  /** The final count from every seat's answer (the recount is the result). → { counts, results }. */
  async function recountOf(room, activity) {
    const def = kinds.get(activity.kind)
    const list = await responses.find({ roomId: room._id, activityId: activity.id }, { projection: { response: 1 } }).toArray()
    const counts = def.recount(list.map((r) => r.response), activity.publicPart)
    await tallies.updateOne({ _id: tallyId(room._id, activity.id) }, { $set: { counts, final: true }, $inc: { rev: 1 } }, { upsert: true })
    return { counts, results: def.resultRows(counts, activity.publicPart) }
  }

  /**
   * Claims the reveal of the room's activity: answers stop, every answer is counted again. → { claimed: true, room,
   * activity, results } for the caller to draw; { claimed: false, room, activity, results } when it is revealed
   * already (revealing twice is one reveal). 409 reveal_in_progress while another reveal holds the claim.
   */
  async function claimReveal(roomId, userId) {
    const room = await hostRoom(roomId, userId)
    if (!LIVE_STATUSES.includes(room.status)) refuse(410, 'room_ended', 'This room has ended.')
    const activity = room.activity
    if (!activity) refuse(409, 'no_activity', 'Nothing is open in this room.')
    if (!kinds.get(activity.kind)) refuse(409, 'no_activity', 'Nothing is open in this room.')
    const done = async (current) => {
      const def = kinds.get(current.activity.kind)
      const tally = await tallies.findOne({ _id: tallyId(room._id, current.activity.id) })
      return { claimed: false, room: hostView(current), activity: current.activity, results: def.resultRows(tally?.counts || def.emptyTally(current.activity.publicPart), current.activity.publicPart) }
    }
    if (activity.status === 'revealed') return done(room)
    const t = at()
    const claimed = docOf(await rooms.findOneAndUpdate(
      {
        _id: room._id,
        status: { $in: LIVE_STATUSES },
        'activity.id': activity.id,
        'activity.status': { $in: ['open', 'closed'] },
        $or: [{ 'activity.claimAt': null }, { 'activity.claimAt': { $lt: t - REVEAL_CLAIM_MS } }],
      },
      { $set: { 'activity.claimAt': t, 'activity.status': 'closed', 'activity.closedAt': activity.closedAt ?? t, ...lastRoundIs(activity, 'closed'), updatedAt: t, lastActiveAt: t }, $inc: { rev: 1 } },
      { returnDocument: 'after', includeResultMetadata: false },
    ))
    if (!claimed) {
      const again = await readRoom(roomId)
      if (again?.activity?.id === activity.id && again.activity.status === 'revealed') return done(again)
      if (!again || !LIVE_STATUSES.includes(again.status)) refuse(410, 'room_ended', 'This room has ended.')
      refuse(409, 'reveal_in_progress', 'The results are being drawn now. Look again in a moment.')
    }
    const { results: rows } = await recountOf(claimed, claimed.activity)
    return { claimed: true, room: hostView(claimed), activity: claimed.activity, results: rows, earlier: await roundBefore(claimed, claimed.activity) }
  }

  /**
   * The reveal is drawn: the activity is revealed (phones see the results), the notes it drew are kept, and in an
   * anonymous room no answer keeps its seat, also when the question was asked again while this was drawn. activity: the one claimed.
   */
  async function finishReveal(roomId, activity, { noteIds = [] } = {}) {
    const t = at()
    const { id: activityId, askId, round } = activity
    const after = docOf(await rooms.findOneAndUpdate(
      { _id: roomId, 'activity.id': activityId, 'activity.status': { $ne: 'revealed' } },
      { $set: { 'activity.status': 'revealed', 'activity.revealedAt': t, 'activity.noteIds': [...noteIds], ...lastRoundIs(activity, 'revealed'), updatedAt: t }, $unset: { 'activity.claimAt': '' }, $inc: { rev: 1 } },
      { returnDocument: 'after', includeResultMetadata: false },
    ))
    // the room moved on while this was drawn: the round is shown all the same, unless a later one of the question has begun
    if (!after && askId) await rooms.updateOne({ _id: roomId, [`asked.${askId}`]: round, 'activity.id': { $ne: activityId } }, { $set: lastRoundIs(activity, 'revealed'), $inc: { rev: 1 } })
    const room = after || (await readRoom(roomId))
    if (room && (room.settings?.identity || 'anonymous') === 'anonymous') {
      // the round drawn beside it is shown now too
      const shown = round > 1 ? [activityId, roundId(askId, round - 1)] : [activityId]
      await responses.updateMany({ roomId, activityId: { $in: shown } }, { $set: { seatId: null } })
    }
    return hostView(room)
  }

  /** The reveal could not be drawn: the claim goes, the activity stays closed with its count. */
  async function releaseReveal(roomId, activityId) {
    await rooms.updateOne({ _id: roomId, 'activity.id': activityId, 'activity.status': { $ne: 'revealed' } }, { $unset: { 'activity.claimAt': '' } })
  }

  /** The reveal with nothing drawn (the store alone): claim, recount, finish. → { room, results }. */
  async function reveal(roomId, userId) {
    const claim = await claimReveal(roomId, userId)
    if (!claim.claimed) return { room: claim.room, results: claim.results }
    return { room: await finishReveal(roomId, claim.activity), results: claim.results }
  }

  /**
   * Claims drawing the room's questions (the ones shown or answered). → { claimed, room, questions, noteIds } where
   * noteIds are the notes the last drawing made (to take off). claimed false: nothing changed since that drawing.
   */
  async function claimQuestionsReveal(roomId, userId) {
    const room = await hostRoom(roomId, userId)
    if (!LIVE_STATUSES.includes(room.status)) refuse(410, 'room_ended', 'This room has ended.')
    const questionRev = room.questionRev || 0
    const last = room.questionsDrawn || null
    if (last && last.questionRev === questionRev && !last.claimAt) return { claimed: false, room: hostView(room), noteIds: last.noteIds || [] }
    const t = at()
    const claimed = docOf(await rooms.findOneAndUpdate(
      { _id: room._id, $or: [{ 'questionsDrawn.claimAt': null }, { 'questionsDrawn.claimAt': { $lt: t - REVEAL_CLAIM_MS } }] },
      { $set: { 'questionsDrawn.claimAt': t } },
      { returnDocument: 'after', includeResultMetadata: false },
    ))
    if (!claimed) refuse(409, 'reveal_in_progress', 'The questions are being drawn now. Look again in a moment.')
    const list = await questions.find({ roomId: room._id, status: { $in: ['shown', 'answered'] } }, { projection: { text: 1, status: 1, votes: 1, at: 1 } }).toArray()
    return {
      claimed: true,
      room: hostView(claimed),
      questionRev,
      noteIds: claimed.questionsDrawn?.noteIds || [],
      questions: list.map((q) => ({ id: q._id, text: q.text, status: q.status, upvotes: q.votes || 0, at: q.at })),
    }
  }

  async function finishQuestionsReveal(roomId, { questionRev, noteIds = [] } = {}) {
    await rooms.updateOne({ _id: roomId }, { $set: { questionsDrawn: { questionRev, noteIds: [...noteIds], at: at() } } })
  }

  async function releaseQuestionsReveal(roomId) {
    await rooms.updateOne({ _id: roomId }, { $unset: { 'questionsDrawn.claimAt': '' } })
  }

  // ── Join card ─────────────────────────────────────────────────────────────────────────────────────────────

  /**
   * Whether a code and QR link (as rooms.open or rooms.rotateCode answered them) are this room's current way in:
   * only the host who holds them can draw the card again. → { code (stored form), secret }.
   */
  async function checkJoinWay(roomId, userId, code, link) {
    const room = await hostRoom(roomId, userId)
    if (!LIVE_STATUSES.includes(room.status)) refuse(410, 'room_ended', 'This room has ended.')
    const hash = roomCodeHash(await key(), code)
    const secret = typeof link === 'string' ? (/#k=([A-Za-z0-9_-]{22})$/.exec(link)?.[1] ?? null) : null
    const linkCode = typeof link === 'string' ? (/\/j\/([A-Za-z0-9]{6})#/.exec(link)?.[1] ?? null) : null
    if (!hash || hash !== room.codeHash || !secret || !linkSecretMatches(secret, room.linkSecretHash) || roomCodeHash(await key(), linkCode) !== hash)
      refuse(409, 'stale_code', 'That is not this room\'s code now. Get a new code (rooms.rotateCode) and draw the card with it.')
    return { room, code: normalizeRoomCode(code), secret }
  }

  /** The join card drawn on the slate: its notes and stored picture (to take off when it is drawn again). */
  async function setCard(roomId, card) {
    await rooms.updateOne({ _id: roomId }, { $set: { card: card ? { noteIds: [...card.noteIds], stepIndex: card.stepIndex ?? 0, pictureKey: card.pictureKey ?? null, at: at() } : null } })
  }

  /** The seats in a room as the host's panel lists them: named ones by their nickname, never an account. */
  async function hostSeats(roomId, userId) {
    const room = await hostRoom(roomId, userId)
    const list = await seats.find({ roomId: room._id, status: 'active' }, { projection: { nickname: 1, kind: 1, joinedAt: 1 } }).sort({ joinedAt: 1 }).limit(2000).toArray()
    return { seatCount: room.seatCount || 0, seats: list.map((s) => ({ seatId: s._id, nickname: s.nickname ?? null, joinedAt: s.joinedAt ?? null })) }
  }

  /** The open (or last) activity's counts: the live tally while open, the recount once closed. */
  async function results(roomId, userId) {
    const room = await hostRoom(roomId, userId)
    const activity = room.activity
    if (!activity) return { room: hostView(room), results: null }
    const def = kinds.get(activity.kind)
    const tally = await tallies.findOne({ _id: tallyId(room._id, activity.id) })
    return { room: hostView(room), results: def.resultRows(tally?.counts || def.emptyTally(activity.publicPart), activity.publicPart) }
  }

  /** Shows, answers or hides a question from the room. */
  async function moderateQuestion(roomId, userId, questionId, status) {
    const room = await hostRoom(roomId, userId)
    if (typeof questionId !== 'string' || !QUESTION_ID.test(questionId)) refuse(404, 'question_not_found', 'That question is not here.')
    const question = await questions.findOne({ _id: questionId, roomId: room._id }, { projection: { status: 1 } })
    if (!question) refuse(404, 'question_not_found', 'That question is not here.')
    if (question.status === status) return { id: questionId, status }
    if (!canMoveQuestion(question.status, status)) refuse(409, 'invalid_move', `A ${question.status} question cannot be ${status}.`)
    const moved = await questions.updateOne({ _id: questionId, status: question.status }, { $set: { status, movedAt: at() } })
    if (!moved.matchedCount) refuse(409, 'invalid_move', 'That question changed. Look again.')
    await rooms.updateOne({ _id: room._id }, { $inc: { rev: 1, questionRev: 1 }, $set: { updatedAt: at() } })
    return { id: questionId, status }
  }

  /** The questions the host sees (pending too), most voted first. */
  async function hostQuestions(roomId, userId) {
    const room = await hostRoom(roomId, userId)
    const list = await questions.find({ roomId: room._id, status: { $ne: 'hidden' } }, { projection: { text: 1, status: 1, votes: 1, at: 1 } }).sort({ votes: -1, at: 1 }).limit(200).toArray()
    return list.map((q) => ({ id: q._id, text: q.text, status: q.status, upvotes: q.votes || 0, at: q.at }))
  }

  // ── Lifetime ──────────────────────────────────────────────────────────────────────────────────────────────

  /**
   * A live room whose slate is a class's now, and which is not in classroom mode: the slate came into the class since, or the
   * room is an older one. From now on it is: typed names give way to made-up ones, and questions shown
   * without the host's look wait for it. The next sweep looks once more (settleAgain), for what a phone sent in that very moment.
   */
  async function settleClass(room) {
    const again = room.settleAgain === true
    if (!again && (room.classroom === true || !(await onClassSlate(room.slateId)))) return room
    const cover = async () => {
      for (const seat of await seats.find({ roomId: room._id, nickname: { $ne: null } }, { projection: { nickname: 1 } }).toArray())
        if (!isGeneratedNickname(seat.nickname)) await seats.updateOne({ _id: seat._id }, { $set: { nickname: generatedNickname() } })
      // (one the host has moved, they have looked at)
      await questions.updateMany({ roomId: room._id, status: 'shown', movedAt: { $exists: false } }, { $set: { status: 'pending' } })
    }
    // before, so that one stopped half way is done again; and after, for what came in meanwhile
    await cover()
    const change = again
      ? { $unset: { settleAgain: '' }, $set: { updatedAt: at() } }
      : { $set: { classroom: true, 'settings.classroom': true, 'settings.moderated': true, 'settings.freeText': false, settleAgain: true, updatedAt: at() } }
    const after = docOf(await rooms.findOneAndUpdate(
      { _id: room._id, live: true },
      { ...change, $inc: { rev: 1, questionRev: 1 } },
      { returnDocument: 'after', includeResultMetadata: false },
    ))
    if (!again) await cover()
    return after || room
  }

  /**
   * Ended rooms not done with yet: a class's lose their data now, and once more when no request from before the end
   * can still be writing. One that fails is tried again at the next sweep.
   */
  async function settleEnded(orElse) {
    if (!ofClass) return
    const settle = async (room) => {
      const classroom = room.classroom === true || (await onClassSlate(room.slateId))
      if (classroom) await clearRoom(room._id)
      const done = !classroom || at() - room.endedAt >= LAST_WRITE_MS
      if (done || room.classroom !== classroom) await rooms.updateOne({ _id: room._id }, { $set: { ...(done && { classAsked: true }), ...(classroom && { classroom }) } })
    }
    for (const room of await rooms.find({ status: 'ended', classAsked: { $ne: true } }, { projection: { slateId: 1, classroom: 1, endedAt: 1 } }).toArray()) await settle(room).catch(orElse(null))
  }

  /**
   * Ends rooms whose time is up: a room following a live presentation 10 minutes after the presenter's lease
   * lapsed (or the session ended), any other one after 2 idle hours or 12 hours in all. And rooms whose host may no
   * longer open one on the slate (mayHost). Rooms on a class's slate are put in classroom mode first. Every pod may run it.
   */
  async function sweep() {
    const t = at()
    const ended = []
    const live = await rooms.find({ live: true }, { projection: { codeHash: 0, linkSecretHash: 0 } }).toArray()
    // one that cannot be read now is asked about again at the next sweep; the others go on
    let failed = null
    const orElse = (value) => (error) => { failed ??= error; return value }
    for (const found of live) {
      const room = await settleClass(found).catch(orElse(found))
      let leaseAt = room.leaseAt
      if (room.sessionId && sessionOf) {
        const session = await sessionOf(room.slateId).catch(() => null)
        if (session && session.sessionId === room.sessionId && Number.isFinite(session.expiresAt)) {
          leaseAt = Math.max(leaseAt || 0, session.expiresAt - LEASE_MS)
          if (leaseAt !== room.leaseAt) await rooms.updateOne({ _id: room._id }, { $max: { leaseAt } })
        }
      }
      const { ended: over, reason } = roomEnded({ ...room, endedAt: null }, { session: { leaseAt }, now: t })
      // a check that fails (the database) ends nothing: the next sweep asks again
      const hosts = over || !mayHost || (await mayHost(room).catch(() => true))
      if ((over || !hosts) && (await endRoom(room, over ? reason : 'access').catch(orElse(null)))) ended.push(room._id)
    }
    await settleEnded(orElse).catch(orElse(null))
    if (failed) throw failed
    return ended
  }

  return {
    ensureIndexes,
    // phones
    join,
    seatFor,
    renew,
    respond,
    me,
    rename,
    ask,
    upvote,
    react,
    viewState,
    tallyRev,
    // host
    open,
    get,
    liveOnSlate,
    hostRoom,
    lock: (roomId, userId) => setLocked(roomId, userId, true),
    unlock: (roomId, userId) => setLocked(roomId, userId, false),
    rotateCode,
    removeSeat,
    end,
    openActivity,
    closeActivity,
    reveal,
    claimReveal,
    finishReveal,
    releaseReveal,
    claimQuestionsReveal,
    finishQuestionsReveal,
    releaseQuestionsReveal,
    checkJoinWay,
    setCard,
    cardOf: async (roomId, userId) => (await hostRoom(roomId, userId)).card || null,
    hostSeats,
    results,
    moderateQuestion,
    hostQuestions,
    hostView,
    sweep,
    SAFE_ROOM_FIELDS,
  }
}
