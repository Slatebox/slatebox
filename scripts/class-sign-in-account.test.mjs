// Which account a class sign-in opens (server/roster): a sign-in card or a class code opens a student account the
// roster made, and no other. A person listed as a student who has their own account gets no card, keeps their own
// account as it is, and opens the class as someone it is shared with. A roster file never links an account by address.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRosterService } from '../web/app/server/roster/service.mjs'
import { CONFIRM_ADDRESS, OWN_ACCOUNT_CARD, OWN_ACCOUNT_SIGN_IN, classAccount } from '../web/app/server/roster/class-account.mjs'
import { createClassLogin } from '../web/app/server/roster/class-login.mjs'
import { createJoinLimiter } from '../web/app/server/roster/class-codes.mjs'
import { readOneRosterZip } from '../web/app/server/roster/oneroster-csv.mjs'
import { createProjectAccess } from '../web/app/server/projects/project-access.mjs'
import { classroomRefusal } from '../web/app/imports/api/common/classroom.mjs'
import { linkQuestion, ownAccountNote } from '../web/app/imports/ui/classes/school-signin.mjs'
import { byName, memoryCollection } from './fixtures/roster/memory-store.mjs'
import { sampleZip, USERS_11, ENROLLMENTS } from './fixtures/roster/oneroster-sample.mjs'

const DAY = 24 * 60 * 60 * 1000
const admin = { kind: 'person', userId: 'district-admin' }
const as = (userId) => ({ kind: 'person', userId })
const app = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')

function world() {
  let clock = Date.parse('2026-09-01T12:00:00Z')
  let ids = 0
  const stores = Object.fromEntries(['users', 'organizations', 'permissions', 'projects', 'projectAccess', 'slates', 'connections', 'identities', 'classes', 'runs'].map((name) => [name, memoryCollection()]))
  const ended = []
  const logged = []
  const service = createRosterService({
    stores: { collection: byName(), ...stores },
    io: {
      newId: () => `id${(ids += 1)}`,
      now: () => clock,
      audit: async () => {},
      log: (line) => logged.push(line),
      codeKey: 'test-code-key',
      adminClaim: 'admin-claim',
      origin: () => 'https://app.example.test',
      isServerAdmin: async (userId) => userId === admin.userId,
      endSessions: async (userId) => { ended.push(userId) },
      endNamedAccess: async () => {}, membershipStarting: async () => {},
      async createAccount({ first, last, email, classroom }) {
        const _id = `acct${(ids += 1)}`
        await stores.users.insertOne({ _id, profile: { firstName: first, lastName: last }, emails: email ? [{ address: email, verified: false }] : [], createdByRoster: true, ...(classroom && { classroom }) })
        return _id
      },
      readers: { csv: (bytes) => readOneRosterZip(bytes) },
    },
  })
  const access = createProjectAccess({ projects: stores.projects, projectAccess: stores.projectAccess, users: stores.users })
  const login = createClassLogin({
    rosters: service, joinLimiter: createJoinLimiter(), tickets: { take: async (ticket) => (ticket === 'good' ? { userId: 'a-teacher' } : null) },
    findAccount: (userId) => stores.users.findOne({ _id: userId }),
  })
  const w = { stores, service, access, login, ended, logged, tick: (ms) => { clock += ms } }
  w.row = (externalId) => stores.identities.findOne({ externalId })
  w.user = (userId) => stores.users.findOne({ _id: userId })
  w.classOf = (externalId) => stores.classes.findOne({ externalId })
  return w
}
const partsOf = (link) => ({ cardId: link.split('/c/card/')[1].split('#')[0], secret: link.split('#s=')[1] })

