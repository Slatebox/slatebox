// Slatebox Classes end to end on in-memory stores (server/roster/service.mjs): a district uploads
// the sample OneRoster zip and each teacher gets one team with their classes as projects; students
// are 'student' members with viewer (learner) grants and are never reached by the team's team-wide
// grants; the same upload twice changes nothing; a leaver loses access at once and comes back with
// their work; a tombstone blocks; a failed run archives nothing; a teacher's own class from typed
// names (the under-13 attestation, sign-in cards, a 13+ class code); disconnect and the 30-day
// sweep; and nothing a roster must never carry is written anywhere.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRosterService, ATTESTATION_TEXT } from '../web/app/server/roster/service.mjs'
import { readOneRosterZip } from '../web/app/server/roster/oneroster-csv.mjs'
import { NEVER_STORED, RosterError } from '../web/app/server/roster/model.mjs'
import { createProjectAccess } from '../web/app/server/projects/project-access.mjs'
import { memoryCollection } from './fixtures/roster/memory-store.mjs'
import { sampleZip, csv, USERS_11, ENROLLMENTS } from './fixtures/roster/oneroster-sample.mjs'

const DAY = 24 * 60 * 60 * 1000

function world({ start = Date.parse('2026-09-01T12:00:00Z') } = {}) {
  let clock = start
  let ids = 0
  const stores = Object.fromEntries(['users', 'organizations', 'permissions', 'projects', 'projectAccess', 'slates', 'connections', 'identities', 'classes', 'runs'].map((name) => [name, memoryCollection()]))
  const audit = []
  const ended = []
  const deleted = { accounts: [], projects: [] }
  const io = {
    newId: () => `id${(ids += 1)}`,
    now: () => clock,
    audit: async (entry) => audit.push(entry),
    adminClaim: 'admin-claim',
    codeKey: 'test-code-key',
    origin: () => 'https://app.example.test',
    endSessions: async (userId) => ended.push(userId),
    seal: (owner, text) => ({ sealed: Buffer.from(String(text)).toString('base64'), owner: `${owner.ownerType}:${owner.ownerId}` }),
    open: (_owner, cipher) => Buffer.from(cipher.sealed, 'base64').toString(),
    async createAccount({ first, last, email, classroom }) {
      const _id = `acct${(ids += 1)}`
      await stores.users.insertOne({ _id, profile: { firstName: first, lastName: last }, emails: email ? [{ address: email, verified: false }] : [], ...(classroom && { classroom }), createdByRoster: true })
      return _id
    },
    readers: { csv: (bytes) => readOneRosterZip(bytes) },
    readPhoto: async () => ({ className: 'Room 4', period: '', people: [{ first: 'Maya', last: 'R' }] }),
    deleteAccount: async (userId) => {
      deleted.accounts.push(userId)
      await stores.users.deleteOne({ _id: userId })
    },
    deleteProject: async (projectId) => {
      deleted.projects.push(projectId)
      await stores.projects.deleteMany({ rootId: projectId })
      await stores.projectAccess.deleteMany({ projectId })
    },
    // copy forward: the app copies through the save core (roster/meteor.js copySlate); here, a plain copy
    async copySlate({ source, owner, projectId, orgId }) {
      const _id = `copy${(ids += 1)}`
      await stores.slates.insertOne({ ...structuredClone(source), _id, shareId: `s-${_id}`, userId: owner._id, projectId, orgId, copiedFrom: source._id })
      return { slateId: _id }
    },
  }
  const service = createRosterService({ stores, io })
  const access = createProjectAccess({ projects: stores.projects, projectAccess: stores.projectAccess, users: stores.users, isTeamAdmin: async (userId) => Boolean(await stores.permissions.findOne({ userId, claimId: 'admin-claim' })) })
  return { stores, io, service, access, audit, ended, deleted, tick: (ms) => { clock += ms }, at: () => clock }
}

const admin = { kind: 'person', userId: 'district-admin' }
async function seedPerson(w, _id, extra = {}) {
  await w.stores.users.insertOne({ _id, profile: { firstName: 'Pat', lastName: 'Morgan' }, emails: [{ address: `${_id}@example.test`, verified: true }], ...extra })
}
const identity = (w, externalId) => w.stores.identities.findOne({ externalId })
const classRow = (w, externalId) => w.stores.classes.findOne({ externalId })

