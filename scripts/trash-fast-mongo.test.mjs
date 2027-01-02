// Deleting slates for good against a real MongoDB (2026-12-24: "Delete all" asked the database some 50 to 65 times a slate,
// and eight of its deletes read a whole collection). A count of the calls, what each delete reads with the declared
// indexes, and the activity log's numbers when many entries are written at once: the memory stores can't show these.
// Run: node --import ./scripts/one-engine.mjs --test scripts/trash-fast-mongo.test.mjs
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import * as trashCore from '../web/app/server/trash/core.mjs'
import { createDeletedSlates } from '../web/app/server/deleted-slates/core.mjs'
import { createAuditStore, ensureAuditIndexes } from '../web/app/server/audit/store.mjs'
import { ALL_INDEXES } from '../web/app/server/indexes/all.mjs'
import { mongoUnavailable, openDatabase } from './rooms-mongo.mjs'

const skip = mongoUnavailable()
const shared = skip ? null : await openDatabase('slatebox_trashfast_')
after(() => shared?.close())
const { createTrash, purgeSelectors } = trashCore
const ana = { userId: 'ana', kind: 'person' }

async function fill(db, n) {
  const kept = []
  for (let i = 0; i < n; i += 1) {
    const slate = { _id: `s${i}`, shareId: `s${i}-share`, userId: 'ana', options: { name: `Slate ${i}` }, nodes: [] }
    kept.push({ _id: slate._id, shareId: slate.shareId, userId: 'ana', orgId: null, projectId: null, name: slate.options.name, trashedAt: new Date(), purgeAt: new Date(Date.now() + 1e9), slate })
  }
  await db.collection('slateTrash').insertMany(kept)
  const names = new Map()
  for (const row of kept) for (const { collection, selector } of purgeSelectors(row)) names.set(collection, [...(names.get(collection) || []), selector])
  for (const [name, rows] of names) await db.collection(name).insertMany(rows.map((row, i) => ({ _id: `${name}-${i}`, ...row })))
  return names
}

test('fifty slates take a bounded number of database calls, not fifty times one slate\'s', { skip }, async () => {
  const { db } = shared
  let calls = 0
  const counted = (collection) => new Proxy(collection, {
    get(target, key) {
      const value = target[key]
      if (typeof value !== 'function') return value
      return (...args) => { if (/^(find|findOne|update|delete|insert|replace|bulk)/.test(key)) calls += 1; return value.apply(target, args) }
    },
  })
  const names = await fill(db, 50)
  const record = createDeletedSlates({ deleted: counted(db.collection('deletedSlates')), parts: (name) => counted(db.collection(name)) })
  const bin = createTrash({ slates: counted(db.collection('slates')), trash: counted(db.collection('slateTrash')), withTransaction: (fn) => fn(), recordDeleted: (rows) => record.record(rows), onPurge: (rows) => record.removeParts([].concat(rows)) })
  assert.deepEqual(await bin.purgeAll(ana), { purged: 50, failed: 0, more: false })
  for (const name of [...names.keys(), 'slateTrash']) assert.equal(await db.collection(name).countDocuments({}), 0, name)
  assert.equal(await db.collection('deletedSlates').countDocuments({}), 50)
  console.log(`database calls for 50 slates: ${calls}`)
  assert.ok(calls <= 40, `${calls} calls`)
})

// Six more have an index on the field that their own store makes when it starts, not in the declared lists; the running app
// used each of them (read off a test database, 2026-12-24).
const OWN_STORES = ['slateLinkSecrets', 'agentTasks', 'slateEvents', 'mcpConnections', 'syncedCards', 'recipeNotes']

test('no delete of a slate\'s parts reads a whole collection, nor does the look for unfinished ones', { skip }, async () => {
  const { db } = shared
  const names = new Set(purgeSelectors({ _id: 's', shareId: 'x' }).map((one) => one.collection)).add('slateTrash')
  for (const [name, keys, options] of ALL_INDEXES) if (names.has(name)) await db.collection(name).createIndex(keys, options || {})
  const stages = (plan) => (plan ? [plan.stage, ...stages(plan.inputStage), ...(plan.inputStages || []).flatMap(stages)] : [])
  const reads = async (name, filter) => stages((await db.collection(name).find(filter).explain()).queryPlanner.winningPlan)
  const whole = []
  for (const { collection, selector } of purgeSelectors({ _id: 's', shareId: 'x' })) {
    if (OWN_STORES.includes(collection)) continue
    const [[field, value]] = Object.entries(selector)
    if ((await reads(collection, { [field]: { $in: [value, 'other'] } })).includes('COLLSCAN')) whole.push(`${collection}.${field}`)
  }
  assert.deepEqual(whole, [])
  assert.ok(!(await reads('slateTrash', { $or: [{ purgeAt: { $lte: new Date() }, purgingAt: { $exists: false } }, { purgingAt: { $lt: new Date() } }] })).includes('COLLSCAN'))
})

