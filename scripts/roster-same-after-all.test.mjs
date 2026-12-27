// "They are the same student", said after somebody answered "a new student" (server/roster/same-after-all.mjs): the student has
// the account from before again, with what they made in the new one, which closes. Until then nobody signs in to either.
// Run: node --import ./scripts/one-engine.mjs --test scripts/roster-same-after-all.test.mjs
import assert from 'node:assert/strict'
import { AsyncLocalStorage } from 'node:async_hooks'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { describeEntry } from '../web/app/server/audit/events.mjs'
import { deleteBothNote, signInProblem } from '../web/app/imports/ui/classes/school-signin.mjs'
import { createHold } from '../web/app/server/roster/hold.mjs'
import { JOINING_WORDS } from '../web/app/server/roster/same-after-all.mjs'
import { createStudentRemoval } from '../web/app/server/roster/student-removal.mjs'
import { ADMIN, DAY, HOUR, big, feedWorld, has, rosterOf, twelve } from './fixtures/roster/school.mjs'

const as = (userId) => ({ kind: 'person', userId })
const parse = (link) => { const [, cardId, secret] = /\/c\/card\/([^#]+)#s=(.+)$/.exec(link); return { cardId, secret } }
function named(first, last) {
  const roster = rosterOf()
  roster.users = roster.users.map((u) => (u.externalId === 'u2' ? { ...u, first, last } : u))
  return roster
}

/** u2 made a slate, came back with another name, was said to be new, and made another one in the account they got. */
async function world({ used = true } = {}) {
  const w = await feedWorld()
  const bio = await w.stores.classes.findOne({ externalId: 'k-bio-3' })
  Object.assign(w, { bioId: bio._id, teacher: bio.teacherUserId, project: bio.projectId })
  w.row = () => w.stores.identities.findOne({ externalId: 'u2' })
  w.account = (userId) => w.stores.users.findOne({ _id: userId })
  w.card = async () => (await w.service.cards(as(w.teacher), w.bioId, { studentIds: ['u2'] })).cards.find((one) => one.studentId === 'u2')
  w.open = async (card) => (await w.service.signInWithCard(parse(card.link))).userId
  w.line = async () => (await w.service.listClasses(as(w.teacher))).classes.find((c) => c.classId === w.bioId).students.find((s) => s.studentId === 'u2')
  w.back = () => w.service.sameAfterAll(as(w.teacher), w.bioId, 'u2')
  w.before = (await w.row()).userId
  assert.equal(await w.open(await w.card()), w.before)
  await w.stores.slates.insertOne({ _id: 'first', userId: w.before, projectId: w.project })
  await w.sync(named('Ben', 'Ito'))
  await w.service.sameStudent(as(w.teacher), w.bioId, 'u2', false)
  w.now = (await w.row()).userId
  assert.notEqual(w.now, w.before)
  w.printed = await w.card()
  if (used) {
    assert.equal(await w.open(w.printed), w.now)
    await w.stores.slates.insertOne({ _id: 'second', userId: w.now, projectId: w.project })
  }
  w.ended = []
  w.io.endSessions = async (userId) => { w.ended.push(userId) }
  return w
}
/** The student has the account from before, with everything, under the name they have now; the new one is closed. */
async function together(w, more = '') {
  const row = await w.row()
  assert.equal(row.userId, w.before, more)
  assert.equal(row.joining, undefined, more)
  assert.equal(await has(w, 'k-bio-3', 'u2'), 'viewer', more)
  const [before, now] = [await w.account(w.before), await w.account(w.now)]
  assert.deepEqual([before.profile.firstName, before.profile.lastName], [row.first, row.last], more)
  assert.deepEqual([before.classroom.archivedAt, before.classroom.joining, now.classroom.joining], [undefined, undefined, undefined], more)
  assert.ok(now.classroom.archivedAt, more)
  assert.deepEqual(before.classroom.had, [w.now], more)
  for (const _id of ['first', 'second']) {
    const slate = await w.stores.slates.findOne({ _id })
    assert.deepEqual([_id, slate.userId, slate.projectId, slate.leftFrom], [_id, w.before, w.project, undefined], more)
  }
  assert.equal(await w.stores.projectAccess.countDocuments({ userId: w.now }), 0, more)
  assert.equal(await w.stores.identities.countDocuments({ userId: w.before }), 1, more)
  assert.equal(await w.stores.identities.countDocuments({ userId: w.now }), 1, more)
}

test('the same student after all: the account from before, with the work of both', async () => {
  const w = await world()
  const { saidNew } = await w.line()
  assert.ok(saidNew.was)
  assert.equal(new Date(saidNew.on).valueOf(), w.at() + 30 * DAY)
  await w.back()
  await together(w)
  assert.ok(w.ended.includes(w.before) && w.ended.includes(w.now), 'every session of both ended')
  assert.equal(await w.open(w.printed), w.before, 'the card they have opens it')
  assert.equal((await w.line()).saidNew, undefined)
  const entry = w.audit.at(-1)
  assert.deepEqual([entry.action, entry.details], ['class.studentConfirmed', { count: 1, mode: 'undone' }])
  await w.back()
  assert.equal(w.audit.at(-1), entry, 'a second press does nothing')
  // the closed one goes after its 30 days, the other stays
  for (let i = 0; i < 34; i += 1) { await w.sync(named('Ben', 'Ito'), { after: DAY }); await w.service.sweep() }
  assert.deepEqual(w.deleted.accounts, [w.now])
  await w.open(w.printed)
})

test('while the two are put together neither opens, and what a stopped server left is finished by the next try', async () => {
  const w = await world()
  const own = w.stores.slates.updateMany
  w.stores.slates.updateMany = async (filter, change) => {
    if (filter.userId === w.now && change.$set?.userId) throw new Error('stopped')
    return own.call(w.stores.slates, filter, change)
  }
  await assert.rejects(w.back(), /stopped/)
  for (const userId of [w.before, w.now]) assert.ok((await w.account(userId)).classroom.joining)
  assert.equal((await w.line()).joining, true)
  assert.equal(signInProblem('putting_together'), JOINING_WORDS)
  await assert.rejects(w.open(w.printed), { code: 'putting_together', message: JOINING_WORDS })
  // however long it waits, neither is deleted
  w.tick(40 * DAY)
  await w.service.sweep()
  assert.deepEqual(w.deleted.accounts, [])
  w.stores.slates.updateMany = own
  await assert.rejects(w.open(w.printed), { code: 'putting_together' })
  assert.equal(await w.open(w.printed), w.before)
  await together(w)
})

test('at every moment while it is under way, a sign-in is asked to come back', async () => {
  const w = await world()
  let tried = 0
  let asking = false
  for (const name of ['identities', 'classes', 'projectAccess', 'users', 'slates']) {
    for (const how of ['insertOne', 'updateOne', 'updateMany', 'deleteOne']) {
      const own = w.stores[name][how]
      w.stores[name][how] = async (...args) => {
        if (!asking && (await w.row()).joining) {
          asking = true
          tried += 1
          await assert.rejects(w.open(w.printed), { code: 'putting_together' }, `${name}.${how}`)
          const { source, districtId } = await w.row()
          await assert.rejects(w.service.signInRostered({ source, districtId, externalId: 'u2', types: ['student'] }), { code: 'putting_together' }, `${name}.${how}`)
          asking = false
        }
        return own.apply(w.stores[name], args)
      }
    }
  }
  await w.back()
  assert.ok(tried > 15, `${tried} moments`)
  await together(w)
})

test('stopped at any write: nobody signs in between, and it ends the same', async () => {
  let done = false
  for (let stop = 1; !done; stop += 1) {
    const w = await world()
    let writes = 0
    const real = {}
    for (const name of ['identities', 'classes', 'projectAccess', 'users', 'slates']) {
      for (const how of ['insertOne', 'updateOne', 'updateMany', 'deleteOne']) {
        const own = w.stores[name][how]
        real[`${name}.${how}`] = own
        w.stores[name][how] = async (...args) => { writes += 1; if (writes === stop) throw new Error('stopped'); return own.apply(w.stores[name], args) }
      }
    }
    done = await w.back().then(() => true, () => false)
    for (const [key, own] of Object.entries(real)) { const [name, how] = key.split('.'); w.stores[name][how] = own }
    const between = await w.row()
    if (between.joining) await assert.rejects(w.service.signInWithCard(parse(w.printed.link)), { code: 'putting_together' }, `write ${stop}`)
    await w.stores.connections.updateOne({ _id: w.connectionId }, { $unset: { syncing: '' } })
    await w.sync(named('Ben', 'Ito'))
    if ((await w.line()).saidNew) await w.back()
    await w.sync(named('Ben', 'Ito'))
    await together(w, `write ${stop}`)
  }
})

/** Counts the writes of an answer; at the given one it calls then() and goes on, or stops there. → put everything back */
function atWrite(w, at, then, more = []) {
  let writes = 0
  const real = []
  for (const [name, rows] of [...['identities', 'classes', 'projectAccess', 'users', 'slates'].map((one) => [one, w.stores[one]]), ...more.map((one) => [one, w.stores.collection(one)])]) {
    for (const how of ['insertOne', 'updateOne', 'updateMany', 'deleteOne']) {
      const own = rows[how]
      real.push([rows, how, own])
      rows[how] = async (...args) => { writes += 1; if (writes === at) await then(name, how); return own.apply(rows, args) }
    }
  }
  return () => { for (const [rows, how, own] of real) rows[how] = own }
}
const remove = (w) => w.service.deleteStudent(ADMIN, w.connectionId, 'u2')
/** Nothing of the student is left: no account of theirs, and no roster row but the mark that they were deleted. */
async function gone(w, more = '') {
  for (const [name, id] of [['before', w.before], ['now', w.now]]) assert.equal(await w.account(id), null, `${more}: the account ${name}`)
  assert.equal(await w.stores.identities.countDocuments({ userId: { $in: [w.before, w.now] } }), 0, more)
  const row = await w.row()
  assert.deepEqual([row.tombstone, row.userId, row.joining], [true, null, undefined], more)
}

test('the student deleted after an answer stopped, at any write: every account of theirs goes, at once', async () => {
  let done = false
  let stopped = 0
  for (let stop = 1; !done; stop += 1) {
    const w = await world()
    const restore = atWrite(w, stop, () => { throw new Error('stopped') })
    done = await w.back().then(() => true, () => false)
    restore()
    await w.stores.connections.updateOne({ _id: w.connectionId }, { $unset: { syncing: '' } })
    // (before the first write they are two students still, and the other one's 30 days are their own)
    if (!done && !(await w.row()).joining) continue
    stopped += 1
    assert.deepEqual(await remove(w), { deleted: true }, `write ${stop}`)
    await gone(w, `write ${stop}`)
  }
  assert.ok(stopped > 20, `${stopped} writes`)
})

test('the student deleted while an answer is under way: the delete waits for it, and takes both accounts', async () => {
  let during = 0
  for (let at = 1, more = true; more; at += 1) {
    const w = await world()
    let removed = null
    let answered = false
    const { deleteAccount } = w.io
    w.io.deleteAccount = async (userId) => { assert.ok(answered, `write ${at}: an account went before the answer was done`); return deleteAccount(userId) }
    const restore = atWrite(w, at, () => { removed = remove(w) })
    await w.back()
    answered = true
    restore()
    more = Boolean(removed)
    if (!more) break
    during += 1
    assert.deepEqual(await removed, { deleted: true }, `write ${at}`)
    await gone(w, `write ${at}`)
  }
  assert.ok(during > 20, `${during} writes`)
})

test('the claim is lost while an answer stands still, and the student is deleted: the answer finds that, at any write, and leaves nothing', async () => {
  let overtaken = 0
  for (let at = 1, more = true; more; at += 1) {
    const w = await world()
    let said = null
    const restore = atWrite(w, at, async () => {
      // (the first write is before anything is said: two students still)
      if (!(await w.row()).joining) return
      await w.stores.connections.updateOne({ _id: w.connectionId }, { $unset: { syncing: '' } })
      said = await remove(w)
      await gone(w, `write ${at}: at once`)
    })
    let past = false
    await w.back().then(() => { past = true }, () => {})
    restore()
    if (said) {
      overtaken += 1
      assert.deepEqual(said, { deleted: true }, `write ${at}`)
      await gone(w, `write ${at}: once the answer has run out`)
      assert.equal(await w.stores.slates.countDocuments({ userId: { $in: [w.before, w.now] }, _id: { $nin: ['first', 'second'] } }), 0)
    }
    more = at < 2 || Boolean(said) || !past
  }
  assert.ok(overtaken > 20, `${overtaken} writes`)
})

// (the clock of this process is moved by hand; what waits on the stores goes on in between)
async function passes(t, ms, step = 200) {
  for (let gone = 0; gone < ms; gone += step) {
    t.mock.timers.tick(step)
    await new Promise((resolve) => { setImmediate(resolve) })
  }
}
const settled = (promise) => promise.then((value) => ({ value }), (error) => ({ code: error.code }))
const MINUTE = 60_000

test('a server that stopped holds a roster for a minute: then the delete goes through', async (t) => {
  const w = await world()
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: w.at() })
  await w.stores.connections.updateOne({ _id: w.connectionId }, { $set: { syncing: { by: 'a server that is gone', until: new Date(Date.now() + MINUTE) } } })
  const early = settled(remove(w))
  await passes(t, 11_000)
  assert.deepEqual(await early, { code: 'syncing' })
  await passes(t, MINUTE - 11_000 + 200)
  const late = settled(remove(w))
  await passes(t, 11_000)
  assert.deepEqual(await late, { value: { deleted: true } })
  assert.equal(await w.account(w.now), null)
  assert.equal((await w.stores.connections.findOne({ _id: w.connectionId })).syncing, undefined)
})

test('work that never ends holds a roster for two hours at most: then the delete goes through, and takes both accounts', async (t) => {
  const w = await world()
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: w.at() })
  let wake = null
  w.io.endSessions = () => new Promise((resolve) => { wake = resolve })
  const hung = settled(w.back())
  await passes(t, 1000)
  assert.ok((await w.row()).joining)
  w.io.endSessions = async () => {}
  // (it is alive as far as anyone can tell, and is waited for)
  await passes(t, 110 * MINUTE, 10_000)
  const early = settled(remove(w))
  await passes(t, 11_000)
  assert.deepEqual(await early, { code: 'syncing' })
  await passes(t, 12 * MINUTE, 10_000)
  const late = settled(remove(w))
  await passes(t, 11_000)
  assert.deepEqual(await late, { value: { deleted: true } })
  await gone(w)
  assert.ok(w.logged.some((line) => line.includes('has not ended for 120 minutes')))
  // it wakes up: not one write more, and nothing of the student is back
  let writes = 0
  for (const name of ['identities', 'classes', 'projectAccess', 'users', 'slates', 'connections']) for (const how of ['insertOne', 'updateOne', 'updateMany', 'deleteOne', 'deleteMany']) {
    const own = w.stores[name][how]
    w.stores[name][how] = async (query, ...rest) => { if (!query['syncing.by']) writes += 1; return own.call(w.stores[name], query, ...rest) }
  }
  wake()
  await passes(t, 1000)
  assert.deepEqual([await hung, writes], [{ code: 'syncing' }, 0])
  await gone(w)
})