test('a district upload: one team per teacher, classes as projects, students as narrow members with learner grants', async () => {
  const w = world()
  await seedPerson(w, admin.userId)
  const out = await w.service.importCsv(admin, { bytes: sampleZip({ version: '1.2' }), scope: 'district', name: 'Maple Valley' })
  assert.equal(out.ok, true)
  const teacher = await identity(w, 't1')
  assert.ok(teacher.userId, 'the teacher has an account (made by the roster)')
  const team = await w.stores.organizations.findOne({ 'classroom.teacherId': teacher.userId })
  assert.ok(team, 'their own team')
  const bio = await classRow(w, 'k-bio-3')
  assert.equal(bio.orgId, team._id)
  const project = await w.stores.projects.findOne({ _id: bio.projectId })
  assert.equal(project.name, 'Biology 1 · P3 · Fall 2026')
  assert.equal(project.ownerId, teacher.userId)
  assert.equal(project.roster.externalId, 'k-bio-3')
  // Maya: a student member of Jordan's team, a learner viewer of Biology
  const maya = await identity(w, 'u1')
  const mayaUser = await w.stores.users.findOne({ _id: maya.userId })
  assert.equal(mayaUser.classroom.student, true)
  assert.equal(mayaUser.emails.length, 0, 'a student\'s address is never a sign-in')
  assert.equal(mayaUser.profile.lastName, 'R', 'first name and last initial only')
  assert.equal(mayaUser.teams.find((m) => m.orgId === team._id).role, 'student')
  const grant = await w.stores.projectAccess.findOne({ projectId: bio.projectId, userId: maya.userId })
  assert.equal(grant.role, 'viewer')
  assert.equal(grant.learner, true)
  assert.equal(await w.access.roleFor({ _id: maya.userId }, bio.projectId), 'viewer')
  // the aide co-teaches Biology: an editor, a co-teacher member
  const aide = await identity(w, 'a1')
  assert.equal((await w.stores.projectAccess.findOne({ projectId: bio.projectId, userId: aide.userId })).role, 'editor')
  assert.equal((await w.stores.users.findOne({ _id: aide.userId })).teams.find((m) => m.orgId === team._id).role, 'coteacher')
  // the guardian is nowhere; the admin oversees the connection once signed in
  assert.equal(await identity(w, 'g1'), null)
  assert.equal(w.audit.filter((e) => e.action === 'roster.synced').length, 1)
})

test('a student is never reached by the teacher team\'s team-wide grants, and is never its admin', async () => {
  const w = world()
  await seedPerson(w, admin.userId)
  await w.service.importCsv(admin, { bytes: sampleZip(), scope: 'district' })
  const bio = await classRow(w, 'k-bio-3')
  const teacherId = (await identity(w, 't1')).userId
  // the teacher shares another project with the whole team
  await w.stores.projects.insertOne({ _id: 'staff-only', ownerId: teacherId, orgId: bio.orgId, rootId: 'staff-only', parentId: null, name: 'Grading notes' })
  await w.stores.projectAccess.insertOne({ _id: 'g-team', projectId: 'staff-only', kind: 'team', orgId: bio.orgId, role: 'editor' })
  const maya = (await identity(w, 'u1')).userId
  const user = await w.stores.users.findOne({ _id: maya })
  assert.equal(user.orgId, bio.orgId, 'the teacher\'s team is Maya\'s current one')
  assert.equal(await w.access.roleFor({ _id: maya }, 'staff-only'), null)
  assert.ok(!(await w.access.readableDriveIds({ _id: maya })).includes('staff-only'))
  // a full member of the team still is
  await seedPerson(w, 'colleague', { orgId: bio.orgId, teams: [{ orgId: bio.orgId, owner: false, via: 'invite' }] })
  assert.equal(await w.access.roleFor({ _id: 'colleague' }, 'staff-only'), 'editor')
})

test('the same upload twice changes nothing', async () => {
  const w = world()
  await seedPerson(w, admin.userId)
  const first = await w.service.importCsv(admin, { bytes: sampleZip(), scope: 'district' })
  const before = JSON.stringify([w.stores.projects.all(), w.stores.projectAccess.all(), w.stores.users.all().map(({ _id, teams }) => ({ _id, teams }))])
  const again = await w.service.importCsv(admin, { bytes: sampleZip(), connectionId: first.connectionId })
  assert.equal(again.changes, 0)
  assert.equal(JSON.stringify([w.stores.projects.all(), w.stores.projectAccess.all(), w.stores.users.all().map(({ _id, teams }) => ({ _id, teams }))]), before)
})

