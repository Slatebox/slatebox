// The account of a person's first launch (web/app/server/lti/first-account.mjs), over a real MongoDB: launches of the same
// person at the same moment open one account, whichever server each reached.
// Run: node --import ./scripts/one-engine.mjs --test scripts/first-account-mongo.test.mjs
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test, { after, before } from 'node:test'
import { createPrivateRemoval } from '../web/app/server/account-data/private-rows.mjs'
import { ltiNameUpdate } from '../web/app/server/lti/accounts.mjs'
import { createFirstAccounts, idTaken, ROW_MS } from '../web/app/server/lti/first-account.mjs'
import { createAccountMaker } from '../web/app/server/roster/make-account.mjs'
import { openReplicaSet, replicaSetUnavailable } from './mongo-replset.mjs'

const PORT = 'SLATEBOX_TEST_WORKSHOP_MONGO_PORT'
const skip = replicaSetUnavailable(PORT)
let mongo
before(async () => { if (!skip) mongo = await openReplicaSet(PORT) })
after(async () => { await mongo?.close() })

function world(t) {
  const db = mongo.client.db(`first_${randomUUID().slice(0, 8)}`)
  t.after(() => db.dropDatabase())
  const users = db.collection('users'), rows = db.collection('ltiFirstLaunches')
  const server = () => createFirstAccounts({ rows, find: async (key) => (await users.findOne({ ids: key }))?._id || null, newId: () => randomUUID() })
  const make = (key) => (_id) => users.insertOne({ _id, ids: [key] })
  const servers = [server(), server()]
  const removeRows = createPrivateRemoval({ collection: (name) => db.collection(name), releaseUploadsOfDocs: async () => {}, log: { warn: (...words) => assert.fail(words.join(' ')) } })
  // as every way an account ends: its rows, then the account
  const deleteAccount = async (_id) => { await removeRows(_id); await users.deleteOne({ _id }) }
  return { db, users, rows, make, deleteAccount, launch: (key, at = 0, how = make(key)) => servers[at % 2](key, how) }
}

test('a person\'s first launches at the same moment open one account', { skip }, async (t) => {
  const w = world(t)
  for (const times of [2, 2, 2, 5, 5, 20]) for (let i = 0; i < 20; i += 1) {
    const key = `${times}-${i}-${randomUUID()}`
    const out = await Promise.all(Array.from({ length: times }, (_, n) => w.launch(key, n)))
    const made = await w.users.find({ ids: key }).toArray()
    assert.equal(made.length, 1, `${times} launches, one account`)
    assert.deepEqual([...new Set(out.map((one) => one.userId))], [made[0]._id], 'all of them open it')
    assert.equal(out.filter((one) => one.made).length, 1, 'one of them made it')
  }
  assert.equal(await w.rows.countDocuments({}), 0, 'no row stays')
})

test('launches that come one after another while the account is being made open it too', { skip }, async (t) => {
  const w = world(t)
  for (let i = 0; i < 20; i += 1) {
    const key = `late-${i}`
    const out = await Promise.all(Array.from({ length: 8 }, async (_, n) => { await new Promise((ok) => setTimeout(ok, n)); return w.launch(key, n) }))
    assert.equal(new Set(out.map((one) => one.userId)).size, 1)
    assert.equal(await w.users.countDocuments({ ids: key }), 1)
  }
  assert.equal(await w.rows.countDocuments({}), 0)
})

test('two people have an account each, and a person who has one keeps it', { skip }, async (t) => {
  const w = world(t)
  const [a, b] = await Promise.all([w.launch('ana'), w.launch('ben', 1)])
  assert.notEqual(a.userId, b.userId)
  assert.deepEqual(await w.launch('ana', 1, () => assert.fail('nothing is made')), { userId: a.userId, made: false })
  assert.equal(await w.users.countDocuments({}), 2)
})

test('a launch that stopped half way: the next one goes on from there', { skip }, async (t) => {
  const w = world(t)
  await assert.rejects(w.launch('ana', 0, async () => { throw new Error('the server went away') }), /went away/)
  const row = await w.rows.findOne({ _id: 'ana' })
  const ends = row.expiresAt.getTime() - Date.now()
  assert.ok(ends > 0 && ends <= ROW_MS, 'the row ends by itself')
  // made, and the server went away before its row was
  await assert.rejects(w.launch('ben', 0, async (_id) => { await w.make('ben')(_id); throw new Error('the server went away') }), /went away/)
  const ben = await w.users.findOne({ ids: 'ben' })
  assert.deepEqual(await w.launch('ana', 1), { userId: row.userId, made: true })
  assert.deepEqual(await w.launch('ben', 1), { userId: ben._id, made: false })
  assert.equal(await w.rows.countDocuments({}), 0)
  assert.equal(await w.users.countDocuments({}), 2)
})

test('a refusal of another kind is said, and is not taken for an account', { skip }, async (t) => {
  const w = world(t)
  await assert.rejects(w.launch('ana', 0, async () => { throw Object.assign(new Error('E11000 another field'), { code: 11000 }) }), /another field/)
  // the person's key opens an account, and what the database refused is another field: still said
  await assert.rejects(w.launch('ben', 0, async (_id) => { await w.make('ben')(_id); throw Object.assign(new Error('E11000 another field'), { code: 11000, keyPattern: { 'emails.address': 1 } }) }), /another field/)
  assert.equal(await w.users.countDocuments({ ids: 'ana' }), 0)
})

