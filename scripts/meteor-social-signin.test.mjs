// Connect Google / GitHub / Microsoft (web/app/server/social-signin/connect.js) and the provider answer's
// path through Meteor's oauth package (./meteor.js), run as Meteor runs them (2026-12-11 audit C4/T3: both
// files were pinned as text). A connection request is bound to the browser session that opened it (the
// login token on its DDP connection), is used once, and keeps who the person is, never a token. Each guard
// has a mutation in meteor-mutations.test.mjs that must turn a test below red.
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { CONNECT_METHODS } from '../web/app/imports/api/common/signin-methods.mjs'

await import('../web/app/server/social-signin/meteor.js')
const { db, OAuth, pendingCredentials } = meteor

const SESSION = { userId: 'ana', connection: { id: 'conn-ana' } }
// the same account signed in in another browser
const OTHER_SESSION = { userId: 'ana', connection: { id: 'conn-ana-phone' } }

beforeEach(async () => {
  meteor.resetDb()
  pendingCredentials.length = 0
  const now = new Date()
  await db.users.insertMany([
    {
      _id: 'ana',
      emails: [{ address: 'ana@example.com', verified: true }],
      services: {
        password: { bcrypt: 'stand-in' },
        resume: { loginTokens: [{ hashedToken: 'h-ana-laptop', when: now }, { hashedToken: 'h-ana-phone', when: now }] },
      },
    },
    { _id: 'bo', emails: [{ address: 'bo@example.com', verified: true }], services: { password: { bcrypt: 'stand-in' } } },
  ])
  await db.meteor_accounts_loginServiceConfiguration.insertOne({ _id: 'cfg-google', service: 'google', clientId: 'client-google', loginStyle: 'popup' })
  meteor.loginToken('conn-ana', 'h-ana-laptop')
  meteor.loginToken('conn-ana-phone', 'h-ana-phone')
})

const googleAnswer = (id, extra = {}) => ({
  serviceName: 'google',
  serviceData: { id, email: 'ana.personal@gmail.com', verified_email: true, accessToken: 'ya29.secret-access-token', refreshToken: 'refresh-secret', idToken: 'id-token', ...extra },
  options: {},
})
// The provider's return, as Meteor's oauth package hands it on: parked under the OAuth state's credential token.
const providerReturns = (token, answer, secret) => OAuth._storePendingCredential(token, answer, secret)
const start = (ctx = SESSION) => meteor.call(CONNECT_METHODS.start, ctx, { service: 'google', style: 'popup' })
const finish = (ctx, args) => meteor.call(CONNECT_METHODS.finish, ctx, args)
const failsWith = (code) => (error) => error?.error === code

test('connect: the session that opened the request finishes it, and only who the person is is kept', async () => {
  const { token } = await start()
  await providerReturns(token, googleAnswer('google-111'), 'secret-1')
  // a connection request's answer is never parked for a login
  assert.deepEqual(pendingCredentials, [])
  assert.deepEqual(await finish(SESSION, { token, secret: 'secret-1' }), { status: 'connected', service: 'google' })
  const ana = await db.users.findOne({ _id: 'ana' })
  assert.equal(ana.services.google.id, 'google-111')
  for (const key of ['accessToken', 'refreshToken', 'idToken']) assert.equal(ana.services.google[key], undefined, key)
  const request = (await db.signInConnects.find({}).toArray())[0]
  assert.equal(JSON.stringify(request).includes('secret-access-token'), false)
})

test('connect: a request is bound to its browser session: another session of the same account cannot finish it', async () => {
  const { token } = await start()
  await providerReturns(token, googleAnswer('google-222'), 'secret-2')
  await assert.rejects(finish(OTHER_SESSION, { token, secret: 'secret-2' }), failsWith('expired'))
  await assert.rejects(finish({ userId: 'bo', connection: { id: 'conn-bo' } }, { token, secret: 'secret-2' }), failsWith('session'))
  assert.equal((await db.users.findOne({ _id: 'ana' })).services.google, undefined)
  // the session that opened it still can
  assert.equal((await finish(SESSION, { token, secret: 'secret-2' })).status, 'connected')
})

test('connect: no login token on the connection (an API or agent token) never starts or finishes one', async () => {
  meteor.loginToken('conn-ana', null)
  await assert.rejects(start(), failsWith('session'))
  assert.deepEqual(await db.signInConnects.find({}).toArray(), [])
})

