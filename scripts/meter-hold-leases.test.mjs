// A free agent request cut off by a server restart keeps nobody waiting for long (2026-12-21). What it had set aside sat
// on counters it shares with everyone, and those were cleared only after 15 minutes without a new hold: never, on a busy
// day. Each request's hold now has a lease its server keeps marking (metering/hold-leases.mjs); one that goes quiet is
// given back, and one that is running never is. The real holds, records and leases run here over stores that write one step at a time.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { BEAT_MS, QUIET_MS, createHoldLeases, sweepDeadHolds } from '../web/app/server/metering/hold-leases.mjs'
import { AGENT_FIELD, DEFAULT_AGENT_ALLOWANCE as A, countAgentUse, giveBackAgentHold, holdAgentAllowance } from '../web/app/server/metering/agent-allowance.mjs'
import { guardsPass, holdPlan, lowerHold, raiseHold, releaseHold } from '../web/app/server/metering/holds.mjs'
import { recordUsage } from '../web/app/server/metering/record.mjs'
import { DEFAULT_METERING } from '../web/app/server/metering/policy.mjs'

const tick = () => new Promise((resolve) => setImmediate(resolve))
const T0 = Date.UTC(2026, 11, 21, 15)
const HELD = ['agentHeldMicros', 'agentGuestHeldMicros', 'heldMicros']

/** The meterHolds collection: the few MongoDB methods the leases use, each one step. */
function holdsCollection() {
  const docs = new Map()
  const passes = (doc, q) => Object.entries(q).every(([k, v]) => (v?.$in ? v.$in.includes(doc[k]) : v?.$lt !== undefined ? doc[k] < v.$lt : doc[k] === v))
  const matching = (q) => [...docs.values()].filter((d) => passes(d, q))
  const write = (doc, u) => { Object.assign(doc, u.$set || {}); for (const [k, v] of Object.entries(u.$inc || {})) doc[k] += v }
  return {
    docs,
    async insertOne(doc) { await tick(); docs.set(doc._id, { ...doc }) },
    async updateOne(q, u, { upsert = false } = {}) { await tick(); const [doc] = matching(q); if (doc) write(doc, u); else if (upsert) docs.set(q._id, { ...q, ...u.$set }); return { matchedCount: doc ? 1 : 0, upsertedCount: !doc && upsert ? 1 : 0 } },
    async updateMany(q, u) { await tick(); const all = matching(q); for (const doc of all) write(doc, u); return { matchedCount: all.length } },
    async deleteOne(q) { await tick(); const [doc] = matching(q); if (doc) docs.delete(doc._id); return { deletedCount: doc ? 1 : 0 } },
    async findOneAndDelete(q) { await tick(); const [doc] = matching(q); if (doc) docs.delete(doc._id); return doc || null },
    find: (q) => ({ toArray: async () => { await tick(); return matching(q).map((d) => ({ ...d })) } }),
  }
}

/** One database and any number of servers over it, on one clock. */
function world() {
  const rows = new Map()
  const coll = holdsCollection()
  const events = new Set()
  const clock = { now: T0 }
  let ids = 0
  const add = (key, fields) => { const row = { ...(rows.get(key) || {}) }; for (const [k, v] of Object.entries(fields)) row[k] = (row[k] || 0) + v; rows.set(key, row) }
  const server = () => {
    const leases = createHoldLeases({ coll: () => coll, newId: () => `h${ids += 1}`, now: () => clock.now })
    return {
      leases,
      async get(_, key) { await tick(); return rows.get(key) ? { ...rows.get(key) } : null },
      async incIf(_, key, inc, guards) { await tick(); if (!guardsPass(rows.get(key) || {}, guards)) return false; add(key, inc); return true },
      async add(_, key, fields) { await tick(); add(key, fields) },
      async insertEvent({ ref }) { if (events.has(ref)) return false; events.add(ref); return true },
      async inc(key, fields) { await tick(); add(key, fields) },
    }
  }
  const sweep = (io) => sweepDeadHolds(io.leases, (lease) => giveBackAgentHold(io, lease, clock.now))
  const shared = () => rows.get('gd') || {}
  /** Every held amount on every row is what the open leases add up to: nothing stranded, nothing given back twice. */
  const agrees = () => {
    const sums = {}
    for (const { keys, guestShare, leftMicros } of coll.docs.values()) for (const [name, key] of Object.entries(keys)) {
      const fields = name === 'global' ? ['heldMicros'] : ['agentHeldMicros', ...(name === 'globalDay' && guestShare ? ['agentGuestHeldMicros'] : [])]
      for (const f of fields) sums[`${key} ${f}`] = (sums[`${key} ${f}`] || 0) + leftMicros
    }
    for (const [key, row] of rows) for (const f of HELD) assert.equal(row[f] || 0, sums[`${key} ${f}`] || 0, `${key} ${f}`)
  }
  return { rows, coll, clock, server, sweep, shared, agrees }
}
const run = (n) => ({ tier: 'guest', perDay: 10, perAddress: 40, keys: { day: `u${n}`, global: 'g', globalDay: 'gd', address: `a${n}` }, globalCap: 1_100_000_000, ...A, now: T0, fits: true, estimateMicros: 280_000, ceilingMicros: 640_000, aimMicros: 430_000 })
const plain = (n) => ({ ...run(n), fits: false, aimMicros: null, estimateMicros: 25_000, ceilingMicros: 150_000 })
let refs = 0
const spend = (io, hold, costMicros) => recordUsage(io, { ref: `s${refs += 1}`, payer: { type: 'user', id: 'x' }, actorId: 'x', kind: 'ai', route: 'allowance', feature: 'infographic', model: 'm', units: 1, costMicros, now: T0, settings: structuredClone(DEFAULT_METERING), hold })

