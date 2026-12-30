// What a board says of a student goes wherever the slate goes: the name is part of the board as it is stored. A student
// moves a card anyway and sets a rule on a class board; then people outside the class reach that board, each by a door of
// their own. None of them may learn a student's name, whether a school made the account or the child has one of their own.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/board-names-outside.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, beforeEach, test } from 'node:test'
import { samplePipeline } from 'slateboxjs/workshops/rules'
import { applyWorkshopEdits, validateWorkshop } from 'slateboxjs/workshops/model'
import { meteor } from './meteor-stubs.mjs'
import { keepTokens } from './token-rows.mjs'

meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
meteor.mock('server/exec/meteor', { createMeteorExec: () => ({}), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null })
await import('../web/app/server/methods/creative-slates.js')
await import('../web/app/server/methods/slates.js')
await import('../web/app/server/methods/presentations.js')
const { relaySeats } = await import('../web/app/server/common/relay-seats-meteor.js')
after(() => relaySeats.stop())
const { registry } = await import('../web/app/server/actions/mount.js')
const { ddpMethodsFor } = await import('../web/app/server/actions/ddp.mjs')
const { projectsCore } = await import('../web/app/server/projects/meteor.js')
const { snapshotWorkshop } = await import('../web/app/server/library/snapshot.mjs')
const { moverName } = await import('../web/app/imports/api/common/mover-name.mjs')
const { createBoardNames, keptNames } = await import('../web/app/server/roster/board-names.mjs')
const { forgetNameShown, nameShownOnBoard } = await import('../web/app/server/roster/board-names-meteor.js')
const { leaveUpdate } = await import('../web/app/server/teams/memberships.mjs')
const { rulesSetBy } = await import('../web/app/imports/api/common/workshop-marks.mjs')
const { storedSlateLayout } = await import('../web/app/imports/api/common/slate-layout.mjs')
const { Meteor, db } = meteor
const SCOPES = ['slates:read', 'slates:write']
Meteor.methods(ddpMethodsFor(registry, registry.list().filter(({ id }) => id === 'slates.copy'), {
  makeError: (code, reason, details) => new Meteor.Error(code, reason, details),
  loadUser: (userId) => Meteor.users.findOneAsync(userId, { fields: { _id: 1, isAnonymous: 1 } }),
  scopes: SCOPES,
}))
const as = (userId) => ({ userId, connection: { id: `conn-${userId}`, clientAddress: '127.0.0.1' } })
const teacher = { kind: 'person', userId: 'teacher', tokenId: null, scopes: [] }
const SHARE = 'classBoard1'
const stored = async () => db.slates.findOne({ shareId: SHARE })

beforeEach(async () => {
  meteor.resetDb()
  for (const userId of ['teacher', 'eve', 'student', 'joined']) forgetNameShown(userId)
  await db.organizations.insertMany([{ _id: 'A', name: 'Class' }, { _id: 'B', name: 'Elsewhere' }, { _id: 'C', name: 'At home' }])
  const member = (_id, orgId, more = {}) => ({ _id, orgId, isAnonymous: false, teams: [{ orgId, via: 'invite' }], emails: [{ address: `${_id}@x.example`, verified: true }], profile: { firstName: _id }, ...more })
  await db.users.insertMany([member('teacher', 'A', { isOrgOwner: true }), member('eve', 'B'),
    { _id: 'student', username: 'class-jw3dthzwhsqx', orgId: 'A', isAnonymous: false, teams: [{ orgId: 'A', role: 'student' }], classroom: { student: true, ageBand: 'under13' }, profile: { firstName: 'Mia', lastName: 'Lopez' } },
    // somebody with an account of their own, and a team of their own, who joined the class
    { _id: 'joined', username: 'skater9', orgId: 'C', isAnonymous: false, isOrgOwner: true, teams: [{ orgId: 'C', owner: true }, { orgId: 'A', role: 'student', via: 'roster' }, { orgId: 'B', via: 'invite' }], emails: [{ address: 'joined@x.example', verified: true }], profile: { firstName: 'Mia', lastName: 'Lopez' } }])
  await db.permissions.insertOne({ _id: 'p1', userId: 'teacher', orgId: 'A', claimId: 'admin' })
  await db.projects.insertOne({ _id: 'drive', rootId: 'drive', parentId: null, ownerId: 'teacher', orgId: 'A', name: 'Class 4b' })
})
const board = () => ({ creative: { revision: 0, model: { version: 1, kind: 'workshop', workshop: validateWorkshop(samplePipeline()) } } })
const slate = (_id, shareId, more = {}) => ({ _id, shareId, orgId: 'A', sharingRevision: 1, revision: 1, lastSaved: 1, nodes: [], options: { id: _id, name: 'Board', isPrivate: true }, ...board(), ...more })
/** The person moves a card anyway and sets a rule there → the names the stored board keeps of them. */
async function played(userId, shareId) {
  await meteor.call('creativeSlates.play', as(userId), shareId, [{ cardId: 'northwind', laneId: 'proposal', override: true }])
  await meteor.call('creativeSlates.play', as(userId), shareId, [{ edits: [{ kind: 'add_rule', rule: { kind: 'capacity', where: { id: 'lead' }, max: 9 } }] }])
  const { workshop } = (await db.slates.findOne({ shareId })).creative.model
  return [workshop.cards.find((card) => card.id === 'northwind').override.by, workshop.behaviour.rules.at(-1).set.by]
}
/** A class board a student worked on, the teacher's to share now, as a class's slates are. */
async function classBoard(userId) {
  await db.slates.insertOne(slate('class', SHARE, { userId, projectId: 'drive' }))
  const names = await played(userId, SHARE)
  await db.slates.updateOne({ _id: 'class' }, { $set: { userId: 'teacher' } })
  return names
}
const open = (options) => db.slates.updateOne({ _id: 'class' }, { $set: Object.fromEntries(Object.entries(options).map(([key, value]) => [`options.${key}`, value])) })

