// The issuer's Ed25519 signing keys for certificates (Open Badges 3.0 credentials), as Multikeys:
// publicKeyMultibase z6Mk… (multicodec ed25519-pub, base58btc) and secretKeyMultibase z3u2…
// (ed25519-priv, the 32-byte seed). Pure node:crypto, no packages, so the owner's key script runs
// anywhere Node runs.
//
// A key ring holds one current key (the only one that signs) and the public halves of retired keys,
// which stay published in the DID document so that certificates signed before a rotation still check.
// The private key never leaves the ring: it lives in a closure as a KeyObject, the ring's own fields
// are public only, and toJSON / inspect print the public view. Nothing here logs.
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign as edSign } from 'node:crypto'
import { inspect } from 'node:util'

const PUB_HEADER = Buffer.from([0xed, 0x01])
const PRIV_HEADER = Buffer.from([0x80, 0x26])
const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
// DER prefixes of a raw Ed25519 key (RFC 8410): PKCS#8 for the seed, SPKI for the public key.
const PKCS8_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex')
const SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex')
const KEY_ID = /^[A-Za-z0-9._-]{1,64}$/
const DAY = 86_400_000
export const ROTATE_AFTER_DAYS = 365

export function base58btc(bytes) {
  let n = BigInt('0x' + (Buffer.from(bytes).toString('hex') || '0'))
  let out = ''
  while (n > 0n) {
    out = ALPHABET[Number(n % 58n)] + out
    n /= 58n
  }
  for (const byte of bytes) {
    if (byte !== 0) break
    out = '1' + out
  }
  return out
}

export function fromBase58btc(text) {
  let n = 0n
  for (const char of text) {
    const value = ALPHABET.indexOf(char)
    if (value < 0) throw new Error('Not base58btc.')
    n = n * 58n + BigInt(value)
  }
  let hex = n === 0n ? '' : n.toString(16)
  if (hex.length % 2) hex = '0' + hex
  const zeros = text.match(/^1*/)[0].length
  return Buffer.concat([Buffer.alloc(zeros), Buffer.from(hex, 'hex')])
}

function decodeMultikey(value, header, what) {
  if (typeof value !== 'string' || !value.startsWith('z')) throw new Error(`The ${what} is not a multibase (z…) value.`)
  const bytes = fromBase58btc(value.slice(1))
  if (bytes.length !== 34 || !bytes.subarray(0, 2).equals(header)) throw new Error(`The ${what} is not an Ed25519 Multikey.`)
  return bytes.subarray(2)
}

export const publicKeyMultibaseOf = (raw) => 'z' + base58btc(Buffer.concat([PUB_HEADER, raw]))
export const publicKeyBytes = (publicKeyMultibase) => decodeMultikey(publicKeyMultibase, PUB_HEADER, 'public key')

/** The key's fingerprint people compare by eye: SHA-256 of the raw public key, in groups of four. */
export function fingerprint(publicKeyMultibase) {
  const hex = createHash('sha256').update(publicKeyBytes(publicKeyMultibase)).digest('hex').slice(0, 32)
  return hex.match(/.{4}/g).join(':')
}

const privateKeyObject = (seed) => createPrivateKey({ key: Buffer.concat([PKCS8_PREFIX, seed]), format: 'der', type: 'pkcs8' })
const rawPublic = (keyObject) => createPublicKey(keyObject).export({ format: 'der', type: 'spki' }).subarray(SPKI_PREFIX.length)

/** A new key: { id, publicKeyMultibase, secretKeyMultibase, created }. Only the key script and the self-hosted key store call this. */
export function generateIssuerKey({ id, now = new Date() } = {}) {
  const keyId = id || `key-${now.toISOString().slice(0, 10)}`
  if (!KEY_ID.test(keyId)) throw new Error('A key id is letters, digits, dot, dash and underscore.')
  const { privateKey } = generateKeyPairSync('ed25519')
  const seed = privateKey.export({ format: 'der', type: 'pkcs8' }).subarray(PKCS8_PREFIX.length)
  return {
    id: keyId,
    publicKeyMultibase: publicKeyMultibaseOf(rawPublic(privateKey)),
    secretKeyMultibase: 'z' + base58btc(Buffer.concat([PRIV_HEADER, seed])),
    created: now.toISOString(),
  }
}

