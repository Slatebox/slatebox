// A removed slate's files leave their public addresses through the app's own removal (server/upload-removal.js), with its own
// reference check and its own look at who shows a preview: the other tests of files.mjs hand it a check of their own.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/slate-reports-app-files.test.mjs
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'

process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
const { uploadRemoval } = await import('../web/app/server/upload-removal.js')
const { FILE_KEYS_001 } = await import('../web/app/server/common/file-keys.mjs')
const { storedFileBase } = await import('../web/app/server/common/fileStore.js')
const { heldKey } = await import('../web/app/server/common/stored-file-headers.mjs')
const { createSlateFiles } = await import('../web/app/server/slate-reports/files.mjs')
const { MongoInternals } = await import('meteor/mongo')
const { db } = meteor
const COLLECTIONS = ['slates', 'slateTrash', 'slatePresentations', 'libraryItems', 'slateReportCases']
// the driver as the reference check uses it: the names of the collections, and rows read one after another
const read = (rows) => ({ toArray: () => rows.toArray(), async* [Symbol.asyncIterator]() { yield* await rows.toArray() } })
const raw = (name) => ({
  find: (...asked) => read(db[name].find(...asked)), findOne: (...asked) => db[name].findOne(...asked), updateOne: (...asked) => db[name].updateOne(...asked),
  updateMany: (...asked) => db[name].updateMany(...asked), createIndex: async () => 'fileKeys_1', indexes: async () => [],
})
Object.defineProperty(MongoInternals.defaultRemoteCollectionDriver().mongo, 'db', { configurable: true, get: () => ({ collection: raw, listCollections: () => ({ toArray: async () => COLLECTIONS.map((name) => ({ name })) }) }) })

const OWNER = 'A1111111111111111', DECK = 'D0000000000000001', COPY = 'D0000000000000002'
const base = storedFileBase()
const picture = `2026/12/20/u_${OWNER}_R0000000000000001.png`, preview = `2026/12/20/present_${DECK}_gen1.png`
const files = new Map()
let made = 0
const settle = createSlateFiles({
  collection: raw, removeNow: uploadRemoval.removeNow, uncache: async () => {},
  checked: (_id) => raw('slateTrash').findOne({ _id, checking: { $exists: true } }),
  there: async (key) => files.has(key), remove: async (key) => files.delete(key),
  move: async (from, to) => { if (!files.has(from)) return false; files.set(to, files.get(from)); return files.delete(from) },
  newKey: (key) => heldKey(key, String(made += 1).padStart(32, '0')), base: () => base,
  keyOf: (url) => (url?.startsWith?.(`${base}/`) ? url.slice(base.length + 1) : null),
})
const settled = async () => {
  const { log } = console
  console.log = () => {}
  try { return await settle({ slateId: 'plan', shareId: 's-plan' }) } finally { console.log = log }
}
const note = { options: { id: 'n1', image: `${base}/${picture}` } }
const open = () => [picture, preview].filter((key) => files.has(key))

beforeEach(async () => {
  meteor.resetDb(); files.clear(); files.set(picture, 'picture'); files.set(preview, 'preview')
  await db.systemSettings.insertOne({ _id: FILE_KEYS_001 })
  await db.slateTrash.insertOne({ _id: 'plan', shareId: 's-plan', userId: OWNER, checking: { state: 'removed' }, slate: { _id: 'plan', shareId: 's-plan', options: { id: 'o-plan' }, nodes: [note] } })
  await db.slateReportCases.insertOne({ _id: 'plan', hidden: 'removed' })
  await db.slatePresentations.insertOne({ _id: DECK, userId: OWNER, slateShareId: 's-plan', isPublished: true, imageUrl: `${base}/${preview}`, viewpoints: [] })
})

test('its picture and its presentation’s preview are out of reach, and stay so when it is looked at again', async () => {
  assert.equal(await settled(), null)
  assert.deepEqual(open(), [])
  await settled()
  assert.deepEqual(open(), [])
  assert.deepEqual([...files.values()].sort(), ['picture', 'preview'])
})

test('a picture another slate shows stays', async () => {
  await db.slates.insertOne({ _id: 'other', shareId: 's-other', userId: OWNER, options: { id: 'o-other' }, nodes: [note] })
  await settled()
  assert.deepEqual(open(), [picture])
})

test('a preview that somebody’s published copy of the presentation shows stays', async () => {
  await db.slatePresentations.insertOne({ _id: COPY, userId: OWNER, slateShareId: 's-other', isPublished: true, imageUrl: `${base}/${preview}`, viewpoints: [] })
  await settled()
  assert.deepEqual(open(), [preview])
})
