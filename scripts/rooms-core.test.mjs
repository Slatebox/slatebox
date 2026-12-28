// Join by phone, rooms core (JP1): the pure rules under web/app/imports/api/common/rooms. No Meteor, no Mongo.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ROOMS_OFF, roomsHere, roomsOn } from '../web/app/imports/api/common/rooms/flag.mjs'
import {
  ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH, formatRoomCode, linkSecretHash, linkSecretMatches, newLinkSecret, newRoomCode,
  normalizeRoomCode, roomCodeHash,
} from '../web/app/imports/api/common/rooms/code.mjs'
import { SEAT_TOKEN_TTL_SECONDS, renewSeatToken, signSeatToken, verifySeatToken } from '../web/app/imports/api/common/rooms/token.mjs'
import {
  ACTIVITY_KINDS, applyDeltas, checkActivity, createActivityKinds, poll, publicActivity, pulse, rating, seatLearner,
} from '../web/app/imports/api/common/rooms/activity.mjs'
import {
  QUESTION_MAX, canMoveQuestion, cleanQuestion, hasBlockedWord, initialQuestionStatus, orderQuestions, upvoteChange, upvoteId,
} from '../web/app/imports/api/common/rooms/questions.mjs'
import { REACTIONS, REACTION_BUCKET_MS, createReactionCounter } from '../web/app/imports/api/common/rooms/reactions.mjs'
import { buildRoomView, serializeRoomView } from '../web/app/imports/api/common/rooms/view.mjs'
import {
  DEFAULT_MAX_SEATS, IDLE_ROOM_MS, KEEP_AFTER_END_MS, LEASE_MS, MAX_ROOM_MS, MAX_SEATS, SESSION_GRACE_MS, clampMaxSeats,
  dataExpiresAt, defaultIdentity, roomEnded, roomSettings, seatNickname, textNeedsApproval,
} from '../web/app/imports/api/common/rooms/lifetime.mjs'
import { ROOM_LIMITS, createRoomLimits, createSlidingWindow, ipBucket } from '../web/app/imports/api/common/rooms/limits.mjs'

const KEY = 'server-key-for-tests-0123456789'
const OTHER_KEY = 'another-server-key-9876543210'
const T0 = Date.UTC(2026, 11, 5, 15, 0, 0)

