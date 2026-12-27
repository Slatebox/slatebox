// Someone is removed from a team, on a real server.
//   npm run test:removed-slates:live -- <the folder of the built app>
// SLATEBOX_LIVE_UNKNOWN: the fields to try on an older build (its answer to slatesTo, 2026-12-24: refused, nothing changed);
// run with --test-name-pattern 'does not know' there, the other cases are about this version.
//
// While a new version replaces the old one, a new page can still reach an old server, where a removal deletes the person's
// slates. The page sends back what it showed, and a server that is told something it does not know removes nothing.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { createRequire } from 'node:module'
import { appUrl, closeAll, errorOf, onThisMachine, registeredUser } from './ddp-client.mjs'
import { findDriver } from './rooms-mongo.mjs'

const url = appUrl(), mongoUrl = process.env.SLATEBOX_LIVE_MONGO_URL
const live = { skip: (!url || !mongoUrl) && 'NOT RUN: needs a built app (npm run test:removed-slates:live -- <folder>)' }
const hex = (n) => randomBytes(n).toString('hex').slice(0, n)
let mongo, db

before(async () => {
  if (live.skip) return
  onThisMachine(url)
  const { MongoClient } = createRequire(import.meta.url)(findDriver())
  mongo = await new MongoClient(mongoUrl).connect()
  db = mongo.db()
})
after(async () => { closeAll(); await mongo?.close() })

/** A team with its owner and one member who owns `count` private slates in it, saved the way the canvas saves them. */
async function teamOf(count) {
  const owner = await registeredUser('owner'), member = await registeredUser('member')
  const orgId = await owner.call('organizations.create', { name: 'Removal team', createdByUserId: owner.userId })
  await db.collection('users').updateOne({ _id: member.userId }, { $set: { orgId, isOrgOwner: false, teams: [{ orgId, owner: false, joinedAt: new Date(), via: 'invite' }] } })
  const shareIds = []
  for (let i = 0; i < count; i += 1) {
    const id = hex(12), shareId = hex(10)
    await member.call('slates.update', { slate: { shareId, options: { id, name: `plan ${i}`, isPublic: false, isPrivate: true, isUnlisted: false },
      nodes: [{ options: { id: 'n', text: 'a note', xPos: 0, yPos: 0, width: 200, height: 80 }, relationships: { associations: [] } }] } })
    shareIds.push(shareId)
  }
  const rows = () => db.collection('slates').find({ shareId: { $in: shareIds } }).project({ shareId: 1, userId: 1, orgId: 1 }).toArray()
  assert.deepEqual((await rows()).map((row) => [row.userId, row.orgId]), shareIds.map(() => [member.userId, orgId]), 'the slates are the member\'s, in the team')
  return { owner, member, orgId, rows, inTeam: async () => (await db.collection('users').findOne({ _id: member.userId })).orgId === orgId }
}

test('a confirmation that says something this server does not know removes nothing', live, async () => {
  const { owner, member, orgId, rows, inTeam } = await teamOf(2)
  const before = await rows()
  const plan = await owner.call('organizations.removalPreview', member.userId, orgId)
  assert.equal(plan.slateCount, 2)
  const shown = { teamId: orgId, slateCount: plan.slateCount, account: plan.account, projectCount: 0 }
  for (const more of (process.env.SLATEBOX_LIVE_UNKNOWN || 'fromANewerPage').split(',')) {
    const { value, error } = await errorOf(owner.call('organizations.removeMember', member.userId, { ...shown, [more]: owner.userId }))
    console.log(`  with ${more}: ${error ? `refused, ${JSON.stringify(error.ddp)}` : `ANSWERED ${JSON.stringify(value)}`}`)
    assert.equal(error?.ddp?.error, 400, `${more}: refused as an argument it does not know`)
    assert.equal(await inTeam(), true, `${more}: still in the team`)
    assert.deepEqual(await rows(), before, `${more}: every slate as it was`)
  }
  // the same confirmation without it is what this server does carry out: so the refusal is of the field, and nothing else
  await owner.call('organizations.removeMember', member.userId, shown)
  assert.equal(await inTeam(), false)
  console.log(`  without it: removed; slates left: ${(await rows()).length}, with the owner: ${(await rows()).filter((row) => row.userId === owner.userId).length}`)
})

// The page's Delete of a team calls a name of its own (organizations.deleteTeam) for the same reason: on an older build,
// SLATEBOX_LIVE_UNKNOWN_CALL=organizations.deleteTeam and the same --test-name-pattern.
test('a call this server does not know deletes no team and no account', live, async () => {
  const owner = await registeredUser('alone')
  const orgId = await owner.call('organizations.create', { name: 'Kept team', createdByUserId: owner.userId })
  await owner.call('slates.update', { slate: { shareId: hex(10), options: { id: hex(12), name: 'plan', isPublic: false, isPrivate: true, isUnlisted: false }, nodes: [] } })
  const all = async () => [await db.collection('users').findOne({ _id: owner.userId }, { projection: { orgId: 1, isOrgOwner: 1, teams: 1 } }), await db.collection('organizations').findOne({ _id: orgId }, { projection: { name: 1 } }),
    await db.collection('slates').countDocuments({ userId: owner.userId, orgId })]
  const before = await all()
  assert.deepEqual([before[0]?.orgId, before[1]?.name, before[2]], [orgId, 'Kept team', 1])
  const { error } = await errorOf(owner.call(process.env.SLATEBOX_LIVE_UNKNOWN_CALL || 'organizations.fromANewerPage'))
  assert.equal(error?.ddp?.error, 404, 'a name it does not know')
  assert.deepEqual(await all(), before, 'the account, the team and the slate as they were')
})

