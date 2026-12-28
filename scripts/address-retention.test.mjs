// What the server keeps of a visitor's network address (web/app/server/metering/address-store.mjs). The privacy page
// says 30 days; the daily counters per address were never deleted. Expired ones go now, and nothing else in their
// collection does: it also holds what people, teams and Slatebox spent. New rows keep a keyed hash, not the address.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { meteor } from './meteor-stubs.mjs'
import { meterWorld, NOW } from './fixtures/meter-world.mjs'
import { createMemoryDb } from './fakes/mongo-memory.mjs'
import { KEEP_DAYS, addressRowDay, countAddressRows, countReportAddresses, createAddressPlaces, earlierClock, hashOfAddress, isAddressHash, mayDeleteAddresses, sweepAddressRows, sweepReportAddresses } from '../web/app/server/metering/address-store.mjs'
import { installMeter, runAIAction } from '../web/app/server/metering/context.mjs'
import { DEFAULT_METERING, dayKey, monthKey } from '../web/app/server/metering/policy.mjs'
import { createRateLimiter } from '../web/app/server/actions/rate-limit.mjs'

const DAY = 86_400_000
const KEY = Buffer.alloc(32, 7)
const ADDRESS = '203.0.113.9'
const HASH = hashOfAddress(KEY, 'count', ADDRESS)
const day = (ago) => dayKey(NOW - ago * DAY)
const rowsOf = async (docs) => {
  const rows = createMemoryDb().meterTotals
  await rows.insertMany(docs)
  return rows
}
const ids = (rows) => [...rows.docs.keys()].sort()
const sweepAll = async (rows, options = {}) => {
  let after = null
  let deleted = 0
  let rounds = 0
  do {
    const out = await sweepAddressRows(rows, { now: NOW, ...options, after })
    deleted += out.deleted
    after = out.next
    rounds += 1
  } while (after && rounds < 1000)
  return { deleted, rounds }
}
test.afterEach(() => installMeter(null))

test('the promise is 30 days, and the sweep keeps it with two to spare', () => {
  assert.ok(KEEP_DAYS <= 28)
})

test('only a whole address counter key has a day: anything else is never read as one', () => {
  const at = Date.parse('2026-11-01T00:00:00Z')
  for (const place of [ADDRESS, '2001:db8:1:2::/64', 'fd00:1:2:3::5', HASH]) {
    for (const name of ['', 'guest:', 'agent:', 'agent-guest:', 'unmade:']) assert.equal(addressRowDay(`address:${name}${place}:2026-11-01`), at, `${name}${place}`)
  }
  for (const id of [
    'address:203.0.113.9', 'address:203.0.113.9:2026-11', 'address:203.0.113.9:2026-11-31', 'address:203.0.113.9:2026-11-01:x', 'address:203.0.113.9:2026-11-01 ',
    'address:everyone:2026-11-01', 'address:business:203.0.113.9:2026-11-01', 'address::2026-11-01', 'address:999.1.1.1:2026-11-01', 'address:203.0.113.0/24:2026-11-01',
    'user:203.0.113.9:2026-11-01', 'user:address:2026-11-01', 'global:2026-11-01', 'staff:2026-11', `xaddress:${ADDRESS}:2026-11-01`, 'address:h1_short:2026-11-01', null, 7, undefined,
  ]) assert.equal(addressRowDay(id), null, String(id))
})

