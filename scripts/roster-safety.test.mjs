// A roster that comes incomplete removes nobody (server/roster), end to end on in-memory stores with the sample school:
// Biology (Jordan t1, Min a1 beside them, Maya u1 and Noah u2) and Science 7 (Ada t2, Zoe u3, Liam u4).
import test from 'node:test'
import assert from 'node:assert/strict'
import { away, feedWorld, has, rosterOf } from './fixtures/roster/school.mjs'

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

