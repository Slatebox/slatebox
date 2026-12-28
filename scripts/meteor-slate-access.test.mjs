// slateAccess.* methods (web/app/server/methods/slateAccess.js), run as Meteor runs them: who may read a
// slate's grants and change its sharing (2026-12-11 audit C4/T3: they were pinned only as source text).
// Each guard here has a mutation in meteor-mutations.test.mjs that must turn a test below red.
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

await import('../web/app/server/methods/slateAccess.js')
const { db } = meteor

const users = [
  { _id: 'owner', orgId: 'team1', emails: [{ address: 'owner@example.com', verified: true }], profile: { firstName: 'Olive' } },
  { _id: 'mate', orgId: 'team1', emails: [{ address: 'mate@example.com', verified: true }] },
  { _id: 'mate2', orgId: 'team1', emails: [{ address: 'mate2@example.com', verified: true }] },
  { _id: 'stranger', orgId: 'team2', emails: [{ address: 'stranger@example.com', verified: true }] },
  { _id: 'teacher', emails: [{ address: 'teacher@school.example', verified: true }] },
  { _id: 'manager', emails: [{ address: 'manager@example.com', verified: true }] },
  { _id: 'editor', emails: [{ address: 'editor@example.com', verified: true }] },
]

beforeEach(async () => {
  meteor.resetDb()
  await db.users.insertMany(users)
  await db.slates.insertMany([
    { _id: 's1', shareId: 'share-s1', userId: 'owner', orgId: 'team1', options: { name: 'Plan', isPrivate: true } },
    // a slate in a drive: owned by the teacher, shared with a manager and an editor
    { _id: 's2', shareId: 'share-s2', userId: 'teacher', projectId: 'drive1', options: { name: 'Lesson', isPrivate: true } },
    // a slate in last term's class (a read-only archive)
    { _id: 's3', shareId: 'share-s3', userId: 'teacher', projectId: 'drive-old', options: { name: 'Old lesson', isPrivate: true } },
  ])
  await db.projects.insertMany([
    { _id: 'drive1', rootId: 'drive1', parentId: null, ownerId: 'teacher', name: 'Science' },
    { _id: 'drive-old', rootId: 'drive-old', parentId: null, ownerId: 'teacher', name: 'Science 2025', lastTerm: true },
  ])
  await db.projectAccess.insertMany([
    { _id: 'g1', projectId: 'drive1', kind: 'user', userId: 'manager', role: 'manager' },
    { _id: 'g2', projectId: 'drive1', kind: 'user', userId: 'editor', role: 'editor' },
  ])
  await db.slateAccess.insertMany([
    { _id: 'private_mate_s1', slateId: 's1', type: 'private', userId: 'mate', owningUserId: 'owner', slateAccessPermissionId: 'READ', accessKey: 'k-mate' },
  ])
})

const grantsOf = (slateId) => db.slateAccess.find({ slateId }).toArray()
const slate = (id) => db.slates.findOne({ _id: id })

test('slateAccess.get: the owner reads the grants; anyone else gets none', async () => {
  const own = await meteor.call('slateAccess.get', { userId: 'owner' }, { id: 's1' })
  assert.deepEqual(own.map((row) => row._id), ['private_mate_s1'])
  assert.deepEqual(await meteor.call('slateAccess.get', { userId: 'stranger' }, { id: 's1' }), [])
  // the teammate it is shared with reads it, and still does not see who else has it
  assert.deepEqual(await meteor.call('slateAccess.get', { userId: 'mate' }, { id: 's1' }), [])
  assert.deepEqual(await meteor.call('slateAccess.get', {}, { id: 's1' }), [])
})

test('slateAccess.get: a slate is named by its id, a string', async () => {
  for (const opts of [undefined, null, {}, { id: null }, { id: 1 }, { id: ['s1'] }, { id: { _id: 's1' } }, 's1'])
    await assert.rejects(meteor.call('slateAccess.get', { userId: 'owner' }, opts), (error) => error.error === 'invalid-argument')
})

test('slateAccess.get: a project manager reads a project slate\'s grants; a project editor does not', async () => {
  await db.slateAccess.insertOne({ _id: 's2', slateId: 's2', userId: null, type: 'unlisted', slateAccessPermissionId: 'READ', accessKey: 'k-s2' })
  assert.equal((await meteor.call('slateAccess.get', { userId: 'manager' }, { id: 's2' })).length, 1)
  assert.deepEqual(await meteor.call('slateAccess.get', { userId: 'editor' }, { id: 's2' }), [])
})

