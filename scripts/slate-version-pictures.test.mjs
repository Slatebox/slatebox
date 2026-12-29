// A picture on a slate, its versions and the file itself: taken off a slate it can come back with a version for three days
// and its file goes after a week, as before: never while a version shows it.
// On a real MongoDB, with the app's own save core, versions, reference check and removal queue; the file store is a set.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { findDriver, mongoUnavailable, openDatabase } from './rooms-mongo.mjs'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import { createEmptiedKeeper } from '../web/app/server/slate-versions/emptied.mjs'
import { createSlateVersions } from '../web/app/server/slate-versions/core.mjs'
import { createUploadRemoval, GRACE_MS, uploadKeysIn } from '../web/app/server/common/upload-removal.mjs'
import { createFileKeyReferences, installFileKeysWrites } from '../web/app/server/common/file-keys.mjs'
import { SNAPSHOT_TTL_SECONDS } from '../web/app/server/indexes/sweeps.mjs'

const HOUR = 3_600_000
const DAY = 24 * HOUR
const T0 = Date.UTC(2026, 11, 1, 9)
const ANA = 'anaanaanaanaanaan'
const PICTURE = `2026/12/01/u_${ANA}_picturepicturepic.jpg`
const note = (id, more = {}) => ({ options: { id, text: id, xPos: 0, yPos: 0, width: 100, height: 60, ...more }, relationships: { associations: [] } })
const photo = note('photo', { image: `https://files.slatebox.com/${PICTURE}` })