test('a leaver loses access at once, comes back with their work; a tombstone blocks; a failed run archives nothing', async () => {
  const w = world()
  await seedPerson(w, admin.userId)
  const { connectionId } = await w.service.importCsv(admin, { bytes: sampleZip(), scope: 'district' })
  const bio = await classRow(w, 'k-bio-3')
  const noah = (await identity(w, 'u2')).userId
  await w.stores.slates.insertOne({ _id: 'noah-copy', userId: noah, projectId: bio.projectId })
  const without = USERS_11.split('\r\n').filter((line) => !line.startsWith('u2,')).join('\r\n')
  await w.service.importCsv(admin, { bytes: sampleZip({ overrides: { 'users.csv': without } }), connectionId })
  assert.ok((await identity(w, 'u2')).archivedAt)
  assert.equal(await w.access.roleFor({ _id: noah }, bio.projectId), null, 'access gone at once')
  assert.ok(w.ended.includes(noah), 'signed out everywhere')
  const copy = await w.stores.slates.findOne({ _id: 'noah-copy' })
  const folder = await w.stores.projects.findOne({ _id: copy.projectId })
  assert.equal(folder.name, 'Left the class')
  assert.equal(folder.hidden, true)
  // back within 30 days: restored, same account
  w.tick(10 * DAY)
  await w.service.importCsv(admin, { bytes: sampleZip(), connectionId })
  assert.equal((await identity(w, 'u2')).archivedAt, undefined)
  assert.equal((await identity(w, 'u2')).userId, noah)
  assert.equal(await w.access.roleFor({ _id: noah }, bio.projectId), 'viewer')
  // a district admin deletes Noah: the next upload never makes him again
  await w.service.deleteStudent(admin, connectionId, 'u2')
  assert.ok(w.deleted.accounts.includes(noah))
  await w.service.importCsv(admin, { bytes: sampleZip(), connectionId })
  const stone = await identity(w, 'u2')
  assert.equal(stone.tombstone, true)
  assert.equal(stone.userId, null)
  assert.equal(stone.first, '')
  // a run that cannot read archives nothing
  const conn = await w.stores.connections.findOne({ _id: connectionId })
  const failed = await w.service.run({ ...conn, source: 'oneroster' }, {}).catch((e) => e)
  assert.ok(failed.ok === false || failed instanceof RosterError)
  assert.equal((await identity(w, 'u1')).archivedAt, undefined)
  // a read that skipped part of the source (a vendor list answered 404) adds and changes but archives nobody
  const before = (await w.stores.connections.findOne({ _id: connectionId })).lastFullSyncAt
  const partialRoster = { ...readOneRosterZip(sampleZip({ overrides: { 'users.csv': USERS_11.split('\r\n').filter((line) => !line.startsWith('u1,')).join('\r\n') } })).roster, skipped: 1 }
  w.tick(DAY)
  const partial = await w.service.run(conn, { roster: partialRoster })
  assert.equal(partial.ok, true)
  assert.equal((await identity(w, 'u1')).archivedAt, undefined, 'a partial read archives nobody')
  const after = await w.stores.connections.findOne({ _id: connectionId })
  assert.equal(after.lastError, 'roster_partial')
  assert.equal(String(after.lastFullSyncAt), String(before), 'a partial read is not a full sync')
})

test('a student account makes no classes or school connections, by file or by feed', async () => {
  const w = world()
  const kid = { kind: 'person', userId: 'kid' }
  await seedPerson(w, 'kid', { classroom: { student: true, ageBand: '13-17' } })
  await assert.rejects(w.service.importCsv(kid, { bytes: sampleZip(), scope: 'teacher' }), (e) => e.status === 403)
  await assert.rejects(w.service.importCsv(kid, { bytes: sampleZip(), scope: 'district' }), (e) => e.status === 403)
  await assert.rejects(w.service.connectOneRoster(kid, { baseUrl: 'https://sis.example.test', clientId: 'a', clientSecret: 'b' }), (e) => e.status === 403)
  await assert.rejects(w.service.createClass(kid, { name: 'Mine', namesText: 'Ann B', ages: '13+' }), (e) => e.status === 403)
  assert.equal(await w.stores.organizations.countDocuments({}), 0, 'no team was made')
  assert.equal(await w.stores.connections.countDocuments({}), 0)
})

