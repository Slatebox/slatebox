// A teacher's or admin's school id that comes with another name, over a real MongoDB: when it is the same person, who is
// asked when it may not be, what each answer does, two admins, many of a school at once, and sign-ins and links side by side
// with the sync that gives the id to another. (Students: scripts/roster-same-student-mongo.test.mjs.)
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { openReplicaSet, replicaSetUnavailable } from './mongo-replset.mjs'
import { ADMIN, feedWorld, rosterOf } from './fixtures/roster/school.mjs'
import { sessionsOver } from './fixtures/sessions.mjs'
import { anotherStaff, reconcile } from '../web/app/server/roster/reconcile.mjs'
import { ASK_ADMIN, NOT_YOURS } from '../web/app/server/roster/service.mjs'
import { renumberedStaffNote, sameStaffNote, signInProblem } from '../web/app/imports/ui/classes/school-signin.mjs'

const PORT = 'SLATEBOX_TEST_WORKSHOP_MONGO_PORT'
const skip = replicaSetUnavailable(PORT)
let mongo
before(async () => { if (!skip) mongo = await openReplicaSet(PORT) })
after(async () => { await mongo?.close() })

const as = (userId) => ({ kind: 'person', userId })
const refusal = (error) => error.code
const NIA = { first: 'Nia', last: 'Bright', email: 'nbright@mvsd.example' }
const EXTRA = [['adm2', 'administrator', 'Lea', 'Stone'], ['t3', 'teacher', 'Omar', 'Reyes'], ['t4', 'teacher', 'Tom', 'Vale'], ['t5', 'teacher', 'Uma', 'Wolf'], ['t6', 'teacher', 'Eve', 'Hale']]
/** The sample school with one more admin and four more teachers, co-teachers of one class; changes: { id: { first?, last?, email? } }. */
function school(changes = {}, { leave = [] } = {}) {
  const roster = rosterOf()
  const t2 = roster.users.find((u) => u.externalId === 't2')
  const adm = roster.users.find((u) => u.externalId === 'adm')
  roster.users.push(...EXTRA.map(([externalId, role, first, last]) => ({ ...(role === 'teacher' ? t2 : adm), externalId, first, last, email: `${externalId}@mvsd.example` })))
  const place = roster.enrollments.find((e) => e.classId === 'k-bio-3' && e.userId === 't1')
  roster.enrollments.push(...['t3', 't4', 't5', 't6'].map((id) => ({ ...place, externalId: `e-${id}`, userId: id, primary: false })))
  roster.enrollments = roster.enrollments.filter((e) => !leave.includes(e.userId))
  roster.users = roster.users.filter((u) => !leave.includes(u.externalId)).map((u) => ({ ...u, ...changes[u.externalId] }))
  return roster
}

async function staffWorld(run, { linked = ['t2'], first = school(), mail = true } = {}) {
  const db = mongo.client.db(`roster_staff_${randomUUID().slice(0, 8)}`)
  for (const name of ['identities', 'classes']) await db.collection(name).createIndex({ connectionId: 1, externalId: 1 }, { unique: true })
  await db.collection('users').createIndex({ 'emails.address': 1 }, { unique: true, partialFilterExpression: { 'emails.address': { $exists: true } } })
  try {
    // held: what runs once, just before a store is written to by a change that fits
    const held = { store: null, fits: null, run: null }
    const collection = (name) => {
      const real = db.collection(name)
      const first = (method) => async (...args) => {
        if (held.run && held.store === name && held.fits(method, ...args)) { const { run: now } = held; held.run = null; await now() }
        return real[method](...args)
      }
      return new Proxy(real, { get: (_, key) => (['updateOne', 'insertOne'].includes(key) ? first(key) : typeof real[key] === 'function' ? real[key].bind(real) : real[key]) })
    }
    const w = await feedWorld({ first, collection })
    const ended = []
    Object.assign(w.io, { sendsMail: () => mail, endSchoolSessions: async (userId) => { ended.push(userId) } })
    const row = (id = 't2') => w.stores.identities.findOne({ externalId: id })
    const who = async (id = 't2') => { const { source, districtId } = await w.connection(); return { source, districtId, externalId: id, types: ['teacher'] } }
    Object.assign(w, {
      held, ended, row, who,
      portal: async (id = 't2') => w.service.signInRostered(await who(id)).then((out) => out.userId, refusal),
      link: async (userId, id = 't2') => w.service.linkAccount(as(userId), await who(id)).then((out) => out.userId, refusal),
      own: (_id, address) => w.stores.users.insertOne({ _id, profile: { firstName: _id, lastName: '' }, emails: [{ address, verified: true }] }),
      account: (userId) => w.stores.users.findOne({ _id: userId }),
      classes: async (userId) => (await w.stores.classes.find({ teacherUserId: userId }).toArray()).map((one) => one.externalId).sort(),
      view: async (userId = ADMIN.userId) => (await w.service.status(as(userId))).connections[0],
      same: (id, answer, userId = ADMIN.userId) => w.service.sameStaff(as(userId), w.connectionId, id, answer),
    })
    for (const id of linked) {
      const made = (await row(id)).userId
      const { email } = await row(id)
      if (made) await w.stores.users.updateOne({ _id: made }, { $set: { 'emails.0.verified': true } })
      else await w.own(`own-${id}`, email)
      assert.equal(await w.link(made || `own-${id}`, id), made || `own-${id}`)
    }
    w.ada = (await row()).userId
    if (w.ada) await w.stores.slates.insertOne({ _id: 'hers', userId: w.ada, options: {} })
    return await run(w)
  } finally {
    await db.dropDatabase()
  }
}

