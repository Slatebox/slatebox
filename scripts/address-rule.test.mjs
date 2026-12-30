// What an account can have as its address: the same rule wherever one is made or changed, and accounts from before keep theirs.
// Run: node --import ./scripts/one-engine.mjs --test scripts/address-rule.test.mjs
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor, packages } from './meteor-stubs.mjs'

const { Accounts } = packages['accounts-base'], added = []
Accounts.addEmailAsync = async (id, address) => { added.push(address) }
Accounts.removeEmail = async () => {}
Accounts.setPasswordAsync = async (id) => { await meteor.db.users.updateOne({ _id: id }, { $set: { 'services.password': { bcrypt: 'x' } } }) }
// no mail goes out here: what follows a saved address is not this test's
const instance = await import('../web/app/server/instance/meteor.js')
meteor.mock('server/instance/meteor', { ...instance, verificationMailAvailable: () => false, enrollmentMailAvailable: () => false })
const { CONFIRM_REFUSALS, isAddress } = await import('../web/app/imports/api/common/confirm-address.mjs')
const { isValidEmail } = await import('../web/app/imports/ui/common/guestRegistration.mjs')
// as Meteor makes an account, with the app's own onCreateUser
Accounts.createUserAsync = async ({ email, username, ...options }) => {
  const user = onCreateUser({ email, username, ...options }, { _id: 'made', services: {}, ...(username && { username }), ...(email && { emails: [{ address: email, verified: false }] }) })
  await meteor.db.users.insertOne(user)
  return user._id
}
const { createTrustedUser, onCreateUser } = await import('../web/app/server/common/accounts.js')
const { createAccountMaker } = await import('../web/app/server/roster/make-account.mjs')
const { deliverTeamInvitations } = await import('../web/app/server/methods/team-invitations.mjs')
await import('../web/app/server/methods/users.js')
const { db } = meteor
const SAID = CONFIRM_REFUSALS['email-invalid'], GUEST = 'guest-abc@anonymous.slatebox.invalid'
const most = `${'a'.repeat(64)}@${'b'.repeat(185)}.com`, long = `a${most}`
const NONE = [long, `${'x'.repeat(1_000_000)}@example.com`, 'no address', 'rosa@', '@example.com', 'rosa@school', 'rosa @example.com', 'a@b@example.com', '<b>rosa</b>']

beforeEach(async () => {
  meteor.resetDb(); added.length = 0
  await db.organizations.insertOne({ _id: 'A', name: 'Printers Guild' })
  await db.users.insertMany([
    { _id: 'guest', isAnonymous: true, emails: [{ address: GUEST, verified: false }], services: {}, profile: {} },
    { _id: 'manager', orgId: 'A', emails: [{ address: 'm@example.com', verified: true }], services: { password: { bcrypt: 'x' } } },
    { _id: 'old', orgId: 'A', emails: [{ address: 'someone at home', verified: false }], services: { password: { bcrypt: 'x' } }, profile: { firstName: 'Ida' } },
  ])
  await db.permissions.insertOne({ _id: 'p', userId: 'manager', orgId: 'A', claimId: 'canEditUsers' })
})

test('254 characters are the most, and the form says so before anything is sent', () => {
  assert.equal(most.length, 254)
  for (const good of [most, 'rosa@example.com', 'rosa+class@school.k12.mn.us', 'jörg@müller.de', GUEST]) assert.deepEqual([isAddress(good), isValidEmail(` ${good} `)], [true, true], good)
  for (const none of NONE) assert.deepEqual([isAddress(none), isValidEmail(none)], [false, false], none.slice(0, 40))
  for (const odd of [undefined, null, 5, {}, ['rosa@example.com']]) assert.equal(isAddress(odd), false)
})

test('no new account is made for text that is no address; one without an address is made as before', () => {
  const make = (options) => onCreateUser(options, { _id: 'new', services: {} })
  for (const none of NONE) assert.throws(() => make({ email: none, password: 'x' }), { error: 'email-invalid', reason: SAID }, none.slice(0, 40))
  assert.equal(make({ email: 'rosa@example.com' })._id, 'new')
  assert.equal(make({ profile: { firstName: 'Rosa' } }).profile.firstName, 'Rosa')
})

test('a guest who saves their work with no address stays a guest, with nothing changed', async () => {
  const before = await db.users.findOne({ _id: 'guest' })
  for (const none of [long, 'no address']) {
    await assert.rejects(meteor.call('users.identify', { userId: 'guest' }, { email: none, password: 'long enough' }), { error: 'email-invalid', reason: SAID })
    assert.deepEqual(await db.users.findOne({ _id: 'guest' }), before)
  }
  await meteor.call('users.identify', { userId: 'guest' }, { email: 'rosa@example.com', password: 'long enough' })
  const saved = await db.users.findOne({ _id: 'guest' })
  assert.deepEqual([saved.isAnonymous, saved.emails[0].address], [false, 'rosa@example.com'])
})

test('a team\'s change of somebody\'s address keeps to it; an account from before keeps what it has and still changes its name', async () => {
  const change = (more) => meteor.call('users.update', { userId: 'manager' }, { userId: 'old', ...more })
  assert.equal(await change({ email: long }), SAID)
  assert.equal(await change({ email: 'no address' }), SAID)
  assert.deepEqual(added, [])
  await change({ email: 'ida@example.com' })
  assert.deepEqual(added, ['ida@example.com'])
  await meteor.call('users.update', { userId: 'old' }, { userId: 'old', firstName: 'Edda' })
  const old = await db.users.findOne({ _id: 'old' })
  assert.deepEqual([old.profile.firstName, old.emails[0].address], ['Edda', 'someone at home'])
})

test('a school\'s list with an address no account can have: that person\'s account has none, and is found again', async () => {
  let n = 0
  const make = createAccountMaker({ create: createTrustedUser, users: db.users, username: () => `class-${n += 1}` })
  for (const [id, email] of [['t1', 'jlee@mvsd'], ['t2', long], ['t3', null], ['t4', 'tia@school.test']]) {
    assert.equal(await make({ id, first: 'Jo', last: 'Lee', email, classroom: null }), id)
    const made = await db.users.findOne({ _id: id })
    assert.deepEqual([made.emails?.[0]?.address ?? null, Boolean(made.username), made.createdByRoster], [id === 't4' ? email : null, id !== 't4', true], id)
  }
})

test('a name in place of an address is the server\'s to give, never the browser\'s', () => {
  for (const options of [{ username: 'rosa' }, { username: 'x'.repeat(100_000) }, { username: 'rosa', email: 'rosa@example.com' }]) assert.throws(() => onCreateUser(options, { _id: 'new', services: {} }), { error: 'email-invalid' })
})

test('one wrong address among the invitations: nobody is made, nobody is written to', async () => {
  const did = [], io = { error: (code, message) => Object.assign(new Error(message), { code }), mailAvailable: () => true, byEmail: async () => null, byTeamId: async () => null, create: async () => { did.push('made'); return 'm' }, send: async () => { did.push('sent') }, markSent: async () => {} }
  const invite = (email) => ({ email, firstName: 'A', lastName: 'B' })
  await assert.rejects(deliverTeamInvitations({ org: { _id: 'A' }, invites: [invite('one@example.com'), invite(long), invite('three@example.com')], io }), { code: 'invalid-invitation' })
  assert.deepEqual(did, [])
})
