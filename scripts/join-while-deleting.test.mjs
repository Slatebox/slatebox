// Accepting an invitation and deleting its team exclude each other: whatever the moment, either somebody is in a team that
// stands, or they are told that the invitation is no longer open. Nobody stays in a team that is gone, and nobody's slates
// change by it. On the app's own methods, with the stand-in for Meteor; the same against a real database: the last test.
// Run: node --import ./scripts/one-engine.mjs --test scripts/join-while-deleting.test.mjs
import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { openReplicaSet, replicaSetUnavailable } from './mongo-replset.mjs'

let atRefund = async () => {} // before anything of the team is gone
let inside = async () => {} // in the middle of the deletion
let joining = async () => {} // the invitation is read, the membership not written yet
const refunds = []
const wallet = await import('../web/app/server/methods/wallet.js')
meteor.mock('server/methods/wallet', { ...wallet, refundBalance: async (id) => { await atRefund(); refunds.push(id); return { refundedCents: 0 } } })
const uploads = await import('../web/app/server/upload-removal.js')
meteor.mock('server/upload-removal', { ...uploads, releaseUploadsOfSlates: async (...args) => { await inside(); return uploads.releaseUploadsOfSlates(...args) } })
const names = await import('../web/app/server/sharing/named-access-meteor.js')
meteor.mock('server/sharing/named-access-meteor', { ...names, namedAccess: { ...names.namedAccess, membershipStarting: async (...args) => { await joining(); return names.namedAccess.membershipStarting(...args) } } })
const { leaveGoneTeams } = await import('../web/app/server/methods/organizations.js')
await import('../web/app/server/teams/meteor.js')
const { DELETING_FRESH_MS, takeDeletion, whileItStands } = await import('../web/app/server/teams/deleting-mark.mjs')
const { putOutOfTeam } = await import('../web/app/server/teams/gone-teams.mjs')
const { joinUpdate, memberSelector } = await import('../web/app/server/teams/memberships.mjs')
const { db } = meteor

const as = (userId) => ({ userId, connection: { id: userId, clientAddress: '127.0.0.1', httpHeaders: {} } })
const press = () => meteor.call('organizations.deleteTeam', as('olga'), 'T')
const accept = () => meteor.call('teams.accept', as('gus'), 'inv')
const gus = () => db.users.findOne({ _id: 'gus' })
const team = () => db.organizations.findOne({ _id: 'T' })
const GONE = { error: 'invitation-gone', reason: 'This invitation is no longer open. Ask the team admin to invite you again.' }
const inTeams = async () => { const { orgId = null, teams = [] } = await gus(); return [orgId, teams.map((one) => one.orgId)] }
const gate = () => { let open; const until = new Promise((resolve) => { open = resolve }); waiting.push(open); return { open, until } }
const waiting = []
afterEach(() => { for (const open of waiting.splice(0)) open() })

beforeEach(async () => {
  meteor.resetDb()
  process.env.SLATEBOX_MULTI_TEAM = '1'
  atRefund = async () => {}; inside = async () => {}; joining = async () => {}
  refunds.length = 0
  await db.users.insertMany([
    { _id: 'olga', orgId: 'T', isOrgOwner: true, teams: [{ orgId: 'T', owner: true }], emails: [{ address: 'olga@example.com', verified: true }] },
    { _id: 'gus', orgId: 'H', isOrgOwner: true, teams: [{ orgId: 'H', owner: true }], emails: [{ address: 'gus@example.com', verified: true }] },
  ])
  await db.organizations.insertMany([{ _id: 'T', name: 'Printers Guild' }, { _id: 'H', name: 'Home' }])
  await db.slates.insertMany([{ _id: 'plan', shareId: 'plan', userId: 'olga', orgId: 'T', options: { name: 'Plan' } }, { _id: 'own', shareId: 'own', userId: 'gus', orgId: 'H', options: { name: 'Own' } }])
  await db.teamInvitations.insertOne({ _id: 'inv', orgId: 'T', userId: 'gus', status: 'pending', createdAt: new Date(), expiresAt: new Date(Date.now() + 86400_000) })
})

test('accepted while its deletion has begun and nothing is gone yet: refused, and the deletion goes on', async () => {
  let heard
  atRefund = async () => { heard = await accept().then(() => 'joined', (error) => error) }
  assert.equal((await press()).success, true)
  assert.deepEqual({ error: heard.error, reason: heard.reason }, GONE)
  assert.deepEqual([await team(), await inTeams()], [null, ['H', ['H']]])
})

