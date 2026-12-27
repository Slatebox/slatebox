// Google Classroom for teachers (server/classroom, server/actions/classroom.mjs), against a stub Google:
// one consent per job, the roster mapped safely (no email, unknown age = classroom-mode student), posting
// a slate or course as an assignment with a link students can open, grades only on coursework Slatebox
// posted (and only when turned on), disconnect forgetting everything, and the same answers on every surface.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/google-classroom.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  ALL_CLASSROOM_SCOPES, CLASSROOM_SCOPES, capabilitiesOf, consentScopes, dueDateOf, gradeOf, missingScopes,
} from '../web/app/imports/api/common/google-classroom.mjs'
import { courseWorkBody, createClassroomClient, personView } from '../web/app/server/classroom/client.mjs'
import { classroomRoster } from '../web/app/server/classroom/roster.mjs'
import { ClassroomError, createClassroomService } from '../web/app/server/classroom/service.mjs'
import { setClassroomLinks, setClassroomRosterImporter, setClassroomService } from '../web/app/server/classroom/hub.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { educationTiles } from '../web/app/imports/api/common/education.mjs'

const { classes: CLASSES, roster: ROSTER, coursework: COURSEWORK } = CLASSROOM_SCOPES
const DRIVE = 'https://www.googleapis.com/auth/drive.file'

// ---------- a small in-memory MongoDB collection ----------
function collection(rows = []) {
  const docs = rows.map((row) => ({ ...row }))
  const matches = (doc, query) => Object.entries(query).every(([key, value]) => doc[key] === value)
  return {
    docs,
    findOne: async (query) => docs.find((doc) => matches(doc, query)) || null,
    find: (query = {}) => ({ toArray: async () => docs.filter((doc) => matches(doc, query)) }),
    insertOne: async (doc) => { docs.push({ ...doc }); return { insertedId: doc._id } },
    updateOne: async (query, { $set }) => { const doc = docs.find((d) => matches(d, query)); if (doc) Object.assign(doc, $set); return { matchedCount: doc ? 1 : 0 } },
    deleteOne: async (query) => { const i = docs.findIndex((d) => matches(d, query)); if (i >= 0) docs.splice(i, 1); return { deletedCount: i >= 0 ? 1 : 0 } },
    deleteMany: async (query) => { let n = 0; for (let i = docs.length - 1; i >= 0; i -= 1) if (matches(docs[i], query)) { docs.splice(i, 1); n += 1 } return { deletedCount: n } },
  }
}