// A small seeded random (mulberry32), so a failing property case can be replayed.
function seeded(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ---- flag -------------------------------------------------------------------------------------------------------

test('flag: off by default; on via SLATEBOX_ROOMS=1|true|on or settings.rooms.on; the published flag wins', () => {
  assert.equal(roomsOn({}, {}), false)
  assert.equal(roomsOn(undefined, undefined), false)
  for (const value of ['1', 'true', 'on', ' ON ', 'True']) assert.equal(roomsOn({ SLATEBOX_ROOMS: value }, {}), true, value)
  for (const value of ['0', 'false', 'off', 'yes', '']) assert.equal(roomsOn({ SLATEBOX_ROOMS: value }, {}), false, value)
  assert.equal(roomsOn({}, { rooms: { on: true } }), true)
  assert.equal(roomsOn({}, { rooms: { on: 'true' } }), false, 'settings must be the boolean true')
  assert.match(ROOMS_OFF, /Join by phone/)
  const before = process.env.SLATEBOX_ROOMS
  const meteor = globalThis.Meteor
  try {
    delete process.env.SLATEBOX_ROOMS
    delete globalThis.Meteor
    assert.equal(roomsHere(), false)
    process.env.SLATEBOX_ROOMS = '1'
    assert.equal(roomsHere(), true)
    globalThis.Meteor = { settings: { public: { rooms: { on: false } } } }
    assert.equal(roomsHere(), false, 'the published flag wins over the environment')
  } finally {
    if (before === undefined) delete process.env.SLATEBOX_ROOMS
    else process.env.SLATEBOX_ROOMS = before
    if (meteor === undefined) delete globalThis.Meteor
    else globalThis.Meteor = meteor
  }
})

// ---- code -------------------------------------------------------------------------------------------------------

test('code: 6 characters from an alphabet without 0, O, 1, I or L, shown as K7Q-4MZ', () => {
  for (const ch of '0O1IL') assert.ok(!ROOM_CODE_ALPHABET.includes(ch), ch)
  assert.equal(new Set(ROOM_CODE_ALPHABET).size, ROOM_CODE_ALPHABET.length)
  for (let i = 0; i < 200; i += 1) {
    const code = newRoomCode()
    assert.equal(code.length, ROOM_CODE_LENGTH)
    assert.match(code, new RegExp(`^[${ROOM_CODE_ALPHABET}]{6}$`))
    assert.match(formatRoomCode(code), /^[A-Z2-9]{3}-[A-Z2-9]{3}$/)
  }
  assert.equal(formatRoomCode('K7Q4MZ'), 'K7Q-4MZ')
})

test('code: typed input is normalized for case, dashes and spaces; anything else is refused', () => {
  for (const typed of ['K7Q-4MZ', 'k7q4mz', ' k7q 4mz ', 'K7Q - 4MZ', 'k.7.q.4.m.z', 'K7Q_4MZ']) assert.equal(normalizeRoomCode(typed), 'K7Q4MZ', typed)
  for (const typed of ['K7Q-4M', 'K7Q-4MZZ', 'K0Q-4MZ', 'KIQ-4MZ', 'K1Q-4MZ', 'KLQ-4MZ', 'KOQ-4MZ', '', null, 42, 'x'.repeat(41)])
    assert.equal(normalizeRoomCode(typed), null, String(typed))
})

test('code: the HMAC is stable, normalizes typed input, and differs per server key', () => {
  const a = roomCodeHash(KEY, 'K7Q4MZ')
  assert.match(a, /^[0-9a-f]{64}$/)
  assert.equal(roomCodeHash(KEY, 'k7q-4mz'), a)
  assert.equal(roomCodeHash(KEY, 'K7Q4MZ'), a)
  assert.notEqual(roomCodeHash(OTHER_KEY, 'K7Q4MZ'), a)
  assert.notEqual(roomCodeHash(KEY, 'K7Q4MA'), a)
  assert.equal(roomCodeHash(KEY, 'nope'), null)
  assert.throws(() => roomCodeHash('', 'K7Q4MZ'), /server key/)
})

test('code: the #k secret is 128 bits, stored as sha256, checked in constant time, and only the right one passes', () => {
  const secret = newLinkSecret()
  assert.match(secret, /^[A-Za-z0-9_-]{22}$/)
  assert.equal(Buffer.from(secret, 'base64url').length, 16)
  assert.notEqual(newLinkSecret(), secret)
  const stored = linkSecretHash(secret)
  assert.match(stored, /^[0-9a-f]{64}$/)
  assert.ok(!stored.includes(secret))
  assert.equal(linkSecretMatches(secret, stored), true)
  assert.equal(linkSecretMatches(newLinkSecret(), stored), false)
  const flipped = (secret[0] === 'A' ? 'B' : 'A') + secret.slice(1)
  assert.equal(linkSecretMatches(flipped, stored), false)
  for (const bad of ['', 'short', `${secret}x`, null, undefined, 12, stored]) assert.equal(linkSecretMatches(bad, stored), false, String(bad))
  assert.equal(linkSecretMatches(secret, 'not-a-hash'), false)
  assert.throws(() => linkSecretHash('short'))
  // Constant time: the comparison is timingSafeEqual over fixed-length digests, never === on the secret.
  const source = readFileSync(new URL('../web/app/imports/api/common/rooms/code.mjs', import.meta.url), 'utf8')
  const body = source.slice(source.indexOf('export function linkSecretMatches'))
  assert.match(body, /timingSafeEqual\(digest, Buffer\.from\(storedHash, 'hex'\)\)/)
  assert.doesNotMatch(body, /sent\s*===\s*storedHash|storedHash\s*===\s*sent|\.equals\(/)
})

// ---- token ------------------------------------------------------------------------------------------------------

test('token: a seat token answers for its own room and seat, carries no slate id or name, and lasts 20 minutes', () => {
  const { token, exp } = signSeatToken({ serverKey: KEY, room: 'room1', seat: 'seatA', now: T0 })
  assert.equal(exp, Math.floor(T0 / 1000) + 20 * 60)
  assert.equal(SEAT_TOKEN_TTL_SECONDS, 1200)
  const claims = JSON.parse(Buffer.from(token.split('.')[0], 'base64url').toString('utf8'))
  assert.deepEqual(Object.keys(claims).sort(), ['exp', 'n', 'room', 'scopes', 'seat', 'v'])
  assert.deepEqual(claims.scopes, ['respond'])
  assert.deepEqual(verifySeatToken(token, { serverKey: KEY, room: 'room1', now: T0 + 60_000 }), { room: 'room1', seat: 'seatA', scopes: ['respond'], exp })
  assert.equal(signSeatToken({ serverKey: KEY, room: 'r', seat: 's', ttlSeconds: 99999, now: T0 }).exp, Math.floor(T0 / 1000) + 1200, 'never longer than 20 minutes')
})

test('token: tampered, expired, wrong-room and wrong-key tokens are refused', () => {
  const { token } = signSeatToken({ serverKey: KEY, room: 'room1', seat: 'seatA', now: T0 })
  const ok = { serverKey: KEY, room: 'room1', now: T0 }
  const [payload, sig] = token.split('.')
  const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload, 'base64url')), seat: 'seatB' })).toString('base64url')
  assert.equal(verifySeatToken(`${forged}.${sig}`, ok), null, 'a changed payload')
  assert.equal(verifySeatToken(`${payload}.${sig.slice(0, -2)}${sig.endsWith('AA') ? 'BB' : 'AA'}`, ok), null, 'a changed signature')
  assert.equal(verifySeatToken(`${payload}.`, ok), null)
  assert.equal(verifySeatToken('garbage', ok), null)
  assert.equal(verifySeatToken(null, ok), null)
  const widened = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload, 'base64url')), scopes: ['respond', 'board:x'] })).toString('base64url')
  assert.equal(verifySeatToken(`${widened}.${sig}`, ok), null, 'widened scopes')
  assert.equal(verifySeatToken(token, { ...ok, now: T0 + 20 * 60_000 + 31_000 }), null, 'expired (past the 30 s skew)')
  assert.ok(verifySeatToken(token, { ...ok, now: T0 + 20 * 60_000 + 20_000 }), 'inside the skew')
  assert.equal(verifySeatToken(token, { ...ok, room: 'room2' }), null, 'another room')
  assert.equal(verifySeatToken(token, { ...ok, room: undefined }), null, 'no room asked for')
  assert.equal(verifySeatToken(token, { ...ok, serverKey: OTHER_KEY }), null, 'another server key')
})