test('a sync that hung and wakes up after the student was deleted says so, and does not write their name again', async (t) => {
  const w = await world()
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: w.at() })
  const { find } = w.stores.classes
  let wake = null
  // it has read the people, and hangs as it reads the classes
  w.stores.classes.find = (...args) => {
    w.stores.classes.find = find
    const found = find.apply(w.stores.classes, args)
    return { toArray: () => new Promise((resolve) => { wake = async () => resolve(await found.toArray()) }) }
  }
  const hung = settled(w.sync(named('Ben', 'Itoh')))
  await passes(t, 1000)
  assert.ok(wake)
  await passes(t, 122 * MINUTE, 10_000)
  const late = settled(remove(w))
  await passes(t, 11_000)
  assert.deepEqual(await late, { value: { deleted: true } })
  await wake()
  await passes(t, 1000)
  assert.deepEqual(await hung, { code: 'syncing' })
  const row = await w.row()
  assert.deepEqual([row.tombstone, row.first, row.last, row.userId], [true, '', '', null])
})

test('work that is slow and alive keeps its hold, past the first minute, and ends as ever', async (t) => {
  const w = await world()
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: w.at() })
  let wake = null
  w.io.endSessions = () => new Promise((resolve) => { wake = resolve })
  const slow = w.back()
  await passes(t, 90 * MINUTE, 10_000)
  w.io.endSessions = async () => {}
  wake()
  await passes(t, 1000)
  await slow
  await together(w)
})

