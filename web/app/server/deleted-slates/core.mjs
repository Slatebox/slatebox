// Slates deleted for good: their ids and share ids, kept for DELETED_SLATE_DAYS so a save from a
// page still open when the slate went (an autosave, an offline save arriving late, a retried first
// save) is refused instead of making the slate again. A slate in the trash keeps its ids there
// (server/trash, holds); this record takes over when it leaves the trash for good, and covers the
// paths that delete without the trash (a removed teammate's slates, a deleted team or account).
// Meteor-free, with an injected store (a raw MongoDB driver collection):
//   deleted   deletedSlates: one row per slate, { _id: the slate's id, shareId, deletedAt, projectId }
//             projectId: the project it was in, only for one everybody there could open (not a school student's). Something
//             that still speaks of the slate is told to somebody by it (deleted-slates/meteor.js deletedSlate)
//             madeBy: the id of the receipt it was made with, where a request under a key made it (edit-receipts.mjs
//             createReceiptId, a hash). The receipt goes with the slate, and the same request never makes it again (madeAndGone)
//   users     the accounts, for that; without them no projectId is kept
// Ids only: never a slate's name, owner or content. The rows go by a TTL index on deletedAt
// (server/indexes/sweeps.mjs).
//
// Every path that deletes a slate for good records it BEFORE the slate's document is removed
// (record, or removeForGood, which does both in that order), so there is no moment when the slate
// is gone and its id is free.

/** How long a deleted slate's ids are kept (at least 90 days: an offline page can wait that long). */
export const DELETED_SLATE_DAYS = 365
export const DELETED_SLATE_TTL_SECONDS = DELETED_SLATE_DAYS * 24 * 60 * 60
import { purgeSelectors } from '../trash/core.mjs'

// Rounds of removeForGood: a slate made under the selector while a round ran is taken by the next.
export const REMOVE_ROUNDS = 5
// values in one delete of a slate's parts, and how many of these deletes run side by side
const PART_BATCH = 500
export const PART_LANES = 6
// a slate about to go for good: private until it is gone (as held-slates.mjs)
const CLOSED = Object.freeze({ 'options.isPublic': false, 'options.isUnlisted': false, 'options.isPrivate': true })

const idOf = (value) => (typeof value === 'string' && value ? value : null)

