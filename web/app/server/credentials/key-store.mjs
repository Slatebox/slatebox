// A self-hosted server's own certificate signing key, made on its first boot and kept sealed in
// MongoDB (collection credentialKeys) with the server's key-encryption key
// (SLATEBOX_KEY_ENCRYPTION_KEY, metering/vault.mjs: AES-256-GCM, bound to this use). The stored row
// never holds the secret in the clear; the plain key exists only inside the key ring in memory.
//
//   credentialKeys { _id: 'issuer', current { id, publicKeyMultibase, created, sealed }, retired [{ id, publicKeyMultibase, created, retired }], updated }
//
// Two servers starting at once both try to insert the row; the second one reads the first one's.
// A key a year old is rotated at start: the new row replaces the old only if no one rotated first,
// and the old key's public half stays in retired, so certificates it signed still check.
import { open, seal } from '../metering/vault.mjs'
import { createKeyRing, generateIssuerKey, rotateKeys } from './keys.mjs'

const OWNER = Object.freeze({ ownerType: 'server', ownerId: 'credentials', provider: 'issuer-signing-key' })
export const NO_MASTER_KEY = 'This server has no key-encryption key (SLATEBOX_KEY_ENCRYPTION_KEY), so it cannot keep a certificate signing key sealed. Certificates are off until one is set.'

const isDuplicate = (error) => error?.code === 11000 || /duplicate key/i.test(error?.message || '')

function sealedRow({ current, retired }, master, now) {
  const { secretKeyMultibase, ...publicHalf } = current
  return {
    _id: 'issuer',
    current: { ...publicHalf, sealed: seal({ master, owner: OWNER, plaintext: secretKeyMultibase }) },
    retired,
    updated: now,
  }
}

function ringFrom(row, master) {
  const secretKeyMultibase = open({ master, owner: OWNER, cipher: row.current.sealed })
  const { sealed: _sealed, ...publicHalf } = row.current
  return { current: { ...publicHalf, secretKeyMultibase }, retired: row.retired || [] }
}

/**
 * @param {{ keys: { findOne: Function, insertOne: Function, updateOne: Function }, master: { key: Buffer, keyId: string } | null, now?: () => Date, log?: Function }} deps
 */
export function createSealedKeyStore({ keys, master, now = () => new Date(), log = () => {} }) {
  async function read() {
    const row = await keys.findOne({ _id: 'issuer' })
    return row ? { row, plain: ringFrom(row, master) } : null
  }

  return {
    /** The ring, made on first boot and rotated when a year old. */
    async load() {
      if (!master) throw new Error(NO_MASTER_KEY)
      let found = await read()
      if (!found) {
        const plain = { current: generateIssuerKey({ now: now() }), retired: [] }
        try {
          await keys.insertOne(sealedRow(plain, master, now()))
          log('made this server\'s certificate signing key')
        } catch (error) {
          if (!isDuplicate(error)) throw error
        }
        found = await read()
      }
      let ring = createKeyRing(found.plain)
      if (ring.due(now().getTime())) ring = await this.rotate(found)
      return ring
    },
    /** A new current key; the old public half stays published. Safe against a second server rotating too. */
    async rotate(found = null) {
      if (!master) throw new Error(NO_MASTER_KEY)
      const before = found || (await read())
      if (!before) throw new Error('There is no signing key to rotate yet.')
      const next = rotateKeys(before.plain, { now: now() })
      const row = sealedRow(next, master, now())
      const result = await keys.updateOne({ _id: 'issuer', 'current.id': before.row.current.id }, { $set: { current: row.current, retired: row.retired, updated: row.updated } })
      if (result?.modifiedCount === 1 || result?.matchedCount === 1) log('rotated this server\'s certificate signing key')
      const after = await read()
      return createKeyRing(after.plain)
    },
  }
}
