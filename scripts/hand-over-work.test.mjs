// What someone made in a team goes to who takes over when they leave it or the company's directory turns them off: the real
// ways out, over one database, stopped before each single write and run again. Nothing of the team's stays with someone who
// is out of it, nothing is lost, and what is not the team's stays theirs.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/hand-over-work.test.mjs
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

process.env.SLATEBOX_MULTI_TEAM = '1'
meteor.Meteor.settings.slateboxAPI = { publicKey: 'pk-test', secretKey: 'sk-test-relay-secret' }
// no relay here
meteor.Meteor.settings.public = { ...meteor.Meteor.settings.public, wsUrl: 'ws://relay.invalid' }
const realFetch = globalThis.fetch
globalThis.fetch = async (url, options) => (String(url).startsWith('http://relay.invalid') ? { status: 200, text: async () => '{"ok":true,"control":1}' } : realFetch(url, options))

await import('../web/app/server/audit/meteor.js') // the activity log's own store
const { canReadSlate, canEditSlate } = await import('../web/app/server/common/slate-access.js')
const { teamsCore } = await import('../web/app/server/teams/store.js')
const { scimService } = await import('../web/app/server/scim/meteor.js')
// the script runner finds its worker in the built app; no script runs here
meteor.mock('server/exec/meteor', { createMeteorExec: () => ({}), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null })
await import('../web/app/server/methods/team-member-slates.js')
const { relaySeats } = await import('../web/app/server/common/relay-seats-meteor.js')
const { activeMemberships } = await import('../web/app/server/teams/memberships.mjs')
relaySeats.stop()
const { db } = meteor

// ---- a server that stops before one of its writes: that write and every later one of the run never happen
const WRITES = ['insertOne', 'insertMany', 'updateOne', 'updateMany', 'replaceOne', 'findOneAndUpdate', 'deleteOne', 'deleteMany', 'bulkWrite']
const NAMES = ['slates', 'slateAccess', 'slateTrash', 'projects', 'projectAccess', 'users', 'permissions', 'slateApiTokens', 'teamInvitations', 'auditEvents']
let before = null // called with (collection, operation, args) before each write
for (const name of NAMES) {
  const collection = db[name]
  for (const op of WRITES) {
    const real = collection[op]
    if (!real) continue
    collection[op] = async function write(...args) {
      if (before) await before(name, op, args)
      return real.apply(this, args)
    }
  }
}
async function run(way, hook) {
  before = hook
  try { return { value: await way() } } catch (error) { return { error } } finally { before = null }
}
/** One run that stops before its nth write. → whether it got that far, and at which write */
async function stopped(way, n) {
  let count = 0
  let at = null
  await run(way, async (name, op) => {
    if (count === n && !at) at = `${name}.${op}`
    if (at) throw new Error(`stopped before ${at}`)
    count += 1
  })
  return at
}

const team = (orgId, more = {}) => ({ orgId, owner: false, via: 'invite', ...more })
const slate = (_id, userId, more = {}) => ({ _id, shareId: `share-${_id}`, userId, orgId: 'A', projectId: null, nodes: [], options: { id: _id, name: _id, isPrivate: true }, ...more })
const project = (_id, ownerId, more = {}) => ({ _id, rootId: _id, parentId: null, depth: 0, name: _id, ownerId, orgId: 'A', ...more })

