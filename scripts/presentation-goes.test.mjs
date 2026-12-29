// A presentation takes its preview picture along, whichever way it goes: with its maker's account, taken down, or drawn anew.
// The app's own methods over the in-memory database (meteor-stubs.mjs) and a file store in memory.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/presentation-goes.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

const quiet = async (fn) => { const { log, warn, error } = console; console.log = console.warn = console.error = () => {}; try { return await fn() } finally { Object.assign(console, { log, warn, error }) } }
const files = new Set(), dropped = [], jobs = new Map()
let storeFails = false, bucketKeys = []
// (a bucket answers with what stands under the folder and beginning asked for; the database keeps its files' names)
const s3Utils = await import('../web/app/server/common/s3Utils.js')
meteor.mock('server/common/s3Utils', { ...s3Utils, listS3Keys: async (prefix) => bucketKeys.filter((key) => key.startsWith(prefix)) })
meteor.MongoInternals.NpmModules.mongodb.module.GridFSBucket = class { constructor(from, { bucketName }) { this.rows = from.collection(`${bucketName}.files`) } find(...asked) { return this.rows.find(...asked) } }
// the jobs a server starts, by name: a test runs one itself
meteor.mock('server/singleton', { singleton: (name, every, run) => { jobs.set(name, { every, run }) } })
const fileStore = await import('../web/app/server/common/fileStore.js')
meteor.mock('server/common/fileStore', {
  ...fileStore,
  storedFileCdn: () => ({ distributionId: 'E2ABC3DEF4GHIJ', cloudUrl: fileStore.storedFileBase(), send: async ({ InvalidationBatch }) => { dropped.push(...InvalidationBatch.Paths.Items) } }),
  deleteStoredFile: async (key) => { if (storeFails) throw new Error('the store is away'); return files.delete(key) },
  listUploadsOf: async () => [], listUploadFolder: async () => [], listPreviews: async () => [...files],
})
const wallet = await import('../web/app/server/methods/wallet.js')
meteor.mock('server/methods/wallet', { ...wallet, refundBalance: async () => {} })
const { uploadRemoval } = await import('../web/app/server/upload-removal.js')
// (before anything else is there to start)
await quiet(() => meteor.startup())
// a preview picture as methods/images.js names it; onDraw runs while it is being drawn
let onDraw = async () => {}
const images = await import('../web/app/server/methods/images.js')
meteor.mock('server/methods/images', { ...images, svgToPng: async ({ fileName }) => { await onDraw(); const key = `2026/12/21/${fileName}.png`; files.add(key); return { url: `${fileStore.storedFileBase()}/${key}`, width: 600, height: 400 } } })
await import('../web/app/server/methods/users.js')
// (an account's certificates go first)
await import('../web/app/server/learn/meteor.js')
await import('../web/app/server/methods/presentations.js')
const { publishedNow } = await import('../web/app/server/methods/published-deck.mjs')
const { removeAccountRows } = await import('../web/app/server/methods/account-rows.js')
const { FILE_KEYS_001 } = await import('../web/app/server/common/file-keys.mjs')
const { createPreviewLook, previewOf } = await import('../web/app/server/common/upload-removal.mjs')
const { createPresentationRemoval } = await import('../web/app/server/methods/presentation-removal-core.mjs')

const { db } = meteor
const base = fileStore.storedFileBase()
const idOf = (name) => name.padEnd(17, '0')
const [SAM, KIM] = ['sam', 'kim'].map(idOf)
const previewKey = (id, generation = 'gen1') => `2026/12/20/present_${id}_${generation}.png`
/** A published presentation, its picture in the store as methods/presentations.js names it. */
const published = async (name, userId, { generation = 'gen1', shown = generation, ...more } = {}) => {
  const _id = idOf(name), key = previewKey(_id, shown)
  files.add(key)
  await db.slatePresentations.insertOne({ _id, userId, slateShareId: `s-${userId}`, name, version: 1, viewpoints: [{ nodeIds: ['one'] }], isPublished: true, publishedFor: `s-${userId}`, publishedAt: new Date(0), snapshotGeneration: generation, publishedAs: publishedNow(generation), imageUrl: `${base}/${key}`, imageWidth: 600, imageHeight: 400, ...more })
  return key
}
/** What the hourly run does, once every wait in the queue is over. */
const hourly = (wait = true) => quiet(async () => { if (wait) await db.uploadRemovals.updateMany({}, { $set: { dueAt: 0 } }); return uploadRemoval.sweep() })
const ids = async () => (await db.slatePresentations.find({}).toArray()).map((row) => row.name).sort()