// parts(name): the raw collection of that name, for what goes with a slate (trash/core.mjs purgeSelectors). Every way a
// slate is deleted for good goes through here (removeForGood, and the trash's purge through removeParts): the slate is
// recorded first, then everything held by its id and share id goes, then its document, then those parts once more
// (anything written in between). Stopped part way, the slate is still there and the next run finishes it. The trash's
// purge removes its own row last for the same reason.
// onRecorded(rows): told of each batch once it is recorded (what is remembered of a blank slate goes: slates-opened).
// removePresentations(shareIds): the presentations made from them, whoever made them (methods/presentation-removal.js).
export function createDeletedSlates({ deleted, now = Date.now, parts = null, users = null, onRecorded = async () => {}, removePresentations = null }) {
  if (!deleted) throw new Error('createDeletedSlates needs its store')

  /**
   * What goes with slates deleted for good ({ _id, shareId, userId, slate }: slate, the document, when the selectors ask
   * of it): the presentations made from them, their comments, chat, transcripts, sharing rows, versions, room and the rest
   * purgeSelectors names. Library items made from them stay. → how many rows went.
   */
  async function removeParts(rows) {
    if (!parts) return 0
    // one delete per collection and field for the whole batch ($in, in chunks), never one per slate: each selector is
    // one field (trash/core.mjs purgeSelectors), so the batch's values for it go together
    const byField = new Map()
    for (const row of (Array.isArray(rows) ? rows : [rows]).filter((one) => idOf(one?._id))) {
      for (const { collection, selector } of purgeSelectors(row)) {
        const [field, ...more] = Object.keys(selector)
        if (more.length || !idOf(selector[field])) throw new Error(`purgeSelectors gave ${collection} a selector of more than one value`)
        const key = `${collection}\u0000${field}`
        if (!byField.has(key)) byField.set(key, { collection, field, values: new Set() })
        byField.get(key).values.add(selector[field])
      }
    }
    const deletes = []
    for (const { collection, field, values } of byField.values()) {
      const list = [...values]
      for (let i = 0; i < list.length; i += PART_BATCH) deletes.push([collection, { [field]: { $in: list.slice(i, i + PART_BATCH) } }])
    }
    // a few side by side: most of a delete is waiting for the database's answer. One that fails ends the others' lanes too
    let removed = 0
    const shares = [...new Set((Array.isArray(rows) ? rows : [rows]).map((row) => idOf(row?._id) && idOf(row.shareId)).filter(Boolean))]
    if (removePresentations) for (let i = 0; i < shares.length; i += PART_BATCH) removed += await removePresentations(shares.slice(i, i + PART_BATCH))
    let next = 0
    const lane = async () => {
      while (next < deletes.length) {
        const [collection, selector] = deletes[next]
        next += 1
        const gone = await parts(collection).deleteMany(selector).catch((error) => { next = deletes.length; throw error })
        removed += gone?.deletedCount || 0
      }
    }
    await Promise.all(Array.from({ length: Math.min(PART_LANES, deletes.length) }, lane))
    return removed
  }

  /** Records slates ({ _id, shareId, userId, projectId }) as deleted for good. Answers how many were recorded. */
  async function record(rows) {
    const list = (Array.isArray(rows) ? rows : [rows]).filter((row) => idOf(row?._id))
    if (!list.length) return 0
    const at = new Date(now())
    const makers = [...new Set(list.filter((row) => idOf(row.projectId)).map((row) => idOf(row.userId)).filter(Boolean))]
    const known = new Set(users && makers.length ? (await users.find({ _id: { $in: makers }, 'classroom.student': { $ne: true } }, { projection: { _id: 1 } }).toArray()).map((one) => one._id) : [])
    const madeBy = new Map(parts ? (await parts('slateOperationRuns').find({ slateId: { $in: list.map((row) => row._id) }, createMapFingerprint: { $exists: true } }, { projection: { slateId: 1 } }).toArray()).map((one) => [one.slateId, one._id]) : [])
    // one write for them all; recorded again (a purge retried), a row only moves its date
    await deleted.bulkWrite(list.map((row) => ({
      updateOne: { filter: { _id: row._id }, update: { $set: { deletedAt: at, ...(idOf(row.shareId) && { shareId: row.shareId }), ...(known.has(row.userId) && { projectId: row.projectId }), ...(madeBy.has(row._id) && { madeBy: madeBy.get(row._id) }) } }, upsert: true },
    })), { ordered: false })
    await onRecorded(list)
    return list.length
  }

  /** Whether a slate deleted for good had this id or this share id: a new slate may take neither. */
  async function holds({ id = null, shareId = null } = {}) {
    const or = [...(idOf(id) ? [{ _id: id }] : []), ...(idOf(shareId) ? [{ shareId }] : [])]
    if (!or.length) return false
    return Boolean(await deleted.findOne({ $or: or }, { projection: { _id: 1 } }))
  }

  /** Whether the slate made with this receipt was deleted for good. */
  const madeAndGone = async (receiptId) => Boolean(idOf(receiptId) && await deleted.findOne({ madeBy: receiptId }, { projection: { _id: 1 } }))

  /**
   * Deletes for good every slate the selector finds in `slates` (a raw collection: find, deleteMany),
   * recording each first: only recorded slates are removed, and a slate made under the selector
   * meanwhile is found, recorded and removed by the next round. Answers the slates removed ({ _id, shareId }).
   */
  async function removeForGood(slates, selector) {
    const removed = []
    for (let round = 0; round < REMOVE_ROUNDS; round += 1) {
      const rows = await slates.find(selector, { projection: { _id: 1, shareId: 1, userId: 1, projectId: 1, 'creative.model.kind': 1 } }).toArray()
      if (!rows.length) break
      await record(rows)
      const of = rows.map(({ _id, shareId, userId, creative }) => ({ _id, shareId: shareId ?? null, userId, slate: { creative } }))
      const these = { $and: [selector, { _id: { $in: rows.map((row) => row._id) } }] }
      // made private before anything of it goes, so a run that stops part way leaves a private slate; open pages ask again
      // at once (sharingRevision)
      await slates.updateMany(these, { $set: CLOSED, $inc: { sharingRevision: 1 } })
      // the parts first, while the slate is still there to be found: a run that stops part way finds the slate again
      // next time and finishes; then the slate; then the parts again, for anything written to it in between
      await removeParts(of)
      await slates.deleteMany(these)
      await removeParts(of)
      removed.push(...rows.map(({ _id, shareId }) => ({ _id, shareId: shareId ?? null })))
    }
    return removed
  }

  return { record, holds, madeAndGone, removeForGood, removeParts }
}