async function world({ teams = [team('A'), team('B')] } = {}) {
  before = null
  meteor.resetDb()
  await db.organizations.insertMany([{ _id: 'A', name: 'Acme' }, { _id: 'B', name: 'Team B' }])
  await db.users.insertMany([
    { _id: 'owner', orgId: 'A', isOrgOwner: true, teams: [team('A', { owner: true })], emails: [{ address: 'owner@a.example', verified: true }], profile: {} },
    { _id: 'mate', orgId: 'A', isOrgOwner: false, teams: [team('A')], emails: [{ address: 'mate@a.example', verified: true }], profile: {} },
    { _id: 'person', orgId: 'A', isOrgOwner: false, teams, emails: [{ address: 'person@a.example', verified: true }], profile: {}, services: {} },
  ])
  await db.ssoConnections.insertOne({ _id: 'sso-a', orgId: 'A', enabled: true, protocol: 'oidc', domains: [{ domain: 'a.example', verifiedAt: new Date() }] })
  await db.permissions.insertMany([{ _id: 'p1', userId: 'person', orgId: 'A', claimId: 'canViewUsers' }, { _id: 'p-owner', userId: 'owner', orgId: 'A', claimId: 'admin' }])
  await db.projects.insertMany([
    project('theirs', 'person'), project('theirs-inner', 'person', { rootId: 'theirs', parentId: 'theirs', depth: 1 }),
    project('owners', 'owner'), project('elsewhere', 'person', { orgId: 'B' }),
  ])
  await db.projectAccess.insertOne({ _id: 'g1', kind: 'user', projectId: 'owners', userId: 'person', orgId: null, role: 'editor' })
  await db.slates.insertMany([
    slate('private', 'person'), slate('linked', 'person', { options: { id: 'linked', name: 'linked', isUnlisted: true } }),
    slate('in-theirs', 'person', { projectId: 'theirs-inner' }), slate('in-owners', 'person', { projectId: 'owners' }),
    slate('mates', 'mate', { projectId: 'theirs' }), // a teammate's, in a project of the person's
    slate('shared', 'mate'), // a teammate's, open to the person by name
    slate('outside', 'person', { orgId: null, projectId: 'theirs-inner' }), // made before the team, put in a project of it
    slate('other-team', 'person', { orgId: 'B', projectId: 'elsewhere' }),
    slate('held', 'person', { heldOwnerId: 'someone', held: { connectionId: 'school' } }), // a class slate they only hold
  ])
  await db.slateAccess.insertMany([
    { _id: 'link', slateId: 'linked', type: 'unlisted', userId: null, owningUserId: 'person', slateAccessPermissionId: 'READ' },
    { _id: 'name', slateId: 'private', type: 'private', userId: 'mate', owningUserId: 'person', orgId: 'A', slateAccessPermissionId: 'EDIT', endedAt: null },
    { _id: 'their-name', slateId: 'shared', type: 'private', userId: 'person', owningUserId: 'mate', orgId: 'A', slateAccessPermissionId: 'EDIT', endedAt: null },
    { _id: 'own-link', slateId: 'outside', type: 'unlisted', userId: null, owningUserId: 'person', slateAccessPermissionId: 'READ' },
  ])
  await db.slateApiTokens.insertMany([{ _id: 'teams-token', userId: 'person', orgId: 'A', revokedAt: null }, { _id: 'own-token', userId: 'person', orgId: null, revokedAt: null }])
  await db.slateTrash.insertOne({ _id: 'binned', userId: 'person', orgId: 'A', projectId: null, slate: { _id: 'binned', userId: 'person', orgId: 'A' }, trashedAt: new Date() })
}
beforeEach(() => world())

const TEAMS_SLATES = ['private', 'linked', 'in-theirs', 'in-owners']
const ownerOf = async (id) => (await db.slates.findOne({ _id: id }))?.userId
const person = () => db.users.findOne({ _id: 'person' })
const inTeam = async () => activeMemberships(await person()).some((m) => m.orgId === 'A')

