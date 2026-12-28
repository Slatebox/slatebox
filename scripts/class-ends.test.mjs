// Ending a class (service.mjs endClass, kept-course.mjs), read by a second pair of eyes: whoever is on their way in or
// writing while it ends, an end that stops anywhere, and a course the teacher made in the class's own project.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildEntry } from '../web/app/server/audit/events.mjs'
import { createRosterService, ATTESTATION_TEXT, PAST_TERM_REFUSAL, PAST_TERM_JOIN_REFUSAL, SCHOOL_ADMIN_REFUSAL } from '../web/app/server/roster/service.mjs'
import { hashOf } from '../web/app/server/roster/class-codes.mjs'
import { billableMembers } from '../web/app/server/business-billing.mjs'
import { saveNativeSlate } from '../web/app/server/methods/native-slate-save.mjs'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import { PATCH_VERSION } from '../web/app/imports/api/common/slate-save-patch.mjs'
import { classesAddStudents, rostersConnectOneRoster, rostersImportCsv } from '../web/app/server/actions/rosters.mjs'
import { readOneRosterZip } from '../web/app/server/roster/oneroster-csv.mjs'
import { NEVER_STORED, RosterError } from '../web/app/server/roster/model.mjs'
import { createProjectAccess } from '../web/app/server/projects/project-access.mjs'
import { createStaffReach } from '../web/app/server/roster/staff-reach.mjs'
import { ARCHIVE_SHARING } from '../web/app/server/sharing/sharing-refusal.mjs'
import { mongoUnavailable } from './rooms-mongo.mjs'
import { makeLinksWorld, makeSlate, person } from './shared-links-world.mjs'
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

import { createProjectsCore } from '../web/app/server/projects/core.mjs'
const WR = ['updateOne', 'updateMany', 'insertOne', 'deleteOne', 'deleteMany']
const NAMES = ['users', 'projects', 'projectAccess', 'identities', 'connections', 'classes', 'slates']
const me = { kind: 'person', userId: 'teacher' }
async function setup(names = 'Maya Rivera\nNoah Khan') {
  const w = world()
  await seedPerson(w, 'teacher')
  const more = { slateEvents: memoryCollection(), comments: memoryCollection(), slateAccess: memoryCollection() }
  w.more = more
  w.svc = createRosterService({ stores: { collection: byName(), ...w.stores, ...more }, io: w.io })
  w.made = await w.svc.createClass(me, { name: 'Room 4', namesText: names, ages: '13+' })
  return w
}
const say = async (w) => w.svc.classEnding(me, w.made.classId)
const end = async (w, s) => { const { name, key } = s || await say(w); return w.svc.endClass(me, { classId: w.made.classId, name, key }) }
// runs `other` while `main` runs: other starts at main's write `start`, and is held before its own write `hold` until main is done
async function late(w, other, hold) {
  let mine = 0
  let release
  const gate = new Promise((r) => { release = r })
  const wrap = (store) => ({ ...store, ...Object.fromEntries(WR.map((k) => [k, async (...a) => { mine += 1; if (mine === hold) { reached(); await gate } return store[k](...a) }])) })
  let reached
  const at = new Promise((r) => { reached = r })
  const real = Object.fromEntries(NAMES.map((n) => [n, { ...w.stores[n] }]))
  const svc2 = createRosterService({ stores: { collection: byName(), ...Object.fromEntries(NAMES.map((n) => [n, wrap(real[n])])), runs: w.stores.runs, organizations: w.stores.organizations, permissions: w.stores.permissions, ...w.more }, io: w.io })
  const p = other(svc2).then((v) => ({ ok: v }), (e) => ({ refused: `${e.status} ${e.code} ${e.message}`, e }))
  const first = await Promise.race([at.then(() => 'held'), p.then(() => 'done')])
  return { first, release, p, writes: () => mine }
}

test('T1 a student added while the class ends: in it (and out, then deleted), or refused; never left inside', async () => {
  const rows = []
  for (let hold = 1; hold < 14; hold += 1) {
    const w = await setup()
    const s = await say(w)
    const add = await late(w, (svc) => svc.addStudents(me, w.made.classId, { namesText: 'Sam Ortiz' }), hold)
    if (add.first === 'done') break
    const ended = await end(w, s).then(() => 'ended', (e) => `${e.status} ${e.code}`)
    add.release()
    const out = await add.p
    const look = async () => {
      const sam = (await w.stores.identities.find({ first: 'Sam' }).toArray())[0]
      const user = sam?.userId && await w.stores.users.findOne({ _id: sam.userId })
      return { row: Boolean(sam), out: Boolean(sam?.archivedAt), account: Boolean(user), accountOut: Boolean(user?.classroom?.archivedAt), inTeam: Boolean(user?.teams?.some((t) => !t.disabled)), place: sam?.userId ? await w.stores.projectAccess.countDocuments({ userId: sam.userId, projectId: w.made.projectId }) : 0 }
    }
    const at0 = await look()
    w.tick(DAY); await w.svc.sweep(); const at1 = await look()
    w.tick(31 * DAY); await w.svc.sweep(); w.tick(40 * DAY); await w.svc.sweep(); const at72 = await look()
    rows.push({ hold, ended, add: out.refused || 'added', at0, at1, at72 })
  }
  const bad = rows.filter((r) => r.ended === 'ended' && r.at72.row)
  assert.deepEqual(bad.map((r) => r.hold), [], 'a student stays for good in a class that was deleted')
})

test('T1b teacher adds after a stop half way (mark on, not archived)', async () => {
  const w = await setup()
  const s = await say(w)
  const real = w.stores.projectAccess.deleteOne
  w.stores.projectAccess.deleteOne = async () => { throw new Error('stopped') }
  await assert.rejects(end(w, s), /stopped/)
  w.stores.projectAccess.deleteOne = real
  const out = await w.svc.addStudents(me, w.made.classId, { namesText: 'Sam Ortiz' }).then(() => 'added', (e) => `${e.status} ${e.code}`)
  const list = (await w.svc.listClasses(me)).classes?.map((c) => ({ archived: c.archived, ended: c.ended, students: c.studentCount }))
  await w.svc.sweep()
  const sam = (await w.stores.identities.find({ first: 'Sam' }).toArray())[0]
})

for (const which of ['claimSeat', 'signInWithCard']) test(`T2 ${which} on its way while the class ends: no way in stays`, async () => {
  const rows = []
  for (let hold = 1; hold < 14; hold += 1) {
    const w = await setup()
    let ask
    let sid = (await w.stores.classes.findOne({ _id: w.made.classId })).studentIds[0]
    if (which === 'claimSeat') ask = (svc) => svc.claimSeat({ code: w.made.code, studentId: sid })
    else {
      const { cards } = await w.svc.cards(me, w.made.classId)
      const link = cards[0].link
      const cardId = link.split('/c/card/')[1].split('#')[0]
      sid = (await w.stores.identities.findOne({ _id: cardId })).externalId
      ask = (svc) => svc.signInWithCard({ cardId, secret: link.split('#s=')[1] })
    }
    const go = await late(w, ask, hold)
    if (go.first === 'done') break
    const ended = await end(w).then(() => 'ended', (e) => `${e.status} ${e.code}`)
    go.release()
    const out = await go.p
    const look = async () => {
      const row = await w.stores.identities.findOne({ externalId: sid })
      const user = row?.userId && await w.stores.users.findOne({ _id: row.userId })
      return { canSignIn: Boolean(user && !user.classroom?.archivedAt), inTeam: Boolean(user?.teams?.some((t) => !t.disabled)), place: row?.userId ? await w.stores.projectAccess.countDocuments({ userId: row.userId, projectId: w.made.projectId }) : 0, account: Boolean(user) }
    }
    const at0 = await look(); w.tick(DAY); await w.svc.sweep(); const at1 = await look(); w.tick(31 * DAY); await w.svc.sweep(); const at32 = await look()
    rows.push({ hold, ended, out: out.refused || 'signed in', at0, at1, at32 })
  }
  assert.deepEqual(rows.filter((r) => r.out === 'signed in' && r.at0.canSignIn).map((r) => r.hold), [], 'signed in to a class that ended')
  assert.deepEqual(rows.filter((r) => r.at32.account).map((r) => r.hold), [])
})

