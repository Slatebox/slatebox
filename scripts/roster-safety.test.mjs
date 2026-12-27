// A roster that comes incomplete removes nobody (server/roster), end to end on in-memory stores with the sample school:
// Biology (Jordan t1, Min a1 beside them, Maya u1 and Noah u2) and Science 7 (Ada t2, Zoe u3, Liam u4).
import test from 'node:test'
import assert from 'node:assert/strict'
import { ADMIN, DAY, HOUR, away, big, feedWorld, has, rosterOf } from './fixtures/roster/school.mjs'
import { ENROLLMENTS, csv, sampleZip } from './fixtures/roster/oneroster-sample.mjs'
import { memoryCollection } from './fixtures/roster/memory-store.mjs'
import { createStudentRemoval } from '../web/app/server/roster/student-removal.mjs'

const all = ['t1', 'a1', 'u1', 'u2', 't2', 'u3', 'u4']

test('a list that did not come whole removes nobody, whichever list it is', async () => {
  const cut = {
    'no enrollments': { enrollments: () => false },
    'two enrollments': { enrollments: (e, i) => i < 2 },
    'no classes': { classes: () => false },
    'one class': { classes: (c, i) => i < 1 },
    'two people': { users: (u, i) => i < 2 },
    'no people': { users: () => false },
    'no terms, courses or schools': { terms: () => false, courses: () => false, orgs: () => false },
  }
  for (const [name, keep] of Object.entries(cut)) {
    const w = await feedWorld()
    const before = await w.picture()
    const out = await w.sync(rosterOf(keep, { skipped: 1 }))
    assert.equal(out.ok, true, name)
    assert.deepEqual(await away(w, all), [], name)
    assert.deepEqual(await w.picture(), before, `${name}: names, teachers, terms and schools stay`)
    const connection = await w.connection()
    assert.equal(connection.lastError, 'roster_partial')
    assert.deepEqual([connection.lastOkAt, connection.lastFullSyncAt], [w.first, w.first], `${name}: the next read starts from the last whole one`)
  }
})

test('a list that did not come whole still adds: a new student, and a new teacher the roster names', async () => {
  const w = await feedWorld()
  const more = rosterOf({}, { skipped: 1 })
  more.users.push({ externalId: 'u5', role: 'student', first: 'Ivy', last: 'Stone', email: null, grades: ['09'], orgIds: ['s2'], status: 'active' })
  more.enrollments.push({ externalId: 'e50', classId: 'k-bio-3', userId: 'u5', role: 'student', primary: false, status: 'active' })
  await w.sync(more)
  assert.equal(await has(w, 'k-bio-3', 'u5'), 'viewer')
  // the aide alone is listed: Jordan stays the teacher, and Min stays beside them
  await w.sync(rosterOf({ enrollments: (e) => e.classId !== 'k-bio-3' || e.userId === 'a1' }, { skipped: 1 }))
  const bio = await w.stores.classes.findOne({ externalId: 'k-bio-3' })
  assert.deepEqual([bio.primaryTeacherId, bio.coTeacherIds], ['t1', ['a1']])
})


const accountOf = async (w, externalId) => (await w.stores.identities.findOne({ externalId })).userId
const bioOf = (w) => w.stores.classes.findOne({ externalId: 'k-bio-3' })
const setRole = async (w, externalId, role) => w.stores.projectAccess.updateOne({ projectId: (await bioOf(w)).projectId, userId: await accountOf(w, externalId) }, { $set: { role, grantedBy: 'someone' } })
const noBio = () => rosterOf({ classes: (c) => c.externalId !== 'k-bio-3' })

test('a class that closes and opens again: everyone on its list has their place back, with the role they had', async () => {
  const w = await feedWorld()
  await setRole(w, 'a1', 'manager')
  await setRole(w, 'u2', 'commenter')
  await w.leave(noBio())
  assert.deepEqual([await has(w, 'k-bio-3', 'a1'), await has(w, 'k-bio-3', 'u1')], [null, null])
  await w.sync(rosterOf())
  assert.deepEqual([await has(w, 'k-bio-3', 't1'), await has(w, 'k-bio-3', 'a1'), await has(w, 'k-bio-3', 'u1'), await has(w, 'k-bio-3', 'u2')], ['owner', 'manager', 'viewer', 'commenter'])
  assert.equal((await bioOf(w)).seating, undefined)
  assert.deepEqual((await bioOf(w)).formerRoles, [])
})

test('a co-teacher off the roster and on again is a manager again; one whose place was taken away by hand is not', async () => {
  const w = await feedWorld()
  const without = () => rosterOf({ enrollments: (e) => e.userId !== 'a1' })
  await setRole(w, 'a1', 'manager')
  await w.sync(without())
  assert.equal(await has(w, 'k-bio-3', 'a1'), null)
  await w.sync(rosterOf())
  assert.equal(await has(w, 'k-bio-3', 'a1'), 'manager')
  // the teacher takes the place away, then they leave and return: the roster's own place, no more
  await w.stores.projectAccess.deleteOne({ projectId: (await bioOf(w)).projectId, userId: await accountOf(w, 'a1') })
  await w.sync(without())
  await w.sync(rosterOf())
  assert.equal(await has(w, 'k-bio-3', 'a1'), 'editor')
})

test('a student who leaves a class and returns finds their work where it was', async () => {
  const w = await feedWorld()
  const { projectId, orgId } = await bioOf(w)
  const [maya, noah] = [await accountOf(w, 'u1'), await accountOf(w, 'u2')]
  for (const _id of ['folder', 'gone']) await w.stores.projects.insertOne({ _id, rootId: projectId, parentId: projectId, depth: 1, orgId })
  for (const [_id, userId, where] of [['a', maya, projectId], ['b', maya, 'folder'], ['c', maya, 'gone'], ['d', maya, 'elsewhere'], ['e', noah, 'folder']]) await w.stores.slates.insertOne({ _id, userId, projectId: where, options: {} })
  const where = async () => Object.fromEntries((await w.stores.slates.find({}).toArray()).map((slate) => [slate._id, slate.projectId]))
  await w.sync(rosterOf({ enrollments: (e) => e.userId !== 'u1', users: (u) => u.externalId !== 'u1' }))
  const aside = (await w.stores.projects.findOne({ name: 'Left the class' }))._id
  assert.deepEqual(await where(), { a: aside, b: aside, c: aside, d: 'elsewhere', e: 'folder' })
  await w.stores.projects.deleteOne({ _id: 'gone' })
  await w.sync(rosterOf())
  assert.deepEqual(await where(), { a: projectId, b: 'folder', c: projectId, d: 'elsewhere', e: 'folder' })
  assert.ok((await w.stores.slates.find({}).toArray()).every((slate) => slate.leftFrom === undefined))
})

const LAST_YEAR = { 'academicSessions.csv': csv([
  ['sourcedId', 'status', 'dateLastModified', 'title', 'type', 'startDate', 'endDate', 'parentSourcedId', 'schoolYear'],
  ['y27', 'active', '', '2025-2026', 'schoolYear', '2025-08-20', '2026-06-10', '', '2026'],
  ['fall', 'active', '', 'Fall 2025', 'semester', '2025-08-20', '2026-01-15', 'y27', '2026'],
]) }

test('a class whose term is current again is open again, each person with the role they had', async () => {
  for (const hours of [1, 6, 24 * 20]) {
    const w = await feedWorld()
    await setRole(w, 'a1', 'manager')
    await w.stores.classes.updateMany({}, { $set: { term: { externalId: 'fall', title: 'Fall 2025', start: '2025-08-20', end: '2026-01-15' } } })
    await w.sweeps(hours)
    assert.deepEqual([(await bioOf(w)).readOnly, await has(w, 'k-bio-3', 'a1'), (await w.stores.projects.findOne({ _id: (await bioOf(w)).projectId })).lastTerm], [true, 'commenter', true])
    const more = rosterOf()
    more.users.push({ externalId: 'u5', role: 'student', first: 'Ivy', last: 'Stone', email: null, grades: ['09'], orgIds: ['s2'], status: 'active' })
    more.enrollments.push({ externalId: 'e50', classId: 'k-bio-3', userId: 'u5', role: 'student', primary: false, status: 'active' })
    await w.sync(more)
    const bio = await bioOf(w)
    assert.deepEqual([bio.readOnly, bio.readOnlyAt, await has(w, 'k-bio-3', 'a1'), await has(w, 'k-bio-3', 'u5')], [undefined, undefined, 'manager', 'viewer'])
    assert.equal((await w.stores.projects.findOne({ _id: bio.projectId })).lastTerm, undefined)
    await w.sweeps(3, DAY)
    assert.deepEqual([await has(w, 'k-bio-3', 'a1'), w.deleted.projects], ['manager', []])
  }
})