test('a teacher\'s class from typed names: the under-13 attestation, sign-in cards, nothing saved before confirming', async () => {
  const w = world()
  await seedPerson(w, 'teacher', { profile: { firstName: 'Ada', lastName: 'Okafor' } })
  const me = { kind: 'person', userId: 'teacher' }
  await assert.rejects(w.service.createClass(me, { name: 'Room 4', namesText: 'Maya Rivera\nNoah Khan', ages: 'under13' }), (e) => e.code === 'attestation_needed' && e.message.includes(ATTESTATION_TEXT))
  assert.equal(w.stores.identities.all().filter((r) => r.role === 'student').length, 0, 'nothing saved')
  const made = await w.service.createClass(me, { name: 'Room 4', period: '2', namesText: 'Maya Rivera\nNoah Khan\n<script>', ages: 'under13', attest: true })
  assert.equal(made.name, 'Room 4 · P2')
  assert.deepEqual(made.students.map((s) => s.name), ['Maya R.', 'Noah K.'])
  assert.match(made.code, /^[2-9A-Z]{3}-[2-9A-Z]{3}$/)
  const row = await w.stores.classes.findOne({ _id: made.classId })
  assert.equal(row.attestation.by, 'teacher')
  assert.ok(!JSON.stringify(row).includes(made.code.replace('-', '')), 'the code is kept only as an HMAC')
  // under 13: the code asks for a card, never a name list
  const looked = await w.service.lookupCode(made.code)
  assert.deepEqual(looked, { className: 'Room 4 · P2', card: true, names: [] })
  const { cards } = await w.service.cards(me, made.classId)
  assert.equal(cards.length, 2)
  const [cardId, secret] = [cards[0].link.split('/c/card/')[1].split('#')[0], cards[0].link.split('#s=')[1]]
  const signed = await w.service.signInWithCard({ cardId, secret })
  const student = await w.stores.users.findOne({ _id: signed.userId })
  assert.equal(student.classroom.ageBand, 'under13')
  assert.equal(await w.access.roleFor({ _id: signed.userId }, made.projectId), 'viewer')
  // a printed card stops when the teacher prints again
  await w.service.cards(me, made.classId)
  await assert.rejects(w.service.signInWithCard({ cardId, secret }), /does not work/)
  // another teacher cannot see or manage it
  await seedPerson(w, 'other')
  await assert.rejects(w.service.cards({ kind: 'person', userId: 'other' }, made.classId), /no such class/)
})

test('a 13-and-over class: a student picks their name once with the class code; the QR secret must match', async () => {
  const w = world()
  await seedPerson(w, 'teacher')
  const me = { kind: 'person', userId: 'teacher' }
  const made = await w.service.createClass(me, { name: 'AP Bio', namesText: 'Ava Ng\nSam Ortiz', ages: '13+' })
  const looked = await w.service.lookupCode(made.code)
  assert.equal(looked.card, false)
  assert.deepEqual(looked.names.map((n) => n.name), ['Ava N.', 'Sam O.'])
  const secret = made.link.split('#k=')[1]
  await assert.rejects(w.service.claimSeat({ code: made.code, secret: 'x'.repeat(32), studentId: looked.names[0].studentId }), /link does not work/)
  const joined = await w.service.claimSeat({ code: made.code, secret, studentId: looked.names[0].studentId })
  assert.equal(await w.access.roleFor({ _id: joined.userId }, made.projectId), 'viewer')
  await assert.rejects(w.service.claimSeat({ code: made.code, studentId: looked.names[0].studentId }), /already joined/)
  assert.equal((await w.service.lookupCode(made.code)).names.length, 1)
  // rotating the code stops the old one
  await w.service.rotateCode(me, made.classId)
  await assert.rejects(w.service.lookupCode(made.code), /does not work/)
})