test('T5 the ended class: what its buttons and tools still do', async () => {
  const w = await setup()
  await w.svc.cards(me, w.made.classId)
  await end(w)
  const before = JSON.stringify([w.stores.identities.all(), w.stores.projectAccess.all(), w.stores.users.all()])
  const sid = (await w.stores.classes.findOne({ _id: w.made.classId })).studentIds[0]
  const tries = { cards: () => w.svc.cards(me, w.made.classId), rotate: () => w.svc.rotateCode(me, w.made.classId), group: () => w.svc.setGroupWork(me, w.made.classId, true), add: () => w.svc.addStudents(me, w.made.classId, { namesText: 'X Y' }), remove: () => w.svc.removeStudent(me, w.made.classId, sid), again: () => w.svc.endClass(me, { classId: w.made.classId }), read: () => say(w) }
  for (const [k, fn] of Object.entries(tries)) {
    const r = await fn().then((v) => `ok ${JSON.stringify(v).slice(0, 170)}`, (e) => `${e.status} ${e.code}`)
    const now = JSON.stringify([w.stores.identities.all(), w.stores.projectAccess.all(), w.stores.users.all()])
  }
  const code = (await w.svc.rotateCode(me, w.made.classId).catch(() => ({}))).code
  if (code) await assert.rejects(w.svc.lookupCode(code))
  assert.equal(w.stores.users.all().filter((u) => u.classroom?.student && !u.classroom.archivedAt).length, 0)
})

// the class's project deleted by the app's own code (projects/core.mjs), not a stand-in
function realProjects(w) {
  const trashed = []
  const gone = []
  const core = createProjectsCore({ stores: { ...w.stores, slateTrash: null }, access: w.access, newId: w.io.newId, generateKey: () => 'k', now: () => new Date(w.at()), deleteOwnedSlate: async (s) => { trashed.push(s._id); await w.stores.slates.deleteOne({ _id: s._id }) }, hooks: { deleted: [(id) => gone.push(id)], accessLost: [], holds: [] }, audit: { record: async () => {} } })
  w.io.deleteProject = async (id) => { await core.removeClassDrive(id) }
  return { core, trashed, gone }
}
test('T3 whose slates go with the class: only what the window named, and the students\'', async () => {
  const w = await setup()
  const { trashed } = realProjects(w)
  const row = await w.stores.classes.findOne({ _id: w.made.classId })
  await seedPerson(w, 'colleague', { orgId: row.orgId, teams: [{ orgId: row.orgId, via: 'invite' }] })
  await seedPerson(w, 'robin')
  await w.stores.identities.updateOne({ externalId: row.studentIds[0] }, { $set: { userId: 'robin', createdByRoster: false } })
  await w.stores.projects.insertOne({ _id: 'folder', ownerId: 'teacher', orgId: row.orgId, rootId: row.projectId, parentId: row.projectId, depth: 1, name: 'Unit 1' })
  const put = (id, userId, projectId = row.projectId, x = {}) => w.stores.slates.insertOne({ _id: id, shareId: `s-${id}`, userId, orgId: row.orgId, projectId, revision: 1, options: { name: id }, ...x })
  await put('colleagues', 'colleague', 'folder'); await put('robins', 'robin', 'folder', { studentTouched: true }); await put('touched', 'teacher', 'folder', { studentTouched: true }); await put('mine', 'teacher', 'folder')
  await w.more.slateEvents.insertOne({ _id: 'e', slateId: 'mine', actor: { userId: 'teacher' } })
  const s = await say(w)
  await end(w, s)
  // hers again, put into the class's folder after it ended
  await put('after', 'teacher', 'folder', { studentTouched: true })
  w.tick(31 * DAY)
  await w.svc.sweep()
  const left = Object.fromEntries(w.stores.slates.all().map((x) => [x._id, x.projectId]))
  assert.deepEqual(trashed, ['touched'])
  assert.deepEqual(left, { colleagues: null, robins: null, mine: null, after: null })
})

test('T4 a course the teacher made in the class\'s project: the window names it, or it stays hers', async () => {
  const w = await setup()
  const { core, gone } = realProjects(w)
  const row = await w.stores.classes.findOne({ _id: w.made.classId })
  await w.stores.slates.insertOne({ _id: 'lesson', shareId: 's-lesson', userId: 'teacher', orgId: row.orgId, projectId: row.projectId, revision: 1, options: { name: 'Lesson 1' } })
  await w.more.slateEvents.insertOne({ _id: 'e', slateId: 'lesson', actor: { userId: 'teacher' } })
  await w.stores.projects.updateOne({ _id: row.projectId }, { $set: { course: { title: 'Cells', rev: 1, path: [{ stepId: 'st1', kind: 'slate', slateId: 'lesson', title: 'Lesson 1' }] } } })
  // by hand, a slate that is a step is asked first
  const byHand = await core.moveSlate(me, 's-lesson', null).then(() => 'moved', (e) => `${e.code}: ${e.message}`)
  const s = await say(w)
  await end(w, s)
  const p = await w.stores.projects.findOne({ _id: row.projectId })
  w.tick(31 * DAY); await w.svc.sweep()
  assert.ok(await w.stores.projects.findOne({ _id: row.projectId }) || /Cells/.test(JSON.stringify(s)), 'her course was deleted and the window never said so')
})

test('T7 a press and the daily sweep at the same moment, and stops: one end, one line, marks gone', async () => {
  for (let n = 0; n < 60; n += 1) {
    const w = await setup()
    const s = await say(w)
    // each write waits a random number of turns
    let seed = n + 1
    const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 }
    for (const name of NAMES) for (const k of WR) { const real = w.stores[name][k]; w.stores[name][k] = async (...a) => { for (let i = 0; i < rnd() * 6; i += 1) await null; return real(...a) } }
    const all = await Promise.allSettled([end(w, s), end(w, s), w.svc.sweep(), w.svc.sweep()])

    await w.svc.sweep()
    const row = await w.stores.classes.findOne({ _id: w.made.classId })
    assert.ok(row.archivedAt && !('ending' in row) && !('seating' in row) && !('hadPlace' in row), JSON.stringify(row))
    assert.equal(w.audit.filter((x) => x.action === 'class.ended').length, 1)
    for (const id of w.stores.identities.all().filter((x) => x.role === 'student')) { assert.ok(id.archivedAt); if (id.userId) { const u = await w.stores.users.findOne({ _id: id.userId }); assert.ok(u.classroom.archivedAt); assert.ok(u.teams.every((t) => t.disabled)); assert.equal(await w.stores.projectAccess.countDocuments({ userId: u._id }), 0) } }
  }
})

