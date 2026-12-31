// The picture an editor's page takes of a slate (server/common/slate-own-picture.mjs) follows the slate's sharing.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/slate-own-picture.test.mjs
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

const files = new Set()
let whileStoring = async () => {}
meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
meteor.mock('server/common/picture-worker.mjs', { PICTURE() {}, PictureError() {}, endPictureHelper() {}, drawPicture: async (bytes) => ({ data: bytes }) })
meteor.mock('server/common/s3Utils', {
  createCloudFrontInvalidation() {}, putS3Object: async ({ key }) => { files.add(key); await whileStoring() }, copyS3Object() {}, listS3Keys: async () => [], readS3Object() {}, openS3Object() {},
  deleteS3Object: async (key) => { files.delete(key) }, s3ObjectExists: async (key) => files.has(key),
})
const STORE = 'https://files.example'
meteor.Meteor.settings.aws = { imageBucket: 'pictures', cloudUrl: STORE }
await import('../web/app/server/methods/slateAccess.js')
await import('../web/app/server/methods/cloudLinks.js')
await import('../web/app/server/methods/slates.js')
const { makeSlatePrivate } = await import('../web/app/server/methods/slateAccess.js')
const { trash } = await import('../web/app/server/trash/meteor.js')
const { removalHooks } = await import('../web/app/server/removal-hooks.mjs')
const { createHeldSlates } = await import('../web/app/server/roster/held-slates.mjs')
const { uploadRemoval } = await import('../web/app/server/upload-removal.js')
const { closing, slateOfPicture } = await import('../web/app/server/common/slate-own-picture.mjs')
const { FILE_KEYS_001 } = await import('../web/app/server/common/file-keys.mjs')
const { protectedOptions } = await import('../web/app/imports/api/common/protected-options.mjs')
const { default: CONSTANTS } = await import('../web/app/imports/api/common/constants.js')
const { db } = meteor
const as = { userId: 'owner' }, KEY = '2026/12/30/s1_1766900000000.png', PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40)]).toString('base64')
const PUBLIC = { isPublic: true, isPrivate: false, isUnlisted: false }
const slate = (more = {}, options = {}) => ({ _id: 's1', shareId: 'share1', userId: 'owner', nodes: [], pictureFor: 'link', ...more, options: { id: 's1', name: 'Fair', ...PUBLIC, staticImage: `${STORE}/${KEY}`, staticImageTimestamp: 1, ...options } })
const stored = () => db.slates.findOne({ _id: 's1' }), queued = async () => (await db.uploadRemovals.find({}).toArray()).map((row) => row.key)
const upload = (forShare = true) => meteor.call(CONSTANTS.methods.utils.getCloudLink, as, 's1', PNG, false, false, false, forShare, [])
const share = (type, more = {}) => meteor.call(CONSTANTS.methods.slateAccess.configureLink, as, { slateId: 's1', type, permission: 'READ', ...more })
const classOf = () => createHeldSlates({ slates: db.slates, slateTrash: db.slateTrash, slateAccess: db.slateAccess, presentations: db.slatePresentations, projects: db.projects })
const isGone = async (what) => {
  assert.ok(!files.has(KEY), `${what}: its address answers nothing`)
  for (const row of [await stored(), (await db.slateTrash.findOne({ _id: 's1' }))?.slate]) if (row) assert.deepEqual([row.options.staticImage, row.pictureFor], [undefined, undefined], what)
}
const stays = async (what) => { assert.ok(files.has(KEY), what); assert.equal((await stored()).options.staticImage, `${STORE}/${KEY}`, what) }

beforeEach(async () => {
  meteor.resetDb()
  files.clear()
  files.add(KEY)
  whileStoring = async () => {}
  await db.users.insertOne({ _id: 'owner', emails: [{ address: 'owner@example.com', verified: true }], profile: {} })
  await db.systemSettings?.insertOne({ _id: FILE_KEYS_001 })
})

test('Share: the stored picture follows each choice', async () => {
  for (const [what, act, there] of [['private', () => share('private')], ['by link', () => share('unlisted')], ['made private after a look', () => makeSlatePrivate('s1', 'owner')], ['public', () => share('public'), true]]) {
    files.add(KEY)
    await db.slates.deleteMany({})
    await db.slateAccess.deleteMany({})
    await db.slates.insertOne(slate())
    await act()
    await (there ? stays(what) : isGone(what))
  }
})

