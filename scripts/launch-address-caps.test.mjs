// Launch week per-network knobs (owner 2026-12-06): the personalization allowance's people per network address
// (stored meter setting peoplePerAddress, default PEOPLE_PER_ADDRESS 5) and the public course builder's saved-account
// builds per network a day (learn.publicCourses buildsPerAddressPerDay).
import test from 'node:test'
import assert from 'node:assert/strict'
import { PEOPLE_PER_ADDRESS, holdAllowance, peoplePerAddressOf } from '../web/app/server/metering/allowance.mjs'
import { guardsPass } from '../web/app/server/metering/holds.mjs'
import { resolveMetering } from '../web/app/server/metering/policy.mjs'
import { DEFAULT_PUBLIC_COURSE_CAPS, checkPublicCourseCaps, publicCourseRefusalWords, resolvePublicCourseCaps } from '../web/app/imports/api/common/learn/public-course-caps.mjs'
import { createPublicCourseLedger } from '../web/app/server/learn/public-caps.mjs'
import { createWindowQuota } from '../web/app/server/actions/rate-limit.mjs'

const NOW = Date.UTC(2026, 11, 7, 15, 0, 0)

test('peoplePerAddress: the stored meter setting, else 5; anything odd keeps 5', () => {
  assert.equal(PEOPLE_PER_ADDRESS, 5)
  assert.equal(peoplePerAddressOf(resolveMetering({ stored: {} })), 5)
  assert.equal(peoplePerAddressOf(resolveMetering({ stored: { peoplePerAddress: 25 } })), 25)
  for (const bad of [0, -1, 2.5, '25', 1001, null]) assert.equal(peoplePerAddressOf({ peoplePerAddress: bad }), 5)
})

test('holdAllowance: one network address gets peoplePerAddress people\'s worth', async () => {
  const rows = new Map()
  const io = {
    async get(_, key) { return rows.get(key) ? { ...rows.get(key) } : null },
    async incIf(_, key, inc, guards) { const row = rows.get(key) || {}; if (!guardsPass(row, guards)) return false; for (const [k, v] of Object.entries(inc)) row[k] = (row[k] || 0) + v; rows.set(key, row); return true },
    async add(_, key, fields) { const row = rows.get(key) || {}; for (const [k, v] of Object.entries(fields)) row[k] = (row[k] || 0) + v; rows.set(key, row) },
  }
  const hold = (person, peoplePerAddress) => holdAllowance(io, { feature: 'personal.build', perDay: 3, peoplePerAddress, keys: { day: `user:${person}:d`, global: 'g', address: 'address:203.0.113.9:d' }, ceilingMicros: 1000, estimateMicros: 100, globalCap: 1e12, now: NOW })
  const taken = []
  for (let p = 0; p < 30; p++) for (let i = 0; i < 3; i++) taken.push(await hold('p' + p, 25))
  assert.equal(taken.filter((h) => h.ok).length, 75)
  assert.deepEqual([...new Set(taken.slice(75).map((h) => h.code))], ['address'])
  // left out: the old five people's worth
  rows.clear()
  const old = []
  for (let p = 0; p < 7; p++) for (let i = 0; i < 3; i++) old.push(await hold('q' + p))
  assert.equal(old.filter((h) => h.ok).length, 15)
})

function ledgerWorld() {
  const docs = new Map()
  const windows = {
    async findOneAndUpdate({ _id }, update) { const doc = docs.get(_id) || { _id, ...(update.$setOnInsert || {}) }; for (const [f, v] of Object.entries(update.$inc || {})) doc[f] = (doc[f] || 0) + v; docs.set(_id, doc); return { ...doc } },
    async updateOne(filter, update) { const doc = docs.get(filter._id); if (!doc) return { modifiedCount: 0 }; if (filter.count?.$gt !== undefined && !((doc.count || 0) > filter.count.$gt)) return { modifiedCount: 0 }; for (const [f, v] of Object.entries(update.$inc || {})) doc[f] = (doc[f] || 0) + v; return { modifiedCount: 1 } },
    async findOne({ _id }) { return docs.has(_id) ? { ...docs.get(_id) } : null },
  }
  const rows = new Map()
  const counters = {
    async get(_, key) { return rows.get(key) ? { ...rows.get(key) } : null },
    async incIf(_, key, inc, guards = []) { const row = rows.get(key) || {}; if (!guardsPass(row, guards)) return false; for (const [k, v] of Object.entries(inc)) row[k] = (row[k] || 0) + v; rows.set(key, row); return true },
    async add(_, key, fields) { const row = rows.get(key) || {}; for (const [k, v] of Object.entries(fields)) row[k] = (row[k] || 0) + v; rows.set(key, row) },
  }
  return createPublicCourseLedger({ counters, quota: createWindowQuota({ collection: windows, now: () => NOW }), now: () => NOW })
}

test('buildsPerAddressPerDay: saved accounts behind one network share it; own keys and guests are not counted by it', async () => {
  assert.equal(DEFAULT_PUBLIC_COURSE_CAPS.buildsPerAddressPerDay, 1000)
  assert.deepEqual(checkPublicCourseCaps({ buildsPerAddressPerDay: 10 }), { buildsPerAddressPerDay: 10 })
  const caps = resolvePublicCourseCaps({ deploy: { buildsPerAddressPerDay: 10 }, metered: true })
  const ledger = ledgerWorld()
  const results = []
  for (let p = 0; p < 4; p++) for (let i = 0; i < 4; i++) results.push(await ledger.startBuild({ caps, tier: 'member', userId: 'm' + p, addressBucket: '198.51.100.0', buildId: `b${p}-${i}` }))
  assert.equal(results.filter((r) => r.ok).length, 10)
  const refused = results.find((r) => !r.ok)
  assert.equal(refused.code, 'network')
  assert.match(refused.words, /Try tomorrow, or add your own key/)
  assert.equal(publicCourseRefusalWords('network'), refused.words)
  // the refused person's own build today was given back: from another network they still start one
  assert.equal((await ledger.startBuild({ caps, tier: 'member', userId: 'm3', addressBucket: '192.0.2.0', buildId: 'elsewhere' })).ok, true)
  // an own key pays: not counted by the network cap
  assert.equal((await ledger.startBuild({ caps, tier: 'ownKey', userId: 'k1', addressBucket: '198.51.100.0', buildId: 'own' })).ok, true)
  // a give-back frees the network's build too
  const ok = results.find((r) => r.ok)
  await ledger.giveBackBuild({ caps, build: ok.build, userId: 'm0', addressBucket: '198.51.100.0' })
  assert.equal((await ledger.startBuild({ caps, tier: 'pro', userId: 'p9', addressBucket: '198.51.100.0', buildId: 'after-giveback' })).ok, true)
  // no meter (self-host): not counted
  const selfHost = resolvePublicCourseCaps({ deploy: { buildsPerAddressPerDay: 1 }, metered: false })
  const sh = ledgerWorld()
  assert.equal((await sh.startBuild({ caps: selfHost, tier: 'member', userId: 'a', addressBucket: '198.51.100.0', buildId: 's1' })).ok, true)
  assert.equal((await sh.startBuild({ caps: selfHost, tier: 'member', userId: 'b', addressBucket: '198.51.100.0', buildId: 's2' })).ok, true)
})
