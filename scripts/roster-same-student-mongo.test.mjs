// A student's school id that comes with another name, over a real MongoDB (scripts/roster-same-student.test.mjs has every
// case on in-memory stores): a card and the school's own sign-in, for one who was there all along and one who was away; much
// of a class at once; and a print and a first sign-in side by side with the sync that gives the ids to others.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { openReplicaSet, replicaSetUnavailable } from './mongo-replset.mjs'
import { ADMIN, feedWorld, rosterOf, twelve } from './fixtures/roster/school.mjs'

const PORT = 'SLATEBOX_TEST_WORKSHOP_MONGO_PORT'
const skip = replicaSetUnavailable(PORT)
let mongo
before(async () => { if (!skip) mongo = await openReplicaSet(PORT) })
after(async () => { await mongo?.close() })

const parse = (link) => { const [, cardId, secret] = /\/c\/card\/([^#]+)#s=(.+)$/.exec(link); return { cardId, secret } }
const as = (userId) => ({ kind: 'person', userId })
function named(first, last) {
  const roster = rosterOf()
  roster.users = roster.users.map((u) => (u.externalId === 'u2' ? { ...u, first, last } : u))
  return roster
}
const without = () => rosterOf({ users: (u) => u.externalId !== 'u2', enrollments: (e) => e.userId !== 'u2' })

for (const away of [false, true]) {
  test(`on MongoDB: an id under another name, of a student who was ${away ? 'away' : 'there'}: nobody signs in until it is answered, and a new one starts empty`, { skip }, async (t) => {
    const db = mongo.client.db(`roster_same_${randomUUID().slice(0, 8)}`)
    await db.collection('identities').createIndex({ connectionId: 1, externalId: 1 }, { unique: true })
    await db.collection('classes').createIndex({ connectionId: 1, externalId: 1 }, { unique: true })
    try {
      const w = await feedWorld({ collection: (name) => db.collection(name) })
      const bio = await w.stores.classes.findOne({ externalId: 'k-bio-3' })
      const row = () => w.stores.identities.findOne({ externalId: 'u2' })
      const card = async () => (await w.service.cards(as(bio.teacherUserId), bio._id, { studentIds: ['u2'] })).cards.find((one) => one.studentId === 'u2')
      const byCard = async (one) => (await w.service.signInWithCard(parse(one.link))).userId
      const bySchool = async () => { const { source, districtId } = await row(); return (await w.service.signInRostered({ source, districtId, externalId: 'u2', types: ['student'] })).userId }
      const what = async (run) => run().then((userId) => userId, (error) => error.code)
      const old = await card()
      const before = await byCard(old)
      await w.stores.slates.insertOne({ _id: 'work', userId: before, projectId: bio.projectId, options: {} })
      if (away) await w.leave(without())
      await w.sync(named('Ben', 'Ito'))
      const { profile } = await w.stores.users.findOne({ _id: before })
      const seen = { card: await what(() => byCard(old)), school: await what(bySchool), name: profile.firstName }
      t.diagnostic(JSON.stringify({ away, before, ...seen, work: await w.stores.slates.countDocuments({ userId: seen.school }) }))
      assert.deepEqual(seen, { card: 'ask_teacher', school: 'ask_teacher', name: 'Noah' })
      await w.service.sameStudent(as(bio.teacherUserId), bio._id, 'u2', false)
      const now = await byCard(await card())
      assert.notEqual(now, before)
      assert.equal(await w.stores.slates.countDocuments({ userId: now }), 0)
      assert.equal((await w.stores.slates.findOne({ _id: 'work' })).userId, before)
      assert.equal((await w.stores.users.findOne({ _id: now })).profile.firstName, 'Ben')
    } finally {
      await db.dropDatabase()
    }
  })
}

test('on MongoDB: said to be new, and the same student after all: one account with the work of both', { skip }, async () => {
  const db = mongo.client.db(`roster_after_${randomUUID().slice(0, 8)}`)
  await db.collection('identities').createIndex({ connectionId: 1, externalId: 1 }, { unique: true })
  try {
    const w = await feedWorld({ collection: (name) => db.collection(name) })
    const bio = await w.stores.classes.findOne({ externalId: 'k-bio-3' })
    const teacher = as(bio.teacherUserId)
    const row = () => w.stores.identities.findOne({ externalId: 'u2' })
    const card = async () => (await w.service.cards(teacher, bio._id, { studentIds: ['u2'] })).cards.find((one) => one.studentId === 'u2')
    const open = async (one) => (await w.service.signInWithCard(parse(one.link))).userId
    const made = async (userId, item, steps) => {
      await w.stores.collection('learnProgress').insertOne({ _id: `lib:${item}:${userId}`, projectId: `lib:${item}`, userId, learner: `user:${userId}`, steps: Object.fromEntries(Array.from({ length: steps }, (_, i) => [`s${i}`, { doneAt: new Date(w.at()) }])) })
      await w.stores.collection('learnResponses').insertOne({ _id: `lib:${item}:${userId}:q1`, enrollmentId: `lib:${item}:${userId}`, itemId: item, userId, answer: steps })
    }
    const before = await open(await card())
    await w.stores.slates.insertOne({ _id: 'first', userId: before, projectId: bio.projectId, options: {} })
    await made(before, 'tides', 1)
    await w.sync(named('Ben', 'Ito'))
    await w.service.sameStudent(teacher, bio._id, 'u2', false)
    const printed = await card()
    const now = await open(printed)
    await w.stores.slates.insertOne({ _id: 'second', userId: now, projectId: bio.projectId, options: {} })
    await made(now, 'tides', 3)
    await made(now, 'maps', 1)
    // two presses at once, by the teacher and by whoever oversees the roster
    await Promise.all([w.service.sameAfterAll(teacher, bio._id, 'u2'), w.service.sameAfterAll(ADMIN, bio._id, 'u2')])
    assert.equal(await open(printed), before)
    assert.equal((await row()).joining, undefined)
    for (const _id of ['first', 'second']) { const slate = await w.stores.slates.findOne({ _id }); assert.deepEqual([slate.userId, slate.projectId], [before, bio.projectId], _id) }
    const answers = (await w.stores.collection('learnResponses').find({ userId: before }).toArray()).map((one) => [one._id, one.enrollmentId, one.answer]).sort()
    assert.deepEqual(answers, [[`lib:maps:${before}:q1`, `lib:maps:${before}`, 1], [`lib:tides:${before}:q1`, `lib:tides:${before}`, 3]])
    assert.equal(await w.stores.collection('learnProgress').countDocuments({ userId: now }), 0)
    const [kept] = await w.stores.collection('rosterKeptCourses').find({ both: true }).toArray()
    assert.deepEqual([kept.userId, kept.kept, kept.rows.learnResponses[0].answer], [now, 'now', 1])
    assert.equal(w.audit.filter(({ details }) => details?.mode === 'undone').length, 1)
  } finally {
    await db.dropDatabase()
  }
})

/** A class of 12 on a database of its own (fixtures twelve), each with a name of their own and a card. */
async function withClass(run) {
  const db = mongo.client.db(`roster_many_${randomUUID().slice(0, 8)}`)
  await db.collection('identities').createIndex({ connectionId: 1, externalId: 1 }, { unique: true })
  await db.collection('classes').createIndex({ connectionId: 1, externalId: 1 }, { unique: true })
  try {
    // held: what runs once, just before the named store is written to by a change that fits
    const held = { store: null, fits: null, run: null }
    const collection = (name) => {
      const real = db.collection(name)
      const first = (method) => async (...args) => {
        if (held.run && held.store === name && held.fits(method, ...args)) { const { run } = held; held.run = null; await run() }
        return real[method](...args)
      }
      return new Proxy(real, { get: (_, key) => (['updateOne', 'insertOne'].includes(key) ? first(key) : typeof real[key] === 'function' ? real[key].bind(real) : real[key]) })
    }
    const w = await feedWorld({ first: twelve(), collection })
    const cls = await w.stores.classes.findOne({ externalId: 'bk0' })
    const print = async () => (await w.service.cards(as(cls.teacherUserId), cls._id)).cards
    await run(Object.assign(w, {
      cls, print, held,
      one: (id) => w.stores.identities.findOne({ externalId: id }),
      account: (_id) => w.stores.users.findOne({ _id }),
      cardOf: async (id) => (await print()).find((card) => card.studentId === id),
      open: async (card) => (await w.service.signInWithCard(parse(card.link))).userId,
      view: async () => (await w.service.status(ADMIN)).connections[0],
    }))
  } finally {
    await db.dropDatabase()
  }
}
const refusal = (error) => { if (!error.code || !error.status) throw error; return error.code }

for (const answer of ['same', 'new', 'corrected']) {
  test(`on MongoDB: much of a class under other names, then ${answer}`, { skip }, () => withClass(async (w) => {
    const card = await w.cardOf('b0')
    const never = await w.cardOf('b5')
    const ada = await w.open(card)
    await w.stores.slates.insertOne({ _id: 'work', userId: ada, projectId: w.cls.projectId, options: {} })
    await w.sync(twelve(12))
    const { source, districtId } = await w.one('b0')
    const school = () => w.service.signInRostered({ source, districtId, externalId: 'b0', types: ['student'] }).then((out) => out.userId, refusal)
    assert.equal((await w.view()).renumbered.people, 12)
    assert.deepEqual([await w.open(card), await school(), await w.print()], [ada, 'ask_teacher', []])
    if (answer === 'corrected') await w.sync(twelve())
    else await w.service.confirmRenamed(ADMIN, w.connectionId, (await w.view()).renumbered.key, answer === 'same')
    assert.equal((await w.view()).renumbered, undefined)
    assert.equal(await w.stores.identities.countDocuments({ $or: [{ renamed: { $exists: true } }, { wasNamed: { $exists: true } }] }), 0)
    const now = await school()
    assert.equal(now === ada, answer !== 'new')
    assert.equal(await w.stores.slates.countDocuments({ userId: now }), answer === 'new' ? 0 : 1)
    assert.equal((await w.account(now)).profile.firstName, answer === 'corrected' ? 'Ada' : 'Bo')
    assert.equal(await w.open(card).catch(refusal), answer === 'new' ? 'not_found' : ada)
    // and a card nobody had used goes with the name on it
    assert.equal(await w.open(never).then(() => 'opens', refusal), answer === 'new' ? 'not_found' : 'opens')
  }))
}

const wait = (ms) => new Promise((done) => { setTimeout(done, ms) })
const ROUNDS = 40
/** How long a sync that changes names takes here: the other side starts at another moment of it each round. */
async function syncTime(w) {
  const from = performance.now()
  await w.sync(twelve(12))
  await w.sync(twelve())
  return (performance.now() - from) / 2
}

test('on MongoDB: cards printed while a sync gives the ids to others: each opens for the name on it, or for nobody', { skip }, (t) => withClass(async (w) => {
  const takes = await syncTime(w)
  const seen = { opens: 0, stopped: 0 }
  for (let round = 0; round < ROUNDS; round += 1) {
    const [cards] = await Promise.all([wait((takes * round) / ROUNDS).then(w.print), w.sync(twelve(round % 2 ? 0 : 12))])
    for (const card of cards) {
      const name = await w.service.cardName(parse(card.link)).then((out) => out.name, refusal)
      if (name === 'not_found') { seen.stopped += 1; continue }
      seen.opens += 1
      assert.equal(name, card.name.split(' ')[0], `round ${round}, ${card.studentId}`)
      assert.equal((await w.account((await w.one(card.studentId)).userId)).profile.firstName, name)
    }
  }
  t.diagnostic(JSON.stringify({ takes: Math.round(takes), ...seen }))
  assert.ok(seen.opens && seen.stopped, 'prints fell on both sides of the change')
}))

test('on MongoDB: a first sign-in while a sync gives the id to another: their own account, and the teacher is asked, or no way in', { skip }, (t) => withClass(async (w) => {
  const takes = await syncTime(w)
  const seen = { refused: 0, asked: 0, after: 0 }
  for (let round = 0; round < ROUNDS; round += 1) {
    const moved = round % 2 ? 0 : 3
    const card = await w.cardOf('b1')
    const [userId] = await Promise.all([wait((takes * round) / ROUNDS).then(() => w.open(card)).catch((error) => { refusal(error); return null }), w.sync(twelve(moved))])
    const row = await w.one('b1')
    if (!userId) seen.refused += 1
    else {
      // whoever came in with the card is in the account of the name on it, whatever the sync did
      assert.equal((await w.account(userId)).profile.firstName, card.name.split(' ')[0], `round ${round}`)
      if (row.wasNamed) seen.asked += 1
      else seen.after += 1
    }
    // as before their first sign-in, for the next round
    await w.stores.identities.updateMany({ externalId: { $in: ['b0', 'b1', 'b2'] } }, { $set: { claimedAt: null }, $unset: { wasNamed: '', cardHash: '', cardsWaiting: '' } })
    await w.stores.users.updateOne({ _id: row.userId }, { $set: { 'profile.firstName': row.first } })
  }
  t.diagnostic(JSON.stringify({ takes: Math.round(takes), ...seen }))
  assert.ok(seen.refused && seen.asked, 'sign-ins fell on both sides of the change')
}))

for (const [when, held] of [
  ['its first sign-in is written', { store: 'identities', fits: (method, _, change) => method === 'updateOne' && Object.keys(change.$set ?? {}).join() === 'claimedAt' }],
  ['its account is made', { store: 'users', fits: (method) => method === 'insertOne' }],
]) {
  test(`on MongoDB: a sync gives the id to another as the school's sign-in is under way, before ${when}`, { skip }, () => withClass(async (w) => {
    const { source, districtId, userId } = await w.one('b1')
    if (held.store === 'users') {
      await w.stores.identities.updateOne({ externalId: 'b1' }, { $set: { userId: null } })
      await w.stores.users.deleteOne({ _id: userId })
    }
    const school = () => w.service.signInRostered({ source, districtId, externalId: 'b1', types: ['student'] }).then((out) => out.userId, refusal)
    Object.assign(w.held, held, { run: () => w.sync(twelve(3)) })
    const got = await school()
    assert.equal(w.held.run, null, 'the sync ran in between')
    const row = await w.one('b1')
    assert.deepEqual([got, row.first, row.claimedAt ?? null, row.wasNamed], ['ask_teacher', 'Cy', null, undefined])
    // whoever has the id now comes in, to an account under their own name
    const now = await school()
    assert.equal(now, (await w.one('b1')).userId)
    assert.equal((await w.account(now)).profile.firstName, 'Cy')
  }))
}