test('token: renewal keeps the seat and room and moves exp; an expired or foreign token is not renewed', () => {
  const { token } = signSeatToken({ serverKey: KEY, room: 'room1', seat: 'seatA', now: T0 })
  const later = T0 + 15 * 60_000
  const renewed = renewSeatToken(token, { serverKey: KEY, room: 'room1', now: later })
  assert.ok(renewed)
  const claims = verifySeatToken(renewed.token, { serverKey: KEY, room: 'room1', now: later + 19 * 60_000 })
  assert.equal(claims.seat, 'seatA')
  assert.equal(claims.room, 'room1')
  assert.equal(renewed.exp, Math.floor(later / 1000) + 1200)
  assert.equal(renewSeatToken(token, { serverKey: KEY, room: 'room1', now: T0 + 30 * 60_000 }), null)
  assert.equal(renewSeatToken(token, { serverKey: KEY, room: 'room2', now: later }), null)
  assert.equal(renewSeatToken(token, { serverKey: OTHER_KEY, room: 'room1', now: later }), null)
})

// ---- activity ---------------------------------------------------------------------------------------------------

const pollPart = poll.validatePublic({ question: 'Lunch?', options: ['Pizza', 'Tacos', 'Salad'] }).value
const multiPart = poll.validatePublic({ question: 'Which apply?', options: ['A', 'B', 'C', 'D'], multi: true }).value
const ratingPart = rating.validatePublic({ question: 'How was it?' }).value
const pulsePart = pulse.validatePublic(undefined).value

test('activity: each kind checks its public part', () => {
  assert.equal(poll.validatePublic({ question: 'Q', options: ['only one'] }).ok, false)
  assert.equal(poll.validatePublic({ question: 'Q', options: Array.from({ length: 11 }, (_, i) => `o${i}`) }).ok, false)
  assert.equal(poll.validatePublic({ question: '', options: ['a', 'b'] }).ok, false)
  assert.equal(poll.validatePublic({ question: 'Q', options: ['a', '  '] }).ok, false)
  assert.equal(poll.validatePublic({ question: 'Q', options: ['Yes', 'yes'] }).ok, false)
  assert.deepEqual(poll.validatePublic({ question: '<b>Q</b>', options: ['a', 'b'] }).value, { question: '<b>Q</b>', options: ['a', 'b'], multi: false })
  assert.equal(rating.validatePublic({}).ok, false)
  assert.equal(pulsePart.question, 'How is the pace?')
  assert.deepEqual(pulsePart.choices.map((c) => c.label), ['Too slow', 'Just right', 'Too fast'])
})

test('activity: each kind refuses out-of-range answers', () => {
  for (const bad of [undefined, {}, { choices: [] }, { choices: [3] }, { choices: [-1] }, { choices: [1.5] }, { choices: ['0'] }, { choices: [0, 1] }])
    assert.equal(poll.validateResponse(bad, pollPart).ok, false, JSON.stringify(bad))
  assert.deepEqual(poll.validateResponse({ choices: [2] }, pollPart).value, { choices: [2] })
  assert.equal(poll.validateResponse({ choices: [0, 0] }, multiPart).ok, false)
  assert.equal(poll.validateResponse({ choices: [4] }, multiPart).ok, false)
  assert.deepEqual(poll.validateResponse({ choices: [3, 0] }, multiPart).value, { choices: [0, 3] })
  for (const bad of [{ value: 0 }, { value: 6 }, { value: 2.5 }, { value: '3' }, {}, null])
    assert.equal(rating.validateResponse(bad, ratingPart).ok, false, JSON.stringify(bad))
  assert.equal(rating.validateResponse({ value: 5 }, ratingPart).ok, true)
  for (const bad of [{ value: 'medium' }, { value: 1 }, {}, null]) assert.equal(pulse.validateResponse(bad, pulsePart).ok, false, JSON.stringify(bad))
  assert.equal(pulse.validateResponse({ value: 'fast' }, pulsePart).ok, true)
})