test('disconnect: students lose access at once; 30 days later the sweep deletes them and their classes, keeps teachers', async () => {
  const w = world()
  await seedPerson(w, admin.userId)
  const { connectionId } = await w.service.importCsv(admin, { bytes: sampleZip(), scope: 'district' })
  const bio = await classRow(w, 'k-bio-3')
  const maya = (await identity(w, 'u1')).userId
  const teacher = (await identity(w, 't1')).userId
  const view = await w.service.disconnect(admin, connectionId)
  assert.equal(view.status, 'disconnected')
  assert.equal(await w.access.roleFor({ _id: maya }, bio.projectId), null)
  assert.ok((await w.stores.users.findOne({ _id: maya })).classroom.archivedAt)
  await assert.rejects(w.service.deletionConfirmation(admin, connectionId), /30 days/)
  w.tick(29 * DAY)
  assert.equal((await w.service.sweep()).deletedAccounts, 0)
  w.tick(2 * DAY)
  const swept = await w.service.sweep()
  assert.ok(swept.deletedAccounts >= 4)
  assert.ok(w.deleted.accounts.includes(maya))
  assert.ok(!w.deleted.accounts.includes(teacher), 'the teacher keeps their account')
  assert.ok(w.deleted.projects.includes(bio.projectId))
  const proof = await w.service.deletionConfirmation(admin, connectionId)
  assert.match(proof.statement, /deleted every student account/)
  assert.ok(w.audit.some((e) => e.action === 'roster.deleted'))
})

test('rollover: an ended term turns the class read-only for co-teachers', async () => {
  const w = world()
  await seedPerson(w, admin.userId)
  await w.service.importCsv(admin, { bytes: sampleZip(), scope: 'district' })
  w.tick(Date.parse('2027-01-17T00:00:00Z') - w.at())
  const out = await w.service.sweep()
  assert.equal(out.rolledOver, 2)
  const bio = await classRow(w, 'k-bio-3')
  assert.equal(bio.readOnly, true)
  assert.equal((await w.stores.projects.findOne({ _id: bio.projectId })).lastTerm, true)
  const aide = (await identity(w, 'a1')).userId
  assert.equal((await w.stores.projectAccess.findOne({ projectId: bio.projectId, userId: aide })).role, 'commenter')
})

test('a teacher\'s own upload: they teach every class in it; no other teacher\'s or admin\'s details are kept', async () => {
  const w = world()
  await seedPerson(w, 'teacher')
  const out = await w.service.importCsv({ kind: 'person', userId: 'teacher' }, { bytes: sampleZip(), scope: 'teacher' })
  assert.equal(out.ok, true)
  const list = await w.service.listClasses({ kind: 'person', userId: 'teacher' })
  assert.equal(list.classes.length, 2)
  assert.ok(list.classes.every((c) => c.role === 'teacher'))
  const kept = w.stores.identities.all().map((r) => r.externalId).sort()
  assert.deepEqual(kept, ['teacher:teacher', 'u1', 'u2', 'u3', 'u4'])
})

test('nothing a roster must never carry is written to any store', async () => {
  const w = world()
  await seedPerson(w, admin.userId)
  await w.service.importCsv(admin, { bytes: sampleZip({ version: '1.2' }), scope: 'district' })
  const everything = JSON.stringify(Object.fromEntries(Object.entries(w.stores).map(([name, store]) => [name, store.all()])))
  for (const field of NEVER_STORED) assert.ok(!everything.includes(`"${field}"`), field)
  assert.doesNotMatch(everything, /2011-03-04|rosa@example|"Rivera"|students\.mvsd\.example/)
})

test('connections: only the people who oversee one see it; status shows counts and error codes only', async () => {
  const w = world()
  await seedPerson(w, admin.userId)
  await seedPerson(w, 'stranger')
  const { connectionId } = await w.service.importCsv(admin, { bytes: sampleZip(), scope: 'district' })
  const status = await w.service.status(admin)
  assert.equal(status.connections.length, 1)
  assert.equal(status.connections[0].lastRun.ok, true)
  assert.doesNotMatch(JSON.stringify(status), /Maya|Rivera|Jordan/)
  assert.deepEqual((await w.service.status({ kind: 'person', userId: 'stranger' })).connections, [])
  await assert.rejects(w.service.syncNow({ kind: 'person', userId: 'stranger' }, connectionId), /no such school connection/)
  await assert.rejects(w.service.setSchoolBand(admin, connectionId, { schoolId: 's1', band: '13-17', reason: '' }), /Say why/)
  await w.service.setSchoolBand(admin, connectionId, { schoolId: 's1', band: '13-17', reason: 'Grades 9 to 12 only' })
  assert.ok(w.audit.some((e) => e.action === 'roster.ageBandSet' && e.details.reason === 'Grades 9 to 12 only'))
  const exported = await w.service.exportAll(admin, connectionId)
  assert.equal(exported.classes.length, 2)
  assert.ok(exported.people.every((p) => !('email' in p)))
})

