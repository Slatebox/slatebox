// Who is asked about outside apps on a class's slate, and who is not (web/app/server/classroom/outside-apps.mjs, class-people.mjs):
// the class's teachers never, whoever its list names as a student, and slates that keep students' words out of the class. The
// classes are made by the roster's own service from a school's file, so the rows are the ones it writes.
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { createClassLeaving } from '../web/app/server/classroom/class-leaving.mjs'
import { createClassPeople } from '../web/app/server/classroom/class-people.mjs'
import { createClassSlates } from '../web/app/server/classroom/class-slates.mjs'
import { CLASS_SLATE_APPS_WORDS, CLASS_TEAM_APPS_WORDS, NOT_THERE_WORDS, STUDENTS_WORDS_APPS_WORDS, createOutsideApps } from '../web/app/server/classroom/outside-apps.mjs'
import { createOutsideSearch } from '../web/app/server/classroom/outside-search.mjs'
import { STUDENT_LOCKS } from '../web/app/imports/api/common/classroom.mjs'
import { readOneRosterZip } from '../web/app/server/roster/oneroster-csv.mjs'
import { createRosterService } from '../web/app/server/roster/service.mjs'
import { memoryCollection } from './fixtures/roster/memory-store.mjs'
import { ENROLLMENTS, USERS_11, sampleZip } from './fixtures/roster/oneroster-sample.mjs'

const admin = { kind: 'person', userId: 'district-admin' }
const STORES = ['users', 'organizations', 'permissions', 'projects', 'projectAccess', 'slates', 'connections', 'identities', 'classes', 'runs']
let w

beforeEach(async () => {
  let ids = 0
  const all = new Map()
  const collection = (name) => { if (!all.has(name)) all.set(name, memoryCollection()); return all.get(name) }
  const stores = { collection, ...Object.fromEntries(STORES.map((name) => [name, collection(name)])) }
  const now = () => Date.parse('2026-09-01T12:00:00Z')
  const service = createRosterService({ stores, io: {
    newId: () => `id${(ids += 1)}`, now, audit: async () => {}, log() {}, codeKey: 'test-code-key', adminClaim: 'admin-claim', origin: () => 'https://app.example.test',
    isServerAdmin: async (userId) => userId === admin.userId,
    async createAccount({ first, last, email, classroom }) {
      const _id = `acct${(ids += 1)}`
      await stores.users.insertOne({ _id, profile: { firstName: first, lastName: last }, emails: email ? [{ address: email, verified: false }] : [], createdByRoster: true, ...(classroom && { classroom }) })
      return _id
    },
    readers: { csv: (bytes) => readOneRosterZip(bytes) }, endNamedAccess: async () => {}, membershipStarting: async () => {}, deleteAccount: async () => 'deleted',
  } })
  await stores.users.insertOne({ _id: admin.userId, profile: { firstName: 'Pat', lastName: 'Morgan' }, emails: [] })
  const { connectionId } = await service.importCsv(admin, { bytes: sampleZip(), scope: 'district', name: 'Example District' })
  const events = collection('events')
  events.distinct = async (_field, query) => [...new Set((await events.find(query).toArray()).map((row) => row.actor.userId))]
  const over = {
    users: stores.users, slates: stores.slates, projects: stores.projects, organizations: stores.organizations,
    slateAccess: collection('slateAccess'), ltiPlatforms: collection('ltiPlatforms'), posts: collection('posts'), events, libraryItems: collection('libraryItems'),
  }
  const rule = createOutsideSearch(over)
  const classSlates = createClassSlates(over)
  const apps = createOutsideApps({
    users: stores.users, classSlates, studentsWords: rule.studentsWords, wordsFrom: rule.wordsFrom,
    classPeople: createClassPeople({ ...over, identities: stores.identities, classes: stores.classes, ltiClasses: collection('ltiClasses') }),
  })
  w = {
    ...over, stores, service, connectionId, collection,
    leaving: createClassLeaving({ slates: stores.slates, projects: stores.projects, slateTrash: collection('slateTrash'), rule, classSlates }),
    copyMark: rule.copyMark,
    classOf: (externalId) => stores.classes.findOne({ connectionId, externalId }),
    accountOf: async (externalId) => (await stores.identities.findOne({ connectionId, externalId })).userId,
    slate: async (id, more = {}) => { await stores.slates.insertOne({ _id: id, shareId: `share-${id}`, userId: 'somebody', orgId: null, projectId: null, ...more }); return { slateId: id } },
    wrote: (slateId, userId, kind = 'person') => events.insertOne({ _id: `e${(ids += 1)}`, slateId, revision: 1, actor: { kind, userId } }),
    // somebody who once joined a class elsewhere with an account of their own
    joinedElsewhere: (userId) => stores.users.updateOne({ _id: userId }, { $push: { teams: { orgId: 'elsewhere', role: 'student' } } }),
    ask: (userId, where) => apps.refusal({ userId, where }),
    askTeam: (userId, orgId) => apps.teamRefusal({ userId, orgId }),
  }
})
const inClass = async (externalId, id = externalId) => { const { projectId, orgId } = await w.classOf(externalId); return { projectId, orgId, at: await w.slate(id, { projectId, orgId }) } }