test('what reads as another person: both names, or one and the address; one name or the address alone does not', () => {
  const ada = { first: 'Ada', last: 'Okafor', email: 'aokafor@x.example' }
  for (const [after, other] of [
    [{ ...ada, first: 'Nia', last: 'Bright' }, true], [{ ...ada, ...NIA }, true],
    [{ ...ada, last: 'Bright', email: 'abright@x.example' }, true], [{ ...ada, first: 'Nia', email: 'nokafor@x.example' }, true],
    [{ ...ada, last: 'Bright' }, false], [{ ...ada, first: 'Addie' }, false], [{ ...ada, email: 'ada@x.example' }, false], [{ ...ada, email: 'AOkafor@x.example', last: 'Bright' }, false],
    [{ ...ada, last: 'Bright', email: null }, false], [{ ...ada, first: '', last: 'Bright' }, false], [{ ...ada, first: 'Okafor', last: 'Ada' }, false],
    [{ ...ada, first: 'Áda Marie', last: 'OKAFOR', email: 'am@x.example' }, false], [{ ...ada, last: 'Bright Okafor', email: 'ab@x.example' }, false],
  ]) assert.equal(anotherStaff(ada, after), other, JSON.stringify(after))
})

test('a student\'s row and a staff row are each read by their own rule', () => {
  const row = (more) => ({ externalId: 'x', first: 'Ada', last: 'Okafor', email: null, userId: 'a', claimedAt: new Date(), linkedAt: null, schoolIds: [], ...more })
  const plan = (role, name) => reconcile({ mapped: { people: [{ externalId: 'x', role, ...name }], classes: [] }, identities: [row({ role })] }).people
  assert.deepEqual(plan('teacher', { first: 'Nia', last: 'Okafor' }).ask, undefined)
  assert.deepEqual(plan('student', { first: 'Nia', last: 'Okafor' }).ask, ['x'])
  assert.deepEqual(plan('teacher', { first: 'Nia', last: 'Bright' }).ask, ['x'])
})

test('the words: the same at the portal and on the server, and only one answer to somebody\'s own question', () => {
  assert.equal(signInProblem('ask_admin'), ASK_ADMIN)
  const own = sameStaffNote({ now: 'Nia Bright', was: 'Ada Okafor', own: true })
  assert.deepEqual([own.same, Boolean(own.fresh && own.contact)], [undefined, true])
  assert.match(renumberedStaffNote({ people: 7 }).title, /^7 staff members came with other names$/)
})

