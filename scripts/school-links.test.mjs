// A roster class follows its roster (server/roster): its age band comes from its students' grades at every sync, a
// class code is only for 13 and over, a class goes to its new teacher, and a school sign-in opens a staff account once
// its person linked the two. Every class here comes from a real OneRoster file.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CARDS_ONLY, createRosterService } from '../web/app/server/roster/service.mjs'
import { createSchoolSignIn } from '../web/app/server/roster/school-signin.mjs'
import { openState, sealState } from '../web/app/server/sso/oidc.mjs'
import { readOneRosterZip } from '../web/app/server/roster/oneroster-csv.mjs'
import { createProjectAccess } from '../web/app/server/projects/project-access.mjs'
import { createProjectsCore } from '../web/app/server/projects/core.mjs'
import { mayUseCode, NO_CODE_NOTE, schoolLink } from '../web/app/imports/ui/classes/school-signin.mjs'
import { memoryCollection } from './fixtures/roster/memory-store.mjs'
import { CLASSES, csv, sampleZip } from './fixtures/roster/oneroster-sample.mjs'

const admin = { kind: 'person', userId: 'district-admin' }
const as = (userId) => ({ kind: 'person', userId })
const app = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')

const USER = ['sourcedId', 'status', 'dateLastModified', 'enabledUser', 'orgSourcedIds', 'role', 'username', 'userIds', 'givenName', 'familyName', 'middleName', 'identifier', 'email', 'sms', 'phone', 'agentSourcedIds', 'grades', 'password']
const NAMES = { t1: 'Jordan', t2: 'Sam', t3: 'Robin', u1: 'Maya', u2: 'Noah', u3: 'Zoe' }
/** A OneRoster file of one class, Biology: its students by grade, its teacher and its co-teachers. */
function file({ grades = { u1: '09', u2: '10' }, teacher = 't1', co = [], emails = true } = {}) {
  const staff = [...new Set([teacher, ...co])]
  const user = (id, role, grade = '') => [id, 'active', '2026-08-01T00:00:00Z', 'true', 's2', role, id, '', NAMES[id], 'Lee', '', id, role === 'teacher' && emails ? `${id}@mvsd.example` : '', '', '', '', grade, '']
  const seat = (id, role, primary) => [`e-${id}`, 'active', '', 'k-bio-3', 's2', id, role, String(primary), '', '']
  return sampleZip({ overrides: {
    'users.csv': csv([USER, ...staff.map((id) => user(id, 'teacher')), ...Object.entries(grades).map(([id, grade]) => user(id, 'student', grade))]),
    'classes.csv': CLASSES.split('\r\n').filter((line, i) => i === 0 || line.startsWith('k-bio-3')).join('\r\n'),
    'enrollments.csv': csv([['sourcedId', 'status', 'dateLastModified', 'classSourcedId', 'schoolSourcedId', 'userSourcedId', 'role', 'primary', 'beginDate', 'endDate'],
      seat(teacher, 'teacher', true), ...co.map((id) => seat(id, 'teacher', false)), ...Object.keys(grades).map((id) => seat(id, 'student', false))]),
  } })
}

