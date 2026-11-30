// The cryptography of Slatebox Cloud Connect, shared by the install (this directory) and Cloud
// (enterprise/server/connect-hub). Node's own crypto only, no dependency. MIT, pure.
//
//   identity     an Ed25519 signing pair (assertions) and an X25519 pair (sealed hand-offs), made on
//                the install; only the public halves (JWK) ever leave it
//   assertion    a compact JWS, alg EdDSA, minted per request by the install (RFC 7523 style): iss = sub =
//                installId, aud, htm, htu, bh (SHA-256 of the body), jti, iat, exp ≤ 60 s
//   sealed box   to an install's X25519 key: an ephemeral X25519 key, ECDH, HKDF-SHA-256 (salt: both
//                public keys; info names the use), AES-256-GCM. Only the install's private key opens it.
import { createHash, createPrivateKey, createPublicKey, diffieHellman, generateKeyPairSync, hkdfSync, randomBytes, sign as edSign, verify as edVerify, createCipheriv, createDecipheriv } from 'node:crypto'

const b64u = (buffer) => Buffer.from(buffer).toString('base64url')
const fromB64u = (text) => Buffer.from(String(text), 'base64url')

export class ConnectCryptoError extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}

/** A fresh identity: { sign: { publicJwk, privatePem }, box: { publicJwk, privatePem } }. */
export function generateIdentityKeys() {
  const pair = (type) => {
    const { publicKey, privateKey } = generateKeyPairSync(type)
    const jwk = publicKey.export({ format: 'jwk' })
    return { publicJwk: { kty: jwk.kty, crv: jwk.crv, x: jwk.x }, privatePem: privateKey.export({ format: 'pem', type: 'pkcs8' }) }
  }
  return { sign: pair('ed25519'), box: pair('x25519') }
}

/** Whether a value is a public OKP JWK of the curve: { kty: 'OKP', crv, x } and nothing private. */
export function isPublicJwk(jwk, crv) {
  return Boolean(jwk && typeof jwk === 'object' && jwk.kty === 'OKP' && jwk.crv === crv && typeof jwk.x === 'string' && /^[A-Za-z0-9_-]{43}$/.test(jwk.x) && jwk.d === undefined)
}
export const publicKeyOf = (jwk) => createPublicKey({ key: { kty: 'OKP', crv: jwk.crv, x: jwk.x }, format: 'jwk' })

/** A short fingerprint both admins compare: SHA-256 of the signing key, 16 hex digits in groups of four. */
export function fingerprint(signJwk) {
  const hex = createHash('sha256').update(`${signJwk.crv}:${signJwk.x}`).digest('hex').slice(0, 16).toUpperCase()
  return hex.match(/.{4}/g).join('-')
}

/** The body hash an assertion carries (bh): SHA-256, base64url, of the exact bytes sent ('' for none). */
export const bodyHash = (body) => b64u(createHash('sha256').update(body === undefined || body === null ? '' : Buffer.isBuffer(body) ? body : String(body)).digest())

/** A compact JWS (EdDSA) over payload with the private key (PEM or KeyObject). */
export function signJws(payload, privateKey, kid) {
  const key = typeof privateKey === 'string' ? createPrivateKey(privateKey) : privateKey
  const head = b64u(JSON.stringify({ alg: 'EdDSA', typ: 'JWT', ...(kid && { kid }) }))
  const body = b64u(JSON.stringify(payload))
  const signature = edSign(null, Buffer.from(`${head}.${body}`), key)
  return `${head}.${body}.${b64u(signature)}`
}

/** The header and payload of a JWS, unchecked (to find the key it claims). Null when it is not one. */
export function peekJws(token) {
  if (typeof token !== 'string' || token.length > 4096) return null
  const parts = token.split('.')
  if (parts.length !== 3 || parts.some((p) => !/^[A-Za-z0-9_-]+$/.test(p))) return null
  try {
    return { header: JSON.parse(fromB64u(parts[0]).toString('utf8')), payload: JSON.parse(fromB64u(parts[1]).toString('utf8')) }
  } catch {
    return null
  }
}

/** The payload of a JWS whose EdDSA signature checks out against the public JWK; throws otherwise. */
export function verifyJws(token, publicJwk) {
  const peeked = peekJws(token)
  if (!peeked || peeked.header?.alg !== 'EdDSA') throw new ConnectCryptoError('bad_assertion', 'The assertion is not an EdDSA JWS.')
  if (!isPublicJwk(publicJwk, 'Ed25519')) throw new ConnectCryptoError('bad_assertion', 'No signing key to check against.')
  const [head, body, signature] = token.split('.')
  const ok = edVerify(null, Buffer.from(`${head}.${body}`), publicKeyOf(publicJwk), fromB64u(signature))
  if (!ok) throw new ConnectCryptoError('bad_assertion', 'The assertion\'s signature does not check out.')
  return peeked.payload
}

const SEAL_INFO = 'slatebox-connect-seal-v1'
const sealKey = (shared, epkX, recipientX, info) => Buffer.from(hkdfSync('sha256', shared, Buffer.concat([fromB64u(epkX), fromB64u(recipientX)]), Buffer.from(info), 32))

/** Seals plaintext (a string) to an install's X25519 public JWK. → a compact string only that install opens. */
export function sealTo(boxJwk, plaintext, { info = SEAL_INFO } = {}) {
  if (!isPublicJwk(boxJwk, 'X25519')) throw new ConnectCryptoError('bad_key', 'Not an X25519 public key.')
  const eph = generateKeyPairSync('x25519')
  const epk = eph.publicKey.export({ format: 'jwk' }).x
  const shared = diffieHellman({ privateKey: eph.privateKey, publicKey: publicKeyOf(boxJwk) })
  const key = sealKey(shared, epk, boxJwk.x, info)
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  cipher.setAAD(Buffer.from(`${info}:${boxJwk.x}`))
  const data = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()])
  return ['v1', epk, b64u(iv), b64u(cipher.getAuthTag()), b64u(data)].join('.')
}

/** Opens a sealed box with the install's X25519 private key (PEM or KeyObject). Throws when it does not open. */
export function openSealed(boxPrivateKey, sealed, { info = SEAL_INFO } = {}) {
  const parts = typeof sealed === 'string' ? sealed.split('.') : []
  if (parts.length !== 5 || parts[0] !== 'v1') throw new ConnectCryptoError('bad_seal', 'Not a sealed hand-off.')
  const privateKey = typeof boxPrivateKey === 'string' ? createPrivateKey(boxPrivateKey) : boxPrivateKey
  const ownX = createPublicKey(privateKey).export({ format: 'jwk' }).x
  const [, epk, iv, tag, data] = parts
  try {
    const shared = diffieHellman({ privateKey, publicKey: publicKeyOf({ kty: 'OKP', crv: 'X25519', x: epk }) })
    const decipher = createDecipheriv('aes-256-gcm', sealKey(shared, epk, ownX, info), fromB64u(iv))
    decipher.setAAD(Buffer.from(`${info}:${ownX}`))
    decipher.setAuthTag(fromB64u(tag))
    return Buffer.concat([decipher.update(fromB64u(data)), decipher.final()]).toString('utf8')
  } catch {
    throw new ConnectCryptoError('bad_seal', 'The hand-off does not open with this server\'s key.')
  }
}

/** A random id or secret, base64url. */
export const randomToken = (bytes = 32) => b64u(randomBytes(bytes))