test('a sync too long for one hold: each next one goes on from what the last wrote, and it ends as one that was never stopped', async (t) => {
  const roster = big(24, 6)
  const kids = Array.from({ length: 24 }, (_, i) => [`bk${Math.floor(i / 6)}`, `b${i}`])
  const state = async (w) => {
    const { identities, classes } = await w.picture()
    return { identities, classes, roles: await Promise.all(kids.map(([classId, id]) => has(w, classId, id))) }
  }
  const whole = await feedWorld()
  await whole.sync(roster)
  const expected = await state(whole)
  assert.deepEqual([...new Set(expected.roles)], ['viewer'])
  t.mock.timers.enable({ apis: ['Date'], now: whole.at() })
  const w = await feedWorld()
  let runs = 0
  let ok = false
  while (!ok && runs < 60) {
    runs += 1
    // its hold runs out at its 40th write
    const restore = atWrite(w, 40, () => { t.mock.timers.tick(2 * MINUTE) })
    ok = await w.sync(roster).then((out) => out.ok, (error) => { assert.equal(error.code, 'syncing'); return false })
    restore()
    t.mock.timers.tick(2 * MINUTE)
  }
  assert.ok(ok && runs > 2, `${runs} syncs`)
  t.diagnostic(`${runs} syncs of 40 writes each`)
  assert.deepEqual(await state(w), expected)
})

