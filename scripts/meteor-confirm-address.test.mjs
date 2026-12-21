// Every way an address gets confirmed, through the server's own methods (scripts/meteor-stubs.mjs): called
// directly, without the page, each keeps to the rules of server/confirm-address/core.mjs.
import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const server = join(root, 'web/app/server')
process.chdir(join(root, 'web/app'))
meteor.mock('server/cloud-lock-meteor', { cloudOn: () => true, paymentsOn: () => false, requireCloudLicense() {} })

const { Accounts } = await import('meteor/accounts-base')
const { Meteor } = await import('meteor/meteor')
const { Email } = await import('meteor/email')
const { db } = meteor
const mails = []
const gates = []
let stamp = 0
Email.sendAsync = async (mail) => { mails.push(mail) }
Accounts._generateStampedLoginToken = () => ({ token: `t${++stamp}`, when: new Date() })
Accounts._insertLoginToken = async (id, { token, ...rest }) => db.users.updateOne({ _id: id }, { $push: { 'services.resume.loginTokens': { ...rest, hashedToken: `hashed:${token}` } } })
Accounts._getPasswordResetTokenLifetimeMs = () => 86_400_000
Accounts._getPasswordEnrollTokenLifetimeMs = () => 86_400_000
Accounts.sendVerificationEmail = async (id) => { mails.push({ verify: id }) }
Accounts.sendResetPasswordEmail = async (id) => { mails.push({ reset: id }) }
Accounts.setPasswordAsync = async (id, plain) => db.users.updateOne({ _id: id }, { $set: { 'services.password': { bcrypt: 'x', plain } } })
Accounts.validateLoginAttempt = (fn) => { gates.push(fn); return { stop() {} } }
Accounts.urls = { verifyEmail: (token) => `/verify-email/${token}` }
Accounts.emailTemplates = { from: 'x', verifyEmail: { subject: () => 's', text: (user, url) => url, html: () => 'h' } }
// Meteor's own reset, as far as the wrapper sees it: the password, the confirmed address, every session gone.
Meteor.server.method_handlers.resetPassword = async function meteorReset(token, password) {
  const user = await db.users.findOne({ 'services.password.reset.token': token })
  if (!user) throw new Meteor.Error(403, 'Token expired')
  await db.users.updateOne({ _id: user._id }, { $set: { 'emails.0.verified': true, 'services.password': { bcrypt: 'x', plain: password }, 'services.resume.loginTokens': [] } })
  return { userId: user._id }
}
const handlers = Meteor.server.method_handlers

