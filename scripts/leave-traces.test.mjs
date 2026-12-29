// Out of a team, removed or by leaving: the account can be signed in to again, and a slate of that team says why it does not
// open, to its former members only (web/app/server/teams/leave-traces.mjs).
// Run: node --import ./scripts/one-engine.mjs --test scripts/leave-traces.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { createMemoryDb } from './fakes/mongo-memory.mjs'
import { endPausedSignOn, endTeamSignOn, formerTeamOf, rememberTeam } from '../web/app/server/teams/leave-traces.mjs'
import { loginRefusal } from '../web/app/server/sso/policy.mjs'
import { formerTeamMessage, noAccessFor } from '../web/app/imports/api/common/no-access.mjs'

const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
async function world(user = {}) {
  const db = createMemoryDb()
  const stores = { users: db.users, slates: db.slates, organizations: db.organizations, ssoConnections: db.ssoConnections }
  await stores.organizations.insertMany([{ _id: 'A', name: 'Printers Guild' }, { _id: 'B', name: 'Book Club' }])
  await stores.ssoConnections.insertMany([{ _id: 'conn-A', orgId: 'A' }, { _id: 'conn-B', orgId: 'B' }])
  await stores.slates.insertMany([{ _id: 's1', shareId: 'share1', orgId: 'A' }, { _id: 's2', shareId: 'share2', orgId: 'B' }, { _id: 's3', shareId: 'share3', orgId: null }])
  await stores.users.insertMany([{ _id: 'lee', ...user }, { _id: 'stranger' }, { _id: 'inside', orgId: 'A' }])
  return stores
}
const ways = [{ type: 'password' }, { type: 'passkey' }, { type: 'google' }, { type: 'github' }, { type: 'microsoft' }, { type: 'password', methodName: 'resetPassword' }]

test('the company took the password over: out of the team, a new password and every other way work again', async () => {
  const stores = await world({ services: { sso: { connectionId: 'conn-A', subject: 's', revokedAt: new Date() }, resume: { loginTokens: [] } } })
  const before = await stores.users.findOne({ _id: 'lee' })
  for (const way of ways) assert.ok(loginRefusal({ ...way, user: before }, {}), `${way.type}: refused while the company signs them in`)
  assert.equal(await endTeamSignOn(stores, { userId: 'lee', orgId: 'A' }), true)
  const after = await stores.users.findOne({ _id: 'lee' })
  assert.equal(after.services.sso, undefined)
  for (const way of ways) assert.equal(loginRefusal({ ...way, user: after }, {}), null, `${way.type}: works again`)
})

test('another team\'s sign-on, the server\'s own, and an account with none stay as they are', async () => {
  for (const services of [{ sso: { connectionId: 'conn-B' } }, { sso: { connectionId: 'gone' } }, { sso: { issuer: 'https://id.example' } }, { password: { bcrypt: 'h' } }, undefined]) {
    const stores = await world(services && { services })
    assert.equal(await endTeamSignOn(stores, { userId: 'lee', orgId: 'A' }), false)
    assert.deepEqual((await stores.users.findOne({ _id: 'lee' })).services, services)
  }
})

const linked = (connectionId) => ({ services: { sso: { connectionId, subject: 's' }, resume: { loginTokens: [] } } })
const both = [{ orgId: 'A', via: 'invite' }, { orgId: 'B', via: 'invite' }]
test('turned off in one team, on in another: the link of the first ends, and every way in works again', async () => {
  const stores = await world({ orgId: 'B', teams: both, ...linked('conn-A') })
  assert.equal(await endPausedSignOn(stores, { userId: 'lee', orgId: 'A' }), true)
  const after = await stores.users.findOne({ _id: 'lee' })
  assert.equal(after.services.sso, undefined)
  assert.deepEqual([after.orgId, after.teams, after.formerTeams], ['B', both, undefined], 'nothing else of the account changes here')
  for (const way of ways) assert.equal(loginRefusal({ ...way, user: after }, {}), null, way.type)
})

test('turned off in one team: the link stays with no other active team, for another team\'s sign-on, and for a school\'s student', async () => {
  const cases = {
    'their only team': { orgId: 'A', teams: [{ orgId: 'A', via: 'invite' }], ...linked('conn-A') },
    'an account from before memberships': { orgId: 'A', ...linked('conn-A') },
    'the other team turned them off too': { orgId: 'A', teams: [both[0], { ...both[1], disabled: true }], ...linked('conn-A') },
    'linked to the other team': { orgId: 'B', teams: both, ...linked('conn-B') },
    'the server\'s own sign-on': { orgId: 'B', teams: both, ...linked('keycloak') },
    'a school-made student': { orgId: 'B', teams: both, classroom: { student: true }, ...linked('conn-A') },
  }
  for (const [what, user] of Object.entries(cases)) {
    const stores = await world(user)
    assert.equal(await endPausedSignOn(stores, { userId: 'lee', orgId: 'A' }), false, what)
    assert.deepEqual((await stores.users.findOne({ _id: 'lee' })).services, user.services, what)
  }
  assert.equal(await endPausedSignOn(await world(), { userId: 'nobody', orgId: 'A' }), false)
})

