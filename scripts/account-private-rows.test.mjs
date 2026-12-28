// What only a person could see goes with their account, on each way an account ends: their own delete, a member removed,
// a team deleted with its owner's account, a roster student. The app's own server methods run over the in-memory database
// (meteor-stubs.mjs); other people's rows, published library items and a team's shared ones stay, in every one of them.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/account-private-rows.test.mjs
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { uploadKey } from '../web/app/server/common/upload-keys.mjs'
import { createGuestRemoval } from '../web/app/server/account-data/guests.mjs'

// (after the stand-ins, so meteor-mutations.test.mjs can load it with a rule taken out)
const { PRIVATE_BY_RULE, PRIVATE_ROWS, createPrivateRemoval } = await import('../web/app/server/account-data/private-rows.mjs')
const wallet = await import('../web/app/server/methods/wallet.js')
meteor.mock('server/methods/wallet', { ...wallet, refundBalance: async () => {} })
await import('../web/app/server/methods/users.js')
await import('../web/app/server/methods/organizations.js')
await import('../web/app/server/methods/team-member-slates.js')
await import('../web/app/server/methods/guest-handover.js')
const { removeAccountRows } = await import('../web/app/server/methods/account-rows.js')
const { createStudentRemoval } = await import('../web/app/server/roster/student-removal.mjs')
const { accountPartsLeft, finishLeftovers } = await import('../web/app/server/account-data/meteor.js')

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
  archivedSlates: (u) => ({ userId: u, nodes: [{ options: { image: PICTURE } }], slateOwnerDetails: { emails: [{ address: `${u}@example.com` }] } }),
  userPersonalities: (u) => ({ userId: u, status: 'done' }),
  messages: (u) => ({ userId: u, type: 'system', text: 'Ann shared a slate' }),
  approvalRequests: (u) => ({ userId: u, type: 'slate', slateId: 'theirs' }),
  pendingChatCards: (u) => ({ userId: u, state: 'pending' }),
  execRuns: (u) => ({ userId: u, subject: 'token', code: 'slates.list()' }),
  libraryCounters: (u) => ({ userId: u, kind: 'use' }),
  apiLinks: (u) => ({ userId: u, prompt: 'a plan' }),
  voiceSessions: (u) => ({ userId: u, state: 'ended' }),
  videoHelpGuideLikes: (u) => ({ userId: u, videoId: 'v1' }),
  ltiFirstLaunches: (u) => ({ userId: u, at: new Date(0) }),
  rosterKeptCourses: (u) => ({ userId: u, to: 'another', key: 'lib:tides', rows: {} }),
}
const BY_ID = ['projectViewPrefs', 'agentFirstActions']
// theirs, and still there for others: never removed (a list where there is more than one kind)
const SHARED = {
  shapes: { _id: 'team-shape', ownerId: GOING, visibility: 'team', teamId: 'T' },
  shapeGenerations: { _id: 'team-generation', userId: GOING, teamId: 'T' },
  iconPacks: { _id: 'public-pack', userId: GOING, visibility: 'public', icons: [] },
  courseResources: { _id: 'cited-page', userId: GOING, kind: 'text', cited: true, text: 'a source' },
  // made for a project, and kept as one (learn/builder.mjs applyOutline leaves driveId null)
  courseSuggestions: [
    { _id: 'project-outline', createdBy: GOING, driveId: 'their-project' },
    { _id: 'kept-outline', createdBy: GOING, driveId: null, status: 'applied', applied: { driveId: 'their-project' } },
  ],
}
const sharedOf = (name) => [SHARED[name] || []].flat()

const ITEMS_GOING = ['draft', 'withdrawn']
const ITEMS_STAYING = ['published', 'in-review', 'taken-down', 'team-draft', 'draft-of-other', 'course', 'made-from-going', 'made-from-other']
// drafts thrown away before: one made here, one brought in from a package, and one that had been published once
const THROWN_AWAY = [['thrown-away', 'created'], ['thrown-away-import', 'imported']]

