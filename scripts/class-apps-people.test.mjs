// Who is asked about outside apps on a class's slate, and who is not (web/app/server/classroom/outside-apps.mjs, class-people.mjs):
// the class's teachers never, whoever its list names as a student, and slates that keep students' words out of the class. The
// classes are made by the roster's own service from a school's file, so the rows are the ones it writes.
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { createClassLeaving } from '../web/app/server/classroom/class-leaving.mjs'
import { createClassPeople } from '../web/app/server/classroom/class-people.mjs'
import { createClassSlates } from '../web/app/server/classroom/class-slates.mjs'
import { CLASS_SLATE_APPS_WORDS, NOT_THERE_WORDS, STUDENTS_WORDS_APPS_WORDS, createOutsideApps } from '../web/app/server/classroom/outside-apps.mjs'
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
  const apps = createOutsideApps({
    users: stores.users, classSlates: createClassSlates(over), studentsWords: rule.studentsWords,
    classPeople: createClassPeople({ ...over, identities: stores.identities, classes: stores.classes, ltiClasses: collection('ltiClasses') }),
  })
  w = {
    ...over, stores, service, connectionId, collection,
    leaving: createClassLeaving({ slates: stores.slates, projects: stores.projects, classWords: rule.classWords }),
    classOf: (externalId) => stores.classes.findOne({ connectionId, externalId }),
    accountOf: async (externalId) => (await stores.identities.findOne({ connectionId, externalId })).userId,
    slate: async (id, more = {}) => { await stores.slates.insertOne({ _id: id, shareId: `share-${id}`, userId: 'somebody', orgId: null, projectId: null, ...more }); return { slateId: id } },
    wrote: (slateId, userId, kind = 'person') => events.insertOne({ _id: `e${(ids += 1)}`, slateId, revision: 1, actor: { kind, userId } }),
    // somebody who once joined a class elsewhere with an account of their own
    joinedElsewhere: (userId) => stores.users.updateOne({ _id: userId }, { $push: { teams: { orgId: 'elsewhere', role: 'student' } } }),
    ask: (userId, where) => apps.refusal({ userId, where }),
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
  const copied = await w.slate('last-year', { projectId: bio.projectId, orgId: bio.orgId, classCopy: true })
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

test('a class that is no project here: an LMS\'s team and an assignment know their teacher, and nobody makes themselves one', async () => {
  await w.organizations.insertOne({ _id: 'lms-team', classroom: { classes: true } })
  await w.collection('ltiClasses').insertOne({ _id: 'l1', orgId: 'lms-team', teacherIds: ['lena'] })
  for (const _id of ['lena', 'joy']) await w.stores.users.insertOne({ _id, teams: [{ orgId: 'elsewhere', role: 'student' }] })
  const lesson = await w.slate('lesson', { orgId: 'lms-team' })
  const given = await w.slate('given', { userId: 'lena', orgId: 'office' })
  await w.posts.insertOne({ _id: 'p1', userId: 'lena', target: 'share-given' })
  // the member gives the class's slates out again, in a course of their own
  for (const target of ['share-given', 'share-lesson']) await w.posts.insertOne({ _id: `again-${target}`, userId: 'joy', target })
  for (const where of [lesson, given]) assert.deepEqual([await w.ask('lena', where), await w.ask('joy', where)], [null, CLASS_SLATE_APPS_WORDS])
})

test('a class list that cannot be read makes nobody a teacher', async () => {
  const bio = await inClass('k-bio-3')
  const teacher = await w.accountOf('t1')
  await w.joinedElsewhere(teacher)
  w.stores.classes.findOne = async () => { throw new Error('not now') }
  await assert.rejects(w.ask(teacher, bio.at), /not now/)
})
