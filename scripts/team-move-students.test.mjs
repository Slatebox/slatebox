// A team with student accounts is neither exported nor imported (web/app/server/team-export): this format
// doesn't support them yet. The school here is made by the real roster service.
import test from 'node:test'
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { feedWorld } from './fixtures/roster/school.mjs'
import { memoryDb } from './team-export-store.mjs'
import { readArchive, writeArchive } from '../web/app/server/team-export/archive.mjs'
import { MAY_HOLD_STUDENTS, ROSTER_STAYS, STUDENTS_STAY } from '../web/app/server/team-export/format.mjs'
import { createTeamExporter } from '../web/app/server/team-export/export-core.mjs'
import { createTeamImporter } from '../web/app/server/team-export/import-core.mjs'
import { createTeamTransfer, createTicketStore } from '../web/app/server/team-export/transfer.mjs'
import { createUpgradeService } from '../web/app/server/selfhost-options/upgrade.mjs'

const STUDENTS = { status: 409, code: 'student_accounts', message: STUDENTS_STAY }
const ROSTER = { status: 409, code: 'student_accounts', message: ROSTER_STAYS }
const OLDER = { status: 409, code: 'student_accounts', message: MAY_HOLD_STUDENTS }
let n = 0
const id = (letter) => letter + String(++n).padStart(16, '0')

/** Jordan Lee's classes, as the roster made them: { db, team, teacher, kid, coteacher }, the teacher its admin. */
async function classes() {
  const w = await feedWorld()
  const cls = await w.stores.classes.findOne({ externalId: 'k-bio-3' })
  const db = memoryDb()
  for (const name of ['users', 'organizations', 'permissions']) for (const row of await w.stores[name].find({}).toArray()) db[name].rows.set(row._id, structuredClone(row))
  const team = cls.orgId
  db.permissions.rows.clear()
  db.permissions.rows.set('adm', { _id: 'adm', userId: cls.teacherUserId, orgId: team, claimId: 'admin' })
  await db.users.updateOne({ _id: cls.teacherUserId }, { $set: { orgId: team } })
  const of = async (externalId) => (await w.stores.identities.findOne({ externalId })).userId
  return { db, team, teacher: cls.teacherUserId, kid: await of(cls.studentIds[0]), coteacher: await of(cls.coTeacherIds[0]) }
}
/** The same team with only its teacher in it, on an account of their own. */
async function emptyClasses() {
  const w = await classes()
  for (const user of [...w.db.users.rows.values()]) if (user._id !== w.teacher) w.db.users.rows.delete(user._id)
  await w.db.users.updateOne({ _id: w.teacher }, { $unset: { createdByRoster: '' } })
  slate(w, w.teacher)
  return w
}
const slate = ({ db, team }, userId) => db.slates.rows.set('s1', { _id: 's1', shareId: 'share00001', userId, orgId: team, options: { id: 's1', name: 'Mine', isPrivate: true }, nodes: [] })
const exporterOf = ({ db }) => createTeamExporter({ db, cloudUrl: 'https://files.example.test', readFile: async () => null })
/** An importer on a server of its own, and every write it makes besides its own import record. */
function receiver() {
  const db = memoryDb()
  const writes = []
  for (const [name, collection] of Object.entries(db)) {
    if (name === 'imports' || typeof collection?.insertOne !== 'function') continue
    const insert = collection.insertOne.bind(collection)
    collection.insertOne = (row) => { writes.push(name); return insert(row) }
  }
  const importer = createTeamImporter({
    db, home: () => 'https://boards.test', newId: () => id('N'), newShareId: async () => id('f'), newAccessKey: async () => id('k'), createSlate: (row) => db.slates.insertOne({ ...row, revision: 1 }),
    classifyFile: () => null, storeFile: async () => null, teamClaims: ['admin'], aiProviders: [],
  })
  return { db, writes, importer }
}
const bytesOf = async (stream) => { const parts = []; for await (const part of stream) parts.push(part); return Buffer.concat(parts) }
const linesOf = async (records) => { const out = []; for await (const line of records) out.push(line); return out }
/** The file an older server wrote: the same lines, with nothing in them about students. */
const olderFile = (records) => bytesOf(writeArchive(records.map((line) => {
  if (line.s !== 'team') return line
  const { students: _none, ...d } = line.d
  return { ...line, d }
}), { head: { source: {} } }))
const send = (to, bytes, options = { actorUserId: 'root' }) => to.importer.importArchive(readArchive(Readable.from([bytes])), options)
const person = (d) => ({ t: 'doc', s: 'members', d: { _id: id('u'), email: null, emailVerified: false, firstName: 'Maya', lastName: 'R', owner: false, roles: [], createdAt: null, ...d } })
const teamLine = (d) => ({ t: 'doc', s: 'team', d: { _id: 'org1', name: 'Room 4', createdOn: 1, ...d } })
const owner = person({ email: 'jordan@school.test', firstName: 'Jordan', owner: true, roles: ['admin'] })

