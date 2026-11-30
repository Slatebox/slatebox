// Where signed-off versions are kept (collection slateAttestations), on the MongoDB driver API so
// the tests run it on an in-memory store. A record leaves through the TTL index on expiresAt (at
// least 24 months after it was made; never, on a self-hosted server set to keep them). A slate's
// records take seq 1, 2, …: the unique index refuses a second record with the same seq, so two
// sign-offs at once cannot both take the head of the chain.
//
//   slateAttestations { _id, slateId, shareId, orgId?, seq, revision, canonicalVersion, contentHash,
//                       contentBytes, reviewer { userId, name }, reviewedAt, note, sources, selfReview,
//                       changedBy, imported?, previous, entryHash, chain, name, content, expiresAt?,
//                       slateDeleted? }
//   attestationKeys   { _id: 'downloads', key }   the key download addresses are signed with
import { randomBytes } from 'node:crypto'

export async function ensureAttestationIndexes({ attestations, keys }) {
  await attestations.createIndex({ slateId: 1, seq: 1 }, { unique: true })
  await attestations.createIndex({ shareId: 1, seq: -1 })
  await attestations.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
  if (keys) {
    await keys.updateOne({ _id: 'downloads' }, { $setOnInsert: { key: randomBytes(32).toString('hex'), created: new Date() } }, { upsert: true })
  }
}

const isDuplicate = (error) => error?.code === 11000 || /duplicate key/i.test(error?.message || '')

export function createAttestationStore({ attestations, keys }) {
  let key = null
  return {
    async insert(row) {
      try {
        await attestations.insertOne(row)
        return true
      } catch (error) {
        if (isDuplicate(error)) return false
        throw error
      }
    },
    byId: (id) => attestations.findOne({ _id: id }),
    lastForSlate: (slateId) => attestations.findOne({ slateId }, { sort: { seq: -1 }, projection: { content: 0 } }),
    allForSlate: (slateId) => attestations.find({ slateId }, { sort: { seq: 1 }, projection: { content: 0 } }).toArray(),
    // A deleted slate: its records stay (the hash can still be checked against a copy of the file),
    // without the frozen JSON.
    async dropContent(slateIds) {
      if (!slateIds?.length) return 0
      const result = await attestations.updateMany({ slateId: { $in: slateIds } }, { $unset: { content: '' }, $set: { slateDeleted: true } })
      return result?.modifiedCount ?? 0
    },
    async loadKey() {
      if (key) return key
      const row = await keys.findOne({ _id: 'downloads' })
      if (!row?.key) throw new Error('The download signing key is not set up yet.')
      key = Buffer.from(row.key, 'hex')
      return key
    },
  }
}
