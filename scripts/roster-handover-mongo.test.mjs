// Giving a class to its new teacher, an account taking over a roster row, and a hand-over that stopped half way
// (server/roster/service.mjs), over a real MongoDB with transactions and two syncs at once. Each world is its own
// database with the indexes server/roster/meteor.js makes.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createRosterService } from '../web/app/server/roster/service.mjs'
import { readOneRosterZip } from '../web/app/server/roster/oneroster-csv.mjs'
import { createProjectAccess } from '../web/app/server/projects/project-access.mjs'
import { createProjectsCore } from '../web/app/server/projects/core.mjs'
import { createPrivateRemoval } from '../web/app/server/account-data/private-rows.mjs'
import { createDepartedHolds } from '../web/app/server/roster/departed.mjs'
import { openReplicaSet, replicaSetUnavailable } from './mongo-replset.mjs'
import { CLASSES, csv, sampleZip } from './fixtures/roster/oneroster-sample.mjs'

const PORT = 'SLATEBOX_TEST_WORKSHOP_MONGO_PORT'
const skip = replicaSetUnavailable(PORT)
const admin = { kind: 'person', userId: 'district-admin' }
const as = (userId) => ({ kind: 'person', userId })
let mongo
before(async () => { if (!skip) mongo = await openReplicaSet(PORT) })
after(async () => { await mongo?.close() })

const STUDENTS = ['u1', 'u2', 'u3', 'u4', 'u5', 'u6']
const USER = ['sourcedId', 'status', 'dateLastModified', 'enabledUser', 'orgSourcedIds', 'role', 'username', 'userIds', 'givenName', 'familyName', 'middleName', 'identifier', 'email', 'sms', 'phone', 'agentSourcedIds', 'grades', 'password']
function file({ teacher = 't1', co = [], address = {} } = {}) {
  const user = (id, role, grade = '') => [id, 'active', '2026-08-01T00:00:00Z', 'true', 's2', role, id, '', id.toUpperCase(), 'Lee', '', id, role === 'teacher' ? address[id] || `${id}@mvsd.example` : '', '', '', '', grade, '']
  const seat = (id, role, primary) => [`e-${id}`, 'active', '', 'k-bio-3', 's2', id, role, String(primary), '', '']
  return sampleZip({ overrides: {
    'users.csv': csv([USER, ...[teacher, ...co].map((id) => user(id, 'teacher')), ...STUDENTS.map((id) => user(id, 'student', '09'))]),
    'classes.csv': CLASSES.split('\r\n').filter((line, i) => i === 0 || line.startsWith('k-bio-3')).join('\r\n'),
    'enrollments.csv': csv([['sourcedId', 'status', 'dateLastModified', 'classSourcedId', 'schoolSourcedId', 'userSourcedId', 'role', 'primary', 'beginDate', 'endDate'],
      seat(teacher, 'teacher', true), ...co.map((id) => seat(id, 'teacher', false)), ...STUDENTS.map((id) => seat(id, 'student', false))]),
  } })
}

