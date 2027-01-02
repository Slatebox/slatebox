// Team slates of somebody a slate was shared with by name: it stays listed while its link is on too (2026-12-24: it was gone
// from the list the moment the owner opened the link, though it still opened at its address), in the app and for their agent.
// A name lists nothing that does not open: every kind of person is tried against every kind of link with the app's own
// methods, and what is listed is only what the slate's own door lets them open.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/named-on-links.test.mjs
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

process.env.SLATEBOX_MULTI_TEAM = '1'
meteor.Meteor.settings.public = { ...meteor.Meteor.settings.public }
meteor.mock('server/exec/meteor', { createMeteorExec: () => ({}), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null })
meteor.mock('server/common/rawMongoSearch', { default: async (collection, query, op, sort, skip, limit) => {
  const rows = await collection.rawCollection().find(query, { sort: typeof sort === 'string' ? { [sort]: -1 } : sort }).toArray()
  return op === 'count' ? rows.length : rows.slice(skip || 0, limit ? (skip || 0) + limit : undefined)
} })
await import('../web/app/server/methods/slateAccess.js')
await import('../web/app/server/methods/slates.js')
const { teamsCore } = await import('../web/app/server/teams/store.js')
const { linkProtection } = await import('../web/app/server/link-protection/meteor.js')
const { deps } = await import('../web/app/server/actions/mount.js')
const { db } = meteor

const team = (orgId, more = {}) => ({ orgId, owner: false, via: 'invite', ...more })
const call = (name, input, userId = 'owner') => meteor.call(name, { userId }, input)
beforeEach(async () => {
  meteor.resetDb()
  await db.organizations.insertMany([{ _id: 'A', name: 'Team A' }, { _id: 'B', name: 'Team B' }])
  const account = (_id, more = {}) => ({ _id, orgId: 'A', isOrgOwner: false, teams: [team('A')], emails: [{ address: `${_id}@a.example`, verified: true }], profile: {}, ...more })
  await db.users.insertMany([
    account('owner', { isOrgOwner: true, teams: [team('A', { owner: true })] }), account('person'), account('other'), account('admin'),
    account('switched', { teams: [team('A'), team('B')] }), account('student', { classroom: { student: true } }),
    account('stranger', { orgId: 'B', teams: [team('B')] }), account('guest', { orgId: null, teams: [], isAnonymous: true, emails: [] }),
  ])
  await db.permissions.insertMany([{ _id: 'p1', userId: 'owner', orgId: 'A', claimId: 'admin' }, { _id: 'p2', userId: 'admin', orgId: 'A', claimId: 'admin' }])
  await db.slates.insertOne({ _id: 's1', shareId: 'share1', userId: 'owner', orgId: 'A', lastSaved: 1, nodes: [], options: { id: 's1', name: 'Pay review', nameSearch: 'pay review', isPrivate: true, styleOriginal: { nodes: ['a note its author took away'] } } })
})

const name = (memberId, permission) => call('slateAccess.configureMember', { slateId: 's1', memberId, permission })
const link = (type, permission) => call('slateAccess.configureLink', { slateId: 's1', type, permission })
/** The link's password and end date, set by its owner and entered by a person, with the app's own service. */
const protect = (change) => linkProtection.protect({ kind: 'person', userId: 'owner' }, { shareId: 'share1', ...change })
const enter = (userId, password) => linkProtection.unlock('share1', { _id: userId }, password)
/** What this person has: the slate at its address, on their Team slates, and in the list their agent asks for. */
async function has(userId) {
  const person = await db.users.findOne({ _id: userId })
  const page = await call('slates.open', { shareId: 'share1' }, userId)
  const { options } = await db.slates.findOne({ _id: 's1' })
  const list = await call('slates.open', { type: 'team', private: !options.isPublic, skip: 0, limit: 20 }, userId)
  const asked = await deps.listSlates({ userId, orgId: person.orgId, scope: 'team', limit: 25, sort: 'updated' })
  const row = list?.slates?.find((one) => one._id === 's1')
  assert.equal(Boolean(row), asked.some((one) => one.shareId === 'share1'), `${userId}: the page and the agent list the same`)
  // a list says who owns each slate, not who may edit it: another person's is listed as a reader has it (makers-words.mjs)
  if (row) assert.equal('styleOriginal' in row.options, false, `${userId}: nothing of it that only its editors have`)
  return { opens: page?.slateBase ? page.accessLevel : null, listed: Boolean(row) }
}

