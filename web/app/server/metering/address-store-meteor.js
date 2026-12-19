// address-store.mjs on this server's database: the key its hashes are made with, the day they begin, and the sweep
// (run on one server at a time: the meter's own tick, metering/meteor.js, and the course reports' timer).
import { hkdfSync, randomBytes } from 'node:crypto'
import { MeterTotals, SystemSettings } from '../../imports/api/common/models'
import { Meteor } from 'meteor/meteor'
import { cloudOn } from '../cloud-lock-meteor'
import { SWEEP_EVERY_MS, countAddressRows, countReportAddresses, createAddressPlaces, earlierClock, mayDeleteAddresses, sweepAddressRows, sweepReportAddresses } from './address-store.mjs'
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

const say = (words) => console.log(`[addresses] ${words}`) // eslint-disable-line no-console
const LOG_EVERY_MS = 24 * SWEEP_EVERY_MS
const OFF = 'Nothing was changed: settings.metering.deleteExpiredAddresses is not true.'
// read each time, so nothing at start decides it for good
const deleting = () => mayDeleteAddresses({ settings: Meteor.settings, cloud: cloudOn() })
const clock = async (now) => earlierClock(now, new Date((await MeterTotals.rawDatabase().command({ hello: 1 })).localTime).getTime())

let nextAt = 0
let after = null
/**
 * A batch of expired address counters: the next one a minute later (the caller's tick) while there are more, then once
 * an hour. Where deleting is not turned on, once a day: how many there are, in the log, and nothing is written.
 */
export async function sweepAddressCounters(now = Date.now()) {
  if (now < nextAt) return
  // a failure waits the hour too
  nextAt = now + SWEEP_EVERY_MS
  const rows = MeterTotals.rawCollection()
  const at = await clock(now)
  if (!deleting()) {
    const { expired, oldest, newest, other } = await countAddressRows(rows, { now: at })
    say(`would delete ${expired} expired daily counters of network addresses${expired ? ` (${oldest} to ${newest})` : ''}; ${other} old keys of another form would stay. ${OFF}`)
    nextAt = now + LOG_EVERY_MS
    return
  }
  const { deleted, next } = await sweepAddressRows(rows, { now: at, after })
  after = next
  if (next) nextAt = 0
  if (deleted) say(`deleted ${deleted} expired daily counters of network addresses`)
}

let reportsSaid = -Infinity
/** A batch of the addresses kept with course reports (learn/public-courses-meteor.js, its hourly timer). rows: the raw collection. */
export async function sweepReports(rows, now = Date.now()) {
  const on = deleting()
  if (!on && now - reportsSaid < LOG_EVERY_MS) return
  const at = await clock(now)
  if (!on) {
    const { hash, clear } = await countReportAddresses(rows, { now: at })
    say(`course reports: would hash ${hash} addresses and clear ${clear}. ${OFF}`)
    reportsSaid = now
    return
  }
  const { hashed, cleared } = await sweepReportAddresses(rows, { now: at, hash: (address) => addressHash('report', address) })
  if (hashed || cleared) say(`course reports: ${hashed} addresses hashed, ${cleared} cleared`)
}