test('T11 the end stops half way and the teacher\'s account goes, then comes back: the class they ended stays ended', async () => {
  const reopened = []
  for (let nth = 2; nth < 60; nth += 1) {
    const w = await setup()
    const other = await w.svc.createClass(me, { name: 'Room 5', namesText: 'Ava Ng', ages: '13+' })
    const s = await say(w)
    let seen = 0; let on = true
    for (const name of NAMES) for (const k of WR) { const real = w.stores[name][k]; w.stores[name][k] = async (...a) => { if (on) { seen += 1; if (seen === nth) throw new Error('stopped') } return real(...a) } }
    const r = await end(w, s).then(() => 'whole', (e) => e.message)
    on = false
    if (r === 'whole') break
    const teacher = await w.stores.users.findOne({ _id: 'teacher' })
    await w.stores.users.deleteOne({ _id: 'teacher' })
    await w.svc.teacherGone('teacher')
    w.tick(2 * HOUR); await w.svc.sweep()
    await w.stores.users.insertOne(teacher)
    await w.svc.sweep(); await w.svc.sweep()
    const row = await w.stores.classes.findOne({ _id: w.made.classId })
    const o = await w.stores.classes.findOne({ _id: other.classId })
    if (!row.archivedAt || 'ending' in row) { reopened.push(nth); continue }
    // and its students have no place in its project left, as after an end that went through
    const mids = w.stores.identities.all().filter((x) => row.studentIds.includes(x.externalId) && x.userId).map((x) => x.userId)
    assert.equal(mids.length, 2)
    assert.equal(await w.stores.projectAccess.countDocuments({ projectId: row.projectId, userId: { $in: mids } }), 0, `stop ${nth}: a place left in the class`)
    assert.equal(o.archivedAt, null, `stop ${nth}: the other goes on`)
    w.tick(31 * DAY); await w.svc.sweep()
    assert.equal(await w.stores.classes.findOne({ _id: w.made.classId }), null, `stop ${nth}`)
    assert.equal(w.stores.users.all().filter((u) => u.classroom?.student).length, 1, `stop ${nth}`)
  }
  assert.deepEqual(reopened, [], 'open again though its teacher ended it')
})

test('T12 whoever has a slate open is asked again after the student\'s place is gone, slates that leave included', async () => {
  const w = await setup()
  const row = await w.stores.classes.findOne({ _id: w.made.classId })
  const maya = await w.stores.identities.findOne({ externalId: row.studentIds[0] })
  const put = (id, userId) => w.stores.slates.insertOne({ _id: id, shareId: id, userId, orgId: row.orgId, projectId: row.projectId, revision: 1, sharingRevision: 0, options: { name: id } })
  await put('mine', 'teacher'); await put('touched', 'teacher'); await put('hers', maya.userId)
  await w.more.slateEvents.insertOne({ _id: 'e', slateId: 'mine', actor: { userId: 'teacher' } })
  const lastBump = {}
  const s = await say(w)
  for (const k of ['updateOne', 'updateMany']) { const real = w.stores.slates[k]; w.stores.slates[k] = async (...a) => { const before = new Map(w.stores.slates.all().map((x) => [x._id, x.sharingRevision])); const out = await real(...a); for (const x of w.stores.slates.all()) if (x.sharingRevision !== before.get(x._id)) lastBump[x._id] = await w.access.roleFor({ _id: maya.userId }, x.projectId || row.projectId); return out } }
  await end(w, s)
  assert.deepEqual(lastBump, { mine: null, touched: null, hers: null })
  assert.ok(w.ended.includes(maya.userId))
})

test('T14 the team\'s project deleted by hand after the end: the accounts still go on their day', async () => {
  const w = await setup()
  const { core } = realProjects(w)
  await end(w)
  await core.remove(me, w.made.projectId)
  w.tick(31 * DAY)
  const out = await w.svc.sweep()
  assert.equal(out.failed, 0)
  assert.equal(w.stores.users.all().filter((u) => u.classroom?.student).length, 0)
  assert.equal(await w.stores.classes.findOne({ _id: w.made.classId }), null)
})

test('T15 who may: every other caller', async () => {
  const w = await setup()
  const sid = (await w.stores.identities.find({ role: 'student' }).toArray())[0].userId
  await seedPerson(w, 'boss', { teams: [{ orgId: (await w.stores.classes.findOne({ _id: w.made.classId })).orgId, via: 'invite' }] })
  const reg = (await import('../web/app/server/actions/rosters.mjs')).default
  const act = reg.find((a) => a.id === 'classes.end')
  for (const userId of [sid, 'boss', 'nobody', null, undefined]) await assert.rejects(w.svc.endClass({ kind: 'person', userId }, { classId: w.made.classId, name: 'Room 4', key: 'x' }), (e) => [401, 403, 404].includes(e.status), String(userId))
  assert.equal((await w.stores.classes.findOne({ _id: w.made.classId })).archivedAt, null)
})

import { createCourses } from '../web/app/server/learn/courses.mjs'
import { createLearnKeys } from '../web/app/server/learn/keys.mjs'
import { createLearnAttempts } from '../web/app/server/learn/attempts.mjs'
import { createLearnProgress } from '../web/app/server/learn/progress.mjs'
import { endClassLines, endedNote } from '../web/app/imports/ui/classes/school-signin.mjs'
test('T16 the same with the app\'s own course code: Make this a course on the class\'s project, two lessons, then End class', async () => {
  const w = await setup()
  const { core } = realProjects(w)
  const row = await w.stores.classes.findOne({ _id: w.made.classId })
  const c = (n) => n
  const courses = createCourses({ projects: w.stores.projects, slates: w.stores.slates, access: w.access, keys: createLearnKeys({ collection: memoryCollection(), now: w.at }), attempts: createLearnAttempts({ collection: memoryCollection(), now: w.at }), progress: createLearnProgress({ collection: memoryCollection(), now: w.at }), now: w.at, appOrigin: () => 'https://app.example' })
  for (const id of ['cells', 'plants']) {
    await w.stores.slates.insertOne({ _id: id, shareId: `share-${id}`, userId: 'teacher', orgId: row.orgId, projectId: row.projectId, revision: 1, options: { name: id } })
    await w.more.slateEvents.insertOne({ _id: `e-${id}`, slateId: id, actor: { userId: 'teacher' } })
  }
  await courses.setCourse(me, { projectId: row.projectId, course: { title: 'Biology in ten days' } })
  await courses.setCourse(me, { projectId: row.projectId, course: { title: 'Biology in ten days', path: [{ stepId: 'aaaaaaaa', kind: 'read', slateId: 'cells', title: 'How cells work' }, { stepId: 'bbbbbbbb', kind: 'read', slateId: 'plants', title: 'Plants' }] } })
  const steps = async () => (await courses.get(me, { projectId: row.projectId })).course?.path.map((x) => [x.title, Boolean(x.url)])
  const s = await say(w)
  const words = Object.values(endClassLines(s)).filter(Boolean).join(' | ')
  const ended = await end(w, s)
  w.tick(31 * DAY); await w.svc.sweep()
  const after = await courses.get(me, { projectId: row.projectId }).then((x) => x.course?.title, (e) => `${e.status} ${e.code}`)
  assert.ok(/course/i.test(words) || after === 'Biology in ten days', 'the course went and no word of the window named it')
})

