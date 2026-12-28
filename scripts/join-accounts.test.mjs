// Two class accounts of one student become one (server/roster/join-accounts.mjs): what comes along, what stays with the
// closed one, and a course both took, of which one side is the student's, whole, and the other is kept.
// Run: node --import ./scripts/one-engine.mjs --test scripts/join-accounts.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import { ACCOUNT_DATA } from '../web/app/server/account-data/register.mjs'
import { ALL_INDEXES } from '../web/app/server/indexes/all.mjs'
import { BLOCK_ROWS, BY_READING, COMES_ALONG, COURSE_ROWS, NOT_A_STUDENTS, STAYS_BEHIND, createJoinAccounts, doneOf, keepsBefore } from '../web/app/server/roster/join-accounts.mjs'
import { memoryCollection } from './fixtures/roster/memory-store.mjs'

function world() {
  const all = {}
  const collection = (name) => (all[name] ||= memoryCollection())
  return { all, collection, ...createJoinAccounts({ collection, now: () => new Date('2026-09-20') }) }
}
/** Someone's rows in a course: steps done, questions answered. */
async function took(w, userId, item, { steps = 0, answers = 0, at = '2026-09-10', said = userId } = {}) {
  const key = `lib:${item}`
  await w.collection('learnEnrollments').insertOne({ _id: `${key}:${userId}`, userId, itemId: item, startedAt: new Date(at), updatedAt: new Date(at) })
  await w.collection('learnProgress').insertOne({ _id: `${key}:${userId}`, projectId: key, userId, learner: `user:${userId}`, steps: Object.fromEntries(Array.from({ length: steps }, (_, i) => [`s${i}`, { doneAt: new Date(at) }])), rev: 1 })
  for (let i = 0; i < answers; i += 1) await w.collection('learnResponses').insertOne({ _id: `${key}:${userId}:q${i}`, enrollmentId: `${key}:${userId}`, itemId: item, userId, answer: `${said} ${i}` })
  await w.collection('learnAttempts').insertOne({ _id: `try-${userId}-${item}`, slateId: `${item}.s1`, projectId: key, userId, learner: `user:${userId}`, state: 'submitted', n: 1 })
}
const saidIn = (w, item) => w.collection('learnResponses').all().filter((row) => row.itemId === item).map((row) => [row._id, row.enrollmentId, row.userId, row.answer])

test('every collection that names a person says whether it comes along', () => {
  const said = new Set([...Object.keys(COMES_ALONG), ...Object.keys(STAYS_BEHIND), ...NOT_A_STUDENTS, ...COURSE_ROWS, ...BLOCK_ROWS])
  const open = Object.entries(ACCOUNT_DATA).filter(([name, { by, fate }]) => by.length && !['expires', 'nobody'].includes(fate) && !said.has(name)).map(([name]) => name)
  assert.deepEqual(open, [], 'Say whether it goes with a student whose two accounts become one: web/app/server/roster/join-accounts.mjs (COMES_ALONG, STAYS_BEHIND or NOT_A_STUDENTS)')
  for (const name of said) assert.ok(ACCOUNT_DATA[name] || name === 'users', `${name} is no collection of the register`)
  for (const [name, { field }] of Object.entries(COMES_ALONG)) assert.ok(ACCOUNT_DATA[name].by.includes(field), `${name}.${field}`)
  const twice = [...Object.keys(COMES_ALONG), ...Object.keys(STAYS_BEHIND), ...NOT_A_STUDENTS, ...COURSE_ROWS, ...BLOCK_ROWS]
  assert.equal(new Set(twice).size, twice.length, 'said once')
})

test('what no index finds by person is read once for everybody', async () => {
  const w = world()
  for (const name of BY_READING) assert.ok(COMES_ALONG[name], name)
  const indexed = new Set(ALL_INDEXES.map(([name, key]) => `${name}.${Object.keys(key)[0]}`))
  for (const name of BY_READING) assert.ok(!indexed.has(`${name}.${COMES_ALONG[name].field}`), `${name} has an index now: take it off BY_READING`)
  await w.collection('slateSnapshots').insertOne({ _id: 'c1', userId: 'now1' })
  await w.collection('slateSnapshots').insertOne({ _id: 'c2', userId: 'other' })
  const seen = await w.lookOnce(['now1', 'now2'])
  assert.deepEqual([...seen.get('slateSnapshots')], ['now1'])
  let reads = 0
  const own = w.all.slateSnapshots.updateMany
  w.all.slateSnapshots.updateMany = (...args) => { reads += 1; return own(...args) }
  await w.join('now2', 'was2', { seen })
  assert.equal(reads, 0)
  await w.join('now1', 'was1', { seen })
  assert.equal(reads, 1)
  assert.deepEqual(w.all.slateSnapshots.all().map((row) => row.userId), ['was1', 'other'])
})