test('the invitation was read before, and the team is gone when the membership would be written: refused', async () => {
  joining = async () => { joining = async () => {}; assert.equal((await press()).success, true) }
  await assert.rejects(accept(), GONE)
  assert.deepEqual([await team(), await inTeams()], [null, ['H', ['H']]])
})

test('... and while the deletion is in its middle: refused too, also when its server stopped there', async () => {
  const half = gate(), there = gate()
  inside = async () => { there.open(); await half.until }
  let deletion
  joining = async () => { joining = async () => {}; deletion = press(); await there.until }
  await assert.rejects(accept(), GONE)
  half.open()
  assert.equal((await deletion).success, true)
  assert.deepEqual(await inTeams(), ['H', ['H']])
  // begun, and nobody is at it any more: it is still to be finished, and takes nobody in
  await db.organizations.insertOne({ _id: 'T', name: 'Printers Guild', deletionBegunAt: new Date(0), deletingAt: new Date(0) })
  await db.teamInvitations.updateOne({ _id: 'inv' }, { $set: { status: 'pending' } })
  await assert.rejects(accept(), GONE)
  assert.deepEqual(await inTeams(), ['H', ['H']])
})

test('accepted just before the deletion takes its turn: they are in, and nothing of the team goes', async () => {
  // between the first look at who is in the team and the mark
  const { updateOne } = db.organizations
  db.organizations.updateOne = async (selector, change, ...rest) => {
    if (change.$set?.deletingBy) { db.organizations.updateOne = updateOne; await accept() }
    return updateOne.call(db.organizations, selector, change, ...rest)
  }
  try {
    const out = await press()
    assert.deepEqual([out.success, /^You still have 1 team members/.test(out.reason)], [false, true])
  } finally { db.organizations.updateOne = updateOne }
  const { deletingAt, deletionBegunAt } = await team()
  assert.deepEqual([deletingAt, deletionBegunAt, refunds, await db.slates.countDocuments({ orgId: 'T' })], [undefined, undefined, [], 1])
  assert.deepEqual(await inTeams(), ['H', ['H', 'T']])
})

test('a mark a server left behind before anything went keeps nobody out', async () => {
  await db.organizations.updateOne({ _id: 'T' }, { $set: { deletingAt: new Date(Date.now() - DELETING_FRESH_MS - 1000), deletingBy: 'gone' } })
  assert.deepEqual(await accept(), { orgId: 'T', current: false })
  assert.deepEqual(await inTeams(), ['H', ['H', 'T']])
})

test('whoever came in another way meanwhile is put out with the team\'s end; their slates stay as they are', async () => {
  await db.users.insertOne({ _id: 'nia', emails: [] })
  inside = async () => {
    for (const _id of ['gus', 'nia']) { const { selector, modifier } = joinUpdate(await db.users.findOne({ _id }), { orgId: 'T', via: 'sso' }); await db.users.updateOne(selector, modifier) }
    await db.permissions.insertOne({ _id: 'p', userId: 'nia', orgId: 'T', claimId: 'x' })
    await db.slates.insertOne({ _id: 'new', shareId: 'new', userId: 'nia', orgId: 'T', options: { name: 'New' } })
  }
  assert.equal((await press()).success, true)
  const nia = await db.users.findOne({ _id: 'nia' })
  assert.deepEqual([await inTeams(), nia.orgId, nia.teams, await db.permissions.countDocuments({ userId: 'nia' })], [['H', ['H']], undefined, [], 0])
  assert.deepEqual([(await db.slates.findOne({ _id: 'new' }))?.userId, (await db.slates.findOne({ _id: 'own' })).orgId], ['nia', 'H'])
})