for (const [name, change] of Object.entries({
  'both names and the address': NIA,
  'one name and the address': { last: 'Bright', email: NIA.email },
})) {
  test(`${name} change on a linked row: the school's sign-in opens nothing of the account, and a new person links their own`, { skip }, () => staffWorld(async (w) => {
    const taught = await w.classes(w.ada)
    assert.ok(taught.length)
    // a sign-in that had its ticket already, before the sync
    assert.equal(await w.service.opensFromPortal(w.ada), true)
    await w.sync(school({ t2: change }))
    assert.equal(await w.service.opensFromPortal(w.ada), false)
    assert.equal(await w.portal(), 'link_account')
    assert.deepEqual(w.ended, [w.ada], 'their open sessions from the portal end')
    assert.equal((await w.service.schoolOf(await w.who())).renamed, true)
    assert.equal(await w.link(w.ada), 'ask_admin')
    assert.deepEqual(await w.classes(w.ada), taught, 'nothing moved yet')
    await w.own('other', 'other@mvsd.example')
    assert.equal(await w.link('other'), 'wrong_account')
    await w.own('nia', NIA.email)
    assert.equal(await w.link('nia'), 'nia')
    assert.equal(await w.portal(), 'nia')
    assert.equal((await w.view()).staffAsks, undefined, 'the question is answered')
    // the classes the school lists with the id go to them, as when a teacher left; the account from before keeps its slates
    assert.deepEqual([await w.classes('nia'), await w.classes(w.ada)], [taught, []])
    assert.equal((await w.stores.slates.findOne({ _id: 'hers' })).userId, w.ada)
    assert.equal((await w.account(w.ada)).profile.firstName, 'Ada')
    assert.equal(await w.link(w.ada), 'ask_admin')
    await w.sync(school({ t2: change }))
    assert.equal(await w.portal(), 'nia')
  }))
}

test('the same address under two other names: nobody signs in or links until an admin says who it is', { skip }, () => staffWorld(async (w) => {
  const change = { first: 'Nia', last: 'Bright' }
  await w.sync(school({ t2: change }))
  assert.equal(await w.portal(), 'ask_admin')
  assert.equal(await w.link(w.ada), 'not_found')
  assert.deepEqual((await w.view()).staffAsks, [{ staffId: 't2', now: 'Nia Bright', was: 'Ada Okafor' }])
  await w.same('t2', true)
  assert.equal(await w.portal(), w.ada, 'the same person, under a new name')
  assert.equal((await w.view()).staffAsks, undefined)
  await w.sync(school({ t2: change }))
  assert.equal(await w.portal(), w.ada, 'asked once')
}))

test('the portal\'s sessions of the account end with the sync that asks; one by password, and everybody else\'s, stay', { skip }, () => staffWorld(async (w) => {
  const sessions = sessionsOver(w.stores.users)
  w.io.endSchoolSessions = sessions.endSchoolSessions
  const { open } = sessions
  const other = (await w.row('t1')).userId ?? await w.own('someone', 'someone@mvsd.example').then(() => 'someone')
  const pages = [await open.portal(w.ada), await open.password(w.ada), await open.portal(other)]
  const standing = () => Promise.all(pages.map((one) => one.stands()))
  // one name alone changes nothing
  await w.sync(school({ t2: { last: 'Bright' } }))
  assert.deepEqual(await standing(), [true, true, true])
  await w.sync(school({ t2: { first: 'Nia', last: 'Stone' } }))
  assert.deepEqual(await standing(), [false, true, true])
  // the page that was open is refused from here on, and comes back with nothing
  await assert.rejects(pages[0].trade(), { error: 'try-again' })
  await assert.rejects(open.kept(w.ada, pages[0].token), /only while it stands/)
  assert.ok(await open.kept(w.ada, pages[1].token))
}))

test('an admin says it is a new person: the account is theirs no more, and nobody loses anything of their own', { skip }, () => staffWorld(async (w) => {
  const taught = await w.classes(w.ada)
  await w.sync(school({ t2: { first: 'Nia', last: 'Bright' } }))
  await w.same('t2', false)
  const got = await w.portal()
  assert.notEqual(got, w.ada)
  assert.equal(await w.link(w.ada), 'ask_admin')
  const ada = await w.account(w.ada)
  assert.deepEqual([ada.profile.firstName, ada.isDisabled ?? false, ada.emails[0].verified], ['Ada', false, true])
  assert.equal((await w.stores.slates.findOne({ _id: 'hers' })).userId, w.ada)
  // as when the school takes a teacher away: the classes stay where they are and wait, and the one who left has no part in them
  assert.deepEqual(await w.classes(w.ada), taught)
  await w.sync(school({ t2: { first: 'Nia', last: 'Bright' } }))
  assert.ok((await w.stores.classes.find({ teacherUserId: w.ada }).toArray()).every((one) => one.teacherLeft === w.ada))
  assert.deepEqual((await w.service.listClasses(as(w.ada))).classes ?? [], [])
}))