test('what was made in the new account is the one from before\'s; nobody else\'s moves', async () => {
  const w = world()
  for (const [name, { field, also }] of Object.entries(COMES_ALONG)) {
    for (const userId of ['now', 'was', 'other']) {
      const doc = { _id: `${name}-${userId}` }
      for (const path of [field, ...also]) { const [a, b] = path.split('.'); if (b) doc[a] = { ...doc[a], [b]: userId }; else doc[a] = userId }
      await w.collection(name).insertOne(doc)
    }
  }
  const { moved } = await w.join('now', 'was')
  assert.deepEqual(Object.keys(moved).sort(), Object.keys(COMES_ALONG).sort())
  for (const [name, { field, also }] of Object.entries(COMES_ALONG)) {
    for (const path of [field, ...also]) assert.deepEqual(w.all[name].all().map((row) => path.split('.').reduce((value, key) => value[key], row)), ['was', 'was', 'other'], `${name}.${path}`)
  }
  assert.deepEqual((await w.join('now', 'was')).moved, {}, 'again: nothing')
  for (const [a, b] of [['now', 'now'], ['', 'was'], ['now', null]]) await assert.rejects(w.join(a, b), TypeError)
})

test('whom a student blocked, and who blocked them, are still apart; a report of their slate follows it', async () => {
  const w = world()
  const at = new Date('2026-09-10')
  const blocked = (by, who) => w.collection('personBlocks').insertOne({ _id: `${by}:${who}`, by, who, at, slate: { shareId: 's', name: 'Maps' } })
  for (const [by, who] of [['now', 'stranger'], ['bully', 'now'], ['was', 'stranger'], ['now', 'was'], ['other', 'stranger']]) await blocked(by, who)
  await w.collection('slateReports').insertOne({ _id: 'r1', slateId: 'x', userId: 'other', ownerId: 'now' })
  await w.collection('slateReports').insertOne({ _id: 'r2', slateId: 'y', userId: 'now', ownerId: 'other' })
  await w.collection('slateReportCases').insertOne({ _id: 'x', ownerId: 'now' })
  const { moved } = await w.join('now', 'was')
  assert.equal(moved.personBlocks, 3)
  const rows = w.all.personBlocks.all()
  assert.deepEqual(rows.map((row) => row._id).sort(), ['bully:was', 'other:stranger', 'was:stranger'], 'none against themselves, none twice')
  for (const row of rows) assert.equal(row._id, `${row.by}:${row.who}`, 'found by its id')
  assert.deepEqual(w.all.slateReports.all().map((row) => [row._id, row.userId, row.ownerId]), [['r1', 'other', 'was'], ['r2', 'was', 'other']])
  assert.equal(w.all.slateReportCases.all()[0].ownerId, 'was')
  assert.deepEqual((await w.join('now', 'was')).moved, {}, 'again: nothing')
})

test('a course only the new account took comes along whole', async () => {
  const w = world()
  await took(w, 'now', 'tides', { steps: 2, answers: 2 })
  await took(w, 'was', 'maps', { steps: 1, answers: 1 })
  await took(w, 'other', 'tides', { steps: 3, answers: 1 })
  assert.deepEqual((await w.join('now', 'was')).courses, [])
  assert.deepEqual(saidIn(w, 'tides').sort(), [['lib:tides:other:q0', 'lib:tides:other', 'other', 'other 0'], ['lib:tides:was:q0', 'lib:tides:was', 'was', 'now 0'], ['lib:tides:was:q1', 'lib:tides:was', 'was', 'now 1']])
  assert.deepEqual(w.all.learnProgress.all().filter((row) => row.userId === 'was').map((row) => [row._id, row.learner]).sort(), [['lib:maps:was', 'user:was'], ['lib:tides:was', 'user:was']])
  assert.equal(w.all.learnAttempts.all().find((row) => row._id === 'try-now-tides').learner, 'user:was')
  for (const name of COURSE_ROWS) assert.equal(await w.all[name].countDocuments({ userId: 'now' }), 0, name)
})