test('Clever or ClassLink sign-in: a rostered teacher gets their waiting classes; an unknown student is refused', async () => {
  const w = world()
  await seedPerson(w, admin.userId)
  // Jordan already has an account with the roster address: the roster never takes it over by the address
  await seedPerson(w, 'jordan-own', { emails: [{ address: 'jlee@mvsd.example', verified: true }] })
  await w.service.importCsv(admin, { bytes: sampleZip(), scope: 'district' })
  const bio = await classRow(w, 'k-bio-3')
  assert.equal(bio.projectId, null)
  assert.equal(bio.waiting, 'teacher')
  const conn = await w.stores.connections.findOne({})
  const who = { source: 'csv', districtId: conn.districtId, externalId: 't1', types: ['teacher'] }
  await assert.rejects(w.service.signInRostered(who), (e) => e.code === 'link_account')
  // a hand-off opened in someone else's account links nothing: the account must hold the roster's school address
  await assert.rejects(w.service.linkAccount(admin, who), (e) => e.code === 'wrong_account')
  assert.equal((await identity(w, 't1')).userId, null)
  // signed in to their own account, they link it explicitly
  const linked = await w.service.linkAccount({ kind: 'person', userId: 'jordan-own' }, who)
  assert.equal(linked.userId, 'jordan-own')
  const made = await classRow(w, 'k-bio-3')
  assert.ok(made.projectId)
  assert.equal((await w.stores.projects.findOne({ _id: made.projectId })).ownerId, 'jordan-own')
  await assert.rejects(w.service.signInRostered({ source: 'csv', districtId: conn.districtId, externalId: 'nobody', types: ['student'] }), (e) => e.code === 'not_rostered')
  await assert.rejects(w.service.signInRostered({ source: 'clever', districtId: 'unknown', externalId: 'x', types: ['teacher'] }), (e) => e.code === 'district_not_connected')
})

test('rollover: last term\'s class is a read-only archive for everyone, its teacher included', async () => {
  const w = world()
  await seedPerson(w, admin.userId)
  await w.service.importCsv(admin, { bytes: sampleZip(), scope: 'district' })
  const bio = await classRow(w, 'k-bio-3')
  const teacher = (await identity(w, 't1')).userId
  const aide = (await identity(w, 'a1')).userId
  await w.stores.slates.insertOne({ _id: 'plan', userId: teacher, projectId: bio.projectId })
  assert.equal(await w.access.roleFor({ _id: teacher }, bio.projectId), 'owner')
  assert.equal(await w.access.slateInArchive({ projectId: bio.projectId }), false)
  w.tick(Date.parse('2027-01-17T00:00:00Z') - w.at())
  await w.service.sweep()
  // nobody changes it any more: the project role of each is viewer, and its slates are in an archive
  assert.equal(await w.access.roleFor({ _id: teacher }, bio.projectId), 'viewer')
  assert.equal(await w.access.roleFor({ _id: aide }, bio.projectId), 'viewer')
  assert.equal(await w.access.slateProjectRole({ projectId: bio.projectId }, { _id: teacher }), 'viewer')
  assert.equal(await w.access.slateInArchive({ projectId: bio.projectId }), true)
  assert.equal(await w.access.slateInArchive({ projectId: null }), false)
  // the class says so
  const list = await w.service.listClasses({ kind: 'person', userId: teacher })
  assert.equal(list.classes.find((c) => c.classId === bio._id).lastTerm, true)
})

