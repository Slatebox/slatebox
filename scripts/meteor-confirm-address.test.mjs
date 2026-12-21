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
const { VIEWER_CLIENT_ID } = await import('../web/app/server/oauth/viewer.mjs')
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

test('while an account is being set up again nobody signs in to it, except the reset that does it; a sign-in finishes one that was only left marked', async () => {
  const passes = async (attempt) => {
    for (const gate of gates) try { await gate({ allowed: true, type: 'password', ...attempt }) } catch (e) { if (e.error === 'clearing') return false }
    return true
  }
  await made({ addressClearing: { address } })
  assert.equal(await passes({ user: await get(), methodName: 'login' }), false)
  assert.equal(await passes({ user: await get(), methodName: 'resetPassword' }), true)
  await db.users.updateOne({ _id: 'pat' }, { $set: { emails: [{ address, verified: true }] } })
  assert.equal(await passes({ user: await get(), methodName: 'login', allowed: false }), false) // a wrong password finishes nothing
  assert.ok((await get()).addressClearing)
  assert.equal(await passes({ user: await get(), methodName: 'login' }), true)
  assert.equal((await get()).addressClearing, undefined)
})

// ---- a change of address, at the server's own methods ----
const signedInWith = (extra) => ({ services: { resume: { loginTokens: [{ hashedToken: 'laptop', when: new Date() }, { hashedToken: 'tablet', when: new Date() }, { hashedToken: 'mailed', when: new Date(), emailedTo: address }] }, ...extra } })
async function changing(services) {
  await made({ emails: [{ address, verified: true }], ...signedInWith(services) })
  await Passkeys.removeAsync({ _id: 'key' })
  await call('users.changeEmail', 'pat', 'laptop', { email: 'new@example.test' })
  mails.length = 0
  return { kind: 'verify', token: (await get()).services.email.verificationTokens[0].token }
}
const asked = (e) => e.error === 'prove'
const confirmIn = (session, opened, proof) => call('confirmAddress.confirm', session && 'pat', session, { ...opened, proof })

test('a change is confirmed by a plain yes where it was asked for, and elsewhere only without a password', async () => {
  const withPassword = { password: { bcrypt: 'x', plain: 'theirs' } }
  for (const session of ['tablet', 'mailed']) {
    meteor.resetDb()
    const opened = await changing(withPassword)
    assert.equal((await call('confirmAddress.look', 'pat', session, opened)).prove, true)
    await assert.rejects(confirmIn(session, opened, { mine: true }), asked)
    await assert.rejects(confirmIn(session, opened, { session: true }), asked)
    assert.deepEqual((await get()).emails, [{ address, verified: true }])
    await confirmIn(session, opened, { password: 'theirs' })
    assert.equal((await get()).emails[0].address, 'new@example.test')
    meteor.resetDb()
    const none = await changing({})
    await confirmIn(session, none, { mine: true })
    assert.equal((await get()).emails[0].address, 'new@example.test')
  }
  meteor.resetDb()
  const opened = await changing(withPassword)
  await assert.rejects(confirmIn('laptop', opened, { session: true }), asked)
  await confirmIn('laptop', opened, { mine: true })
  assert.deepEqual((await get()).emails, [{ address: 'new@example.test', verified: true }])
  assert.equal(mails.length, 1)
  assert.equal(mails[0].to, 'new@example.test')
  for (const place of [/A password, 3 browsers already signed in/, /tab=sign-in/, /tab=developer/, /tab=devices/]) assert.match(mails[0].text, place)
})

test("Meteor's verifyEmail, called directly, confirms no change of address in any browser", async () => {
  for (const services of [{}, { password: { bcrypt: 'x', plain: 'theirs' } }]) for (const session of ['laptop', 'tablet', 'mailed', null]) {
    meteor.resetDb()
    const { token } = await changing(services)
    await assert.rejects(call('verifyEmail', session && 'pat', session, token), (e) => e.error === 'confirm-first')
    assert.deepEqual((await get()).emails, [{ address, verified: true }])
  }
})

test('"This isn\'t my account" from a signed-in browser ends the change and the account keeps its address', async () => {
  const opened = await changing({ password: { bcrypt: 'x', plain: 'theirs' } })
  assert.deepEqual(await confirmIn('tablet', opened, { decline: true }), { state: 'declined', signOut: true })
  const user = await get()
  assert.deepEqual([user.emails, user.pendingEmail, user.services.password.plain], [[{ address, verified: true }], undefined, 'theirs'])
  await assert.rejects(confirmIn('laptop', opened, { mine: true }), (e) => e.error === 'gone')
})

