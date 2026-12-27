// A person deletes their own account (users.delete, web/app/server/methods/users.js), run as Meteor runs it: theirs goes
// and nobody else's, never while they are in a team or signed out, and nothing at all when their balance cannot be
// refunded or Pro cannot be ended. Replaces web/app/scripts/test-individual-account-removal.mjs, which cut the method's
// text out of the file and no suite ran (2026-12-21).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

let refunds = []
let refundFails = false
const wallet = await import('../web/app/server/methods/wallet.js').catch((error) => { throw new Error(`wallet: ${error.message}`) })
meteor.mock('server/methods/wallet', { ...wallet, refundBalance: async (id) => { if (refundFails) throw new Error('card gone'); refunds.push(id) } })
await import('../web/app/server/methods/users.js')
// learn/meteor.js says how in the app (learn-certificate-erase.test.mjs); nobody here has a certificate
;(await import('../web/app/server/learn/student-certificates.mjs')).setCertificateEraser(async () => {})
const { db } = meteor

const PEOPLE = ['owner', 'other', 'member']
// what holds a person's own rows, by the field that says whose
const OWN = ['slates', 'messages', 'slateApiTokens', 'slateOperationRuns', 'slateSnapshots', 'slatePresentations', 'slatePresentationConversations']
const rowsOf = async (name) => (await db[name].find({}).toArray()).map((row) => row.userId).sort()
const people = async () => (await db.users.find({}).toArray()).map((row) => row._id).sort()

beforeEach(async () => {
  meteor.resetDb()
  refunds = []
  refundFails = false
  await db.users.insertMany(PEOPLE.map((_id) => ({ _id, emails: [{ address: `${_id}@example.com`, verified: true }], profile: { firstName: _id }, ...(_id === 'member' && { orgId: 'team' }) })))
  for (const name of OWN) await db[name].insertMany(PEOPLE.map((userId) => ({ _id: `${name}-${userId}`, shareId: `${userId}share`, userId, nodes: [], options: { id: `${name}-${userId}`, name: 'One' } })))
})
const untouched = async () => {
  assert.deepEqual(await people(), [...PEOPLE].sort())
  for (const name of OWN) assert.deepEqual(await rowsOf(name), [...PEOPLE].sort(), name)
}
const remove = (userId) => meteor.call('users.delete', { userId, connection: { id: 'initiator', clientAddress: '127.0.0.1', httpHeaders: {} } })

test('the account and everything of its own goes; other people\'s stays', async () => {
  assert.equal(await remove('owner'), true)
  assert.deepEqual(refunds, ['user:owner'])
  assert.deepEqual(await people(), ['member', 'other'])
  for (const name of OWN) assert.deepEqual(await rowsOf(name), ['member', 'other'], name)
})

test('signed out, or in a team: refused, and nothing is removed', async () => {
  for (const who of [null, 'member']) assert.equal(await remove(who), false)
  assert.deepEqual(refunds, [])
  await untouched()
})

test('a balance that cannot be refunded removes nothing, and says so', async () => {
  refundFails = true
  await assert.rejects(remove('owner'), (error) => error.error === 'refund-failed' && /could not refund your balance\. Nothing was removed/.test(error.reason))
  await untouched()
})

test('the page that asked hears the answer: only its own watch on the login token ends, before the account goes', async () => {
  const steps = []
  const { Accounts } = meteor
  const { _getLoginToken, _setLoginToken } = Accounts // eslint-disable-line no-underscore-dangle
  const real = db.users.deleteMany
  Object.assign(Accounts, { _getLoginToken: (id) => (id === 'initiator' ? 'session' : undefined), _setLoginToken: (...given) => { steps.push(['token', given[0], given[1].id, given[2]]) } })
  db.users.deleteMany = (...given) => { steps.push(['account']); return real.apply(db.users, given) }
  try { assert.equal(await remove('owner'), true) } finally { Object.assign(Accounts, { _getLoginToken, _setLoginToken }); db.users.deleteMany = real }
  assert.deepEqual(steps.slice(0, 2), [['token', 'owner', 'initiator', null], ['account']])
})

test('the profile page deletes the person\'s account, the team page the team', () => {
  const page = (name) => readFileSync(new URL(`../web/app/imports/ui/pages/${name}.jsx`, import.meta.url), 'utf8')
  assert.match(page('Profile'), /callAsync\(CONSTANTS\.methods\.users\.delete\)/)
  assert.doesNotMatch(page('Profile'), /(?:callAsync|applyAsync)\(CONSTANTS\.methods\.organizations\.delete\b/)
  // (what the team page calls is run in team-delete-answer.test.mjs)
})

test('class slates the account only holds for someone who left a school roster are not deleted with it', async () => {
  // owner has a class while its teacher is off the roster: the teacher's slates in it are owned by owner, held
  const held = { classId: 'class1', projectId: 'drive1', connectionId: 'conn1', at: new Date(), options: { isPublic: false, isUnlisted: false, isPrivate: true } }
  await db.slates.insertOne({ _id: 'held1', shareId: 'held1share', userId: 'owner', heldOwnerId: 'teacher-who-left', held, projectId: 'drive1', nodes: [], options: { id: 'held1', name: 'Group work' } })
  await db.slateTrash.insertOne({ _id: 'held2', shareId: 'held2', userId: 'owner', heldOwnerId: 'teacher-who-left', held, projectId: 'drive1', slate: { _id: 'held2', userId: 'owner' } })
  assert.equal(await remove('owner'), true)
  assert.deepEqual(await people(), ['member', 'other'])
  const kept = await db.slates.findOne({ _id: 'held1' })
  assert.deepEqual([kept?.userId, kept?.heldOwnerId], ['rosterholder-conn1', 'teacher-who-left'], 'kept, with the roster\'s holder until the next sync')
  const trashed = await db.slateTrash.findOne({ _id: 'held2' })
  assert.deepEqual([trashed?.userId, trashed?.slate.userId], ['rosterholder-conn1', 'rosterholder-conn1'])
  // and everything of the account's own still goes
  await db.slates.deleteOne({ _id: 'held1' })
  for (const name of OWN) assert.deepEqual(await rowsOf(name), ['member', 'other'], name)
})