// ---------- a stub Google Classroom ----------
function stubGoogle({ granted = [CLASSES], refresh = true, me = 'g-teacher', teachers = ['g-teacher'], students = [], extra = [], drive = false } = {}) {
  const calls = []
  const made = []
  const patched = []
  const state = { saved: null, revoked: 0, removed: null, submissions: [] }
  const answer = (status, json) => ({ ok: status < 300, status, text: async () => JSON.stringify(json) })
  const fetch = async (url, { method, body }) => {
    const path = url.replace('https://classroom.googleapis.com', '')
    calls.push(`${method} ${path.split('?')[0]}`)
    if (method === 'GET' && path.startsWith('/v1/courses?')) {
      return path.includes('pageToken=p2')
        ? answer(200, { courses: [{ id: 'c2', name: 'Biology', section: 'P3', alternateLink: 'https://classroom.google.com/c/c2' }] })
        : answer(200, { courses: [{ id: 'c1', name: 'Algebra 1', section: 'P1', alternateLink: 'https://classroom.google.com/c/c1' }], nextPageToken: 'p2' })
    }
    if (method === 'GET' && path === '/v1/courses/c1') return answer(200, { id: 'c1', name: 'Algebra 1', section: 'P1' })
    if (method === 'GET' && path === '/v1/userProfiles/me') return answer(200, { id: me, name: { givenName: 'Ms', familyName: 'Lee' }, emailAddress: 'never@kept.example' })
    if (method === 'GET' && path.startsWith('/v1/courses/c1/teachers')) return answer(200, { teachers: teachers.map((id) => ({ userId: id, profile: { id, name: { givenName: 'T', familyName: id }, emailAddress: `${id}@school.example` } })) })
    if (method === 'GET' && path.startsWith('/v1/courses/c1/students')) return answer(200, { students: students.map((id) => ({ userId: id, profile: { id, name: { givenName: 'Stu', familyName: id, fullName: `Stu ${id}` }, emailAddress: `${id}@school.example` } })) })
    if (method === 'POST' && path === '/v1/courses/c1/courseWork') {
      made.push(JSON.parse(body))
      return answer(200, { id: `w${made.length}`, alternateLink: `https://classroom.google.com/c/c1/a/w${made.length}` })
    }
    if (method === 'GET' && /\/studentSubmissions/.test(path)) return answer(200, { studentSubmissions: state.submissions })
    if (method === 'PATCH' && /\/studentSubmissions\//.test(path)) {
      patched.push({ path, body: JSON.parse(body) })
      return answer(200, {})
    }
    if (method === 'GET' && path.startsWith('/v1/courses/forbidden')) return answer(403, {})
    return answer(404, {})
  }
  const google = {
    usable: async () => true,
    clientId: () => 'client-1.apps.googleusercontent.com',
    exchange: async () => ({ tokens: { accessToken: 'at', refreshToken: refresh ? 'rt' : null, expiresAt: null, scopes: [...granted, ...extra] }, granted: [...granted, ...extra] }),
    save: async (userId, tokens) => { state.saved = { userId, tokens } },
    token: async () => 'at',
    remove: async (userId, { revoke }) => { state.removed = { userId, revoke } },
    revoke: async () => { state.revoked += 1 },
    driveConnected: async () => drive,
  }
  return { google, fetch, calls, made, patched, state }
}

function world({ scopes = null, importer = null, rows = null, passback = false, keepAssignedMarks, students = [], google: options = {}, student = false } = {}) {
  const stub = stubGoogle({ students, ...options })
  const links = collection(scopes ? [{ _id: 'ana', scopes, googleId: null, connectedAt: new Date(0) }] : [])
  const imports = collection()
  const posts = collection()
  let n = 0
  const service = createClassroomService({
    google: stub.google,
    fetch: stub.fetch,
    stores: { links, imports, posts },
    people: { isStudent: async () => student, googleIdsOf: async (ids) => new Map(ids.filter((id) => id !== 'nobody').map((id) => [id, `g-${id}`])) },
    rosterImporter: () => importer,
    scores: () => (rows ? async () => rows : null),
    gradePassback: () => passback,
    keepAssignedMarks,
    newId: () => `id${(n += 1)}`,
    now: () => Date.UTC(2026, 11, 3),
  })
  return { service, stub, links, imports, posts }
}

const ana = { kind: 'person', userId: 'ana', tokenId: null, scopes: ['slates:read', 'slates:write', 'projects:read', 'projects:write'] }
const refused = (code) => (error) => error instanceof ClassroomError && error.code === code

// ---------- scopes, one job at a time ----------

test('each job asks Google for its own scope on top of what was granted, never an email scope', () => {
  assert.deepEqual(capabilitiesOf([]), { classes: false, roster: false, coursework: false })
  assert.deepEqual(capabilitiesOf([CLASSES, COURSEWORK]), { classes: true, roster: false, coursework: true })
  // posting needs to see classes first
  assert.deepEqual(capabilitiesOf([COURSEWORK]), { classes: false, roster: false, coursework: false })
  assert.deepEqual(missingScopes([CLASSES], 'roster'), [ROSTER])
  assert.deepEqual(consentScopes([], 'classes'), [CLASSES])
  assert.deepEqual(consentScopes([CLASSES, DRIVE], 'roster'), [CLASSES, ROSTER])
  assert.deepEqual(consentScopes([CLASSES, ROSTER], 'coursework'), [CLASSES, ROSTER, COURSEWORK])
  assert.equal(ALL_CLASSROOM_SCOPES.some((scope) => /email|profile\.photos|guardian/.test(scope)), false)
})

