// The collaboration relay's room token (v2). collaborators.init hands one to each viewer of a
// slate it may read; the relay (the Slatebox fork of y-websocket, src/auth) checks it when a socket
// connects.
//
// - Key: relayKey = HKDF-SHA256(ikm = the org's secretKey, salt 'slatebox-relay', info
//   'room-token-v1', 32 bytes). The relay already holds the secretKey for the publicKey
//   (API_KEYS, or the organization's record), so no new secret is shared.
// - Token: base64url(JSON {v: 2, pk, room, role, exp, n, s?, i, e?}) + '.' + base64url(HMAC-SHA256(relayKey,
//   that base64url payload)). room is the slate's own id (the engine's options.id) from the
//   server's record, role 'read' or 'write', exp unix seconds, n a random nonce, i when it was
//   issued, e the environment: the relay gives each its own rooms, so one relay can serve several.
//
// A token is a credential: never log one (scripts/relay-token.test.mjs checks the methods do not).
import { createHash, createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto'

export const RELAY_TOKEN_VERSION = 2
export const RELAY_TOKEN_TTL_SECONDS = 15 * 60
export const RELAY_TOKEN_SKEW_SECONDS = 60
// The canvas's tokens also carry a short limit (`s`), which its page renews well before: the relay holds a connection
// past it only while no app server speaks to it (relay-control.mjs). A relay that does not know `s` goes by `exp`.
// The engine asks two minutes before the end it is given, so three minutes is a renewal a minute.
export const RELAY_TOKEN_SHORT_SECONDS = 3 * 60
export const RELAY_ROLES = Object.freeze(['read', 'write'])
const SALT = 'slatebox-relay'
const INFO = 'room-token-v1'

const isKey = (value) => typeof value === 'string' && value.length > 0
const b64url = (buffer) => Buffer.from(buffer).toString('base64url')

/** The key the relay token is signed with, derived from the org's API secret. */
export function relayKey(secretKey) {
  if (!isKey(secretKey)) throw new TypeError('relayKey needs the API secret key')
  return Buffer.from(hkdfSync('sha256', Buffer.from(secretKey, 'utf8'), Buffer.from(SALT, 'utf8'), Buffer.from(INFO, 'utf8'), 32))
}

const PRODUCTION = 'https://app.slatebox.com'
const originOf = (url) => { try { return new URL(url).origin } catch { return null } }

/**
 * The environment the relay keeps this server's rooms under, and what is wrong with how it is set.
 *   { name: null }   the main one, whose rooms go by the slate's id alone: a self-hosted install, and 'prod' at its own address
 *   { name }         any other, with the server's own address in it: two servers share rooms only at the same address
 *   problem          'missing' (settings.public.env is not set) or 'prod-elsewhere' ('prod' at another address)
 * The address is ROOT_URL, which each deployment sets for itself; settings can be a copy of another's.
 */
export function relayEnvironment(settings, rootUrl = process.env.ROOT_URL) {
  const env = settings?.public?.env
  if (env === 'selfhost') return { name: null, problem: null }
  const origin = originOf(rootUrl)
  if (env === 'prod' && (!origin || origin === PRODUCTION)) return { name: null, problem: null }
  const problem = !isKey(env) ? 'missing' : env === 'prod' ? 'prod-elsewhere' : null
  const own = origin ? createHash('sha256').update(origin).digest('hex').slice(0, 8) : null
  const word = (isKey(env) ? env : 'unnamed').replace(/[^a-z0-9-]/gi, '-').slice(0, 23)
  return { name: own ? `${word}-${own}` : `${word}${problem === null ? '' : '-here'}`.slice(0, 32), problem }
}
export const environmentOf = (settings, rootUrl) => relayEnvironment(settings, rootUrl).name

/** What the server says at start about it, or null when all is well. */
export function environmentNotice(settings, rootUrl) {
  const { name, problem } = relayEnvironment(settings, rootUrl)
  if (!problem || !settings?.slateboxAPI?.publicKey) return null
  return `${problem === 'missing' ? 'settings.public.env is not set' : `settings.public.env is "prod" at an address other than ${PRODUCTION}`}, ` +
    `so this server's live rooms are its own ("${name}"). Live editing works, and nothing has to be changed.` +
    `${problem === 'missing' ? ' A name in settings.public.env replaces "unnamed".' : ' An install of your own is usually "selfhost".'}`
}

const signPayload = (key, payload) => b64url(createHmac('sha256', key).update(payload).digest())

/**
 * A room token for one slate. room must come from the server's record of the slate, never from a
 * caller. Returns { token, exp } (exp in unix seconds), and with shortSeconds the short limit too: { token, exp, soft }.
 */
export function mintRoomToken({ publicKey, secretKey, room, role, now = Date.now(), ttlSeconds = RELAY_TOKEN_TTL_SECONDS, nonce, shortSeconds = null, env = null } = {}) {
  if (!isKey(publicKey) || !isKey(secretKey)) throw new TypeError('mintRoomToken needs the API key pair')
  if (!isKey(room)) throw new TypeError('mintRoomToken needs the room')
  if (!RELAY_ROLES.includes(role)) throw new TypeError('mintRoomToken role is read or write')
  const ttl = Number.isFinite(ttlSeconds) && ttlSeconds > 0 ? Math.floor(ttlSeconds) : RELAY_TOKEN_TTL_SECONDS
  const exp = Math.floor(now / 1000) + ttl
  const n = isKey(nonce) ? nonce : b64url(randomBytes(12))
  const soft = Number.isFinite(shortSeconds) && shortSeconds > 0 ? Math.min(exp, Math.floor(now / 1000) + Math.floor(shortSeconds)) : null
  const payload = b64url(JSON.stringify({ v: RELAY_TOKEN_VERSION, pk: publicKey, room, role, exp, n, i: Math.floor(now / 1000), ...(soft && { s: soft }), ...(env && { e: env }) }))
  return { token: `${payload}.${signPayload(relayKey(secretKey), payload)}`, exp, ...(soft && { soft }) }
}

/** The payload of a token, unchecked (for reading pk before the secret is looked up). */
export function readRoomToken(token) {
  if (typeof token !== 'string' || token.length > 4096) return null
  const parts = token.split('.')
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null
  try {
    const claims = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'))
    return claims && typeof claims === 'object' ? claims : null
  } catch {
    return null
  }
}

/**
 * The relay's check, kept here so the app's tests prove what it mints is what the relay accepts:
 * the signature (constant time), exp not past (60 s skew) and the room the socket asked for.
 * secretFor(publicKey) returns the org's secretKey or null. Returns the claims or null.
 */
export function verifyRoomToken(token, { room, secretFor, now = Date.now(), skewSeconds = RELAY_TOKEN_SKEW_SECONDS } = {}) {
  const claims = readRoomToken(token)
  if (!claims || claims.v !== RELAY_TOKEN_VERSION || !isKey(claims.pk) || !isKey(claims.room)) return null
  if (!RELAY_ROLES.includes(claims.role) || !Number.isFinite(claims.exp)) return null
  const secretKey = secretFor?.(claims.pk)
  if (!isKey(secretKey)) return null
  const [payload, signature] = token.split('.')
  const expected = Buffer.from(signPayload(relayKey(secretKey), payload))
  const sent = Buffer.from(signature)
  if (expected.length !== sent.length || !timingSafeEqual(expected, sent)) return null
  if (claims.exp + skewSeconds < Math.floor(now / 1000)) return null
  if (claims.room !== room) return null
  return claims
}
