// The tool's own signing key: an RSA key pair made on this server the first time LTI is used (so
// every self-hosted install has its own), its private half sealed at rest like other secrets
// (AES-256-GCM under SLATEBOX_KEY_ENCRYPTION_KEY, metering/vault.mjs), its public half served at
// /lti/jwks. An LMS checks Deep Linking responses and service-token requests against it.
//
// A stored key: { _id: kid, alg: 'RS256', publicJwk, cipher, createdAt, retiredAt? }. A retired key
// stays published for a day so responses signed just before a rotation still check.
// Pure: no Meteor. jose comes through sso/native.cjs (ESM subpaths Meteor's loader cannot resolve).
import native from '../sso/native.cjs'
import { open, seal } from '../metering/vault.mjs'

const { jose } = native
export const ALG = 'RS256'
export const RETIRED_KEEP_MS = 24 * 60 * 60 * 1000
export const NO_KEY = 'LTI needs SLATEBOX_KEY_ENCRYPTION_KEY on this server: it seals the tool\'s signing key.'

// The vault binds a cipher to its owner: a sealed key copied to another record does not open.
const ownerOf = (kid) => ({ ownerType: 'lti', ownerId: 'tool', provider: kid })

export async function makeToolKey({ master, now = Date.now() }) {
  if (!master) throw new Error(NO_KEY)
  const { publicKey, privateKey } = await jose.generateKeyPair(ALG, { modulusLength: 2048, extractable: true })
  const publicJwk = await jose.exportJWK(publicKey)
  const kid = await jose.calculateJwkThumbprint(publicJwk)
  const privateJwk = await jose.exportJWK(privateKey)
  return {
    _id: kid,
    alg: ALG,
    publicJwk: { ...publicJwk, kid, alg: ALG, use: 'sig' },
    cipher: seal({ master, owner: ownerOf(kid), plaintext: JSON.stringify(privateJwk) }),
    createdAt: new Date(now),
  }
}

/** The private key of a stored key, ready to sign with: { kid, key }. */
export async function openToolKey({ master, doc }) {
  const jwk = JSON.parse(open({ master, owner: ownerOf(doc._id), cipher: doc.cipher }))
  return { kid: doc._id, key: await jose.importJWK(jwk, ALG) }
}

/** The JSON Web Key Set /lti/jwks serves: the live key and any retired in the last day. */
export function publicKeySet(docs, now = Date.now()) {
  const keys = (docs || [])
    .filter((doc) => doc?.publicJwk && (!doc.retiredAt || now - new Date(doc.retiredAt).getTime() < RETIRED_KEEP_MS))
    .map((doc) => {
      const { kty, n, e, kid, alg, use } = doc.publicJwk
      return { kty, n, e, kid, alg, use }
    })
  return { keys }
}

/** The key that signs now: the newest one not retired. */
export const liveKey = (docs) => (docs || []).filter((doc) => !doc.retiredAt).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0] || null

/** Signs a JWT with the tool's key (header kid and typ JWT). */
export async function signJwt(payload, { kid, key }) {
  return new jose.SignJWT(payload).setProtectedHeader({ alg: ALG, kid, typ: 'JWT' }).sign(key)
}
