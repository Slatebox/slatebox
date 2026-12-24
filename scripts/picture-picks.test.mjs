// How many found pictures one person may take in an hour, whichever way they are picked (web/app/server/pictures/meteor.js
// keepPicture, run as Meteor runs it). The museums are a stand-in; nothing reaches the network or the file store.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

const stored = []
const unused = Object.fromEntries('isStoredFileKey listUploadFolder listUploadsOf readDatabaseFile readStoredFile readStoredObject storedFileCdn storedFileKey storeExport storeImage'.split(' ').map((name) => [name, () => null]))
meteor.mock('server/common/fileStore', {
  ...unused,
  storedFileBase: () => 'https://files.slatebox.test', newUploadKey: (userId, ext) => `2026/12/24/u_${userId}_${stored.length}.${ext}`,
  storeFile: async ({ key }) => { stored.push(key); return `https://files.slatebox.test/${key}` }, deleteStoredFile: async () => {},
})
// (the count reads the clock it was made with)
const clock = Date.now
let at = Date.parse('2026-12-24T12:00:00Z')
Date.now = () => at
test.after(() => { Date.now = clock })
const { keepPicture, openPictures } = await import('../web/app/server/pictures/meteor.js')
const { usePicture } = await import('../web/app/server/methods/images.js')
let fetched = 0
openPictures.take = async (id) => { fetched += 1; return { bytes: Buffer.from('x'), ext: 'jpg', type: 'image/jpeg', width: 9, height: 6, credit: { id } } }

test('sixty pictures an hour each, then a plain refusal before anything is fetched or stored; an hour later they go on', async (t) => {
  for (let i = 0; i < 60; i += 1) { await keepPicture({ userId: 'ada', id: `met:${i}` }); at += 1000 }
  for (const more of [{}, { dryRun: true }, { careful: true }]) await assert.rejects(keepPicture({ userId: 'ada', id: 'met:61', ...more }), { code: 'too-many', message: 'That is a lot of pictures in an hour. Try again later.' })
  assert.deepEqual([fetched, stored.length], [60, 60])
  // the same count through the door a page, the chat and an agent use
  await meteor.db.users.insertOne({ _id: 'ada' })
  process.env.SLATEBOX_DESIGN = '1'
  t.after(() => { delete process.env.SLATEBOX_DESIGN })
  await assert.rejects(usePicture({ user: { _id: 'ada' }, id: 'met:61', shareId: null }), { error: 'too-many' })
  assert.equal(fetched, 60)
  // nobody else's, and not a presentation's own pictures, which are not picked by hand
  await keepPicture({ userId: 'ben', id: 'met:1' })
  await keepPicture({ userId: 'ada', id: 'met:1', limited: false })
  assert.equal(fetched, 62)
  at += 60 * 60 * 1000 - 59_000
  await keepPicture({ userId: 'ada', id: 'met:62' })
})
