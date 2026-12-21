// A roster that comes incomplete removes nobody, over a real MongoDB (scripts/roster-safety.test.mjs has every case on
// in-memory stores): the stop, its confirmation, what comes back, and the 30-day sweep.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { openReplicaSet, replicaSetUnavailable } from './mongo-replset.mjs'
import { ADMIN, DAY, away, feedWorld, has, rosterOf } from './fixtures/roster/school.mjs'

const PORT = 'SLATEBOX_TEST_WORKSHOP_MONGO_PORT'
const skip = replicaSetUnavailable(PORT)
let mongo
before(async () => { if (!skip) mongo = await openReplicaSet(PORT) })
after(async () => { await mongo?.close() })
const all = ['t1', 'a1', 'u1', 'u2', 't2', 'u3', 'u4']

async function onMongo(run) {
  const db = mongo.client.db(`roster_safety_${randomUUID().slice(0, 8)}`)
  await db.collection('identities').createIndex({ connectionId: 1, externalId: 1 }, { unique: true })
  await db.collection('classes').createIndex({ connectionId: 1, externalId: 1 }, { unique: true })
  try {
    await run(await feedWorld({ collection: (name) => db.collection(name) }))
  } finally {
    await db.dropDatabase()
  }
}

test('on MongoDB: a sync that would take too many people out waits, is confirmed as shown, and everyone comes back with their role and work', { skip }, () => onMongo(async (w) => {
  const bio = await w.stores.classes.findOne({ externalId: 'k-bio-3' })
  const account = async (id) => (await w.stores.identities.findOne({ externalId: id })).userId
  await w.stores.projectAccess.updateOne({ projectId: bio.projectId, userId: await account('a1') }, { $set: { role: 'manager' } })
  await w.stores.slates.insertOne({ _id: 'maya-work', userId: await account('u1'), projectId: bio.projectId, options: {} })
  const noBio = () => rosterOf({ classes: (c) => c.externalId !== 'k-bio-3' })
  assert.equal((await w.sync(noBio())).error, 'roster_stopped')
  assert.deepEqual(await away(w, all), [])
  const [{ stopped }] = (await w.service.status(ADMIN)).connections
  assert.deepEqual([stopped.people, stopped.of, stopped.classes], [4, 8, [{ name: bio.name, people: 4 }]])
  // pressed twice at once: one does it, the other hears that nothing waits
  const both = await Promise.allSettled([1, 2].map(() => w.service.confirmRemoval(ADMIN, w.connectionId, stopped.key)))
  assert.deepEqual(both.map((one) => one.status).sort(), ['fulfilled', 'rejected'])
  assert.deepEqual(await away(w, all), ['a1', 'u1', 'u2'])
  assert.notEqual((await w.stores.slates.findOne({ _id: 'maya-work' })).projectId, bio.projectId)
  assert.equal((await w.sync(rosterOf())).ok, true)
  assert.deepEqual([await away(w, all), await has(w, 'k-bio-3', 'a1')], [[], 'manager'])
  const work = await w.stores.slates.findOne({ _id: 'maya-work' })
  assert.deepEqual([work.projectId, 'leftFrom' in work], [bio.projectId, false])
  const row = await w.stores.classes.findOne({ externalId: 'k-bio-3' })
  assert.deepEqual([row.formerRoles, 'seating' in row, 'leaving' in row], [[], false, false])
}))

test('on MongoDB: the sweep deletes someone a sync dropped only after a later whole sync', { skip }, () => onMongo(async (w) => {
  const without = () => rosterOf({ enrollments: (e) => e.userId !== 'u1', users: (u) => u.externalId !== 'u1' })
  await w.sync(without())
  await w.sweeps(32, DAY)
  assert.deepEqual(w.deleted.accounts, [])
  await w.sync(without())
  await w.service.sweep()
  assert.equal(w.deleted.accounts.length, 1)
}))
