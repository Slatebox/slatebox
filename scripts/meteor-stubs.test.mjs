// The Meteor stand-ins themselves (scripts/meteor-stubs.mjs): the parts the meteor-*.test.mjs behaviour tests
// lean on behave as Meteor's do, so a green test there means the server code did the right thing.
import assert from 'node:assert/strict'
import test from 'node:test'
import { meteor } from './meteor-stubs.mjs'

const { Meteor, Mongo, check, Match } = meteor

test('check and Match follow Meteor\'s rules', () => {
  check({ service: 'google', style: undefined }, { service: String, style: Match.Maybe(Match.OneOf('popup', 'redirect')) })
  assert.throws(() => check({ service: 'google', extra: 1 }, { service: String }), /Match error/)
  assert.throws(() => check({ service: 3 }, { service: String }), /Match error/)
  assert.equal(Match.test({ a: 1, b: 2 }, Match.ObjectIncluding({ a: Number })), true)
  assert.equal(Match.test(['a', 'b'], [String]), true)
  assert.equal(Match.test(['a', 1], [String]), false)
  assert.equal(Match.test(2.5, Match.Integer), false)
  assert.equal(Match.test('x', Match.Where((v) => v === 'x')), true)
  // inside an object, Maybe/Optional only let the key be left out: null is tested against the inner pattern, as Meteor's
  // check does (r3 walk B5: the stub let { _id: null } pass where Meteor answered 400 Match failed)
  assert.equal(Match.test({ _id: null }, { _id: Match.Maybe(String) }), false)
  assert.equal(Match.test({}, { _id: Match.Maybe(String) }), true)
  assert.equal(Match.test({ _id: null }, { _id: Match.Optional(Match.OneOf(null, String)) }), true)
  assert.equal(Match.test(null, Match.Maybe(String)), true)
})

test('a collection reads and writes as Meteor\'s does, over one in-memory database', async () => {
  meteor.resetDb()
  const Things = new Mongo.Collection('things')
  const id = await Things.insertAsync({ name: 'a', tags: ['x'], nested: { list: [{ k: 1, v: 'one' }, { k: 2, v: 'two' }] } })
  assert.equal(typeof id, 'string')
  assert.equal((await Things.findOneAsync(id)).name, 'a')
  // inclusion reaches into arrays of documents; exclusion drops a field
  assert.deepEqual(await Things.findOneAsync(id, { fields: { 'nested.list.k': 1 } }), { _id: id, nested: { list: [{ k: 1 }, { k: 2 }] } })
  assert.equal((await Things.findOneAsync(id, { fields: { tags: 0 } })).tags, undefined)
  assert.equal(await Things.updateAsync({ _id: id }, { $set: { name: 'b' } }), 1)
  assert.equal(await Things.updateAsync({ _id: 'none' }, { $set: { name: 'b' } }), 0)
  assert.equal((await Things.upsertAsync({ _id: 'u1' }, { $set: { name: 'up' } })).numberAffected, 1)
  assert.equal(await Things.find({}).countAsync(), 2)
  assert.equal(await Things.find({ 'nested.list': { $elemMatch: { k: 2, v: 'two' } } }).countAsync(), 1)
  // the raw driver collection and MongoInternals' db are the same rows
  assert.equal(await Things.rawCollection().countDocuments({}), 2)
  assert.equal(await meteor.MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection('things').countDocuments({ name: 'up' }), 1)
  assert.equal(await Things.removeAsync({ _id: 'u1' }), 1)
  meteor.resetDb()
  assert.equal(await Things.find({}).countAsync(), 0)
})