test('activity: over random change sequences, the summed applyChange deltas equal recount()', () => {
  const cases = [
    [poll, pollPart, (r) => ({ choices: [Math.floor(r() * 3)] })],
    [poll, multiPart, (r) => ({ choices: [0, 1, 2, 3].filter(() => r() < 0.5).concat([]) })],
    [rating, ratingPart, (r) => ({ value: 1 + Math.floor(r() * 5) })],
    [pulse, pulsePart, (r) => ({ value: ['slow', 'right', 'fast'][Math.floor(r() * 3)] })],
  ]
  for (const [def, part, answer] of cases) {
    for (let seed = 1; seed <= 40; seed += 1) {
      const r = seeded(seed * 7919 + def.kind.length)
      const answers = new Map()
      let tally = def.emptyTally(part)
      for (let step = 0; step < 300; step += 1) {
        const seat = `s${Math.floor(r() * 25)}`
        const old = answers.get(seat) || null
        let next = r() < 0.15 ? null : answer(r)
        if (next) {
          const checked = def.validateResponse(next, part)
          next = checked.ok ? checked.value : null
        }
        tally = applyDeltas(tally, def.applyChange(old, next, part))
        if (next) answers.set(seat, next)
        else answers.delete(seat)
        for (const value of Object.values(tally)) assert.ok(value >= 0, `${def.kind} seed ${seed}: a count went below zero`)
      }
      assert.deepEqual(tally, def.recount([...answers.values()], part), `${def.kind} seed ${seed}`)
      assert.equal(tally.responders, answers.size)
    }
  }
})

test('activity: a change moves the tally -1/+1, an unchanged answer moves nothing, results read the tally', () => {
  assert.deepEqual(poll.applyChange({ choices: [0] }, { choices: [2] }, pollPart), { c0: -1, c2: 1 })
  assert.deepEqual(poll.applyChange(null, { choices: [1] }, pollPart), { c1: 1, responders: 1 })
  assert.deepEqual(poll.applyChange({ choices: [1] }, null, pollPart), { c1: -1, responders: -1 })
  assert.deepEqual(rating.applyChange({ value: 4 }, { value: 4 }, ratingPart), {})
  const tally = rating.recount([{ value: 5 }, { value: 4 }, { value: 4 }, { value: 1 }], ratingPart)
  const result = rating.resultRows(tally, ratingPart)
  assert.equal(result.responders, 4)
  assert.equal(result.average, 3.5)
  assert.deepEqual(result.rows.map((row) => row.count), [1, 0, 0, 2, 1])
  assert.deepEqual(poll.resultRows(poll.recount([{ choices: [0] }, { choices: [0] }, { choices: [2] }], pollPart), pollPart).rows,
    [{ label: 'Pizza', count: 2, percent: 67 }, { label: 'Tacos', count: 0, percent: 0 }, { label: 'Salad', count: 1, percent: 33 }])
})

test('activity: the registry is namespaced for wave 2 kinds, and privatePart never leaves through publicActivity', () => {
  assert.deepEqual(ACTIVITY_KINDS.list(), ['poll', 'rating', 'pulse'])
  assert.throws(() => createActivityKinds([poll, poll]), /declared twice/)
  assert.throws(() => createActivityKinds([{ ...poll, kind: 'Bad Name' }]), /name/)
  assert.throws(() => createActivityKinds([{ ...poll, kind: 'learn.quiz', recount: undefined }]), /recount/)
  const quiz = { ...poll, kind: 'learn.quiz', keepsPrivate: true }
  const wave2 = ACTIVITY_KINDS.with([quiz])
  assert.ok(wave2.has('learn.quiz'))
  assert.equal(ACTIVITY_KINDS.has('learn.quiz'), false)
  assert.equal(seatLearner('room1', 'seatA'), 'seat:room1:seatA')
  const base = { id: 'a1', kind: 'poll', stepIndex: 2, publicPart: { question: 'Q', options: ['a', 'b'] } }
  assert.equal(checkActivity({ ...base, privatePart: { key: 1 } }).ok, false, 'wave 1 kinds keep nothing private')
  assert.equal(checkActivity({ ...base, kind: 'learn.quiz' }).ok, false, 'unknown here')
  assert.equal(checkActivity({ ...base, status: 'paused' }).ok, false)
  assert.equal(checkActivity({ ...base, stepIndex: -1 }).ok, false)
  const withKey = checkActivity({ ...base, kind: 'learn.quiz', privatePart: { answer: 1 } }, wave2)
  assert.ok(withKey.ok)
  assert.equal(withKey.value.status, 'open')
  assert.ok(!('privatePart' in publicActivity(withKey.value)))
})

// ---- questions --------------------------------------------------------------------------------------------------

