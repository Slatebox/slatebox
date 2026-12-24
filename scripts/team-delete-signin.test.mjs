// Deleting a team ends its sign-in (1224): the owner's link to the team's own single sign-on ends first, as leaving
// and a removal end it, and the team's sign-in ends with the team: its connections, their domain claims, its directory
// tokens and its waiting invitations. Proved through the real sign-in: the server's own validateLoginAttempt rule (sso/
// index.js, loginRefusal with its break-glass check), the emailed link's check (teamSsoOnly) and Google's
// (socialSignInRefusal), for an owner in this one team and one in two. organizations.delete runs as Meteor runs it.
// Run: node --import ./scripts/one-engine.mjs --test scripts/team-delete-signin.test.mjs
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor, packages } from './meteor-stubs.mjs'

const noop = async () => {}
// the sign-in rule the server registers (Accounts.validateLoginAttempt), kept to be asked as Meteor asks it
const loginRules = []
packages['accounts-base'].Accounts.validateLoginAttempt = (fn) => { loginRules.push(fn); return { stop() {} } }
const wallet = await import('../web/app/server/methods/wallet.js')
meteor.mock('server/methods/wallet', { ...wallet, refundBalance: async () => ({ refundedCents: 0 }) })
const recorder = await import('../web/app/server/audit/recorder.mjs')
meteor.mock('server/audit/recorder', { ...recorder, audit: { ...recorder.audit, record: noop } })
const { teamSsoOnly, socialSignInRefusal } = await import('../web/app/server/sso/index.js')
await import('../web/app/server/methods/organizations.js')
await import('../web/app/server/methods/users.js')
const { db } = meteor

const as = (userId) => ({ userId, connection: { id: 'c', clientAddress: '127.0.0.1', httpHeaders: {} } })
const person = async (id) => db.users.findOne({ _id: id })
/** → null when Meteor's sign-in lets this attempt in, else the refusal */
async function signIn(attempt) {
  try {
    for (const rule of loginRules) await rule({ allowed: true, ...attempt })
    return null
  } catch (error) {
    return error.reason || error.message
  }
}
const ways = (user) => Promise.all([
  signIn({ type: 'password', methodName: 'login', user }),
  signIn({ type: 'password', methodName: 'resetPassword', user }),
  signIn({ type: 'passkey', methodName: 'login', user }),
  socialSignInRefusal(user),
  teamSsoOnly(user),
])

beforeEach(async () => {
  meteor.resetDb()
  const linked = (connectionId) => ({ sso: { connectionId, issuer: `sso:${connectionId}`, subject: 'sub' }, password: { bcrypt: 'x' } })
  await db.users.insertMany([
    { _id: 'olga', orgId: 'T', isOrgOwner: true, teams: [{ orgId: 'T', owner: true }], emails: [{ address: 'olga@printers.example', verified: true }], profile: { firstName: 'Olga' }, services: linked('conn-T') },
    { _id: 'otto', orgId: 'U', isOrgOwner: true, teams: [{ orgId: 'U', owner: true }, { orgId: 'H' }], emails: [{ address: 'otto@umbrella.example', verified: true }], profile: { firstName: 'Otto' }, services: linked('conn-U') },
    { _id: 'hana', orgId: 'H', isOrgOwner: true, teams: [{ orgId: 'H', owner: true }], emails: [{ address: 'hana@home.example', verified: true }], profile: { firstName: 'Hana' }, services: linked('conn-H') },
  ])
  await db.organizations.insertMany([{ _id: 'T', name: 'Printers', ownerId: 'olga' }, { _id: 'U', name: 'Umbrella', ownerId: 'otto' }, { _id: 'H', name: 'Home', ownerId: 'hana' }])
  await db.permissions.insertMany([{ _id: 'p1', userId: 'olga', orgId: 'T', claimId: 'admin' }, { _id: 'p2', userId: 'otto', orgId: 'U', claimId: 'admin' }])
  const at = new Date()
  await db.ssoConnections.insertMany([
    { _id: 'conn-T', orgId: 'T', enabled: true, protocol: 'oidc', label: 'Printers', domains: [{ domain: 'printers.example', verifiedAt: at }], policy: {} },
    { _id: 'conn-U', orgId: 'U', enabled: true, protocol: 'oidc', label: 'Umbrella', domains: [{ domain: 'umbrella.example', verifiedAt: at }], policy: {} },
    { _id: 'conn-H', orgId: 'H', enabled: true, protocol: 'oidc', label: 'Home', domains: [{ domain: 'home.example', verifiedAt: at }], policy: {} },
  ])
  await db.ssoDomainClaims.insertMany([
    { _id: 'printers.example', orgId: 'T', connectionId: 'conn-T', at },
    { _id: 'umbrella.example', orgId: 'U', connectionId: 'conn-U', at },
    { _id: 'home.example', orgId: 'H', connectionId: 'conn-H', at },
  ])
  await db.scimTokens.insertMany([{ _id: 'tok-T', orgId: 'T', prefix: 'a', revokedAt: null }, { _id: 'tok-H', orgId: 'H', prefix: 'b', revokedAt: null }])
  await db.teamInvitations.insertMany([
    { _id: 'inv-T', orgId: 'T', userId: 'hana', email: 'hana@home.example', invitedBy: 'olga', status: 'pending', createdAt: at, expiresAt: new Date(Date.now() + 86400000) },
    { _id: 'inv-H', orgId: 'H', userId: 'olga', email: 'olga@printers.example', invitedBy: 'hana', status: 'pending', createdAt: at, expiresAt: new Date(Date.now() + 86400000) },
  ])
})

