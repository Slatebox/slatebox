// Which accounts a school roster deletes (server/roster): a student account it made, and no other. The account
// decides, not the role a sync gives its row, on the Classes page's Delete and in the 30-day delete; one failed
// delete leaves the others and is tried again; a student who comes back during a run stays; each deletion has one
// entry in the activity log. The student removal is the app's own (student-removal.mjs), with its steps recorded.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ACCOUNT_KEPT, PARTS_LEFT_WORDS, createRosterService } from '../web/app/server/roster/service.mjs'
import { createStudentRemoval } from '../web/app/server/roster/student-removal.mjs'
import { toActionError } from '../web/app/server/actions/errors.mjs'
import { readOneRosterZip } from '../web/app/server/roster/oneroster-csv.mjs'
import { memoryCollection } from './fixtures/roster/memory-store.mjs'
import { sampleZip, USERS_11, ENROLLMENTS } from './fixtures/roster/oneroster-sample.mjs'
import { mongoUnavailable, openDatabase } from './rooms-mongo.mjs'

const DAY = 24 * 60 * 60 * 1000
const admin = { kind: 'person', userId: 'district-admin' }
const STORES = ['users', 'organizations', 'permissions', 'projects', 'projectAccess', 'slates', 'connections', 'identities', 'classes', 'runs']
const OWNED = ['slates', 'slateSnapshots', 'messages', 'learnAttempts']

/** The student removal over these collections; its other steps are only recorded. fail(step, userId) may throw. */
function removalOver(collection, { steps = [], queued = [], fail = () => {}, partsLeft = async () => [] } = {}) {
  const step = (name, run = async () => {}) => async (arg) => {
    const userId = typeof arg === 'string' || arg == null ? arg : arg.userId ?? arg._id
    steps.push([name, userId])
    fail(name, userId)
    return run(arg)
  }
  const remove = (name) => (owner) => collection(name).deleteMany(owner)
  return createStudentRemoval({
    findUser: (userId) => collection('users').findOne({ _id: userId }),
    markTouchedBy: step('marked'),
    removeIntegrationsOfAccount: step('integrations'),
    releaseUploadsOfSlates: step('released'),
    removeSuggestionsOfSlates: step('suggestions'),
    deleteSlatesForGood: step('slates', remove('slates')),
    removeSnapshots: step('snapshots', remove('slateSnapshots')),
    personGone: step('projects'),
    purgeTrashOf: step('trash'),
    removeMessages: step('messages', remove('messages')),
    removePersonalData: step('personal'),
    removeAccountRows: step('rows'),
    forgetGrowthOf: step('growth'),
    removeAttempts: step('attempts', remove('learnAttempts')),
    eraseCertificatesOf: step('certificates', async () => 0),
    removeUploadsOfAccount: step('uploads', async (user) => { queued.push(user._id) }),
    removeUser: step('account', (userId) => collection('users').deleteOne({ _id: userId })),
    stopSignIn: step('signin', (userId) => collection('users').updateOne({ _id: userId }, { $set: { 'classroom.deletingAt': new Date(0) } })),
    partsLeft,
  })
}

async function district() {
  let clock = Date.parse('2026-09-01T12:00:00Z')
  let ids = 0
  const all = new Map()
  const collection = (name) => {
    if (!all.has(name)) all.set(name, memoryCollection())
    return all.get(name)
  }
  const stores = { collection, ...Object.fromEntries(STORES.map((name) => [name, collection(name)])) }
  const w = { stores, collection, audit: [], logged: [], steps: [], queued: [], marked: [], fail: () => {}, left: [], tick: (ms) => { clock += ms }, at: () => clock }
  const io = {
    newId: () => `id${(ids += 1)}`,
    now: () => clock,
    audit: async (entry) => { w.audit.push(entry) },
    log: (line) => { w.logged.push(line) },
    codeKey: 'test-code-key',
    adminClaim: 'admin-claim',
    origin: () => 'https://app.example.test',
    isServerAdmin: async (userId) => userId === admin.userId,
    async createAccount({ first, last, email, classroom }) {
      const _id = `acct${(ids += 1)}`
      await stores.users.insertOne({ _id, profile: { firstName: first, lastName: last }, emails: email ? [{ address: email, verified: false }] : [], createdByRoster: true, ...(classroom && { classroom }) })
      return _id
    },
    readers: { csv: (bytes) => readOneRosterZip(bytes) },
    endNamedAccess: async () => {}, membershipStarting: async () => {},
    markSchoolWork: async (userId) => { w.marked.push([userId, Boolean(await stores.identities.findOne({ userId }))]) },
    deleteAccount: removalOver(collection, { steps: w.steps, queued: w.queued, fail: (...args) => w.fail(...args), partsLeft: async () => w.left }),
  }
  await stores.users.insertOne({ _id: admin.userId, profile: { firstName: 'Pat', lastName: 'Morgan' }, emails: [] })
  w.service = createRosterService({ stores, io })
  w.connectionId = (await w.service.importCsv(admin, { bytes: sampleZip(), scope: 'district', name: 'Example District' })).connectionId
  w.row = (externalId) => stores.identities.findOne({ connectionId: w.connectionId, externalId })
  w.listed = async () => (await w.service.studentsOf(admin, w.connectionId)).students.map((s) => s.studentId)
  w.deletions = () => w.audit.filter((entry) => entry.action === 'roster.studentDeleted')
  // everything a person can hold here
  w.give = async (userId) => { for (const name of OWNED) await collection(name).insertOne({ _id: `${name}-${userId}`, userId }) }
  w.holds = async (userId) => {
    const out = (await stores.users.findOne({ _id: userId })) ? ['users'] : []
    for (const name of OWNED) if (await collection(name).findOne({ userId })) out.push(name)
    return out
  }
  return w
}
const EVERYTHING = ['users', ...OWNED]

