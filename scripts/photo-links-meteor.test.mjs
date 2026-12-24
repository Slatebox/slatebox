// Photo links on their Meteor side (server/photos/meteor.js), loaded with the Meteor stand-ins and its own collections.
// Run: node --import ./scripts/one-engine.mjs --test scripts/photo-links-meteor.test.mjs
import { meteor } from './meteor-stubs.mjs'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const DAY = 24 * 60 * 60 * 1000
const jobs = {}
const deleted = []
meteor.mock('server/singleton', { singleton: (name, every, run, options) => { jobs[name] = { every, run, ...options } } })
meteor.mock('server/upload-removal', { removeUploadNow: async (key) => { deleted.push(key) } })
meteor.mock('server/photos/store', { photoStore: { remove: async () => {} } })
meteor.mock('server/metering/address-store-meteor', { addressHash: (_kind, text) => text })
delete process.env.SLATEBOX_PHOTO_LINKS
const rights = new Set(['ana s1', 'ben s1'])
meteor.mock('server/common/slate-access', { findSlate: async ({ slateId }) => ({ _id: slateId }), canEditSlate: async (userId, slate) => rights.has(`${userId} ${slate._id}`) })
const { photoLinks, photoLinksHere } = await import('../web/app/server/photos/meteor.js')
await meteor.startup()

const rows = (name) => meteor.MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection(name)
const link = (id, more) => ({ _id: id, slateId: 's1', userId: 'ana', createdAt: new Date(Date.now() - 90 * DAY), endsAt: new Date(Date.now() - 60 * DAY), added: 1, reports: [], ...more })
const photo = (id, linkId) => ({ _id: id, linkId, slateId: 's1', key: `${id}.jpg`, createdAt: new Date() })

test('photos strangers sent are cleared a month after their link ended, with photo links turned off too', async () => {
  assert.equal(photoLinksHere(), false)
  await rows('photoLinks').insertOne(link('ended'))
  await rows('photoLinks').insertOne(link('recent', { endsAt: new Date(Date.now() - 2 * DAY) }))
  await rows('linkPhotos').insertOne(photo('old', 'ended'))
  await rows('linkPhotos').insertOne(photo('new', 'recent'))
  assert.equal(jobs['photoLinks.sweep'].every, DAY)
  await jobs['photoLinks.sweep'].run()
  assert.deepEqual(deleted, ['old.jpg'], 'the file goes with its row')
  assert.deepEqual([(await rows('linkPhotos').find({}).toArray()).map((row) => row._id), (await rows('photoLinks').find({}).toArray()).map((row) => row._id)], [['new'], ['recent']])
})

test('the link asks the canvas\'s own rule about the person who made it', async () => {
  await rows('slates').insertOne({ _id: 's1', shareId: 'share1', userId: 'ana' })
  for (const _id of ['ana', 'ben', 'cleo']) await meteor.db.users.insertOne({ _id, isAnonymous: false })
  const { token } = await photoLinks.start({ slateId: 's1', userId: 'ben' })
  assert.equal((await photoLinks.visit(token)).slateId, 's1')
  rights.delete('ben s1')
  await assert.rejects(photoLinks.visit(token), { code: 'link_closed' })
  assert.equal((await rows('photoLinks').findOne({ _id: token })).stoppedBy, 'access')
})

test('a link ends for good when the account that made it is blocked: an editor\'s, and the owner\'s own', async () => {
  rights.add('cleo s1')
  for (const [userId, blocked, back] of [['cleo', { isDisabled: true }, { isDisabled: '' }], ['cleo', { 'services.sso.revokedAt': new Date() }, { 'services.sso': '' }], ['ana', { isDisabled: true }, { isDisabled: '' }]]) {
    const { token } = await photoLinks.start({ slateId: 's1', userId })
    assert.equal((await photoLinks.visit(token)).slateId, 's1')
    await meteor.db.users.updateOne({ _id: userId }, { $set: blocked })
    await assert.rejects(photoLinks.visit(token), { code: 'link_closed' })
    assert.equal((await rows('photoLinks').findOne({ _id: token })).stoppedBy, 'access')
    await meteor.db.users.updateOne({ _id: userId }, { $unset: back })
    await assert.rejects(photoLinks.visit(token), { code: 'link_closed' }, 'and stays ended')
  }
})

test('the clearing runs soon after a start: a server updated every day never reaches a first run a day later', () => {
  const first = jobs['photoLinks.sweep'].firstAfterMs
  assert.ok(first > 0 && first <= 60 * 60 * 1000, `first after ${first} ms`)
})