/** Whether the person may read and edit this slate, by who they are (never by its link). */
async function opens(id) {
  const one = await db.slates.findOne({ _id: id })
  return [await canReadSlate('person', { ...one, options: { ...one.options, isUnlisted: false, isPrivate: true } }), await canEditSlate('person', one)]
}
const linesOf = async (action) => (await db.auditEvents.find({ action, 'target.id': 'person' }).toArray()).length
/** Out of the team: no token, role or share of theirs opens anything of it. (An account that is off opens nothing at all.) */
async function noAccess(at) {
  if (await inTeam() || (await person()).isDisabled) return
  assert.deepEqual((await db.slateApiTokens.find({ userId: 'person', revokedAt: null }).toArray()).map((one) => one._id), ['own-token'], `${at}: out of the team, and no token of theirs acts for it`)
  assert.deepEqual(await db.permissions.find({ userId: 'person', orgId: 'A' }).toArray(), [], `${at}: out of the team, and no role in it`)
  const drives = (await db.projects.find({ orgId: 'A' }).toArray()).map((one) => one._id)
  assert.deepEqual(await db.projectAccess.find({ userId: 'person', projectId: { $in: drives } }).toArray(), [], `${at}: out of the team, and no project of it is shared with them`)
  if (await db.slates.findOne({ _id: 'shared' })) assert.deepEqual(await opens('shared'), [false, false], `${at}: out of the team, and what a teammate shared by name is closed to them`)
}
/** What must hold at every moment, also right after a stop. */
async function neverWrong(at) {
  assert.equal((await db.slates.find({}).toArray()).length, 9, `${at}: no slate is gone`)
  assert.equal((await db.projects.find({}).toArray()).length, 4, `${at}: no project is gone`)
  for (const id of ['outside', 'other-team']) assert.equal(await ownerOf(id), 'person', `${at}: ${id} stays theirs`)
  for (const id of ['mates', 'shared']) assert.equal(await ownerOf(id), 'mate', `${at}: a teammate's stays theirs`)
  await noAccess(at)
  assert.notEqual(await ownerOf('held'), 'owner', `${at}: a class slate they only hold never goes to the owner`)
  // (an account that is off opens nothing, whatever it still owns until the directory's next try)
  if (await inTeam() || (await person()).isDisabled) return
  for (const id of TEAMS_SLATES) assert.equal(await ownerOf(id), 'owner', `${at}: out of the team, and ${id} is not theirs any more`)
  for (const id of [...TEAMS_SLATES, 'mates']) assert.deepEqual(await opens(id), [false, false], `${at}: out of the team, and ${id} is closed to them`)
}
/** Everything where it belongs. */
async function finished(at) {
  await neverWrong(at)
  assert.ok(!(await inTeam()) || (await person()).isDisabled === true, `${at}: out of the team, or off`)
  for (const id of TEAMS_SLATES) {
    const one = await db.slates.findOne({ _id: id })
    assert.deepEqual([one.userId, one.formerOwnerId], ['owner', 'person'], `${at}: ${id}`)
  }
  assert.notEqual(await ownerOf('held'), 'person', `${at}: the class slate went back to the school`)
  assert.deepEqual((await db.slateAccess.find({}).toArray()).map((row) => [row._id, row.owningUserId]).sort(), [['link', 'owner'], ['name', 'owner'], ['own-link', 'person'], ['their-name', 'mate']], `${at}: links and names follow their slates`)
  assert.equal((await db.slates.findOne({ _id: 'outside' })).projectId, null, `${at}: their own slate is out of the project that went`)
  assert.equal((await db.slates.findOne({ _id: 'mates' })).projectId, 'theirs', `${at}: a teammate's slate stays in it`)
  assert.equal((await db.slates.findOne({ _id: 'in-owners' })).projectId, 'owners', `${at}: a slate stays in a project of someone else's`)
  for (const [id, whose] of [['theirs', 'owner'], ['theirs-inner', 'owner'], ['owners', 'owner'], ['elsewhere', 'person']]) assert.equal((await db.projects.findOne({ _id: id })).ownerId, whose, `${at}: project ${id}`)
  const binned = await db.slateTrash.findOne({ _id: 'binned' })
  assert.deepEqual([binned.userId, binned.slate.userId], ['owner', 'owner'], `${at}: the trash too`)
  assert.equal((await db.permissions.find({ userId: 'person', orgId: 'A' }).toArray()).length, 0, `${at}: no role left`)
  assert.ok(await person(), `${at}: the account stays`)
}

