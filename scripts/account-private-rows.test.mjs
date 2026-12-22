// What only a person could see goes with their account, on each way an account ends: their own delete, a member removed,
// a team deleted with its owner's account, a roster student. The app's own server methods run over the in-memory database
// (meteor-stubs.mjs); other people's rows, published library items and a team's shared ones stay, in every one of them.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/account-private-rows.test.mjs
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { uploadKey } from '../web/app/server/common/upload-keys.mjs'
import { PRIVATE_BY_RULE, PRIVATE_ROWS, createPrivateRemoval } from '../web/app/server/account-data/private-rows.mjs'

const wallet = await import('../web/app/server/methods/wallet.js')
meteor.mock('server/methods/wallet', { ...wallet, refundBalance: async () => {} })
await import('../web/app/server/methods/users.js')
await import('../web/app/server/methods/organizations.js')
await import('../web/app/server/methods/team-member-slates.js')
const { removeAccountRows } = await import('../web/app/server/methods/account-rows.js')
const { createStudentRemoval } = await import('../web/app/server/roster/student-removal.mjs')
await import('../web/app/server/account-data/meteor.js')

const { db } = meteor
const GOING = 'going'
const PEOPLE = [GOING, 'other']
const PICTURE_KEY = uploadKey('A1111111111111111', 'R0000000000000001', 'png', new Date(2026, 10, 20, 12))
const PICTURE = `https://files.slatebox.test/${PICTURE_KEY}`
const ids = async (name) => (await db[name].find({}).toArray()).map((row) => row._id).sort()
const person = (_id, more = {}) => ({ _id, createdAt: new Date(0), profile: { firstName: _id }, emails: [{ address: `${_id}@example.com`, verified: true }], ...more })
const item = (_id, authorId, more = {}) => ({ _id, kind: 'component', origin: 'user', status: 'draft', reviewStatus: null, slug: _id, title: _id, authorId, versionCount: 0, draft: { workshop: { picture: PICTURE } }, ...more })
const events = (itemId, userId) => [{ _id: `${itemId}-e`, itemId, type: 'created', actor: { kind: 'author', userId } }]
const version = (itemId, n = 1) => ({ _id: `${itemId}:${n}`, itemId, n, content: { itemId } })

// One row of each kind for each person: { collection: [what goes, what stays], ... } made from makers of (userId).
const OWN = {
  shapes: (u) => ({ ownerId: u, visibility: 'private', d: 'M0 0' }),
  shapeGenerations: (u) => ({ userId: u, teamId: null, prompt: 'a tulip' }),
  iconPacks: (u) => ({ userId: u, visibility: 'private', icons: [{ url: PICTURE }] }),
  courseResources: (u) => ({ userId: u, text: 'my notes' }),
  courseSuggestions: (u) => ({ createdBy: u, driveId: null }),
  messages: (u) => ({ userId: u, type: 'system', text: 'Ann shared a slate' }),
  approvalRequests: (u) => ({ userId: u, type: 'slate', slateId: 'theirs' }),
  pendingChatCards: (u) => ({ userId: u, state: 'pending' }),
  execRuns: (u) => ({ userId: u, subject: 'token', code: 'slates.list()' }),
  libraryCounters: (u) => ({ userId: u, kind: 'use' }),
  apiLinks: (u) => ({ userId: u, prompt: 'a plan' }),
  voiceSessions: (u) => ({ userId: u, state: 'ended' }),
  videoHelpGuideLikes: (u) => ({ userId: u, videoId: 'v1' }),
}
const BY_ID = ['projectViewPrefs', 'agentFirstActions']
// theirs, and still there for others: never removed
const SHARED = {
  shapes: { _id: 'team-shape', ownerId: GOING, visibility: 'team', teamId: 'T' },
  shapeGenerations: { _id: 'team-generation', userId: GOING, teamId: 'T' },
  iconPacks: { _id: 'public-pack', userId: GOING, visibility: 'public', icons: [] },
  courseResources: { _id: 'cited-page', userId: GOING, cited: true, text: 'a source' },
  courseSuggestions: { _id: 'project-outline', createdBy: GOING, driveId: 'their-project' },
}