async function seed({ user = {} } = {}) {
  meteor.resetDb()
  await db.users.insertMany([person(GOING, user), person('other'), person('author')])
  await db.organizations.insertMany([{ _id: 'T', name: 'Team' }, { _id: 'O', name: 'Another team' }])
  for (const [name, make] of Object.entries(OWN)) await db[name].insertMany(PEOPLE.map((u) => ({ _id: `${name}-${u}`, ...make(u) })))
  for (const name of BY_ID) await db[name].insertMany(PEOPLE.map((u) => ({ _id: u, view: 'list' })))
  for (const name of Object.keys(SHARED)) await db[name].insertMany(sharedOf(name).map((row) => ({ ...row })))
  await db.projects.insertOne({ _id: 'their-project', rootId: 'their-project', parentId: null, ownerId: 'other', name: 'A course' })
  // marked cited by a publish that was then refused, an outline kept as a project that is gone, and a link: a published
  // course cites the page at its own address
  await db.courseResources.insertMany([{ _id: 'refused-page', userId: GOING, kind: 'text', cited: true, text: 'my notes' }, { _id: 'read-link', userId: GOING, kind: 'url', cited: true, text: 'what the page said' }])
  await db.courseSuggestions.insertOne({ _id: 'outline-gone', createdBy: GOING, driveId: null, status: 'applied', applied: { driveId: 'gone' } })
  await db.libraryItems.insertMany([
    item('draft', GOING),
    item('withdrawn', GOING, { versionCount: 1 }),
    item('published', GOING, { status: 'published', publishedVersion: 1, versionCount: 1 }),
    item('in-review', GOING, { status: 'submitted', reviewStatus: 'submitted', pendingVersion: 1, versionCount: 1 }),
    item('taken-down', GOING, { status: 'unpublished', publishedVersion: 1, versionCount: 1 }),
    item('team-draft', GOING, { team: { orgId: 'O', version: 1 }, versionCount: 1 }),
    item('draft-of-other', 'other'),
    item('course', GOING, { kind: 'course', status: 'published', publishedVersion: 1, versionCount: 1, course: { basedOn: [{ title: 'A source', url: 'https://app.slatebox.test/courses/sources/cited-page' }, { title: 'A page', url: 'https://ada.example/post' }] } }),
  ])
  await db.libraryVersions.insertMany(['withdrawn', 'published', 'in-review', 'taken-down', 'team-draft', 'thrown-away', 'thrown-away-import', 'once-public'].map((id) => version(id)))
  await db.libraryEvents.insertMany([...ITEMS_GOING, ...ITEMS_STAYING.filter((id) => id !== 'draft-of-other'), 'once-public'].flatMap((id) => events(id, GOING)).concat(events('draft-of-other', 'other')))
  await db.libraryEvents.insertMany(THROWN_AWAY.map(([itemId, type]) => ({ _id: `${itemId}-e`, itemId, type, actor: { kind: 'author', userId: GOING, name: 'Ann' } })))
  await db.libraryEvents.insertOne({ _id: 'once-public-p', itemId: 'once-public', type: 'approved', actor: { kind: 'reviewer', userId: 'other' } })
  await db.learnCoursePacks.insertMany(['thrown-away-import', 'once-public'].map((itemId) => ({ _id: `${itemId}:1`, itemId, n: 1 })))
  // what each asked the agent: on a slate of theirs, on someone else's slate that stays, and on one in someone's trash
  await db.slates.insertMany([
    { _id: 's-going', shareId: 'goingShare', userId: GOING, orgId: user.orgId ?? null, nodes: [], options: { name: 'Mine' } },
    { _id: 's-other', shareId: 'otherShare', userId: 'other', nodes: [], options: { name: 'Theirs' } },
  ])
  await db.slateTrash.insertOne({ _id: 's-trash', shareId: 'trashShare', userId: 'other', slate: {} })
  await db.slates.insertMany(PEOPLE.map((u) => ({ _id: `handed-${u}`, shareId: `handedShare-${u}`, userId: 'author', formerOwnerId: u, nodes: [], options: { name: 'Handed over' } })))
  await db.slateTrash.insertMany(PEOPLE.map((u) => ({ _id: `handed-trash-${u}`, userId: 'author', slate: { userId: 'author', formerOwnerId: u } })))
  const held = { classId: 'class', projectId: 'drive', connectionId: 'school' }
  await db.slates.insertMany(PEOPLE.map((u) => ({ _id: `held-${u}`, shareId: `heldShare-${u}`, userId: 'author', heldOwnerId: u, held, nodes: [], options: { name: 'Class work', isPrivate: true } })))
  await db.slateTrash.insertMany(PEOPLE.map((u) => ({ _id: `held-trash-${u}`, userId: 'author', heldOwnerId: u, held, slate: { userId: 'author', heldOwnerId: u, held } })))
  await db.slateAccess.insertMany(PEOPLE.flatMap((u) => [
    { _id: `held-link-${u}`, slateId: `held-${u}`, userId: null, owningUserId: u, type: 'unlisted', accessKey: `key-${u}` },
    // a student they named on it
    { _id: `held-name-${u}`, slateId: `held-${u}`, userId: 'student', owningUserId: u, type: 'private', slateAccessPermissionId: 'EDIT' },
  ]))
  await db.slatePresentations.insertMany(PEOPLE.map((u) => ({ _id: `made-from-${u}`, slateShareId: 'gone', userId: 'author', sourceOwnerId: u })))
  await db.libraryItems.insertMany(PEOPLE.map((u) => item(`made-from-${u}`, 'author', { status: 'published', publishedVersion: 1, sourceOwnerId: u })))
  await db.projects.insertMany(PEOPLE.flatMap((u) => [
    { _id: `handed-${u}`, rootId: `handed-${u}`, parentId: null, ownerId: 'author', formerOwnerId: u, name: 'Handed over', teamGrantsBefore: PEOPLE.map((ownerId) => ({ ownerId, until: new Date(8e15), grant: { orgId: 'T', role: 'editor' } })) },
    { _id: `handed-${u}-folder`, rootId: `handed-${u}`, parentId: `handed-${u}`, ownerId: 'author', formerOwnerId: u, name: 'Folder' },
  ]))
  await db.aiContent.insertMany([
    { _id: 'a-own', userId: GOING, slateShareId: 'goingShare' }, { _id: 'a-none', userId: GOING },
    { _id: 'a-theirs', userId: GOING, slateShareId: 'otherShare' }, { _id: 'a-trash', userId: GOING, slateShareId: 'trashShare' },
    { _id: 'a-other', userId: 'other', slateShareId: 'gone' },
  ])
  await db.growthPeople.insertMany(PEOPLE.map((_id) => ({ _id, source: 'direct' })))
}

// What was handed over stays with whoever has it now, and no longer says it was theirs; somebody else's still says so.
async function formerOwnerForgotten(way) {
  const place = async (name, of) => Object.fromEntries((await db[name].find({ _id: /^handed-/ }).toArray()).map((row) => [row._id, of(row)]))
  assert.deepEqual(await place('slates', (row) => [row.userId, row.formerOwnerId]), { 'handed-going': ['author', undefined], 'handed-other': ['author', 'other'] }, `${way}: slates`)
  assert.deepEqual(await place('slateTrash', (row) => [row.userId, row.slate.formerOwnerId]), { 'handed-trash-going': ['author', undefined], 'handed-trash-other': ['author', 'other'] }, `${way}: trash`)
  assert.deepEqual(await place('projects', (row) => [row.ownerId, row.formerOwnerId, row.teamGrantsBefore?.map((one) => one.ownerId)]), {
    'handed-going': ['author', undefined, ['other']], 'handed-going-folder': ['author', undefined, undefined],
    'handed-other': ['author', 'other', ['other']], 'handed-other-folder': ['author', 'other', undefined],
  }, `${way}: projects and their folders`)
  // held for a class: still held, for nobody; the link they made there is gone
  const heldOf = async (name, of) => (await db[name].find({ _id: /^held-/ }).toArray()).map(of).sort((a, b) => String(a[0]).localeCompare(String(b[0])))
  assert.deepEqual(await heldOf('slates', (row) => [row._id, row.userId, row.heldOwnerId, row.held.classId]), [['held-going', 'author', null, 'class'], ['held-other', 'author', 'other', 'class']], `${way}: held slates`)
  assert.deepEqual(await heldOf('slateTrash', (row) => [row._id, row.heldOwnerId, row.slate.heldOwnerId, row.held.classId]), [['held-trash-going', null, null, 'class'], ['held-trash-other', 'other', 'other', 'class']], `${way}: held slates in the trash`)
  assert.deepEqual(await heldOf('slateAccess', (row) => [row._id, row.userId, row.owningUserId, row.slateAccessPermissionId]), [['held-link-other', null, 'other', undefined], ['held-name-going', 'student', null, 'EDIT'], ['held-name-other', 'student', 'other', 'EDIT']], `${way}: links on held slates go, the people named keep their place`)
  for (const name of ['slatePresentations', 'libraryItems']) assert.deepEqual((await db[name].find({ _id: /^made-from-/ }).toArray()).map((row) => [row._id, row.userId ?? row.authorId, row.sourceOwnerId]), [['made-from-going', 'author', undefined], ['made-from-other', 'author', 'other']], `${way}: ${name} made from their slate`)
}