async function world(t, first) {
  const db = mongo.client.db(`roster_${randomUUID().slice(0, 8)}`)
  t.after(() => db.dropDatabase())
  const names = { users: 'users', organizations: 'organizations', permissions: 'permissions', projects: 'projects', projectAccess: 'projectAccess', slates: 'slates', connections: 'rosterConnections', identities: 'rosterIdentities', classes: 'rosterClasses', runs: 'rosterRuns' }
  const stores = Object.fromEntries(Object.entries(names).map(([key, name]) => [key, db.collection(name)]))
  await stores.users.createIndex({ 'emails.address': 1 }, { unique: true, sparse: true })
  await stores.identities.createIndex({ connectionId: 1, externalId: 1 }, { unique: true })
  await stores.classes.createIndex({ connectionId: 1, externalId: 1 }, { unique: true })
  const w = { db, stores, logged: [], audit: [], fail: () => {} }
  const newId = () => randomUUID().replaceAll('-', '').slice(0, 17)
  const access = createProjectAccess({ projects: stores.projects, projectAccess: stores.projectAccess, users: stores.users })
  const core = createProjectsCore({ stores, access, newId, withTransaction: (fn) => mongo.client.withSession((session) => session.withTransaction(() => fn(session))) })
  // one server each, over the same database
  const server = () => createRosterService({ stores: { ...stores, users: new Proxy(stores.users, { get: (users, key) => (key === 'updateOne' ? async (...args) => { w.fail('users'); return users.updateOne(...args) } : typeof users[key] === 'function' ? users[key].bind(users) : users[key]) }) },
    io: {
      newId, now: () => Date.now(), audit: async (entry) => { w.audit.push(entry) }, log: (line) => w.logged.push(line), codeKey: 'k', adminClaim: 'admin-claim', origin: () => 'https://app.example.test',
      isServerAdmin: async (userId) => userId === admin.userId, endSessions: async () => {}, endNamedAccess: async () => {}, membershipStarting: async () => {}, sendsMail: () => true,
      // as server/roster/meteor.js: under the _id it is given, or the account that is there under it already
      async createAccount({ id, first: name, last, email, classroom }) {
        const _id = id || newId()
        await w.making?.(_id)
        await stores.users.insertOne({ _id, profile: { firstName: name, lastName: last }, ...(email && { emails: [{ address: email, verified: false }] }), createdByRoster: true, ...(classroom && { classroom }) }).catch(async (error) => { if (error.code !== 11000 || !(await stores.users.findOne({ _id }))) throw error })
        return _id
      },
      handOverProject: async (projectId, to) => { const out = await core.handOver(projectId, to); w.fail('project'); return out },
      readers: { csv: (bytes) => readOneRosterZip(bytes) },
    } })
  w.servers = [server(), server()]
  await stores.users.insertOne({ _id: admin.userId, profile: {} })
  w.connectionId = (await w.servers[0].importCsv(admin, { bytes: file(first), scope: 'district', name: 'Example District' })).connectionId
  w.import = (options, at = 0) => w.servers[at].importCsv(admin, { bytes: file(options), connectionId: w.connectionId })
  w.row = (externalId) => stores.identities.findOne({ connectionId: w.connectionId, externalId })
  w.bio = () => stores.classes.findOne({ externalId: 'k-bio-3' })
  w.who = async (externalId) => ({ source: 'csv', districtId: (await stores.connections.findOne({ _id: w.connectionId })).districtId, externalId, types: ['teacher'] })
  w.confirm = async (externalId) => {
    await assert.rejects(w.servers[0].signInRostered(await w.who(externalId)), { code: 'link_account' })
    const { userId } = await w.row(externalId)
    await stores.users.updateOne({ _id: userId }, { $set: { 'emails.0.verified': true } })
    return userId
  }
  /** Everything about the class says one teacher: the row, the project, the teams and the places. */
  w.settled = async (teacherId, { editors = [] } = {}) => {
    const bio = await w.bio()
    const project = await stores.projects.findOne({ _id: bio.projectId })
    assert.deepEqual([bio.teacherUserId, project.ownerId, project.orgId, bio.handingOver], [teacherId, teacherId, bio.orgId, undefined])
    const teams = await stores.organizations.find({ 'classroom.teacherId': teacherId }).toArray()
    assert.deepEqual(teams.map((team) => team._id), [bio.orgId], 'one team, and the class is in it')
    for (const id of STUDENTS) {
      const user = await stores.users.findOne({ _id: (await w.row(id)).userId })
      assert.deepEqual(user.teams.filter((m) => !m.disabled).map((m) => m.orgId), [bio.orgId], `${id} is in the teacher's team only`)
      assert.equal(await access.roleFor(user, bio.projectId), 'viewer')
    }
    const roles = await stores.projectAccess.find({ projectId: bio.projectId, role: 'editor' }).toArray()
    assert.deepEqual(roles.map((row) => row.userId).sort(), [...editors].sort())
    assert.equal((await stores.connections.findOne({ _id: w.connectionId })).syncing, undefined)
    assert.equal(await stores.identities.countDocuments({ connectionId: w.connectionId, takenFrom: { $exists: true } }), 0)
  }
  return w
}

test('two syncs at once name a new teacher who linked: the class is theirs once', { skip }, async (t) => {
  const w = await world(t, { teacher: 't1', co: ['t2'] })
  const next = await w.confirm('t2')
  await w.servers[0].linkAccount(as(next), await w.who('t2'))
  const before = (await w.row('t1')).userId
  const out = await Promise.all([w.import({ teacher: 't2', co: ['t1'] }, 0), w.import({ teacher: 't2', co: ['t1'] }, 1)])
  assert.deepEqual(out.map((o) => o.ok), [true, true])
  await w.settled(next, { editors: [before] })
  assert.deepEqual(w.logged, [])
})

