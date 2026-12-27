// Every way into a team, while its deletion has begun: nobody is put in, whoever asks reads why, and a student's page is never
// an error. The real wiring (requests, the company's directory, its sign-on, accounts made for a team) on the in-memory
// database; the roster on its own stores. That no way in is forgotten: scripts/named-access-joins.test.mjs.
// Run: node --import ./scripts/one-engine.mjs --test scripts/join-every-door.test.mjs
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { randomBytes } from 'node:crypto'
import { after, beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor, packages } from './meteor-stubs.mjs'
import { fakeIdp } from './fixtures/sso/fake-idp.mjs'
import { createStubPlatform } from './lti-stub-platform.mjs'

// after the stand-ins: the roster's own code loads through them (meteor-mutations-3.test.mjs takes guards out of it)
const { feedWorld, has, rosterOf } = await import('./fixtures/roster/school.mjs')
const { db } = meteor
const { Accounts } = packages['accounts-base']
const express = createRequire(new URL('../web/app/package.json', import.meta.url))('express')
process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
process.env.SLATEBOX_KEY_ENCRYPTION_KEY = randomBytes(32).toString('base64')
process.env.SLATEBOX_MULTI_TEAM = '1'
// as accounts-base: the server's own fields come through the hook the app registers
let made = async () => {}
Accounts.insertUserDoc = async (options, doc) => {
  const _id = doc._id || packages.random.Random.id()
  await db.users.insertOne({ createdAt: new Date(), ...doc, _id })
  await made()
  return _id
}
const { onCreateUser } = await import('../web/app/server/common/accounts.js')
Accounts.createUserAsync = async ({ email, profile }) => Accounts.insertUserDoc({ profile }, onCreateUser({ email, profile }, { emails: [{ address: email, verified: false }], profile }))
const idp = await fakeIdp({ issuer: 'https://idp.acme.test' })
idp.state.token = async (body) => {
  const [sub, nonce] = Buffer.from(body.get('code'), 'base64url').toString().split('|')
  return { body: { id_token: await idp.sign(idp.claims(nonce, { sub, email: `${sub}@acme.test` })), access_token: 'at', refresh_token: 'rt', token_type: 'Bearer' } }
}
const realFetch = globalThis.fetch
const lms = await createStubPlatform()
globalThis.fetch = (url, init) => {
  const to = String(url?.href ?? url?.url ?? url)
  if (to.startsWith(lms.issuer)) return lms.fetch(url, init)
  return to.startsWith(idp.issuer) ? idp.fetch(url, init) : realFetch(url, init)
}
after(() => { globalThis.fetch = realFetch })
packages.meteor.Meteor.settings.public.baseUrl = 'https://app.test'
packages.meteor.Meteor.settings.sso = { enabled: true, ...idp.endpoints, clientId: idp.clientId, clientSecret: 'secret', redirectUri: 'https://app.test/sso/callback', stateKey: 'k'.repeat(64), defaultRole: 'member', defaultTeamId: 'A' }
const app = express()
packages.webapp.WebApp.handlers = app
await import('../web/app/server/sso/index.js')
await meteor.startup('server/sso/index.js')
const { relaySeats } = await import('../web/app/server/common/relay-seats-meteor.js')
relaySeats.stop()
const { scimService } = await import('../web/app/server/scim/meteor.js')
const { joinRequests } = await import('../web/app/server/join-requests/meteor.js')
const { ltiService } = await import('../web/app/server/lti/meteor.js')
const { intoTeam, joinAfterAll, leftTeam, madeInTeam } = await import('../web/app/server/teams/store.js')
const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)) })
after(() => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve) }))
const base = `http://127.0.0.1:${server.address().port}`

const deleting = () => db.organizations.updateOne({ _id: 'A' }, { $set: { deletingAt: new Date(), deletingBy: 'x' } })
const stands = () => db.organizations.updateOne({ _id: 'A' }, { $unset: { deletingAt: '', deletingBy: '', deletionBegunAt: '' } })
const teamsOf = async (find) => { const user = await db.users.findOne(find); return user && [user.orgId ?? null, (user.teams || []).filter((one) => !one.disabled).map((one) => one.orgId)] }
const NONE = [null, []]