// everything a published version has that one taken down has not
const UP = ['isPublished', 'publishedFor', 'publishedAt', 'snapshotGeneration', 'publishedAs', 'imageUrl', 'imageWidth', 'imageHeight']
const upOn = async (name) => { const row = await db.slatePresentations.findOne({ _id: idOf(name) }); return UP.filter((field) => field in row) }
const queued = async () => (await db.uploadRemovals.find({ _id: /^preview:/ }).toArray()).map((item) => item.key).sort()
/** Runs `first` ahead of the next such write of a presentation. */
const ahead = (name, first) => { const rows = db.slatePresentations, real = rows[name]; rows[name] = async function write(...asked) { rows[name] = real; await first(...asked); return real.apply(rows, asked) } }
const until = async (done, what) => { for (let i = 0; i < 200; i += 1) { if (await done()) return; await new Promise((resolve) => { setTimeout(resolve, 20) }) } assert.fail(`never: ${what}`) }

beforeEach(async () => {
  meteor.resetDb(); files.clear(); storeFails = false; dropped.length = 0; bucketKeys = []; onDraw = async () => {}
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
  // (one whose picture is still being drawn)
  await db.slatePresentations.insertOne({ _id: idOf('fresh'), userId: SAM, name: 'fresh', viewpoints: [], isPublished: true, snapshotGeneration: 'gen1' })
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
  assert.deepEqual(await upOn('sams'), [])
  // and the copies the CDN has of it
  assert.deepEqual(dropped, [new URL(`${base}/${previewKey(idOf('sams'))}`).pathname])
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
  const down = async (name) => { const { isPublished, heldUnpublished } = await db.slatePresentations.findOne({ _id: idOf(name) }); return [isPublished, heldUnpublished, await upOn(name)] }
  // whoever holds it goes
  await quiet(() => releaseHeldSlates(KIM)); await hourly()
  assert.deepEqual(await down('kims'), [false, true, ['isPublished']])
  assert.deepEqual([...files].sort(), [apart, lees, sams].sort())
  // then the one it is held for
  await quiet(() => removePrivateRows(SAM)); await hourly()
  assert.deepEqual(await down('sams'), [false, true, ['isPublished']])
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
  // (two days old at least: one of yesterday may be being drawn or taken down)
  const stored = [previewKey(gone), previewKey(gone, 'gen2'), previewKey(there), `2026/12/27/present_${young}_gen1.png`, `2026/12/20/u_${SAM}_${gone}.png`]
  let on = false
  const look = createPreviewLook({ listPreviews: async () => stored, existing: async (asked) => asked.filter((id) => id === there), queue: async (keys) => { queue.push(...keys) }, remove: () => on, now: () => now, log: (...line) => said.push(line) })
  assert.deepEqual(await look(), { previews: 3, withoutPresentation: 2, queued: 0 })
  assert.deepEqual(queue, [])
  assert.ok(!JSON.stringify(said).includes(gone), 'numbers only')
  // (a word in a settings file is no yes)
  on = 'true'
  assert.equal((await look()).queued, 0)
  on = true
  assert.deepEqual(await look(), { previews: 3, withoutPresentation: 2, queued: 2 })
  assert.deepEqual(queue, stored.slice(0, 2))
  // asked for one page after another, and no more in one day than the limit
  const all = ['a', 'b', 'there'].map((name) => previewKey(idOf(name))), some = []
  const paged = createPreviewLook({ listPreviews: async () => all, existing: async (asked) => { assert.equal(asked.length, 1); return asked.filter((id) => id === there) }, queue: async (keys) => { some.push(...keys) }, remove: () => true, now: () => now, limit: 1, page: 1 })
  assert.deepEqual(await paged(), { previews: 3, withoutPresentation: 2, queued: 1 })
  assert.deepEqual(some, all.slice(0, 1))
})