test('a course both took is not mixed: the one with more done stays, the other is kept with the closed account', async () => {
  for (const [before, now, kept] of [
    [{ steps: 3, answers: 1 }, { steps: 1, answers: 5 }, 'before'], [{ steps: 1, answers: 1 }, { steps: 2, answers: 0 }, 'now'],
    [{ steps: 1, answers: 1 }, { steps: 1, answers: 2 }, 'now'], [{ steps: 1, answers: 1, at: '2026-09-02' }, { steps: 1, answers: 1, at: '2026-09-12' }, 'now'], [{ steps: 1, answers: 1 }, { steps: 1, answers: 1 }, 'before'],
  ]) {
    const w = world()
    await took(w, 'was', 'tides', before)
    await took(w, 'now', 'tides', now)
    const { courses } = await w.join('now', 'was')
    assert.deepEqual(courses, [{ key: 'lib:tides', kept }])
    const [mine, theirs] = kept === 'before' ? [['was', before], ['now', now]] : [['now', now], ['was', before]]
    assert.deepEqual(saidIn(w, 'tides').map(([, , userId, answer]) => [userId, answer]).sort(), Array.from({ length: mine[1].answers }, (_, i) => ['was', `${mine[0]} ${i}`]), kept)
    const [row] = w.all.rosterKeptCourses.all()
    assert.equal(row.userId, 'now')
    assert.equal(row.rows.learnResponses?.length || 0, theirs[1].answers)
    assert.equal(row.rows.learnEnrollments.length, 1)
    assert.deepEqual((await w.join('now', 'was')).courses, courses, 'again: the same answer')
    assert.equal(saidIn(w, 'tides').length, mine[1].answers)
  }
  assert.equal(keepsBefore({}, {}), true)
  assert.deepEqual(doneOf({}), [0, 0, 0])
})

test('stopped at any write and run again: no answer is lost, and none is there twice', async () => {
  for (const [before, now] of [[{ steps: 3, answers: 2 }, { steps: 1, answers: 2 }], [{ steps: 1, answers: 2 }, { steps: 3, answers: 2 }]]) {
    let done = false
    for (let stop = 1; !done; stop += 1) {
      const w = world()
      await took(w, 'was', 'tides', before)
      await took(w, 'now', 'tides', now)
      await took(w, 'now', 'maps', { steps: 1, answers: 2 })
      let writes = 0
      const names = [...COURSE_ROWS, 'rosterKeptCourses']
      const real = names.map((name) => [name, { ...w.collection(name) }])
      for (const [name, own] of real) for (const how of ['insertOne', 'updateOne', 'deleteOne']) w.all[name][how] = async (...args) => { writes += 1; if (writes === stop) throw new Error('stopped'); return own[how](...args) }
      done = await w.join('now', 'was').then(() => true, () => false)
      for (const [name, own] of real) Object.assign(w.all[name], own)
      const { courses } = await w.join('now', 'was')
      const kept = before.steps > now.steps ? 'before' : 'now'
      assert.deepEqual(courses, [{ key: 'lib:tides', kept }], `write ${stop}`)
      const mine = kept === 'before' ? 'was' : 'now'
      assert.deepEqual(saidIn(w, 'tides').map(([, , userId, answer]) => [userId, answer]).sort(), [['was', `${mine} 0`], ['was', `${mine} 1`]], `write ${stop}`)
      assert.deepEqual(saidIn(w, 'maps').map(([, , userId, answer]) => [userId, answer]).sort(), [['was', 'now 0'], ['was', 'now 1']], `write ${stop}`)
      const held = w.all.rosterKeptCourses.all().find((row) => row.both)
      assert.deepEqual(held.rows.learnResponses.map((row) => row.answer).sort(), [`${mine === 'was' ? 'now' : 'was'} 0`, `${mine === 'was' ? 'now' : 'was'} 1`], `write ${stop}`)
      for (const name of COURSE_ROWS) assert.equal(await w.all[name].countDocuments({ userId: 'now' }), 0, `${name}, write ${stop}`)
    }
  }
})
