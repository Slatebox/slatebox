// Deleting a team ends its sign-in (1224): the owner's link to the team's own single sign-on ends first, as leaving
// and a removal end it, and the team's sign-in ends with the team: its connections, their domain claims, its directory
// tokens and its waiting invitations. Proved through the real sign-in: the server's own validateLoginAttempt rule (sso/
// index.js, loginRefusal with its break-glass check), the emailed link's check (teamSsoOnly) and Google's
// (socialSignInRefusal), for an owner in this one team and one in two. organizations.deleteTeam runs as Meteor runs it.
// Run: node --import ./scripts/one-engine.mjs --test scripts/team-delete-signin.test.mjs
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor, packages } from './meteor-stubs.mjs'
import { DELETING_FRESH_MS } from '../web/app/server/teams/deleting-mark.mjs'

const noop = async () => {}
// the sign-in rule the server registers (Accounts.validateLoginAttempt), kept to be asked as Meteor asks it
const loginRules = []
packages['accounts-base'].Accounts.validateLoginAttempt = (fn) => { loginRules.push(fn); return { stop() {} } }
// and what runs after a sign-in (Accounts.onLogin)
const afterLogin = []
packages['accounts-base'].Accounts.onLogin = (fn) => { afterLogin.push(fn); return { stop() {} } }
const wallet = await import('../web/app/server/methods/wallet.js')
// the refund, made to fail when a test says so
let refundFails = false
meteor.mock('server/methods/wallet', { ...wallet, refundBalance: async () => { if (refundFails) throw new Error('the card network is down'); return { refundedCents: 0 } } })
const recorder = await import('../web/app/server/audit/recorder.mjs')
meteor.mock('server/audit/recorder', { ...recorder, audit: { ...recorder.audit, record: noop } })
const { teamSsoOnly, socialSignInRefusal } = await import('../web/app/server/sso/index.js')
await import('../web/app/server/methods/organizations.js')
await import('../web/app/server/methods/users.js')
const { finishLeftovers } = await import('../web/app/server/account-data/meteor.js')
const { addRemovalHooks } = await import('../web/app/server/removal-hooks.mjs')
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
  await seed()
})
async function seed() {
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
}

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
    const answer = await meteor.call('organizations.deleteTeam', as(who), team)
    assert.equal(answer.success, true, answer.reason)
    const after = await person(who)
    assert.ok(after, 'the account stays')
    assert.deepEqual(await ways(after), [null, null, null, null, false])
    assert.equal(after.services.sso, undefined, 'no longer linked to a sign-on that is gone')
    assert.equal(await db.organizations.findOne({ _id: team }), null)
  })
}