const ITEMS_GOING = ['draft', 'withdrawn']
const ITEMS_STAYING = ['published', 'in-review', 'taken-down', 'team-draft', 'draft-of-other']

async function seed({ user = {} } = {}) {
  meteor.resetDb()
  await db.users.insertMany([person(GOING, user), person('other'), person('author')])
  await db.organizations.insertMany([{ _id: 'T', name: 'Team' }, { _id: 'O', name: 'Another team' }])
  for (const [name, make] of Object.entries(OWN)) await db[name].insertMany(PEOPLE.map((u) => ({ _id: `${name}-${u}`, ...make(u) })))
  for (const name of BY_ID) await db[name].insertMany(PEOPLE.map((u) => ({ _id: u, view: 'list' })))
  for (const [name, row] of Object.entries(SHARED)) await db[name].insertOne({ ...row })
  await db.libraryItems.insertMany([
    item('draft', GOING),
    item('withdrawn', GOING, { versionCount: 1 }),
    item('published', GOING, { status: 'published', publishedVersion: 1, versionCount: 1 }),
    item('in-review', GOING, { status: 'submitted', reviewStatus: 'submitted', pendingVersion: 1, versionCount: 1 }),
    item('taken-down', GOING, { status: 'unpublished', publishedVersion: 1, versionCount: 1 }),
    item('team-draft', GOING, { team: { orgId: 'O', version: 1 }, versionCount: 1 }),
    item('draft-of-other', 'other'),
  ])
  await db.libraryVersions.insertMany(['withdrawn', 'published', 'in-review', 'taken-down', 'team-draft', 'thrown-away'].map((id) => version(id)))
  await db.libraryEvents.insertMany([...ITEMS_GOING, ...ITEMS_STAYING.slice(0, -1), 'thrown-away'].flatMap((id) => events(id, GOING)).concat(events('draft-of-other', 'other')))
  // what each asked the agent: on a slate of theirs, on someone else's slate that stays, and on one in someone's trash
  await db.slates.insertMany([
    { _id: 's-going', shareId: 'goingShare', userId: GOING, orgId: user.orgId ?? null, nodes: [], options: { name: 'Mine' } },
    { _id: 's-other', shareId: 'otherShare', userId: 'other', nodes: [], options: { name: 'Theirs' } },
  ])
  await db.slateTrash.insertOne({ _id: 's-trash', shareId: 'trashShare', userId: 'other', slate: {} })
  await db.aiContent.insertMany([
    { _id: 'a-own', userId: GOING, slateShareId: 'goingShare' }, { _id: 'a-none', userId: GOING },
    { _id: 'a-theirs', userId: GOING, slateShareId: 'otherShare' }, { _id: 'a-trash', userId: GOING, slateShareId: 'trashShare' },
    { _id: 'a-other', userId: 'other', slateShareId: 'gone' },
  ])
  await db.growthPeople.insertMany(PEOPLE.map((_id) => ({ _id, source: 'direct' })))
}