const DOORS = {
  'a public link, with no account': async () => {
    await open({ isPublic: true, isPrivate: false })
    return meteor.call('slates.open', as(null), { shareId: SHARE })
  },
  'the project\'s link for viewing': async () => {
    await projectsCore.share(teacher, 'drive', { link: 'viewer' })
    const projectKey = (await db.projectAccess.findOne({ projectId: 'drive', kind: 'link' })).accessKey
    return meteor.call('slates.open', as('eve'), { shareId: SHARE, projectKey })
  },
  'a copy somebody else made of a public slate': async () => {
    await open({ isPublic: true, isPrivate: false })
    const { shareId } = await meteor.call('slates.copy', as('eve'), { shareId: SHARE })
    return db.slates.findOne({ shareId })
  },
  'a published talk': async () => {
    await db.slatePresentations.insertOne({ _id: 'd1', slateShareId: SHARE, userId: 'teacher', orgId: 'A', version: 1, updated: 10, timestamp: 10, presentationData: storedSlateLayout(await stored()), viewpoints: [{ nodeIds: ['a'], narrative: '' }], isPublished: true, isPublic: true })
    return meteor.call('presentations.forPlayer', as(null), { slateShareId: SHARE, asPublished: true })
  },
  'an export or an agent\'s read of a public slate': async () => {
    await open({ isPublic: true, isPrivate: false })
    const eve = { kind: 'agent', userId: 'eve', tokenId: 'token', scopes: SCOPES }
    await keepTokens(db, eve)
    return registry.run(eve, 'slates.get', { shareId: SHARE, include: 'full', drawn: true })
  },
  'a library version': async () => snapshotWorkshop((await stored()).creative.model.workshop),
}
for (const [who, account] of [['student', 'an account a school made'], ['joined', 'an account of their own']]) {
  for (const [door, answer] of Object.entries(DOORS)) {
    test(`outside the class, no name of a student with ${account}: ${door}`, async () => {
      const names = await classBoard(who)
      const said = JSON.stringify(await answer())
      assert.match(said, /Northwind/, 'the board did come through this door')
      assert.doesNotMatch(said, /Mia|Lopez|class-jw3/)
      assert.deepEqual(names, ['a student', 'a student'])
    })
  }
}

test('who it was stays with the class: the slate\'s own record of the move names the account', async () => {
  await classBoard('student')
  const rows = await db.slateEvents.find({ slateId: 'class' }).toArray()
  assert.ok(rows.some((row) => row.moves?.some((move) => move.card === 'northwind' && move.by === 'student')))
})

