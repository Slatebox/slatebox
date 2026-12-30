// The hourly look at what slates remember of their last saves (server/common/touches-tidy.mjs) on a real MongoDB: it reads its own index
// and only the rows that are in it.
// Run: node --import ./scripts/one-engine.mjs --test scripts/touches-mongo.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mongoUnavailable, openDatabase } from './rooms-mongo.mjs'
import { createTouchTidy } from '../web/app/server/common/touches-tidy.mjs'
import sweeps from '../web/app/server/indexes/sweeps.mjs'

const T0 = 1_800_000_000_000, HOUR = 3_600_000
const skip = mongoUnavailable()

test('it reads by its index, only rows that hold any, and leaves the others as they are', { skip }, async (t) => {
  const { db, close } = await openDatabase('slatebox_touches_')
  t.after(close)
  const [slates, trash] = ['slates', 'slateTrash'].map((name) => db.collection(name))
  for (const [name, keys, options] of sweeps.filter(([, keys]) => Object.keys(keys)[0].includes('recentTouches'))) await db.collection(name).createIndex(keys, options)
  const said = (more) => ({ id: 'a', at: [T0, 7], heard: [[8, T0]], ...more })
  const slate = (_id, lost) => ({ _id, shareId: _id, revision: 3, lastSaved: T0, nodes: [], recentTouches: [{ revision: 2, properties: [], fields: ['options.name'] }, { revision: 3, properties: [['a', 'options.text']], fields: [], words: [said(), said({ id: 'b', second: true, ...(lost && { lost }) })] }] })
  const lost = (since) => ({ at: [T0, 8], ...(since && { since }), sealed: 'x'.repeat(3000) })
  await slates.insertMany([...Array.from({ length: 500 }, (_, i) => slate(`plain-${i}`)), { _id: 'none', revision: 1 }, slate('old', lost(T0 - 80 * HOUR)), slate('new', lost(T0 - HOUR)), slate('untimed', lost())])
  await trash.insertMany([{ _id: 'gone', slate: slate('gone', lost(T0 - 80 * HOUR)) }, { _id: 'plain', slate: slate('plain') }])
  const plan = await slates.find({ 'recentTouches.words.lost.at': { $gte: 0 } }).sort({ _id: 1 }).limit(100).explain('executionStats')
  assert.match(JSON.stringify(plan.queryPlanner.winningPlan), /"IXSCAN"/)
  assert.equal(plan.executionStats.totalDocsExamined, 3)
  const before = await slates.find().toArray()
  const tidy = createTouchTidy({ slates, trash, now: () => T0 })
  assert.equal(await tidy.sweep(), 3)
  assert.equal(await tidy.sweep(), 0)
  const strip = (row) => ({ ...row, recentTouches: row.recentTouches.map((touch) => (touch.words ? { ...touch, words: touch.words.map(({ lost: gone, ...one }) => one) } : touch)) }) // eslint-disable-line no-unused-vars
  assert.deepEqual(await slates.find().toArray(), before.map((row) => (['old', 'untimed'].includes(row._id) ? strip(row) : row)))
  assert.deepEqual((await trash.findOne({ _id: 'gone' })).slate, strip(slate('gone', lost(1))))
})
test('without its index it reads nothing, and the trash is looked at all the same', { skip }, async (t) => {
  const { db, close } = await openDatabase('slatebox_touches_')
  t.after(close)
  const [slates, trash] = ['slates', 'slateTrash'].map((name) => db.collection(name))
  const [, keys, options] = sweeps.find(([name, all]) => name === 'slateTrash' && Object.keys(all)[0].includes('recentTouches'))
  await trash.createIndex(keys, options)
  const old = { revision: 2, recentTouches: [{ revision: 2, words: [{ id: 'a', at: [T0, 7], heard: [], second: true, lost: { at: [T0, 8], since: T0 - 80 * HOUR, sealed: 'x' } }] }] }
  await slates.insertOne({ _id: 'one', ...old })
  await trash.insertOne({ _id: 'two', slate: old })
  await assert.rejects(createTouchTidy({ slates, trash, now: () => T0 }).sweep(), /hint/)
  assert.deepEqual(await slates.findOne({ _id: 'one' }), { _id: 'one', ...old })
  assert.equal((await trash.findOne({ _id: 'two' })).slate.recentTouches[0].words[0].lost, undefined)
})
