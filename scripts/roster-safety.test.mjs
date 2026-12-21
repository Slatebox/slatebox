// A roster that comes incomplete removes nobody (server/roster), end to end on in-memory stores with the sample school:
// Biology (Jordan t1, Min a1 beside them, Maya u1 and Noah u2) and Science 7 (Ada t2, Zoe u3, Liam u4).
import test from 'node:test'
import assert from 'node:assert/strict'
import { ADMIN, DAY, HOUR, away, feedWorld, has, rosterOf } from './fixtures/roster/school.mjs'
import { csv } from './fixtures/roster/oneroster-sample.mjs'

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
  await w.sync(noBio())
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
  await w.sync(past({ classes: (c) => c.externalId !== 'k-bio-3' }))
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

/** The feed school as a district ClassLink lists, and one hour of ClassLink's lists. */
async function listed() {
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
  return w
}

test('a vendor\'s list without a district disconnects it only after three days of them, and never every district at once', async () => {
  const w = await listed()
  await w.lists(['tenant-2'], 70)
  assert.equal((await w.connection()).status, 'active')
  await w.lists(['tenant-1', 'tenant-2'])
  assert.equal((await w.connection()).missingSince, undefined)
  await w.lists(['tenant-2'], 71)
  assert.deepEqual([(await w.connection()).status, await away(w, all)], ['active', []], 'counted again from the start')
  await w.lists([], 24 * 40)
  assert.equal((await w.connection()).status, 'active', 'an empty list disconnects nobody, however long')
  assert.deepEqual(w.deleted, { accounts: [], projects: [] })
  assert.ok(w.logged.some((line) => /lists no districts/.test(line)))
  await w.lists(['tenant-2'])
  assert.equal((await w.connection()).status, 'disconnected')
})

test('a district its vendor lists again is connected again, with everyone in it; one its admin disconnected stays disconnected', async () => {
  const w = await listed()
  await w.lists(['tenant-2'], 80)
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
