// A private slate's word, on its card and in its header (everyday walk, 2026-12-24: a slate in a shared project said
// "Private" while an invited editor was working on it, and a student read it on the teacher's class slate).
import './meteor-stubs.mjs'
import { meteor } from './meteor-stubs.mjs'
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { SLATE_VISIBILITY_WORDS, headerVisibility, slateVisibility } from '../web/app/imports/ui/common/slateVisibility.mjs'

await import('../web/app/server/methods/slates.js')
const { db } = meteor

const slate = (_id, userId, more = {}) => ({ _id, shareId: `share-${_id}`, userId, options: { id: _id, name: _id, isPrivate: true }, ...more })
const drive = (_id, ownerId, more = {}) => ({ _id, rootId: _id, parentId: null, ownerId, name: _id, ...more })

beforeEach(async () => {
  meteor.resetDb()
  await db.users.insertMany([
    { _id: 'nora', orgId: 'team1', isOrgOwner: true },
    { _id: 'mate', orgId: 'team1' },
    { _id: 'solo', orgId: 'own1' },
    { _id: 'pia' },
  ])
  await db.permissions.insertMany([{ _id: 'p1', userId: 'nora', orgId: 'team1', claimId: 'admin' }, { _id: 'p2', userId: 'solo', orgId: 'own1', claimId: 'admin' }])
  await db.projects.insertMany([
    drive('shared', 'nora'), { _id: 'drafts', rootId: 'shared', parentId: 'shared', ownerId: 'nora', name: 'Drafts' },
    drive('alone', 'nora'), drive('linked', 'nora'), drive('off', 'nora'), drive('teamwide', 'nora', { orgId: 'team1' }), drive('soloteam', 'solo', { orgId: 'own1' }),
  ])
  await db.projectAccess.insertMany([
    { _id: 'g1', projectId: 'shared', kind: 'user', userId: 'pia', role: 'editor' },
    { _id: 'g2', projectId: 'linked', kind: 'link', accessKey: 'k', role: 'viewer' },
    { _id: 'g3', projectId: 'off', kind: 'link', accessKey: 'k2', role: 'none' },
    { _id: 'g4', projectId: 'teamwide', kind: 'team', orgId: 'team1', role: 'viewer' },
    { _id: 'g5', projectId: 'soloteam', kind: 'team', orgId: 'own1', role: 'viewer' },
  ])
  await db.slates.insertMany([
    slate('mine', 'nora', { orgId: 'team1' }), slate('drafted', 'nora', { orgId: 'team1', projectId: 'drafts' }), slate('kept', 'nora', { projectId: 'alone' }),
    slate('bylink', 'nora', { projectId: 'linked' }), slate('wasLink', 'nora', { projectId: 'off' }), slate('wide', 'nora', { projectId: 'teamwide' }),
    slate('named', 'nora', { orgId: 'team1' }), slate('wasNamed', 'nora', { orgId: 'team1' }),
    slate('mates', 'mate', { orgId: 'team1' }), slate('one', 'solo', { orgId: 'own1', projectId: 'soloteam' }),
    slate('open', 'nora', { options: { id: 'open', name: 'open', isUnlisted: true } }),
  ])
  await db.slateAccess.insertMany([
    { _id: 'a1', slateId: 'named', type: 'private', userId: 'mate', orgId: 'team1', slateAccessPermissionId: 'READ' },
    { _id: 'a2', slateId: 'wasNamed', type: 'private', userId: 'mate', orgId: 'team1', slateAccessPermissionId: 'NONE', endedAt: new Date() },
  ])
})

const word = async (userId, shareId) => SLATE_VISIBILITY_WORDS[slateVisibility({ isPrivate: true }, { openTo: (await meteor.call('slates.open', { userId }, { shareId: `share-${shareId}`, openTo: true })).openTo })]

test('the owner reads "Private" only while nobody else opens the slate', async () => {
  for (const id of ['mine', 'kept', 'wasLink', 'wasNamed']) assert.equal(await word('nora', id), 'Private', id)
  assert.equal(await word('solo', 'one'), 'Private', 'a team of one')
  for (const id of ['drafted', 'wide', 'named']) assert.equal(await word('nora', id), 'Shared', id)
  assert.equal(await word('nora', 'bylink'), 'Shared by link')
  assert.equal(await word('mate', 'mates'), 'You and team admins')
})