async function onlyTheirsWent(way) {
  for (const name of Object.keys(OWN)) assert.deepEqual(await ids(name), [`${name}-other`, ...sharedOf(name).map((row) => row._id)].sort(), `${way}: ${name}`)
  for (const name of BY_ID) assert.deepEqual(await ids(name), ['other'], `${way}: ${name}`)
  assert.deepEqual(await ids('libraryItems'), [...ITEMS_STAYING].sort(), `${way}: library items`)
  assert.deepEqual(await ids('libraryVersions'), ['in-review:1', 'once-public:1', 'published:1', 'taken-down:1', 'team-draft:1'], `${way}: versions`)
  assert.deepEqual(await ids('libraryEvents'), [...ITEMS_STAYING, 'once-public'].map((id) => `${id}-e`).concat('once-public-p').sort(), `${way}: histories`)
  assert.deepEqual(await ids('learnCoursePacks'), ['once-public:1'], `${way}: the hidden part of courses`)
  assert.deepEqual(await ids('aiContent'), ['a-other', 'a-theirs', 'a-trash'], `${way}: what they asked the agent`)
  assert.deepEqual(await ids('growthPeople'), ['other'], `${way}: where they came from`)
  assert.equal(await db.users.findOne({ _id: GOING }), null, `${way}: the account`)
  await formerOwnerForgotten(way)
  // the picture only a draft and a private icon showed waits to be removed
  assert.ok(await db.uploadRemovals.findOne({ _id: `file:${PICTURE_KEY}` }), `${way}: its picture is let go`)
}
const as = (userId) => ({ userId, connection: { id: 'c', clientAddress: '127.0.0.1', httpHeaders: {} } })

// The one account with anything of its own that a removal deletes: a school-made student's. Who may remove them is asked for
// real (roster/staff-reach.mjs): their own teacher may, in the team as a member who may remove people.
const TEACHERS = [
  ['teacher', { connectionId: 'school', role: 'teacher' }],
  ['teacher-elsewhere', { connectionId: 'other-school', role: 'teacher' }],
  ['teacher-who-left', { connectionId: 'school', role: 'teacher', archivedAt: new Date(0) }],
]
async function aStudentOfTheTeam() {
  await db.users.updateOne({ _id: GOING }, { $set: { orgId: 'T', isOrgOwner: false, teams: [{ orgId: 'T', owner: false }], classroom: { student: true } } })
  await db.users.insertMany([
    person('owner', { orgId: 'T', isOrgOwner: true, teams: [{ orgId: 'T', owner: true }] }),
    ...TEACHERS.map(([id]) => person(id, { orgId: 'T', isOrgOwner: false, teams: [{ orgId: 'T', owner: false }] })),
  ])
  await db.permissions.insertMany([
    { _id: 'p', userId: 'owner', orgId: 'T', claimId: 'admin' },
    ...TEACHERS.map(([id]) => ({ _id: `p-${id}`, userId: id, orgId: 'T', claimId: 'canRemoveUsers' })),
  ])
  await db.rosterIdentities.insertMany([
    { _id: 'r-student', userId: GOING, connectionId: 'school', role: 'student' },
    ...TEACHERS.map(([id, row]) => ({ _id: `r-${id}`, userId: id, ...row })),
  ])
}

// the removal the roster runs (roster/meteor.js gives it the app's own steps); the steps with no part here are left out
const none = async () => {}
const rosterRemoval = (more = {}) => createStudentRemoval({
  findUser: (_id) => db.users.findOne({ _id }), removeIntegrationsOfAccount: none, releaseUploadsOfSlates: none, removeSuggestionsOfSlates: none,
  markTouchedBy: none, deleteSlatesForGood: (owner) => db.slates.deleteMany(owner), removeSnapshots: none, personGone: none, purgeTrashOf: none,
  removeMessages: (owner) => db.messages.deleteMany(owner), removePersonalData: none, removeAccountRows, forgetGrowthOf: none, removeAttempts: none, eraseCertificatesOf: none,
  removeUploadsOfAccount: none, removeUser: (_id) => db.users.deleteOne({ _id }), ...more,
})

const WAYS = {
  'their own delete': async () => {
    await seed()
    assert.equal(await meteor.call('users.delete', as(GOING)), true)
  },
  'a member removed': async () => {
    await seed({ user: { orgId: 'T' } })
    await aStudentOfTheTeam()
    await meteor.call('organizations.removeMember', as('teacher'), GOING, { teamId: 'T' })
  },
  // deleting a team keeps its owner's account (1224): the account goes by its own delete afterwards, which then works
  'a team deleted, then its owner\'s own delete': async () => {
    await seed({ user: { orgId: 'T', isOrgOwner: true, teams: [{ orgId: 'T', owner: true }] } })
    const answer = await meteor.call('organizations.deleteTeam', as(GOING), 'T')
    assert.equal(answer.success, true, answer.reason)
    assert.equal(answer.teamOnly, true)
    const kept = await db.users.findOne({ _id: GOING })
    assert.ok(kept, 'the account stays with the team gone')
    assert.deepEqual([kept.orgId, kept.isOrgOwner, (kept.teams || []).filter((m) => !m.leftAt && !m.ended).length], [undefined, undefined, 0])
    assert.equal(await meteor.call('users.delete', as(GOING)), true)
  },
  'a roster student': async () => {
    await seed({ user: { classroom: { student: true } } })
    const remove = rosterRemoval()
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
  assert.deepEqual([...PRIVATE_ROWS.map(([name]) => name), ...PRIVATE_BY_RULE].sort(), tried.sort())
})

