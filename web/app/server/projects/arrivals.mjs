/* eslint-disable no-underscore-dangle */
// Who opened a project by its link (/p/<key>, ?p=<key>): one row per account and project, so that every door that asks
// about a slate of it can know, not only those the address reaches. A row holds a digest of the key, never the key; it is
// never sent to a browser and never copied into a slate, a comment, a message or the activity log.
//   - It counts while the project's link still has that very key: a link switched off or made new ends every row of it.
//   - A visit is a page opened with the key. DAYS without one, and the row counts no more; an open feed never renews it.
//   - It gives nothing by itself: project-access.mjs puts the link's own key where the address's key goes, so every limit
//     on a link holds for a row too. Read only there, and only for a person in a page.
// Pure Node, no Meteor. arrivals: the 'projectArrivals' collection (raw driver, or anything with the same calls).
import { createHash } from 'node:crypto'

const DAY = 24 * 60 * 60 * 1000
export const ARRIVAL_DAYS = 30
/** The most projects one account may be in by a link at a time: the ones visited longest ago go first. */
export const MOST_ARRIVALS = 200

const isId = (value) => typeof value === 'string' && value.length > 0 && value.length <= 128
const isKey = (value) => typeof value === 'string' && value.length > 0 && value.length <= 128
export const arrivalId = (userId, projectId) => `${userId}_${projectId}`
const digestOf = (projectId, key) => createHash('sha256').update(`${projectId}\n${key}`).digest('base64url')

// Whether a row still counts by its date; the link it was made with is asked for apart from this.
const current = (row, now) => Boolean(row) && now - row.at < ARRIVAL_DAYS * DAY

/** What a person's access rests on in their row, to compare (common/relay-seat-prints.mjs): it changes when the row ends. */
export const arrivalPrint = (row, now) => (current(row, now) ? row.digest : null)

export function createArrivals({ arrivals, now = () => new Date(), most = MOST_ARRIVALS }) {
  return {
    /** The person opened a page of the project (a drive) with its link's key; who calls has checked that key. */
    async arrived(userId, projectId, key) {
      if (!isId(userId) || !isId(projectId) || !isKey(key)) return
      const written = await arrivals.updateOne(
        { _id: arrivalId(userId, projectId) },
        { $set: { userId, projectId, digest: digestOf(projectId, key), at: now() } },
        { upsert: true }
      )
      if (!written.upsertedCount) return
      const rows = await arrivals.find({ userId }, { projection: { _id: 1 }, sort: { at: -1 } }).toArray()
      const over = rows.slice(most).map((row) => row._id)
      if (over.length) await arrivals.deleteMany({ _id: { $in: over } })
    },
    /** The key of the project's link, when this person came by it as it is now; else null. link(): the stored key, or null. */
    async keyOf(userId, projectId, link) {
      if (!isId(userId) || !isId(projectId)) return null
      const row = await arrivals.findOne({ _id: arrivalId(userId, projectId) }, { projection: { digest: 1, at: 1 } })
      if (!current(row, now())) return null
      const key = await link()
      return isKey(key) && digestOf(projectId, key) === row.digest ? key : null
    },
  }
}
