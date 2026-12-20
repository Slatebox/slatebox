// Slates deleted for good: their ids and share ids, kept for DELETED_SLATE_DAYS so a save from a
// page still open when the slate went (an autosave, an offline save arriving late, a retried first
// save) is refused instead of making the slate again. A slate in the trash keeps its ids there
// (server/trash, holds); this record takes over when it leaves the trash for good, and covers the
// paths that delete without the trash (a removed teammate's slates, a deleted team or account).
// Meteor-free, with an injected store (a raw MongoDB driver collection):
//   deleted   deletedSlates: one row per slate, { _id: the slate's id, shareId, deletedAt }
// Ids only: never a slate's name, owner or content. The rows go by a TTL index on deletedAt
// (server/indexes/sweeps.mjs).
//
// Every path that deletes a slate for good records it BEFORE the slate's document is removed
// (record, or removeForGood, which does both in that order), so there is no moment when the slate
// is gone and its id is free.

/** How long a deleted slate's ids are kept (at least 90 days: an offline page can wait that long). */
export const DELETED_SLATE_DAYS = 365
export const DELETED_SLATE_TTL_SECONDS = DELETED_SLATE_DAYS * 24 * 60 * 60
// Rounds of removeForGood: a slate made under the selector while a round ran is taken by the next.
export const REMOVE_ROUNDS = 5

const idOf = (value) => (typeof value === 'string' && value ? value : null)

export function createDeletedSlates({ deleted, now = Date.now }) {
  if (!deleted) throw new Error('createDeletedSlates needs its store')

  /** Records slates ({ _id, shareId }) as deleted for good. Answers how many were recorded. */
  async function record(rows) {
    const list = (Array.isArray(rows) ? rows : [rows]).filter((row) => idOf(row?._id))
    if (!list.length) return 0
    const at = new Date(now())
    // one write for them all; recorded again (a purge retried), a row only moves its date
    await deleted.bulkWrite(list.map((row) => ({
      updateOne: { filter: { _id: row._id }, update: { $set: { deletedAt: at, ...(idOf(row.shareId) && { shareId: row.shareId }) } }, upsert: true },
    })), { ordered: false })
    return list.length
  }

  /** Whether a slate deleted for good had this id or this share id: a new slate may take neither. */
  async function holds({ id = null, shareId = null } = {}) {
    const or = [...(idOf(id) ? [{ _id: id }] : []), ...(idOf(shareId) ? [{ shareId }] : [])]
    if (!or.length) return false
    return Boolean(await deleted.findOne({ $or: or }, { projection: { _id: 1 } }))
  }

  /**
   * Deletes for good every slate the selector finds in `slates` (a raw collection: find, deleteMany),
   * recording each first: only recorded slates are removed, and a slate made under the selector
   * meanwhile is found, recorded and removed by the next round. Answers the slates removed ({ _id, shareId }).
   */
  async function removeForGood(slates, selector) {
    const removed = []
    for (let round = 0; round < REMOVE_ROUNDS; round += 1) {
      const rows = await slates.find(selector, { projection: { _id: 1, shareId: 1 } }).toArray()
      if (!rows.length) break
      await record(rows)
      await slates.deleteMany({ $and: [selector, { _id: { $in: rows.map((row) => row._id) } }] })
      removed.push(...rows.map(({ _id, shareId }) => ({ _id, shareId: shareId ?? null })))
    }
    return removed
  }

  return { record, holds, removeForGood }
}