beforeEach(async () => {
  meteor.resetDb()
  made = async () => {}
  await db.organizations.insertOne({ _id: 'A', name: 'Acme' })
  await db.users.insertMany([
    { _id: 'owner', orgId: 'A', isOrgOwner: true, teams: [{ orgId: 'A', owner: true }], emails: [{ address: 'owner@acme.test', verified: true }], profile: {} },
    { _id: 'pat', emails: [{ address: 'pat@acme.test', verified: true }], profile: {} },
  ])
  await db.permissions.insertOne({ _id: 'p1', userId: 'owner', orgId: 'A', claimId: 'admin' })
})

test('an account the server made for a team stays in it only when the team stands', async () => {
  await db.users.insertMany([{ _id: 'n1', orgId: 'A' }, { _id: 'n2', orgId: 'A', teams: [{ orgId: 'A' }] }, { _id: 'n3', orgId: 'A' }])
  assert.equal(await madeInTeam('n1', 'A'), true)
  assert.equal((await db.users.findOne({ _id: 'n1' })).orgId, 'A')
  await deleting()
  assert.equal(await madeInTeam('n2', 'A'), false)
  assert.deepEqual(await teamsOf({ _id: 'n2' }), NONE)
  await db.organizations.deleteOne({ _id: 'A' })
  assert.equal(await madeInTeam('n3', 'A'), false)
  assert.deepEqual(await teamsOf({ _id: 'n3' }), NONE)
  let wrote = false
  assert.equal(await intoTeam('A', () => { wrote = true; return 1 }), null)
  assert.equal(wrote, false)
})

test('made for a team that was being deleted and stands after all: in at the next launch; whoever was taken out stays out', async () => {
  const launch = (userId) => joinAfterAll(userId, 'A', { via: 'lti' })
  await db.users.insertMany(['first', 'taken', 'off', 'elsewhere', 'before'].map((_id) => ({ _id, orgId: 'A', teams: [{ orgId: 'A', via: 'lti' }] })))
  await deleting()
  for (const _id of ['first', 'taken', 'off', 'elsewhere']) assert.equal(await madeInTeam(_id, 'A', { waits: true }), false)
  assert.equal(await launch('first'), false, 'not while the deletion runs')
  assert.deepEqual(await teamsOf({ _id: 'first' }), NONE)
  await stands()
  // taken out since, by an admin; turned off by the school; in another team by now
  await db.users.updateOne({ _id: 'taken' }, { $set: { orgId: 'A', teams: [{ orgId: 'A' }] } })
  await leftTeam('A', 'taken')
  await db.users.updateOne({ _id: 'taken' }, { $set: { orgId: null, teams: [] } })
  await db.users.updateOne({ _id: 'off' }, { $set: { teams: [{ orgId: 'A', via: 'roster', disabled: true }] } })
  await db.users.updateOne({ _id: 'elsewhere' }, { $set: { orgId: 'H', teams: [{ orgId: 'H' }] } })
  // and one taken out before anything of this was written on an account
  await db.users.updateOne({ _id: 'before' }, { $set: { orgId: null, teams: [] } })
  // whose slates shared by name end: of whoever comes in, never of the others (somebody may have named them since)
  await db.slates.insertOne({ _id: 's1', shareId: 's1', userId: 'owner', orgId: 'A', options: {} })
  await db.slateAccess.insertMany(['first', 'taken', 'before'].map((userId) => ({ _id: `named-${userId}`, slateId: 's1', orgId: 'A', userId, slateAccessPermissionId: 'READ' })))
  for (const _id of ['first', 'taken', 'off', 'elsewhere', 'before']) assert.equal(await launch(_id), true)
  const role = async (userId) => (await db.slateAccess.findOne({ _id: `named-${userId}` })).slateAccessPermissionId
  assert.deepEqual([await role('first'), await role('taken'), await role('before')], ['NONE', 'READ', 'READ'])
  assert.deepEqual(await Promise.all(['first', 'taken', 'off', 'elsewhere', 'before'].map((_id) => teamsOf({ _id }))), [['A', ['A']], NONE, NONE, ['H', ['H', 'A']], NONE])
  // the mark is used once: taken out after that, they stay out
  assert.equal((await db.users.findOne({ _id: 'first' })).notYetIn, undefined)
  await db.users.updateOne({ _id: 'first' }, { $set: { orgId: null, teams: [] } })
  assert.equal(await launch('first'), true)
  assert.deepEqual(await teamsOf({ _id: 'first' }), NONE)
})

