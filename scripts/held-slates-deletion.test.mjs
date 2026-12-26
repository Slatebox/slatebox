// Class slates held for a teacher who left a school's roster (web/app/server/roster/held-slates.mjs) belong to whoever has
// the class only while they hold them: deleting that person's team never deletes them. organizations.deleteTeam runs as
// Meteor runs it, over the in-memory database; users.delete and member removal have theirs in meteor-account-removal and
// remove-member, the empty-account merge below.
// Run: node --import ./scripts/one-engine.mjs --test scripts/held-slates-deletion.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

const noop = async () => {}
const business = await import('../web/app/server/methods/business.js')
meteor.mock('server/methods/business', { ...business, membersChanged() {}, endBusinessForRemoval: noop })
const recorder = await import('../web/app/server/audit/recorder.mjs')
meteor.mock('server/audit/recorder', { ...recorder, audit: { ...recorder.audit, record: noop } })
meteor.mock('server/integrations/meteor', { removeIntegrationsOfAccount: noop })
const wallet = await import('../web/app/server/methods/wallet.js')
meteor.mock('server/methods/wallet', { ...wallet, refundBalance: noop })
await import('../web/app/server/methods/organizations.js')
const { db } = meteor

const held = { classId: 'class1', projectId: 'drive1', connectionId: 'conn1', at: new Date(), options: { isPrivate: true } }
beforeEach(async () => {
  meteor.resetDb()
  await db.users.insertOne({ _id: 'sam', orgId: 'team1', isOrgOwner: true, teams: [{ orgId: 'team1', owner: true }], emails: [{ address: 'sam@example.com', verified: true }], profile: { firstName: 'Sam' } })
  await db.organizations.insertOne({ _id: 'team1', name: 'Biology', ownerId: 'sam' })
  await db.slates.insertMany([
    { _id: 'own', shareId: 'own', userId: 'sam', orgId: 'team1', options: { name: 'Mine' } },
    { _id: 'held1', shareId: 'held1', userId: 'sam', orgId: 'team1', heldOwnerId: 'jordan', held, projectId: 'drive1', options: { name: 'Group work' } },
  ])
  await db.slateTrash.insertOne({ _id: 'held2', userId: 'sam', orgId: 'team1', heldOwnerId: 'jordan', held, projectId: 'drive1', slate: { _id: 'held2', userId: 'sam' } })
})

test('deleting the team of whoever has the class deletes their own slates, never the ones they hold', async () => {
  // one they hold in another team of theirs stays with them: only this team's are given up
  await db.slates.insertOne({ _id: 'held3', shareId: 'held3', userId: 'sam', orgId: 'team2', heldOwnerId: 'jordan', held, options: { name: 'Elsewhere' } })
  assert.equal((await meteor.call('organizations.deleteTeam', { userId: 'sam' }, 'team1')).teamOnly, true)
  assert.ok(await db.users.findOne({ _id: 'sam' }), 'their account stays')
  assert.equal((await db.slates.findOne({ _id: 'held3' }))?.userId, 'sam')
  assert.equal(await db.slates.findOne({ _id: 'own' }), null, 'their own goes')
  const kept = await db.slates.findOne({ _id: 'held1' })
  assert.deepEqual([kept?.userId, kept?.heldOwnerId], ['rosterholder-conn1', 'jordan'], 'kept, with the roster\'s holder until the next sync')
  const trashed = await db.slateTrash.findOne({ _id: 'held2' })
  assert.deepEqual([trashed?.userId, trashed?.slate.userId], ['rosterholder-conn1', 'rosterholder-conn1'])
})

test('an account merged away as empty is never one that holds class slates: they count as its slates', () => {
  const connect = readFileSync(new URL('../web/app/server/social-signin/connect.js', import.meta.url), 'utf8')
  // the offer and the merge both ask counts(); held slates are owned by the account, so it is not empty
  assert.match(connect, /Slates\.find\(\{ userId \}\)\.countAsync\(\)/)
  assert.match(connect, /SlateTrash\.find\(\{ userId \}\)\.countAsync\(\)/)
  // and were it removed anyway, they go to the roster's holder first
  const removal = connect.slice(connect.indexOf('async function removeEmptyAccount'), connect.indexOf('export const connectCore'))
  assert.ok(removal.indexOf('releaseHeldSlates(userId)') >= 0 && removal.indexOf('releaseHeldSlates(userId)') < removal.indexOf('removeAccountRows(userId)'))
})