const ROLE = /(a1,active,[^,]*,true,[^,]*,)[a-z]+/
// k-bio-3 is taught by t1; the next file lists its aide a1 as a student of the class
// (in ninth grade, like the rest of the class, so the class is 13 and over)
const NINTH = USERS_11.replace(ROLE, '$1student').split('\r\n').map((line) => { const cells = line.split(','); if (cells[0] === 'a1') cells[USERS_11.split('\r\n')[0].split(',').indexOf('grades')] = '09'; return cells.join(',') }).join('\r\n')
const nowStudent = () => sampleZip({ overrides: { 'users.csv': NINTH, 'enrollments.csv': ENROLLMENTS.replaceAll('a1,aide,false', 'a1,student,false') } })
const gone = () => sampleZip({ overrides: { 'users.csv': USERS_11.replace(ROLE, '$1student'), 'enrollments.csv': ENROLLMENTS.split('\n').filter((line) => !line.includes(',a1,')).join('\n') } })

async function district({ own = false } = {}) {
  const w = world()
  await w.stores.users.insertOne({ _id: admin.userId, profile: { firstName: 'Pat', lastName: 'Morgan' }, emails: [] })
  w.connectionId = (await w.service.importCsv(admin, { bytes: sampleZip(), scope: 'district', name: 'Example District' })).connectionId
  w.person = (await w.row('a1')).userId
  assert.ok(w.person, 'the first import made the aide an account')
  if (own) {
    // the same person, having linked an account of their own
    await w.stores.users.insertOne({ _id: 'own', profile: { firstName: 'Robin', lastName: 'Own' }, emails: [{ address: 'own@example.test', verified: true }] })
    await w.stores.identities.updateOne({ externalId: 'a1' }, { $set: { userId: 'own', createdByRoster: false } })
    w.person = 'own'
  }
  w.teacher = (await w.classOf('k-bio-3')).teacherUserId
  w.bio = await w.classOf('k-bio-3')
  return w
}
async function listedAsStudent(options) {
  const w = await district(options)
  const before = await w.user(w.person)
  await w.service.importCsv(admin, { bytes: nowStudent(), connectionId: w.connectionId })
  const row = await w.row('a1')
  assert.deepEqual([row.role, row.userId], ['student', w.person])
  w.bio = await w.classOf('k-bio-3')
  assert.ok(w.bio.studentIds.includes('a1'))
  return { ...w, before }
}

