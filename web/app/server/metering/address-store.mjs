// What this server keeps of a visitor's network address, and for how long (the privacy page: 30 days). MIT, pure.
//
// - New rows never hold the address itself: placeOf() gives a keyed hash of its bucket (client-address.mjs
//   addressBucket). The same address has the same hash, so every count per address still works, and without this
//   server's key the hash says nothing.
// - The day's counters per address (MeterTotals `address:…:<UTC day>`) are read only on their own day, and were never
//   removed. sweepAddressRows deletes them after KEEP_DAYS, a small batch at a time. A row goes only when its whole key
//   is one of an address counter's and the day in it is past, and nothing was written to it since. Every other counter
//   in that collection (people, teams, the shared budget, staff, courses) stays, and so does any key not understood.
// - A report of a public course keeps who reported it; its address part is hashed, then cleared after KEEP_DAYS
//   (reports count together for a few days only: public-course-model.mjs hideDays).
import { createHmac } from 'node:crypto'
import { isIP } from 'node:net'

const DAY = 86_400_000
/** Two days inside the promise, so a server that was down for a day still keeps it. */
export const KEEP_DAYS = 28
export const SWEEP_BATCH = 500
export const SWEEP_EVERY_MS = 60 * 60_000

const HASH = /^h1_[0-9a-f]{32}$/
/** Whether a stored value is already a hash (hashOfAddress), not an address. */
export const isAddressHash = (value) => HASH.test(String(value))
/** The keyed hash of an address bucket, for one purpose: hashes made for two purposes cannot be matched up. */
export const hashOfAddress = (key, purpose, bucket) => `h1_${createHmac('sha256', key).update(`${purpose}:${bucket}`).digest('hex').slice(0, 32)}`

const dayOf = (at) => new Date(at).toISOString().slice(0, 10)

/**
 * key() → Buffer, the same on every server; hashedFrom() → the first UTC day ('2026-12-20') whose counts are kept under
 * the hash. Counts of a day begun under the address itself stay there until the day ends: changing keys in the middle of
 * a day would start every address's count of that day again, and give it the free agent allowance twice.
 */
export function createAddressPlaces({ key, hashedFrom }) {
  return {
    /** What a day's count for this address bucket is kept under at that moment; null for no address. */
    async placeOf(bucket, at = Date.now()) {
      if (!bucket) return null
      return dayOf(at) >= await hashedFrom() ? hashOfAddress(await key(), 'count', bucket) : bucket
    },
    /** A bucket's hash for another purpose, whatever the day. */
    hash: async (purpose, bucket) => (bucket ? hashOfAddress(await key(), purpose, bucket) : null),
  }
}

/**
 * The UTC day (ms) of an address counter's key, or null for any other key. The forms ever written: `address:<place>:<day>`
 * with an optional count name (guest, agent, agent-guest), the place an IP address, an IPv6 /64, or a hash.
 */
export function addressRowDay(id) {
  const parts = typeof id === 'string' ? /^address:(?:(?:guest|agent|agent-guest):)?(.+):(\d{4}-\d{2}-\d{2})$/.exec(id) : null
  if (!parts) return null
  const [, place, day] = parts
  if (!isAddressHash(place) && !isIP(place) && !(place.endsWith('/64') && isIP(place.slice(0, -3)) === 6)) return null
  const at = Date.parse(`${day}T00:00:00Z`)
  return Number.isFinite(at) && dayOf(at) === day ? at : null
}

/**
 * Deletes one batch of expired address counters. rows: the raw MeterTotals collection. → { deleted, next }
 * after: where the last batch ended (its `next`), so keys left alone are not read again and again.
 */
export async function sweepAddressRows(rows, { now = Date.now(), keepDays = KEEP_DAYS, batch = SWEEP_BATCH, after = null } = {}) {
  const before = now - keepDays * DAY
  // not written since: both times, so a row that has only one of them is judged by it
  const idle = { $nor: [{ updated: { $gte: before } }, { created: { $gte: before } }, { heldAt: { $gte: before } }] }
  const found = await rows.find({ _id: { ...(after ? { $gt: after } : { $gte: 'address:' }), $lt: 'address;' }, ...idle }, { projection: { _id: 1 }, sort: { _id: 1 }, limit: batch }).toArray()
  // the whole day is over, not only its start
  const expired = found.map((row) => row._id).filter((id) => { const day = addressRowDay(id); return day !== null && day + DAY <= before })
  const deleted = expired.length ? (await rows.deleteMany({ _id: { $in: expired }, ...idle })).deletedCount : 0
  return { deleted, next: found.length === batch ? found[found.length - 1]._id : null }
}

/**
 * One batch of course reports: an address kept as it was is hashed, and any kept longer than KEEP_DAYS is cleared. The
 * report stays. rows: the raw courseReports collection; hash(address) → its hash. → { hashed, cleared }
 */
export async function sweepReportAddresses(rows, { hash, now = Date.now(), keepDays = KEEP_DAYS, batch = SWEEP_BATCH } = {}) {
  const before = new Date(now - keepDays * DAY)
  const old = await rows.find({ addressHash: { $gt: '' }, at: { $lt: before } }, { projection: { _id: 1 }, limit: batch }).toArray()
  const cleared = old.length ? (await rows.updateMany({ _id: { $in: old.map((row) => row._id) }, at: { $lt: before } }, { $set: { addressHash: null } })).modifiedCount : 0
  const plain = await rows.find({ addressHash: { $gt: '', $not: HASH } }, { projection: { _id: 1, addressHash: 1 }, limit: batch }).toArray()
  for (const row of plain) await rows.updateOne({ _id: row._id, addressHash: row.addressHash }, { $set: { addressHash: await hash(row.addressHash) } })
  return { hashed: plain.length, cleared }
}