test('questions: plain words, 280 characters, the blocklist, moderation status and moves', () => {
  assert.deepEqual(cleanQuestion('  What <i>about</i>\u0000 pricing?  '), { ok: true, text: 'What <i>about</i> pricing?' })
  assert.equal(cleanQuestion('   ').ok, false)
  assert.equal(cleanQuestion('a'.repeat(QUESTION_MAX)).ok, true)
  assert.match(cleanQuestion('a'.repeat(QUESTION_MAX + 1)).error, /280/)
  assert.equal(cleanQuestion('this is sh1t').ok, false)
  assert.equal(cleanQuestion('what the f.u.c.k').ok, false)
  assert.equal(cleanQuestion('Can you scunthorpe the classic assessment?').ok, true, 'whole words only')
  assert.equal(cleanQuestion('is it a banana', { blocklist: ['Banana'] }).ok, false, 'the operator adds words')
  assert.equal(hasBlockedWord('Shiitake mushrooms'), false)
  assert.equal(initialQuestionStatus(), 'pending')
  assert.equal(initialQuestionStatus({ moderated: false }), 'shown')
  assert.equal(initialQuestionStatus({ moderated: false, classroom: true }), 'pending')
  assert.ok(canMoveQuestion('pending', 'shown'))
  assert.ok(canMoveQuestion('shown', 'answered'))
  assert.ok(canMoveQuestion('hidden', 'shown'))
  assert.ok(!canMoveQuestion('pending', 'answered'))
  assert.ok(!canMoveQuestion('answered', 'pending'))
})

test('questions: one upvote per seat, only on shown questions; the room sees shown ones ordered by votes', () => {
  const shown = { status: 'shown' }
  assert.deepEqual(upvoteChange(shown, { voted: false, want: true }), { ok: true, delta: 1 })
  assert.deepEqual(upvoteChange(shown, { voted: true, want: true }), { ok: true, delta: 0 }, 'a second upvote does nothing')
  assert.deepEqual(upvoteChange(shown, { voted: true, want: false }), { ok: true, delta: -1 })
  assert.deepEqual(upvoteChange(shown, { voted: false, want: false }), { ok: true, delta: 0 })
  assert.equal(upvoteChange({ status: 'pending' }, { voted: false, want: true }).ok, false)
  assert.equal(upvoteChange({ status: 'hidden' }, { voted: false, want: true }).ok, false)
  assert.equal(upvoteId('r', 'q', 's'), upvoteId('r', 'q', 's'))
  assert.notEqual(upvoteId('r', 'q', 's'), upvoteId('r', 'q', 't'))
  const list = [
    { id: 'a', status: 'shown', upvotes: 1, createdAt: 1 },
    { id: 'b', status: 'answered', upvotes: 9, createdAt: 2 },
    { id: 'c', status: 'shown', upvotes: 5, createdAt: 3 },
    { id: 'd', status: 'pending', upvotes: 0, createdAt: 4 },
    { id: 'e', status: 'hidden', upvotes: 0, createdAt: 5 },
    { id: 'f', status: 'shown', upvotes: 1, createdAt: 0 },
  ]
  assert.deepEqual(orderQuestions(list).map((q) => q.id), ['c', 'f', 'a', 'b'])
})

// ---- reactions --------------------------------------------------------------------------------------------------

test('reactions: six fixed kinds, counted in 2-second buckets, nothing per seat', () => {
  assert.equal(REACTIONS.length, 6)
  assert.ok(REACTIONS.every((r) => r.label && r.symbol))
  const counter = createReactionCounter()
  const start = Math.ceil(T0 / REACTION_BUCKET_MS) * REACTION_BUCKET_MS
  assert.equal(counter.add('like', start), true)
  assert.equal(counter.add('like', start + 1999), true)
  assert.equal(counter.add('clap', start + 500), true)
  assert.equal(counter.add('boo', start + 500), false)
  assert.equal(counter.add('love', start + 2000), true)
  assert.deepEqual(counter.take(start + 1999), [], 'a bucket still running is not taken')
  const [first, ...rest] = counter.take(start + 2500)
  assert.equal(rest.length, 0)
  assert.equal(first.at, start)
  assert.deepEqual(first.counts, { like: 2, love: 0, laugh: 0, clap: 1, wow: 0, think: 0 })
  assert.deepEqual(counter.take(start + 4000)[0].counts.love, 1)
  assert.equal(counter.size(), 0)
  for (let i = 0; i < 100; i += 1) counter.add('wow', start + i * REACTION_BUCKET_MS)
  assert.ok(counter.size() <= 7, 'old buckets are dropped')
})

// ---- view -------------------------------------------------------------------------------------------------------