test('the in-memory database answers as the real one does', async () => {
  meteor.resetDb()
  const Things = new Mongo.Collection('things')
  const raw = Things.rawCollection()
  const fill = async () => { meteor.resetDb(); for (const id of ['a', 'b']) await Things.insertAsync({ _id: id, owner: id }) }
  await fill()
  assert.equal(await Things.find({ owner: undefined }).countAsync(), 2)
  assert.equal((await raw.find({ owner: undefined }).toArray()).length, 2)
  assert.equal(await raw.countDocuments({ $or: [{ owner: undefined }, { owner: 'a' }] }), 2)
  assert.equal(await Things.find({ owner: { $in: [undefined] } }).countAsync(), 0) // null in a list
  assert.equal(await Things.updateAsync({ owner: undefined }, { $set: { seen: true } }, { multi: true }), 2)
  assert.equal(await Things.removeAsync({ owner: undefined }), 2)
  await fill()
  assert.equal(await Things.findOneAsync({ _id: undefined }), undefined)
  assert.equal(await Things.findOneAsync(undefined), undefined)
  assert.equal(await Things.removeAsync({ _id: undefined }), 0)
  assert.equal(await Things.find(undefined).countAsync(), 0)
  assert.equal(await Things.find().countAsync(), 2)
  assert.equal((await raw.deleteOne({ _id: undefined })).deletedCount, 1)
  assert.throws(() => Things.find([]), /can't be an array/)
  meteor.resetDb()
})

test('a read that fails answers as if there were no row, as Meteor\'s does; the driver\'s and a count say so', async (t) => {
  const log = t.mock.method(console, 'error', () => {})
  const { Mongo } = await import('meteor/mongo')
  const Things = new Mongo.Collection('unread')
  await Things.insertAsync({ _id: 'a' })
  const raw = Things.rawCollection()
  const kept = [raw.find, raw.findOne]
  const fails = async () => { throw new Error('not read') }
  Object.assign(raw, { find: () => ({ toArray: fails }), findOne: fails })
  assert.deepEqual([await Things.findOneAsync('a'), await Things.find().fetchAsync()], [undefined, []])
  assert.equal(log.mock.callCount(), 2)
  await assert.rejects(raw.findOne({ _id: 'a' }), /not read/)
  await assert.rejects(Things.find().countAsync(), /not read/)
  Object.assign(raw, { find: kept[0], findOne: kept[1] })
  assert.equal((await Things.findOneAsync('a'))._id, 'a')
})

test('a method and a publication run as the person who calls them', async () => {
  meteor.resetDb()
  await Meteor.users.insertAsync({ _id: 'ana', orgId: 'team1' })
  Meteor.methods({
    async 'stubs.whoami'(word) { return { thisUser: this.userId, userId: Meteor.userId(), org: (await Meteor.userAsync())?.orgId, word } },
  })
  assert.deepEqual(await meteor.call('stubs.whoami', { userId: 'ana' }, 'hi'), { thisUser: 'ana', userId: 'ana', org: 'team1', word: 'hi' })
  assert.deepEqual(await meteor.call('stubs.whoami', {}, 'hi'), { thisUser: null, userId: null, org: undefined, word: 'hi' })
  // Meteor 3 on the server: Meteor.user() answers a promise
  Meteor.methods({ 'stubs.sync'() { return Meteor.user()?.orgId } })
  assert.equal(await meteor.call('stubs.sync', { userId: 'ana' }), undefined)
  Meteor.publish('stubs.mine', function () {
    if (!this.userId) return this.ready()
    return Meteor.users.find({ _id: this.userId })
  })
  assert.deepEqual((await meteor.subscribe('stubs.mine', { userId: 'ana' })).docs.map((d) => d._id), ['ana'])
  const guest = await meteor.subscribe('stubs.mine', {})
  assert.deepEqual([guest.docs, guest.ready], [[], true])
  await assert.rejects(meteor.call('stubs.none', {}), /no method named stubs.none/)
})

test('Meteor.Error carries its code and reason as Meteor\'s does', () => {
  const error = new Meteor.Error('slate-denied', 'You do not have access to this slate.', { pay: false })
  assert.equal(error.error, 'slate-denied')
  assert.equal(error.reason, 'You do not have access to this slate.')
  assert.equal(error.message, 'You do not have access to this slate. [slate-denied]')
  assert.deepEqual(error.details, { pay: false })
})

test('a mocked app file replaces the real one for the imports that follow', async () => {
  meteor.mock('server/methods/ai/getNounPaths', { default: async () => 'stand-in path' })
  const { default: getNounPaths } = await import('../web/app/server/methods/ai/getNounPaths.js')
  assert.equal(await getNounPaths(['x'], 1), 'stand-in path')
})
