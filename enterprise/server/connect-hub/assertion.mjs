// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Checks the assertion every paired install sends as its bearer (web/app/server/cloud-connect/
// identity.mjs mint): a compact EdDSA JWS signed by the install's own key, so Cloud stores no secret
// it could leak, only the public key. It must name this install (iss = sub = kid), Cloud (aud), the
// method (htm) and the URL without its query (htu), carry the SHA-256 of the exact body (bh; only the
// model relay may leave it out: its body is built by the install's openai-chat adapter after the key),
// live at most 60 s (with 30 s of clock skew), and be used once (jti, kept 2 minutes).
// A bad signature or a reused jti locks the install out for 5 minutes (429); three lockouts in an
// hour tell staff (alert).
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
 * @param {ReturnType<import('./store.mjs').memoryTable>} deps.seen      jti and lockout rows
 * @param {{ take: (key, limit, windowMs) => Promise<{ allowed: boolean }> }} deps.counter  device.mjs window counter
 * @param {() => string} deps.origin   Cloud's own origin (the audience)
 */
export function createAssertionVerifier({ installs, seen, counter, origin, alert = () => {}, now = Date.now }) {
  async function lockout(installId) {
    await seen.set(`lock:${installId}`, { until: now() + CONNECT_LIMITS.lockoutMs, expiresAt: new Date(now() + CONNECT_LIMITS.lockoutMs) })
      || seen.insert({ _id: `lock:${installId}`, until: now() + CONNECT_LIMITS.lockoutMs, expiresAt: new Date(now() + CONNECT_LIMITS.lockoutMs) })
    const counted = await counter.take(`connect-lockouts:${installId}`, CONNECT_LIMITS.alertAfterLockouts - 1, 60 * 60_000)
    if (!counted.allowed) alert({ kind: 'connect_lockouts', installId })
  }

  /**
   * → { install, payload } or throws HubError.
   * @param {{ authorization?: string, method: string, url: string, rawBody?: Buffer|string, bodyOptional?: boolean }} request
   */
  async function verify({ authorization, method, url, rawBody = '', bodyOptional = false }) {
    const match = typeof authorization === 'string' ? /^Bearer ([A-Za-z0-9_.-]{20,4096})$/.exec(authorization.trim()) : null
    if (!match) throw bad()
    const token = match[1]
    const peeked = peekJws(token)
    const installId = peeked?.payload?.iss
    if (!peeked || typeof installId !== 'string' || !ID.test(installId) || peeked.payload.sub !== installId || (peeked.header.kid && peeked.header.kid !== installId)) throw bad()
    const lock = await seen.get(`lock:${installId}`)
    if (lock && lock.until > now()) throw new HubError(429, 'rate_limited', 'Too many bad requests from this server. Wait a few minutes.', { retryAfter: Math.ceil((lock.until - now()) / 1000) })
    const install = await installs.get(installId)
    if (!install) throw bad()
    if (install.status === 'revoked' || install.status === 'expired') throw new HubError(401, 'install_revoked', 'This server was removed from Slatebox Cloud.', { removedAt: install.removedAt || null })
    if (install.status === 'suspended') throw new HubError(403, 'install_suspended', 'Slatebox Cloud has paused this server.')
    let payload
    try {
      payload = verifyJws(token, install.signJwk)
    } catch {
      await lockout(installId)
      throw new HubError(429, 'bad_assertion', 'The request\'s signature does not check out.')
    }
    const t = Math.floor(now() / 1000)
    const skew = CONNECT_LIMITS.clockSkewSeconds
    if (payload.aud !== origin()) throw bad('The request is meant for another server.')
    if (String(payload.htm || '').toUpperCase() !== String(method).toUpperCase() || !urlOf(url) || urlOf(payload.htu) !== urlOf(url)) throw bad('The request does not match what was signed.')
    if (!Number.isInteger(payload.iat) || !Number.isInteger(payload.exp) || payload.exp - payload.iat > CONNECT_LIMITS.assertionSeconds || payload.iat > t + skew || payload.exp < t - skew) throw bad('The request\'s signature has expired.')
    if (payload.bh === undefined ? !bodyOptional : payload.bh !== bodyHash(rawBody)) throw bad('The request body does not match what was signed.')
    if (typeof payload.jti !== 'string' || payload.jti.length < 8 || payload.jti.length > 80) throw bad()
    const fresh = await seen.insert({ _id: `jti:${installId}:${payload.jti}`, expiresAt: new Date(now() + CONNECT_LIMITS.jtiTtlMs) })
    if (!fresh) {
      await lockout(installId)
      throw new HubError(429, 'replay', 'This request was already used.')
    }
    return { install, payload }
  }

  return { verify }
}