const SECRETS = ['seatSecretId123', 'Swift Otter 42', 'answerKeySecret', 'userIdSecret', 'codeHashSecret', 'linkHashSecret']
function viewInputs(status) {
  return {
    room: {
      _id: 'roomIdPublic', status: 'open', stepIndex: 3, caption: 'Step <b>four</b>: lunch', seatCount: 41, rev: 17,
      codeHash: 'codeHashSecret', linkHash: 'linkHashSecret', ownerId: 'userIdSecret', slateId: 'slateIdSecret',
    },
    activity: { id: 'act1', kind: 'poll', stepIndex: 3, publicPart: pollPart, privatePart: { key: 'answerKeySecret' }, status, closesAt: T0 + 30_000 },
    tally: { responders: 3, c0: 2, c1: 0, c2: 1 },
    questions: [
      { id: 'q1', text: 'Is dessert included?', status: 'shown', upvotes: 4, seatId: 'seatSecretId123', nickname: 'Swift Otter 42', createdAt: 1 },
      { id: 'q2', text: 'Hidden one', status: 'hidden', upvotes: 0, seatId: 'seatSecretId123', createdAt: 2 },
      { id: 'q3', text: 'Pending one', status: 'pending', upvotes: 0, seatId: 'seatSecretId123', createdAt: 3 },
    ],
    now: T0,
  }
}

test('view: snapshot of an open poll; results are absent until revealed', () => {
  const view = buildRoomView(viewInputs('open'))
  assert.deepEqual(view, {
    v: 1,
    rev: 17,
    status: 'open',
    step: { index: 3, caption: 'Step <b>four</b>: lunch' },
    seats: 41,
    activity: { id: 'act1', kind: 'poll', publicPart: { question: 'Lunch?', options: ['Pizza', 'Tacos', 'Salad'], multi: false }, status: 'open', closesAt: T0 + 30_000, secondsLeft: 30, responders: 3 },
    questions: [{ id: 'q1', text: 'Is dessert included?', upvotes: 4, answered: false, at: 1 }],
    moreQuestions: 0,
  })
  assert.ok(!('results' in buildRoomView(viewInputs('closed')).activity), 'closed is not revealed')
  const revealed = buildRoomView(viewInputs('revealed')).activity
  assert.equal(revealed.secondsLeft, null)
  assert.deepEqual(revealed.results.rows.map((row) => row.count), [2, 0, 1])
})

test('view: the serialized view never carries a seat id, nickname, privatePart, key or hash, and stays small', () => {
  for (const status of ['open', 'closed', 'revealed']) {
    const bytes = serializeRoomView(buildRoomView(viewInputs(status)))
    for (const secret of [...SECRETS, 'slateIdSecret']) assert.ok(!bytes.includes(secret), `${status}: ${secret}`)
    for (const field of ['seatId', 'nickname', 'privatePart', 'codeHash', 'linkHash', 'ownerId', 'slateId', '"key"'])
      assert.ok(!bytes.includes(field), `${status}: ${field}`)
  }
  const big = viewInputs('revealed')
  big.activity.publicPart = poll.validatePublic({ question: 'q'.repeat(400), options: Array.from({ length: 10 }, (_, i) => `${i}${'o'.repeat(100)}`) }).value
  big.questions = Array.from({ length: 200 }, (_, i) => ({ id: `q${i}`, text: 'x'.repeat(280), status: 'shown', upvotes: i, seatId: 'seatSecretId123' }))
  const worst = buildRoomView(big)
  const size = Buffer.byteLength(serializeRoomView(worst))
  assert.ok(size <= 3072, `worst case ${size} bytes`)
  assert.equal(worst.questions.length + worst.moreQuestions, 200, 'the rest are counted, not sent')
  assert.equal(worst.questions[0]?.upvotes ?? 199, 199, 'most upvoted first')
  const many = viewInputs('open')
  many.questions = Array.from({ length: 30 }, (_, i) => ({ id: `q${i}`, text: 'Short question?', status: 'shown', upvotes: i }))
  const listed = buildRoomView(many)
  assert.equal(listed.questions.length, 12)
  assert.equal(listed.moreQuestions, 18)
  assert.ok(Buffer.byteLength(serializeRoomView(listed)) <= 3072)
  assert.ok(Buffer.byteLength(serializeRoomView(buildRoomView(viewInputs('revealed')))) < 1500)
})

// ---- lifetime ---------------------------------------------------------------------------------------------------

test('lifetime: a session room ends at session end, or 10 minutes after the 120 s lease lapses', () => {
  const room = { createdAt: T0, sessionId: 'sess1' }
  const leaseAt = T0 + 60 * 60_000
  const session = { leaseAt }
  assert.equal(roomEnded(room, { session, now: leaseAt + LEASE_MS + SESSION_GRACE_MS - 1 }).ended, false, 'inside the grace')
  const lapsed = roomEnded(room, { session, now: leaseAt + LEASE_MS + SESSION_GRACE_MS })
  assert.deepEqual([lapsed.ended, lapsed.reason], [true, 'lease-lapsed'])
  assert.equal(roomEnded(room, { session: { leaseAt: leaseAt + 5 * 60_000 }, now: leaseAt + LEASE_MS + SESSION_GRACE_MS }).ended, false, 'a renewed lease keeps it open')
  const over = roomEnded(room, { session: { leaseAt, endedAt: leaseAt + 1000 }, now: leaseAt + 1000 })
  assert.deepEqual([over.ended, over.reason], [true, 'session-ended'])
  assert.equal(roomEnded(room, { session, now: T0 + 13 * 60 * 60_000 }).ended, true)
  assert.equal(roomEnded({ ...room, createdAt: T0 }, { session: { leaseAt: T0 + 13 * 60 * 60_000 }, now: T0 + 13 * 60 * 60_000 }).ended, false, 'a live session is not cut at 12 h')
})

