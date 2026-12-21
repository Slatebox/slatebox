// Confirming an account's address (server/confirm-address/core.mjs) against a real MongoDB: what each
// kind of account is offered, what a link changes and when, and what ends when the person cannot show
// the account is theirs.
import test, { after, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { openReplicaSet, replicaSetUnavailable } from './mongo-replset.mjs'
import { adminAddressRefusal, createAddressChange, createConfirmAddress, linkHash, secondAddress } from '../web/app/server/confirm-address/core.mjs'
import { waitingChange } from '../web/app/imports/api/common/confirm-address.mjs'

const NOW = Date.UTC(2026, 11, 21, 12)
const DAY = 86_400_000
const skip = replicaSetUnavailable('SLATEBOX_TEST_CONFIRM_MONGO_PORT')
let set, db, users, links, calls, fail, passkeys, now, tries

before(async () => {
  if (skip) return
  set = await openReplicaSet('SLATEBOX_TEST_CONFIRM_MONGO_PORT')
  db = set.client.db(`slatebox_confirm_${process.pid}`)
  users = db.collection('users')
  links = db.collection('loginLinks')
})
after(async () => {
  if (!set) return
  await db.dropDatabase()
  await set.close()
})
beforeEach(async () => {
  if (skip) return
  await db.dropDatabase()
  await users.createIndex({ 'emails.address': 1 }, { unique: true, sparse: true })
  calls = []
  fail = {}
  passkeys = {}
  now = NOW
  tries = 0
})

const core = (over = {}) => createConfirmAddress({
  users, loginLinks: links, verificationMs: () => 3 * DAY, purchaseLive: (row, at) => row.expiresAt > new Date(at),
  movePurchase: async (row) => { if (fail.move) throw new Error('down'); calls.push(['move', row._id]) },
  checkPassword: async (user, password) => user.services.password.bcrypt === `h:${password}`,
  checkPasskey: async (ctx, link, response) => response.userId,
  checkProvider: async (ctx, link, user, answer) => answer.id === user.services.google?.id,
  passkeyCount: async (id) => passkeys[id] || 0,
  takeTry: async () => (++tries > 10 ? 60 : null),
  endOtherWaysIn: async (id, how) => { if (fail.end) throw new Error('down'); calls.push(['end', id, how]) },
  findReview: async () => Boolean(fail.review),
  issueSession: async (id, extra = {}) => {
    const token = `s${calls.length}`
    await users.updateOne({ _id: id }, { $push: { 'services.resume.loginTokens': { hashedToken: `h${token}`, when: new Date(now), ...extra } } })
    return token
  },
  confirmed: async (id, how) => { calls.push(['confirmed', id, how.kept]) },
  tellKept: async (user, address) => { calls.push(['mail', address]) },
  tellDeclined: async (user, { to, address }) => { calls.push(['declined', to, address]) },
  now: () => now,
  ...over,
})

const entry = (token, address = 'pat@example.test') => ({ token, address, when: new Date(NOW - 1000) })
async function made(services = {}, rest = {}) {
  const doc = {
    _id: 'pat', createdAt: new Date(NOW - DAY), emails: [{ address: 'pat@example.test', verified: false }],
    ...rest,
    services: { password: { bcrypt: 'h:theirs' }, resume: { loginTokens: [{ hashedToken: 'laptop', when: new Date(NOW - DAY) }] }, email: { verificationTokens: [entry('v1')] }, ...services },
  }
  await users.insertOne(doc)
  return doc
}
const refused = (code) => (error) => error.code === code
const get = () => users.findOne({ _id: 'pat' })
const verify = (token = 'v1') => ({ kind: 'verify', token })
const phone = { userId: null, tokenHash: null }

test('opening a link changes nothing, for all three kinds', { skip }, async () => {
  await made()
  await links.insertMany([
    { _id: 'in', userId: 'pat', email: 'pat@example.test', createdAt: new Date(NOW) },
    { _id: 'buy', userId: 'pat', email: 'pat@example.test', mergeFrom: 'guest', expiresAt: new Date(NOW + DAY) },
  ])
  const before = [await get(), await links.find().toArray()]
  for (const link of [verify(), { kind: 'link', token: 'in' }, { kind: 'link', token: 'buy' }]) {
    const page = await core().look(phone, link)
    assert.equal(page.state, 'ask')
    assert.deepEqual(page.offers, { password: true, passkey: false, providers: [] })
    assert.equal(page.purchase, link.token === 'buy')
  }
  await assert.rejects(core().signInWithLink('in'), refused('confirm-first'))
  await assert.rejects(core().signInWithLink('buy'), refused('confirm-first'))
  assert.deepEqual([await get(), await links.find().toArray()], before)
  assert.deepEqual(calls, [])
})

// Every kind of account, and what its page offers.
const ACCOUNTS = [
  ['a password', { password: { bcrypt: 'x' } }, 0, { password: true, passkey: false, providers: [] }],
  ['a passkey only', { password: undefined }, 1, { password: false, passkey: true, providers: [] }],
  ['Google only', { password: undefined, google: { id: 'g1' } }, 0, { password: false, passkey: false, providers: ['google'] }],
  ['GitHub and Microsoft', { password: undefined, github: { id: 7 }, microsoft: { id: 'm' } }, 0, { password: false, passkey: false, providers: ['github', 'microsoft'] }],
  ['a guest who bought Pro', { password: undefined }, 0, { password: false, passkey: false, providers: [] }],
  ['an invited teammate', { password: { enroll: { token: 'e' } } }, 0, { password: false, passkey: false, providers: [] }],
  ['a roster teacher', { password: undefined }, 0, { password: false, passkey: false, providers: [] }],
  ['a directory account', { password: undefined, sso: { ids: ['c:1'] } }, 0, { password: false, passkey: false, providers: [] }],
]
for (const [name, services, keys, offers] of ACCOUNTS) {
  test(`the page of ${name}`, { skip }, async () => {
    await made(services)
    passkeys.pat = keys
    const page = await core().look(phone, verify())
    assert.deepEqual([page.state, page.offers, page.clear], ['ask', offers, true])
    assert.deepEqual(Object.keys(page).sort(), ['address', 'change', 'changedAt', 'clear', 'createdAt', 'offers', 'purchase', 'state'])
  })
}

test('the browser that is signed in keeps everything, and no email is sent', { skip }, async () => {
  await made()
  const ctx = { userId: 'pat', tokenHash: 'laptop' }
  assert.equal((await core().look(ctx, verify())).state, 'yours')
  assert.deepEqual(await core().confirm(ctx, { ...verify(), proof: { session: true } }), { state: 'confirmed', kept: true, change: false })
  const user = await get()
  assert.equal(user.emails[0].verified, true)
  assert.equal(user.services.password.bcrypt, 'h:theirs')
  assert.equal(user.services.resume.loginTokens.length, 1)
  assert.deepEqual(calls, [['confirmed', 'pat', true]])
})

test('a session made by an emailed link to that address, another account, or a session that ended proves nothing', { skip }, async () => {
  await made({ resume: { loginTokens: [{ hashedToken: 'mail', emailedTo: 'pat@example.test' }] } })
  for (const ctx of [{ userId: 'pat', tokenHash: 'mail' }, { userId: 'sam', tokenHash: 'mail' }, { userId: 'pat', tokenHash: 'gone' }]) {
    assert.equal((await core().look(ctx, verify())).state, 'ask')
    await assert.rejects(core().confirm(ctx, { ...verify(), proof: { session: true } }), refused('prove'))
  }
  assert.equal((await get()).emails[0].verified, false)
})

test('the right password on another device keeps everything and sends the summary', { skip }, async () => {
  await made({ google: { id: 'g1' } })
  const out = await core().confirm(phone, { ...verify(), proof: { password: 'theirs' } })
  assert.equal(out.kept, true)
  assert.ok(out.token)
  const user = await get()
  assert.equal(user.services.google.id, 'g1')
  assert.equal(user.services.resume.loginTokens.length, 2)
  assert.equal(user.accountHold, undefined)
  assert.deepEqual(calls.filter(([name]) => name !== 'confirmed'), [['mail', 'pat@example.test']])
})

test('a wrong proof uses up nothing and clears nothing, and tries are limited', { skip }, async () => {
  await made({ google: { id: 'g1' } })
  const before = await get()
  for (const [proof, code] of [[{ password: 'no' }, 'wrong-password'], [{ passkey: { userId: 'sam' } }, 'not-proven'], [{ provider: { id: 'g2' } }, 'not-proven'], [{}, 'wrong-password']])
    await assert.rejects(core().confirm(phone, { ...verify(), proof }), refused(code))
  for (let i = 0; i < 6; i++) await assert.rejects(core().confirm(phone, { ...verify(), proof: { password: 'no' } }), refused('wrong-password'))
  await assert.rejects(core().confirm(phone, { ...verify(), proof: { password: 'theirs' } }), refused('too-many'))
  assert.deepEqual(await get(), before)
  assert.deepEqual(calls, [])
})

test('a passkey or a provider that is on the account keeps everything', { skip }, async () => {
  for (const proof of [{ passkey: { userId: 'pat' } }, { provider: { id: 'g1' } }]) {
    await users.deleteMany({})
    await made({ google: { id: 'g1' } })
    assert.equal((await core().confirm(phone, { ...verify(), proof })).kept, true)
  }
})

test('without proof every way in ends before the address is confirmed', { skip }, async () => {
  await made({ google: { id: 'g1' }, sso: { ids: ['c:1'] }, lti: { ids: ['l'] }, passkey: { id: 'p' } }, { signInMethods: { google: {} }, orgId: 'team' })
  await links.insertOne({ _id: 'in', userId: 'pat', email: 'pat@example.test' })
  let during
  const out = await core({ endOtherWaysIn: async () => { during ||= await get() } }).confirm(phone, { ...verify(), proof: { clear: true } })
  assert.equal(during.emails[0].verified, false)
  assert.deepEqual(Object.keys(during.services).sort(), ['email', 'resume'])
  const user = await get()
  assert.deepEqual([out.kept, out.review, user.emails[0].verified, user.orgId], [false, false, true, 'team'])
  assert.deepEqual(Object.keys(user.services), ['resume'])
  assert.deepEqual(user.services.resume.loginTokens.map((row) => row.emailedTo), ['pat@example.test'])
  for (const field of ['addressClearing', 'accountHold', 'signInMethods']) assert.equal(user[field], undefined, field)
  assert.equal(await links.countDocuments(), 0)
  assert.equal((await core().look(phone, verify())).state, 'gone')
})

test('what can act by itself waits when there is something to look at', { skip }, async () => {
  await made()
  fail.review = true
  assert.equal((await core().confirm(phone, { ...verify(), proof: { clear: true } })).review, true)
  assert.deepEqual((await get()).accountHold.since, new Date(NOW))
})

test('a clearing that stops halfway leaves the address unconfirmed, takes no proof, and is finished by the link', { skip }, async () => {
  await made()
  fail.end = true
  await assert.rejects(core().confirm(phone, { ...verify(), proof: { clear: true } }))
  const user = await get()
  assert.deepEqual([user.emails[0].verified, user.services.password, Boolean(user.addressClearing)], [false, undefined, true])
  assert.equal((await core().look(phone, verify())).state, 'finish')
  await assert.rejects(core().confirm(phone, { ...verify(), proof: { password: 'theirs' } }), refused('clearing'))
  fail.end = false
  assert.equal((await core().confirm(phone, { ...verify(), proof: { clear: true } })).state, 'confirmed')
  assert.equal((await get()).emails[0].verified, true)
})

test('a password checked in one tab while another clears brings nothing back', { skip }, async () => {
  await made()
  const slow = core({ checkPassword: async () => { await core().confirm(phone, { ...verify(), proof: { clear: true } }); return true } })
  await assert.rejects(slow.confirm(phone, { ...verify(), proof: { password: 'theirs' } }), refused('gone'))
  assert.equal((await get()).services.password, undefined)
})

test('two presses of the same choice end with one confirmed account', { skip }, async () => {
  await made()
  const out = await Promise.allSettled([1, 2].map(() => core().confirm(phone, { ...verify(), proof: { clear: true } })))
  assert.ok(out.some((row) => row.status === 'fulfilled'))
  const user = await get()
  assert.deepEqual([user.emails[0].verified, user.addressClearing, user.services.password], [true, undefined, undefined])
})

test('a sign-in link to a confirmed address signs in once, with no extra page', { skip }, async () => {
  await made({}, { emails: [{ address: 'Pat@example.test', verified: true }] })
  await links.insertOne({ _id: 'in', userId: 'pat', email: 'pat@example.test' })
  assert.equal((await core().look(phone, { kind: 'link', token: 'in' })).state, 'ready')
  assert.equal((await core().signInWithLink('in')).userId, 'pat')
  assert.equal(await core().signInWithLink('in'), null)
  assert.equal((await get()).services.password.bcrypt, 'h:theirs')
})

test('a link whose address is not the account\'s any more opens nothing', { skip }, async () => {
  await made({ email: { verificationTokens: [entry('v1', 'old@example.test')] } })
  await links.insertMany([
    { _id: 'in', userId: 'pat', email: 'old@example.test' },
    { _id: 'buy', userId: 'pat', email: 'old@example.test', mergeFrom: 'guest', expiresAt: new Date(NOW + DAY) },
  ])
  for (const link of [verify(), { kind: 'link', token: 'in' }, { kind: 'link', token: 'buy' }]) {
    assert.equal((await core().look(phone, link)).state, 'gone')
    await assert.rejects(core().confirm(phone, { ...link, proof: { clear: true } }), refused('gone'))
  }
  assert.equal(await core().signInWithLink('buy'), null)
  assert.deepEqual(calls, [])
})

test('an old confirmation link opens nothing', { skip }, async () => {
  await made()
  now = NOW + 4 * DAY
  assert.equal((await core().look(phone, verify())).state, 'gone')
})

test('a purchase moves after the address is confirmed, once, and stays when it could not', { skip }, async () => {
  await made()
  const row = { _id: 'buy', userId: 'pat', email: 'pat@example.test', mergeFrom: 'guest', expiresAt: new Date(NOW + DAY) }
  await links.insertOne(row)
  fail.move = true
  assert.equal((await core().confirm(phone, { kind: 'link', token: 'buy', proof: { password: 'theirs' } })).moved, false)
  assert.deepEqual(await links.findOne({ _id: 'buy' }), row)
  await assert.rejects(core().signInWithLink('buy'), refused('merge-failed'))
  fail.move = false
  assert.equal((await core().look(phone, { kind: 'link', token: 'buy' })).state, 'purchase')
  assert.equal((await core().signInWithLink('buy')).userId, 'pat')
  assert.equal(calls.filter(([name]) => name === 'move').length, 1)
})

test('a password reset for an unconfirmed address ends every other way in first', { skip }, async () => {
  await made({ google: { id: 'g1' }, password: { bcrypt: 'h:theirs', reset: { token: 'r1', email: 'pat@example.test', when: new Date(NOW) } } })
  const ms = { resetMs: () => DAY, enrollMs: () => DAY }
  const started = await core().beforeReset('r1', ms)
  const during = await get()
  assert.deepEqual([started.clearing, during.emails[0].verified, during.services.google, Object.keys(during.services.password)], [true, false, undefined, ['reset']])
  await core().afterReset(started) // Meteor refused: still being cleared
  assert.ok((await get()).addressClearing)
  await users.updateOne({ _id: 'pat' }, { $set: { 'emails.0.verified': true, 'services.password': { bcrypt: 'h:new' } } })
  await core().afterReset(started)
  const user = await get()
  assert.deepEqual([user.addressClearing, user.accountHold, user.services.password.bcrypt], [undefined, undefined, 'h:new'])
  assert.equal(await core().beforeReset('nope', ms), null)
})

test('a password reset for a confirmed address leaves the other ways in alone', { skip }, async () => {
  await made({ google: { id: 'g1' }, password: { reset: { token: 'r1', email: 'pat@example.test', when: new Date(NOW) } } }, { emails: [{ address: 'pat@example.test', verified: true }] })
  assert.equal((await core().beforeReset('r1', { resetMs: () => DAY, enrollMs: () => DAY })).clearing, false)
  assert.equal((await get()).services.google.id, 'g1')
})

test('directory sync ends every way in and leaves the address unconfirmed', { skip }, async () => {
  await made({ github: { id: 7 } })
  await core().endWaysIn('pat')
  const user = await get()
  assert.deepEqual([Object.keys(user.services), user.emails[0].verified, user.addressClearing, user.accountHold], [['resume'], false, undefined, undefined])
})

test('a provider that vouches ends the ways in of an address nobody confirmed, once', { skip }, async () => {
  await made({ github: { id: 7 } }, { orgId: 'team' })
  fail.review = true
  assert.equal(await core().vouched('pat', 'PAT@example.test'), true)
  const user = await get()
  assert.deepEqual([user.services.github, user.emails[0].verified, Boolean(user.accountHold), user.orgId], [undefined, true, true, 'team'])
  assert.equal(await core().vouched('pat', 'pat@example.test'), false)
  assert.equal(await core().vouched('pat', 'other@example.test'), false)
})

// ---- a second address ----
const two = (first) => ({ emails: [{ address: 'home@example.test', verified: first }, { address: 'pat@example.test', verified: false }] })

test('a second address beside a confirmed one: proof keeps everything, and nothing about the link alone opens the account', { skip }, async () => {
  await made({}, two(true))
  await links.insertOne({ _id: 'l1', userId: 'pat', email: 'pat@example.test' })
  for (const link of [verify(), { kind: 'link', token: 'l1' }]) {
    const page = await core().look(phone, link)
    assert.deepEqual([page.state, page.change, page.clear], ['ask', true, false])
    await assert.rejects(core().confirm(phone, { ...link, proof: { clear: true } }), refused('prove'))
  }
  await assert.rejects(core().signInWithLink('l1'), refused('confirm-first'))
  await core().confirm(phone, { kind: 'link', token: 'l1', proof: { password: 'theirs' } })
  const user = await get()
  assert.deepEqual(user.emails, [{ address: 'home@example.test', verified: true }, { address: 'pat@example.test', verified: true }])
  assert.ok(user.services.password)
})

test('"This is not my account" takes the second address off it, and its links stop', { skip }, async () => {
  await made({}, two(true))
  await links.insertOne({ _id: 'l1', userId: 'pat', email: 'pat@example.test' })
  assert.deepEqual(await core().confirm(phone, { kind: 'link', token: 'l1', proof: { decline: true } }), { state: 'declined' })
  const user = await get()
  assert.deepEqual(user.emails, [{ address: 'home@example.test', verified: true }])
  assert.ok(user.services.password)
  assert.equal(await links.countDocuments(), 0)
})

test('when nobody confirmed either address, clearing leaves only the confirmed one', { skip }, async () => {
  const only = [{ address: 'pat@example.test', verified: true }]
  await made({}, two(false))
  await core().confirm(phone, { ...verify(), proof: { clear: true } })
  assert.deepEqual((await get()).emails, only)
  await users.deleteMany({})
  await made({}, two(false))
  assert.equal(await core().vouched('pat', 'pat@example.test'), true)
  assert.deepEqual((await get()).emails, only)
})

test('a provider or a password reset for a second address ends nothing and opens nothing', { skip }, async () => {
  const reset = { token: 'r1', email: 'pat@example.test', when: new Date(NOW - 1000) }
  await made({ password: { bcrypt: 'h:theirs', reset } }, two(true))
  await assert.rejects(core().vouched('pat', 'pat@example.test'), refused('second-address'))
  await assert.rejects(core().beforeReset('r1', { resetMs: () => DAY, enrollMs: () => DAY }), refused('second-address'))
  const user = await get()
  assert.deepEqual([user.services.password.bcrypt, user.services.resume.loginTokens.length, user.emails[1].verified], ['h:theirs', 1, false])
  assert.equal(secondAddress(user, 'PAT@example.test'), true)
  assert.equal(secondAddress(user, 'home@example.test'), false)
})

test('a password reset that sets the account up again leaves only the address it went to', { skip }, async () => {
  const reset = { token: 'r1', email: 'pat@example.test', when: new Date(NOW) }
  await made({ password: { bcrypt: 'h:theirs', reset } }, two(false))
  const started = await core().beforeReset('r1', { resetMs: () => DAY, enrollMs: () => DAY })
  await users.updateOne({ _id: 'pat' }, { $set: { 'emails.1.verified': true, 'services.password': { bcrypt: 'h:new' } } })
  await core().afterReset(started)
  assert.deepEqual((await get()).emails, [{ address: 'pat@example.test', verified: true }])
})

test('company and team sign-on refuse a second address before they join a team or link anything', () => {
  const sso = readFileSync(new URL('../web/app/server/sso/index.js', import.meta.url), 'utf8')
  const links = sso.split("if (decision.action === 'link') {").slice(1)
  assert.equal(links.length, 2)
  for (const code of links) {
    const at = (text) => code.indexOf(text)
    const refusal = at("if (secondAddress(byEmail, identity.email)) throw new SsoError('account', CONFIRM_REFUSALS['second-address'])")
    assert.ok(refusal >= 0 && refusal < at('confirmAddress.vouched(') && refusal < at('linkModifier('))
    if (at('joinTeam(byEmail') >= 0) assert.ok(refusal < at('joinTeam(byEmail'))
  }
})

// ---- changing the address ----
const change = (over = {}) => createAddressChange({
  users, loginLinks: links, taken: async (address) => address === 'sam@example.test', mailAvailable: () => true, newToken: () => `n${calls.length}`,
  sendConfirm: async (user, address, token) => { calls.push(['confirm', address, token]) }, sendFirst: async () => { calls.push(['first']) },
  notifyOld: async (user) => { calls.push(['old', user.emails[0].address]) }, requireRecent: async () => {}, now: () => now, ...over,
})
const confirmedPat = { emails: [{ address: 'pat@example.test', verified: true }] }

test('the old address stays in use until the new one is confirmed', { skip }, async () => {
  await links.insertOne({ _id: 'buy', userId: 'pat', email: 'pat@example.test', mergeFrom: 'guest', expiresAt: new Date(NOW + DAY) })
  await change().request({}, await made({}, confirmedPat), 'new@example.test')
  let user = await get()
  assert.deepEqual(user.emails, confirmedPat.emails)
  assert.equal(user.pendingEmail.address, 'new@example.test')
  assert.deepEqual(calls, [['confirm', 'new@example.test', 'n0'], ['old', 'pat@example.test']])
  assert.equal(await links.countDocuments(), 0)
  assert.equal((await core().look(phone, verify())).state, 'gone')
  await core().confirm({ userId: 'pat', tokenHash: 'laptop' }, { ...verify('n0'), proof: { session: true } })
  user = await get()
  assert.deepEqual([user.emails, user.pendingEmail], [[{ address: 'new@example.test', verified: true }], undefined])
  assert.equal(user.services.password.bcrypt, 'h:theirs')
})

test('a change from a confirmed address takes proof or is declined; the mailbox alone gives nothing', { skip }, async () => {
  await change().request({}, await made({}, confirmedPat), 'new@example.test')
  const page = await core().look(phone, verify('n0'))
  assert.deepEqual([page.state, page.change, page.clear], ['ask', true, false])
  await assert.rejects(core().confirm(phone, { ...verify('n0'), proof: { clear: true } }), refused('prove'))
  assert.deepEqual(await core().confirm(phone, { ...verify('n0'), proof: { decline: true } }), { state: 'declined' })
  const user = await get()
  assert.deepEqual([user.emails, user.pendingEmail, user.services.password.bcrypt], [confirmedPat.emails, undefined, 'h:theirs'])
})

test('a mailbox that says no learns nothing about the account; its person is told, and can ask again', { skip }, async () => {
  await change().request({}, await made({}, { ...confirmedPat, profile: { firstName: 'Pat', lastName: 'Morgan' } }), 'new@example.test')
  const page = await core().look(phone, verify('n0'))
  assert.equal(page.createdAt, null)
  const answer = await core().confirm(phone, { ...verify('n0'), proof: { decline: true } })
  assert.doesNotMatch(JSON.stringify([page, answer]), /pat@example|Pat|Morgan/)
  assert.deepEqual(calls.at(-1), ['declined', 'pat@example.test', 'new@example.test'])
  assert.deepEqual((({ address, kind }) => ({ address, kind }))((await get()).addressNotice), { address: 'new@example.test', kind: 'change' })
  await change().request({}, await get(), 'new@example.test')
  const user = await get()
  assert.deepEqual([user.addressNotice, user.pendingEmail.address], [undefined, 'new@example.test'])
})

test('a waiting change ends by itself; sending it again starts its time again', { skip }, async () => {
  await change().request({}, await made({}, confirmedPat), 'new@example.test')
  assert.deepEqual((await get()).pendingEmail.endsAt, new Date(NOW + 3 * DAY))
  now = NOW + 2 * DAY
  await change().resend(await get())
  const again = calls.at(-1)[2]
  now = NOW + 4 * DAY
  assert.equal((await core().look(phone, verify(again))).state, 'ask')
  now = NOW + 5 * DAY + 1000
  assert.equal(waitingChange(await get(), now), null)
  assert.equal((await core({ verificationMs: () => 30 * DAY }).look(phone, verify(again))).state, 'gone')
  await assert.rejects(change().resend(await get()), refused('change-ended'))
  const user = await get()
  assert.deepEqual([user.pendingEmail, user.emails], [undefined, confirmedPat.emails])
})

test('still signed in without the old mailbox: the change finishes there, or anywhere with a password, passkey or provider', { skip }, async () => {
  for (const [who, proof] of [[{ userId: 'pat', tokenHash: 'laptop' }, { session: true }], [phone, { password: 'theirs' }], [phone, { passkey: { userId: 'pat' } }], [phone, { provider: { id: 'g1' } }]]) {
    await users.deleteMany({})
    calls = []
    await change().request({}, await made({ google: { id: 'g1' } }, confirmedPat), 'new@example.test')
    await core().confirm(who, { ...verify('n0'), proof })
    const user = await get()
    assert.deepEqual([user.emails, Boolean(user.services.password), user.services.google.id], [[{ address: 'new@example.test', verified: true }], true, 'g1'])
  }
})

test('a change from an address nobody confirmed may be cleared', { skip }, async () => {
  await change().request({}, await made(), 'new@example.test')
  assert.equal((await core().confirm(phone, { ...verify('n0'), proof: { clear: true } })).kept, false)
  const user = await get()
  assert.deepEqual([user.emails, user.services.password], [[{ address: 'new@example.test', verified: true }], undefined])
})

test('a change needs a fresh confirmation and a free address, at the request and at the end', { skip }, async () => {
  const user = await made({}, confirmedPat)
  await assert.rejects(change({ requireRecent: async () => { throw Object.assign(new Error(), { code: 'confirm-first' }) } }).request({}, user, 'new@example.test'), refused('confirm-first'))
  await assert.rejects(change().request({}, user, 'sam@example.test'), refused('taken'))
  await assert.rejects(change().request({}, user, 'nope'), refused('email-invalid'))
  assert.equal((await get()).pendingEmail, undefined)
  await change().request({}, user, 'new@example.test')
  await users.insertOne({ _id: 'sam', emails: [{ address: 'new@example.test' }] })
  await assert.rejects(core().confirm(phone, { ...verify('n0'), proof: { password: 'theirs' } }), refused('taken'))
  assert.deepEqual((await get()).emails, confirmedPat.emails)
})

test('asking again cancels the earlier link', { skip }, async () => {
  await change().request({}, await made({}, confirmedPat), 'new@example.test')
  await change().resend(await get())
  assert.equal((await core().look(phone, verify('n0'))).state, 'gone')
  assert.equal((await core().look(phone, verify(calls.at(-1)[2]))).state, 'ask')
})

test('an admin changes neither the owner\'s address nor one its person confirmed', () => {
  assert.match(adminAddressRefusal({ emails: [] }, { owner: true }), /owner/)
  assert.match(adminAddressRefusal(confirmedPat), /only they/)
  assert.equal(adminAddressRefusal({ emails: [{ verified: false }] }), null)
  assert.notEqual(linkHash('verify', 'a'), linkHash('link', 'a'))
})
