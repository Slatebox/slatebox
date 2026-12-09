// A sign-up's stable identities, as the growth funnel keeps them (funnel-core.mjs signups): so a person who deletes
// their account and makes a new one with the same address, or the same Google, GitHub or Microsoft account, is one
// sign-up, not two. Only keyed hashes leave this file: HMAC-SHA256 under a key derived from the server's own key
// (SLATEBOX_KEY_ENCRYPTION_KEY), so a row cannot be matched against a list of addresses without that key. No key, no
// hashes: the funnel then counts a sign-up once per account, as it did before.
import { createHmac, hkdfSync } from 'node:crypto'

/** The providers whose account id is a stable identity (social-signin). */
export const SIGNUP_SERVICES = Object.freeze(['google', 'github', 'microsoft'])

/**
 * An account's identities in the clear, for hashing only: 'email:<address, trimmed, lower case>' for each address,
 * and '<service>:<id>' for each provider account. Never stored as they are.
 */
export function signupIdentities(user) {
  const out = new Set()
  for (const entry of Array.isArray(user?.emails) ? user.emails : []) {
    const address = typeof entry?.address === 'string' ? entry.address.trim().toLowerCase() : ''
    if (address.includes('@')) out.add(`email:${address}`)
  }
  for (const service of SIGNUP_SERVICES) {
    const id = user?.services?.[service]?.id
    if ((typeof id === 'string' && id) || (typeof id === 'number' && Number.isFinite(id))) out.add(`${service}:${id}`)
  }
  return [...out]
}

/** (user) → the identities' keyed hashes (32 hex characters each), or [] without the server's key. */
export function createSignupKeys(masterKey) {
  if (!masterKey || masterKey.length < 16) return () => []
  const key = Buffer.from(hkdfSync('sha256', masterKey, Buffer.from('slatebox-growth'), Buffer.from('signup-identity'), 32))
  return (user) => signupIdentities(user).map((identity) => createHmac('sha256', key).update(identity).digest('hex').slice(0, 32))
}