// ---------- the guest a person was before they signed in ----------
// Made as a guest, then signed in (the real hand-over, users.handOverGuest): the guest's slates come over, and what else
// the guest had stays under the guest's id until the account ends.
async function asAGuestFirst({ guest = {}, token = 'tok' } = {}) {
  await seed()
  await db.users.updateOne({ _id: GOING }, { $set: { isAnonymous: false } })
  await db.users.insertMany([
    { _id: 'guest', isAnonymous: true, createdAt: new Date(0), services: { resume: { loginTokens: [{ hashedToken: `hashed:${token}` }] } }, ...guest },
    { _id: 'guest-of-other', isAnonymous: true, createdAt: new Date(0), handedOverTo: 'other' },
    { _id: 'guest-now', isAnonymous: true, createdAt: new Date(0) },
  ])
  for (const _id of ['guest', 'guest-of-other', 'guest-now']) {
    for (const [name, make] of Object.entries(OWN)) await db[name].insertOne({ _id: `${name}-${_id}`, ...make(_id) })
    await db.libraryItems.insertOne(item(`printable-${_id}`, _id, { provenance: { madeFor: { kind: 'tile', tileId: 't' } } }))
    await db.libraryEvents.insertMany(events(`printable-${_id}`, _id))
    await db.personalTiles.insertOne({ _id: `tile-${_id}`, userId: _id })
  }
  await db.slates.insertOne({ _id: 's-guest', shareId: 'guestShare', userId: 'guest', nodes: [], options: { name: 'Printable' } })
  await meteor.call('users.handOverGuest', { ...as(GOING), unblock() {}, async setUserId() {} }, token)
  assert.equal((await db.slates.findOne({ _id: 's-guest' })).userId, GOING, 'the slate came over')
  assert.equal((await db.libraryItems.findOne({ _id: 'printable-guest' })).authorId, 'guest', 'the draft did not')
}
const guestRows = async (guestId) => {
  const left = []
  for (const name of [...Object.keys(OWN), 'libraryItems', 'libraryEvents', 'personalTiles'])
    if (await db[name].findOne({ $or: ['userId', 'ownerId', 'createdBy', 'authorId', 'actor.userId'].map((key) => ({ [key]: guestId })) })) left.push(name)
  return left
}

test('the hand-over asked for again: only the account the guest went to hears that it was done, and nothing moves', async () => {
  await asAGuestFirst()
  await db.users.updateOne({ _id: 'other' }, { $set: { isAnonymous: false } })
  const again = (userId, guestId) => meteor.call('users.handOverGuest', { ...as(userId), unblock() {}, async setUserId() {} }, 'tok', guestId)
  assert.deepEqual(await again(GOING, 'guest'), { moved: 0, reason: 'done', from: 'guest' })
  for (const [who, guestId] of [['other', 'guest'], [GOING, 'guest-of-other'], [GOING, 'guest-now'], [GOING, 'other'], [GOING, null], [GOING, undefined]])
    assert.deepEqual(await again(who, guestId), { moved: 0, reason: 'no-guest' }, `${who} ${guestId}`)
  await assert.rejects(again(GOING, { $ne: null }))
  assert.equal((await db.slates.findOne({ _id: 's-guest' })).userId, GOING)
})

test('what a person made as a guest, before they signed in, goes with their account; other guests\' stays', async () => {
  await asAGuestFirst()
  assert.equal(await meteor.call('users.delete', as(GOING)), true)
  assert.deepEqual(await guestRows('guest'), [])
  assert.equal(await db.slates.findOne({ _id: 's-guest' }), null)
  assert.deepEqual(await ids('users'), ['author', 'guest-now', 'guest-of-other', 'other'])
  for (const other of ['guest-of-other', 'guest-now']) assert.equal((await guestRows(other)).length, Object.keys(OWN).length + 3, other)
})

test('a guest\'s row that holds a purchase stays for it, and what they made goes', async () => {
  for (const guest of [{ pro: { subscriptionId: 'sub_1' } }, { checkoutClaim: { kind: 'existing', targetId: 'other' } }]) {
    await asAGuestFirst({ guest })
    await meteor.call('users.delete', as(GOING))
    assert.ok(await db.users.findOne({ _id: 'guest' }))
    assert.deepEqual(await guestRows('guest'), [])
  }
})

test('a step that fails for a guest is logged, the others go on, and the guest\'s row stays to say whose the rest was', async () => {
  const done = []
  const said = []
  const remove = createGuestRemoval({
    guestsOf: async (userId) => (userId === GOING ? [{ _id: 'g1' }, { _id: 'g2' }] : []),
    steps: { one: async ({ _id }) => { if (_id === 'g1') throw new Error('down') }, two: async ({ _id }) => { done.push(_id) } },
    removeUser: async (_id) => { done.push(`gone ${_id}`) }, log: { warn: (line) => said.push(line) },
  })
  assert.equal(await remove(GOING), 1)
  assert.deepEqual(done, ['g1', 'g2', 'gone g2'])
  assert.deepEqual(said, ['[account-data] guest one not removed'])
  for (const nothing of [undefined, null, '', { $ne: null }]) assert.equal(await remove(nothing), 0)
})

// ---------- a write that fails part way: written down, and finished by the next run ----------
// The next write (or find) on a collection fails, once (a database that stops answering for a moment); of: only one whose
// selector names that id or field.
const failOnce = (name, { op = 'deleteMany', of = null } = {}) => {
  const rows = db[name]
  const real = rows[op]
  rows[op] = function write(selector, ...rest) {
    if (of && !JSON.stringify(selector).includes(`"${of}"`)) return real.call(this, selector, ...rest)
    rows[op] = real
    // a cursor's find fails as it is made; a write's promise is refused
    if (op === 'find') throw new Error('down')
    return Promise.reject(new Error('down'))
  }
}
const quietly = async (fn) => {
  const warn = console.warn
  console.warn = () => {}
  try {
    return await fn()
  } finally {
    console.warn = warn
  }
}

test('their own delete: a part whose write fails is written down by the account\'s id and its name only, and the daily job finishes it', async () => {
  await seed()
  failOnce('shapes')
  assert.equal(await quietly(() => meteor.call('users.delete', as(GOING))), true)
  assert.equal(await db.users.findOne({ _id: GOING }), null, 'the account goes')
  assert.ok(await db.shapes.findOne({ _id: 'shapes-going' }), 'the part whose write failed is still there')
  const [marker, ...more] = await db.accountLeftovers.find({}).toArray()
  assert.equal(more.length, 0)
  assert.deepEqual(Object.keys(marker).sort(), ['_id', 'parts', 'since'], 'no name, address or anything they made')
  assert.deepEqual({ _id: marker._id, parts: marker.parts }, { _id: GOING, parts: ['shapes'] })
  assert.equal(await finishLeftovers(), 1)
  await onlyTheirsWent('finished by the daily job')
  assert.deepEqual(await ids('accountLeftovers'), [], 'the marker goes when it is done')
})

test('a part still failing at the next run stays written down; one done is taken off', async () => {
  await seed()
  failOnce('shapes')
  failOnce('execRuns')
  await quietly(() => meteor.call('users.delete', as(GOING)))
  assert.deepEqual((await db.accountLeftovers.findOne({ _id: GOING })).parts.sort(), ['execRuns', 'shapes'])
  failOnce('execRuns')
  await quietly(() => finishLeftovers())
  assert.deepEqual((await db.accountLeftovers.findOne({ _id: GOING })).parts, ['execRuns'])
  await finishLeftovers()
  await onlyTheirsWent('finished on the second try')
  assert.deepEqual(await ids('accountLeftovers'), [])
})