test('someone listed again in last term\'s class may open it and change nothing, until the term is current', async () => {
  const w = await feedWorld({ first: rosterOf({}, {}, { overrides: LAST_YEAR }) })
  await w.sweeps(1)
  const past = (keep) => rosterOf(keep, {}, { overrides: LAST_YEAR })
  await w.leave(past({ classes: (c) => c.externalId !== 'k-bio-3' }))
  await w.sync(past())
  assert.deepEqual([(await bioOf(w)).readOnly, await has(w, 'k-bio-3', 'a1'), await has(w, 'k-bio-3', 'u1')], [true, 'commenter', 'viewer'])
  await w.sync(rosterOf())
  assert.deepEqual([(await bioOf(w)).readOnly, await has(w, 'k-bio-3', 'a1')], [undefined, 'editor'])
})

test('a student who is deleted leaves no trace of the role they had', async () => {
  const w = await feedWorld()
  await w.sync(rosterOf({ enrollments: (e) => e.userId !== 'u1', users: (u) => u.externalId !== 'u1' }))
  assert.deepEqual((await bioOf(w)).formerRoles, [{ externalId: 'u1', role: 'viewer', as: 'student' }])
  assert.equal((await bioOf(w)).left.length, 1)
  await w.service.deleteStudent(ADMIN, w.connectionId, 'u1')
  assert.deepEqual([(await bioOf(w)).formerRoles, (await bioOf(w)).left], [[], []])
})

/** The feed school as a district ClassLink lists (tenant-1), others beside it, and one hour of ClassLink's lists. */
async function listed(others = ['tenant-2', 'tenant-3']) {
  const w = await feedWorld()
  await w.stores.connections.updateOne({ _id: w.connectionId }, { $set: { source: 'classlink', districtId: 'tenant-1' } })
  await w.stores.identities.updateMany({}, { $set: { source: 'classlink', districtId: 'tenant-1' } })
  w.io.readers.classlink = () => w.io.readers.oneroster()
  /** hours of the vendor's list, one an hour */
  w.lists = async (ids, hours = 1) => {
    for (let i = 0; i < hours; i += 1) {
      w.tick(HOUR)
      for (const districtId of ids) await w.service.upsertVendorDistrict({ source: 'classlink', districtId, name: districtId })
      await w.service.vendorDropped({ source: 'classlink', keep: ids })
    }
  }
  w.connected = async () => (await w.stores.connections.find({ status: { $ne: 'disconnected' } }).toArray()).map((row) => row.districtId).sort()
  await w.lists(['tenant-1', ...others])
  return w
}

test('a vendor\'s list without a district disconnects it only after three days of them', async () => {
  const w = await listed()
  await w.lists(['tenant-2', 'tenant-3'], 70)
  assert.equal((await w.connection()).status, 'active')
  await w.lists(['tenant-1', 'tenant-2', 'tenant-3'])
  assert.equal((await w.connection()).missingSince, undefined)
  await w.lists(['tenant-2', 'tenant-3'], 71)
  assert.deepEqual([(await w.connection()).status, await away(w, all)], ['active', []], 'counted again from the start')
  await w.lists(['tenant-2', 'tenant-3'], 2)
  assert.equal((await w.connection()).status, 'disconnected')
})