test('sixteen runs cut off by a restart hold the guests\' whole day; minutes later it is free, though other people never stop asking, and a run still going keeps its hold', async () => {
  const w = world()
  const died = w.server()
  const alive = w.server()
  const going = await holdAgentAllowance(alive, run('going'))
  let n = 0
  while ((await holdAgentAllowance(died, run(n))).ok) n += 1
  assert.ok(n >= 13, `${n} runs`)
  assert.equal((await holdAgentAllowance(alive, plain('waiting'))).code, 'crowded')
  // the server is gone. The other one goes on marking its own run, whatever that run is waiting for, and sweeping
  let freedAt = null
  for (let at = BEAT_MS; at <= QUIET_MS + 60_000; at += BEAT_MS) {
    w.clock.now = T0 + at
    await alive.leases.beat()
    await w.sweep(alive)
    w.agrees()
    const next = await holdAgentAllowance(alive, plain(`t${at}`))
    if (next.ok) { freedAt ??= at; await releaseHold(alive, next, { ok: true }, w.clock.now) }
  }
  assert.ok(freedAt > QUIET_MS - BEAT_MS && freedAt <= QUIET_MS + BEAT_MS, `free after ${freedAt / 1000} s`)
  // the run that was going all along still holds what it held, and gives it back once
  assert.equal(w.shared().agentGuestHeldMicros, going.leftMicros)
  await spend(alive, going, 100_000)
  await raiseHold(alive, going, { wantMicros: 50_000, leastMicros: 50_000, now: T0 })
  w.agrees()
  await releaseHold(alive, going, { ok: true }, T0)
  w.agrees()
  assert.equal(w.coll.docs.size, 0)
  assert.equal(w.shared().agentMicros, 100_000)
  assert.equal(w.shared().agentHeldMicros, 0)
})

test('a dead run is given back only what it had not spent, once, however many servers sweep at the same time', async () => {
  const w = world()
  const [died, one, two] = [w.server(), w.server(), w.server()]
  const hold = await holdAgentAllowance(died, run(1))
  await spend(died, hold, 90_000)
  w.clock.now += QUIET_MS + 1
  const swept = await Promise.all([w.sweep(one), w.sweep(two)])
  assert.equal(swept[0] + swept[1], 1)
  assert.deepEqual([w.shared().agentHeldMicros, w.shared().agentMicros, w.rows.get('u1').agentHeldMicros, w.rows.get('g').heldMicros], [0, 90_000, 0, 0])
})

test('a server frozen past the quiet time finds its hold gone: it gives nothing back a second time, holds nothing more, and is told to stop', async () => {
  for (const wakes of ['beat', 'spend', 'raise', 'end']) {
    const w = world()
    const [frozen, other] = [w.server(), w.server()]
    const hold = await holdAgentAllowance(frozen, run(1))
    w.clock.now += QUIET_MS + 1
    await w.sweep(other)
    const next = await holdAgentAllowance(other, run(2))
    if (wakes === 'beat') await frozen.leases.beat()
    if (wakes === 'spend') await spend(frozen, hold, 50_000)
    if (wakes === 'raise') assert.equal((await raiseHold(frozen, hold, { wantMicros: 10_000, leastMicros: 10_000, now: T0 })).micros, 0)
    if (wakes !== 'end') assert.equal(hold.freed, true, wakes)
    await releaseHold(frozen, hold, { ok: true }, T0)
    assert.equal(w.shared().agentGuestHeldMicros, next.leftMicros, `${wakes}: only the other run's hold is there`)
    w.agrees()
    assert.equal(w.shared().agentMicros || 0, wakes === 'spend' ? 50_000 : 0, 'what it spent still counts')
  }
})