// Moving an own slate into a team's project changes its project and not its team: that team's admins edit it from then on.
test('a slate in another team\'s project is open to that team\'s admins, and its owner reads so', async () => {
  await db.projects.insertMany([drive('ofTeam1', 'mate', { orgId: 'team1' }), drive('ofOwn1', 'solo', { orgId: 'own1' })])
  await db.slates.insertMany([
    slate('moved', 'mate', { projectId: 'ofTeam1' }), slate('fromElsewhere', 'mate', { orgId: 'team9', projectId: 'ofTeam1' }), slate('alonePlaced', 'solo', { projectId: 'ofOwn1' }),
  ])
  for (const id of ['moved', 'fromElsewhere']) {
    assert.equal(await word('mate', id), 'You and team admins', id)
    assert.equal((await meteor.call('slates.open', { userId: 'nora' }, { shareId: `share-${id}` })).accessLevel, 'EDIT', `${id}: as the door says`)
  }
  assert.equal(await word('solo', 'alonePlaced'), 'Private', 'nobody else runs that team')
  // an admin who is in that team only by a class is not let in by the project, and is not counted
  await db.users.updateOne({ _id: 'nora' }, { $set: { orgId: 'team9', isOrgOwner: false, teams: [{ orgId: 'team1', role: 'coteacher' }] } })
  assert.equal(await word('mate', 'moved'), 'Private')
  assert.equal(await meteor.call('slates.open', { userId: 'nora' }, { shareId: 'share-moved' }).then((answer) => answer?.accessLevel ?? null, () => null), null, 'as the door says')
})

test('the header says nothing of a private slate until the server has', () => {
  assert.equal(headerVisibility({ isPrivate: true }, undefined), null)
  assert.equal(headerVisibility({ isPrivate: true }, null), 'private')
  assert.equal(headerVisibility({ isPrivate: true }, 'shared'), 'shared')
  assert.equal(headerVisibility({ isPublic: true }, undefined), 'public')
  assert.equal(headerVisibility({ isUnlisted: true }, undefined), 'unlisted')
})

test('the same words are on the cards of My slates and of a project; the person invited never reads "Private"', async () => {
  const listed = async (userId, opts) => Object.fromEntries((await meteor.call('slates.open', { userId }, opts)).slates.map((row) => [row.shareId.slice(6), SLATE_VISIBILITY_WORDS[slateVisibility(row.options, row)]]))
  assert.deepEqual(await listed('nora', { type: 'project', projectId: 'drafts' }), { drafted: 'Shared' })
  assert.deepEqual(await listed('nora', { type: 'project', projectId: 'alone' }), { kept: 'Private' })
  assert.deepEqual(await listed('pia', { type: 'project', projectId: 'drafts' }), { drafted: 'Shared' })
})

test('a slate says when the person is in its project by their own right, and not when only a link opens it', async () => {
  const opened = (userId, shareId, more = {}) => meteor.call('slates.open', userId ? { userId } : {}, { shareId: `share-${shareId}`, ...more })
  assert.equal((await opened('pia', 'drafted')).inProject, true, 'invited to the project')
  assert.equal((await opened('nora', 'drafted')).inProject, true)
  const byLink = await opened('pia', 'bylink', { projectKey: 'k' })
  assert.equal(byLink.accessLevel, 'READ')
  assert.equal('inProject' in byLink, false, 'came by the project\'s link')
  assert.equal('inProject' in (await opened('nora', 'open')), false, 'a slate in no project')
})

test('only the owner is told, and nothing but the word', async () => {
  assert.deepEqual(await meteor.call('slates.open', { userId: 'nora' }, { shareId: 'share-drafted', openTo: true }), { openTo: 'shared' })
  for (const ctx of [{ userId: 'pia' }, { userId: 'mate' }, {}]) assert.deepEqual(await meteor.call('slates.open', ctx, { shareId: 'share-drafted', openTo: true }), { openTo: null })
  assert.deepEqual(await meteor.call('slates.open', { userId: 'nora' }, { shareId: { $ne: null }, openTo: true }), { openTo: null })
})