test('a class\'s teacher and co-teacher, who were a student in another class: never refused on their own class\'s slates, still on the other class\'s', async () => {
  const bio = await inClass('k-bio-3')
  const science = await inClass('k-sci7-1')
  await w.projects.insertOne({ _id: 'unit', orgId: bio.orgId, parentId: bio.projectId, rootId: bio.projectId })
  const folder = await w.slate('in-folder', { projectId: 'unit' })
  // one of the teacher's team that is in no class's project: a classes team's
  const loose = await w.slate('loose', { orgId: bio.orgId })
  const copied = await w.slate('last-year', { projectId: bio.projectId, orgId: bio.orgId, classCopy: true, classCopyFrom: [bio.projectId] })
  const [teacher, aide, other] = await Promise.all(['t1', 'a1', 't2'].map(w.accountOf))
  for (const userId of [teacher, aide]) {
    await w.joinedElsewhere(userId)
    for (const where of [bio.at, folder, loose, copied, { shareId: 'share-k-bio-3' }, { projectId: bio.projectId }, { projectId: 'unit' }]) assert.equal(await w.ask(userId, where), null, `${userId} ${JSON.stringify(where)}`)
    for (const where of [science.at, { projectId: science.projectId }, { places: [bio.at, science.at] }]) assert.equal(await w.ask(userId, where), CLASS_SLATE_APPS_WORDS, `${userId} ${JSON.stringify(where)}`)
  }
  // what a call names is still asked about whole
  assert.equal(await w.ask(teacher, { places: [bio.at, { projectId: 'unit', row: true }] }), NOT_THERE_WORDS)
  // a student in the very team, who teaches one of its classes: that class's slates, and none that names no class
  await w.stores.users.updateOne({ _id: teacher }, { $push: { teams: { orgId: bio.orgId, role: 'student' } } })
  assert.deepEqual([await w.ask(teacher, bio.at), await w.ask(teacher, loose)], [null, CLASS_SLATE_APPS_WORDS])
  // a teacher who is a student nowhere is asked nothing
  for (const where of [bio.at, science.at]) assert.equal(await w.ask(other, where), null)
  // off the roster: no teacher there any more
  await w.stores.identities.updateOne({ connectionId: w.connectionId, externalId: 't1' }, { $set: { archivedAt: new Date() } })
  for (const where of [bio.at, loose]) assert.equal(await w.ask(teacher, where), CLASS_SLATE_APPS_WORDS)
})

