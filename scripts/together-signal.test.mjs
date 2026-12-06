// The "together" signal (growth tick 69): a slate a second, different person (member or guest) joined live, recorded
// once per slate as the funnel side step 'together', counted under the slate owner's source. The launch watch reads it
// from growthEvents (step 'together', kind 'member' | 'guest'). Privacy: no slate id, account id, name or key in the event;
// the per-slate row keeps one person's one-way hash at most, and none once the slate is together.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { SIDE_STEPS, TOGETHER_KINDS, TOGETHER_STEPS, togetherKind } from '../web/app/imports/api/common/growth.mjs'
import { createGrowthFunnel, EXISTING_AFTER_MS } from '../web/app/server/growth/funnel-core.mjs'
import { TOGETHER_LIVE_MS, TOGETHER_TTL_DAYS, createTogether, ensureTogetherIndexes, presenceHash } from '../web/app/server/growth/together-core.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const T0 = Date.parse('2026-12-06T12:00:00Z')

// a small in-memory stand-in for a raw Mongo collection ($set, $unset, $inc, $setOnInsert, $exists, upsert, dup key)
const get = (doc, path) => path.split('.').reduce((v, k) => (v == null ? undefined : v[k]), doc)
function set(doc, path, value) {
  const keys = path.split('.')
  let at = doc
  for (const k of keys.slice(0, -1)) at = at[k] ??= {}
  at[keys.at(-1)] = value
}
const matches = (doc, filter) => Object.entries(filter).every(([path, want]) => (want && typeof want === 'object' && '$exists' in want ? (get(doc, path) !== undefined) === want.$exists : get(doc, path) === want))
function collection() {
  const rows = new Map()
  const indexes = []
  let next = 0
  return {
    rows,
    indexes,
    async insertOne(doc) {
      const _id = doc._id ?? `r${++next}`
      if (rows.has(_id)) { const e = new Error('dup'); e.code = 11000; throw e }
      rows.set(_id, { ...structuredClone(doc), _id })
      return { insertedId: _id }
    },
    async findOne(filter) { return structuredClone([...rows.values()].find((d) => matches(d, filter)) ?? null) },
    async updateOne(filter, update, options = {}) {
      let doc = [...rows.values()].find((d) => matches(d, filter))
      if (!doc) {
        if (!options.upsert) return { matchedCount: 0, modifiedCount: 0 }
        doc = { _id: filter._id ?? `r${++next}` }
        for (const [k, v] of Object.entries(update.$setOnInsert || {})) set(doc, k, structuredClone(v))
        rows.set(doc._id, doc)
      }
      for (const [k, v] of Object.entries(update.$set || {})) set(doc, k, structuredClone(v))
      for (const [k, v] of Object.entries(update.$inc || {})) set(doc, k, (get(doc, k) || 0) + v)
      for (const k of Object.keys(update.$unset || {})) delete doc[k]
      return { matchedCount: 1, modifiedCount: 1 }
    },
    async createIndex(spec, options) { indexes.push({ spec, options }) },
  }
}

function harness({ on = true, owners = { s1: 'owner1', s2: 'owner1' } } = {}) {
  let clock = T0
  const rooms = collection()
  const recorded = []
  const together = createTogether({
    rooms,
    on: () => on,
    now: () => clock,
    ownerOf: async (slateId) => owners[slateId] ?? null,
    record: async (r) => { recorded.push(r) },
    log: { warn() {} },
  })
  return { rooms, recorded, together, tick: (ms) => { clock += ms } }
}

test('the step: a side step with a known kind only (member or guest)', () => {
  assert.deepEqual([...TOGETHER_STEPS], ['together'])
  assert.ok(SIDE_STEPS.includes('together'))
  assert.deepEqual([...TOGETHER_KINDS], ['member', 'guest'])
  assert.equal(togetherKind('member'), 'member')
  assert.equal(togetherKind('guest'), 'guest')
  assert.equal(togetherKind('someone@example.com'), null)
  assert.equal(togetherKind(undefined), null)
})

test('one person alone, on any number of tabs and refreshes, is never together', async () => {
  const h = harness()
  assert.equal(await h.together.arrive({ slateId: 's1', personKey: 'alice-key', member: true }), false)
  h.tick(60_000)
  assert.equal(await h.together.arrive({ slateId: 's1', personKey: 'alice-key', member: true }), false)
  h.tick(15 * 60_000)
  assert.equal(await h.together.arrive({ slateId: 's1', personKey: 'alice-key', member: true }), false)
  assert.deepEqual(h.recorded, [])
})

