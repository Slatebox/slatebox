// How long a room lives, who may sit in it, and how seats are named. Pure.
//
// Lifetime:
//   - Tied to a live presentation (room.sessionId): the room ends when the session ends. If the presenter's
//     120 s lease lapses (a closed laptop, a lost connection), the room waits 10 more minutes before ending, so a
//     reconnect picks it up again.
//   - On its own: at most 12 hours after it opened, or 2 hours after the last answer, question or host action.
//   - Its data expires a day after it ends, or at once in classroom mode.
// Seats: 500 by default, at most 2,000.
// Identity: anonymous for presentations, a nickname for workshops (one is made up when left blank), signed in only
// when the host wants Learn credit. Classroom mode (under 13) stays off unless the room carries the classroom flag:
// then seats get made-up nicknames only and no typed text reaches the room before the teacher approves it.
import { randomInt } from 'node:crypto'
import { plainWords } from '../private-ideas.mjs'
import { hasBlockedWord } from './questions.mjs'

export const LEASE_MS = 120 * 1000
export const SESSION_GRACE_MS = 10 * 60 * 1000
export const MAX_ROOM_MS = 12 * 60 * 60 * 1000
export const IDLE_ROOM_MS = 2 * 60 * 60 * 1000
export const KEEP_AFTER_END_MS = 24 * 60 * 60 * 1000
// A classroom room's own row, which holds nothing of the seats: long enough for the sweep to find the room again.
export const KEEP_CLASS_ROOM_MS = 60 * 60 * 1000
export const DEFAULT_MAX_SEATS = 500
export const MAX_SEATS = 2000
export const ROOM_USES = Object.freeze(['presentation', 'workshop'])
export const IDENTITIES = Object.freeze(['anonymous', 'nickname', 'signedIn'])
export const NICKNAME_MAX = 24

/**
 * When the room ends → { endsAt, reason }. room: { createdAt, lastActiveAt, sessionId, endedAt }. session (when
 * room.sessionId is set): { leaseAt (last lease renewal), endedAt }.
 */
export function roomEndsAt(room, session = null) {
  if (Number.isFinite(room?.endedAt)) return { endsAt: room.endedAt, reason: 'ended' }
  if (room?.sessionId) {
    if (Number.isFinite(session?.endedAt)) return { endsAt: session.endedAt, reason: 'session-ended' }
    const leaseAt = Number.isFinite(session?.leaseAt) ? session.leaseAt : room.createdAt
    return { endsAt: leaseAt + LEASE_MS + SESSION_GRACE_MS, reason: 'lease-lapsed' }
  }
  const lastActive = Number.isFinite(room?.lastActiveAt) ? room.lastActiveAt : room.createdAt
  const idle = lastActive + IDLE_ROOM_MS
  const max = room.createdAt + MAX_ROOM_MS
  return idle <= max ? { endsAt: idle, reason: 'idle' } : { endsAt: max, reason: 'max' }
}

/** Whether the room is over at now → { ended, endsAt, reason }. */
export function roomEnded(room, { session = null, now = Date.now() } = {}) {
  const { endsAt, reason } = roomEndsAt(room, session)
  return { ended: now >= endsAt, endsAt, reason }
}

/** When a room's data (seats, answers, questions) is deleted, from when it ended. */
export const dataExpiresAt = (endedAt, { classroom = false } = {}) => (classroom ? endedAt : endedAt + KEEP_AFTER_END_MS)

/** The seat cap: 500 when not given, 1 to 2,000 otherwise. */
export function clampMaxSeats(value) {
  if (value === undefined || value === null || value === '') return DEFAULT_MAX_SEATS
  const n = Math.floor(Number(value))
  if (!Number.isFinite(n)) return DEFAULT_MAX_SEATS
  return Math.min(MAX_SEATS, Math.max(1, n))
}

/** Whether a room is in classroom mode: only when it carries the classroom flag. */
export const classroomMode = (room) => room?.classroom === true

/** How seats are named, when the host does not say: signed in for Learn credit, else by use. */
export function defaultIdentity({ use = 'presentation', learnCredit = false } = {}) {
  if (learnCredit) return 'signedIn'
  return use === 'workshop' ? 'nickname' : 'anonymous'
}

/** A room's settings, filled in and checked. */
export function roomSettings({ use, identity, maxSeats, learnCredit, classroom, moderated } = {}) {
  const u = ROOM_USES.includes(use) ? use : 'presentation'
  const isClassroom = classroom === true
  // Classroom mode keeps the identity asked for; seatNickname() then makes every nickname up.
  const id = IDENTITIES.includes(identity) ? identity : defaultIdentity({ use: u, learnCredit: learnCredit === true })
  return {
    use: u,
    identity: id,
    maxSeats: clampMaxSeats(maxSeats),
    learnCredit: learnCredit === true,
    classroom: isClassroom,
    // Typed text (questions) waits for the host unless they turn that off; never in classroom mode.
    moderated: isClassroom ? true : moderated !== false,
  }
}

const ADJECTIVES = ['Blue', 'Brave', 'Bright', 'Calm', 'Clever', 'Cozy', 'Eager', 'Gentle', 'Golden', 'Happy', 'Jolly', 'Kind', 'Lucky', 'Merry', 'Quick', 'Quiet', 'Sunny', 'Swift', 'Witty', 'Zesty']
const ANIMALS = ['Badger', 'Beaver', 'Dolphin', 'Falcon', 'Fox', 'Gecko', 'Heron', 'Koala', 'Lynx', 'Marmot', 'Otter', 'Owl', 'Panda', 'Puffin', 'Rabbit', 'Robin', 'Seal', 'Sparrow', 'Tiger', 'Turtle']

/** A made-up nickname like "Swift Otter 42". pick(n) → an integer in [0, n). */
export const generatedNickname = (pick = randomInt) => `${ADJECTIVES[pick(ADJECTIVES.length)]} ${ANIMALS[pick(ANIMALS.length)]} ${10 + pick(90)}`
const MADE_UP = new RegExp(`^(${ADJECTIVES.join('|')}) (${ANIMALS.join('|')}) [1-9][0-9]$`)
/** Whether a name is one generatedNickname makes. */
export const isGeneratedNickname = (name) => MADE_UP.test(String(name ?? ''))

/**
 * The name a new seat shows the host: null when anonymous or signed in (the account's own name is the host's
 * business, not the room's), a made-up nickname in classroom mode or when the typed one is blank or blocked.
 */
export function seatNickname({ identity, typed, classroom = false, blocklist = [], pick = randomInt } = {}) {
  if (identity !== 'nickname') return null
  if (classroom) return generatedNickname(pick)
  const name = plainWords(typed, NICKNAME_MAX)
  if (!name || hasBlockedWord(name, blocklist)) return generatedNickname(pick)
  return name
}

/** Whether typed text from a seat needs the host's approval before the room sees it. */
export const textNeedsApproval = (room) => classroomMode(room) || room?.moderated !== false
