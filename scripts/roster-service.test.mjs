// Slatebox Classes end to end on in-memory stores (server/roster/service.mjs): a district uploads
// the sample OneRoster zip and each teacher gets one team with their classes as projects; students
// are 'student' members with viewer (learner) grants and are never reached by the team's team-wide
// grants; the same upload twice changes nothing; a leaver loses access at once and comes back with
// their work; a tombstone blocks; a failed run archives nothing; a teacher's own class from typed
// names (the under-13 attestation, sign-in cards, a 13+ class code); disconnect and the 30-day
// sweep; and nothing a roster must never carry is written anywhere.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildEntry } from '../web/app/server/audit/events.mjs'
import { createRosterService, ATTESTATION_TEXT, PAST_TERM_REFUSAL, PAST_TERM_JOIN_REFUSAL, SCHOOL_ADMIN_REFUSAL } from '../web/app/server/roster/service.mjs'
import { hashOf } from '../web/app/server/roster/class-codes.mjs'
import { createAccountMaker } from '../web/app/server/roster/make-account.mjs'
import { isAddress } from '../web/app/imports/api/common/confirm-address.mjs'
import { billableMembers } from '../web/app/server/business-billing.mjs'
import { saveNativeSlate } from '../web/app/server/methods/native-slate-save.mjs'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import { PATCH_VERSION } from '../web/app/imports/api/common/slate-save-patch.mjs'
import { classesAddStudents, rostersConnectOneRoster, rostersImportCsv } from '../web/app/server/actions/rosters.mjs'
import { readOneRosterZip } from '../web/app/server/roster/oneroster-csv.mjs'
import { NEVER_STORED, RosterError } from '../web/app/server/roster/model.mjs'
import { createProjectAccess } from '../web/app/server/projects/project-access.mjs'
import { endPausedSignOn } from '../web/app/server/teams/leave-traces.mjs'
import { byName, memoryCollection } from './fixtures/roster/memory-store.mjs'
import { sampleZip, csv, USERS_11, ENROLLMENTS, CLASSES } from './fixtures/roster/oneroster-sample.mjs'

const DAY = 24 * 60 * 60 * 1000
const HOUR = 60 * 60 * 1000

