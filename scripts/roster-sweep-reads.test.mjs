// The roster's regular run (service.sweep, every hour) reads nothing of a slate's parts when nothing is due, and while a
// class waits it reads them only by slate id (an indexed field), for that class's held slates.
// Run: node --import ./scripts/one-engine.mjs --test scripts/roster-sweep-reads.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import { purgeSelectors } from '../web/app/server/trash/core.mjs'
import { memoryCollection } from './fixtures/roster/memory-store.mjs'
import { ADMIN, DAY, HOUR, feedWorld, rosterOf } from './fixtures/roster/school.mjs'

// what a slate's deletion and the student mark read: the parts, the slate's events and its comments
const WATCHED = new Set([...purgeSelectors({ _id: 'x', shareId: 'y' }).map((one) => one.collection), 'slateEvents', 'comments'])

function watching() {
  const reads = []
  const collection = (name) => {
    const real = memoryCollection()
    if (!WATCHED.has(name)) return real
    return new Proxy(real, {
      get(target, key) {
        const value = target[key]
        if (typeof value !== 'function' || !['find', 'findOne', 'countDocuments', 'deleteMany', 'updateMany', 'aggregate', 'distinct'].includes(key)) return value
        return (selector, ...rest) => { reads.push({ name, op: key, selector }); return value.call(target, selector, ...rest) }
      },
    })
  }
  return { reads, collection }
}

const bySlate = (selector) => Boolean(selector && (selector.slateId !== undefined || selector.slateShareId !== undefined))

test('nothing due: a day of the hourly run reads nothing of any slate\'s parts, events or comments', async () => {
  const { reads, collection } = watching()
  const w = await feedWorld({ collection })
  reads.length = 0
  await w.sweeps(24)
  assert.deepEqual(reads, [])
})

test('a class waiting for its teacher: the hourly run touches its held slates\' parts by slate id only, never a whole collection', async () => {
  const { reads, collection } = watching()
  const w = await feedWorld({ collection })
  const bio = await w.stores.classes.findOne({ externalId: 'k-bio-3' })
  const jordan = bio.teacherUserId
  // a slate of the teacher's in the class's project, with a comment
  await w.stores.slates.insertOne({ _id: 'held1', shareId: 'held-share', userId: jordan, projectId: bio.projectId, revision: 0 })
  await w.stores.comments.insertOne({ _id: 'c1', slateId: 'held1', createdByUserId: jordan })
  const roster = rosterOf({ users: (u) => u.externalId !== 't1', enrollments: (e) => e.userId !== 't1' })
  roster.users.push({ externalId: 't9', role: 'teacher', first: 'Sam', last: 'Ortiz', email: 't9@mvsd.example', grades: [], orgIds: ['s2'], status: 'active' })
  roster.enrollments.push({ externalId: 'e-t9', classId: 'k-bio-3', userId: 't9', role: 'teacher', primary: true, status: 'active' })
  await w.leave(roster)
  assert.equal((await w.stores.classes.findOne({ _id: bio._id })).teacherLeft, jordan, 'the class waits')
  reads.length = 0
  await w.sweeps(3, HOUR)
  const whole = reads.filter((one) => !bySlate(one.selector))
  assert.deepEqual(whole, [], 'every read names the slate')
  // the held slate was looked at (its events, names and comments, for the mark), so this case is not empty
  assert.ok(reads.some((one) => one.name === 'comments' && one.selector?.slateId === 'held1'), JSON.stringify(reads.map((one) => `${one.name}.${one.op}`)))
})

