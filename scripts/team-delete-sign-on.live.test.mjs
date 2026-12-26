// A team is deleted. Whoever owned it and signed in through its own single sign-on keeps an account they can sign in to, every
// way there is, and the team's connection, its domain and its directory end with it. On a real server.
// And after an earlier deletion (5).
//   npm run test:sign-on:live -- <the folder of the built app>
//   npm run test:sign-on-only:live -- <folder>     the same server with "Single sign-on only"
// What each way in answered is written out, so a run that fails says which way is shut and in what words.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import { closeAll, connect, digest, errorOf, registeredUser } from './ddp-client.mjs'
import { base, hex, live, openSignOns } from './fixtures/sso/live-sign-on.mjs'
import { fakeIdp } from './fixtures/sso/fake-idp.mjs'

const ssoOnly = process.env.SLATEBOX_LIVE_SSO_ONLY === '1'
const open = { skip: live.skip || (ssoOnly && 'NOT RUN: this server signs people in with single sign-on only') || false }
const only = { skip: live.skip || (!ssoOnly && 'NOT RUN: needs a server with single sign-on only (npm run test:sign-on-only:live)') || false }
const run = hex(6)
let ways, db, other, provider, listening
const membership = (orgId, owner = false) => ({ orgId, owner, joinedAt: new Date(), via: owner ? 'create' : 'invite' })

before(async () => {
  if (live.skip) return
  ways = await openSignOns()
  db = ways.db
  if (!ssoOnly) {
    other = { owner: await registeredUser('other-owner') }
    other.orgId = await other.owner.call('organizations.create', { name: 'Other team', createdByUserId: other.owner.userId })
    return
  }
  // the server's own provider, at the address its settings name (run-live.mjs)
  const issuer = process.env.SLATEBOX_LIVE_ISSUER
  provider = await fakeIdp({ issuer })
  listening = createServer(async (req, res) => {
    const parts = []
    for await (const part of req) parts.push(part)
    const answer = await provider.fetch(issuer + req.url, { method: req.method, headers: req.headers, body: Buffer.concat(parts).toString() })
    res.writeHead(answer.status, { 'content-type': 'application/json' })
    res.end(await answer.text())
  })
  await new Promise((ok) => listening.listen(Number(new URL(issuer).port), '127.0.0.1', ok))
  await db.collection('organizations').insertOne({ _id: `other${run}`, name: 'Other team', createdByUserId: 'nobody' })
  other = { orgId: `other${run}` }
})
after(async () => { closeAll(); listening?.close(); await ways?.close() })

/** The server's own sign-on (the bundled Keycloak's place), start to finish. */
async function serverSignOn({ sub, email }) {
  const verifier = hex(43)
  const started = await fetch(`${base}/sso/start?${new URLSearchParams({ next: '/', verifier })}`, { redirect: 'manual' })
  const asked = new URL(started.headers.get('location'), base).searchParams
  if (!asked.get('state')) return { refused: started.headers.get('location') }
  const idToken = await provider.sign(provider.claims(asked.get('nonce'), { sub, email }))
  provider.state.token = { status: 200, body: { access_token: 'a', token_type: 'Bearer', expires_in: 300, id_token: idToken } }
  const query = new URLSearchParams({ code: 'c', state: asked.get('state'), iss: provider.issuer })
  return ways.finish(await fetch(`${base}/sso/callback?${query}`, { redirect: 'manual', headers: { cookie: started.headers.get('set-cookie').split(';')[0] } }), verifier)
}