// the next file lists the teacher t1 as a student of their class, and the aide as its teacher
const nowStudent = (role = 'student') => sampleZip({ overrides: {
  'users.csv': USERS_11.replace(/(t1,active,[^,]*,true,s2,)teacher/, `$1${role}`),
  'enrollments.csv': ENROLLMENTS.replace('t1,teacher,true', 't1,student,false').replace('a1,aide,false', 'a1,teacher,true'),
} })
async function roleChanged() {
  const w = await district()
  const teacher = (await w.row('t1')).userId
  assert.ok(teacher, 'the first import made the teacher an account')
  await w.give(teacher)
  await w.service.importCsv(admin, { bytes: nowStudent(), connectionId: w.connectionId })
  const row = await w.row('t1')
  assert.deepEqual([row.role, row.userId, row.createdByRoster], ['student', teacher, true], 'the next import lists them as a student')
  return { ...w, teacher }
}

test('import, role changed to student, Delete: the teacher\'s account and everything in it are kept, and nothing says otherwise', async () => {
  const w = await roleChanged()
  assert.ok(!(await w.listed()).includes('t1'), 'not on the list of students to delete')
  assert.ok((await w.listed()).includes('u1'), 'the students are')
  const before = [await w.row('t1'), await w.stores.classes.find({}).toArray()]
  await assert.rejects(w.service.deleteStudent(admin, w.connectionId, 't1'), { status: 409, code: 'account_kept', message: ACCOUNT_KEPT })
  assert.deepEqual(await w.holds(w.teacher), EVERYTHING)
  assert.deepEqual([await w.row('t1'), await w.stores.classes.find({}).toArray()], before, 'the roster is as it was')
  assert.deepEqual([w.steps, w.deletions()], [[], []])
})

for (const [name, leave] of [
  ['they leave the roster', async (w) => {
    const without = nowStudent('guardian')
    await w.service.importCsv(admin, { bytes: without, connectionId: w.connectionId })
    assert.ok((await w.row('t1')).archivedAt, 'archived')
    await w.service.confirmGone(admin, w.connectionId, (await w.service.status(admin)).connections[0].waiting[0].key)
  }],
  ['the district disconnects', (w) => w.service.disconnect(admin, w.connectionId)],
])
  test(`import, role changed to student, ${name}, 30 days: the teacher's account and everything in it are kept`, async () => {
    const w = await roleChanged()
    await leave(w)
    assert.equal((await w.row('t1')).role, 'student')
    w.tick(31 * DAY)
    const out = await w.service.sweep()
    assert.equal(out.failed, 0)
    assert.ok(out.unlinked >= 1)
    assert.deepEqual(await w.holds(w.teacher), EVERYTHING)
    assert.equal(await w.row('t1'), null, 'the roster lets go of them')
    // what they took as a student is marked as the school's before the row that says so goes (scores move with a team)
    assert.deepEqual(w.marked.filter(([userId]) => userId === w.teacher), [[w.teacher, true]])
    assert.equal(w.marked.length, 1, 'nobody whose account goes')
    assert.equal(w.steps.filter(([, userId]) => userId === w.teacher).length, 0)
    assert.equal(w.deletions().length, out.deletedAccounts, 'an entry for each account deleted, none for the one kept')
  })

