// A seat token: what a phone holds after it joins a room. It can answer in its own room and nothing else.
//
// - Key: seatKey = HKDF-SHA256(ikm = the server's key, salt 'slatebox-rooms', info 'seat-token-v1', 32 bytes): its
//   own key (the relay-token.mjs pattern), so a seat token is never a relay token and the other way round.
// - Token: base64url(JSON {v: 1, room, seat, scopes: ['respond'], exp, n}) + '.' + base64url(HMAC-SHA256(seatKey,
//   that payload)). exp is unix seconds, 20 minutes out; the feed renews it quietly. It carries no slate id and no
//   name.
// - Ending the room or removing the seat blocks the token at its next request: every write still checks the room's
//   status and the seat record. The token alone only says who is asking.
//
// A token is a credential: never log one. Pure; node:crypto only (server side).
import { createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto'

export const SEAT_TOKEN_VERSION = 1
export const SEAT_TOKEN_TTL_SECONDS = 20 * 60
export const SEAT_TOKEN_SKEW_SECONDS = 30
export const SEAT_SCOPES = Object.freeze(['respond'])
const SALT = 'slatebox-rooms'
const INFO = 'seat-token-v1'
const ID = /^[A-Za-z0-9_-]{1,64}$/

const isKey = (value) => (typeof value === 'string' && value.length > 0) || Buffer.isBuffer(value)
const b64url = (buffer) => Buffer.from(buffer).toString('base64url')

/** The key seat tokens are signed with, derived from the server's key. */
export function seatTokenKey(serverKey) {
  if (!isKey(serverKey)) throw new TypeError('seatTokenKey needs the server key')
  const ikm = Buffer.isBuffer(serverKey) ? serverKey : Buffer.from(serverKey, 'utf8')
  return Buffer.from(hkdfSync('sha256', ikm, Buffer.from(SALT, 'utf8'), Buffer.from(INFO, 'utf8'), 32))
}

const signPayload = (key, payload) => b64url(createHmac('sha256', key).update(payload).digest())

/** A seat token for one seat in one room. Returns { token, exp } (exp in unix seconds). */
export function signSeatToken({ serverKey, room, seat, now = Date.now(), ttlSeconds = SEAT_TOKEN_TTL_SECONDS, nonce } = {}) {
  if (typeof room !== 'string' || !ID.test(room)) throw new TypeError('signSeatToken needs the room id')
  if (typeof seat !== 'string' || !ID.test(seat)) throw new TypeError('signSeatToken needs the seat id')
  const ttl = Number.isFinite(ttlSeconds) && ttlSeconds > 0 ? Math.min(Math.floor(ttlSeconds), SEAT_TOKEN_TTL_SECONDS) : SEAT_TOKEN_TTL_SECONDS
  const exp = Math.floor(now / 1000) + ttl
  const n = typeof nonce === 'string' && nonce ? nonce : b64url(randomBytes(9))
  const payload = b64url(JSON.stringify({ v: SEAT_TOKEN_VERSION, room, seat, scopes: [...SEAT_SCOPES], exp, n }))
  return { token: `${payload}.${signPayload(seatTokenKey(serverKey), payload)}`, exp }
}

function readClaims(token) {
  if (typeof token !== 'string' || token.length > 1024) return null
  const parts = token.split('.')
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null
  try {
    const claims = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'))
    return claims && typeof claims === 'object' && !Array.isArray(claims) ? claims : null
  } catch {
    return null
  }
}

/**
 * The check every room request makes: the signature (constant time), the version, exp not past (30 s skew), and
 * the room the request is for. Returns { room, seat, scopes, exp } or null.
 */
export function verifySeatToken(token, { serverKey, room, now = Date.now(), skewSeconds = SEAT_TOKEN_SKEW_SECONDS } = {}) {
  if (!isKey(serverKey) || typeof room !== 'string' || !room) return null
  const claims = readClaims(token)
  if (!claims || claims.v !== SEAT_TOKEN_VERSION) return null
  if (typeof claims.room !== 'string' || !ID.test(claims.room) || typeof claims.seat !== 'string' || !ID.test(claims.seat)) return null
  if (!Number.isFinite(claims.exp)) return null
  if (!Array.isArray(claims.scopes) || claims.scopes.length !== SEAT_SCOPES.length || claims.scopes.some((s, i) => s !== SEAT_SCOPES[i])) return null
  const [payload, signature] = token.split('.')
  const expected = Buffer.from(signPayload(seatTokenKey(serverKey), payload))
  const sent = Buffer.from(signature)
  if (expected.length !== sent.length || !timingSafeEqual(expected, sent)) return null
  if (claims.exp + skewSeconds < Math.floor(now / 1000)) return null
  if (claims.room !== room) return null
  return { room: claims.room, seat: claims.seat, scopes: [...SEAT_SCOPES], exp: claims.exp }
}

/** A fresh token for the same seat, from a token that still verifies (the feed calls this). Null otherwise. */
export function renewSeatToken(token, { serverKey, room, now = Date.now() } = {}) {
  const claims = verifySeatToken(token, { serverKey, room, now })
  if (!claims) return null
  return signSeatToken({ serverKey, room: claims.room, seat: claims.seat, now })
}
