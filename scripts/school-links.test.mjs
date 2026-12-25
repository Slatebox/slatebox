// A roster class follows its roster (server/roster): its age band comes from its students' grades at every sync, a
// class code is only for 13 and over, a class goes to its new teacher once they linked their account, and a school sign-in
// opens an account of one's own once its person linked the two. Every class here comes from a real OneRoster file.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ACCOUNT_GONE, CARDS_ONLY, createRosterService, TEAMS_FULL } from '../web/app/server/roster/service.mjs'
import { createSchoolSignIn } from '../web/app/server/roster/school-signin.mjs'
import { openState, sealState } from '../web/app/server/sso/oidc.mjs'
import { readOneRosterZip } from '../web/app/server/roster/oneroster-csv.mjs'
import { createProjectAccess } from '../web/app/server/projects/project-access.mjs'
import { createProjectsCore } from '../web/app/server/projects/core.mjs'
import { mayUseCode, NO_CODE_NOTE, noCodeNote, schoolLink, movedNote, SCHOOL_AGES, schoolAgesNote, teachersFullNote } from '../web/app/imports/ui/classes/school-signin.mjs'
import { schoolsBand } from '../web/app/server/roster/age-band.mjs'
import { describeEntry } from '../web/app/server/audit/events.mjs'
import { byName, memoryCollection } from './fixtures/roster/memory-store.mjs'
import { CLASSES, csv, sampleZip } from './fixtures/roster/oneroster-sample.mjs'

const admin = { kind: 'person', userId: 'district-admin' }
const as = (userId) => ({ kind: 'person', userId })
const app = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')

const USER = ['sourcedId', 'status', 'dateLastModified', 'enabledUser', 'orgSourcedIds', 'role', 'username', 'userIds', 'givenName', 'familyName', 'middleName', 'identifier', 'email', 'sms', 'phone', 'agentSourcedIds', 'grades', 'password']
const NAMES = { t1: 'Jordan', t2: 'Sam', t3: 'Robin', u1: 'Maya', u2: 'Noah', u3: 'Zoe' }
/** A OneRoster file of one class, Biology: its students by grade, its teacher and its co-teachers. */
function file({ grades = { u1: '09', u2: '10' }, teacher = 't1', co = [], emails = true, address = {}, listed = [] } = {}) {
  const staff = [...new Set([teacher, ...co])]
  const user = (id, role, grade = '') => [id, 'active', '2026-08-01T00:00:00Z', 'true', 's2', role, id, '', NAMES[id], 'Lee', '', id, role === 'teacher' && emails ? address[id] || `${id}@mvsd.example` : '', '', '', '', grade, '']
  const seat = (id, role, primary) => [`e-${id}`, 'active', '', 'k-bio-3', 's2', id, role, String(primary), '', '']
  return sampleZip({ overrides: {
    'users.csv': csv([USER, ...staff.map((id) => user(id, 'teacher')), ...listed.map((id) => user(id, 'student', '09')), ...Object.entries(grades).map(([id, grade]) => user(id, 'student', grade))]),
    'classes.csv': CLASSES.split('\r\n').filter((line, i) => i === 0 || line.startsWith('k-bio-3')).join('\r\n'),
    'enrollments.csv': csv([['sourcedId', 'status', 'dateLastModified', 'classSourcedId', 'schoolSourcedId', 'userSourcedId', 'role', 'primary', 'beginDate', 'endDate'],
      seat(teacher, 'teacher', true), ...co.map((id) => seat(id, 'teacher', false)), ...[...listed, ...Object.keys(grades)].map((id) => seat(id, 'student', false))]),
  } })
}

async function district(first, { mail = true } = {}) {
  let ids = 0
  const stores = Object.fromEntries(['users', 'organizations', 'permissions', 'projects', 'projectAccess', 'slates', 'connections', 'identities', 'classes', 'runs', 'slateTrash'].map((name) => [name, memoryCollection()]))
  const lost = []
  const logged = []
  const audit = []
  const access = createProjectAccess({ projects: stores.projects, projectAccess: stores.projectAccess, users: stores.users, isTeamAdmin: async (userId, orgId) => Boolean(await stores.permissions.findOne({ userId, orgId, claimId: 'admin-claim' })) })
  const core = createProjectsCore({ stores, access, newId: () => `p${(ids += 1)}`, hooks: { deleted: [], holds: [], accessLost: [(row) => lost.push(row)] } })
  const io = {
    newId: () => `id${(ids += 1)}`, now: () => Date.parse('2026-09-01T12:00:00Z'), audit: async (entry) => { audit.push(entry) }, log: (line) => logged.push(line), codeKey: 'test-code-key', adminClaim: 'admin-claim',
    origin: () => 'https://app.example.test', isServerAdmin: async (userId) => userId === admin.userId, endSessions: async () => {}, endNamedAccess: async () => {}, membershipStarting: async () => {}, sendsMail: () => mail,
    async createAccount({ first, last, email, classroom }) {
      const _id = `acct${(ids += 1)}`
      await stores.users.insertOne({ _id, profile: { firstName: first, lastName: last }, emails: email ? [{ address: email, verified: false }] : [], createdByRoster: true, ...(classroom && { classroom }) })
      return _id
    },
    handOverProject: async (projectId, to) => core.handOver(projectId, to),
    readers: { csv: (bytes) => readOneRosterZip(bytes) },
  }
  const service = createRosterService({ stores: { collection: byName(), ...stores }, io })
  await stores.users.insertOne({ _id: admin.userId, profile: {}, emails: [] })
  const w = { stores, io, service, access, core, lost, logged, audit }
  w.row = (externalId) => stores.identities.findOne({ externalId })
  w.bio = () => stores.classes.findOne({ externalId: 'k-bio-3' })
  w.role = async (externalId) => access.roleFor(await stores.users.findOne({ _id: (await w.row(externalId)).userId }), (await w.bio()).projectId)
  w.confirm = async (externalId) => stores.users.updateOne({ _id: (await w.row(externalId)).userId }, { $set: { 'emails.0.verified': true } })
  w.import = (options) => service.importCsv(admin, { bytes: file(options), connectionId: w.connectionId })
  w.sign = async (externalId, types = ['teacher']) => service.signInRostered({ ...(await w.who(externalId)), types })
  // the first school sign-in: it makes the account, the emailed link confirms its address, and they link it
  w.link = async (externalId) => {
    await assert.rejects(w.sign(externalId), { code: 'link_account' })
    await w.confirm(externalId)
    return service.linkAccount(as((await w.row(externalId)).userId), await w.who(externalId))
  }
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
  assert.match(page, /\{!mayUseCode\(detail\.ageBand\) && <Typography [^\n]*\{noCodeNote\(detail\)\}/)
  assert.equal(noCodeNote({ studentCount: 2 }), NO_CODE_NOTE)
  assert.equal(noCodeNote({ studentCount: 0 }), 'No students yet. Class codes are for classes where every student is 13 or over.')
  assert.match(NO_CODE_NOTE, /sign-in cards/)
})