test('a learning system\'s launch: refused while the team is being deleted, in at the next one when it stands; taken out stays out', async () => {
  await db.ltiPlatforms.insertOne({ ...lms.platform, _id: 'lms', orgId: 'A', enabled: true })
  const launch = async (sub) => {
    const { url, cookie } = await ltiService.login({ iss: lms.issuer, login_hint: 'h', target_link_uri: 'https://app.test/lti/launch', client_id: lms.clientId })
    const asked = new URL(url).searchParams
    return ltiService.launch({ idToken: await lms.idToken({ nonce: asked.get('nonce'), claims: { sub, given_name: 'Lee', family_name: 'Kim', name: 'Lee Kim' } }), state: asked.get('state'), cookie })
  }
  const people = () => db.users.find({ 'services.lti': { $exists: true } }).toArray()
  // the deletion begins between the look at the team and the account
  made = deleting
  await assert.rejects(launch('lee'), { error: 410 })
  made = async () => {}
  const [lee, ...others] = await people()
  assert.deepEqual([others.length, lee.notYetIn, await teamsOf({ _id: lee._id })], [0, 'A', NONE])
  await assert.rejects(launch('lee'), { error: 410 }, 'and still')
  await stands()
  const { kind, userId } = await launch('lee')
  assert.deepEqual([kind, userId, await teamsOf({ _id: lee._id })], ['signIn', lee._id, ['A', ['A']]])
  assert.equal((await db.users.findOne({ _id: lee._id })).notYetIn, undefined)
  // taken out of the team afterwards: a launch opens the account and puts them in nowhere
  await db.users.updateOne({ _id: lee._id }, { $set: { orgId: null, teams: [] } })
  assert.equal((await launch('lee')).userId, lee._id)
  assert.deepEqual(await teamsOf({ _id: lee._id }), NONE)
  // a team that stands: in at once
  await launch('mia')
  assert.deepEqual((await people()).map((one) => one.orgId ?? null).sort(), ['A', null].sort())
})

test('a request to join, answered with yes: the admin reads why not, and the request still waits', async () => {
  await db.teamJoinRequests.insertOne({ _id: 'req', orgId: 'A', userId: 'pat', status: 'pending', name: 'Pat' })
  await deleting()
  await assert.rejects(joinRequests.decide('owner', 'req', 'approve'), { code: 'team-deleting', message: 'This team is being deleted, so nobody can join it.' })
  assert.deepEqual([await teamsOf({ _id: 'pat' }), (await db.teamJoinRequests.findOne({ _id: 'req' })).status], [NONE, 'pending'])
  await stands()
  assert.equal((await joinRequests.decide('owner', 'req', 'approve')).status, 'approved')
  assert.equal((await db.users.findOne({ _id: 'pat' })).orgId, 'A')
})

test('the company\'s directory: nobody is added or turned on again, new or known', async () => {
  await db.ssoConnections.insertOne({ _id: 'sso-a', orgId: 'A', enabled: true, protocol: 'oidc', domains: [{ domain: 'acme.test', verifiedAt: new Date() }] })
  const add = (name) => scimService.createUser('A', { schemas: ['urn:ietf:params:scim:schemas:core:2.0:User'], userName: `${name}@acme.test`, emails: [{ value: `${name}@acme.test`, primary: true }], active: true }, 'http://x')
  const no = { status: 404, message: 'This team is being deleted, so nobody can join it.' }
  await db.users.insertOne({ _id: 'off', orgId: 'H', teams: [{ orgId: 'H', owner: true }, { orgId: 'A', disabled: true }], scim: { orgId: 'A', userName: 'off@acme.test' }, emails: [{ address: 'off@acme.test', verified: true }], profile: {} })
  await deleting()
  await assert.rejects(add('pat'), no)
  await assert.rejects(add('nia'), no)
  await assert.rejects(scimService.patchUser('A', 'off', { schemas: ['urn:ietf:params:scim:api:messages:2.0:PatchOp'], Operations: [{ op: 'replace', path: 'active', value: true }] }, 'http://x'), no)
  assert.deepEqual([await teamsOf({ _id: 'pat' }), await teamsOf({ _id: 'off' })], [NONE, ['H', ['H']]])
  assert.equal(await db.users.countDocuments({ orgId: 'A' }), 1, 'the owner alone')
  assert.deepEqual(await teamsOf({ 'emails.address': 'nia@acme.test' }), NONE, 'the new account is in no team')
  await stands()
  await add('pat')
  assert.equal((await db.users.findOne({ _id: 'pat' })).orgId, 'A')
})