test('the daily look of this server: a presentation taken down still counts as one; old pictures go only where the setting is true itself', async () => {
  const { every, run } = jobs.get('uploads.previews')
  assert.equal(every, 24 * 60 * 60 * 1000)
  await published('sams', SAM); files.add(previewKey(idOf('gone')))
  await db.slatePresentations.updateOne({ _id: idOf('sams') }, { $unset: { isPublished: '' } })
  const { settings } = meteor.Meteor, { log } = console, clock = Date.now
  try {
    Date.now = () => Date.UTC(2026, 11, 28)
    for (const [uploads, goes] of [[undefined, []], [{}, []], [{ removeOldPreviews: false }, []], [{ removeOldPreviews: 'true' }, []], [{ removeOldPreviews: 1 }, []], [{ removeOldPreviews: true }, [previewKey(idOf('gone'))]]]) {
      const said = []
      settings.uploads = uploads; console.log = (...line) => said.push(line)
      await run() // eslint-disable-line no-await-in-loop
      console.log = log
      assert.deepEqual(said[0][1], { previews: 2, withoutPresentation: 1, queued: goes.length }, String(JSON.stringify(uploads)))
      assert.deepEqual(await queued(), goes, String(JSON.stringify(uploads))) // eslint-disable-line no-await-in-loop
    }
  } finally { delete settings.uploads; console.log = log; Date.now = clock }
})

test('the stored previews are listed, and no other file, in the database and in a bucket', async () => {
  const mine = [previewKey(idOf('sams')), `2016/02/29/present_${idOf('kims')}.png`], others = [`2026/12/20/u_${SAM}_${idOf('photo')}.png`, `2026/12/presentation_${SAM}_${idOf('talk')}.png`]
  for (const filename of [...mine, mine[0], ...others]) await db['files.files'].insertOne({ filename })
  assert.deepEqual((await fileStore.listPreviews()).sort(), [...mine].sort())
  bucketKeys = [...mine, ...others]
  const { settings } = meteor.Meteor, { aws } = settings
  settings.aws = { ...aws, imageBucket: 'bucket' }
  try { assert.deepEqual((await fileStore.listPreviews()).sort(), [...mine].sort()) } finally { if (aws) settings.aws = aws; else delete settings.aws }
})

test('which files are previews', () => {
  const id = idOf('sams')
  assert.equal(previewOf(previewKey(id)), id)
  assert.equal(previewOf(`2026/12/20/present_${id}.png`), id)
  for (const other of [`2026/12/20/u_${id}_${id}.png`, `2026/12/presentation_${id}_${id}.png`, `present_${id}.png`, `2026/12/20/present_short_gen1.png`, `x/2026/12/20/present_${id}.png`, null]) assert.equal(previewOf(other), null, String(other))
})

test('more than a hundred go in one call: every one with its picture, nobody else\'s, and the number is said', async () => {
  const { removePresentations } = await import('../web/app/server/methods/presentation-removal.js')
  for (let i = 0; i < 130; i += 1) await published(`s${i}x`, SAM) // eslint-disable-line no-await-in-loop
  const kims = await published('kims', KIM)
  assert.equal(await removePresentations({ userId: SAM }), 130)
  assert.deepEqual(await ids(), ['kims'])
  await hourly(false)
  assert.deepEqual([...files], [kims])
})

test('the pictures a presentation shows are written down before anything of it is touched, those of one that comes meanwhile too', async () => {
  await published('sams', SAM)
  const released = [], rows = db.slatePresentations
  let fails = true
  const { remove } = createPresentationRemoval({ rows, keyOf: () => null, queue: async () => {}, release: async (list) => { await null; if (fails) throw new Error('the database is away'); released.push(...list.map((row) => row.name)) } })
  await assert.rejects(remove({ userId: SAM }), /the database is away/)
  assert.deepEqual(await upOn('sams'), UP)
  fails = false
  ahead('deleteMany', () => rows.insertOne({ _id: idOf('late'), userId: SAM, name: 'late', viewpoints: [] }))
  assert.equal(await remove({ userId: SAM }), 2)
  assert.deepEqual(released, ['sams', 'late'])
})