test('the day a district\'s students go: what they touched is marked once for them all, one read a collection, before any account goes', async () => {
  const { reads, collection } = watching()
  const w = await feedWorld({ collection })
  const { createStudentMarks } = await import('../web/app/server/roster/student-marks.mjs')
  const marks = createStudentMarks({ slates: w.stores.slates, slateTrash: w.stores.slateTrash, events: w.stores.slateEvents, comments: w.stores.comments, slateAccess: w.stores.slateAccess })
  const calls = []
  const goneWhenMarked = []
  w.io.markTouchedBy = async (ids) => { calls.push(ids); goneWhenMarked.push(w.deleted.accounts.length); return marks(ids) }
  const kids = (await w.stores.users.find({ 'classroom.student': true }).toArray()).map((one) => one._id)
  assert.ok(kids.length >= 2, 'the sample school has students')
  const deleteAccount = w.io.deleteAccount
  const asked = []
  w.io.deleteAccount = async (userId, options) => { asked.push(options); return deleteAccount(userId) }
  await w.service.disconnect(ADMIN, w.connectionId)
  w.tick(31 * DAY)
  reads.length = 0
  const out = await w.service.sweep()
  assert.equal(out.failed, 0)
  assert.equal(out.deletedAccounts, kids.length)
  assert.deepEqual(calls.map((ids) => [...ids].sort()), [[...kids].sort()], 'one call, every student')
  assert.deepEqual(goneWhenMarked, [0], 'before any account went')
  assert.ok(asked.every((options) => options?.marked === true), 'each delete skips its own marking')
  for (const name of ['slateEvents', 'comments']) assert.equal(reads.filter((one) => one.name === name && one.op === 'find' && !bySlate(one.selector)).length, 1, `${name}: one read`)
})

test('marking several at once: a slate one of them touched and does not own is marked, their own are not', async () => {
  const { createStudentMarks } = await import('../web/app/server/roster/student-marks.mjs')
  const slates = memoryCollection([{ _id: 'ann-own', userId: 'ann' }, { _id: 'bo-own', userId: 'bo' }, { _id: 'teacher', userId: 'tess' }, { _id: 'quiet', userId: 'tess' }])
  const slateTrash = memoryCollection([{ _id: 'binned', userId: 'tess', slate: {} }])
  const events = memoryCollection([{ _id: 'e1', slateId: 'ann-own', actor: { userId: 'ann' } }, { _id: 'e2', slateId: 'bo-own', actor: { userId: 'ann' } }, { _id: 'e3', slateId: 'teacher', actor: { userId: 'bo' } }])
  const comments = memoryCollection([{ _id: 'c1', slateId: 'binned', createdByUserId: 'bo' }, { _id: 'c2', slateId: 'quiet', createdByUserId: 'tess' }])
  const slateAccess = memoryCollection([{ _id: 'a1', slateId: 'bo-own', userId: 'bo' }])
  const marks = createStudentMarks({ slates, slateTrash, events, comments, slateAccess })
  assert.equal(await marks(['ann', 'bo']), 3)
  const marked = (await slates.find({}).toArray()).filter((one) => one.studentTouched).map((one) => one._id).sort()
  assert.deepEqual(marked, ['bo-own', 'teacher'])
  assert.equal((await slateTrash.findOne({ _id: 'binned' })).slate.studentTouched, true)
  assert.equal(await marks(['ann', 'bo']), 0, 'marked once')
  await assert.rejects(marks([]), TypeError)
  await assert.rejects(marks(['ann', '']), TypeError)
})

test('the day\'s marking fails: no student account goes and every roster row stays; the next day marks again and deletes them all', async () => {
  const w = await feedWorld()
  const { createStudentMarks } = await import('../web/app/server/roster/student-marks.mjs')
  const marks = createStudentMarks({ slates: w.stores.slates, slateTrash: w.stores.slateTrash, events: w.stores.slateEvents, comments: w.stores.comments, slateAccess: w.stores.slateAccess })
  let failing = true
  const calls = []
  w.io.markTouchedBy = async (ids) => { calls.push([...ids]); if (failing) throw new Error('database away'); return marks(ids) }
  const kids = (await w.stores.users.find({ 'classroom.student': true }).toArray()).map((one) => one._id)
  const rows = async () => (await w.stores.identities.find({ role: 'student' }).toArray()).length
  const before = await rows()
  await w.service.disconnect(ADMIN, w.connectionId)
  w.tick(31 * DAY)
  const first = await w.service.sweep()
  assert.ok(first.failed >= 1, JSON.stringify(first))
  assert.equal(first.deletedAccounts, 0)
  assert.deepEqual(w.deleted.accounts, [], 'no account went')
  assert.equal((await w.stores.users.find({ 'classroom.student': true }).toArray()).length, kids.length)
  assert.equal(await rows(), before, 'every student\'s roster row stays')
  failing = false
  w.tick(DAY)
  const second = await w.service.sweep()
  assert.equal(second.deletedAccounts, kids.length, JSON.stringify(second))
  assert.deepEqual([...w.deleted.accounts].sort(), [...kids].sort())
  assert.deepEqual(calls.map((ids) => ids.sort()), [[...kids].sort(), [...kids].sort()], 'marked again, all at once')
})