import { gzipSync as _g } from 'node:zlib'
test('T17 two students save at once while the class ends, every step waiting a random time: whole or refused', async () => {
  const count = {}
  for (let play = 0; play < 240; play += 1) {
    const own = play % 2 === 1
    const w = await setup()
    await w.svc.cards(me, w.made.classId)
    const row = await w.stores.classes.findOne({ _id: w.made.classId })
    const kids = (await w.stores.identities.find({ role: 'student' }).toArray()).map((x) => x.userId)
    for (const userId of kids) await w.stores.projectAccess.updateOne({ projectId: row.projectId, userId }, { $set: { role: 'editor' } })
    const note = (id, text) => ({ options: { id, text } })
    await w.stores.slates.insertOne({ _id: 'board', shareId: 's-board', userId: own ? kids[0] : 'teacher', orgId: row.orgId, projectId: row.projectId, revision: 1, nodes: [note('n1', 'one'), note('n2', 'two')], options: { id: 'board', name: 'Board', isPrivate: true, isUnlisted: false, isPublic: false } })
    await w.more.slateEvents.insertOne({ _id: 'first', slateId: 'board', actor: { userId: own ? kids[0] : 'teacher' } })
    const s = await say(w)
    let seed = play * 7919 + 13
    const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 }
    const pace = play % 5
    const wait = async (most) => { const n = Math.floor(rnd() * most); for (let i = 0; i < n; i += 1) await null }
    const slow = (store, most) => ({ ...Object.fromEntries(['findOne', 'countDocuments', ...WR].map((k) => [k, async (...a) => { await wait(most); return store[k](...a) }])), find: (...a) => ({ toArray: async () => { await wait(most); return store.find(...a).toArray() } }) })
    const plain = Object.fromEntries(NAMES.map((n) => [n, { ...w.stores[n] }]))
    const svc = createRosterService({ stores: { collection: byName(), ...Object.fromEntries(NAMES.map((n) => [n, slow(plain[n], 6)])), runs: w.stores.runs, organizations: w.stores.organizations, permissions: w.stores.permissions, ...w.more }, io: w.io })
    const slates = slow(plain.slates, 10 + pace * 25)
    const events = slow(w.more.slateEvents, 10)
    const save = async (userId, n) => {
      await wait(1500)
      if (w.ended.includes(userId)) return 'out'
      const user = await plain.users.findOne({ _id: userId })
      return saveNativeSlate({ slates, saveCore: createSlateSaveCore({ slates, events, now: w.at }), access: slow(w.more.slateAccess, 6), guestViews: memoryCollection(), projectRoleOf: async (b, u, o) => { await wait(20); return w.access.roleFor(u, b.projectId, o) }, rememberInvitedEdit: async () => {}, denied: () => new Error('save-denied'), now: w.at() }, user,
        { slate: { shareId: 's-board', options: { id: 'board' }, nodes: [] }, routeKey: 's-board', patch: { v: PATCH_VERSION, removed: [], order: null, options: {}, added: [note(`a${n}`, `new by ${n}`), note(`b${n}`, `second by ${n}`)], changed: [{ id: `n${n}`, paths: ['options.text'], note: note(`n${n}`, `words of ${n}`) }] } }).then(() => 'stored', (e) => (e.message === 'save-denied' ? 'refused' : `failed ${e.message}`))
    }
    const pressed = svc.endClass(me, { classId: w.made.classId, name: s.name, key: s.key }).then(() => 'ended', (e) => `${e.status} ${e.code}`)
    const [e, ...said] = await Promise.all([pressed, save(kids[0], 1), save(kids[1], 2)])
    const board = await plain.slates.findOne({ _id: 'board' })
    const text = Object.fromEntries(board.nodes.map((x) => [x.options.id, x.options.text]))
    for (const [i, a] of said.entries()) {
      const n = i + 1
      const has = [text[`a${n}`], text[`b${n}`], text[`n${n}`] === `words of ${n}` || undefined].filter(Boolean).length
      count[`${a}${e === 'ended' ? '' : ' (' + e + ')'}`] = (count[`${a}${e === 'ended' ? '' : ' (' + e + ')'}`] || 0) + 1
      assert.equal(has, a === 'stored' ? 3 : 0, `play ${play} student ${n}: ${a}, ${has} of 3`)
      assert.ok(['stored', 'refused', 'out'].includes(a), a)
    }
    if (e === 'ended') { assert.equal(own || board.projectId === null || said.includes('stored'), true) }
  }
})

// ---------- a course in the class's project, its ending in every part ----------

/** A class with a course: a lesson and a map of the teacher's, a colleague's lab, one step a student wrote on, a student's own, and slates that are no step. */
async function withCourse(stores = {}) {
  const w = await setup()
  Object.assign(w.stores, stores)
  w.rooms = []
  w.io.endRoomsOn = async (ids) => { w.rooms.push([...ids].sort()) }
  w.marked = []
  w.io.keepClassMark = async (id) => { w.marked.push([id, Boolean((await w.stores.projects.findOne({ _id: w.made.projectId }))?.roster)]) }
  w.linksEnded = []
  w.io.endLinksOn = async (ids) => { w.linksEnded.push([...ids].sort()) }
  w.stores.slateTrash ??= memoryCollection()
  w.svc = createRosterService({ stores: { collection: byName(), ...w.stores, ...w.more }, io: w.io })
  const real = realProjects(w)
  const row = await w.stores.classes.findOne({ _id: w.made.classId })
  const [maya] = await w.stores.identities.find({ externalId: { $in: row.studentIds } }).toArray()
  await seedPerson(w, 'sam', { orgId: row.orgId, profile: { firstName: 'Sam', lastName: 'Park' }, teams: [{ orgId: row.orgId, via: 'invite' }] })
  const folder = (id, parentId, depth) => w.stores.projects.insertOne({ _id: id, ownerId: 'teacher', orgId: row.orgId, rootId: row.projectId, parentId, depth, name: id, sharingRevision: 0 })
  await folder('unit', row.projectId, 1); await folder('week', 'unit', 2); await folder('groups', row.projectId, 1); await folder('group-a', 'groups', 2)
  const put = async (id, userId, projectId, by = [userId]) => {
    await w.stores.slates.insertOne({ _id: id, shareId: `s-${id}`, userId, orgId: row.orgId, projectId, revision: by.length, sharingRevision: 0, options: { name: id } })
    for (const [i, one] of by.entries()) await w.more.slateEvents.insertOne({ _id: `${id}-${i}`, slateId: id, actor: { userId: one } })
  }
  await put('lesson', 'teacher', 'week'); await put('map', 'teacher', row.projectId); await put('lab', 'sam', 'unit')
  await put('talk', 'teacher', 'unit', ['teacher', maya.userId]); await put('hers', maya.userId, 'week'); await put('sams', 'sam', 'groups')
  await put('plan', 'teacher', 'unit'); await put('worked', 'teacher', 'group-a', ['teacher', maya.userId]); await put('copy', maya.userId, 'group-a')
  await w.stores.slateTrash.insertOne({ _id: 'thrown', userId: maya.userId, orgId: row.orgId, projectId: 'unit', slate: { _id: 'thrown', projectId: 'unit' } })
  const step = (stepId, slateId, extra = {}) => ({ stepId, kind: 'read', slateId, title: stepId, required: true, ...extra })
  const course = { v: 1, title: 'Cells', rev: 4, version: 2, path: [step('one', 'talk'), step('two', 'lesson', { parentStepId: 'one' }), step('three', 'map'), step('four', 'lab'), step('five', 'hers'), step('six', 'long-gone')] }
  await w.stores.projects.updateOne({ _id: row.projectId }, { $set: { course } })
  await w.stores.projectAccess.insertOne({ _id: `sam:${row.projectId}`, projectId: row.projectId, kind: 'user', userId: 'sam', role: 'editor', grantedBy: 'teacher' })
  return { w, row, maya, ...real }
}
const places = (w) => Object.fromEntries(w.stores.slates.all().map((one) => [one._id, one.projectId]))
/** What must hold once the class of withCourse has ended, however it came to that. */
async function courseIsTheirs({ w, row, maya }) {
  const project = await w.stores.projects.findOne({ _id: row.projectId })
  const cls = await w.stores.classes.findOne({ _id: row._id })
  assert.notEqual(cls.projectId, row.projectId, 'the class has a project of its own')
  assert.deepEqual(project.course.path.map((one) => [one.stepId, one.parentStepId ?? null]), [['two', null], ['three', null], ['four', null], ['six', null]])
  assert.equal(project.course.rev, 5)
  assert.equal(project.course.version, 2)
  assert.deepEqual([project.name, project.ownerId, project.orgId, 'roster' in project], ['Cells', 'teacher', row.orgId, false])
  const holds = await w.stores.projects.findOne({ _id: cls.projectId })
  assert.deepEqual([holds.name, holds.ownerId, holds.rootId, holds.parentId, holds.roster.classId, 'course' in holds], ['Room 4', 'teacher', cls.projectId, null, row._id, false])
  const { hers, copy, ...others } = places(w)
  assert.deepEqual(others, { lesson: 'week', map: row.projectId, lab: 'unit', talk: cls.projectId, sams: 'groups', plan: null, worked: 'group-a' })
  // the student's own are where a student's go when they leave a class: in its hidden folder, and that is the class's
  for (const id of [hers, copy]) {
    const left = await w.stores.projects.findOne({ _id: id })
    assert.deepEqual([left.name, left.hidden, left.rootId, left.parentId, left.depth], ['Left the class', true, cls.projectId, cls.projectId, 1])
  }
  // the folders: those of the steps stay, the others went, as deep as they were
  const folders = Object.fromEntries(w.stores.projects.all().filter((one) => one.parentId && !one.hidden).map((one) => [one._id, [one.rootId, one.parentId, one.depth]]))
  assert.deepEqual(folders, { unit: [row.projectId, row.projectId, 1], week: [row.projectId, 'unit', 2], groups: [cls.projectId, cls.projectId, 1], 'group-a': [cls.projectId, 'groups', 2] })
  const thrown = await w.stores.slateTrash.findOne({ _id: 'thrown' })
  assert.deepEqual([thrown.projectId, thrown.slate.projectId], [cls.projectId, cls.projectId])
  // nobody but the teacher opens what the students made; whoever the project was shared with keeps the course
  assert.equal(await w.stores.projectAccess.countDocuments({ projectId: cls.projectId }), 0)
  assert.equal(await w.stores.projectAccess.countDocuments({ projectId: row.projectId, userId: 'sam' }), 1)
  assert.equal(await w.stores.projectAccess.countDocuments({ projectId: row.projectId, userId: maya.userId }), 0)
  return cls
}