test('an empty or short list of districts disconnects nobody until the server\'s administrator confirms exactly those', async () => {
  const names = Array.from({ length: 12 }, (_, i) => `tenant-${i + 2}`)
  for (const [short, count] of [[[], 13], [names.slice(0, 9), 4]]) {
    const w = await listed(names)
    await w.lists(short, 24 * 2)
    assert.deepEqual(await w.service.missingDistricts(ADMIN), [], 'not for two days')
    await w.lists(short, 24 * 4)
    assert.equal((await w.connected()).length, 13)
    assert.deepEqual(await away(w, all), [])
    assert.ok(w.logged.some((line) => /they wait for this server's administrator/.test(line)))
    const [one] = await w.service.missingDistricts(ADMIN)
    assert.deepEqual([one.source, one.count, one.of, one.names.length], ['classlink', count, 13, count])
    const someone = { kind: 'person', userId: await accountOf(w, 't1') }
    assert.deepEqual(await w.service.missingDistricts(someone), [])
    await assert.rejects(w.service.confirmDistricts(someone, 'classlink', one.key), (e) => e.status === 404)
    await assert.rejects(w.service.confirmDistricts(ADMIN, 'classlink', 'other'), (e) => e.code === 'roster_changed')
    if (!short.length) {
      // back on the list: nothing waits, nobody was out
      await w.lists(['tenant-1', ...names])
      assert.deepEqual(await w.service.missingDistricts(ADMIN), [])
    } else {
      assert.deepEqual(await w.service.confirmDistricts(ADMIN, 'classlink', one.key), { disconnected: 4 })
      assert.deepEqual(await w.connected(), [...short].sort())
      await w.lists(['tenant-1', ...short])
      assert.equal((await w.connection()).status, 'active', 'listed again, connected again')
    }
  }
})

test('a district its vendor lists again is connected again, with everyone in it; one its admin disconnected stays disconnected', async () => {
  const w = await listed()
  await w.lists(['tenant-2', 'tenant-3'], 80)
  assert.equal((await w.connection()).status, 'disconnected')
  assert.equal((await away(w, all)).length > 4, true)
  await w.lists(['tenant-1', 'tenant-2'])
  assert.equal((await w.connection()).status, 'active')
  assert.equal((await w.service.dueForSync()).some((row) => row._id === w.connectionId), true)
  assert.equal((await w.sync(rosterOf())).ok, true)
  assert.deepEqual(await away(w, all), [])
  await w.sweeps(33, DAY)
  assert.deepEqual(w.deleted, { accounts: [], projects: [] })
  await w.service.disconnect(ADMIN, w.connectionId)
  await w.lists(['tenant-1', 'tenant-2'], 3)
  assert.equal((await w.connection()).status, 'disconnected')
})

test('a district listed again lets back in an account its disconnect archived, also when the delete that followed stopped; not one the school is deleting', async () => {
  const w = await listed()
  await w.lists(['tenant-2', 'tenant-3'], 80)
  assert.equal((await w.connection()).status, 'disconnected')
  const account = async (externalId) => (await w.stores.identities.findOne({ externalId })).userId
  const [u1, u2] = [await account('u1'), await account('u2')]
  // u1: archived by the disconnect, then a delete of theirs stopped partway; u2: not archived, being deleted by the school
  await w.stores.users.updateOne({ _id: u1 }, { $set: { 'classroom.deletingAt': new Date(0) } })
  await w.stores.users.updateOne({ _id: u2 }, { $set: { 'classroom.deletingAt': new Date(0) }, $unset: { 'classroom.archivedAt': '' } })
  await w.lists(['tenant-1', 'tenant-2'])
  assert.equal((await w.connection()).status, 'active')
  const u1Row = (await w.stores.users.findOne({ _id: u1 })).classroom
  assert.equal(u1Row.archivedAt, undefined)
  assert.equal(u1Row.deletingAt, undefined, 'signs in again')
  assert.ok((await w.stores.users.findOne({ _id: u2 })).classroom.deletingAt, 'still being deleted')
})

for (const how of ['the 30-day delete', 'the Delete button'])
  test(`a student whose delete (${how}) stopped partway: signed out until the roster lists them again, then back in`, async () => {
    const w = await feedWorld()
    const users = w.stores.users
    const none = async () => {}
    let fail = true
    w.io.deleteAccount = createStudentRemoval({
      findUser: (_id) => users.findOne({ _id }), removeIntegrationsOfAccount: none, releaseUploadsOfSlates: none, removeSuggestionsOfSlates: none,
      deleteSlatesForGood: none, removeSnapshots: none, personGone: none, purgeTrashOf: none, removeMessages: none, removePersonalData: none,
      removeAccountRows: async () => { if (fail) throw new Error('database away') }, forgetGrowthOf: none, removeAttempts: none, eraseCertificatesOf: none,
      removeUploadsOfAccount: none, markTouchedBy: none, removeUser: (_id) => users.deleteOne({ _id }), stopSignIn: (_id) => users.updateOne({ _id }, { $set: { 'classroom.deletingAt': new Date(w.at()) } }),
    })
    const id = (await w.stores.identities.findOne({ externalId: 'u1' })).userId
    const out = rosterOf({ users: (u) => u.externalId !== 'u1', enrollments: (e) => e.userId !== 'u1' })
    if (how === 'the 30-day delete') {
      await w.leave(out)
      for (let day = 0; day < 32; day += 1) { w.tick(DAY); await w.sync(out); await w.service.sweep() }
    } else await assert.rejects(w.service.deleteStudent(ADMIN, w.connectionId, 'u1'), { code: 'try_again' })
    assert.ok((await users.findOne({ _id: id })).classroom.deletingAt, 'stopped partway: signs in no more')
    await w.sync(rosterOf())
    const back = await users.findOne({ _id: id })
    if (how === 'the 30-day delete') {
      assert.equal(back.classroom.deletingAt, undefined, 'listed again: signs in again')
      assert.equal(back.classroom.archivedAt, undefined)
    } else assert.ok(back.classroom.deletingAt, 'the school deletes them: a sync does not undo that')
    fail = false
    await w.sweeps(48)
  })

// ---------- a list that calls itself whole and is not ----------

/** The people of the sample school, without these. */
const without = (...ids) => rosterOf({ enrollments: (e) => !ids.includes(e.userId), users: (u) => !ids.includes(u.externalId) })
const gone = (w) => w.stores.identities.find({ archivedAt: { $exists: true } }).toArray().then((rows) => rows.filter((row) => row.archivedAt).map((row) => row.externalId).sort())

test('a sync that would end too many places ends none, says so, and does not finish it the next time', async () => {
  const short = {
    'no enrollments': rosterOf({ enrollments: () => false }),
    'no classes and no enrollments': rosterOf({ classes: () => false, enrollments: () => false }),
    'nothing at all': rosterOf({ classes: () => false, enrollments: () => false, users: () => false, orgs: () => false, terms: () => false }),
    'two enrollments of nine': rosterOf({ enrollments: (e, i) => i < 2 }),
    'two people of nine': rosterOf({ users: (u, i) => i < 2 }),
    'no people': rosterOf({ users: () => false }),
    'a school with none left': rosterOf({ classes: (c) => c.externalId !== 'k-sci7-1' }),
    'every term over': rosterOf({}, {}, { overrides: LAST_YEAR }),
    'marked deleted, all of it': { ...rosterOf(), mode: 'delta', enrollments: rosterOf().enrollments.map((e) => ({ ...e, status: 'tobedeleted' })) },
  }
  for (const [name, roster] of Object.entries(short)) {
    const w = await feedWorld()
    for (let day = 0; day < 3; day += 1) {
      const out = await w.sync(structuredClone(roster), { after: DAY })
      assert.deepEqual([out.ok, out.error], [false, 'roster_stopped'], `${name}, day ${day}`)
      await w.service.sweep()
      assert.deepEqual([await away(w, all), await gone(w)], [[], []], `${name}, day ${day}`)
    }
    const connection = await w.connection()
    assert.deepEqual([connection.lastOkAt, connection.lastFullSyncAt, connection.lastError], [w.first, w.first, 'roster_stopped'], name)
    assert.deepEqual([connection.stopped.at, connection.stopped.readAt], [new Date(w.first.valueOf() + DAY), new Date(w.at())], `${name}: since when, and the last read that said so`)
    const [row] = (await w.service.status(ADMIN)).connections
    assert.ok(row.stopped.people > 0 && row.stopped.people <= row.stopped.of, name)
    assert.ok(w.logged.some((line) => /waits for whoever oversees/.test(line)), name)
    await w.sweeps(33, DAY)
    assert.deepEqual(w.deleted, { accounts: [], projects: [] }, name)
    // the roster is right again: nothing waits, nobody was out
    assert.equal((await w.sync(rosterOf())).ok, true, name)
    assert.deepEqual([(await w.connection()).stopped, await away(w, all)], [undefined, []], name)
    assert.equal(await w.stores.classes.countDocuments({ leaving: { $exists: true } }) + await w.stores.identities.countDocuments({ leaving: { $exists: true } }), 0, name)
  }
})

test('the card on the Classes page says how many people and which classes', async () => {
  const w = await feedWorld()
  await w.sync(rosterOf({ classes: (c) => c.externalId !== 'k-bio-3' }))
  const [{ stopped }] = (await w.service.status(ADMIN)).connections
  assert.deepEqual([stopped.people, stopped.of, stopped.classCount, stopped.classes], [4, 8, 1, [{ name: 'Biology 1 · P3 · Fall 2026', people: 4 }]])
})

test('new people and new classes still come in while a removal waits', async () => {
  const w = await feedWorld()
  const roster = rosterOf({ enrollments: (e) => e.classId !== 'k-sci7-1' })
  roster.users.push({ externalId: 'u5', role: 'student', first: 'Ivy', last: 'Stone', email: null, grades: ['09'], orgIds: ['s2'], status: 'active' })
  roster.classes.push({ externalId: 'k-new', title: 'Chemistry', courseId: null, schoolId: 's2', termIds: ['fall'], period: '5', status: 'active' })
  for (const [i, [classId, userId, role]] of [['k-bio-3', 'u5', 'student'], ['k-new', 't1', 'teacher'], ['k-new', 'u5', 'student']].entries()) roster.enrollments.push({ externalId: `n${i}`, classId, userId, role, primary: role === 'teacher', status: 'active' })
  assert.equal((await w.sync(roster)).error, 'roster_stopped')
  assert.deepEqual([await away(w, all), await has(w, 'k-bio-3', 'u5'), await has(w, 'k-new', 'u5'), await has(w, 'k-new', 't1')], [[], 'viewer', 'viewer', 'owner'])
})

test('few people out at once is an ordinary sync: one of a class of three, three of a school, and a quarter of a big one', async () => {
  const one = await feedWorld()
  assert.equal((await one.sync(without('u3'))).ok, true)
  assert.deepEqual(await away(one, all), ['u3'])
  const three = await feedWorld()
  assert.equal((await three.sync(without('a1', 'u1', 'u3'))).ok, true)
  assert.deepEqual((await away(three, all)).sort(), ['a1', 'u1', 'u3'])
  const cut = (roster, ids) => ({ ...roster, users: roster.users.filter((u) => !ids.has(u.externalId)), enrollments: roster.enrollments.filter((e) => !ids.has(e.userId)) })
  // 60 students in three classes of 20 (21 with the teacher): five of one class leave, then six more of the next
  const some = (from, n) => new Set(Array.from({ length: n }, (_, i) => `b${from + i}`))
  const w = await feedWorld({ first: big(60, 20) })
  assert.equal((await w.sync(cut(big(60, 20), some(0, 5)))).ok, true)
  assert.equal((await w.sync(cut(big(60, 20), new Set([...some(0, 5), ...some(20, 6)])))).error, 'roster_stopped')
  assert.equal(await w.stores.identities.countDocuments({ leaving: { $exists: true } }), 6)
})

test('a student who changes class inside the school does not count as leaving it', async () => {
  const w = await feedWorld({ first: big(40, 4) })
  const next = big(40, 4)
  // one of each class of four moves on to the next class
  for (const e of next.enrollments) if (e.role === 'student' && /^be\d*0$/.test(e.externalId)) e.classId = `bk${(Number(e.classId.slice(2)) + 1) % 10}`
  assert.equal((await w.sync(next)).ok, true)
})

test('a confirmed end of term is done at once, exactly as it was shown, and its people are deleted 30 days later', async () => {
  const w = await feedWorld()
  await w.sync(rosterOf({ classes: (c) => c.externalId !== 'k-bio-3' }))
  const { key } = (await w.connection()).stopped
  await assert.rejects(w.service.confirmRemoval({ kind: 'person', userId: await accountOf(w, 't1') }, w.connectionId, key), (e) => e.status === 404)
  await assert.rejects(w.service.confirmRemoval(ADMIN, w.connectionId, 'another'), (e) => e.code === 'roster_changed')
  assert.deepEqual(await away(w, all), [])
  const view = await w.service.confirmRemoval(ADMIN, w.connectionId, key)
  assert.equal(view.stopped, undefined)
  assert.deepEqual([await away(w, all), await gone(w)], [['a1', 'u1', 'u2'], ['a1', 't1', 'u1', 'u2']])
  await assert.rejects(w.service.confirmRemoval(ADMIN, w.connectionId, key), (e) => e.code === 'nothing_waits')
  const connection = await w.connection()
  assert.deepEqual([connection.lastError, connection.lastOkAt], [null, new Date(w.first.valueOf() + HOUR)])
  // the roster goes on saying so: nothing more to do, and nothing to ask
  const same = () => rosterOf({ classes: (c) => c.externalId !== 'k-bio-3' })
  assert.deepEqual([(await w.sync(same())).ok, (await w.sync(same())).changes], [true, 0])
  await w.sweeps(28, DAY)
  assert.deepEqual(w.deleted, { accounts: [], projects: [] })
  await w.sweeps(3, DAY)
  assert.deepEqual([w.deleted.accounts.length, w.deleted.projects.length], [2, 1])
})

test('a confirmation is for the change that was shown, never for a bigger one', async () => {
  const w = await feedWorld()
  await w.sync(rosterOf({ classes: (c) => c.externalId !== 'k-bio-3' }))
  const { key } = (await w.connection()).stopped
  await w.sync(rosterOf({ enrollments: () => false }))
  await assert.rejects(w.service.confirmRemoval(ADMIN, w.connectionId, key), (e) => e.code === 'roster_changed')
  assert.deepEqual(await away(w, all), [])
  // confirmed on Monday, and on Tuesday the rest is missing too: that stops again
  const v = await feedWorld()
  await v.sync(rosterOf({ classes: (c) => c.externalId !== 'k-bio-3' }))
  await v.service.confirmRemoval(ADMIN, v.connectionId, (await v.connection()).stopped.key)
  assert.equal((await v.sync(rosterOf({ enrollments: () => false }))).error, 'roster_stopped')
  assert.deepEqual(await away(v, ['t2', 'u3', 'u4']), [])
})

test('a held change of teacher or of term is done when it is confirmed', async () => {
  const w = await feedWorld()
  const past = rosterOf({}, {}, { overrides: LAST_YEAR })
  await w.sync(past)
  assert.equal((await bioOf(w)).term.end, '2027-01-15')
  await w.service.confirmRemoval(ADMIN, w.connectionId, (await w.connection()).stopped.key)
  assert.equal((await bioOf(w)).term.end, '2026-01-15')
  await w.service.sweep()
  assert.equal((await bioOf(w)).readOnly, true)
})

test('an uploaded file that would end too many places waits too, and is confirmed without uploading it again', async () => {
  const w = await feedWorld({ source: 'csv' })
  const empty = sampleZip({ overrides: { 'enrollments.csv': csv([['sourcedId', 'status', 'dateLastModified', 'classSourcedId', 'schoolSourcedId', 'userSourcedId', 'role', 'primary', 'beginDate', 'endDate']]) } })
  const out = await w.service.importCsv(ADMIN, { bytes: empty, connectionId: w.connectionId })
  assert.deepEqual([out.error, await away(w, all)], ['roster_stopped', []])
  await w.service.confirmRemoval(ADMIN, w.connectionId, (await w.connection()).stopped.key)
  // a teacher goes on owning the class they made; everyone else is out
  assert.deepEqual(await away(w, all), ['a1', 'u1', 'u2', 'u3', 'u4'])
})

test('disconnecting while a removal waits still ends every place, and nothing waits any more', async () => {
  const w = await feedWorld()
  await w.sync(rosterOf({ enrollments: () => false }))
  await w.service.disconnect(ADMIN, w.connectionId)
  assert.equal((await w.connection()).stopped, undefined)
  assert.deepEqual(await away(w, ['a1', 'u1', 'u2', 'u3', 'u4']), ['a1', 'u1', 'u2', 'u3', 'u4'])
  await w.sweeps(31, DAY)
  assert.equal(w.deleted.accounts.length, 4)
})

// ---------- the 30-day sweep ----------

const maya = () => without('u1')

test('someone a sync dropped is deleted only after a later whole sync says so too', async () => {
  const later = {
    'no sync since': [async () => {}, 0],
    'the next one failed': [(w) => w.sync(null), 0],
    'it did not come whole': [(w) => w.sync({ ...maya(), skipped: 1 }), 0],
    'a removal waits': [(w) => w.sync(rosterOf({ enrollments: () => false })), 0],
    'a whole one, then a failure': [async (w) => { await w.sync(maya()); await w.sync(null) }, 0],
    'a whole one': [(w) => w.sync(maya()), 1],
  }
  for (const [name, [next, deleted]] of Object.entries(later)) {
    const w = await feedWorld()
    assert.equal((await w.sync(maya())).ok, true, name)
    await next(w)
    await w.sweeps(33, DAY)
    assert.equal(w.deleted.accounts.length, deleted, name)
    assert.equal((await w.service.sweep()).waiting, deleted ? 0 : 1, name)
  }
})

test('a past-term class is deleted only after a later whole sync says its term is over', async () => {
  for (const says of [false, true]) {
    const w = await feedWorld({ first: rosterOf({}, {}, { overrides: LAST_YEAR }) })
    await w.sweeps(200, DAY)
    assert.ok((await bioOf(w)).deleteDueAt)
    if (says) await w.sync(rosterOf({}, {}, { overrides: LAST_YEAR }))
    await w.sweeps(31, DAY)
    assert.equal(w.deleted.projects.length, says ? 2 : 0)
  }
})

const card = async (w, who = ADMIN) => (await w.service.status(who)).connections[0]
test('an uploaded file deletes nobody until its admin confirms; then 30 days later, unless they are put back or listed again', async () => {
  const cut = (ids) => sampleZip({ overrides: { 'enrollments.csv': ENROLLMENTS.split('\r\n').filter((line) => !ids.some((id) => line.includes(`,${id},`))).join('\r\n') } })
  const upload = (w, bytes) => w.service.importCsv(ADMIN, { bytes, connectionId: w.connectionId })
  const w = await feedWorld({ source: 'csv' })
  assert.deepEqual([(await card(w)).waiting, (await card(w)).deleting], [undefined, undefined])
  assert.equal((await upload(w, cut(['u1']))).ok, true)
  const [waiting] = (await card(w)).waiting ?? []
  assert.deepEqual([waiting.on, waiting.peopleCount, waiting.people, waiting.classCount], [new Date(w.at()).toISOString(), 1, ['Maya R'], 0])
  await w.sweeps(60, DAY)
  assert.deepEqual([w.deleted.accounts, await away(w, all)], [[], ['u1']])
  await assert.rejects(w.service.confirmGone({ kind: 'person', userId: await accountOf(w, 't1') }, w.connectionId, waiting.key), (e) => e.status === 404)
  await assert.rejects(w.service.confirmGone(ADMIN, w.connectionId, 'other'), (e) => e.code === 'roster_changed')
  await w.service.confirmGone(ADMIN, w.connectionId, waiting.key)
  const [deleting] = (await card(w)).deleting ?? []
  assert.deepEqual([(await card(w)).waiting, deleting.on, deleting.people], [undefined, new Date(w.at() + 30 * DAY).toISOString(), ['Maya R']])
  await w.sweeps(29, DAY)
  assert.equal(w.deleted.accounts.length, 0)
  await w.service.putBack(ADMIN, w.connectionId, deleting.key)
  assert.deepEqual([await away(w, all), (await card(w)).deleting], [[], undefined])
  await w.sweeps(5, DAY)
  // left out again: a person put them back, so it waits; listed again, it is over; then an ordinary change
  assert.equal((await upload(w, cut(['u1']))).error, 'roster_stopped')
  assert.equal((await upload(w, sampleZip())).ok, true)
  assert.equal((await upload(w, cut(['u1']))).ok, true)
  await w.service.confirmGone(ADMIN, w.connectionId, (await card(w)).waiting[0].key)
  await w.sweeps(30, DAY)
  assert.equal(w.deleted.accounts.length, 1)
})

test('a student the school deletes, and a disconnected roster, go as they always do, whatever the last sync said', async () => {
  const w = await feedWorld()
  await w.sync(rosterOf({ enrollments: () => false }))
  await w.service.deleteStudent(ADMIN, w.connectionId, 'u1')
  assert.equal(w.deleted.accounts.length, 1)
  await w.sync(null)
  await w.service.disconnect(ADMIN, w.connectionId)
  await w.sweeps(31, DAY)
  assert.deepEqual([w.deleted.accounts.length, w.deleted.projects.length], [4, 2])
})

// ---------- who a complete-looking list may leave out by mistake ----------

test('a teacher with no class yet: one is an ordinary change and nothing of theirs is deleted; many at once wait', async () => {
  // Ada's class has another teacher for now, and she is on the roster with no class
  const w = await feedWorld()
  const unassigned = () => {
    const roster = rosterOf({ enrollments: (e) => e.userId !== 't2' })
    roster.enrollments.push({ externalId: 'e60', classId: 'k-sci7-1', userId: 't1', role: 'teacher', primary: true, status: 'active' })
    return roster
  }
  const ada = await accountOf(w, 't2')
  for (let day = 0; day < 3; day += 1) assert.equal((await w.sync(unassigned(), { after: DAY })).ok, true)
  assert.deepEqual(await away(w, ['t1', 'a1', 'u1', 'u2', 'u3', 'u4']), [])
  await w.sweeps(33, DAY)
  assert.ok(await w.stores.users.findOne({ _id: ada }), 'her account stays')
  assert.deepEqual(w.deleted, { accounts: [], projects: [] })
  // every teacher of a school of eleven classes without one: its classes wait for one (a class goes only when the roster
  // drops it), so nobody's place ends and nothing waits for a person
  const v = await feedWorld({ first: big(40, 4) })
  const none = big(40, 4)
  const classesBefore = v.stores.classes.all().map((row) => [row.externalId, row.primaryTeacherId])
  assert.equal((await v.sync({ ...none, enrollments: none.enrollments.filter((e) => !/^bte/.test(e.externalId)) })).ok, true)
  assert.deepEqual(v.stores.classes.all().filter((row) => row.archivedAt).map((row) => row.externalId), [])
  assert.deepEqual(v.stores.classes.all().map((row) => [row.externalId, row.primaryTeacherId]), classesBefore, 'each keeps the teacher it had')
})

test('a school admin needs no class, and goes on overseeing the roster through a list that is short', async () => {
  const w = await feedWorld()
  await w.stores.users.insertOne({ _id: 'the-admin', profile: {} })
  await w.stores.identities.updateOne({ externalId: 'adm' }, { $set: { userId: 'the-admin' } })
  await w.sync(rosterOf())
  assert.deepEqual((await w.connection()).adminUserIds, ['the-admin'])
  await w.sync(rosterOf({ users: (u) => u.role !== 'admin' }, { skipped: 1 }))
  await w.sync(rosterOf({ users: () => false }))
  assert.deepEqual((await w.connection()).adminUserIds, ['the-admin'])
  // the only one, off a list that calls itself whole: it waits for them
  assert.equal((await w.sync(rosterOf({ users: (u) => u.role !== 'admin' }))).error, 'roster_stopped')
  assert.deepEqual((await w.connection()).adminUserIds, ['the-admin'])
  await w.service.confirmRemoval({ kind: 'person', userId: 'the-admin' }, w.connectionId, (await w.connection()).stopped.key)
  assert.deepEqual((await w.connection()).adminUserIds, [])
})

test('the weeks between two terms, every class empty: nobody is out, nothing is deleted, and the next term goes on', async () => {
  const w = await feedWorld({ first: big(40, 4) })
  const empty = () => { const roster = big(40, 4); return { ...roster, enrollments: roster.enrollments.filter((e) => e.role !== 'student') } }
  for (let day = 0; day < 40; day += 1) {
    await w.sync(empty(), { after: DAY })
    await w.service.sweep()
  }
  assert.deepEqual([await w.stores.identities.countDocuments({ archivedAt: { $exists: true } }), w.deleted.accounts], [0, []])
  assert.equal((await w.sync(big(40, 4))).ok, true)
  assert.equal((await w.connection()).stopped, undefined)
})

test('a class keeps its teacher while a removal waits, and the one the roster names teaches beside them', async () => {
  const w = await feedWorld()
  const roster = rosterOf({ enrollments: (e) => e.role !== 'student' && e.classId === 'k-sci7-1' && e.userId !== 't2' })
  roster.enrollments.push({ externalId: 'e70', classId: 'k-bio-3', userId: 't2', role: 'teacher', primary: true, status: 'active' })
  assert.equal((await w.sync(roster)).error, 'roster_stopped')
  const bio = await bioOf(w)
  assert.deepEqual([bio.primaryTeacherId, bio.coTeacherIds, await has(w, 'k-bio-3', 't1')], ['t1', ['a1', 't2'], 'owner'])
  await w.service.confirmRemoval(ADMIN, w.connectionId, (await w.connection()).stopped.key)
  assert.deepEqual([(await bioOf(w)).primaryTeacherId, (await bioOf(w)).coTeacherIds], ['t2', []])
})

test('a student a teacher takes out of a class they typed is deleted 30 days later, with no sync to wait for', async () => {
  const w = await feedWorld()
  const teacher = { kind: 'person', userId: 'typing-teacher' }
  await w.stores.users.insertOne({ _id: teacher.userId, profile: { firstName: 'Sam' }, emails: [{ address: 'sam@example.test', verified: true }] })
  const made = await w.service.createClass(teacher, { name: 'Chem', namesText: 'Lee Park\nKim Doe', ages: '13+' })
  const row = await w.stores.classes.findOne({ _id: made.classId })
  await w.service.removeStudent(teacher, made.classId, row.studentIds[0])
  await w.sweeps(29, DAY)
  const kept = w.deleted.accounts.length
  await w.sweeps(2, DAY)
  assert.deepEqual([kept, w.deleted.accounts.length], [0, 1])
})

test('a class whose roster names no school is no school of its own: closing it is an ordinary change, emptying the roster is not', async () => {
  const noSchool = (keep) => { const roster = rosterOf({ enrollments: (e) => !['u3', 'u4'].includes(e.userId), ...keep }); return { ...roster, classes: roster.classes.map((c) => ({ ...c, schoolId: null })) } }
  const w = await feedWorld({ first: noSchool() })
  assert.equal((await w.sync(noSchool({ classes: (c) => c.externalId !== 'k-sci7-1' }))).ok, true)
  assert.equal((await w.sync(noSchool({ classes: () => false }))).error, 'roster_stopped')
})

test('a class closed long ago keeps 30 days from the day its dates first make it due; dates put right start them again', async () => {
  const w = await feedWorld({ source: 'csv' })
  // closed since January, kept a year by its own dates
  await w.stores.connections.updateMany({}, { $set: { terms: [] } })
  await w.stores.classes.updateMany({}, { $set: { term: { externalId: 'fall', title: 'Fall 2025', start: '2025-08-20', end: '2026-01-15' } } })
  await w.sweeps(60, DAY)
  const dates = (end) => w.stores.classes.updateMany({}, { $set: { 'term.end': end } })
  for (let i = 0; i < 2; i += 1) {
    await dates('2024-01-15')
    await w.sweeps(29, DAY)
    assert.ok((await bioOf(w)).deleteDueAt, `time ${i + 1}`)
    assert.deepEqual(w.deleted.projects, [], `time ${i + 1}`)
    await dates('2026-01-15')
    await w.sweeps(1, DAY)
    assert.equal((await bioOf(w)).deleteDueAt, undefined)
  }
  await dates('2024-01-15')
  await w.sweeps(1, DAY)
  await w.sweeps(60, DAY)
  assert.equal(w.deleted.projects.length, 0)
  const [waiting] = (await card(w)).waiting ?? []
  assert.equal(waiting.classCount, 2, 'an uploaded file waits for its admin')
  await w.service.confirmGone(ADMIN, w.connectionId, waiting.key)
  await w.sweeps(30, DAY)
  assert.equal(w.deleted.projects.length, 2)
})

test('a sweep that stops while it closes a class is finished by the next one', async () => {
  for (const at of ['projectAccess.updateMany', 'projects.updateOne']) {
    const w = await feedWorld()
    await setRole(w, 'a1', 'manager')
    await w.stores.classes.updateMany({}, { $set: { term: { externalId: 'fall', title: 'Fall 2025', start: '2025-08-20', end: '2026-08-30' } } })
    const [store, method] = at.split('.')
    const real = w.stores[store][method]
    w.stores[store][method] = async () => { throw new Error('lost connection') }
    assert.equal((await w.service.sweep()).failed, 1, at)
    w.stores[store][method] = real
    const { projectId } = await bioOf(w)
    await w.service.sweep()
    assert.deepEqual([(await w.stores.projects.findOne({ _id: projectId })).lastTerm, await has(w, 'k-bio-3', 'a1')], [true, 'commenter'], at)
    await w.sync(rosterOf())
    assert.equal(await has(w, 'k-bio-3', 'a1'), 'manager', at)
  }
})

test('what waits goes on waiting when only some of it comes back, however little is left', async () => {
  const left = {
    'one person of a class that was to go': [{ classes: (c) => c.externalId !== 'k-bio-3' }, { enrollments: (e) => e.userId !== 'u1', users: (u) => u.externalId !== 'u1' }],
    'one of five people': [{ enrollments: (e) => !['u1', 'u2', 'u3', 'u4', 'a1'].includes(e.userId) }, { enrollments: (e) => e.userId !== 'u3' }],
  }
  for (const [name, [first, then]] of Object.entries(left)) {
    const w = await feedWorld()
    assert.equal((await w.sync(rosterOf(first))).error, 'roster_stopped', name)
    for (let day = 0; day < 3; day += 1) assert.equal((await w.sync(rosterOf(then), { after: DAY })).error, 'roster_stopped', name)
    const { stopped } = await w.connection()
    assert.deepEqual([stopped.people, await away(w, all)], [1, []], name)
    await w.service.confirmRemoval(ADMIN, w.connectionId, stopped.key)
    assert.equal((await away(w, all)).length, 1, name)
    assert.equal((await w.sync(rosterOf(then))).ok, true, name)
  }
})

// ---------- gone before anyone was asked ----------

const EMPTY = rosterOf({ enrollments: () => false, classes: () => false, users: () => false })
/** What an earlier version left: everyone archived by one empty list, their access gone with the role they had, nothing said of who decided. */
async function emptiedBefore(w) {
  const when = new Date(w.at())
  for (const row of await w.stores.classes.find({}).toArray()) {
    const { orgId } = row
    for (const user of await w.stores.users.find({}).toArray()) if (user._id !== row.teacherUserId && user.teams?.some((t) => t.orgId === orgId)) await w.stores.users.updateOne({ _id: user._id }, { $set: { teams: user.teams.map((t) => (t.orgId === orgId ? { ...t, disabled: true } : t)) } })
    for (const access of await w.stores.projectAccess.find({ projectId: row.projectId }).toArray()) await w.stores.projectAccess.deleteOne({ _id: access._id })
  }
  await w.stores.classes.updateMany({}, { $set: { archivedAt: when } })
  await w.stores.identities.updateMany({}, { $set: { archivedAt: when } })
  await w.stores.users.updateMany({ 'classroom.student': true }, { $set: { 'classroom.archivedAt': when } })
  await w.stores.connections.updateMany({}, { $set: { lastFullSyncAt: when, lastOkAt: when, lastRunAt: when, adminUserIds: [] } })
}

test('people and classes archived with no word of who said so are never deleted by a sync, and can be put back or confirmed', async () => {
  for (const source of [null, 'csv']) {
    const w = await feedWorld({ source })
    await emptiedBefore(w)
    for (let day = 0; day < 60; day += 1) {
      if (source) w.tick(DAY)
      else assert.equal((await w.sync(EMPTY, { after: DAY })).ok, true)
      await w.service.sweep()
    }
    assert.deepEqual([w.deleted.accounts, w.deleted.projects], [[], []], 'an empty list proves nothing')
    const [waiting] = (await card(w)).waiting ?? []
    assert.deepEqual([waiting.classCount, (await away(w, all)).length], [2, all.length - 2])
    await w.service.putBack(ADMIN, w.connectionId, waiting.key)
    assert.deepEqual([await away(w, all), (await card(w)).waiting], [[], undefined])
    assert.equal(await has(w, 'k-bio-3', 'a1'), 'editor')
    if (source) continue
    // the same empty list takes nobody out again
    assert.equal((await w.sync(EMPTY)).error, 'roster_stopped')
    assert.deepEqual(await away(w, all), [])
    assert.equal((await w.sync(rosterOf())).ok, true)
    assert.equal((await card(w)).stopped, undefined)
  }
  const sure = await feedWorld()
  await emptiedBefore(sure)
  await sure.service.confirmGone(ADMIN, sure.connectionId, (await card(sure)).waiting[0].key)
  await sure.sweeps(29, DAY)
  assert.deepEqual([sure.deleted.accounts, sure.deleted.projects], [[], []])
  await sure.sweeps(1, DAY)
  assert.deepEqual([sure.deleted.accounts.length, sure.deleted.projects.length], [4, 2])
})

test('a list with no student in any class never confirms that someone left', async () => {
  const w = await feedWorld()
  await w.sync(without('u1'))
  for (let day = 0; day < 40; day += 1) {
    await w.sync(rosterOf({ enrollments: (e) => e.role !== 'student', users: (u) => u.role !== 'student' }), { after: DAY })
    if (day < 1) await w.service.confirmRemoval(ADMIN, w.connectionId, (await w.connection()).stopped.key)
    await w.service.sweep()
  }
  const { userId } = await w.stores.identities.findOne({ externalId: 'u1' })
  assert.ok(await w.stores.users.findOne({ _id: userId }))
})

test('a class that had students and would have none waits, whatever the numbers; one whose term is over does not', async () => {
  for (const keep of [{ enrollments: (e) => !['u3', 'u4'].includes(e.userId), users: (u) => !['u3', 'u4'].includes(u.externalId) }, { classes: (c) => c.externalId !== 'k-sci7-1' }, { enrollments: (e) => !(e.classId === 'k-sci7-1' && e.role === 'student') }]) {
    const w = await feedWorld()
    assert.equal((await w.sync(rosterOf(keep))).error, 'roster_stopped')
    assert.deepEqual(await away(w, all), [])
    await w.sweeps(40, DAY)
    assert.equal(w.deleted.accounts.length, 0)
  }
  const over = await feedWorld()
  over.tick(Date.parse('2027-01-20T12:00:00Z') - over.at())
  await over.service.sweep()
  assert.equal((await over.sync(without('u3', 'u4'))).ok, true)
})

test('a confirmation takes out exactly the people shown: with anyone else in the class since, it shows them and asks again', async () => {
  const noBio = { classes: (c) => c.externalId !== 'k-bio-3' }
  const plus = (roster, extra = {}) => ({ ...roster, users: [...roster.users, { externalId: 'u5', role: 'student', first: 'Ana', last: 'Diaz', email: null, grades: ['09'], orgIds: ['s2'], status: 'active' }], enrollments: [...roster.enrollments, { externalId: 'e-u5', classId: 'k-bio-3', userId: 'u5', role: 'student', primary: false, status: 'active' }], ...extra })
  const w = await feedWorld()
  await w.sync(rosterOf(noBio))
  const { key } = (await w.connection()).stopped
  // an incomplete list has the class again, with someone new: the class waits no longer
  await w.sync(plus(rosterOf(), { skipped: 1 }))
  assert.equal((await w.connection()).stopped, undefined)
  await assert.rejects(w.service.confirmRemoval(ADMIN, w.connectionId, key), (e) => e.status === 409)
  assert.deepEqual([await away(w, all), await has(w, 'k-bio-3', 'u5')], [[], 'viewer'])
  // one that lists only some of them again: the others still wait, and one that says nothing changes nothing
  const some = await feedWorld()
  await some.sync(rosterOf({ enrollments: () => false }))
  const before = (await some.connection()).stopped
  await some.sync({ ...rosterOf({ users: () => false, classes: () => false, enrollments: () => false }), mode: 'delta' })
  assert.equal((await some.connection()).stopped.key, before.key)
  assert.equal((await some.sync(rosterOf({ classes: (c) => c.externalId === 'k-bio-3', enrollments: (e) => e.classId === 'k-bio-3' }, { skipped: 1 }))).error, 'roster_stopped')
  const rest = (await some.connection()).stopped
  assert.ok(rest.people < before.people)
  await some.service.confirmRemoval(ADMIN, some.connectionId, rest.key)
  assert.deepEqual((await away(some, all)).filter((id) => ['a1', 'u1', 'u2'].includes(id)), [])
  assert.deepEqual((await away(some, all)).sort(), ['u3', 'u4'])
  // someone comes into the class while its closing waits, by hand of another path
  const other = await feedWorld()
  await other.sync(rosterOf(noBio))
  const shown = (await other.connection()).stopped
  await other.stores.classes.updateOne({ externalId: 'k-bio-3' }, { $set: { studentIds: ['u1', 'u2', 'u4'] } })
  await assert.rejects(other.service.confirmRemoval(ADMIN, other.connectionId, shown.key), (e) => e.code === 'roster_changed')
  const next = (await other.connection()).stopped
  assert.deepEqual([shown.people + 1, next.key === shown.key, await away(other, all)], [next.people, false, []])
  await other.service.confirmRemoval(ADMIN, other.connectionId, next.key)
  assert.ok((await bioOf(other)).archivedAt)
})

/** A feed school whose writes can be cut off: w.cut(n, fn) runs fn and lets every write from the nth on fail, as when the server stops. */
async function cuttable(options = {}) {
  const c = { n: 0, stop: Infinity }
  const WRITES = ['insertOne', 'updateOne', 'updateMany', 'deleteOne', 'deleteMany']
  const w = await feedWorld({ ...options, collection: () => {
    const rows = memoryCollection()
    return new Proxy(rows, { get: (target, name) => (WRITES.includes(name) ? async (...args) => { c.n += 1; if (c.n >= c.stop) throw new Error('server stopped'); return target[name](...args) } : target[name]) })
  } })
  w.cut = async (n, fn) => {
    Object.assign(c, { n: 0, stop: n })
    await Promise.resolve().then(fn).catch(() => {})
    const writes = c.n
    c.stop = Infinity
    w.feed.length = 0
    await w.stores.connections.updateMany({}, { $unset: { syncing: '' } })
    return writes
  }
  w.places = async () => {
    const out = { away: await away(w, all) }
    for (const row of await w.stores.classes.find({}).toArray()) out[row.externalId] = [Boolean(row.archivedAt), (await w.stores.projectAccess.find({ projectId: row.projectId }).toArray()).map((one) => `${one.userId} ${one.role}`).sort()]
    out.people = (await w.stores.users.find({}).toArray()).map((user) => `${user._id} ${Boolean(user.classroom?.archivedAt)} ${(user.teams || []).filter((team) => !team.disabled).length}`)
    out.work = (await w.stores.projects.findOne({ _id: (await w.stores.slates.findOne({ _id: 'work' })).projectId })).name
    out.marks = [await w.stores.classes.countDocuments({ seating: { $exists: true } }), await w.stores.identities.countDocuments({ moving: { $exists: true } }), Boolean((await w.connection()).stopped)]
    return out
  }
  await setRole(w, 'a1', 'manager')
  await w.stores.slates.insertOne({ _id: 'work', userId: await accountOf(w, 'u1'), projectId: (await bioOf(w)).projectId, options: {} })
  return w
}

test('whatever is cut off half way, at any write, is finished: a confirmation, a small change, a return, a put-back', async () => {
  const noBio = () => rosterOf({ classes: (c) => c.externalId !== 'k-bio-3' })
  const confirm = async (w) => { const { stopped } = await w.connection(); return stopped && w.service.confirmRemoval(ADMIN, w.connectionId, stopped.key) }
  const back = async (w) => { const [deleting] = (await card(w)).deleting ?? []; return deleting && w.service.putBack(ADMIN, w.connectionId, deleting.key) }
  const cases = {
    'a confirmation, pressed again': [(w) => w.sync(noBio()), confirm, confirm],
    'a confirmation, and the daily sweep': [(w) => w.sync(noBio()), confirm, async (w) => { await w.service.sweep(); assert.equal((await w.connection()).stopped?.confirmed, undefined); await confirm(w) }],
    'a small change, then listed again': [() => {}, (w) => w.sync(without('u1', 'a1')), (w) => w.sync(rosterOf())],
    'a small change, synced again': [() => {}, (w) => w.sync(without('u1', 'a1')), (w) => w.sync(without('u1', 'a1'))],
    'a return, synced again': [async (w) => { await w.sync(noBio()); await confirm(w) }, (w) => w.sync(rosterOf()), (w) => w.sync(rosterOf())],
    'a put-back of people archived with no word, and the daily sweep between': [async (w) => { await emptiedBefore(w) }, async (w) => { const [waiting] = (await card(w)).waiting ?? []; return waiting && w.service.putBack(ADMIN, w.connectionId, waiting.key) }, async (w) => { await w.service.sweep(); const [waiting] = (await card(w)).waiting ?? []; if (waiting) await w.service.putBack(ADMIN, w.connectionId, waiting.key); await w.service.sweep() }],
    'a put-back, pressed again': [async (w) => { await w.sync(noBio()); await confirm(w) }, back, async (w) => { await back(w); await w.service.sweep() }],
  }
  for (const [name, [before, step, again]] of Object.entries(cases)) {
    const whole = await cuttable()
    await before(whole)
    const writes = await whole.cut(Infinity, () => step(whole))
    await again(whole)
    const want = await whole.places()
    assert.ok(writes > 5, name)
    for (let n = 1; n <= writes; n += 1) {
      const w = await cuttable()
      await before(w)
      await w.cut(n, () => step(w))
      await again(w)
      assert.deepEqual(await w.places(), want, `${name}: cut at write ${n} of ${writes}`)
    }
  }
})

test('a roster nobody oversees is answered by this server\'s administrator, and by nobody else', async () => {
  const w = await feedWorld()
  await w.stores.connections.updateMany({}, { $set: { ownerUserId: null, adminUserIds: [] } })
  assert.deepEqual(await w.service.unattendedRosters(ADMIN), [])
  await w.sync(rosterOf({ enrollments: () => false }))
  const [row] = await w.service.unattendedRosters(ADMIN)
  const teacher = { kind: 'person', userId: await accountOf(w, 't1') }
  assert.deepEqual(await w.service.unattendedRosters(teacher), [])
  await assert.rejects(w.service.confirmRemoval(teacher, w.connectionId, row.stopped.key), (e) => e.status === 404)
  // someone oversees it now: it is theirs
  await w.stores.connections.updateMany({}, { $set: { adminUserIds: [teacher.userId] } })
  assert.deepEqual(await w.service.unattendedRosters(ADMIN), [])
  await assert.rejects(w.service.confirmRemoval(ADMIN, w.connectionId, row.stopped.key), (e) => e.status === 404)
  await w.stores.connections.updateMany({}, { $set: { adminUserIds: [] } })
  await w.service.confirmRemoval(ADMIN, w.connectionId, row.stopped.key)
  assert.ok((await away(w, all)).length > 0)
  await assert.rejects(w.service.disconnect(ADMIN, w.connectionId), (e) => e.status === 404, 'answers only')
})

test('a vendor district disconnected with no word of who did it is kept until someone says', async () => {
  for (const answer of ['putBack', 'confirmGone']) {
    const w = await listed()
    await w.service.disconnect(ADMIN, w.connectionId)
    await w.stores.connections.updateOne({ _id: w.connectionId }, { $unset: { disconnectedBy: '' } })
    await w.sweeps(60, DAY)
    assert.deepEqual([w.deleted.accounts, w.deleted.projects], [[], []])
    await w.service[answer](ADMIN, w.connectionId, (await card(w)).waiting[0].key)
    if (answer === 'putBack') assert.deepEqual([(await w.connection()).status, await away(w, all)], ['active', []])
    await w.sweeps(30, DAY)
    assert.equal(w.deleted.accounts.length, answer === 'putBack' ? 0 : 4)
  }
})

test('a roster that never comes whole says since when, until it does', async () => {
  const w = await feedWorld()
  await w.sync(rosterOf({}, { skipped: 1 }))
  const since = new Date(w.at()).toISOString()
  await w.sync(rosterOf({}, { skipped: 1 }), { after: DAY })
  assert.equal((await card(w)).partialSince, since)
  await w.sync(rosterOf())
  assert.equal((await card(w)).partialSince, undefined)
})

test('put back from a class list that was emptied first: a teacher\'s only class is theirs again; with two, nobody guesses', async () => {
  for (const two of [false, true]) {
    const w = await feedWorld()
    await emptiedBefore(w)
    await w.stores.classes.updateMany({}, { $set: { studentIds: [] } })
    const { orgId, connectionId, primaryTeacherId } = await bioOf(w)
    if (two) await w.stores.classes.insertOne({ _id: 'second', connectionId, externalId: 'k-bio-4', name: 'Biology 2', orgId, primaryTeacherId, studentIds: [], coTeacherIds: [], projectId: null, archivedAt: new Date(w.at()) })
    const { unplaced } = await w.service.putBack(ADMIN, w.connectionId, (await card(w)).waiting[0].key)
    assert.deepEqual([await away(w, all), unplaced.length], two ? [['u1', 'u2'], 2] : [[], 0])
    if (two) assert.equal((await w.sync(without('u1'))).error, 'roster_stopped', 'someone put back is not taken out by one list')
    assert.equal((await w.sync(rosterOf())).ok, !two, 'a class the roster does not list waits, put back')
    assert.deepEqual(await away(w, all), [])
  }
})

test('someone put back is not taken out again by one list, whatever happened to their class since', async () => {
  const w = await feedWorld()
  await w.sync(without('u1'))
  await w.stores.identities.updateMany({ externalId: 'u1' }, { $unset: { gone: '' } })
  await w.service.putBack(ADMIN, w.connectionId, (await card(w)).waiting[0].key)
  await w.stores.classes.updateMany({}, { $unset: { putBack: '' } })
  assert.equal((await w.sync(without('u1'))).error, 'roster_stopped')
  assert.deepEqual(await away(w, all), [])
  assert.equal((await w.sync(rosterOf())).ok, true)
  assert.equal((await w.sync(without('u1'))).ok, true, 'listed since: an ordinary change')
})

test('putting someone back gives nobody else a place their teacher took away', async () => {
  const taken = async (w) => { const { projectId } = await bioOf(w); await w.stores.projectAccess.deleteOne({ projectId, userId: await accountOf(w, 'u1') }) }
  const unmarked = (w) => w.stores.identities.updateMany({}, { $unset: { gone: '' } })
  // u2 goes and is put back; u1, whose place was taken away in the sharing, stays without it
  const w = await feedWorld()
  await taken(w)
  await w.sync(without('u2'))
  await unmarked(w)
  await w.service.putBack(ADMIN, w.connectionId, (await card(w)).waiting[0].key)
  await w.service.sweep()
  assert.deepEqual(await away(w, all), ['u1'])
  // u1 goes and is put back: on the list again, with no more than before
  const own = await feedWorld()
  await taken(own)
  await own.sync(without('u1'))
  await unmarked(own)
  await own.service.putBack(ADMIN, own.connectionId, (await card(own)).waiting[0].key)
  assert.deepEqual([(await bioOf(own)).studentIds.sort(), await away(own, all)], [['u1', 'u2'], ['u1']])
  // the whole class goes and comes back, by a person or by the roster
  for (const back of [(one) => one.sync(rosterOf()), async (one) => one.service.putBack(ADMIN, one.connectionId, (await card(one)).deleting[0].key)]) {
    const one = await feedWorld()
    await taken(one)
    await one.sync(rosterOf({ classes: (c) => c.externalId !== 'k-bio-3' }))
    await one.service.confirmRemoval(ADMIN, one.connectionId, (await one.connection()).stopped.key)
    await back(one)
    assert.deepEqual(await away(one, all), ['u1'])
  }
})

test('a sync that stops half way gives nobody but its own people a place when it is finished', async () => {
  const writes = async (stop) => {
    const w = await cuttable()
    await w.stores.projectAccess.deleteOne({ projectId: (await bioOf(w)).projectId, userId: await accountOf(w, 'u1') })
    const n = await w.cut(stop, () => w.sync(without('u2')))
    await w.sync(rosterOf())
    assert.deepEqual(await away(w, all), ['u1'], `cut at ${stop}`)
    return n
  }
  const total = await writes(Infinity)
  for (let n = 1; n <= total; n += 1) await writes(n)
})

test('who went on another day is another group, with its own answer', async () => {
  const w = await feedWorld({ source: 'csv' })
  await w.service.importCsv(ADMIN, { bytes: sampleZip({ overrides: { 'enrollments.csv': ENROLLMENTS.split('\r\n').filter((line) => !line.includes(',u1,')).join('\r\n') } }), connectionId: w.connectionId })
  const left = new Date(w.at())
  w.tick(40 * DAY)
  await emptiedBefore(w)
  await w.stores.identities.updateMany({ externalId: 'u1' }, { $set: { archivedAt: left } })
  const { waiting } = await card(w)
  assert.deepEqual(waiting.map((group) => [group.on, group.people.length > 1, group.classCount]), [[left.toISOString(), false, 0], [new Date(w.at()).toISOString(), true, 2]])
  await w.service.putBack(ADMIN, w.connectionId, waiting[1].key)
  assert.deepEqual([await away(w, all), (await card(w)).waiting.map((group) => group.people)], [['u1'], [['Maya R']]])
  await w.service.confirmGone(ADMIN, w.connectionId, waiting[0].key)
  assert.deepEqual(w.audit.slice(-2).map((entry) => entry.details.mode), ['putBack', 'confirmed'])
  await w.sweeps(30, DAY)
  assert.equal(w.deleted.accounts.length, 1)
})

test('a district put back brings back who went with it, and asks about who had gone before', async () => {
  const w = await listed()
  await w.sync(without('u1'))
  await w.stores.identities.updateMany({}, { $unset: { gone: '' } })
  await w.service.disconnect(ADMIN, w.connectionId)
  await w.stores.connections.updateOne({ _id: w.connectionId }, { $unset: { disconnectedBy: '' } })
  const { waiting } = await card(w)
  assert.deepEqual([waiting.length, waiting[0].people.includes('Maya R')], [1, false])
  await w.service.putBack(ADMIN, w.connectionId, waiting[0].key)
  assert.deepEqual([await away(w, all), (await card(w)).waiting.map((group) => group.people)], [['u1'], [['Maya R']]])
})

test('a person\'s word is enough on a feed that never comes whole, unless it lists them again', async () => {
  for (const again of [false, true]) {
    const w = await feedWorld()
    await emptiedBefore(w)
    await w.service.confirmGone(ADMIN, w.connectionId, (await card(w)).waiting[0].key)
    for (let day = 0; day < 31; day += 1) {
      await w.sync({ ...(again ? rosterOf() : EMPTY), skipped: 1 }, { after: DAY })
      await w.service.sweep()
    }
    assert.equal(w.deleted.accounts.length, again ? 0 : 4)
  }
})

test('a run that stops at any write, then the sweep or not, then a list that changes the same class or not: everyone listed has their place', async () => {
  const newKid = () => {
    const roster = rosterOf()
    roster.users.push({ externalId: 'n1', role: 'student', first: 'Nia', last: 'Cole', email: null, grades: ['09'], orgIds: ['s2'], status: 'active' })
    roster.enrollments.push({ externalId: 'ne1', classId: 'k-bio-3', userId: 'n1', role: 'student', primary: false, status: 'active' })
    return roster
  }
  const closed = async () => {
    const w = await cuttable()
    await w.sync(rosterOf({ classes: (c) => c.externalId !== 'k-bio-3' }))
    await w.service.confirmRemoval(ADMIN, w.connectionId, (await w.connection()).stopped.key)
    return w
  }
  const gone = async () => { const w = await cuttable(); await w.sync(without('u2')); await w.sync(without('u2', 'a1')); return w }
  const cases = {
    'the class comes back': [closed, (w) => w.sync(rosterOf())],
    'people leave': [cuttable, (w) => w.sync(without('u2', 'a1'))],
    'they come back': [gone, (w) => w.sync(rosterOf())],
    'a confirmation': [async () => { const w = await cuttable(); await w.sync(EMPTY); return w }, async (w) => w.service.confirmRemoval(ADMIN, w.connectionId, (await w.connection()).stopped.key)],
    'they are put back': [async () => { const w = await gone(); await w.stores.identities.updateMany({}, { $unset: { gone: '' } }); return w }, async (w) => w.service.putBack(ADMIN, w.connectionId, (await card(w)).waiting[0].key)],
  }
  for (const [name, [start, change]] of Object.entries(cases)) {
    const whole = await start()
    const total = await whole.cut(Infinity, () => change(whole))
    assert.ok(total > 8, `${name}: ${total} writes`)
    // the next list is the same or brings a new student, and the hourly sweep may run before it
    for (const next of [rosterOf, newKid]) for (const swept of [false, true]) for (let n = 1; n <= total; n += 1) {
      const w = await start()
      await w.cut(n, () => change(w))
      if (swept) await w.service.sweep()
      await w.sync(next())
      await w.sync(next())
      const { marks } = await w.places()
      const bio = await bioOf(w)
      const nia = next === newKid ? await w.stores.identities.findOne({ externalId: 'n1' }) : null
      const has = async (userId) => w.stores.projectAccess.countDocuments({ projectId: bio.projectId, userId })
      assert.deepEqual([await away(w, all), bio.studentIds.sort(), bio.coTeacherIds, (await Promise.all(['a1', 'u1', 'u2'].map(async (id) => has(await accountOf(w, id))))).join(), nia ? await has(nia.userId) : 1, marks[0]], [[], [...(nia ? ['n1'] : []), 'u1', 'u2'], ['a1'], '1,1,1', 1, 0], `${name}, write ${n} of ${total}${swept ? ', then the sweep' : ''}${nia ? ', then a new student' : ''}`)
    }
  }
})

test('put back into the class their work was in: named when their teacher has another class they may have been in', async () => {
  for (const two of [false, true]) {
    const w = await feedWorld()
    const { orgId, connectionId, primaryTeacherId, projectId } = await bioOf(w)
    await w.stores.slates.insertOne({ _id: 'work', userId: await accountOf(w, 'u1'), projectId, orgId })
    await w.sync(without('u1'))
    await w.stores.identities.updateMany({}, { $unset: { gone: '', wasIn: '' } })
    if (two) await w.stores.classes.insertOne({ _id: 'second', connectionId, externalId: 'k-bio-4', name: 'Biology 2', orgId, primaryTeacherId, studentIds: ['u2'], coTeacherIds: [], projectId: null, archivedAt: null })
    const { unplaced, unsure } = await w.service.putBack(ADMIN, w.connectionId, (await card(w)).waiting[0].key)
    assert.deepEqual([{ unplaced, unsure }, await away(w, all)], [{ unplaced: [], unsure: two ? ['Maya R'] : [] }, []])
  }
})

/** Three classes of 20 in one school, without the first n students of b0, b1, ... */
const fewer = (n, from = 0) => { const roster = big(60, 20); const out = new Set(Array.from({ length: n }, (_, i) => `b${from + i}`)); return { ...roster, users: roster.users.filter((u) => !out.has(u.externalId)), enrollments: roster.enrollments.filter((e) => !out.has(e.userId)) } }

test('a few people missing each day add up over a week, and wait like many at once', async () => {
  const w = await feedWorld({ first: big(60, 20) })
  // one a day from a class of 21 with its teacher: the sixth would be more than a quarter
  for (let day = 1; day <= 5; day += 1) assert.equal((await w.sync(fewer(day), { after: DAY })).ok, true, `day ${day}`)
  assert.equal((await w.sync(fewer(6), { after: DAY })).error, 'roster_stopped')
  const { stopped } = (await w.service.status(ADMIN)).connections[0]
  assert.deepEqual([stopped.people, stopped.recent], [1, 5])
  // it goes on waiting when the week is over
  for (let day = 0; day < 9; day += 1) assert.equal((await w.sync(fewer(6), { after: DAY })).error, 'roster_stopped')
  await w.service.confirmRemoval(ADMIN, w.connectionId, stopped.key)
  assert.equal((await w.sync(fewer(7), { after: DAY })).ok, true, 'confirmed: the count starts again')
})

test('the same few over more than a week, or back again, are ordinary changes', async () => {
  const slow = await feedWorld({ first: big(60, 20) })
  for (let n = 1; n <= 8; n += 1) assert.equal((await slow.sync(fewer(n), { after: 2 * DAY })).ok, true, `${n}`)
  const back = await feedWorld({ first: big(60, 20) })
  for (let day = 0; day < 12; day += 1) assert.equal((await back.sync(fewer(4, day % 2 ? 0 : 20), { after: DAY })).ok, true, `day ${day}`)
  // people who left one school lately never stop a change in another
  const other = await feedWorld({ first: big(60, 20) })
  for (let day = 1; day <= 5; day += 1) await other.sync(fewer(day), { after: DAY })
  const next = fewer(5)
  assert.equal((await other.sync({ ...next, users: next.users.filter((u) => u.externalId !== 'u3'), enrollments: next.enrollments.filter((e) => e.userId !== 'u3') })).ok, true)
})