test('somebody who joined a class is a student there, and their username on every other slate', async () => {
  await db.slates.insertMany([
    slate('own', 'ownBoard1', { userId: 'joined', orgId: 'C' }),
    slate('ownHere', 'ownBoard2', { userId: 'joined' }), // private, while the class's team is their current one
    slate('club', 'clubBoard1', { userId: 'eve', orgId: 'B' }),
    slate('teachers', 'teachBoard1', { userId: 'teacher', projectId: 'drive' }),
  ])
  await db.slateAccess.insertOne({ _id: 'x', slateId: 'club', type: 'private', userId: 'joined', accessKey: 'clubKey1', slateAccessPermissionId: 'EDIT' })
  for (const shareId of ['ownBoard1', 'ownBoard2']) assert.deepEqual(await played('joined', shareId), ['skater9', 'skater9'], shareId)
  assert.deepEqual(await played('joined', 'clubBoard1'), ['skater9', 'skater9'], 'a club with no classes')
  assert.deepEqual(await played('teacher', 'teachBoard1'), ['teacher', 'teacher'])
  // nobody has to have chosen a username, and an address is none
  for (const username of [undefined, 'mia@x.example']) assert.equal(moverName({ _id: 'x', username, profile: { firstName: 'Mia' } }), 'someone')
})

// Being a student is not always on the account: what the class list and the project say counts too.
const listed = async (more = {}) => {
  await db.rosterIdentities.insertOne({ _id: 'seat', connectionId: 'school', externalId: 's1', role: 'student', userId: 'joined', ...more })
  await db.rosterClasses.insertOne({ _id: 'c4b', connectionId: 'school', externalId: '4b', orgId: 'A', projectId: 'drive', studentIds: ['s1'] })
}
const account = () => db.users.findOne({ _id: 'joined' })

test('a slate moved into the class\'s project from another team is the class\'s: the teacher\'s and a classmate\'s own', async () => {
  await db.projectAccess.insertMany([{ _id: 'g1', projectId: 'drive', kind: 'user', userId: 'joined', role: 'editor' }, { _id: 'g2', projectId: 'drive', kind: 'user', userId: 'eve', role: 'editor' }])
  await db.slates.insertMany([slate('theirs', 'evesBoard1', { userId: 'eve', orgId: 'B' }), slate('mine', 'mineBoard1', { userId: 'joined', orgId: 'C' })])
  assert.deepEqual(await played('joined', 'mineBoard1'), ['skater9', 'skater9'], 'before it goes into the class')
  for (const [userId, shareId] of [['eve', 'evesBoard1'], ['joined', 'mineBoard1']]) {
    await projectsCore.moveSlate({ ...teacher, userId }, shareId, 'drive')
    await db.slates.updateOne({ shareId }, { $set: board() })
    const { orgId, projectId } = await db.slates.findOne({ shareId })
    assert.notEqual(orgId, 'A', 'it keeps the team it had')
    assert.equal(projectId, 'drive')
    assert.deepEqual(await played('joined', shareId), ['a student', 'a student'], shareId)
  }
})

test('somebody who left the class, or was taken out of its team, is no more by name than before', async () => {
  await listed({ archivedAt: new Date() })
  await db.slates.insertOne(slate('own', 'ownBoard1', { userId: 'joined', orgId: 'C' }))
  const { selector, modifier } = leaveUpdate(await account(), 'A')
  await db.users.updateOne(selector, modifier)
  assert.equal((await account()).teams.some((team) => team.orgId === 'A'), false)
  assert.deepEqual(await played('joined', 'ownBoard1'), ['skater9', 'skater9'])
})

test('once the class list has dropped them for good too, they are anybody on slates of no class, and still nobody by name in the class', async () => {
  const { selector, modifier } = leaveUpdate(await account(), 'A')
  await db.users.updateOne(selector, modifier)
  await db.slates.insertMany([slate('own', 'ownBoard1', { userId: 'joined', orgId: 'C' }), slate('class', SHARE, { userId: 'teacher', projectId: 'drive' })])
  await db.rosterClasses.insertOne({ _id: 'c4b', connectionId: 'school', orgId: 'A', projectId: 'drive', studentIds: [] })
  await db.projectAccess.insertOne({ _id: 'g1', projectId: 'drive', kind: 'user', userId: 'joined', role: 'editor' })
  assert.deepEqual(await played('joined', 'ownBoard1'), ['Mia', 'Mia'])
  assert.deepEqual(await played('joined', SHARE), ['skater9', 'skater9'])
})