test('an account deleted while a class goes to its next teacher: its kept team role is not written back', { skip }, async (t) => {
  const w = await world(t, { teacher: 't1' })
  const { projects, projectAccess } = w.stores
  const { projectId, orgId } = await w.bio()
  const until = new Date(Date.now() + 86_400_000)
  const kept = (ownerId) => ({ ownerId, until, grant: { _id: `team-${ownerId}`, projectId, kind: 'team', userId: null, orgId: `team-of-${ownerId}`, role: 'commenter' } })
  await projects.updateOne({ _id: projectId }, { $set: { teamGrantsBefore: [kept('gone'), kept('there')] } })
  // the deletion takes the entry out right after the hand-over first read the project
  let reads = 0
  const seen = new Proxy(projects, { get: (rows, key) => (key === 'findOne' ? async (...args) => {
    const row = await rows.findOne(...args)
    if (args[0]?._id === projectId && (reads += 1) === 1) await rows.updateMany({ 'teamGrantsBefore.ownerId': 'gone' }, { $pull: { teamGrantsBefore: { ownerId: 'gone' } } })
    return row
  } : typeof rows[key] === 'function' ? rows[key].bind(rows) : rows[key]) })
  const stores = { ...w.stores, projects: seen }
  const core = createProjectsCore({ stores, access: createProjectAccess({ projects, projectAccess, users: w.stores.users }), newId: () => randomUUID(), withTransaction: (fn) => mongo.client.withSession((session) => session.withTransaction(() => fn(session))) })
  assert.equal(await core.handOver(projectId, { to: 'next', orgId: 'next-team' }), true)
  const row = await projects.findOne({ _id: projectId })
  assert.deepEqual([row.ownerId, row.orgId, row.teamGrantsBefore.map((one) => one.ownerId)], ['next', 'next-team', ['there']])
  assert.ok(reads >= 2, 'read again')
  assert.notEqual(orgId, 'next-team')
  assert.equal(await core.handOver(projectId, { to: 'next', orgId: 'next-team' }), false, 'again: nothing to do')
  assert.equal(await core.handOver('no-such-project', { to: 'next', orgId: 'next-team' }), false)
})

test('the new teacher links while two syncs run', { skip }, async (t) => {
  const w = await world(t, { teacher: 't1' })
  await w.import({ teacher: 't2' })
  const next = await w.confirm('t2')
  await Promise.all([w.import({ teacher: 't2' }, 0), w.servers[1].linkAccount(as(next), await w.who('t2')), w.import({ teacher: 't2' }, 1)])
  await w.settled(next)
  assert.deepEqual(w.logged, [])
})

test('two syncs at once that disagree: the class is wholly one teacher\'s, and the next sync has the last word', { skip }, async (t) => {
  const w = await world(t, { teacher: 't1' })
  await w.import({ teacher: 't2' })
  const next = await w.confirm('t2')
  await w.servers[0].linkAccount(as(next), await w.who('t2'))
  const first = (await w.row('t1')).userId
  await w.stores.identities.updateOne({ externalId: 't1' }, { $set: { linkedAt: new Date() } })
  for (let i = 0; i < 4; i += 1) {
    await Promise.all([w.import({ teacher: 't1' }, 0), w.import({ teacher: 't2' }, 1)])
    const { teacherUserId } = await w.bio()
    assert.ok([first, next].includes(teacherUserId))
    await w.settled(teacherUserId)
  }
  await w.import({ teacher: 't1' })
  await w.settled(first)
  assert.deepEqual(w.logged, [])
})