for (const own of [false, true]) {
  const who = own ? 'who linked their own account' : 'whose account the roster made as staff'

  test(`cards: a person ${who} gets none, and the rest of the class still prints`, async () => {
    const w = await listedAsStudent({ own })
    const out = await w.service.cards(as(w.teacher), w.bio._id)
    assert.deepEqual(out.cards.map((c) => c.studentId).sort(), w.bio.studentIds.filter((id) => id !== 'a1').sort())
    assert.ok(out.cards.length >= 1)
    assert.deepEqual(out.skipped.map((s) => s.studentId), ['a1'])
    assert.equal((await w.row('a1')).cardHash, undefined)
    await assert.rejects(w.service.cards(as(w.teacher), w.bio._id, { studentId: 'a1' }), { status: 409, code: 'own_account', message: OWN_ACCOUNT_CARD })
    // a student's card signs them in, as before
    const signed = await w.login({ kind: 'card', ...partsOf(out.cards[0].link) }, 'here')
    assert.equal(signed.userId, (await w.row(out.cards[0].studentId)).userId)
    const view = await w.service.classView(as(w.teacher), w.bio._id)
    const seen = view.students.find((s) => s.studentId === 'a1')
    assert.deepEqual([seen.ownAccount, seen.hasCard], [true, false])
    assert.ok(view.students.filter((s) => s.studentId !== 'a1').every((s) => s.ownAccount === undefined && s.hasCard))
  })

  test(`a card already printed for a person ${who} is refused; the other students' cards go on working`, async () => {
    const w = await listedAsStudent({ own })
    const other = w.bio.studentIds.find((id) => id !== 'a1')
    const { cards } = await w.service.cards(as(w.teacher), w.bio._id, { studentId: other })
    const theirs = partsOf(cards[0].link)
    // the card as it was printed: the other student's, moved to this row
    const row = await w.row('a1')
    const { hashOf } = await import('../web/app/server/roster/class-codes.mjs')
    await w.stores.identities.updateOne({ _id: row._id }, { $set: { cardHash: hashOf('test-code-key', 'card', `${row._id}:${theirs.secret}`) } })
    await assert.rejects(w.service.signInWithCard({ cardId: row._id, secret: theirs.secret }), { status: 409, code: 'own_account', message: OWN_ACCOUNT_SIGN_IN })
    assert.deepEqual(await w.login({ kind: 'card', cardId: row._id, secret: theirs.secret }, 'here'), { refused: { code: 403, message: OWN_ACCOUNT_SIGN_IN } })
    assert.ok((await w.login({ kind: 'card', ...theirs }, 'here')).userId)
  })

  test(`a class code: a person ${who} is not among the names, and their name opens nothing`, async () => {
    const w = await listedAsStudent({ own })
    assert.equal(w.bio.ageBand, '13-17', 'worked out from the grades in the file')
    const { code } = await w.service.rotateCode(as(w.teacher), w.bio._id)
    const names = (await w.service.lookupCode(code)).names.map((n) => n.studentId)
    assert.ok(!names.includes('a1'))
    assert.ok(names.length >= 1)
    await assert.rejects(w.service.claimSeat({ code, studentId: 'a1' }), { status: 409, code: 'own_account' })
    assert.equal((await w.row('a1')).claimedAt, undefined, 'nothing is marked as joined')
    assert.ok((await w.login({ kind: 'name', code, studentId: names[0] }, 'here')).userId)
  })

  test(`a person ${who} keeps their account as it was, and opens the class`, async () => {
    const w = await listedAsStudent({ own })
    const after = await w.user(w.person)
    assert.deepEqual([after.profile, after.classroom], [w.before.profile, w.before.classroom])
    for (const what of ['agents', 'publish', 'apiTokens', 'makeTeam']) assert.equal(classroomRefusal(after, what), null)
    assert.ok(!(after.teams || []).some((m) => m.role === 'student'), 'no student member of the teacher\'s team')
    // the class is on their page, and its project opens
    const list = await w.service.listClasses(as(w.person))
    assert.equal(list.student, false)
    const cls = list.classes.find((c) => c.classId === w.bio._id)
    assert.equal(cls.role, 'student')
    assert.equal(await w.access.roleFor({ _id: w.person }, cls.projectId), 'viewer')
    // the school's switches, and the end of the roster, are for students' accounts
    await w.service.setPolicy(admin, w.connectionId, { agents: ['generation'] })
    await w.service.disconnect(admin, w.connectionId)
    assert.deepEqual((await w.user(w.person)).classroom, w.before.classroom)
    assert.ok(!w.ended.includes(w.person), 'still signed in')
    const student = (await w.row(w.bio.studentIds.find((id) => id !== 'a1'))).userId
    assert.ok(w.ended.includes(student) && (await w.user(student)).classroom.archivedAt, 'a student is signed out')
  })
}

test('a person with their own account who leaves the class keeps their slates in it, and a share made by hand', async () => {
  const w = await listedAsStudent()
  const slate = { _id: 'lesson', userId: w.person, projectId: w.bio.projectId }
  await w.stores.slates.insertOne(slate)
  await w.service.importCsv(admin, { bytes: gone(), connectionId: w.connectionId })
  assert.ok(!(await w.classOf('k-bio-3')).studentIds.includes('a1'))
  // (whoever has it open is asked again, once)
  assert.deepEqual(await w.stores.slates.findOne({ _id: 'lesson' }), { ...slate, sharingRevision: 1 }, 'not set aside with the students\' copies')
  assert.equal(await w.access.roleFor({ _id: w.person }, w.bio.projectId), null, 'the roster\'s own grant goes')
  // shared by hand: the roster neither lowers it nor takes it away
  const v = await district()
  const _id = `user_${v.person}_${v.bio.projectId}`
  await v.service.importCsv(admin, { bytes: gone(), connectionId: v.connectionId })
  await v.stores.projectAccess.insertOne({ _id, projectId: v.bio.projectId, kind: 'user', userId: v.person, role: 'editor', grantedBy: v.teacher })
  await v.service.importCsv(admin, { bytes: nowStudent(), connectionId: v.connectionId })
  assert.equal((await v.stores.projectAccess.findOne({ _id })).role, 'editor')
  await v.service.importCsv(admin, { bytes: gone(), connectionId: v.connectionId })
  assert.equal((await v.stores.projectAccess.findOne({ _id })).role, 'editor')
})

