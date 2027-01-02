// Deleting a team keeps its owner's account (1224): the team, its balance (refunded), Slatebox Business and the owner's
// slates in it end, as deleteTeamOnly does; the account, its Pro, its own balance and its slates outside the team stay.
// The refund and the end of Business happen once, also when a first try stopped part way and the owner tries again; and
// the account's own Delete account (users.delete) then works. organizations.deleteTeam runs as Meteor runs it, over the
// in-memory database, with Stripe and the wallet stood in for.
// Run: node --import ./scripts/one-engine.mjs --test scripts/team-delete-keeps-account.test.mjs
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

const noop = async () => {}
const paid = []
const cancelled = []
const balances = new Map()
let stopOnce = false
const wallet = await import('../web/app/server/methods/wallet.js')
meteor.mock('server/methods/wallet', {
  ...wallet,
  // what refundBalanceOnce guarantees (wallet-stripe.mjs): what is left goes back, and nothing is left after
  refundBalance: async (walletId) => { const cents = balances.get(walletId) || 0; balances.set(walletId, 0); if (cents) paid.push([walletId, cents]); return { refundedCents: cents } },
  stripeClient: () => ({ subscriptions: { cancel: async (id) => { cancelled.push(id); return { id, status: 'canceled' } } } }),
})
const recorder = await import('../web/app/server/audit/recorder.mjs')
meteor.mock('server/audit/recorder', { ...recorder, audit: { ...recorder.audit, record: noop } })
const uploads = await import('../web/app/server/upload-removal.js')
// a first try that stops part way: after the refund and the end of Business, before anything is removed
meteor.mock('server/upload-removal', { ...uploads, releaseUploadsOfSlates: async (...args) => { if (stopOnce) { stopOnce = false; throw new Error('stopped') } return uploads.releaseUploadsOfSlates(...args) } })
await import('../web/app/server/methods/organizations.js')
await import('../web/app/server/methods/users.js')
// learn/meteor.js says how in the app (learn-certificate-erase.test.mjs); nobody here has a certificate
;(await import('../web/app/server/learn/student-certificates.mjs')).setCertificateEraser(async () => {})
const { db } = meteor

const as = (userId) => ({ userId, connection: { id: 'c', clientAddress: '127.0.0.1', httpHeaders: {} } })
const ids = async (name, query = {}) => (await db[name].find(query).toArray()).map((row) => row._id).sort()

beforeEach(async () => {
  meteor.resetDb()
  paid.length = 0
  cancelled.length = 0
  balances.clear()
  stopOnce = false
  await db.users.insertOne({ _id: 'olga', orgId: 'T', isOrgOwner: true, teams: [{ orgId: 'T', owner: true }], emails: [{ address: 'olga@example.com', verified: true }],
    profile: { firstName: 'Olga' }, pro: { subscriptionId: 'sub_pro', status: 'active' }, services: { password: { bcrypt: 'x' } } })
  await db.organizations.insertOne({ _id: 'T', name: 'Printers Guild', ownerId: 'olga', business: { source: 'stripe', subscriptionId: 'sub_biz', stripeStatus: 'active' } })
  await db.permissions.insertOne({ _id: 'p', userId: 'olga', orgId: 'T', claimId: 'admin' })
  await db.slates.insertMany([
    { _id: 'in-team', shareId: 'in-team', userId: 'olga', orgId: 'T', options: { name: 'Plan', isPrivate: false } },
    { _id: 'in-team-private', shareId: 'in-team-private', userId: 'olga', orgId: 'T', options: { name: 'Draft', isPrivate: true } },
    { _id: 'outside', shareId: 'outside', userId: 'olga', options: { name: 'Mine alone' } },
  ])
  balances.set('org:T', 1500)
  balances.set('user:olga', 700)
})

test('the only team of its owner: the team, Business, its balance and their slates in it go; the account and the rest stay', async () => {
  const answer = await meteor.call('organizations.deleteTeam', as('olga'), 'T')
  assert.deepEqual(answer, { success: true, teamOnly: true, reason: 'The team and your slates in it are removed. Your account stays. To delete it too, open Profile and choose Delete account.' })
  const olga = await db.users.findOne({ _id: 'olga' })
  assert.ok(olga, 'the account stays')
  assert.deepEqual([olga.orgId, olga.isOrgOwner, olga.teams], [undefined, undefined, []], 'in no team now')
  assert.deepEqual(olga.pro, { subscriptionId: 'sub_pro', status: 'active' }, 'their Pro stays')
  assert.equal(await db.organizations.findOne({ _id: 'T' }), null)
  assert.deepEqual(await ids('slates'), ['outside'], 'their slates in it go, private ones too; the one outside stays')
  assert.deepEqual(await ids('permissions', { orgId: 'T' }), [], 'their roles in it end')
  assert.deepEqual(paid, [['org:T', 1500]], 'the team\'s balance back to the card; their own stays')
  assert.equal(balances.get('user:olga'), 700)
  assert.deepEqual(cancelled, ['sub_biz'], 'Business ends; Pro never')
})

