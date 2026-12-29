// Out of a team, removed or by leaving: the account can be signed in to again, and a slate of that team says why it does not
// open, to its former members only (web/app/server/teams/leave-traces.mjs).
// Run: node --import ./scripts/one-engine.mjs --test scripts/leave-traces.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { createMemoryDb } from './fakes/mongo-memory.mjs'
import { endPausedSignOn, endPausedSignOns, endTeamSignOn, formerTeamOf, rememberTeam } from '../web/app/server/teams/leave-traces.mjs'
import { settleSession } from '../web/app/server/sso/accounts.mjs'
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

test('turned off in one team first, on in another only later: the link of the first ends then, by the same rules', async () => {
  const off = { orgId: 'A', via: 'invite', disabled: true }
  const cases = {
    'on in the other team now': [{ orgId: 'B', teams: [off, both[1]], ...linked('conn-A') }, true],
    'off in both': [{ orgId: 'A', teams: [off, { ...both[1], disabled: true }], ...linked('conn-A') }, false],
    'on in both': [{ orgId: 'B', teams: both, ...linked('conn-A') }, false],
    'linked to the team they are on in': [{ orgId: 'B', teams: [off, both[1]], ...linked('conn-B') }, false],
    'a school-made student': [{ orgId: 'B', teams: [off, both[1]], classroom: { student: true }, ...linked('conn-A') }, false],
    'no link': [{ orgId: 'B', teams: [off, both[1]] }, false],
  }
  for (const [what, [user, ends]] of Object.entries(cases)) {
    const stores = await world(user)
    assert.equal(await endPausedSignOns(stores, { userId: 'lee' }), ends, what)
    assert.deepEqual((await stores.users.findOne({ _id: 'lee' })).services?.sso, ends ? undefined : user.services?.sso, what)
  }
  assert.equal(await endPausedSignOns(await world(), { userId: 'nobody' }), false)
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

test('wherever a membership goes on, it is asked once it is on: the directory, the roster, an invitation, a team of their own', () => {
  const part = (file, from, to) => { const text = read(file), at = text.indexOf(from); assert.ok(at >= 0, from); return text.slice(at, text.indexOf(to, at + from.length)) }
  const after = (text, write, times = 1) => { const at = text.indexOf(write); assert.ok(at >= 0, write); assert.equal(text.slice(at).split('membershipTurnedOn').length - 1, times, text.slice(0, 80)) }
  after(part('server/scim/meteor.js', 'async enableMembership(', 'async disableMembership('), 'updateOne(update.selector')
  after(part('server/teams/store.js', 'export async function joinAfterAll(', '\n}\n'), 'intoTeam(orgId')
  after(part('server/teams/teams-core.mjs', 'async function accept(', 'async function decline('), 'joined = true')
  after(part('server/methods/organizations.js', 'async function createTeamFor(', '\n}\n'), 'updateOne(join.selector')
  after(part('server/roster/service.mjs', 'async function joinTeam(', '\n  }\n'), 'writeMembership(orgId, update)', 2)
  after(part('server/roster/service.mjs', 'async function ownTeam(', '\n  }\n'), 'writeMembership(orgId, update)')
  assert.match(read('server/roster/meteor.js'), /^    membershipTurnedOn,$/m)
  assert.match(part('server/teams/store.js', 'createTeamsCore({', '\n}))'), /membershipTurnedOn/)
})

test('the provider\'s answer comes after the link ended, or was made anew: it writes nothing, and every way in stays open', async () => {
  const REVOKED = new Date('2026-12-01T00:00:00Z').getTime()
  const answers = { active: { status: 'active', refreshToken: 'next' }, revoked: { status: 'revoked' }, unknown: { status: 'unknown' } }
  for (const [what, outcome] of Object.entries(answers)) {
    const removed = [], credentials = { apiTokens: { updateAsync: async () => removed.push('tokens') }, loginLinks: { removeAsync: async () => removed.push('links') }, apiLinks: { removeAsync: async () => removed.push('api') } }
    const sso = { connectionId: 'conn-A', subject: 's', refreshToken: 'held', checkedAt: new Date(0) }
    const stores = await world({ orgId: 'B', teams: [{ orgId: 'A', via: 'invite' }, both[1]], services: { sso, resume: { loginTokens: [{ hashedToken: 'x' }] } } })
    const asked = await stores.users.findOne({ _id: 'lee' }), settle = () => settleSession({ users: stores.users, credentials }, asked, outcome, REVOKED)
    // the team turns them off while its provider is asked
    assert.equal(await endPausedSignOn(stores, { userId: 'lee', orgId: 'A' }), true)
    const free = await stores.users.findOne({ _id: 'lee' })
    assert.equal(await settle(), null, what)
    assert.deepEqual([await stores.users.findOne({ _id: 'lee' }), removed], [free, []], what)
    for (const way of ways) assert.equal(loginRefusal({ ...way, user: free }, {}), null, `${what}: ${way.type}`)
    // linked anew meanwhile: the answer is not about that session
    await stores.users.updateOne({ _id: 'lee' }, { $set: { 'services.sso': { ...sso, refreshToken: 'newer' } } })
    assert.equal(await settle(), null, what)
    // the session that was asked about
    await stores.users.updateOne({ _id: 'lee' }, { $set: { 'services.sso': sso } })
    assert.equal(await settle(), what)
    const { sso: now, resume } = (await stores.users.findOne({ _id: 'lee' })).services
    assert.deepEqual([now.connectionId, now.refreshToken, now.checkedAt.getTime(), now.revokedAt?.getTime(), resume.loginTokens.length, removed.length],
      ['conn-A', { active: 'next', revoked: undefined, unknown: 'held' }[what], REVOKED, what === 'revoked' ? REVOKED : undefined, what === 'revoked' ? 0 : 1, what === 'revoked' ? 3 : 0], what)
  }
  // the server's own sign-on may have no connection written
  const stores = await world({ services: { sso: { subject: 's', refreshToken: 'held' } } })
  assert.equal(await settleSession({ users: stores.users, credentials: null }, await stores.users.findOne({ _id: 'lee' }), { status: 'unknown' }), 'unknown')
  const index = read('server/sso/index.js'), check = index.slice(index.indexOf('async function checkSessions('), index.indexOf('async function sweepSessionLengths('))
  assert.match(check, /await settleSession\(\{ users: Meteor\.users\.rawCollection\(\), credentials \}, user, outcome\)/)
  assert.doesNotMatch(check, /users\.updateAsync/)
})
