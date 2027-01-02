// collaborators.init / collaborators.refresh (web/app/server/methods/collaborators.js), run as Meteor runs
// them: who gets a token for a slate's live room, and whether it writes (2026-12-11 audit C4/T3). The token
// is checked the way the relay checks it (relay-token.mjs verifyRoomToken). Each guard has a mutation in
// meteor-mutations.test.mjs that must turn a test below red.
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { verifyRoomToken } from '../web/app/server/common/relay-token.mjs'

const KEYS = { publicKey: 'pk-test', secretKey: 'sk-test-relay-secret' }
meteor.Meteor.settings.slateboxAPI = { ...KEYS }
await import('../web/app/server/methods/collaborators.js')
const { db } = meteor

// The room a token opens, as the relay reads it: null when the relay would refuse it.
const roomOf = (details, room) => details.wsParams?.token
  ? verifyRoomToken(details.wsParams.token, { room, secretFor: (pk) => (pk === KEYS.publicKey ? KEYS.secretKey : null) })
  : null

beforeEach(async () => {
  meteor.resetDb()
  await db.users.insertMany([
    { _id: 'owner', orgId: 'team1', emails: [{ address: 'owner@example.com', verified: true }] },
    { _id: 'stranger', orgId: 'team2', emails: [{ address: 'stranger@example.com', verified: true }] },
    { _id: 'reader', emails: [{ address: 'reader@example.com', verified: true }] },
    { _id: 'teacher', emails: [{ address: 'teacher@example.com', verified: true }] },
  ])
  await db.slates.insertMany([
    { _id: 'private1', shareId: 'share-private', userId: 'owner', orgId: 'team1', options: { id: 'room-private', name: 'Private', isPrivate: true } },
    { _id: 'view1', shareId: 'share-view', userId: 'owner', options: { id: 'room-view', name: 'Shared to view', isUnlisted: true } },
    { _id: 'edit1', shareId: 'share-edit', userId: 'owner', options: { id: 'room-edit', name: 'Shared to edit', isUnlisted: true } },
    { _id: 'old1', shareId: 'share-old', userId: 'teacher', projectId: 'drive-old', options: { id: 'room-old', name: 'Last term', isPrivate: true } },
  ])
  await db.slateAccess.insertMany([
    { _id: 'view1', slateId: 'view1', type: 'unlisted', owningUserId: 'owner', accessKey: 'key-view', slateAccessPermissionId: 'READ' },
    { _id: 'edit1', slateId: 'edit1', type: 'unlisted', owningUserId: 'owner', accessKey: 'key-edit', slateAccessPermissionId: 'EDIT' },
  ])
  await db.projects.insertOne({ _id: 'drive-old', rootId: 'drive-old', parentId: null, ownerId: 'teacher', lastTerm: true })
})

const init = (ctx, args) => meteor.call('collaborators.init', ctx, args)
const refresh = (ctx, args) => meteor.call('collaborators.refresh', ctx, args)

test('collaborators.init: the owner gets a write token for the slate\'s own room', async () => {
  const details = await init({ userId: 'owner' }, { id: 'visitor-1', shareId: 'share-private' })
  assert.equal(details.relayCode, 'ok')
  assert.equal(details.relayRole, 'write')
  assert.equal(roomOf(details, 'room-private')?.role, 'write')
  // the room comes from the server's record: the token opens no other room
  assert.equal(roomOf(details, 'room-view'), null)
})

test('collaborators.init: a stranger and a visitor with no account get no token for a private slate', async () => {
  for (const ctx of [{ userId: 'stranger' }, {}]) {
    const details = await init(ctx, { id: 'visitor-2', shareId: 'share-private' })
    assert.equal(details.relayCode, 'no-access')
    assert.equal(details.wsParams, null)
    assert.equal(details.relayRole, null)
  }
})