test('a guest\'s step that fails is written down for the account, and the daily job finishes the guest', async () => {
  await asAGuestFirst()
  failOnce('personalTiles', { of: 'guest' })
  await quietly(() => meteor.call('users.delete', as(GOING)))
  assert.ok(await db.users.findOne({ _id: 'guest' }), 'the guest\'s row stays while part of it is left')
  assert.deepEqual((await db.accountLeftovers.findOne({ _id: GOING })).parts, ['guests'])
  await finishLeftovers()
  assert.deepEqual(await guestRows('guest'), [])
  assert.equal(await db.users.findOne({ _id: 'guest' }), null)
  assert.deepEqual(await ids('accountLeftovers'), [])
})

test('who their guests were could not be read: written down, and the daily job finishes the guest', async () => {
  await asAGuestFirst()
  failOnce('users', { op: 'find', of: 'handedOverTo' })
  assert.equal(await quietly(() => meteor.call('users.delete', as(GOING))), true)
  assert.ok(await db.users.findOne({ _id: 'guest' }), 'not read, so not removed yet')
  assert.deepEqual((await db.accountLeftovers.findOne({ _id: GOING })).parts, ['guests'])
  await finishLeftovers()
  assert.deepEqual(await guestRows('guest'), [])
  assert.equal(await db.users.findOne({ _id: 'guest' }), null)
  assert.deepEqual(await ids('accountLeftovers'), [])
})

test('a guest\'s own private row that fails: the guest is not whole, so the account\'s marker names it, and both are finished', async () => {
  await asAGuestFirst()
  failOnce('shapes', { of: 'guest' })
  await quietly(() => meteor.call('users.delete', as(GOING)))
  assert.ok(await db.users.findOne({ _id: 'guest' }), 'the guest\'s row stays while part of it is left')
  assert.deepEqual((await db.accountLeftovers.findOne({ _id: GOING })).parts, ['guests'])
  await finishLeftovers()
  assert.deepEqual(await guestRows('guest'), [])
  assert.equal(await db.users.findOne({ _id: 'guest' }), null)
  assert.deepEqual(await ids('accountLeftovers'), [], 'the guest\'s marker and the account\'s both go')
})

test('a guest kept for a purchase whose private row failed is finished too', async () => {
  await asAGuestFirst({ guest: { pro: { subscriptionId: 'sub_1' } } })
  failOnce('shapes', { of: 'guest' })
  await quietly(() => meteor.call('users.delete', as(GOING)))
  await finishLeftovers()
  assert.ok(await db.users.findOne({ _id: 'guest' }), 'the row stays for the purchase')
  assert.deepEqual(await guestRows('guest'), [])
  assert.deepEqual(await ids('accountLeftovers'), [])
})

test('a roster student whose guest is not whole: the account is kept until it is', async () => {
  await asAGuestFirst()
  await db.users.updateOne({ _id: GOING }, { $set: { classroom: { student: true } } })
  const none = async () => {}
  const remove = createStudentRemoval({
    findUser: (_id) => db.users.findOne({ _id }), removeIntegrationsOfAccount: none, releaseUploadsOfSlates: none, removeSuggestionsOfSlates: none,
    markTouchedBy: none, deleteSlatesForGood: (owner) => db.slates.deleteMany(owner), removeSnapshots: none, personGone: none, purgeTrashOf: none,
    removeMessages: (owner) => db.messages.deleteMany(owner), removePersonalData: none, removeAccountRows, forgetGrowthOf: none, removeAttempts: none, eraseCertificatesOf: none,
    removeUploadsOfAccount: none, removeUser: (_id) => db.users.deleteOne({ _id }), partsLeft: accountPartsLeft,
  })
  failOnce('shapes', { of: 'guest' })
  await assert.rejects(quietly(() => remove(GOING)), /the next run finishes it/)
  assert.ok(await db.users.findOne({ _id: GOING }), 'the account stays')
  assert.equal(await remove(GOING), 'deleted')
  assert.deepEqual(await guestRows('guest'), [])
  assert.deepEqual(await ids('accountLeftovers'), [])
})

test('a roster student: the account is kept until every part is gone, so the next daily run finishes it', async () => {
  await seed({ user: { classroom: { student: true } } })
  const remove = rosterRemoval({ partsLeft: accountPartsLeft })
  failOnce('shapes')
  await assert.rejects(quietly(() => remove(GOING)), /the next run finishes it/)
  assert.ok(await db.users.findOne({ _id: GOING }), 'the account stays')
  assert.equal(await finishLeftovers(), 0, 'the daily job leaves an account that is still there to its own delete')
  assert.equal(await remove(GOING), 'deleted')
  await onlyTheirsWent('a roster student, the next run')
  assert.deepEqual(await ids('accountLeftovers'), [])
})

// ---------- the id of who had it before, on what was handed over ----------
const FORMER_OWNER_PLACES = [['slates', 'formerOwnerId'], ['slateTrash', 'slate.formerOwnerId'], ['projects', 'formerOwnerId'], ['projects', 'teamGrantsBefore.ownerId'],
  ['slates', 'heldOwnerId'], ['slateTrash', 'heldOwnerId'], ['slateTrash', 'slate.heldOwnerId'], ['slatePresentations', 'sourceOwnerId'], ['libraryItems', 'sourceOwnerId'], ['slateAccess', 'owningUserId']]
test('the former owner\'s id: wherever its write fails, it is written down, and the daily job finishes it', async () => {
  for (const [name, field] of FORMER_OWNER_PLACES) {
    await seed()
    failOnce(name, { op: 'updateMany', of: field })
    assert.equal(await quietly(() => meteor.call('users.delete', as(GOING))), true)
    assert.deepEqual((await db.accountLeftovers.find({}).toArray()).map((row) => [row._id, row.parts]), [[GOING, ['formerOwner']]], `${name}.${field}`)
    assert.equal(await finishLeftovers(), 1)
    await onlyTheirsWent(`${name}.${field}, finished by the daily job`)
    assert.deepEqual(await ids('accountLeftovers'), [])
  }
})

test('the former owner\'s id of a roster student: a write that fails keeps the account, and the next run finishes it', async () => {
  for (const [name, field] of FORMER_OWNER_PLACES) {
    await seed({ user: { classroom: { student: true } } })
    failOnce(name, { op: 'updateMany', of: field })
    await assert.rejects(quietly(() => rosterRemoval({ partsLeft: accountPartsLeft })(GOING)), /the next run finishes it/, `${name}.${field}`)
    assert.ok(await db.users.findOne({ _id: GOING }), 'the account stays')
    assert.equal(await rosterRemoval({ partsLeft: accountPartsLeft })(GOING), 'deleted')
    await onlyTheirsWent(`${name}.${field}, the next run`)
  }
})