test('due dates: a real day from today on, within two years; anything else is refused', () => {
  const now = Date.UTC(2026, 11, 3)
  assert.equal(dueDateOf('', now), null)
  assert.deepEqual(dueDateOf('2026-12-10', now), { year: 2026, month: 12, day: 10 })
  for (const bad of ['2026-02-30', '2025-01-01', '2030-01-01', '12/10/2026', 20261210]) assert.equal(dueDateOf(bad, now), undefined, String(bad))
})

test('a grade is the share of check points earned times the assignment points; no answered check sends nothing', () => {
  assert.equal(gradeOf({ checks: [{ score: 4, max: 5 }, { score: 5, max: 5 }] }, 100), 90)
  assert.equal(gradeOf({ checks: [{ score: 2, max: 3 }, { score: null, max: 3 }] }, 10), 3.3)
  assert.equal(gradeOf({ checks: [{ score: 9, max: 5 }] }, 100), 100)
  assert.equal(gradeOf({ checks: [{ score: null, max: 5 }] }, 100), null)
  assert.equal(gradeOf({ checks: [] }, 100), null)
})

// ---------- the client and the roster ----------

test('lists read every page; a person is a Google id and a name, never an email', async () => {
  const stub = stubGoogle()
  const calls = []
  const client = createClassroomClient(async (method, path) => {
    calls.push(path)
    const response = await stub.fetch(`https://classroom.googleapis.com${path}`, { method })
    return JSON.parse(await response.text())
  })
  const courses = await client.courses()
  assert.deepEqual(courses.map((c) => c.id), ['c1', 'c2'])
  assert.match(calls[0], /teacherId=me&courseStates=ACTIVE&pageSize=100/)
  const person = personView({ userId: 'g1', profile: { id: 'g1', name: { givenName: 'A', familyName: 'B' }, emailAddress: 'a@b.example', photoUrl: 'https://x' } })
  assert.deepEqual(person, { googleId: 'g1', first: 'A', last: 'B', full: '' })
})

test('the roster: unknown age (Slatebox treats it as under 13), Google ids, the importing teacher only, no email', () => {
  const roster = classroomRoster({
    course: { id: 'c1', name: 'Algebra 1', section: 'P1' },
    teacher: { googleId: 'g-teacher', first: 'Ms', last: 'Lee' },
    students: [{ googleId: 's1', first: 'Ada', last: 'L' }, { googleId: 's1', first: 'Ada', last: 'L' }, { googleId: 's2', first: '', last: '' }, { googleId: 'g-teacher', first: 'Ms', last: 'Lee' }],
  })
  assert.equal(roster.source, 'google')
  assert.equal(roster.mode, 'bulk')
  assert.deepEqual(roster.classes, [{ externalId: 'gc:c1', title: 'Algebra 1', period: 'P1', termIds: [], status: 'active' }])
  assert.deepEqual(roster.users.map((u) => [u.externalId, u.role]), [['g-teacher', 'teacher'], ['s1', 'student'], ['s2', 'student']])
  for (const user of roster.users) {
    assert.deepEqual(user.grades, [], 'no grade, so the age band is unknown')
    assert.equal('email' in user, false)
  }
  assert.deepEqual(roster.enrollments.filter((e) => e.primary).map((e) => e.userId), ['g-teacher'])
  assert.doesNotMatch(JSON.stringify(roster), /@/)
})

test('the coursework: a published assignment with one link, points and a due time when given', () => {
  assert.deepEqual(courseWorkBody({ title: 'Map it', url: 'https://app.example/canvas/k1', linkTitle: 'Map', maxPoints: 10, dueDate: { year: 2026, month: 12, day: 10 } }), {
    title: 'Map it', materials: [{ link: { url: 'https://app.example/canvas/k1', title: 'Map' } }], workType: 'ASSIGNMENT', state: 'PUBLISHED', maxPoints: 10,
    dueDate: { year: 2026, month: 12, day: 10 }, dueTime: { hours: 23, minutes: 59 },
  })
})