function world({ start = Date.parse('2026-09-01T12:00:00Z') } = {}) {
  let clock = start
  let ids = 0
  const stores = Object.fromEntries(['users', 'organizations', 'permissions', 'projects', 'projectAccess', 'slates', 'connections', 'identities', 'classes', 'runs'].map((name) => [name, memoryCollection()]))
  const audit = []
  const ended = []
  const named = []
  const left = []
  const deleted = { accounts: [], projects: [] }
  const feed = []
  const serverAdmins = []
  const asked = []
  const io = {
    newId: () => `id${(ids += 1)}`,
    now: () => clock,
    // what the log itself would refuse is no entry here either
    audit: async (entry) => { buildEntry({ scope: 'server', via: 'app', at: clock, ...entry }); audit.push(entry) },
    adminClaim: 'admin-claim',
    codeKey: 'test-code-key',
    origin: () => 'https://app.example.test',
    endSessions: async (userId) => ended.push(userId),
    endNamedAccess: async (userId, orgId) => { named.push(['ended', userId, orgId]) },
    membershipStarting: async (userId, orgId) => { named.push(['starting', userId, orgId]) },
    leftTeam: async (userId, orgId) => { left.push([userId, orgId]) },
    // who was out of the team already when its open slates are asked again
    askedAgain: async (orgId) => { asked.push([orgId, (await stores.users.find({ teams: { $elemMatch: { orgId, disabled: true } } }).toArray()).map((one) => one._id).sort()]) },
    seal: (owner, text) => ({ sealed: Buffer.from(String(text)).toString('base64'), owner: `${owner.ownerType}:${owner.ownerId}` }),
    open: (_owner, cipher) => Buffer.from(cipher.sealed, 'base64').toString(),
    async createAccount({ first, last, email, classroom }) {
      const _id = `acct${(ids += 1)}`
      await stores.users.insertOne({ _id, profile: { firstName: first, lastName: last }, emails: email ? [{ address: email, verified: false }] : [], ...(classroom && { classroom }), createdByRoster: true })
      return _id
    },
    readers: {
      csv: (bytes) => readOneRosterZip(bytes),
      // a OneRoster feed: each read answers the next roster queued in feed; with none queued it cannot be reached
      oneroster: () => ({ probe: async () => '1.2', read: async () => { if (!feed.length) throw new Error('unreachable'); return feed.shift() } }),
    },
    // this server's administrators (self-host): none unless a test names one
    isServerAdmin: async (userId) => serverAdmins.includes(userId),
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
  const service = createRosterService({ stores: { collection: byName(), ...stores }, io })
  const access = createProjectAccess({ projects: stores.projects, projectAccess: stores.projectAccess, users: stores.users, isTeamAdmin: async (userId) => Boolean(await stores.permissions.findOne({ userId, claimId: 'admin-claim' })) })
  return { stores, io, service, access, audit, ended, named, left, asked, deleted, feed, serverAdmins, tick: (ms) => { clock += ms }, at: () => clock }
}

const admin = { kind: 'person', userId: 'district-admin' }
async function seedPerson(w, _id, extra = {}) {
  await w.stores.users.insertOne({ _id, profile: { firstName: 'Pat', lastName: 'Morgan' }, emails: [{ address: `${_id}@example.test`, verified: true }], ...extra })
}
// a verified school admin: owns a team, and a verified school address (Settings › Education), renewed through 2030
const VERIFIED = Object.freeze({ status: 'verified', track: 'k12', domain: 'mvsd.example', source: 'email-link', verifiedAt: Date.parse('2026-08-01T00:00:00Z'), expiresAt: Date.parse('2030-08-01T00:00:00Z') })
async function seedSchoolAdmin(w, _id = admin.userId, extra = {}) {
  await w.stores.organizations.insertOne({ _id: `${_id}-team`, name: 'District office', createdByUserId: _id })
  await seedPerson(w, _id, { orgId: `${_id}-team`, isOrgOwner: true, teams: [{ orgId: `${_id}-team`, owner: true, via: 'create' }], education: { ...VERIFIED }, ...extra })
}
const identity = (w, externalId) => w.stores.identities.findOne({ externalId })
const classRow = (w, externalId) => w.stores.classes.findOne({ externalId })

test('a district upload: one team per teacher, classes as projects, students as narrow members with learner grants', async () => {
  const w = world()
  await seedSchoolAdmin(w)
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
  await seedSchoolAdmin(w)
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
  await seedSchoolAdmin(w)
  const first = await w.service.importCsv(admin, { bytes: sampleZip(), scope: 'district' })
  const before = JSON.stringify([w.stores.projects.all(), w.stores.projectAccess.all(), w.stores.users.all().map(({ _id, teams }) => ({ _id, teams }))])
  const again = await w.service.importCsv(admin, { bytes: sampleZip(), connectionId: first.connectionId })
  assert.equal(again.changes, 0)
  assert.equal(JSON.stringify([w.stores.projects.all(), w.stores.projectAccess.all(), w.stores.users.all().map(({ _id, teams }) => ({ _id, teams }))]), before)
})

test('a leaver loses access at once, comes back with their work; a tombstone blocks; a failed run archives nothing', async () => {
  const w = world()
  await seedSchoolAdmin(w)
  const { connectionId } = await w.service.importCsv(admin, { bytes: sampleZip(), scope: 'district' })
  const bio = await classRow(w, 'k-bio-3')
  const noah = (await identity(w, 'u2')).userId
  await w.stores.slates.insertOne({ _id: 'noah-copy', userId: noah, projectId: bio.projectId })
  const without = USERS_11.split('\r\n').filter((line) => !line.startsWith('u2,')).join('\r\n')
  await w.service.importCsv(admin, { bytes: sampleZip({ overrides: { 'users.csv': without } }), connectionId })
  assert.ok((await identity(w, 'u2')).archivedAt)
  assert.equal(await w.access.roleFor({ _id: noah }, bio.projectId), null, 'access gone at once')
  assert.ok(w.ended.includes(noah), 'signed out everywhere')
  assert.deepEqual(w.named.filter(([, userId]) => userId === noah).at(-1), ['ended', noah, bio.orgId], 'and their names on the team\'s slates end')
  const copy = await w.stores.slates.findOne({ _id: 'noah-copy' })
  const folder = await w.stores.projects.findOne({ _id: copy.projectId })
  assert.equal(folder.name, 'Left the class')
  assert.equal(folder.hidden, true)
  // back within 30 days: restored, same account
  w.tick(10 * DAY)
  await w.service.importCsv(admin, { bytes: sampleZip(), connectionId })
  assert.equal((await identity(w, 'u2')).archivedAt, undefined)
  assert.equal((await identity(w, 'u2')).userId, noah)
  assert.deepEqual(w.named.filter(([, userId]) => userId === noah).at(-1), ['starting', noah, bio.orgId], 'names from before do not return with them')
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

// ENROLLMENTS without the named rows; two: Jordan's second Biology class too, with Maya, Noah and the aide in it.
const enrolled = ({ without = [], two = false } = {}) => sampleZip({ overrides: {
  ...(two && { 'classes.csv': CLASSES + 'k-bio-4,active,2026-08-01T00:00:00Z,Biology 1,09,c-bio,BIO1-4,scheduled,Room 12,s2,"y27,fall",science,,4\r\n' }),
  'enrollments.csv': (ENROLLMENTS + (two ? 'f1,active,,k-bio-4,s2,t1,teacher,true,,\r\nf2,active,,k-bio-4,s2,a1,aide,false,,\r\nf3,active,,k-bio-4,s2,u1,student,false,,\r\nf4,active,,k-bio-4,s2,u2,student,false,,\r\n' : ''))
    .split('\r\n').filter((line) => !without.includes(line.split(',')[0])).join('\r\n'),
} })
const membershipOf = async (w, userId, orgId) => (await w.stores.users.findOne({ _id: userId })).teams.find((m) => m.orgId === orgId)

test('out of their last class in the team, a person leaves the team and what they hold in its projects; in another class, neither', async () => {
  const w = world()
  await seedSchoolAdmin(w)
  const { connectionId } = await w.service.importCsv(admin, { bytes: enrolled({ two: true }), scope: 'district' })
  const { orgId } = await classRow(w, 'k-bio-3')
  assert.equal((await classRow(w, 'k-bio-4')).orgId, orgId)
  const maya = (await identity(w, 'u1')).userId
  const min = (await identity(w, 'a1')).userId
  await w.service.importCsv(admin, { bytes: enrolled({ two: true, without: ['e2', 'e3'] }), connectionId })
  assert.deepEqual((await classRow(w, 'k-bio-3')).studentIds.includes('u1'), false)
  assert.deepEqual(w.left, [])
  for (const id of [maya, min]) assert.equal((await membershipOf(w, id, orgId)).disabled, undefined)
  await w.service.importCsv(admin, { bytes: enrolled({ two: true, without: ['e2', 'e3', 'f2', 'f3'] }), connectionId })
  assert.deepEqual(w.left.sort(), [[maya, orgId], [min, orgId]].sort())
  for (const id of [maya, min]) assert.equal((await membershipOf(w, id, orgId)).disabled, true)
  // what they had open of the team's projects is asked again once for both, when both are out
  assert.deepEqual(w.asked, [[orgId, [maya, min].sort()]])
  await w.service.importCsv(admin, { bytes: enrolled({ two: true, without: ['e2', 'e3', 'f2', 'f3'] }), connectionId })
  assert.equal(w.asked.length, 1, 'and not at every sync')
})

test('out of the team by the roster: the team\'s own sign-on lets go of whoever is in another team too, never of a student', async () => {
  const w = world()
  await seedSchoolAdmin(w)
  const ssoConnections = memoryCollection()
  await ssoConnections.insertOne({ _id: 'other-sso', orgId: 'club' })
  const said = []
  w.io.membershipTurnedOff = async (orgId, userId) => {
    said.push([userId, orgId, (await membershipOf(w, userId, orgId)).disabled === true])
    await endPausedSignOn({ users: w.stores.users, ssoConnections }, { userId, orgId })
  }
  const { connectionId } = await w.service.importCsv(admin, { bytes: enrolled(), scope: 'district' })
  const { orgId } = await classRow(w, 'k-bio-3')
  await ssoConnections.insertOne({ _id: 'school-sso', orgId })
  const maya = (await identity(w, 'u1')).userId
  const min = (await identity(w, 'a1')).userId
  for (const userId of [maya, min]) {
    await w.stores.users.updateOne({ _id: userId }, { $set: { services: { sso: { connectionId: 'school-sso' } } }, $push: { teams: { orgId: 'club', owner: false, via: 'invite' } } })
  }
  await w.service.importCsv(admin, { bytes: enrolled({ without: ['e2', 'e3'] }), connectionId })
  assert.deepEqual([maya, min].map((id) => said.filter(([userId, team]) => userId === id && team === orgId).map(([, , off]) => off)), [[false, true], [false, true]], 'asked while the membership is still on, and once more after')
  for (const userId of [maya, min]) assert.equal((await membershipOf(w, userId, orgId)).disabled, true)
  assert.equal((await w.stores.users.findOne({ _id: min })).services.sso, undefined, 'the co-teacher signs in for their other team')
  assert.equal((await w.stores.users.findOne({ _id: maya })).services.sso.connectionId, 'school-sso', 'a school-made student account is as it was')
})

test('a run that stops after the first of two is out still asks again for that one', async () => {
  const w = world()
  await seedSchoolAdmin(w)
  const { connectionId } = await w.service.importCsv(admin, { bytes: enrolled(), scope: 'district' })
  const { orgId } = await classRow(w, 'k-bio-3')
  const leftTeam = w.io.leftTeam
  w.io.leftTeam = async (userId, team) => { if (w.left.length) throw new Error('the database went away'); await leftTeam(userId, team) }
  await assert.rejects(w.service.importCsv(admin, { bytes: enrolled({ without: ['e2', 'e3'] }), connectionId }), /went away/)
  assert.deepEqual(w.asked, [[orgId, [w.left[0][0]]]])
})

test('two students taken out at the same moment: the team\'s slates are asked again once each is out, whichever ends first', async () => {
  const w = world()
  const me = { kind: 'person', userId: 'pat' }
  await seedPerson(w, 'pat', { education: { ...VERIFIED } })
  const { classId } = await w.service.createClass(me, { name: 'Room 4', namesText: 'Maya Rivera\nNoah Khan\nAnn Bell', ages: '13+' })
  const { orgId, studentIds } = await w.stores.classes.findOne({ _id: classId })
  const [first, second] = studentIds
  for (const externalId of [first, second]) {
    await w.stores.users.insertOne({ _id: `s-${externalId}`, orgId, createdByRoster: true, classroom: { student: true }, teams: [{ orgId, via: 'roster', role: 'student' }] })
    await w.stores.identities.updateOne({ externalId }, { $set: { userId: `s-${externalId}` } })
  }
  // the second goes, from start to end, just before the first one's membership is written off
  const write = w.stores.users.updateOne.bind(w.stores.users)
  let meanwhile = null
  w.stores.users.updateOne = async (selector, change, ...rest) => {
    const off = JSON.stringify([selector, change]).includes(`s-${first}`) && JSON.stringify(change).includes('"disabled":true')
    if (off && !meanwhile) await (meanwhile = w.service.removeStudent(me, classId, second))
    return write(selector, change, ...rest)
  }
  w.asked.length = 0
  await w.service.removeStudent(me, classId, first)
  assert.ok(meanwhile, 'the two did overlap')
  assert.deepEqual(w.asked.map(([, out]) => out), [[`s-${second}`], [`s-${first}`, `s-${second}`].sort()])
  assert.deepEqual((await w.stores.connections.find({}).toArray()).flatMap((one) => one.toAsk ?? []), [], 'and nothing is left to ask')
})

test('someone in the team by invitation stays in it, with what they hold, when their class ends', async () => {
  const w = world()
  await seedSchoolAdmin(w)
  const { connectionId } = await w.service.importCsv(admin, { bytes: enrolled(), scope: 'district' })
  const { orgId } = await classRow(w, 'k-bio-3')
  const min = (await identity(w, 'a1')).userId
  await w.stores.users.updateOne({ _id: min }, { $set: { teams: [{ ...(await membershipOf(w, min, orgId)), via: 'invite' }] } })
  await w.service.importCsv(admin, { bytes: enrolled({ without: ['e2'] }), connectionId })
  assert.deepEqual((await classRow(w, 'k-bio-3')).coTeacherIds, [])
  assert.equal((await membershipOf(w, min, orgId)).disabled, undefined)
  assert.deepEqual(w.left, [])
})

test('a class the same team has through another school connection keeps them in the team', async () => {
  const w = world()
  await seedSchoolAdmin(w)
  const { connectionId } = await w.service.importCsv(admin, { bytes: enrolled(), scope: 'district' })
  const { orgId } = await classRow(w, 'k-bio-3')
  const maya = (await identity(w, 'u1')).userId
  await w.stores.identities.insertOne({ _id: 'other-row', connectionId: 'other', source: 'csv', externalId: 'm-9', role: 'student', userId: maya })
  await w.stores.classes.insertOne({ _id: 'other-class', connectionId: 'other', externalId: 'art', orgId, projectId: 'art-project', studentIds: ['m-9'], coTeacherIds: [], archivedAt: null })
  await w.service.importCsv(admin, { bytes: enrolled({ without: ['e3'] }), connectionId })
  assert.deepEqual(w.left, [])
  assert.equal((await membershipOf(w, maya, orgId)).disabled, undefined)
  // the same external id at another connection is another person
  await w.stores.classes.updateOne({ _id: 'other-class' }, { $set: { studentIds: ['u2'] } })
  await w.service.importCsv(admin, { bytes: enrolled({ without: ['e3', 'e4'] }), connectionId })
  await w.service.confirmRemoval(admin, connectionId, (await w.stores.connections.findOne({ _id: connectionId })).stopped.key)
  assert.deepEqual(w.left.sort(), [[maya, orgId], [(await identity(w, 'u2')).userId, orgId]].sort())
})

// Biology 1 in period 3 and in period 4, the same teacher's: who (a student, a co-teacher) sits in which, beside a student who is in both.
const BIO4 = 'k-bio-4,active,2026-08-01T00:00:00Z,Biology 1,09,c-bio,BIO1-4,scheduled,Room 12,s2,"y27,fall",science,,4\r\n'
const seated = (bio) => sampleZip({ overrides: {
  'classes.csv': CLASSES + BIO4,
  'enrollments.csv': ENROLLMENTS.split('\r\n').filter((line) => !['e2', 'e3'].includes(line.split(',')[0])).join('\r\n')
    + `f1,active,,k-bio-4,s2,t1,teacher,true,,\r\nf4,active,,k-bio-4,s2,u2,student,false,,\r\n${bio ? `g1,active,,${bio},s2,a1,aide,false,,\r\ng2,active,,${bio},s2,u1,student,false,,\r\n` : ''}`,
} })
// what each person holds: their membership of the class's team, and their role in each class
async function holds(w) {
  const out = {}
  const byProject = new Map((await w.stores.classes.find({}).toArray()).map((row) => [row.projectId, row]))
  for (const externalId of ['a1', 'u1', 'u2']) {
    const row = await identity(w, externalId)
    const grants = row?.userId ? await w.stores.projectAccess.find({ userId: row.userId }).toArray() : []
    const user = row?.userId && await w.stores.users.findOne({ _id: row.userId })
    out[externalId] = { teams: (user?.teams || []).filter((m) => !m.disabled).length, grants: grants.map((g) => `${byProject.get(g.projectId)?.externalId}:${g.role}`).sort() }
  }
  for (const row of byProject.values()) out[row.externalId] = [[...row.studentIds].sort(), [...row.coTeacherIds].sort(), Boolean(row.archivedAt), row.seating !== undefined]
  return out
}

for (const [from, to] of [['k-bio-3', 'k-bio-4'], ['k-bio-4', 'k-bio-3']]) {
  test(`a student and a co-teacher moved from ${from} to ${to} by one sync never leave the team`, async () => {
    const w = world()
    await seedSchoolAdmin(w)
    const { connectionId } = await w.service.importCsv(admin, { bytes: seated(from), scope: 'district' })
    const { orgId } = await classRow(w, from)
    const ids = [(await identity(w, 'u1')).userId, (await identity(w, 'a1')).userId]
    w.named.length = 0
    await w.service.importCsv(admin, { bytes: seated(to), connectionId })
    assert.deepEqual([w.left, w.named], [[], []])
    for (const id of ids) assert.equal((await membershipOf(w, id, orgId)).disabled, undefined)
    assert.equal(await w.stores.classes.countDocuments({ seating: { $exists: true } }), 0)
    assert.deepEqual([(await holds(w)).u1.grants, (await holds(w)).a1.grants], [[`${to}:viewer`], [`${to}:editor`]])
  })
}

// every write a run makes, and each step of leaving, stopped once: the next run ends where one that never stopped does
const WRITES = ['insertOne', 'updateOne', 'updateMany', 'deleteOne', 'deleteMany']
function stopAt(w, nth) {
  let seen = 0
  const undo = []
  const wrap = (owner, name) => {
    const real = owner[name]
    if (typeof real !== 'function') return
    owner[name] = async (...args) => { seen += 1; if (seen === nth) throw new Error('stopped'); return real.apply(owner, args) }
    undo.push(() => { owner[name] = real })
  }
  for (const name of ['users', 'projects', 'projectAccess', 'classes', 'slates']) for (const write of WRITES) wrap(w.stores[name], write)
  for (const step of ['leftTeam', 'endNamedAccess', 'keepPublished']) wrap(w.io, step)
  return () => { undo.forEach((back) => back()); return seen }
}
for (const [name, before, after] of [
  ['people move between classes', 'k-bio-3', 'k-bio-4'],
  ['people move back', 'k-bio-4', 'k-bio-3'],
  ['people are out of their last class', 'k-bio-3', null],
]) {
  test(`a sync that stops anywhere is finished by the next one: ${name}`, async () => {
    const start = async () => {
      const w = world()
      await seedSchoolAdmin(w)
      const { connectionId } = await w.service.importCsv(admin, { bytes: seated(before), scope: 'district' })
      return { w, connectionId, sync: () => w.service.importCsv(admin, { bytes: seated(after), connectionId }) }
    }
    const whole = await start()
    const count = stopAt(whole.w, 0)
    await whole.sync()
    const writes = count()
    const want = await holds(whole.w)
    assert.ok(writes > 5)
    for (let nth = 1; nth <= writes; nth += 1) {
      const { w, sync } = await start()
      const { orgId } = await classRow(w, 'k-bio-3')
      const go = stopAt(w, nth)
      await assert.rejects(sync(), /stopped/, `write ${nth}`)
      go()
      // stopped on the way, nobody who stays in a class is out of the team
      if (after) for (const id of ['u1', 'a1']) assert.equal((await membershipOf(w, (await identity(w, id)).userId, orgId)).disabled, undefined, `write ${nth}`)
      await sync()
      assert.deepEqual(await holds(w), want, `write ${nth}`)
      if (!after) assert.deepEqual([...new Set(w.left.map(([id]) => id))].length, 2, `write ${nth}: what leaving does was done for both`)
      const left = w.left.length
      await sync()
      assert.deepEqual([await holds(w), w.left.length], [want, left], 'and again changes nothing')
    }
  })
}

test('a first sync that stops anywhere, and a disconnect that does, are finished by the next', async () => {
  const first = async (nth) => {
    const w = world()
    await seedSchoolAdmin(w)
    const { connectionId } = await w.service.importCsv(admin, { bytes: seated(null), scope: 'district' })
    // every class and who is in it, anew
    for (const name of ['classes', 'projects', 'projectAccess']) await w.stores[name].deleteMany({})
    const done = stopAt(w, nth)
    const sync = () => w.service.importCsv(admin, { bytes: seated('k-bio-4'), connectionId })
    if (nth) await assert.rejects(sync(), /stopped/, `write ${nth}`)
    else await sync()
    const writes = done()
    if (nth) await sync()
    return { w, writes, connectionId, held: await holds(w) }
  }
  const whole = await first(0)
  for (let nth = 1; nth <= whole.writes; nth += 1) assert.deepEqual((await first(nth)).held, whole.held, `write ${nth}`)
  const count = stopAt(whole.w, 0)
  await whole.w.service.disconnect(admin, whole.connectionId)
  const writes = count()
  const want = await holds(whole.w)
  assert.deepEqual([want.u1.teams, want.u1.grants, want['k-bio-4'][2]], [0, [], true])
  for (let nth = 1; nth <= writes; nth += 1) {
    const { w, connectionId } = await first(0)
    const go = stopAt(w, nth)
    await assert.rejects(w.service.disconnect(admin, connectionId), /stopped/)
    go()
    // the connection says so last: until it does, disconnecting is there to press again
    if ((await w.stores.connections.findOne({ _id: connectionId })).status !== 'disconnected') await w.service.disconnect(admin, connectionId)
    assert.deepEqual(await holds(w), want, `write ${nth}`)
  }
})

test('a teacher back in their classes team: names from before end first; while they are in it, nothing ends', async () => {
  const w = world()
  await seedPerson(w, 'teacher', { profile: { firstName: 'Ada', lastName: 'Okafor' } })
  const me = { kind: 'person', userId: 'teacher' }
  const made = await w.service.createClass(me, { name: 'Room 4', namesText: 'Maya Rivera', ages: '13+' })
  const { orgId } = await w.stores.classes.findOne({ _id: made.classId })
  const theirs = () => w.named.filter(([what, id]) => what === 'starting' && id === 'teacher')
  w.named.length = 0
  await w.service.createClass(me, { name: 'Room 5', namesText: 'Noah Khan', ages: '13+' })
  assert.deepEqual(theirs(), [])
  const { teams } = await w.stores.users.findOne({ _id: 'teacher' })
  await w.stores.users.updateOne({ _id: 'teacher' }, { $set: { teams: teams.filter((m) => m.orgId !== orgId), orgId: null, isOrgOwner: false } })
  await w.stores.permissions.deleteMany({ userId: 'teacher', orgId })
  await w.service.createClass(me, { name: 'Room 6', namesText: 'Ann Bell', ages: '13+' })
  assert.deepEqual(theirs(), [['starting', 'teacher', orgId]])
})

test('a new typed class: a place its teacher takes away in the sharing stays away after the daily sweep', async () => {
  const w = world()
  await seedPerson(w, 'teacher', { profile: { firstName: 'Ada', lastName: 'Okafor' } })
  const me = { kind: 'person', userId: 'teacher' }
  const { classId } = await w.service.createClass(me, { name: 'Room 4', namesText: 'Maya Rivera\nNoah Khan', ages: '13+' })
  await w.service.cards(me, classId)
  const { projectId, studentIds, seating } = await w.stores.classes.findOne({ _id: classId })
  assert.equal(seating, undefined)
  const { userId } = await w.stores.identities.findOne({ externalId: studentIds[0] })
  const places = () => w.stores.projectAccess.countDocuments({ projectId, kind: 'user' })
  const all = await places()
  assert.equal((await w.stores.projectAccess.deleteOne({ projectId, userId })).deletedCount, 1)
  await w.service.sweep()
  assert.equal(await places(), all - 1)
})

test('a student a teacher takes out, stopped anywhere, is out once it is asked again, or after the daily sweep', async () => {
  const typed = async () => {
    const w = world()
    await seedPerson(w, 'teacher', { profile: { firstName: 'Ada', lastName: 'Okafor' } })
    const me = { kind: 'person', userId: 'teacher' }
    const made = await w.service.createClass(me, { name: 'Room 4', namesText: 'Maya Rivera\nNoah Khan', ages: '13+' })
    for (const { studentId } of (await w.service.cards(me, made.classId)).cards) assert.ok((await w.stores.identities.findOne({ externalId: studentId })).userId)
    const id = made.students[0].id || made.students[0].studentId
    const state = async () => {
      const row = await w.stores.classes.findOne({ _id: made.classId })
      const gone = await w.stores.identities.findOne({ externalId: id })
      const user = await w.stores.users.findOne({ _id: gone.userId })
      return { list: row.studentIds.length, listed: row.studentIds.includes(id), removing: row.removing, archived: Boolean(gone.archivedAt), account: Boolean(user.classroom.archivedAt), team: (await membershipOf(w, gone.userId, row.orgId)).disabled === true, places: (await w.stores.projectAccess.find({ userId: gone.userId }).toArray()).length }
    }
    return { w, state, remove: () => w.service.removeStudent(me, made.classId, id) }
  }
  const whole = await typed()
  const count = stopAt(whole.w, 0)
  await whole.remove()
  const writes = count()
  const want = await whole.state()
  assert.deepEqual(want, { list: 1, listed: false, removing: undefined, archived: true, account: true, team: true, places: 0 })
  assert.ok(writes > 6)
  for (const [how, finish] of [['asked again', (one) => one.remove()], ['the sweep', (one) => one.w.service.sweep()]]) {
    for (let nth = 1; nth <= writes; nth += 1) {
      const one = await typed()
      const go = stopAt(one.w, nth)
      await assert.rejects(one.remove(), /stopped/, `write ${nth}`)
      go()
      // the first write is the mark: before it nothing was begun
      if (nth === 1 && how === 'the sweep') continue
      await finish(one)
      assert.deepEqual(await one.state(), want, `${how}, write ${nth}`)
      assert.equal((await one.w.service.sweep()).failed, 0)
    }
  }
  await assert.rejects(whole.remove(), { status: 404 })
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
  const row = await w.stores.classes.findOne({ _id: made.classId })
  assert.equal(row.attestation.by, 'teacher')
  // under 13: no class code, and none can be made
  assert.equal(made.code, undefined)
  assert.equal(made.hasCode, false)
  await assert.rejects(w.service.rotateCode(me, made.classId), { status: 409, code: 'cards_only' })
  // a code made for it before still asks for a card, never a name list
  await w.stores.classes.updateOne({ _id: made.classId }, { $set: { codeHash: hashOf('test-code-key', 'class', 'K7Q4MZ') } })
  assert.deepEqual(await w.service.lookupCode('K7Q-4MZ'), { className: 'Room 4 · P2', card: true, names: [] })
  const { cards } = await w.service.cards(me, made.classId)
  assert.equal(cards.length, 2)
  const [cardId, secret] = [cards[0].link.split('/c/card/')[1].split('#')[0], cards[0].link.split('#s=')[1]]
  const signed = await w.service.signInWithCard({ cardId, secret })
  const student = await w.stores.users.findOne({ _id: signed.userId })
  assert.equal(student.classroom.ageBand, 'under13')
  assert.equal(await w.access.roleFor({ _id: signed.userId }, made.projectId), 'viewer')
  // a printed card stops when the teacher prints again, once that print is back whole
  const again = await w.service.cards(me, made.classId)
  assert.ok((await w.service.signInWithCard({ cardId, secret })).userId, 'until then it still works')
  await w.service.cardsPrinted(me, made.classId, { studentIds: again.cards.map((c) => c.studentId) })
  await assert.rejects(w.service.signInWithCard({ cardId, secret }), /does not work/)
  // another teacher cannot see or manage it
  await seedPerson(w, 'other')
  await assert.rejects(w.service.cards({ kind: 'person', userId: 'other' }, made.classId), /no such class/)
})

test('a class whose team is being deleted: its code does not work, nobody is put in, and the name is free again', async () => {
  const w = world()
  await seedPerson(w, 'teacher')
  const made = await w.service.createClass({ kind: 'person', userId: 'teacher' }, { name: 'AP Bio', namesText: 'Ava Ng\nSam Ortiz', ages: '13+' })
  const { names: [{ studentId }] } = await w.service.lookupCode(made.code)
  // making the class put its students into the team: this one is out of it again, so the code has somebody to put in
  await w.stores.users.updateMany({ 'teams.role': 'student' }, { $set: { teams: [], orgId: null } })
  const asked = []
  w.io.intoTeam = async (orgId) => { asked.push(orgId); return null }
  await assert.rejects(w.service.claimSeat({ code: made.code, studentId }), { status: 404, message: 'That class code does not work. Check it with your teacher.' })
  await assert.rejects(w.service.claimSeat({ code: made.code, secret: made.link.split('#k=')[1], studentId }), { status: 404, message: 'That class link does not work. Ask your teacher for the new one.' })
  assert.equal(await w.stores.users.countDocuments({ 'teams.role': 'student' }), 0)
  assert.equal(asked.length, 2, 'the team is asked each time')
  delete w.io.intoTeam
  const { userId } = await w.service.claimSeat({ code: made.code, studentId })
  assert.equal((await w.stores.users.findOne({ _id: userId })).teams.length, 1)
})

test('a 13-and-over class: a student picks their name once with the class code; the QR secret must match', async () => {
  const w = world()
  await seedPerson(w, 'teacher')
  const me = { kind: 'person', userId: 'teacher' }
  const made = await w.service.createClass(me, { name: 'AP Bio', namesText: 'Ava Ng\nSam Ortiz', ages: '13+' })
  const looked = await w.service.lookupCode(made.code)
  assert.equal(looked.card, false)
  assert.deepEqual(looked.names.map((n) => n.name), ['Ava N.', 'Sam O.'])
  assert.match(made.code, /^[2-9A-Z]{3}-[2-9A-Z]{3}$/)
  assert.ok(!JSON.stringify(await w.stores.classes.findOne({ _id: made.classId })).includes(made.code.replace('-', '')), 'the code is kept only as an HMAC')
  const secret = made.link.split('#k=')[1]
  await assert.rejects(w.service.claimSeat({ code: made.code, secret: 'x'.repeat(32), studentId: looked.names[0].studentId }), /link does not work/)
  // a link is not counted as a typed code, so a wrong one never says whether its code is a class's
  const words = (ask) => w.service.claimSeat({ studentId: looked.names[0].studentId, ...ask }).then(() => null, (e) => `${e.status} ${e.code} ${e.message}`)
  for (const wrong of ['x', 'x'.repeat(32)]) assert.equal(await words({ code: made.code, secret: wrong }), await words({ code: '222222', secret: wrong }))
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
  await seedSchoolAdmin(w)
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

test('one roster with old term dates deletes no class: a past-term class waits 30 days from the day we closed it', async () => {
  const w = world()
  await seedSchoolAdmin(w)
  await w.service.importCsv(admin, { bytes: sampleZip(), scope: 'district' })
  const bio = await classRow(w, 'k-bio-3')
  // last year's dates on a class in use, long past every retention date
  const old = { ...bio.term, start: '2024-08-20', end: '2024-12-20' }
  await w.stores.classes.updateMany({}, { $set: { term: old } })
  await w.stores.connections.updateMany({}, { $set: { terms: [old] } })
  assert.equal((await w.service.sweep()).rolledOver, 2)
  w.tick(60 * 60 * 1000)
  assert.equal((await w.service.sweep()).deletedClasses, 0, 'not at the next sweep')
  assert.ok(await classRow(w, 'k-bio-3'))
  w.tick(28 * DAY)
  assert.equal((await w.service.sweep()).deletedClasses, 0, 'not on day 28')
  w.tick(2 * DAY)
  assert.equal((await w.service.sweep()).deletedClasses, 0, 'an uploaded file deletes nothing by itself')
  await w.service.confirmGone(admin, bio.connectionId, (await w.service.status(admin)).connections[0].waiting[0].key)
  w.tick(29 * DAY)
  assert.equal((await w.service.sweep()).deletedClasses, 0, '30 days from the confirmation')
  w.tick(DAY)
  assert.equal((await w.service.sweep()).deletedClasses, 2, 'the promised deletion still comes')
  assert.ok(w.deleted.projects.includes(bio.projectId))
})

test('a class closed before the closing day was kept starts its 30 days at the next sweep', async () => {
  const w = world()
  await seedSchoolAdmin(w)
  await w.service.importCsv(admin, { bytes: sampleZip(), scope: 'district' })
  const bio = await classRow(w, 'k-bio-3')
  const old = { ...bio.term, start: '2024-08-20', end: '2024-12-20' }
  await w.stores.classes.updateMany({}, { $set: { term: old, readOnly: true } })
  await w.stores.connections.updateMany({}, { $set: { terms: [old] } })
  assert.equal((await w.service.sweep()).deletedClasses, 0)
  const first = (await classRow(w, 'k-bio-3')).readOnlyAt
  assert.ok(first)
  w.tick(10 * DAY)
  await w.service.sweep()
  assert.deepEqual((await classRow(w, 'k-bio-3')).readOnlyAt, first, 'the day is written once')
  await w.service.confirmGone(admin, bio.connectionId, (await w.service.status(admin)).connections[0].waiting[0].key)
  w.tick(30 * DAY)
  assert.equal((await w.service.sweep()).deletedClasses, 2)
})

test('rollover: an ended term turns the class read-only for co-teachers', async () => {
  const w = world()
  await seedSchoolAdmin(w)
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
  await seedSchoolAdmin(w)
  await w.service.importCsv(admin, { bytes: sampleZip({ version: '1.2' }), scope: 'district' })
  const everything = JSON.stringify(Object.fromEntries(Object.entries(w.stores).map(([name, store]) => [name, store.all()])))
  for (const field of NEVER_STORED) assert.ok(!everything.includes(`"${field}"`), field)
  assert.doesNotMatch(everything, /2011-03-04|rosa@example|"Rivera"|students\.mvsd\.example/)
})

test('connections: only the people who oversee one see it; status shows counts and error codes only', async () => {
  const w = world()
  await seedSchoolAdmin(w)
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

test('a class opened by its teacher\'s sign-in that stopped on the way has everyone in it after the next sync', async () => {
  const start = async () => {
    const w = world()
    await seedSchoolAdmin(w)
    await seedPerson(w, 'jordan-own', { emails: [{ address: 'jlee@mvsd.example', verified: true }] })
    const { connectionId } = await w.service.importCsv(admin, { bytes: sampleZip(), scope: 'district' })
    const { districtId } = await w.stores.connections.findOne({ _id: connectionId })
    return { w, connectionId, link: () => w.service.linkAccount({ kind: 'person', userId: 'jordan-own' }, { source: 'csv', districtId, externalId: 't1', types: ['teacher'] }) }
  }
  const whole = await start()
  const count = stopAt(whole.w, 0)
  await whole.link()
  const writes = count()
  const want = await holds(whole.w)
  assert.deepEqual([want.u1.grants, want['k-bio-3'][3]], [['k-bio-3:viewer'], false])
  let opened = 0
  for (let nth = 1; nth <= writes; nth += 1) {
    const { w, connectionId, link } = await start()
    const go = stopAt(w, nth)
    await assert.rejects(link(), /stopped/)
    go()
    if (!(await classRow(w, 'k-bio-3')).projectId) continue // not opened yet: their next sign-in opens it
    opened += 1
    await w.service.importCsv(admin, { bytes: sampleZip(), connectionId })
    const now = await holds(w)
    for (const key of ['u1', 'u2', 'a1', 'k-bio-3']) assert.deepEqual(now[key], want[key], `write ${nth}: ${key}`)
  }
  assert.ok(opened > 2)
})

test('a student their teacher takes out of their only class is out of the team at once', async () => {
  const w = world()
  await seedPerson(w, 'teach', {})
  const me = { kind: 'person', userId: 'teach' }
  const made = await w.service.createClass(me, { name: 'Room 4', namesText: 'Maya Rivera\nNoah Khan', ages: 'under13', attest: true })
  const row = await w.stores.classes.findOne({ _id: made.classId })
  assert.equal('unseated' in row, false)
  const [maya, noah] = await Promise.all(row.studentIds.map((id) => identity(w, id)))
  for (const kid of [maya, noah]) assert.equal((await membershipOf(w, kid.userId, row.orgId)).disabled, undefined)
  await w.service.removeStudent(me, made.classId, maya.externalId)
  assert.deepEqual(w.left, [[maya.userId, row.orgId]])
  assert.deepEqual(w.asked, [[row.orgId, [maya.userId]]])
  assert.equal((await membershipOf(w, maya.userId, row.orgId)).disabled, true)
  assert.equal((await membershipOf(w, noah.userId, row.orgId)).disabled, undefined)
})

test('Clever or ClassLink sign-in: a rostered teacher gets their waiting classes; an unknown student is refused', async () => {
  const w = world()
  await seedSchoolAdmin(w)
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
  await seedSchoolAdmin(w)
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
  await seedSchoolAdmin(w)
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
  await seedSchoolAdmin(w)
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

test('the school decides whether students may move their certificates: off at first, students follow, the log names no student', async () => {
  const w = world()
  await seedSchoolAdmin(w)
  const { connectionId } = await w.service.importCsv(admin, { bytes: sampleZip(), scope: 'district' })
  const maya = (await identity(w, 'u1')).userId
  assert.equal((await w.stores.users.findOne({ _id: maya })).classroom.moves, false, 'off until the school turns it on')
  // never through the classroom policy (a tool, an API key or a script sends it there): refused, nothing changed
  await assert.rejects(w.service.setPolicy(admin, connectionId, { certificateMoves: true }), (e) => e.code === 'app_only' && e.message === 'Turn this on in the roster settings in Slatebox.')
  assert.equal((await w.stores.users.findOne({ _id: maya })).classroom.moves, false)
  assert.notEqual((await w.stores.connections.findOne({ _id: connectionId })).policy?.certificateMoves, true)
  const before = w.audit.length
  const view = await w.service.setCertificateMoves(admin, connectionId, { on: true })
  assert.equal(view.policy.certificateMoves, true)
  assert.equal((await w.stores.users.findOne({ _id: maya })).classroom.moves, true, 'the student account follows the school')
  const switched = w.audit.slice(before).find((e) => e.action === 'roster.certificateMovesChanged')
  assert.deepEqual(switched.details, { mode: 'on' })
  assert.deepEqual(switched.actor, { kind: 'person', userId: admin.userId }, 'who turned it on')
  // as the log takes it: the catalogue knows the action and its detail
  buildEntry({ scope: 'server', at: new Date(), via: 'app', ...switched })
  assert.equal(JSON.stringify(switched).includes(maya), false, 'no student named')
  const students = await w.service.studentsOf(admin, connectionId, {})
  assert.ok(students.students.some((row) => row.mayMove === true), 'a student 13 or over who can sign in may move')
  await w.service.setCertificateMoves(admin, connectionId, { on: false })
  assert.equal((await w.stores.users.findOne({ _id: maya })).classroom.moves, false)
  assert.equal(w.audit.filter((e) => e.action === 'roster.certificateMovesChanged').at(-1).details.mode, 'off')
  // other switches leave it as it is
  await w.service.setCertificateMoves(admin, connectionId, { on: true })
  await w.service.setPolicy(admin, connectionId, { studentSignIn: true })
  assert.equal((await w.stores.users.findOne({ _id: maya })).classroom.moves, true)
  await seedPerson(w, 'teacher')
  const own = await w.service.importCsv({ kind: 'person', userId: 'teacher' }, { bytes: sampleZip(), scope: 'teacher' })
  await assert.rejects(w.service.setCertificateMoves({ kind: 'person', userId: 'teacher' }, own.connectionId, { on: true }), (e) => e.code === 'district_only')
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
  assert.equal(refusedAdd.message, PAST_TERM_REFUSAL)
  assert.equal((await w.stores.classes.findOne({ _id: past.classId })).studentIds.length, 1, 'nobody was added')
  // the class code: a student cannot take a seat in last term's class either
  const looked = await w.service.lookupCode(past.code)
  const secret = past.link.split('#k=')[1]
  const refusedSeat = await w.service.claimSeat({ code: past.code, secret, studentId: looked.names[0].studentId }).then(() => null, (e) => e)
  assert.equal(refusedSeat?.status, 403)
  assert.equal(refusedSeat?.code, 'read_only')
  assert.equal(refusedSeat?.message, PAST_TERM_JOIN_REFUSAL, 'a student is told to ask for this term\'s code')
  // this term's class still seats a student by its code
  const nowLooked = await w.service.lookupCode(now.code)
  const joined = await w.service.claimSeat({ code: now.code, secret: now.link.split('#k=')[1], studentId: nowLooked.names[0].studentId })
  assert.equal(await w.access.roleFor({ _id: joined.userId }, now.projectId), 'viewer')

  // a district roster: after the rollover, a sync that adds a student to last term's class does not put them in it
  const v = world()
  await seedSchoolAdmin(v)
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

test('past term, every other way in: a teacher\'s own roster file, a OneRoster delta into an archived class, and an agent\'s token', async () => {
  // a teacher's own file uploaded again after the rollover adds nobody to last term's class
  const w = world()
  await seedPerson(w, 'teacher')
  const me = { kind: 'person', userId: 'teacher' }
  const without = ENROLLMENTS.split('\r\n').filter((line) => !line.startsWith('e4,')).join('\r\n')
  const { connectionId } = await w.service.importCsv(me, { bytes: sampleZip({ overrides: { 'enrollments.csv': without } }), scope: 'teacher' })
  assert.ok(!(await classRow(w, 'k-bio-3')).studentIds.includes('u2'))
  await w.stores.classes.updateOne({ externalId: 'k-bio-3' }, { $set: { readOnly: true } })
  await w.service.importCsv(me, { bytes: sampleZip(), connectionId })
  const bio = await classRow(w, 'k-bio-3')
  assert.ok(!bio.studentIds.includes('u2'), 'the teacher\'s own file adds nobody to last term\'s class')
  const u2 = (await identity(w, 'u2'))?.userId
  if (u2) assert.equal(await w.access.roleFor({ _id: u2 }, bio.projectId), null)

  // a OneRoster feed: the district drops Biology (archived), then a delta enrolls a student in it without listing it
  const v = world()
  await seedSchoolAdmin(v)
  v.feed.push({ ...readOneRosterZip(sampleZip({ overrides: { 'enrollments.csv': without } })).roster })
  const feedOut = await v.service.connectOneRoster(admin, { baseUrl: 'https://sis.example.test', clientId: 'a', clientSecret: 'b' })
  assert.equal(feedOut.ok, true)
  const full = readOneRosterZip(sampleZip({ overrides: { 'enrollments.csv': without } })).roster
  v.feed.push({ ...full, classes: full.classes.filter((c) => c.externalId !== 'k-bio-3'), enrollments: full.enrollments.filter((e) => e.classId !== 'k-bio-3') })
  v.tick(8 * DAY)
  assert.equal((await v.service.syncNow(admin, feedOut.connectionId)).error, 'roster_stopped', 'a whole class gone waits for the district')
  await v.service.confirmRemoval(admin, feedOut.connectionId, (await v.stores.connections.findOne({ _id: feedOut.connectionId })).stopped.key)
  const archived = await classRow(v, 'k-bio-3')
  assert.ok(archived.archivedAt, 'Biology is archived')
  v.feed.push({ ...full, mode: 'delta', orgs: [], terms: [], courses: [], classes: [], users: [], enrollments: [{ externalId: 'e4', classId: 'k-bio-3', userId: 'u2', role: 'student', primary: false, status: 'active' }] })
  v.tick(DAY)
  const delta = await v.service.syncNow(admin, feedOut.connectionId)
  assert.equal(delta.ok, true)
  const after = await classRow(v, 'k-bio-3')
  assert.ok(!after.studentIds.includes('u2'), 'a delta puts nobody in a class the district archived')
  assert.ok(after.archivedAt, 'and it stays archived')
  const noah = (await identity(v, 'u2'))?.userId
  if (noah && after.projectId) assert.equal(await v.access.roleFor({ _id: noah }, after.projectId), null)

  // the API, MCP and CLI run the same action: an agent's token is refused the same way
  const t = world()
  await seedPerson(t, 'teacher')
  const past = await t.service.createClass({ kind: 'person', userId: 'teacher' }, { name: 'Chem', namesText: 'Lee Park', ages: '13+' })
  await t.stores.classes.updateOne({ _id: past.classId }, { $set: { readOnly: true } })
  const agent = { kind: 'agent', userId: 'teacher', tokenId: 'tok1' }
  const viaToken = await classesAddStudents.handler(agent, { classId: past.classId, namesText: 'New Kid' }, { deps: { rosters: t.service } }).then(() => null, (e) => e)
  assert.equal(viaToken?.status, 403)
  assert.equal(viaToken?.code, 'read_only')
  assert.equal(viaToken?.message, PAST_TERM_REFUSAL)
  assert.equal((await t.stores.classes.findOne({ _id: past.classId })).studentIds.length, 1)
})

test('a district roster is connected only by a verified school admin; a teacher still brings in their own class roster', async () => {
  const w = world()
  const refused = (e) => e.status === 403 && e.code === 'school_admin_only' && e.message === SCHOOL_ADMIN_REFUSAL
  const feedInput = { baseUrl: 'https://sis.example.test', clientId: 'a', clientSecret: 'b' }
  // anyone signed in: no district file, no feed, and no staff account is made from the file
  await seedPerson(w, 'anyone')
  const anyone = { kind: 'person', userId: 'anyone' }
  const usersBefore = await w.stores.users.countDocuments({})
  await assert.rejects(w.service.importCsv(anyone, { bytes: sampleZip(), scope: 'district' }), refused)
  w.feed.push(readOneRosterZip(sampleZip()).roster)
  await assert.rejects(w.service.connectOneRoster(anyone, feedInput), refused)
  w.feed.length = 0
  assert.equal(await w.stores.users.countDocuments({}), usersBefore, 'no account was made for the addresses in the file')
  assert.equal(await w.stores.users.countDocuments({ 'emails.address': 'jlee@mvsd.example' }), 0)
  assert.equal(await w.stores.connections.countDocuments({}), 0)
  // a team owner without a verified school address, and a verified teacher who is no team's admin: both refused
  await w.stores.organizations.insertOne({ _id: 'own-team', name: 'Mine', createdByUserId: 'owner-only' })
  await seedPerson(w, 'owner-only', { orgId: 'own-team', isOrgOwner: true, teams: [{ orgId: 'own-team', owner: true, via: 'create' }] })
  await assert.rejects(w.service.importCsv({ kind: 'person', userId: 'owner-only' }, { bytes: sampleZip(), scope: 'district' }), refused)
  await seedPerson(w, 'verified-teacher', { education: { ...VERIFIED } })
  await assert.rejects(w.service.importCsv({ kind: 'person', userId: 'verified-teacher' }, { bytes: sampleZip(), scope: 'district' }), refused)
  // a lapsed verification no longer counts
  await w.stores.organizations.insertOne({ _id: 'lapsed-team', name: 'Lapsed', createdByUserId: 'lapsed' })
  await seedPerson(w, 'lapsed', { orgId: 'lapsed-team', isOrgOwner: true, education: { ...VERIFIED, expiresAt: Date.parse('2026-01-01T00:00:00Z') } })
  await assert.rejects(w.service.connectOneRoster({ kind: 'person', userId: 'lapsed' }, feedInput), refused)
  assert.equal(await w.stores.connections.countDocuments({}), 0)

  // a teacher's own class roster needs none of it (it keeps only their own students)
  const own = await w.service.importCsv(anyone, { bytes: sampleZip(), scope: 'teacher' })
  assert.equal(own.ok, true)
  assert.equal(await w.stores.users.countDocuments({ 'emails.address': 'jlee@mvsd.example' }), 0, 'no staff account from a teacher\'s file')
  const typed = await w.service.createClass(anyone, { name: 'Art', namesText: 'Ann B', ages: '13+' })
  assert.ok(typed.classId)

  // a verified school admin (team owner + verified school address) connects the district, by file and by feed
  await seedSchoolAdmin(w)
  const district = await w.service.importCsv(admin, { bytes: sampleZip(), scope: 'district' })
  assert.equal(district.ok, true)
  w.feed.push(readOneRosterZip(sampleZip()).roster)
  assert.equal((await w.service.connectOneRoster(admin, feedInput)).ok, true)

  // a team admin (the claim) that ClassLink names a school admin
  const v = world()
  await v.stores.connections.insertOne({ _id: 'cl', source: 'classlink', districtId: 'tenant-1', scope: 'district', status: 'active', ownerUserId: null, adminUserIds: [] })
  await v.stores.identities.insertOne({ _id: 'cl-admin', connectionId: 'cl', source: 'classlink', districtId: 'tenant-1', externalId: 'adm1', role: 'admin', userId: 'cl-person' })
  await seedPerson(v, 'cl-person', { orgId: 'cl-team' })
  await v.stores.permissions.insertOne({ _id: 'p1', userId: 'cl-person', orgId: 'cl-team', claimId: 'admin-claim' })
  assert.equal((await v.service.importCsv({ kind: 'person', userId: 'cl-person' }, { bytes: sampleZip(), scope: 'district' })).ok, true)
  // a roster admin the file itself lists does not count: only a vendor's sign-in says who an admin is
  await v.stores.identities.insertOne({ _id: 'csv-admin', connectionId: 'x', source: 'csv', districtId: 'csv:x', externalId: 'adm2', role: 'admin', userId: 'file-admin' })
  await seedPerson(v, 'file-admin', { orgId: 'f-team' })
  await v.stores.permissions.insertOne({ _id: 'p2', userId: 'file-admin', orgId: 'f-team', claimId: 'admin-claim' })
  await assert.rejects(v.service.importCsv({ kind: 'person', userId: 'file-admin' }, { bytes: sampleZip(), scope: 'district' }), refused)

  // this server's administrator (self-host, where school address checks are off)
  const s = world()
  await seedPerson(s, 'server-admin')
  s.serverAdmins.push('server-admin')
  assert.equal((await s.service.importCsv({ kind: 'person', userId: 'server-admin' }, { bytes: sampleZip(), scope: 'district' })).ok, true)
})

test('district roster rights hold after connecting and on every surface: a later upload or Sync now, and an agent\'s token', async () => {
  const w = world()
  await seedSchoolAdmin(w)
  const { connectionId } = await w.service.importCsv(admin, { bytes: sampleZip(), scope: 'district' })
  w.feed.push(readOneRosterZip(sampleZip()).roster)
  const feedConn = await w.service.connectOneRoster(admin, { baseUrl: 'https://sis.example.test', clientId: 'a', clientSecret: 'b' })
  // the admin's school address verification lapses: they still see and disconnect the roster, but re-read it no more
  await w.stores.users.updateOne({ _id: admin.userId }, { $set: { education: { ...VERIFIED, expiresAt: Date.parse('2026-01-01T00:00:00Z') } } })
  await assert.rejects(w.service.importCsv(admin, { bytes: sampleZip(), connectionId }), (e) => e.code === 'school_admin_only')
  w.feed.push(readOneRosterZip(sampleZip()).roster)
  await assert.rejects(w.service.syncNow(admin, feedConn.connectionId), (e) => e.code === 'school_admin_only')
  assert.equal((await w.service.status(admin)).connections.length, 2)

  // through the actions an API, MCP or CLI token runs: a non-admin's agent is refused, a teacher's agent imports their own roster
  const t = world()
  await seedPerson(t, 'teacher')
  const agent = { kind: 'agent', userId: 'teacher', tokenId: 'tok1' }
  const deps = { deps: { rosters: t.service } }
  const data = Buffer.from(sampleZip()).toString('base64')
  await assert.rejects(rostersImportCsv.handler(agent, { data, scope: 'district' }, deps), (e) => e.status === 403 && e.code === 'school_admin_only')
  t.feed.push(readOneRosterZip(sampleZip()).roster)
  await assert.rejects(rostersConnectOneRoster.handler(agent, { baseUrl: 'https://sis.example.test', clientId: 'a', clientSecret: 'b' }, deps), (e) => e.status === 403 && e.code === 'school_admin_only')
  assert.equal(await t.stores.users.countDocuments({ 'emails.address': 'jlee@mvsd.example' }), 0)
  assert.equal((await rostersImportCsv.handler(agent, { data, scope: 'teacher' }, deps)).ok, true)
  // a verified school admin's agent connects the district
  await seedSchoolAdmin(t)
  const adminAgent = { kind: 'agent', userId: admin.userId, tokenId: 'tok2' }
  const out = await rostersImportCsv.handler(adminAgent, { data, scope: 'district' }, deps)
  assert.equal(out.ok, true)
})

test('the team Slatebox makes for a teacher\'s own classes does not make them a school admin', async () => {
  // a verified teacher (free Pro for educators) who types one class gets their own classes team, as its owner with the
  // admin claim; that is not running a school, so a district roster is still refused, by file and by feed
  const w = world()
  await seedPerson(w, 'verified-teacher', { education: { ...VERIFIED } })
  const teacher = { kind: 'person', userId: 'verified-teacher' }
  await w.service.createClass(teacher, { name: 'Art', namesText: 'Ann B', ages: '13+' })
  const me = await w.stores.users.findOne({ _id: 'verified-teacher' })
  assert.ok(me.orgId, 'they own their classes team')
  await assert.rejects(w.service.importCsv(teacher, { bytes: sampleZip(), scope: 'district' }), (e) => e.status === 403 && e.code === 'school_admin_only')
  w.feed.push(readOneRosterZip(sampleZip()).roster)
  await assert.rejects(w.service.connectOneRoster(teacher, { baseUrl: 'https://sis.example.test', clientId: 'a', clientSecret: 'b' }), (e) => e.code === 'school_admin_only')
  w.feed.length = 0
  assert.equal(await w.stores.connections.countDocuments({ scope: 'district' }), 0)
  assert.equal(await w.stores.users.countDocuments({ 'emails.address': 'jlee@mvsd.example' }), 0)
  // a team they run themselves (not the classes team Slatebox made) still counts, with the verified school address
  await w.stores.organizations.insertOne({ _id: 'school-office', name: 'School office', createdByUserId: 'verified-teacher' })
  await w.stores.permissions.insertOne({ _id: 'p-office', userId: 'verified-teacher', orgId: 'school-office', claimId: 'admin-claim' })
  assert.equal((await w.service.importCsv(teacher, { bytes: sampleZip(), scope: 'district' })).ok, true)
})

test('a past-term class whose teacher never signed in is not opened later: no project, nobody seated', async () => {
  const w = world()
  await seedSchoolAdmin(w)
  await seedPerson(w, 'jordan-own', { emails: [{ address: 'jlee@mvsd.example', verified: true }] })
  const { connectionId } = await w.service.importCsv(admin, { bytes: sampleZip(), scope: 'district' })
  assert.equal((await classRow(w, 'k-bio-3')).projectId, null)
  // the term ends before the teacher ever signs in
  w.tick(150 * DAY)
  await w.service.sweep()
  assert.equal((await classRow(w, 'k-bio-3')).readOnly, true)
  // a later upload of the same file does not open it
  await w.service.importCsv(admin, { bytes: sampleZip(), connectionId })
  assert.equal((await classRow(w, 'k-bio-3')).projectId, null, 'a sync makes no project for last term\'s class')
  // nor does the teacher signing in next term
  const conn = await w.stores.connections.findOne({ _id: connectionId })
  await w.service.linkAccount({ kind: 'person', userId: 'jordan-own' }, { source: 'csv', districtId: conn.districtId, externalId: 't1', types: ['teacher'] })
  assert.equal((await classRow(w, 'k-bio-3')).projectId, null, 'signing in makes no project for last term\'s class')
  const bio = await classRow(w, 'k-bio-3')
  assert.equal(await w.stores.projects.countDocuments({ 'roster.classId': bio._id }), 0, 'no project, so no student was given a past-term class')
  assert.equal((await identity(w, 't1')).userId, 'jordan-own', 'the teacher still signs in and links')
})

test('deleting a student who is already deleted changes nothing and records nothing', async () => {
  const w = world()
  await seedPerson(w, 'district-admin')
  w.serverAdmins.push('district-admin')
  const { connectionId } = await w.service.importCsv(admin, { bytes: sampleZip(), scope: 'district' })
  const entries = () => w.audit.filter((entry) => entry.action === 'roster.studentDeleted').length
  assert.deepEqual(await w.service.deleteStudent(admin, connectionId, 'u2'), { deleted: true })
  const stone = await identity(w, 'u2')
  w.tick(1000)
  assert.deepEqual(await w.service.deleteStudent(admin, connectionId, 'u2'), { deleted: false, alreadyDeleted: true })
  assert.deepEqual(await identity(w, 'u2'), stone, 'the row is as the first left it')
  assert.equal(entries(), 1)
  // a double press: both arrive before either is done
  const both = await Promise.all([w.service.deleteStudent(admin, connectionId, 'u1'), w.service.deleteStudent(admin, connectionId, 'u1')])
  assert.deepEqual(both.map((out) => out.deleted).sort(), [false, true])
  assert.equal(both.filter((out) => out.alreadyDeleted).length, 1)
  assert.equal(entries(), 2, 'one entry for each student')
  // someone who never was a student here is still not found
  await assert.rejects(w.service.deleteStudent(admin, connectionId, 'nobody'), { status: 404 })
})

test('a district, one teacher deletes their team: their old class adds nobody and is not made again; the other teacher\'s classes sync as always', async () => {
  const w = world()
  const logged = []
  w.io.log = (line) => logged.push(line)
  await seedSchoolAdmin(w)
  const { connectionId } = await w.service.importCsv(admin, { bytes: sampleZip(), scope: 'district' })
  const bio = await classRow(w, 'k-bio-3')
  const sci = await classRow(w, 'k-sci7-1')
  // Jordan deletes their team: it goes with its projects (organizations.delete); the school's roster stays
  await w.stores.organizations.deleteOne({ _id: bio.orgId })
  await w.stores.projects.deleteMany({ orgId: bio.orgId })
  const teamsBefore = (await w.stores.organizations.find({}).toArray()).length
  // the school's next list: a newcomer in each teacher's class, and a class of Jordan's that is new
  const users = `${USERS_11}\r\n${csv([['u5', 'active', '2026-08-01T00:00:00Z', 'true', 's2', 'student', 'nnew', '', 'Nia', 'New', '', 'S5', '', '', '', '', '09', ''], ['u6', 'active', '2026-08-01T00:00:00Z', 'true', 's1', 'student', 'onew', '', 'Oli', 'New', '', 'S6', '', '', '', '', '07', '']]).split('\r\n').slice(0).join('\r\n')}`
  const enrollments = `${ENROLLMENTS}\r\n${csv([['e10', 'active', '', 'k-bio-3', 's2', 'u5', 'student', 'false', '', ''], ['e11', 'active', '', 'k-sci7-1', 's1', 'u6', 'student', 'false', '', ''], ['e12', 'active', '', 'k-new', 's2', 't1', 'teacher', 'true', '', ''], ['e13', 'active', '', 'k-new', 's2', 'u2', 'student', 'false', '', '']])}`
  const classesCsv = `${CLASSES}\r\n${csv([['k-new', 'active', '2026-08-01T00:00:00Z', 'Biology 2', '09', 'c-bio', 'BIO2', 'scheduled', 'Room 12', 's2', 'fall', 'science', '', '4']])}`
  const run = () => w.service.importCsv(admin, { bytes: sampleZip({ overrides: { 'users.csv': users, 'enrollments.csv': enrollments, 'classes.csv': classesCsv } }), connectionId })
  await run()
  // the old class: no account for the newcomer, nobody added to a team that is gone, and it is not made again
  const nia = await identity(w, 'u5')
  assert.ok(!nia?.userId, 'no account made for a class whose team is gone')
  assert.equal(await w.stores.users.countDocuments({ 'teams.orgId': bio.orgId, _id: { $nin: [] }, 'teams.role': 'student', 'profile.firstName': 'Nia' }), 0)
  assert.equal(await w.stores.organizations.findOne({ _id: bio.orgId }), null, 'the deleted team is not made anew')
  const bioAfter = await classRow(w, 'k-bio-3')
  assert.equal(bioAfter.orgId, bio.orgId)
  assert.equal(await w.stores.projects.findOne({ 'roster.externalId': 'k-bio-3' }), null, 'nor its class')
  // the new class of Jordan's: a team through teacherTeam, as today, and only then
  const fresh = await classRow(w, 'k-new')
  assert.ok(fresh.orgId && fresh.orgId !== bio.orgId)
  assert.equal((await w.stores.organizations.find({}).toArray()).length, teamsBefore + 1)
  // the other teacher's class: the newcomer is seated as always
  const oli = await identity(w, 'u6')
  assert.ok(oli.userId)
  assert.equal((await w.stores.projectAccess.findOne({ projectId: sci.projectId, userId: oli.userId })).role, 'viewer')
  // said once in the log, not at every sync
  const said = logged.filter((line) => line.includes('k-bio-3') || line.includes(bio._id))
  assert.equal(said.length, 1, JSON.stringify(logged))
  await run()
  assert.equal(logged.filter((line) => line.includes('k-bio-3') || line.includes(bio._id)).length, 1)
})

test('a class whose team is gone still takes people out', async () => {
  const w = world()
  await seedSchoolAdmin(w)
  const { connectionId } = await w.service.importCsv(admin, { bytes: sampleZip(), scope: 'district' })
  const bio = await classRow(w, 'k-bio-3')
  const noah = (await identity(w, 'u2')).userId
  await w.stores.organizations.deleteOne({ _id: bio.orgId })
  const without = USERS_11.split('\r\n').filter((line) => !line.startsWith('u2,')).join('\r\n')
  await w.service.importCsv(admin, { bytes: sampleZip({ overrides: { 'users.csv': without } }), connectionId })
  assert.ok((await identity(w, 'u2')).archivedAt)
  assert.equal(await w.access.roleFor({ _id: noah }, bio.projectId), null, 'their place ends')
  assert.ok(w.ended.includes(noah))
})

test('a class\'s code ends with its team', async () => {
  const w = world()
  await seedPerson(w, 'teacher')
  const made = await w.service.createClass({ kind: 'person', userId: 'teacher' }, { name: 'AP Bio', namesText: 'Ava Ng\nSam Ortiz', ages: '13+' })
  const looked = await w.service.lookupCode(made.code)
  const row = await w.stores.classes.findOne({ _id: made.classId })
  await w.stores.organizations.deleteOne({ _id: row.orgId })
  const accounts = await w.stores.users.countDocuments({})
  await assert.rejects(w.service.lookupCode(made.code), /That class code does not work/)
  await assert.rejects(w.service.claimSeat({ code: made.code, secret: made.link.split('#k=')[1], studentId: looked.names[0].studentId }), /does not work/)
  assert.equal(await w.stores.users.countDocuments({}), accounts, 'no account made')
})

// ---------- a teacher's account ends: the list they made themselves ----------

/**
 * A teacher's own class with two students who have accounts (cards printed). accountEnds: as their account ends with
 * their team (organizations.delete): their drives (the class project) and the team, then the account, then the hook.
 * stays: the team stays (someone else is in it), only the account goes.
 */
async function teacherWithClass(w) {
  await seedPerson(w, 'teacher', { profile: { firstName: 'Ada', lastName: 'Okafor' } })
  const me = { kind: 'person', userId: 'teacher' }
  const made = await w.service.createClass(me, { name: 'Room 4', namesText: 'Maya Rivera\nNoah Khan', ages: '13+' })
  await w.service.cards(me, made.classId)
  const row = await w.stores.classes.findOne({ _id: made.classId })
  const accountEnds = async ({ teamStays = false } = {}) => {
    if (!teamStays) {
      await w.io.deleteProject(row.projectId)
      await w.stores.organizations.deleteOne({ _id: row.orgId })
    }
    await w.stores.users.deleteOne({ _id: 'teacher' })
    const gone = await w.service.teacherGone('teacher')
    // only the daily sweep ends a list, past the mark's hour
    w.tick(2 * HOUR)
    await w.service.sweep()
    return gone
  }
  return { me, made, row, accountEnds }
}
const everything = async (w) => JSON.stringify(await Promise.all(['connections', 'identities', 'classes'].map((name) => w.stores[name].find({}).toArray())))
const studentsOn = async (w, connectionId) => (await w.stores.identities.find({ connectionId, role: 'student' }).toArray())

test('a teacher alone on their own list: their name row goes at once, their students are out as by hand, and 30 days later the sweep deletes them, then the class and the list', async () => {
  const w = world()
  const { row, accountEnds } = await teacherWithClass(w)
  const students = await studentsOn(w, row.connectionId)
  assert.equal(students.length, 2)
  assert.ok(students.every((one) => one.userId), 'the students have accounts')
  assert.equal(await w.service.classesEndingWith('teacher'), 1, 'the deletion dialog is told one class ends')
  assert.deepEqual(await accountEnds(), { rows: 1 })
  for (const word of ['Ada', 'Okafor']) assert.equal((await everything(w)).includes(word), false, `${word} kept`)
  assert.ok((await w.stores.connections.findOne({ _id: row.connectionId })).ownerGoneAt)
  // out now, as a teacher taking them out by hand: their rows archived, their accounts' access ended
  for (const one of await studentsOn(w, row.connectionId)) {
    assert.ok(one.archivedAt, 'archived')
    assert.ok((await w.stores.users.findOne({ _id: one.userId })).classroom.archivedAt, 'their account\'s access ends')
  }
  assert.ok(students.every((one) => w.ended.includes(one.userId)), 'their sessions end')
  // nothing is deleted before the 30 days, by this or by the sweep
  w.tick(29 * DAY)
  assert.equal((await w.service.sweep()).deletedAccounts, 0)
  assert.equal((await studentsOn(w, row.connectionId)).length, 2)
  assert.ok(await w.stores.connections.findOne({ _id: row.connectionId }))
  // the sweep after 30 days: the students (rows and accounts), then the class and the list
  w.tick(2 * DAY)
  const swept = await w.service.sweep()
  assert.equal(swept.failed, 0)
  assert.equal(swept.deletedAccounts, 2)
  for (const one of students) assert.equal(await w.stores.users.findOne({ _id: one.userId }), null)
  assert.equal(await w.stores.connections.findOne({ _id: row.connectionId }), null, 'the list goes')
  assert.equal(await w.stores.classes.countDocuments({ connectionId: row.connectionId }), 0, 'its class goes')
  assert.equal(await w.stores.identities.countDocuments({ connectionId: row.connectionId }), 0)
  for (const word of ['Maya', 'Noah', 'Room 4', 'teacher']) assert.equal((await everything(w)).includes(word), false, `${word} kept`)
  // and the next sweeps find nothing more to do
  assert.equal((await w.service.sweep()).failed, 0)
})

test('a teacher alone: a student taken out before keeps their own 30 days; safe to run again; stopped half way, done again', async () => {
  const w = world()
  const { me, made, row, accountEnds } = await teacherWithClass(w)
  const first = (await studentsOn(w, row.connectionId))[0]
  await w.service.removeStudent(me, made.classId, first.externalId)
  const was = (await w.stores.identities.findOne({ _id: first._id })).archivedAt
  w.tick(10 * DAY)
  await accountEnds()
  assert.equal((await w.stores.identities.findOne({ _id: first._id })).archivedAt.valueOf(), new Date(was).valueOf(), 'not later because of this')
  assert.deepEqual(await w.service.teacherGone('teacher'), { rows: 0 })
  // the first student goes 30 days after they were taken out, the other 30 days after the account ended
  w.tick(21 * DAY)
  assert.equal((await w.service.sweep()).deletedAccounts, 1)
  assert.ok(await w.stores.connections.findOne({ _id: row.connectionId }), 'the list waits for its last student')
  w.tick(10 * DAY)
  assert.equal((await w.service.sweep()).deletedAccounts, 1)
  assert.equal(await w.stores.connections.findOne({ _id: row.connectionId }), null)
})

test('a teacher\'s own roster file, alone: their row goes, its students go 30 days later with nobody to confirm them, then the list', async () => {
  const w = world()
  await seedPerson(w, 'teacher', { profile: { firstName: 'Ada', lastName: 'Okafor' } })
  const own = await w.service.importCsv({ kind: 'person', userId: 'teacher' }, { bytes: sampleZip(), scope: 'teacher' })
  assert.ok(await w.stores.identities.findOne({ connectionId: own.connectionId, first: 'Ada', last: 'Okafor' }))
  await w.stores.users.deleteOne({ _id: 'teacher' })
  await w.service.teacherGone('teacher')
  assert.equal(await w.stores.identities.findOne({ connectionId: own.connectionId, first: 'Ada', last: 'Okafor' }), null)
  w.tick(2 * HOUR)
  await w.service.sweep()
  assert.ok((await w.stores.connections.findOne({ _id: own.connectionId })).ownerGoneAt)
  const students = await studentsOn(w, own.connectionId)
  assert.ok(students.length > 0 && students.every((one) => one.archivedAt), 'its students are out')
  // nobody is left to confirm a file's leavers: the 30 days start when the teacher went, and then the list goes
  w.tick(29 * DAY)
  await w.service.sweep()
  assert.equal((await studentsOn(w, own.connectionId)).length, students.length, 'not before the 30 days')
  w.tick(2 * DAY)
  assert.equal((await w.service.sweep()).failed, 0)
  assert.equal((await studentsOn(w, own.connectionId)).length, 0)
  assert.equal(await w.stores.connections.findOne({ _id: own.connectionId }), null, 'the list goes')
  assert.equal(await w.stores.classes.countDocuments({ connectionId: own.connectionId }), 0)
})

test('a co-teacher still runs the class: only the owner\'s row and name go; the students stay; the co-teacher finds it and takes a student out', async () => {
  const w = world()
  const { row, accountEnds } = await teacherWithClass(w)
  await seedPerson(w, 'co', { profile: { firstName: 'Bo', lastName: 'Lindqvist' } })
  await w.stores.identities.insertOne({ _id: 'co-row', connectionId: row.connectionId, source: 'manual', districtId: 'manual:teacher', externalId: 'teacher:co', role: 'teacher', first: 'Bo', last: 'Lindqvist', userId: 'co', archivedAt: null })
  await w.stores.classes.updateOne({ _id: row._id }, { $set: { coTeacherIds: ['teacher:co'] } })
  assert.equal(await w.service.classesEndingWith('teacher'), 0, 'the dialog says no class ends')
  await accountEnds({ teamStays: true })
  assert.equal((await everything(w)).includes('Okafor'), false)
  assert.equal((await w.stores.connections.findOne({ _id: row.connectionId })).ownerGoneAt, undefined)
  assert.ok((await w.stores.connections.findOne({ _id: row.connectionId })).ownerLeftAt, 'the list is marked: its owner is gone')
  assert.ok((await studentsOn(w, row.connectionId)).every((one) => !one.archivedAt), 'its students stay as they are')
  assert.equal((await w.stores.classes.findOne({ _id: row._id })).archivedAt, null)
  const co = { kind: 'person', userId: 'co' }
  assert.ok((await w.service.listClasses(co)).classes.some((one) => one.classId === row._id), 'the co-teacher finds it')
  const out = (await studentsOn(w, row.connectionId))[0]
  await w.service.removeStudent(co, row._id, out.externalId)
  assert.ok((await w.stores.identities.findOne({ _id: out._id })).archivedAt, 'and takes a student out')
  w.tick(60 * DAY)
  await w.service.sweep()
  assert.ok(await w.stores.connections.findOne({ _id: row.connectionId }), 'the list stays')
  // then the co-teacher's account ends too: their row and place go
  await w.stores.users.deleteOne({ _id: 'co' })
  assert.deepEqual(await w.service.teacherGone('co'), { rows: 1 })
  assert.equal((await everything(w)).includes('Lindqvist'), false)
  assert.deepEqual((await w.stores.classes.findOne({ _id: row._id })).coTeacherIds, [])
  // nobody who can run it is left: the next daily sweep ends the marked list, its students out now, deleted 30 days later
  await w.service.sweep()
  const left = await studentsOn(w, row.connectionId)
  assert.ok(left.length === 1 && left.every((one) => one.archivedAt), 'the student still in it is out')
  w.tick(29 * DAY)
  await w.service.sweep()
  assert.equal((await studentsOn(w, row.connectionId)).length, 1, 'not before the 30 days')
  w.tick(2 * DAY)
  assert.equal((await w.service.sweep()).failed, 0)
  assert.equal(await w.stores.connections.findOne({ _id: row.connectionId }), null, 'then the list goes')
  assert.equal(await w.stores.classes.countDocuments({ connectionId: row.connectionId }), 0)
  for (const word of ['Maya', 'Noah', 'Room 4']) assert.equal((await everything(w)).includes(word), false, `${word} kept`)
})

test('a teacher\'s own list from before this release (no mark): the daily sweep leaves it as it is, even with its teacher gone', async () => {
  const w = world()
  const { row } = await teacherWithClass(w)
  // the account went before the roster was told (no hook, no mark)
  await w.io.deleteProject(row.projectId)
  await w.stores.organizations.deleteOne({ _id: row.orgId })
  await w.stores.users.deleteOne({ _id: 'teacher' })
  const before = await everything(w)
  for (let day = 0; day < 3; day += 1) {
    w.tick(31 * DAY)
    assert.equal((await w.service.sweep()).failed, 0)
  }
  assert.equal(await everything(w), before, 'nothing of it changed')
})

test('another admin of the class\'s team, who cannot open the class: it does not keep it; the class ends as with the teacher alone', async () => {
  const w = world()
  const { row, accountEnds } = await teacherWithClass(w)
  await seedPerson(w, 'helper', { profile: { firstName: 'Cy', lastName: 'Moreau' } })
  await w.stores.permissions.insertOne({ _id: 'helper-admin', userId: 'helper', orgId: row.orgId, claimId: 'admin-claim' })
  // what the admin sees, before and after: a teacher's own class is not theirs to open (classOf, listClasses)
  const helper = { kind: 'person', userId: 'helper' }
  assert.equal((await w.service.listClasses(helper)).classes.some((one) => one.classId === row._id), false)
  assert.equal(await w.service.classesEndingWith('teacher'), 1, 'the dialog says the class ends')
  await accountEnds({ teamStays: true })
  assert.equal((await everything(w)).includes('Okafor'), false)
  assert.ok((await w.stores.connections.findOne({ _id: row.connectionId })).ownerGoneAt, 'ended, not marked')
  assert.ok((await studentsOn(w, row.connectionId)).every((one) => one.archivedAt))
  assert.equal((await w.service.listClasses(helper)).classes.some((one) => one.classId === row._id), false, 'nothing changes for the admin')
  w.tick(31 * DAY)
  assert.equal((await w.service.sweep()).deletedAccounts, 2)
  assert.equal(await w.stores.connections.findOne({ _id: row.connectionId }), null)
})

test('a teacher on a school\'s connected roster: the school\'s rows stay the school\'s when their account ends', async () => {
  const w = world()
  await seedSchoolAdmin(w)
  const { connectionId } = await w.service.importCsv(admin, { bytes: sampleZip(), scope: 'district' })
  const teacherRow = await identity(w, 't1')
  assert.ok(teacherRow.userId, 'the sample has a teacher with an account')
  assert.equal(await w.service.classesEndingWith(teacherRow.userId), 0)
  const before = await everything(w)
  assert.deepEqual(await w.service.teacherGone(teacherRow.userId), { rows: 0 })
  assert.equal(await everything(w), before)
  assert.ok(await w.stores.connections.findOne({ _id: connectionId }))
})

test('every way an account ends tells the roster (the accountRemoved hook)', () => {
  const read = (path) => readFileSync(new URL(`../web/app/server/${path}`, import.meta.url), 'utf8')
  assert.match(read('roster/meteor.js'), /addRemovalHooks\(\{ accountRemoved: \(userId\) => rosters\.teacherGone\(userId\) \}\)/)
  // their own delete, and removeAccountRows on the others: a member removed, a roster student's delete, an empty account a
  // social sign-in replaces (deleting a team keeps the account, 2026-12-24)
  assert.match(read('methods/users.js'), /await removalHooks\.accountRemoved\(user\._id\)/)
  assert.match(read('methods/account-rows.js'), /await removalHooks\.accountRemoved\(userId, how\)/)
  for (const path of ['methods/team-member-slates.js', 'roster/student-removal.mjs', 'social-signin/connect.js']) assert.match(read(path), /await removeAccountRows\(/, path)
  // and the daily job that finishes what an ended account left runs the hook again
  assert.match(read('account-data/meteor.js'), /await removalHooks\.accountRemoved\(id\)/)
})

test('a marked list whose co-teacher\'s account went with no word to the roster (its hook failed): the sweep counts nobody, and ends it', async () => {
  const w = world()
  const { row, accountEnds } = await teacherWithClass(w)
  await seedPerson(w, 'co', { profile: { firstName: 'Bo', lastName: 'Lindqvist' } })
  await w.stores.identities.insertOne({ _id: 'co-row', connectionId: row.connectionId, source: 'manual', districtId: 'manual:teacher', externalId: 'teacher:co', role: 'teacher', first: 'Bo', last: 'Lindqvist', userId: 'co', archivedAt: null })
  await w.stores.classes.updateOne({ _id: row._id }, { $set: { coTeacherIds: ['teacher:co'] } })
  await accountEnds({ teamStays: true })
  await w.stores.users.deleteOne({ _id: 'co' })
  w.tick(DAY)
  await w.service.sweep()
  assert.ok((await studentsOn(w, row.connectionId)).every((one) => one.archivedAt), 'a row of an account that is gone runs nothing')
})

// A delete that stops half way: the hook ran (it runs before the account is removed) and a later step failed. The teacher
// is still here and their list is theirs: nothing ends, nobody is out, and the sweep takes the mark off.
for (const [stop, after] of [
  ['right after the hook', async () => {}],
  ['after the hook ran twice', async (w) => { await w.service.teacherGone('teacher') }],
  ['after their class project was deleted too', async (w, row) => { await w.io.deleteProject(row.projectId) }],
]) {
  test(`a teacher's delete that stops ${stop}: they come back, make a class with no names yet, three sweeps end nothing; the delete finished, the rule runs once`, async () => {
    const w = world()
    const { me, row } = await teacherWithClass(w)
    await w.service.teacherGone('teacher')
    await after(w, row)
    assert.ok((await w.stores.connections.findOne({ _id: row.connectionId })).ownerLeftAt, 'marked')
    assert.ok((await studentsOn(w, row.connectionId)).every((one) => !one.archivedAt), 'nobody out while the account is here')
    // they sign in again and make a class with no names yet: the same list, theirs again, their row back
    const fresh = await w.service.createClass(me, { name: 'Room 5', namesText: '', ages: '13+' })
    const list = await w.stores.connections.findOne({ _id: row.connectionId })
    assert.equal(list.ownerLeftAt, undefined)
    assert.equal(list.ownerGoneAt, undefined)
    assert.match(await everything(w), /Okafor/, 'their row is back')
    const before = await everything(w)
    for (let day = 0; day < 3; day += 1) {
      w.tick(31 * DAY)
      assert.equal((await w.service.sweep()).deletedAccounts, 0)
    }
    assert.equal(await everything(w), before, 'everything still there')
    assert.ok(await w.stores.classes.findOne({ _id: fresh.classId, archivedAt: null }), 'the new class stands')
    // the delete is finished now: the rule runs, once
    await w.stores.users.deleteOne({ _id: 'teacher' })
    await w.service.teacherGone('teacher')
    assert.equal((await everything(w)).includes('Okafor'), false)
    assert.ok((await studentsOn(w, row.connectionId)).every((one) => !one.archivedAt), 'the hook only marks')
    w.tick(2 * HOUR)
    await w.service.sweep()
    assert.ok((await studentsOn(w, row.connectionId)).every((one) => one.archivedAt), 'their students are out at the sweep')
    const ended = await everything(w)
    await w.service.teacherGone('teacher')
    await w.service.sweep()
    assert.equal(await everything(w), ended, 'a second run changes nothing more')
    w.tick(31 * DAY)
    assert.equal((await w.service.sweep()).deletedAccounts, 2)
    assert.equal(await w.stores.connections.findOne({ _id: row.connectionId }), null)
  })
}

test('the sweep does not come to the owner\'s account (the read fails): nothing of the marked list changes that day; the next day the rule runs', async () => {
  const w = world()
  const { row } = await teacherWithClass(w)
  await w.service.teacherGone('teacher')
  await w.stores.users.deleteOne({ _id: 'teacher' })
  w.tick(2 * HOUR)
  const before = await everything(w)
  const real = w.stores.users.findOne
  w.stores.users.findOne = async (query, ...rest) => {
    if (query?._id === 'teacher') throw new Error('read failed')
    return real.call(w.stores.users, query, ...rest)
  }
  await w.service.sweep()
  w.stores.users.findOne = real
  assert.equal(await everything(w), before, 'nothing changed')
  w.tick(DAY)
  await w.service.sweep()
  assert.ok((await studentsOn(w, row.connectionId)).every((one) => one.archivedAt), 'the next day: out')
})

test('a list marked as ended while its owner is still here (a read that was wrong): the sweep deletes nothing of it and gives it back', async () => {
  const w = world()
  const { me, row } = await teacherWithClass(w)
  await w.service.teacherGone('teacher')
  for (const one of await studentsOn(w, row.connectionId)) await w.stores.identities.updateOne({ _id: one._id }, { $set: { tombstone: true } })
  await w.stores.connections.updateOne({ _id: row.connectionId }, { $set: { ownerGoneAt: new Date(w.io.now()) } })
  w.tick(31 * DAY)
  await w.service.sweep()
  const list = await w.stores.connections.findOne({ _id: row.connectionId })
  assert.ok(list, 'the list stands')
  assert.equal(list.ownerGoneAt, undefined)
  assert.ok(await w.stores.classes.findOne({ _id: row._id }), 'the class stands')
  assert.match(await everything(w), /Okafor/, 'their row is back')
  assert.ok(me)
})

// Day 30 of a list that ended: who teaches it is asked again before anything of it is deleted.
const CO_ROW = (row) => ({ _id: 'co-row', connectionId: row.connectionId, source: 'manual', districtId: 'manual:teacher', externalId: 'teacher:co', role: 'teacher', first: 'Bo', last: 'Lindqvist', userId: 'co', archivedAt: null })
/** A list that ended 31 days ago, its team and class project still there. Noah was taken out by hand the day before it ended. */
async function endedList(w) {
  const { me, made, row, accountEnds } = await teacherWithClass(w)
  const account = await w.stores.users.findOne({ _id: 'teacher' })
  const [first, byHand] = await studentsOn(w, row.connectionId)
  await w.service.removeStudent(me, made.classId, byHand.externalId)
  w.tick(DAY)
  await accountEnds({ teamStays: true })
  const [now, list] = await Promise.all([w.stores.identities.findOne({ _id: first._id }), w.stores.connections.findOne({ _id: row.connectionId })])
  assert.ok(now.archivedAt && list.ownerGoneAt, 'ended')
  w.tick(31 * DAY)
  return { me, made, row, account, first, byHand }
}
const kept = (w) => w.audit.filter((e) => e.action === 'roster.listKept')
/** The first student is in the open class again and can sign in; nothing of theirs went. */
async function goesOn(w, { row, first }) {
  const [student, account, cls, list] = await Promise.all([
    w.stores.identities.findOne({ _id: first._id }), w.stores.users.findOne({ _id: first.userId }), w.stores.classes.findOne({ _id: row._id }), w.stores.connections.findOne({ _id: row.connectionId })])
  assert.ok(student && account && cls && list, 'all there')
  assert.deepEqual([student.archivedAt ?? null, account.classroom.archivedAt ?? null, cls.archivedAt ?? null, list.ownerGoneAt ?? null], [null, null, null, null])
  assert.ok(cls.studentIds.includes(first.externalId))
  assert.ok(await w.stores.projects.findOne({ _id: row.projectId }), 'and the class\'s project')
  return list
}

test('day 30, the teacher is back with the database from before: nothing is deleted, the end mark goes, one line in the log, and the class goes on', async () => {
  const w = world()
  const ended = await endedList(w)
  await w.stores.users.insertOne(ended.account)
  const swept = await w.service.sweep()
  assert.deepEqual([swept.failed, swept.deletedAccounts, swept.deletedClasses], [0, 0, 0])
  const list = await goesOn(w, ended)
  assert.equal(list.ownerLeftAt ?? null, null)
  assert.match(await everything(w), /Okafor/, 'the teacher\'s row is back')
  assert.equal(kept(w).length, 1)
  // their student gets a new card and the class works as before; who was out by hand stays out, and goes on their own day
  assert.equal((await w.service.cards(ended.me, ended.made.classId)).cards.length, 1)
  assert.ok((await w.stores.identities.findOne({ _id: ended.byHand._id })).archivedAt)
  w.tick(DAY)
  assert.equal((await w.service.sweep()).deletedAccounts, 1)
  assert.equal(await w.stores.users.findOne({ _id: ended.byHand.userId }), null)
  w.tick(40 * DAY)
  await w.service.sweep()
  await goesOn(w, ended)
  assert.equal(kept(w).length, 1, 'said once')
})

/**
 * Leaving a team ends the person's places in its projects, and they have them again as they were when a roster lists them in
 * it again, unless they have one there already (projects/core.mjs personLeftTeam, returnedToTeam).
 */
function leavingEndsPlaces(w) {
  const kept = []
  w.io.leftTeam = async (userId, orgId) => {
    for (const { _id } of await w.stores.projects.find({ orgId }).toArray()) {
      kept.push(...(await w.stores.projectAccess.find({ projectId: _id, userId }).toArray()).map((place) => ({ orgId, place })))
      await w.stores.projectAccess.deleteMany({ projectId: _id, userId })
    }
  }
  w.io.returned = async (userId, orgId) => {
    for (const { place: { _id, ...place } } of kept.filter((one) => one.orgId === orgId && one.place.userId === userId)) await w.stores.projectAccess.updateOne({ _id }, { $setOnInsert: place }, { upsert: true })
  }
}
/** Two students in a class whose list ends with their teacher's account: Maya may edit there, Noah's place was taken away by hand before that. */
async function endedWithTwo(w, { lastTerm = false, ended = true } = {}) {
  leavingEndsPlaces(w)
  const { row, accountEnds } = await teacherWithClass(w)
  const account = await w.stores.users.findOne({ _id: 'teacher' })
  const [maya, noah] = await studentsOn(w, row.connectionId)
  await w.stores.projectAccess.deleteMany({ projectId: row.projectId, userId: noah.userId })
  // (in last term's class, which nobody changes, the role waits: closeTerm)
  if (lastTerm) await w.stores.classes.updateOne({ _id: row._id }, { $set: { readOnly: true } })
  await w.stores.projectAccess.updateOne({ projectId: row.projectId, userId: maya.userId }, { $set: lastTerm ? { role: 'commenter', roleBefore: 'editor' } : { role: 'editor' } })
  const place = async (one) => { const found = await w.stores.projectAccess.findOne({ projectId: row.projectId, userId: one.userId }); return found && [found.role, ...(found.roleBefore ? [found.roleBefore] : [])].join(', then ') }
  const state = async () => Promise.all([maya, noah].map(async (one) => [
    (await membershipOf(w, one.userId, row.orgId)).disabled !== true, await place(one),
    !(await w.stores.users.findOne({ _id: one.userId })).classroom.archivedAt]))
  if (ended) await accountEnds({ teamStays: true })
  else {
    await w.stores.users.deleteOne({ _id: 'teacher' })
    await w.service.teacherGone('teacher')
    w.tick(2 * HOUR)
  }
  return { row, account, state }
}
const IN = [[true, 'editor', true], [false, null, true]]

test('a list that goes on after all: its students are in the team and the class again, with the role they had, but for a place taken away by hand', async () => {
  const w = world()
  const { row, account, state } = await endedWithTwo(w)
  assert.deepEqual(await state(), [[false, null, false], [false, null, false]], 'out of everything as the list ended')
  await w.stores.users.insertOne(account)
  assert.equal((await w.service.sweep()).failed, 0)
  assert.deepEqual(await state(), IN)
  const now = await w.stores.classes.findOne({ _id: row._id })
  assert.deepEqual([['seating', 'hadPlace', 'outWithList'].filter((key) => key in now), now.formerRoles || []], [[], []])
  await w.service.sweep()
  assert.deepEqual(await state(), IN, 'and stay so')
})

test('a list that goes on with last term\'s class: the role a student had there still waits', async () => {
  const w = world()
  const { account, state } = await endedWithTwo(w, { lastTerm: true })
  await w.stores.users.insertOne(account)
  assert.equal((await w.service.sweep()).failed, 0)
  assert.deepEqual(await state(), [[true, 'commenter, then editor', true], [false, null, true]])
})

test('a list whose end stopped anywhere, and that goes on later: its students have the role they had', async () => {
  const start = async () => { const w = world(); return { w, ...(await endedWithTwo(w, { ended: false })) } }
  const whole = await start()
  const count = stopAt(whole.w, 0)
  await whole.w.service.sweep()
  const writes = count()
  assert.ok(writes > 6)
  for (let nth = 1; nth <= writes; nth += 1) {
    const one = await start()
    const go = stopAt(one.w, nth)
    await one.w.service.sweep().catch(() => {})
    go()
    await one.w.service.sweep()
    assert.deepEqual((await one.state()).map(([team, place]) => [team, place]), [[false, null], [false, null]], `ended, write ${nth}`)
    await one.w.stores.users.insertOne(one.account)
    await one.w.service.sweep()
    assert.deepEqual(await one.state(), IN, `write ${nth}`)
  }
})

test('a list that goes on: who left meanwhile is not seated again, and an account deleted meanwhile does not come back', async () => {
  const w = world()
  leavingEndsPlaces(w)
  await seedPerson(w, 'teacher', { profile: { firstName: 'Ada', lastName: 'Okafor' } })
  const me = { kind: 'person', userId: 'teacher' }
  const made = await w.service.createClass(me, { name: 'Room 4', namesText: 'Maya Rivera\nNoah Khan\nAva Ng\nSam Ortiz\nKim Reed', ages: '13+' })
  await w.service.cards(me, made.classId)
  const row = await w.stores.classes.findOne({ _id: made.classId })
  const [stays, left, moved, deleted, own] = await Promise.all(made.students.map((one) => identity(w, one.studentId)))
  await seedPerson(w, 'kim', { orgId: 'kims', isOrgOwner: true, teams: [{ orgId: 'kims', owner: true, via: 'create' }] })
  // Kim linked an account of their own: the one the class made is gone, with its place (linkAccount)
  await w.stores.users.deleteOne({ _id: own.userId })
  await w.stores.projectAccess.deleteMany({ userId: own.userId })
  await w.stores.identities.updateOne({ _id: own._id }, { $set: { userId: 'kim', createdByRoster: false } })
  await w.stores.projectAccess.insertOne({ _id: 'kims-place', projectId: row.projectId, kind: 'user', userId: 'kim', role: 'viewer', grantedBy: 'roster' })
  const teacher = await w.stores.users.findOne({ _id: 'teacher' })
  await w.stores.users.deleteOne({ _id: 'teacher' })
  await w.service.teacherGone('teacher')
  w.tick(2 * HOUR)
  await w.service.sweep()
  // meanwhile: one leaves the team, one is no longer on the class's list, one account is deleted, one gives up the class
  await w.stores.users.updateOne({ _id: left.userId }, { $pull: { teams: { orgId: row.orgId } } })
  await w.stores.classes.updateOne({ _id: row._id }, { $pull: { studentIds: moved.externalId } })
  await w.stores.users.deleteOne({ _id: deleted.userId })
  await w.stores.projectAccess.deleteOne({ _id: 'kims-place' })
  await w.stores.users.insertOne(teacher)
  assert.equal((await w.service.sweep()).failed, 0)
  const places = async () => (await w.stores.projectAccess.find({ projectId: row.projectId, kind: 'user' }).toArray()).map((one) => one.userId).filter((id) => id !== 'teacher')
  const inTeam = async (id) => ((await w.stores.users.findOne({ _id: id }))?.teams || []).some((one) => one.orgId === row.orgId && !one.disabled)
  const look = async () => [await places(), await inTeam(stays.userId), await inTeam(left.userId), await inTeam(moved.userId), await inTeam('kim'), await w.stores.users.findOne({ _id: deleted.userId })]
  const want = [[stays.userId], true, false, false, false, null]
  assert.deepEqual(await look(), want)
  assert.ok(!(await identity(w, deleted.externalId))?.userId || (await identity(w, deleted.externalId)).archivedAt, 'the deleted account\'s row stays out')
  const accounts = await w.stores.users.countDocuments({})
  await w.service.sweep()
  assert.deepEqual(await look(), want, 'a second sweep changes nothing')
  assert.equal(await w.stores.users.countDocuments({}), accounts, 'and makes no account')
})

test('a list its co-teacher carries on: its students are back as well, the team pays for no more people than before, and a second sweep changes nothing', async () => {
  const w = world()
  leavingEndsPlaces(w)
  const { row, accountEnds } = await teacherWithClass(w)
  const [maya] = await studentsOn(w, row.connectionId)
  const paid = async () => billableMembers(await w.stores.users.find({ $or: [{ orgId: row.orgId }, { teams: { $elemMatch: { orgId: row.orgId, disabled: { $ne: true } } } }] }).toArray(), { orgId: row.orgId, now: w.at() })
  const before = await paid()
  await accountEnds({ teamStays: true })
  // a teacher who was never in the class's team is named its co-teacher only now
  await seedPerson(w, 'co', { profile: { firstName: 'Bo', lastName: 'Lindqvist' }, services: { password: { bcrypt: 'x' } } })
  await w.stores.identities.insertOne(CO_ROW(row))
  await w.stores.classes.updateOne({ _id: row._id }, { $set: { coTeacherIds: ['teacher:co'] } })
  assert.equal((await w.service.sweep()).failed, 0)
  const look = async () => [(await membershipOf(w, maya.userId, row.orgId)).disabled === true, await w.stores.projectAccess.countDocuments({ projectId: row.projectId, userId: maya.userId }), await paid(), ((await w.stores.users.findOne({ _id: 'co' })).teams || []).length]
  assert.deepEqual(await look(), [false, 1, before, 0])
  await w.service.sweep()
  assert.deepEqual(await look(), [false, 1, before, 0])
})

test('a list that goes on, stopped anywhere: the next sweep has its students in the team and the class', async () => {
  const start = async () => { const w = world(); const all = await endedWithTwo(w); await w.stores.users.insertOne(all.account); return { w, ...all } }
  const whole = await start()
  const count = stopAt(whole.w, 0)
  await whole.w.service.sweep()
  const writes = count()
  assert.ok(writes > 4)
  for (let nth = 1; nth <= writes; nth += 1) {
    const one = await start()
    const go = stopAt(one.w, nth)
    await one.w.service.sweep().catch(() => {})
    go()
    await one.w.service.sweep()
    assert.deepEqual(await one.state(), IN, `write ${nth}`)
  }
})

test('day 30, the teacher is gone as before: the students go, then the class and the list', async () => {
  const w = world()
  const { row, first, byHand } = await endedList(w)
  const swept = await w.service.sweep()
  assert.deepEqual([swept.failed, swept.deletedAccounts], [0, 2])
  for (const one of [first, byHand]) assert.equal(await w.stores.users.findOne({ _id: one.userId }), null)
  assert.equal(await w.stores.connections.findOne({ _id: row.connectionId }), null)
  assert.equal(kept(w).length, 0)
})

test('day 30, another teacher of the class is there: nothing is deleted, and the list goes on for as long as they run it', async () => {
  const w = world()
  const ended = await endedList(w)
  await seedPerson(w, 'co', { profile: { firstName: 'Bo', lastName: 'Lindqvist' } })
  await w.stores.identities.insertOne(CO_ROW(ended.row))
  await w.stores.classes.updateOne({ _id: ended.row._id }, { $set: { coTeacherIds: ['teacher:co'] } })
  const swept = await w.service.sweep()
  assert.deepEqual([swept.failed, swept.deletedAccounts, swept.deletedClasses], [0, 0, 0])
  const list = await goesOn(w, ended)
  assert.ok(list.ownerLeftAt, 'its first teacher is gone all the same')
  assert.equal(kept(w).length, 1)
  w.tick(DAY)
  await w.service.sweep()
  await goesOn(w, ended)
  // the last teacher goes too: it ends as any other, with 30 days of its own
  await w.stores.users.deleteOne({ _id: 'co' })
  await w.service.teacherGone('co')
  await w.service.sweep()
  assert.ok((await w.stores.identities.findOne({ _id: ended.first._id })).archivedAt)
  w.tick(29 * DAY)
  await w.service.sweep()
  assert.ok(await w.stores.users.findOne({ _id: ended.first.userId }))
  w.tick(2 * DAY)
  await w.service.sweep()
  assert.equal(await w.stores.users.findOne({ _id: ended.first.userId }), null)
})

for (const [when, reads] of [['at the start of the sweep', 0], ['right before the class goes', 1], ['right before a student goes', 2]]) {
  test(`day 30, the teacher's account cannot be read ${when}: nothing more is deleted, and the next sweep asks again`, async () => {
    const w = world()
    const { row, first } = await endedList(w)
    const real = w.stores.users.findOne
    let asked = 0
    w.stores.users.findOne = async (query, ...rest) => {
      if (query?._id === 'teacher' && (asked += 1) > reads) throw new Error('read failed')
      return real.call(w.stores.users, query, ...rest)
    }
    const swept = await w.service.sweep()
    w.stores.users.findOne = real
    assert.ok(swept.failed >= 1)
    assert.equal(swept.deletedAccounts, 0)
    assert.ok(await w.stores.users.findOne({ _id: first.userId }), 'the student is there')
    assert.ok((await w.stores.connections.findOne({ _id: row.connectionId })).ownerGoneAt, 'still ended')
    assert.equal(Boolean(await w.stores.classes.findOne({ _id: row._id })), reads < 2, 'the class went only after its own answer')
    w.tick(DAY)
    assert.equal((await w.service.sweep()).deletedAccounts, 2)
  })
}

test('a staff row with an account that co-teaches no class does not keep the list: only a class\'s co-teacher does', async () => {
  const w = world()
  const { row, accountEnds } = await teacherWithClass(w)
  await seedPerson(w, 'co', { profile: { firstName: 'Bo', lastName: 'Lindqvist' } })
  await w.stores.identities.insertOne({ _id: 'co-row', connectionId: row.connectionId, source: 'manual', districtId: 'manual:teacher', externalId: 'teacher:co', role: 'teacher', first: 'Bo', last: 'Lindqvist', userId: 'co', archivedAt: null })
  await accountEnds({ teamStays: true })
  assert.ok((await studentsOn(w, row.connectionId)).every((one) => one.archivedAt), 'ended all the same')
})

test('the daily sweep comes between the hook and the account\'s removal: a fresh mark waits, and the list still ends afterwards', async () => {
  const w = world()
  const { row } = await teacherWithClass(w)
  await w.service.teacherGone('teacher')
  await w.service.sweep()
  assert.ok((await w.stores.connections.findOne({ _id: row.connectionId })).ownerLeftAt, 'the mark stays within its hour')
  await w.stores.users.deleteOne({ _id: 'teacher' })
  w.tick(DAY)
  await w.service.sweep()
  assert.ok((await studentsOn(w, row.connectionId)).every((one) => one.archivedAt), 'out at the next sweep')
  w.tick(31 * DAY)
  assert.equal((await w.service.sweep()).deletedAccounts, 2)
  assert.equal(await w.stores.connections.findOne({ _id: row.connectionId }), null)
  assert.equal((await everything(w)).includes('Okafor'), false)
})

test('a class project that belongs to someone else by now: the end of the list leaves it and its slates', async () => {
  const w = world()
  const { row, accountEnds } = await teacherWithClass(w)
  await seedPerson(w, 'other', {})
  await w.stores.projects.updateOne({ _id: row.projectId }, { $set: { ownerId: 'other' } })
  const asked = []
  const real = w.io.deleteProject
  w.io.deleteProject = async (id) => { asked.push(id); return real(id) }
  await accountEnds({ teamStays: true })
  w.tick(31 * DAY)
  await w.service.sweep()
  assert.equal(await w.stores.connections.findOne({ _id: row.connectionId }), null, 'the list ends')
  assert.deepEqual(asked, [])
  assert.ok(await w.stores.projects.findOne({ _id: row.projectId }), 'the project stands')
})

// Several teachers alone on their own lists, each with one class of `size` named students, their accounts ended (the hook
// ran, the account went, the mark's hour passed).
async function teachersGone(w, count, size = 2) {
  const lists = []
  for (let n = 0; n < count; n += 1) {
    const userId = `t${n}`
    await seedPerson(w, userId, { profile: { firstName: `First${n}`, lastName: `Last${n}` } })
    // names are letters only (a digit is not a name): each one told apart by letters
    const letters = (k) => { let out = ''; for (let v = k + 1; v > 0; v = Math.floor((v - 1) / 26)) out = String.fromCharCode(97 + ((v - 1) % 26)) + out; return out }
    const names = Array.from({ length: size }, (_, i) => `Kid${letters(n)}${letters(i)} Rivera`).join('\n')
    const made = await w.service.createClass({ kind: 'person', userId }, { name: `Room ${n}`, namesText: names, ages: '13+' })
    // the cards make the students' accounts, as a teacher does before anyone signs in (teacherWithClass)
    await w.service.cards({ kind: 'person', userId }, made.classId)
    lists.push((await w.stores.classes.findOne({ _id: made.classId })).connectionId)
    await w.service.teacherGone(userId)
    await w.stores.users.deleteOne({ _id: userId })
  }
  w.tick(2 * HOUR)
  return lists
}
const allOut = async (w, lists) => (await Promise.all(lists.map((id) => studentsOn(w, id)))).flat().every((one) => one.archivedAt)
const noneOut = async (w, lists) => (await Promise.all(lists.map((id) => studentsOn(w, id)))).flat().every((one) => !one.archivedAt)

test('one line per sweep about teachers\' own lists: counts and the next date, never a name', async () => {
  const w = world()
  const logs = []
  w.io.log = (line) => logs.push(line)
  const lists = await teachersGone(w, 2)
  const out = await w.service.sweep()
  assert.equal(out.ownListsEnded, 2)
  assert.equal(out.ownStudentsOut, 4)
  const line = logs.filter((one) => one.startsWith('roster sweep, teachers\' own lists:'))
  assert.equal(line.length, 1)
  assert.match(line[0], /: 2 ended, 4 students out; 0 lists deleted; 4 students still to go, the next on 2026-10-01\./)
  for (const word of ['First', 'Last', 'Kid', 'Rivera', 'Room', ...lists]) assert.equal(line[0].includes(word), false, `${word} in the log`)
  w.tick(31 * DAY)
  logs.length = 0
  await w.service.sweep()
  assert.match(logs.find((one) => one.startsWith('roster sweep, teachers\'')), /: 0 ended, 0 students out; 2 lists deleted; 0 students still to go\./)
})

for (const [what, count, size] of [['six lists', 6, 1], ['three lists with 201 students', 3, 67]]) {
  test(`the ceiling: several teachers' lists, ${what}: none ends, and this server's administrator decides`, async () => {
    const w = world()
    const logs = []
    w.io.log = (line) => logs.push(line)
    const lists = await teachersGone(w, count, size)
    if (size === 201) await w.stores.identities.insertOne({ _id: 'kid-extra', connectionId: lists[0], source: 'manual', districtId: 'manual:teacher', externalId: 'kid-extra', role: 'student', first: 'Extra', last: 'Kid', archivedAt: null })
    for (let day = 0; day < 2; day += 1) {
      const out = await w.service.sweep()
      assert.equal(out.ownHeld, true)
      assert.equal(out.ownListsEnded || 0, 0)
      w.tick(DAY)
    }
    assert.ok(await noneOut(w, lists), 'nobody out')
    assert.ok(logs.some((line) => /HELD: \d+ lists with \d+ students would end, over the ceiling \(5 lists, 200 students\): nothing ended; this server's administrator decides on the Classes page\./.test(line)))
  })
}

test('the ceiling: five lists with 200 students in all end in one sweep', async () => {
  const w = world()
  const lists = await teachersGone(w, 5, 40)
  const out = await w.service.sweep()
  assert.equal(out.ownHeld, false)
  assert.equal(out.ownListsEnded, 5)
  assert.equal(out.ownStudentsOut, 200)
  assert.ok(await allOut(w, lists))
})

test('a count that fails before the sweep: no list ends that day; the next day they do', async () => {
  const w = world()
  const lists = await teachersGone(w, 1)
  const real = w.stores.connections.find
  w.stores.connections.find = (query, ...rest) => {
    if (query && 'ownerLeftAt' in query) throw new Error('read failed')
    return real.call(w.stores.connections, query, ...rest)
  }
  assert.equal((await w.service.sweep()).ownListsEnded || 0, 0)
  w.stores.connections.find = real
  assert.ok(await noneOut(w, lists))
  w.tick(DAY)
  assert.equal((await w.service.sweep()).ownListsEnded, 1)
})


test('two servers sweeping a teacher\'s gone list at the same moment: each student\'s sessions end once', async () => {
  const w = world()
  const { row } = await teacherWithClass(w)
  const two = createRosterService({ stores: { collection: byName(), ...w.stores }, io: { ...w.io, newId: (() => { let n = 0; return () => `s2-${(n += 1)}` })() } })
  await w.service.teacherGone('teacher')
  await w.stores.users.deleteOne({ _id: 'teacher' })
  w.tick(2 * HOUR)
  await Promise.all([w.service.sweep(), two.sweep()])
  const students = (await studentsOn(w, row.connectionId)).map((one) => one.userId)
  assert.equal(students.length, 2)
  assert.deepEqual([...w.ended].sort(), [...students].sort(), 'each once')
  // swept again: ended already, nothing again
  w.tick(DAY)
  await Promise.all([w.service.sweep(), two.sweep()])
  assert.equal(w.ended.length, 2)
  // the day the lists go: whichever server waited for the other's claim counts no failure
  w.tick(30 * DAY)
  const started = Date.now()
  const outs = await Promise.all([w.service.sweep(), two.sweep()])
  assert.deepEqual(outs.map((one) => one.failed), [0, 0])
  assert.equal(await w.stores.connections.findOne({ _id: row.connectionId }), null, 'the list went')
  // the second server found the list deleted: it does not wait a minute and a half for it
  assert.ok(Date.now() - started < 10_000, `${Date.now() - started} ms`)
})

test('the 30-day sweep never deletes a student account another row still names', async () => {
  const w = world()
  const { row } = await teacherWithClass(w)
  const [shared, alone] = await studentsOn(w, row.connectionId)
  await seedPerson(w, 'b', { profile: { firstName: 'Di', lastName: 'Novak' } })
  const theirs = await w.service.createClass({ kind: 'person', userId: 'b' }, { name: 'Room 9', namesText: 'Lee Park', ages: '13+' })
  const bList = (await w.stores.classes.findOne({ _id: theirs.classId })).connectionId
  // (no way in the app gives one roster-made account two rows: written here by hand, to show the guard)
  await w.stores.identities.insertOne({ _id: 'shared-in-b', connectionId: bList, source: 'manual', districtId: 'manual:teacher', externalId: 'shared-kid', role: 'student', first: shared.first, last: shared.last, userId: shared.userId, createdByRoster: true, archivedAt: null })
  await w.service.teacherGone('teacher')
  await w.stores.users.deleteOne({ _id: 'teacher' })
  w.tick(2 * HOUR)
  await w.service.sweep()
  w.tick(31 * DAY)
  await w.service.sweep()
  assert.ok(await w.stores.users.findOne({ _id: shared.userId }), 'kept: another row names it')
  assert.equal(await w.stores.users.findOne({ _id: alone.userId }), null, 'the other student\'s account goes, as before')
  assert.ok(await w.stores.identities.findOne({ _id: 'shared-in-b' }))
})

test('a list that stopped ending half way is taken up again by the next sweep, and nothing happens twice', async () => {
  const w = world()
  const { row } = await teacherWithClass(w)
  await w.service.teacherGone('teacher')
  await w.stores.users.deleteOne({ _id: 'teacher' })
  w.tick(2 * HOUR)
  // the database fails after the first student is out
  const real = w.stores.identities.updateOne
  let writes = 0
  w.stores.identities.updateOne = function failing(query, ...rest) {
    if (query && 'archivedAt' in query && (writes += 1) > 1) throw new Error('write failed')
    return real.call(this, query, ...rest)
  }
  const first = await w.service.sweep()
  w.stores.identities.updateOne = real
  assert.equal(first.failed, 1)
  const list = await w.stores.connections.findOne({ _id: row.connectionId })
  assert.equal(list.ownerGoneAt ?? null, null, 'not marked ended: the next sweep looks again')
  const students = await studentsOn(w, row.connectionId)
  assert.deepEqual(students.map((one) => Boolean(one.archivedAt)), [true, false])
  w.tick(DAY)
  const second = await w.service.sweep()
  assert.equal(second.ownListsEnded, 1)
  assert.ok((await studentsOn(w, row.connectionId)).every((one) => one.archivedAt))
  assert.ok((await w.stores.connections.findOne({ _id: row.connectionId })).ownerGoneAt, 'marked ended once all is done')
  assert.deepEqual([...w.ended].sort(), students.map((one) => one.userId).sort(), 'each student signed out once')
  // and the 30 days count from the first student out of each: the list goes on day 31
  w.tick(31 * DAY)
  await w.service.sweep()
  assert.equal(await w.stores.connections.findOne({ _id: row.connectionId }), null)
})

test('sessions that failed to end after the account was marked out end on the next sweep', async () => {
  const w = world()
  const { row } = await teacherWithClass(w)
  const [first] = await studentsOn(w, row.connectionId)
  await w.stores.users.updateOne({ _id: first.userId }, { $set: { 'services.resume.loginTokens': [{ hashedToken: 'h' }] } })
  await w.service.teacherGone('teacher')
  await w.stores.users.deleteOne({ _id: 'teacher' })
  w.tick(2 * HOUR)
  const real = w.io.endSessions
  let failOnce = true
  w.io.endSessions = async (userId) => { if (failOnce && userId === first.userId) { failOnce = false; throw new Error('down') } return real(userId) }
  assert.equal((await w.service.sweep()).failed, 1)
  assert.ok((await w.stores.users.findOne({ _id: first.userId })).classroom.archivedAt, 'marked out already')
  w.tick(DAY)
  await w.service.sweep()
  assert.ok(w.ended.includes(first.userId), 'signed out on the next sweep')
})

test('the ceiling holds inside a sweep: lists that fall due while it runs wait for the next count', async () => {
  const w = world()
  const logs = []
  w.io.log = (line) => logs.push(line)
  const lists = await teachersGone(w, 8, 1)
  // the count before the sweep saw five of them (the other three fell due while it ran)
  const real = w.stores.connections.find
  w.stores.connections.find = function seen(query, ...rest) {
    const found = real.call(this, query, ...rest)
    if (!(query && 'ownerLeftAt' in query && 'ownerGoneAt' in query)) return found
    return { toArray: async () => (await found.toArray()).slice(0, 5) }
  }
  const out = await w.service.sweep()
  w.stores.connections.find = real
  assert.equal(out.ownListsEnded, 5)
  assert.equal(out.ownDeferred, 3)
  assert.ok(logs.some((line) => / 3 more fell due during the sweep and wait for the next one\.$/.test(line)))
  const ended = (await Promise.all(lists.map((id) => w.stores.connections.findOne({ _id: id })))).filter((one) => one.ownerGoneAt)
  assert.equal(ended.length, 5)
})

test('the ceiling: one teacher\'s list always ends, whatever its size (eight classes of 26 is normal)', async () => {
  const w = world()
  // a class takes up to 200 names: the other 8 are rows of the same list, as a second class of theirs would add
  const [list] = await teachersGone(w, 1, 200)
  for (let n = 0; n < 8; n += 1) await w.stores.identities.insertOne({ _id: `kid-more-${n}`, connectionId: list, source: 'manual', districtId: 'manual:teacher', externalId: `kid-more-${n}`, role: 'student', first: 'More', last: 'Kid', archivedAt: null })
  const out = await w.service.sweep()
  assert.equal(out.ownHeld, false)
  assert.equal(out.ownListsEnded, 1)
  assert.equal(out.ownStudentsOut, 208)
  assert.ok(await allOut(w, [list]))
})

test('a held set: the administrators hear once, see counts and days only, and "These may end" ends exactly those lists', async () => {
  const w = world()
  const alerts = []
  w.io.alertAdmins = async (alert) => { alerts.push(alert) }
  const lists = await teachersGone(w, 6, 1)
  for (let day = 0; day < 3; day += 1) {
    assert.equal((await w.service.sweep()).ownHeld, true)
    w.tick(DAY)
  }
  assert.equal(alerts.length, 1, 'once for the set, not every day')
  assert.match(alerts[0].text, /^6 teachers' own class lists with 6 students wait for you before they end\.$/)
  assert.equal(alerts[0].url, '/classes')
  // only this server's administrator sees it, and no name of anyone
  assert.deepEqual(await w.service.heldOwnLists({ kind: 'person', userId: 'someone' }), [])
  w.serverAdmins.push('server-admin')
  const ADMIN = { kind: 'person', userId: 'server-admin' }
  const [held] = await w.service.heldOwnLists(ADMIN)
  assert.equal(held.lists, 6)
  assert.equal(held.students, 6)
  assert.deepEqual(held.since, Array(6).fill('2026-09-01'))
  for (const word of ['First', 'Last', 'Kid', 'Rivera', 'Room', ...lists]) assert.equal(JSON.stringify(held).includes(word), false, word)
  await assert.rejects(w.service.confirmOwnLists({ kind: 'person', userId: 'someone' }, held.key), (e) => e.status === 404)
  await assert.rejects(w.service.confirmOwnLists(ADMIN, 'other'), (e) => e.code === 'roster_changed')
  assert.ok(await noneOut(w, lists))
  assert.deepEqual(await w.service.confirmOwnLists(ADMIN, held.key), { ended: 6, students: 6 })
  assert.ok(await allOut(w, lists))
  assert.deepEqual(await w.service.heldOwnLists(ADMIN), [])
  const out = await w.service.sweep()
  assert.equal(out.ownHeld, false)
  assert.equal(out.ownListsEnded || 0, 0, 'nothing twice')
})

test('a held set that changes is told again, and a yes for the old set ends nothing', async () => {
  const w = world()
  const alerts = []
  w.io.alertAdmins = async (alert) => { alerts.push(alert) }
  w.serverAdmins.push('server-admin')
  const ADMIN = { kind: 'person', userId: 'server-admin' }
  await teachersGone(w, 6, 1)
  await w.service.sweep()
  const [before] = await w.service.heldOwnLists(ADMIN)
  await seedPerson(w, 'late', { profile: { firstName: 'Late', lastName: 'Teacher' } })
  const made = await w.service.createClass({ kind: 'person', userId: 'late' }, { name: 'Late room', namesText: 'Kidlate Rivera', ages: '13+' })
  await w.service.cards({ kind: 'person', userId: 'late' }, made.classId)
  await w.service.teacherGone('late')
  await w.stores.users.deleteOne({ _id: 'late' })
  w.tick(2 * HOUR)
  await w.service.sweep()
  assert.equal(alerts.length, 2)
  assert.match(alerts[1].text, /^7 teachers' own class lists with 7 students/)
  await assert.rejects(w.service.confirmOwnLists(ADMIN, before.key), (e) => e.code === 'roster_changed')
})

test('a notice that cannot be sent ends nothing and fails nothing: the lists still wait', async () => {
  const w = world()
  w.io.alertAdmins = async () => { throw new Error('down') }
  const lists = await teachersGone(w, 6, 1)
  const out = await w.service.sweep()
  assert.equal(out.ownHeld, true)
  assert.ok(await noneOut(w, lists))
})

test('a card of a class whose team was deleted: used before, and never used', async () => {
  const w = world()
  await seedPerson(w, 'teacher')
  const me = { kind: 'person', userId: 'teacher' }
  const made = await w.service.createClass(me, { name: 'Room 4', namesText: 'Maya Rivera\nNoah Khan', ages: 'under13', attest: true })
  const { cards } = await w.service.cards(me, made.classId)
  const card = (one) => ({ cardId: one.link.split('/c/card/')[1].split('#')[0], secret: one.link.split('#s=')[1] })
  const [used, unused] = cards.map(card)
  const usedBy = (await w.service.signInWithCard(used)).userId
  const row = await w.stores.classes.findOne({ _id: made.classId })
  // a teacher's own list makes its accounts at once; a row whose account is made at its first sign-in has none yet
  const waiting = await w.stores.identities.findOne({ _id: unused.cardId })
  await w.stores.users.deleteOne({ _id: waiting.userId })
  await w.stores.identities.updateOne({ _id: unused.cardId }, { $set: { userId: null, createdByRoster: false } })
  await w.stores.organizations.deleteOne({ _id: row.orgId })
  const accounts = await w.stores.users.countDocuments({})
  await assert.rejects(w.service.signInWithCard(unused), /That sign-in card does not work\. Ask your teacher for a new one\./)
  assert.equal(await w.stores.users.countDocuments({}), accounts, 'no account made')
  // the account made before stays, and its card still signs it in
  assert.equal((await w.service.signInWithCard(used)).userId, usedBy)
})

test('a card never used of a student with a class of a deleted team and another of a team here, or one still waiting for its team, signs in', async () => {
  const w = world()
  await seedPerson(w, 'teacher')
  const me = { kind: 'person', userId: 'teacher' }
  const made = await w.service.createClass(me, { name: 'Room 4', namesText: 'Maya Rivera\nNoah Khan', ages: 'under13', attest: true })
  const { cards } = await w.service.cards(me, made.classId)
  const [maya, noah] = cards.map((one) => ({ cardId: one.link.split('/c/card/')[1].split('#')[0], secret: one.link.split('#s=')[1] }))
  const row = await w.stores.classes.findOne({ _id: made.classId })
  // as rows whose account comes at their first sign-in
  for (const { cardId } of [maya, noah]) {
    const identity = await w.stores.identities.findOne({ _id: cardId })
    await w.stores.users.deleteOne({ _id: identity.userId })
    await w.stores.identities.updateOne({ _id: cardId }, { $set: { userId: null, createdByRoster: false } })
  }
  const externalId = async (card) => (await w.stores.identities.findOne({ _id: card.cardId })).externalId
  // both on a class of a team that was deleted; Maya also on one of a team here, Noah on one still waiting for its team
  await w.stores.classes.updateOne({ _id: made.classId }, { $set: { orgId: 'gone-team', studentIds: [await externalId(maya), await externalId(noah)] } })
  const { _id, codeHash, qrHash, ...rest } = row // eslint-disable-line no-unused-vars
  await w.stores.classes.insertOne({ ...rest, _id: 'second', orgId: row.orgId, studentIds: [await externalId(maya)] })
  await w.stores.classes.insertOne({ ...rest, _id: 'third', orgId: null, studentIds: [await externalId(noah)] })
  assert.ok((await w.service.signInWithCard(maya)).userId, 'one class of a team here is enough')
  assert.ok((await w.service.signInWithCard(noah)).userId, 'a class waiting for its team is no gone team')
})

test('a card\'s name shows while one of its classes\' teams is here', async () => {
  const w = world()
  await seedPerson(w, 'teacher')
  const me = { kind: 'person', userId: 'teacher' }
  const made = await w.service.createClass(me, { name: 'Room 4', namesText: 'Maya Rivera\nLena Ortiz', ages: 'under13', attest: true })
  const { cards } = await w.service.cards(me, made.classId)
  const [maya, lena] = cards.map((one) => ({ cardId: one.link.split('/c/card/')[1].split('#')[0], secret: one.link.split('#s=')[1] }))
  const row = await w.stores.classes.findOne({ _id: made.classId })
  // as rows whose account comes at their first sign-in
  for (const { cardId } of [maya, lena]) {
    const identity = await w.stores.identities.findOne({ _id: cardId })
    await w.stores.users.deleteOne({ _id: identity.userId })
    await w.stores.identities.updateOne({ _id: cardId }, { $set: { userId: null, createdByRoster: false } })
  }
  const externalId = async (card) => (await w.stores.identities.findOne({ _id: card.cardId })).externalId
  // both on a class of a deleted team; Maya also on one of a team that is here
  await w.stores.classes.updateOne({ _id: made.classId }, { $set: { orgId: 'gone-team', studentIds: [await externalId(maya), await externalId(lena)] } })
  const { _id, codeHash, qrHash, ...rest } = row // eslint-disable-line no-unused-vars
  await w.stores.classes.insertOne({ ...rest, _id: 'second', orgId: row.orgId, studentIds: [await externalId(maya)] })
  // one living team and one deleted: the name shows, and the card signs in
  assert.equal((await w.service.cardName(maya)).name, 'Maya')
  assert.ok((await w.service.signInWithCard(maya)).userId)
  // only deleted teams
  const answer = async (call) => {
    try { await call(); return 'no refusal' } catch (e) { return JSON.stringify({ name: e.name, code: e.code, error: e.error, status: e.status, reason: e.reason, message: e.message, details: e.details }) }
  }
  const wrong = { cardId: lena.cardId, secret: maya.secret }
  for (const call of ['cardName', 'signInWithCard']) {
    const got = await answer(() => w.service[call](lena))
    assert.notEqual(got, 'no refusal', call)
    assert.equal(got, await answer(() => w.service[call](wrong)), `${call}: the same answer`)
    assert.doesNotMatch(got, /Lena|Ortiz/, `${call}: no name`)
  }
})

test('a card never used of a student on no class, or only on an archived class of a team that is here, still signs in', async () => {
  const w = world()
  await seedPerson(w, 'teacher')
  const me = { kind: 'person', userId: 'teacher' }
  const made = await w.service.createClass(me, { name: 'Room 4', namesText: 'Maya Rivera\nNoah Khan', ages: 'under13', attest: true })
  const { cards } = await w.service.cards(me, made.classId)
  const [maya, noah] = cards.map((one) => ({ cardId: one.link.split('/c/card/')[1].split('#')[0], secret: one.link.split('#s=')[1] }))
  // as a row whose account comes at its first sign-in
  for (const { cardId } of [maya, noah]) {
    const row = await w.stores.identities.findOne({ _id: cardId })
    await w.stores.users.deleteOne({ _id: row.userId })
    await w.stores.identities.updateOne({ _id: cardId }, { $set: { userId: null, createdByRoster: false } })
  }
  const mayaId = (await w.stores.identities.findOne({ _id: maya.cardId })).externalId
  // Maya: taken off the class, on no list now; Noah: the class archived at the end of term, its team still here
  await w.stores.classes.updateOne({ _id: made.classId }, { $pull: { studentIds: mayaId } })
  assert.ok((await w.service.signInWithCard(maya)).userId)
  await w.stores.classes.updateOne({ _id: made.classId }, { $set: { archivedAt: new Date() } })
  assert.ok((await w.service.signInWithCard(noah)).userId)
})

// ---------- a teacher ends one class of their own ----------

/** As the Classes page does it: what ends is read, then the name typed. */
async function endNow(w, me, classId) {
  const { name, key } = await w.service.classEnding(me, classId)
  return w.service.endClass(me, { classId, name, key })
}

/** Two typed classes of one teacher, everybody's account made (cards printed). */
async function teacherWithTwo(w) {
  await seedPerson(w, 'teacher', { profile: { firstName: 'Ada', lastName: 'Okafor' } })
  const me = { kind: 'person', userId: 'teacher' }
  const made = await w.service.createClass(me, { name: 'Room 4', namesText: 'Maya Rivera\nNoah Khan', ages: '13+' })
  const other = await w.service.createClass(me, { name: 'Room 5', namesText: 'Ava Ng', ages: '13+' })
  for (const one of [made, other]) await w.service.cards(me, one.classId)
  const row = await w.stores.classes.findOne({ _id: made.classId })
  const people = (one) => Promise.all(one.students.map((s) => identity(w, s.studentId)))
  return { me, made, other, row, people }
}
/** Who is in the team besides its owner, as deleting the team counts them (organizations.js cancellationImplications). */
const othersIn = async (w, orgId, owner = 'teacher') => (await w.stores.users.find({ _id: { $ne: owner }, $or: [{ orgId }, { teams: { $elemMatch: { orgId, disabled: { $ne: true } } } }] }).toArray()).map((one) => one._id).sort()

test('a teacher ends a class: its students are out at once and out of the team; the other class stays as it is', async () => {
  const w = world()
  const { me, made, other, row, people } = await teacherWithTwo(w)
  const [out, stay] = [await people(made), await people(other)]
  assert.equal((await othersIn(w, row.orgId)).length, 3)
  const before = JSON.stringify([await w.stores.classes.findOne({ _id: other.classId }), stay])
  const ended = await endNow(w, me, made.classId)
  assert.equal(ended.archived, true)
  for (const one of await people(made)) {
    assert.ok(one.archivedAt, 'their row is out')
    assert.equal(one.cardHash, undefined, 'their card opens nothing')
    assert.ok((await w.stores.users.findOne({ _id: one.userId })).classroom.archivedAt, 'their account\'s access ends')
    assert.ok(w.ended.includes(one.userId), 'their sessions end')
    assert.equal(await w.stores.projectAccess.countDocuments({ projectId: made.projectId, userId: one.userId }), 0)
  }
  assert.deepEqual(await othersIn(w, row.orgId), stay.map((one) => one.userId), 'only the other class\'s student counts in the team')
  assert.equal(JSON.stringify([await w.stores.classes.findOne({ _id: other.classId }), await people(other)]), before, 'the other class is untouched')
  await assert.rejects(w.service.lookupCode(made.code), { status: 404 })
  await assert.rejects(w.service.addStudents(me, made.classId, { namesText: 'Sam Ortiz' }), { status: 403 })
  const said = w.audit.filter((one) => one.action === 'class.ended')
  assert.equal(said.length, 1)
  assert.equal(said[0].details.count, out.length)
  // with the last class ended nobody but its owner is in the team
  await endNow(w, me, other.classId)
  assert.deepEqual(await othersIn(w, row.orgId), [])
})

test('a colleague in the team still counts once every class has ended', async () => {
  const w = world()
  const { me, made, other, row } = await teacherWithTwo(w)
  await seedPerson(w, 'colleague', { orgId: row.orgId, teams: [{ orgId: row.orgId, via: 'invite' }] })
  for (const one of [made, other]) await endNow(w, me, one.classId)
  assert.deepEqual(await othersIn(w, row.orgId), ['colleague'])
})

test('a class its teacher ended stays ended: after the daily sweep, and when a list that ended with their account goes on', async () => {
  const w = world()
  leavingEndsPlaces(w)
  const { me, made, other, row, people } = await teacherWithTwo(w)
  await endNow(w, me, made.classId)
  await w.service.sweep()
  assert.ok((await w.stores.classes.findOne({ _id: made.classId })).archivedAt)
  const teacher = await w.stores.users.findOne({ _id: 'teacher' })
  await w.stores.users.deleteOne({ _id: 'teacher' })
  await w.service.teacherGone('teacher')
  w.tick(2 * HOUR)
  await w.service.sweep()
  assert.ok((await w.stores.classes.findOne({ _id: other.classId })).archivedAt, 'the list ended')
  await w.stores.users.insertOne(teacher)
  await w.service.sweep()
  assert.equal((await w.stores.classes.findOne({ _id: other.classId })).archivedAt, null, 'the class that ended with the list is open again')
  assert.ok((await w.stores.classes.findOne({ _id: made.classId })).archivedAt, 'the class they ended is not')
  assert.ok((await people(made)).every((one) => one.archivedAt))
  assert.equal((await othersIn(w, row.orgId)).length, 1)
})

test('30 days after a class ended its students\' accounts and the class go, whether or not its teacher\'s account went meanwhile', async () => {
  for (const goes of [false, true]) {
    const w = world()
    const { me, made, other, people } = await teacherWithTwo(w)
    const out = await people(made)
    await endNow(w, me, made.classId)
    w.tick(10 * DAY)
    if (goes) {
      await w.stores.users.deleteOne({ _id: 'teacher' })
      await w.service.teacherGone('teacher')
    }
    w.tick(19 * DAY)
    assert.equal((await w.service.sweep()).deletedAccounts, 0, 'not before the 30 days')
    w.tick(2 * DAY)
    const swept = await w.service.sweep()
    assert.deepEqual([swept.failed, swept.deletedAccounts], [0, 2])
    for (const one of out) assert.equal(await w.stores.users.findOne({ _id: one.userId }), null)
    assert.equal(await w.stores.classes.findOne({ _id: made.classId }), null)
    assert.ok(await w.stores.classes.findOne({ _id: other.classId }), 'the other class is still there')
  }
})

test('ending a class, stopped anywhere, is finished when it is asked again, or by the daily sweep', async () => {
  const start = async () => {
    const w = world()
    const all = await teacherWithTwo(w)
    const state = async () => {
      const row = await w.stores.classes.findOne({ _id: all.made.classId })
      const rows = await all.people(all.made)
      return { ended: Boolean(row.archivedAt), marks: ['ending', 'seating', 'removing'].filter((key) => key in row), out: rows.every((one) => one.archivedAt && !one.cardHash), team: await othersIn(w, row.orgId), places: await w.stores.projectAccess.countDocuments({ projectId: all.made.projectId, userId: { $in: rows.map((one) => one.userId) } }) }
    }
    return { w, state, end: () => endNow(w, all.me, all.made.classId) }
  }
  const whole = await start()
  const count = stopAt(whole.w, 0)
  await whole.end()
  const writes = count()
  const want = await whole.state()
  assert.deepEqual([want.ended, want.marks, want.out, want.team.length, want.places], [true, [], true, 1, 0])
  assert.ok(writes > 6)
  for (const [how, finish] of [['asked again', (one) => one.end()], ['the sweep', (one) => one.w.service.sweep()]]) {
    for (let nth = 1; nth <= writes; nth += 1) {
      const one = await start()
      const go = stopAt(one.w, nth)
      await assert.rejects(one.end(), /stopped/, `write ${nth}`)
      go()
      // the first write is the mark: before it nothing was begun
      if (nth === 1 && how === 'the sweep') continue
      await finish(one)
      assert.deepEqual({ ...(await one.state()), team: (await one.state()).team.length }, { ...want, team: want.team.length }, `${how}, write ${nth}`)
    }
  }
  // asked once more, nothing changes and nothing more is written in the log
  const lines = whole.w.audit.length
  await whole.end()
  assert.equal(whole.w.audit.length, lines)
})

test('someone in the class with an account of their own keeps it, and is out of the class', async () => {
  const w = world()
  const { me, made, row, people } = await teacherWithTwo(w)
  const [maya] = await people(made)
  await seedPerson(w, 'robin', { orgId: 'robins', isOrgOwner: true, teams: [{ orgId: 'robins', owner: true, via: 'create' }, { orgId: row.orgId, role: 'student', via: 'roster' }] })
  await w.stores.identities.updateOne({ _id: maya._id }, { $set: { userId: 'robin', createdByRoster: false, claimedAt: new Date(w.at()) } })
  await endNow(w, me, made.classId)
  assert.equal((await othersIn(w, row.orgId)).includes('robin'), false)
  w.tick(31 * DAY)
  assert.equal((await w.service.sweep()).failed, 0)
  const robin = await w.stores.users.findOne({ _id: 'robin' })
  assert.equal(robin.orgId, 'robins')
  assert.equal(robin.classroom, undefined)
})

test('only the class\'s own teacher ends it, and only a class they typed', async () => {
  const w = world()
  const { made, row } = await teacherWithTwo(w)
  await seedPerson(w, 'co')
  await w.stores.identities.insertOne({ _id: 'co-row', connectionId: row.connectionId, source: 'manual', districtId: 'manual:teacher', externalId: 'teacher:co', role: 'teacher', first: 'Bo', last: 'Lindqvist', userId: 'co', archivedAt: null })
  await w.stores.classes.updateOne({ _id: row._id }, { $set: { coTeacherIds: ['teacher:co'] } })
  await assert.rejects(w.service.endClass({ kind: 'person', userId: 'co' }, { classId: made.classId }), { status: 403 })
  await seedPerson(w, 'stranger')
  await assert.rejects(w.service.endClass({ kind: 'person', userId: 'stranger' }, { classId: made.classId }), { status: 404 })
  await w.stores.classes.updateOne({ _id: row._id }, { $set: { source: 'csv' } })
  await assert.rejects(w.service.endClass({ kind: 'person', userId: 'teacher' }, { classId: made.classId }), { status: 409, code: 'roster_managed' })
  assert.equal((await w.stores.classes.findOne({ _id: row._id })).archivedAt, null)
})

test('at the most classes a teacher may have, the refusal names what they can do', async () => {
  const w = world()
  const { me } = await teacherWithTwo(w)
  const { connectionId } = await w.stores.classes.findOne({ teacherUserId: 'teacher' })
  for (let n = 0; n < 200; n += 1) await w.stores.classes.insertOne({ _id: `more${n}`, connectionId, source: 'manual', externalId: `class:more${n}`, archivedAt: null, studentIds: [] })
  await assert.rejects(w.service.createClass(me, { name: 'One more', namesText: 'Sam Ortiz', ages: '13+' }), (error) => error.code === 'class_limit' && /End one first\.$/.test(error.message))
})

/** The same world with the slates' history, comments and shares, as the app hands them over. */
function withHistory(w) {
  const more = { slateEvents: memoryCollection(), comments: memoryCollection(), slateAccess: memoryCollection() }
  return { more, service: createRosterService({ stores: { collection: byName(), ...w.stores, ...more }, io: w.io }) }
}

test('the teacher\'s own slates: one a student wrote on is named and goes with the class; the others leave it and stay theirs', async () => {
  const w = world()
  const { me, made, row, people } = await teacherWithTwo(w)
  const { more, service } = withHistory(w)
  const [maya] = await people(made)
  const put = async (id, { by = ['teacher'], revision = by.length, ...extra } = {}) => {
    await w.stores.slates.insertOne({ _id: id, shareId: `s-${id}`, userId: 'teacher', orgId: row.orgId, projectId: made.projectId, revision, options: { name: `The ${id}` }, ...extra })
    for (const userId of by) await more.slateEvents.insertOne({ _id: `${id}-${by.indexOf(userId)}`, slateId: id, actor: { userId } })
  }
  await put('alone')
  await put('shared')
  await more.slateAccess.insertOne({ _id: 'a1', slateId: 'shared', userId: maya.userId })
  await put('written', { by: ['teacher', maya.userId] })
  await put('commented')
  await more.comments.insertOne({ _id: 'c1', slateId: 'commented', createdByUserId: maya.userId })
  await put('old', { by: ['teacher'], revision: 9 })
  await put('marked', { studentTouched: true })
  await put('late')
  await w.stores.slates.insertOne({ _id: 'hers', shareId: 's-hers', userId: maya.userId, orgId: row.orgId, projectId: made.projectId, revision: 1, options: { name: 'Maya\'s own' } })
  const said = await service.classEnding(me, made.classId)
  assert.deepEqual([said.students, said.ownAccounts, said.slates.count], [2, [], 4])
  assert.deepEqual([...said.slates.names].sort(), ['The commented', 'The marked', 'The old', 'The written'])
  assert.equal('ids' in said, false)
  await service.endClass(me, { classId: made.classId, name: said.name, key: said.key })
  const at = async () => Object.fromEntries((await w.stores.slates.find({}).toArray()).map((one) => [one._id, one.projectId]))
  const P = made.projectId
  const { hers, ...rest } = await at()
  assert.deepEqual(rest, { alone: null, shared: null, late: null, written: P, commented: P, old: P, marked: P })
  const aside = await w.stores.projects.findOne({ _id: hers })
  assert.deepEqual([aside.rootId, Boolean(aside.managedBy)], [P, true], 'the student\'s own waits in the class\'s hidden folder')
  // one put into the class's project after it ended was never named: it leaves before the project goes
  await w.stores.slates.updateOne({ _id: 'late' }, { $set: { projectId: P } })
  w.tick(31 * DAY)
  let there = null
  const real = w.io.deleteProject
  w.io.deleteProject = async (projectId) => { there = await at(); return real(projectId) }
  assert.equal((await service.sweep()).failed, 0)
  assert.equal(there.late, null)
  assert.equal(there.written, P)
})

test('more than five slates that go: the number, and every one of their names', async () => {
  const w = world()
  const { me, made, row } = await teacherWithTwo(w)
  const { service } = withHistory(w)
  for (let n = 1; n <= 7; n += 1) await w.stores.slates.insertOne({ _id: `t${n}`, shareId: `s${n}`, userId: 'teacher', orgId: row.orgId, projectId: made.projectId, studentTouched: true, options: { name: `Slate ${n}` } })
  const said = await service.classEnding(me, made.classId)
  assert.deepEqual([said.slates.count, said.slates.names.length], [7, 7])
})

test('nothing ends that was not read: a student added since, a slate written on since, or another name typed', async () => {
  const w = world()
  const { me, made, row } = await teacherWithTwo(w)
  const { more, service } = withHistory(w)
  await w.stores.slates.insertOne({ _id: 'plan', shareId: 's-plan', userId: 'teacher', orgId: row.orgId, projectId: made.projectId, revision: 1, options: { name: 'Plan' } })
  await more.slateEvents.insertOne({ _id: 'e1', slateId: 'plan', actor: { userId: 'teacher' } })
  const untouched = async () => { const now = await w.stores.classes.findOne({ _id: made.classId }); return !now.archivedAt && !('ending' in now) }
  let said = await service.classEnding(me, made.classId)
  for (const name of ['', 'Room', undefined]) await assert.rejects(service.endClass(me, { classId: made.classId, name, key: said.key }), { status: 400, code: 'name_needed' })
  await service.addStudents(me, made.classId, { namesText: 'Sam Ortiz' })
  await assert.rejects(service.endClass(me, { classId: made.classId, name: said.name, key: said.key }), { status: 409, code: 'class_changed' })
  assert.ok(await untouched())
  said = await service.classEnding(me, made.classId)
  assert.equal(said.students, 3)
  await more.comments.insertOne({ _id: 'c1', slateId: 'plan', createdByUserId: null })
  await assert.rejects(service.endClass(me, { classId: made.classId, name: said.name, key: said.key }), { status: 409, code: 'class_changed' })
  assert.ok(await untouched())
  said = await service.classEnding(me, made.classId)
  assert.deepEqual(said.slates, { count: 1, names: ['Plan'] })
  assert.equal((await service.endClass(me, { classId: made.classId, name: said.name, key: said.key })).archived, true)
})

test('a slate a student begins to write on between the window and the press: the window comes back with it named', async () => {
  const w = world()
  const { me, made, row, people } = await teacherWithTwo(w)
  const { more, service } = withHistory(w)
  const [maya] = await people(made)
  for (const id of ['plan', 'notes']) {
    await w.stores.slates.insertOne({ _id: id, shareId: `s-${id}`, userId: 'teacher', orgId: row.orgId, projectId: made.projectId, revision: 1, options: { name: id } })
    await more.slateEvents.insertOne({ _id: `${id}-1`, slateId: id, actor: { userId: 'teacher' } })
  }
  const said = await service.classEnding(me, made.classId)
  assert.deepEqual(said.slates, { count: 0, names: [] })
  // her first change lands before the press
  await more.slateEvents.insertOne({ _id: 'plan-2', slateId: 'plan', actor: { userId: maya.userId } })
  await w.stores.slates.updateOne({ _id: 'plan' }, { $set: { revision: 2 } })
  await assert.rejects(service.endClass(me, { classId: made.classId, name: said.name, key: said.key }), { status: 409, code: 'class_changed' })
  assert.equal((await w.stores.classes.findOne({ _id: made.classId })).archivedAt, null)
  const again = await service.classEnding(me, made.classId)
  assert.deepEqual(again.slates, { count: 1, names: ['plan'] })
  await service.endClass(me, { classId: made.classId, name: again.name, key: again.key })
  const where = async (id) => (await w.stores.slates.findOne({ _id: id })).projectId
  assert.deepEqual([await where('plan'), await where('notes')], [made.projectId, null])
})

test('two presses at the same moment end a class once', async () => {
  const w = world()
  const { me, made } = await teacherWithTwo(w)
  const { name, key } = await w.service.classEnding(me, made.classId)
  const press = () => w.service.endClass(me, { classId: made.classId, name, key })
  const both = await Promise.all([press(), press()])
  assert.ok(both.every((one) => one.archived))
  const row = await w.stores.classes.findOne({ _id: made.classId })
  assert.equal('ending' in row, false)
  assert.equal(w.audit.filter((one) => one.action === 'class.ended').length, 1)
})

test('a card of a class that ended answers as any wrong card does', async () => {
  const w = world()
  const { me, made } = await teacherWithTwo(w)
  const [card] = (await w.service.cards(me, made.classId)).cards
  const [cardId, secret] = [card.link.split('/c/card/')[1].split('#')[0], card.link.split('#s=')[1]]
  const words = (ask) => w.service.signInWithCard(ask).then(() => 'signed in', (error) => `${error.status} ${error.code} ${error.message}`)
  const wrong = await words({ cardId, secret: 'x'.repeat(secret.length) })
  assert.equal(await words({ cardId, secret }), 'signed in')
  await endNow(w, me, made.classId)
  assert.equal(await words({ cardId, secret }), wrong)
})

// A student's page saves while their class ends. The save is the app's own (methods/native-slate-save.mjs, slate-save-core.mjs):
// it changes two notes and adds a third. It starts as the ending begins, waits before its `pause`th read or write (0: it starts
// only then), and goes on just before the ending's `at`th write, or after its last.
const STORES = ['users', 'projects', 'projectAccess', 'identities', 'connections', 'classes', 'slates']
const textNote = (id, text) => ({ options: { id, text } })
const [WERE, WROTE] = [{ n1: 'one', n2: 'two' }, { n1: 'first words', n2: 'second words', n3: 'a new note' }]
async function saveWhileEnding({ own, pause, at }) {
  const w = world()
  const { me, made, row, people } = await teacherWithTwo(w)
  const { more, service } = withHistory(w)
  const { userId } = (await people(made))[0]
  await w.stores.projectAccess.updateOne({ projectId: made.projectId, userId }, { $set: { role: 'editor' } })
  await w.stores.slates.insertOne({ _id: 'board', shareId: 's-board', userId: own ? userId : 'teacher', orgId: row.orgId, projectId: made.projectId, revision: 1,
    nodes: [textNote('n1', 'one'), textNote('n2', 'two')], options: { id: 'board', name: 'Board', isPrivate: true, isUnlisted: false, isPublic: false } })
  await more.slateEvents.insertOne({ _id: 'first', slateId: 'board', actor: { userId: own ? userId : 'teacher' } })
  const { name, key } = await service.classEnding(me, made.classId)

  let steps = 0
  let goOn
  let reached
  const resumed = new Promise((resolve) => { goOn = resolve })
  const waits = new Promise((resolve) => { reached = resolve })
  const step = async () => { steps += 1; if (steps === pause) { reached(); await resumed } }
  // the save's own way to the stores, taken before the ending's writes are watched
  const taken = (store) => {
    const real = { ...store }
    return { ...Object.fromEntries(['findOne', ...WRITES].map((call) => [call, async (...args) => { await step(); return real[call](...args) }])),
      find: (...args) => ({ toArray: async () => { await step(); return real.find(...args).toArray() } }) }
  }
  const [slates, events, access, users] = [taken(w.stores.slates), taken(more.slateEvents), taken(more.slateAccess), { ...w.stores.users }]
  const save = async () => saveNativeSlate({ slates, saveCore: createSlateSaveCore({ slates, events, now: w.at }), access, guestViews: memoryCollection(),
    projectRoleOf: async (board, user, options) => { await step(); return w.access.roleFor(user, board.projectId, options) },
    rememberInvitedEdit: async () => {}, denied: () => new Error('save-denied'), now: w.at() },
  // whoever's sessions ended is nobody to the server
  w.ended.includes(userId) ? null : await users.findOne({ _id: userId }),
  { slate: { shareId: 's-board', options: { id: 'board' }, nodes: [] }, routeKey: 's-board', patch: { v: PATCH_VERSION, removed: [], order: null, options: {}, added: [textNote('n3', WROTE.n3)],
    changed: ['n1', 'n2'].map((id) => ({ id, paths: ['options.text'], note: textNote(id, WROTE[id]) })) } })
  let saving = null
  const start = () => { saving ||= save().then(() => 'stored', (error) => (error.message === 'save-denied' ? 'refused' : `failed: ${error.stack}`)); return saving }

  let writes = 0
  const before = async (nth) => {
    if (nth === 1 && pause) await Promise.race([start(), waits])
    if (nth === at) { goOn(); await start() }
  }
  for (const store of STORES.map((one) => w.stores[one])) {
    for (const write of WRITES) {
      const real = store[write]
      store[write] = async (...args) => { writes += 1; await before(writes); return real(...args) }
    }
  }
  const ended = await service.endClass(me, { classId: made.classId, name, key })
  const during = writes
  goOn()
  const said = await start()
  const board = await w.stores.slates.findOne({ _id: 'board' })
  return { said, during, steps, archived: ended.archived, revision: board.revision, saves: (await more.slateEvents.find({ slateId: 'board', source: 'autosave' }).toArray()).length,
    words: Object.fromEntries(board.nodes.map((note) => [note.options.id, note.options.text])) }
}

for (const own of [false, true]) {
  test(`a student saves while their class ends, on ${own ? 'a slate of their own' : 'their teacher\'s slate'}: their words are stored whole, or the save is refused and says so`, async () => {
    const { during, steps } = await saveWhileEnding({ own, pause: 0, at: 1 })
    const said = { stored: 0, refused: 0 }
    for (let pause = 0; pause <= steps; pause += 1) {
      for (let at = 1; at <= during + 1; at += 1) {
        const play = await saveWhileEnding({ own, pause, at })
        const which = `paused at ${pause}, on at write ${at}`
        assert.ok(play.said in said, `${which}: ${play.said}`)
        said[play.said] += 1
        assert.deepEqual([play.words, play.revision, play.saves, play.archived], play.said === 'stored' ? [WROTE, 2, 1, true] : [WERE, 1, 0, true], which)
        if (!pause && at > during) assert.equal(play.said, 'refused', 'nothing is stored once the class has ended')
      }
    }
    assert.ok(said.stored + said.refused >= 50 && said.stored && said.refused, JSON.stringify(said))
    console.log(`# ${own ? 'own' : 'teacher'}: ${JSON.stringify(said)}, ${steps} steps of the save, ${during} writes of the ending`)
  })
}

test('one staff address no account can have ("jlee@mvsd") stops no class: that person comes in without it, the next import too', async () => {
  for (const [from, to] of [['jlee@mvsd.example', 'jlee@mvsd'], ['mchen@mvsd.example', 'mchen@mvsd']]) {
    const w = world(), users = USERS_11.replaceAll(from, to), plain = w.io.createAccount
    assert.notEqual(users, USERS_11)
    // the app's own maker over accounts that refuse such an address, as common/accounts.js does
    w.io.createAccount = async (one) => {
      let id
      await createAccountMaker({
        create: async ({ profile, email }) => { if (email && !isAddress(email)) throw new Error('Enter a valid email address.'); id = await plain({ ...one, first: profile.firstName, last: profile.lastName, email }) },
        users: { updateOne: async () => {}, findOne: async () => null }, username: () => 'class-x',
      })({ id: 'held', ...one })
      return id
    }
    const service = createRosterService({ stores: { collection: byName(), ...w.stores }, io: w.io })
    await seedSchoolAdmin(w)
    const bytes = () => sampleZip({ version: '1.1', overrides: { 'users.csv': users } })
    const first = await service.importCsv(admin, { bytes: bytes(), scope: 'district', name: 'Maple Valley' })
    assert.equal(first.ok, true)
    const open = async () => (await w.stores.classes.find({}).toArray()).filter((row) => row.projectId && !row.seating).length
    assert.equal(await open(), 2)
    assert.equal((await service.importCsv(admin, { bytes: bytes(), connectionId: first.connectionId })).ok, true)
    assert.equal(await open(), 2)
  }
})

test('the first team a teacher\'s own class makes is told once; a school\'s classes, and a teacher in a team, tell none', async () => {
  const told = (w) => { const list = []; w.io.madeFirstTeam = async (userId, orgId) => { list.push([userId, orgId]) }; return list }
  const w = world()
  const list = told(w)
  await seedSchoolAdmin(w)
  await w.service.importCsv(admin, { bytes: sampleZip({ version: '1.2' }), scope: 'district', name: 'Maple Valley' })
  assert.ok((await identity(w, 't1')).userId)
  assert.deepEqual(list, [], 'a school\'s')
  await seedPerson(w, 'busy', { orgId: 'T', teams: [{ orgId: 'T', via: 'invite' }] })
  await w.service.createClass({ kind: 'person', userId: 'busy' }, { name: 'Art', ages: '13+' })
  assert.deepEqual(list, [], 'in a team already')
  await seedPerson(w, 'own')
  await w.service.createClass({ kind: 'person', userId: 'own' }, { name: 'Art', ages: '13+' })
  const { _id: orgId } = await w.stores.organizations.findOne({ 'classroom.teacherId': 'own' })
  assert.deepEqual(list, [['own', orgId]])
  // one that took nobody in, and one whose teacher joined another team while it was made
  await seedPerson(w, 'out'); await seedPerson(w, 'late')
  const { intoTeam } = w.io
  w.io.intoTeam = async () => false
  await w.service.createClass({ kind: 'person', userId: 'out' }, { name: 'Art', ages: '13+' }).catch(() => {})
  assert.ok(await w.stores.organizations.findOne({ 'classroom.teacherId': 'out' }))
  w.io.intoTeam = intoTeam
  w.io.membershipTurnedOn = (userId) => w.stores.users.updateOne({ _id: userId }, { $push: { teams: { orgId: 'T', via: 'invite' } } })
  await w.service.createClass({ kind: 'person', userId: 'late' }, { name: 'Art', ages: '13+' })
  assert.equal((await w.stores.users.findOne({ _id: 'late' })).teams.length, 2)
  assert.deepEqual(list, [['own', orgId]])
})