test('lifetime: a room on its own ends after 2 h idle or 12 h at most; data keeps a day, classroom deletes at once', () => {
  const room = { createdAt: T0 }
  assert.equal(roomEnded(room, { now: T0 + IDLE_ROOM_MS - 1 }).ended, false)
  assert.deepEqual(roomEnded(room, { now: T0 + IDLE_ROOM_MS }).reason, 'idle')
  assert.equal(roomEnded(room, { now: T0 + IDLE_ROOM_MS }).ended, true)
  const busy = { createdAt: T0, lastActiveAt: T0 + MAX_ROOM_MS - 60_000 }
  assert.equal(roomEnded(busy, { now: T0 + MAX_ROOM_MS - 1 }).ended, false)
  const max = roomEnded(busy, { now: T0 + MAX_ROOM_MS })
  assert.deepEqual([max.ended, max.reason, max.endsAt], [true, 'max', T0 + MAX_ROOM_MS])
  assert.deepEqual(roomEnded({ createdAt: T0, endedAt: T0 + 5 }, { now: T0 + 5 }).reason, 'ended')
  assert.equal(dataExpiresAt(T0), T0 + KEEP_AFTER_END_MS)
  assert.equal(dataExpiresAt(T0, { classroom: true }), T0)
})

test('lifetime: seats, identity defaults, classroom mode', () => {
  assert.equal(clampMaxSeats(), DEFAULT_MAX_SEATS)
  assert.equal(DEFAULT_MAX_SEATS, 500)
  assert.equal(clampMaxSeats(5000), MAX_SEATS)
  assert.equal(MAX_SEATS, 2000)
  assert.equal(clampMaxSeats(0), 1)
  assert.equal(clampMaxSeats('abc'), 500)
  assert.equal(defaultIdentity({ use: 'presentation' }), 'anonymous')
  assert.equal(defaultIdentity({ use: 'workshop' }), 'nickname')
  assert.equal(defaultIdentity({ use: 'presentation', learnCredit: true }), 'signedIn')
  assert.deepEqual(roomSettings({}), { use: 'presentation', identity: 'anonymous', maxSeats: 500, learnCredit: false, classroom: false, moderated: true })
  assert.equal(roomSettings({ use: 'workshop' }).identity, 'nickname')
  assert.equal(roomSettings({ classroom: true, moderated: false }).moderated, true, 'classroom text always waits for the teacher')
  assert.equal(roomSettings({ classroom: 'yes' }).classroom, false, 'dormant unless the flag is really there')
  const pick = () => 0
  assert.equal(seatNickname({ identity: 'anonymous', typed: 'Ana' }), null)
  assert.equal(seatNickname({ identity: 'nickname', typed: 'Ana  <b>B</b>' }), 'Ana <b>B</b>')
  assert.equal(seatNickname({ identity: 'nickname', typed: '', pick }), 'Blue Badger 10')
  assert.equal(seatNickname({ identity: 'nickname', typed: 'shit head', pick }), 'Blue Badger 10')
  assert.equal(seatNickname({ identity: 'nickname', typed: 'Ana', classroom: true, pick }), 'Blue Badger 10', 'classroom: made-up names only')
  assert.equal(textNeedsApproval({ classroom: true, moderated: false }), true)
  assert.equal(textNeedsApproval({ moderated: false }), false)
  assert.equal(textNeedsApproval({}), true)
})

// ---- limits -----------------------------------------------------------------------------------------------------

test('limits: a sliding window refuses at the limit and recovers as hits age out', () => {
  const w = createSlidingWindow({ limit: 3, windowMs: 1000 })
  assert.ok(w.take('a', 0).ok)
  assert.ok(w.take('a', 100).ok)
  assert.ok(w.take('a', 200).ok)
  const refused = w.take('a', 300)
  assert.deepEqual(refused, { ok: false, retryAfterMs: 700 })
  assert.ok(w.take('b', 300).ok, 'keys are separate')
  assert.equal(w.take('a', 999).ok, false)
  assert.ok(w.take('a', 1000).ok, 'the first hit aged out')
  assert.equal(w.take('a', 1001).ok, false)
})