test('the sweep deletes expired address counters and not one other row', async () => {
  const old = { updated: NOW - 60 * DAY, created: NOW - 60 * DAY }
  const expired = [
    { _id: `address:${ADDRESS}:${day(60)}`, ...old, drafts: 3 },
    { _id: `address:guest:${ADDRESS}:${day(60)}`, ...old, start: 2 },
    { _id: `address:agent-guest:2001:db8:1:2::/64:${day(60)}`, ...old, agentUses: 4 },
    { _id: `address:agent:${HASH}:${day(60)}`, ...old, agentUses: 1 },
    // made, then refused by its guard: only `created`
    { _id: `address:198.51.100.4:${day(29)}`, created: NOW - 29 * DAY },
    { _id: `address:198.51.100.5:${day(60)}` },
  ]
  const kept = [
    // billing and usage, as old as any
    { _id: `user:u1:${day(60)}`, ...old, freeMicros: 10 }, { _id: 'user:u1:2026-08', ...old, aiMicros: 900 },
    { _id: `user:${ADDRESS}:${day(60)}`, ...old }, { _id: `user:address:${ADDRESS}:${day(60)}`, ...old },
    { _id: `global:${day(60)}`, ...old, freeMicros: 5 }, { _id: 'global:2026-08', ...old, proMicros: 7 },
    { _id: 'staff:2026-08', ...old }, { _id: `course-public:${day(60)}`, ...old }, { _id: 'pool:team1:2026-08', ...old }, { _id: 'team:t1:2026-08', ...old },
    // address counters still inside the 28 days, today's, and one to come
    { _id: `address:${ADDRESS}:${day(0)}`, updated: NOW }, { _id: `address:${ADDRESS}:${day(27)}`, updated: NOW - 27 * DAY },
    { _id: `address:${ADDRESS}:${day(28)}`, updated: NOW - 28 * DAY - 1 }, { _id: `address:${ADDRESS}:${day(-1)}`, ...old },
    // an old day in the key, but written since: its age is not proven
    { _id: `address:agent:${ADDRESS}:${day(59)}`, ...old, updated: NOW - DAY }, { _id: `address:agent:${ADDRESS}:${day(58)}`, ...old, created: NOW }, { _id: `address:agent:${ADDRESS}:${day(57)}`, ...old, heldAt: NOW },
    // look-alikes the sweep does not understand
    { _id: 'address:everyone:2026-01-01', ...old }, { _id: `address:${ADDRESS}`, ...old }, { _id: `address:${ADDRESS}:2026-02-31`, ...old }, { _id: `address-book:u1:${day(60)}`, ...old }, { _id: `addresses:${day(60)}`, ...old },
  ]
  for (const batch of [500, 3, 1]) {
    const rows = await rowsOf([...expired, ...kept])
    // the count a server logs while deleting is off: the same rows, and nothing written
    const before = JSON.stringify([...rows.docs])
    assert.deepEqual(await countAddressRows(rows, { now: NOW, batch }), { expired: expired.length, oldest: day(60), newest: day(29), other: 3 })
    assert.equal(JSON.stringify([...rows.docs]), before)
    const { deleted } = await sweepAll(rows, { batch })
    assert.equal(deleted, expired.length, `batch ${batch}`)
    assert.deepEqual(ids(rows), kept.map((row) => row._id).sort())
    for (const row of kept) assert.deepEqual(await rows.findOne({ _id: row._id }), row, 'and is as it was')
    assert.equal((await sweepAll(rows, { batch })).deleted, 0)
  }
})

test('small batches, and keys it leaves alone never stop it', async () => {
  const odd = Array.from({ length: 12 }, (_, i) => ({ _id: `address:a-${String(i).padStart(2, '0')}:${day(60)}`, updated: 1 }))
  const real = Array.from({ length: 25 }, (_, i) => ({ _id: `address:h1_${createHash('md5').update(String(i)).digest('hex')}:${day(40)}`, updated: NOW - 40 * DAY }))
  const rows = await rowsOf([...odd, ...real])
  const asked = []
  const watched = { ...rows, deleteMany: (query) => { asked.push(query._id.$in.length); return rows.deleteMany(query) } }
  assert.equal((await sweepAll(watched, { batch: 10 })).deleted, 25)
  assert.ok(asked.every((n) => n <= 10))
  assert.deepEqual(ids(rows), odd.map((row) => row._id))
})

test('a row written between the read and the delete stays', async () => {
  const id = `address:${ADDRESS}:${day(60)}`
  const rows = await rowsOf([{ _id: id, updated: NOW - 60 * DAY }])
  const racing = { ...rows, find: (...args) => ({ async toArray() { const found = await rows.find(...args).toArray(); await rows.updateOne({ _id: id }, { $set: { updated: NOW } }); return found } }) }
  assert.equal((await sweepAddressRows(racing, { now: NOW })).deleted, 0)
  assert.deepEqual(ids(rows), [id])
})

