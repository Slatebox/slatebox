// However an account goes, the copies of emails sent to its addresses go with it, and so does what the growth funnel and
// the tips kept for it. Each way out runs as Meteor runs it, over the in-memory database, with the real outbox, growth
// and tips code; only payments and vendors are stand-ins.
// Run: node --import ./scripts/one-engine.mjs --test scripts/account-goes-with-mail.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

process.env.SLATEBOX_KEY_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64')
const noop = async () => {}
const business = await import('../web/app/server/methods/business.js')
meteor.mock('server/methods/business', { ...business, membersChanged() {}, endBusinessForRemoval: noop })
const wallet = await import('../web/app/server/methods/wallet.js')
meteor.mock('server/methods/wallet', { ...wallet, refundBalance: noop })
meteor.mock('server/integrations/meteor', { removeIntegrationsOfAccount: noop })
await import('../web/app/server/account-data/meteor.js')
await import('../web/app/server/email/outbox-meteor.js')
await import('../web/app/server/methods/users.js')
await import('../web/app/server/methods/organizations.js')
await import('../web/app/server/methods/team-member-slates.js')
// learn/meteor.js says how in the app (learn-certificate-erase.test.mjs); nobody here has a certificate
;(await import('../web/app/server/learn/student-certificates.mjs')).setCertificateEraser(async () => {})
const { removeAccountRows } = await import('../web/app/server/methods/account-rows.js')
const { createSignupKeys } = await import('../web/app/server/growth/signup-keys.mjs')
const { db } = meteor

const keyOf = (address) => createSignupKeys(Buffer.alloc(32, 7))({ emails: [{ address }] })[0]
const team = { orgId: 'team1' }
const person = (_id, addresses, more = {}) => ({ _id, emails: addresses.map((address) => ({ address, verified: true })), profile: { firstName: _id }, ...more })
const connection = { id: 'page', clientAddress: '127.0.0.1', httpHeaders: {} }
const left = async (name) => (await db[name].find({}).toArray()).map((row) => row._id).sort()

const WAYS = {
  'their own delete': { more: {}, go: () => meteor.call('users.delete', { userId: 'sam', connection }) },
  // (removing someone from a team deletes only an account the invitation made, nobody ever signed in to and that owns nothing)
  'an admin removes an invitation never accepted': { more: { orgId: 'team1', teams: [team], emails: [{ address: 'Sam@Example.com', verified: false }, { address: 'sam@work.example', verified: false }], neverUsed: { madeBy: 'invitation', orgId: 'team1', at: new Date(0) } }, go: () => meteor.call('organizations.removeMember', { userId: 'boss' }, 'sam', { teamId: 'team1' }) },
  // deleting the team keeps the account (1224); its own delete afterwards takes the copies
  'their team is deleted, then their own delete': { more: { orgId: 'team1', isOrgOwner: true, teams: [{ ...team, owner: true }] }, alone: true, go: async () => {
    assert.equal((await meteor.call('organizations.deleteTeam', { userId: 'sam', connection }, 'team1')).teamOnly, true)
    assert.ok(await db.users.findOne({ _id: 'sam' }), 'the account stays with the team gone')
    return meteor.call('users.delete', { userId: 'sam', connection })
  } },
}

async function world({ more, alone }) {
  await db.users.insertMany([person('sam', ['Sam@Example.com', 'sam@work.example'], more), person('other', ['other@example.com']),
    ...(alone ? [] : [person('boss', ['boss@example.com'], { orgId: 'team1', isOrgOwner: true, teams: [{ ...team, owner: true }] })])])
  await db.organizations.insertOne({ _id: 'team1', name: 'Biology' })
  if (!alone) await db.permissions.insertOne({ _id: 'p', userId: 'boss', orgId: 'team1', claimId: 'admin' })
  await db.outboundMail.insertMany([
    { _id: 'linked', userId: 'sam', recipientKey: keyOf('an-older-address@example.com') },
    { _id: 'invitation', userId: null, recipientKey: keyOf('sam@example.com') },
    { _id: 'second-address', userId: null, recipientKey: keyOf('sam@work.example') },
    { _id: 'others', userId: 'other', recipientKey: keyOf('other@example.com') },
    // sent while the address belonged to someone else's account: theirs, not this one's
    { _id: 'others-then', userId: 'other', recipientKey: keyOf('sam@work.example') },
    { _id: 'nobodys', userId: null, recipientKey: keyOf('stranger@example.com') },
  ])
  await db.growthPeople.insertMany([{ _id: 'sam' }, { _id: 'other' }, { _id: 'sams-guest', handedOverTo: 'sam' }])
  await db.personalizedTips.insertMany([{ _id: 'sam' }, { _id: 'other' }])
  await db.projectArrivals.insertMany([{ _id: 'sam_p', userId: 'sam', projectId: 'p' }, { _id: 'other_p', userId: 'other', projectId: 'p' }])
}
beforeEach(() => meteor.resetDb())