test('work whose hold is gone: no write, and nothing asked of the server that changes something; reads, the log and all other work go on', async () => {
  const done = []
  const tell = (name) => (...args) => { done.push(name); return args.length }
  const holds = createHold({ lost: () => { throw new Error('not yours') } })
  const rows = Object.fromEntries(['findOne', 'insertOne', 'updateOne', 'updateMany', 'deleteOne', 'deleteMany', 'bulkWrite'].map((name) => [name, tell(name)]))
  const stores = holds.stores({ users: rows, collection: () => rows, slateTrash: null })
  const io = holds.io({ deleteAccount: tell('deleteAccount'), endSessions: tell('endSessions'), log: tell('log'), adminClaim: 'claim' })
  assert.deepEqual([stores.slateTrash, stores.users === stores.users, io.adminClaim, io.nothing], [null, true, 'claim', undefined])
  const all = async () => {
    const out = []
    for (const [of, names] of [[stores.users, Object.keys(rows)], [stores.collection('any'), ['updateOne']], [io, ['deleteAccount', 'endSessions', 'log']]]) {
      for (const name of names) out.push(await (async () => of[name]({}))().then(() => name, () => '-'))
    }
    return out.join(' ')
  }
  const every = 'findOne insertOne updateOne updateMany deleteOne deleteMany bulkWrite updateOne deleteAccount endSessions log'
  const hold = holds.begin(Date.now() + MINUTE)
  let after = null
  assert.equal(await hold.run(async () => {
    after = () => all()
    const mine = await all()
    hold.taken()
    done.length = 0
    assert.equal(await all(), 'findOne - - - - - - - - - log')
    assert.deepEqual(done, ['findOne', 'log'])
    // (the others at the same time have holds of their own, or none)
    assert.equal(await holds.begin(Date.now() + MINUTE).run(all), every)
    hold.renewed(Date.now() + MINUTE)
    return mine
  }), every)
  assert.equal(await after(), every)
  // it ran out, by the clock
  assert.match(await holds.begin(Date.now() + 1000).run(all), /^findOne - /)
})

const COURSES = ['learnEnrollments', 'learnResponses', 'learnProgress', 'learnAttempts', 'rosterKeptCourses']
/** A deleted account takes along what the app's own removal does (student-removal.mjs), as far as this world has it. */
function takesAll(w) {
  const db = (name) => w.stores.collection(name)
  const rows = async (owner) => { for (const name of COURSES) await db(name).deleteMany(owner) }
  const nothing = async () => {}
  const removal = createStudentRemoval({
    findUser: w.account, removeUser: (_id) => w.stores.users.deleteOne({ _id }), deleteSlatesForGood: (owner) => w.stores.slates.deleteMany(owner),
    removeAccountRows: async (userId) => { await rows({ userId }); await w.stores.projectAccess.deleteMany({ userId }) }, removeAttempts: nothing,
    ...Object.fromEntries(['removeIntegrationsOfAccount', 'releaseUploadsOfSlates', 'removeSuggestionsOfSlates', 'removeSnapshots', 'personGone', 'purgeTrashOf', 'removeMessages', 'removePersonalData', 'forgetGrowthOf', 'removeUploadsOfAccount', 'markTouchedBy', 'eraseCertificatesOf'].map((name) => [name, nothing])),
  })
  w.io.deleteAccount = (userId, how) => removal(userId, how)
  w.io.removeAgain = (userId) => removal(userId, { again: true })
}
/** Where any of these words still stands, in every collection of this world. */
// (a print's id is 20 random letters: once in a hundred runs a short name stands in one by chance, and it names nobody)
const where = (w, words) => [...Object.entries(w.stores), ...[...COURSES, 'rosterDeletedAccounts'].map((name) => [name, w.stores.collection(name)])]
  .filter(([, rows]) => rows?.all && words.some((word) => JSON.stringify(rows.all(), (key, value) => (key === 'printId' ? '' : value)).includes(word))).map(([name]) => name)