test('slateAccess.configureLink: the owner opens the link and gets its key', async () => {
  const answer = await meteor.call('slateAccess.configureLink', { userId: 'owner' }, { slateId: 's1', type: 'unlisted', permission: 'EDIT' })
  assert.equal(typeof answer?.accessKey, 'string')
  const link = (await grantsOf('s1')).find((row) => row.type === 'unlisted')
  assert.equal(link.slateAccessPermissionId, 'EDIT')
  assert.equal(link.accessKey, answer.accessKey)
  assert.equal((await slate('s1')).options.isUnlisted, true)
})

test('slateAccess.configureLink: a stranger changes nothing and gets no key', async () => {
  await assert.rejects(
    meteor.call('slateAccess.configureLink', { userId: 'stranger' }, { slateId: 's1', type: 'public', permission: 'EDIT' }),
    (error) => error.error === 'unavailable',
  )
  assert.deepEqual((await grantsOf('s1')).map((row) => row._id), ['private_mate_s1'])
  assert.equal((await slate('s1')).options.isPrivate, true)
  assert.equal((await slate('s1')).sharingRevision, undefined)
  // a visitor with no account is refused before anything is read
  await assert.rejects(meteor.call('slateAccess.configureLink', {}, { slateId: 's1', type: 'public', permission: 'EDIT' }), (error) => error.error === 'invalid-link')
})

test('slateAccess.configureLink: a project manager shares a project slate as its owner; a project editor may not', async () => {
  const answer = await meteor.call('slateAccess.configureLink', { userId: 'manager' }, { slateId: 's2', type: 'unlisted', permission: 'READ' })
  assert.equal(typeof answer?.accessKey, 'string')
  assert.equal((await grantsOf('s2')).find((row) => row.type === 'unlisted')?.owningUserId, 'teacher')
  await assert.rejects(
    meteor.call('slateAccess.configureLink', { userId: 'editor' }, { slateId: 's2', type: 'public', permission: 'EDIT' }),
    (error) => error.error === 'unavailable',
  )
  // still the manager's choice: unlisted, can view
  assert.deepEqual([(await slate('s2')).options.isPublic, (await slate('s2')).options.isUnlisted], [false, true])
  assert.equal((await grantsOf('s2')).find((row) => row.type === 'unlisted')?.slateAccessPermissionId, 'READ')
})

test('slateAccess.configureLink: a slate in last term\'s class opens to nobody new, its owner included', async () => {
  await assert.rejects(
    meteor.call('slateAccess.configureLink', { userId: 'teacher' }, { slateId: 's3', type: 'unlisted', permission: 'READ' }),
    (error) => error.error === 'read_only',
  )
  assert.deepEqual(await grantsOf('s3'), [])
  assert.equal((await slate('s3')).options.isUnlisted, undefined)
  // the first-open setup hands no key for it either
  await db.slates.updateOne({ _id: 's3' }, { $set: { 'options.isUnlisted': true, 'options.isPrivate': false } })
  assert.equal(await meteor.call('slateAccess.configureLink', { userId: 'teacher' }, { slateId: 's3', type: 'unlisted', permission: 'READ', initialize: true }), undefined)
  assert.deepEqual(await grantsOf('s3'), [])
  // taking sharing away is always allowed
  await meteor.call('slateAccess.configureLink', { userId: 'teacher' }, { slateId: 's3', type: 'private', permission: 'READ' })
})

test('slateAccess.configureMember: the owner gives a teammate a role', async () => {
  await meteor.call('slateAccess.configureMember', { userId: 'owner' }, { slateId: 's1', memberId: 'mate', permission: 'EDIT' })
  const row = (await grantsOf('s1')).find((grant) => grant.userId === 'mate')
  assert.equal(row.slateAccessPermissionId, 'EDIT')
})

test('slateAccess.configureMember: nobody else hands out a role, and only to the owner\'s team', async () => {
  // a stranger tries to give themselves edit on the owner's slate
  await assert.rejects(
    meteor.call('slateAccess.configureMember', { userId: 'stranger' }, { slateId: 's1', memberId: 'mate', permission: 'EDIT' }),
    (error) => error.error === 'unavailable',
  )
  // a teammate (same team as the slate) names another teammate: still only the owner may
  await assert.rejects(
    meteor.call('slateAccess.configureMember', { userId: 'mate' }, { slateId: 's1', memberId: 'mate2', permission: 'EDIT' }),
    (error) => error.error === 'unavailable',
  )
  // the owner may not name someone outside the team
  await assert.rejects(
    meteor.call('slateAccess.configureMember', { userId: 'owner' }, { slateId: 's1', memberId: 'stranger', permission: 'EDIT' }),
    (error) => error.error === 'unavailable',
  )
  const rows = await grantsOf('s1')
  assert.deepEqual(rows.map((row) => [row.userId, row.slateAccessPermissionId]), [['mate', 'READ']])
})

