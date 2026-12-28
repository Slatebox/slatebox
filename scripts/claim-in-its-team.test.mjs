// A right in a team counts in that team only (web/app/imports/api/common/AuthManager.js userHasClaim, inTeam). The real
// methods, on an in-memory database: jo is a plain member of team A and runs team B, and is in one or the other at every
// read of the account in turn.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/claim-in-its-team.test.mjs
import './enterprise-resolve.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

meteor.mock('server/exec/meteor', { createMeteorExec: () => ({}), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null })
meteor.mock('server/common/rawMongoSearch', { default: async (collection, query, op) => {
  const rows = await collection.rawCollection().find(query).toArray()
  return op === 'count' ? rows.length : rows
} })
const { Meteor, db } = meteor
await import('../web/app/server/methods/users.js')
await import('../web/app/server/methods/team-member-slates.js')
await import('../web/app/server/methods/slates.js')
await import('../web/app/server/join-requests/meteor.js')
await import('../web/app/server/permissions.js')
const { canReadSlate, canEditSlate } = await import('../web/app/server/common/slate-access.js')
const { projectAccess } = await import('../web/app/server/projects/access-meteor.js')
const { deps } = await import('../web/app/server/actions/mount.js')
const { Organizations } = await import('../web/app/imports/api/common/models.js')
const { default: CONSTANTS } = await import('../web/app/imports/api/common/constants.js')
const { claims, methods } = CONSTANTS
// Meteor's accounts package, as far as a changed address needs it
Object.assign(meteor.Accounts, {
  addEmailAsync: (userId, address) => db.users.updateOne({ _id: userId }, { $push: { emails: { address, verified: false } } }),
  removeEmail: (userId, address) => db.users.updateOne({ _id: userId }, { $pull: { emails: { address } } }),
})

const team = (orgId, more = {}) => ({ orgId, owner: false, via: 'invite', ...more })
const account = (_id, teams, more = {}) => ({
  _id, orgId: teams[0].orgId, isOrgOwner: teams[0].owner, teams, createdAt: new Date('2026-01-01'), emails: [{ address: `${_id}@x.example`, verified: true }], profile: { firstName: _id }, ...more,
})
async function world() {
  meteor.resetDb()
  await db.organizations.insertMany([{ _id: 'A', name: 'Team A' }, { _id: 'B', name: 'Team B' }])
  await db.users.insertMany([
    account('ann', [team('A', { owner: true })]), account('mia', [team('A')], { emails: [{ address: 'mia@x.example', verified: false }] }), account('bea', [team('B')]),
    account('jo', [team('A'), team('B', { owner: true })]),
  ])
  await db.claims.insertMany(Object.values(claims).map(({ _id }) => ({ _id })))
  await db.permissions.insertMany([['ann', 'A'], ['jo', 'B']].map(([userId, orgId]) => ({ _id: `p-${userId}`, userId, orgId, claimId: claims.admin._id })))
  await db.slates.insertOne({ _id: 'sA', shareId: 'share-sA', userId: 'mia', orgId: 'A', options: { name: 'Plan', isPrivate: true } })
  await db.projects.insertOne({ _id: 'drive', rootId: 'drive', parentId: null, ownerId: 'mia', orgId: 'A', name: 'Drive' })
  await db.teamJoinRequests.insertOne({ _id: 'ask', orgId: 'A', userId: 'bea', status: 'pending', createdAt: new Date() })
}
beforeEach(world)
const as = (userId) => ({ userId, connection: { id: `c-${userId}`, clientAddress: '127.0.0.1' } })

const isJo = (selector) => selector === 'jo' || selector?._id === 'jo'
/** Runs act with jo switched to team B right after the nth read of jo's account. → whether there was an nth read */
async function switchingAfter(n, act) {
  const { findOneAsync } = Meteor.users
  const { findOne } = db.users
  let reads = 0
  const then = async (selector, found) => {
    if (isJo(selector) && ++reads === n) await db.users.updateOne({ _id: 'jo' }, { $set: { orgId: 'B', isOrgOwner: true } })
    return found
  }
  Meteor.users.findOneAsync = async function read(...args) { return then(args[0], await findOneAsync.apply(this, args)) }
  db.users.findOne = async function read(...args) { return then(args[0], await findOne.apply(this, args)) }
  try { await act() } finally { Meteor.users.findOneAsync = findOneAsync; db.users.findOne = findOne }
  return reads >= n
}
// what team A and its people are: all of it but jo's own account
const teamA = async () => JSON.stringify([
  (await db.users.find({}).toArray()).filter((one) => one._id !== 'jo'), await db.permissions.find({}).toArray(),
  await db.slates.find({}).toArray(), await db.organizations.find({}).toArray(), await db.teamJoinRequests.find({}).toArray(),
])