test('staff the school lists as a student of a class: that class\'s student on its slates only, never on their own or their team\'s', async () => {
  const [bio, science] = [await inClass('k-bio-3'), await inClass('k-sci7-1')]
  const [teacher, aide] = await Promise.all(['t1', 'a1'].map(w.accountOf))
  const [own, team] = [await w.slate('own', { userId: teacher }), await w.slate('teams', { orgId: 'staff-team', classCopy: true })]
  const everywhere = [bio.at, science.at, own, team, { projectId: bio.projectId }]
  for (const where of everywhere) assert.equal(await w.ask(teacher, where), null, 'as a teacher')
  // the school's next file: the teacher of Biology takes it now, and the aide teaches it
  await w.service.importCsv(admin, { connectionId: w.connectionId, bytes: sampleZip({ overrides: {
    'users.csv': USERS_11.replace(/(t1,active,[^,]*,true,s2,)teacher/, '$1student').replace(/(a1,active,[^,]*,true,s2,)aide/, '$1teacher'),
    'enrollments.csv': ENROLLMENTS.replace('t1,teacher,true', 't1,student,false').replace('a1,aide,false', 'a1,teacher,true'),
  } }) })
  assert.ok((await w.classOf('k-bio-3')).studentIds.includes('t1'), 'on its list')
  assert.equal((await w.stores.users.findOne({ _id: teacher })).classroom?.student, undefined, 'with an account of their own')
  const now = (await w.classOf('k-bio-3')).projectId
  const slate = await w.slate('new-lesson', { projectId: now })
  for (const where of [slate, { projectId: now }, { places: [own, slate] }]) assert.equal(await w.ask(teacher, where), CLASS_SLATE_APPS_WORDS, JSON.stringify(where))
  for (const where of [own, team, science.at, null, {}, { shareId: 'not-there' }]) assert.equal(await w.ask(teacher, where), null, JSON.stringify(where))
  assert.equal(await w.ask(teacher, { places: [own, { ...team, row: true }] }), null, 'elsewhere nothing more is asked than of any other teacher')
  assert.equal(await w.ask(aide, slate), null, 'its teacher now')
})

test('students\' words stay closed on a copy and once the slate has left its class, for whoever joined a class with their own account', async () => {
  const bio = await inClass('k-bio-3')
  const [student, teacher] = [await w.accountOf('u1'), await w.accountOf('t1')]
  await w.stores.users.insertOne({ _id: 'joy', teams: [{ orgId: 'elsewhere', role: 'student' }] })
  await w.stores.users.insertOne({ _id: 'ann', orgId: 'office' })
  await w.stores.users.insertOne({ _id: 'max', teams: [{ orgId: 'elsewhere', role: 'student' }] })
  const closed = { copy: await w.slate('copy', { userId: 'joy', classCopy: true }), deleted: await w.slate('deleted', { studentTouched: true }), written: await w.slate('written') }
  await w.wrote('written', student)
  // four slates of the class, each with other writers, and the class's project is deleted
  for (const [id, who, kind] of [['by-student', student], ['by-guest', null, 'guest'], ['by-member', 'max'], ['by-teacher', teacher]]) {
    closed[id] = await w.slate(id, { projectId: bio.projectId, orgId: 'office' })
    await w.wrote(id, who, kind)
  }
  assert.equal(await w.ask('joy', closed['by-teacher']), CLASS_SLATE_APPS_WORDS, 'in the class, whoever wrote')
  await w.leaving.projectEnds([bio.projectId])
  await w.projects.deleteMany({ _id: bio.projectId })
  await w.slates.updateMany({ projectId: bio.projectId }, { $set: { projectId: null } })
  const { 'by-teacher': free, ...words } = closed
  for (const [name, where] of Object.entries(words)) {
    assert.equal(await w.ask('joy', where), STUDENTS_WORDS_APPS_WORDS, name)
    for (const userId of ['ann', teacher]) assert.equal(await w.ask(userId, where), null, `${name}: anybody else, as before`)
    assert.equal(await w.ask(student, where), STUDENT_LOCKS.mcp)
  }
  assert.equal(await w.ask('joy', free), null, 'no student wrote on it')
  // their own, that they alone wrote on, and one whose origin nobody knows
  const own = await w.slate('hers', { userId: 'joy' })
  await w.wrote('hers', 'joy')
  for (const where of [own, await w.slate('unsure', { classCopy: 'unsure' })]) assert.equal(await w.ask('joy', where), null)
})

// a slate goes to a project, or to none, as projects/core.mjs moveSlate does it
const move = async (slateId, projectId) => { await w.leaving.slateMoves(slateId, projectId); await w.slates.updateOne({ _id: slateId }, { $set: { projectId } }) }