test('many entries at once keep the activity log\'s numbers whole, beside entries written one by one', { skip }, async () => {
  const { db } = shared
  const collections = { events: db.collection('auditEvents'), chains: db.collection('auditChains'), checkpoints: db.collection('auditCheckpoints'), windows: db.collection('auditEditWindows'), leases: db.collection('auditLeases'), exports: db.collection('auditExports') }
  await ensureAuditIndexes(collections)
  const store = createAuditStore({ ...collections })
  const entry = (id, scope = 'teamA') => ({ action: 'slate.purged', via: 'app', scope, orgId: 'A', actor: { kind: 'person', userId: 'ana' }, target: { type: 'slate', id, name: id }, slateId: id })
  await Promise.all([
    store.recordMany(Array.from({ length: 30 }, (_, i) => entry(`a${i}`))),
    store.record(entry('one')),
    store.recordMany([...Array.from({ length: 20 }, (_, i) => entry(`b${i}`)), entry('other', 'teamB')]),
  ])
  const rows = await collections.events.find({ scope: 'teamA' }).sort({ seq: 1 }).toArray()
  assert.deepEqual(rows.map((row) => row.seq), Array.from({ length: 51 }, (_, i) => i + 1))
  assert.equal(new Set(rows.map((row) => row.slateId)).size, 51)
  assert.equal((await collections.events.find({ scope: 'teamB' }).toArray()).length, 1)
  await store.sealAll()
  const checked = await store.verify('teamA')
  assert.deepEqual([checked.ok, checked.checked, checked.pending], [true, 51, 0])
})

test('Delete on one slate answers what is true of it: restored, someone else\'s, or held by another deletion', { skip }, async () => {
  const { db } = shared
  for (const name of ['slateTrash', 'comments', 'deletedSlates']) await db.collection(name).deleteMany({})
  const names = await fill(db, 3)
  const record = createDeletedSlates({ deleted: db.collection('deletedSlates'), parts: (name) => db.collection(name) })
  const make = (own = {}) => createTrash({ slates: db.collection('slates'), trash: db.collection('slateTrash'), withTransaction: (fn) => fn(), recordDeleted: (rows) => record.record(rows), onPurge: (rows) => record.removeParts(rows), ...own })
  const bin = make()
  // what happens between the reading of the row and its claim
  const between = (first) => {
    let done = false
    return make({ trash: new Proxy(db.collection('slateTrash'), { get(target, key) {
      if (key === 'updateMany') return async (...args) => { if (!done) { done = true; await first() } return target.updateMany(...args) }
      return typeof target[key] === 'function' ? target[key].bind(target) : target[key]
    } }) })
  }
  await assert.rejects(between(() => bin.restore(ana, 's0-share')).purge(ana, 's0-share'), { status: 404, code: 'not_found' })
  assert.ok(await db.collection('slates').findOne({ _id: 's0' }))
  // ana has no role on it any more: she is told what link protection and projects tell such a person, that there is no slate like that
  await assert.rejects(between(() => db.collection('slateTrash').updateOne({ _id: 's1' }, { $set: { userId: 'ben' } })).purge(ana, 's1-share'), { status: 404, code: 'not_found' })
  assert.deepEqual((await bin.list({ userId: 'ben', kind: 'person' })).slates.map((one) => one.shareId), ['s1-share'])
  await db.collection('slateTrash').updateOne({ _id: 's2' }, { $set: { purgingAt: new Date(), purgingBy: 'a server that stopped' } })
  await assert.rejects(bin.purge(ana, 's2-share'), { status: 409, code: 'being_deleted' })
  for (const id of ['s0', 's1', 's2']) assert.ok(await db.collection('comments').findOne({ slateId: id }), `${id} is whole`)
  assert.ok(names.size > 10)
  // its claim lapsed: this very call finishes it
  await db.collection('slateTrash').updateOne({ _id: 's2' }, { $set: { purgingAt: new Date(Date.now() - trashCore.PURGE_LEASE_MS - 1000) } })
  assert.deepEqual(await bin.purge(ana, 's2-share'), { shareId: 's2-share', purged: true })
  assert.equal(await db.collection('comments').countDocuments({ slateId: 's2' }), 0)
})