test('what happens to the classes is what happens when the school takes the teacher away', { skip }, async () => {
  const state = (w) => async () => (await w.stores.classes.find({ teacherUserId: w.ada }).toArray()).map((one) => [one.externalId, one.teacherLeft === w.ada, Boolean(one.archivedAt)])
  const left = await staffWorld(async (w) => { await w.leave(school({}, { leave: ['t2'] })); return state(w)() })
  const answered = await staffWorld(async (w) => { await w.sync(school({ t2: NIA })); await w.same('t2', false); await w.sync(school({ t2: NIA })); return state(w)() })
  assert.ok(answered.length)
  assert.deepEqual(answered.map(([, waits]) => waits), left.map(([, waits]) => waits))
})

test('one name alone, the address alone, or a list that says less: nothing happens', { skip }, () => staffWorld(async (w) => {
  for (const change of [{ last: 'Bright' }, { first: 'Addie', last: 'Bright' }, { first: 'Addie', last: 'Bright', email: 'addie@mvsd.example' }, { first: 'Addie', last: 'Bright', email: '' }]) {
    await w.sync(school({ t2: change }))
    assert.equal(await w.portal(), w.ada, JSON.stringify(change))
    assert.equal((await w.view()).staffAsks, undefined)
  }
  assert.deepEqual(w.ended, [])
}))

test('a name that comes back as it was asks nothing any more', { skip }, () => staffWorld(async (w) => {
  await w.sync(school({ t2: NIA }))
  await w.sync(school())
  assert.equal(await w.portal(), w.ada)
  assert.equal((await w.view()).staffAsks, undefined)
}))

test('a row nobody has linked takes the new name, and starts without the account made for the person before', { skip }, () => staffWorld(async (w) => {
  const made = w.ada
  await w.sync(school({ t2: NIA }))
  assert.deepEqual([(await w.row()).first, (await w.view()).staffAsks], ['Nia', undefined])
  assert.notEqual((await w.row()).userId, made)
  await w.own('nia', NIA.email)
  assert.equal(await w.portal(), 'link_account')
  assert.equal(await w.link('nia'), 'nia')
  assert.equal((await w.account(made)).profile.firstName, 'Ada')
}, { linked: [] }))

for (const [name, spoil] of [
  ['somebody has signed in to it some other way', (w) => w.stores.users.updateOne({ _id: w.ada }, { $set: { 'services.resume.loginTokens': [{ hashedToken: 'x', when: new Date() }] } })],
  ['the new address has an account', (w) => w.own('nia', NIA.email)],
  ['nobody ever opened it', () => {}],
]) {
  test(`an unlinked row under a new name, when ${name}: that account stays as it is, and is not theirs`, { skip }, () => staffWorld(async (w) => {
    await spoil(w)
    await w.sync(school({ t2: NIA }))
    const got = await w.portal()
    assert.notEqual(got, w.ada)
    assert.equal((await w.account(w.ada)).profile.firstName, 'Ada')
  }, { linked: [], mail: false }))
}

for (const address of [true, false]) {
  test(`signed in through the school without linking (${address ? 'no mail here' : 'no address in the roster'}): as linked`, { skip }, () => {
    const mine = address ? {} : { email: '' }
    return staffWorld(async (w) => {
      assert.equal(await w.portal(), w.ada)
      await w.sync(school({ t2: { ...NIA, ...mine } }))
      assert.equal(await w.portal(), 'ask_admin')
      await w.same('t2', false)
      const now = await w.portal()
      assert.ok(await w.account(now))
      assert.notEqual(now, w.ada)
      assert.equal((await w.account(now)).profile.firstName, 'Nia')
    }, { linked: [], mail: false, first: school({ t2: mine }) })
  })
}

