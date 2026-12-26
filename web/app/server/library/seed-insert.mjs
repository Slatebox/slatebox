// Inserts the start-up seeders make, safe when two servers seed at once. The seeding normally runs on one server at a
// time (server/startup-lease.mjs), but a lease can expire under a slow server, and a self-hosted install may run
// replicas without it. Where two servers write the same row, the one that lost the race reads what the winner wrote.
import { smallSteps } from '../common/memory-room.mjs'

/** A first start writes over a hundred items one after another: what the ones before took is given back on the way (a server of 1 GB has none to spare). */
const keepSmall = smallSteps()

export const isDuplicateKey = (error) => error?.code === 11000

/** Insert a row that may already be there. → true when this call wrote it, false when the _id was taken. */
export async function insertOnce(collection, doc) {
  try {
    await collection.insertOne(doc)
    return true
  } catch (error) {
    if (isDuplicateKey(error)) return false
    throw error
  }
}

/**
 * Insert a seeded library version (`${itemId}:${n}`). → true when this call wrote it; false when another server wrote
 * the same version first with the same content (contentHash), which is the same version. A version another server
 * wrote with different content throws (code version_raced): the version stays as that server wrote it, and the item
 * is not moved to content nobody stored.
 */
export async function insertVersionOnce(versions, row, { room = keepSmall } = {}) {
  await room()
  if (await insertOnce(versions, row)) return true
  const held = await versions.findOne({ _id: row._id })
  if (held && held.contentHash === row.contentHash) return false
  throw Object.assign(new Error(`Another server wrote library version ${row._id} with other content. It was left as that server wrote it.`), { code: 'version_raced' })
}

const aMoment = () => new Promise((resolve) => { setTimeout(resolve, 2000) })

/**
 * The number of the version a seeder writes for an item it finds: the next one. When the item's published version was
 * never written (the start that made the item was ended before it), that number. When the next number is taken by other
 * content, by a start that was ended before the item moved to it, the first free one after it: another build's words
 * would otherwise stop this item, and every one after it, at each start. A server that is writing right now moves the
 * item within a moment; then the number stays, and insertVersionOnce reports the race.
 *   existing  the item ({ _id, versionCount, publishedVersion }), current its published version's row, or null
 *   hash      the contentHash about to be written
 */
export async function versionToWrite({ items, versions, existing, current, hash, wait = aMoment }) {
  let n = (!current && existing.publishedVersion) || (existing.versionCount || 0) + 1
  for (let waited = false; ; n += 1) {
    const held = await versions.findOne({ _id: `${existing._id}:${n}` }, { projection: { contentHash: 1 } })
    if (!held || held.contentHash === hash) return n
    if (!waited) await wait()
    waited = true
    const item = await items.findOne({ _id: existing._id }, { projection: { versionCount: 1 } })
    if ((item?.versionCount || 0) >= n) return n
  }
}