const main = readFileSync(join(server, 'main.js'), 'utf8')
for (const [, specifier] of main.matchAll(/^import\s+(?:[^'"]+\s+from\s+)?['"](\.{1,2}\/[^'"]+)['"]/gm)) {
  const base = join(server, specifier)
  const file = ['', '.js', '.mjs', '/index.js', '/index.mjs'].map((ext) => base + ext).find((path) => existsSync(path) && statSync(path).isFile())
  if (file) await import(pathToFileURL(file).href).catch((error) => { if (/confirm-address|account-review/.test(specifier)) throw error })
}
const models = await import('../web/app/imports/api/common/models.js')
const { Passkeys } = await import('../web/app/server/passkeys/meteor.js')
const { confirmAddress } = await import('../web/app/server/confirm-address/host.mjs')
const { CONSTANTS } = { CONSTANTS: (await import('../web/app/imports/api/common/constants.js')).default }

const call = (name, userId, session, ...args) => {
  if (session) meteor.loginToken('c1', session)
  // Meteor's own methods are wrapped on its server's list of handlers
  const own = Object.hasOwn(handlers, name) && handlers[name]
  if (own) return own.apply({ userId: userId || null, connection: { id: session ? 'c1' : 'c0' } }, args)
  return meteor.call(name, { userId: userId || null, connection: { id: session ? 'c1' : 'c0' } }, ...args)
}
const get = (id = 'pat') => db.users.findOne({ _id: id })
const address = 'pat@example.test'
async function made(over = {}) {
  await db.users.insertOne({
    _id: 'pat', isAnonymous: false, createdAt: new Date(), profile: { firstName: 'Pat' }, emails: [{ address, verified: false }],
    services: { password: { bcrypt: 'x', plain: 'theirs' }, resume: { loginTokens: [{ hashedToken: 'laptop', when: new Date() }] }, email: { verificationTokens: [{ token: 'v1', address, when: new Date() }] } },
    ...over,
  })
  await models.SlateApiTokens.insertAsync({ _id: 'tok', userId: 'pat', kind: 'oauth', revokedAt: null })
  await models.APILinks.insertAsync({ _id: 'api', userId: 'pat' })
  await Passkeys.insertAsync({ _id: 'key', userId: 'pat', credentialId: 'c' })
}
beforeEach(() => { meteor.resetDb(); mails.length = 0 })

const nothingLeft = async () => {
  const user = await get()
  assert.equal(user.services.password, undefined)
  assert.ok((await models.SlateApiTokens.findOneAsync({ _id: 'tok' })).revokedAt, 'API tokens and connected agents')
  assert.equal(await models.APILinks.findOneAsync({ _id: 'api' }), undefined)
  assert.equal(await Passkeys.findOneAsync({ _id: 'key' }), undefined)
}

test("Meteor's verifyEmail, called directly: only the browser that is signed in confirms", async () => {
  await made()
  const before = await get()
  await assert.rejects(call('verifyEmail', null, null, 'v1'), (e) => e.error === 'confirm-first')
  assert.deepEqual(await get(), before)
  assert.deepEqual(await call('verifyEmail', 'pat', 'laptop', 'v1'), { userId: 'pat' })
  const user = await get()
  assert.deepEqual([user.emails[0].verified, user.services.password.plain, user.services.resume.loginTokens.length], [true, 'theirs', 1])
  assert.equal((await models.SlateApiTokens.findOneAsync({ _id: 'tok' })).revokedAt, null)
  assert.equal(mails.length, 0)
})

test('an emailed sign-in link to an address nobody confirmed signs nobody in until the person has chosen', async () => {
  await made()
  await models.LoginLinks.insertAsync({ _id: 'in', userId: 'pat', email: address, createdAt: new Date() })
  await assert.rejects(call('users.attemptLoginWithLink', null, null, { token: 'in' }), (e) => e.error === 'confirm-first')
  await nothingChanged()
  const out = await call('confirmAddress.confirm', null, null, { kind: 'link', token: 'in', proof: { clear: true } })
  await nothingLeft()
  assert.equal((await get()).emails[0].verified, true)
  // and the page's next step: a password, once, from this session only
  const session = `hashed:${out.token}`
  await assert.rejects(call('confirmAddress.setPassword', 'pat', 'laptop', { password: 'a new one' }), (e) => e.error === 'not-now')
  await assert.rejects(call('confirmAddress.setPassword', 'pat', session, { password: 'short' }), (e) => e.error === 'weak-password')
  assert.equal(await call('confirmAddress.setPassword', 'pat', session, { password: 'a new one' }), true)
  await assert.rejects(call('confirmAddress.setPassword', 'pat', session, { password: 'another one' }), (e) => e.error === 'not-now')
  assert.equal((await get()).services.password.plain, 'a new one')
})
async function nothingChanged() {
  const user = await get()
  assert.deepEqual([user.emails[0].verified, user.services.password.plain], [false, 'theirs'])
  assert.ok(await models.LoginLinks.findOneAsync({ _id: 'in' }))
}

test('the password on another device keeps everything, and an email lists what can sign in', async () => {
  await made()
  const out = await call('confirmAddress.confirm', null, null, { kind: 'verify', token: 'v1', proof: { password: 'theirs' } })
  assert.equal(out.kept, true)
  assert.equal((await models.SlateApiTokens.findOneAsync({ _id: 'tok' })).revokedAt, null)
  const [mail] = mails
  assert.equal(mail.to, address)
  assert.match(mail.text, /A password, 1 passkey, 1 browser already signed in, 1 API token or connected agent/)
})

test("Meteor's resetPassword: an address nobody confirmed loses every other way in; a confirmed one does not", async () => {
  const password = { digest: 'a'.repeat(64), algorithm: 'sha-256' }
  const reset = { token: 'r1', email: address, when: new Date() }
  await made({ services: { password: { plain: 'theirs', bcrypt: 'x', reset }, google: { id: 'g' }, resume: { loginTokens: [] } } })
  await call('resetPassword', null, null, 'r1', password)
  let user = await get()
  assert.deepEqual([user.services.google, user.services.password.plain, user.addressClearing], [undefined, password, undefined])
  assert.ok((await models.SlateApiTokens.findOneAsync({ _id: 'tok' })).revokedAt)
  meteor.resetDb()
  await made({ emails: [{ address, verified: true }], services: { password: { plain: 'theirs', bcrypt: 'x', reset }, google: { id: 'g' }, resume: { loginTokens: [] } } })
  await call('resetPassword', null, null, 'r1', password)
  user = await get()
  assert.equal(user.services.google.id, 'g')
  assert.equal((await models.SlateApiTokens.findOneAsync({ _id: 'tok' })).revokedAt, null)
})

test('a provider that vouches for an address nobody confirmed: every earlier way in ends', async () => {
  await made({ services: { github: { id: 7 }, password: { bcrypt: 'x' }, resume: { loginTokens: [{ hashedToken: 'laptop' }] } } })
  assert.equal(await confirmAddress.vouched('pat', address), true)
  const user = await get()
  assert.deepEqual([user.emails[0].verified, Object.keys(user.services)], [true, ['resume']])
  await nothingLeft()
  assert.equal(await confirmAddress.vouched('pat', address), false)
})

test('while an account is being set up again nobody signs in to it, except the reset that does it', async () => {
  const user = { _id: 'pat', addressClearing: {} }
  const passes = (attempt) => gates.map((gate) => { try { gate({ allowed: true, type: 'password', ...attempt }); return true } catch (e) { return e.error !== 'clearing' } }).every(Boolean)
  assert.equal(passes({ user, methodName: 'login' }), false)
  assert.equal(passes({ user, methodName: 'resetPassword' }), true)
})

for (const [name, args] of [['users.changeEmail', { email: 'new@example.test' }], ['users.identify', { email: 'new@example.test', firstName: 'P' }]]) {
  test(`${name}: the current address stays until the new one is confirmed`, async () => {
    await made({ emails: [{ address, verified: true }] })
    assert.equal(await call(name, 'pat', 'laptop', args), true)
    const user = await get()
    assert.deepEqual([user.emails, user.pendingEmail.address], [[{ address, verified: true }], 'new@example.test'])
    assert.deepEqual(mails.map((mail) => mail.to), ['new@example.test', address])
  })
  test(`${name}: a session signed in long ago confirms it's you first`, async () => {
    const when = new Date(Date.now() - 3_600_000)
    await made({ emails: [{ address, verified: true }], services: { password: { bcrypt: 'x', plain: 'theirs' }, resume: { loginTokens: [{ hashedToken: 'laptop', when }] } } })
    await assert.rejects(call(name, 'pat', 'laptop', args), (e) => e.error === 'confirm-first')
    assert.equal((await get()).pendingEmail, undefined)
  })
}

test("a team's admin changes neither the owner's address nor one its person confirmed", async () => {
  await db.users.insertMany([
    { _id: 'boss', orgId: 'team', isOrgOwner: true, profile: {}, emails: [{ address: 'boss@example.test', verified: false }] },
    { _id: 'mem', orgId: 'team', profile: {}, emails: [{ address: 'mem@example.test', verified: true }] },
    { _id: 'new', orgId: 'team', profile: {}, emails: [{ address: 'typo@example.test', verified: false }] },
    { _id: 'admin', orgId: 'team', profile: {}, emails: [{ address: 'admin@example.test', verified: true }] },
  ])
  await models.Permissions.insertAsync({ _id: 'p', userId: 'admin', orgId: 'team', claimId: CONSTANTS.claims.admin._id })
  const added = []
  Accounts.addEmailAsync = async (id, to) => { added.push([id, to]) }
  Accounts.removeEmail = async () => {}
  assert.match(await call('users.update', 'admin', null, { userId: 'boss', email: 'x@example.test' }), /owner/)
  assert.match(await call('users.update', 'admin', null, { userId: 'mem', email: 'x@example.test' }), /only they/)
  await call('users.update', 'admin', null, { userId: 'new', email: 'x@example.test' })
  assert.deepEqual(added, [['new', 'x@example.test']])
})

test('what can act by itself waits until it was looked at; the review is the account\'s own', async () => {
  await made()
  await models.ProviderKeys.insertAsync({ _id: 'k1', ownerType: 'user', ownerId: 'pat', provider: 'openai', name: 'Mine' })
  await models.ProviderKeys.insertAsync({ _id: 'k2', ownerType: 'user', ownerId: 'sam', provider: 'openai', name: 'Theirs' })
  const out = await call('confirmAddress.confirm', null, null, { kind: 'verify', token: 'v1', proof: { clear: true } })
  assert.equal(out.review, true)
  const { accountHeld } = await import('../web/app/server/account-review/hold.js')
  assert.equal(await accountHeld('pat'), true)
  const page = await call('accountReview.list', 'pat', null)
  assert.deepEqual(page.items.map((item) => [item.kind, item.id, item.waits]), [['ownAI', 'k1', true]])
  await call('accountReview.decide', 'pat', null, { kind: 'ownAI', id: 'k2', keep: false })
  assert.ok(await models.ProviderKeys.findOneAsync({ _id: 'k2' }))
  assert.equal((await call('accountReview.keepAll', 'pat', null)).done, true)
  assert.equal(await accountHeld('pat'), false)
  assert.ok(await models.ProviderKeys.findOneAsync({ _id: 'k1' }))
  await assert.rejects(call('accountReview.list', null, null), (e) => e.error === 'sign-in')
})

test('a new link stops the older ones, and holds no session until it is used', async () => {
  await made({ emails: [{ address, verified: true }] })
  await call('users.generateSpecialUseLoginToken', null, null, { email: address })
  const first = (await models.LoginLinks.findOneAsync({ userId: 'pat' }))._id
  assert.equal((await get()).services.resume.loginTokens.length, 1)
  await call('users.generateSpecialUseLoginToken', null, null, { email: address })
  assert.equal(await call('users.attemptLoginWithLink', null, null, { token: first }), null)
  const second = (await models.LoginLinks.findOneAsync({ userId: 'pat' }))._id
  assert.match(await call('users.attemptLoginWithLink', null, null, { token: second }), /^t\d+$/)
  assert.equal((await get()).services.resume.loginTokens.at(-1).emailedTo, address)
})