test('a slate closed to somebody stays closed in a class they teach themselves; an open one of their own stays open there', async () => {
  const science = await inClass('k-sci7-1')
  const student = await w.accountOf('u1')
  // joy joined a class with her own account, and typed a class of her own: its list, its team and its project
  await w.stores.users.insertOne({ _id: 'joy', teams: [{ orgId: 'elsewhere', role: 'student' }, { orgId: 'joys', owner: true }] })
  await w.organizations.insertOne({ _id: 'joys', classroom: { teacherId: 'joy', districtConnectionId: null } })
  await w.stores.identities.insertOne({ _id: 'ij', connectionId: 'typed', externalId: 'me', userId: 'joy', role: 'teacher' })
  await w.stores.classes.insertOne({ _id: 'cj', connectionId: 'typed', teacherUserId: 'joy', studentIds: [], orgId: 'joys', projectId: 'joys-class' })
  await w.projects.insertOne({ _id: 'joys-class', orgId: 'joys', ownerId: 'joy', rootId: 'joys-class', parentId: null, roster: { classId: 'cj' } })
  assert.equal(await w.ask('joy', { projectId: 'joys-class' }), null, 'she teaches it')
  const mine = { userId: 'joy' }
  const closed = {
    copied: { ...mine, classCopy: true }, 'copied-there': { ...mine, ...(await w.copyMark(science.at)) },
    touched: { ...mine, studentTouched: true }, written: mine, 'out-of-class': { ...mine, projectId: science.projectId },
  }
  for (const [id, more] of Object.entries(closed)) await w.slate(id, more)
  for (const id of ['written', 'out-of-class']) await w.wrote(id, student)
  await move('out-of-class', null)
  for (const id of Object.keys(closed)) {
    assert.equal(await w.ask('joy', { slateId: id }), STUDENTS_WORDS_APPS_WORDS, `${id}: before`)
    await move(id, 'joys-class')
    assert.equal(await w.ask('joy', { slateId: id }), STUDENTS_WORDS_APPS_WORDS, `${id}: in her class`)
    const copy = await w.slate(`${id}-again`, { ...mine, projectId: 'joys-class', ...(await w.copyMark({ slateId: id })) })
    assert.equal(await w.ask('joy', copy), STUDENTS_WORDS_APPS_WORDS, `${id}: a copy of it`)
  }
  // given out as an assignment of hers it stays closed too, and her team's slates that are in no class's project
  await w.posts.insertOne({ _id: 'pj', userId: 'joy', target: 'share-note' })
  const note = await w.slate('note', mine)
  await w.wrote('note', 'joy')
  assert.equal(await w.ask('joy', note), null)
  await w.wrote('note', student)
  assert.equal(await w.ask('joy', note), STUDENTS_WORDS_APPS_WORDS)
  // an open one of her own
  const own = await w.slate('own', mine)
  await w.wrote('own', 'joy')
  await move('own', 'joys-class')
  assert.equal(await w.ask('joy', own), null)
  assert.equal((await w.slates.findOne({ _id: 'own' })).classCopy, undefined)
  // what her own class's student writes there is her class's
  await w.wrote('own', student)
  assert.equal(await w.ask('joy', own), null)
})