test('before: an owner linked to their team\'s sign-on gets in every way only because they own it (break glass)', async () => {
  assert.ok(loginRules.length >= 1, 'the server\'s own rules are the ones asked')
  assert.deepEqual(await ways(await person('olga')), [null, null, null, null, false])
  // a member linked to it who is not its owner: only single sign-on (the rule really refuses)
  await db.users.insertOne({ _id: 'mia', orgId: 'T', teams: [{ orgId: 'T' }], emails: [{ address: 'mia@printers.example', verified: true }], services: { sso: { connectionId: 'conn-T', subject: 's2' }, password: { bcrypt: 'x' } } })
  const mia = await person('mia')
  assert.match(await signIn({ type: 'password', methodName: 'login', user: mia }), /signs in with single sign-on/)
  assert.equal(await teamSsoOnly(mia), true)
})

for (const [who, team, what] of [['olga', 'T', 'in this one team'], ['otto', 'U', 'in two teams']]) {
  test(`the owner ${what} deletes the team: a password, a reset, a passkey, Google and the emailed link each let them in`, async () => {
    const answer = await meteor.call('organizations.delete', as(who))
    assert.equal(answer.success, true, answer.reason)
    const after = await person(who)
    assert.ok(after, 'the account stays')
    assert.deepEqual(await ways(after), [null, null, null, null, false])
    assert.equal(after.services.sso, undefined, 'no longer linked to a sign-on that is gone')
    assert.equal(await db.organizations.findOne({ _id: team }), null)
  })
}

test('the team\'s sign-in ends with it: its connection, domain claim, directory token and waiting invitations; another team\'s stay', async () => {
  await meteor.call('organizations.delete', as('olga'))
  assert.deepEqual((await db.ssoConnections.find({}).toArray()).map((row) => row._id).sort(), ['conn-H', 'conn-U'])
  assert.deepEqual((await db.ssoDomainClaims.find({}).toArray()).map((row) => row._id).sort(), ['home.example', 'umbrella.example'], 'the domain is free only to be verified again')
  assert.ok((await db.scimTokens.findOne({ _id: 'tok-T' })).revokedAt, 'its directory token ends')
  assert.equal((await db.scimTokens.findOne({ _id: 'tok-H' })).revokedAt, null)
  assert.equal((await db.teamInvitations.findOne({ _id: 'inv-T' })).status, 'withdrawn')
  assert.equal((await db.teamInvitations.findOne({ _id: 'inv-H' })).status, 'pending')
  assert.equal((await person('hana')).services.sso.connectionId, 'conn-H', 'a link to another team\'s sign-on stays')
  // nobody is linked to the old connection, so a sign-in through it finds no connection and joins nothing
  assert.equal(await db.users.countDocuments({ 'services.sso.connectionId': 'conn-T' }), 0)
})

test('the delete window says how they sign in afterwards, and promises no more than the emailed link', async () => {
  const before = await meteor.call('organizations.getCancellationImplications', as('olga'))
  assert.equal(before.signOn, true)
  const { deleteTeamState } = await import('../web/app/imports/ui/components/teams/team-settings-model.mjs')
  const plan = deleteTeamState({ implications: before, owner: true, teamName: 'Printers' })
  assert.equal(plan.signIn, 'You sign in with the team\'s single sign-on, which ends with it. Afterwards, sign in with a link sent to your email address.')
  await db.users.updateOne({ _id: 'olga' }, { $unset: { 'services.sso': '' } })
  const unlinked = await meteor.call('organizations.getCancellationImplications', as('olga'))
  assert.equal(unlinked.signOn, false)
  assert.equal(deleteTeamState({ implications: unlinked, owner: true, teamName: 'Printers' }).signIn, null)
})