test('this server\'s own: the pictures shown by presentations that go are looked at later', async () => {
  const { removePresentations } = await import('../web/app/server/methods/presentation-removal.js')
  const photo = `2026/12/20/u_${KIM}_${idOf('photo')}.png`
  await published('sams', SAM, { presentationData: { nodes: [{ image: `${base}/${photo}` }] } })
  await quiet(() => removePresentations({ userId: SAM }))
  assert.equal(await db.uploadRemovals.countDocuments({ key: photo }), 1)
})

test('held: written down before it comes down, and again when the queue ran in between; one its maker took down meanwhile is left alone', async () => {
  const { holdPresentations } = await import('../web/app/server/methods/presentation-removal.js')
  const key = await published('sams', SAM); await published('older', SAM)
  ahead('findOneAndUpdate', async () => { assert.ok((await queued()).includes(key)); await hourly(); assert.deepEqual(await queued(), []) })
  await holdPresentations({ _id: idOf('sams') })
  await hourly(false)
  assert.ok(!files.has(key))
  ahead('findOneAndUpdate', () => db.slatePresentations.updateOne({ _id: idOf('older') }, { $unset: { isPublished: '' } }))
  await holdPresentations({ _id: idOf('older') })
  assert.equal((await db.slatePresentations.findOne({ _id: idOf('older') })).heldUnpublished, undefined)
})

test('taken down: written down first, so a stop in between leaves no picture; a queue that does not answer stops nothing', async () => {
  const key = await published('sams', SAM)
  ahead('findOneAndUpdate', async () => { assert.deepEqual(await queued(), [key]); throw new Error('stopped here') })
  await assert.rejects(unpublish('sams', SAM), /stopped here/)
  // (still shown: the next run waits an hour, and then leaves it)
  await hourly(false); assert.deepEqual(await queued(), [key])
  const real = db.uploadRemovals.updateOne
  db.uploadRemovals.updateOne = async () => { throw new Error('the database is away') }
  try { await unpublish('sams', SAM) } finally { db.uploadRemovals.updateOne = real }
  assert.deepEqual([await upOn('sams'), [...files]], [[], []])
})

test('a picture another published presentation shows as well stays when one of them is taken down, and goes with the other', async () => {
  const key = await published('sams', SAM)
  await db.slatePresentations.insertOne({ _id: idOf('kims'), userId: KIM, slateShareId: `s-${KIM}`, name: 'kims', viewpoints: [], isPublished: true, imageUrl: `${base}/${key}` })
  await unpublish('sams', SAM)
  assert.deepEqual([...files], [key])
  // one that is not published any more shows it to nobody
  await db.slatePresentations.updateOne({ _id: idOf('kims') }, { $unset: { isPublished: '' } })
  await hourly()
  assert.deepEqual([...files], [])
})

test('previews and other files in one run: each is asked for in its own way', async () => {
  const photo = `2026/12/20/u_${KIM}_${idOf('photo')}.png`, key = previewKey(idOf('gone'))
  files.add(photo); files.add(key)
  await db.slates.updateOne({ _id: `slate-${KIM}` }, { $set: { fileKeys: [photo], nodes: [{ options: { id: 'n', image: `${base}/${photo}` } }] } })
  await uploadRemoval.released([photo]); await uploadRemoval.previews([key])
  // (the reference check asks which collections there are, and reads them one row after another)
  const { mongo } = meteor.MongoInternals.defaultRemoteCollectionDriver(), was = Object.getOwnPropertyDescriptor(mongo, 'db')
  const slates = { find: (query) => ({ async* [Symbol.asyncIterator]() { yield* await db.slates.find(query).toArray() } }), createIndex: async () => 'fileKeys_1', indexes: async () => [], updateOne: (...asked) => db.slates.updateOne(...asked) }
  Object.defineProperty(mongo, 'db', { configurable: true, get: () => ({ collection: (name) => (name === 'slates' ? slates : db[name]), listCollections: () => ({ toArray: async () => [{ name: 'slates' }] }) }) })
  try { await hourly() } finally { Object.defineProperty(mongo, 'db', was) }
  assert.equal(await db.uploadRemovals.countDocuments({}), 0, 'both were looked at')
  assert.deepEqual([...files], [photo])
})