test('collaborators.init: a link shared to view gives read; only a link shared to edit gives write', async () => {
  const viewing = await init({ userId: 'reader' }, { id: 'visitor-3', shareId: 'share-view', routeKey: 'key-view' })
  assert.equal(viewing.relayRole, 'read')
  assert.equal(roomOf(viewing, 'room-view')?.role, 'read')
  const editing = await init({ userId: 'reader' }, { id: 'visitor-3', shareId: 'share-edit', routeKey: 'key-edit' })
  assert.equal(editing.relayRole, 'write')
  assert.equal(roomOf(editing, 'room-edit')?.role, 'write')
  // an address and a share id naming two different slates are refused, not mixed
  const mixed = await init({ userId: 'reader' }, { id: 'visitor-3', shareId: 'share-view', routeKey: 'key-edit' })
  assert.equal(mixed.relayCode, 'no-access')
  assert.equal(mixed.wsParams, null)
})

test('collaborators.init: a slate\'s picture (readOnly) never writes, the owner\'s included', async () => {
  const details = await init({ userId: 'owner' }, { id: 'visitor-4', shareId: 'share-private', readOnly: true })
  assert.equal(details.relayRole, 'read')
  assert.equal(roomOf(details, 'room-private')?.role, 'read')
})

test('collaborators.init: a slate in last term\'s class opens read-only, for its owner too', async () => {
  const details = await init({ userId: 'teacher' }, { id: 'visitor-5', shareId: 'share-old' })
  assert.equal(details.relayCode, 'ok')
  assert.equal(details.relayRole, 'read')
})

test('collaborators.refresh: the access check runs again: a link turned private stops the next token', async () => {
  const first = await refresh({ userId: 'reader' }, { id: 'visitor-6', shareId: 'share-edit', routeKey: 'key-edit' })
  assert.equal(first.relayRole, 'write')
  assert.equal(roomOf(first, 'room-edit')?.role, 'write')
  await db.slates.updateOne({ _id: 'edit1' }, { $set: { 'options.isUnlisted': false, 'options.isPrivate': true } })
  await db.slateAccess.deleteMany({ slateId: 'edit1' })
  const after = await refresh({ userId: 'reader' }, { id: 'visitor-6', shareId: 'share-edit', routeKey: 'key-edit' })
  assert.equal(after.wsParams, null)
  assert.equal(after.relayRole, null)
  assert.notEqual(after.relayCode, 'ok')
  // the owner still gets one
  assert.equal((await refresh({ userId: 'owner' }, { id: 'visitor-7', shareId: 'share-edit' })).relayRole, 'write')
  // and a stranger never did
  assert.equal((await refresh({ userId: 'stranger' }, { id: 'visitor-8', shareId: 'share-private' })).wsParams, null)
})

test('collaborators.init: the team reads its own names for people who gave none; nobody else is told them', async () => {
  await db.users.insertMany([
    { _id: 'quiet', orgId: 'team1', emails: [{ address: 'quiet.person@example.com' }] },
    { _id: 'named', orgId: 'team1', profile: { firstName: 'Nia' }, emails: [{ address: 'nia.person@example.com' }] },
    { _id: 'pupil', orgId: 'team1', classroom: { student: true }, profile: { firstName: 'Pia' } },
  ])
  await db.slates.insertOne({ _id: 'open1', shareId: 'share-open', userId: 'owner', orgId: 'team1', options: { id: 'room-open', name: 'Open', isPublic: true } })
  const quiet = await init({ userId: 'quiet' }, { id: 'v', shareId: 'share-open' })
  assert.equal(quiet.userName, 'Teammate')
  const teammate = await init({ userId: 'named' }, { id: 'v', shareId: 'share-open' })
  assert.equal(teammate.teamNames[quiet.personKey], 'quiet.person')
  assert.deepEqual(Object.values(teammate.teamNames).sort(), ['owner', 'quiet.person'])
  for (const ctx of [{}, { userId: 'stranger' }, { userId: 'pupil' }]) {
    const details = await init(ctx, { id: 'v2', shareId: 'share-open' })
    assert.equal(details.relayCode, 'ok')
    assert.equal(details.teamNames, undefined)
    assert.doesNotMatch(JSON.stringify(details), /quiet|person@/)
  }
})