test('copy forward: the teacher\'s slates and folders into this term\'s class, never students\' work; once; teacher only', async () => {
  const w = world()
  await seedPerson(w, admin.userId)
  await w.service.importCsv(admin, { bytes: sampleZip(), scope: 'district' })
  const bio = await classRow(w, 'k-bio-3')
  const teacher = (await identity(w, 't1')).userId
  const aide = (await identity(w, 'a1')).userId
  const maya = (await identity(w, 'u1')).userId
  // the teacher's lesson in the class, a unit folder with another, the aide's rubric, and Maya's own work
  await w.stores.projects.insertOne({ _id: 'unit1', ownerId: teacher, orgId: bio.orgId, rootId: bio.projectId, parentId: bio.projectId, depth: 1, name: 'Unit 1' })
  await w.stores.slates.insertOne({ _id: 'lesson', userId: teacher, projectId: bio.projectId, options: { name: 'Lesson' } })
  await w.stores.slates.insertOne({ _id: 'cells', userId: teacher, projectId: 'unit1', options: { name: 'Cells' } })
  await w.stores.slates.insertOne({ _id: 'rubric', userId: aide, projectId: bio.projectId, options: { name: 'Rubric' } })
  await w.stores.slates.insertOne({ _id: 'maya-work', userId: maya, projectId: 'unit1', options: { name: 'My cell' } })
  // a slate by someone who is neither the teacher nor a co-teacher (no account any more, or a guest): never copied
  await w.stores.slates.insertOne({ _id: 'stranger', userId: 'gone-account', projectId: bio.projectId, options: { name: 'Not ours' } })
  w.tick(Date.parse('2027-01-17T00:00:00Z') - w.at())
  await w.service.sweep()
  // the new term's class (the teacher's own, typed in)
  const spring = await w.service.createClass({ kind: 'person', userId: teacher }, { name: 'Biology 1 Spring', ages: '13+' })
  // a co-teacher does not copy the teacher's class forward
  await assert.rejects(w.service.copyForward({ kind: 'person', userId: aide }, { fromClassId: bio._id, toClassId: spring.classId }), (e) => e.code === 'not_found' || e.code === 'teacher_only')
  // nor into last term's class, nor into itself
  await assert.rejects(w.service.copyForward({ kind: 'person', userId: teacher }, { fromClassId: spring.classId, toClassId: bio._id }), (e) => e.code === 'read_only')
  await assert.rejects(w.service.copyForward({ kind: 'person', userId: teacher }, { fromClassId: bio._id, toClassId: bio._id }), (e) => e.code === 'invalid_request')
  const out = await w.service.copyForward({ kind: 'person', userId: teacher }, { fromClassId: bio._id, toClassId: spring.classId })
  assert.deepEqual([out.copied, out.folders], [3, 1])
  const copies = w.stores.slates.all().filter((slate) => slate.copiedFrom)
  assert.deepEqual(copies.map((slate) => slate.copiedFrom).sort(), ['cells', 'lesson', 'rubric'])
  assert.ok(copies.every((slate) => slate.userId === teacher), 'the copies are the teacher\'s')
  assert.ok(!copies.some((slate) => slate.copiedFrom === 'maya-work'), 'a student\'s work is never copied')
  assert.ok(!copies.some((slate) => slate.copiedFrom === 'stranger'), 'only the teacher\'s and co-teachers\' slates are copied')
  // the folder came along, under the new class, and its slate is in it
  const unit = await w.stores.projects.findOne({ rootId: spring.projectId, name: 'Unit 1' })
  assert.ok(unit && unit.parentId === spring.projectId)
  assert.equal(copies.find((slate) => slate.copiedFrom === 'cells').projectId, unit._id)
  assert.equal(copies.find((slate) => slate.copiedFrom === 'lesson').projectId, spring.projectId)
  // last term's class is as it was
  assert.equal(w.stores.slates.all().filter((slate) => slate.projectId === bio.projectId || slate.projectId === 'unit1').length, 5)
  assert.equal(await w.access.roleFor({ _id: teacher }, spring.projectId), 'owner')
  // once: a second copy (a retry, a double click) is refused, not doubled
  await assert.rejects(w.service.copyForward({ kind: 'person', userId: teacher }, { fromClassId: bio._id, toClassId: spring.classId }), (e) => e.code === 'already_copied')
  assert.equal(w.stores.slates.all().filter((slate) => slate.copiedFrom).length, 3)
  assert.ok(w.audit.some((e) => e.action === 'class.copiedForward' && e.details.count === 3))
})