async function district(first, { mail = true } = {}) {
  let ids = 0
  const stores = Object.fromEntries(['users', 'organizations', 'permissions', 'projects', 'projectAccess', 'slates', 'connections', 'identities', 'classes', 'runs'].map((name) => [name, memoryCollection()]))
  const lost = []
  const logged = []
  const access = createProjectAccess({ projects: stores.projects, projectAccess: stores.projectAccess, users: stores.users, isTeamAdmin: async (userId, orgId) => Boolean(await stores.permissions.findOne({ userId, orgId, claimId: 'admin-claim' })) })
  const core = createProjectsCore({ stores, access, newId: () => `p${(ids += 1)}`, hooks: { deleted: [], holds: [], accessLost: [(row) => lost.push(row)] } })
  const io = {
    newId: () => `id${(ids += 1)}`, now: () => Date.parse('2026-09-01T12:00:00Z'), audit: async () => {}, log: (line) => logged.push(line), codeKey: 'test-code-key', adminClaim: 'admin-claim',
    origin: () => 'https://app.example.test', isServerAdmin: async (userId) => userId === admin.userId, endSessions: async () => {}, sendsMail: () => mail,
    async createAccount({ first, last, email, classroom }) {
      const _id = `acct${(ids += 1)}`
      await stores.users.insertOne({ _id, profile: { firstName: first, lastName: last }, emails: email ? [{ address: email, verified: false }] : [], createdByRoster: true, ...(classroom && { classroom }) })
      return _id
    },
    handOverProject: (projectId, to) => core.handOver(projectId, to),
    readers: { csv: (bytes) => readOneRosterZip(bytes) },
  }
  const service = createRosterService({ stores, io })
  await stores.users.insertOne({ _id: admin.userId, profile: {}, emails: [] })
  const w = { stores, io, service, access, lost, logged }
  w.row = (externalId) => stores.identities.findOne({ externalId })
  w.bio = () => stores.classes.findOne({ externalId: 'k-bio-3' })
  w.role = async (externalId) => access.roleFor(await stores.users.findOne({ _id: (await w.row(externalId)).userId }), (await w.bio()).projectId)
  w.confirm = async (externalId) => stores.users.updateOne({ _id: (await w.row(externalId)).userId }, { $set: { 'emails.0.verified': true } })
  w.import = (options) => service.importCsv(admin, { bytes: file(options), connectionId: w.connectionId })
  w.connectionId = (await service.importCsv(admin, { bytes: file(first), scope: 'district', name: 'Example District' })).connectionId
  w.who = async (externalId) => ({ source: 'csv', districtId: (await stores.connections.findOne({ _id: w.connectionId })).districtId, externalId, types: ['teacher'] })
  return w
}

for (const [name, grades, band] of [
  ['13 and over', { u1: '09', u2: '12' }, '13-17'],
  ['under 13', { u1: '05', u2: '06' }, 'under13'],
  ['mixed', { u1: '09', u2: '07' }, 'under13'],
  ['one missing grade', { u1: '09', u2: '' }, 'unknown'],
  ['one unclear grade', { u1: '09', u2: 'Other' }, 'unknown'],
]) {
  test(`an imported class, ${name}: band ${band}, and a class code ${band === '13-17' ? 'works' : 'is not offered'}`, async () => {
    const w = await district({ grades })
    const bio = await w.bio()
    assert.equal(bio.ageBand, band)
    const teacher = as(bio.teacherUserId)
    assert.equal(mayUseCode((await w.service.classView(teacher, bio._id)).ageBand), band === '13-17')
    if (band !== '13-17') {
      await assert.rejects(w.service.rotateCode(teacher, bio._id), { status: 409, code: 'cards_only', message: CARDS_ONLY })
      assert.equal((await w.bio()).codeHash, undefined)
      assert.equal((await w.service.cards(teacher, bio._id)).cards.length, 2, 'cards work')
      return
    }
    const { code } = await w.service.rotateCode(teacher, bio._id)
    const seen = await w.service.lookupCode(code)
    assert.deepEqual([seen.card, seen.names.map((n) => n.studentId).sort()], [false, ['u1', 'u2']])
    assert.equal((await w.service.claimSeat({ code, studentId: 'u1' })).userId, (await w.row('u1')).userId)
  })
}