test('limits: each room window refuses at its limit and recovers; a #k join skips the join limits', () => {
  const at = (name) => ROOM_LIMITS[name]
  const check = (take, rule) => {
    for (let i = 0; i < rule.limit; i += 1) assert.ok(take(T0 + i).ok, `hit ${i + 1}`)
    assert.equal(take(T0 + rule.limit).ok, false, 'at the limit')
    assert.ok(take(T0 + rule.windowMs + rule.limit).ok, 'recovered')
  }
  let limits = createRoomLimits()
  check((now) => limits.join({ via: 'code', bucket: '10.0.0.0/24', now }), at('typedJoin'))
  limits = createRoomLimits()
  check((now) => limits.wrongCode({ bucket: '10.0.0.0/24', now }), at('wrongCode'))
  limits = createRoomLimits()
  check((now) => limits.answerChange({ seat: 's1', now }), at('answerChange'))
  limits = createRoomLimits()
  check((now) => limits.reaction({ seat: 's1', now }), at('reaction'))
  limits = createRoomLimits()
  check((now) => limits.question({ seat: 's1', now }), at('question'))

  // the numbers themselves (coordinator 2026-12-03: one hall or conference shares a network): 300 typed joins
  // and 30 wrong codes a minute per address bucket, 1,000 typed joins a minute per server
  assert.equal(ROOM_LIMITS.typedJoin.limit, 300)
  assert.equal(ROOM_LIMITS.wrongCode.limit, 30)
  assert.equal(ROOM_LIMITS.serverJoin.limit, 1000)
  limits = createRoomLimits()
  for (let i = 0; i < 300; i += 1) assert.ok(limits.join({ via: 'code', bucket: 'hall', now: T0 + i }).ok, `typed join ${i + 1}`)
  assert.equal(limits.join({ via: 'code', bucket: 'hall', now: T0 + 300 }).ok, false, 'the 301st typed join a minute from one bucket is refused')

  limits = createRoomLimits()
  for (let i = 0; i < 30; i += 1) limits.wrongCode({ bucket: 'b', now: T0 })
  assert.equal(limits.wrongCode({ bucket: 'b', now: T0 }).ok, false, 'the 31st wrong code a minute is refused')
  assert.equal(limits.join({ via: 'code', bucket: 'b', now: T0 }).ok, false, 'thirty wrong codes stop typed joins from that bucket')
  assert.ok(limits.join({ via: 'link', bucket: 'b', now: T0 }).ok, 'a #k join is not limited')
  assert.ok(limits.join({ via: 'code', bucket: 'other', now: T0 }).ok)

  // wrong codes spread over many networks: past 200 a minute, each network with one waits; the rest, and a scanned code, never do
  assert.equal(ROOM_LIMITS.serverWrongCode.limit, 200)
  limits = createRoomLimits()
  for (let i = 0; i < 199; i += 1) assert.ok(limits.wrongCode({ bucket: `net-${i}`, now: T0 }).ok)
  assert.ok(limits.join({ via: 'code', bucket: 'hall', now: T0 }).ok)
  assert.ok(limits.wrongCode({ bucket: 'net-199', now: T0 }).ok)
  assert.equal(limits.join({ via: 'code', bucket: 'net-7', now: T0 }).ok, false)
  assert.ok(limits.join({ via: 'link', bucket: 'net-7', now: T0 }).ok)
  assert.ok(limits.join({ via: 'code', bucket: 'hall', now: T0 }).ok, 'a few guessers never close the rooms here to the rest')
  assert.ok(limits.join({ via: 'code', bucket: 'net-7', now: T0 + 60_001 }).ok)
  // an IPv6 /48 guesses as one network
  limits = createRoomLimits()
  for (let i = 0; i < 30; i += 1) limits.wrongCode({ bucket: `2001:db8:1:${i}::/64`, now: T0 })
  assert.equal(limits.join({ via: 'code', bucket: '2001:db8:1:ff::/64', now: T0 }).ok, false)
  assert.ok(limits.join({ via: 'code', bucket: '2001:db8:2:ff::/64', now: T0 }).ok)

  limits = createRoomLimits()
  let admitted = 0
  for (let i = 0; i < 1200; i += 1) if (limits.join({ via: 'code', bucket: `b${i}`, now: T0 + i }).ok) admitted += 1
  assert.equal(admitted, 1000, '1,000 typed joins a minute per server')
  assert.ok(limits.join({ via: 'code', bucket: 'late', now: T0 + 60_000 + 1200 }).ok)
})

test('limits: addresses are bucketed (/24, /64) and never stored by the rooms core', () => {
  assert.equal(ipBucket('203.0.113.77'), '203.0.113.0/24')
  assert.equal(ipBucket('::ffff:203.0.113.77'), '203.0.113.0/24')
  assert.equal(ipBucket('2001:db8:abcd:12:1:2:3:4'), '2001:db8:abcd:12::/64')
  assert.equal(ipBucket('2001:db8::1'), '2001:db8:0:0::/64')
  assert.equal(ipBucket(''), 'unknown')
})