for (const [what, lose] of [
  ['the hold ran out', async (t) => { t.mock.timers.tick(2 * MINUTE) }],
  ['somebody else took the hold', async (t, w) => { await w.stores.connections.updateOne({ _id: w.connectionId }, { $unset: { syncing: '' } }) }],
]) test(`a write that was on its way when ${what}, and the student deleted before it lands: nothing of it is left after the next hourly job but one`, async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  // (the one who deletes has no part in the other's hold)
  const outside = AsyncLocalStorage.snapshot()
  let overtaken = 0
  let landed = 0
  for (let at = 1, more = true; more; at += 1) {
    const w = await world()
    takesAll(w)
    const course = (key, userId, n) => w.stores.collection('learnProgress').insertOne({ _id: `lib:${key}:${userId}`, projectId: `lib:${key}`, userId, learner: `user:${userId}`, steps: Object.fromEntries(Array.from({ length: n }, (_, i) => [`s${i}`, { doneAt: new Date() }])) })
    for (const [key, userId, n] of [['tides', w.now, 3], ['moon', w.now, 1], ['moon', w.before, 2], ['sun', w.now, 3], ['sun', w.before, 1]]) await course(key, userId, n)
    let said = null
    const restore = atWrite(w, at, async () => {
      if (!(await w.row()).joining) return
      await outside(() => lose(t, w))
      said = await outside(() => settled(remove(w)))
    }, COURSES)
    let past = false
    await w.back().then(() => { past = true }, () => {})
    restore()
    if (said) {
      overtaken += 1
      assert.deepEqual(said, { value: { deleted: true } }, `write ${at}`)
      const words = [w.before, w.now, 'Ben', 'Ito']
      if (where(w, words).some((name) => name !== 'rosterDeletedAccounts')) landed += 1
      // half an hour, so that nothing more can come; then the hourly job
      w.tick(29 * MINUTE)
      await w.service.sweep()
      assert.ok(where(w, [w.before]).includes('rosterDeletedAccounts'), `write ${at}: too early`)
      w.tick(MINUTE)
      assert.equal((await w.service.sweep()).failed, 0)
      assert.deepEqual(where(w, words), [], `write ${at}`)
      await gone(w, `write ${at}`)
    }
    more = at < 2 || Boolean(said) || !past
  }
  assert.ok(overtaken > 30 && landed > 2, `${overtaken} writes, ${landed} of them landed`)
  t.diagnostic(`${overtaken} writes overtaken, ${landed} left something until the job`)
})

test('a deleted student is nobody in the roster: not by a name that waited to be confirmed, nor by one a late write brings', async () => {
  const w = await feedWorld()
  takesAll(Object.assign(w, { account: (userId) => w.stores.users.findOne({ _id: userId }) }))
  const row = () => w.stores.identities.findOne({ externalId: 'u2' })
  const { _id, first, last, userId } = await row()
  await w.stores.identities.updateOne({ _id }, { $set: { renamed: { first: 'Zoltan', last: 'Quux', at: new Date() }, wasNamed: { first, last }, newAccountId: 'being-made' } })
  assert.deepEqual(await remove(w), { deleted: true })
  const nobody = async (when) => {
    const { tombstone, ...said } = await row()
    assert.deepEqual([tombstone, said.first, said.last, said.userId, said.email, said.renamed, said.wasNamed, said.newAccountId], [true, '', '', null, null, undefined, undefined, undefined], when)
  }
  await nobody('at once')
  // a sync's write that was on its way: the name; and the account that was being made
  await w.stores.identities.updateOne({ _id }, { $set: { first: 'Zoltan', last: 'Quux', email: 'z@example.test', wasNamed: { first, last } } })
  await w.stores.users.insertOne({ _id: 'being-made', profile: { firstName: 'Zoltan', lastName: 'Quux' }, createdByRoster: true, classroom: { student: true } })
  await w.service.sweep()
  await nobody('after the hourly job')
  assert.ok(!w.logged.some((line) => line.includes('cleared the names')), 'not one from before')
  w.tick(31 * MINUTE)
  await w.service.sweep()
  assert.deepEqual(where(w, ['Zoltan', 'being-made', userId]), [])
})

test('rows of students deleted by an earlier version give up a name they still hold, and nothing else in the roster changes; the log says how many', async () => {
  const w = await feedWorld()
  const { identities } = w.stores
  const waits = { first: 'Zoltan', last: 'Quux', at: new Date(w.at()) }
  const change = (externalId, update) => identities.updateOne({ externalId }, update)
  // two deleted before: one with a name that waited, one whose row got its name back; and what else such a row may say
  await change('u1', { $set: { tombstone: true, userId: null, first: '', last: '', email: null, archivedAt: new Date(w.at()), renamed: waits, newAccountId: 'n1', cardsWaiting: [{ hash: 'h' }] } })
  await change('u2', { $set: { tombstone: true, first: 'Zoltan', last: 'Quux', email: 'z@example.test', archivedAt: new Date(w.at()), wasNamed: waits, placesWait: ['c1'] } })
  // a third with nothing left to give up; and those nobody deleted: a new name waits, the school dropped one, a teacher
  await change('u3', { $set: { tombstone: true, userId: null, first: '', last: '', email: null, archivedAt: new Date(w.at()) } })
  await change('u4', { $set: { renamed: waits, wasNamed: { first: 'Old', last: 'Name' } } })
  await identities.insertOne({ ...(await identities.findOne({ externalId: 'u4' })), _id: 'dropped', externalId: 'u9', userId: 'acct-u9', archivedAt: new Date(w.at()), gone: { at: new Date(w.at()), by: 'sync' }, renamed: waits })
  await change('t1', { $set: { renamed: waits } })
  const before = identities.all()
  assert.equal(before.length > 6, true)
  w.tick(HOUR)
  assert.equal((await w.service.sweep()).failed, 0)
  const emptied = ({ renamed, wasNamed, ...row }) => ({ ...row, first: '', last: '' })
  assert.deepEqual(identities.all(), before.map((row) => (['u1', 'u2'].includes(row.externalId) ? emptied(row) : row)))
  const said = () => w.logged.filter((line) => line.includes('cleared the names'))
  assert.deepEqual(said(), ['cleared the names in 2 rows of deleted students'])
  w.tick(HOUR)
  await w.service.sweep()
  assert.equal(said().length, 1, 'nothing is left to clear, and nothing is said')
})

