// A person's name at their launches (web/app/server/lti/launch-names.mjs), over a real MongoDB: another person's name waits
// for an answer, and each answer does what it says.
// Run: node --import ./scripts/one-engine.mjs --test scripts/lti-names-mongo.test.mjs
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test, { after, before } from 'node:test'
import { ALL_INDEXES } from '../web/app/server/indexes/all.mjs'
import { createLaunchNames, createLeave } from '../web/app/server/lti/launch-names.mjs'
import { openReplicaSet, replicaSetUnavailable } from './mongo-replset.mjs'

const PORT = 'SLATEBOX_TEST_WORKSHOP_MONGO_PORT'
const skip = replicaSetUnavailable(PORT)
let mongo
before(async () => { if (!skip) mongo = await openReplicaSet(PORT) })
after(async () => { await mongo?.close() })

const P1 = { _id: 'p1', name: 'Canvas' }, P2 = { _id: 'p2', name: 'Moodle' }
const says = (givenName, familyName, over = {}) => ({ role: 'teacher', user: { sub: '7', givenName, familyName }, ...over })

async function world(t) {
  const db = mongo.client.db(`names_${randomUUID().slice(0, 8)}`)
  t.after(() => db.dropDatabase())
  const users = db.collection('users'), left = []
  for (const [, key, options] of ALL_INDEXES.filter(([name, key]) => name === 'users' && key['services.lti.asks.ask'])) await users.createIndex(key, options)
  await users.insertMany([
    { _id: 'ada', profile: { firstName: 'Mine' }, services: { lti: { ids: ['p1|7', 'p2|9'] }, resume: { loginTokens: [{ hashedToken: 'a' }] } } },
    { _id: 'eve', profile: { firstName: 'Eve' }, services: { lti: { ids: ['p1|8'] } } },
  ])
  let clock = 1000
  const names = createLaunchNames({ users, leave: async (...what) => left.push(what), now: () => (clock += 1000) })
  const get = (_id = 'ada') => users.findOne({ _id })
  /** A launch as the server does it: asked, and kept when it opens. → the question, or null */
  const launch = async (said, platform = P1, _id = 'ada') => {
    const ask = await names.asks(await get(_id), said, platform)
    if (!ask) await names.keep(said, platform, _id)
    return ask
  }
  return { users, names, left, get, launch, lti: async () => (await get()).services.lti, all: () => names.list(['p1', 'p2']) }
}

test('which names open the account: written another way, one of the two, or none, but not another person\'s', { skip }, async (t) => {
  const w = await world(t)
  assert.equal(await w.launch(says('Ada', 'Okafor')), null, 'the first name that is kept')
  for (const [first, last] of [['ADA', 'Okáfor'], ['Ada', 'Bright'], ['Ada Bright', ''], ['Bright', 'Ada'], ['', '']]) assert.equal(await w.launch(says(first, last)), null, `${first} ${last}`)
  assert.equal(await w.launch({ role: 'teacher', user: { sub: '7', name: 'Ada Bright' } }), null, 'one field for the name')
  assert.deepEqual((await w.lti()).names.map(({ first, last }) => [first, last]), [['Ada', 'Bright']])
  assert.equal((await w.lti()).asks, undefined, 'nothing is written where nothing is asked')
  assert.match(await w.launch(says('Nia', 'Cole')), /^[0-9a-f]{32}$/)
  // the other platform's id of the account has a name of its own
  assert.equal(await w.launch({ role: 'teacher', user: { sub: '9', givenName: 'Nia', familyName: 'Cole' } }, P2), null)
  assert.equal((await w.all()).length, 1)
  // a student: by the first name, as in a roster
  const student = (first, last) => says(first, last, { role: 'student', user: { sub: '8', givenName: first, familyName: last } })
  assert.equal(await w.launch(student('Eve', 'Moss'), P1, 'eve'), null)
  assert.equal(await w.launch(student('Eve', 'Hill'), P1, 'eve'), null)
  assert.match(await w.launch(student('Tom', 'Hill'), P1, 'eve'), /^[0-9a-f]{32}$/)
})

test('what waits: one question for each id, for the name that came last, and the name from before answers it', { skip }, async (t) => {
  const w = await world(t)
  await w.launch(says('Ada', 'Okafor'))
  const first = await w.launch(says('Nia', 'Cole'))
  assert.equal(await w.launch(says('Nia', 'Cole')), first, 'the same question')
  assert.deepEqual(await w.all(), [{ ask: first, platformId: 'p1', now: 'Nia Cole', was: 'Ada Okafor' }])
  assert.deepEqual(await w.names.list(['p2']), [], 'of the LMSs asked for')
  assert.equal(await w.launch(says('', '')), first, 'a launch without a name waits with it')
  assert.deepEqual((await w.lti()).names.map((one) => one.first), ['Ada'], 'the kept name stays while it waits')
  const second = await w.launch(says('$profile', '$$ROOT'))
  assert.notEqual(second, first)
  assert.deepEqual(await w.all(), [{ ask: second, platformId: 'p1', now: '$profile $$ROOT', was: 'Ada Okafor' }])
  for (const ask of [first, '', null, undefined, { $ne: null }]) for (const same of [true, false]) assert.equal(await w.names.answer(ask, same), null)
  assert.deepEqual((await w.lti()).ids, ['p1|7', 'p2|9'])
  assert.equal(await w.launch(says('Ada', 'Okafor')), null)
  assert.deepEqual(await w.all(), [])
})