test('a sync gives the id to another as a first sign-in is under way: refused, and the next one is the new person\'s', { skip }, () => staffWorld(async (w) => {
  Object.assign(w.held, { store: 'identities', fits: (method, _, change) => method === 'updateOne' && Object.keys(change.$set ?? {}).join() === 'claimedAt', run: () => w.sync(school({ t2: { ...NIA, email: '' } })) })
  assert.equal(await w.portal(), 'ask_admin')
  assert.equal(w.held.run, null, 'the sync ran in between')
  assert.deepEqual([(await w.row()).first, (await w.row()).claimedAt ?? null], ['Nia', null])
  assert.equal((await w.account(await w.portal())).profile.firstName, 'Nia')
}, { linked: [], first: school({ t2: { email: '' } }) }))

test('a sync gives the id to another as somebody links it: the link is not made', { skip }, () => staffWorld(async (w) => {
  await w.stores.users.updateOne({ _id: w.ada }, { $set: { 'emails.0.verified': true } })
  Object.assign(w.held, { store: 'identities', fits: (method, _, change) => method === 'updateOne' && Boolean(change.$set?.linkedAt), run: () => w.sync(school({ t2: NIA })) })
  assert.equal(await w.link(w.ada), 'linked')
  assert.equal(w.held.run, null)
  assert.equal((await w.row()).linkedAt ?? null, null)
  assert.notEqual(await w.portal(), w.ada)
}, { linked: [] }))

test('two admins: whoever is asked about cannot answer it, the other one can, and once', { skip }, () => staffWorld(async (w) => {
  const [pat, lea] = [(await w.row('adm')).userId, (await w.row('adm2')).userId]
  await w.portal('adm'); await w.portal('adm2')
  await w.sync(school({ adm: { first: 'Nia', last: 'Bright' } }))
  assert.equal((await w.view(pat)).staffAsks[0].own, true)
  assert.equal((await w.view(lea)).staffAsks[0].own, undefined)
  await assert.rejects(w.same('adm', true, pat), { code: 'not_yours', message: NOT_YOURS })
  assert.equal(await w.portal('adm'), 'ask_admin')
  await Promise.all([w.same('adm', false, lea), w.same('adm', false, lea)])
  assert.equal((await w.stores.identities.find({ userId: pat }).toArray()).length, 1, 'one row for whoever had it')
  assert.ok(!(await w.connection()).adminUserIds.includes(pat))
  await assert.rejects(w.service.syncNow(as(pat), w.connectionId), { code: 'not_found' })
  assert.equal(await w.portal('adm2'), lea)
}, { linked: ['adm', 'adm2'] }))

test('the only admin is asked about: the server\'s administrator answers', { skip }, () => staffWorld(async (w) => {
  const pat = (await w.row('adm')).userId
  await w.stores.connections.updateOne({ _id: w.connectionId }, { $set: { ownerUserId: null } })
  assert.deepEqual((await w.connection()).adminUserIds, [pat])
  await assert.rejects(w.same('adm', true), { code: 'not_found' })
  await w.sync(school({ adm: { first: 'Nia', last: 'Bright' } }, { leave: ['adm2'] }))
  await assert.rejects(w.same('adm', true, pat), { code: 'not_yours' })
  assert.equal((await w.service.unattendedRosters(ADMIN))[0].staffAsks.length, 1)
  await w.same('adm', true)
  assert.equal(await w.portal('adm'), pat)
  // or they say themselves that it is a new person, who links an account of their own and oversees the roster from then on
  await w.sync(school({ adm: { first: 'Zoe', last: 'Marsh', email: 'zmarsh@mvsd.example' } }, { leave: ['adm2'] }))
  await w.same('adm', false, pat)
  await w.own('zoe', 'zmarsh@mvsd.example')
  assert.equal(await w.portal('adm'), 'link_account')
  assert.equal(await w.link('zoe', 'adm'), 'zoe')
  assert.deepEqual((await w.connection()).adminUserIds, ['zoe'])
}, { linked: ['adm'], first: school({}, { leave: ['adm2'] }) }))

