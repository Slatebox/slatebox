// The install's own identity for Slatebox Cloud Connect: its signing and box keys, the salt its
// pseudonymous person ids are made with, and the assertion it mints for every request to Cloud.
// The private keys and the salt are sealed with the app's vault (web/app/server/metering/vault.mjs)
// under owner { ownerType: 'server', ownerId: 'cloud-connect' }, providers identity|sign, identity|box
// and identity|salt: without SLATEBOX_KEY_ENCRYPTION_KEY there is no identity, and no pairing.
// MIT, pure (scripts/connect-pairing.test.mjs).
import { createHmac, randomBytes, randomUUID } from 'node:crypto'
import { open, seal } from '../metering/vault.mjs'
import { CONNECT_AUDIENCE, CONNECT_LIMITS } from '../../imports/api/common/connect-protocol.mjs'
import { bodyHash, fingerprint, generateIdentityKeys, openSealed, signJws } from './crypto.mjs'

export const IDENTITY_OWNER = Object.freeze({ ownerType: 'server', ownerId: 'cloud-connect' })
const owner = (field) => ({ ...IDENTITY_OWNER, provider: `identity|${field}` })

export class IdentityError extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}

/** A new identity, as it is stored on the connectState row (no plaintext private key in it). */
export function newIdentity({ master }) {
  if (!master) throw new IdentityError('no_vault', 'This server has no key encryption key.')
  const keys = generateIdentityKeys()
  return {
    signJwk: keys.sign.publicJwk,
    boxJwk: keys.box.publicJwk,
    fingerprint: fingerprint(keys.sign.publicJwk),
    sealed: {
      sign: seal({ master, owner: owner('sign'), plaintext: keys.sign.privatePem }),
      box: seal({ master, owner: owner('box'), plaintext: keys.box.privatePem }),
      salt: seal({ master, owner: owner('salt'), plaintext: randomBytes(32).toString('base64url') }),
    },
  }
}

/**
 * The identity's operations, opened from what is stored. Throws IdentityError('no_identity') when the
 * keys are gone or no longer open (a rotated master key: pair again).
 */
export function openIdentity({ master, stored, now = Date.now, newJti = () => randomUUID() }) {
  if (!master || !stored?.sealed?.sign) throw new IdentityError('no_identity', 'This server is not paired with Slatebox Cloud.')
  let signPem
  try {
    signPem = open({ master, owner: owner('sign'), cipher: stored.sealed.sign })
  } catch {
    throw new IdentityError('no_identity', 'This server\'s Connect keys no longer open. Disconnect and pair again.')
  }
  const lazy = (field) => {
    let value = null
    return () => {
      if (value === null) {
        if (!stored.sealed?.[field]) throw new IdentityError('no_identity', 'This server\'s Connect keys are gone.')
        value = open({ master, owner: owner(field), cipher: stored.sealed[field] })
      }
      return value
    }
  }
  const boxPem = lazy('box')
  const salt = lazy('salt')
  return {
    signJwk: stored.signJwk,
    boxJwk: stored.boxJwk,
    fingerprint: stored.fingerprint || fingerprint(stored.signJwk),
    /** The bearer for one request: 60 s at most, bound to the method, the full URL and the body. */
    mint({ installId, htm, htu, body, audience = CONNECT_AUDIENCE, seconds = CONNECT_LIMITS.assertionSeconds }) {
      if (!installId) throw new IdentityError('not_paired', 'This server is not paired with Slatebox Cloud.')
      const iat = Math.floor(now() / 1000)
      return signJws({
        iss: installId, sub: installId, aud: audience, htm: String(htm).toUpperCase(), htu: String(htu),
        ...(body !== null && { bh: bodyHash(body) }),
        jti: newJti(), iat, exp: iat + Math.min(seconds, CONNECT_LIMITS.assertionSeconds),
      }, signPem, installId)
    },
    /** The pseudonymous id Cloud knows a person by: never the account id, an email or a name. */
    subjectFor(userId) {
      return createHmac('sha256', salt()).update(String(userId)).digest('base64url').slice(0, 32)
    },
    /** Opens what Cloud sealed to this server (a hand-off, a renewed access token). */
    open(sealedBlob) {
      return openSealed(boxPem(), sealedBlob)
    },
  }
}