/** The owner of a team with its own connection, signed in once through it: linked, their password and passkey kept. */
async function linkedOwner(label, { second }) {
  const domain = `${label}-${run}.invalid`, email = `${label}@${domain}`
  const person = await registeredUser(label)
  await db.collection('users').updateOne({ _id: person.userId }, { $set: { emails: [{ address: email, verified: true }] } })
  const key = await ways.addPasskey(person)
  assert.equal((await ways.byPasskey(key)).userId, person.userId, 'the passkey works')
  const orgId = await person.call('organizations.create', { name: `${label} team`, createdByUserId: person.userId })
  await db.collection('users').updateOne({ _id: person.userId }, { $set: { orgId, isOrgOwner: true, teams: [membership(orgId, true), ...(second ? [membership(other.orgId)] : [])] } })
  const connection = await ways.connectTeam(`${label}${run}`, orgId, domain)
  const directory = await ways.directoryToken(orgId, person.userId)
  const tab = await ways.signOn(connection, { nameId: `${label}-1`, email })
  assert.equal(tab.userId, person.userId, `signed in by the team's sign-on: ${tab.refused}`)
  assert.equal((await ways.account(person.userId)).services.sso.connectionId, connection._id)
  // while they own the team, their password does work: what is shut afterwards was open before. (A passkey is refused for
  // any linked account, passkeys/core.mjs login, and works again once the link is gone.)
  assert.equal((await ways.byPassword(email, person.password)).userId, person.userId)
  return { person, email, domain, key, orgId, connection, directory, tab }
}
/** Deletes the team from the page the team's sign-on signed in. → what that page heard: 'deleted', or why it heard nothing. */
async function remove(owner) {
  const { value, error } = await errorOf(owner.tab.call('organizations.deleteTeam', owner.orgId))
  if (value) assert.equal(value.success, true, JSON.stringify(value))
  // the page may have heard nothing although the team went: that is a case of its own (0), and hides no other
  for (let i = 0; i < 50 && await db.collection('organizations').findOne({ _id: owner.orgId }); i += 1) await new Promise((next) => setTimeout(next, 200))
  assert.equal(await db.collection('organizations').findOne({ _id: owner.orgId }), null, `the team is gone: ${error?.message}`)
  return error ? `no answer: ${error.message}` : 'deleted'
}

/** Tries every way in, says what each answered, and fails naming the shut ones. */
async function everyWayIn(t, owner, tries) {
  const shut = []
  for (const [what, way] of Object.entries(tries)) {
    const { value, error } = await errorOf(way())
    const answer = error ? `refused: ${error.message}` : value.refused ? `refused: ${value.refused}` : value.userId === owner.person.userId ? 'in' : 'in ANOTHER account'
    t.diagnostic(`${what}: ${answer}`)
    if (answer !== 'in') shut.push(`${what} (${answer})`)
  }
  assert.deepEqual(shut, [], 'every way in works')
}
const allWays = ({ person, email, key }) => {
  const fresh = `Probe-${hex(12)}`
  return {
    'the password they had': () => ways.byPassword(email, person.password),
    'a passkey': () => ways.byPasskey(key),
    Google: () => ways.byGoogle(`probe-${hex(12)}`, email),
    'the emailed link, and the page after it': () => ways.byEmailedLink(person.userId, email),
    'a new password': () => ways.byReset(person.userId, email, fresh),
    'the new password again': () => ways.byPassword(email, fresh),
  }
}
/** Nothing of a deleted team's sign-on is left. */
async function signOnEnded(t, { orgId, connection, domain }) {
  const left = {
    connections: await db.collection('ssoConnections').countDocuments({ orgId }), domains: await db.collection('ssoDomainClaims').countDocuments({ orgId }),
    'directory tokens': await db.collection('scimTokens').countDocuments({ orgId, revokedAt: null }),
    'accounts linked to it': await db.collection('users').countDocuments({ 'services.sso.connectionId': connection._id }),
  }
  t.diagnostic(`left of the team's sign-on: ${JSON.stringify(left)}`)
  assert.deepEqual(Object.values(left), [0, 0, 0, 0], `${domain}: ${JSON.stringify(left)}`)
}

test('0. the page that deletes the team hears that it is deleted', open, async (t) => {
  const heard = await remove(await linkedOwner('page', { second: true }))
  t.diagnostic(`the page heard: ${heard}`)
  assert.equal(heard, 'deleted')
})