function publicEntry(entry, what) {
  if (!entry || typeof entry !== 'object') throw new Error(`The ${what} is missing.`)
  if (typeof entry.id !== 'string' || !KEY_ID.test(entry.id)) throw new Error(`The ${what} needs an id (letters, digits, dot, dash, underscore).`)
  publicKeyBytes(entry.publicKeyMultibase)
  const row = { id: entry.id, publicKeyMultibase: entry.publicKeyMultibase }
  if (entry.created) row.created = new Date(entry.created).toISOString()
  if (entry.retired) row.retired = new Date(entry.retired).toISOString()
  return row
}

/**
 * A key ring from a current key ({ id, secretKeyMultibase, publicKeyMultibase?, created? }) and the
 * public halves of retired keys ([{ id, publicKeyMultibase, retired }]). Refuses a secret that does
 * not match its public key, and two keys with one id.
 */
export function createKeyRing({ current, retired = [] }) {
  if (!current || typeof current !== 'object') throw new Error('There is no current signing key.')
  const seed = decodeMultikey(current.secretKeyMultibase, PRIV_HEADER, 'secret key')
  const keyObject = privateKeyObject(seed)
  const publicKeyMultibase = publicKeyMultibaseOf(rawPublic(keyObject))
  if (current.publicKeyMultibase && current.publicKeyMultibase !== publicKeyMultibase) throw new Error('The signing key\'s public half does not match its secret.')
  const head = publicEntry({ ...current, publicKeyMultibase }, 'current key')
  const old = (Array.isArray(retired) ? retired : []).map((entry) => publicEntry(entry, 'retired key'))
  const ids = new Set([head.id])
  for (const entry of old) {
    if (ids.has(entry.id)) throw new Error(`Two keys have the id ${entry.id}.`)
    ids.add(entry.id)
  }
  const view = Object.freeze({ current: Object.freeze(head), retired: Object.freeze(old.map(Object.freeze)) })
  const ring = {
    current: view.current,
    retired: view.retired,
    /** Every public key the DID document lists, the current one first. */
    publicKeys: () => [view.current, ...view.retired],
    /** Whether the current key is due for its yearly rotation. */
    due: (now = Date.now()) => Boolean(view.current.created) && now - Date.parse(view.current.created) >= ROTATE_AFTER_DAYS * DAY,
    /** A data-integrity signer for the current key, its verification method id under the issuer's DID. */
    signer: (did) => ({
      id: `${did}#${view.current.id}`,
      algorithm: 'Ed25519',
      sign: async ({ data }) => new Uint8Array(edSign(null, Buffer.from(data), keyObject)),
    }),
    toJSON: () => view,
    [inspect.custom]: () => `KeyRing(${[view.current, ...view.retired].map((k) => k.id).join(', ')})`,
  }
  return Object.freeze(ring)
}

/**
 * The ring Slatebox Cloud signs with, from its sealed server-side secret: the environment's
 * SLATEBOX_CREDENTIAL_SIGNING_KEY (the key script's JSON) wins, else settings.credentials.signingKey.
 * Retired public keys come from settings.credentials.retiredKeys. Null when no key is configured.
 */
export function keyRingFromConfig({ settings, env = process.env } = {}) {
  const config = settings?.credentials || {}
  let current = config.signingKey || null
  const fromEnv = env?.SLATEBOX_CREDENTIAL_SIGNING_KEY
  if (typeof fromEnv === 'string' && fromEnv.trim()) {
    try {
      current = JSON.parse(fromEnv)
    } catch {
      throw new Error('SLATEBOX_CREDENTIAL_SIGNING_KEY is not the key script\'s JSON.')
    }
  }
  if (!current) return null
  return createKeyRing({ current, retired: config.retiredKeys || [] })
}

/** The next ring after a rotation: a new current key, the old one's public half retired as of now. */
export function rotateKeys({ current, retired = [] }, { now = new Date(), id } = {}) {
  const ring = createKeyRing({ current, retired })
  let next = generateIssuerKey({ id, now })
  if (next.id === ring.current.id || ring.retired.some((k) => k.id === next.id)) next = generateIssuerKey({ id: `${next.id}-${Date.now().toString(36)}`, now })
  return { current: next, retired: [{ ...ring.current, retired: now.toISOString() }, ...ring.retired] }
}