async function onlyTheirsWent(way) {
  for (const name of Object.keys(OWN)) assert.deepEqual(await ids(name), [`${name}-other`, ...(SHARED[name] ? [SHARED[name]._id] : [])].sort(), `${way}: ${name}`)
  for (const name of BY_ID) assert.deepEqual(await ids(name), ['other'], `${way}: ${name}`)
  assert.deepEqual(await ids('libraryItems'), [...ITEMS_STAYING].sort(), `${way}: library items`)
  assert.deepEqual(await ids('libraryVersions'), ['in-review:1', 'published:1', 'taken-down:1', 'team-draft:1'], `${way}: versions`)
  assert.deepEqual(await ids('libraryEvents'), ITEMS_STAYING.map((id) => `${id}-e`).sort(), `${way}: histories`)
  assert.deepEqual(await ids('aiContent'), ['a-other', 'a-theirs', 'a-trash'], `${way}: what they asked the agent`)
  assert.deepEqual(await ids('growthPeople'), ['other'], `${way}: where they came from`)
  assert.equal(await db.users.findOne({ _id: GOING }), null, `${way}: the account`)
  // the picture only a draft and a private icon showed waits to be removed
  assert.ok(await db.uploadRemovals.findOne({ _id: `file:${PICTURE_KEY}` }), `${way}: its picture is let go`)
}
const as = (userId) => ({ userId, connection: { id: 'c', clientAddress: '127.0.0.1', httpHeaders: {} } })

const WAYS = {
  'their own delete': async () => {
    await seed()
    assert.equal(await meteor.call('users.delete', as(GOING)), true)
  },
  'a member removed': async () => {
    await seed({ user: { orgId: 'T', isOrgOwner: false, teams: [{ orgId: 'T', owner: false }] } })
    await db.users.insertOne(person('owner', { orgId: 'T', isOrgOwner: true, teams: [{ orgId: 'T', owner: true }] }))
    await db.permissions.insertOne({ _id: 'p', userId: 'owner', orgId: 'T', claimId: 'admin' })
    await meteor.call('organizations.removeMember', as('owner'), GOING)
  },
  'a team deleted with its owner\'s account': async () => {
    await seed({ user: { orgId: 'T', isOrgOwner: true, teams: [{ orgId: 'T', owner: true }] } })
    const answer = await meteor.call('organizations.delete', as(GOING))
    assert.equal(answer.success, true, answer.reason)
  },
  // the removal the roster runs (roster/meteor.js gives it the app's own steps); the steps with no part here are left out
  'a roster student': async () => {
    await seed({ user: { classroom: { student: true } } })
    const none = async () => {}
    const remove = createStudentRemoval({
      findUser: (_id) => db.users.findOne({ _id }), removeIntegrationsOfAccount: none, releaseUploadsOfSlates: none, removeSuggestionsOfSlates: none,
      deleteSlatesForGood: (owner) => db.slates.deleteMany(owner), removeSnapshots: none, personGone: none, purgeTrashOf: none,
      removeMessages: (owner) => db.messages.deleteMany(owner), removePersonalData: none, removeAccountRows, forgetGrowthOf: none, removeAttempts: none,
      removeUploadsOfAccount: none, removeUser: (_id) => db.users.deleteOne({ _id }),
    })
    assert.equal(await remove(GOING), 'deleted')
  },
}
for (const [way, end] of Object.entries(WAYS))
  test(`${way}: library drafts and everything only they could see goes; other people's, shared and published stays`, async () => {
    await end()
    await onlyTheirsWent(way)
  })

test('every rule is tried above: one added without a row to try it on fails here', () => {
  const tried = [...Object.keys(OWN), ...BY_ID, 'libraryItems', 'libraryVersions', 'libraryEvents', 'learnCoursePacks', 'aiContent']
  assert.deepEqual([...PRIVATE_ROWS.map((entry) => entry.collection), ...PRIVATE_BY_RULE].sort(), tried.sort())
})

// ---------- the parts, over the same in-memory collections ----------
const released = []
const warned = []
const removal = (collection = (name) => db[name]) => createPrivateRemoval({ collection, releaseUploadsOfDocs: async (docs) => { released.push(...docs) }, log: { warn: (...said) => warned.push(said) } })
beforeEach(() => { released.length = 0; warned.length = 0 })

test('a draft shared with a team stays while the team is there, and goes once it is gone', async () => {
  await seed()
  await removal()(GOING)
  assert.ok(await db.libraryItems.findOne({ _id: 'team-draft' }))
  await seed()
  await db.organizations.deleteOne({ _id: 'O' })
  await removal()(GOING)
  assert.equal(await db.libraryItems.findOne({ _id: 'team-draft' }), null)
  assert.equal(await db.libraryVersions.findOne({ itemId: 'team-draft' }), null)
})