test('people in a team deleted before are put out by the job, whichever way they came, never out of one that stands or that this server did not delete', async () => {
  const T = { orgId: 'T', owner: false }
  await db.organizations.deleteOne({ _id: 'T' })
  await db.organizations.insertOne({ _id: 'S', name: 'Stands' })
  await db.users.deleteMany({})
  await db.users.insertMany([
    { _id: 'olga', orgId: 'T', isOrgOwner: true, teams: [{ orgId: 'T', owner: true }] },
    { _id: 'gus', orgId: 'T', isOrgOwner: false, teams: [{ orgId: 'H', owner: true }, T] },
    { _id: 'nia', orgId: 'T', isOrgOwner: false, teams: [T] },
    { _id: 'sam', orgId: 'S', teams: [{ orgId: 'S' }, { orgId: 'X' }] },
  ])
  await db.slates.insertOne({ _id: 'new', shareId: 'new', userId: 'nia', orgId: 'T', options: { name: 'New' } })
  const slates = await db.slates.find({}).toArray()
  assert.equal(await leaveGoneTeams(), 0, 'without the line in the activity log nothing is guessed')
  await db.auditEvents.insertOne({ _id: 'a', scope: 'T', seq: 1, action: 'team.deleted', at: new Date() })
  // (a line of its own on a team that stands changes nothing)
  await db.auditEvents.insertMany([{ _id: 'b', scope: 'S', seq: 1, action: 'team.deleted', at: new Date() }, { _id: 'c', scope: 'X', seq: 1, action: 'team.created', at: new Date() }])
  assert.equal(await leaveGoneTeams(), 2)
  assert.deepEqual(await inTeams(), ['H', ['H']])
  assert.equal((await gus()).isOrgOwner, true)
  assert.deepEqual([(await db.users.findOne({ _id: 'nia' })).orgId, (await db.users.findOne({ _id: 'nia' })).teams], [undefined, []])
  assert.equal((await db.users.findOne({ _id: 'olga' })).orgId, 'T', 'its owner finishes it by deleting it again')
  assert.deepEqual((await db.users.findOne({ _id: 'sam' })).teams.map((one) => one.orgId), ['S', 'X'])
  assert.deepEqual(await db.slates.find({}).toArray(), slates)
  assert.equal(await leaveGoneTeams(), 0)
})

test('... also when the deletion had withdrawn the invitation they were just accepting', async () => {
  await db.organizations.deleteOne({ _id: 'T' })
  await db.users.deleteMany({})
  await db.users.insertOne({ _id: 'nia', orgId: 'T', isOrgOwner: false, teams: [{ orgId: 'T', owner: false }] })
  await db.teamInvitations.deleteMany({})
  await db.teamInvitations.insertOne({ _id: 'i', orgId: 'T', userId: 'nia', status: 'withdrawn' })
  assert.equal(await leaveGoneTeams(), 0, 'not without the line in the activity log')
  await db.auditEvents.insertOne({ _id: 'a', scope: 'T', seq: 1, action: 'team.deleted', at: new Date() })
  assert.equal(await leaveGoneTeams(), 1)
  assert.deepEqual((await db.users.findOne({ _id: 'nia' })).teams, [])
})

test('200 times at the same moment on a real database: never a member of a team that is gone', { skip: replicaSetUnavailable('SLATEBOX_JOIN_MONGO_PORT') }, async () => {
  const { client, close } = await openReplicaSet('SLATEBOX_JOIN_MONGO_PORT')
  const real = client.db(`slatebox_join_${process.pid}`)
  try {
    const [users, organizations] = [real.collection('users'), real.collection('organizations')]
    await Promise.all([users.createIndex({ 'teams.orgId': 1 }), organizations.insertOne({ _id: 'made' })])
    const together = async (work) => { let answer; await client.withSession((session) => session.withTransaction(async () => { answer = await work(session) })); return answer }
    const pause = () => new Promise((resolve) => { setTimeout(resolve, Math.random() * 6) })
    const came = { in: 0, out: 0 }
    for (let i = 0; i < 200; i += 1) {
      const orgId = `T${i}`, _id = `u${i}`
      await Promise.all([organizations.insertOne({ _id: orgId }), users.insertOne({ _id })])
      const join = async () => { await pause(); const { selector, modifier } = joinUpdate({ _id }, { orgId, via: 'invite' }); return whileItStands({ organizations, together }, orgId, (session) => users.updateOne(selector, modifier, { session })) }
      // the deletion's own order: its turn, who is in it, then the end
      const remove = async () => {
        await pause()
        assert.ok(await takeDeletion(organizations, orgId))
        if (await users.countDocuments(memberSelector(orgId))) return false
        await pause()
        await together(async (session) => { await organizations.deleteOne({ _id: orgId }, { session }); assert.deepEqual(await putOutOfTeam(users, orgId, { session }), []) })
        return true
      }
      const [joined, removed] = await Promise.all([join(), remove()])
      const member = await users.countDocuments(memberSelector(orgId))
      assert.deepEqual([Boolean(joined?.matchedCount), member, Boolean(await organizations.findOne({ _id: orgId }))], removed ? [false, 0, false] : [true, 1, true], `try ${i}`)
      came[removed ? 'out' : 'in'] += 1
    }
    assert.ok(came.in > 10 && came.out > 10, `both ways were met: ${JSON.stringify(came)}`)
  } finally { await real.dropDatabase().catch(() => {}); await close() }
})