test('somebody the school\'s team had invited before the class list came is a student there too', async () => {
  await db.users.updateOne({ _id: 'joined' }, { $set: { orgId: 'A', isOrgOwner: false, teams: [{ orgId: 'A', via: 'invite' }, { orgId: 'B', via: 'invite' }] } })
  await db.slates.insertOne(slate('class', SHARE, { userId: 'teacher', projectId: 'drive' }))
  await db.projectAccess.insertOne({ _id: 'g1', projectId: 'drive', kind: 'user', userId: 'joined', role: 'editor' })
  await db.rosterClasses.insertOne({ _id: 'c4b', connectionId: 'school', orgId: 'A', projectId: 'drive', studentIds: ['s1'] })
  assert.deepEqual(await played('joined', SHARE), ['skater9', 'skater9'], 'a team with classes: nobody but its staff is named')
  await db.rosterIdentities.insertOne({ _id: 'seat', connectionId: 'school', externalId: 's1', role: 'student', userId: 'joined' })
  await db.slates.updateOne({ shareId: SHARE }, { $set: board() })
  assert.deepEqual(await played('joined', SHARE), ['a student', 'a student'])
  // the school's team, not the club's
  await db.slates.insertOne(slate('club', 'clubBoard1', { userId: 'eve', orgId: 'B' }))
  await db.slateAccess.insertOne({ _id: 'x', slateId: 'club', type: 'private', userId: 'joined', accessKey: 'key1', slateAccessPermissionId: 'EDIT' })
  assert.deepEqual(await played('joined', 'clubBoard1'), ['skater9', 'skater9'])
})

test('a teacher on the class list keeps their name on the class\'s slates and their own', async () => {
  await listed()
  await db.rosterIdentities.insertOne({ _id: 'staff', connectionId: 'school', externalId: 't1', role: 'teacher', userId: 'teacher' })
  await db.slates.insertMany([slate('class', SHARE, { userId: 'teacher', projectId: 'drive' }), slate('own', 'ownBoard1', { userId: 'teacher' })])
  for (const shareId of [SHARE, 'ownBoard1']) assert.deepEqual(await played('teacher', shareId), ['teacher', 'teacher'])
})

test('a class\'s board somebody copied: a student is their username there, anybody else as ever', async () => {
  await classBoard('joined')
  await open({ isPublic: true, isPrivate: false })
  for (const [userId, name] of [['joined', 'skater9'], ['eve', 'eve']]) {
    const { shareId } = await meteor.call('slates.copy', as(userId), { shareId: SHARE })
    await db.slates.updateOne({ shareId }, { $set: board() })
    assert.deepEqual(await played(userId, shareId), [name, name])
  }
})

test('the page is told what the board calls its person, and draws a move with that name', async () => {
  await db.slates.insertMany([slate('class', SHARE, { userId: 'joined', projectId: 'drive' }), slate('own', 'ownBoard1', { userId: 'joined', orgId: 'C', options: { id: 'own', name: 'Board', isPublic: true } })])
  const told = async (userId, shareId) => (await meteor.subscribe('creativeSlates.state', { userId }, shareId)).docs.find((doc) => doc._id === shareId)
  assert.equal((await told('joined', SHARE)).nameHere, 'a student')
  assert.equal((await told('joined', 'ownBoard1')).nameHere, 'skater9')
  assert.equal('nameHere' in (await told('eve', 'ownBoard1')), false, 'who may only look is told none')
  const read = (file) => readFileSync(new URL(`../web/app/imports/ui/components/workshop/${file}`, import.meta.url), 'utf8')
  assert.equal(read('useWorkshopOnCanvas.js').match(/nameHere\.current \?\? moverName\(Meteor\.user\(\)\)/g)?.length, 2)
  assert.match(read('WorkshopConversation.jsx'), /by: board\.nameHere \?\? moverName\(Meteor\.user\(\)\)/)
})