test('an account takes over a roster row while two syncs run; the account before is kept with its slate', { skip }, async (t) => {
  const w = await world(t, { teacher: 't1', address: { t1: 'wrong@mvsd.example' } })
  const made = (await w.row('t1')).userId
  const bio = await w.bio()
  await w.stores.slates.insertOne({ _id: 'work', userId: made, projectId: bio.projectId, orgId: bio.orgId })
  await w.stores.users.insertOne({ _id: 'own', profile: { firstName: 'Jordan' }, emails: [{ address: 't1@mvsd.example', verified: true }] })
  await w.import({ teacher: 't1' })
  const who = await w.who('t1')
  await Promise.all([w.import({ teacher: 't1' }, 0), w.servers[1].linkAccount(as('own'), who), w.import({ teacher: 't1' }, 1)])
  await w.import({ teacher: 't1' })
  assert.equal((await w.row('t1')).userId, 'own')
  await w.settled('own')
  assert.ok(await w.stores.users.findOne({ _id: made }))
  const work = await w.stores.slates.findOne({ _id: 'work' })
  assert.deepEqual([work.userId, work.orgId], [made, bio.orgId])
  assert.equal(w.audit.filter((entry) => entry.action === 'roster.linked').length, 1)
  assert.deepEqual(w.logged, [])
})

test('two accounts link one roster row at once: one has it', { skip }, async (t) => {
  const w = await world(t, { teacher: 't1' })
  const made = await w.confirm('t1')
  const who = await w.who('t1')
  const done = await Promise.allSettled([w.servers[0].linkAccount(as(made), who), w.servers[1].linkAccount(as(made), who)])
  assert.ok(done.some((o) => o.status === 'fulfilled'))
  assert.ok(done.every((o) => o.status === 'fulfilled' || o.reason.code === 'linked'))
  await w.settled(made)
})

for (const [stop, back] of [['project', 't2'], ['project', 't1'], ['users', 't2'], ['users', 't1']]) {
  test(`a hand-over that stopped (${stop}), with the roster naming ${back} at the next two syncs at once, is ${back === 't1' ? 'put back' : 'finished'}`, { skip }, async (t) => {
    const w = await world(t, { teacher: 't1' })
    const first = (await w.row('t1')).userId
    await w.import({ teacher: 't2' })
    const next = await w.confirm('t2')
    let moved = false
    let left = stop === 'project' ? 0 : 4
    w.fail = (at) => {
      if (at === 'project') moved = true
      if (moved && (stop === 'project' || at === 'users') && (left -= 1) < 0) throw new Error('lost connection')
    }
    await w.servers[0].linkAccount(as(next), await w.who('t2'))
    w.fail = () => {}
    assert.equal(w.logged.length, 1)
    const bio = await w.bio()
    // t1 is off the roster: the class waited for t2 where it was, and its move stopped after the project
    assert.deepEqual([bio.teacherUserId, (await w.stores.projects.findOne({ _id: bio.projectId })).ownerId], [first, next], 'half way')
    await Promise.all([w.import({ teacher: back }, 0), w.import({ teacher: back }, 1)])
    await w.settled(back === 't1' ? first : next)
    assert.equal(w.logged.length, 1)
  })
}

/** Each write to the world's collections counted, and the nth one refused (0: none). */
function stopAt(w, nth) {
  let seen = 0
  const undo = []
  for (const name of ['users', 'organizations', 'permissions', 'projects', 'projectAccess', 'classes', 'identities']) for (const write of ['insertOne', 'updateOne', 'updateMany', 'deleteOne', 'deleteMany', 'bulkWrite', 'findOneAndUpdate']) {
    const store = w.stores[name]
    const real = store[write]
    store[write] = async (...args) => { seen += 1; if (seen === nth) throw new Error('stopped'); return real.apply(store, args) }
    undo.push(() => { delete store[write] })
  }
  return () => { undo.forEach((back) => back()); return seen }
}