test('0b. a second tab, and the tab of someone who left the team, hear at their next sign-in why it ended', open, async (t) => {
  const owner = await linkedOwner('tabs', { second: true })
  const second = await ways.signOn(owner.connection, { nameId: 'tabs-1', email: owner.email })
  assert.equal(second.userId, owner.person.userId)
  // someone the team's sign-on signed in, who has left the team since
  const left = await ways.signOn(owner.connection, { nameId: 'left-1', email: `left@${owner.domain}` })
  assert.ok(left.userId, `signed in: ${left.refused}`)
  await db.collection('users').updateOne({ _id: left.userId }, { $set: { orgId: other.orgId, teams: [membership(other.orgId)] }, $unset: { 'services.sso': '' } })
  assert.equal((await (await connect()).call('login', { resume: left.token })).id, left.userId, 'signed in as before')
  await remove(owner)
  const says = async (token) => (await errorOf((await connect()).call('login', { resume: token }))).error?.message || 'signed in'
  const tab = await says(second.token), leaver = await says(left.token)
  t.diagnostic(`the second tab: ${tab}`)
  t.diagnostic(`the one who left: ${leaver}`)
  assert.match(tab, /tabs team was deleted/)
  assert.match(tab, /your password/, 'the ways this owner has')
  assert.match(leaver, /tabs team was deleted/)
  assert.doesNotMatch(leaver, /your password/, 'never a way they do not have: this account has no password')
})

test('0c. the session that deletes ends at once everywhere but on the deleting connection: every other connection, the same session in another tab too, before the answer', open, async (t) => {
  const owner = await linkedOwner('order', { second: true })
  const phone = await ways.signOn(owner.connection, { nameId: 'order-1', email: owner.email })
  assert.equal(phone.userId, owner.person.userId)
  // another tab of the same browser: the same session
  const sameTab = await connect()
  assert.equal((await sameTab.call('login', { resume: owner.tab.token })).id, owner.person.userId)
  let sameClosedAt = 0
  sameTab.ws.addEventListener('close', () => { sameClosedAt = Date.now() })
  const hashed = (token) => createHash('sha256').update(token).digest('base64')
  const own = hashed(owner.tab.token), other = hashed(phone.token)
  const sessions = async () => new Set(((await db.collection('users').findOne({ _id: owner.person.userId }, { projection: { 'services.resume.loginTokens.hashedToken': 1 } }))?.services?.resume?.loginTokens || []).map((one) => one.hashedToken))
  let answeredAt = 0
  const asking = owner.tab.call('organizations.deleteTeam', owner.orgId).then((value) => { answeredAt = Date.now(); return value }, (error) => { answeredAt = Date.now(); return { error: error.message } })
  let ownEndedAt = 0, otherEndedAt = 0
  while (!answeredAt) {
    const now = await sessions(), at = Date.now()
    if (!otherEndedAt && !now.has(other)) otherEndedAt = at
    if (!ownEndedAt && !now.has(own)) ownEndedAt = at
    await new Promise((next) => setTimeout(next, 5))
  }
  const value = await asking
  t.diagnostic(`before the answer by: the phone ${answeredAt - otherEndedAt} ms, the session itself ${answeredAt - ownEndedAt} ms, the other tab closed ${sameClosedAt ? answeredAt - sameClosedAt : 'never'} ms`)
  assert.equal(value?.success, true, JSON.stringify(value))
  assert.ok(otherEndedAt && otherEndedAt <= answeredAt, 'the phone\'s session ended before the answer')
  assert.ok(ownEndedAt && ownEndedAt <= answeredAt, 'the deleting session itself ended before the answer: nothing is kept')
  assert.ok(sameClosedAt && sameClosedAt <= answeredAt, 'the other tab on the same session was closed before the answer')
  const says = async (token) => (await errorOf((await connect()).call('login', { resume: token }))).error?.message || 'signed in'
  assert.match(await says(owner.tab.token), /order team was deleted/, 'the session, ended, says why')
  assert.match(await says(phone.token), /order team was deleted/)
})