test('a course report keeps who and why; its address is hashed, then cleared', async () => {
  const reports = createMemoryDb().courseReports
  const at = (ago) => new Date(NOW - ago * DAY)
  const hash = async (bucket) => hashOfAddress(KEY, 'report', bucket)
  await reports.insertMany([
    { _id: 'new-plain', userId: 'a', addressHash: ADDRESS, reason: 'spam', at: at(1), status: 'open' },
    { _id: 'old-plain', userId: 'b', addressHash: '2001:db8:1:2::/64', reason: 'spam', at: at(40), status: 'open' },
    { _id: 'old-hash', userId: 'c', addressHash: HASH, reason: 'harmful', at: at(29), status: 'closed' },
    { _id: 'none', userId: 'd', addressHash: null, reason: 'spam', at: at(90), status: 'open' },
  ])
  const before = JSON.stringify([...reports.docs])
  assert.deepEqual(await countReportAddresses(reports, { now: NOW }), { hash: 1, clear: 2 })
  assert.equal(JSON.stringify([...reports.docs]), before, 'counting changes nothing')
  assert.deepEqual(await sweepReportAddresses(reports, { hash, now: NOW }), { hashed: 1, cleared: 2 })
  assert.deepEqual(await sweepReportAddresses(reports, { hash, now: NOW }), { hashed: 0, cleared: 0 })
  const left = await reports.find({}).toArray()
  assert.deepEqual(left.map((row) => [row._id, row.userId, row.reason, row.status]), [['new-plain', 'a', 'spam', 'open'], ['old-plain', 'b', 'spam', 'open'], ['old-hash', 'c', 'harmful', 'closed'], ['none', 'd', 'spam', 'open']])
  assert.deepEqual(left.map((row) => row.addressHash), [await hash(ADDRESS), null, null, null])
})

test('the hash: the same for one address, different for another, for another purpose and under another key', () => {
  assert.ok(isAddressHash(HASH))
  assert.equal(hashOfAddress(KEY, 'count', ADDRESS), HASH)
  for (const other of [hashOfAddress(KEY, 'count', '203.0.113.10'), hashOfAddress(KEY, 'report', ADDRESS), hashOfAddress(Buffer.alloc(32, 8), 'count', ADDRESS)]) assert.notEqual(other, HASH)
  assert.equal(isAddressHash(ADDRESS), false)
})

test('a guest\'s limits hold under the hash, and a day begun under the address ends under it', async () => {
  const settings = { ...structuredClone(DEFAULT_METERING), free: { ...DEFAULT_METERING.free, proRequiredFrom: 'now' }, ownKeys: true }
  settings.agentAllowance = { ...settings.agentAllowance, guestPerDay: 10, guestPerAddressPerDay: 6 }
  let at = NOW
  const places = createAddressPlaces({ key: async () => KEY, hashedFrom: async () => dayKey(NOW + DAY) })
  const w = await meterWorld({ person: { anonymous: true, emailVerified: false }, address: ADDRESS, settings, clock: () => at, placeOf: places.placeOf })
  const ask = () => runAIAction({ feature: 'welcome' }, async () => true).then(() => true, () => false)
  const counts = async () => { let ok = 0; for (let i = 0; i < 9; i += 1) if (await ask()) ok += 1; return ok }
  assert.equal(await counts(), 6, 'today, under the address as before')
  assert.ok(w.stores.counters.has(`address:agent-guest:${ADDRESS}:${dayKey(at)}`))
  at = NOW + DAY
  assert.equal(await counts(), 6, 'from the next day, under the hash: the same limit')
  assert.ok(w.stores.counters.has(`address:agent-guest:${HASH}:${dayKey(at)}`))
  assert.deepEqual([...w.stores.counters.keys()].filter((key) => key.includes(ADDRESS) && key.endsWith(dayKey(at))), [])
  assert.ok(w.stores.counters.has(`user:u1:${dayKey(at)}`) && w.stores.counters.has(`global:${monthKey(at)}`))
})

test('a visitor\'s reads are counted the same under a hash', async () => {
  const windows = createMemoryDb().apiRateWindows
  const limiter = createRateLimiter({ collection: windows, now: () => NOW, placeOf: async (bucket) => hashOfAddress(KEY, 'reads', bucket) })
  let allowed = 0
  for (let i = 0; i < 90; i += 1) if ((await limiter.take({ kind: 'visitor', address: '2001:db8:1:2::/64' })).allowed) allowed += 1
  assert.equal(allowed, limiter.limits.perAddress)
  assert.equal((await limiter.take({ kind: 'visitor', address: ADDRESS })).allowed, true)
  assert.ok(ids(windows).every((id) => !id.includes('2001:db8') && !id.includes(ADDRESS)), ids(windows).join(' '))
})