test('connect: a request is used once', async () => {
  const { token } = await start()
  await providerReturns(token, googleAnswer('google-333'), 'secret-3')
  assert.equal((await finish(SESSION, { token, secret: 'secret-3' })).status, 'connected')
  await assert.rejects(finish(SESSION, { token, secret: 'secret-3' }), failsWith('expired'))
})

test('connect: two finishes at once (two tabs): one connects, the other is told the request is used', async () => {
  const { token } = await start()
  await providerReturns(token, googleAnswer('google-336'), 'secret-36')
  const results = await Promise.allSettled([finish(SESSION, { token, secret: 'secret-36' }), finish(SESSION, { token, secret: 'secret-36' })])
  assert.deepEqual(results.filter((r) => r.status === 'fulfilled').map((r) => r.value.status), ['connected'])
  assert.deepEqual(results.filter((r) => r.status === 'rejected').map((r) => r.reason.error), ['expired'])
})

test('connect: the first provider answer is the one kept; a second answer for the same request is ignored', async () => {
  const { token } = await start()
  await providerReturns(token, googleAnswer('google-444'), 'secret-4')
  await providerReturns(token, googleAnswer('attacker-999'), 'secret-attacker')
  await assert.rejects(finish(SESSION, { token, secret: 'secret-attacker' }), failsWith('expired'))
  assert.equal((await finish(SESSION, { token, secret: 'secret-4' })).status, 'connected')
  assert.equal((await db.users.findOne({ _id: 'ana' })).services.google.id, 'google-444')
})

test('sign-in: a provider answer for a login is parked with who the person is, never a token', async () => {
  await providerReturns('login-state-token', googleAnswer('google-555'), 'login-secret')
  assert.equal(pendingCredentials.length, 1)
  const parked = pendingCredentials[0].credential.serviceData
  assert.equal(parked.id, 'google-555')
  for (const key of ['accessToken', 'refreshToken', 'idToken']) assert.equal(parked[key], undefined, key)
})

test('signInProviders.*: only a server administrator lists or changes sign-in providers', async () => {
  for (const ctx of [{ userId: 'ana' }, {}]) {
    await assert.rejects(meteor.call('signInProviders.list', ctx), failsWith(403))
    await assert.rejects(meteor.call('signInProviders.set', ctx, { service: 'google', clientId: 'evil-client', secret: 'evil-secret' }), failsWith(403))
    await assert.rejects(meteor.call('signInProviders.clear', ctx, { service: 'google' }), failsWith(403))
  }
  assert.equal((await db.meteor_accounts_loginServiceConfiguration.findOne({ service: 'google' })).clientId, 'client-google')
  assert.deepEqual(await db.signInProviders.find({}).toArray(), [])
})

test('connect: an account that holds certificates or runs a class list is not empty, so it is never offered for removal', async () => {
  const separate = { _id: 'cy', isAnonymous: false, signedUpWith: 'google', emails: [{ address: 'cy@example.com', verified: true }], services: { google: { id: 'google-cy' } }, createdAt: new Date() }
  await db.users.insertOne(separate)
  const answer = async (secret) => {
    const { token } = await start()
    await providerReturns(token, googleAnswer('google-cy'), secret)
    return { token, done: finish(SESSION, { token, secret }) }
  }
  for (const [collection, row] of [
    ['learnCertificates', { _id: 'cert-1', learner: { userId: 'cy', name: 'Cy' } }],
    ['rosterConnections', { _id: 'list-1', source: 'manual', ownerUserId: 'cy', adminUserIds: [] }],
    ['rosterConnections', { _id: 'list-2', source: 'manual', ownerUserId: 'dee', adminUserIds: ['cy'] }],
  ]) {
    await db[collection].insertOne(row)
    await assert.rejects((await answer(`secret-${row._id}`)).done, failsWith('other-account'), row._id)
    await db[collection].deleteOne({ _id: row._id })
  }
  // with nothing in it, it is offered; a certificate moved to it before the yes keeps it, with its sign-in
  const { token, done } = await answer('secret-empty')
  assert.equal((await done).status, 'merge-offer')
  await db.learnCertificates.insertOne({ _id: 'cert-2', learner: { userId: 'cy', name: 'Cy' } })
  await assert.rejects(meteor.call(CONNECT_METHODS.merge, SESSION, { token }), failsWith('not-empty'))
  assert.equal((await db.users.findOne({ _id: 'cy' })).services.google.id, 'google-cy')
  assert.equal(await db.learnCertificates.countDocuments({ _id: 'cert-2' }), 1)
})