test('a teacher who was a student once: their class\'s words are theirs on a copy and in their next class, until they no longer teach it', async () => {
  const [bio, science] = [await inClass('k-bio-3'), await inClass('k-sci7-1')]
  const [teacher, student] = [await w.accountOf('t1'), await w.accountOf('u1')]
  await w.joinedElsewhere(teacher)
  await w.stores.classes.updateOne({ connectionId: w.connectionId, externalId: 'k-sci7-1' }, { $set: { teacherUserId: teacher } })
  await w.wrote('k-bio-3', student)
  const copy = await w.slate('copy', { projectId: science.projectId, orgId: science.orgId, ...(await w.copyMark(bio.at)) })
  await move('k-bio-3', science.projectId)
  for (const where of [copy, bio.at]) assert.equal(await w.ask(teacher, where), null)
  assert.deepEqual((await w.slates.findOne({ _id: 'k-bio-3' })).classCopyFrom, [bio.projectId])
  // a student wrote on it between two classes: whose words those are nobody can tell
  const home = await w.slate('home', { ...(await w.copyMark(bio.at)) })
  await w.wrote('home', student)
  await move('home', science.projectId)
  assert.equal(await w.ask(teacher, home), STUDENTS_WORDS_APPS_WORDS)
  // moved on, it is of both classes
  await move('k-bio-3', null)
  assert.deepEqual((await w.slates.findOne({ _id: 'k-bio-3' })).classCopyFrom, [bio.projectId, science.projectId])
  await w.stores.classes.updateOne({ connectionId: w.connectionId, externalId: 'k-bio-3' }, { $set: { teacherUserId: 'somebody' } })
  assert.equal(await w.ask(teacher, copy), STUDENTS_WORDS_APPS_WORDS)
  // an assignment forgotten here: a slate in a class keeps whose it is, any other cannot say
  await w.slate('given', { classCopy: true, classCopyFrom: [science.projectId] })
  await w.leaving.postsEnd([{ target: 'share-k-sci7-1' }, { target: 'share-given' }])
  assert.deepEqual((await w.slates.find({ _id: { $in: ['k-sci7-1', 'given'] } }).toArray()).map((row) => [row._id, row.classCopy, row.classCopyFrom]), [['k-sci7-1', true, [science.projectId]], ['given', true, undefined]])
})

test('a class that is no project here: an LMS\'s team and an assignment know their teacher, and nobody makes themselves one', async () => {
  await w.organizations.insertOne({ _id: 'lms-team', classroom: { classes: true } })
  await w.collection('ltiClasses').insertOne({ _id: 'l1', orgId: 'lms-team', teacherIds: ['lena'] })
  for (const _id of ['lena', 'joy']) await w.stores.users.insertOne({ _id, teams: [{ orgId: 'elsewhere', role: 'student' }] })
  const lesson = await w.slate('lesson', { orgId: 'lms-team' })
  const given = await w.slate('given', { userId: 'lena', orgId: 'office' })
  // (one kept with a classes team, in a project of another: of which class it is cannot be told)
  await w.organizations.insertOne({ _id: 'other-lms', classroom: { classes: true } })
  await w.projects.insertOne({ _id: 'shared', orgId: 'other-lms', rootId: 'shared' })
  const between = await w.slate('between', { orgId: 'lms-team', projectId: 'shared' })
  assert.deepEqual([await w.copyMark(lesson), await w.copyMark(between)], [{ classCopy: true, classCopyFrom: ['lms-team'] }, { classCopy: true }])
  await w.posts.insertOne({ _id: 'p1', userId: 'lena', target: 'share-given' })
  // the member gives the class's slates out again, in a course of their own
  for (const target of ['share-given', 'share-lesson']) await w.posts.insertOne({ _id: `again-${target}`, userId: 'joy', target })
  for (const where of [lesson, given]) assert.deepEqual([await w.ask('lena', where), await w.ask('joy', where)], [null, CLASS_SLATE_APPS_WORDS])
})

