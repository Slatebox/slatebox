// A room's way in: a short code people type (shown as K7Q-4MZ beside the QR) and a long link secret (#k=...) the QR
// carries.
//
//   code    6 characters from ROOM_CODE_ALPHABET: no 0/O, 1/I/L, so nothing is misread off a projector. Kept only
//           as roomCodeHash = HMAC-SHA256(serverKey, CODE) (the oauth/device.mjs pattern): a lookup key that a copy
//           of the database alone cannot turn back into codes. Rotating the code replaces the hash.
//   #k      128 random bits, base64url, in the link's fragment (never sent in a Referer or logged by a proxy). Kept
//           only as sha256; checked in constant time. A #k join skips the typed-code limits.
//
// Pure; node:crypto only (server side).
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'

export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export const ROOM_CODE_LENGTH = 6
export const LINK_SECRET_BYTES = 16
const LINK_SECRET = /^[A-Za-z0-9_-]{22}$/
const HASH = /^[0-9a-f]{64}$/

const isKey = (value) => (typeof value === 'string' && value.length > 0) || Buffer.isBuffer(value)

/** A new room code (stored form, no dash). pick(n) → an integer in [0, n), for tests; crypto by default. */
export function newRoomCode(pick = randomInt) {
  let code = ''
  for (let i = 0; i < ROOM_CODE_LENGTH; i += 1) code += ROOM_CODE_ALPHABET[pick(ROOM_CODE_ALPHABET.length)]
  return code
}

/** The stored form as people see it: K7Q4MZ → K7Q-4MZ. */
export const formatRoomCode = (code) => `${code.slice(0, 3)}-${code.slice(3)}`

/** What someone typed → the stored form, or null. Case, dashes, dots and spaces do not matter. */
export function normalizeRoomCode(input) {
  if (typeof input !== 'string' || input.length > 40) return null
  const code = input.toUpperCase().replace(/[\s._-]/g, '')
  if (code.length !== ROOM_CODE_LENGTH) return null
  for (const ch of code) if (!ROOM_CODE_ALPHABET.includes(ch)) return null
  return code
}

/** The lookup key for a code on this server (hex). Typed input is normalized first; null when it is not a code. */
export function roomCodeHash(serverKey, input) {
  if (!isKey(serverKey)) throw new TypeError('roomCodeHash needs the server key')
  const code = normalizeRoomCode(input)
  return code ? createHmac('sha256', serverKey).update(`room-code-v1:${code}`).digest('hex') : null
}

/** A new link secret (base64url, 22 characters) for the QR's #k. */
export const newLinkSecret = () => randomBytes(LINK_SECRET_BYTES).toString('base64url')

/** What is stored for a link secret: sha256 hex. */
export function linkSecretHash(secret) {
  if (typeof secret !== 'string' || !LINK_SECRET.test(secret)) throw new TypeError('linkSecretHash needs a link secret')
  return createHash('sha256').update(secret).digest('hex')
}

/** Whether a sent #k matches the stored hash. Constant time over the digests; false for anything malformed. */
export function linkSecretMatches(sent, storedHash) {
  if (typeof storedHash !== 'string' || !HASH.test(storedHash)) return false
  const ok = typeof sent === 'string' && LINK_SECRET.test(sent)
  // Hash something either way, so a malformed secret takes as long as a wrong one.
  const digest = createHash('sha256').update(ok ? sent : '').digest()
  return timingSafeEqual(digest, Buffer.from(storedHash, 'hex')) && ok
}