test('the same person: the account opens under the new name, and everything else stays', { skip }, async (t) => {
  const w = await world(t)
  await w.launch(says('Ada', 'Okafor'))
  const before = await w.get()
  const ask = await w.launch(says('Nia', 'Cole'))
  assert.deepEqual(await w.names.answer(ask, true), { userId: 'ada', platformId: 'p1' })
  assert.equal(await w.names.answer(ask, false), null, 'answered once')
  const now = await w.get()
  assert.deepEqual([now.services.lti.ids, now.services.lti.names.map((one) => one.first), now.services.lti.asks], [['p1|7', 'p2|9'], ['Nia'], []])
  assert.deepEqual([now.profile, now.services.resume, w.left], [before.profile, before.services.resume, []])
  assert.equal(await w.launch(says('Nia', 'Cole')), null)
  assert.notEqual(await w.launch(says('Ada', 'Okafor')), null)
})

test('a new person: the account no longer has the id, and keeps all else; two answers at once are one', { skip }, async (t) => {
  const w = await world(t)
  await w.launch(says('Ada', 'Okafor'))
  await w.launch({ role: 'teacher', user: { sub: '9', givenName: 'Ada', familyName: 'Okafor' } }, P2)
  const before = await w.get()
  const ask = await w.launch(says('Nia', 'Cole'))
  const done = await Promise.all([w.names.answer(ask, false), w.names.answer(ask, false)])
  assert.deepEqual(done.filter(Boolean), [{ userId: 'ada', platformId: 'p1' }])
  assert.deepEqual(w.left, [['ada', 'p1', '7']])
  const now = await w.get()
  assert.deepEqual([now.services.lti.ids, now.services.lti.names.map((one) => one.id), now.services.lti.asks], [['p2|9'], ['p2|9'], []])
  assert.deepEqual([now.profile, now.services.resume], [before.profile, before.services.resume])
  assert.deepEqual((await w.get('eve')).services.lti.ids, ['p1|8'])
  assert.deepEqual(await w.all(), [])
})

test('a new person: the account from before keeps no class and no grade link of that LMS, and every other one stays', { skip }, async (t) => {
  const w = await world(t)
  const db = mongo.client.db(`leave_${randomUUID().slice(0, 8)}`)
  t.after(() => db.dropDatabase())
  const grades = db.collection('ltiGradeLinks'), classes = db.collection('ltiClasses')
  await classes.insertMany([
    { _id: 'hers', platformId: 'p1', title: 'Biology', teacherIds: ['ada'], members: [{ name: 'Sam' }] },
    { _id: 'shared', platformId: 'p1', teacherIds: ['eve', 'ada'] },
    { _id: 'eves', platformId: 'p1', teacherIds: ['eve'] },
    { _id: 'moodle', platformId: 'p2', teacherIds: ['ada'] },
  ])
  await grades.insertMany([
    { _id: 'gone1', platformId: 'p1', userId: 'ada', sub: '7', resourceLinkId: 'r1' },
    { _id: 'gone2', platformId: 'p1', userId: 'ada', sub: '7', resourceLinkId: 'r2' },
    { _id: 'eve', platformId: 'p1', userId: 'eve', sub: '8', resourceLinkId: 'r1' },
    { _id: 'moodle', platformId: 'p2', userId: 'ada', sub: '9', resourceLinkId: 'r1' },
  ])
  const names = createLaunchNames({ users: w.users, leave: createLeave({ grades, classes }) })
  const state = async () => [
    Object.fromEntries((await classes.find().sort({ _id: 1 }).toArray()).map((one) => [one._id, one.teacherIds])),
    (await grades.find().sort({ _id: 1 }).toArray()).map((one) => one._id),
  ]
  const before = await state()
  await w.launch(says('Ada', 'Okafor'))
  // the same person: nothing goes
  await names.answer(await w.launch(says('Nia', 'Cole')), true)
  assert.deepEqual(await state(), before)
  await names.answer(await w.launch(says('Tom', 'Hill')), false)
  assert.deepEqual(await state(), [{ hers: [], shared: ['eve'], eves: ['eve'], moodle: ['ada'] }, ['eve', 'moodle']])
  assert.deepEqual((await classes.findOne({ _id: 'hers' })).members, [{ name: 'Sam' }], 'the class itself stays for whoever teaches it next')
})

test('the server: every launch is asked before it opens an account, and the question is found by an index', () => {
  const meteor = readFileSync(new URL('../web/app/server/lti/meteor.js', import.meta.url), 'utf8')
  assert.match(meteor, /\{ fields: \{ 'services\.lti': 1 \} \}\)\n  if \(found\) \{\n    const ask = await launchNames\.asks\(found, launch, platform\)\n    if \(ask\) return \{ ask \}\n    \/\/ .*\n    if \(platform\.orgId && !\(await joinAfterAll\(.*\)\)\) throw .*\n    return found\._id\n  \}/)
  assert.match(meteor, /accounts: \{ forLaunch, rejoin, startAnew, launched, asks: launchNames\.list, answer: launchNames\.answer \}/)
  assert.match(meteor, /leave: createLeave\(\{ grades: LtiGradeLinks\.rawCollection\(\), classes: LtiClasses\.rawCollection\(\) \}\)/)
  assert.ok(ALL_INDEXES.some(([collection, key]) => collection === 'users' && key?.['services.lti.asks.ask']))
})