test('a team the roster put students in gives no file, however it is asked for', async () => {
  const w = await classes()
  const tickets = memoryDb().slates
  const transfer = createTeamTransfer({
    exporter: exporterOf(w), importer: receiver().importer, tickets: createTicketStore({ collection: tickets }), loadUser: (userId) => w.db.users.findOne({ _id: userId }),
    isTeamAdmin: async () => true, isServerAdmin: async () => true, instance: { origin: 'https://app.example.test', name: 'Old' }, log: () => {}, audit: () => {},
  })
  await assert.rejects(transfer.preflight(w.teacher), STUDENTS)
  await assert.rejects(transfer.startExport(w.teacher), STUDENTS)
  assert.equal(tickets.rows.size, 0)
  await assert.rejects(linesOf(exporterOf(w).records(w.team)), STUDENTS)
  // a student who joins between asking and downloading
  const kid = w.db.users.rows.get(w.kid)
  const others = [...w.db.users.rows.values()].filter((user) => user._id !== w.teacher)
  for (const user of others) w.db.users.rows.delete(user._id)
  await w.db.users.updateOne({ _id: w.teacher }, { $unset: { createdByRoster: '' } })
  const { downloadUrl } = await transfer.startExport(w.teacher)
  w.db.users.rows.set(kid._id, kid)
  await assert.rejects(transfer.openExport(downloadUrl.split('/').pop(), null), STUDENTS)
  // the words the team's admin reads
  assert.match(STUDENTS_STAY, /^This team has student accounts, which can't be moved yet\. Your slates stay where they are\. .*Classes.*Export everything/)
})

test('who else keeps a team where it is: a student who left, one whose membership is off, one on their own account, a co-teacher, roster-made staff', async () => {
  const only = async (change) => { const w = await emptyClasses(); await change(w); return exporterOf(w).preflight(w.team) }
  const add = (w, user) => w.db.users.rows.set('p1', { _id: 'p1', profile: { firstName: 'P' }, emails: [], ...user })
  const student = { classroom: { student: true, ageBand: '13-17' } }
  assert.equal((await only(() => {})).members, 1)
  await assert.rejects(only((w) => { add(w, student); slate(w, 'p1') }), STUDENTS)
  await assert.rejects(only((w) => add(w, { ...student, teams: [{ orgId: w.team, role: 'student', disabled: true }] })), STUDENTS)
  await assert.rejects(only((w) => add(w, { teams: [{ orgId: 'other' }, { orgId: w.team, role: 'student' }], orgId: 'other' })), STUDENTS)
  await assert.rejects(only((w) => add(w, { teams: [{ orgId: w.team, role: 'coteacher' }] })), ROSTER)
  await assert.rejects(only((w) => add(w, { orgId: w.team, createdByRoster: true })), ROSTER)
  // a student of another team is none of this team's business
  assert.equal((await only((w) => add(w, { ...student, orgId: 'other', teams: [{ orgId: 'other', role: 'student' }] }))).members, 1)
})

test('a class team without student accounts moves as before, and stays a class team', async () => {
  const w = await emptyClasses()
  const records = await linesOf(exporterOf(w).records(w.team))
  assert.deepEqual([records[0].d.classes, records[0].d.students], [true, false])
  const to = receiver()
  const { importId, report } = await send(to, await bytesOf(writeArchive(records, { head: { source: {} } })))
  assert.deepEqual([report.skipped, report.people.length, report.sections.slates.created], [[], 1, 1])
  const { teamId } = await to.importer.confirm(importId, {})
  assert.deepEqual(to.db.organizations.rows.get(teamId).classroom, { classes: true })
})

test('an older server\'s file that may hold students is refused with nothing written, by an import and by a move', async () => {
  const files = {
    'a class team': [teamLine({ classes: true }), owner, person()],
    'a class team, whoever is in it': [teamLine({ classes: true }), owner],
    'from before class teams were marked': [teamLine(), owner, person()],
    'the student first': [teamLine(), person(), owner],
    'an address that is only spaces': [teamLine(), owner, person({ email: ' ' })],
  }
  for (const [what, records] of Object.entries(files)) for (const options of [{ actorUserId: 'root' }, { actorUserId: 'jordan', move: { intoOrgId: null } }]) {
    const to = receiver()
    await assert.rejects(send(to, await olderFile([...records, { t: 'doc', s: 'index', d: { slates: [] } }]), options), OLDER, what)
    await assert.rejects(send(to, await olderFile(records), options), OLDER, what)
    assert.deepEqual(to.writes, [], what)
    assert.deepEqual([...to.db.imports.rows.values()].map((row) => [row.state, row.failure.code]), [['failed', 'student_accounts'], ['failed', 'student_accounts']])
  }
  // a file that says it has students, or says something else
  for (const students of [true, null, 'no']) {
    const to = receiver()
    await assert.rejects(send(to, await bytesOf(writeArchive([teamLine({ students }), owner], { head: { source: {} } }))), OLDER)
    assert.deepEqual(to.writes, [])
  }
})

test('an older server\'s file of an ordinary team is still taken, people without an address too', async () => {
  const to = receiver()
  const { report } = await send(to, await olderFile([teamLine(), owner, person({ email: 'bob@acme.test' }), person({ roles: ['admin'] })]))
  assert.deepEqual([report.skipped, report.people.length], [[], 3])
  // from a server that checked, one with neither is taken too
  assert.equal((await send(receiver(), await bytesOf(writeArchive([teamLine({ students: false }), owner, person()], { head: { source: {} } })))).report.people.length, 2)
})

test('an import that was already waiting is asked when it is confirmed, and can be discarded', async () => {
  for (const [what, change] of [['a class team', async (to, team) => to.db.organizations.updateOne({ _id: team }, { $set: { classroom: { classes: true } } })], ['a person like a student', null]]) for (const move of [null, { intoOrgId: null }]) {
    const to = receiver()
    const { importId } = await send(to, await olderFile([teamLine(), owner, person({ email: 'bob@acme.test' })]), { actorUserId: 'jordan', move })
    const row = to.db.imports.rows.get(importId)
    delete row.students // as the server before this one kept it
    if (change) await change(to, row.orgId)
    else row.report.people[1].email = null
    await assert.rejects(move ? to.importer.confirmMove(importId, { actor: { userId: 'jordan', email: null } }) : to.importer.confirm(importId, {}), OLDER, what)
    assert.equal(to.db.imports.rows.get(importId).state, 'pending')
    assert.equal(to.db.organizations.rows.get(row.orgId).hidden, true)
    await to.importer.discard(importId)
    assert.equal(to.db.organizations.rows.size, 0)
  }
})

test('nobody pays for a move that can\'t happen', async () => {
  const w = await classes()
  const calls = []
  const upgrade = createUpgradeService({
    connection: async () => ({ paired: true, client: { post: async (path) => { calls.push(path); return {} }, get: async () => ({}) } }), isServerAdmin: async () => true, countSeats: async () => 1,
    moveSeats: async () => (await exporterOf(w).preflight(w.team)).members, store: { get: async () => null, set: async () => {} }, host: 'test',
  })
  await assert.rejects(upgrade.checkout('root', { kind: 'move', interval: 'month', attemptId: '3f2b1c9e-8d4a-4c1b-9a2e-5b6c7d8e9f01' }), STUDENTS)
  assert.deepEqual(calls, [])
})
