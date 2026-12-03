// launch-indexes-001: the indexes a first visit to a shared slate reads by, made where they are missing.
// Measured on test 2026-12-03 (explain, executionStats): each of these reads scanned the whole collection.
//   slates       { shareId }                        every publication and method a shared slate's page
//                                                   opens finds the slate by its share id (findSlate), about
//                                                   ten times per visit. Cloud has had this index since
//                                                   before the move; test and self-hosted servers did not.
//   comments     { slateId, timestamp }             a slate's comments, newest first (comments publication)
//   messages     { userId, type, timestamp }        a person's own system and agent messages
//   messages     { slateShareId, type, timestamp }  one slate's chat
//   slateAccess  { userId } and { owningUserId }    the slateAccess publication's two sides ($or)
//   guestViews   { guestCollaboratorId, slateId }   a guest's receipt for a slate it worked on
// Idempotent, at every boot: an index whose keys already exist (under any name or options) is left as it
// is, so Cloud's own shareId index is never touched or rebuilt. Builds run in the background of the
// boot (MongoDB builds without blocking reads or writes for most of the build). Pure apart from the
// injected collections and log.
export const LAUNCH_INDEXES_001 = 'migration:launch-indexes-001'

export const LAUNCH_INDEXES = Object.freeze([
  { collection: 'slates', key: { shareId: 1 }, name: 'launch_shareId' },
  { collection: 'comments', key: { slateId: 1, timestamp: -1 }, name: 'launch_slate_comments' },
  { collection: 'messages', key: { userId: 1, type: 1, timestamp: -1 }, name: 'launch_own_messages' },
  { collection: 'messages', key: { slateShareId: 1, type: 1, timestamp: -1 }, name: 'launch_slate_chat' },
  { collection: 'slateAccess', key: { userId: 1 }, name: 'launch_access_user' },
  { collection: 'slateAccess', key: { owningUserId: 1 }, name: 'launch_access_owner' },
  { collection: 'guestViews', key: { guestCollaboratorId: 1, slateId: 1 }, name: 'launch_guest_receipt' },
])

const sameKey = (a, b) => JSON.stringify(Object.entries(a)) === JSON.stringify(Object.entries(b))

/**
 * deps: collection(name) -> a raw collection (indexes(), createIndex(key, options)), log.
 * -> { made: [names], kept: [names], failed: [{ name, error }] }
 */
export async function ensureLaunchIndexes({ collection, indexes = LAUNCH_INDEXES, log = console }) {
  const report = { made: [], kept: [], failed: [] }
  const existing = new Map()
  // a collection that does not exist yet has no indexes (NamespaceNotFound): make them now
  const indexesOf = async (name) => {
    if (!existing.has(name)) {
      existing.set(name, await collection(name).indexes().catch((error) => {
        if (error?.codeName === 'NamespaceNotFound' || error?.code === 26) return []
        throw error
      }))
    }
    return existing.get(name)
  }
  const ensure = async (spec) => {
    try {
      const present = await indexesOf(spec.collection)
      if (present.some((index) => sameKey(index.key, spec.key))) {
        report.kept.push(spec.name)
        return
      }
      await collection(spec.collection).createIndex(spec.key, { name: spec.name })
      present.push({ key: spec.key, name: spec.name })
      report.made.push(spec.name)
    } catch (error) {
      report.failed.push({ name: spec.name, error: error?.message || String(error) })
    }
  }
  // one at a time: index builds on the same collection never race each other
  await indexes.reduce((previous, spec) => previous.then(() => ensure(spec)), Promise.resolve())
  if (report.made.length) log.info?.(`launch-indexes-001: made ${report.made.join(', ')}`)
  if (report.failed.length) log.warn?.(`launch-indexes-001: could not make ${report.failed.map((f) => `${f.name} (${f.error})`).join(', ')}`)
  return report
}