test('the former owner\'s id: a slate that goes into the trash or comes out of it while the account goes keeps none', async () => {
  // just before a write on `from`, the slate goes over to `to`, as trash/core.mjs moves it
  const moves = {
    'into the trash': ['slates', async () => {
      const full = await db.slates.findOne({ _id: 'handed-going' })
      if (full) { await db.slateTrash.insertOne({ _id: full._id, userId: full.userId, slate: full }); await db.slates.deleteOne({ _id: full._id }) }
    }],
    'out of the trash': ['slateTrash', async () => {
      const row = await db.slateTrash.findOne({ _id: 'handed-trash-going' })
      if (row) { await db.slates.insertOne({ _id: row._id, ...row.slate }); await db.slateTrash.deleteOne({ _id: row._id }) }
    }],
  }
  for (const [way, [name, move]] of Object.entries(moves)) for (const nth of [1, 2]) {
    await seed()
    const real = db[name].updateMany
    let writes = 0
    db[name].updateMany = async function write(...args) {
      if (JSON.stringify(args[0]).includes('formerOwnerId') && (writes += 1) === nth) await move()
      return real.apply(this, args)
    }
    try { await meteor.call('users.delete', as(GOING)) } finally { db[name].updateMany = real }
    assert.equal(await db.slates.findOne({ formerOwnerId: GOING }), null, `${way}, before write ${nth}: slates`)
    assert.equal(await db.slateTrash.findOne({ 'slate.formerOwnerId': GOING }), null, `${way}, before write ${nth}: trash`)
  }
})

test('the former owner\'s id stays while the account does: someone removed from a team keeps theirs', async () => {
  await seed({ user: { orgId: 'T', isOrgOwner: false, teams: [{ orgId: 'T', owner: false }] } })
  await db.users.insertOne(person('owner', { orgId: 'T', isOrgOwner: true, teams: [{ orgId: 'T', owner: true }] }))
  await db.permissions.insertOne({ _id: 'p', userId: 'owner', orgId: 'T', claimId: 'admin' })
  await meteor.call('organizations.removeMember', as('owner'), GOING, { teamId: 'T' })
  assert.ok(await db.users.findOne({ _id: GOING }))
  for (const _id of ['s-going', 'handed-going']) assert.equal((await db.slates.findOne({ _id })).formerOwnerId, GOING, _id)
  assert.equal((await db.projects.findOne({ _id: 'handed-going' })).formerOwnerId, GOING)
})

// ---------- a member removed: the chat lines they wrote on others' slates stay, as a guest too ----------
async function aMemberWhoWasAGuest() {
  await asAGuestFirst()
  await aStudentOfTheTeam()
  await db.messages.insertMany([
    { _id: 'line-as-guest', userId: 'guest', type: 'chat', slateShareId: 'otherShare', text: 'written as a guest' },
    { _id: 'line-signed-in', userId: GOING, type: 'chat', slateShareId: 'otherShare', text: 'written signed in' },
  ])
}

test('a member removed: the chat lines they wrote on a teammate\'s slate as a guest stay, as the ones written signed in do; the guest\'s notifications go', async () => {
  await aMemberWhoWasAGuest()
  await meteor.call('organizations.removeMember', as('teacher'), GOING, { teamId: 'T' })
  assert.equal(await db.users.findOne({ _id: GOING }), null, 'the account goes')
  assert.deepEqual(await ids('messages'), ['line-as-guest', 'line-signed-in', 'messages-guest-now', 'messages-guest-of-other', 'messages-other'])
  assert.equal(await db.users.findOne({ _id: 'guest' }), null, 'the guest goes')
})

test('a student is removed by their own teacher only: the team\'s owner, a teacher of another school and one who left are refused, and nothing changes', async () => {
  await aMemberWhoWasAGuest()
  const refusal = { error: 'remove-denied', reason: 'Only teachers and staff on this student\'s school roster can remove them. Nothing was changed.' }
  const all = async () => JSON.stringify(await Promise.all(['users', 'slates', 'permissions', 'messages', 'rosterIdentities', 'accountLeftovers', ...Object.keys(OWN), 'libraryItems', 'libraryVersions', 'libraryEvents', 'aiContent', 'uploadRemovals'].map((name) => db[name].find({}).toArray())))
  const before = await all()
  for (const caller of ['owner', 'teacher-elsewhere', 'teacher-who-left']) {
    await assert.rejects(meteor.call('organizations.removalPreview', as(caller), GOING, 'T'), refusal, `${caller}: the window`)
    await assert.rejects(meteor.call('organizations.removeMember', as(caller), GOING, { teamId: 'T' }), refusal, `${caller}: the removal`)
    assert.equal(await all(), before, `${caller}: nothing changed`)
  }
  assert.equal((await meteor.call('organizations.removalPreview', as('teacher'), GOING, 'T')).why, 'student', 'their own teacher is asked to confirm')
})

test('their own delete: the chat lines they wrote go, signed in and as a guest', async () => {
  await aMemberWhoWasAGuest()
  await db.users.updateOne({ _id: GOING }, { $set: { orgId: null, teams: [] }, $unset: { classroom: '' } })
  assert.equal(await meteor.call('users.delete', as(GOING)), true)
  assert.deepEqual(await ids('messages'), ['messages-guest-now', 'messages-guest-of-other', 'messages-other'])
})

test('a member removed whose guest\'s step failed: the daily job finishes it the same way, the guest\'s chat lines kept', async () => {
  await aMemberWhoWasAGuest()
  failOnce('personalTiles', { of: 'guest' })
  await quietly(() => meteor.call('organizations.removeMember', as('teacher'), GOING, { teamId: 'T' }))
  assert.deepEqual((await db.accountLeftovers.findOne({ _id: GOING })).parts, ['guestsChatStays'])
  await finishLeftovers()
  assert.equal(await db.users.findOne({ _id: 'guest' }), null)
  assert.ok(await db.messages.findOne({ _id: 'line-as-guest' }), 'still kept')
  assert.equal(await db.messages.findOne({ _id: 'messages-guest' }), null)
  assert.deepEqual(await ids('accountLeftovers'), [])
})

test('the roster gives its student delete what is left, and its daily job finishes the rest', () => {
  const roster = readFileSync(new URL('../web/app/server/roster/meteor.js', import.meta.url), 'utf8')
  assert.match(roster, /partsLeft: accountPartsLeft,/)
  assert.match(roster, /async function daily\(\) \{[\s\S]*?await finishLeftovers\(\)[\s\S]*?\n\}/)
})

