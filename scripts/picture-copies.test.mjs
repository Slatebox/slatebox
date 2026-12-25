// Found pictures copied for a person (web/app/server/pictures/meteor.js): so many a day for each person, whatever they are for, counted in
// the database, so a second server process or a restart counts on. Run with meteor-stubs; the collections and the file store are stand-ins.
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

let answers = true
const asked = []
const work = { id: 1, title: 'Lighthouse', image_id: 'e966799b-97ee-1cc6-bd2f-000000000001', is_public_domain: true, artist_title: 'Ada Painter', date_display: '1880', term_titles: ['lighthouses'], subject_titles: ['lighthouses'], classification_titles: ['painting'], thumbnail: { width: 1686, height: 1001, alt_text: 'A lighthouse' } }
class FetchRefused extends Error { constructor(message, status) { super(message); this.status = status } }
meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
meteor.mock('server/common/safe-fetch', { FetchRefused, IMAGE_TYPES: ['image/jpeg'], safeFetch: async (url) => { asked.push(url); if (!answers) throw new FetchRefused('The address answered 500.', 500); return { bytes: Buffer.from(/\/api\/|api\./.test(url) ? JSON.stringify({ data: work, config: { iiif_url: 'https://www.artic.edu/iiif/2' } }) : 'picture'), contentType: 'image/jpeg' } } })
meteor.mock('server/common/photo-clean', { cleanPhoto: async (bytes) => ({ bytes, type: 'image/jpeg', ext: 'jpg', width: 10, height: 10 }) })
meteor.mock('server/pictures/file-credit', { withFileCredit: (cleaned) => cleaned })
meteor.mock('server/common/picture-worker', { drawPicture: async () => ({ data: Buffer.from('small') }), endPictureHelper() {} })
const stored = []
meteor.mock('server/common/fileStore', { deleteStoredFile() {}, newUploadKey: (userId, ext) => `${userId}.${ext}`, storeFile: async ({ key }) => { stored.push(key); return `https://files.slatebox.test/${key}` }, storedFileBase: () => 'https://files.slatebox.test' })
const { copiesLeft, keepPicture } = await import('../web/app/server/pictures/meteor.js')
const { db } = meteor

beforeEach(() => { meteor.resetDb(); answers = true; asked.length = 0; stored.length = 0 })

test('sixty a day for a person, picked, drawn or presented all together; the next person has their own', async () => {
  const take = (userId, more) => keepPicture({ userId, id: 'aic:1', ...more })
  assert.equal(await copiesLeft('ada'), 60)
  await take('ada'); await take('ada', { name: () => 'presentation_ada_1.jpg' })
  assert.deepEqual([await copiesLeft('ada'), stored.length], [58, 2])
  const [row] = await db.apiRateWindows.find({ _id: /^quota:pictures:copies:ada:/ }).toArray()
  assert.equal(row.count, 2, 'in the database, for every process of this app')
  await db.apiRateWindows.updateOne({ _id: row._id }, { $set: { count: 60 } })
  const before = asked.length
  assert.equal(await copiesLeft('ada'), 0); for (const more of [{}, { dryRun: true }, { careful: true }]) await assert.rejects(take('ada', more), { code: 'too-many', message: /tomorrow/ })
  assert.deepEqual([stored.length, asked.length], [2, before], 'refused before anything is fetched or stored')
  await take('bo'); assert.equal(await copiesLeft('bo'), 59)
})

test('a picture that could not be copied is not counted, and where the database gives no answer none is copied', async () => {
  answers = false
  await assert.rejects(keepPicture({ userId: 'cy', id: 'aic:1' })); assert.equal(await copiesLeft('cy'), 60)
  answers = true
  const { apiRateWindows } = db, real = apiRateWindows.findOneAndUpdate
  apiRateWindows.findOneAndUpdate = async () => { throw new Error('no connection') }
  try { await assert.rejects(keepPicture({ userId: 'cy', id: 'aic:1' }), { code: 'too-many' }) } finally { apiRateWindows.findOneAndUpdate = real }
  assert.equal(stored.length, 0)
})