test('a course from the class\'s project: the window names its steps that go and those of others, and the press is held to them', async () => {
  const { w, row } = await withCourse()
  const s = await say(w)
  assert.deepEqual(s.course, { title: 'Cells', out: ['one', 'five'], others: [{ step: 'four', owner: 'Sam Park' }] })
  assert.deepEqual(s.slates, { count: 2, names: ['talk', 'worked'] })
  const { default: actions } = await import('../web/app/server/actions/rosters.mjs')
  const output = actions.find((one) => one.id === 'classes.ending').output.properties
  assert.deepEqual(Object.keys(s).filter((key) => !(key in output)), [])
  // a step added since, or the lab taken by its owner: read again first
  await w.stores.projects.updateOne({ _id: row.projectId }, { $set: { 'course.rev': 5 } })
  await assert.rejects(end(w, s), (error) => error.code === 'class_changed')
  const again = await say(w)
  await w.stores.slates.updateOne({ _id: 'lab' }, { $set: { projectId: null } })
  await assert.rejects(end(w, again), (error) => error.code === 'class_changed')
  assert.equal((await w.stores.classes.findOne({ _id: row._id })).archivedAt, null)
})

test('a course from the class\'s project goes on under its own address; the class\'s rest is in a project of its own, and only that is deleted', async () => {
  const made = await withCourse()
  const { w, row, trashed, gone } = made
  await end(w)
  const cls = await courseIsTheirs(made)
  // asked to say they were in a class while the project still is one
  assert.deepEqual(w.marked.filter(([id]) => ['lesson', 'map', 'lab'].includes(id)).sort(), [['lab', true], ['lesson', true], ['map', true]])
  assert.equal((await w.svc.classEnding(me, row._id)).ended, true)
  w.tick(31 * DAY)
  assert.equal((await w.svc.sweep()).failed, 0)
  assert.deepEqual(trashed.sort(), ['talk', 'worked'])
  // (what hangs on a project goes by this hook: the course's progress, assignments and runs hear nothing)
  assert.deepEqual(gone, [cls.projectId])
  const after = await w.stores.projects.findOne({ _id: row.projectId })
  assert.deepEqual(after.course.path.map((one) => one.stepId), ['two', 'three', 'four', 'six'])
  assert.deepEqual({ lesson: places(w).lesson, map: places(w).map, lab: places(w).lab, sams: places(w).sams }, { lesson: 'week', map: row.projectId, lab: 'unit', sams: null })
  assert.equal(await w.stores.classes.findOne({ _id: row._id }), null)
})

test('a course from the class\'s project, the end stopped anywhere: asked again, or the daily sweep, it comes out the same', async () => {
  for (const [how, finish] of [['asked again', (w, s) => end(w, s)], ['the sweep', (w) => w.svc.sweep()]]) {
    let stops = 0
    for (let nth = 1; ; nth += 1) {
      const made = await withCourse()
      const { w } = made
      const s = await say(w)
      let seen = 0
      let on = true
      for (const name of [...NAMES, 'slateTrash']) for (const k of WR) { const real = w.stores[name][k]; w.stores[name][k] = async (...a) => { if (on) { seen += 1; if (seen === nth) throw new Error('stopped') } return real(...a) } }
      const r = await end(w, s).then(() => 'whole', (error) => error.message)
      on = false
      if (r === 'whole') break
      assert.equal(r, 'stopped')
      stops += 1
      // stopped before the mark: nothing has ended
      if (!(await w.stores.classes.findOne({ _id: w.made.classId })).ending) continue
      await finish(w, s)
      await courseIsTheirs(made).catch((error) => { error.message = `${how}, stop ${nth}: ${error.message}`; throw error })
      assert.equal(w.audit.filter((one) => one.action === 'class.ended').length, 1)
    }
    assert.ok(stops > 25, `${how}: ${stops} stops`)
  }
})

test('a course from the class\'s project: two presses beside two sweeps, one project for the class', async () => {
  for (let n = 0; n < 40; n += 1) {
    const made = await withCourse()
    const { w } = made
    const s = await say(w)
    let seed = n + 1
    const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 }
    for (const name of [...NAMES, 'slateTrash']) for (const k of WR) { const real = w.stores[name][k]; w.stores[name][k] = async (...a) => { for (let i = 0; i < rnd() * 6; i += 1) await null; return real(...a) } }
    await Promise.allSettled([end(w, s), end(w, s), w.svc.sweep(), w.svc.sweep()])
    await w.svc.sweep()
    await courseIsTheirs(made).catch((error) => { error.message = `play ${n}: ${error.message}`; throw error })
    assert.equal(w.stores.projects.all().filter((one) => !one.parentId).length, 2)
  }
})

test('a course the teacher makes from an ended class\'s project, in its last 30 days, stays theirs too', async () => {
  const w = await setup()
  const { gone } = realProjects(w)
  await end(w)
  const { projectId, orgId } = await w.stores.classes.findOne({ _id: w.made.classId })
  await w.stores.slates.insertOne({ _id: 'late', shareId: 's-late', userId: 'teacher', orgId, projectId, revision: 1, options: { name: 'late' } })
  await w.stores.projects.updateOne({ _id: projectId }, { $set: { course: { title: 'Plants', rev: 1, path: [{ stepId: 'one', kind: 'read', slateId: 'late' }] } } })
  w.tick(31 * DAY)
  assert.equal((await w.svc.sweep()).failed, 0)
  assert.equal((await w.stores.projects.findOne({ _id: projectId })).course.path.length, 1)
  assert.equal(places(w).late, projectId)
  assert.equal(gone.includes(projectId), false)
  assert.equal(await w.stores.classes.findOne({ _id: w.made.classId }), null)
})

test('the project belongs to someone else by now: their course is no part of the class\'s end', async () => {
  const { w, row } = await withCourse()
  await w.stores.projects.updateMany({ rootId: row.projectId }, { $set: { ownerId: 'sam' } })
  const s = await say(w)
  assert.equal('course' in s, false)
  await end(w, s)
  assert.equal((await w.stores.classes.findOne({ _id: row._id })).projectId, row.projectId)
  assert.equal((await w.stores.projects.findOne({ _id: row.projectId })).name, 'Room 4')
})

// The project shared by its own link, and an address invited that has not signed in yet, by the app's own code.
async function sharedOut({ w, row, core }) {
  await core.share(me, row.projectId, { link: 'editor' })
  await w.stores.projectAccess.insertOne({ _id: `invite_x_${row.projectId}`, projectId: row.projectId, kind: 'user', userId: null, email: 'kim@example.test', role: 'editor', grantedBy: 'teacher' })
  return w.stores.projectAccess.all().find((one) => one.kind === 'link').accessKey
}
const openDoors = (w) => w.stores.projectAccess.all().filter((one) => one.kind === 'link' || one.userId === null).length

