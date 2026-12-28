// An attached file as it waits in the file store: sealed (AES-256-GCM) with a key of its own, which is only in its row in
// the database. The store may hand a file to whoever knows its address (a public bucket on Cloud, /files/ on a server of
// one's own); what it holds here tells them nothing, and is nothing any more once the row is gone. Pure.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

const IV = 12
const TAG = 16

export const newSecret = () => randomBytes(32).toString('base64')

export function seal(bytes, secret) {
  const iv = randomBytes(IV)
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(secret, 'base64'), iv)
  const body = cipher.update(bytes)
  cipher.final()
  return Buffer.concat([iv, cipher.getAuthTag(), body])
}

/** The bytes again, or null when they are not the ones sealed with this secret. */
export function unseal(sealed, secret) {
  try {
    const cipher = createDecipheriv('aes-256-gcm', Buffer.from(secret, 'base64'), sealed.subarray(0, IV), { authTagLength: TAG })
    cipher.setAuthTag(sealed.subarray(IV, IV + TAG))
    const bytes = cipher.update(sealed.subarray(IV + TAG))
    cipher.final()
    return bytes
  } catch {
    return null
  }
}
export const SEALED_MORE = IV + TAG