// ---- the owner sees and can take off everybody who opens the slate by name, whichever team they are in now ----
const named = (slateId, userId, more = {}) => ({ _id: `private_${userId}_${slateId}`, slateId, type: 'private', userId, owningUserId: 'owner', slateAccessPermissionId: 'EDIT', accessKey: `k-${userId}`, ...more })
const listed = async (slateId, by = 'owner') => (await meteor.call('slateAccess.recipients', { userId: by }, slateId)).map((row) => [row._id, row.onlyTakeOff === true])
const takeOff = (slateId, memberId, by = 'owner') => meteor.call('slateAccess.configureMember', { userId: by }, { slateId, memberId, permission: 'NONE' })
const levelOf = async (slateId, userId) => (await grantsOf(slateId)).find((row) => row.userId === userId)?.slateAccessPermissionId

test('a slate in no team: someone named through a team stays listed and can be taken off after its owner switched or left', async () => {
  await db.slates.insertOne({ _id: 's4', shareId: 'share-s4', userId: 'owner', options: { name: 'Mine', isPrivate: true } })
  await meteor.call('slateAccess.configureMember', { userId: 'owner' }, { slateId: 's4', memberId: 'mate', permission: 'EDIT' })
  assert.deepEqual((await listed('s4')).filter(([id]) => id === 'mate'), [['mate', false]], 'a teammate now: offered as ever')
  for (const orgId of ['team2', null]) {
    await db.users.updateOne({ _id: 'owner' }, { $set: { orgId } })
    await db.slateAccess.updateOne({ slateId: 's4', userId: 'mate' }, { $set: { slateAccessPermissionId: 'EDIT' } })
    assert.deepEqual((await listed('s4')).filter(([id]) => id === 'mate'), [['mate', true]], String(orgId))
    // more access is still only for the team the owner is in
    await assert.rejects(meteor.call('slateAccess.configureMember', { userId: 'owner' }, { slateId: 's4', memberId: 'mate', permission: 'READ' }), (error) => error.error === 'unavailable')
    assert.equal(await levelOf('s4', 'mate'), 'EDIT')
    await takeOff('s4', 'mate')
    assert.equal(await levelOf('s4', 'mate'), 'NONE')
    assert.deepEqual((await listed('s4')).filter(([id]) => id === 'mate'), [])
  }
})

test('a slate of a team, its owner switched to another one: who is named there is listed and can be taken off', async () => {
  await db.users.updateOne({ _id: 'owner' }, { $set: { orgId: 'team2', teams: [{ orgId: 'team1' }, { orgId: 'team2' }] } })
  assert.deepEqual(await listed('s1'), [['mate', true]], 'nobody of the other team is offered')
  await takeOff('s1', 'mate')
  assert.equal(await levelOf('s1', 'mate'), 'NONE')
})

test('the list is the owner\'s, and holds only who has access now', async () => {
  await db.users.updateOne({ _id: 'owner' }, { $set: { orgId: null } })
  await db.slateAccess.insertMany([
    named('s1', 'mate2', { slateAccessPermissionId: 'NONE' }),
    named('s1', 'editor', { endedAt: new Date(), endedRole: 'EDIT' }),
    named('s1', 'stranger'), // not in the slate's team: the name opens nothing
  ])
  assert.deepEqual(await listed('s1'), [['mate', true]])
  for (const who of ['mate', 'mate2', 'stranger']) assert.deepEqual(await listed('s1', who), [])
  // nobody else takes anybody off, and nobody themselves
  for (const who of ['mate2', 'stranger']) await assert.rejects(takeOff('s1', 'mate', who), (error) => error.error === 'unavailable')
  await assert.rejects(takeOff('s1', 'mate', 'mate'), (error) => error.error === 'invalid-member')
  assert.equal(await levelOf('s1', 'mate'), 'READ')
  // someone never named: nothing is written for them
  await assert.rejects(takeOff('s1', 'manager'), (error) => error.error === 'unavailable')
  assert.equal(await levelOf('s1', 'manager'), undefined)
})