test('Delete stopped before the account was marked, for a student who had two: both are there an hour later, as before', async () => {
  const w = await world()
  takesAll(w)
  await w.back()
  const { deleteAccount } = w.io
  w.io.deleteAccount = async () => { throw new Error('database away') }
  await assert.rejects(remove(w), { code: 'try_again' })
  w.io.deleteAccount = deleteAccount
  w.tick(HOUR)
  await w.service.sweep()
  for (const userId of [w.before, w.now]) {
    assert.ok(await w.account(userId))
    assert.equal(await w.stores.identities.countDocuments({ userId }), 1)
  }
  await remove(w)
  await gone(w)
})

test('the look after a deleted account passes over one that is there: its delete stopped, or it was let back; one that fails is tried again', async () => {
  const w = await world()
  takesAll(w)
  const waiting = () => w.stores.collection('rosterDeletedAccounts').all().map((one) => one._id).sort()
  const { deleteAccount, removeAgain } = w.io
  // the delete stops with the account marked
  w.io.deleteAccount = async (userId) => { await w.stores.users.updateOne({ _id: userId }, { $set: { 'classroom.deletingAt': new Date() } }); throw new Error('database away') }
  await assert.rejects(remove(w), { code: 'try_again' })
  assert.deepEqual(waiting(), [w.now])
  w.tick(HOUR)
  await w.service.sweep()
  assert.ok(await w.account(w.now), 'pressing Delete again finishes it, not this')
  assert.deepEqual(waiting(), [w.now])
  // a sync lets them back
  await w.sync(named('Ben', 'Ito'))
  await w.stores.users.updateOne({ _id: w.now }, { $unset: { 'classroom.deletingAt': '' } })
  w.tick(HOUR)
  await w.service.sweep()
  assert.ok(await w.account(w.now))
  assert.deepEqual([waiting(), (await w.stores.slates.findOne({ _id: 'second' })).userId], [[], w.now])
  // deleted for good; the look fails once
  w.io.deleteAccount = deleteAccount
  await remove(w)
  await w.stores.collection('learnProgress').insertOne({ _id: `lib:tides:${w.now}`, userId: w.now })
  w.io.removeAgain = async () => { throw new Error('database away') }
  w.tick(HOUR)
  assert.equal((await w.service.sweep()).failed, 1)
  assert.deepEqual(waiting(), [w.now])
  w.io.removeAgain = removeAgain
  w.tick(HOUR)
  assert.equal((await w.service.sweep()).failed, 0)
  assert.deepEqual([waiting(), where(w, [w.now])], [[], []])
})

test('the 30-day delete is looked after as the Delete button is; an account that is kept is not', async () => {
  const w = await world()
  takesAll(w)
  const waiting = () => w.stores.collection('rosterDeletedAccounts').all().map((one) => one._id).sort()
  w.tick(31 * DAY)
  await w.service.sweep()
  assert.equal(await w.account(w.before), null)
  assert.deepEqual(waiting(), [w.before])
  await w.stores.collection('learnProgress').insertOne({ _id: `lib:tides:${w.before}`, userId: w.before })
  w.tick(HOUR)
  await w.service.sweep()
  assert.deepEqual([waiting(), where(w, [w.before])], [[], []])
  w.io.deleteAccount = async () => 'kept'
  await assert.rejects(remove(w), { code: 'account_kept' })
  assert.deepEqual(waiting(), [])
})

test('whoever deletes reads what goes: one student in the list, both accounts, and the slates in them', async () => {
  const w = await world()
  const listed = async () => (await w.service.studentsOf(ADMIN, w.connectionId)).students.filter((s) => s.studentId === 'u2' || s.studentId.startsWith('left:'))
  // two students, so two lines, and nothing is counted together
  assert.deepEqual((await listed()).map((s) => [s.studentId === 'u2', s.accounts]).sort(), [[false, undefined], [true, undefined]])
  const old = (await listed()).find((s) => s.studentId !== 'u2').studentId
  await w.back()
  assert.deepEqual((await listed()).map(({ studentId, accounts, slates }) => ({ studentId, accounts, slates })), [{ studentId: 'u2', accounts: 2, slates: 2 }])
  const closed = (await w.stores.identities.find({ userId: w.now }).toArray())[0].externalId
  await assert.rejects(w.service.deleteStudent(ADMIN, w.connectionId, old), { code: 'not_found' })
  await assert.rejects(w.service.deleteStudent(ADMIN, w.connectionId, closed), { code: 'roster_changed' })
  assert.deepEqual(w.deleted.accounts, [])
  await remove(w)
  assert.deepEqual(await listed(), [])
  assert.equal(deleteBothNote({ name: 'Ben I.', accounts: 2, slates: 2 }),
    "Ben I. loses access now. Both Slatebox class accounts they have had are deleted, with the 2 slates and all the answers in them, and so are the certificates and badges they earned. This can't be undone.")
  assert.match(deleteBothNote({ name: 'Ben I.', accounts: 3, slates: 1 }), /All 3 .* with the one slate and all/)
  assert.match(deleteBothNote({ name: 'Ben I.', accounts: 2 }), /are deleted, with all the answers in them, and so are the certificates/)
})