test('a new slate names who set a rule itself, never as its page says it; the agent\'s own rules stay the agent\'s', () => {
  const set = (by) => ({ kind: 'capacity', set: { by, via: 'chat' } })
  const sent = { title: 'Work', behaviour: { rules: [set('Mia'), set('Slatebox agent')] } }
  assert.deepEqual(rulesSetBy(sent, 'a student').behaviour.rules.map((rule) => rule.set.by), ['a student', 'Slatebox agent'])
  assert.equal(sent.behaviour.rules[0].set.by, 'Mia', 'what was sent is not changed')
  for (const plain of [{ title: 'Work' }, null]) assert.equal(rulesSetBy(plain, 'Sam'), plain)
  const read = (file) => readFileSync(new URL(`../web/app/server/methods/${file}`, import.meta.url), 'utf8')
  assert.match(read('workshops.js'), /rulesSetBy\(validateWorkshop\(withoutMoveMarks\(draft\)\), by\)/)
  assert.match(read('creative-slates.js'), /if \(localWorkshop\) model = \{ \.\.\.model, workshop: rulesSetBy\(model\.workshop, await nameOnBoard\(user\._id, \{ userId: user\._id, orgId: user\.orgId \}\)\) \}/)
})

// ---- The rule itself (server/roster/board-names.mjs): a first name only when it is known to be fine -----------------
const rows = (list) => ({
  find: (query) => ({ toArray: async () => list.filter((row) => row.userId === query.userId) }),
  findOne: async (query) => list.find((row) => Object.entries(query).every(([key, value]) => (key === '$or' ? value.some((one) => (one.connectionId ? one.connectionId.$in.includes(row.connectionId) : row.teacherUserId === one.teacherUserId))
    : value?.$exists ? key in row : row[key] === value))) ?? null,
})
const CLASS = { _id: 'c', orgId: 'school', connectionId: 'list', teacherUserId: 'tess' }
const TRACES = {
  none: {},
  'a student in the team': { teams: [{ orgId: 'school', role: 'student' }] },
  'a student in another team, turned off': { teams: [{ orgId: 'far', role: 'student', disabled: true }] },
  'on the class list': { identities: [{ role: 'student', connectionId: 'list' }] },
  'taken off the class list': { identities: [{ role: 'student', connectionId: 'list', archivedAt: 1 }] },
  'a seat in a class': { grants: [{ learner: true }] },
  'an account a school made': { classroom: { student: true } },
}
const PLACES = {
  'their own, no team': [{ userId: 'me' }, false],
  'their own, a team with no classes': [{ userId: 'me', orgId: 'club' }, false],
  'their own, the school\'s team': [{ userId: 'me', orgId: 'school' }, true],
  'somebody\'s, a team with no classes': [{ userId: 'other', orgId: 'club' }, false],
  'somebody\'s, the school\'s team': [{ userId: 'other', orgId: 'school' }, true],
  'a club\'s slate in the class\'s project': [{ userId: 'other', orgId: 'club', projectId: 'class' }, true],
  'their own in the class\'s project': [{ userId: 'me', orgId: 'club', projectId: 'class' }, true],
  'the school\'s slate in a club\'s project': [{ userId: 'other', orgId: 'school', projectId: 'club' }, true],
  'a project that is gone': [{ userId: 'other', orgId: 'club', projectId: 'gone' }, null],
  'a team that is gone': [{ userId: 'other', orgId: 'gone' }, null],
  'a project whose team is gone': [{ userId: 'other', orgId: 'club', projectId: 'left' }, null],
}
const STAFF = {
  'a member': [{ teams: [{ orgId: 'school', via: 'invite' }] }, false],
  'no member': [{}, false],
  'its owner or admin': [{ teams: [{ orgId: 'school' }], manages: 'school' }, true],
  'a co-teacher': [{ teams: [{ orgId: 'school', role: 'coteacher' }] }, true],
  'a co-teacher turned off': [{ teams: [{ orgId: 'school', role: 'coteacher', disabled: true }] }, false],
  'an admin turned off': [{ teams: [{ orgId: 'school', disabled: true }], manages: 'school' }, false],
  'an admin elsewhere': [{ teams: [{ orgId: 'club' }], manages: 'club' }, false],
  'on the list as a teacher': [{ identities: [{ role: 'teacher', connectionId: 'list' }] }, true],
  'a teacher on another list': [{ identities: [{ role: 'teacher', connectionId: 'other' }] }, false],
  'taken off the list as a teacher': [{ identities: [{ role: 'teacher', connectionId: 'list', archivedAt: 1 }] }, false],
}
const DRIVES = { class: { _id: 'class', orgId: 'school', roster: { classId: 'c' } }, club: { _id: 'club', orgId: 'club' }, left: { _id: 'left', orgId: 'gone' } }
const wordFor = async ({ identities = [], grants = [], manages = null, ...person }, slate, broken = {}) => {
  const account = { _id: 'me', username: 'skater9', profile: { firstName: 'Mia' }, ...person }
  const mine = (list) => rows(list.map((row) => ({ userId: 'me', ...row })))
  const known = createBoardNames({ identities: mine(identities), grants: mine(grants), classes: rows([CLASS]), organizations: rows([{ _id: 'school' }, { _id: 'club' }]),
    driveOf: async (id) => DRIVES[id] ?? null, managesTeam: async (_id, orgId) => orgId === manages, ...broken })
  return moverName(account, await known(account, slate))
}