test('a second, different person while the first is live: together, once per slate, for the owner, kind who made it two', async () => {
  const h = harness()
  await h.together.arrive({ slateId: 's1', personKey: 'alice-key', member: true })
  h.tick(5 * 60_000)
  assert.equal(await h.together.arrive({ slateId: 's1', personKey: 'guest-key', member: false }), true)
  assert.deepEqual(h.recorded, [{ ownerId: 'owner1', kind: 'guest' }])
  // a third person, the second again, the first again: still once
  assert.equal(await h.together.arrive({ slateId: 's1', personKey: 'carol-key', member: true }), false)
  assert.equal(await h.together.arrive({ slateId: 's1', personKey: 'guest-key' }), false)
  assert.equal(await h.together.arrive({ slateId: 's1', personKey: 'alice-key', member: true }), false)
  assert.equal(h.recorded.length, 1)
  // another slate of the same owner counts on its own
  await h.together.arrive({ slateId: 's2', personKey: 'alice2-key', member: true })
  assert.equal(await h.together.arrive({ slateId: 's2', personKey: 'bob2-key', member: true }), true)
  assert.deepEqual(h.recorded[1], { ownerId: 'owner1', kind: 'member' })
})

test('once per slate across server processes: a second process that sees the row together records nothing', async () => {
  const h = harness()
  await h.together.arrive({ slateId: 's1', personKey: 'a', member: true })
  await h.together.arrive({ slateId: 's1', personKey: 'b', member: true })
  const other = createTogether({ rooms: h.rooms, on: () => true, now: () => T0, ownerOf: async () => 'owner1', record: async (r) => h.recorded.push(r), log: { warn() {} } })
  assert.equal(await other.arrive({ slateId: 's1', personKey: 'c', member: true }), false)
  assert.equal(h.recorded.length, 1)
})

test('not at the same time: a second person after the first has gone is the one waiting, not together', async () => {
  const h = harness()
  await h.together.arrive({ slateId: 's1', personKey: 'alice-key', member: true })
  h.tick(TOGETHER_LIVE_MS + 1)
  assert.equal(await h.together.arrive({ slateId: 's1', personKey: 'bob-key', member: true }), false)
  assert.deepEqual(h.recorded, [])
  // and when alice comes back while bob is live, that is together
  h.tick(60_000)
  assert.equal(await h.together.arrive({ slateId: 's1', personKey: 'alice-key', member: true }), true)
  assert.deepEqual(h.recorded, [{ ownerId: 'owner1', kind: 'member' }])
})

test('a refresh keeps the first person live past the window', async () => {
  const h = harness()
  await h.together.arrive({ slateId: 's1', personKey: 'alice-key' })
  h.tick(15 * 60_000)
  await h.together.arrive({ slateId: 's1', personKey: 'alice-key' })
  h.tick(15 * 60_000)
  assert.equal(await h.together.arrive({ slateId: 's1', personKey: 'bob-key' }), true)
})

test('off (self-host, no Cloud license, funnel off) or a bad call: nothing kept, nothing recorded', async () => {
  const h = harness({ on: false })
  await h.together.arrive({ slateId: 's1', personKey: 'a' })
  await h.together.arrive({ slateId: 's1', personKey: 'b' })
  assert.equal(h.rooms.rows.size, 0)
  assert.deepEqual(h.recorded, [])
  const g = harness()
  assert.equal(await g.together.arrive({ slateId: '', personKey: 'a' }), false)
  assert.equal(await g.together.arrive({ slateId: 's1', personKey: null }), false)
  assert.equal(await g.together.arrive(), false)
  assert.equal(g.rooms.rows.size, 0)
})

test('privacy: the row keeps one one-way hash at most, none once together; never the key itself', async () => {
  const h = harness()
  await h.together.arrive({ slateId: 's1', personKey: 'alice-key', member: true })
  const row = h.rooms.rows.get('s1')
  assert.equal(row.first.k, presenceHash('alice-key'))
  assert.notEqual(row.first.k, 'alice-key')
  assert.ok(!JSON.stringify(row).includes('alice-key'))
  await h.together.arrive({ slateId: 's1', personKey: 'bob-key', member: true })
  const after = h.rooms.rows.get('s1')
  assert.equal(after.first, undefined)
  assert.deepEqual(Object.keys(after).sort(), ['_id', 'at', 'together'])
})

