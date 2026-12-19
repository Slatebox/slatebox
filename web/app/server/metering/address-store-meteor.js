// address-store.mjs on this server's database: the key its hashes are made with, the day they begin, and the sweep
// (run on one server at a time: the meter's own tick, metering/meteor.js, and the course reports' timer).
import { hkdfSync, randomBytes } from 'node:crypto'
import { Mongo } from 'meteor/mongo'
import { MeterTotals, SystemSettings } from '../../imports/api/common/models'
import { SWEEP_EVERY_MS, createAddressPlaces, sweepAddressRows, sweepReportAddresses } from './address-store.mjs'
import { dayKey } from './policy.mjs'
import { loadMasterKey } from './vault.mjs'

// { key, hashedFrom }: made once, the same for every server. The key is mixed with the server's own encryption key when
// it has one, which is not in the database, so a copy of the database alone cannot try addresses against the hashes.
// The hashes begin with a UTC day at least 12 hours off, so a rolling release is over before any count moves.
const ROW = 'addressHashes'
let kept = null
const row = () => {
  kept ??= (async () => {
    const rows = SystemSettings.rawCollection()
    await rows.updateOne({ _id: ROW }, { $setOnInsert: { key: randomBytes(32).toString('base64'), hashedFrom: dayKey(Date.now() + 36 * 3_600_000) } }, { upsert: true }).catch((error) => {
      if (error?.code !== 11000) throw error
    })
    const { key, hashedFrom } = await rows.findOne({ _id: ROW })
    const master = loadMasterKey()?.key
    const own = Buffer.from(key, 'base64')
    return { hashedFrom, key: master ? Buffer.from(hkdfSync('sha256', master, own, Buffer.from('slatebox-address-counts'), 32)) : own }
  })().catch((error) => {
    kept = null
    throw error
  })
  return kept
}

export const { placeOf, hash: addressHash } = createAddressPlaces({ key: async () => (await row()).key, hashedFrom: async () => (await row()).hashedFrom })

let nextAt = 0
let after = null
/** A batch of expired address counters: the next one a minute later (the caller's tick) while there are more, then once an hour. */
export async function sweepAddressCounters(now = Date.now()) {
  if (now < nextAt) return
  // a failure waits the hour too
  nextAt = now + SWEEP_EVERY_MS
  const { deleted, next } = await sweepAddressRows(MeterTotals.rawCollection(), { now, after })
  after = next
  if (next) nextAt = 0
  if (deleted) console.log(`[addresses] deleted ${deleted} expired daily counters of network addresses`) // eslint-disable-line no-console
}

/** A batch of the addresses kept with course reports (learn/public-courses-meteor.js, its hourly timer). rows: the raw collection. */
export async function sweepReports(rows) {
  const { hashed, cleared } = await sweepReportAddresses(rows, { hash: (address) => addressHash('report', address) })
  if (hashed || cleared) console.log(`[addresses] course reports: ${hashed} addresses hashed, ${cleared} cleared`) // eslint-disable-line no-console
}