test('a co-teacher\'s place: kept by the same person, ended for the one before, and the new person\'s once they link', { skip }, () => staffWorld(async (w) => {
  const omar = (await w.row('t3')).userId
  const { projectId } = await w.stores.classes.findOne({ externalId: 'k-bio-3' })
  const place = (userId) => w.stores.projectAccess.findOne({ projectId, userId }).then((one) => one?.role ?? null)
  assert.equal(await place(omar), 'editor')
  const change = { first: 'Ida', last: 'Moss', email: 'imoss@mvsd.example' }
  await w.sync(school({ t3: change }))
  await w.same('t3', true)
  assert.equal(await place(omar), 'editor')
  await w.sync(school({ t3: { first: 'Kai', last: 'Lund', email: 'klund@mvsd.example' } }))
  await w.same('t3', false)
  assert.equal(await place(omar), null)
  await w.own('kai', 'klund@mvsd.example')
  assert.equal(await w.link('kai', 't3'), 'kai')
  assert.deepEqual([await place('kai'), await place(omar)], ['editor', null])
}, { linked: ['t3'] }))

const everybody = (from = 0) => Object.fromEntries(['t1', 't2', 't3', 't4', 't5', 't6', 'adm', 'adm2'].map((id, i) => [id, { first: ['Xia', 'Yan', 'Zed', 'Ugo', 'Vic', 'Wes', 'Ron', 'Sal'][i], last: ['Abel', 'Bond', 'Cole', 'Dunn', 'East', 'Ford', 'Gray', 'Hunt'][i], email: `new${from}-${id}@mvsd.example` }]))
for (const same of [true, false]) {
  test(`a whole school's staff under other names: one question, and nobody changed until it is answered (${same ? 'the same people' : 'new people'})`, { skip }, () => staffWorld(async (w) => {
    const [t2, adm] = [(await w.row('t2')).userId, (await w.row('adm')).userId]
    const before = await w.picture()
    await w.sync(school(everybody()))
    assert.deepEqual(await w.picture(), before)
    const view = await w.view(adm)
    assert.deepEqual([view.staffRenumbered.people, view.staffAsks, view.renumbered], [8, undefined, undefined])
    assert.deepEqual(w.ended, [], 'open sessions go on, so somebody can answer')
    assert.equal(await w.portal('t2'), 'ask_admin')
    assert.equal(await w.portal('adm'), 'ask_admin')
    // one of the admins it is about may answer for all but themselves: nobody else might be left to
    await w.service.confirmRenamed(as(adm), w.connectionId, view.staffRenumbered.key, same)
    const logged = () => w.audit.filter((entry) => entry.action === 'roster.staffConfirmed').map(({ details }) => details)
    assert.deepEqual(logged(), [{ count: 8, mode: same ? 'same' : 'new' }])
    assert.equal((await w.view()).staffRenumbered, undefined)
    assert.equal((await w.row('t2')).first, 'Yan')
    if (same) {
      assert.deepEqual([await w.portal('t2'), await w.portal('adm')], [t2, 'link_account'])
      assert.deepEqual((await w.view(adm)).staffAsks.map((one) => [one.staffId, one.own]), [['adm', true]])
      await w.same('adm', true)
      assert.deepEqual(logged()[1], { count: 1, mode: 'same' })
      assert.equal(await w.portal('adm'), adm)
    }
    else {
      assert.ok(![t2, adm].includes(await w.portal('t2')) && ![t2, adm].includes(await w.portal('adm')))
      assert.deepEqual([...w.ended].sort(), [t2, adm].sort())
      assert.equal((await w.stores.slates.findOne({ _id: 'hers' })).userId, t2)
    }
    await w.sync(school(everybody()))
    assert.equal((await w.view()).staffRenumbered, undefined, 'asked once')
  }, { linked: ['t2', 'adm'] }))
}

test('a school puts its list right: many names wait no more; and students and staff are asked about apart', { skip }, () => staffWorld(async (w) => {
  const t2 = (await w.row('t2')).userId
  await w.sync(school(everybody()))
  const { key } = (await w.view()).staffRenumbered
  await w.sync(school(everybody(1)))
  await assert.rejects(w.service.confirmRenamed(ADMIN, w.connectionId, key, true), { code: 'roster_changed' })
  assert.equal(await w.portal('t2'), 'ask_admin')
  await w.sync(school())
  assert.equal((await w.view()).staffRenumbered, undefined)
  assert.equal(await w.portal('t2'), t2)
}, { linked: ['t2', 'adm'] }))