// ---------- connecting ----------

test('status: nothing connected yet, and per job what the page asks Google for', async () => {
  const { service } = world()
  const status = await service.status(ana)
  assert.equal(status.available, true)
  assert.equal(status.connected, false)
  assert.deepEqual(status.consent.coursework, [CLASSES, COURSEWORK])
  assert.deepEqual(status.offers, { roster: false, grades: false })
  assert.doesNotMatch(JSON.stringify(status), /"at"|"rt"/)
})

test('connect keeps the grant only with what the job needs; extra scopes are refused and revoked, unless an earlier grant or Drive stands on it', async () => {
  let w = world({ google: { granted: [CLASSES] } })
  assert.deepEqual((await w.service.connect(ana, { code: 'code-1234', capability: 'classes' })).capabilities, { classes: true, roster: false, coursework: false })
  assert.deepEqual(w.stub.state.saved.tokens.scopes, [CLASSES])

  w = world({ google: { granted: [CLASSES], extra: ['https://www.googleapis.com/auth/classroom.profile.emails'] } })
  await assert.rejects(w.service.connect(ana, { code: 'code-1234', capability: 'classes' }), refused('scope_wrong'))
  assert.equal(w.stub.state.revoked, 1)
  assert.equal(w.stub.state.saved, null)

  w = world({ google: { granted: [CLASSES], extra: ['https://www.googleapis.com/auth/gmail.readonly'], drive: true } })
  await assert.rejects(w.service.connect(ana, { code: 'code-1234', capability: 'classes' }), refused('scope_wrong'))
  assert.equal(w.stub.state.revoked, 0, 'Google Drive stands on the same grant: not revoked')

  w = world({ scopes: [CLASSES], google: { granted: [CLASSES] } })
  await assert.rejects(w.service.connect(ana, { code: 'code-1234', capability: 'coursework' }), refused('scope_missing'))
  assert.equal(w.stub.state.revoked, 0, 'the earlier Classroom grant stands: not revoked')
  assert.equal(w.stub.state.saved, null, 'the earlier grant is kept')

  w = world({ google: { granted: [CLASSES], refresh: false } })
  await assert.rejects(w.service.connect(ana, { code: 'code-1234', capability: 'classes' }), refused('no_offline'))

  // drive.file granted alongside is harmless
  w = world({ google: { granted: [CLASSES, DRIVE] } })
  await w.service.connect(ana, { code: 'code-1234', capability: 'classes' })
  assert.deepEqual(w.links.docs[0].scopes, [CLASSES])
})

test('connecting runs from the person\'s own click: never a token; students and guests are refused', async () => {
  const { service } = world()
  await assert.rejects(service.connect({ kind: 'agent', userId: 'ana', tokenId: 't' }, { code: 'code-1234', capability: 'classes' }), refused('runs_in_app'))
  await assert.rejects(world({ student: true }).service.status(ana), refused('forbidden'))
  await assert.rejects(service.status({ kind: 'guest', userId: 'g' }), refused('sign_in'))
})

// ---------- classes and the roster ----------

test('listing classes needs that consent first; then every page, marked when brought in', async () => {
  await assert.rejects(world().service.courses(ana), refused('needs_consent'))
  const w = world({ scopes: [CLASSES] })
  await w.imports.insertOne({ _id: 'i1', userId: 'ana', courseId: 'c2' })
  const { courses } = await w.service.courses(ana)
  assert.deepEqual(courses.map((c) => [c.id, c.imported]), [['c1', false], ['c2', true]])
})

