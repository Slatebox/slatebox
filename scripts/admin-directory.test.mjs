// Read-only directory, through the real users.search handler and Mongo's actual aggregation operators.
// The data is synthetic and no account emails or sign-in actions are triggered.
import assert from 'node:assert/strict'
import { after, beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { openDatabase, mongoUnavailable } from './rooms-mongo.mjs'
import { peoplePipeline, foldPeople } from '../web/app/server/admin/account-stats.mjs'
import { readSearch } from '../web/app/server/admin/account-directory.mjs'

await import('../web/app/server/methods/users.js')
const { Meteor, db } = meteor
const skip = mongoUnavailable()
const store = skip ? null : await openDatabase('slatebox_admin_directory_')
const users = store?.db.collection('users')
const previous = Meteor.users.raw
after(async () => {
  Meteor.users.raw = previous
  await store?.close()
})
beforeEach(async () => {
  meteor.resetDb()
  if (store) {
    Meteor.users.raw = users
    await users.deleteMany({})
  }
  await db.permissions.insertOne({ _id: 'permission', userId: 'admin', claimId: 'uberMensch' })
  await db.organizations.insertOne({ _id: 'pending', hidden: true })
})
const day = '2026-01-01'
const now = Date.parse(day + 'T23:59:59.999Z')
const address = (value, verified = false) => ({ address: value, verified })
const member = (_id, more = {}) => ({ _id, createdAt: new Date(now), emails: [address(_id + '@company.io')], ...more })
const search = (extra = {}, userId = 'admin') => meteor.call('users.search', { userId }, {
  directory: true, search: '', day, ...extra,
})
const ids = result => result.rows.map(row => row._id)

test('the directory checks the administrator before parsing or returning any counts', async () => {
  for (const id of ['member', 'team-admin', null]) {
    assert.equal(await search({ search: '' }, id), null)
    assert.equal(await search({ search: { bad: true } }, id), null)
  }
  for (const value of [{ day: '2026-02-29' }, { day: '2026-01-1' }, { kind: 'guest' }, { search: 'x'.repeat(255) },
    { search: 'one two three four five six seven eight nine' }, { search: 'a\0b' }, { page: -1 }, { page: 1_000_001 }]) {
    assert.equal(readSearch({ search: '', ...value }), null)
    await assert.rejects(search(value), { error: 'invalid-search' })
  }
  for (const value of [{ limit: 9999 }, { page: 2.5 }, { day: {} }, { fields: { services: true } }, { search: { $ne: '' } }]) {
    await assert.rejects(search(value))
  }
})

test('an open admin tab still gets an array and the original literal search alongside the paged directory', { skip }, async () => {
  const oldSearch = search => meteor.call('users.search', { userId: 'admin' }, { search })
  await users.insertMany([
    member('twoWords', { profile: { firstName: 'Robin Lake' } }),
    member('twoFields', { profile: { firstName: 'Robin', lastName: 'Lake' } }),
    member('notYet', { profile: { firstName: 'Robin Lake' }, orgId: 'pending' }),
    ...Array.from({ length: 112 }, (_, i) => member('cap' + i)),
  ])
  const rows = await oldSearch('Robin Lake')
  assert.deepEqual(rows.map(row => row._id), ['twoWords'])
  assert.deepEqual(rows[0].emails, [address('twoWords@company.io')])
  assert.equal((await oldSearch('cap')).length, 100)
  assert.equal((await oldSearch('one two three four five six seven eight nine')).length, 0)
  await assert.rejects(oldSearch(23))
  assert.deepEqual(ids(await search({ search: 'Robin Lake' })), ['twoFields', 'twoWords'])
})

test('31 new accounts reconcile to 2 verified, 8 unverified and 21 test addresses. Hidden imports and guests stay out', { skip }, async () => {
  const people = [
    ...Array.from({ length: 21 }, (_, i) => member('test' + i, { emails: [address(i + (i < 10 ? '@qa.test' : '@MAILINATOR.com'), i % 3 === 0)] })),
    member('roster', { createdByRoster: true, username: 'roster-id', emails: [] }),
    member('invited', { teamEnrollmentSentAt: new Date(now), neverUsed: true }),
    ...Array.from({ length: 6 }, (_, i) => member('pending' + i)),
    member('early', { createdAt: new Date(day + 'T00:00:00.000Z'), emails: [address('early@company.io', true)] }),
    member('late', { emails: [address('late@company.io', true)] }),
    member('guest', { isAnonymous: true }), member('hidden', { orgId: 'pending' }),
    member('yesterday', { createdAt: new Date('2025-12-31T23:59:59.999Z') }),
    member('tomorrow', { createdAt: new Date(now + 1) }),
  ]
  await users.insertMany(people)
  const stats = foldPeople(await users.aggregate(peoplePipeline(now, { orgId: { $nin: ['pending'] } })).toArray(), now)
  assert.deepEqual(stats.daily.at(-1), { day, signups: 10, verified: 2, throwaway: 21 })
  assert.deepEqual([stats.members, stats.guests, stats.verified7, stats.verified30, stats.throwaway7, stats.signups7], [33, 1, 2, 2, 21, 11])
  const all = await search()
  assert.deepEqual(all.counts, { all: 31, verified: 2, unverified: 8, test: 21 })
  assert.deepEqual(ids(await search({ kind: 'verified' })), ['late', 'early'])
  const pending = await search({ kind: 'unverified' })
  assert.equal(pending.rows.length, 8)
  assert.equal(pending.rows.find(r => r._id === 'roster').roster, true)
  assert.equal(pending.rows.find(r => r._id === 'invited').invited, true)
  const next = await search({ page: 1 })
  assert.deepEqual([all.rows.length, next.rows.length], [20, 11])
  assert.equal(new Set([...ids(all), ...ids(next)]).size, 31)
  assert.deepEqual(ids(next).slice(-1), ['early'])
  assert.deepEqual(ids(await search({ kind: 'test', page: 1 })), ['test9'])
  assert.deepEqual(ids(await search({ search: 'hidden', day: '' })), [])
  assert.deepEqual(ids(await search({ search: 'guest', day: '' })), [])
  assert.equal((await search({ day: '' })).counts.all, 33)
})

test('search handles a full name, literal punctuation, account ID and username. Private fields never reach the response', { skip }, async () => {
  await users.insertMany([
    member('k8-entry', { username: 'violet', profile: { firstName: 'Zoë', lastName: 'River', other: 'private' },
      emails: [{ ...address('z+tag@company.io', true), other: 'private' }], services: { other: 'private' }, extra: 'private' }),
    member('two', { profile: { firstName: 'Zoë' }, emails: [address('zztag@company.io', true)] }),
    member('three', { emails: [address('a[3]@example.com')] }),
  ])
  for (const query of ['  zoë   RIVER  ', 'river Zoë', 'Z+TAG@', 'k8-entry', 'VIOLET']) {
    const hit = await search({ search: query })
    assert.deepEqual(ids(hit), ['k8-entry'])
    assert.deepEqual(hit.rows[0].profile, { firstName: 'Zoë', lastName: 'River' })
    assert.deepEqual(hit.rows[0].emails, [address('z+tag@company.io', true)])
    assert.equal(hit.counts.verified, 1)
    assert.doesNotMatch(JSON.stringify(hit), /private|services/)
  }
  assert.deepEqual(ids(await search({ search: '[3]' })), ['three'])
  assert.deepEqual(ids(await search({ search: '.*' })), [])
  assert.deepEqual(ids(await search({ day: '2025-12-30' })), [])
})

test('a second address, an email confirmation or an odd old record does not bias the count', { skip }, async () => {
  await users.insertMany([
    member('single', { emails: [address('n@MAILINATOR.com ', true)] }),
    member('mixed', { emails: [address('x@example.net', true), address('unverified@company.io')] }),
    member('relay', { emails: [address('r@privaterelay.appleid.com', true), address('x@abc.invalid')] }),
    member('absent', { emails: null }), member('odd', { emails: { address: 1 } }),
    member('malformed', { emails: [null, { address: 0, verified: true }, address('  ',true)] }),
  ])
  assert.deepEqual((await search()).counts, { all: 6, verified: 1, unverified: 4, test: 1 })
  assert.deepEqual(ids(await search({ kind: 'verified' })), ['relay'])
  assert.deepEqual(ids(await search({ kind: 'test' })), ['single'])
  const stats = foldPeople(await users.aggregate(peoplePipeline(now)).toArray(), now)
  assert.deepEqual(stats.daily.at(-1), { day, signups: 5, verified: 1, throwaway: 1 })
  const mixed = async () => (await search({ search: 'mixed' })).rows[0]
  assert.deepEqual((await mixed()).emails, [address('unverified@company.io'), address('x@example.net', true)])
  assert.deepEqual((await search({ search: 'malformed' })).rows[0].emails, [])
  await users.updateOne({ _id: 'mixed' }, { $set: { 'emails.1.verified': true } })
  assert.deepEqual(ids(await search({ kind: 'verified' })), ['mixed', 'relay'])
  assert.deepEqual((await mixed()).emails, [address('unverified@company.io', true), address('x@example.net', true)])
  assert.equal((await users.findOne({ _id: 'mixed' })).emails[0].address, 'x@example.net', 'presentation order never changes account data')
})