test('the company\'s sign-on: they are signed in, and in no team', async () => {
  const signIn = async (sub) => {
    const start = await realFetch(`${base}/sso/start?${new URLSearchParams({ verifier: 'v'.repeat(43), next: '/' })}`, { redirect: 'manual' })
    const to = new URL(start.headers.get('location'))
    const code = Buffer.from(`${sub}|${to.searchParams.get('nonce')}`).toString('base64url')
    const back = await realFetch(`${base}/sso/callback?${new URLSearchParams({ code, state: to.searchParams.get('state') })}`, { redirect: 'manual', headers: { cookie: start.headers.getSetCookie()[0].split(';')[0] } })
    return back.headers.get('location')
  }
  const at = (sub) => teamsOf({ 'services.sso.subject': sub })
  // the deletion begins while the account is being made
  made = deleting
  assert.match(String(await signIn('ada')), /^\/sso\/done#ticket=/)
  assert.deepEqual(await at('ada'), NONE)
  assert.match(String(await signIn('ada')), /^\/sso\/done#ticket=/)
  assert.deepEqual(await at('ada'), NONE)
  await stands()
  await signIn('ada')
  assert.equal((await at('ada'))[0], 'A', 'and in it at the next sign-in, when it stands after all')
})

test('a school\'s roster: a class whose team is being deleted takes nobody new in, the sync goes on, and their place waits', async () => {
  const w = await feedWorld({ first: rosterOf({ enrollments: (one) => one.userId !== 'u1' }) })
  const { orgId } = await w.stores.classes.findOne({ externalId: 'k-bio-3' })
  let asked = 0
  w.io.intoTeam = async (id, join) => { if (id !== orgId) return join(); asked += 1; return null }
  // the second sync finds nothing new, and the place waits still
  for (const times of [1, 2]) {
    assert.equal((await w.sync(rosterOf())).ok, true)
    assert.equal(asked, times, 'the team is asked at each sync')
    const { userId } = await w.stores.identities.findOne({ externalId: 'u1' })
    assert.deepEqual((await w.stores.users.findOne({ _id: userId })).teams ?? [], [])
    assert.equal(await has(w, 'k-bio-3', 'u1'), null)
  }
  // the team stands after all: in, and nothing waits any more
  delete w.io.intoTeam
  await w.sync(rosterOf())
  assert.equal(await has(w, 'k-bio-3', 'u1'), 'viewer')
  const row = await w.stores.identities.findOne({ externalId: 'u1' })
  assert.deepEqual([row.moving, row.placesWait], [undefined, undefined])
})

test('classes new on the school\'s list never go to a team that is being deleted, also when their teacher owns it: all to one other', async () => {
  const w = await feedWorld()
  const bio = await w.stores.classes.findOne({ externalId: 'k-bio-3' })
  const roster = rosterOf()
  const add = (id) => {
    roster.classes.push({ externalId: id, title: `Genetics ${id}`, courseId: null, schoolId: 's2', termIds: ['fall'], period: null, status: 'active' })
    roster.enrollments.push({ externalId: `e-${id}`, classId: id, userId: 't1', role: 'teacher', primary: true, status: 'active' })
  }
  add('n1')
  add('n2')
  w.io.intoTeam = async (id, join) => (id === bio.orgId ? null : join())
  assert.equal((await w.sync(roster)).ok, true)
  add('n3')
  assert.equal((await w.sync(roster)).ok, true)
  const made = await Promise.all(['n1', 'n2', 'n3'].map((externalId) => w.stores.classes.findOne({ externalId })))
  assert.deepEqual(made.map((one) => one.teacherUserId), Array(3).fill(bio.teacherUserId))
  assert.ok(made[0].orgId && made[0].orgId !== bio.orgId, 'another team')
  assert.deepEqual(new Set(made.map((one) => one.orgId)).size, 1, 'the same one for all, in this sync and the next')
  assert.equal((await w.stores.classes.findOne({ externalId: 'k-bio-3' })).orgId, bio.orgId, 'the class that is there stays where it is')
})