test('every combination of what is known of a person and where the slate lies', async () => {
  const seen = { Mia: 0, skater9: 0, 'a student': 0 }
  for (const [trace, was] of Object.entries(TRACES)) for (const [where, [slate, classes]] of Object.entries(PLACES)) for (const [staff, [role, teaches]] of Object.entries(STAFF)) {
    const person = { ...was, ...role, teams: [...(was.teams ?? []), ...(role.teams ?? [])], identities: [...(was.identities ?? []), ...(role.identities ?? [])] }
    const own = slate.userId === 'me' && !slate.projectId
    const expected = trace === 'an account a school made' ? 'a student'
      : trace !== 'none' ? (classes && !own ? 'a student' : 'skater9')
        : classes === false || (classes && teaches) ? 'Mia' : 'skater9'
    assert.equal(await wordFor(person, slate), expected, `${trace} | ${where} | ${staff}`)
    seen[expected] += 1
  }
  assert.ok(Object.values(seen).every((count) => count > 20), JSON.stringify(seen))
})

test('a team made for classes counts before its first class, and a lookup that fails is no yes', async () => {
  const slate = { userId: 'other', orgId: 'new' }
  assert.equal(await wordFor({}, slate, { organizations: rows([{ _id: 'new', classroom: { teacherId: 'tess' } }]) }), 'skater9')
  assert.equal(await wordFor({}, slate, { organizations: rows([{ _id: 'new' }]) }), 'Mia')
  // a class's project that names no team; nothing said of the slate, or of the account
  const loose = { driveOf: async () => ({ _id: 'class', roster: { classId: 'c' } }) }
  assert.equal(await wordFor({}, { userId: 'other', projectId: 'class' }, loose), 'skater9')
  assert.equal(await wordFor({ teams: [{ orgId: 'far', role: 'student' }] }, { userId: 'other', projectId: 'class' }, loose), 'a student')
  assert.equal(await wordFor({}, undefined), 'skater9')
  assert.equal(await wordFor({ _id: undefined }, { userId: 'other' }), 'skater9')
  const down = async () => { throw new Error('down') }
  for (const broken of [{ identities: { find: () => ({ toArray: down }) } }, { grants: { findOne: down } }, { classes: { findOne: down } }, { organizations: { findOne: down } }]) await assert.rejects(wordFor({}, slate, broken), /down/)
  await assert.rejects(wordFor({}, { ...slate, projectId: 'class' }, { driveOf: down }), /down/)
})

test('an older account keeps no list of teams, only its current one: its owner, admin and class teacher are staff there', async () => {
  await db.users.updateOne({ _id: 'teacher' }, { $unset: { teams: '' } })
  await db.users.updateOne({ _id: 'eve' }, { $set: { orgId: 'A' }, $unset: { teams: '' } })
  await db.rosterClasses.insertOne({ _id: 'c4b', connectionId: 'school', orgId: 'A', projectId: 'drive', studentIds: [] })
  await db.slates.insertMany([slate('class', SHARE, { userId: 'teacher', projectId: 'drive' }), slate('eves', 'evesBoard1', { userId: 'eve' })])
  assert.deepEqual(await played('teacher', SHARE), ['teacher', 'teacher'], 'its owner')
  assert.deepEqual(await played('eve', 'evesBoard1'), ['someone', 'someone'], 'a member')
  await db.permissions.insertOne({ _id: 'p2', userId: 'eve', orgId: 'A', claimId: 'admin' })
  await db.slates.updateOne({ shareId: 'evesBoard1' }, { $set: board() })
  assert.deepEqual(await played('eve', 'evesBoard1'), ['eve', 'eve'], 'an admin')
  const here = { userId: 'other', orgId: 'school', projectId: 'class' }
  assert.equal(await wordFor({ orgId: 'school', manages: 'school' }, here), 'Mia')
  assert.equal(await wordFor({ orgId: 'school' }, here, { classes: rows([{ ...CLASS, teacherUserId: 'me' }]) }), 'Mia')
  assert.equal(await wordFor({ orgId: 'school' }, here), 'skater9')
  assert.equal(await wordFor({ orgId: 'club', manages: 'club' }, here), 'skater9', 'the owner of another team')
  assert.equal(await wordFor({ orgId: 'club' }, { userId: 'me', orgId: 'club' }), 'Mia')
})

