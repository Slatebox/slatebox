// Being in more than one team against a real MongoDB: the selectors and updates of
// web/app/server/teams/memberships.mjs, the teams core and the team-memberships-001 migration do on a
// real server what scripts/team-memberships.test.mjs shows on the in-memory stand-in ($elemMatch,
// $or, $push with $each, $pull, `null` matching a missing field, the sparse index on teams.orgId).
//
// Runs against SLATEBOX_TEST_MONGO_PORT when it is set; otherwise it starts a throwaway mongod
// (SLATEBOX_TEST_MONGOD, or the one in the Meteor dev bundle) on a free port and stops it after.
// Skips when neither a port nor a mongod binary is available.
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { existsSync, mkdtempSync, readdirSync } from 'node:fs'
import { createServer } from 'node:net'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import {
  activeMemberships, isMemberOf, joinUpdate, leaveUpdate, memberSelector, membershipDisabledUpdate, ownerSelector, switchUpdate, withMembers,
} from '../web/app/server/teams/memberships.mjs'
import { createTeamsCore } from '../web/app/server/teams/teams-core.mjs'
import { addTeamMemberships } from '../web/app/server/migrations/team-memberships-001.mjs'
import { mongoSkip, stopMongod } from './rooms-mongo.mjs'

function findMongod() {
  if (process.env.SLATEBOX_TEST_MONGOD) return process.env.SLATEBOX_TEST_MONGOD
  const tools = join(homedir(), '.meteor/packages/meteor-tool')
  if (!existsSync(tools)) return null
  for (const version of readdirSync(tools).sort().reverse()) {
    const dir = join(tools, version)
    for (const arch of existsSync(dir) ? readdirSync(dir) : []) {
      const bin = join(dir, arch, 'dev_bundle/mongodb/bin/mongod')
      if (existsSync(bin)) return bin
    }
  }
  return null
}

function findDriver() {
  if (process.env.SLATEBOX_TEST_MONGODB_DRIVER) return process.env.SLATEBOX_TEST_MONGODB_DRIVER
  try {
    return createRequire(new URL('../web/app/package.json', import.meta.url)).resolve('mongodb')
  } catch {}
  const npm = join(homedir(), '.meteor/packages/npm-mongo')
  if (!existsSync(npm)) return null
  for (const version of readdirSync(npm).sort().reverse()) {
    const dir = join(npm, version, 'npm/node_modules/mongodb')
    if (existsSync(dir)) return dir
  }
  return null
}

const freePort = () => new Promise((ok, fail) => {
  const server = createServer()
  server.listen(0, '127.0.0.1', () => { const { port } = server.address(); server.close(() => ok(port)) })
  server.on('error', fail)
})

const mongod = process.env.SLATEBOX_TEST_MONGO_PORT ? null : findMongod()
const driver = findDriver()
// SUITE_REQUIRE_MONGO=1 turns the skip into a failure (scripts/rooms-mongo.mjs mongoSkip).
const skip = mongoSkip(!driver || (!process.env.SLATEBOX_TEST_MONGO_PORT && !mongod) ? 'no MongoDB available' : false)

async function database(t) {
  let port = Number(process.env.SLATEBOX_TEST_MONGO_PORT)
  if (!port) {
    port = await freePort()
    const dir = mkdtempSync(join(tmpdir(), 'slatebox-teams-mongo-'))
    const child = spawn(mongod, ['--dbpath', dir, '--port', String(port), '--bind_ip', '127.0.0.1', '--quiet'], { stdio: 'ignore' })
    t.after(() => stopMongod(child, dir))
  }
  const { MongoClient } = createRequire(import.meta.url)(driver)
  const client = new MongoClient(`mongodb://127.0.0.1:${port}`, { serverSelectionTimeoutMS: 20000 })
  await client.connect()
  const db = client.db('slatebox_teams_' + randomUUID().replaceAll('-', ''))
  t.after(async () => { await db.dropDatabase().catch(() => {}); await client.close() })
  return db
}

const ids = (rows) => rows.map((row) => row._id).sort()

async function seeded(t) {
  const db = await database(t)
  const users = db.collection('users')
  await users.createIndex({ 'teams.orgId': 1 }, { sparse: true })
  await users.insertMany([
    { _id: 'legacy-a', orgId: 'A', isOrgOwner: true },
    { _id: 'listed-a', orgId: 'A', teams: [{ orgId: 'A' }] },
    { _id: 'both-now-b', orgId: 'B', teams: [{ orgId: 'A' }, { orgId: 'B', owner: true }] },
    { _id: 'off-in-a', orgId: 'B', teams: [{ orgId: 'A', disabled: true }, { orgId: 'B' }] },
    { _id: 'only-b', orgId: 'B', teams: [{ orgId: 'B' }] },
    { _id: 'none' },
  ])
  return { db, users }
}