test('a teacher off the roster, stopped at any write of the sync that leaves their class waiting: nothing a teacher has at each stop, and the next sync finishes it', { skip }, async (t) => {
  const start = async () => {
    const w = await world(t, { teacher: 't1' })
    const departed = createDepartedHolds({ identities: w.stores.identities, classes: w.stores.classes, projects: w.stores.projects, connections: w.stores.connections, organizations: w.stores.organizations })
    w.guarded = createProjectAccess({ projects: w.stores.projects, projectAccess: w.stores.projectAccess, users: w.stores.users, heldDrives: departed.heldDrives })
    w.departed = departed
    w.first = (await w.row('t1')).userId
    w.before = await w.bio()
    await w.servers[0].rotateCode(as(w.first), w.before._id)
    return w
  }
  /** What the teacher before can reach as a teacher of the class: each door's answer. */
  const reach = async (w) => {
    const row = await w.bio()
    const no = (promise) => promise.then(() => 'yes', (error) => (error?.status === 404 ? 'no' : `error ${error?.message}`))
    return {
      cards: await no(w.servers[0].cards(as(w.first), row._id)),
      code: await no(w.servers[0].rotateCode(as(w.first), row._id)),
      project: (await w.guarded.roleFor({ _id: w.first }, row.projectId)) || 'no',
      team: (await w.departed.heldTeam(w.first, w.before.orgId)) || (await w.stores.users.findOne({ _id: w.first })).teams?.every((m) => m.orgId !== row.orgId || m.disabled) ? 'no' : 'yes',
    }
  }
  const NONE = { cards: 'no', code: 'no', project: 'no', team: 'no' }
  const whole = await start()
  const count = stopAt(whole, 0)
  await whole.import({ teacher: 't2' })
  const writes = count()
  assert.deepEqual([(await whole.bio()).teacherUserId, (await whole.bio()).teacherLeft], [whole.first, whole.first], 'it waits where it is')
  assert.ok(writes > 8, `${writes} writes`)
  for (let nth = 1; nth <= writes; nth += 1) {
    const w = await start()
    const go = stopAt(w, nth)
    await w.import({ teacher: 't2' }).catch(() => {})
    go()
    if ((await w.row('t1')).archivedAt) assert.deepEqual(await reach(w), NONE, `write ${nth}`)
    await w.import({ teacher: 't2' })
    const row = await w.bio()
    const project = await w.stores.projects.findOne({ _id: row.projectId })
    assert.deepEqual([row.teacherUserId, row.teacherLeft, project.ownerId, project.orgId, row.orgId, row.handingOver, row.codeHash], [w.first, w.first, w.first, w.before.orgId, w.before.orgId, undefined, undefined], `write ${nth}: finished`)
    assert.deepEqual(await reach(w), NONE, `write ${nth}: after`)
    for (const id of STUDENTS) {
      const user = await w.stores.users.findOne({ _id: (await w.row(id)).userId })
      assert.equal(await w.guarded.roleFor(user, row.projectId), 'viewer', `write ${nth}: ${id} keeps their place`)
    }
  }
})

test('a sync whose server stopped holds the next one only until its claim runs out', { skip }, async (t) => {
  const w = await world(t, { teacher: 't1' })
  await w.stores.connections.updateOne({ _id: w.connectionId }, { $set: { syncing: { by: 'gone', until: new Date(Date.now() + 700) } } })
  const start = Date.now()
  assert.equal((await w.import({ teacher: 't1' })).ok, true)
  assert.ok(Date.now() - start >= 600)
  assert.equal((await w.stores.connections.findOne({ _id: w.connectionId })).syncing, undefined)
})

test('300 students sign in at once while the roster syncs: nobody waits for the sync', { skip }, async (t) => {
  const w = await world(t, { teacher: 't1' })
  const who = { ...(await w.who('u1')), types: ['student'] }
  const time = async (id) => { const start = performance.now(); await w.servers[0].signInRostered({ ...who, externalId: id }); return performance.now() - start }
  const arrive = async () => (await Promise.all(Array.from({ length: 300 }, (_, i) => time(STUDENTS[i % STUDENTS.length])))).sort((a, b) => a - b)
  await arrive() // the accounts' first sign-in, and warm connections
  const alone = await arrive()
  // a sync that holds the roster for the whole time
  await w.stores.connections.updateOne({ _id: w.connectionId }, { $set: { syncing: { by: 'a long sync', until: new Date(Date.now() + 60_000) } } })
  const during = await arrive()
  t.diagnostic(`alone: median ${alone[150].toFixed(0)} ms, slowest ${alone.at(-1).toFixed(0)} ms; during a sync: median ${during[150].toFixed(0)} ms, slowest ${during.at(-1).toFixed(0)} ms`)
  assert.ok(during.at(-1) < 5000, 'well under the ten seconds a sign-in may wait')
  assert.equal((await w.stores.connections.findOne({ _id: w.connectionId })).syncing.by, 'a long sync')
})

/** A person on the roster with no account: as before their first sign-in. */
async function noAccountYet(w, externalId) {
  const row = await w.row(externalId)
  await w.stores.users.deleteOne({ _id: row.userId })
  await w.stores.identities.updateOne({ _id: row._id }, { $set: { userId: null, claimedAt: null, createdByRoster: false } })
  return w.stores.users.countDocuments({})
}