// ---------- every other step that carries on after a failed write: the same marker, the same daily job ----------
// Listeners of the removal hooks that fail when told to (flaky.<hook> times), as an enterprise listener whose database
// stopped answering would; seen: every call.
const { addRemovalHooks } = await import('../web/app/server/removal-hooks.mjs')
const flaky = { accountRemoved: 0, slatesRemoved: 0, teamRemoved: 0, only: null, seen: [] }
for (const hook of ['accountRemoved', 'slatesRemoved', 'teamRemoved']) {
  addRemovalHooks({
    [hook]: async (arg, how) => {
      flaky.seen.push([hook, arg, how])
      if (flaky[hook] > 0 && (!flaky.only || flaky.only === arg)) {
        flaky[hook] -= 1
        throw new Error('down')
      }
    },
  })
}
beforeEach(() => { Object.assign(flaky, { accountRemoved: 0, slatesRemoved: 0, teamRemoved: 0, only: null, seen: [] }) })
const told = (hook) => flaky.seen.filter(([name]) => name === hook)

test('a connected cluster whose removal fails is not kept: the daily job removes the connection, and its token stops working', { skip: !existsSync(new URL('../enterprise/server', import.meta.url)) }, async () => {
  await seed()
  const { createConnections, forgetConnectionsOf } = await import('../enterprise/server/infra/kubernetes/connections.mjs')
  const store = { connections: db.infraK8sConnections, codes: db.infraK8sInstallCodes, snapshots: db.infraK8sSnapshots }
  // as enterprise/server/infra/kubernetes/meteor.js listens
  addRemovalHooks({ accountRemoved: (userId) => forgetConnectionsOf(store, userId) })
  const { connection } = await createConnections({ store }).create({ ownerId: GOING, name: 'prod' })
  const { token } = await createConnections({ store }).issueToken({ ownerId: GOING, connectionId: connection.id })
  failOnce('infraK8sConnections', { of: GOING })
  assert.equal(await quietly(() => meteor.call('users.delete', as(GOING))), true)
  assert.equal(await createConnections({ store }).authenticate(token), null, 'its token stopped working first')
  assert.equal(await db.infraK8sConnections.countDocuments({ ownerId: GOING }), 1, 'the write failed: the connection is still there')
  assert.deepEqual((await db.accountLeftovers.findOne({ _id: GOING })).parts, ['hooks'])
  await finishLeftovers()
  assert.equal(await createConnections({ store }).authenticate(token), null, 'gone with the account')
  assert.equal(await db.infraK8sConnections.countDocuments({ ownerId: GOING }), 0)
  assert.deepEqual(await ids('accountLeftovers'), [])
})

test('a listener that fails when an account ends is told again by the daily job, as the account ended', async () => {
  await aMemberWhoWasAGuest()
  // their own (their guest's is told first, as the guest ends)
  Object.assign(flaky, { accountRemoved: 1, only: GOING })
  await quietly(() => meteor.call('organizations.removeMember', as('teacher'), GOING, { teamId: 'T' }))
  assert.deepEqual((await db.accountLeftovers.findOne({ _id: GOING })).parts, ['hooksChatStays'])
  flaky.seen = []
  await finishLeftovers()
  assert.deepEqual(told('accountRemoved').filter(([, id]) => id === GOING), [['accountRemoved', GOING, { chatStays: true }]], 'told again, a member removed')
  assert.ok(await db.messages.findOne({ _id: 'line-as-guest' }), 'their chat lines as a guest still stay')
  assert.deepEqual(await ids('accountLeftovers'), [])
})

test('an account whose uploads could not be queued: the daily job queues them, from the first upload day', async () => {
  await seed()
  failOnce('uploadRemovals', { op: 'replaceOne', of: `account:${GOING}` })
  assert.equal(await quietly(() => meteor.call('users.delete', as(GOING))), true)
  assert.equal(await db.uploadRemovals.findOne({ _id: `account:${GOING}` }), null)
  assert.deepEqual((await db.accountLeftovers.findOne({ _id: GOING })).parts, ['uploads'])
  await finishLeftovers()
  const queued = await db.uploadRemovals.findOne({ _id: `account:${GOING}` })
  assert.equal(queued.userId, GOING)
  assert.equal(queued.since, null, 'the account\'s first day is not kept: every day is looked at')
  assert.deepEqual(await ids('accountLeftovers'), [])
})

test('slates whose listeners failed are written down by their ids only, and told again', async () => {
  await seed()
  flaky.slatesRemoved = 1
  assert.equal(await quietly(() => meteor.call('users.delete', as(GOING))), true)
  const marker = await db.accountLeftovers.findOne({ _id: 'slates:s-going' })
  assert.deepEqual(Object.keys(marker).sort(), ['_id', 'parts', 'since', 'slateIds'])
  assert.deepEqual([marker.parts, marker.slateIds], [['slatesRemoved'], ['s-going']])
  flaky.seen = []
  await finishLeftovers()
  assert.deepEqual(told('slatesRemoved'), [['slatesRemoved', ['s-going'], undefined]])
  assert.deepEqual(await ids('accountLeftovers'), [])
})

test('a delete that stopped after the slates\' listeners failed: the slate lives on, and the daily job leaves what is kept about it', async () => {
  await seed()
  flaky.slatesRemoved = 1
  // the delete stops after the listeners were told: the slates are not deleted
  failOnce('agentSuggestions', { of: 's-going' })
  await assert.rejects(quietly(() => meteor.call('users.delete', as(GOING))))
  assert.ok(await db.slates.findOne({ _id: 's-going' }), 'the slate lives on')
  assert.ok(await db.users.findOne({ _id: GOING }), 'and the account')
  assert.deepEqual((await db.accountLeftovers.findOne({ _id: 'slates:s-going' })).slateIds, ['s-going'])
  flaky.seen = []
  await finishLeftovers()
  assert.deepEqual(told('slatesRemoved'), [], 'a living slate\'s listeners are not told it went')
  assert.deepEqual(await ids('accountLeftovers'), [], 'nothing of it is left to do')
})

test('a guest kept for a purchase whose uploads could not be queued is finished too', async () => {
  await asAGuestFirst({ guest: { pro: { subscriptionId: 'sub_1' } } })
  failOnce('uploadRemovals', { op: 'replaceOne', of: 'account:guest' })
  await quietly(() => meteor.call('users.delete', as(GOING)))
  assert.deepEqual((await db.accountLeftovers.findOne({ _id: GOING })).parts, ['guests'], 'the guest is not whole')
  await finishLeftovers()
  assert.ok(await db.uploadRemovals.findOne({ _id: 'account:guest' }), 'its uploads are queued')
  assert.ok(await db.users.findOne({ _id: 'guest' }), 'the row stays for the purchase')
  assert.deepEqual(await ids('accountLeftovers'), [])
})

