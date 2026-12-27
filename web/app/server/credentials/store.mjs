// Where issued certificates and their revocation bits are kept, on the MongoDB driver API (the
// tests run it on scripts/memory-mongo.mjs). Every uniqueness rests on _id, so a place in a status
// list can never be given to two certificates.
//
//   issuedCredentials      { _id, credential (the signed OB 3.0 JSON), status { listId, index }, ref?, issuedAt, revokedAt?, revocationReason? }
//   credentialStatusSlots  { _id: '<listId>:<index>', listId, index, credentialId, revoked, revokedAt? }
//   credentialStatusLists  { _id: listId, used, full, version, created }
import { LIST_BITS, LIST_CAPACITY } from './status-list.mjs'

const isDuplicate = (error) => error?.code === 11000 || /duplicate key/i.test(error?.message || '')

export async function ensureCredentialIndexes({ credentials, slots }) {
  await credentials.createIndex({ ref: 1 }, { sparse: true })
  await slots.createIndex({ listId: 1, revoked: 1 })
}

/**
 * @param {{ credentials, slots, lists }} collections  raw MongoDB collections (or memory-mongo)
 * @param {{ newListId: () => string, random?: (n: number) => number, now?: () => Date }} options
 */
export function createCredentialStore({ credentials, slots, lists }, { newListId, random = (n) => Math.floor(Math.random() * n), now = () => new Date() }) {
  async function openList() {
    const open = (await lists.find({ full: false }).toArray())[0]
    if (open) return open
    const row = { _id: newListId(), used: 0, full: false, version: 0, created: now() }
    await lists.insertOne(row)
    return row
  }

  return {
    /** A free random place in an open list, taken for the certificate: { listId, index }. */
    async takeSlot(credentialId) {
      for (let attempt = 0; attempt < 32; attempt += 1) {
        const list = await openList()
        const index = random(LIST_BITS)
        try {
          await slots.insertOne({ _id: `${list._id}:${index}`, listId: list._id, index, credentialId, revoked: false })
        } catch (error) {
          if (isDuplicate(error)) continue
          throw error
        }
        await lists.updateOne({ _id: list._id }, { $inc: { used: 1 } })
        if (list.used + 1 >= LIST_CAPACITY) await lists.updateOne({ _id: list._id }, { $set: { full: true } })
        return { listId: list._id, index }
      }
      throw new Error('No free place in the status list was found. Try again.')
    },
    insertCredential: (row) => credentials.insertOne(row),
    /** A credential whose certificate was erased: the stored copy goes (its place in the status list stays, revoked). */
    removeCredential: (id) => credentials.deleteOne({ _id: id }),
    getCredential: (id) => credentials.findOne({ _id: id }),
    async findByRef(ref) {
      return credentials.find({ ref }).toArray()
    },
    slot: (listId, index) => slots.findOne({ _id: `${listId}:${index}` }),
    list: (listId) => lists.findOne({ _id: listId }),
    async revokedIndexes(listId) {
      return (await slots.find({ listId, revoked: true }).toArray()).map((row) => row.index)
    },
    /** Marks a certificate revoked; false when it already was. */
    async revoke(credentialId, { listId, index }, reason) {
      const at = now()
      const result = await slots.updateOne({ _id: `${listId}:${index}`, revoked: false }, { $set: { revoked: true, revokedAt: at } })
      if (!result?.modifiedCount) return false
      await credentials.updateOne({ _id: credentialId }, { $set: { revokedAt: at, ...(reason ? { revocationReason: reason } : {}) } })
      await lists.updateOne({ _id: listId }, { $inc: { version: 1 } })
      return true
    },
  }
}