test('a student\'s first sign-ins at the same moment open one account', { skip }, async (t) => {
  const w = await world(t, { teacher: 't1' })
  const who = { ...(await w.who('u1')), types: ['student'] }
  for (let i = 0; i < 24; i += 1) {
    const others = await noAccountYet(w, 'u1')
    const out = await Promise.all(Array.from({ length: i < 12 ? 2 : 6 }, (_, n) => w.servers[n % 2].signInRostered(who)))
    const row = await w.row('u1')
    assert.deepEqual([...new Set(out.map((one) => one.userId))], [row.userId], 'all of them open the account the roster has for them')
    assert.equal(await w.stores.users.countDocuments({}), others + 1)
    assert.equal(row.newAccountId, undefined)
  }
})

test('a teacher\'s: one account too, and an address somebody else has opens nothing', { skip }, async (t) => {
  const w = await world(t, { teacher: 't1', co: ['t2'] })
  const who = await w.who('t2')
  for (let i = 0; i < 12; i += 1) {
    const others = await noAccountYet(w, 't2')
    // a new address is confirmed first, whichever of them asks
    for (const one of await Promise.allSettled(Array.from({ length: 4 }, (_, n) => w.servers[n % 2].signInRostered(who)))) assert.equal(one.reason?.code, 'link_account')
    assert.equal(await w.stores.users.countDocuments({}), others + 1)
    const { userId } = await w.row('t2')
    assert.deepEqual((await w.stores.users.findOne({ _id: userId })).emails, [{ address: 't2@mvsd.example', verified: false }])
  }
  await noAccountYet(w, 't2')
  await w.stores.users.insertOne({ _id: 'own', profile: {}, emails: [{ address: 't2@mvsd.example', verified: true }] })
  const all = await w.stores.users.countDocuments({})
  await assert.rejects(w.servers[0].signInRostered(who), { code: 'link_account' })
  assert.equal((await w.row('t2')).userId, null)
  assert.equal(await w.stores.users.countDocuments({}), all)
})

test('an account whose making stopped half way is the one the next sign-in opens', { skip }, async (t) => {
  const w = await world(t, { teacher: 't1', co: ['t2'] })
  for (const [externalId, types] of [['u1', ['student']], ['t2', ['teacher']]]) {
    const others = await noAccountYet(w, externalId)
    const who = { ...(await w.who(externalId)), types }
    let id
    w.making = async (_id) => { id = _id; w.making = null; await w.stores.users.insertOne({ _id, profile: {}, emails: externalId === 't2' ? [{ address: 't2@mvsd.example', verified: false }] : undefined, createdByRoster: true, ...(externalId === 'u1' && { classroom: { student: true } }) }); throw new Error('the server went away') }
    await assert.rejects(w.servers[0].signInRostered(who), /went away/)
    await w.servers[1].signInRostered(who).catch((error) => assert.equal(error.code, 'link_account'))
    assert.equal((await w.row(externalId)).userId, id)
    assert.equal(await w.stores.users.countDocuments({}), others + 1)
  }
})

test('a deleted account\'s id is not used again: the next sign-in opens a new one', { skip }, async (t) => {
  const w = await world(t, { teacher: 't1' })
  const who = { ...(await w.who('u1')), types: ['student'] }
  await noAccountYet(w, 'u1')
  let id
  w.making = async (_id) => { id = _id; w.making = null; await w.stores.users.insertOne({ _id, profile: {}, createdByRoster: true, classroom: { student: true } }); throw new Error('the server went away') }
  await assert.rejects(w.servers[0].signInRostered(who), /went away/)
  assert.equal((await w.row('u1')).newAccountId, id)
  // as every way an account ends: what is kept of it, then the account
  await createPrivateRemoval({ collection: (name) => w.db.collection(name), releaseUploadsOfDocs: async () => {}, log: { warn: (...words) => assert.fail(words.join(' ')) } })(id)
  await w.stores.users.deleteOne({ _id: id })
  const { userId } = await w.servers[1].signInRostered(who)
  assert.notEqual(userId, id)
  assert.equal(await w.stores.users.countDocuments({ _id: id }), 0)
  assert.equal((await w.row('u1')).userId, userId)
})