test('a sync that names another teacher: once they linked their account, the class, its students and its work go to them', async () => {
  const w = await district({ teacher: 't1' })
  const before = await w.bio()
  const slate = (row) => w.stores.slates.insertOne({ projectId: before.projectId, orgId: before.orgId, sharingRevision: 0, ...row })
  await slate({ _id: 's-maya', userId: (await w.row('u1')).userId })
  await slate({ _id: 's-teacher', userId: before.teacherUserId })
  // in the trash: one of Maya's, one of the teacher's
  // (a restore puts back the slate as it was kept, trash/core.mjs: its team is the one in .slate)
  const trashed = async (_id, userId, projectId) => w.stores.slateTrash.insertOne({ _id, shareId: _id, userId, projectId, orgId: before.orgId, slate: { _id, shareId: _id, userId, projectId, orgId: before.orgId } })
  await trashed('t-maya', (await w.row('u1')).userId, before.projectId)
  await trashed('t-teacher', before.teacherUserId, before.projectId)
  // Maya's own work in the teacher's team outside the class project, kept and in the trash
  await slate({ _id: 's-maya-own', userId: (await w.row('u1')).userId, projectId: null })
  await trashed('t-maya-own', (await w.row('u1')).userId, null)
  // and her work in another class's project: it moves with that class (its own hand-over), never with this one
  await slate({ _id: 's-maya-geo', userId: (await w.row('u1')).userId, projectId: 'geology-project' })
  await trashed('t-maya-geo', (await w.row('u1')).userId, 'geology-project')
  const trashTeam = async (id) => {
    const row = await w.stores.slateTrash.findOne({ _id: id })
    assert.equal(row.slate.orgId, row.orgId, `${id}: the slate a restore puts back is in the row's team`)
    return row.orgId
  }
  await w.stores.projectAccess.insertOne({ _id: 'team', projectId: before.projectId, kind: 'team', userId: null, orgId: before.orgId, role: 'viewer' })
  // Maya was made an editor by hand
  await w.stores.projectAccess.updateOne({ userId: (await w.row('u1')).userId }, { $set: { role: 'editor' } })
  const { code } = await w.service.rotateCode(as(before.teacherUserId), before._id)
  await w.import({ teacher: 't2' })
  // its teacher is off the roster: it waits for t2 where it is, and its code stops
  const held = await w.bio()
  assert.deepEqual([held.teacherUserId, held.teacherLeft, held.orgId, held.codeHash], [before.teacherUserId, before.teacherUserId, before.orgId, undefined])
  await assert.rejects(w.service.lookupCode(code), { code: 'not_found' }, 'the class code was the teacher before\'s')
  await assert.rejects(w.service.cards(as(before.teacherUserId), before._id), { code: 'not_found' })
  // nothing moves while it waits; the teacher's own slate in it is held (roster/held-slates.mjs), by the roster's holder
  assert.deepEqual([await trashTeam('t-maya'), await trashTeam('t-maya-own'), await trashTeam('t-teacher')], [before.orgId, before.orgId, before.orgId])
  assert.equal((await w.stores.slates.findOne({ _id: 's-maya-own' })).orgId, before.orgId)
  assert.equal((await w.stores.slates.findOne({ _id: 's-teacher' })).heldOwnerId, before.teacherUserId)
  await w.link('t2')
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
  // the class's work is the new team's, the teacher before's own slate in it too
  assert.equal((await w.stores.slates.findOne({ _id: 's-maya' })).orgId, after.orgId)
  // the teacher before is off the roster: their own slate in the class is held by its teacher now (roster/held-slates.mjs)
  assert.deepEqual((({ orgId, userId, heldOwnerId }) => [orgId, userId, heldOwnerId])(await w.stores.slates.findOne({ _id: 's-teacher' })), [after.orgId, after.teacherUserId, before.teacherUserId])
  assert.equal(await w.stores.projectAccess.findOne({ _id: 'team' }), null)
  assert.deepEqual(w.lost.map((row) => row.userId || row.orgId), [before.teacherUserId, before.orgId])
  assert.equal(after.teacherLeft, undefined)
  // the class's work goes with it; Maya's own outside any class stays where it is, hers (nobody else's to move:
  // roster/staff-reach.mjs keeps it from whoever has no right on her roster)
  assert.deepEqual([await trashTeam('t-maya'), await trashTeam('t-maya-own'), await trashTeam('t-teacher')], [after.orgId, before.orgId, after.orgId])
  assert.equal((await w.stores.slates.findOne({ _id: 's-maya-own' })).orgId, before.orgId)
  assert.deepEqual([(await w.stores.slates.findOne({ _id: 's-maya-geo' })).orgId, await trashTeam('t-maya-geo')], [before.orgId, before.orgId], 'another class\'s work stays for that class')
  assert.deepEqual(after.movedFrom.map((m) => m.userId), [before.teacherUserId], 'only the teacher before is told it moved')
  assert.deepEqual((await w.service.listClasses(admin)).moved, [])
  await assert.rejects(w.service.cards(as(before.teacherUserId), before._id), { code: 'not_found' })
  await assert.rejects(w.service.cards(admin, before._id), { code: 'not_found' })
  assert.equal((await w.service.cards(as(next), before._id)).cards.length, 2)
  // the same file again changes nothing
  const settled = [w.stores.projects.all(), w.stores.projectAccess.all(), w.stores.users.all(), w.stores.classes.all()]
  await w.import({ teacher: 't2' })
  assert.deepEqual([w.stores.projects.all(), w.stores.projectAccess.all().map(({ granted, ...row }) => row), w.stores.users.all(), w.stores.classes.all()], [settled[0], settled[1].map(({ granted, ...row }) => row), settled[2], settled[3]])
  assert.deepEqual(w.logged, [])
})

test('teacher and co-teacher change places: the class goes over and the teacher before edits it', async () => {
  const w = await district({ teacher: 't1', co: ['t2'] })
  await w.link('t2')
  await w.import({ teacher: 't2', co: ['t1'] })
  assert.equal((await w.bio()).teacherUserId, (await w.row('t2')).userId)
  assert.deepEqual([await w.role('t2'), await w.role('t1'), await w.role('u1')], ['owner', 'editor', 'viewer'])
})

test('a hand-over that failed half way is finished by the next sync', async () => {
  const w = await district({ teacher: 't1' })
  await w.import({ teacher: 't2' })
  const real = w.stores.classes.updateOne
  w.stores.classes.updateOne = async (selector, update, options) => { if (update.$set?.teacherUserId) throw new Error('lost connection'); return real(selector, update, options) }
  await w.link('t2')
  assert.equal(w.logged.length, 1)
  w.stores.classes.updateOne = real
  await w.import({ teacher: 't2' })
  assert.equal((await w.bio()).teacherUserId, (await w.row('t2')).userId)
  assert.deepEqual([await w.role('t2'), await w.role('t1'), await w.role('u1')], ['owner', null, 'viewer'])
})

test('a new teacher who has an account of their own gets the class when they link their school', async () => {
  const w = await district({ teacher: 't1' })
  await w.stores.users.insertOne({ _id: 'own', profile: {}, emails: [{ address: 't2@mvsd.example', verified: true }] })
  const t1 = (await w.bio()).teacherUserId
  await w.import({ teacher: 't2' })
  assert.equal((await w.bio()).teacherUserId, t1, 'it waits where it is')
  await w.service.linkAccount(as('own'), await w.who('t2'))
  assert.equal((await w.bio()).teacherUserId, 'own')
  assert.equal(await w.role('t1'), null)
})