test('0d. after its answer the deleting connection is nobody: its next call is refused', open, async () => {
  const owner = await linkedOwner('after', { second: true })
  const shown = () => owner.tab.collection('users').some((one) => one._id === owner.person.userId)
  const settled = async (want) => { for (let i = 0; i < 40 && shown() !== want; i += 1) await new Promise((next) => setTimeout(next, 50)); return shown() }
  assert.equal(await settled(true), true, 'signed in on it before')
  assert.equal((await owner.tab.call('organizations.deleteTeam', owner.orgId))?.success, true)
  assert.equal(await settled(false), false, 'its account is gone from it')
  const next = await errorOf(owner.tab.call('organizations.create', { name: 'after again', createdByUserId: owner.person.userId }))
  assert.ok(next.error, `refused: ${JSON.stringify(next.value)}`)
  assert.equal(await db.collection('organizations').countDocuments({ name: 'after again' }), 0, 'nothing was made')
})

test('1. their only team: the account stays, and every way in works', open, async (t) => {
  const owner = await linkedOwner('sole', { second: false })
  await remove(owner)
  const kept = await ways.account(owner.person.userId)
  t.diagnostic(`the account: ${kept ? 'kept' : 'deleted with the team'}`)
  assert.ok(kept, 'the account was deleted with the team')
  await everyWayIn(t, owner, allWays(owner))
  assert.ok(!(await ways.account(owner.person.userId)).orgId, 'and they are in no team')
})

test('2. one of two teams: every way in works, and leads to the other team', open, async (t) => {
  const owner = await linkedOwner('two', { second: true })
  await remove(owner)
  await everyWayIn(t, owner, allWays(owner))
  assert.equal((await ways.account(owner.person.userId)).orgId, other.orgId)
})

test('2b. a link to another team\'s sign-on stays', open, async () => {
  const owner = await linkedOwner('link', { second: true })
  const elsewhere = await ways.connectTeam(`else${run}`, other.orgId, `else-${run}.invalid`)
  await db.collection('users').updateOne({ _id: owner.person.userId }, { $set: { 'services.sso.connectionId': elsewhere._id, 'services.sso.issuer': `sso:${elsewhere._id}` } })
  await remove(owner)
  assert.equal((await ways.account(owner.person.userId)).services.sso?.connectionId, elsewhere._id)
  assert.ok(await db.collection('ssoConnections').findOne({ _id: elsewhere._id }), 'and that team\'s connection')
})

test('4. the team\'s connection, domain and directory end with it', open, async (t) => {
  const owner = await linkedOwner('gone', { second: true })
  // with "Require single sign-on" on, as a team may have it
  await db.collection('ssoConnections').updateOne({ _id: owner.connection._id }, { $set: { 'policy.requireSso': true } })
  await remove(owner)
  await new Promise((next) => setTimeout(next, 5500)) // a server remembers a connection for 5 seconds
  const newcomer = `new@${owner.domain}`
  const found = await (await fetch(`${base}/sso/discover`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: newcomer }) })).json()
  t.diagnostic(`the sign-in page offers for the domain: ${JSON.stringify(found)}`)
  const came = await errorOf(ways.signOn(owner.connection, { nameId: 'new-1', email: newcomer }))
  const made = await db.collection('users').countDocuments({ $or: [{ orgId: owner.orgId }, { 'teams.orgId': owner.orgId }] })
  t.diagnostic(`a newcomer through the deleted team's connection: ${came.value?.userId ? 'signed in' : 'refused'}; accounts in the deleted team: ${made}`)
  const directory = await fetch(`${base}/scim/v2/Users`, { headers: { Authorization: `Bearer ${owner.directory}` } })
  t.diagnostic(`its directory's token: ${directory.status}`)
  const signUp = await errorOf((await connect()).call('createUser', { email: `own@${owner.domain}`, password: digest(`Probe-${hex(12)}`) }))
  t.diagnostic(`signing up with an address of the domain: ${signUp.error ? `refused: ${signUp.error.message}` : 'an account'}`)
  await t.test('nothing is left', (inner) => signOnEnded(inner, owner))
  assert.deepEqual(found, {}, 'the sign-in page offers the deleted team\'s sign-on')
  assert.ok(!came.value?.userId, 'the deleted team\'s sign-on signs somebody in')
  assert.equal(made, 0)
  assert.equal(directory.status, 401)
  assert.equal(signUp.error, undefined, 'an ordinary sign-up with an address of the domain')
})

