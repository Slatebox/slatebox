// A student's school id that comes with another name (server/roster/reconcile.mjs ask, service.mjs sameStudent): nobody signs
// in with it until the class's teacher says whether it is the same student. The same one has their account and work under
// the new name; a new one gets an account of their own, and the one from before closes as for anyone who left.
import assert from 'node:assert/strict'
import test from 'node:test'
import { CARD_STOPPED_LINE, namesWaitLine, namesWaitNote, renumberedNote, sameStudentNote, signInProblem } from '../web/app/imports/ui/classes/school-signin.mjs'
import { anotherStudent } from '../web/app/server/roster/reconcile.mjs'
import { ASK_WHO } from '../web/app/server/roster/service.mjs'
import { ADMIN, DAY, HOUR, feedWorld, has, rosterOf, twelve } from './fixtures/roster/school.mjs'

const as = (userId) => ({ kind: 'person', userId })
const parse = (link) => { const [, cardId, secret] = /\/c\/card\/([^#]+)#s=(.+)$/.exec(link); return { cardId, secret } }
const without = () => rosterOf({ users: (u) => u.externalId !== 'u2', enrollments: (e) => e.userId !== 'u2' })
/** The sample roster with the student u2 under this name. */
function named(first, last) {
  const roster = rosterOf()
  roster.users = roster.users.map((u) => (u.externalId === 'u2' ? { ...u, first, last } : u))
  return roster
}

/** The sample school; u2 has signed in with a card and made a slate. */
async function world({ signedIn = true } = {}) {
  const w = await feedWorld()
  const bio = await w.stores.classes.findOne({ externalId: 'k-bio-3' })
  Object.assign(w, { bioId: bio._id, teacher: bio.teacherUserId })
  w.row = () => w.stores.identities.findOne({ externalId: 'u2' })
  w.account = (userId) => w.stores.users.findOne({ _id: userId })
  w.card = async () => (await w.service.cards(as(w.teacher), w.bioId, { studentIds: ['u2'] })).cards.find((one) => one.studentId === 'u2')
  w.open = async (card) => (await w.service.signInWithCard(parse(card.link))).userId
  w.asked = async () => (await w.service.listClasses(as(w.teacher))).classes.find((c) => c.classId === w.bioId).students.find((s) => s.studentId === 'u2')?.wasNamed
  w.answer = (same) => w.service.sameStudent(as(w.teacher), w.bioId, 'u2', same)
  w.old = await w.card()
  w.before = (await w.row()).userId
  w.name = `${(await w.row()).first} ${(await w.row()).last}`
  if (signedIn) assert.equal(await w.open(w.old), w.before)
  await w.stores.slates.insertOne({ _id: 'work', userId: w.before, projectId: bio.projectId })
  return w
}

/** They leave, and their id comes back with this name. */
async function back(w, first, last) {
  await w.leave(without())
  assert.ok((await w.row()).archivedAt)
  await w.sync(named(first, last))
  assert.equal((await w.row()).archivedAt, undefined)
}

test('what reads as another student: another first name, and any other name for one who was away', () => {
  const ana = { first: 'Ana', last: 'L' }
  for (const [before, after, there, back] of [
    [ana, { first: 'Ben', last: 'I' }, true, true], [ana, { first: 'Ben', last: 'L' }, true, true], [ana, { first: 'Ben', last: '' }, true, true],
    [ana, { first: 'Ana', last: 'M' }, false, true], [ana, { first: 'Ana', last: 'Lopez' }, false, false], [ana, { first: 'Ana', last: '' }, false, false],
    [ana, { first: 'ANA', last: 'l' }, false, false], [ana, { first: 'Aná', last: 'L' }, false, false], [ana, { first: 'Ana Maria', last: 'L' }, false, false], [{ first: 'Ana Maria', last: 'L' }, { first: 'Maria', last: 'L' }, false, false],
    [ana, { first: '', last: 'I' }, false, false], [ana, { first: 'Leo', last: 'A' }, true, true],
    [{ first: 'Robert', last: 'K' }, { first: 'Rob', last: 'K' }, false, true], [{ first: 'Bob', last: 'K' }, { first: 'Robert', last: 'K' }, false, true], [{ first: 'Rob', last: 'K' }, { first: 'Robert', last: 'M' }, true, true], [{ first: 'Jo', last: 'K' }, { first: 'Joana', last: 'K' }, true, true],
    [{ first: 'Ana', last: 'Lopez' }, { first: 'Lopez', last: 'Ana' }, false, false], [{ first: 'Ana', last: 'Lopez' }, { first: 'Ana', last: 'Garcia Lopez' }, false, false], [{ first: 'Ana', last: 'Lopez' }, { first: 'Ana', last: 'Lee' }, false, true],
  ]) {
    assert.equal(anotherStudent(before, after), there, `${JSON.stringify([before, after])} there`)
    assert.equal(anotherStudent(before, after, { away: true }), back, `${JSON.stringify([before, after])} back`)
  }
})

test('an id that comes back with another name opens nothing until the teacher answers', async () => {
  const w = await world()
  await back(w, 'Ben', 'Ito')
  await assert.rejects(w.open(w.old), { code: 'ask_teacher', message: ASK_WHO })
  await assert.rejects(w.service.cardName(parse(w.old.link)), { code: 'ask_teacher' })
  const { source, districtId } = await w.row()
  await assert.rejects(w.service.signInRostered({ source, districtId, externalId: 'u2', types: ['student'] }), { code: 'ask_teacher' })
  assert.equal(await w.card(), undefined, 'no card is printed for them yet')
  assert.ok(await w.asked())
  assert.equal(await has(w, 'k-bio-3', 'u2'), null)
  // the account from before stays as it was: closed, under its own name
  const before = await w.account(w.before)
  assert.ok(before.classroom.archivedAt)
  assert.equal(before.profile.firstName, w.name.split(' ')[0])
  // more syncs change nothing about it
  await w.sync(named('Ben', 'Ito'))
  assert.ok(await w.asked())
  await assert.rejects(w.open(w.old), { code: 'ask_teacher' })
})

test('a new student: an account of their own, with none of the work from before, which is deleted after 30 days', async () => {
  const w = await world()
  await back(w, 'Ben', 'Ito')
  const answered = await w.answer(false)
  assert.equal(answered.students.find((s) => s.studentId === 'u2').wasNamed, undefined)
  const { userId } = await w.row()
  assert.ok(userId && userId !== w.before)
  assert.equal((await w.account(userId)).profile.firstName, 'Ben')
  assert.equal(await has(w, 'k-bio-3', 'u2'), 'viewer')
  await assert.rejects(w.open(w.old), { code: 'not_found' }, 'the card from before opens nothing')
  assert.equal(await w.open(await w.card()), userId)
  assert.equal(await w.stores.slates.countDocuments({ userId }), 0)
  assert.equal((await w.stores.slates.findOne({ _id: 'work' })).userId, w.before)
  assert.ok((await w.account(w.before)).classroom.archivedAt)
  assert.equal(await w.stores.projectAccess.countDocuments({ userId: w.before }), 0)
  // the syncs after it ask nothing and leave both as they are
  await w.sync(named('Ben', 'Ito'))
  assert.equal(await w.asked(), undefined)
  assert.equal((await w.row()).userId, userId)
  await w.sweeps(28, DAY)
  assert.deepEqual(w.deleted.accounts, [])
  await w.sync(named('Ben', 'Ito'))
  await w.sweeps(4, DAY)
  assert.deepEqual(w.deleted.accounts, [w.before])
  assert.equal(await w.open(await w.card()), userId)
})

test('the same student: their account and work again, under the name they have now', async () => {
  const w = await world()
  await back(w, 'Ben', 'Ito')
  await w.answer(true)
  assert.equal(await w.open(await w.card()), w.before)
  const account = await w.account(w.before)
  assert.equal(account.profile.firstName, 'Ben')
  assert.equal(account.classroom.archivedAt, undefined)
  assert.equal(await has(w, 'k-bio-3', 'u2'), 'viewer')
  await w.sync(named('Ben', 'Ito'))
  assert.equal(await w.asked(), undefined, 'asked once')
  assert.equal(await w.stores.identities.countDocuments({ userId: w.before }), 1)
})

test('the id goes to another student between two syncs: asked as well, and a new one has none of the places from before', async () => {
  const w = await world()
  await w.sync(named('Ben', 'Ito'))
  await assert.rejects(w.open(w.old), { code: 'ask_teacher' })
  assert.equal((await w.account(w.before)).profile.firstName, w.name.split(' ')[0])
  await w.answer(false)
  const { userId } = await w.row()
  assert.notEqual(userId, w.before)
  assert.equal(await has(w, 'k-bio-3', 'u2'), 'viewer')
  assert.equal(await w.stores.projectAccess.countDocuments({ userId: w.before }), 0)
  assert.ok((await w.account(w.before)).classroom.archivedAt)
})

test('nobody is asked about a student who comes back under their name, a middle name added, or a row nobody signed in with', async () => {
  const w = await world()
  const [first, last] = w.name.split(' ')
  await back(w, first, last)
  assert.equal(await w.asked(), undefined)
  assert.equal(await w.open(w.old), w.before)
  await w.sync(named(`${first} James`, last))
  assert.equal(await w.asked(), undefined)
  assert.equal((await w.account(w.before)).profile.firstName, `${first} James`)
  const fresh = await world({ signedIn: false })
  await back(fresh, 'Ben', 'Ito')
  assert.equal(await fresh.asked(), undefined)
  // a card that was printed under the name from before, and never used, opens nothing any more
  await assert.rejects(fresh.open(fresh.old), { code: 'not_found' })
  assert.equal(await fresh.open(await fresh.card()), fresh.before)
})

test('the school corrects the name before anyone answers: the student has their account again', async () => {
  const w = await world()
  const [first, last] = w.name.split(' ')
  await back(w, 'Ben', 'Ito')
  await w.sync(named(first, last))
  assert.equal(await w.asked(), undefined)
  assert.equal(await w.open(w.old), w.before)
  assert.equal(await has(w, 'k-bio-3', 'u2'), 'viewer')
})

test('only a teacher of the class answers, and once', async () => {
  const w = await world()
  await back(w, 'Ben', 'Ito')
  const other = (await w.stores.classes.findOne({ externalId: 'k-sci7-1' })).teacherUserId
  await assert.rejects(w.service.sameStudent(as(other), w.bioId, 'u2', false), { code: 'not_found' })
  await assert.rejects(w.service.sameStudent(as(w.teacher), w.bioId, 'u3', false), { code: 'not_found' })
  await Promise.all([w.answer(false), w.answer(false)])
  const { userId } = await w.row()
  await w.answer(true)
  assert.equal((await w.row()).userId, userId)
  assert.equal(await w.stores.identities.countDocuments({ userId: w.before }), 1)
  assert.deepEqual(w.audit.filter((entry) => entry.action === 'class.studentConfirmed').map(({ details }) => details), [{ count: 1, mode: 'new' }])
})

test('an answer that stops at any write is given again, and ends the same', async () => {
  for (let stop = 1, done = false; !done; stop += 1) {
    const w = await world()
    await back(w, 'Ben', 'Ito')
    let writes = 0
    const real = {}
    for (const name of ['identities', 'classes', 'projectAccess', 'users']) {
      for (const how of ['insertOne', 'updateOne', 'deleteOne']) {
        const own = w.stores[name][how]
        real[`${name}.${how}`] = own
        w.stores[name][how] = async (...args) => {
          writes += 1
          if (writes === stop) throw new Error('stopped')
          return own.apply(w.stores[name], args)
        }
      }
    }
    done = await w.answer(false).then(() => true, () => false)
    for (const [key, own] of Object.entries(real)) { const [name, how] = key.split('.'); w.stores[name][how] = own }
    // whatever stopped, the account from before never opens for the new student
    const between = await w.row()
    if (between.userId === w.before) await assert.rejects(w.open(w.old), { code: 'ask_teacher' }, `stopped at write ${stop}`)
    w.tick(HOUR)
    await w.stores.connections.updateOne({ _id: w.connectionId }, { $unset: { syncing: '' } })
    if (await w.asked()) await w.answer(false)
    await w.sync(named('Ben', 'Ito'))
    const { userId } = await w.row()
    assert.ok(userId && userId !== w.before, `stopped at write ${stop}`)
    assert.equal(await has(w, 'k-bio-3', 'u2'), 'viewer', `stopped at write ${stop}`)
    assert.ok((await w.account(w.before)).classroom.archivedAt, `stopped at write ${stop}`)
    assert.equal(await w.stores.projectAccess.countDocuments({ userId: w.before }), 0, `stopped at write ${stop}`)
    assert.equal(await w.stores.identities.countDocuments({ userId: w.before }), 1, `stopped at write ${stop}`)
  }
})

test('"a new student" that stopped half way, then "the same student": their account is kept', async () => {
  const w = await world()
  await back(w, 'Ben', 'Ito')
  const own = w.stores.identities.updateOne
  w.stores.identities.updateOne = async (filter, change) => { if (change.$set?.userId === null) throw new Error('stopped'); return own.call(w.stores.identities, filter, change) }
  await assert.rejects(w.answer(false), /stopped/)
  w.stores.identities.updateOne = own
  assert.equal(await w.stores.identities.countDocuments({ userId: w.before }), 2)
  await w.answer(true)
  assert.equal(await w.open(await w.card()), w.before)
  assert.equal(await w.stores.identities.countDocuments({ userId: w.before }), 1)
  await w.sync(named('Ben', 'Ito'))
  await w.sweeps(40, DAY)
  assert.deepEqual(w.deleted.accounts, [])
})

test('while somebody is asked whose the account is, the account says since when; the answer takes it off', async () => {
  for (const same of [true, false]) {
    const w = await world()
    const since = async () => (await w.account(w.before)).classroom.askSince
    assert.equal(await since(), undefined)
    await w.sync(named('Ben', 'Ito'))
    const first = await since()
    assert.ok(first, 'asked about')
    w.tick(HOUR)
    await w.sync(named('Ben', 'Ito'))
    assert.deepEqual(await since(), first, 'another sync leaves it')
    await w.answer(same)
    assert.equal(await since(), undefined, same ? 'the same student' : 'a new student')
    assert.equal((await w.row()).asked, undefined)
    assert.equal(await w.stores.users.countDocuments({ 'classroom.askSince': { $exists: true } }), 0)
  }
  // the school corrects the name, and a student who leaves meanwhile
  for (const after of [(w) => w.sync(named(...w.name.split(' '))), (w) => w.leave(without())]) {
    const w = await world()
    await w.sync(named('Ben', 'Ito'))
    await after(w)
    assert.equal((await w.account(w.before)).classroom.askSince, undefined)
  }
})

test('the mark on the account: a sync or an answer that stops at any write is put right by the next sync', async () => {
  for (const step of ['sync', 'same', 'new']) {
    for (let stop = 1, done = false; !done; stop += 1) {
      const w = await world()
      if (step !== 'sync') await w.sync(named('Ben', 'Ito'))
      let writes = 0
      const real = []
      for (const name of ['identities', 'users']) {
        for (const how of ['insertOne', 'updateOne', 'deleteOne']) {
          const own = w.stores[name][how]
          real.push(() => { w.stores[name][how] = own })
          w.stores[name][how] = async (...args) => {
            writes += 1
            if (writes === stop) throw new Error('stopped')
            return own.apply(w.stores[name], args)
          }
        }
      }
      done = await (step === 'sync' ? w.sync(named('Ben', 'Ito')) : w.answer(step === 'same')).then(() => writes < stop, () => false)
      for (const back of real) back()
      w.tick(HOUR)
      await w.stores.connections.updateOne({ _id: w.connectionId }, { $unset: { syncing: '' } })
      await w.sync(named('Ben', 'Ito'))
      const { wasNamed } = await w.row()
      assert.equal(Boolean((await w.account(w.before)).classroom.askSince), Boolean(wasNamed), `${step}, stopped at write ${stop}`)
      assert.equal(await w.stores.users.countDocuments({ 'classroom.askSince': { $exists: true } }), wasNamed ? 1 : 0, `${step}, stopped at write ${stop}`)
      assert.ok(stop < 400)
    }
  }
})

test('the question names both, and says what each answer does', () => {
  const { text, same, fresh, sure } = sameStudentNote({ now: 'Ben I.', was: 'Ana L.' })
  assert.equal(text, 'Ben I. now has the school ID that Ana L. had. Are they the same student? Nobody can sign in with this ID until you answer.')
  assert.equal(same, 'Keeps the account and all the work, under the new name.')
  assert.equal(fresh, "Gets a new, empty account. Ana L.'s account closes. Its work is deleted after 30 days.")
  assert.match(sure, /^Give Ben I\. a new, empty account\?/)
  const one = renumberedNote({ people: 8, classCount: 1, classes: [{ name: 'Biology 1 · P3', people: 8 }] })
  assert.deepEqual([one.title, one.classes], ['8 students in Biology 1 · P3 came with other names', []])
  assert.deepEqual(renumberedNote({ people: 9, classCount: 2, classes: [{ name: 'A', people: 5 }, { name: 'B', people: 4 }] }).classes, ['A: 5 students', 'B: 4 students'])
  assert.match(one.text, /Until you answer, these students can't sign in through your school\. Cards they already have still work\./)
  assert.match(namesWaitLine(8), /^8 students here came with other names .*Until then they can sign in only with a card they already have\.$/)
  assert.match(namesWaitLine(1), /^1 student here came with another name .*Until then they can sign in only with a card they already have\.$/)
  assert.equal(renumberedNote({ people: 12 }).title, '12 students came with other names')
})

// ---- many names of a class at once ----

/** The class with b0 and b1 signed in, and a slate of b0's. */
async function renumbering() {
  const w = await feedWorld({ first: twelve() })
  const cls = await w.stores.classes.findOne({ externalId: 'bk0' })
  Object.assign(w, {
    classId: cls._id, teacher: cls.teacherUserId, one: (id) => w.stores.identities.findOne({ externalId: id }),
    account: (_id) => w.stores.users.findOne({ _id }),
    cardOf: async (id) => (await w.service.cards(as(w.teacher), w.classId, { studentIds: [id] })).cards.find((card) => card.studentId === id),
    open: async (card) => (await w.service.signInWithCard(parse(card.link))).userId,
    view: async () => (await w.service.status(ADMIN)).connections[0],
  })
  w.old = await w.cardOf('b0')
  w.ada = await w.open(w.old)
  await w.open(await w.cardOf('b1'))
  await w.stores.slates.insertOne({ _id: 'work', userId: w.ada, projectId: cls.projectId })
  return w
}

test('much of a class comes under other names: nothing of them is taken, and whoever oversees the roster is asked once', async () => {
  const w = await renumbering()
  const before = await w.picture()
  await w.sync(twelve(12))
  assert.deepEqual(await w.picture(), before)
  const { renumbered, asks } = await w.view()
  assert.deepEqual({ people: renumbered.people, classes: renumbered.classes.map((one) => one.people), asks }, { people: 12, classes: [12], asks: undefined })
  assert.equal((await w.account(w.ada)).profile.firstName, 'Ada')
  // a card from before the change opens what it opened; the school's own sign-in names an id, so it waits
  assert.equal(await w.open(w.old), w.ada)
  assert.equal((await w.service.classView(as(w.teacher), w.classId)).namesWait, 12)
  const { source, districtId } = await w.one('b0')
  await assert.rejects(w.service.signInRostered({ source, districtId, externalId: 'b0', types: ['student'] }), { code: 'ask_teacher' })
  await w.sync(twelve(12))
  assert.equal((await w.view()).renumbered.key, renumbered.key, 'the same question again')
  // the school puts its list right: nothing waits any more
  await w.sync(twelve())
  assert.equal((await w.view()).renumbered, undefined)
  assert.equal((await w.service.classView(as(w.teacher), w.classId)).namesWait, undefined)
  assert.equal(await w.open(w.old), w.ada)
  assert.equal((await w.service.signInRostered({ source, districtId, externalId: 'b0', types: ['student'] })).userId, w.ada)
})

test('while much of a class waits: no new card, no seat by code, nothing to link', async () => {
  const w = await renumbering()
  // b2 has an account from the sync and has not signed in: their seat is still free to claim
  const { source, districtId } = await w.one('b2')
  await w.sync(twelve(12))
  assert.ok((await w.one('b2')).renamed)
  await w.stores.classes.updateOne({ _id: w.classId }, { $set: { ageBand: '13-17' } })
  const { code } = await w.service.rotateCode(as(w.teacher), w.classId)
  await assert.rejects(w.service.claimSeat({ code, studentId: 'b2' }), { code: 'ask_teacher', message: ASK_WHO })
  assert.equal((await w.one('b2')).claimedAt ?? null, null)
  const rows = async () => (await w.stores.identities.find({ role: 'student' }).toArray()).map((row) => [row.externalId, row.cardHash, row.cardsWaiting])
  const cards = await rows()
  await assert.rejects(w.service.cards(as(w.teacher), w.classId, { studentId: 'b0' }), { code: 'name_waits' })
  const print = await w.service.cards(as(w.teacher), w.classId)
  assert.deepEqual([print.cards, print.waits.length, print.asks], [[], 12, undefined])
  assert.match(namesWaitNote(print.waits), /^No new cards yet for 12 students: /)
  assert.equal(namesWaitNote([]), '')
  assert.deepEqual(await rows(), cards)
  // a card from before opens the account it was printed for, under its name from before
  const opened = await w.open(w.old)
  assert.equal(opened, w.ada)
  assert.equal((await w.service.cardName(parse(w.old.link))).name, 'Ada')
  // an account of their own that is gone since: nobody links another one meanwhile
  await w.stores.identities.updateOne({ externalId: 'b0' }, { $set: { linkedAt: new Date(), userId: 'gone' } })
  assert.equal(await w.service.schoolOf({ source, districtId, externalId: 'b0' }), null)
  // the answer opens all of it again
  await w.service.confirmRenamed(ADMIN, w.connectionId, (await w.view()).renumbered.key, true)
  assert.equal((await w.service.cards(as(w.teacher), w.classId, { studentId: 'b1' })).cards.length, 1)
  assert.ok((await w.service.claimSeat({ code, studentId: 'b2' })).userId)
})

// ---- every way in asks the same question ----

/** Their row as it is for someone who linked an account of their own that is gone since: another may be linked. */
const goneOwn = (w) => w.stores.identities.updateOne({ externalId: 'b0' }, { $set: { linkedAt: new Date(), userId: 'gone' } })
const launch = async (w) => { const { source, districtId } = await w.one('b0'); return { source, districtId, externalId: 'b0', types: ['student'] } }
/** Each method of the service that opens something for a student, or gives them a way in: what it answers for b0, falsy or refused while
 * their row waits. card: true, what a card printed before the change still opens while many names wait (reconcile.mjs waitsForAnswer). */
const ASKS = {
  signInWithCard: { card: true, ask: (w) => w.open(w.old) },
  cardName: { card: true, ask: (w) => w.service.cardName(parse(w.old.link)) },
  cards: { ask: async (w) => (await w.service.cards(as(w.teacher), w.classId, { studentId: 'b0' })).cards.length },
  claimSeat: {
    before: (w) => w.stores.identities.updateOne({ externalId: 'b0' }, { $set: { claimedAt: null, linkedAt: new Date(0) } }),
    ask: async (w) => {
      await w.stores.identities.updateOne({ externalId: 'b0' }, { $unset: { linkedAt: '' } })
      await w.stores.classes.updateOne({ _id: w.classId }, { $set: { ageBand: '13-17' } })
      return w.service.claimSeat({ code: (await w.service.rotateCode(as(w.teacher), w.classId)).code, studentId: 'b0' })
    },
  },
  signInRostered: { ask: async (w) => w.service.signInRostered(await launch(w)) },
  opensFromPortal: { ask: (w) => w.service.opensFromPortal(w.ada) },
  schoolOf: { before: goneOwn, ask: async (w) => w.service.schoolOf(await launch(w)) },
  linkAccount: {
    before: goneOwn,
    ask: async (w) => {
      await w.stores.users.insertOne({ _id: 'grown', profile: {}, emails: [{ address: 'grown@school.test', verified: true }], teams: [] })
      return w.service.linkAccount(as('grown'), await launch(w))
    },
  },
  listClasses: { card: true, ask: async (w) => (await w.service.listClasses(as(w.ada))).classes.length },
}
/** The others: for a class's teacher or whoever oversees the roster, and the roster's own work. They sign no student in. */
const NO_WAY_IN = [
  'run', 'connectOneRoster', 'importCsv', 'syncNow', 'status', 'disconnect', 'setPolicy', 'setSchoolBand', 'studentsOf', 'deleteStudent', 'exportAll', 'deletionConfirmation',
  'createClass', 'readPhoto', 'closeMoved', 'sameStudent', 'sameAfterAll', 'sameAfterAllOf', 'sameStaff', 'confirmRenamed', 'cardsPrinted', 'cardsNotPrinted', 'cardsSafe', 'confirmRemoval', 'confirmGone', 'putBack', 'unattendedRosters',
  'missingDistricts', 'confirmDistricts', 'rotateCode', 'addStudents', 'removeStudent', 'classEnding', 'goesWithEndedClass', 'ofEndedClass', 'endClass', 'setGroupWork', 'copyForward', 'lookupCode', 'upsertVendorDistrict', 'vendorDropped', 'dueForSync',
  'sweep', 'teacherTeam', 'classView', 'teacherGone', 'classesEndingWith', 'heldOwnLists', 'confirmOwnLists', 'setCertificateMoves',
]

test('every method of the service either asks whether a student waits, or signs nobody in', async () => {
  const { service } = await feedWorld()
  assert.deepEqual([...Object.keys(ASKS), ...NO_WAY_IN].sort(), Object.keys(service).sort(), 'a new method: say here which it is')
})

for (const [name, { before, ask, card = false }] of Object.entries(ASKS)) {
  test(`${name} waits for the answer${card ? ', but for a card from before many names changed' : ', for one student as for a whole class'}`, async () => {
    for (const [moved, mark] of [[0, null], [1, 'wasNamed'], [12, 'renamed']]) {
      const w = await renumbering()
      await before?.(w)
      if (moved) await w.sync(twelve(moved))
      const row = await w.one('b0')
      assert.deepEqual([Boolean(row.wasNamed), Boolean(row.renamed)], [mark === 'wasNamed', mark === 'renamed'])
      const opens = !mark || (card && mark === 'renamed')
      const opened = await ask(w).then(Boolean, (error) => { if (opens || !error.code) throw error; return false })
      assert.equal(opened, opens, `${name}, ${mark || 'nothing waits'}`)
    }
  })
}

const placeOf = (w, id) => has(w, 'bk0', id).then((role) => role ?? null)

test('the answer leaves the places in a class as they are: a role given by hand stays, and one taken away stays away', async () => {
  for (const same of [true, false]) {
    const w = await renumbering()
    const { projectId } = await w.stores.classes.findOne({ _id: w.classId })
    const rowOf = async (id) => ({ projectId, userId: (await w.one(id)).userId })
    await w.stores.projectAccess.updateOne(await rowOf('b1'), { $set: { role: 'editor' } })
    await w.stores.projectAccess.deleteOne(await rowOf('b3'))
    await w.sync(twelve(12))
    await w.service.confirmRenamed(ADMIN, w.connectionId, (await w.view()).renumbered.key, same)
    await w.sync(twelve(12))
    // (a new student has a place of their own, not the one from before)
    assert.deepEqual([await placeOf(w, 'b0'), await placeOf(w, 'b1'), await placeOf(w, 'b3')], ['viewer', same ? 'editor' : 'viewer', null])
  }
})

test('a class goes to another teacher while its students wait: the places go with it, and one that had to wait comes with the answer', async () => {
  for (const [moved, ends] of [[1, 'same'], [1, 'new'], [1, 'corrected'], [12, 'same'], [12, 'new'], [12, 'corrected']]) {
    const w = await renumbering()
    const handed = (count) => {
      const roster = twelve(count)
      roster.users.push({ externalId: 'bt9', role: 'teacher', first: 'Una', last: 'Moss', email: null, grades: [], orgIds: ['s2'], status: 'active' })
      roster.enrollments = roster.enrollments.map((e) => (e.externalId === 'bte0' ? { ...e, userId: 'bt9' } : e))
      return roster
    }
    await w.sync(handed(moved))
    const { source, districtId } = await w.one('bt9')
    const { userId } = await w.service.signInRostered({ source, districtId, externalId: 'bt9', types: ['teacher'] })
    assert.equal((await w.stores.classes.findOne({ _id: w.classId })).teacherUserId, userId)
    // one of many keeps the place their card opens; one asked about alone waits for theirs
    assert.equal(await placeOf(w, 'b0'), moved === 12 ? 'viewer' : null)
    if (ends === 'corrected') await w.sync(handed(0))
    else if (moved === 1) await w.service.sameStudent(ADMIN, w.classId, 'b0', ends === 'same')
    else await w.service.confirmRenamed(ADMIN, w.connectionId, (await w.view()).renumbered.key, ends === 'same')
    for (const id of ['b0', 'b5']) {
      assert.equal(await placeOf(w, id), 'viewer', `${moved}, ${ends}, ${id}`)
      assert.equal((await w.one(id)).placesWait, undefined)
    }
    assert.equal((await w.one('b0')).userId === w.ada, ends !== 'new')
  }
})

test('a card nobody has used yet goes with the name it was printed for', async () => {
  // one of a class, and a whole class: b5 has a card and has never signed in
  for (const [moved, answer] of [[6, null], [12, true], [12, false]]) {
    const w = await renumbering()
    if (moved === 6) await w.stores.identities.updateMany({ externalId: { $in: ['b0', 'b1'] } }, { $set: { claimedAt: null } })
    const card = await w.cardOf('b5')
    await w.sync(twelve(moved))
    if (answer !== null) await w.service.confirmRenamed(ADMIN, w.connectionId, (await w.view()).renumbered.key, answer)
    assert.equal((await w.one('b5')).first, 'Gus')
    if (answer) assert.ok(await w.open(card))
    else await assert.rejects(w.open(card), { code: 'not_found' })
    assert.ok(await w.open(await w.cardOf('b5')))
    // the same names again take no card away
    const kept = await w.cardOf('b5')
    await w.sync(twelve(moved))
    assert.ok(await w.open(kept))
  }
})

test('a sync that changes a name while cards are printed: no card under the name from before is left', async () => {
  // asked about alone, waiting with a whole class, and never signed in, so nobody is asked
  for (const [id, moved, code] of [['b0', 1, 'ask_teacher'], ['b0', 12, 'name_waits'], ['b5', 6, null]]) {
    for (const alone of [true, false]) {
      const w = await renumbering()
      if (moved === 6) await w.stores.identities.updateMany({ externalId: { $in: ['b0', 'b1'] } }, { $set: { claimedAt: null } })
      const own = w.stores.identities.updateOne
      let seen = null
      w.stores.identities.updateOne = async (filter, change, ...rest) => {
        if (filter._id === (await w.one(id))._id && (change.$push?.cardsWaiting || change.$set?.cardHash) && !seen) {
          w.stores.identities.updateOne = own
          await w.sync(twelve(moved))
          seen = await w.one(id)
        }
        return own.call(w.stores.identities, filter, change, ...rest)
      }
      const print = w.service.cards(as(w.teacher), w.classId, alone ? { studentId: id } : {})
      if (alone && code) await assert.rejects(print, { code })
      else {
        const card = (await print).cards.find((one) => one.studentId === id)
        assert.equal(card?.name, code ? undefined : 'Gus Z.')
        if (!code) assert.ok(await w.open(card))
      }
      assert.ok(seen, 'the sync came in between')
      if (code) assert.deepEqual(await w.one(id), seen, 'the row is as the sync left it')
    }
  }
})

test('up to three of a class are asked about one by one', async () => {
  const w = await renumbering()
  await w.sync(twelve(3))
  const { renumbered, asks } = await w.view()
  assert.equal(renumbered, undefined)
  // b2 has never signed in: a new name on it says nothing
  assert.deepEqual(asks.map((one) => [one.studentId, one.was, one.now]).sort(), [['b0', 'Ada Z.', 'Bo Z.'], ['b1', 'Bo Z.', 'Cy Z.']])
  // whoever oversees the roster may answer too, and is shown nothing of the class
  assert.equal(await w.service.sameStudent(ADMIN, w.classId, 'b0', true), null)
  assert.equal((await w.account(w.ada)).profile.firstName, 'Bo')
})

test('the same students, with new names', async () => {
  const w = await renumbering()
  await w.sync(twelve(12))
  const { key } = (await w.view()).renumbered
  await assert.rejects(w.service.confirmRenamed(as(w.teacher), w.connectionId, key, true), { code: 'not_found' })
  await assert.rejects(w.service.confirmRenamed(ADMIN, w.connectionId, 'another', true), { code: 'roster_changed' })
  assert.equal((await w.service.confirmRenamed(ADMIN, w.connectionId, key, true)).renumbered, undefined)
  assert.deepEqual(w.audit.filter((entry) => entry.action === 'roster.studentsConfirmed').map(({ details }) => details), [{ count: 12, mode: 'same' }])
  assert.equal(await w.open(w.old), w.ada)
  assert.equal((await w.account(w.ada)).profile.firstName, 'Bo')
  await w.sync(twelve(12))
  const { renumbered, asks } = await w.view()
  assert.deepEqual([renumbered, asks], [undefined, undefined])
  await assert.rejects(w.service.confirmRenamed(ADMIN, w.connectionId, key, true), { code: 'nothing_waits' })
})

test('while much of a class waits, each account that is open for them says so, and none after the answer', async () => {
  for (const same of [true, false]) {
    const w = await renumbering()
    const marked = () => w.stores.users.countDocuments({ 'classroom.askSince': { $exists: true } })
    await w.sync(twelve(12))
    assert.equal(await marked(), await w.stores.identities.countDocuments({ renamed: { $exists: true }, userId: { $ne: null } }))
    assert.ok(await marked() > 0)
    await w.service.confirmRenamed(ADMIN, w.connectionId, (await w.view()).renumbered.key, same)
    assert.equal(await marked(), 0)
  }
})

test('new students: accounts of their own, and what was there before goes after 30 days', async () => {
  const w = await renumbering()
  await w.sync(twelve(12))
  await w.service.confirmRenamed(ADMIN, w.connectionId, (await w.view()).renumbered.key, false)
  const { userId, first } = await w.one('b0')
  assert.ok(userId !== w.ada && first === 'Bo')
  await assert.rejects(w.open(w.old), { code: 'not_found' })
  const mine = await w.open(await w.cardOf('b0'))
  assert.notEqual(mine, w.ada)
  assert.equal(await w.stores.slates.countDocuments({ userId: mine }), 0)
  assert.equal((await w.account(w.ada)).profile.firstName, 'Ada')
  assert.ok((await w.account(w.ada)).classroom.archivedAt)
  await w.sync(twelve(12))
  await w.sweeps(28, DAY)
  assert.deepEqual(w.deleted.accounts, [])
  await w.sync(twelve(12))
  await w.sweeps(4, DAY)
  assert.equal(w.deleted.accounts.includes(w.ada), true)
  assert.equal(w.deleted.accounts.length, 2, 'the two who had signed in')
})

test('they left, and their ids come back under other names: their accounts are kept until somebody answers', async () => {
  const w = await renumbering()
  await w.leave(rosterOf())
  assert.ok((await w.one('b0')).archivedAt)
  await w.sync(twelve(12))
  assert.ok((await w.one('b0')).archivedAt, 'not brought back')
  assert.equal((await w.view()).renumbered.people, 12)
  await w.sweeps(40, DAY)
  assert.deepEqual(w.deleted.accounts, [])
  await w.sync(twelve(12))
  await w.service.confirmRenamed(ADMIN, w.connectionId, (await w.view()).renumbered.key, true)
  await w.sync(twelve(12))
  assert.equal(await w.open(await w.cardOf('b0')), w.ada)
})

test('a card nobody had used stops with the name on it: its class says so until the next one is printed', async () => {
  const w = await feedWorld({ first: twelve() })
  const cls = await w.stores.classes.findOne({ externalId: 'bk0' })
  const teacher = as(cls.teacherUserId)
  const stopped = async () => (await w.service.listClasses(teacher)).classes.find((c) => c.classId === cls._id).students.filter((s) => s.cardStopped).map((s) => s.studentId)
  const change = (id) => { const roster = twelve(); roster.users = roster.users.map((u) => (u.externalId === id ? { ...u, first: 'Zoe', last: 'Hart' } : u)); return roster }
  // no card yet: nothing stopped
  await w.sync(change('b3'))
  assert.deepEqual(await stopped(), [])
  await w.service.cards(teacher, cls._id)
  await w.sync(twelve())
  assert.deepEqual(await stopped(), ['b3'])
  await w.sync(twelve())
  assert.deepEqual(await stopped(), ['b3'])
  const { cards } = await w.service.cards(teacher, cls._id, { studentId: 'b3' })
  assert.deepEqual(await stopped(), [])
  // and one in use, answered with "New student"
  await w.service.signInWithCard(parse(cards[0].link))
  await w.sync(change('b3'))
  assert.deepEqual(await stopped(), [])
  await w.service.sameStudent(teacher, cls._id, 'b3', false)
  assert.deepEqual(await stopped(), ['b3'])
  assert.equal(CARD_STOPPED_LINE, 'This card no longer works because the name changed. Print it again.')
})

test('whoever is refused at the school portal reads the same words as with a card', () => {
  assert.equal(signInProblem('ask_teacher'), ASK_WHO)
})