test('when a lease cannot be written the request still runs, and its hold is kept, never lost count of', async () => {
  const w = world()
  const io = w.server()
  const say = console.error
  console.error = () => {}
  try {
    w.coll.insertOne = async () => { throw new Error('no database') }
    const hold = await holdAgentAllowance(io, run(1))
    assert.equal(hold.ok, true)
    assert.equal(hold.leaseId, undefined)
    await spend(io, hold, 10_000)
    await releaseHold(io, hold, { ok: true }, T0)
    assert.equal(w.shared().agentHeldMicros, 0)
  } finally { console.error = say }
})

test('a lease whose write was not answered is never given back twice: written all the same, landing late, or nobody can say', async () => {
  const say = console.error
  console.error = () => {}
  try {
    for (const [name, { lands, updateAnswers = true, left = 0 }] of Object.entries({
      'written, its answer lost': { lands: 'now' },
      'written after everything else': { lands: 'late' },
      'written, and the next answer lost too': { lands: 'now', updateAnswers: false },
      // nobody can say, and it is not there: the money stays held until the older clearing, never the other way
      'never written, and the next answer lost too': { lands: 'never', updateAnswers: false, left: 430_000 },
    })) {
      const w = world()
      const [io, other] = [w.server(), w.server()]
      const { insertOne, updateOne } = w.coll
      let late = null
      w.coll.insertOne = async (doc) => { if (lands === 'now') await insertOne(doc); if (lands === 'late') late = doc; throw new Error('connection reset') }
      if (!updateAnswers) w.coll.updateOne = async () => { throw new Error('connection reset') }
      const hold = await holdAgentAllowance(io, run(1))
      assert.equal(hold.ok, true, name)
      Object.assign(w.coll, { insertOne, updateOne })
      // a unique id: a write that lands late meets the one that is there
      if (late && !w.coll.docs.has(late._id)) w.coll.docs.set(late._id, late)
      await spend(io, hold, 100_000)
      await releaseHold(io, hold, { ok: true }, T0)
      assert.equal(w.shared().agentHeldMicros, left, name)
      w.clock.now += QUIET_MS + 1
      await w.sweep(other)
      for (const key of ['u1', 'a1', 'gd']) assert.equal(w.rows.get(key).agentHeldMicros, left, `${name}: ${key} after the sweep`)
      assert.deepEqual([w.shared().agentGuestHeldMicros, w.rows.get('g').heldMicros, w.coll.docs.size], [left, left, 0], name)
    }
  } finally { console.error = say }
})

test('a cap that fills between the read and the write of a raise is never passed, and what was taken on the other rows goes back', async () => {
  const filled = { u1: ['agentMicros', A.personMicrosPerDay], a1: ['agentMicros', A.guestMicrosPerAddressPerDay], gd: ['agentGuestMicros', A.guestCloudMicrosPerDay], g: ['freeMicros', run(1).globalCap] }
  const held = { u1: 'agentHeldMicros', a1: 'agentHeldMicros', gd: 'agentGuestHeldMicros', g: 'heldMicros' }
  for (const [key, [field, cap]] of Object.entries(filled)) {
    const w = world()
    const io = w.server()
    const hold = await holdAgentAllowance(io, run(1))
    const { incIf } = io
    let first = true
    // someone else spends the rest of this one after the raise has read it and before it writes anything
    io.incIf = async (...args) => {
      if (first) { first = false; const row = w.rows.get(key); w.rows.set(key, { ...row, [field]: cap - row[held[key]] - 10_000 }) }
      return incIf(...args)
    }
    const raised = await raiseHold(io, hold, { wantMicros: 100_000, leastMicros: 50_000, now: T0 })
    assert.deepEqual(raised, { micros: 0, short: 'left' }, key)
    assert.ok((w.rows.get(key)[field] || 0) + w.rows.get(key)[held[key]] <= cap, `${key} passed its cap`)
    assert.equal(hold.leftMicros, 430_000)
    w.agrees()
  }
})

