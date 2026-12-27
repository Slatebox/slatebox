// What an import once stored of a slate it had left out: its versions, comments, presentations, their chats and its links,
// belonging to a slate that never came. Since December 2026 they are left out with it (import-core.mjs). Nobody can open the
// older ones, and what deletes a slate never meets them, so they go with their team, and a person's comments with their account.
//
// An import keeps the list of the slates it made (importMap, section 'slates'), so a slate deleted later is never taken for one
// that never came. Nothing goes where the import's report says no slate was left out, or counted more slates than the list has.
import { DELETED_SLATE_DAYS } from '../deleted-slates/core.mjs'

const DAY = 86400000
const BATCH = 500

/**
 * db: raw collections { imports, importMap, snapshots, comments, slateAccess, presentations, presentationChats, slates,
 * slateTrash, deletedSlates }.
 */
export function createNeverArrived({ db, now = Date.now }) {
  // The ids of the slates this import made, or null when it left none out or that can't be told.
  async function madeBy(record) {
    if (!(record.report?.sections?.slates?.skipped > 0)) return null
    const made = (await db.importMap.find({ importId: record._id, section: 'slates' }, { projection: { newId: 1 } }).toArray()).map((row) => row.newId)
    return made.length >= (record.report.sections.slates.created || 0) ? made : null
  }
  const IMPORT = { projection: { confirmedAt: 1, 'report.sections.slates': 1 } }

  // A presentation names its slate by share id, which the list doesn't hold: one of no slate that is here, in the trash or
  // deleted since. A deleted slate is remembered for DELETED_SLATE_DAYS, so an older import's stay.
  async function decksOf(record) {
    if (!record.confirmedAt || now() - new Date(record.confirmedAt).valueOf() > (DELETED_SLATE_DAYS - 1) * DAY) return 0
    let removed = 0
    for (const name of ['presentations', 'presentationChats']) {
      const rows = await db[name].find({ teamImportId: record._id }, { projection: { slateShareId: 1 } }).toArray()
      for (let i = 0; i < rows.length; i += BATCH) {
        const batch = rows.slice(i, i + BATCH)
        const shareId = { $in: [...new Set(batch.map((row) => row.slateShareId))] }
        const known = new Set()
        for (const slates of [db.slates, db.slateTrash, db.deletedSlates])
          for (const row of await slates.find({ shareId }, { projection: { shareId: 1 } }).toArray()) known.add(row.shareId)
        const gone = batch.filter((row) => !known.has(row.slateShareId)).map((row) => row._id)
        if (gone.length) removed += (await db[name].deleteMany({ _id: { $in: gone } })).deletedCount || 0
      }
    }
    return removed
  }

  /** A team was deleted: all of it that its imports stored for slates that never came. → how many rows went. */
  async function teamGone(orgId) {
    let removed = 0
    for (const record of await db.imports.find({ orgId, state: 'confirmed' }, IMPORT).toArray()) {
      const made = await madeBy(record)
      if (!made) continue
      for (const name of ['snapshots', 'comments', 'slateAccess'])
        removed += (await db[name].deleteMany({ teamImportId: record._id, slateId: { $nin: made } })).deletedCount || 0
      removed += await decksOf(record)
    }
    return removed
  }

  /** An account ended: the comments it wrote on slates that never came (its versions and presentations go with every account). */
  async function accountGone(userId) {
    const wrote = await db.comments.find({ createdByUserId: userId, teamImportId: { $exists: true } }, { projection: { slateId: 1, teamImportId: 1 } }).toArray()
    let removed = 0
    for (const importId of new Set(wrote.map((row) => row.teamImportId))) {
      const record = await db.imports.findOne({ _id: importId, state: 'confirmed' }, IMPORT)
      const made = record && await madeBy(record)
      const gone = made ? wrote.filter((row) => row.teamImportId === importId && !made.includes(row.slateId)).map((row) => row._id) : []
      for (let i = 0; i < gone.length; i += BATCH) removed += (await db.comments.deleteMany({ _id: { $in: gone.slice(i, i + BATCH) } })).deletedCount || 0
    }
    return removed
  }

  return { teamGone, accountGone }
}
