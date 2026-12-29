// Where signed-off versions are kept (collection slateAttestations), on the MongoDB driver API so
// the tests run it on an in-memory store. A record leaves through the TTL index on expiresAt (at
// least 24 months after it was made; never, on a self-hosted server set to keep them). A slate's
// records take seq 1, 2, …: the unique index refuses a second record with the same seq, so two
// sign-offs at once cannot both take the head of the chain.
//
//   slateAttestations { _id, slateId, shareId, orgId?, seq, revision, canonicalVersion, contentHash,
//                       contentBytes, reviewer { userId, name, ownChange?, statement?, notesHidden? }, reviewedAt, note, sources, selfReview,
//                       changedBy, imported?, previous, entryHash, chain, name, content, expiresAt?,
//                       slateDeleted?, recordVersion?, previousExpiresAt?, publicAtSignOff?, exactForAll?, byStudent?, placeHash? }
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

/**
 * Who saved a slate in a range of revisions, from the save core's event log (slateEvents): one row
 * per person, kind of actor, writer (source) and way in (via: 'token' for a real access token or
 * connection, whose id holds no colon; the word before the colon for one the server makes, such as
 * 'chat', 'cards' or 'agent'; null for none), with how many saves they made (so a save the log lost
 * is seen: core.mjs changersSince) and the first revision among them. An aggregate with no limit, so
 * the newest saves (most likely the reviewer's own) always count, however many there are.
 */
export const slateChangersPipeline = (slateId, { after, upto }) => [
  { $match: { slateId, revision: { $gt: after, $lte: upto } } },
  { $group: {
    _id: {
      userId: '$actor.userId',
      kind: '$actor.kind',
      source: '$source',
      via: { $switch: {
        branches: [
          { case: { $ne: [{ $type: '$actor.tokenId' }, 'string'] }, then: null },
          { case: { $eq: [{ $indexOfCP: ['$actor.tokenId', ':'] }, -1] }, then: 'token' },
        ],
        default: { $arrayElemAt: [{ $split: ['$actor.tokenId', ':'] }, 0] },
      } },
    },
    saves: { $sum: 1 },
    first: { $min: '$revision' },
  } },
]
export const slateChangersFrom = (events) => (slateId, range) => events.aggregate(slateChangersPipeline(slateId, range)).toArray()

/**
 * The newest diagram.attested entry the activity log holds for a slate (its team's scope, or the
 * server's on a self-hosted server for a slate with no team): { seq, chain, at } or null.
 */
export function lastAttestedFrom(auditEvents, { cloud }) {
  return async ({ shareId, orgId }) => {
    const scope = orgId || (cloud ? null : 'server')
    if (!scope || !shareId) return null
    const rows = await auditEvents.find({ scope, slateId: shareId, action: 'diagram.attested' }, { projection: { at: 1, details: 1 } }).sort({ at: -1 }).limit(20).toArray()
    let newest = null
    for (const row of rows) {
      const seq = row?.details?.seq
      if (Number.isInteger(seq) && (!newest || seq > newest.seq)) newest = { seq, chain: row.details.chain ?? null, at: row.at }
    }
    return newest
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
    contentOf: async (id) => (await attestations.findOne({ _id: id }, { projection: { content: 1 } }))?.content,
    lastForSlate: (slateId) => attestations.findOne({ slateId }, { sort: { seq: -1 }, projection: { content: 0 } }),
    // Whether the version a record sealed had a place in a trail (options.up or options.level). Asked of the
    // sealed text in the database, so up to 8 MB of it is never read here. A quote inside someone's words is
    // escaped in it, so only a real key matches; the same key elsewhere errs on the side of true.
    sealedWithPlace: async (id) => Boolean(await attestations.findOne({ _id: id, content: { $regex: '"(up":\\{|level":")' } }, { projection: { _id: 1 } })),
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