test('what a request gives to the one inside it leaves the rows and its lease together, and comes back once', async () => {
  const w = world()
  const [io, other] = [w.server(), w.server()]
  const hold = await holdAgentAllowance(io, plain(1))
  assert.equal(await lowerHold(io, hold, T0), 125_000)
  assert.deepEqual([hold.leftMicros, hold.holdMicros, w.shared().agentHeldMicros], [0, 0, 0])
  w.agrees()
  assert.equal(await lowerHold(io, hold, T0), 0)
  await raiseHold(io, hold, { wantMicros: 125_000, leastMicros: 25_000, now: T0 })
  assert.equal(w.shared().agentHeldMicros, 125_000)
  w.agrees()
  // nobody knows whether the lease shrank: nothing leaves the rows, and the request holds what it held
  const say = console.error
  console.error = () => {}
  const { updateOne } = w.coll
  w.coll.updateOne = async (...args) => { await updateOne(...args); throw new Error('connection reset') }
  try { assert.equal(await lowerHold(io, hold, T0), 0) } finally { console.error = say; w.coll.updateOne = updateOne }
  assert.deepEqual([hold.leftMicros, w.shared().agentHeldMicros], [125_000, 125_000])
  // one that ends while more is being set aside for it leaves nothing held
  const ending = await holdAgentAllowance(io, plain(2))
  await Promise.all([raiseHold(io, ending, { wantMicros: 50_000, leastMicros: 1, now: T0 }), releaseHold(io, ending, { ok: true }, T0)])
  assert.equal(w.rows.get('u2').agentHeldMicros, 0)
  // nor does one that has no lease to tell it so
  const unleased = await holdPlan(io, { keys: { global: 'month' }, ceilingMicros: 100_000, estimateMicros: 1000, globalCap: 1_000_000, now: T0 })
  const [late] = await Promise.all([raiseHold(io, unleased, { wantMicros: 50_000, leastMicros: 1, now: T0 }), releaseHold(io, unleased, { ok: true }, T0)])
  assert.deepEqual([late.micros, w.rows.get('month').heldMicros], [0, 0])
  // a hold given back while its server was frozen is not given back again
  w.clock.now += QUIET_MS + 1
  await w.sweep(other)
  const after = w.shared().agentHeldMicros
  assert.equal(await lowerHold(io, hold, T0), 0)
  assert.equal(w.shared().agentHeldMicros, after)
})

test('a request that ended while the database refused to take its lease away is given back minutes later, though its server goes on running', async () => {
  const w = world()
  const io = w.server()
  const [hold, going] = [await holdAgentAllowance(io, run(1)), await holdAgentAllowance(io, run(2))]
  const say = console.error
  console.error = () => {}
  const { deleteOne } = w.coll
  w.coll.deleteOne = async () => { throw new Error('not primary') }
  try { await releaseHold(io, hold, { ok: true }, T0) } finally { console.error = say; w.coll.deleteOne = deleteOne }
  assert.equal(w.rows.get('u1').agentHeldMicros, 430_000, 'nobody knows whether it was taken away, so it stays held for now')
  for (let at = BEAT_MS; at <= QUIET_MS + 2 * BEAT_MS; at += BEAT_MS) {
    w.clock.now = T0 + at
    await io.leases.beat()
    await w.sweep(io)
  }
  assert.equal(w.rows.get('u1').agentHeldMicros, 0)
  assert.equal(w.shared().agentHeldMicros, going.leftMicros, 'and the one still running keeps its own')
  w.agrees()
})

test('a row that fails while a hold is lowered never throws: that row stays held, never too little, and the others are given back', async () => {
  const w = world()
  const io = w.server()
  const hold = await holdAgentAllowance(io, plain(1))
  const say = console.error
  const said = []
  console.error = (...words) => said.push(words.join(' '))
  const failing = { ...io, add: async (store, key, fields) => { if (key === 'gd') throw new Error('connection reset'); return io.add(store, key, fields) } }
  try { assert.equal(await lowerHold(failing, hold, T0), 125_000) } finally { console.error = say }
  assert.match(said.join(), /could not be given back/)
  assert.deepEqual([w.rows.get('u1').agentHeldMicros, w.rows.get('a1').agentHeldMicros, w.rows.get('gd').agentHeldMicros, w.rows.get('g').heldMicros], [0, 0, 125_000, 0])
})

