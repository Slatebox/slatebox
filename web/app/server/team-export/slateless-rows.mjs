// Rows of a slate that isn't there. Before December 2026 an import stored the versions, comments, presentations and links of a
// slate it had left out. Nobody can open them, and what deletes a slate never meets them, so they go with their team, and a
// person's comments with their account. Everything of a slate that is here, or in the trash, stays with that slate.
//
// A presentation outlives its slate on purpose (trash/core.mjs purgeSelectors). So of those only an import's go, one that
// left slates out, when its slate never came: the import's report names every slate that did, and the slate isn't remembered
// as deleted. A report that doesn't name them all (it stops at 2,000), or an import so old that deleted slates are forgotten,
// says nothing, and its presentations stay. So does a copy: older ones kept the import's mark, on a slate the report never names.
import { DELETED_SLATE_DAYS } from '../deleted-slates/core.mjs'

const DAY = 86400000
const BATCH = 500

/** db: raw collections { imports, snapshots, comments, slateAccess, presentations, presentationChats, slates, slateTrash, deletedSlates }. */
export function createSlatelessRows({ db, now = Date.now }) {
  // Which of these values are the `field` of a slate in one of the collections. Slates are asked again at the end, so one put
  // back from the trash in between is seen.
  async function known(field, values, more = []) {
    const found = new Set()
    for (const slates of [db.slates, db.slateTrash, ...more, db.slates])
      for (const row of await slates.find({ [field]: { $in: values } }, { projection: { [field]: 1 } }).toArray()) found.add(row[field])
    return found
  }

  // Of the rows the selector finds, removes those whose slate is nowhere. → how many went.
  async function sweep(name, selector, { of = 'slateId', field = '_id', more = [], came = new Set() } = {}) {
    let removed = 0
    const rows = await db[name].find(selector, { projection: { [of]: 1 } }).toArray()
    for (let i = 0; i < rows.length; i += BATCH) {
      const batch = rows.slice(i, i + BATCH).filter((row) => typeof row[of] === 'string' && row[of] && !came.has(row[of]))
      const there = await known(field, [...new Set(batch.map((row) => row[of]))], more)
      const gone = batch.filter((row) => !there.has(row[of])).map((row) => row._id)
      if (gone.length) removed += (await db[name].deleteMany({ _id: { $in: gone } })).deletedCount || 0
    }
    return removed
  }

  /** A team was deleted. → how many rows went. */
  async function teamGone(orgId) {
    let removed = await sweep('slateAccess', { orgId })
    for (const record of await db.imports.find({ orgId }, { projection: { confirmedAt: 1, createdAt: 1, 'report.sections.slates': 1, 'report.slates': 1 } }).toArray()) {
      for (const name of ['snapshots', 'comments', 'slateAccess']) removed += await sweep(name, { teamImportId: record._id })
      const since = new Date(record.createdAt || record.confirmedAt || 0).valueOf()
      const { created, skipped } = record.report?.sections?.slates || {}
      const came = new Set((record.report?.slates || []).map((slate) => slate.shareId))
      if (!(skipped > 0) || came.size !== created || now() - since > (DELETED_SLATE_DAYS - 1) * DAY) continue
      for (const name of ['presentations', 'presentationChats'])
        removed += await sweep(name, { teamImportId: record._id, copiedOn: { $exists: false }, originalPresentationId: { $exists: false } }, { of: 'slateShareId', field: 'shareId', more: [db.deletedSlates], came })
    }
    return removed
  }

  /** An account ended: the comments it wrote on slates that aren't there (its versions and presentations go with every account). */
  const accountGone = (userId) => sweep('comments', { createdByUserId: userId })

  return { teamGone, accountGone }
}