test('a slate of a team they were in names the team, to them only', async () => {
  const stores = await world({ orgId: 'B' })
  const asks = (userId, shareId = 'share1') => formerTeamOf(stores, { userId, shareId })
  assert.equal(await asks('lee'), null, 'nothing before they left')
  await rememberTeam(stores, { userId: 'lee', orgId: 'A', now: 5 })
  assert.deepEqual((await stores.users.findOne({ _id: 'lee' })).formerTeams, [{ orgId: 'A', leftAt: new Date(5) }])
  assert.equal(await asks('lee'), 'Printers Guild')
  // the same answer for a slate that is there and one that is not, for anyone else
  for (const userId of ['stranger', 'inside', 'nobody', null, undefined]) for (const shareId of ['share1', 'share2', 'missing']) assert.equal(await asks(userId, shareId), null)
  for (const shareId of ['share2', 'share3', 'missing', '', null, { $ne: null }]) assert.equal(await asks('lee', shareId), null, String(shareId))
  // back in the team: a slate that does not open there is an ordinary private one
  await stores.users.updateOne({ _id: 'lee' }, { $set: { teams: [{ orgId: 'A' }, { orgId: 'B' }] } })
  assert.equal(await asks('lee'), null)
})

test('the words, and the page asks only for someone signed in', () => {
  assert.equal(formerTeamMessage('Printers Guild'), 'You\'re no longer on the team Printers Guild, so this slate isn\'t open to you. Your account and your own slates are still here.')
  assert.equal(noAccessFor({ signedIn: true, shareId: 'x' }).action, 'OK')
  assert.notEqual(noAccessFor({ signedIn: false, shareId: 'x' }).action, 'OK')
  const page = read('imports/ui/pages/Canvas.jsx')
  // both questions stand inside the branch of someone signed in, and nowhere else on the page
  const asked = page.match(/if \(told\.action === 'OK'\) \{\n([\s\S]*?)\n    \}\n/)[1]
  for (const call of ["Meteor.callAsync('teams.formerOf', id)", "Meteor.callAsync('projects.waitsFor', { shareId: id })"]) assert.deepEqual([asked.split(call).length, page.split(call).length], [2, 2], call)
  assert.match(read('server/teams/meteor.js'), /name: 'teams\.formerOf', connectionId: \(\) => true \}, 30, 60000\)/)
})

test('leaving and being removed do both, before the membership ends', () => {
  const core = read('server/teams/teams-core.mjs')
  assert.ok(core.indexOf('await io.leftTeam?.(orgId, userId)') > 0 && core.indexOf('await io.leftTeam?.(orgId, userId)') < core.indexOf('const update = leaveUpdate(user, orgId)'))
  const removal = read('server/methods/team-member-slates.js')
  assert.ok(removal.indexOf('await leftTeam(orgId, memberId)') > 0 && removal.indexOf('await leftTeam(orgId, memberId)') < removal.indexOf('leaveUpdate(removed, orgId)'))
  const store = read('server/teams/store.js')
  assert.match(store, /export async function leftTeam\(orgId, userId\) \{[\s\S]*?endTeamSignOn\([\s\S]*?rememberTeam\(/)
})

test('the directory and a school\'s roster end the link before the membership goes off', () => {
  const directory = read('server/scim/meteor.js')
  const off = directory.slice(directory.indexOf('async disableMembership(userId, orgId)'))
  assert.ok(off.indexOf('await membershipTurnedOff(orgId, userId)') > 0 && off.indexOf('await membershipTurnedOff(orgId, userId)') < off.indexOf('membershipDisabledUpdate(user, orgId, true)'))
  const roster = read('server/roster/service.mjs')
  const leaves = roster.slice(roster.indexOf('async function leaveTeam('))
  assert.ok(leaves.indexOf('await io.membershipTurnedOff?.(orgId, userId)') > 0 && leaves.indexOf('await io.membershipTurnedOff?.(orgId, userId)') < leaves.indexOf('membershipDisabledUpdate(user, orgId, true)'))
  assert.match(read('server/roster/meteor.js'), /^    membershipTurnedOff,$/m)
})