const role = { orgId: 'A', users: [{ userId: 'mia', claimIds: [claims.canViewUsers._id], action: 'add' }] }
// [the call, what someone who has the right in team A gets by it]
const CHANGES = {
  'a role given': [(by) => meteor.call(methods.users.changeRoles, as(by), role), async () => assert.ok(await db.permissions.findOne({ userId: 'mia', orgId: 'A', claimId: claims.canViewUsers._id }))],
  'a member\'s name': [(by) => meteor.call(methods.users.update, as(by), { userId: 'mia', firstName: 'Other' }), async () => assert.equal((await db.users.findOne({ _id: 'mia' })).profile.firstName, 'Other')],
  'a member\'s address': [(by) => meteor.call(methods.users.update, as(by), { userId: 'mia', email: 'other@x.example' }), async () => assert.equal((await db.users.findOne({ _id: 'mia' })).emails[0].address, 'other@x.example')],
  'a member removed': [(by) => meteor.call('organizations.removeMember', as(by), 'mia', { slateCount: 1, account: 'kept', teamId: 'A' }), async () => assert.equal((await db.users.findOne({ _id: 'mia' }))?.orgId ?? null, null)],
  'a request to join answered': [(by) => meteor.call(methods.joinRequests.decide, as(by), 'ask', 'deny'), async () => assert.equal((await db.teamJoinRequests.findOne({ _id: 'ask' })).status, 'denied')],
}
for (const [what, [call, done]] of Object.entries(CHANGES)) {
  test(`${what}: by someone with the right in that team, never by a right in another one, whenever the switch comes`, async () => {
    // (nothing is mailed here: a changed address is saved, and its mail refused)
    await call('ann').catch((error) => { if (error.error !== 'verification-delivery') throw error })
    await done()
    let n = 0
    let more = true
    while (more) {
      n += 1
      await world()
      const before = await teamA()
      more = await switchingAfter(n, () => call('jo').catch(() => {}))
      assert.equal(await teamA(), before, `switched after read ${n}`)
    }
    assert.ok(n > 1, 'jo\'s account was read')
  })
}

test('what is only looked at: the same', async () => {
  const LOOKS = {
    'a member\'s details': [(by) => meteor.call(methods.users.get, as(by), { _id: 'mia', includeSlateCounts: true }), (found) => Boolean(found)],
    'who is in the team': [(by) => meteor.call('organizations.isMember', as(by), 'mia', 'A'), (found) => found?.inTeam === true],
    'the requests to join': [(by) => meteor.call(methods.joinRequests.list, as(by), 'A'), (found) => found?.requests?.length === 1],
    'a member\'s private slate': [async (by) => canReadSlate(by, await db.slates.findOne({ _id: 'sA' })), (found) => found === true],
    'editing it': [async (by) => canEditSlate(by, await db.slates.findOne({ _id: 'sA' })), (found) => found === true],
    'the team\'s name': [(by) => Organizations.allowed.update(by, { _id: 'A' }, ['name']), (found) => found === true],
  }
  for (const [what, [look, seen]] of Object.entries(LOOKS)) {
    await world()
    assert.equal(seen(await look('ann')), true, `${what}: an admin of the team`)
    for (let n = 1, more = true; more; n += 1) {
      await world()
      let found = null
      more = await switchingAfter(n, async () => { found = await look('jo').catch(() => null) })
      assert.equal(seen(found), false, `${what}: switched after read ${n}`)
    }
  }
})

test('a list or a project asked for with the team read before the switch gives nothing of an admin\'s', async () => {
  const before = await db.users.findOne({ _id: 'jo' })
  const names = async (userId) => (await deps.listSlates({ userId, orgId: 'A', scope: 'team', limit: 25, sort: 'updated' })).map((row) => row._id ?? row.id)
  assert.equal((await names('ann')).length, 1)
  assert.equal(await projectAccess.roleFor(await db.users.findOne({ _id: 'ann' }), 'drive'), 'manager')
  await db.users.updateOne({ _id: 'jo' }, { $set: { orgId: 'B', isOrgOwner: true } })
  assert.deepEqual(await names('jo'), [])
  assert.equal(await projectAccess.roleFor(before, 'drive'), null)
  assert.deepEqual(await projectAccess.readableDriveIds(before), [])
})