test('bringing a class in: not offered without Slatebox Classes; a teacher of the class only; the roster reaches the importer', async () => {
  await assert.rejects(world({ scopes: [CLASSES, ROSTER] }).service.importClass(ana, { courseId: 'c1' }), refused('roster_unavailable'))
  const seen = []
  const importer = { import: async (principal, input) => { seen.push(input); return { classId: 'k1', counts: { made: 3 } } }, forget: async () => {} }
  await assert.rejects(world({ scopes: [CLASSES], importer }).service.importClass(ana, { courseId: 'c1' }), refused('needs_consent'))
  await assert.rejects(world({ scopes: [CLASSES, ROSTER], importer, google: { teachers: ['someone-else'] } }).service.importClass(ana, { courseId: 'c1' }), refused('forbidden'))
  const w = world({ scopes: [CLASSES, ROSTER], importer, students: ['s1', 's2'] })
  const out = await w.service.importClass(ana, { courseId: 'c1' })
  assert.deepEqual(out, { courseId: 'c1', name: 'Algebra 1', students: 2, classId: 'k1', counts: { made: 3 } })
  assert.equal(seen[0].roster.users.filter((u) => u.role === 'student').length, 2)
  assert.doesNotMatch(JSON.stringify(seen[0]), /@/, 'no address reaches Slatebox Classes')
  assert.equal(w.links.docs[0].googleId, 'g-teacher')
  assert.equal(w.imports.docs.length, 1)
})

// ---------- posting and grades ----------

test('posting needs its consent; it makes one assignment with the student link and keeps a record', async () => {
  await assert.rejects(world({ scopes: [CLASSES] }).service.post(ana, { courseId: 'c1', kind: 'slate', shareId: 's1' }, { url: 'https://app.example/canvas/k', title: 'Map' }), refused('needs_consent'))
  const w = world({ scopes: [CLASSES, COURSEWORK] })
  await assert.rejects(w.service.post(ana, { courseId: 'c1', kind: 'slate', shareId: 's1', dueDate: '2020-01-01' }, { url: 'https://app.example/canvas/k', title: 'Map' }), refused('invalid_request'))
  const out = await w.service.post(ana, { courseId: 'c1', kind: 'course', projectId: 'p1', dueDate: '2026-12-10' }, { url: 'https://app.example/p/key', title: 'Fractions' })
  assert.deepEqual(out, { postId: 'id1', courseWorkId: 'w1', link: 'https://classroom.google.com/c/c1/a/w1', title: 'Fractions', maxPoints: 100 })
  assert.equal(w.stub.made[0].materials[0].link.url, 'https://app.example/p/key')
  assert.equal(w.stub.made[0].state, 'PUBLISHED')
  assert.equal(w.posts.docs[0].courseWorkId, 'w1')
})