test('on a server: one key and one first day for every process, and nothing is deleted until the setting says so', async () => {
  const store = await import('../web/app/server/metering/address-store-meteor.js')
  const first = await store.addressHash('report', ADDRESS)
  assert.ok(isAddressHash(first))
  const row = await meteor.db.systemSettings.findOne({ _id: 'addressHashes' })
  assert.match(row.hashedFrom, /^\d{4}-\d\d-\d\d$/)
  const wait = Date.parse(`${row.hashedFrom}T00:00:00Z`) - Date.now()
  assert.ok(wait >= 12 * 3_600_000 && wait <= 36 * 3_600_000, 'a rolling release is over before the counts move')
  assert.equal(await store.placeOf(ADDRESS, Date.now()), ADDRESS)
  assert.ok(isAddressHash(await store.placeOf(ADDRESS, Date.now() + 2 * DAY)))
  assert.equal(await store.placeOf(null), null)
  const { MeterTotals } = await import('../web/app/imports/api/common/models.js')
  const rows = MeterTotals.rawCollection()
  const reports = meteor.db.courseReports
  let now = Date.now()
  const past = dayKey(now - 40 * DAY)
  await rows.insertMany([{ _id: `address:${ADDRESS}:${past}`, updated: now - 40 * DAY }, { _id: `user:u1:${past}`, updated: now - 40 * DAY }])
  await reports.insertMany([{ _id: 'r1', userId: 'a', addressHash: ADDRESS, at: new Date(now - 40 * DAY) }, { _id: 'r2', userId: 'b', addressHash: ADDRESS, at: new Date(now) }])
  const said = []
  const log = console.log
  console.log = (line) => said.push(line)
  const settings = meteor.Meteor.settings
  try {
    // off, as on Slatebox Cloud: counted in the log once a day, with no address in it, and nothing written
    for (const metering of [undefined, {}, { deleteExpiredAddresses: false }, { deleteExpiredAddresses: 'true' }, { deleteExpiredAddresses: 1 }]) {
      meteor.Meteor.settings = { ...settings, public: { env: 'prod' }, metering }
      const before = meteor.snapshot()
      const at = said.length
      await store.sweepAddressCounters(now)
      await store.sweepAddressCounters(now + 60_000)
      await store.sweepReports(reports, now)
      await store.sweepReports(reports, now + 60_000)
      assert.equal(meteor.snapshot(), before)
      assert.equal(said.length, at + 2)
      assert.match(said[at], /would delete 1 expired daily counters .*deleteExpiredAddresses is not true/)
      assert.match(said[at + 1], /would hash 1 addresses and clear 1\./)
      now += DAY
    }
    meteor.Meteor.settings = { ...settings, public: { env: 'prod' }, metering: { deleteExpiredAddresses: true } }
    await store.sweepAddressCounters(now)
    await store.sweepReports(reports, now)
  } finally {
    console.log = log
    meteor.Meteor.settings = settings
  }
  assert.ok(!said.join(' ').includes(ADDRESS))
  assert.deepEqual(ids(rows), [`user:u1:${past}`])
  assert.equal((await reports.findOne({ _id: 'r1' })).addressHash, null)
  assert.equal((await reports.findOne({ _id: 'r2' })).addressHash, first)
})

test('deleting is off on Slatebox Cloud and on any server whose kind is not known, until the setting says true', () => {
  const on = (env, value, cloud = false) => mayDeleteAddresses({ cloud, settings: { public: { env }, ...(value !== undefined && { metering: { deleteExpiredAddresses: value } }) } })
  for (const env of ['prod', 'test', 'dev', undefined]) {
    assert.equal(on(env), false, env)
    assert.equal(on(env, 'true'), false)
    assert.equal(on(env, true), true)
  }
  assert.equal(on('selfhost'), true, 'a server someone hosts themselves')
  assert.equal(on('selfhost', false), false)
  assert.equal(on('selfhost', undefined, true), false, 'Cloud by its key, whatever env says')
  assert.equal(mayDeleteAddresses(), false)
})

test('a clock that runs ahead deletes nothing early: the earlier of the server\'s and the database\'s counts', async () => {
  assert.equal(earlierClock(NOW + 400 * DAY, NOW), NOW)
  assert.equal(earlierClock(NOW, NOW + 400 * DAY), NOW)
  for (const bad of [NaN, undefined, null]) assert.throws(() => earlierClock(NOW, bad))
  const today = { _id: `address:${ADDRESS}:${day(0)}`, updated: NOW }
  const rows = await rowsOf([today])
  assert.equal((await sweepAddressRows(rows, { now: earlierClock(NOW + 400 * DAY, NOW) })).deleted, 0)
  assert.match(readFileSync(new URL('../web/app/server/metering/address-store-meteor.js', import.meta.url), 'utf8'), /const at = await clock\(now\)\n  if \(!deleting\(\)\)/)
})