test('the district lets students 13 and over link Google or Microsoft sign-in; a teacher\'s own roster never does', async () => {
  const w = world()
  await seedPerson(w, admin.userId)
  const { connectionId } = await w.service.importCsv(admin, { bytes: sampleZip(), scope: 'district' })
  const maya = (await identity(w, 'u1')).userId
  assert.equal((await w.stores.users.findOne({ _id: maya })).classroom.signIn, false, 'off until the district turns it on')
  const view = await w.service.setPolicy(admin, connectionId, { studentSignIn: true })
  assert.equal(view.policy.studentSignIn, true)
  assert.equal((await w.stores.users.findOne({ _id: maya })).classroom.signIn, true, 'the student account follows the district')
  await w.service.setPolicy(admin, connectionId, { studentSignIn: false })
  assert.equal((await w.stores.users.findOne({ _id: maya })).classroom.signIn, false)
  // a teacher's own file or typed-in class has no district to allow it
  await seedPerson(w, 'teacher')
  const own = await w.service.importCsv({ kind: 'person', userId: 'teacher' }, { bytes: sampleZip(), scope: 'teacher' })
  await assert.rejects(w.service.setPolicy({ kind: 'person', userId: 'teacher' }, own.connectionId, { studentSignIn: true }), (e) => e.code === 'district_only')
})

test('a class from a past term takes no new students by any path: typed names, the class code, a later roster sync (403 read_only)', async () => {
  const w = world()
  await seedPerson(w, 'teacher')
  const me = { kind: 'person', userId: 'teacher' }
  // a teacher's own class: this term's takes names; last term's (the rollover's readOnly) refuses them
  const now = await w.service.createClass(me, { name: 'AP Bio', namesText: 'Ava Ng', ages: '13+' })
  const later = await w.service.addStudents(me, now.classId, { namesText: 'Sam Ortiz' })
  assert.deepEqual(later.students.map((s) => s.name), ['Ava N.', 'Sam O.'], 'a current-term class still takes names')
  const past = await w.service.createClass(me, { name: 'Chem', namesText: 'Lee Park', ages: '13+' })
  await w.stores.classes.updateOne({ _id: past.classId }, { $set: { readOnly: true } })
  const refusedAdd = await w.service.addStudents(me, past.classId, { namesText: 'New Kid' }).then(() => null, (e) => e)
  assert.ok(refusedAdd, 'adding names to a past-term class is refused')
  assert.equal(refusedAdd.status, 403)
  assert.equal(refusedAdd.code, 'read_only')
  assert.match(refusedAdd.message, /past term and is read-only/)
  assert.equal((await w.stores.classes.findOne({ _id: past.classId })).studentIds.length, 1, 'nobody was added')
  // the class code: a student cannot take a seat in last term's class either
  const looked = await w.service.lookupCode(past.code)
  const secret = past.link.split('#k=')[1]
  const refusedSeat = await w.service.claimSeat({ code: past.code, secret, studentId: looked.names[0].studentId }).then(() => null, (e) => e)
  assert.equal(refusedSeat?.status, 403)
  assert.equal(refusedSeat?.code, 'read_only')
  // this term's class still seats a student by its code
  const nowLooked = await w.service.lookupCode(now.code)
  const joined = await w.service.claimSeat({ code: now.code, secret: now.link.split('#k=')[1], studentId: nowLooked.names[0].studentId })
  assert.equal(await w.access.roleFor({ _id: joined.userId }, now.projectId), 'viewer')

  // a district roster: after the rollover, a sync that adds a student to last term's class does not put them in it
  const v = world()
  await seedPerson(v, admin.userId)
  const without = ENROLLMENTS.split('\r\n').filter((line) => !line.startsWith('e4,')).join('\r\n')
  const { connectionId } = await v.service.importCsv(admin, { bytes: sampleZip({ overrides: { 'enrollments.csv': without } }), scope: 'district' })
  assert.ok(!(await classRow(v, 'k-bio-3')).studentIds.includes('u2'))
  v.tick(Date.parse('2027-01-17T00:00:00Z') - v.at())
  await v.service.sweep()
  assert.equal((await classRow(v, 'k-bio-3')).readOnly, true)
  await v.service.importCsv(admin, { bytes: sampleZip(), connectionId })
  const bio = await classRow(v, 'k-bio-3')
  assert.ok(!bio.studentIds.includes('u2'), 'no new student in last term\'s class')
  const u2 = (await identity(v, 'u2'))?.userId
  if (u2) assert.equal(await v.access.roleFor({ _id: u2 }, bio.projectId), null, 'and no access to it')
})