test('the member and owner selectors on a real server', { skip }, async (t) => {
  const { users } = await seeded(t)
  assert.deepEqual(ids(await users.find(memberSelector('A')).toArray()), ['both-now-b', 'legacy-a', 'listed-a'])
  assert.deepEqual(ids(await users.find(memberSelector('B')).toArray()), ['both-now-b', 'off-in-a', 'only-b'])
  assert.deepEqual(ids(await users.find(withMembers('A', { _id: { $ne: 'legacy-a' } })).toArray()), ['both-now-b', 'listed-a'])
  assert.deepEqual(ids(await users.find(ownerSelector('A')).toArray()), ['legacy-a'])
  assert.deepEqual(ids(await users.find(ownerSelector('B')).toArray()), ['both-now-b'])
  assert.equal(await users.countDocuments(memberSelector('Z')), 0)
})

test('join, switch, leave and turning a membership off, as updates on a real server', { skip }, async (t) => {
  const { users } = await seeded(t)
  const get = (id) => users.findOne({ _id: id })
  const apply = async (update) => (await users.updateOne(update.selector, update.modifier)).matchedCount
  assert.equal(await apply(joinUpdate(await get('legacy-a'), { orgId: 'C', via: 'invite' })), 1)
  assert.deepEqual((await get('legacy-a')).teams.map((m) => m.orgId), ['A', 'C'])
  assert.equal((await get('legacy-a')).orgId, 'A')
  assert.equal(await apply(joinUpdate(await get('none'), { orgId: 'B' })), 1, 'missing orgId matches { $in: [null, \'\'] }')
  assert.equal((await get('none')).orgId, 'B')
  // the current team missing from an existing list: both go on it
  await users.updateOne({ _id: 'only-b' }, { $set: { orgId: 'D' } })
  assert.equal(await apply(joinUpdate(await get('only-b'), { orgId: 'E' })), 1)
  assert.deepEqual((await get('only-b')).teams.map((m) => m.orgId), ['B', 'D', 'E'])
  assert.equal(await apply(switchUpdate(await get('legacy-a'), 'C')), 1)
  assert.deepEqual([(await get('legacy-a')).orgId, (await get('legacy-a')).isOrgOwner], ['C', false])
  assert.equal(switchUpdate(await get('off-in-a'), 'A'), null)
  assert.equal(await apply(leaveUpdate(await get('both-now-b'), 'B')), 1)
  assert.deepEqual([(await get('both-now-b')).orgId, (await get('both-now-b')).teams.map((m) => m.orgId)], ['A', ['A']])
  assert.equal(await apply(membershipDisabledUpdate(await get('legacy-a'), 'C', true)), 1)
  const off = await get('legacy-a')
  assert.deepEqual([off.orgId, isMemberOf(off, 'C'), activeMemberships(off).map((m) => m.orgId)], ['A', false, ['A']])
  assert.ok(!(await users.find(memberSelector('C')).toArray()).some((u) => u._id === 'legacy-a'))
})

test('the teams core and the migration on a real server', { skip }, async (t) => {
  const { db, users } = await seeded(t)
  const organizations = db.collection('organizations')
  const apiTokens = db.collection('apiTokens')
  await organizations.insertMany([{ _id: 'A', name: 'Alpha' }, { _id: 'B', name: 'Beta' }])
  await apiTokens.insertMany([{ _id: 't1', userId: 'legacy-a' }, { _id: 't2', userId: 'none' }])
  const report = await addTeamMemberships({ users, apiTokens, log: { info() {}, warn() {} } })
  assert.deepEqual(report, { accounts: 1, tokens: 2, unlisted: 0 })
  assert.deepEqual((await users.findOne({ _id: 'legacy-a' })).teams.map((m) => [m.orgId, m.owner]), [['A', true]])
  assert.deepEqual((await apiTokens.find({}).sort({ _id: 1 }).toArray()).map((row) => row.orgId), ['A', null])
  assert.deepEqual(await addTeamMemberships({ users, apiTokens, log: { info() {}, warn() {} } }), { accounts: 0, tokens: 0, unlisted: 0 })
  let n = 0
  const core = createTeamsCore({
    stores: { users, organizations, invitations: db.collection('teamInvitations'), apiTokens, permissions: db.collection('permissions') },
    io: { multi: () => true, switchRefusal: async () => null, audit: async () => {}, membersChanged: async () => {}, membershipStarting: async () => 0, whileItStands: async (orgId, join) => join(), handOverSlates: async () => 0, newId: () => `inv-${++n}` },
  })
  const { invitationId } = await core.invite({ orgId: 'B', user: await users.findOne({ _id: 'legacy-a' }), invitedBy: 'only-b' })
  assert.deepEqual(await core.accept('legacy-a', invitationId), { orgId: 'B', current: false })
  assert.deepEqual(await core.switchTo('legacy-a', 'B'), { orgId: 'B', changed: true })
  assert.deepEqual((await core.mine('legacy-a')).teams.map((team) => [team.name, team.current]), [['Alpha', false], ['Beta', true]])
  assert.deepEqual(await core.leave('legacy-a', 'B'), { current: 'A' })
})