test('named, and the link goes on: the slate stays in their Team slates, whatever the link gives', async () => {
  for (const named of ['READ', 'COMMENT', 'EDIT']) {
    await name('person', named)
    await link('private', 'READ')
    assert.deepEqual(await has('person'), { opens: named, listed: true }, `${named}, no link`)
    for (const given of ['READ', 'COMMENT', 'EDIT']) {
      await link('unlisted', given)
      assert.deepEqual(await has('person'), { opens: given, listed: true }, `${named}, a link that gives ${given}`)
    }
    await link('public', 'READ')
    assert.equal((await has('person')).listed, true, `${named}, public`)
  }
})

test('a link with rules of its own: listed only for whom it opens now', async () => {
  await name('person', 'EDIT')
  await link('unlisted', 'READ')
  await protect({ password: 'first-one' })
  assert.deepEqual(await has('person'), { opens: null, listed: false }, 'a password not entered')
  await enter('other', 'first-one')
  assert.deepEqual(await has('person'), { opens: null, listed: false }, 'a password somebody else entered')
  await enter('person', 'first-one')
  assert.deepEqual(await has('person'), { opens: 'READ', listed: true }, 'the password entered')
  await protect({ password: 'second-one' })
  assert.deepEqual(await has('person'), { opens: null, listed: false }, 'a new password since')
  await protect({ password: null, expiresAt: new Date(Date.now() + 3600000).toISOString() })
  assert.deepEqual(await has('person'), { opens: 'READ', listed: true }, 'the link ends later')
  await db.slateAccess.updateOne({ slateId: 's1', type: 'unlisted' }, { $set: { 'guard.expiresAt': new Date(Date.now() - 1000) } })
  assert.deepEqual(await has('person'), { opens: null, listed: false }, 'the link has ended')
})

test('everybody else: a link lists the slate for nobody it was not shared with by name, and for nobody it does not open for', async () => {
  for (const one of ['person', 'admin', 'switched', 'student']) await name(one, 'EDIT')
  await link('unlisted', 'READ')
  const seen = {}
  const say = async (who, userId) => { seen[who] = await has(userId) }
  await say('named', 'person'); await say('a team admin, named', 'admin'); await say('a student, named', 'student')
  await say('a teammate, not named', 'other'); await say('its owner (My slates has it)', 'owner')
  await say('another team', 'stranger'); await say('a guest account', 'guest')
  await db.users.updateOne({ _id: 'switched' }, { $set: { orgId: 'B' } })
  await say('named, switched to another team', 'switched')
  await name('admin', 'NONE'); await say('a team admin, not named', 'admin')
  await name('person', 'NONE'); await say('taken off again', 'person')
  await name('person', 'EDIT'); await say('named again', 'person')
  await db.users.updateOne({ _id: 'person' }, { $push: { teams: team('B') } })
  await teamsCore.leave('person', 'A'); await say('left the team', 'person')
  await db.users.updateOne({ _id: 'person' }, { $set: { orgId: 'A' }, $push: { teams: team('A') } })
  await say('back in the team, not named since', 'person')
  const listed = Object.keys(seen).filter((who) => seen[who].listed)
  assert.deepEqual(listed, ['named', 'a team admin, named', 'a student, named', 'named again'], JSON.stringify(seen, null, 1))
  for (const who of listed) assert.ok(seen[who].opens, `${who} opens it`)
})
