// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Zoom's app context: what the Zoom client says about the panel it opened (Zoom Apps: the
// x-zoom-app-context header, and zoomSdk.getAppContext() in the panel). It is sealed by Zoom with
// AES-256-GCM under SHA-256(the app's client secret), packed as
//   [iv length: 1 byte][iv][aad length: 2 bytes LE][aad][cipher length: 4 bytes LE][cipher][tag: 16 bytes]
// and base64. Opened here it says who and where: { typ ('meeting', 'panel', ...), uid (the Zoom
// user), mid (the meeting's UUID, in a meeting), ts, exp }. Slatebox Live binds the side panel to a
// meeting with it: a context that does not open (tampered, another app's, too old) binds nothing.
// Pure.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'

export const APP_CONTEXT_LIMITS = Object.freeze({ chars: 8192, maxAgeMs: 10 * 60_000, tag: 16 })

const keyOf = (clientSecret) => createHash('sha256').update(String(clientSecret)).digest()
const ID = /^[A-Za-z0-9_+/=.-]{1,128}$/

function unpack(context) {
  let buf = Buffer.from(String(context).replace(/-/g, '+').replace(/_/g, '/'), 'base64')
  const take = (n) => {
    if (n < 0 || buf.length < n) throw new Error('short')
    const out = buf.subarray(0, n)
    buf = buf.subarray(n)
    return out
  }
  const ivLength = take(1).readUInt8(0)
  if (ivLength < 12 || ivLength > 32) throw new Error('iv')
  const iv = take(ivLength)
  const aad = take(take(2).readUInt16LE(0))
  const cipherLength = take(4).readUInt32LE(0)
  const cipher = take(cipherLength)
  if (buf.length !== APP_CONTEXT_LIMITS.tag) throw new Error('tag')
  return { iv, aad, cipher, tag: buf }
}

/**
 * Opens an app context. → { uid, mid, typ, aid?, ts, exp } | null (anything that does not open,
 * does not say who, or has expired)
 */
export function openAppContext(context, clientSecret, { now = Date.now() } = {}) {
  if (typeof context !== 'string' || !context || context.length > APP_CONTEXT_LIMITS.chars) return null
  if (typeof clientSecret !== 'string' || !clientSecret) return null
  let claims
  try {
    const { iv, aad, cipher, tag } = unpack(context)
    const decipher = createDecipheriv('aes-256-gcm', keyOf(clientSecret), iv)
    decipher.setAuthTag(tag)
    if (aad.length) decipher.setAAD(aad)
    claims = JSON.parse(Buffer.concat([decipher.update(cipher), decipher.final()]).toString('utf8'))
  } catch {
    return null
  }
  if (!claims || typeof claims !== 'object') return null
  const uid = typeof claims.uid === 'string' && ID.test(claims.uid) ? claims.uid : null
  if (!uid) return null
  const mid = typeof claims.mid === 'string' && claims.mid.length <= 128 ? claims.mid : null
  const typ = typeof claims.typ === 'string' ? claims.typ.slice(0, 40) : null
  // Zoom's ts and exp are milliseconds
  const ts = Number(claims.ts)
  const exp = Number(claims.exp)
  if (Number.isFinite(exp) && exp > 0 && exp < now) return null
  if (!Number.isFinite(exp) && Number.isFinite(ts) && now - ts > APP_CONTEXT_LIMITS.maxAgeMs) return null
  const aid = typeof claims.aid === 'string' && ID.test(claims.aid) ? claims.aid : null
  return { uid, mid, typ, ...(aid && { aid }), ts: Number.isFinite(ts) ? ts : null, exp: Number.isFinite(exp) ? exp : null }
}

/** Seals claims as Zoom does (the tests' fixtures). */
export function sealAppContext(claims, clientSecret, { iv = randomBytes(12), aad = Buffer.alloc(0) } = {}) {
  const cipher = createCipheriv('aes-256-gcm', keyOf(clientSecret), iv)
  if (aad.length) cipher.setAAD(aad)
  const body = Buffer.concat([cipher.update(Buffer.from(JSON.stringify(claims))), cipher.final()])
  const tag = cipher.getAuthTag()
  const ivLen = Buffer.from([iv.length])
  const aadLen = Buffer.alloc(2)
  aadLen.writeUInt16LE(aad.length, 0)
  const bodyLen = Buffer.alloc(4)
  bodyLen.writeUInt32LE(body.length, 0)
  return Buffer.concat([ivLen, iv, aadLen, aad, bodyLen, body, tag]).toString('base64')
}
