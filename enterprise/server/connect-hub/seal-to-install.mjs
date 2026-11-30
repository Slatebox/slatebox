// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// What Cloud hands an install after a vendor sign-in or a renewal: sealed to the install's X25519 box
// key (web/app/server/cloud-connect/crypto.mjs sealTo), so only that server opens it. A sign-in's
// hand-off waits here at most 2 minutes under a single-use code: the browser is sent back to the
// install with the code only (never a token in any URL), and the install redeems it with a signed
// request. Taken once, by its own install only; then gone.
import { randomBytes } from 'node:crypto'
import { sealTo } from '/server/cloud-connect/crypto.mjs'
import { CONNECT_LIMITS } from '/imports/api/common/connect-protocol.mjs'

export const sealForInstall = (install, payload) => sealTo(install.boxJwk, JSON.stringify(payload))

const CODE = /^ch_[A-Za-z0-9_-]{32,64}$/
export const isHandoffCode = (code) => typeof code === 'string' && CODE.test(code)

/** @param {{ rows: ReturnType<import('./store.mjs').memoryTable> }} deps   connectHandoffs (TTL on expiresAt) */
export function createHandoffs({ rows, now = Date.now, random = randomBytes }) {
  async function put(installId, sealed) {
    const code = 'ch_' + random(32).toString('base64url')
    await rows.insert({ _id: code, installId, sealed, expiresAt: new Date(now() + CONNECT_LIMITS.handoffMs) })
    return code
  }
  /** The sealed hand-off for this install, once; null when unknown, used, expired or another install's. */
  async function take(code, installId) {
    if (!isHandoffCode(code)) return null
    const doc = await rows.take(code, { installId })
    if (!doc || new Date(doc.expiresAt).getTime() <= now()) return null
    return doc.sealed
  }
  return { put, take }
}