test('a class with no course: its project\'s link and open invitations stop as it ends, before open pages are asked again', async () => {
  const c = await withCourse()
  const { w, row, maya } = c
  await w.stores.projects.updateOne({ _id: row.projectId }, { $unset: { course: '' } })
  const linkKey = await sharedOut(c)
  assert.equal(await w.access.roleFor(null, row.projectId, { linkKey }), 'editor', 'the link lets anyone write until then')
  // whenever a slate is asked again from the press on, the doors are shut already
  const open = []
  const { updateMany } = w.stores.slates
  w.stores.slates.updateMany = async (query, change, ...rest) => { if (change.$inc?.sharingRevision) open.push(openDoors(w)); return updateMany(query, change, ...rest) }
  await end(w)
  w.stores.slates.updateMany = updateMany
  assert.deepEqual([...new Set(open)], [0])
  assert.equal(openDoors(w), 0)
  const cls = await w.stores.classes.findOne({ _id: row._id })
  for (const id of new Set([cls.projectId, ...w.stores.slates.all().filter((one) => one.userId === maya.userId).map((one) => one.projectId)])) assert.equal(await w.access.roleFor(null, id, { linkKey }), null)
  assert.equal(await w.stores.projectAccess.countDocuments({ projectId: row.projectId, userId: 'sam' }), 1, 'whoever was let in by name is no open door')
})

test('a class with a course: the link and the invitations are the course\'s and go on, and open nothing of the class', async () => {
  const c = await withCourse()
  const { w, row, maya } = c
  const linkKey = await sharedOut(c)
  await end(w)
  const cls = await courseIsTheirs(c)
  assert.equal(openDoors(w), 2)
  assert.equal(await w.access.roleFor(null, row.projectId, { linkKey }), 'editor')
  for (const id of new Set([cls.projectId, ...w.stores.slates.all().filter((one) => one.userId === maya.userId).map((one) => one.projectId)])) assert.equal(await w.access.roleFor(null, id, { linkKey }), null)
})

// The teacher is out of the team, so the class's project is the team owner's (teams/hand-over-work.mjs). A class's project opens
// for its owner only while they teach the class (staff-reach.mjs, as projects/access-meteor.js asks it): nobody could shut its link.
for (const course of [true, false]) test(`a class's project handed to the team's owner: its link and invitations stop with the class (${course ? 'with' : 'without'} a course)`, async () => {
  const { w, row, maya } = await withCourse()
  const { stores } = w
  const reach = createStaffReach({ identities: stores.identities, classes: stores.classes, users: stores.users, projects: stores.projects })
  w.access = createProjectAccess({ projects: stores.projects, projectAccess: stores.projectAccess, users: stores.users, isTeamAdmin: async (userId) => userId === 'sam', driveRight: (user, drive) => reach.driveRight(user, drive) })
  const { core } = realProjects(w)
  if (!course) await stores.projects.updateOne({ _id: row.projectId }, { $unset: { course: '' } })
  const linkKey = await sharedOut({ w, row, core })
  await core.personLeftTeam('teacher', row.orgId, { handOverTo: 'sam', keepOutside: true })
  await stores.users.updateOne({ _id: 'teacher' }, { $set: { teams: [], orgId: 'elsewhere' } })
  assert.equal((await stores.projects.findOne({ _id: row.projectId })).ownerId, 'sam')
  assert.equal(await w.access.roleFor(null, row.projectId, { linkKey }), 'editor', 'the link lets anyone write until then')
  const shut = async (when) => {
    assert.equal(openDoors(w), 0, when)
    for (const id of new Set([row.projectId, ...stores.slates.all().filter((one) => one.userId === maya.userId).map((one) => one.projectId)])) assert.equal(await w.access.roleFor(null, id, { linkKey }), null, when)
  }
  await end(w)
  await shut('as it ends')
  w.tick(31 * DAY)
  assert.equal((await w.svc.sweep()).failed, 0)
  await shut('30 days on')
})

// Until the class ends, that link lets anyone in, and the only one to answer for it is the project's owner, whom the project
// does not open for (staff-reach.mjs). They learn that it is open, in no more words than that, and can turn it off.
test('the new owner of a class\'s project sees that its link is open and turns it off, and gets nothing else by it', async () => {
  const { w, row } = await withCourse()
  const { stores } = w
  const reach = createStaffReach({ identities: stores.identities, classes: stores.classes, users: stores.users, projects: stores.projects })
  const held = new Set()
  w.access = createProjectAccess({ projects: stores.projects, projectAccess: stores.projectAccess, users: stores.users, isTeamAdmin: async (userId) => userId === 'sam', driveRight: (user, drive) => reach.driveRight(user, drive), heldDrives: async (userId) => (userId === 'sam' ? held : new Set()) })
  const { core } = realProjects(w)
  const linkKey = await sharedOut({ w, row, core })
  const sam = { kind: 'person', userId: 'sam' }
  await stores.projectAccess.deleteMany({ projectId: row.projectId, userId: 'sam' })
  const none = { status: 404, code: 'not_found' }
  assert.deepEqual(await core.openLinks(me), [], 'whoever has the project shares it as ever')
  assert.deepEqual(await core.openLinks(sam), [], 'not theirs yet')
  await assert.rejects(core.share(sam, row.projectId, { link: 'none' }), none)
  await core.personLeftTeam('teacher', row.orgId, { handOverTo: 'sam', keepOutside: true })
  await stores.users.updateOne({ _id: 'teacher' }, { $set: { teams: [], orgId: 'elsewhere' } })
  const { name } = await stores.projects.findOne({ _id: row.projectId })

  const invites = await stores.projectAccess.countDocuments({ projectId: row.projectId, kind: 'user', userId: null })
  assert.ok(invites > 0, 'somebody was invited who has not come yet')
  assert.deepEqual(await core.openLinks(sam), [{ projectId: row.projectId, name, role: 'editor', invites }], 'how many are invited, never who')
  const seen = await core.getAccess(sam, row.projectId)
  assert.deepEqual([seen.link, seen.grants], [{ role: 'editor', url: null }, []], 'neither its address nor who is in it')
  // let in by name as a reader, they still have no say in its sharing but this
  await stores.projectAccess.insertOne({ _id: `user_sam_${row.projectId}`, projectId: row.projectId, kind: 'user', userId: 'sam', role: 'viewer', granted: new Date(w.at()) })
  assert.equal((await core.openLinks(sam)).length, 1)
  assert.equal((await core.getAccess(sam, row.projectId)).link.url, null)
  await assert.rejects(core.share(sam, row.projectId, { link: 'viewer' }), { status: 403 })
  await stores.projectAccess.deleteMany({ projectId: row.projectId, userId: 'sam' })
  // nothing but turning it off
  for (const input of [{ link: 'viewer' }, { link: 'editor', rotate: true }, { email: 'kim@example.test', role: 'none' }, { userId: 'sam', role: 'viewer' }, { userId: 'colleague', role: 'none' }])
    await assert.rejects(core.share(sam, row.projectId, input), none, JSON.stringify(input))
  for (const ask of [() => core.get(sam, row.projectId), () => core.listSlates(sam, row.projectId), () => core.update(sam, row.projectId, { name: 'Mine' })]) await assert.rejects(ask(), none)
  // off a roster themselves, the class is no concern of theirs any more
  held.add(row.projectId)
  assert.deepEqual(await core.openLinks(sam), [])
  await assert.rejects(core.share(sam, row.projectId, { link: 'none' }), none)
  held.clear()

  const before = (await stores.projects.findOne({ _id: row.projectId })).sharingRevision || 0
  const after = await core.share(sam, row.projectId, { link: 'none' })
  assert.deepEqual([after.link, after.grants], [{ role: 'none', url: null }, []])
  assert.equal((await stores.projects.findOne({ _id: row.projectId })).sharingRevision, before + 1, 'open pages ask again')
  assert.equal(await w.access.roleFor(null, row.projectId, { linkKey }), null)
  // the invitations nobody has used end with it: whoever comes a week later gets nothing
  assert.equal(await stores.projectAccess.countDocuments({ projectId: row.projectId, kind: 'user', userId: null }), 0)
  await stores.users.insertOne({ _id: 'kim', emails: [{ address: 'kim@example.test', verified: true }] })
  assert.equal(await core.claimInvites(await stores.users.findOne({ _id: 'kim' })), 0)
  assert.equal(await w.access.roleFor(await stores.users.findOne({ _id: 'kim' }), row.projectId), null)
  // nor does one who was signing in at that very moment, with the invitation read already
  const { find } = stores.projectAccess
  stores.projectAccess.find = () => ({ toArray: async () => [{ _id: 'invite_gone', projectId: row.projectId, kind: 'user', userId: null, email: 'kim@example.test', role: 'editor' }] })
  await core.claimInvites(await stores.users.findOne({ _id: 'kim' }))
  stores.projectAccess.find = find
  assert.equal(await w.access.roleFor(await stores.users.findOne({ _id: 'kim' }), row.projectId), null)
  assert.deepEqual(await core.openLinks(sam), [])
  assert.equal(await w.access.roleFor({ _id: 'sam' }, row.projectId), null)
  await assert.rejects(core.getAccess(sam, row.projectId), none, 'nothing is left to say')
  // whichever is open, the link, an invitation or both, they learn of it, and one press closes it
  const linkRow = { _id: `link_${row.projectId}`, projectId: row.projectId, kind: 'link', role: 'viewer', accessKey: 'k'.repeat(24) }
  const inviteRow = (id) => ({ _id: `invite_${id}_${row.projectId}`, projectId: row.projectId, kind: 'user', userId: null, email: `${id}@example.test`, role: 'editor' })
  for (const [state, rows, role, count] of [['the link only', [linkRow], 'viewer', 0], ['invitations only', [inviteRow('kim'), inviteRow('lee')], null, 2], ['both', [linkRow, inviteRow('kim')], 'viewer', 1]]) {
    await stores.projectAccess.deleteMany({ projectId: row.projectId, kind: 'link' })
    for (const one of rows) await stores.projectAccess.insertOne({ ...one })
    assert.deepEqual(await core.openLinks(sam), [{ projectId: row.projectId, name, role, invites: count }], state)
    const look = await core.getAccess(sam, row.projectId)
    assert.deepEqual([look.link.url, look.grants], [null, []], state)
    for (const id of ['colleague', 'nobody']) assert.deepEqual(await core.openLinks({ kind: 'person', userId: id }).catch(() => []), [], `${state}: ${id}`)
    await core.share(sam, row.projectId, { link: 'none' })
    assert.deepEqual(await core.openLinks(sam), [], `${state}: closed`)
    assert.equal(await stores.projectAccess.countDocuments({ projectId: row.projectId, kind: 'user', userId: null }), 0, state)
    assert.equal(await w.access.roleFor(null, row.projectId, { linkKey: linkRow.accessKey }), null, state)
  }
  // pressed again in another tab: it is off, which is what they asked for
  const again = await core.share(sam, row.projectId, { link: 'none' })
  assert.deepEqual([again.link, again.grants], [{ role: 'none', url: null }, []])
  for (const input of [{ link: 'viewer' }, { email: 'kim@example.test', role: 'none' }]) await assert.rejects(core.share(sam, row.projectId, input), none, JSON.stringify(input))
  for (const id of ['colleague', 'maya', 'nobody']) await assert.rejects(core.share({ kind: 'person', userId: id }, row.projectId, { link: 'none' }), undefined, id)
})