test('a member reaches the team by each of them: a token, a role, a project and a name', async () => {
  assert.equal((await db.slateApiTokens.find({ userId: 'person', orgId: 'A', revokedAt: null }).toArray()).length, 1)
  assert.deepEqual([await opens('shared'), await opens('mates'), await opens('in-owners')], [[true, true], [true, true], [true, true]])
})

const off = () => scimService.patchUser('A', 'person', { Operations: [{ op: 'replace', path: 'active', value: false }] }, 'https://app.example/scim/v2')
const WAYS = {
  'leaving': { way: () => teamsCore.leave('person', 'A') },
  'turned off by the directory, in another team too': { way: off },
  'turned off by the directory, in no other team': { way: off, teams: [team('A')] },
  'deleted by the directory, in another team too': { way: () => scimService.deleteUser('A', 'person') },
}

for (const [name, { way, teams }] of Object.entries(WAYS)) {
  test(`${name}: slates, links, trash and projects go to the owner; what is not the team's stays`, async () => {
    await world({ teams })
    const out = await run(way)
    assert.equal(out.error, undefined, out.error?.stack)
    await finished(name)
  })

  test(`${name}: stopped before any of its writes, nothing is wrong, and the next run finishes it`, async (t) => {
    let n = 0
    for (; n < 200; n += 1) {
      await world({ teams })
      const at = await stopped(way, n)
      if (!at) break
      const where = `write ${n + 1}, ${at}`
      await neverWrong(where)
      const allDone = Boolean((await person()).scimRemovedAt)
      const again = await run(way)
      // the directory tries again until it is told that it worked: its next try is that one
      if (way === off) assert.deepEqual([again.error, again.value?.status, again.value?.body?.active], [undefined, 200, false], where)
      else if (name.startsWith('deleted')) assert.equal(again.error?.status ?? again.value?.status, allDone ? 404 : 204, where)
      await finished(`${where}, run again${again.error ? ` (${again.error.message})` : ''}`)
      if (name === 'leaving') assert.equal(await linesOf('member.left'), 1, `${where}: in the log once`)
    }
    assert.ok(n > 5 && n < 200, `every write was tried (${n})`)
    t.diagnostic(`${n} writes, a stop before each`)
  })
}

test('removed by an admin: stopped before any of its writes, nobody outside the team reaches it, and the next removal finishes it', async (t) => {
  const remove = () => meteor.call('organizations.removeMember', { userId: 'owner' }, 'person')
  let n = 0
  let inside = 0
  for (; n < 200; n += 1) {
    await world()
    const at = await stopped(remove, n)
    if (!at) break
    const where = `write ${n + 1}, ${at}`
    await noAccess(where)
    if (await inTeam()) {
      inside += 1
      const again = await run(remove)
      assert.equal(again.error, undefined, `${where}: ${again.error?.stack}`)
    }
    assert.equal(await inTeam(), false, where)
    await noAccess(`${where}, run again`)
    assert.ok(await person(), `${where}: the account stays`)
  }
  assert.ok(n > 5 && n < 200, `every write was tried (${n})`)
  t.diagnostic(`${n} writes, a stop before each; ${inside} left them in the team`)
})

