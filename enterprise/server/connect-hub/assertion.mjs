// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Checks the assertion every paired install sends as its bearer (web/app/server/cloud-connect/
// identity.mjs mint): a compact EdDSA JWS signed by the install's own key, so Cloud stores no secret
// it could leak, only the public key. It must name this install (iss = sub = kid), Cloud (aud), the
// method (htm) and the URL without its query (htu), carry the SHA-256 of the exact body (bh; only the
// model relay may leave it out: its body is built by the install's openai-chat adapter after the key),
// live at most 60 s (with 30 s of clock skew), and be used once (jti, kept 2 minutes).
// Anyone can name a server in an unsigned header, so nothing unproven ever counts against the server:
// bad signatures are counted against the address they came from (a hash of it), and past
// badSignaturesPerMinutePerAddress that address waits a minute (429); three times in an hour tell
// staff (alert). A reused jti (validly signed) is refused with 401 and locks nothing out.
import { createHash } from 'node:crypto'
import { verifyJws, peekJws, bodyHash } from '/server/cloud-connect/crypto.mjs'
import { CONNECT_LIMITS } from '/imports/api/common/connect-protocol.mjs'
import { HubError } from './store.mjs'

const ID = /^ci_[A-Za-z0-9]{20,40}$/
const bad = (message = 'The request is not signed by a paired server.') => new HubError(401, 'bad_assertion', message)
const urlOf = (href) => {
  try {
    const url = new URL(href)
    return url.origin + url.pathname
  } catch {
    return null
  }
}

/**
 * @param {object} deps
 * @param {{ get: (id: string) => Promise<object|null> }} deps.installs   the installs table
 * @param {ReturnType<import('./store.mjs').memoryTable>} deps.seen      the jti rows (single use)
 * @param {{ take: (key, limit, windowMs) => Promise<{ allowed: boolean }> }} deps.counter  device.mjs window counter
 * @param {() => string} deps.origin   Cloud's own origin (the audience)
 */
export function createAssertionVerifier({ installs, seen, counter, origin, alert = () => {}, pepper = 'slatebox-connect', now = Date.now }) {
  const addressKey = (address) => createHash('sha256').update(`${pepper}:${address || 'unknown'}`).digest('hex').slice(0, 32)
  // A bad signature from this address: counted; past the limit the address waits (and staff hear of it).
  async function badSignature(address) {
    const key = addressKey(address)
    const taken = await counter.take(`connect-badsig:${key}`, CONNECT_LIMITS.badSignaturesPerMinutePerAddress, 60_000)
    if (taken.allowed) return
    const counted = await counter.take(`connect-badsig-alerts:${key}`, CONNECT_LIMITS.alertAfterLockouts - 1, 60 * 60_000)
    if (!counted.allowed) alert({ kind: 'connect_bad_signatures', address: key })
    throw new HubError(429, 'rate_limited', 'Too many bad requests from this address. Wait a minute.', { retryAfter: taken.retryAfter || 60 })
  }

  /**
   * → { install, payload } or throws HubError.
   * @param {{ authorization?: string, method: string, url: string, rawBody?: Buffer|string, bodyOptional?: boolean, address?: string }} request
   *   address: the caller's address (bad signatures are counted against it)
   */
  async function verify({ authorization, method, url, rawBody = '', bodyOptional = false, address = null }) {
    const match = typeof authorization === 'string' ? /^Bearer ([A-Za-z0-9_.-]{20,4096})$/.exec(authorization.trim()) : null
    if (!match) throw bad()
    const token = match[1]
    const peeked = peekJws(token)
    const installId = peeked?.payload?.iss
    if (!peeked || typeof installId !== 'string' || !ID.test(installId) || peeked.payload.sub !== installId || (peeked.header.kid && peeked.header.kid !== installId)) throw bad()
    const install = await installs.get(installId)
    if (!install) throw bad()
    if (install.status === 'revoked' || install.status === 'expired') throw new HubError(401, 'install_revoked', 'This server was removed from Slatebox Cloud.', { removedAt: install.removedAt || null })
    if (install.status === 'suspended') throw new HubError(403, 'install_suspended', 'Slatebox Cloud has paused this server.')
    let payload
    try {
      payload = verifyJws(token, install.signJwk)
    } catch {
      await badSignature(address)
      throw bad('The request\'s signature does not check out.')
    }
    const t = Math.floor(now() / 1000)
    const skew = CONNECT_LIMITS.clockSkewSeconds
    if (payload.aud !== origin()) throw bad('The request is meant for another server.')
    if (String(payload.htm || '').toUpperCase() !== String(method).toUpperCase() || !urlOf(url) || urlOf(payload.htu) !== urlOf(url)) throw bad('The request does not match what was signed.')
    if (!Number.isInteger(payload.iat) || !Number.isInteger(payload.exp) || payload.exp - payload.iat > CONNECT_LIMITS.assertionSeconds || payload.iat > t + skew || payload.exp < t - skew) throw bad('The request\'s signature has expired.')
    if (payload.bh === undefined ? !bodyOptional : payload.bh !== bodyHash(rawBody)) throw bad('The request body does not match what was signed.')
    if (typeof payload.jti !== 'string' || payload.jti.length < 8 || payload.jti.length > 80) throw bad()
    const fresh = await seen.insert({ _id: `jti:${installId}:${payload.jti}`, expiresAt: new Date(now() + CONNECT_LIMITS.jtiTtlMs) })
    if (!fresh) throw new HubError(401, 'replay', 'This request was already used. Sign each request, and each retry, afresh.')
    return { install, payload }
  }

  return { verify }
}
