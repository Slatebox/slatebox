// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The servers paired with a Cloud team (connectInstalls): one row per install, holding its public keys
// and nothing secret. Registered once with the device token its admin's /device approval issued
// (client slatebox-server, scope connect:pair); from then on it signs every request itself.
//   status  active | suspended (staff or the team, reversible) | revoked (removed: keys deleted) |
//           expired (not seen for 90 days: keys deleted)
// Removing a server deletes its public keys and every sealed refresh token at once (grants.wipeInstall),
// so nothing it holds can be renewed again.
// origin is the one base a hand-off may return to, and the address the admin approved on /device (the
// pairing is bound to it and to the signing key). A public address is also checked once, at pairing:
// Cloud asks <origin>/.well-known/slatebox-connect (through its guarded fetch) for the server's keys, and
// marks the address confirmed when they include the key being registered (originVerifiedAt). A private address
// can't be checked from the internet, and works unconfirmed (the consent page says so either way).
import { randomBytes } from 'node:crypto'
import { CONNECT_LIMITS, CONNECT_PATHS, cleanOrigin, privateHost } from '/imports/api/common/connect-protocol.mjs'
import { isPublicJwk, fingerprint } from '/server/cloud-connect/crypto.mjs'
import { HubError } from './store.mjs'

export { cleanOrigin }
export const newInstallId = (random = randomBytes) => 'ci_' + random(18).toString('base64url').replace(/[^A-Za-z0-9]/g, '').slice(0, 24).padEnd(24, '0')

/**
 * Whether the server at a public origin answers with this signing key: → true | false. Never throws;
 * a private address is not checked (false). fetch is Cloud's guarded fetch (no private addresses).
 */
export async function verifyOrigin({ origin, signX, fetch, timeoutMs = 5000 }) {
  if (!fetch || !origin || privateHost(new URL(origin).hostname)) return false
  try {
    const response = await fetch(origin + CONNECT_PATHS.wellKnown, { redirect: 'manual', headers: { accept: 'application/json' }, signal: AbortSignal.timeout(timeoutMs) })
    if (response.status !== 200) return false
    const text = (await response.text()).slice(0, 2048)
    const body = JSON.parse(text)
    return Array.isArray(body?.signingKeys) && body.signingKeys.includes(signX)
  } catch {
    return false
  }
}

export const cleanLabel = (label) => (typeof label === 'string' ? label.replace(/[^\x20-\x7e]/g, '').replace(/\s+/g, ' ').trim().slice(0, 64) : '') || 'Self-hosted Slatebox'
const cleanVersion = (version) => (typeof version === 'string' && /^[\w.+-]{1,40}$/.test(version) ? version : null)

/**
 * @param {object} deps
 * @param {ReturnType<import('./store.mjs').memoryTable>} deps.rows   connectInstalls
 * @param {{ wipeInstall: (installId: string) => Promise<number> }} deps.grants
 * @param {(entry: object) => void} [deps.audit]   the team's activity log
 */