test('a team an LMS is connected to: what a student wrote on its slates before stays closed, what is written there afterwards is its class\'s', async () => {
  const student = await w.accountOf('u1')
  await w.stores.users.insertOne({ _id: 'joy', teams: [{ orgId: 'elsewhere', role: 'student' }, { orgId: 'joys', owner: true }] })
  await w.organizations.insertOne({ _id: 'joys' })
  await w.projects.insertOne({ _id: 'hers', orgId: 'joys', ownerId: 'joy', rootId: 'hers' })
  await w.projects.insertOne({ _id: 'folder', orgId: 'joys', ownerId: 'joy', parentId: 'hers', rootId: 'hers' })
  const slate = (id, more = {}) => w.slate(id, { userId: 'joy', orgId: 'joys', ...more })
  const written = [await slate('loose'), await slate('inside', { projectId: 'hers' }), await slate('deeper', { orgId: null, projectId: 'folder' }), await slate('gone-student', { studentTouched: true })]
  const others = [await slate('blank'), await slate('by-guest')]
  const known = await slate('known', { classCopy: true, classCopyFrom: ['some-class'] })
  const elsewhere = await w.slate('elsewhere', { userId: 'joy', orgId: 'office' })
  for (const id of ['loose', 'inside', 'deeper', 'elsewhere']) await w.wrote(id, student)
  await w.wrote('by-guest', 'g', 'guest')
  const trash = w.collection('slateTrash')
  await trash.insertOne({ _id: 'binned', orgId: 'joys', projectId: null, slate: { _id: 'binned', shareId: 'b', userId: 'joy', orgId: 'joys', studentTouched: true } })
  await trash.insertOne({ _id: 'binned-blank', orgId: 'joys', projectId: null, slate: { _id: 'binned-blank', shareId: 'bb', userId: 'joy', orgId: 'joys' } })
  const ask = (all) => Promise.all(all.map((where) => w.ask('joy', where)))
  const shut = [...written, known, elsewhere], open = [...others]
  const before = [await ask(shut), await ask(open)]
  assert.deepEqual(before, [shut.map(() => STUDENTS_WORDS_APPS_WORDS), open.map(() => null)])

  const { holdClasses } = await import('../web/app/server/teams/classes-team.mjs')
  const connect = (id, keep = w.leaving.teamStarts) => holdClasses({ organizations: w.organizations, keepWordsOfBefore: keep }, 'joys', async () => { await w.ltiPlatforms.insertOne({ _id: id, orgId: 'joys' }); return id })
  // what cannot be marked stops it: no LMS, and no classes team
  await assert.rejects(connect('lms', async () => { throw new Error('away') }), /away/)
  assert.deepEqual([await w.ltiPlatforms.findOne({}), (await w.organizations.findOne({ _id: 'joys' })).classroom], [null, undefined])

  assert.equal(await connect('lms'), 'lms')
  assert.equal((await w.organizations.findOne({ _id: 'joys' })).classroom.classes, true)
  await w.collection('ltiClasses').insertOne({ _id: 'l', orgId: 'joys', teacherIds: ['joy'] })
  assert.deepEqual([await ask(shut), await ask(open)], before)
  assert.deepEqual((await w.stores.slates.findOne({ _id: 'known' })).classCopyFrom, ['some-class'], 'what is known of a slate stays known')
  assert.deepEqual([(await trash.findOne({ _id: 'binned' })).slate.classCopy, (await trash.findOne({ _id: 'binned-blank' })).slate.classCopy], [true, undefined])

  // from now on it is her class's: open to her, also once a second LMS is connected
  await w.wrote('blank', student)
  assert.equal(await w.ask('joy', others[0]), null)
  await connect('second')
  assert.equal(await w.ask('joy', others[0]), null)
})

test('a class list that cannot be read makes nobody a teacher', async () => {
  const bio = await inClass('k-bio-3')
  const teacher = await w.accountOf('t1')
  await w.joinedElsewhere(teacher)
  w.stores.classes.findOne = async () => { throw new Error('not now') }
  await assert.rejects(w.ask(teacher, bio.at), /not now/)
})

test('an app for a whole team: in one that holds classes not for a student, unless they teach there; elsewhere for everyone but a student account', async () => {
  const { orgId } = await w.classOf('k-bio-3')
  const teacher = await w.accountOf('t1')
  await w.users.insertOne({ _id: 'guest-teacher', profile: {}, emails: [], teams: [{ orgId }] })
  await w.organizations.insertOne({ _id: 'plain', name: 'Plain' })
  assert.deepEqual(await Promise.all([teacher, 'guest-teacher'].map((id) => w.askTeam(id, orgId))), [null, null], 'who joined no class')
  for (const id of [teacher, 'guest-teacher']) await w.joinedElsewhere(id)
  assert.deepEqual(await Promise.all([teacher, 'guest-teacher'].map((id) => w.askTeam(id, orgId))), [null, CLASS_TEAM_APPS_WORDS])
  assert.equal(await w.askTeam('guest-teacher', 'plain'), null)
  await w.users.insertOne({ _id: 'pupil', profile: {}, emails: [], classroom: { student: true } })
  assert.equal(typeof await w.askTeam('pupil', 'plain'), 'string')
})
