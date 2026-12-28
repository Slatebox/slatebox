// What this server keeps of a visitor's network address, and for how long (the privacy page: 30 days). MIT, pure.
//
// - New rows never hold the address itself: placeOf() gives a keyed hash of its bucket (client-address.mjs
//   addressBucket). The same address has the same hash, so every count per address still works, and without this
//   server's key the hash says nothing.
// - The day's counters per address (MeterTotals `address:…:<UTC day>`) are read only on their own day, and were never
//   removed. sweepAddressRows deletes them after KEEP_DAYS, a small batch at a time, where the server's settings allow it
//   (mayDeleteAddresses: off on Slatebox Cloud until turned on; countAddressRows says how many there are). A row goes only when its whole key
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
 * with an optional count name (guest, agent, agent-guest, unmade), the place an IP address, an IPv6 /64, or a hash.
 */
export function addressRowDay(id) {
  const parts = typeof id === 'string' ? /^address:(?:(?:guest|agent|agent-guest|unmade):)?(.+):(\d{4}-\d{2}-\d{2})$/.exec(id) : null
  if (!parts) return null
  const [, place, day] = parts
  if (!isAddressHash(place) && !isIP(place) && !(place.endsWith('/64') && isIP(place.slice(0, -3)) === 6)) return null
  const at = Date.parse(`${day}T00:00:00Z`)
  return Number.isFinite(at) && dayOf(at) === day ? at : null
}

/** Written inside the days kept: both times, so a row that has only one of them is judged by it. */
const writtenSince = (before) => [{ updated: { $gte: before } }, { created: { $gte: before } }, { heldAt: { $gte: before } }]
// one batch, read in the order of the keys: the expired address counters in it, and where it ended
async function readBatch(rows, { before, batch, after }) {
  const found = await rows.find({ _id: { ...(after ? { $gt: after } : { $gte: 'address:' }), $lt: 'address;' }, $nor: writtenSince(before) }, { projection: { _id: 1 }, sort: { _id: 1 }, limit: batch }).toArray()
  // the whole day is over, not only its start
  const expired = found.map((row) => row._id).filter((id) => { const day = addressRowDay(id); return day !== null && day + DAY <= before })
  return { found, expired, next: found.length === batch ? found[found.length - 1]._id : null }
}

/**
 * Deletes one batch of expired address counters. rows: the raw MeterTotals collection. → { deleted, next }
 * after: where the last batch ended (its `next`), so keys left alone are not read again and again.
 */
export async function sweepAddressRows(rows, { now = Date.now(), keepDays = KEEP_DAYS, batch = SWEEP_BATCH, after = null } = {}) {
  const before = now - keepDays * DAY
  const { expired, next } = await readBatch(rows, { before, batch, after })
  const deleted = expired.length ? (await rows.deleteMany({ _id: { $in: expired }, $nor: writtenSince(before) })).deletedCount : 0
  return { deleted, next }
}

/**
 * What sweepAddressRows would delete now, read the same way; nothing is written.
 * → { expired, oldest, newest (their UTC days, or null), other: idle keys it would leave alone because it does not know their form }
 */
export async function countAddressRows(rows, { now = Date.now(), keepDays = KEEP_DAYS, batch = 5000 } = {}) {
  const before = now - keepDays * DAY
  const out = { expired: 0, oldest: null, newest: null, other: 0 }
  let after = null
  do {
    const { found, expired, next } = await readBatch(rows, { before, batch, after })
    for (const day of expired.map((id) => id.slice(-10))) {
      if (!out.oldest || day < out.oldest) out.oldest = day
      if (!out.newest || day > out.newest) out.newest = day
    }
    out.expired += expired.length
    out.other += found.filter((row) => addressRowDay(row._id) === null).length
    after = next
  } while (after)
  return out
}

/**
 * Whether this server may delete expired address rows, and change the addresses kept with old course reports. Neither
 * can be undone, so Slatebox Cloud does it only once settings.metering.deleteExpiredAddresses is true; until then it logs
 * how many there are. Where someone hosts Slatebox themselves (public.env 'selfhost', never by Cloud's key) it is on
 * unless that setting is false: there is no meter there, so no counters, and nobody would read the log and turn it on.
 * Any other server (test, dev) is as Cloud. Only the values true and false count.
 */
export function mayDeleteAddresses({ settings = {}, cloud = false } = {}) {
  const set = settings?.metering?.deleteExpiredAddresses
  return !cloud && settings?.public?.env === 'selfhost' ? set !== false : set === true
}

/** The time to judge ages by: the earlier of this server's clock and the database's, so one clock that runs ahead deletes nothing early. */
export const earlierClock = (own, database) => {
  if (!Number.isFinite(own) || !Number.isFinite(database)) throw new Error('no time to judge ages by')
  return Math.min(own, database)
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

/** What sweepReportAddresses would change now; nothing is written. → { hash, clear } */
export async function countReportAddresses(rows, { now = Date.now(), keepDays = KEEP_DAYS } = {}) {
  const before = new Date(now - keepDays * DAY)
  return {
    hash: await rows.countDocuments({ addressHash: { $gt: '', $not: HASH }, $nor: [{ at: { $lt: before } }] }),
    clear: await rows.countDocuments({ addressHash: { $gt: '' }, at: { $lt: before } }),
  }
}