test('an answer that can never be finished does not keep a student from being deleted, and a delete that stops is finished by the next', async () => {
  const w = await world()
  const moved = w.stores.collection('aiContent')
  const { updateMany } = moved
  moved.updateMany = async () => { throw new Error('database away') }
  await assert.rejects(w.back())
  assert.ok((await w.row()).joining)
  const { deleteAccount } = w.io
  for (const failing of [w.before, w.now]) {
    w.io.deleteAccount = async (userId) => { if (userId === failing) throw new Error('database away'); return deleteAccount(userId) }
    await assert.rejects(remove(w), { code: 'try_again' })
    // neither opens (roster/meteor.js asks for this mark at every door), and a sync in between puts nothing together any more
    for (const userId of [w.before, w.now]) {
      const account = await w.account(userId)
      if (account || userId === failing) assert.deepEqual([Boolean(account.classroom.deletingAt), account.classroom.joining], [true, undefined])
    }
    moved.updateMany = updateMany
    await w.sync(named('Ben', 'Ito'))
    assert.deepEqual([(await w.row()).userId, (await w.row()).joining], [w.now, undefined])
  }
  w.io.deleteAccount = deleteAccount
  assert.deepEqual(await remove(w), { deleted: true })
  await gone(w)
})

test('a delete that stopped before it took an account: a sync puts nothing together, and the next delete finishes', async () => {
  const w = await world()
  const moved = w.stores.collection('aiContent')
  const { updateMany } = moved
  // (neither the answer nor the delete's own try can finish it)
  moved.updateMany = async () => { throw new Error('database away') }
  await assert.rejects(w.back())
  const { updateOne } = w.stores.identities
  // the two are marked as being deleted, and the row still says that they are being put together
  const accounts = w.stores.users
  const first = accounts.updateOne
  let failing = false
  accounts.updateOne = async (query, change, ...rest) => { if (change.$set?.['classroom.deletingAt']) failing = true; return first.call(accounts, query, change, ...rest) }
  w.stores.identities.updateOne = async (query, change, ...rest) => { if (failing && change.$unset && 'joining' in change.$unset) throw new Error('database away'); return updateOne.call(w.stores.identities, query, change, ...rest) }
  await assert.rejects(remove(w), { code: 'try_again' })
  accounts.updateOne = first
  w.stores.identities.updateOne = updateOne
  moved.updateMany = updateMany
  assert.ok((await w.row()).joining)
  await w.service.sweep()
  assert.equal((await w.row()).userId, w.now)
  assert.ok((await w.account(w.before)).classroom.deletingAt)
  assert.deepEqual(await remove(w), { deleted: true })
  await gone(w)
})

test('deleted later: the closed account goes with the student, somebody else\'s from before does not', async () => {
  const w = await world()
  await w.back()
  assert.deepEqual(await remove(w), { deleted: true })
  await gone(w)
  // never said to be the same: the account from before is another student's, and keeps its days
  const other = await world()
  assert.deepEqual(await remove(other), { deleted: true })
  assert.ok(await other.account(other.before))
  assert.equal(await other.account(other.now), null)
})

test('not offered for an account its person linked, nor while the new one is being deleted', async () => {
  const w = await world()
  assert.ok((await w.line()).saidNew)
  const row = await w.row()
  for (const [store, _id, set, off] of [['identities', row._id, { linkedAt: new Date(w.at()) }, { linkedAt: '' }], ['users', w.now, { 'classroom.deletingAt': new Date(w.at()) }, { 'classroom.deletingAt': '' }]]) {
    await w.stores[store].updateOne({ _id }, { $set: set })
    assert.equal((await w.line()).saidNew, undefined)
    await w.back()
    assert.equal((await w.row()).userId, w.now)
    await w.stores[store].updateOne({ _id }, { $unset: off })
  }
  assert.ok((await w.line()).saidNew)
})

test('finished after the roster was disconnected: the work is together, and both accounts stay closed', async () => {
  // it cannot go on, before the row has the account from before and after
  const stuck = {
    before: ['slates', 'updateMany', (w, [filter, change]) => filter.userId === w.now && change.$set?.userId],
    after: ['identities', 'updateOne', (w, [, change]) => change.$set?.['joined.courses']],
  }
  for (const [when, [name, how, hits]] of Object.entries(stuck)) {
    const w = await world()
    const own = w.stores[name][how]
    let stops = 0
    w.stores[name][how] = async (...args) => { if (hits(w, args)) { stops += 1; throw new Error('stopped') } return own.apply(w.stores[name], args) }
    await assert.rejects(w.back(), /stopped/, when)
    assert.equal((await w.row()).userId, when === 'before' ? w.now : w.before)
    await w.service.disconnect(ADMIN, w.connectionId)
    assert.equal(stops, 2, `${when}: it was tried once more`)
    assert.ok((await w.row()).joining, when)
    w.stores[name][how] = own
    w.tick(HOUR)
    await w.service.sweep()
    assert.deepEqual([(await w.row()).joining, (await w.row()).userId], [undefined, w.before], when)
    for (const userId of [w.before, w.now]) {
      const { classroom } = await w.account(userId)
      assert.deepEqual([Boolean(classroom.archivedAt), classroom.joining], [true, undefined], `${when}: ${userId === w.before ? 'the account from before' : 'the new one'}`)
    }
    for (const _id of ['first', 'second']) assert.equal((await w.stores.slates.findOne({ _id })).userId, w.before, `${when}: ${_id}`)
    await assert.rejects(w.open(w.printed), { code: 'not_found' })
  }
})