test('grades: off until turned on; only on coursework Slatebox posted for this teacher; draft grades for matched students only', async () => {
  const rows = [{ userId: 'u1', checks: [{ score: 8, max: 10 }] }, { userId: 'u2', checks: [{ score: null, max: 10 }] }, { userId: 'nobody', checks: [{ score: 10, max: 10 }] }, { userId: 'u3', checks: [{ score: 5, max: 10 }] }]
  let w = world({ scopes: [CLASSES, COURSEWORK], rows })
  await w.service.post(ana, { courseId: 'c1', kind: 'course', projectId: 'p1' }, { url: 'https://app.example/p/key', title: 'Fractions' })
  await assert.rejects(w.service.sendGrades(ana, { postId: 'id1' }), refused('grades_off'))

  w = world({ scopes: [CLASSES, COURSEWORK], rows, passback: true })
  // coursework Slatebox did not post (another teacher's record, or none): refused before Google is asked
  await w.posts.insertOne({ _id: 'theirs', userId: 'ben', courseId: 'c1', courseWorkId: 'w9', kind: 'course', target: 'p1', maxPoints: 100 })
  await assert.rejects(w.service.sendGrades(ana, { postId: 'theirs' }), refused('not_found'))
  await assert.rejects(w.service.sendGrades(ana, { postId: 'made-in-classroom' }), refused('not_found'))
  assert.equal(w.stub.calls.some((c) => /studentSubmissions/.test(c)), false)

  await w.service.post(ana, { courseId: 'c1', kind: 'slate', shareId: 's1' }, { url: 'https://app.example/canvas/k', title: 'Map' })
  await assert.rejects(w.service.sendGrades(ana, { postId: 'id1' }), refused('not_graded'))

  await w.service.post(ana, { courseId: 'c1', kind: 'course', projectId: 'p1' }, { url: 'https://app.example/p/key', title: 'Fractions' })
  w.stub.state.submissions = [{ id: 'sub1', userId: 'g-u1' }, { id: 'sub2', userId: 'g-u2' }, { id: 'sub3', userId: 'g-u3', draftGrade: 50 }, { id: 'sub4', userId: 'g-stranger' }]
  const out = await w.service.sendGrades(ana, { postId: 'id2' })
  assert.deepEqual(out, { sent: 1, unchanged: 1, noScore: 2 })
  assert.deepEqual(w.stub.patched, [{ path: '/v1/courses/c1/courseWork/w2/studentSubmissions/sub1?updateMask=draftGrade', body: { draftGrade: 80 } }])
  assert.ok(w.posts.docs.find((p) => p._id === 'id2').gradesSentAt)
})

test('disconnect forgets the grant, the classes brought in and the posts; revoked at Google only when Drive does not share it', async () => {
  const forgotten = []
  const importer = { import: async () => ({}), forget: async (principal, ids) => { forgotten.push(...ids) } }
  let w = world({ scopes: [CLASSES, COURSEWORK], importer })
  await w.imports.insertOne({ _id: 'i1', userId: 'ana', courseId: 'c1' })
  await w.posts.insertOne({ _id: 'p1', userId: 'ana', courseId: 'c1' })
  await w.posts.insertOne({ _id: 'p2', userId: 'ben', courseId: 'c1' })
  assert.deepEqual(await w.service.disconnect(ana), { ok: true, classes: 1, posts: 1 })
  assert.deepEqual(forgotten, ['c1'])
  assert.equal(w.imports.docs.length, 0)
  assert.deepEqual(w.posts.docs.map((p) => p._id), ['p2'])
  assert.equal(w.links.docs.length, 0)
  assert.deepEqual(w.stub.state.removed, { userId: 'ana', revoke: true })
  w = world({ scopes: [CLASSES], google: { drive: true } })
  await w.service.disconnect(ana)
  assert.deepEqual(w.stub.state.removed, { userId: 'ana', revoke: false })
})

test('disconnect marks the slates its posts give out before anything goes; when it cannot, nothing goes', async () => {
  const seen = []
  let fails = true
  const w = world({ scopes: [CLASSES, COURSEWORK], keepAssignedMarks: async (rows) => { if (fails) throw new Error('not now'); seen.push(rows.map((row) => row.target), w.posts.docs.length, w.links.docs.length) } })
  for (const [_id, userId, target] of [['p1', 'ana', 's1'], ['p2', 'ana', 'course'], ['p3', 'ben', 's9']]) await w.posts.insertOne({ _id, userId, courseId: 'c1', target })
  await assert.rejects(w.service.disconnect(ana), /not now/)
  assert.deepEqual([w.posts.docs.length, w.links.docs.length], [3, 1])
  fails = false
  assert.equal((await w.service.disconnect(ana)).posts, 2)
  assert.deepEqual(seen, [['s1', 'course'], 3, 1])
})

// ---------- every surface ----------