test('a past-term class stays with the teacher who had it', async () => {
  const w = await district({ teacher: 't1' })
  // (a sync of a current term opens it again, reopenTerm: the new teacher links between syncs)
  await w.import({ teacher: 't2', co: ['t1'] })
  await w.stores.classes.updateOne({ externalId: 'k-bio-3' }, { $set: { readOnly: true } })
  await w.link('t2')
  const t1 = (await w.row('t1')).userId
  assert.equal((await w.bio()).teacherUserId, t1)
  // off the roster altogether, a past-term class is not theirs any more: it goes to the teacher the roster names
  await w.import({ teacher: 't2' })
  const row = await w.bio()
  // (this file's term is current, so the sync opens it again: the past-term move itself is in roster-departed-classes)
  assert.equal(row.teacherUserId, (await w.row('t2')).userId)
  assert.equal(await w.role('t1'), null)
  await assert.rejects(w.service.classView(as(t1), row._id), { code: 'not_found' })
  await assert.rejects(w.service.cards(as(t1), row._id), { code: 'not_found' })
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

test('a class waits for a new teacher who has not linked, or not signed in: with the teacher before, theirs while the roster lists them, nobody\'s once it does not', async () => {
  const w = await district({ teacher: 't1' })
  const before = await w.bio()
  await w.import({ teacher: 't2' })
  await w.import({ teacher: 't2' })
  // the teacher before is off the roster (only t2 is listed): it waits where it is, theirs no more, nor anyone's who
  // oversees the roster
  assert.equal((await w.bio()).teacherUserId, before.teacherUserId)
  assert.equal((await w.row('t2')).userId, null, 'a sync makes no account to give it to')
  await assert.rejects(w.service.cards(as(before.teacherUserId), before._id), { status: 404 })
  await assert.rejects(w.service.cards(admin, before._id), { status: 404 })
  // nor does one whose account the roster made already, until they link it
  const co = await district({ teacher: 't1', co: ['t2'] })
  assert.ok((await co.row('t2')).userId)
  await co.import({ teacher: 't2', co: ['t1'] })
  assert.equal((await co.bio()).teacherUserId, (await co.row('t1')).userId)
  // still on the roster (a co-teacher now), the teacher before keeps the class that waits, cards and all
  assert.equal((await co.service.cards(as((await co.row('t1')).userId), (await co.bio())._id)).cards.length, 2)
  await co.link('t2')
  assert.equal((await co.bio()).teacherUserId, (await co.row('t2')).userId)
  // an account turned off takes no class
  const off = await district({ teacher: 't1', co: ['t2'] })
  await off.link('t2')
  await off.stores.users.updateOne({ _id: (await off.row('t2')).userId }, { $set: { isDisabled: true } })
  const offBefore = (await off.bio()).teacherUserId
  await off.import({ teacher: 't2' })
  assert.equal((await off.bio()).teacherUserId, offBefore)
  // where no link is needed: at their first sign-in
  const none = await district({ teacher: 't1', emails: false })
  await none.import({ teacher: 't2', co: ['t1'], emails: false })
  assert.equal((await none.bio()).teacherUserId, (await none.row('t1')).userId)
  const { userId } = await none.sign('t2')
  assert.equal((await none.bio()).teacherUserId, userId)
  assert.deepEqual([await none.role('t2'), await none.role('t1')], ['owner', 'editor'])
})

test('a school portal opens no account of a person\'s own before they link it, whatever role their row has now', async () => {
  const w = await district({ teacher: 't1', co: ['t3'] })
  const { userId } = await w.row('t3')
  // the next file lists the co-teacher as a student; their row keeps their account
  await w.import({ teacher: 't1', listed: ['t3'] })
  assert.deepEqual([(await w.row('t3')).role, (await w.row('t3')).userId], ['student', userId])
  await assert.rejects(w.sign('t3', ['student']), { status: 409, code: 'link_account' })
  assert.equal(await w.service.opensFromPortal(userId), false)
  assert.equal((await w.row('t3')).claimedAt, undefined)
  // they may link it: signed in to it, with an address confirmed
  const who = await w.who('t3')
  assert.deepEqual(await w.service.schoolOf(who), { name: 'Example District' })
  await assert.rejects(w.service.linkAccount(as(userId), who), { code: 'confirm_address' })
  await w.confirm('t3')
  await w.stores.users.insertOne({ _id: 'someone', profile: {}, emails: [{ address: 'someone@example.test', verified: true }] })
  await assert.rejects(w.service.linkAccount(as('someone'), who), { status: 409, code: 'linked' })
  assert.equal((await w.service.linkAccount(as(userId), who)).userId, userId)
  assert.equal((await w.sign('t3', ['student'])).userId, userId)
  assert.equal(await w.service.opensFromPortal(userId), true)
  // an account the roster did not make needs the link with no address and no mail too
  const quiet = await district({ emails: false }, { mail: false })
  await quiet.stores.users.insertOne({ _id: 'own', profile: {}, emails: [] })
  await quiet.stores.identities.updateOne({ externalId: 't1' }, { $set: { userId: 'own', createdByRoster: false } })
  await assert.rejects(quiet.sign('t1'), { code: 'link_account' })
  // a student account the roster made opens
  assert.equal(await w.service.opensFromPortal((await w.row('u1')).userId), true)
})

test('a corrected address: the account that holds it takes over the row and its classes, and the one made before is kept with its slates', async () => {
  const w = await district({ teacher: 't1', co: ['t3'], address: { t1: 'wrong@mvsd.example' } })
  const made = (await w.row('t1')).userId
  const before = await w.bio()
  await w.stores.slates.insertOne({ _id: 's-made', userId: made, projectId: before.projectId, orgId: before.orgId, sharingRevision: 0 })
  await w.stores.users.insertOne({ _id: 'own', profile: { firstName: 'Jordan' }, emails: [{ address: 't1@mvsd.example', verified: false }] })
  const who = await w.who('t1')
  await assert.rejects(w.service.linkAccount(as('own'), who), { code: 'wrong_account' }, 'not the roster\'s address yet')
  await w.import({ teacher: 't1', co: ['t3'] })
  await assert.rejects(w.service.linkAccount(as('own'), who), { code: 'confirm_address' })
  await w.stores.users.updateOne({ _id: 'own' }, { $set: { 'emails.0.verified': true } })
  // a past-term class of theirs goes along
  await w.stores.projects.insertOne({ _id: 'old', rootId: 'old', parentId: null, ownerId: made, orgId: before.orgId, name: 'Old', sharingRevision: 0 })
  await w.stores.classes.insertOne({ _id: 'c-old', connectionId: w.connectionId, externalId: 'k-old', primaryTeacherId: 't1', coTeacherIds: [], studentIds: [], projectId: 'old', orgId: before.orgId, teacherUserId: made, readOnly: true, archivedAt: null })
  assert.equal((await w.service.linkAccount(as('own'), who)).userId, 'own')
  assert.deepEqual([(await w.row('t1')).userId, (await w.bio()).teacherUserId, (await w.stores.classes.findOne({ _id: 'c-old' })).teacherUserId], ['own', 'own', 'own'])
  for (const id of [before.projectId, 'old']) assert.equal((await w.stores.projects.findOne({ _id: id })).ownerId, 'own')
  assert.deepEqual([await w.role('t1'), await w.role('t3'), await w.role('u1')], ['owner', 'editor', 'viewer'])
  // nothing deleted, nothing merged
  assert.ok(await w.stores.users.findOne({ _id: made }))
  assert.deepEqual((({ userId, orgId }) => [userId, orgId])(await w.stores.slates.findOne({ _id: 's-made' })), [made, before.orgId])
  const entry = w.audit.find((row) => row.action === 'roster.linked')
  assert.deepEqual([entry.actor.userId, entry.details.count], ['own', 2])
  assert.match(describeEntry(entry), /^linked their account to Example District, and 2 classes came to it from the account the roster made for them\. That account keeps its slates$/)
  assert.equal((await w.row('t1')).takenFrom, undefined)
  // linked: nobody else takes it over
  await w.stores.users.insertOne({ _id: 'other', profile: {}, emails: [{ address: 'new@mvsd.example', verified: true }] })
  await w.import({ teacher: 't1', co: ['t3'], address: { t1: 'new@mvsd.example' } })
  await assert.rejects(w.service.linkAccount(as('other'), who), { status: 409, code: 'linked' })
  assert.deepEqual(w.logged, [])
})

test('an account that takes over a co-teacher\'s row has the place in the class, and a take-over that stopped is finished by the next sync', async () => {
  const w = await district({ teacher: 't1', co: ['t3'], address: { t3: 'wrong@mvsd.example' } })
  const made = (await w.row('t3')).userId
  await w.stores.users.insertOne({ _id: 'own', profile: {}, emails: [{ address: 't3@mvsd.example', verified: true }] })
  await w.import({ teacher: 't1', co: ['t3'] })
  const real = w.stores.projectAccess.deleteOne
  w.stores.projectAccess.deleteOne = async () => { throw new Error('lost connection') }
  await w.service.linkAccount(as('own'), await w.who('t3'))
  assert.equal(w.logged.length, 1)
  w.stores.projectAccess.deleteOne = real
  await w.import({ teacher: 't1', co: ['t3'] })
  const roleOf = async (userId) => w.access.roleFor(await w.stores.users.findOne({ _id: userId }), (await w.bio()).projectId)
  assert.deepEqual([await roleOf('own'), await roleOf(made)], ['editor', null])
  const { orgId } = await w.bio()
  assert.ok(!(await w.stores.users.findOne({ _id: made })).teams.some((m) => m.orgId === orgId && !m.disabled))
})

for (const stop of ['the project', 'the students', 'the class row']) {
  test(`a hand-over that stopped after ${stop}, and was reversed meanwhile, is put back by the next sync`, async () => {
    const w = await district({ teacher: 't1' })
    const before = await w.bio()
    await w.import({ teacher: 't2' })
    // (the students join the new team before the project moves, giveClass: after it, each leaves the team before)
    const broken = { 'the project': [w.stores.users, 0], 'the students': [w.stores.users, 1], 'the class row': [w.stores.classes, 0] }[stop]
    const real = broken[0].updateOne
    let moved = false
    let left = broken[1]
    const give = w.io.handOverProject
    w.io.handOverProject = async (...args) => { const out = await give(...args); moved = true; return out }
    broken[0].updateOne = async (...args) => { if (moved && (left -= 1) < 0) throw new Error('lost connection'); return real(...args) }
    await w.link('t2')
    assert.equal(w.logged.length, 1)
    assert.equal((await w.stores.projects.findOne({ _id: before.projectId })).ownerId, (await w.row('t2')).userId)
    broken[0].updateOne = real
    // t1 again, who never linked: they have the class already
    await w.import({ teacher: 't1' })
    const after = await w.bio()
    assert.deepEqual([after.teacherUserId, after.orgId, after.handingOver], [before.teacherUserId, before.orgId, undefined])
    assert.equal((await w.stores.projects.findOne({ _id: before.projectId })).ownerId, before.teacherUserId)
    assert.deepEqual([await w.role('t1'), await w.role('t2'), await w.role('u1'), await w.role('u2')], ['owner', null, 'viewer', 'viewer'])
    for (const id of ['u1', 'u2']) {
      const user = await w.stores.users.findOne({ _id: (await w.row(id)).userId })
      assert.deepEqual(user.teams.filter((m) => !m.disabled).map((m) => m.orgId), [before.orgId])
    }
  })
}

test('a hand-over put back that stops half way too is finished by the sync after', async () => {
  const w = await district({ teacher: 't1' })
  const before = await w.bio()
  await w.import({ teacher: 't2' })
  const classRow = w.stores.classes.updateOne
  w.stores.classes.updateOne = async (selector, update, options) => { if (update.$set?.teacherUserId) throw new Error('lost connection'); return classRow(selector, update, options) }
  await w.link('t2')
  w.stores.classes.updateOne = classRow
  // back to t1: the project returns, and no student does
  const users = w.stores.users.updateOne
  const give = w.io.handOverProject
  w.io.handOverProject = async (...args) => { const out = await give(...args); w.stores.users.updateOne = async () => { throw new Error('lost connection') }; return out }
  await w.import({ teacher: 't1' })
  w.stores.users.updateOne = users
  w.io.handOverProject = give
  assert.equal((await w.stores.projects.findOne({ _id: before.projectId })).ownerId, before.teacherUserId)
  assert.equal(w.logged.length, 2)
  await w.import({ teacher: 't1' })
  for (const id of ['u1', 'u2']) {
    const user = await w.stores.users.findOne({ _id: (await w.row(id)).userId })
    assert.deepEqual(user.teams.filter((m) => !m.disabled).map((m) => m.orgId), [before.orgId])
  }
  assert.equal((await w.bio()).handingOver, undefined)
})

test('a class whose project has another owner than its row goes back to its teacher, but not to an account turned off', async () => {
  const w = await district({ teacher: 't1' })
  const { teacherUserId, projectId } = await w.bio()
  await w.stores.users.insertOne({ _id: 'x', profile: {}, emails: [] })
  await w.stores.projects.updateOne({ _id: projectId }, { $set: { ownerId: 'x', orgId: 'org-x' } })
  await w.stores.users.updateOne({ _id: teacherUserId }, { $set: { isDisabled: true } })
  await w.import({ teacher: 't1' })
  assert.equal((await w.stores.projects.findOne({ _id: projectId })).ownerId, 'x')
  await w.stores.users.updateOne({ _id: teacherUserId }, { $unset: { isDisabled: '' } })
  await w.import({ teacher: 't1' })
  assert.equal((await w.stores.projects.findOne({ _id: projectId })).ownerId, teacherUserId)
})

test('a teacher put right the next day: the class has its team-wide sharing again, and nobody else\'s', async () => {
  const w = await district({ teacher: 't1' })
  const before = await w.bio()
  const team = { _id: 'team', projectId: before.projectId, kind: 'team', userId: null, orgId: before.orgId, role: 'commenter' }
  await w.stores.projectAccess.insertOne(team)
  await w.link('t1')
  await w.import({ teacher: 't2' })
  await w.link('t2')
  assert.equal(await w.stores.projectAccess.findOne({ _id: 'team' }), null)
  await w.stores.projectAccess.insertOne({ ...team, _id: 'team-2', orgId: (await w.bio()).orgId })
  await w.import({ teacher: 't1' })
  assert.equal((await w.bio()).teacherUserId, before.teacherUserId)
  assert.deepEqual(await w.stores.projectAccess.findOne({ _id: 'team' }), team)
  assert.equal(await w.stores.projectAccess.findOne({ _id: 'team-2' }), null)
  // kept for 30 days
  await w.import({ teacher: 't2' })
  const { teamGrantsBefore } = await w.stores.projects.findOne({ _id: before.projectId })
  await w.stores.projects.updateOne({ _id: before.projectId }, { $set: { teamGrantsBefore: teamGrantsBefore.map((row) => ({ ...row, until: new Date(0) })) } })
  await w.import({ teacher: 't1' })
  assert.equal(await w.stores.projectAccess.findOne({ _id: 'team' }), null)
})

test('a school set to under 13: its students, their accounts and its classes at once, and the class code stops; the next sync agrees', async () => {
  const w = await district()
  const bio = await w.bio()
  const { code } = await w.service.rotateCode(as(bio.teacherUserId), bio._id)
  await w.service.setSchoolBand(admin, w.connectionId, { schoolId: 's2', band: 'under13', reason: 'A middle school' })
  const check = async () => {
    assert.equal((await w.bio()).ageBand, 'under13')
    for (const id of ['u1', 'u2']) {
      const row = await w.row(id)
      assert.deepEqual([row.ageBand, (await w.stores.users.findOne({ _id: row.userId })).classroom.ageBand], ['under13', 'under13'])
    }
    assert.notEqual((await w.row('t1')).ageBand, 'under13')
    await assert.rejects(w.service.lookupCode(code), { code: 'not_found' })
    await assert.rejects(w.service.rotateCode(as(bio.teacherUserId), bio._id), { code: 'cards_only' })
  }
  await check()
  await w.import({})
  await check()
  // back to grade levels: at the next sync
  await w.service.setSchoolBand(admin, w.connectionId, { schoolId: 's2', band: null })
  await w.import({})
  assert.equal((await w.bio()).ageBand, '13-17')
})

test('a school set to under 13 wins over a student\'s other school, and an id with a dot has a band too', () => {
  const bands = { a_1: { band: 'under13', reason: 'A middle school' }, b: { band: '13-17', reason: 'A high school' } }
  assert.equal(schoolsBand('13-17', ['a.1', 'b'], bands), 'under13')
  assert.equal(schoolsBand('under13', ['b'], bands), '13-17')
  assert.equal(schoolsBand('adult', ['a.1'], bands, 'teacher'), 'adult')
})

test('an account whose earlier ways in ended keeps its roster row: the portal opens it once its person links again', async () => {
  // (server/confirm-address/meteor.js: the row stays, its link goes)
  assert.match(app('server/confirm-address/meteor.js'), /raw\('rosterIdentities'\)\.updateMany\(\{ _id: \{ \$in: others \}, userId \}, \{ \$unset: \{ linkedAt: '' \} \}\)/)
  const w = await district()
  await w.link('t1')
  const { userId } = await w.row('t1')
  await w.stores.users.updateOne({ _id: userId }, { $set: { emails: [{ address: 'jordan@home.example', verified: true }] } })
  await w.stores.identities.updateOne({ externalId: 't1' }, { $unset: { linkedAt: '' } })
  await assert.rejects(w.sign('t1'), { code: 'link_account' })
  assert.equal((await w.service.linkAccount(as(userId), await w.who('t1'))).userId, userId)
  assert.equal((await w.sign('t1')).userId, userId)
})

test('a co-teacher made the teacher keeps their place in the class until it is theirs, and loses it only when the roster names someone else', async () => {
  const w = await district({ teacher: 't1', co: ['t2'] })
  const before = await w.bio()
  const inTeam = async () => (await w.stores.users.findOne({ _id: (await w.row('t2')).userId })).teams.some((m) => m.orgId === before.orgId && !m.disabled)
  for (let sync = 0; sync < 2; sync += 1) {
    await w.import({ teacher: 't2', co: ['t1'] })
    assert.deepEqual([(await w.bio()).teacherUserId, await w.role('t2'), await w.role('t1'), await inTeam()], [before.teacherUserId, 'editor', 'owner', true])
  }
  // someone else before they linked: their place goes
  await w.import({ teacher: 't3', co: ['t1'] })
  assert.deepEqual([await w.role('t2'), await w.role('t1'), await inTeam()], [null, 'owner', false])
  // the teacher again: linked, it is theirs
  await w.import({ teacher: 't1', co: ['t2'] })
  await w.import({ teacher: 't2' })
  assert.equal(await w.role('t2'), 'editor')
  await w.link('t2')
  assert.deepEqual([await w.role('t2'), await w.role('t1')], ['owner', null])
})

test('a teacher made a co-teacher has that place at every step of the hand-over', async () => {
  const w = await district({ teacher: 't1', co: ['t2'] })
  await w.link('t2')
  const seen = []
  const watch = (store, name) => { const real = w.stores[store][name]; w.stores[store][name] = async (...args) => { const out = await real(...args); if (w.watching) seen.push(await w.role('t1')); return out } }
  watch('projects', 'updateMany')
  watch('users', 'updateOne')
  watch('classes', 'updateOne')
  w.watching = true
  await w.import({ teacher: 't2', co: ['t1'] })
  w.watching = false
  assert.ok(seen.includes('owner') && seen.includes('editor') && seen.length > 5)
  assert.ok(seen.every((role) => role === 'owner' || role === 'editor'), seen.join(' '))
  assert.deepEqual([await w.role('t2'), await w.role('t1')], ['owner', 'editor'])
})

// ---------- who waits for a sync ----------

const held = (w, ms = 60_000) => w.stores.connections.updateOne({ _id: w.connectionId }, { $set: { syncing: { by: 'another sync', until: new Date(Date.now() + ms) } } })

test('while a sync runs, 300 students and a teacher with nothing waiting sign in without waiting for it', async () => {
  const w = await district()
  await w.link('t1')
  await held(w)
  const started = Date.now()
  await Promise.all([w.sign('t1'), ...Array.from({ length: 300 }, (_, i) => w.sign(i % 2 ? 'u1' : 'u2', ['student']))])
  assert.ok(Date.now() - started < 2000, `${Date.now() - started} ms`)
  assert.equal((await w.stores.connections.findOne({ _id: w.connectionId })).syncing.by, 'another sync', 'and nobody took its place')
})

test('a teacher waits for a sync only while a class of theirs is waiting', async () => {
  const w = await district()
  await w.link('t1')
  await w.import({ teacher: 't2' })
  await w.link('t2')
  await w.import({ teacher: 't1' })
  await w.stores.classes.updateOne({ externalId: 'k-bio-3' }, { $set: { teacherUserId: (await w.row('t2')).userId, handingOver: [] } })
  await held(w, 500)
  const started = Date.now()
  await w.sign('t1')
  assert.ok(Date.now() - started >= 400)
  assert.equal((await w.bio()).teacherUserId, (await w.row('t1')).userId)
})

// ---------- the account a row already has ----------

test('a teacher the portal has an account for links with any confirmed address of it: none in the roster, a changed one, a removed one', async () => {
  const cases = { none: [{ emails: false }, null], changed: [{}, { address: { t1: 'new@mvsd.example' } }], removed: [{}, { emails: false }] }
  for (const [name, [first, next]] of Object.entries(cases)) {
    const w = await district(first)
    const { userId } = await w.row('t1')
    if (next) await w.import(next)
    await w.stores.users.updateOne({ _id: userId }, { $set: { emails: [{ address: 'jordan@home.example', verified: false }] } })
    await assert.rejects(w.sign('t1'), { code: 'link_account' }, name)
    await assert.rejects(w.service.linkAccount(as(userId), await w.who('t1')), { code: 'confirm_address' }, name)
    await w.confirm('t1')
    assert.equal((await w.service.linkAccount(as(userId), await w.who('t1'))).userId, userId, name)
    assert.equal((await w.sign('t1')).userId, userId, name)
    // someone else's confirmed address still links nothing to a row that has an account
    await w.stores.users.insertOne({ _id: 'someone', profile: {}, emails: [{ address: 'someone@home.example', verified: true }] })
    await w.stores.identities.updateOne({ externalId: 't1' }, { $unset: { linkedAt: '' } })
    await assert.rejects(w.service.linkAccount(as('someone'), await w.who('t1')), { code: 'wrong_account' }, name)
  }
})

test('two accounts link one row at the same moment: the first has it, the second is told', async () => {
  const w = await district()
  const made = (await w.row('t1')).userId
  await w.stores.users.updateOne({ _id: made }, { $set: { emails: [{ address: 'old@mvsd.example', verified: true }] } })
  await w.stores.users.insertOne({ _id: 'other', profile: {}, emails: [{ address: 't1@mvsd.example', verified: true }] })
  const count = w.stores.classes.countDocuments
  // the other account is past every check when the first one links
  w.stores.classes.countDocuments = async (...args) => {
    w.stores.classes.countDocuments = count
    await w.service.linkAccount(as(made), await w.who('t1'))
    return count(...args)
  }
  await assert.rejects(w.service.linkAccount(as('other'), await w.who('t1')), { code: 'linked' })
  assert.equal((await w.row('t1')).userId, made)
  assert.equal((await w.bio()).teacherUserId, made)
  assert.equal((await w.row('t1')).takenFrom, undefined)
})

test('someone who deleted their account and signed up again links, and has their class again', async () => {
  const w = await district()
  await w.link('t1')
  const before = (await w.row('t1')).userId
  const { projectId } = await w.bio()
  await w.stores.projects.deleteMany({ rootId: projectId })
  await w.stores.users.deleteOne({ _id: before })
  await w.import({})
  assert.equal((await w.bio()).teacherUserId, before, 'a sync gives a deleted account no class')
  await assert.rejects(w.sign('t1'), { code: 'link_account' })
  await w.stores.users.insertOne({ _id: 'again', profile: { firstName: 'Jordan' }, emails: [{ address: 't1@mvsd.example', verified: false }] })
  await assert.rejects(w.service.linkAccount(as('again'), await w.who('t1')), { code: 'confirm_address' })
  await w.stores.users.updateOne({ _id: 'again' }, { $set: { 'emails.0.verified': true } })
  await w.service.linkAccount(as('again'), await w.who('t1'))
  const bio = await w.bio()
  assert.equal(bio.teacherUserId, 'again')
  assert.equal((await w.stores.projects.findOne({ _id: bio.projectId })).ownerId, 'again')
  assert.equal(await w.role('u1'), 'viewer')
  assert.equal((await w.sign('t1')).userId, 'again')
})

test('a class whose project its teacher deleted stays without one', async () => {
  const w = await district()
  await w.link('t1')
  await w.stores.projects.deleteMany({ rootId: (await w.bio()).projectId })
  await w.import({ grades: { u1: '09', u2: '10', u3: '11' } })
  assert.equal((await w.stores.projects.all()).length, 0)
})

// ---------- disconnecting ----------

test('disconnecting waits for a sync, and a sync that waited brings nothing back', async () => {
  const w = await district()
  await held(w, 700)
  const started = Date.now()
  await w.service.disconnect(admin, w.connectionId)
  assert.ok(Date.now() - started >= 500)
  assert.equal((await w.stores.connections.findOne({ _id: w.connectionId })).syncing, undefined)
  const w2 = await district()
  await held(w2, 700)
  // the sync has read its file and waits; the roster is disconnected before it is let in
  const sync = w2.import({ grades: { u1: '09', u2: '10', u3: '11' } })
  await new Promise((resolve) => { setTimeout(resolve, 100) })
  await w2.stores.connections.updateOne({ _id: w2.connectionId }, { $set: { status: 'disconnected' } })
  await assert.rejects(sync, { code: 'disconnected' })
  assert.equal((await w2.stores.connections.findOne({ _id: w2.connectionId })).status, 'disconnected')
  assert.equal(await w2.row('u3'), null)
  assert.ok((await w2.stores.runs.all()).every((run) => run.ok !== null))
})

test('Disconnect takes the same claim a sync does', async () => {
  const w = await district()
  let seen = null
  const { find } = w.stores.identities
  w.stores.identities.find = (...args) => { seen ||= w.stores.connections.all()[0].syncing; return find(...args) }
  await w.service.disconnect(admin, w.connectionId)
  assert.ok(seen?.by)
})

// ---------- the classes team ----------

test('a crash after a teacher\'s team is made is repaired by the next sync, at every step', async () => {
  for (const step of ['organizations.insertOne', 'users.updateOne', 'permissions.insertOne', 'classes.updateOne']) {
    const w = await district({ emails: false })
    await w.import({ emails: false, teacher: 't2' })
    const [store, call] = step.split('.')
    const real = w.stores[store][call]
    let stopped = false
    w.stores[store][call] = async (...args) => {
      const join = store !== 'users' || args[1].$set?.teams || args[1].$push?.teams
      const out = await real(...args)
      if (join && !stopped) { stopped = true; throw new Error('the server stopped') }
      return out
    }
    await w.sign('t2').catch(() => {})
    w.stores[store][call] = real
    assert.ok(stopped, step)
    await w.import({ emails: false, teacher: 't2' })
    const bio = await w.bio()
    const teacher = await w.stores.users.findOne({ _id: (await w.row('t2')).userId })
    assert.equal(bio.teacherUserId, teacher._id, step)
    assert.ok(teacher.teams.some((team) => team.orgId === bio.orgId && team.owner), step)
    assert.equal(await w.stores.permissions.countDocuments({ userId: teacher._id, orgId: bio.orgId }), 1, step)
    assert.equal(await w.role('u1'), 'viewer', step)
  }
})

test('a first sync that stops while it makes a class is finished by the next one, in one project', async () => {
  for (const [store, call] of [['projects', 'insertOne'], ['projectAccess', 'updateOne'], ['organizations', 'insertOne']]) {
    const w = await district({ grades: { u1: '09' }, teacher: 't1' })
    for (const name of ['classes', 'projects', 'projectAccess', 'organizations', 'permissions']) w.stores[name].rows.clear()
    await w.stores.users.updateMany({}, { $set: { teams: [], orgId: null } })
    const real = w.stores[store][call]
    w.stores[store][call] = async (...args) => { await real(...args); throw new Error('the server stopped') }
    await assert.rejects(w.import({}))
    w.stores[store][call] = real
    await w.import({})
    assert.equal(w.stores.projects.all().length, 1, store)
    assert.equal((await w.bio()).seating, undefined)
    assert.equal(await w.role('u1'), 'viewer', store)
    assert.equal(await w.role('u2'), 'viewer', store)
  }
})

test('a teacher who has a class but is not in its team is put back; a team someone else owns is left alone', async () => {
  const w = await district()
  await w.link('t1')
  const { userId } = await w.row('t1')
  const { orgId } = await w.bio()
  await w.stores.users.updateOne({ _id: userId }, { $set: { teams: [], orgId: null, isOrgOwner: false } })
  await w.import({})
  assert.ok((await w.stores.users.findOne({ _id: userId })).teams.some((team) => team.orgId === orgId && team.owner))
  await w.stores.users.updateOne({ _id: userId }, { $set: { teams: [], orgId: null, isOrgOwner: false } })
  await w.stores.users.insertOne({ _id: 'boss', teams: [{ orgId, owner: true }], emails: [] })
  await w.import({})
  assert.equal((await w.stores.users.findOne({ _id: userId })).teams.length, 0)
})

test('a school\'s class never goes into a classes team that has another admin', async () => {
  for (const other of ['owner', 'admin']) {
    const w = await district()
    await w.link('t1')
    await w.stores.users.insertOne({ _id: 'robin', profile: { firstName: 'Robin' }, emails: [{ address: 't3@mvsd.example', verified: true }], orgId: 'shared', isOrgOwner: other === 'admin', teams: [{ orgId: 'shared', owner: other === 'admin' }] })
    await w.stores.organizations.insertOne({ _id: 'shared', classroom: { teacherId: 'robin' } })
    await w.stores.users.insertOne({ _id: 'guest', emails: [], orgId: 'shared', isOrgOwner: other === 'owner', teams: [{ orgId: 'shared', owner: other === 'owner' }] })
    if (other === 'admin') await w.stores.permissions.insertOne({ _id: 'p-guest', userId: 'guest', orgId: 'shared', claimId: 'admin-claim' })
    await w.import({ teacher: 't3' })
    await w.service.linkAccount(as('robin'), await w.who('t3'))
    const bio = await w.bio()
    assert.equal(bio.teacherUserId, 'robin', other)
    assert.notEqual(bio.orgId, 'shared', other)
    assert.equal((await w.stores.organizations.findOne({ _id: bio.orgId })).classroom.teacherId, 'robin')
    assert.equal(await w.access.roleFor(await w.stores.users.findOne({ _id: 'guest' }), bio.projectId), null)
  }
})

// ---------- too many teams ----------

test('a teacher in too many teams signs in, is told, and so is the school\'s admin; the class comes once they leave one', async () => {
  for (const co of [false, true]) {
    const w = await district()
    await w.link('t1')
    const full = Array.from({ length: 25 }, (_, i) => ({ orgId: `team${i}`, owner: false }))
    await w.stores.users.insertOne({ _id: 'robin', profile: { firstName: 'Robin' }, emails: [{ address: 't3@mvsd.example', verified: true }], orgId: 'team0', teams: full })
    const roster = co ? { co: ['t3'] } : { teacher: 't3' }
    await w.import(roster)
    assert.equal((await w.service.linkAccount(as('robin'), await w.who('t3'))).userId, 'robin')
    if (co) await w.import({ ...roster, grades: { u1: '09' } })
    if (co) await w.stores.identities.updateOne({ externalId: 't3' }, { $set: { teamsFull: true } })
    assert.equal((await w.sign('t3')).userId, 'robin')
    assert.equal((await w.service.listClasses(as('robin'))).teamsFull, TEAMS_FULL)
    assert.deepEqual((await w.service.status(admin)).connections[0].teachersFull, ['Robin Lee'])
    assert.notEqual((await w.bio()).teacherUserId, 'robin')
    await w.stores.users.updateOne({ _id: 'robin' }, { $set: { teams: full.slice(1), orgId: 'team1' } })
    await w.sign('t3')
    assert.equal(await w.role('t3'), co ? 'editor' : 'owner')
    assert.equal((await w.service.listClasses(as('robin'))).teamsFull, undefined)
    assert.equal((await w.service.status(admin)).connections[0].teachersFull, undefined)
  }
})

test('the notes about too many teams, on the Classes page and the roster', () => {
  const page = app('imports/ui/pages/Classes.jsx')
  assert.match(page, /data\?\.teamsFull && <Alert/)
  assert.match(page, /teachersFullNote\(row\.teachersFull\)/)
  assert.match(teachersFullNote(['Robin Lee']), /^Robin Lee is in too many teams to get their class\./)
  assert.match(teachersFullNote(['A', 'B', 'C']), /^A, B and C are in/)
  assert.match(teachersFullNote(['1', '2', '3', '4', '5', '6', '7']), /^1, 2, 3, 4, 5 and 2 more are in/)
})

test('a teacher whose class went to someone else is told until they close it; off the roster, none of its slates is listed as theirs', async () => {
  const w = await district()
  await w.link('t1')
  const before = as((await w.row('t1')).userId)
  const { projectId, name, _id: classId } = await w.bio()
  await w.stores.slates.insertOne({ _id: 's1', shareId: 'cells', userId: before.userId, projectId, options: { name: 'Cells' } })
  await w.stores.slates.insertOne({ _id: 's2', shareId: 'other', userId: 'someone', projectId, options: { name: 'Not theirs' } })
  assert.deepEqual((await w.service.listClasses(before)).moved, [])
  // off the roster, the class waits where it is, theirs no more; their slates in it are held (roster/held-slates.mjs)
  await w.import({ teacher: 't2' })
  const told = [{ classId, name, slates: [] }]
  assert.equal((await w.stores.slates.findOne({ _id: 's1' })).heldOwnerId, before.userId)
  assert.deepEqual((await w.service.listClasses(before)).moved, [], 'it has not moved yet')
  assert.equal((await w.service.listClasses(before)).classes.some((c) => c.classId === classId), false)
  // it moves to the teacher the roster names: they are told, with none of its slates listed as theirs
  await w.link('t2')
  assert.deepEqual((await w.service.listClasses(before)).moved, told)
  assert.deepEqual((await w.service.listClasses(admin)).moved, [], 'whoever held it is not told')
  await w.import({ teacher: 't2' })
  assert.deepEqual((await w.service.listClasses(before)).moved, told, 'it stays')
  assert.deepEqual((await w.service.listClasses(as((await w.row('t2')).userId))).moved, [])
  assert.equal((await w.service.listClasses({ ...before, kind: 'agent' })).moved, undefined)
  await w.service.closeMoved(before, classId)
  assert.deepEqual((await w.service.listClasses(before)).moved, [])
  assert.equal(movedNote('Biology 1'), "Biology 1 now belongs to another teacher in your school's roster. Slates shared by hand outside this class stop being shared with its students. If the class comes back to you within 30 days, those shares come back too.")
})

test('the class back with its teacher, or in another account of the same person: nobody is told it moved', async () => {
  const w = await district()
  await w.link('t1')
  await w.import({ teacher: 't2' })
  await w.link('t2')
  await w.import({ teacher: 't1' })
  assert.deepEqual((await w.service.listClasses(as((await w.row('t1')).userId))).moved, [])
  const again = await district()
  const made = (await again.row('t1')).userId
  await again.stores.users.updateOne({ _id: made }, { $set: { emails: [{ address: 'wrong@mvsd.example', verified: true }] } })
  await again.stores.users.insertOne({ _id: 'own', profile: {}, emails: [{ address: 't1@mvsd.example', verified: true }] })
  await again.service.linkAccount(as('own'), await again.who('t1'))
  assert.equal((await again.bio()).teacherUserId, 'own')
  assert.deepEqual((await again.service.listClasses(as(made))).moved, [])
})

test('the roster shows each school\'s ages as they are set, for whoever oversees it', async () => {
  const w = await district()
  const school = async () => (await w.service.status(admin)).connections[0].schools.find((s) => s.schoolId === 's2')
  assert.equal((await school()).band, null)
  for (const { band } of [...SCHOOL_AGES].reverse()) {
    await w.service.setSchoolBand(admin, w.connectionId, { schoolId: 's2', band, reason: 'A middle school' })
    assert.equal((await school()).band, band)
  }
  assert.deepEqual(SCHOOL_AGES.map((a) => a.label), ['By grade', 'Under 13', '13 and over'])
  assert.match(schoolAgesNote('under13'), /class codes stop/)
  await assert.rejects(w.service.setSchoolBand(as((await w.row('t1')).userId), w.connectionId, { schoolId: 's2', band: 'under13', reason: 'x y z' }), { code: 'not_found' })
  const page = app('imports/ui/pages/Classes.jsx')
  assert.match(page, /row\.scope === 'district' && row\.schools\.length > 0 && <Button/)
  assert.match(page, /callAsync\('rosters\.setSchoolBand'/)
})

test('each sync marks everyone its file names as seen, and nobody else', async () => {
  const w = await district()
  const seen = async (id) => (await w.row(id)).lastSeenSyncAt
  const old = new Date(0)
  await w.stores.identities.updateMany({}, { $set: { lastSeenSyncAt: old } })
  await w.stores.identities.insertOne({ _id: 'elsewhere', connectionId: 'another', externalId: 't1', lastSeenSyncAt: old })
  await w.import()
  assert.ok(new Date(await seen('t1')) > old)
  assert.ok(new Date(await seen('u1')) > old)
  assert.deepEqual((await w.stores.identities.findOne({ _id: 'elsewhere' })).lastSeenSyncAt, old)
})

// ---------- co-teachers with an account of their own ----------

const withSam = async (w) => w.stores.users.insertOne({ _id: 'sam', profile: { firstName: 'Sam' }, emails: [{ address: 't2@mvsd.example', verified: true }] })
const seated = async (w, userId = 'sam') => w.access.roleFor(await w.stores.users.findOne({ _id: userId }), (await w.bio()).projectId)

test('a co-teacher who already had an account is in the class as soon as they link', async () => {
  const w = await district()
  await withSam(w)
  await w.import({ co: ['t2'] })
  await assert.rejects(w.sign('t2'), { code: 'link_account' })
  assert.equal(await seated(w), null)
  await w.service.linkAccount(as('sam'), await w.who('t2'))
  assert.equal(await seated(w), 'editor')
  assert.deepEqual((await w.service.listClasses(as('sam'))).classes.map((c) => c.role), ['coteacher'])
})

test('one who linked before has the place after the next sync, or at the next sign-in; a place taken away by hand stays away', async () => {
  for (const repair of [(w) => w.import({ co: ['t2'] }), (w) => w.sign('t2')]) {
    const w = await district()
    await withSam(w)
    await w.import({ co: ['t2'] })
    await w.stores.identities.updateOne({ externalId: 't2' }, { $set: { userId: 'sam', linkedAt: new Date(), createdByRoster: false } })
    await repair(w)
    assert.equal(await seated(w), 'editor')
    await w.stores.projectAccess.deleteOne({ userId: 'sam', projectId: (await w.bio()).projectId })
    await repair(w)
    assert.equal(await seated(w) === 'editor', false)
  }
})

test('a place that could not be given is tried again at the next sync', async () => {
  const w = await district()
  await withSam(w)
  await w.import({ co: ['t2'] })
  await w.stores.identities.updateOne({ externalId: 't2' }, { $set: { userId: 'sam', linkedAt: new Date() } })
  const { insertOne, updateOne } = w.stores.projectAccess
  w.stores.projectAccess.insertOne = async () => { throw new Error('down') }
  w.stores.projectAccess.updateOne = async () => { throw new Error('down') }
  await w.import({ co: ['t2'] })
  assert.equal((await w.row('t2')).placed, undefined)
  Object.assign(w.stores.projectAccess, { insertOne, updateOne })
  await w.import({ co: ['t2'] })
  assert.equal(await seated(w), 'editor')
})

test('a teacher whose class was never opened waits for a sync, then has it', async () => {
  const w = await district()
  await w.link('t1')
  // theirs by its row, with no project made yet
  await w.stores.classes.updateOne({ externalId: 'k-bio-3' }, { $set: { projectId: null } })
  await w.sign('t1')
  const bio = await w.bio()
  assert.ok(bio.projectId)
  assert.equal((await w.stores.projects.findOne({ _id: bio.projectId })).ownerId, (await w.row('t1')).userId)
})

test('someone the roster lists as a student who linked their own account, deleted it and signed up again links once more', async () => {
  const w = await district()
  await w.link('t1')
  await w.import({ teacher: 't2', listed: ['t1'] })
  assert.equal((await w.row('t1')).role, 'student')
  await w.stores.users.deleteOne({ _id: (await w.row('t1')).userId })
  await assert.rejects(w.sign('t1', ['student']), { code: 'link_account' })
  await w.stores.users.insertOne({ _id: 'again', profile: {}, emails: [{ address: 't1@mvsd.example', verified: true }] })
  await w.service.linkAccount(as('again'), await w.who('t1'))
  assert.equal((await w.row('t1')).userId, 'again')
  assert.equal((await w.sign('t1', ['student'])).userId, 'again')
})

test('a student whose account is gone is told to ask for a new card, and the new card opens a new account in their class', async () => {
  const w = await district()
  await w.link('t1')
  const teacher = as((await w.row('t1')).userId)
  const { _id: classId } = await w.bio()
  const card = async () => { const { cards } = await w.service.cards(teacher, classId, { studentId: 'u1' }); return { cardId: (await w.row('u1'))._id, secret: cards[0].link.split(/[:/#.?=&]/).at(-1) } }
  const old = await card()
  const before = (await w.service.signInWithCard(old)).userId
  await w.stores.users.deleteOne({ _id: before })
  const gone = { code: 'account_gone', message: ACCOUNT_GONE }
  assert.match(ACCOUNT_GONE, /Ask your teacher for a new sign-in card\.$/)
  await assert.rejects(w.sign('u1', ['student']), gone)
  await assert.rejects(w.service.signInWithCard(old), gone)
  const fresh = await card()
  // the old card stops once the print is back whole (classes.cardsPrinted)
  await w.service.cardsPrinted(teacher, classId, { studentIds: ['u1'] })
  await assert.rejects(w.service.signInWithCard(old), { code: 'not_found' })
  const { userId } = await w.service.signInWithCard(fresh)
  assert.notEqual(userId, before)
  assert.equal(await w.role('u1'), 'viewer')
  assert.equal((await w.sign('u1', ['student'])).userId, userId)
})

test('a new card that stops half way is finished by the next sync, and two prints at once make one account', async () => {
  const start = async () => {
    const w = await district()
    await w.link('t1')
    const teacher = as((await w.row('t1')).userId)
    const { _id: classId } = await w.bio()
    await w.stores.users.deleteOne({ _id: (await w.row('u1')).userId })
    return { w, print: () => w.service.cards(teacher, classId) }
  }
  const half = await start()
  const { insertOne, updateOne } = half.w.stores.projectAccess
  half.w.stores.projectAccess.insertOne = half.w.stores.projectAccess.updateOne = async () => { throw new Error('down') }
  await assert.rejects(half.print(), /down/)
  Object.assign(half.w.stores.projectAccess, { insertOne, updateOne })
  await half.w.import()
  assert.equal(await half.w.role('u1'), 'viewer')
  assert.equal((await half.w.bio()).seating, undefined)

  const twice = await start()
  const before = await twice.w.stores.users.countDocuments({})
  await Promise.all([twice.print(), twice.print()])
  assert.equal(await twice.w.stores.users.countDocuments({}), before + 1)
  assert.equal(await twice.w.role('u1'), 'viewer')

  const whole = await start()
  await whole.print()
  assert.equal(await whole.w.role('u1'), 'viewer')
  assert.equal((await whole.w.bio()).seating, undefined, 'nothing is left to finish')

  // a class whose project its teacher deleted is not opened again by a card
  const without = await start()
  const { projectId } = await without.w.bio()
  await without.w.stores.projects.deleteOne({ _id: projectId })
  without.w.stores.projectAccess.insertOne = without.w.stores.projectAccess.updateOne = async () => { throw new Error('nobody is seated there') }
  await without.print()
  assert.equal((await without.w.bio()).seating, undefined)
})

test('a teacher\'s card leaves the row of a listed student who linked their own account and then deleted it', async () => {
  const w = await district()
  await w.link('t1')
  const teacher = as((await w.row('t1')).userId)
  const linked = { userId: 'their-own', linkedAt: new Date() }
  await w.stores.identities.updateOne({ externalId: 'u1' }, { $set: linked })
  await w.service.cards(teacher, (await w.bio())._id)
  const row = await w.row('u1')
  assert.deepEqual([row.userId, row.linkedAt], [linked.userId, linked.linkedAt])
})

test('closing the line about a moved class closes only the person\'s own entry, and keeps whom it moved from', async () => {
  const w = await district()
  const { _id } = await w.bio()
  const entries = ['one', 'two'].map((userId) => ({ userId, at: new Date() }))
  for (const { userId } of entries) await w.stores.users.insertOne({ _id: userId, profile: {}, emails: [] })
  await w.stores.classes.updateOne({ _id }, { $set: { movedFrom: entries } })
  await w.service.closeMoved(as('one'), _id)
  assert.deepEqual((await w.bio()).movedFrom.map((entry) => [entry.userId, Boolean(entry.closedAt)]), [['one', true], ['two', false]])
  assert.deepEqual((await w.service.listClasses(as('one'))).moved, [])
})
