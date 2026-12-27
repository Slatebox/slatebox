// A team's owner who signs in through the team's own single sign-on keeps their password and their passkeys, for when the
// company's sign-on is down. Nobody else linked to it does, but the admins the team named for that. On a real server.
//   npm run test:sign-on:live -- <the folder of the built app>
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { closeAll, connect, errorOf, registeredUser } from './ddp-client.mjs'
import { hex, live, openSignOns } from './fixtures/sso/live-sign-on.mjs'

const ssoOnly = process.env.SLATEBOX_LIVE_SSO_ONLY === '1'
const open = { skip: live.skip || (ssoOnly && 'NOT RUN: this server signs people in with single sign-on only') || false }
const only = { skip: live.skip || (!ssoOnly && 'NOT RUN: needs a server with single sign-on only (npm run test:sign-on-only:live)') || false }
const run = hex(6), domain = `keys-${run}.invalid`
const REFUSED = /not on any account here|signs in with single sign-on/i
let ways, db, orgId, connection, owner

before(async () => {
  if (live.skip) return
  ways = await openSignOns()
  db = ways.db
  if (ssoOnly) return
  owner = await person('owner')
  orgId = await owner.client.call('organizations.create', { name: 'Keys team', createdByUserId: owner.id })
  connection = await ways.connectTeam(`keys${run}`, orgId, domain)
})
after(async () => { closeAll(); await ways?.close() })

/** An account with a password and a passkey of its own, its address confirmed. */
async function person(label) {
  const client = await registeredUser(label), email = `${label}@${domain}`
  await db.collection('users').updateOne({ _id: client.userId }, { $set: { emails: [{ address: email, verified: true }] } })
  const key = await ways.addPasskey(client)
  assert.equal((await ways.byPasskey(key)).userId, client.userId, `${label}: the passkey works before`)
  return { client, id: client.userId, email, key, password: client.password, rows: await db.collection('passkeys').find({ userId: client.userId }).toArray() }
}
const link = async (who) => {
  const back = await ways.signOn(connection, { nameId: who.email, email: who.email })
  assert.equal(back.userId, who.id, `signed in by the team's sign-on: ${back.refused}`)
}
const shut = async (who, what) => assert.match((await errorOf(ways.byPasskey(who.key))).error?.message || 'let in', REFUSED, what)

test('the owner, linked to the team\'s sign-on, signs in with their passkey, also where the team requires single sign-on', open, async () => {
  await link(owner)
  assert.equal((await ways.byPassword(owner.email, owner.password)).userId, owner.id, 'as with their password')
  assert.equal((await ways.byPasskey(owner.key)).userId, owner.id)
  await db.collection('ssoConnections').updateOne({ _id: connection._id }, { $set: { 'policy.requireSso': true } })
  await new Promise((next) => setTimeout(next, 5500)) // a server remembers a connection for 5 seconds
  assert.equal((await ways.byPasskey(owner.key)).userId, owner.id)
})

test('a member never does, also with a passkey that is still there; an admin the team named does', open, async () => {
  const member = await person('member')
  await db.collection('users').updateOne({ _id: member.id }, { $set: { orgId, isOrgOwner: false, teams: [{ orgId, owner: false, joinedAt: new Date(), via: 'invite' }] } })
  await link(member)
  // linking ended their passkey; put back, so the rule is asked and not only the missing row
  assert.equal(await db.collection('passkeys').countDocuments({ userId: member.id }), 0)
  await db.collection('passkeys').insertMany(member.rows)
  await shut(member, 'a member')
  await db.collection('ssoConnections').updateOne({ _id: connection._id }, { $set: { 'policy.breakGlass': [member.id] } })
  await new Promise((next) => setTimeout(next, 5500))
  assert.equal((await ways.byPasskey(member.key)).userId, member.id, 'named by the team, as for the password')
})

test('who owns the team no more signs in with it no more', open, async () => {
  await db.collection('users').updateOne({ _id: owner.id }, { $set: { isOrgOwner: false, 'teams.$[t].owner': false } }, { arrayFilters: [{ 't.orgId': orgId }] })
  await shut(owner, 'a former owner')
  assert.match((await errorOf(ways.byPassword(owner.email, owner.password))).error?.message || 'let in', REFUSED, 'nor with their password')
})

test('where the server allows single sign-on only, no passkey signs anybody in', only, async () => {
  assert.match((await errorOf((await connect()).call('passkeys.loginOptions'))).error?.message || 'open', /single sign-on/i)
})