test('turning a link off cancels the unused invitations of that taken-over class only', async () => {
  const { w, row } = await withCourse()
  const { stores } = w
  const reach = createStaffReach({ identities: stores.identities, classes: stores.classes, users: stores.users, projects: stores.projects })
  w.access = createProjectAccess({ projects: stores.projects, projectAccess: stores.projectAccess, users: stores.users, driveRight: (user, drive) => reach.driveRight(user, drive) })
  const { core } = realProjects(w)
  const sam = { kind: 'person', userId: 'sam' }
  await stores.projects.insertOne({ _id: 'plain', rootId: 'plain', parentId: null, ownerId: 'sam', orgId: row.orgId, name: 'Plain', sharingRevision: 0 })
  await stores.projectAccess.deleteMany({ kind: 'user', userId: null })
  const invited = (projectId) => stores.projectAccess.countDocuments({ projectId, kind: 'user', userId: null })
  for (const [who, projectId] of [[me, row.projectId], [sam, 'plain']]) {
    await core.share(who, projectId, { link: 'viewer' })
    await stores.projectAccess.insertOne({ _id: `invite_lee_${projectId}`, projectId, kind: 'user', userId: null, email: 'lee@example.test', role: 'editor' })
    // whoever sees the invitations takes them back one by one: their link is no more than their link
    await core.share(who, projectId, { link: 'none' })
    assert.equal(await invited(projectId), 1, projectId)
    await core.share(who, projectId, { link: 'viewer' })
  }
  await core.personLeftTeam('teacher', row.orgId, { handOverTo: 'sam', keepOutside: true })
  await stores.users.updateOne({ _id: 'teacher' }, { $set: { teams: [], orgId: 'elsewhere' } })
  await stores.projectAccess.insertOne({ _id: `user_lab_${row.projectId}`, projectId: row.projectId, kind: 'user', userId: 'lab', role: 'viewer' })
  await core.share(sam, row.projectId, { link: 'none' })
  assert.deepEqual([await invited(row.projectId), await invited('plain')], [0, 1], 'another project keeps its own')
  assert.equal(await stores.projectAccess.countDocuments({ _id: `user_lab_${row.projectId}` }), 1, 'and whoever came by an invitation is in')
  // the teacher who left has no way back, and cannot open it again
  for (const input of [{ link: 'viewer' }, { link: 'none' }, { email: 'x@example.test', role: 'viewer' }]) await assert.rejects(core.share(me, row.projectId, input), { status: 404 }, JSON.stringify(input))
})

test('the live rooms on a class\'s slates end with it, before any of its slates leaves it', async () => {
  const { w } = await withCourse()
  await end(w)
  assert.deepEqual(w.rooms, [['copy', 'hers', 'lab', 'lesson', 'map', 'plan', 'sams', 'talk', 'worked']])
  const rooms = readFileSync(new URL('../web/app/server/rooms/meteor.js', import.meta.url), 'utf8')
  assert.match(rooms, /export async function endRoomsOn\(slateIds\)[\s\S]{0,200}slateId: \{ \$in: slateIds \}, live: true/)
  assert.match(readFileSync(new URL('../web/app/server/roster/meteor.js', import.meta.url), 'utf8'), /endRoomsOn: async \(slateIds\) => \(await import\('\.\.\/rooms\/meteor'\)\)\.endRoomsOn\(slateIds\)/)
})

