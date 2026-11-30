// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The grant ledger (connectGrants): one row per vendor account a person on a paired install connected
// through Slatebox's registered app. Split key: the vendor's refresh token is sealed with
// AES-256-GCM under HKDF(Cloud's key, salt = grantKey, info = grantId), where grantKey is 32 random
// bytes handed to the install (sealed to its box key) and never stored here. Cloud alone cannot open
// a grant at rest; the install alone holds no refresh token. Each renewal and revocation carries the
// grantKey, which is dropped when the request ends (so Cloud sees the refresh token during that request). No access token is ever kept here.
//   status  active | needs_sign_in (the vendor refused a renewal) | revoked
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto'
import { HubError } from './store.mjs'

const INFO = 'slatebox-connect-grant:'
const keyFor = (kek, grantKey, grantId) => Buffer.from(hkdfSync('sha256', kek, Buffer.from(String(grantKey), 'base64url'), Buffer.from(INFO + grantId), 32))

export function sealRefresh({ kek, grantId, grantKey, refreshToken }) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', keyFor(kek, grantKey, grantId), iv)
  cipher.setAAD(Buffer.from(grantId))
  const data = Buffer.concat([cipher.update(String(refreshToken), 'utf8'), cipher.final()])
  return { v: 1, iv: iv.toString('base64url'), tag: cipher.getAuthTag().toString('base64url'), data: data.toString('base64url') }
}

export function openRefresh({ kek, grantId, grantKey, sealed }) {
  if (sealed?.v !== 1 || typeof grantKey !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(grantKey)) throw new HubError(403, 'bad_grant_key', 'That grant does not open.')
  try {
    const decipher = createDecipheriv('aes-256-gcm', keyFor(kek, grantKey, grantId), Buffer.from(sealed.iv, 'base64url'))
    decipher.setAAD(Buffer.from(grantId))
    decipher.setAuthTag(Buffer.from(sealed.tag, 'base64url'))
    return Buffer.concat([decipher.update(Buffer.from(sealed.data, 'base64url')), decipher.final()]).toString('utf8')
  } catch {
    throw new HubError(403, 'bad_grant_key', 'That grant does not open.')
  }
}

const GRANT_ID = /^cg_[A-Za-z0-9_-]{16,40}$/
export const isGrantId = (id) => typeof id === 'string' && GRANT_ID.test(id)

/**
 * @param {object} deps
 * @param {ReturnType<import('./store.mjs').memoryTable>} deps.rows   connectGrants
 * @param {Buffer} deps.kek   Cloud's key (from SLATEBOX_KEY_ENCRYPTION_KEY), never the install's
 */
export function createGrants({ rows, kek, now = Date.now, random = randomBytes }) {
  if (!kek) throw new Error('connect-hub: grants need Cloud\'s key encryption key')

  async function issue({ installId, subject, vendor, resource, vendorAccountId = null, scopes = [], refreshToken }) {
    const grantId = 'cg_' + random(18).toString('base64url')
    const grantKey = random(32).toString('base64url')
    await rows.insert({
      _id: grantId, installId, subject, vendor, resource, vendorAccountId, scopes: [...scopes],
      sealedRefresh: sealRefresh({ kek, grantId, grantKey, refreshToken }),
      status: 'active', createdAt: now(), renewedAt: null,
    })
    return { grantId, grantKey }
  }

  /** The grant and its refresh token, for this install only. The grantKey is used here and dropped. */
  async function open({ grantId, installId, grantKey }) {
    if (!isGrantId(grantId)) throw new HubError(404, 'grant_not_found', 'There is no such connection.')
    const doc = await rows.get(grantId)
    if (!doc || doc.installId !== installId) throw new HubError(404, 'grant_not_found', 'There is no such connection.')
    if (doc.status === 'revoked' || !doc.sealedRefresh) throw new HubError(404, 'grant_not_found', 'That connection was removed.')
    if (doc.status === 'needs_sign_in') throw new HubError(409, 'invalid_grant', 'Connect this account again.')
    return { doc, refreshToken: openRefresh({ kek, grantId, grantKey, sealed: doc.sealedRefresh }) }
  }

  const rotate = ({ grantId, grantKey, refreshToken }) => rows.set(grantId, { sealedRefresh: sealRefresh({ kek, grantId, grantKey, refreshToken }), renewedAt: now() }, { status: 'active' })
  const needsSignIn = async (grantId) => {
    await rows.set(grantId, { status: 'needs_sign_in' })
    await rows.unset(grantId, ['sealedRefresh'])
  }
  async function forget(grantId, reason = 'revoked') {
    await rows.set(grantId, { status: 'revoked', revokedAt: now(), reason })
    await rows.unset(grantId, ['sealedRefresh'])
  }
  /** Every sealed refresh token of an install goes (removed or expired). → how many grants. */
  async function wipeInstall(installId) {
    const docs = await rows.list({ installId })
    for (const doc of docs) await forget(doc._id, 'install_removed')
    return docs.filter((doc) => doc.status !== 'revoked').length
  }
  async function wipeSubject(installId, subject) {
    const docs = (await rows.list({ installId, subject })).filter((doc) => doc.status !== 'revoked')
    for (const doc of docs) await forget(doc._id, 'subject_removed')
    return docs.length
  }
  const countActive = (match) => rows.count({ ...match, status: 'active' })
  async function countsByVendor(installId) {
    const out = {}
    for (const doc of await rows.list({ installId, status: 'active' })) out[doc.vendor] = (out[doc.vendor] || 0) + 1
    return out
  }
  return { issue, open, rotate, needsSignIn, forget, wipeInstall, wipeSubject, countActive, countsByVendor, get: (id) => rows.get(id) }
}