test('4b. a team deleted on another server while somebody signs in', open, async (t) => {
  const domain = `late-${run}.invalid`, orgId = `late${run}`
  await db.collection('organizations').insertOne({ _id: orgId, name: 'Late team', createdByUserId: 'nobody' })
  const connection = await ways.connectTeam(`latec${run}`, orgId, domain)
  // removed in the database, so this process still remembers the connection for its 5 seconds, as another process does
  let gone
  const meanwhile = async () => {
    await db.collection('ssoDomainClaims').deleteMany({ orgId })
    await db.collection('ssoConnections').deleteOne({ _id: connection._id })
    await db.collection('organizations').deleteOne({ _id: orgId })
    gone = Date.now()
  }
  const came = await errorOf(ways.signOn(connection, { nameId: 'late-1', email: `new@${domain}`, meanwhile }))
  const took = Date.now() - gone
  const made = await db.collection('users').countDocuments({ $or: [{ orgId }, { 'teams.orgId': orgId }, { 'emails.address': `new@${domain}` }] })
  t.diagnostic(`answered ${took} ms after the deletion: ${came.value?.userId ? 'signed in' : `refused: ${came.value?.refused || came.error?.message}`}; accounts made: ${made}`)
  assert.ok(took < 4000, `too late to say anything: ${took} ms`)
  assert.ok(!came.value?.userId, 'the deleted team\'s sign-on signs somebody in')
  assert.equal(made, 0)
})

/** A team deleted earlier, planted by hand. */
async function leftBehind(label, policy = {}) {
  const domain = `${label}-${run}.invalid`, email = `${label}@${domain}`, gone = `gone-${label}-${run}`
  const person = await registeredUser(label)
  await db.collection('users').updateOne({ _id: person.userId }, { $set: { emails: [{ address: email, verified: true }] } })
  const key = await ways.addPasskey(person)
  assert.equal((await ways.byPasskey(key)).userId, person.userId, 'the passkey works')
  const connection = await ways.connectTeam(`${label}${run}`, gone, domain, policy)
  const directory = await ways.directoryToken(gone, person.userId)
  await db.collection('users').updateOne({ _id: person.userId }, { $set: { 'services.sso': { connectionId: connection._id, issuer: `sso:${connection._id}`, subject: `${label}-1` } } })
  return { person, email, domain, key, orgId: gone, connection, directory }
}

test('5a. after an earlier deletion: every way in works', open, async (t) => {
  const owner = await leftBehind('earlier')
  await everyWayIn(t, owner, allWays(owner))
})

test('5b. after an earlier deletion: the domain is free for a team that proves it', open, async (t) => {
  const left = await leftBehind('leftover', { requireSso: true })
  const newcomer = `new@${left.domain}`
  const found = await (await fetch(`${base}/sso/discover`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: newcomer }) })).json()
  const came = await errorOf(ways.signOn(left.connection, { nameId: 'new-1', email: newcomer }))
  const directory = await fetch(`${base}/scim/v2/Users`, { headers: { Authorization: `Bearer ${left.directory}` } })
  const made = await db.collection('users').countDocuments({ $or: [{ orgId: left.orgId }, { 'teams.orgId': left.orgId }] })
  t.diagnostic(`offered: ${JSON.stringify(found)}; newcomer: ${came.value?.userId ? 'signed in' : 'refused'}; directory: ${directory.status}; accounts in the deleted team: ${made}`)
  assert.deepEqual(found, {})
  assert.ok(!came.value?.userId, 'the deleted team\'s sign-on signs somebody in')
  assert.equal(directory.status, 401)
  assert.equal(made, 0)
  const signUp = await errorOf((await connect()).call('createUser', { email: `own@${left.domain}`, password: digest(`Probe-${hex(12)}`) }))
  assert.equal(signUp.error, undefined, 'an ordinary sign-up with an address of the domain')
})