test('the sign-in step reads the account itself, whatever found it; a school portal ticket opens a student account, or one its person linked', async () => {
  const accounts = {
    student: { classroom: { student: true }, createdByRoster: true }, 'a-teacher': { createdByRoster: true },
    own: { emails: [] }, marked: { classroom: { student: true } }, partial: { classroom: { archivedAt: new Date() }, createdByRoster: true },
  }
  const linked = ['a-teacher']
  const found = (userId) => createClassLogin({
    rosters: { signInWithCard: async () => ({ userId }), claimSeat: async () => ({ userId }), opensFromPortal: async (id) => linked.includes(id) },
    joinLimiter: createJoinLimiter(), tickets: { take: async (t) => (t === 'good' ? { userId } : null) },
    findAccount: async (id) => accounts[id] || null,
  })
  for (const kind of ['card', 'name']) {
    assert.deepEqual(await found('student')({ kind }, 'here'), { userId: 'student' })
    for (const id of ['a-teacher', 'own', 'marked', 'partial', 'missing', undefined]) assert.deepEqual(await found(id)({ kind }, 'here'), { refused: { code: 403, message: OWN_ACCOUNT_SIGN_IN } }, `${kind} ${id}`)
  }
  assert.deepEqual(await found('a-teacher')({ kind: 'ticket', ticket: 'good' }, 'here'), { userId: 'a-teacher' })
  assert.deepEqual(await found('student')({ kind: 'ticket', ticket: 'good' }, 'here'), { userId: 'student' })
  for (const id of ['own', 'marked', 'partial', 'missing']) assert.deepEqual(await found(id)({ kind: 'ticket', ticket: 'good' }, 'here'), { refused: { code: 403, message: CONFIRM_ADDRESS } }, id)
  assert.equal((await found('a-teacher')({ kind: 'ticket', ticket: 'old' }, 'here')).refused.code, 403)
  assert.equal(await found('student')({ kind: 'other' }, 'here'), undefined)
  assert.equal(classAccount(null), false)
  // the app signs in through it, and reads the account from the database
  const wired = app('server/roster/meteor.js')
  assert.match(wired, /createClassLogin\(\{ rosters, joinLimiter, tickets, findAccount: \(userId, fields\) => Meteor\.users\.findOneAsync\(userId, \{ fields \}\) \}\)/)
  assert.match(wired, /const out = await classLogin\(ask, addressOf\(this\)\)\n {2}return out\?\.refused \? \{ error:/)
})

test('a teacher\'s own file that lists a colleague, address and all, as a student: a new student account, never the colleague\'s', async () => {
  const w = world()
  await w.stores.users.insertOne({ _id: 'teacher', profile: { firstName: 'Lee', lastName: 'Hall' }, emails: [{ address: 'lee@example.test', verified: true }] })
  const address = USERS_11.split('\n').find((line) => line.startsWith('"a1"') || line.startsWith('a1,')).match(/[^,"\s]+@[^,"\s]+/)[0]
  const colleague = { _id: 'colleague', profile: { firstName: 'Kim', lastName: 'Ray' }, emails: [{ address, verified: true }] }
  await w.stores.users.insertOne(colleague)
  await w.service.importCsv(as('teacher'), { bytes: nowStudent(), scope: 'teacher' })
  const row = await w.row('a1')
  assert.notEqual(row.userId, 'colleague')
  assert.equal(row.email, null, 'no address is kept')
  assert.ok(classAccount(await w.user(row.userId)))
  assert.deepEqual((await w.user(row.userId)).emails, [])
  assert.deepEqual(await w.user('colleague'), colleague, 'the colleague\'s account is not touched')
  const cls = (await w.service.listClasses(as('teacher'))).classes.find((c) => c.name.includes('Biology'))
  const { cards } = await w.service.cards(as('teacher'), cls.classId, { studentId: 'a1' })
  assert.equal((await w.login({ kind: 'card', ...partsOf(cards[0].link) }, 'here')).userId, row.userId, 'their card opens the new account')
})

test('a school\'s file that lists staff by an address someone already has: neither linked nor signed in', async () => {
  const w = world()
  await w.stores.users.insertOne({ _id: admin.userId, profile: {}, emails: [] })
  const address = USERS_11.split('\n').find((line) => line.startsWith('a1,')).match(/[^,"\s]+@[^,"\s]+/)[0]
  const person = { _id: 'person', profile: { firstName: 'Kim', lastName: 'Ray' }, emails: [{ address, verified: true }] }
  await w.stores.users.insertOne(person)
  const { connectionId } = await w.service.importCsv(admin, { bytes: sampleZip(), scope: 'district' })
  assert.equal((await w.row('a1')).userId, null)
  assert.deepEqual(await w.user('person'), person)
  // the same person listed as a student next: a new student account, theirs still untouched
  await w.service.importCsv(admin, { bytes: nowStudent(), connectionId })
  assert.ok(classAccount(await w.user((await w.row('a1')).userId)))
  assert.deepEqual(await w.user('person'), person)
})

test('the page: a school is linked only after the person says so, and says who got no card', () => {
  const page = app('imports/ui/pages/Classes.jsx')
  const effect = page.slice(page.indexOf('if (window.localStorage.getItem(LINK_KEY))'), page.indexOf('const linkSchool = () =>'))
  assert.ok(effect.length > 20 && effect.includes("schoolLink('GET'") && !effect.includes("'POST'"))
  assert.match(page, /onClick=\{linkSchool\}>Link my school</)
  assert.match(linkQuestion('Example District'), /^Link Example District to this account\? .*signs in to this account/)
  assert.match(page, /\{!s\.ownAccount && <Button size="small" disabled=\{asking\} onClick=\{\(\) => run\(\(\) => print\(\{ studentId: s\.studentId \}\)\)\}>Card<\/Button>\}/)
  assert.equal(ownAccountNote(), '')
  assert.equal(ownAccountNote([{ name: 'Robin O.' }]), 'No card for Robin O.: they have their own Slatebox account and sign in to it themselves.')
  assert.match(ownAccountNote([{ name: 'Robin O.' }, { name: 'Kim R.' }]), /^No cards for Robin O\., Kim R\.: /)
})

test('the daily run: a roster that cannot be read leaves the others, and is tried again', async () => {
  const w = await district()
  await w.stores.connections.insertOne({ _id: 'broken', source: 'csv', status: 'active', name: 'Broken' })
  // read first, so the others come after it
  const all = w.stores.connections.find
  w.stores.connections.find = (selector) => ({ toArray: async () => (await all(selector).toArray()).sort((a) => (a._id === 'broken' ? -1 : 1)) })
  const read = w.stores.classes.find
  w.stores.classes.find = (selector) => (selector.connectionId === 'broken' ? { toArray: async () => { throw new Error('database away') } } : read(selector))
  w.tick(Date.parse('2027-01-17T00:00:00Z') - Date.parse('2026-09-01T12:00:00Z') + DAY)
  const out = await w.service.sweep()
  assert.deepEqual([out.failed, out.rolledOver], [1, 2])
  assert.match(w.logged.join('\n'), /could not sweep roster broken: database away/)
})