test('the server names nobody while it cannot find out', async (t) => {
  await db.slates.insertOne(slate('club', 'clubBoard1', { userId: 'eve', orgId: 'B' }))
  const said = t.mock.method(console, 'error', () => {})
  const real = db.projectAccess.findOne
  const find = t.mock.method(db.projectAccess, 'findOne', function findOne(query, ...rest) { if (query?.learner) throw new Error('down'); return real.call(this, query, ...rest) })
  assert.deepEqual(await played('eve', 'clubBoard1'), ['someone', 'someone'])
  assert.ok(find.mock.callCount() > 0 && said.mock.callCount() > 0)
})

test('a stored name never comes from a kept answer: a class list that arrives counts for the very next one, whatever stores it', async () => {
  await db.users.updateOne({ _id: 'joined' }, { $set: { teams: [{ orgId: 'C', owner: true }] } })
  const mine = { userId: 'joined', orgId: 'C', projectId: undefined }
  await db.slates.insertOne(slate('own', 'ownBoard1', mine))
  assert.equal(await nameShownOnBoard('joined', mine), 'Mia')
  assert.deepEqual(await played('joined', 'ownBoard1'), ['Mia', 'Mia'])
  await listed()
  await db.slates.updateOne({ shareId: 'ownBoard1' }, { $set: board() })
  assert.equal(await nameShownOnBoard('joined', mine), 'Mia', 'what an open page draws with may be half a minute old')
  assert.deepEqual(await played('joined', 'ownBoard1'), ['skater9', 'skater9'])
  // a whole save too, and no place that stores a name asks for the shown one
  const work = { version: 1, title: 'Work', lanes: [{ id: 'todo', label: 'Todo' }, { id: 'done', label: 'Done' }], cards: [{ id: 'card-1', label: 'First', laneId: 'todo' }] }
  await db.slates.insertOne(slate('work', 'workBoard1', { ...mine, creative: { revision: 0, model: { version: 1, kind: 'workshop', workshop: validateWorkshop(work) } } }))
  const set = applyWorkshopEdits(validateWorkshop(work), [{ kind: 'add_rule', rule: { kind: 'capacity', where: { id: 'todo' }, max: 7 } }], { actor: { by: 'Mia', via: 'chat' } })
  assert.ok(set.workshop, JSON.stringify(set))
  await meteor.call('creativeSlates.save', as('joined'), 'workBoard1', 0, { version: 1, kind: 'workshop', workshop: set.workshop })
  assert.equal((await db.slates.findOne({ shareId: 'workBoard1' })).creative.model.workshop.behaviour.rules.at(-1).set.by, 'skater9')
  const read = (file) => readFileSync(new URL(`../web/app/server/methods/${file}`, import.meta.url), 'utf8')
  assert.deepEqual([...read('creative-slates.js').matchAll(/(\w+) = .*nameShownOnBoard\(/g)].map((found) => found[1]), ['nameHere'])
  assert.doesNotMatch(read('workshops.js'), /nameShownOnBoard/)
})

test('a page asks once for a board in use, a person whose account or access changed anew, and a failed question is not kept', async () => {
  let at = 0, asked = 0, fails = false
  const names = keptNames(async () => { asked += 1; if (fails) throw new Error('down'); return 'Mia' }, { now: () => at })
  const here = { userId: 'other', orgId: 'club' }
  for (let k = 0; k < 40; k += 1) await names.of('me', here)
  assert.equal(asked, 1)
  await names.of('me', { ...here, projectId: 'class' })
  assert.equal(asked, 2, 'moved into a project')
  names.forget('me'); await names.of('me', here)
  assert.equal(asked, 3)
  at = 30_000; fails = true
  await assert.rejects(names.of('me', here)); fails = false
  assert.equal(await names.of('me', here), 'Mia')
  assert.equal(asked, 5)
})
