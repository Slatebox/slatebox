// A presentation takes its preview picture along, whichever way it goes: with its maker's account, taken down, or drawn anew.
// The app's own methods over the in-memory database (meteor-stubs.mjs) and a file store in memory.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/presentation-goes.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

const files = new Set()
let storeFails = false
const fileStore = await import('../web/app/server/common/fileStore.js')
meteor.mock('server/common/fileStore', {
  ...fileStore,
  deleteStoredFile: async (key) => { if (storeFails) throw new Error('the store is away'); return files.delete(key) },
  listUploadsOf: async () => [], listUploadFolder: async () => [], listPreviews: async () => [...files],
})
const wallet = await import('../web/app/server/methods/wallet.js')
meteor.mock('server/methods/wallet', { ...wallet, refundBalance: async () => {} })
await import('../web/app/server/methods/users.js')
// (an account's certificates go first)
await import('../web/app/server/learn/meteor.js')
await import('../web/app/server/methods/presentations.js')
const { removeAccountRows } = await import('../web/app/server/methods/account-rows.js')
const { uploadRemoval } = await import('../web/app/server/upload-removal.js')
const { FILE_KEYS_001 } = await import('../web/app/server/common/file-keys.mjs')
const { createPreviewLook, previewOf } = await import('../web/app/server/common/upload-removal.mjs')
const { createPresentationRemoval } = await import('../web/app/server/methods/presentation-removal-core.mjs')

const { db } = meteor
const base = fileStore.storedFileBase()
const quiet = async (fn) => { const { log, warn, error } = console; console.log = console.warn = console.error = () => {}; try { return await fn() } finally { Object.assign(console, { log, warn, error }) } }
const idOf = (name) => name.padEnd(17, '0')
const [SAM, KIM] = ['sam', 'kim'].map(idOf)
const previewKey = (id, generation = 'gen1') => `2026/12/20/present_${id}_${generation}.png`
/** A published presentation, its picture in the store as methods/presentations.js names it. */
const published = async (name, userId, { generation = 'gen1', shown = generation, ...more } = {}) => {
  const _id = idOf(name), key = previewKey(_id, shown)
  files.add(key)
  await db.slatePresentations.insertOne({ _id, userId, slateShareId: `s-${userId}`, name, version: 1, viewpoints: [{ nodeIds: ['one'] }], isPublished: true, publishedFor: `s-${userId}`, snapshotGeneration: generation, imageUrl: `${base}/${key}`, imageWidth: 600, imageHeight: 400, ...more })
  return key
}
/** What the hourly run does, once every wait in the queue is over. */
const hourly = (wait = true) => quiet(async () => { if (wait) await db.uploadRemovals.updateMany({}, { $set: { dueAt: 0 } }); return uploadRemoval.sweep() })
const ids = async () => (await db.slatePresentations.find({}).toArray()).map((row) => row.name).sort()

beforeEach(async () => {
  meteor.resetDb(); files.clear(); storeFails = false
  await db.systemSettings.insertOne({ _id: FILE_KEYS_001 })
  for (const _id of [SAM, KIM]) {
    await db.users.insertOne({ _id, createdAt: new Date(0), profile: { firstName: _id }, emails: [{ address: `${_id}@example.com`, verified: true }] })
    await db.slates.insertOne({ _id: `slate-${_id}`, shareId: `s-${_id}`, userId: _id, revision: 1, options: { name: 'Plan', isPrivate: true }, nodes: [] })
  }
})

const WAYS = {
  'their own delete': () => meteor.call('users.delete', { userId: SAM, connection: { id: 'c', clientAddress: '127.0.0.1', httpHeaders: {} } }),
  'every other way an account ends': () => removeAccountRows(SAM),
}
for (const [way, go] of Object.entries(WAYS)) test(`an account ends (${way}): its presentations go with their preview pictures, and nobody else's`, async () => {
  await published('sams', SAM); await published('older', SAM); const kims = await published('kims', KIM)
  await db.slatePresentations.insertOne({ _id: idOf('plain'), userId: SAM, name: 'plain', viewpoints: [] })
  await quiet(go)
  assert.deepEqual(await ids(), ['kims'])
  // on the next run, with no wait of its own
  await hourly(false)
  assert.deepEqual([...files], [kims])
  assert.equal(await db.uploadRemovals.countDocuments({ _id: /^preview:/ }), 0)
})

test('a picture that could not be written down keeps its presentation, so the next try finds both', async () => {
  const key = await published('sams', SAM)
  const real = db.uploadRemovals.updateOne
  db.uploadRemovals.updateOne = async () => { throw new Error('the database is away') }
  try { await assert.rejects(removeAccountRows(SAM), /the database is away/) } finally { db.uploadRemovals.updateOne = real }
  assert.deepEqual([await ids(), [...files]], [['sams'], [key]])
  await removeAccountRows(SAM); await hourly()
  assert.deepEqual([await ids(), [...files]], [[], []])
})

test('a picture drawn while its presentation is being deleted goes too, and none is put on it after that', async () => {
  const queued = []
  const row = { _id: 'P', isPublished: true, imageUrl: 'old' }
  let there = true
  const rows = {
    find: () => ({ toArray: async () => (there ? [{ ...row }] : []) }),
    async findOneAndUpdate() { const before = { ...row, imageUrl: 'drawn-since' }; delete row.isPublished; delete row.imageUrl; return before },
    async deleteMany() { assert.equal(row.isPublished, undefined, 'taken down first: a picture still being drawn asks for this'); there = false; return { deletedCount: 1 } },
  }
  const { remove } = createPresentationRemoval({ rows, keyOf: (url) => url, queue: async (keys) => { queued.push(...keys) } })
  assert.equal(await remove({}), 1)
  assert.deepEqual(queued, ['old', 'drawn-since'])
})