test('a team\'s list of slates is of one team: the right in it and what it leaves out too', async () => {
  const { staffReach } = await import('../web/app/server/roster/staff-reach-meteor.js')
  const { teamListExclusion } = staffReach
  // in team B a student's own slates are left out of an admin's list
  staffReach.teamListExclusion = async (userId, orgId) => orgId === 'B' ? { userId: { $nin: ['kid'] } } : null
  const list = async () => (await meteor.call(methods.slates.open, as('jo'), { type: 'team' })).slates.map((slate) => slate._id).sort()
  const start = async (orgId) => {
    await world()
    await db.users.insertOne(account('kid', [team('B')]))
    await db.slates.insertMany([['sKid', 'kid'], ['sBea', 'bea']].map(([_id, userId]) => ({ _id, shareId: `share-${_id}`, userId, orgId: 'B', options: { name: _id, isPrivate: true } })))
    if (orgId === 'B') await db.users.updateOne({ _id: 'jo' }, { $set: { orgId: 'B', isOrgOwner: true } })
  }
  try {
    await start('B')
    assert.deepEqual(await list(), ['sBea'], 'who runs the team sees its private slates, but not the student\'s')
    for (let n = 1, more = true; more; n += 1) {
      await start('A')
      let found = []
      more = await switchingAfter(n, async () => { found = await list().catch(() => []) })
      assert.ok(!found.includes('sKid'), `switched after read ${n}: ${found}`)
      assert.ok(!found.includes('sA'), `switched after read ${n}: ${found}`)
    }
  } finally { staffReach.teamListExclusion = teamListExclusion }
})

test('asked for no team, or for one that could not be read, a team right is none', async () => {
  const { default: AuthManager } = await import('../web/app/imports/api/common/AuthManager.js')
  const ann = (inTeam) => AuthManager.userHasClaim('ann', [claims.admin._id], undefined, { inTeam })
  assert.deepEqual([await ann('A'), await ann('B'), await ann(null), await ann(undefined)], [true, false, false, false])
  // held in B, and in A at the moment: nothing; in no team: nothing in any
  const jo = (...asked) => AuthManager.userHasClaim('jo', [claims.admin._id], undefined, ...asked)
  assert.deepEqual([await jo(), await jo({ inTeam: 'A' }), await jo({ inTeam: 'B' })], [false, false, false])
  await db.users.updateOne({ _id: 'jo' }, { $set: { orgId: 'B' } })
  assert.deepEqual([await jo(), await jo({ inTeam: 'A' }), await jo({ inTeam: 'B' })], [true, false, true])
  await db.users.updateOne({ _id: 'jo' }, { $set: { orgId: null } })
  assert.deepEqual([await jo(), await jo({ inTeam: 'B' }), await jo({ inTeam: null })], [false, false, false])
})

// ---- every question about a right, on the server, says which team it is about ----
const root = new URL('../', import.meta.url)
const { parse } = createRequire(new URL('../web/app/package.json', import.meta.url))('@babel/parser')
/** The calls of userHasClaim in a source: [{ line, named }]. */
function asked(source) {
  const found = []
  const walk = (node) => {
    if (node.type === 'CallExpression' && (node.callee.property?.name ?? node.callee.name) === 'userHasClaim') {
      const options = node.arguments[3]
      found.push({ line: node.loc.start.line, named: options?.type === 'ObjectExpression' && options.properties.some((one) => one.key?.name === 'inTeam') })
    }
    for (const value of Object.values(node)) for (const one of Array.isArray(value) ? value : [value]) if (typeof one?.type === 'string') walk(one)
  }
  walk(parse(source, { sourceType: 'module', plugins: ['jsx'], errorRecovery: true }).program)
  return found
}
test('every userHasClaim on the server names its team', () => {
  const files = execFileSync('git', ['ls-files', 'web/app/server', 'web/app/imports/api', 'enterprise/server'], { cwd: root, encoding: 'utf8', maxBuffer: 1e8 }).split('\n').filter((file) => /\.m?js$/.test(file))
  const calls = files.flatMap((file) => {
    const source = readFileSync(new URL(file, root), 'utf8')
    return source.includes('userHasClaim') ? asked(source).map((one) => ({ ...one, at: `${file}:${one.line}` })) : []
  })
  assert.ok(calls.length >= 14, `only ${calls.length} calls found`)
  assert.deepEqual(calls.filter((one) => !one.named).map((one) => one.at), [], 'pass { inTeam } as the fourth argument: the team the answer is used for')
})
test('the reader finds a question without a team, however it is asked', () => {
  for (const source of ['AuthManager.userHasClaim(id, [admin])', 'const a = async (id) => ({ b: await userHasClaim(id, [admin], true) })', 'x(() => A.userHasClaim(id, c, undefined, {}))'])
    assert.deepEqual(asked(source).map((one) => one.named), [false], source)
  assert.deepEqual(asked('A.userHasClaim(id, c, undefined, { inTeam: orgId })').map((one) => one.named), [true])
})