test('a picture and the versions that show it', { skip: await mongoUnavailable() }, async (t) => {
  assert.deepEqual([...uploadKeysIn(photo)], [PICTURE], 'a stored name as the app writes it')
  const { stamp } = installFileKeysWrites(createRequire(import.meta.url)(findDriver()).Collection.prototype)
  const { db, close } = await openDatabase()
  t.after(close)
  const at = (name) => db.collection(name)

  async function world() {
    for (const name of ['slates', 'slateSnapshots', 'slateTrash', 'uploadRemovals', 'deletedSlates', 'slateEvents']) await at(name).deleteMany({})
    const clock = { now: T0 }
    const now = () => clock.now
    const files = new Set([PICTURE])
    const references = createFileKeyReferences({ collections: async () => ['slates', 'slateSnapshots', 'slateTrash', 'uploadRemovals'], collection: at, stamp, ready: async () => true })
    // the queue as server/upload-removal.js has it
    const rows = at('uploadRemovals')
    const removal = createUploadRemoval({
      now, isUsed: references.isUsed,
      files: { listUploadsOf: async (userId) => [...files].filter((key) => key.includes(`_${userId}_`)), remove: async (key) => files.delete(key) },
      queue: {
        put: ({ _id, dueAt, ...item }) => rows.updateOne({ _id }, { $set: item, $max: { dueAt } }, { upsert: true }),
        async claim({ at: due, leaseMs }) {
          const list = await rows.find({ dueAt: { $lte: due } }).toArray()
          for (const item of list) { item.dueAt = due + leaseMs; await rows.updateOne({ _id: item._id }, { $set: { dueAt: item.dueAt } }) }
          return list
        },
        done: (item) => rows.deleteOne({ _id: item._id, dueAt: item.dueAt }),
        later: (item, change) => rows.updateOne({ _id: item._id }, { $set: change }),
        waiting: async (keys) => new Set((await rows.find({ _id: { $in: keys.map((key) => `file:${key}`) } }).toArray()).map((row) => row.key)),
        suggested: async (keys) => new Set((await rows.find({ key: { $in: keys }, suggestedOn: { $exists: true } }).toArray()).map((row) => row.key)),
        sooner: (slateIds, dueAt) => rows.updateMany({ suggestedOn: { $in: slateIds } }, { $min: { dueAt } }),
      },
    })
    const given = { snapshots: at('slateSnapshots'), slates: at('slates'), now, onError: (error) => { throw error } }
    const keepers = [createEmptiedKeeper(given)]
    let waits = []
    const core = createSlateSaveCore({ slates: at('slates'), events: at('slateEvents'), now, onWrite: (change) => { waits.push(...keepers.map((keep) => keep(change))) }, onReleased: (keys) => { waits.push(removal.released(keys)) } })
    const insert = (id, nodes, userId = ANA) => at('slates').insertOne({ _id: id, shareId: `share-${id}`, userId, revision: 1, nodes, options: { id, name: id } })
    const save = async (id, nodes) => { await core.save({ slateId: id, actor: { kind: 'person', userId: 'ben' }, source: 'autosave', build: () => ({ set: { nodes } }) }); await Promise.all(waits); waits = [] }
    // time goes by: the database drops versions of three days, and the hourly run looks at the queue
    async function pass(ms) {
      for (const end = clock.now + ms; clock.now < end;) {
        clock.now += Math.min(HOUR, end - clock.now)
        await at('slateSnapshots').deleteMany({ created: { $lt: new Date(clock.now - SNAPSHOT_TTL_SECONDS * 1000) } })
        await removal.sweep()
      }
    }
    const naming = (key = PICTURE) => at('slateSnapshots').find({}).toArray().then((list) => list.filter((row) => row.snapshot.includes(key)).length)
    const versions = createSlateVersions({
      snapshots: { find: (query) => at('slateSnapshots').find(query).sort({ created: 1 }).toArray(), count: (query) => at('slateSnapshots').countDocuments(query), findOne: (query) => at('slateSnapshots').findOne(query), keep: (row) => at('slateSnapshots').replaceOne({ _id: row._id }, row, { upsert: true }), drop: (_id) => at('slateSnapshots').deleteOne({ _id }) },
      projectRoleOf: async () => null, projectCan: () => false, saveCore: core,
    })
    return { clock, files, removal, insert, save, pass, naming, versions }
  }

  await t.test('taken off a slate: a version brings it back for three days, and the file goes after a week, no later than before', async () => {
    const w = await world()
    await w.insert('s1', [note('a'), photo])
    await w.save('s1', [])
    assert.equal(await w.naming(), 1)
    await w.pass(2 * DAY)
    assert.ok(w.files.has(PICTURE))
    const [version] = await at('slateSnapshots').find({}).toArray()
    await w.versions.restore({ kind: 'person', userId: ANA }, await at('slates').findOne({ _id: 's1' }), { versionId: version._id })
    assert.ok(JSON.stringify((await at('slates').findOne({ _id: 's1' })).nodes).includes(PICTURE), 'back on the slate, and its file is there')
    await w.pass(10 * DAY)
    assert.ok(w.files.has(PICTURE), 'on the slate again: it stays')
    await w.save('s1', [])
    await w.pass(3 * DAY + HOUR)
    assert.equal(await w.naming(), 0, 'no version has it after three days')
    await w.pass(GRACE_MS - 3 * DAY - 2 * HOUR)
    assert.ok(w.files.has(PICTURE))
    await w.pass(2 * HOUR)
    assert.ok(!w.files.has(PICTURE), 'gone after a week, as without versions')
  })

  await t.test('emptied again and again: the newest version keeps its three days, and its picture is there for all of them', async () => {
    const w = await world()
    await w.insert('s1', [note('a'), photo])
    await w.save('s1', [])
    await w.pass(6 * DAY)
    // (the notes are back, and gone once more a day before the file is due)
    await w.save('s1', [note('a'), photo])
    await w.save('s1', [])
    for (let hours = 0; hours < 71; hours += 1) {
      await w.pass(HOUR)
      assert.equal(await w.naming(), 1)
      assert.ok(w.files.has(PICTURE), `${hours + 1} hours after`)
    }
    await w.pass(8 * DAY)
    assert.equal(await w.naming(), 0)
    assert.ok(!w.files.has(PICTURE))
  })

  await t.test('a slate deleted for good: its picture goes in three days; one a version of a copy brings back stays for that', async () => {
    const w = await world()
    const forGood = async (id, x = w) => { const row = await at('slates').findOne({ _id: id }); await x.removal.gone([...uploadKeysIn(row)]); await at('slates').deleteOne({ _id: id }); await at('slateSnapshots').deleteMany({ slateId: id }) }
    await w.insert('s1', [photo])
    await forGood('s1')
    await w.pass(3 * DAY - HOUR)
    assert.ok(w.files.has(PICTURE))
    await w.pass(HOUR)
    assert.ok(!w.files.has(PICTURE))

    const c = await world()
    await c.insert('s1', [photo]); await c.insert('copy', [note('b'), photo])
    await c.save('copy', []) // (a version has it, and may bring it back)
    await forGood('s1', c)
    await c.pass(2 * DAY)
    assert.ok(c.files.has(PICTURE))
    const [version] = await at('slateSnapshots').find({}).toArray()
    await c.versions.restore({ kind: 'person', userId: ANA }, await at('slates').findOne({ _id: 'copy' }), { versionId: version._id, emptied: true })
    await c.pass(20 * DAY)
    assert.ok(c.files.has(PICTURE), 'the copy shows it')
    await forGood('copy', c)
    await c.pass(3 * DAY)
    assert.ok(!c.files.has(PICTURE), 'the last slate that showed it is gone')
  })
})
