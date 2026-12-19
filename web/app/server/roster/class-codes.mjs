// Class codes and sign-in cards: how students join a class a teacher made without a district
// (a roster photo, typed or pasted names). Pure apart from node:crypto.
//
// - A class code is 6 characters from an alphabet without 0/O/1/I/L, shown as K7Q-4MZ. It is
//   stored only as an HMAC (never the code itself), lasts until the teacher rotates it, and is
//   rate-limited: 800 typed tries a minute per address (ten classes of 35 type their codes at once from the
//   school's one address, and each student's join is two tries: 700; a right code is no guess, so it is the wrong ones
//   below that hold guessing back), 30 wrong ones a minute and 150 an hour
//   (mistypes; IPv6 by its /48), and 3000 tries a minute per server. The hour matters because a code lasts until
//   it is rotated: one address on all 36 servers finds one of 1,000 classes in about a week, not in hours.
//   Past 240 wrong ones a minute on a server, networks that have typed a wrong one wait; the rest still join.
//   The class QR carries the code and a secret after # (/c/K7Q4MZ#k=...), which skips the typed
//   limits; a student opens it and picks their name from the teacher's reviewed list.
// - A sign-in card (one per student, for under-13 classes: no email needed) carries a per-student
//   secret, stored only as an HMAC, that the teacher can rotate. /c/card#s=... signs that one
//   student in.
import { widerBucket } from '../metering/client-address.mjs'
import { createGuessTurns } from '../guess-turns.mjs'
import { noteRefusal } from '../limit-refusals.mjs'
import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'

export const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'
export const CODE_LENGTH = 6
export const JOIN_RATE = Object.freeze({ perAddress: 800, wrongPerAddress: 30, wrongPerHour: 150, perServer: 3000, wrongPerServer: 240, windowMs: 60_000 })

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
  const HOUR = 3_600_000
  const hit = (key, limit, windowMs = rate.windowMs) => {
    const at = now()
    const bucket = buckets.get(key)
    if (!bucket || at - bucket.start >= windowMs) {
      // oldest first: clearing them all would reset every limit
      buckets.delete(key)
      buckets.set(key, { start: at, count: 1 })
      while (buckets.size > 50000) buckets.delete(buckets.keys().next().value)
      return true
    }
    bucket.count += 1
    return bucket.count <= limit
  }
  const over = (key, limit, windowMs = rate.windowMs) => {
    const bucket = buckets.get(key)
    return Boolean(bucket) && now() - bucket.start < windowMs && bucket.count >= limit
  }
  const network = (address) => widerBucket(address) || address
  const allowed = (address) => {
    const wrong = `wrong:${network(address)}`
    if (over(wrong, rate.wrongPerAddress) || over(`hour:${network(address)}`, rate.wrongPerHour, HOUR)) return false
    if (over('wrong', rate.wrongPerServer) && over(wrong, 1)) return false
    // the address first: one caller over its own limit never uses up the server's
    return hit(`try:${address}`, rate.perAddress) && hit('server', rate.perServer)
  }
  const left = (key, limit, windowMs = rate.windowMs) => {
    const bucket = buckets.get(key)
    return bucket && now() - bucket.start < windowMs ? limit - bucket.count : limit
  }
  const wrongLeft = (address) => Math.min(left(`wrong:${network(address)}`, rate.wrongPerAddress), left(`hour:${network(address)}`, rate.wrongPerHour, HOUR))
  const turn = createGuessTurns()
  const limiter = {
    /** Whether a typed try from this address may run now. */
    allow(address) {
      const ok = allowed(address)
      if (!ok) noteRefusal('class code')
      return ok
    },
    wrong(address) {
      hit(`hour:${network(address)}`, rate.wrongPerHour, HOUR)
      if (hit(`wrong:${network(address)}`, rate.wrongPerAddress)) hit('wrong', rate.wrongPerServer)
    },
    /**
     * Checks a typed code: run() throws when it is wrong, and isWrong(error) says so. → { value } or { refused: true }.
     * Codes sent all at once take turns (guess-turns.mjs), so no more wrong ones are tried than the limit lets through.
     */
    async typed(address, run, isWrong = () => true) {
      if (!limiter.allow(address)) return { refused: true }
      const out = await turn(network(address), () => wrongLeft(address), async () => {
        try {
          return await run()
        } catch (error) {
          if (isWrong(error)) limiter.wrong(address)
          throw error
        }
      })
      if (out.refused) noteRefusal('class code')
      return out
    },
  }
  return limiter
}

/** The class link a QR carries: the code in the path, the secret after # (never sent to the server's logs). */
export const classLink = (origin, code, secret) => `${String(origin).replace(/\/+$/, '')}/c/${code}${secret ? `#k=${secret}` : ''}`
/** A student's sign-in card link. */
export const cardLink = (origin, cardId, secret) => `${String(origin).replace(/\/+$/, '')}/c/card/${cardId}#s=${secret}`