export function createInstalls({ rows, grants, audit = () => {}, onEnd = () => {}, fetch = null, now = Date.now, newId = () => newInstallId() }) {
  const active = (orgId) => rows.count({ orgId, status: ['active', 'suspended'] })

  async function register({ orgId, pairedBy, label, origin, signJwk, boxJwk, version, maxInstalls = CONNECT_LIMITS.installsPerTeam }) {
    if (!isPublicJwk(signJwk, 'Ed25519') || !isPublicJwk(boxJwk, 'X25519')) throw new HubError(400, 'invalid_request', 'Send the server\'s public signing and box keys.')
    const base = cleanOrigin(origin)
    if (!base) throw new HubError(400, 'invalid_request', 'The server\'s address must be https (or http on a private network).')
    if ((await active(orgId)) >= maxInstalls) throw new HubError(409, 'connect_cap', `This team already has ${maxInstalls} servers paired. Remove one first, or ask Slatebox for more.`)
    const verified = await verifyOrigin({ origin: base, signX: signJwk.x, fetch })
    const doc = {
      _id: newId(),
      orgId,
      label: cleanLabel(label),
      origin: base,
      originVerifiedAt: verified ? now() : null,
      signJwk: { kty: 'OKP', crv: 'Ed25519', x: signJwk.x },
      boxJwk: { kty: 'OKP', crv: 'X25519', x: boxJwk.x },
      fingerprint: fingerprint(signJwk),
      status: 'active',
      pairedBy: pairedBy || null,
      pairedAt: now(),
      lastSeenAt: now(),
      version: cleanVersion(version),
      limits: {},
    }
    if (!(await rows.insert(doc))) throw new HubError(409, 'invalid_request', 'Try pairing again.')
    audit({ action: 'connectInstall.paired', orgId, installId: doc._id, label: doc.label })
    return doc
  }

  const get = (id) => rows.get(id)
  const touch = (id) => rows.set(id, { lastSeenAt: now() }, { status: 'active' })

  async function end(id, status, { reason = null, by = null } = {}) {
    const doc = await rows.get(id)
    if (!doc || doc.status === 'revoked' || doc.status === 'expired') return false
    await rows.set(id, { status, removedAt: now(), removedBy: by, reason })
    await rows.unset(id, ['signJwk', 'boxJwk'])
    const wiped = await grants.wipeInstall(id)
    await Promise.resolve(onEnd(id, status)).catch(() => {})
    audit({ action: status === 'expired' ? 'connectInstall.expired' : 'connectInstall.removed', orgId: doc.orgId, installId: id, label: doc.label, count: wiped, reason })
    return true
  }
  const revoke = (id, options) => end(id, 'revoked', options)

  async function suspend(id, { reason = 'staff' } = {}) {
    const doc = await rows.get(id)
    if (!doc || doc.status !== 'active') return false
    await rows.set(id, { status: 'suspended', suspendedAt: now(), reason })
    await Promise.resolve(onEnd(id, 'suspended')).catch(() => {})
    audit({ action: 'connectInstall.suspended', orgId: doc.orgId, installId: id, label: doc.label, reason })
    return true
  }
  async function resume(id) {
    const doc = await rows.get(id)
    if (!doc || doc.status !== 'suspended') return false
    await rows.set(id, { status: 'active', suspendedAt: null, reason: null })
    audit({ action: 'connectInstall.suspended', orgId: doc.orgId, installId: id, label: doc.label, reason: 'resumed' })
    return true
  }

  /** New keys, asked for with the old one (the route has already checked its assertion). */
  async function rotateKeys(id, { signJwk, boxJwk }) {
    if (!isPublicJwk(signJwk, 'Ed25519') || !isPublicJwk(boxJwk, 'X25519')) throw new HubError(400, 'invalid_request', 'Send the new public keys.')
    const doc = await rows.get(id)
    if (!doc || doc.status !== 'active') throw new HubError(401, 'install_revoked', 'This server was removed from Slatebox Cloud.')
    // the address is confirmed again for the new key (the old answer named the old one)
    const verified = await verifyOrigin({ origin: doc.origin, signX: signJwk.x, fetch })
    await rows.set(id, { signJwk: { kty: 'OKP', crv: 'Ed25519', x: signJwk.x }, boxJwk: { kty: 'OKP', crv: 'X25519', x: boxJwk.x }, fingerprint: fingerprint(signJwk), originVerifiedAt: verified ? now() : null, keysRotatedAt: now() })
    audit({ action: 'connectInstall.keysRotated', orgId: doc.orgId, installId: id, label: doc.label })
    return true
  }

  async function setLimits(id, limits) {
    const doc = await rows.get(id)
    if (!doc) return false
    const clean = {}
    for (const key of ['dailyMicros', 'sharePercent', 'streams', 'maxInstalls']) {
      const value = limits?.[key]
      if (value === null) clean[key] = null
      else if (Number.isInteger(value) && value >= 0) clean[key] = key === 'sharePercent' ? Math.min(100, value) : value
    }
    await rows.set(id, { limits: { ...(doc.limits || {}), ...clean } })
    audit({ action: 'connectInstall.limitChanged', orgId: doc.orgId, installId: id, label: doc.label })
    return true
  }

  /** Servers not seen for 90 days end: their keys and sealed refresh tokens go. → how many. */
  async function expireStale() {
    const cutoff = now() - CONNECT_LIMITS.expireAfterDays * 86_400_000
    let n = 0
    for (const doc of await rows.list({ status: ['active', 'suspended'] })) if (doc.lastSeenAt < cutoff && (await end(doc._id, 'expired', { reason: 'not_seen' }))) n += 1
    return n
  }

  const forOrg = (orgId) => rows.list({ orgId })

  return { register, get, touch, revoke, suspend, resume, rotateKeys, setLimits, expireStale, forOrg, activeCount: active }
}