test('a person who linked their own account keeps it whatever role the roster gives them', async () => {
  const w = await district()
  await w.stores.users.insertOne({ _id: 'own', emails: [{ address: 'own@example.test', verified: true }] })
  await w.give('own')
  await w.stores.identities.updateOne({ externalId: 't1' }, { $set: { userId: 'own', createdByRoster: false } })
  await w.service.importCsv(admin, { bytes: nowStudent(), connectionId: w.connectionId })
  assert.ok(!(await w.listed()).includes('t1'))
  await assert.rejects(w.service.deleteStudent(admin, w.connectionId, 't1'), { code: 'account_kept' })
  await w.service.disconnect(admin, w.connectionId)
  w.tick(31 * DAY)
  await w.service.sweep()
  assert.deepEqual(await w.holds('own'), EVERYTHING)
})

test('the student mark is set in one place: on an account the roster makes for a student', () => {
  const service = readFileSync(new URL('../web/app/server/roster/service.mjs', import.meta.url), 'utf8')
  assert.equal(service.match(/student: true, ageBand/g).length, 1)
  assert.match(service, /classroom: identity\.role === 'student' \? \{ student: true, ageBand/)
  assert.doesNotMatch(service, /\$set: \{[^}]*(?:'classroom\.student'|classroom:)/)
})

test('the removal itself runs no step for an account that is not a student\'s, one that is gone, or no id', async () => {
  const w = await district()
  const remove = removalOver(w.collection, { steps: w.steps })
  const teacher = (await w.row('t1')).userId
  assert.equal(await remove(teacher), 'kept')
  assert.equal(await remove('nobody'), 'gone')
  for (const id of [undefined, null, '', 7, {}, { $ne: null }]) await assert.rejects(remove(id), TypeError)
  assert.deepEqual(w.steps, [])
  assert.equal(await remove((await w.row('u1')).userId), 'deleted')
})

for (const failing of ['uploads', 'account'])
  test(`a Delete that stops at the step "${failing}" is finished by the next one, uploads included`, async () => {
    const w = await district()
    const { userId } = await w.row('u1')
    w.fail = (step) => { if (step === failing) throw new Error('database away') }
    await assert.rejects(w.service.deleteStudent(admin, w.connectionId, 'u1'), { status: 409, code: 'try_again', message: PARTS_LEFT_WORDS })
    assert.ok(await w.stores.users.findOne({ _id: userId }), 'the account goes last')
    assert.ok((await w.listed()).includes('u1'), 'still listed, to try again')
    assert.equal(w.deletions().length, 0)
    w.fail = () => {}
    assert.deepEqual(await w.service.deleteStudent(admin, w.connectionId, 'u1'), { deleted: true })
    assert.equal(await w.stores.users.findOne({ _id: userId }), null)
    assert.ok(w.queued.includes(userId), 'their uploads wait for the removal')
    assert.equal(w.deletions().length, 1)
  })

for (const failing of ['marked', 'integrations', 'slates', 'rows', 'uploads'])
  test(`a Delete that stops at "${failing}": ${failing === 'marked' ? 'nothing of theirs is gone, so they still sign in' : 'the account signs in no more'}`, async () => {
    const w = await district()
    const { userId } = await w.row('u1')
    w.fail = (step) => { if (step === failing) throw new Error('database away') }
    await assert.rejects(w.service.deleteStudent(admin, w.connectionId, 'u1'), { code: 'try_again' })
    assert.deepEqual(w.steps.slice(0, 2).map(([name]) => name), failing === 'marked' ? ['marked'] : ['marked', 'signin'], 'the marks, then sign-in stops, before anything goes')
    assert.equal(Boolean((await w.stores.users.findOne({ _id: userId })).classroom.deletingAt), failing !== 'marked')
  })

test('a student whose account is being deleted signs in by no door', () => {
  const wiring = readFileSync(new URL('../web/app/server/roster/meteor.js', import.meta.url), 'utf8')
  // every way a delete starts (the Delete button, the 30-day delete) is this one removal, and it stops sign-in first
  assert.match(wiring, /stopSignIn: \(userId\) => Meteor\.users\.updateAsync\(\{ _id: userId \}, \{ \$set: \{ 'classroom\.deletingAt': new Date\(\), 'services\.resume\.loginTokens': \[\] \} \}\)/)
  assert.match(wiring, /if \(attempt\.user\?\.classroom\?\.deletingAt\) throw new Meteor\.Error\(403, DELETING_WORDS\)/)
  assert.match(wiring, /if \(await isBeingDeleted\(userId\)\) throw new Meteor\.Error\(403, DELETING_WORDS\)/)
  const service = readFileSync(new URL('../web/app/server/roster/service.mjs', import.meta.url), 'utf8')
  assert.equal(service.match(/io\.deleteAccount\?\.\(/g).length, 2, 'the Delete button and the 30-day delete, nothing else')
})

test('a stopped Delete reaches the school in these words, through the app\'s own action error', async () => {
  const w = await district()
  w.fail = (step) => { if (step === 'slates') throw new Error('database away') }
  const error = await w.service.deleteStudent(admin, w.connectionId, 'u1').then(() => null, (e) => e)
  const answer = toActionError(error, undefined)
  assert.deepEqual([answer.status, answer.code, answer.message], [409, 'try_again', PARTS_LEFT_WORDS])
})

test('a part of the account left by a failed write: the school is told to press Delete again, and that finishes it', async () => {
  const w = await district()
  const { userId } = await w.row('u1')
  w.left = ['shapes']
  await assert.rejects(w.service.deleteStudent(admin, w.connectionId, 'u1'), { status: 409, code: 'try_again', message: PARTS_LEFT_WORDS })
  assert.equal(PARTS_LEFT_WORDS, 'Part of this student\'s account could not be deleted just now. Press Delete again to finish.')
  assert.ok(await w.stores.users.findOne({ _id: userId }), 'the account stays until it is whole')
  assert.ok((await w.listed()).includes('u1'), 'still listed, to press Delete again')
  w.left = []
  assert.deepEqual(await w.service.deleteStudent(admin, w.connectionId, 'u1'), { deleted: true })
  assert.equal(w.deletions().length, 1)
})

test('a Delete that stops after the account went is finished and recorded by the next one', async () => {
  const w = await district()
  const update = w.stores.identities.updateOne
  w.stores.identities.updateOne = async () => { throw new Error('database away') }
  await assert.rejects(w.service.deleteStudent(admin, w.connectionId, 'u1'), /database away/)
  w.stores.identities.updateOne = update
  assert.equal(w.queued.length, 1, 'their uploads were queued before the account went')
  assert.deepEqual(await w.service.deleteStudent(admin, w.connectionId, 'u1'), { deleted: true })
  assert.equal(w.deletions().length, 1)
})

const leaversOf = async (w) => {
  const rows = (await w.stores.identities.find({ role: 'student' }).toArray()).filter((row) => row.userId && row.createdByRoster)
  assert.ok(rows.length >= 4)
  for (const row of rows) await w.stores.identities.updateOne({ _id: row._id }, { $set: { archivedAt: new Date(w.at() - 31 * DAY), gone: { at: new Date(w.at() - 31 * DAY), by: 'person' } } })
  return rows
}

test('the daily delete: one that fails leaves the others, is logged, and goes the next day; one entry each', async () => {
  const w = await district()
  const leavers = await leaversOf(w)
  const bad = leavers[1]
  w.fail = (step, userId) => { if (step === 'messages' && userId === bad.userId) throw new Error('database away') }
  const first = await w.service.sweep()
  assert.deepEqual([first.deletedAccounts, first.failed], [leavers.length - 1, 1])
  assert.equal(w.deletions().length, leavers.length - 1)
  assert.ok(w.deletions().every((entry) => entry.actor.kind === 'system' && entry.target.id === w.connectionId))
  assert.ok(await w.row(bad.externalId), 'its row stays, to try again')
  assert.match(w.logged.join('\n'), /could not delete roster row .*database away/)
  assert.equal(w.audit.findLast((entry) => entry.action === 'roster.deleted').details.count, leavers.length - 1)
  w.fail = () => {}
  const second = await w.service.sweep()
  assert.deepEqual([second.deletedAccounts, second.failed], [1, 0])
  assert.equal(w.deletions().length, leavers.length)
  assert.equal(await w.row(bad.externalId), null)
})

test('the daily delete: a disconnected roster is finished only when nothing failed', async () => {
  const w = await district()
  const { userId } = await w.row('u1')
  await w.service.disconnect(admin, w.connectionId)
  w.tick(31 * DAY)
  w.fail = (step, id) => { if (step === 'account' && id === userId) throw new Error('database away') }
  assert.equal((await w.service.sweep()).finished, 0)
  await assert.rejects(w.service.deletionConfirmation(admin, w.connectionId), { code: 'not_yet' })
  w.fail = () => {}
  assert.equal((await w.service.sweep()).finished, 1)
  assert.equal(await w.stores.users.findOne({ _id: userId }), null)
  assert.ok(await w.service.deletionConfirmation(admin, w.connectionId))
})

test('the daily delete: a student who comes back while it runs is kept', async () => {
  const w = await district()
  const leavers = await leaversOf(w)
  const back = leavers.at(-1)
  let done = false
  w.fail = (step) => {
    if (step !== 'integrations' || done) return
    done = true
    // the sync brings the last one back while the first is being deleted
    delete w.stores.identities.rows.get(back._id).archivedAt
  }
  const out = await w.service.sweep()
  assert.equal(done, true)
  assert.equal(out.deletedAccounts, leavers.length - 1)
  assert.ok(await w.stores.users.findOne({ _id: back.userId }))
  assert.equal((await w.row(back.externalId)).userId, back.userId)
  assert.equal(w.deletions().length, leavers.length - 1)
})

test('the daily delete records no second entry for a student deleted on the Classes page', async () => {
  const w = await district()
  await w.service.deleteStudent(admin, w.connectionId, 'u1')
  await w.service.disconnect(admin, w.connectionId)
  w.tick(31 * DAY)
  const out = await w.service.sweep()
  assert.equal(w.deletions().length, out.deletedAccounts + 1)
  assert.equal(w.deletions().filter((entry) => entry.actor.kind === 'person').length, 1)
})

// ---------- a real MongoDB, with the app's own driver options ----------

const noMongo = mongoUnavailable()
let mongo = null
before(async () => { if (!noMongo) mongo = await openDatabase('slatebox_roster_') })
after(async () => { await mongo?.close() })

test('on MongoDB: without one account\'s id nothing is removed; a student\'s id removes theirs alone', { skip: noMongo }, async () => {
  const collection = (name) => mongo.db.collection(name, { ignoreUndefined: true })
  const snapshot = async () => Object.fromEntries(await Promise.all(['users', ...OWNED].map(async (name) => [name, (await collection(name).find({}).sort({ _id: 1 }).toArray()).map((row) => row._id)])))
  await collection('users').insertMany([{ _id: 'student', classroom: { student: true } }, { _id: 'teacher', createdByRoster: true }, { _id: 'other', classroom: { student: true } }])
  for (const name of OWNED) await collection(name).insertMany([{ _id: 'a', userId: 'student' }, { _id: 'b', userId: 'teacher' }, { _id: 'c', userId: 'other' }, { _id: 'd' }])
  const all = await snapshot()
  assert.equal(await collection('messages').countDocuments({ userId: undefined }), 4, 'selectors work here as in the app')
  const steps = []
  const remove = removalOver(collection, { steps })
  for (const id of [undefined, null, '', { $ne: null }]) await assert.rejects(remove(id), TypeError)
  assert.equal(await remove('teacher'), 'kept')
  assert.equal(await remove('nobody'), 'gone')
  assert.deepEqual(await snapshot(), all)
  assert.deepEqual(steps, [])
  assert.equal(await remove('student'), 'deleted')
  assert.deepEqual(await snapshot(), { users: ['other', 'teacher'], ...Object.fromEntries(OWNED.map((name) => [name, ['b', 'c', 'd']])) })
})

test('once more for a deleted account: every part under its id, in the same order, and the account too if it is there', async () => {
  const all = new Map()
  const collection = (name) => { if (!all.has(name)) all.set(name, memoryCollection()); return all.get(name) }
  const steps = []
  let left = []
  const removal = removalOver(collection, { steps, partsLeft: async () => left })
  const student = { _id: 's1', profile: {}, createdByRoster: true, classroom: { student: true } }
  await collection('users').insertOne(student)
  assert.equal(await removal('s1'), 'deleted')
  const once = steps.splice(0).map(([name]) => name)
  await collection('slates').insertOne({ _id: 'late', userId: 's1' })
  await collection('slates').insertOne({ _id: 'other', userId: 's2' })
  assert.equal(await removal('s1', { again: true }), 'gone')
  assert.deepEqual(steps.splice(0).map(([name]) => name), once.filter((name) => !['marked', 'signin', 'uploads', 'account'].includes(name)))
  assert.deepEqual(collection('slates').all().map((one) => one._id), ['other'])
  left = ['shapes']
  await assert.rejects(removal('s1', { again: true }), { code: 'parts_left' })
  left = []
  await collection('users').insertOne(student)
  assert.equal(await removal('s1', { again: true }), 'deleted')
  assert.equal(await collection('users').findOne({ _id: 's1' }), null)
  await collection('users').insertOne({ ...student, classroom: {} })
  assert.equal(await removal('s1', { again: true }), 'kept')
  await assert.rejects(removal('', { again: true }), TypeError)
})