test('each kind of picture: the link\'s, an embedded slate\'s, a chosen one', async () => {
  const { pictureFor: _none, ...before } = slate()
  await db.slates.insertOne(before)
  await share('private')
  await isGone('from before')
  files.add(KEY)
  await db.slates.replaceOne({ _id: 's1' }, before)
  await db.apiLinks.insertOne({ _id: 'e', slateShareId: 'share1', imageUrl: `${STORE}/${KEY}` })
  await share('private')
  await isGone('an embedded slate\'s, from before')
  files.add(KEY)
  await db.slates.replaceOne({ _id: 's1' }, slate({ pictureFor: 'embed' }))
  await share('private')
  await isGone('an embedded slate\'s')
  files.add(KEY)
  await db.slates.replaceOne({ _id: 's1' }, slate({ pictureFor: 'choice' }))
  await share('private')
  await stays('chosen')
})

test('only the slate\'s own file: never one that another slate shows, or that is named for another', async () => {
  await db.slates.insertMany([slate(), { ...slate(), _id: 's2', shareId: 'share2' }])
  await share('private')
  assert.ok(files.has(KEY), 'another slate shows it')
  const other = '2026/12/30/o9_1766900000000.png'
  files.add(other)
  await db.slates.replaceOne({ _id: 's1' }, slate({}, { staticImage: `${STORE}/${other}` }))
  await share('private')
  assert.ok(files.has(other))
  assert.deepEqual(['2026/12/30/present_s1_1766900000000.png', '2026/12/30/u_aaaaaaaaaaaaaaaaa_bbbbbbbbbbbbbbbbb.png', '2026/12/30/s1_1766900000000.svg', KEY, null].map(slateOfPicture), [null, null, null, 's1', null])
})

test('Delete: in the trash, and for good', async () => {
  await db.slates.insertOne(slate())
  await trash.put(await stored())
  assert.equal(await stored(), null)
  await isGone('in the trash')
  files.add(KEY)
  await db.slateTrash.deleteMany({})
  await db.slates.insertOne(slate())
  await removalHooks.slatesRemoved(['s1'])
  await isGone('deleted for good')
})

test('a slate whose sharing does not change keeps its picture', async () => {
  for (const options of [{ isPublic: false, isPrivate: true }, { isPublic: false, isUnlisted: true }, { isPublic: true, isUnlisted: true }]) {
    const { pictureFor: _none, ...before } = slate({}, options), what = JSON.stringify(options)
    await db.slates.deleteMany({})
    await db.slateTrash.deleteMany({})
    await db.slates.insertOne(before)
    for (const act of [() => share('unlisted'), () => share('private'), () => share('private', { initialize: true }), () => share('unlisted', { initialize: true }), () => makeSlatePrivate('s1', 'owner')]) { await act(); await stays(what) }
    await db.slates.updateOne({ _id: 's1' }, { $set: Object.fromEntries(Object.entries({ ...PUBLIC, ...options }).map(([key, on]) => [`options.${key}`, on])) })
    await classOf().shut(['s1'], 'c1')
    await stays(`${what}: a class`)
    await trash.put(await stored())
    await uploadRemoval.sweep()
    assert.ok(files.has(KEY), `${what}: in the trash`)
    assert.equal((await db.slateTrash.findOne({ _id: 's1' })).slate.options.staticImage, `${STORE}/${KEY}`)
    await db.slates.insertOne(before)
    await removalHooks.slatesRemoved(['s1'])
    await uploadRemoval.sweep()
    await stays(`${what}: deleted for good`)
    assert.deepEqual(await queued(), [], what)
  }
})

test('a class that closes a slate, also one in the trash; the others of the class are left as they are', async () => {
  const other = { ...slate({}, { id: 's2', isPublic: false, isPrivate: true, staticImage: `${STORE}/2026/12/30/s2_1766900000000.png` }), _id: 's2', shareId: 'share2' }
  files.add('2026/12/30/s2_1766900000000.png')
  await db.slates.insertMany([slate(), other])
  await classOf().shut(['s1', 's2'], 'c1')
  await isGone('its class ended')
  const now = await db.slates.findOne({ _id: 's2' })
  assert.deepEqual([now.options, now.pictureFor], [other.options, 'link'])
  assert.ok(files.has('2026/12/30/s2_1766900000000.png'))

  // (put there before pictures went with Delete)
  files.add(KEY)
  await db.slates.deleteMany({})
  await db.slateTrash.insertOne({ _id: 's1', shareId: 'share1', userId: 'owner', slate: slate() })
  await classOf().shut(['s1'], 'c1')
  await isGone('its class ended while it was in the trash')
})

test('a public slate keeps it while it is in a class, through a save and the first look at Share', async () => {
  await db.slates.insertOne(slate({ projectId: 'class1' }))
  await db.slates.updateOne({ _id: 's1' }, { $set: { nodes: [], lastSaved: 2 } })
  for (const type of ['public', 'unlisted', 'private']) await share(type, { initialize: true })
  await uploadRemoval.sweep()
  await stays('Share was opened')
  assert.deepEqual(await queued(), [])
})