test('a class that changes band at a sync: under 13, its code stops for good; 13 and over again, a new one is made', async () => {
  const w = await district()
  const teacher = as((await w.bio()).teacherUserId)
  const { code, link } = await w.service.rotateCode(teacher, (await w.bio())._id)
  await w.import({ grades: { u1: '09', u2: '10', u3: '07' } })
  assert.equal((await w.bio()).ageBand, 'under13')
  const stopped = async () => {
    await assert.rejects(w.service.lookupCode(code), { code: 'not_found' })
    await assert.rejects(w.service.claimSeat({ code, studentId: 'u1' }), { code: 'not_found' })
    await assert.rejects(w.service.claimSeat({ code, secret: link.split('#k=')[1], studentId: 'u1' }), { code: 'not_found' })
  }
  await stopped()
  await w.import({ grades: { u1: '09', u2: '10' } })
  assert.equal((await w.bio()).ageBand, '13-17')
  await stopped()
  assert.equal((await w.service.lookupCode((await w.service.rotateCode(teacher, (await w.bio())._id)).code)).card, false)
  // the same students, one of them with no grade now
  await w.import({ grades: { u1: '09', u2: '' } })
  assert.equal((await w.bio()).ageBand, 'unknown')
  await assert.rejects(w.service.rotateCode(teacher, (await w.bio())._id), { code: 'cards_only' })
})

test('a class imported before it had a band gets one from the daily sweep', async () => {
  const w = await district()
  await w.stores.classes.updateOne({ externalId: 'k-bio-3' }, { $unset: { ageBand: '' } })
  await w.service.sweep()
  assert.equal((await w.bio()).ageBand, '13-17')
})

