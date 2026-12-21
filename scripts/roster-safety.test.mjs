// A roster that comes incomplete removes nobody (server/roster), end to end on in-memory stores with the sample school:
// Biology (Jordan t1, Min a1 beside them, Maya u1 and Noah u2) and Science 7 (Ada t2, Zoe u3, Liam u4).
import test from 'node:test'
import assert from 'node:assert/strict'
import { ADMIN, DAY, HOUR, away, big, feedWorld, has, rosterOf } from './fixtures/roster/school.mjs'
import { ENROLLMENTS, csv, sampleZip } from './fixtures/roster/oneroster-sample.mjs'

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
  assert.deepEqual((await bioOf(w)).formerRoles, [{ externalId: 'u1', role: 'viewer' }])
  await w.service.deleteStudent(ADMIN, w.connectionId, 'u1')
  assert.deepEqual((await bioOf(w)).formerRoles, [])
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
  assert.equal((await three.sync(without('u1', 'u2', 'u3'))).ok, true)
  assert.deepEqual(await away(three, all), ['u1', 'u2', 'u3'])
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

test('an uploaded roster shows whom it is about to delete and when; its admin can keep them, and a later file brings them back', async () => {
  const cut = (ids) => sampleZip({ overrides: { 'enrollments.csv': ENROLLMENTS.split('\r\n').filter((line) => !ids.some((id) => line.includes(`,${id},`))).join('\r\n') } })
  const upload = (w, bytes) => w.service.importCsv(ADMIN, { bytes, connectionId: w.connectionId })
  const shown = async (w) => (await w.service.status(ADMIN)).connections[0].deleting
  const w = await feedWorld({ source: 'csv' })
  assert.equal(await shown(w), undefined)
  assert.equal((await upload(w, cut(['u1']))).ok, true)
  const on = new Date(w.at() + 30 * DAY).toISOString()
  assert.deepEqual(await shown(w), { from: on, studentCount: 1, students: [{ name: 'Maya R', on }], classCount: 0, classes: [] })
  await assert.rejects(w.service.keepLeaving({ kind: 'person', userId: await accountOf(w, 't1') }, w.connectionId), (e) => e.status === 404)
  await w.service.keepLeaving(ADMIN, w.connectionId)
  assert.equal(await shown(w), undefined)
  await w.sweeps(60, DAY)
  assert.deepEqual([w.deleted.accounts, await away(w, all)], [[], ['u1']])
  await upload(w, sampleZip())
  assert.deepEqual(await away(w, all), [])
  // dropped again, and nobody keeps them: deleted on the day shown
  await upload(w, cut(['u1']))
  assert.equal((await shown(w)).studentCount, 1)
  await w.sweeps(29, DAY)
  assert.equal(w.deleted.accounts.length, 0)
  await w.sweeps(1, DAY)
  assert.equal(w.deleted.accounts.length, 1)
  const feed = await feedWorld()
  await assert.rejects(feed.service.keepLeaving(ADMIN, feed.connectionId), (e) => e.code === 'not_a_file')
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
  // every teacher of a school of eleven classes without one: its classes would go
  const v = await feedWorld({ first: big(40, 4) })
  const none = big(40, 4)
  assert.equal((await v.sync({ ...none, enrollments: none.enrollments.filter((e) => !/^bte/.test(e.externalId)) })).error, 'roster_stopped')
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
  const noSchool = (keep) => { const roster = rosterOf(keep); return { ...roster, classes: roster.classes.map((c) => ({ ...c, schoolId: null })) } }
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
  assert.equal((await w.service.status(ADMIN)).connections[0].deleting.classCount, 2, 'its admin sees it coming')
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