test('one published again between the taking down and the delete goes with its new picture too; one that never stops is an error', async () => {
  for (const times of [1, 99]) {
    const queued = []
    let row = { _id: 'P', isPublished: true, imageUrl: 'first' }, left = times
    const rows = {
      find: () => ({ toArray: async () => (row ? [{ ...row }] : []) }),
      async findOneAndUpdate() { const before = { ...row }; row = { _id: 'P' }; return before },
      async deleteMany(selector) {
        if (left) { left -= 1; row = { _id: 'P', isPublished: true, imageUrl: 'again' } }
        if (row.isPublished === true && selector.isPublished?.$ne === true) return { deletedCount: 0 }
        row = null
        return { deletedCount: 1 }
      },
    }
    const { remove } = createPresentationRemoval({ rows, keyOf: (url) => url, queue: async (keys) => { queued.push(...keys) } })
    if (times === 99) await assert.rejects(remove({}), /again and again/)
    else { assert.equal(await remove({}), 1); assert.deepEqual([...new Set(queued)], ['first', 'again']) }
  }
})

const unpublish = (name, userId) => quiet(() => meteor.call('presentations.unpublish', { userId }, { presentationId: idOf(name) }))

test('taken down: the picture it shows goes at once, also while a newer one is being drawn', async () => {
  // its look was changed: a new generation, and still the picture before
  await published('sams', SAM, { generation: 'gen2', shown: 'gen1' })
  await unpublish('sams', SAM)
  assert.deepEqual([...files], [])
  assert.equal((await db.slatePresentations.findOne({ _id: idOf('sams') })).isPublished, undefined)
})

test('taken down while the store does not answer: gone on a later run', async () => {
  const key = await published('sams', SAM)
  storeFails = true
  await unpublish('sams', SAM)
  assert.deepEqual([...files], [key])
  storeFails = false
  await hourly()
  assert.deepEqual([...files], [])
})

test('a class slate held for somebody who left: what they and whoever holds it published of it comes down with its picture', async () => {
  const { releaseHeldSlates } = await import('../web/app/server/roster/held-slates-meteor.js')
  const { removePrivateRows } = await import('../web/app/server/account-data/meteor.js')
  const LEE = idOf('lee')
  await db.slates.insertOne({ _id: 'held', shareId: 's-held', userId: KIM, heldOwnerId: SAM, held: { classId: 'c', connectionId: 'x', at: new Date(0), options: {} }, options: { isPrivate: true } })
  const at = { slateShareId: 's-held', publishedFor: 's-held' }
  await published('kims', KIM, at); const sams = await published('sams', SAM, at), lees = await published('lees', LEE, at), apart = await published('apart', KIM)
  const down = async (name) => { const { isPublished, heldUnpublished, imageUrl, snapshotGeneration } = await db.slatePresentations.findOne({ _id: idOf(name) }); return [isPublished, heldUnpublished, imageUrl, snapshotGeneration] }
  // whoever holds it goes
  await quiet(() => releaseHeldSlates(KIM)); await hourly()
  assert.deepEqual(await down('kims'), [false, true, undefined, undefined])
  assert.deepEqual([...files].sort(), [apart, lees, sams].sort())
  // then the one it is held for
  await quiet(() => removePrivateRows(SAM)); await hourly()
  assert.deepEqual(await down('sams'), [false, true, undefined, undefined])
  assert.deepEqual([...files].sort(), [apart, lees].sort())
  // the school's roster does the same (roster/meteor.js hands it on)
  assert.match(readFileSync(new URL('../web/app/server/roster/meteor.js', import.meta.url), 'utf8'), /\n    holdPresentations,\n/)
  assert.match(readFileSync(new URL('../web/app/server/roster/service.mjs', import.meta.url), 'utf8'), /holdPresentations: io\.holdPresentations/)
})

test('a picture in the queue that a published presentation still shows stays', async () => {
  const key = await published('kims', KIM)
  await uploadRemoval.previews([key]); await hourly()
  assert.deepEqual([...files], [key])
  assert.equal(await db.uploadRemovals.countDocuments({}), 0)
})

test('the look for pictures without a presentation: counted, and queued only where the server\'s owner turned it on', async () => {
  const now = Date.UTC(2026, 11, 28), said = [], queue = []
  const [gone, there, young] = ['gone', 'there', 'young'].map(idOf)
  const stored = [previewKey(gone), previewKey(gone, 'gen2'), previewKey(there), `2026/12/28/present_${young}_gen1.png`, `2026/12/20/u_${SAM}_${gone}.png`]
  let on = false
  const look = createPreviewLook({ listPreviews: async () => stored, existing: async (asked) => asked.filter((id) => id === there), queue: async (keys) => { queue.push(...keys) }, remove: () => on, now: () => now, log: (...line) => said.push(line) })
  assert.deepEqual(await look(), { previews: 3, withoutPresentation: 2, queued: 0 })
  assert.deepEqual(queue, [])
  assert.ok(!JSON.stringify(said).includes(gone), 'numbers only')
  on = true
  assert.deepEqual(await look(), { previews: 3, withoutPresentation: 2, queued: 2 })
  assert.deepEqual(queue, stored.slice(0, 2))
})

test('which files are previews', () => {
  const id = idOf('sams')
  assert.equal(previewOf(previewKey(id)), id)
  assert.equal(previewOf(`2026/12/20/present_${id}.png`), id)
  for (const other of [`2026/12/20/u_${id}_${id}.png`, `2026/12/presentation_${id}_${id}.png`, `present_${id}.png`, `2026/12/20/present_short_gen1.png`, `x/2026/12/20/present_${id}.png`, null]) assert.equal(previewOf(other), null, String(other))
})