test('an account that was deleted: its person\'s next launch makes another, with an id of its own', { skip }, async (t) => {
  const w = world(t)
  const first = await w.launch('ana')
  await w.deleteAccount(first.userId)
  const second = await w.launch('ana', 1)
  assert.equal(second.made, true)
  assert.notEqual(second.userId, first.userId)
  // the server went away right after the account was made, so its row was still there when the account was deleted
  await assert.rejects(w.launch('ben', 0, async (_id) => { await w.make('ben')(_id); throw new Error('the server went away') }), /went away/)
  const ben = await w.users.findOne({ ids: 'ben' })
  assert.equal((await w.rows.findOne({ _id: 'ben' })).userId, ben._id)
  await w.deleteAccount(ben._id)
  const again = await w.launch('ben', 1)
  assert.equal(again.made, true)
  assert.notEqual(again.userId, ben._id)
  assert.equal(await w.users.countDocuments({ _id: ben._id }), 0)
  assert.equal(await w.rows.countDocuments({}), 0)
})

test('a roster account is made under its id; one made at the same moment is taken only when that id or its address is what was refused', { skip }, async (t) => {
  const { db, users } = world(t)
  await users.createIndex({ 'emails.address': 1 }, { unique: true, sparse: true })
  const refusal = (error, reason) => Object.assign(new Error(reason), { error, reason })
  let names = 0, how = null
  // as Accounts: an address is looked up first, then the account is written
  const create = async ({ profile, email, username }, { accountId }) => {
    if (how) await how(accountId)
    if (email && await users.findOne({ 'emails.address': email })) throw refusal(403, 'Something went wrong. Please check your credentials.')
    await users.insertOne({ _id: accountId, profile, ...(username && { username }), ...(email && { emails: [{ address: email, verified: false }] }) })
  }
  const makeAccount = createAccountMaker({ create, users: db.collection('users'), username: () => `class-${names += 1}` })
  const student = { first: 'Ana', last: 'Lee', email: null, classroom: { student: true } }
  assert.deepEqual(await Promise.all(Array.from({ length: 6 }, () => makeAccount({ id: 's1', ...student }))), Array(6).fill('s1'))
  assert.deepEqual(await users.findOne({ _id: 's1' }, { projection: { username: 0 } }), { _id: 's1', profile: { firstName: 'Ana', lastName: 'Lee' }, createdByRoster: true, classroom: { student: true } })
  const teacher = { first: 'Tia', last: 'Ode', email: 'tia@school.test', classroom: null }
  assert.deepEqual(await Promise.all(Array.from({ length: 6 }, () => makeAccount({ id: 't1', ...teacher }))), Array(6).fill('t1'))
  assert.equal(await users.countDocuments({}), 2)
  // the address is another account's
  await assert.rejects(makeAccount({ id: 't2', ...teacher }), { error: 403 })
  // any other refusal is said, though an account is there under the id
  for (const error of [refusal(403, 'User validation failed'), new Error('no connection'), Object.assign(new Error('E11000 index: username_1'), { code: 11000 })]) {
    how = async () => { throw error }
    await assert.rejects(makeAccount({ id: 't1', ...teacher }), error)
    await assert.rejects(makeAccount({ id: 's1', ...student }), error)
  }
  how = null
  await assert.rejects(makeAccount(student), /under an _id/)
  assert.equal(await users.countDocuments({}), 2)
})

test('what the database says of a taken _id, and of another field', { skip }, async (t) => {
  const { users } = world(t)
  await users.createIndex({ name: 1 }, { unique: true, sparse: true })
  await users.insertOne({ _id: 'a', name: 'Ana' })
  const refused = async (doc) => { try { await users.insertOne(doc) } catch (error) { return error } return null }
  const [id, name] = [await refused({ _id: 'a' }), await refused({ _id: 'b', name: 'Ana' })]
  assert.deepEqual([idTaken(id), idTaken(name), idTaken(new Error('no connection')), idTaken(null)], [true, false, false, false])
  // without the driver's keyPattern, by its words
  assert.deepEqual([idTaken({ code: 11000, message: id.message }), idTaken({ code: 11000, message: name.message })], [true, false])
})

test('the name of the last launch is kept beside each id of the account, as it was written', { skip }, async (t) => {
  const { users } = world(t)
  await users.insertOne({ _id: 'ada', profile: { firstName: 'Mine' }, services: { lti: { ids: ['p1|7', 'p2|9'] }, resume: { loginTokens: [] } } })
  const launch = (platform, sub, user, at) => { const update = ltiNameUpdate({ _id: platform }, { user: { sub, ...user } }, at); return update && users.updateOne({ _id: 'ada' }, update) }
  await launch('p1', '7', { givenName: 'Ada', familyName: 'Okafor' }, 1000)
  await launch('p2', '9', { name: 'Ada B. Okafor' }, 2000)
  await launch('p1', '7', { givenName: '$profile', familyName: '$$ROOT' }, 3000)
  assert.equal(await launch('p1', '7', {}, 4000), null, 'no name sent: the one before stays')
  const ada = await users.findOne({ _id: 'ada' })
  assert.deepEqual(ada.services.lti.names, [{ id: 'p2|9', first: 'Ada', last: 'B. Okafor', at: new Date(2000) }, { id: 'p1|7', first: '$profile', last: '$$ROOT', at: new Date(3000) }])
  assert.deepEqual([ada.profile.firstName, ada.services.lti.ids, ada.services.resume.loginTokens], ['Mine', ['p1|7', 'p2|9'], []])
})