test('a cluster\'s token stops working first: a delete after it that fails leaves no connection that lets a cluster in', { skip: !existsSync(new URL('../enterprise/server', import.meta.url)) }, async () => {
  meteor.resetDb()
  const { createConnections, forgetConnectionsOf } = await import('../enterprise/server/infra/kubernetes/connections.mjs')
  const store = { connections: db.infraK8sConnections, codes: db.infraK8sInstallCodes, snapshots: db.infraK8sSnapshots }
  const connections = createConnections({ store })
  const { connection } = await connections.create({ ownerId: GOING, name: 'prod' })
  const { token } = await connections.issueToken({ ownerId: GOING, connectionId: connection.id })
  for (const name of ['infraK8sInstallCodes', 'infraK8sSnapshots', 'infraK8sConnections']) {
    failOnce(name)
    await assert.rejects(forgetConnectionsOf(store, GOING))
    assert.equal(await connections.authenticate(token), null, `${name} failed: the token works no more`)
  }
})

test('a team marker for a team that still exists: what is kept of it stays its own', async () => {
  await seed()
  await db.organizations.updateOne({ _id: 'T' }, { $set: { name: 'still here' } }, { upsert: true })
  await db.accountLeftovers.insertOne({ _id: 'team:T', parts: ['teamRemoved'], since: new Date() })
  flaky.seen = []
  await finishLeftovers()
  assert.deepEqual(told('teamRemoved'), [])
  assert.deepEqual(await ids('accountLeftovers'), [])
})

test('markers that cannot finish never hold the others up: the one tried longest ago comes first', async () => {
  const { createLeftovers } = await import('../web/app/server/account-data/leftovers.mjs')
  const rows = db.accountLeftovers
  const lo = createLeftovers({ rows })
  for (const [i, id] of ['a', 'b', 'c', 'd'].entries()) await rows.insertOne({ _id: id, parts: ['shapes'], since: new Date(i) })
  const runs = []
  let clock = 1000
  const run = () => lo.finishGone({ accountExists: async () => false, limit: 2, now: () => new Date((clock += 1)), log: { warn() {} },
    finish: async (id) => { runs.push(id); if (id !== 'd') throw new Error('down') } })
  await run(); await run(); await run()
  assert.deepEqual(runs, ['a', 'b', 'c', 'd', 'a', 'b'])
})

test('a deleted team whose listeners failed is told again', async () => {
  await seed({ user: { orgId: 'T', isOrgOwner: true, teams: [{ orgId: 'T', owner: true }] } })
  flaky.teamRemoved = 1
  assert.equal((await quietly(() => meteor.call('organizations.deleteTeam', as(GOING), 'T'))).success, true)
  assert.deepEqual((await db.accountLeftovers.findOne({ _id: 'team:T' })).parts, ['teamRemoved'])
  flaky.teamRemoved = 1
  await quietly(() => finishLeftovers())
  assert.ok(await db.accountLeftovers.findOne({ _id: 'team:T' }), 'failed again: still written down')
  flaky.seen = []
  await finishLeftovers()
  assert.deepEqual(told('teamRemoved'), [['teamRemoved', 'T', undefined]])
  assert.deepEqual(await ids('accountLeftovers'), [])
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
  assert.deepEqual(released.map((doc) => doc._id).sort(), ['archivedSlates-going', 'courseResources-going', 'draft', 'iconPacks-going', 'read-link', 'refused-page', 'thrown-away-import:1', 'thrown-away-import:1', 'thrown-away:1', 'withdrawn', 'withdrawn:1', 'withdrawn:1'])
  assert.deepEqual(await ids('learnCoursePacks'), ['once-public:1', 'published:1'])
})

test('one part that fails is logged, and the others go on', async () => {
  await seed()
  const broken = (name) => (name === 'libraryItems' || name === 'shapes' ? { find: () => ({ toArray: async () => { throw new Error('down') } }), deleteMany: async () => { throw new Error('down') } } : db[name])
  await removal(broken)(GOING)
  assert.deepEqual(warned.map(([line]) => line), ['libraryItems', 'libraryVersions', 'courseResources', 'formerOwner', 'shapes'].map((name) => `[account-data] ${name} not removed`))
  assert.deepEqual(await ids('execRuns'), ['execRuns-other'])
  // (every item is still there; formerOwner asks them too, after what was handed over)
  assert.equal(await db.libraryItems.countDocuments({}), ITEMS_GOING.length + ITEMS_STAYING.length)
  assert.equal((await db.slates.findOne({ _id: 'handed-going' })).formerOwnerId, undefined)
  assert.equal((await db.slates.findOne({ _id: 'held-going' })).heldOwnerId, null)
  assert.ok(await db.courseResources.findOne({ _id: 'refused-page' }), 'whether a course cites it could not be asked: it stays')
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

test('the copies the recipe updates kept go with the account; other people\'s can still be put back', { skip: !enterprise }, async () => {
  meteor.resetDb()
  const { forgetBackupsOf } = await import('../enterprise/server/recipes/store.mjs')
  const { foldGithubRecipes, undoFold } = await import('../enterprise/server/recipes/migrations/fold-github-2026-12.mjs')
  const store = { instances: db.recipeInstances, grants: db.recipeGrants, notes: db.recipeNotes, cards: db.recipeCards, ledger: db.recipeLedger, backups: db.recipeMigrationBackups }
  for (const u of PEOPLE) {
    await store.instances.insertMany([
      { _id: `code-${u}`, recipeId: 'github-architecture', state: 'active', projectId: u, ownerId: u, triggers: [], config: { repos: ['acme/api'] } },
      { _id: `pr-${u}`, recipeId: 'github-pr-impact', state: 'active', projectId: u, ownerId: u, triggers: [], config: { repos: ['acme/api'] } },
    ])
    for (const name of ['grants', 'notes', 'cards', 'ledger']) await store[name].insertOne({ _id: `${name}-${u}`, instanceId: `pr-${u}` })
  }
  await foldGithubRecipes(store)
  assert.equal(await store.backups.countDocuments({}), 12)
  for (const nothing of [undefined, '', { $ne: null }]) assert.equal(await forgetBackupsOf(store.backups, nothing), 0)
  assert.equal(await forgetBackupsOf(store.backups, GOING), 6)
  assert.doesNotMatch(JSON.stringify(await store.backups.find({}).toArray()), /going/)
  assert.deepEqual(await undoFold(store), { restored: 6 })
  assert.ok(await store.instances.findOne({ _id: 'pr-other' }))
})