test('classroom.* on the registry: tool-only education tools, connect only from the app, the same answer for a person and their token', async () => {
  const registry = createAppRegistry({ deps: { loadUser: async (id) => ({ _id: id }), appOrigin: () => 'https://app.example' } })
  const ids = registry.list().filter((a) => a.id.startsWith('classroom.'))
  assert.deepEqual(ids.map((a) => a.id), ['classroom.status', 'classroom.connect', 'classroom.courses', 'classroom.importClass', 'classroom.post', 'classroom.posts', 'classroom.sendGrades', 'classroom.disconnect'])
  for (const action of ids) assert.equal(action.toolset, 'education', action.id)
  const connect = ids.find((a) => a.id === 'classroom.connect')
  assert.equal(connect.mounts.http, null)
  assert.deepEqual(connect.principals, ['person'])
  for (const id of ['classroom.post', 'classroom.sendGrades', 'classroom.disconnect']) assert.equal(ids.find((a) => a.id === id).confirm, true, id)

  setClassroomService(null)
  const off = await registry.run({ kind: 'agent', userId: 'ana', tokenId: 't', scopes: ['slates:read'] }, 'classroom.status', {})
  assert.equal((off.body ?? off).available, false)
  await assert.rejects(registry.run(ana, 'classroom.courses', {}), (error) => error.code === 'not_configured')

  const w = world({ scopes: [CLASSES, COURSEWORK] })
  setClassroomService(w.service)
  try {
    await w.posts.insertOne({ _id: 'p1', userId: 'ana', courseId: 'c1', courseWorkId: 'w1', kind: 'slate', target: 's1', title: 'Map', createdAt: new Date(0) })
    const strip = (r) => { const { mode: _m, ...rest } = r.body ?? r; return rest }
    const viaToken = strip(await registry.run({ kind: 'agent', userId: 'ana', tokenId: 't', scopes: ['slates:read'] }, 'classroom.posts', {}))
    const viaPage = strip(await registry.run(ana, 'classroom.posts', {}))
    assert.deepEqual(viaToken, viaPage)
    assert.equal(viaToken.posts[0].shareId, 's1')
    // a Google refusal keeps its own code on every surface
    await assert.rejects(registry.run(ana, 'classroom.importClass', { courseId: 'c1' }), (error) => error.code === 'needs_consent' && error.status === 409)
  } finally {
    setClassroomService(null)
  }
})

test('classroom.post: a slate without a link students can open is refused before Google is asked', async () => {
  const slate = { _id: 'sl1', shareId: 's1', options: { name: 'Map', isPrivate: true } }
  const registry = createAppRegistry({ deps: { loadUser: async (id) => ({ _id: id }), appOrigin: () => 'https://app.example', authorizeTokenForSlate: async () => ({ slate, authorized: true, access: { canEdit: true } }) } })
  const w = world({ scopes: [CLASSES, COURSEWORK] })
  setClassroomService(w.service)
  setClassroomLinks({ slateGrant: async () => null, projectLinkKey: async () => null })
  try {
    await assert.rejects(registry.run(ana, 'classroom.post', { courseId: 'c1', kind: 'slate', shareId: 's1' }), (error) => error.code === 'needs_link')
    assert.equal(w.stub.made.length, 0)
    slate.options = { name: 'Map', isUnlisted: true }
    setClassroomLinks({ slateGrant: async () => ({ type: 'unlisted', accessKey: 'abcd1234' }), projectLinkKey: async () => null })
    const out = await registry.run(ana, 'classroom.post', { courseId: 'c1', kind: 'slate', shareId: 's1' })
    assert.equal((out.body ?? out).courseWorkId, 'w1')
    assert.equal(w.stub.made[0].materials[0].link.url, 'https://app.example/canvas/abcd1234')
  } finally {
    setClassroomService(null)
    setClassroomLinks(null)
    setClassroomRosterImporter(null)
  }
})

test('the Education tile shows only where Classroom is set up, and opens the Classroom page', () => {
  assert.equal(educationTiles({}).some((t) => t.id === 'edu:google-classroom'), false)
  const tile = educationTiles({ classroom: true }).find((t) => t.id === 'edu:google-classroom')
  assert.deepEqual(tile.action, { label: 'Open', kind: 'href', href: '/classroom' })
})