test('3a. sign-on only: an account of the server\'s own sign-on still signs in with it after deleting a team', only, async (t) => {
  const email = `ivy@server-${run}.invalid`
  const ivy = await serverSignOn({ sub: `ivy-${run}`, email })
  assert.ok(ivy.userId, `signed in by the server's sign-on: ${ivy.refused}`)
  const orgId = await ivy.call('organizations.create', { name: 'Ivy team', createdByUserId: ivy.userId })
  await db.collection('users').updateOne({ _id: ivy.userId }, { $set: { orgId, isOrgOwner: true, teams: [membership(orgId, true), membership(other.orgId)] } })
  const owner = { person: ivy, tab: ivy, orgId }
  await remove(owner)
  await everyWayIn(t, owner, { 'the server\'s sign-on': () => serverSignOn({ sub: `ivy-${run}`, email }) })
  assert.equal((await ways.account(ivy.userId)).services.sso.connectionId, 'keycloak')
})

for (const [second, what] of [[true, 'who has another team'], [false, 'whose only team it was']]) {
  test(`3b. sign-on only: the owner of a team's own connection, ${what}, gets in by the server's sign-on after deleting it`, only, async (t) => {
    const label = second ? 'jo' : 'kim', domain = `${label}-${run}.invalid`, email = `${label}@${domain}`, orgId = `${label}${run}`
    await db.collection('organizations').insertOne({ _id: orgId, name: `${label} team`, createdByUserId: 'nobody' })
    const connection = await ways.connectTeam(`${label}c${run}`, orgId, domain)
    const tab = await ways.signOn(connection, { nameId: `${label}-1`, email })
    assert.ok(tab.userId, `signed in by the team's sign-on: ${tab.refused}`)
    await db.collection('users').updateOne({ _id: tab.userId }, { $set: { orgId, isOrgOwner: true, teams: [membership(orgId, true), ...(second ? [membership(other.orgId)] : [])] } })
    const owner = { person: tab, tab, orgId, connection, domain }
    await remove(owner)
    assert.ok(await ways.account(tab.userId), 'the account was deleted with the team')
    // the ways that such a server has shut stay shut: this one is all they have
    const link = await errorOf((await connect()).call('users.generateSpecialUseLoginToken', { email }))
    t.diagnostic(`an emailed link: ${link.error ? `refused: ${link.error.message}` : 'sent'}`)
    assert.ok(link.error, 'no emailed link on such a server')
    // known by the address alone: the server's provider names them by a subject of its own
    await everyWayIn(t, owner, { 'the server\'s sign-on': () => serverSignOn({ sub: `${label}-server-${run}`, email }) })
    const after = await ways.account(tab.userId)
    assert.equal(after.services.sso.connectionId, 'keycloak', 'linked to the server\'s sign-on now')
    if (second) assert.equal(after.orgId, other.orgId, 'and in their other team')
    assert.equal(await db.collection('users').countDocuments({ 'emails.address': email }), 1, 'no second account')
    // and again, as on any later day
    await everyWayIn(t, owner, { 'the server\'s sign-on, again': () => serverSignOn({ sub: `${label}-server-${run}`, email }) })
  })
}

test('5c. sign-on only, after an earlier deletion: in by the server\'s sign-on', only, async (t) => {
  const domain = `eve-${run}.invalid`, email = `eve@${domain}`, orgId = `eve${run}`
  await db.collection('organizations').insertOne({ _id: orgId, name: 'Eve team', createdByUserId: 'nobody' })
  const connection = await ways.connectTeam(`evec${run}`, orgId, domain)
  const eve = await ways.signOn(connection, { nameId: 'eve-1', email })
  assert.ok(eve.userId, `signed in by the team's sign-on: ${eve.refused}`)
  // a team deleted earlier, planted by hand
  await db.collection('users').updateOne({ _id: eve.userId }, { $set: { orgId: null, isOrgOwner: false, teams: [] } })
  await db.collection('organizations').deleteOne({ _id: orgId })
  await everyWayIn(t, { person: eve }, { 'the server\'s sign-on': () => serverSignOn({ sub: `eve-server-${run}`, email }) })
  assert.equal((await ways.account(eve.userId)).services.sso.connectionId, 'keycloak')
})