/** Many more of the member's slates, each a copy of one the canvas saved, with a link of its own; a third of them in a project. */
async function many(made, count) {
  const [first] = await made.rows()
  const whole = await db.collection('slates').findOne({ _id: first._id })
  const { projectId } = await made.member.call('projects.create', { name: 'Plans' })
  const copies = Array.from({ length: count }, (_, i) => ({ ...whole, _id: hex(17), shareId: hex(10), ...(i % 3 === 0 && { projectId }), options: { ...whole.options, id: hex(12), name: `copy ${i}` } }))
  await db.collection('slates').insertMany(copies)
  await db.collection('slateAccess').insertMany(copies.map((slate) => ({ _id: hex(17), slateId: slate._id, type: 'unlisted', userId: null, owningUserId: made.member.userId, slateAccessPermissionId: 'READ' })))
  return { ids: [first._id, ...copies.map((slate) => slate._id)], projectId }
}

test('their slates and projects go to the owner the preview names, and a record holds which', live, async () => {
  const made = await teamOf(2)
  const { owner, member, orgId } = made
  const plan = await owner.call('organizations.removalPreview', member.userId, orgId)
  assert.equal(plan.slatesTo?.id, owner.userId)
  await owner.call('organizations.removeMember', member.userId, { teamId: orgId, slateCount: 2, account: 'kept', projectCount: 0, slatesTo: plan.slatesTo.id })
  assert.equal(await made.inTeam(), false)
  const rows = await made.rows()
  assert.deepEqual(rows.map((row) => row.userId), [owner.userId, owner.userId])
  const record = await db.collection('teamRemovals').findOne({ orgId, from: member.userId })
  assert.deepEqual([[...record.slateIds].sort(), record.to, record.by, Boolean(record.doneAt)], [rows.map((row) => row._id).sort(), owner.userId, owner.userId, true])
  // the person who was removed: signed in still, and none of them opens or saves for them any more
  for (const { shareId } of rows) {
    const opened = await errorOf(member.call('slates.open', { shareId }))
    assert.equal(Boolean(opened.value?.slateBase), false, 'closed to them')
  }
  // (a new database: the server makes its indexes one by one beside its start, this one among several hundred)
  const expires = async () => (await db.collection('teamRemovals').indexes()).find((one) => one.key.expiresAt)
  const asked = Date.now()
  let expiry = await expires()
  while (!expiry && Date.now() - asked < 90_000) {
    await new Promise((done) => setTimeout(done, 500))
    expiry = await expires()
  }
  console.log(`  the index that ends a record stood ${Date.now() - asked} ms after it was asked for`)
  assert.equal(expiry?.expireAfterSeconds, 0, 'the record goes by itself')
})

test('five hundred slates in one removal', live, async () => {
  const made = await teamOf(1)
  const { owner, member, orgId } = made
  const { ids, projectId } = await many(made, 499)
  const took = async (what, work) => { const at = performance.now(); const value = await work(); console.log(`  ${what}: ${Math.round(performance.now() - at)} ms`); return value }
  const plan = await took('the preview', () => owner.call('organizations.removalPreview', member.userId, orgId))
  assert.deepEqual([plan.slateCount, plan.projects], [500, ['Plans']])
  let running = true
  const asked = []
  const removal = took('the removal', () => owner.call('organizations.removeMember', member.userId, { teamId: orgId, slateCount: 500, account: 'kept', projectCount: 1, slatesTo: owner.userId })).finally(() => { running = false })
  // what the page may ask meanwhile is answered meanwhile
  while (running) {
    const at = performance.now()
    await owner.call('organizations.isMember', member.userId, orgId)
    asked.push(performance.now() - at)
    await new Promise((done) => { setTimeout(done, 200) }) // (that question may be asked 60 times a minute)
  }
  await removal
  console.log(`  another question of the same page meanwhile: ${asked.length} asked, slowest ${Math.round(Math.max(...asked))} ms`)
  assert.equal(await db.collection('slates').countDocuments({ _id: { $in: ids }, userId: owner.userId, formerOwnerId: member.userId }), 500)
  assert.equal(await db.collection('slateAccess').countDocuments({ slateId: { $in: ids }, owningUserId: owner.userId }), 499)
  assert.equal((await db.collection('projects').findOne({ _id: projectId })).ownerId, owner.userId)
  assert.equal((await db.collection('teamRemovals').findOne({ orgId, from: member.userId })).slateIds.length, 500)
})