test('meteor.js marks this server\'s leases on a timer of its own, gives dead ones back before the older 15-minute clearing, and that clearing leaves rows a running request holds money on', () => {
  const meteor = readFileSync(new URL('../web/app/server/metering/meteor.js', import.meta.url), 'utf8')
  assert.match(meteor, /const usageIo = \{\n  leases: holdLeases,/)
  assert.match(meteor, /Meteor\.setInterval\(\(\) => \{ holdLeases\.beat\(\)\.catch\([^\n]+\}, BEAT_MS\)/)
  assert.match(meteor, /await sweepDeadHolds\(holdLeases, lease => giveBackAgentHold\(usageIo, lease, now\)\)\n  await bills\.sweep\(\)\n[^\n]+\n  const running = await holdLeases\.rows\(\)\n[\s\S]{0,80}\{ _id: \{ \$nin: running \}, heldAt: \{ \$lt: before \}/)
  // the bills of what is charged only when it was made (when-made.mjs) are kept the same way, wallets included
  assert.match(meteor, /installMeter\(createMeter\(\{\n  enabled: meterOn,\n  io: usageIo,\n  bills,/)
  assert.match(meteor, /bills\.beat\(\)\.catch\([^\n]+\}, BEAT_MS\)/)
  assert.match(meteor, /Wallets\.rawCollection\(\)\.updateMany\(\{ _id: \{ \$nin: running \}, heldAt/)
  assert.ok(QUIET_MS >= 5 * BEAT_MS, 'a few missed marks never free a running request')
})

// ---- the use of the day (2026-12-28): a request that gives its whole result or nothing had shown nothing when its server stopped ----

const asked = (io, n, more) => holdAgentAllowance(io, { ...plain(n), comesBack: true, ...more })
const uses = (w, n) => [`u${n}`, `a${n}`].map((key) => w.rows.get(key)?.[AGENT_FIELD] || 0)

test('a whole request cut off by a restart gives the person their request back, on their own count and their network\'s, once', async () => {
  const w = world()
  const died = w.server()
  const [one, two] = [w.server(), w.server()]
  await asked(died, 'ana')
  await asked(died, 'ana')
  const showing = await holdAgentAllowance(died, plain('ana')) // one that shows its work as it goes: it may have shown some
  assert.ok(showing.ok)
  assert.deepEqual(uses(w, 'ana'), [3, 3])
  w.clock.now += QUIET_MS + 1
  await Promise.all([w.sweep(one), w.sweep(two), w.sweep(one)])
  assert.deepEqual(uses(w, 'ana'), [1, 1])
  w.agrees()
})

test('a whole request that had spent all it held is given its use back by the sweep too', async () => {
  const w = world()
  const died = w.server()
  const hold = await asked(died, 'ana')
  await spend(died, hold, hold.leftMicros)
  w.clock.now += QUIET_MS + 1
  await w.sweep(w.server())
  assert.deepEqual(uses(w, 'ana'), [0, 0])
})

test('a request its server came back to after the sweep gives no second use back, and one that ended is not swept', async () => {
  const w = world()
  const frozen = w.server()
  await asked(frozen, 'ana')
  const hold = await asked(frozen, 'ana')
  w.clock.now += QUIET_MS + 1
  await w.sweep(w.server())
  assert.deepEqual(uses(w, 'ana'), [0, 0])
  await releaseHold(frozen, Object.assign(hold, { nothingMade: true }), { ok: false }, w.clock.now)
  assert.deepEqual(uses(w, 'ana'), [0, 0], 'never under what was taken')
  const [failed, made] = [await asked(frozen, 'bo'), await asked(frozen, 'bo')]
  await releaseHold(frozen, Object.assign(failed, { nothingMade: true }), { ok: false }, w.clock.now)
  await releaseHold(frozen, made, { ok: true }, w.clock.now)
  w.clock.now += QUIET_MS + 1
  await w.sweep(w.server())
  assert.deepEqual(uses(w, 'bo'), [1, 1])
})

test('once it has shown something its use stays taken, whatever becomes of its server; a use taken later comes back as one taken at the start', async () => {
  const w = world()
  const died = w.server()
  const shown = await asked(died, 'ana')
  await died.leases.useStays(shown)
  const later = await asked(died, 'bo', { counts: false })
  assert.deepEqual(uses(w, 'bo'), [0, 0])
  await countAgentUse(died, later, w.clock.now)
  assert.deepEqual(uses(w, 'bo'), [1, 1])
  w.clock.now += QUIET_MS + 1
  await w.sweep(w.server())
  assert.deepEqual([uses(w, 'ana'), uses(w, 'bo')], [[1, 1], [0, 0]])
  w.agrees()
})