test('two people at the same moment (insert race): the loser reads the winner\'s row and makes it together', async () => {
  const h = harness()
  const rooms = h.rooms
  const realFind = rooms.findOne
  let first = true
  // the first read misses (the other person's insert lands in between)
  rooms.findOne = async (filter) => {
    if (first) { first = false; await rooms.insertOne({ _id: 's1', first: { k: presenceHash('other'), at: new Date(T0) }, at: new Date(T0) }); return null }
    return realFind(filter)
  }
  assert.equal(await h.together.arrive({ slateId: 's1', personKey: 'me', member: false }), true)
  assert.deepEqual(h.recorded, [{ ownerId: 'owner1', kind: 'guest' }])
})

test('never throws to the caller: a store error is not counted', async () => {
  const together = createTogether({ rooms: { findOne: async () => { throw new Error('down') } }, on: () => true, ownerOf: async () => 'o', record: async () => {}, log: { warn() {} } })
  assert.equal(await together.arrive({ slateId: 's1', personKey: 'a' }), false)
})

test('rows expire TOGETHER_TTL_DAYS after their last write', async () => {
  const rooms = collection()
  await ensureTogetherIndexes(rooms)
  assert.deepEqual(rooms.indexes, [{ spec: { at: 1 }, options: { expireAfterSeconds: TOGETHER_TTL_DAYS * 86400 } }])
})

// --- the funnel: per slate, no account mark, an event with no ids ---------------------------------------------
function funnel() {
  const events = collection()
  const days = collection()
  const people = collection()
  const growth = createGrowthFunnel({ events, days, people, io: {}, on: () => true, now: () => T0, log: { warn() {}, error() {} } })
  return { events, days, people, growth }
}

test('the funnel counts together for every slate (no once-per-account mark), under the owner\'s source; events carry no ids', async () => {
  const f = funnel()
  await f.people.insertOne({ _id: 'owner1', source: 'hn', campaign: null, firstDay: '2026-12-06', steps: {} })
  assert.equal(await f.growth.step({ userId: 'owner1', step: 'together', kind: 'guest' }), true)
  assert.equal(await f.growth.step({ userId: 'owner1', step: 'together', kind: 'member' }), true)
  assert.equal(await f.growth.step({ userId: 'owner1', step: 'together', kind: 'member' }), true)
  // an unknown kind is not counted
  assert.equal(await f.growth.step({ userId: 'owner1', step: 'together', kind: 'bob@example.com' }), false)
  const evs = [...f.events.rows.values()].filter((e) => e.step === 'together')
  assert.equal(evs.length, 3)
  for (const e of evs) {
    assert.deepEqual(Object.keys(e).filter((k) => k !== '_id').sort(), ['at', 'campaign', 'day', 'kind', 'source', 'step', 'week'])
    assert.equal(e.source, 'hn')
  }
  assert.deepEqual(evs.map((e) => e.kind), ['guest', 'member', 'member'])
  const day = [...f.days.rows.values()].filter((d) => d.step === 'together')
  assert.deepEqual(day.map((d) => [d.kind, d.n]).sort(), [['guest', 1], ['member', 2]])
})

test('the funnel: an account from before the funnel still counts its slates together; no people row (Do Not Track), none', async () => {
  const f = funnel()
  await f.people.insertOne({ _id: 'old', source: 'existing', campaign: null, firstDay: '2026-11-01', steps: {} })
  assert.ok(EXISTING_AFTER_MS > 0)
  assert.equal(await f.growth.step({ userId: 'old', step: 'together', kind: 'member' }), true)
  assert.equal(await f.growth.step({ userId: 'nobody', step: 'together', kind: 'member' }), false)
})

test('wiring: the canvas\'s room token (init and refresh) reports arrivals, never a picture\'s read-only one', () => {
  const src = read('web/app/server/methods/collaborators.js')
  assert.match(src, /import \{ growthArrive \} from '\.\.\/growth\/meteor'/)
  assert.match(src, /readOnly === true \|\| access\?\.code !== 'ok'/)
  // both methods report, with the slate's own id from the access check, never a value the caller sends
  assert.equal((src.match(/^\s+arrived\(user, access, /gm) || []).length, 2)
  assert.match(src, /slateId: String\(access\.slateId\)/)
  assert.match(src, /member: Boolean\(user && !user\.isAnonymous\)/)
  const glue = read('web/app/server/growth/meteor.js')
  assert.match(glue, /new Mongo\.Collection\('growthTogether'\)/)
  assert.match(glue, /growth\.step\(\{ userId: ownerId, step: 'together', kind \}\)/)
  assert.match(glue, /ensureTogetherIndexes\(togetherRooms\)/)
  // the relay access answer carries the slate id the arrival is keyed by
  assert.match(read('web/app/server/common/relay-access.mjs'), /slateId: slate\._id/)
})