// (server/shared-links/core.mjs endOn, over a real database: scripts/shared-links-world.mjs)
test('the shared links of the slates that go with a class stop as it ends; the teacher\'s own slates, a colleague\'s, a course\'s steps and a copy keep theirs', { skip: mongoUnavailable() }, async (t) => {
  const world = await makeLinksWorld(t, { slates: [], people: [{ _id: 'teacher' }, { _id: 'sam' }] })
  const server = await world.server()
  const slates = world.db.collection('slates'), slateTrash = world.db.collection('slateTrash')
  const course = await withCourse({ slates, slateTrash })
  const { w, row } = course
  w.io.endLinksOn = (ids) => server.links.endOn(ids)
  // a slate copied from the class into the teacher's own slates, before it ended
  await slates.insertOne({ ...(await slates.findOne({ _id: 'worked' })), _id: 'copied', shareId: 's-copied', projectId: null, copiedFrom: 'worked' })
  // a colleague's slate that a student wrote on, and one of the teacher's in the trash that a student wrote on
  await w.more.slateEvents.insertOne({ _id: 'mixed-0', slateId: 'mixed', actor: { userId: 'sam' } }); await w.more.slateEvents.insertOne({ _id: 'mixed-1', slateId: 'mixed', actor: { userId: course.maya.userId } })
  await slates.insertOne({ ...(await slates.findOne({ _id: 'sams' })), _id: 'mixed', shareId: 's-mixed', revision: 2 })
  await w.more.slateEvents.insertOne({ _id: 'binned-0', slateId: 'binned', actor: { userId: 'teacher' } }); await w.more.slateEvents.insertOne({ _id: 'binned-1', slateId: 'binned', actor: { userId: course.maya.userId } })
  const linkOn = async (slateId, ownerId) => {
    const slate = await slates.findOne({ _id: slateId })
    const { nodes, options } = makeSlate({ _id: slateId })
    if (slate) await slates.updateOne({ _id: slateId }, { $set: { nodes, options, created: 900, lastSaved: 1000 } })
    const link = await server.links.share(person(ownerId), await slates.findOne({ _id: slateId }))
    return `/s/${link._id}`
  }
  const links = {}
  for (const [id, owner] of [['worked', 'teacher'], ['talk', 'teacher'], ['sams', 'sam'], ['mixed', 'sam'], ['plan', 'teacher'], ['lesson', 'teacher'], ['lab', 'sam'], ['copied', 'teacher']]) links[id] = await linkOn(id, owner)
  // (shared, then thrown away)
  await slates.insertOne({ _id: 'binned', shareId: 's-binned', userId: 'teacher', orgId: row.orgId, projectId: 'groups', revision: 2 })
  links.binned = await linkOn('binned', 'teacher')
  const binned = await slates.findOne({ _id: 'binned' })
  await slates.deleteOne({ _id: 'binned' })
  await slateTrash.insertOne({ _id: 'binned', shareId: 's-binned', userId: 'teacher', orgId: row.orgId, projectId: 'groups', slate: binned })
  const opens = async () => Object.fromEntries(await Promise.all(Object.entries(links).map(async ([id, path]) => [id, (await server.get(path)).status])))
  const { binned: _hidden, ...before } = await opens()
  assert.deepEqual(before, { worked: 200, talk: 200, sams: 200, mixed: 200, plan: 200, lesson: 200, lab: 200, copied: 200 })
  await end(w)
  assert.deepEqual(await opens(), { worked: 410, talk: 410, mixed: 410, binned: 410, sams: 200, plan: 200, lesson: 200, lab: 200, copied: 200 })
  for (const id of ['worked', 'talk', 'mixed', 'binned']) assert.equal((await server.get(`${links[id]}/diagram.png`)).status, 410, `${id}: its picture`)
})

test('while a class ends and after it, no link is made for a slate that goes with it, in the words of a class of a past term; the others still get one', { skip: mongoUnavailable() }, async (t) => {
  const world = await makeLinksWorld(t, { slates: [], people: [{ _id: 'teacher' }, { _id: 'sam' }] })
  const server = await world.server()
  const slates = world.db.collection('slates')
  const { w, row } = await withCourse({ slates, slateTrash: world.db.collection('slateTrash') })
  w.io.endLinksOn = (ids) => server.links.endOn(ids)
  world.goesWithClass = (board) => w.svc.goesWithEndedClass(board._id)
  for (const { _id } of await slates.find({}).toArray()) { const { nodes, options } = makeSlate({ _id }); await slates.updateOne({ _id }, { $set: { nodes, options, created: 900, lastSaved: 1000 } }) }
  const share = async (id, owner = 'teacher') => server.links.share(person(owner), await slates.findOne({ _id: id }))
  const refused = { status: 409, code: 'read_only', message: ARCHIVE_SHARING }
  const linksOf = async (id) => world.db.collection('sharedLinks').countDocuments({ slateId: id, on: true })
  assert.equal(await w.svc.goesWithEndedClass('talk'), false, 'a class that goes on')
  const kept = w.io.endLinksOn
  let looks = 0
  w.io.endLinksOn = async (ids) => {
    await kept(ids)
    // the mark stands while it ends: the one who shares now is told, and one that slipped in is found by the last look
    if ((looks += 1) > 1) return
    await assert.rejects(share('talk'), refused)
    await world.db.collection('sharedLinks').insertOne({ _id: 'slipped', slateId: 'worked', ownerId: 'teacher', on: true, version: 1, forms: [], updatedAt: new Date() })
  }
  await end(w)
  assert.equal(looks, 2)
  assert.equal(await linksOf('worked'), 0, 'made meanwhile')
  for (const id of ['talk', 'worked']) await assert.rejects(share(id), refused, id)
  assert.deepEqual([await linksOf('talk'), await linksOf('worked')], [0, 0])
  for (const [id, owner] of [['plan', 'teacher'], ['lesson', 'teacher'], ['sams', 'sam'], ['lab', 'sam']]) assert.ok((await share(id, owner))._id, id)
  assert.equal((await w.stores.classes.findOne({ _id: row._id })).ending, undefined)
})

test('a link that is being made as its class is ended: made and gone again, or never made', { skip: mongoUnavailable() }, async (t) => {
  const world = await makeLinksWorld(t)
  const server = await world.server()
  let ended = false
  world.goesWithClass = () => ended
  await world.db.collection('slates').updateOne({ _id: 'slate-1' }, { $set: { projectId: 'p1' } })
  world.whileKeeping = () => { ended = true } // (after its plan was allowed, before its address stands)
  await assert.rejects(server.links.share(person('owner'), await world.slate()), { status: 409, code: 'read_only' })
  assert.equal(await world.db.collection('sharedLinks').countDocuments({ on: true }), 0)
  assert.match(readFileSync(new URL('../web/app/server/shared-links/meteor.js', import.meta.url), 'utf8'), /goesWithClass: async \(board\) => \(await import\('\.\.\/roster\/meteor'\)\)\.rosters\.goesWithEndedClass\(board\._id\)/)
})

test('a class with no course, and an end that stops before the links: asked again, they stop', async () => {
  const { w, row } = await withCourse()
  await w.stores.projects.updateOne({ _id: row.projectId }, { $unset: { course: '' } })
  let stops = 1
  const kept = w.io.endLinksOn
  w.io.endLinksOn = async (ids) => { if (stops) { stops -= 1; throw new Error('the server stopped') } return kept(ids) }
  await assert.rejects(end(w), /the server stopped/)
  assert.ok((await w.stores.classes.findOne({ _id: row._id })).ending, 'it is not said to be over')
  await w.svc.endClass({ kind: 'person', userId: 'teacher' }, { classId: row._id })
  assert.deepEqual(w.linksEnded, Array(2).fill(['copy', 'hers', 'talk', 'thrown', 'worked']), 'as its slates leave and once more at last; the teacher\'s lesson, map and plan stay theirs, and Sam\'s two stay Sam\'s')
  assert.equal((await w.stores.classes.findOne({ _id: row._id })).ending, undefined)
  assert.match(readFileSync(new URL('../web/app/server/roster/meteor.js', import.meta.url), 'utf8'), /endLinksOn: \(slateIds\) => sharedLinks\.endOn\(slateIds\)/)
})

test('a name added to a class that is ending or has ended is refused in plain words, and nothing of it stays', async () => {
  const w = await setup()
  const real = w.stores.projectAccess.deleteOne
  w.stores.projectAccess.deleteOne = async () => { throw new Error('stopped') }
  await assert.rejects(end(w), /stopped/)
  w.stores.projectAccess.deleteOne = real
  const refused = (error) => error.status === 403 && error.code === 'class_ended' && error.message === 'This class has ended. Nobody can be added to it.'
  await assert.rejects(w.svc.addStudents(me, w.made.classId, { namesText: 'Sam Ortiz' }), refused)
  await w.svc.sweep()
  await assert.rejects(w.svc.addStudents(me, w.made.classId, { namesText: 'Sam Ortiz' }), refused)
  assert.equal(await w.stores.identities.countDocuments({ first: 'Sam' }), 0)
})