for (const name of ['leaving', 'turned off by the directory, in another team too']) {
  test(`${name}: what they made or were given in the last moment, after everything moved, goes too`, async () => {
    let made = false
    const out = await run(WAYS[name].way, async (collection, op, [, update]) => {
      if (made || collection !== 'users' || !JSON.stringify(update || {}).includes('"teams')) return // the write that ends their membership
      made = true
      await db.projects.insertMany([project('late-project', 'person'), project('late-owners', 'owner')])
      await db.slates.insertMany([slate('late', 'person'), slate('late-inside', 'person', { projectId: 'late-project' }), slate('late-shared', 'owner', { projectId: 'late-owners' })])
      await db.projectAccess.insertOne({ _id: 'late-share', kind: 'user', projectId: 'late-owners', userId: 'person', orgId: null, role: 'editor' })
      await db.slateApiTokens.insertOne({ _id: 'late-token', userId: 'person', orgId: 'A', revokedAt: null })
      await db.permissions.insertOne({ _id: 'late-role', userId: 'person', orgId: 'A', claimId: 'canViewUsers' })
      await db.slateAccess.insertOne({ _id: 'late-name', slateId: 'mates', type: 'private', userId: 'person', owningUserId: 'mate', orgId: 'A', slateAccessPermissionId: 'EDIT', endedAt: null })
      assert.deepEqual([await opens('late'), await opens('late-shared'), await opens('mates')], [[true, true], [true, true], [true, true]], 'all open to them at that moment')
    })
    assert.equal(out.error, undefined, out.error?.stack)
    assert.equal(made, true, 'made just before the membership ended')
    for (const id of ['late', 'late-inside']) assert.equal(await ownerOf(id), 'owner', id)
    assert.equal((await db.projects.findOne({ _id: 'late-project' })).ownerId, 'owner')
    assert.equal(await db.projectAccess.findOne({ _id: 'late-share' }), null, 'the share of a project ended')
    for (const id of ['late', 'late-inside', 'late-shared', 'mates']) assert.deepEqual(await opens(id), [false, false], `${id} is closed to them`)
    await noAccess('given in the last moment')
  })
}

test('off for a while (the directory, in no other team): what others shared with them waits', async () => {
  await world({ teams: [team('A')] })
  await run(off)
  assert.ok(await db.projectAccess.findOne({ _id: 'g1' }), 'their share of a project comes back with them')
})

// ---------- what they published ----------
// Published before the link kept for whom (no publishedFor), a talk plays by its author's own right to edit: by a name on the
// slate, or by a project. Each way out marks them first (methods/published-deck.mjs), so the talks stay up.
const { publishedDeckOf } = await import('../web/app/server/methods/presentations.js')
const TALKS = { shared: 'by a name', 'in-project': 'by a project' }
async function published() {
  await db.slates.insertOne(slate('in-project', 'mate', { projectId: 'owners' }))
  await db.slatePresentations.insertMany(Object.keys(TALKS).map((id) => ({ _id: `talk-${id}`, slateShareId: `share-${id}`, userId: 'person', orgId: 'A', author: 'person', version: 1, updated: 10, timestamp: 10,
    isPublished: true, viewpoints: [{ nodeIds: ['a'], narrative: 'First' }], presentationData: JSON.stringify({ nodes: [{ id: 'a', text: 'First', x: 0, y: 0, width: 100, height: 40 }] }) })))
}
const plays = async () => Object.fromEntries(await Promise.all(Object.keys(TALKS).map(async (id) => [id, Boolean(await publishedDeckOf(await db.slates.findOne({ _id: id })))])))
const UP = { shared: true, 'in-project': true }
// a name that ended is put away some weeks later
const later = async () => { for (const row of await db.slateAccess.find({}).toArray()) if (row.endedAt instanceof Date) await db.slateAccess.deleteOne({ _id: row._id }) }

for (const [name, { way, teams }] of Object.entries(WAYS)) {
  test(`${name}: what they published on a teammate's slates stays up, now and later`, async () => {
    await world({ teams })
    await published()
    assert.deepEqual(await plays(), UP, 'before')
    assert.equal((await run(way)).error, undefined)
    assert.deepEqual(await plays(), UP, 'after')
    await later()
    assert.deepEqual(await plays(), UP, 'when the ended names are put away')
  })
  test(`${name}: stopped before any of its writes, what they published stays up`, async () => {
    for (let n = 0; ; n += 1) {
      await world({ teams })
      await published()
      const at = await stopped(way, n)
      if (!at) { assert.ok(n > 3, `${n} writes`); break }
      await later()
      assert.deepEqual(await plays(), UP, `stopped before ${at}`)
    }
  })
}