test('asking for a link to an address, signed out, leaves a waiting change alone', async () => {
  const opened = await changing({})
  await call('users.generateSpecialUseLoginToken', null, null, { email: address })
  assert.equal((await call('confirmAddress.look', 'pat', 'laptop', opened)).state, 'question')
})

test('a server administrator takes an unconfirmed second address off an account, and nothing else', async () => {
  const run = (who, target) => call('users.removeUnconfirmedAddress', who, null, { userId: 'pat', address: target })
  await made({ emails: [{ address, verified: true }, { address: 'second@example.test', verified: false }] })
  await db.users.insertOne({ _id: 'admin', profile: {}, emails: [{ address: 'admin@example.test', verified: true }] })
  await assert.rejects(run('pat', 'second@example.test'), (e) => e.error === 'forbidden')
  await models.Permissions.insertAsync({ _id: 'u', userId: 'admin', claimId: CONSTANTS.claims.uberMensch._id })
  await assert.rejects(run('admin', address), (e) => e.error === 'not-removed')
  assert.equal(await run('admin', 'Second@example.test'), true)
  const user = await get()
  assert.deepEqual([user.emails, user.addressNotice.kind, user.services.password.plain], [[{ address, verified: true }], 'admin', 'theirs'])
  // the only address of an account stays, confirmed or not
  await db.users.updateOne({ _id: 'pat' }, { $set: { 'emails.0.verified': false } })
  await assert.rejects(run('admin', address), (e) => e.error === 'not-removed')
  assert.equal((await get()).emails.length, 1)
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

test('an account a school opens: its first address asks at the server\'s own methods, and the email names the school, the company and the phones', async () => {
  const school = async (services = {}) => {
    meteor.resetDb()
    mails.length = 0
    await db.ltiPlatforms.insertOne({ _id: 'canvas', name: 'Lincoln High Canvas' })
    await made({ services: { lti: { ids: ['canvas|7'] }, resume: { loginTokens: [{ hashedToken: 'laptop', when: new Date() }] }, email: { verificationTokens: [{ token: 'v1', address, when: new Date() }] }, ...services } })
    await Passkeys.removeAsync({ _id: 'key' })
  }
  const opened = { kind: 'verify', token: 'v1' }
  await school({ sso: { ids: ['c:1'] } })
  await models.SlateApiTokens.insertAsync({ _id: 'ph', userId: 'pat', kind: 'oauth', clientId: VIEWER_CLIENT_ID, revokedAt: null })
  assert.deepEqual((await call('confirmAddress.look', 'pat', 'laptop', opened)).schools, ['Lincoln High Canvas'])
  await assert.rejects(call('verifyEmail', 'pat', 'laptop', 'v1'), (e) => e.error === 'confirm-first')
  await assert.rejects(confirmIn('laptop', opened, { session: true }), asked)
  await confirmIn('laptop', opened, { mine: true })
  assert.equal((await get()).emails[0].verified, true)
  assert.match(mails[0].text, /Lincoln High Canvas \(your school\), Your company's sign-on, 1 browser already signed in, 1 API token or connected agent, 1 phone/)
  assert.match(mails[0].text, /Your school or your company: (write to info@slatebox\.com|ask whoever runs your Slatebox server)\./)
  await school()
  await confirmIn('laptop', opened, { decline: true })
  assert.deepEqual((await get()).emails, [])
  // a school portal's staff account: asked, unless the roster has this address for it
  for (const [email, state, role] of [[null, 'question', 'teacher'], ['other@example.test', 'question', 'teacher'], [address, 'yours', 'teacher'], [null, 'yours', 'student']]) {
    meteor.resetDb()
    await made()
    await db.rosterConnections.insertOne({ _id: 'r', name: 'Example District' })
    await db.rosterIdentities.insertOne({ _id: 'i', userId: 'pat', role, email, connectionId: 'r' })
    assert.equal((await call('confirmAddress.look', 'pat', 'laptop', opened)).state, state)
  }
})

test('when the school opens the account again its confirmed address hears of it; an unconfirmed one does not', async () => {
  // only a session from just now joins the two
  meteor.resetDb()
  await made({ emails: [{ address, verified: true }] })
  const session = (minutes) => ({ userId: 'pat', tokenHash: 'laptop', tokenWhen: new Date(Date.now() - minutes * 60_000) })
  assert.deepEqual([await confirmAddress.signedInRecently(session(1)), await confirmAddress.signedInRecently(session(60))], [true, false])
  for (const verified of [true, false]) {
    meteor.resetDb()
    mails.length = 0
    await made({ emails: [{ address, verified }] })
    await confirmAddress.tellSchoolOpens('pat', 'Lincoln High Canvas')
    assert.deepEqual(mails.map((mail) => [mail.to, mail.subject]), verified ? [[address, 'Your school opens your Slatebox account again']] : [])
  }
})