test('every door asks: a sign-in of any kind, and every session made for the account', () => {
  const wiring = readFileSync(new URL('../web/app/server/roster/meteor.js', import.meta.url), 'utf8')
  const between = (from, to) => wiring.slice(wiring.indexOf(from), wiring.indexOf(to, wiring.indexOf(from)))
  assert.match(between('Accounts.validateLoginAttempt(', 'return attempt.allowed'), /\n {2}if \(attempt\.user\?\.classroom\?\.joining\) throw new Meteor\.Error\(JOINING, JOINING_WORDS\)\n/)
  assert.match(between('Accounts._insertLoginToken = async', 'return insertLoginToken('), /\n {2}if \(await areJoining\(userId\)\) throw new Meteor\.Error\(JOINING, JOINING_WORDS\)\n/)
  assert.match(wiring, /const areJoining = .*findOne\(\{ _id: userId, 'classroom\.joining': \{ \$exists: true \} \}/)
})

test('a course answered in both: the teacher reads which one stayed, until the other is deleted', async () => {
  const w = await world()
  await w.stores.collection('libraryItems').insertOne({ _id: 'tides', title: 'How tides work' })
  for (const [userId, steps] of [[w.before, 2], [w.now, 1]]) {
    await w.stores.collection('learnProgress').insertOne({ _id: `lib:tides:${userId}`, projectId: 'lib:tides', userId, learner: `user:${userId}`, steps: Object.fromEntries(Array.from({ length: steps }, (_, i) => [`s${i}`, { doneAt: new Date(w.at()) }])) })
  }
  await w.back()
  const { bothTook } = await w.line()
  assert.deepEqual(bothTook.courses, [{ title: 'How tides work', kept: 'before' }])
  assert.equal(new Date(bothTook.on).valueOf(), w.at() + 30 * DAY)
  assert.equal(Object.keys((await w.stores.collection('learnProgress').findOne({ userId: w.before })).steps).length, 2)
})

test('who may say it, and until when', async () => {
  const w = await world()
  const other = (await w.stores.classes.find({}).toArray()).map((c) => c.teacherUserId).find((id) => id && id !== w.teacher)
  if (other) await assert.rejects(w.service.sameAfterAll(as(other), w.bioId, 'u2'), { code: 'not_found' })
  await assert.rejects(w.service.sameAfterAll(as(w.now), w.bioId, 'u2'))
  await assert.rejects(w.service.sameAfterAll(as(w.teacher), w.bioId, 'nobody'), { code: 'not_found' })
  // the student's own list says nothing of it
  assert.ok(!JSON.stringify(await w.service.listClasses(as(w.now))).includes('saidNew'))
  // whoever oversees the roster has it too, and it is not also among those who left
  const view = (await w.service.status(ADMIN)).connections[0]
  assert.deepEqual(view.saidNew.map(({ people }) => people.length), [1])
  assert.equal(view.deleting, undefined)
  // an account being deleted does not come back
  await w.stores.users.updateOne({ _id: w.before }, { $set: { 'classroom.deletingAt': new Date(w.at()) } })
  assert.equal((await w.line()).saidNew, undefined)
  await w.back()
  assert.equal((await w.row()).userId, w.now)
  await w.stores.users.updateOne({ _id: w.before }, { $unset: { 'classroom.deletingAt': '' } })
  w.tick(31 * DAY)
  assert.equal((await w.line()).saidNew, undefined)
})

test('a new account nobody used gives way, and one that was never made leaves nothing', async () => {
  const w = await world({ used: false })
  await w.back()
  assert.equal((await w.row()).userId, w.before)
  assert.equal(await w.open(w.printed), w.before)
  assert.ok((await w.account(w.now)).classroom.archivedAt)
})

test('many at once: one press is about the names it shows, and no more', async () => {
  const w = await feedWorld({ first: twelve(0) })
  const rows = async () => (await w.stores.identities.find({ role: 'student', archivedAt: null }).toArray()).filter((row) => /^b\d+$/.test(row.externalId))
  const before = new Map((await rows()).map((row) => [row.externalId, row.userId]))
  await w.stores.identities.updateMany({ role: 'student' }, { $set: { claimedAt: new Date(w.at()) } })
  await w.sync(twelve(12))
  const { renumbered } = (await w.service.status(ADMIN)).connections[0]
  const answered = await w.service.confirmRenamed(ADMIN, w.connectionId, renumbered.key, false)
  const [group] = answered.saidNew
  assert.equal(answered.saidNew.length, 1)
  assert.equal(group.people.length, renumbered.people)
  assert.ok(group.people.every(({ now, was }) => now && was && now !== was))
  // one of them taken back alone: the list shown before is no answer any more
  const cls = await w.stores.classes.findOne({ studentIds: 'b0' })
  await w.service.sameAfterAll(ADMIN, cls._id, 'b0')
  await assert.rejects(w.service.sameAfterAllOf(ADMIN, w.connectionId, group.key), { code: 'roster_changed' })
  const [left] = (await w.service.status(ADMIN)).connections[0].saidNew
  assert.equal(left.people.length, group.people.length - 1)
  const done = await w.service.sameAfterAllOf(ADMIN, w.connectionId, left.key)
  assert.equal(done.saidNew, undefined)
  for (const row of await rows()) assert.equal(row.userId, before.get(row.externalId), row.externalId)
  assert.deepEqual(w.audit.at(-1).details, { count: left.people.length, mode: 'undone' })
  await assert.rejects(w.service.sameAfterAllOf(as('nobody'), w.connectionId, left.key))
})

test('the log says it in words', () => {
  for (const [action, count, says] of [['class.studentConfirmed', 1, /the same student after all/], ['roster.studentsConfirmed', 12, /12 students of Room 4 are the same students after all/]]) {
    assert.match(describeEntry({ action, target: { type: 'project', name: 'Room 4' }, details: { count, mode: 'undone' } }), says)
  }
})
