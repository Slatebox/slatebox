// Class codes and sign-in cards: how students join a class a teacher made without a district
// (a roster photo, typed or pasted names). Pure apart from node:crypto.
//
// - A class code is 6 characters from an alphabet without 0/O/1/I/L, shown as K7Q-4MZ. It is
//   stored only as an HMAC (never the code itself), lasts until the teacher rotates it, and is
//   rate-limited: 120 typed tries a minute per address (a class of 35 types its code at once from the
//   school's one address, and each student's join is two tries), 30 wrong ones (mistypes, as a room's
//   code), and per server 1000 tries and 240 wrong ones, so guesses spread over many addresses stay slow.
//   The class QR carries the code and a secret after # (/c/K7Q4MZ#k=...), which skips the typed
//   limits; a student opens it and picks their name from the teacher's reviewed list.
// - A sign-in card (one per student, for under-13 classes: no email needed) carries a per-student
//   secret, stored only as an HMAC, that the teacher can rotate. /c/card#s=... signs that one
//   student in.
import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'

export const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'
export const CODE_LENGTH = 6
export const JOIN_RATE = Object.freeze({ perAddress: 120, wrongPerAddress: 30, perServer: 1000, wrongPerServer: 240, windowMs: 60_000 })

/** A new class code (6 characters). */
export function newClassCode(pick = randomInt) {
  let code = ''
  for (let i = 0; i < CODE_LENGTH; i += 1) code += CODE_ALPHABET[pick(CODE_ALPHABET.length)]
  return code
}

/** A code as typed ("k7q-4mz ") as stored ("K7Q4MZ"), or '' when it cannot be one. */
export function normalizeCode(value) {
  const code = String(value || '').toUpperCase().replace(/[\s-]+/g, '')
    .replace(/O/g, '0').replace(/[IL]/g, '1')
  if (code.length !== CODE_LENGTH) return ''
  return [...code].every((c) => CODE_ALPHABET.includes(c)) ? code : ''
}

/** As shown: K7Q-4MZ. */
export const showCode = (code) => (code ? `${code.slice(0, 3)}-${code.slice(3)}` : '')

/** A secret for the QR (#k=) or a sign-in card (#s=): 24 random bytes, url-safe. */
export const newSecret = () => randomBytes(24).toString('base64url')
export const validSecret = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{32}$/.test(value)

/** What is stored of a code or secret: an HMAC with the server's key, labelled by what it is. */
export function hashOf(key, kind, value) {
  if (!key) throw new Error('class codes need a key')
  return createHmac('sha256', key).update(`${kind}:${value}`).digest('hex')
}

export const sameHash = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))

/**
 * A rate limit in memory, per pod (like Learn's ATTEMPT_RATE): typed tries per address, wrong
 * tries per address, and all tries on the server.
 */
export function createJoinLimiter({ rate = JOIN_RATE, now = () => Date.now() } = {}) {
  const buckets = new Map()
  const hit = (key, limit) => {
    const at = now()
    const bucket = buckets.get(key)
    if (!bucket || at - bucket.start >= rate.windowMs) {
      // oldest first: clearing them all would reset every limit
      buckets.delete(key)
      buckets.set(key, { start: at, count: 1 })
      while (buckets.size > 50000) buckets.delete(buckets.keys().next().value)
      return true
    }
    bucket.count += 1
    return bucket.count <= limit
  }
  const over = (key, limit) => {
    const bucket = buckets.get(key)
    return Boolean(bucket) && now() - bucket.start < rate.windowMs && bucket.count >= limit
  }
  return {
    /** Whether a typed try from this address may run now. */
    allow(address) {
      if (over(`wrong:${address}`, rate.wrongPerAddress) || over('wrong', rate.wrongPerServer)) return false
      // the address first: one caller over its own limit never uses up the server's
      return hit(`try:${address}`, rate.perAddress) && hit('server', rate.perServer)
    },
    wrong(address) {
      if (hit(`wrong:${address}`, rate.wrongPerAddress)) hit('wrong', rate.wrongPerServer)
    },
  }
}

/** The class link a QR carries: the code in the path, the secret after # (never sent to the server's logs). */
export const classLink = (origin, code, secret) => `${String(origin).replace(/\/+$/, '')}/c/${code}${secret ? `#k=${secret}` : ''}`
/** A student's sign-in card link. */
export const cardLink = (origin, cardId, secret) => `${String(origin).replace(/\/+$/, '')}/c/card/${cardId}#s=${secret}`