test('what Share asks about the stored picture, and who may ask', async () => {
  const goes = (userId = 'owner') => meteor.call(CONSTANTS.methods.slateAccess.pictureGoes, { userId }, 's1'), { pictureFor: _none, ...before } = slate()
  const as = async (row) => { await db.slates.deleteMany({}); await db.slates.insertOne(row) }
  await as(before)
  assert.deepEqual([await goes(), await goes('stranger'), await goes(null)], [true, false, false])
  await as(slate())
  assert.equal(await goes(), false)
  await as({ ...before, options: { ...before.options, isPublic: false } })
  assert.equal(await goes(), false)
  await as({ ...before, options: { ...before.options, staticImage: undefined } })
  assert.equal(await goes(), false)
})

test('a picture that arrives after a change of sharing, and those taken before the last one', async () => {
  await db.slates.insertOne(slate())
  const { slateImageUrl } = await upload()
  assert.deepEqual([(await stored()).options.staticImage, (await stored()).pictureFor], [slateImageUrl, 'link'])
  await uploadRemoval.sweep()
  assert.ok(files.has(KEY), 'while it is public, a link to the picture before works')
  await share('private')
  await uploadRemoval.sweep()
  assert.deepEqual([...files], [], 'then both are gone')
  await db.slates.replaceOne({ _id: 's1' }, slate())
  whileStoring = () => db.slates.updateOne({ _id: 's1' }, { $set: { 'options.isPublic': false, 'options.isPrivate': true } })
  const before = files.size
  await new Promise((done) => setTimeout(done, 5))
  assert.equal(await upload(), null)
  assert.equal(files.size, before, 'and its file is gone')
  whileStoring = async () => {}
  // what a person puts at a public address themselves does not ask whether the slate is public
  assert.ok((await upload(false)).slateImageUrl)
  assert.equal((await stored()).pictureFor, 'choice')
})

test('two changes of sharing close together: the picture follows the last one, an hour later too', async () => {
  await db.slates.insertOne(slate())
  await closing(await stored(), async () => {
    await db.slates.updateOne({ _id: 's1' }, { $set: { 'options.isPublic': false, 'options.isPrivate': true } })
    await db.slates.updateOne({ _id: 's1' }, { $set: { 'options.isPublic': true, 'options.isPrivate': false } })
  })
  await stays('public again')
  await db.uploadRemovals.updateMany({}, { $set: { dueAt: 0 } })
  await uploadRemoval.sweep()
  await stays('an hour later')
})

test('a picture stored while a class is being closed, the first one of a slate as well; one a person chose stays', async () => {
  const later = '2026/12/30/s1_1766900000999.png'
  for (const [what, first, pictureFor] of [['a newer one', KEY, 'link'], ['the first one', null, 'link'], ['chosen', KEY, 'choice']]) {
    files.clear()
    for (const key of [first, later]) if (key) files.add(key)
    await db.slates.deleteMany({})
    await db.uploadRemovals.deleteMany({})
    await db.slates.insertOne(slate({}, first ? {} : { staticImage: undefined }))
    const was = await stored()
    await closing(was, async () => {
      await db.slates.updateOne({ _id: 's1' }, { $set: { 'options.staticImage': `${STORE}/${later}`, pictureFor } })
      await db.slates.updateOne({ _id: 's1' }, { $set: { 'options.isPublic': false, 'options.isPrivate': true } })
    })
    await db.uploadRemovals.updateMany({}, { $set: { dueAt: 0 } })
    await uploadRemoval.sweep()
    assert.deepEqual([...files], pictureFor === 'choice' ? [later] : [], what)
    assert.equal((await stored()).options.staticImage, pictureFor === 'choice' ? `${STORE}/${later}` : undefined, what)
  }
})

test('the look again after an hour', async () => {
  await db.slates.insertOne(slate())
  const look = async () => { await uploadRemoval.previews([KEY]); await uploadRemoval.sweep() }
  await look()
  await stays('public')
  await db.slates.updateOne({ _id: 's1' }, { $set: { 'options.isPublic': false } })
  await look()
  assert.ok(!files.has(KEY))
})

test('a page\'s save leaves the stored picture\'s address alone', () => {
  for (const key of ['staticImage', 'staticImageTimestamp']) assert.ok(protectedOptions.has(key), key)
})

test('an embedded slate whose sharing changes: its frame and its picture', async () => {
  await db.slates.insertOne(slate({ pictureFor: 'embed', nodes: [{ options: { id: 'n1', text: 'The mill', xPos: 0, yPos: 0, width: 200, height: 80 } }] }, { isEmbedded: true }))
  const frame = async () => JSON.stringify(await meteor.call('slates.open', { userId: null }, { shareId: 'share1', asEmbed: true }).catch((error) => ({ error: error.error })))
  assert.match(await frame(), /The mill/)
  await share('private')
  const after = await frame()
  assert.doesNotMatch(after, /The mill|Fair|s1_1766900000000/)
  await isGone('its picture')
})