test('the team\'s sign-in ends with it: its connection, domain claim, directory token and waiting invitations; another team\'s stay', async () => {
  await meteor.call('organizations.deleteTeam', as('olga'), 'T')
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

test('the delete window says how they sign in afterwards: only the ways they have', async () => {
  const before = await meteor.call('organizations.getCancellationImplications', as('olga'))
  assert.equal(before.signOn, true)
  const { deleteTeamState } = await import('../web/app/imports/ui/components/teams/team-settings-model.mjs')
  const plan = deleteTeamState({ implications: before, owner: true, teamName: 'Printers' })
  assert.equal(plan.signIn, 'You sign in with the team\'s single sign-on, which ends with it. Afterwards, sign in with your password or a link sent to your email address.')
  await db.users.updateOne({ _id: 'olga' }, { $unset: { 'services.sso': '' } })
  const unlinked = await meteor.call('organizations.getCancellationImplications', as('olga'))
  assert.equal(unlinked.signOn, false)
  assert.equal(deleteTeamState({ implications: unlinked, owner: true, teamName: 'Printers' }).signIn, null)
})

test('the window names only ways that work for this person here: their own, another team\'s required sign-on, or the server\'s', async () => {
  const { signInAfterWords } = await import('../web/app/imports/api/common/sign-in-after.mjs')
  // a passkey and Google, no password
  await db.users.updateOne({ _id: 'olga' }, { $set: { 'services.google': { id: 'g1' } }, $unset: { 'services.password': '' } })
  await db.passkeys.insertOne({ _id: 'pk1', userId: 'olga' })
  // Google connected but not switched on here: not named; switched on (a client id), named
  assert.deepEqual((await meteor.call('organizations.getCancellationImplications', as('olga'))).signInAfter, { password: false, passkey: true, providers: [], link: true })
  await db.meteor_accounts_loginServiceConfiguration.insertOne({ _id: 'google', service: 'google', clientId: 'g' })
  assert.deepEqual((await meteor.call('organizations.getCancellationImplications', as('olga'))).signInAfter, { password: false, passkey: true, providers: ['google'], link: true })
  // a password kept as argon2 counts as a password
  await db.users.updateOne({ _id: 'olga' }, { $set: { 'services.password': { argon2: 'a' } } })
  assert.equal((await meteor.call('organizations.getCancellationImplications', as('olga'))).signInAfter.password, true)
  await db.users.updateOne({ _id: 'olga' }, { $unset: { 'services.password': '' } })
  // in another team that requires single sign-on for their address: everything else is refused there, so only it is named
  await db.users.updateOne({ _id: 'olga' }, { $set: { teams: [{ orgId: 'T', owner: true }, { orgId: 'H' }], emails: [{ address: 'olga@home.example', verified: true }] } })
  await db.ssoConnections.updateOne({ _id: 'conn-H' }, { $set: { policy: { requireSso: true } } })
  const required = (await meteor.call('organizations.getCancellationImplications', as('olga'))).signInAfter
  assert.deepEqual(required, { team: 'Home' })
  assert.equal(signInAfterWords(required), 'Afterwards, sign in with the single sign-on of Home, which your address requires.')
  // the words for each case, the emailed link only where this server sends mail
  assert.equal(signInAfterWords({ server: true }), 'Afterwards, sign in with this server\'s single sign-on.')
  assert.equal(signInAfterWords({ password: false, passkey: true, providers: ['google'], link: false }), 'Afterwards, sign in with a passkey or Google.')
  assert.equal(signInAfterWords({ password: true, passkey: true, providers: ['google', 'github', 'microsoft'], link: true }), 'Afterwards, sign in with your password, a passkey, Google, GitHub, Microsoft or a link sent to your email address.')
  assert.match(signInAfterWords({ password: false, passkey: false, providers: [], link: false }), /no other way to sign in here: ask this server's administrator before you delete it/)
  // someone whose session ended is not deleting anything
  assert.equal(signInAfterWords({ password: false, passkey: false, providers: [], link: false }, { owner: false }), 'You have no other way to sign in here now: ask this server\'s administrator.')
})

test('the owner who deleted it hears so: their page gets the answer, then is signed out; another tab or phone hears why at its next sign-in', async () => {
  const tokens = [{ hashedToken: 'hashed:asking', ssoConnectionId: 'conn-T', when: new Date() }, { hashedToken: 'hashed:phone', ssoConnectionId: 'conn-T', when: new Date() }, { hashedToken: 'hashed:pw', when: new Date() }]
  await db.users.updateOne({ _id: 'olga' }, { $set: { 'services.resume.loginTokens': tokens } })
  const released = []
  packages['accounts-base'].Accounts._setLoginToken = (userId, connection, token) => { released.push(token); meteor.loginToken(connection.id, token) }
  meteor.loginToken('c', 'hashed:asking')
  const ctx = as('olga')
  try {
    const answer = await meteor.call('organizations.deleteTeam', ctx, 'T')
    assert.equal(answer.success, true)
    assert.equal(answer.signedOut, true, 'the page signs out right after the message')
    assert.match(answer.reason, /The team and your slates in it are removed\. .* Afterwards, sign in with your password or a link sent to your email address\.$/)
    assert.deepEqual(released, [null], 'this connection let go of its session first, so the answer reached the page')
    // no session the team's sign-on made stays alive anywhere
    assert.deepEqual((await person('olga')).services.resume.loginTokens.map((one) => one.hashedToken), ['hashed:pw'])
    // the phone (or a second tab) tries its session again: the same sentence, not a bare sign-out
    const phone = await signIn({ type: 'resume', methodName: 'login', methodArguments: [{ resume: 'phone' }], user: undefined, allowed: false })
    assert.equal(phone, 'Printers was deleted, and its single sign-on with it. Afterwards, sign in with your password or a link sent to your email address.')
    assert.equal(await signIn({ type: 'resume', methodName: 'login', methodArguments: [{ resume: 'asking' }], user: undefined, allowed: false }), phone)
  } finally {
    meteor.loginToken('c', null)
    delete packages['accounts-base'].Accounts._setLoginToken
  }
})

test('a tab of someone else the team\'s sign-on signed in hears their own ways in, never the owner\'s', async () => {
  // they left the team (leaving ends the link, not their open sessions): GitHub, switched on here; an argon2 password; a
  // Microsoft sign-in that is not switched on here, and no address
  await db.meteor_accounts_loginServiceConfiguration.insertOne({ _id: 'github', service: 'github', clientId: 'gh' })
  const session = (hashedToken) => ({ resume: { loginTokens: [{ hashedToken, ssoConnectionId: 'conn-T', when: new Date() }] } })
  await db.users.insertMany([
    { _id: 'lena', orgId: null, teams: [], emails: [], services: { github: { id: 7 }, ...session('hashed:lena') } },
    { _id: 'mia', orgId: null, teams: [], emails: [], services: { password: { argon2: 'a' }, ...session('hashed:mia') } },
    { _id: 'noah', orgId: null, teams: [], emails: [], services: { microsoft: { id: 'm' }, ...session('hashed:noah') } },
  ])
  assert.equal((await meteor.call('organizations.deleteTeam', as('olga'), 'T')).success, true)
  const heard = async (token) => signIn({ type: 'resume', methodName: 'login', methodArguments: [{ resume: token }], user: undefined, allowed: false })
  assert.equal(await heard('lena'), 'Printers was deleted, and its single sign-on with it. Afterwards, sign in with GitHub.')
  assert.equal(await heard('mia'), 'Printers was deleted, and its single sign-on with it. Afterwards, sign in with your password.')
  assert.equal(await heard('noah'), 'Printers was deleted, and its single sign-on with it. You have no other way to sign in here now: ask this server\'s administrator.')
  // the row keeps the sentence and the token's hash, nothing of the person
  const row = await db.endedSessions.findOne({ _id: 'hashed:lena' })
  assert.deepEqual(Object.keys(row).sort(), ['_id', 'at', 'text'])
})

test('a link to a deleted team\'s sign-on is no way in for Connected sign-ins, nor in the mail that lists the ways in', async () => {
  const { readFileSync } = await import('node:fs')
  const read = (path) => readFileSync(new URL(`../web/app/server/${path}`, import.meta.url), 'utf8')
  assert.match(read('social-signin/connect.js'), /const getUser = async \(id\) => \{ const user = await Meteor\.users\.findOneAsync\(\{ _id: id \}, \{ fields: USER_FIELDS \}\); return user && withLiveLink\(user\) \}/)
  assert.match(read('confirm-address/meteor.js'), /async function waysOf\(account\) \{\n[^\n]*\n  const user = await withLiveLink\(account\)/)
  assert.match(read('confirm-address/meteor.js'), /const fresh = await withLiveLink\(await users\.findOne\(\{ _id: user\._id \}\)\)/)
})

test('a link to a deleted team\'s sign-on is cleared at that person\'s next sign-in; a live link only by a sign-in through it', async () => {
  assert.ok(afterLogin.length > 0, 'the server registers what runs after a sign-in')
  const signedIn = async (type, id) => { const user = await person(id); for (const hook of afterLogin) await hook({ type, user }) }
  // olga's link is to Printers' sign-on; Printers is gone
  await db.users.updateOne({ _id: 'olga' }, { $set: { 'services.sso.revokedAt': new Date() } })
  await db.organizations.deleteOne({ _id: 'T' })
  await signedIn('password', 'olga')
  assert.equal((await person('olga')).services.sso.revokedAt, undefined, 'the link is cleared')
  // hana's link is to Home's, which is here: her password (an owner's break glass) leaves the mark
  await db.users.updateOne({ _id: 'hana' }, { $set: { 'services.sso.revokedAt': new Date() } })
  await signedIn('password', 'hana')
  assert.ok((await person('hana')).services.sso.revokedAt)
  await signedIn('sso', 'hana')
  assert.equal((await person('hana')).services.sso.revokedAt, undefined)
})

test('signed in with a password, the owner stays signed in after deleting the team', async () => {
  await db.users.updateOne({ _id: 'olga' }, { $set: { 'services.resume.loginTokens': [{ hashedToken: 'hashed:pw', when: new Date() }] } })
  meteor.loginToken('c', 'hashed:pw')
  try {
    const answer = await meteor.call('organizations.deleteTeam', as('olga'), 'T')
    assert.equal(answer.success, true)
    assert.equal(answer.signedOut, undefined)
    assert.deepEqual((await person('olga')).services.resume.loginTokens.map((one) => one.hashedToken), ['hashed:pw'])
  } finally {
    meteor.loginToken('c', null)
  }
})

test('an LMS connection of the team ends with it; one of another team, or of none, stays', async () => {
  await db.ltiPlatforms.insertMany([{ _id: 'lms-T', orgId: 'T', name: 'Canvas' }, { _id: 'lms-H', orgId: 'H', name: 'Moodle' }, { _id: 'lms-none', orgId: null, name: 'Server-wide' }])
  await db.ltiClasses.insertOne({ _id: 'cls-T', platformId: 'lms-T' })
  await meteor.call('organizations.deleteTeam', as('olga'), 'T')
  assert.deepEqual((await db.ltiPlatforms.find({}).toArray()).map((row) => row._id).sort(), ['lms-H', 'lms-none'])
  assert.equal(await db.ltiClasses.findOne({ _id: 'cls-T' }), null)
})

test('a deletion that stops half way is finished by the same owner\'s next try, and the sign-on is gone before they stop owning it', async () => {
  const real = db.scimTokens.updateMany.bind(db.scimTokens)
  const raw = db.scimTokens
  let once = true
  raw.updateMany = async (...args) => { if (once) { once = false; throw new Error('the database went away') } return real(...args) }
  try {
    await assert.rejects(meteor.call('organizations.deleteTeam', as('olga'), 'T'))
  } finally {
    raw.updateMany = real
  }
  const between = await person('olga')
  assert.equal(between.isOrgOwner, true, 'still its owner')
  assert.ok(await db.organizations.findOne({ _id: 'T' }))
  assert.deepEqual(await ways(between), [null, null, null, null, false], 'the ways in, in between')
  const answer = await meteor.call('organizations.deleteTeam', as('olga'), 'T')
  assert.equal(answer.success, true, answer.reason)
  assert.equal(await db.organizations.findOne({ _id: 'T' }), null)
  assert.equal(await db.ssoConnections.findOne({ _id: 'conn-T' }), null)
  assert.ok((await db.scimTokens.findOne({ _id: 'tok-T' })).revokedAt)
})

// A server that stops takes every later write with it, and a transaction it was in; nothing is caught or put right.
test('a server that stops after any one write: the team is still its owner\'s to delete, or it is gone whole', async (t) => {
  const told = []
  addRemovalHooks({ teamRemoved: async (orgId) => { told.push(orgId) } })
  const world = async () => {
    await db.slates.insertMany([{ _id: 's1', shareId: 's1', userId: 'olga', orgId: 'T', options: { name: 'Plan' } }, { _id: 's2', shareId: 's2', userId: 'olga', options: { name: 'Mine alone' } }])
    await db.projects.insertOne({ _id: 'drive', rootId: 'drive', parentId: null, ownerId: 'olga', orgId: 'T', name: 'Prints', sharingRevision: 0 })
    await db.slateApiTokens.insertOne({ _id: 'api', userId: 'olga', orgId: 'T', revokedAt: null })
    await db.guestViews.insertOne({ _id: 'view', slateOrgId: 'T' })
  }
  const restart = async () => { meteor.resetDb(); for (const fill of [seed, world]) await fill() }
  // what is left once it is over: the owner's account and no team, whichever way it went
  const over = async () => ({
    // (when something happened differs from run to run; that it is written down does not)
    team: await db.organizations.findOne({ _id: 'T' }), olga: JSON.parse(JSON.stringify(await db.users.findOne({ _id: 'olga' })), (key, value) => (/^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(value) ? 'a time' : value)),
    ids: Object.fromEntries(await Promise.all(['organizations', 'slates', 'projects', 'permissions', 'ssoConnections', 'ssoDomainClaims', 'guestViews', 'accountLeftovers'].map(async (name) => [name, (await db[name].find({}).toArray()).map((row) => row._id).sort()]))),
    revoked: Boolean((await db.scimTokens.findOne({ _id: 'tok-T' })).revokedAt && (await db.slateApiTokens.findOne({ _id: 'api' })).revokedAt),
    invited: (await db.teamInvitations.findOne({ _id: 'inv-T' }))?.status,
  })
  // (a second try writes down once more that they were in the team; read are only the teams' ids: leave-traces.mjs)
  const once = (out) => { if (out.olga) out.olga.formerTeams = [...new Set((out.olga.formerTeams || []).map((one) => one.orgId))]; return out }
  await restart()
  assert.equal((await meteor.call('organizations.deleteTeam', as('olga'), 'T')).success, true)
  const clean = once(await over())
  assert.deepEqual([clean.team, clean.ids.slates, clean.ids.accountLeftovers, clean.revoked], [null, ['s2'], [], true])

  // every write from here on is counted; the one after the last allowed, and all that follow, never land
  let writes = 0, allowed = Infinity
  const wrapped = []
  for (const one of meteor.collections()) for (const name of ['insertOne', 'insertMany', 'updateOne', 'updateMany', 'replaceOne', 'findOneAndUpdate', 'deleteOne', 'deleteMany', 'bulkWrite']) {
    const real = one[name]
    wrapped.push(() => { one[name] = real })
    one[name] = async function (...args) { writes += 1; if (writes > allowed) throw new Error('the server is gone'); return real.apply(this, args) }
  }
  const client = meteor.MongoInternals.defaultRemoteCollectionDriver().mongo.client
  const { withSession } = client
  client.withSession = (work) => work({ async withTransaction(run) {
    const before = meteor.collections().map((one) => [one, structuredClone([...one.docs])])
    try { return await run() } catch (error) { for (const [one, rows] of before) { one.docs.clear(); for (const [id, row] of rows) one.docs.set(id, row) } throw error }
  } })
  t.after(() => { client.withSession = withSession; wrapped.forEach((back) => back()) })

  await restart()
  writes = 0
  await meteor.call('organizations.deleteTeam', as('olga'), 'T')
  const all = writes
  assert.ok(all >= 10, `${all} writes`)
  const whole = []
  for (let n = 0; n < all; n += 1) {
    allowed = Infinity
    await restart()
    told.length = 0
    writes = 0
    allowed = n
    await meteor.call('organizations.deleteTeam', as('olga'), 'T').catch(() => null)
    allowed = Infinity
    const at = `stopped after write ${n} of ${all}`
    const [team, olga] = [await db.organizations.findOne({ _id: 'T' }), await db.users.findOne({ _id: 'olga' })]
    if (team) {
      assert.deepEqual([olga.orgId, olga.isOrgOwner, olga.teams.some((one) => one.orgId === 'T' && one.owner)], ['T', true, true], `${at}: the team has its owner`)
      if (team.deletingAt) {
        // for a moment nobody can tell a server that stopped from one that is still at it (teams/deleting-mark.mjs)
        const early = await meteor.call('organizations.deleteTeam', as('olga'), 'T')
        assert.deepEqual([early.success, early.follow], [false, true], at)
        await db.organizations.updateOne({ _id: 'T' }, { $set: { deletingAt: new Date(Date.now() - DELETING_FRESH_MS) } })
      }
      const again = await meteor.call('organizations.deleteTeam', as('olga'), 'T')
      assert.equal(again.success, true, `${at}: ${again.reason}`)
    } else {
      whole.push(n)
      assert.ok(!olga.orgId && !(olga.teams || []).some((one) => one.orgId === 'T'), `${at}: no account is in a team that is gone`)
    }
    await finishLeftovers() // the daily job
    assert.ok(told.includes('T'), `${at}: whoever keeps something of the team was told`)
    assert.deepEqual(once(await over()), clean, at)
  }
  assert.ok(whole.length < all, 'it was stopped before the team went too')
})

test('a refund that fails changes nothing: the link, its session, the directory token and the window\'s words stay, and the next try names the ways in', async () => {
  const session = (hashedToken, ssoConnectionId) => ({ hashedToken, when: new Date(), ...(ssoConnectionId && { ssoConnectionId }) })
  await db.users.updateOne({ _id: 'olga' }, { $set: { 'services.resume.loginTokens': [session('hashed:s', 'conn-T')] } })
  packages['accounts-base'].Accounts._setLoginToken = (userId, connection, token) => { meteor.loginToken(connection.id, token) }
  meteor.loginToken('c', 'hashed:s')
  try {
    const before = await meteor.call('organizations.getCancellationImplications', as('olga'))
    refundFails = true
    try {
      await assert.rejects(meteor.call('organizations.deleteTeam', as('olga'), 'T'))
    } finally {
      refundFails = false
    }
    const olga = await person('olga')
    assert.equal(olga.services.sso?.connectionId, 'conn-T', 'their link stays')
    assert.equal(olga.services.resume.loginTokens.length, 1, 'their session stays')
    assert.equal(await db.endedSessions.countDocuments({}), 0, 'no tab is told the team is gone')
    assert.equal((await db.scimTokens.findOne({ _id: 'tok-T' })).revokedAt, null)
    assert.deepEqual(await meteor.call('organizations.getCancellationImplications', as('olga')), before, 'the window says the same')
    const answer = await meteor.call('organizations.deleteTeam', { ...as('olga'), setUserId: async () => {} }, 'T')
    assert.equal(answer.success, true, answer.reason)
    assert.match(answer.reason, /Afterwards, sign in with /)
  } finally {
    meteor.loginToken('c', null)
    delete packages['accounts-base'].Accounts._setLoginToken
  }
})

test('a team deleted earlier: its link and its connection count as gone', async () => {
  // as an older server left it: the team gone, its connection, claim and a linked member still there
  await db.organizations.deleteOne({ _id: 'T' })
  await db.users.insertOne({ _id: 'mia', orgId: null, teams: [], emails: [{ address: 'mia@printers.example', verified: true }], services: { sso: { connectionId: 'conn-T', subject: 's2' }, password: { bcrypt: 'x' } } })
  const mia = await person('mia')
  assert.deepEqual(await ways(mia), [null, null, null, null, false])
  const { withLiveLink } = await import('../web/app/server/sso/index.js')
  assert.equal((await withLiveLink(mia)).services.sso, undefined, 'passkeys and the server\'s own sign-on read the account through this too')
  // its "Require single sign-on" covers nobody any more: a member of another team with that address gets in with a password
  await db.ssoConnections.updateOne({ _id: 'conn-T' }, { $set: { policy: { requireSso: true } } })
  await db.users.insertOne({ _id: 'max', orgId: 'H', teams: [{ orgId: 'H' }], emails: [{ address: 'max@printers.example', verified: true }], services: { password: { bcrypt: 'x' } } })
  assert.equal(await signIn({ type: 'password', methodName: 'login', user: await person('max') }), null)
  // its directory token answers for no team
  const { createScimTokens, mintScimToken } = await import('../web/app/server/scim/tokens.mjs')
  const minted = mintScimToken()
  const row = { _id: 'tok-old', orgId: 'T', prefix: minted.prefix, tokenHash: minted.tokenHash, revokedAt: null }
  const store = { findActiveByPrefix: async () => [row], touch: async () => {}, teamExists: async (orgId) => Boolean(await db.organizations.findOne({ _id: orgId })) }
  assert.equal(await createScimTokens({ store }).authenticate(`Bearer ${minted.token}`), null)
  row.orgId = 'H'
  assert.equal((await createScimTokens({ store }).authenticate(`Bearer ${minted.token}`)).orgId, 'H', 'a live team\'s token still works')
})

test('a team deleted a moment ago counts as gone on every server', async () => {
  await db.users.insertOne({ _id: 'mia', orgId: 'T', teams: [{ orgId: 'T' }], emails: [{ address: 'mia@printers.example', verified: true }], services: { sso: { connectionId: 'conn-T', subject: 's2' }, password: { bcrypt: 'x' } } })
  // remembered: asked once while the team is there (the connection is in the cache now)
  assert.equal(await teamSsoOnly(await person('mia')), true)
  // the team goes as another server deletes it: its rows stay here for the moment, the cache too
  await db.organizations.deleteOne({ _id: 'T' })
  await db.users.updateOne({ _id: 'mia' }, { $set: { teams: [], orgId: null } })
  assert.deepEqual(await ways(await person('mia')), [null, null, null, null, false], 'asked afresh, not taken from the cache')
})

test('when it can\'t be asked whether the team is here, the sign-in is refused', async () => {
  const raw = db.organizations
  const real = raw.findOne.bind(raw)
  await db.users.insertOne({ _id: 'mia', orgId: 'T', teams: [{ orgId: 'T' }], emails: [{ address: 'mia@printers.example', verified: true }], services: { sso: { connectionId: 'conn-X' }, password: { bcrypt: 'x' } } })
  await db.ssoConnections.insertOne({ _id: 'conn-X', orgId: 'T', enabled: true, protocol: 'oidc', label: 'X', domains: [], policy: {} })
  raw.findOne = async () => { throw new Error('the database is slow') }
  try {
    const refusal = await signIn({ type: 'password', methodName: 'login', user: await person('mia') })
    assert.notEqual(refusal, null, 'refused, not let in')
  } finally {
    raw.findOne = real
  }
})

test('a deleted team\'s domain goes to a team that has proved it, one at a time', async () => {
  const { domainClaims } = await import('../web/app/server/sso/index.js')
  await db.organizations.deleteOne({ _id: 'T' })
  assert.equal(await domainClaims.owner('printers.example'), null, 'adding the domain is not refused')
  assert.equal((await domainClaims.owner('home.example')).orgId, 'H', 'a live team\'s claim still holds')
  // two teams prove it at the same moment: exactly one gets it (claim runs only after the usual check passed)
  const at = new Date()
  const both = await Promise.all([domainClaims.claim('printers.example', { orgId: 'H', connectionId: 'conn-H', at }), domainClaims.claim('printers.example', { orgId: 'U', connectionId: 'conn-U', at })])
  assert.equal(both.filter(Boolean).length, 1)
  const now = await db.ssoDomainClaims.findOne({ _id: 'printers.example' })
  assert.equal(now.orgId, both[0] ? 'H' : 'U')
  assert.equal(await domainClaims.claim('home.example', { orgId: 'U', connectionId: 'conn-U', at }), false, 'never a live team\'s')
})