test('stopped part way, then tried again: the refund and the end of Business happen once', async () => {
  stopOnce = true
  await assert.rejects(meteor.call('organizations.deleteTeam', as('olga'), 'T'), /stopped/)
  assert.ok(await db.organizations.findOne({ _id: 'T' }), 'the team is still there')
  assert.ok((await db.organizations.findOne({ _id: 'T' })).business.endedForRemovalAt, 'Business ended, and written down')
  const again = await meteor.call('organizations.getCancellationImplications', as('olga'))
  assert.deepEqual(again.ends, { balance: false, business: false }, 'the window no longer says either will happen')
  assert.equal((await meteor.call('organizations.deleteTeam', as('olga'), 'T')).success, true)
  assert.deepEqual(paid, [['org:T', 1500]], 'refunded once')
  assert.deepEqual(cancelled, ['sub_biz'], 'ended once')
  assert.ok(await db.users.findOne({ _id: 'olga' }))
})

test('stopped between the last two writes, the account out of the team and the team itself: the owner\'s next try finishes it', async (t) => {
  // as Mongo does: what a transaction wrote is gone when it fails (the stand-in's only runs its work)
  const client = meteor.MongoInternals.defaultRemoteCollectionDriver().mongo.client
  const { withSession } = client
  client.withSession = async (work) => {
    const before = [await db.users.find({}).toArray(), await db.organizations.find({}).toArray()].map((rows) => structuredClone(rows))
    try { return await work({ withTransaction: (run) => run() }) } catch (error) {
      for (const [name, rows] of [['users', before[0]], ['organizations', before[1]]]) { await db[name].deleteMany({}); if (rows.length) await db[name].insertMany(rows) }
      throw error
    }
  }
  // whichever of the two comes second fails, once
  const { users, organizations } = db
  const real = { updateOne: users.updateOne, deleteOne: organizations.deleteOne, deleteMany: organizations.deleteMany }
  let ended = 0, stopped = false
  const second = () => { ended += 1; if (ended === 2) { stopped = true; throw new Error('the server stopped') } }
  users.updateOne = async function (query, change, ...rest) { if (JSON.stringify(change).includes('isOrgOwner')) second(); return real.updateOne.call(this, query, change, ...rest) }
  organizations.deleteOne = async function (...args) { second(); return real.deleteOne.apply(this, args) }
  organizations.deleteMany = async function (...args) { second(); return real.deleteMany.apply(this, args) }
  const back = () => { client.withSession = withSession; users.updateOne = real.updateOne; organizations.deleteOne = real.deleteOne; organizations.deleteMany = real.deleteMany }
  t.after(back)
  await assert.rejects(meteor.call('organizations.deleteTeam', as('olga'), 'T'))
  assert.equal(stopped, true, 'it stopped between the two')
  const olga = await db.users.findOne({ _id: 'olga' })
  assert.deepEqual([olga.orgId, olga.isOrgOwner, Boolean(await db.organizations.findOne({ _id: 'T' }))], ['T', true, true], 'never a team that nobody owns any more')
  back()
  assert.equal((await meteor.call('organizations.deleteTeam', as('olga'), 'T')).success, true)
  assert.deepEqual([await db.organizations.findOne({ _id: 'T' }), (await db.users.findOne({ _id: 'olga' })).orgId], [null, undefined])
})

test('while another write holds the team, the last step is run again after a pause: nothing twice, and it ends', async (t) => {
  const client = meteor.MongoInternals.defaultRemoteCollectionDriver().mongo.client
  const { withSession } = client
  const starts = [], given = []
  // as Mongo's driver does: a write conflict runs the work again, in the same session
  client.withSession = async (work) => {
    const session = { async withTransaction(run) { for (;;) { try { return await run() } catch (error) { if (error.message !== 'WriteConflict') throw error } } } }
    return work(session)
  }
  const { deleteOne } = db.organizations
  db.organizations.deleteOne = async function (query, options) {
    starts.push(Date.now()); given.push(Boolean(options?.session))
    if (starts.length <= 4) throw new Error('WriteConflict')
    return deleteOne.call(this, query, options)
  }
  t.after(() => { client.withSession = withSession; db.organizations.deleteOne = deleteOne })
  assert.equal((await meteor.call('organizations.deleteTeam', as('olga'), 'T')).success, true)
  assert.deepEqual(given, [true, true, true, true, true], 'five tries, each in the transaction')
  assert.ok(starts[4] - starts[0] >= 300, `a pause that grows, not a spin (${starts[4] - starts[0]} ms)`)
  const olga = await db.users.findOne({ _id: 'olga' })
  assert.deepEqual([await db.organizations.findOne({ _id: 'T' }), olga.orgId, olga.teams], [null, undefined, []])
  assert.deepEqual(paid, [['org:T', 1500]], 'the balance went back once')
})