test('the Classes page: no class code button for a class of cards, and the words that say why', () => {
  assert.deepEqual(['13-17', 'adult', 'under13', 'unknown', null, undefined].map(mayUseCode), [true, true, false, false, false, false])
  const page = app('imports/ui/pages/Classes.jsx')
  assert.match(page, /\{mayUseCode\(detail\.ageBand\) && <Button [^\n]*classes\.rotateCode/)
  assert.match(page, /\{!mayUseCode\(detail\.ageBand\) && <Typography [^\n]*\{NO_CODE_NOTE\}/)
  assert.match(NO_CODE_NOTE, /sign-in cards/)
})

test('a sync that names another teacher: the class, its students and its work go to them', async () => {
  const w = await district({ teacher: 't1' })
  const before = await w.bio()
  const slate = (row) => w.stores.slates.insertOne({ projectId: before.projectId, orgId: before.orgId, sharingRevision: 0, ...row })
  await slate({ _id: 's-maya', userId: (await w.row('u1')).userId })
  await slate({ _id: 's-teacher', userId: before.teacherUserId })
  await w.stores.projectAccess.insertOne({ _id: 'team', projectId: before.projectId, kind: 'team', userId: null, orgId: before.orgId, role: 'viewer' })
  // Maya was made an editor by hand
  await w.stores.projectAccess.updateOne({ userId: (await w.row('u1')).userId }, { $set: { role: 'editor' } })
  const { code } = await w.service.rotateCode(as(before.teacherUserId), before._id)
  await w.import({ teacher: 't2' })
  const after = await w.bio()
  const next = (await w.row('t2')).userId
  assert.deepEqual([after.teacherUserId, after.projectId], [next, before.projectId])
  assert.notEqual(after.orgId, before.orgId)
  const project = await w.stores.projects.findOne({ _id: before.projectId })
  assert.deepEqual([project.ownerId, project.orgId], [next, after.orgId])
  assert.deepEqual([await w.role('t2'), await w.role('t1'), await w.role('u1'), await w.role('u2')], ['owner', null, 'editor', 'viewer'])
  // the students are in the new teacher's team and out of the old one's
  const teams = async (id) => (await w.stores.users.findOne({ _id: (await w.row(id)).userId })).teams.filter((m) => !m.disabled).map((m) => m.orgId)
  for (const id of ['u1', 'u2']) assert.deepEqual(await teams(id), [after.orgId])
  // the class's work is the new team's; the teacher before keeps their own slate
  assert.equal((await w.stores.slates.findOne({ _id: 's-maya' })).orgId, after.orgId)
  assert.deepEqual((({ orgId, userId }) => [orgId, userId])(await w.stores.slates.findOne({ _id: 's-teacher' })), [before.orgId, before.teacherUserId])
  assert.equal(await w.stores.projectAccess.findOne({ _id: 'team' }), null)
  assert.deepEqual(w.lost.map((row) => row.userId || row.orgId), [before.teacherUserId, before.orgId])
  await assert.rejects(w.service.cards(as(before.teacherUserId), before._id), { code: 'not_found' })
  assert.equal((await w.service.cards(as(next), before._id)).cards.length, 2)
  await assert.rejects(w.service.lookupCode(code), { code: 'not_found' }, 'the class code was the teacher before\'s')
  // the same file again changes nothing
  const settled = [w.stores.projects.all(), w.stores.projectAccess.all(), w.stores.users.all(), w.stores.classes.all()]
  await w.import({ teacher: 't2' })
  assert.deepEqual([w.stores.projects.all(), w.stores.projectAccess.all().map(({ granted, ...row }) => row), w.stores.users.all(), w.stores.classes.all()], [settled[0], settled[1].map(({ granted, ...row }) => row), settled[2], settled[3]])
  assert.deepEqual(w.logged, [])
})

test('teacher and co-teacher change places: the class goes over and the teacher before edits it', async () => {
  const w = await district({ teacher: 't1', co: ['t2'] })
  await w.import({ teacher: 't2', co: ['t1'] })
  assert.equal((await w.bio()).teacherUserId, (await w.row('t2')).userId)
  assert.deepEqual([await w.role('t2'), await w.role('t1'), await w.role('u1')], ['owner', 'editor', 'viewer'])
})

test('a hand-over that failed half way is finished by the next sync', async () => {
  const w = await district({ teacher: 't1' })
  const real = w.stores.classes.updateOne
  w.stores.classes.updateOne = async (selector, update, options) => { if (update.$set?.teacherUserId) throw new Error('lost connection'); return real(selector, update, options) }
  await w.import({ teacher: 't2' })
  assert.equal(w.logged.length, 1)
  w.stores.classes.updateOne = real
  await w.import({ teacher: 't2' })
  assert.equal((await w.bio()).teacherUserId, (await w.row('t2')).userId)
  assert.deepEqual([await w.role('t2'), await w.role('t1'), await w.role('u1')], ['owner', null, 'viewer'])
})

test('a new teacher who has an account of their own gets the class when they link their school', async () => {
  const w = await district({ teacher: 't1' })
  await w.stores.users.insertOne({ _id: 'own', profile: {}, emails: [{ address: 't2@mvsd.example', verified: true }] })
  await w.import({ teacher: 't2' })
  const before = (await w.row('t1')).userId
  assert.equal((await w.bio()).teacherUserId, before, 'it waits where it is')
  await w.service.linkAccount(as('own'), await w.who('t2'))
  assert.equal((await w.bio()).teacherUserId, 'own')
  assert.equal(await w.role('t1'), null)
})

test('a past-term class stays with the teacher who had it', async () => {
  const w = await district({ teacher: 't1' })
  await w.stores.classes.updateOne({ externalId: 'k-bio-3' }, { $set: { readOnly: true } })
  await w.import({ teacher: 't2' })
  assert.equal((await w.bio()).teacherUserId, (await w.row('t1')).userId)
})

test('a school sign-in to a staff account: linked once with a confirmed address, then it opens by itself', async () => {
  const w = await district()
  const who = await w.who('t1')
  const { userId } = await w.row('t1')
  await assert.rejects(w.service.signInRostered(who), { status: 409, code: 'link_account' })
  assert.equal((await w.row('t1')).claimedAt, undefined)
  await assert.rejects(w.service.linkAccount(as(userId), who), { status: 403, code: 'confirm_address' })
  await w.confirm('t1')
  await assert.rejects(w.service.signInRostered(who), { code: 'link_account' }, 'confirmed, and not linked yet')
  assert.deepEqual(await w.service.schoolOf(who), { name: 'Example District' })
  assert.equal(await w.service.schoolOf({ ...who, externalId: 'u1' }), null, 'nothing for a student to link')
  assert.equal((await w.service.linkAccount(as(userId), who)).userId, userId)
  assert.equal((await w.service.signInRostered(who)).userId, userId)
})

test('nobody is locked out: an account with no address, or a server that sends no mail, opens as it did', async () => {
  const none = await district({ emails: false })
  assert.equal((await none.service.signInRostered(await none.who('t1'))).userId, (await none.row('t1')).userId)
  const quiet = await district({}, { mail: false })
  assert.equal((await quiet.service.signInRostered(await quiet.who('t1'))).userId, (await quiet.row('t1')).userId)
  await quiet.confirm('t1')
  await assert.rejects(quiet.service.signInRostered(await quiet.who('t1')), { code: 'link_account' }, 'an address someone confirmed is theirs to link')
  // a student signs in from the portal as before
  const w = await district()
  assert.equal((await w.service.signInRostered({ ...(await w.who('u1')), types: ['student'] })).userId, (await w.row('u1')).userId)
})

test('a school link belongs to the browser that started the sign-in, and never goes in an address', async () => {
  let clock = Date.now()
  const flow = createSchoolSignIn({
    apps: async () => ({ classlink: { clientId: 'cid', clientSecret: 'sec' } }), origin: () => 'https://app.example.test', now: () => clock,
    fetch: async (url) => Response.json(String(url).includes('token') ? { access_token: 'at' } : { UserId: 1, TenantId: 7, SourcedId: 't1', Role: 'Teacher', Email: 't1@mvsd.example' }),
    sealState: (data) => sealState('key', data), openState: (text) => openState('key', text, clock),
    rosters: { signInRostered: async () => { throw Object.assign(new Error('link'), { code: 'link_account' }) } }, issueTicket: async () => assert.fail('no ticket'),
  })
  assert.deepEqual(await flow.callback('classlink', { query: { code: 'c1' } }), { restart: true })
  const { url, cookie } = await flow.start('classlink')
  const state = new URL(url).searchParams.get('state')
  await assert.rejects(flow.callback('classlink', { query: { code: 'c2', state } }), { code: 'bad_state' })
  const { link } = await flow.callback('classlink', { query: { code: 'c3', state }, cookie })
  assert.equal(flow.openLink(link).externalId, 't1')
  clock += 11 * 60_000
  assert.equal(flow.openLink(link), null, 'ten minutes')
  const server = app('server/roster/meteor.js')
  assert.match(server, /if \(done\.link\) return redirect\(res, '\/classes\/signed-in#link=1', null, done\.link\)/)
  assert.match(server, /linkCookie = \(value\) => `[^`]*Path=\$\{LINK_PATH\};[^`]*HttpOnly; Secure; SameSite=Lax`/)
  assert.match(server, /openLink\(cookieOf\(req, LINK_COOKIE\)\)/)
  assert.doesNotMatch(server, /'classes\.linkSchool'/)
})

test('the page asks the server about the link with its own login token, and says what went wrong', async () => {
  const asked = []
  const answer = (status, body) => async (url, init) => { asked.push([url, init.method, init.headers['X-Slatebox-Login-Token']]); return Response.json(body, { status }) }
  assert.deepEqual(await schoolLink('GET', 'tok', answer(200, { school: 'Example District' })), { school: 'Example District' })
  await assert.rejects(schoolLink('POST', 'tok', answer(403, { error: 'Confirm your school address first.' })), { status: 403, message: 'Confirm your school address first.' })
  assert.deepEqual(asked, [['/oauth/school-link', 'GET', 'tok'], ['/oauth/school-link', 'POST', 'tok']])
})