// Everyday walk, 2026-12-24: the owner saw the editor they had invited as "Rose Crane (guest)".
test('collaborators.init: whoever shares the project, or reads the comments in the team, sees those people by the name they know', async () => {
  await db.users.insertMany([
    { _id: 'invited', emails: [{ address: 'pia.long.name@example.com' }] },
    { _id: 'wrote', emails: [{ address: 'gus.writer.long@example.com' }] },
    { _id: 'visitor', emails: [{ address: 'eva.visitor@example.com' }] },
    { _id: 'pupil', orgId: 'team1', classroom: { student: true }, profile: { firstName: 'Pia' } },
  ])
  await db.projects.insertOne({ _id: 'drive1', rootId: 'drive1', parentId: null, ownerId: 'owner' })
  await db.projectAccess.insertMany([
    { _id: 'g1', projectId: 'drive1', kind: 'user', userId: 'invited', role: 'editor' },
    { _id: 'g2', projectId: 'drive1', kind: 'user', userId: 'pupil', role: 'viewer' },
  ])
  await db.slates.insertOne({ _id: 'shared1', shareId: 'share-shared', userId: 'owner', projectId: 'drive1', options: { id: 'room-shared', name: 'Shared', isUnlisted: true } })
  await db.slateAccess.insertOne({ _id: 'shared1', slateId: 'shared1', type: 'unlisted', owningUserId: 'owner', accessKey: 'key-shared', slateAccessPermissionId: 'EDIT' })
  await db.comments.insertOne({ _id: 'c1', slateId: 'shared1', createdByUserId: 'wrote', text: 'Hi', timestamp: new Date() })
  const on = (userId) => init(userId ? { userId } : {}, { id: 'v', shareId: 'share-shared' })
  const [invited, wrote, visitor] = [await on('invited'), await on('wrote'), await on('visitor')]
  for (const one of [invited, wrote, visitor]) assert.equal(one.userName, 'Guest', 'an account is never given a made-up name')
  const owner = await on('owner')
  assert.deepEqual(owner.teamNames, { [invited.personKey]: 'pia.long.name', [wrote.personKey]: 'gus.writer...' })
  assert.doesNotMatch(JSON.stringify(owner), /eva|example\.com/)
  // nobody else learns of them: not the invited editor, a student, the link's visitor or a guest
  for (const one of [invited, wrote, visitor, await on('pupil'), await on(null)]) assert.equal(one.teamNames, undefined)
})

// A project's link for viewing opens the slate and none of its comments, so it tells nobody who wrote them either.
test('collaborators.init: a teammate who came by a project\'s link for viewing is told no comment\'s writer; for commenting, they are', async () => {
  await db.users.insertMany([{ _id: 'mate', orgId: 'team1', emails: [{ address: 'mate@example.com' }] }, { _id: 'outsider', emails: [{ address: 'gus.outsider.long@example.com' }] }])
  await db.projects.insertOne({ _id: 'drive2', rootId: 'drive2', parentId: null, ownerId: 'owner' })
  await db.projectAccess.insertOne({ _id: 'l1', projectId: 'drive2', kind: 'link', accessKey: 'pk', role: 'viewer' })
  await db.slates.insertOne({ _id: 'placed1', shareId: 'share-placed', userId: 'owner', orgId: 'team1', projectId: 'drive2', options: { id: 'room-placed', name: 'Placed', isPrivate: true } })
  await db.comments.insertOne({ _id: 'c2', slateId: 'placed1', createdByUserId: 'outsider', text: 'Hi', timestamp: new Date() })
  const names = async () => {
    const details = await init({ userId: 'mate' }, { id: 'v', shareId: 'share-placed', projectKey: 'pk' })
    assert.ok(details.wsParams?.token, 'the link opens the slate')
    return Object.values(details.teamNames ?? {})
  }
  assert.equal((await names()).some((name) => name.startsWith('gus')), false)
  await db.projectAccess.updateOne({ _id: 'l1' }, { $set: { role: 'commenter' } })
  assert.equal((await names()).some((name) => name.startsWith('gus')), true)
})