const LAYOUT = { nodes: [{ nodeId: 'a', description: 'First', metrics: { bbox: { x: 0, y: 0, width: 100, height: 40 } }, childrenNodes: [] }] }
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40"><rect width="100" height="40" fill="#111111"/></svg>'
/** Sam's presentation, published with its picture; what a person has who published it before. */
const again = async () => {
  await db.users.updateOne({ _id: SAM }, { $set: { orgId: 'A', isOrgOwner: true, teams: [{ orgId: 'A', owner: true, via: 'invite' }] } })
  await db.organizations.insertOne({ _id: 'A', name: 'A' })
  await db.slates.updateOne({ _id: `slate-${SAM}` }, { $set: { orgId: 'A', nodes: [{ options: { id: 'a', text: 'First', xPos: 0, yPos: 0, width: 100, height: 40 } }] } })
  return published('sams', SAM, { orgId: 'A', presentationData: LAYOUT, viewpoints: [{ nodeIds: ['a'], narrative: 'First' }] })
}
const publish = () => quiet(() => meteor.call('presentations.publish', { userId: SAM }, { slateShareId: `s-${SAM}`, version: 1, svg: SVG, rawSVG: SVG, presentationData: LAYOUT, viewpoints: [{ nodeIds: ['a'], narrative: 'First' }] }))
const shownNow = async () => (await db.slatePresentations.findOne({ _id: idOf('sams') })).imageUrl?.slice(base.length + 1)

test('published again: the picture before is written down first and goes at once, and the new one is shown', async () => {
  const before = await again()
  let first = null
  const rows = db.slatePresentations, real = rows.updateOne
  rows.updateOne = async function write(query, update, ...rest) { if (update.$set?.isPublished) first ??= await queued(); return real.call(rows, query, update, ...rest) }
  try { await publish() } finally { rows.updateOne = real }
  assert.deepEqual(first, [before])
  assert.ok(!files.has(before))
  await until(async () => (await shownNow()) && files.has(await shownNow()), 'the new picture')
  assert.deepEqual([...files], [await shownNow()])
})

test('a picture drawn for a version that was taken down meanwhile does not stay, also when the store does not answer then', async () => {
  for (const away of [false, true]) {
    if (away) { meteor.resetDb(); files.clear(); await db.systemSettings.insertOne({ _id: FILE_KEYS_001 }); await db.users.insertOne({ _id: SAM, profile: {}, emails: [] }); await db.slates.insertOne({ _id: `slate-${SAM}`, shareId: `s-${SAM}`, userId: SAM, revision: 1, options: { name: 'Plan', isPrivate: true }, nodes: [] }) }
    await again()
    let drawn = false
    onDraw = async () => { await unpublish('sams', SAM); storeFails = away; drawn = true }
    await publish()
    await until(async () => drawn && (away ? (await queued()).some((key) => key.startsWith('2026/12/21/')) : !files.size), 'the drawing refused')
    storeFails = false; await hourly()
    assert.deepEqual([[...files], await upOn('sams')], [[], []])
  }
})

test('its look changed: visitors keep the picture they had until it is published again; then that one goes, and the new one is shown', async () => {
  const before = await again()
  await db.slatePresentations.updateOne({ _id: idOf('sams') }, { $set: { style: { id: 'editorial' }, direction: { title: 'Plan', style: { id: 'editorial' }, steps: [{ nodeIds: ['a'], layout: 'statement', headline: 'First' }] } } })
  let drawn = 0
  onDraw = async () => { drawn += 1 }
  await quiet(() => meteor.call('presentations.update', { userId: SAM }, { presentationId: idOf('sams'), style: { id: 'blueprint' }, marks: true }))
  await new Promise((resolve) => { setTimeout(resolve, 400) }) // (a card is drawn a tenth of a second after the call that needs it)
  assert.deepEqual([drawn, await queued(), await shownNow(), [...files]], [0, [], before, [before]])
  assert.equal((await db.slatePresentations.findOne({ _id: idOf('sams') })).style.id, 'blueprint')
  await publish()
  await until(async () => (await shownNow()) && files.has(await shownNow()), 'the new picture')
  assert.notEqual(await shownNow(), before); assert.equal(drawn, 1)
  assert.deepEqual([...files], [await shownNow()])
})