test('a draft\'s files, its versions\' and a private icon\'s are let go before the rows are', async () => {
  await seed()
  await db.learnCoursePacks.insertMany([{ _id: 'withdrawn:1', itemId: 'withdrawn' }, { _id: 'published:1', itemId: 'published' }])
  await removal()(GOING)
  assert.deepEqual(released.map((doc) => doc._id).sort(), ['courseResources-going', 'draft', 'iconPacks-going', 'thrown-away:1', 'withdrawn', 'withdrawn:1', 'withdrawn:1'])
  assert.deepEqual(await ids('learnCoursePacks'), ['published:1'])
})

test('one part that fails is logged, and the others go on', async () => {
  await seed()
  const broken = (name) => (name === 'libraryItems' || name === 'shapes' ? { find: () => ({ toArray: async () => { throw new Error('down') } }), deleteMany: async () => { throw new Error('down') } } : db[name])
  await removal(broken)(GOING)
  assert.deepEqual(warned.map(([line]) => line), ['libraryItems', 'libraryVersions', 'shapes'].map((name) => `[account-data] ${name} not removed`))
  assert.deepEqual(await ids('execRuns'), ['execRuns-other'])
  assert.equal(await db.libraryItems.countDocuments({}), 7)
})

test('no account named: nothing is removed', async () => {
  await seed()
  const before = meteor.snapshot()
  for (const nothing of [undefined, null, '', {}, { $ne: null }]) assert.deepEqual(await removal()(nothing), {})
  assert.equal(meteor.snapshot(), before)
})

// ---------- enterprise code: where it is ----------
const enterprise = existsSync(new URL('../enterprise/server', import.meta.url))
test('the clusters a person connected go with their account: the connection, its install code and its last snapshot', { skip: !enterprise }, async () => {
  meteor.resetDb()
  const { createConnections, forgetConnectionsOf } = await import('../enterprise/server/infra/kubernetes/connections.mjs')
  const store = { connections: db.infraK8sConnections, codes: db.infraK8sInstallCodes, snapshots: db.infraK8sSnapshots }
  const connections = createConnections({ store })
  const made = {}
  for (const ownerId of PEOPLE) {
    const { connection } = await connections.create({ ownerId, name: 'prod' })
    made[ownerId] = { id: connection.id, token: (await connections.issueToken({ ownerId, connectionId: connection.id })).token }
    await store.snapshots.insertOne({ _id: connection.id, json: '{}', receivedAt: new Date() })
  }
  assert.equal(await forgetConnectionsOf(store, { $ne: null }), 0)
  assert.equal(await forgetConnectionsOf(store, GOING), 1)
  for (const name of Object.values(store)) assert.equal(await name.countDocuments({}), 1)
  assert.equal(await connections.authenticate(made[GOING].token), null)
  assert.equal((await connections.authenticate(made.other.token))._id, made.other.id)
})

test('runs of recipes that went with an account go too; a recipe still in someone\'s project keeps its runs', { skip: !enterprise }, async () => {
  meteor.resetDb()
  const { forgetRunsOf } = await import('../enterprise/server/recipes/store.mjs')
  const store = { runs: db.recipeRuns, instances: db.recipeInstances }
  await store.instances.insertOne({ _id: 'shared', ownerId: GOING })
  await store.runs.insertMany([['r1', GOING, 'gone'], ['r2', GOING, 'shared'], ['r3', 'other', 'gone']].map(([_id, ownerId, instanceId]) => ({ _id, ownerId, instanceId })))
  assert.equal(await forgetRunsOf(store, GOING), 1)
  assert.deepEqual(await ids('recipeRuns'), ['r2', 'r3'])
})