for (const [name, way] of Object.entries(WAYS)) {
  test(`${name}: the copies of emails to every address of theirs go, nobody else's`, async () => {
    await world(way)
    await way.go()
    assert.equal(await db.users.findOne({ _id: 'sam' }), null)
    assert.deepEqual(await left('outboundMail'), ['nobodys', 'others', 'others-then'])
  })
  test(`${name}: how they found us and their tips go, nobody else's`, async () => {
    await world(way)
    await way.go()
    assert.equal(await db.users.findOne({ _id: 'sam' }), null)
    assert.deepEqual([await left('growthPeople'), await left('personalizedTips')], [['other'], ['other']])
  })
}

for (const [name, way] of Object.entries(WAYS)) {
  test(`${name}: which projects they opened by a link goes, nobody else's`, async () => {
    await world(way)
    await way.go()
    assert.equal(await db.users.findOne({ _id: 'sam' }), null)
    assert.deepEqual(await left('projectArrivals'), ['other_p'])
  })
}

// What a removed member wrote in a chat stays (how: { chatStays }); a student, an empty account merged away and the other
// ways say nothing. None of it is about the emails, how they found us or the tips: those go either way.
for (const how of [undefined, { chatStays: true }]) {
  test(`the account's rows removed (${how ? 'a member removed' : 'a student, and every other way'}): emails, how they found us and tips go`, async () => {
    await world(WAYS['their own delete'])
    await removeAccountRows('sam', how)
    assert.ok(await db.users.findOne({ _id: 'sam' }), 'the account itself goes after this step')
    assert.deepEqual([await left('outboundMail'), await left('growthPeople'), await left('personalizedTips')], [['nobodys', 'others', 'others-then'], ['other'], ['other']])
    assert.deepEqual(await db.accountLeftovers.find({}).toArray(), [], 'every step finished')
  })
}

for (const [what, teams] of [['in another team too', [team, { orgId: 'team2' }]], ['in this team only', [team]]]) {
  test(`a member ${what} keeps their account, and everything kept for it`, async () => {
    await world({ more: { orgId: 'team1', teams } })
    await meteor.call('organizations.removeMember', { userId: 'boss' }, 'sam', { teamId: 'team1' })
    assert.ok(await db.users.findOne({ _id: 'sam' }))
    assert.equal((await left('outboundMail')).length, 6)
    assert.deepEqual([await left('growthPeople'), await left('personalizedTips')], [['other', 'sam', 'sams-guest'], ['other', 'sam']])
  })
}

test('a student removed by the roster, and an empty account merged away: both steps, while the account can still be read', () => {
  const read = (path) => readFileSync(new URL(`../web/app/server/${path}`, import.meta.url), 'utf8')
  const connect = read('social-signin/connect.js')
  const merged = connect.slice(connect.indexOf('async function removeEmptyAccount'), connect.indexOf('export const connectCore'))
  for (const [text, last] of [[read('roster/student-removal.mjs'), 'await removeUser(userId)'], [merged, 'await Meteor.users.removeAsync({ _id: userId })']]) {
    for (const step of ['await removeAccountRows(userId)', 'await forgetGrowthOf(userId)', 'personGone(userId)']) assert.ok(text.indexOf(step) > 0 && text.indexOf(step) < text.indexOf(last), step)
  }
  assert.match(read('methods/account-rows.js'), /await removalHooks\.accountRemoved\(userId, how\)/)
})