test('the account goes only by its own Delete account in Profile, which works once the team is gone', async () => {
  assert.equal(await meteor.call('users.delete', as('olga')), false, 'never while in a team')
  await meteor.call('organizations.deleteTeam', as('olga'), 'T')
  assert.equal(await meteor.call('users.delete', as('olga')), true)
  assert.equal(await db.users.findOne({ _id: 'olga' }), null)
  assert.deepEqual(await ids('slates'), [], 'and with it the slate outside the team')
  assert.deepEqual(paid, [['org:T', 1500], ['user:olga', 700]], 'their own balance back to the card then')
})

test('in other teams too: the account and those teams stay, and the current team moves to one of them', async () => {
  await db.users.updateOne({ _id: 'olga' }, { $set: { teams: [{ orgId: 'T', owner: true }, { orgId: 'U', owner: false }] } })
  await db.organizations.insertOne({ _id: 'U', name: 'Bakers', ownerId: 'someone' })
  const answer = await meteor.call('organizations.deleteTeam', as('olga'), 'T')
  assert.equal(answer.reason, 'The team and your slates in it are removed. Your account and your other teams stay.')
  const olga = await db.users.findOne({ _id: 'olga' })
  assert.deepEqual([olga.orgId, olga.teams.map((m) => m.orgId)], ['U', ['U']])
})

test('someone else left in the team: nothing is removed, the account least of all', async () => {
  await db.users.insertOne({ _id: 'ben', orgId: 'T', teams: [{ orgId: 'T', owner: false }], emails: [{ address: 'ben@example.com', verified: true }], services: { password: { bcrypt: 'x' } } })
  assert.equal((await meteor.call('organizations.deleteTeam', as('olga'), 'T')).success, false)
  assert.ok(await db.organizations.findOne({ _id: 'T' }))
  assert.deepEqual([paid, cancelled], [[], []])
})

test('Profile tells a team owner the true way: delete the team, the account stays, then Delete account here', async () => {
  const { readFileSync } = await import('node:fs')
  const profile = readFileSync(new URL('../web/app/imports/ui/pages/Profile.jsx', import.meta.url), 'utf8')
  const { accountRemovalWords } = await import('../web/app/imports/ui/components/profile/account-removal-words.mjs')
  for (const canLeave of [false, true]) assert.equal(accountRemovalWords({ orgId: 'T', isOrgOwner: true }, { canLeave }), 'To remove your account: you own this team, so delete it in Team settings first (your account stays), then delete your account here.')
  assert.match(profile, /\{accountRemovalWords\(user, \{ canLeave: canLeaveTeam\(\) \}\)\}/)
  // the Delete account button is there once they are in no team (users.delete's own rule)
  assert.match(profile, /\{user && !user\?\.orgId \? \(/)
})

test('the name before says no team: nothing is deleted, and a page opened before is told to load again', async () => {
  assert.deepEqual(await meteor.call('organizations.delete', as('olga')), { success: false, reason: 'Slatebox was updated while this page was open. Load the page again, then delete the team.' })
  assert.deepEqual([Boolean(await db.organizations.findOne({ _id: 'T' })), await ids('slates'), paid, cancelled], [true, ['in-team', 'in-team-private', 'outside'], [], []])
})

test('a server from before stopped between the team and the account: here it ends as any other, and the account stays', async () => {
  // (it took the team first and the account last: what is left is an owner of a team that is gone)
  await db.organizations.deleteOne({ _id: 'T' })
  await db.slates.deleteMany({ orgId: 'T' })
  assert.equal((await meteor.call('organizations.deleteTeam', as('olga'), 'T')).success, true)
  const olga = await db.users.findOne({ _id: 'olga' })
  assert.deepEqual([olga.orgId, olga.isOrgOwner, olga.teams], [undefined, undefined, []])
  assert.deepEqual(await ids('slates'), ['outside'])
})
