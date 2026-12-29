// What a person's roles in projects rest on, read for everyone at once (web/app/server/projects/project-prints.mjs): the same
// digest means the same answers, whatever row changed; and roles in many projects asked in one go (project-access.mjs
// rolesFor, common/asked-together.mjs) answer as each asked alone, for a few reads however many there are.
// Run: node --test scripts/project-prints.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createMemoryDb } from './fakes/mongo-memory.mjs'
import { apart, seeded } from './seeded.mjs'
import './meteor-stubs.mjs' // so that meteor-mutations.test.mjs can load a file under test with a part taken out

const { askedTogether } = await import('../web/app/server/common/asked-together.mjs')
const { isOnlyKnown, notKnown, onlyKnown } = await import('../web/app/server/common/known-answer.mjs')
const { createProjectsApi } = await import('../web/app/server/projects/api.mjs')
const { createProjectAccess } = await import('../web/app/server/projects/project-access.mjs')
const { createProjectPrints } = await import('../web/app/server/projects/project-prints.mjs')
const { createDepartedHolds } = await import('../web/app/server/roster/departed.mjs')
const { createStaffReach } = await import('../web/app/server/roster/staff-reach.mjs')

const NAMES = ['projects', 'projectAccess', 'users', 'permissions', 'identities', 'classes', 'connections', 'organizations']

/** The rule as projects/access-meteor.js puts it together, on an empty database, with every read counted by collection. */
function school() {
  const db = createMemoryDb()
  const reads = []
  let away = null
  const stores = Object.fromEntries(NAMES.map((name) => {
    const rows = db[name]
    const read = (kind) => (...args) => { if (away) throw new Error('the database is away'); reads.push(name); return rows[kind](...args) }
    return [name, { find: read('find'), findOne: read('findOne') }]
  }))
  const departed = createDepartedHolds(stores)
  const isTeamAdmin = async (userId) => {
    const user = await stores.users.findOne({ _id: userId })
    if (!user?.orgId || await departed.heldTeam(userId, user.orgId)) return false
    return Boolean(await stores.permissions.findOne({ userId, orgId: user.orgId, claimId: 'admin' }))
  }
  const reach = createStaffReach(stores)
  const access = createProjectAccess({ ...stores, isTeamAdmin, heldDrives: departed.heldDrives, driveRight: (userId, drive) => reach.driveRight(userId, drive) })
  const driveTree = async (id) => stores.projects.find({ rootId: Array.isArray(id) ? { $in: id } : id }).toArray()
  const counted = async (fn) => { reads.length = 0; const answer = await fn(); return { answer, reads: [...reads] } }
  return { db, stores, access, reach, api: createProjectsApi({ stores, access, driveTree }), prints: createProjectPrints(stores), counted, away: (yes) => { away = yes } }
}

function dice(next) {
  return { chance: (p) => next() < p, of: (list) => list[Math.floor(next() * list.length)], up: (n) => Math.floor(next() * n) }
}
const PEOPLE = ['a', 'b', 'c', 'd']
const TEAMS = ['T1', 'T2']
const ROSTERS = ['r1', 'r2']
const DRIVES = ['p0', 'p1', 'p2', 'p3', 'p4', 'p5']
const PLACES = [...DRIVES, 'p0/f', 'p3/f', 'nowhere']

/** A school with everything in it that a role can rest on, thrown together. */
async function fill(db, { chance, of }) {
  const orgId = () => of([...TEAMS, null])
  for (const _id of PEOPLE) {
    const team = orgId()
    await db.users.insertOne({ _id, orgId: team, teams: team ? [{ orgId: team, role: of(['member', 'student', 'coteacher']) }] : [], ...(chance(0.3) && { classroom: { student: true } }) })
    if (chance(0.5)) await db.permissions.insertOne({ _id: `claim ${_id}`, userId: _id, orgId: of(TEAMS), claimId: 'admin' })
    for (const connectionId of ROSTERS) if (chance(0.5)) await db.identities.insertOne({ _id: `${connectionId} ${_id}`, userId: _id, connectionId, externalId: `x${_id}`, role: of(['teacher', 'student', 'staff']), archivedAt: chance(0.4) ? 1 : null })
  }
  for (const _id of ROSTERS) await db.connections.insertOne({ _id, source: of(['clever', 'clever', 'manual']), scope: 'district', ownerUserId: of(PEOPLE), adminUserIds: [of(PEOPLE)] })
  for (const _id of TEAMS) await db.organizations.insertOne({ _id, ...(chance(0.4) && { classroom: { teacherId: of(PEOPLE), districtConnectionId: of(ROSTERS) } }) })
  for (const [i, _id] of DRIVES.entries()) {
    const classId = i < 3 ? `class ${i}` : null
    const own = { ownerId: of(PEOPLE), orgId: orgId() }
    await db.projects.insertOne({ _id, rootId: _id, parentId: null, ...own, ...(classId && { roster: { classId } }), ...(chance(0.1) && { lastTerm: true }) })
    if (classId) await db.classes.insertOne({ _id: classId, connectionId: of(ROSTERS), teacherUserId: of([...PEOPLE, null]), coTeacherIds: chance(0.5) ? [`x${of(PEOPLE)}`] : [], projectId: _id, orgId: own.orgId, archivedAt: null })
    if (chance(0.7)) await db.projectAccess.insertOne({ _id: `user ${_id}`, projectId: _id, kind: 'user', userId: of(PEOPLE), role: of(['viewer', 'editor', 'manager', 'none']) })
    if (chance(0.4)) await db.projectAccess.insertOne({ _id: `team ${_id}`, projectId: _id, kind: 'team', orgId: of(TEAMS), role: 'commenter' })
  }
  for (const _id of ['p0/f', 'p3/f']) await db.projects.insertOne({ _id, rootId: _id.slice(0, 2), parentId: _id.slice(0, 2), ownerId: of(PEOPLE), orgId: null })
}

/** One change of one row, as any door may make it. */
async function change(db, { of, chance }) {
  const some = async (name) => of(await db[name].find({}).toArray())
  const set = async (name, make) => { const row = await some(name); if (row) await db[name].updateOne({ _id: row._id }, { $set: make(row) }) }
  const moves = {
    owner: () => set('projects', () => ({ ownerId: of(PEOPLE) })),
    'project team': () => set('projects', () => ({ orgId: of([...TEAMS, null]) })),
    'last term': () => set('projects', (row) => ({ lastTerm: !row.lastTerm })),
    'no project': async () => { const row = await some('projects'); if (row && chance(0.3)) await db.projects.deleteOne({ _id: row._id }) },
    grant: () => set('projectAccess', () => ({ role: of(['none', 'viewer', 'manager']) })),
    'no grant': async () => { const row = await some('projectAccess'); if (row) await db.projectAccess.deleteOne({ _id: row._id }) },
    team: () => set('users', (row) => ({ orgId: of([...TEAMS, null]), teams: row.teams })),
    'part in the team': () => set('users', (row) => ({ teams: [{ orgId: row.orgId, role: of(['member', 'student']) }] })),
    student: () => set('users', (row) => ({ classroom: { student: !row.classroom?.student } })),
    'no account': async () => { const row = await some('users'); if (row && chance(0.2)) await db.users.deleteOne({ _id: row._id }) },
    claim: async () => { const row = await some('permissions'); if (row) await db.permissions.deleteOne({ _id: row._id }) },
    'a claim moves': () => set('permissions', () => ({ orgId: of(TEAMS) })),
    roster: () => set('identities', (row) => ({ archivedAt: row.archivedAt ? null : 1 })),
    'roster role': () => set('identities', () => ({ role: of(['teacher', 'student']) })),
    'roster row': async () => { const row = await some('identities'); if (row) await db.identities.deleteOne({ _id: row._id }) },
    teacher: () => set('classes', () => ({ teacherUserId: of([...PEOPLE, null]) })),
    'co-teacher': () => set('classes', () => ({ coTeacherIds: [`x${of(PEOPLE)}`] })),
    'class place': () => set('classes', () => ({ projectId: of(DRIVES) })),
    'class roster': () => set('classes', () => ({ connectionId: of(ROSTERS) })),
    'class team': () => set('classes', () => ({ orgId: of(TEAMS) })),
    'roster owner': () => set('connections', () => ({ ownerUserId: of(PEOPLE), adminUserIds: [of(PEOPLE)] })),
    'roster kind': () => set('connections', () => ({ source: of(['clever', 'manual']) })),
    'class team of': () => set('organizations', () => ({ classroom: { teacherId: of(PEOPLE), districtConnectionId: of(ROSTERS) } })),
  }
  const name = of(Object.keys(moves))
  await moves[name]()
  return name
}

test('whatever row changes: where an answer changed, what it rests on reads differently; and unchanged rows read the same', seeded(1, async (random) => {
  const showed = new Set()
  let [differed, quiet] = [0, 0]
  for (let nth = 1; nth <= 160; nth += 1) {
    const w = school()
    const roll = dice(apart(random))
    await fill(w.db, roll)
    const seats = PEOPLE.flatMap((userId) => [[roll.of(DRIVES)], [roll.of(PLACES)], [roll.of(DRIVES), roll.of(DRIVES), 'p0/f']].map((projectIds) => ({ userId, projectIds: [...new Set(projectIds)] })))
    // what each has open is asked with one of these (projects/api.mjs roleFor, projects/meteor.js, live-role.mjs)
    const answers = async ({ userId, projectIds }) => {
      const listed = new Set(await w.access.readableDriveIds({ _id: userId }))
      return JSON.stringify([
        [...await w.access.rolesFor({ _id: userId }, projectIds, { token: true })], [...await w.access.rolesFor({ _id: userId }, projectIds)], projectIds.map((id) => listed.has(id)),
      ])
    }
    // read together with everyone's, or by itself
    const rests = async (list = seats) => (nth % 2 ? w.prints(list) : new Map((await Promise.all(list.map((one) => w.prints([one])))).flatMap((one) => [...one])))
    let were = await Promise.all(seats.map(answers))
    let rested = await rests()
    for (let step = 0; step < 10; step += 1) {
      assert.deepEqual([...await rests([...seats].reverse())].reverse(), [...rested], 'read again: the same')
      const what = await change(w.db, roll)
      const are = await Promise.all(seats.map(answers))
      const rest = await rests()
      for (const [i, seat] of seats.entries()) {
        const same = rest.get(seat) === rested.get(seat)
        if (same) quiet += 1
        if (are[i] === were[i]) continue
        differed += 1
        showed.add(what)
        assert.equal(same, false, `school ${nth}, step ${step}: ${what} changed ${JSON.stringify(seat)} from ${were[i]} to ${are[i]}`)
      }
      were = are
      rested = rest
    }
  }
  assert.ok(differed > 150 && quiet > 2000, `${differed} answers changed, ${quiet} were not to be asked`)
  assert.ok(showed.size >= 16, `kinds of change that took an answer with them: ${[...showed].sort().join(', ')}`)
}))

test('a class of a roster someone left, named as its co-teacher\'s: shows in what they have there, though no row of theirs changed', async () => {
  const w = school()
  await w.db.users.insertOne({ _id: 'a', orgId: null, teams: [] })
  await w.db.connections.insertOne({ _id: 'r', source: 'clever', scope: 'district' })
  await w.db.identities.insertOne({ _id: 'i', userId: 'a', connectionId: 'r', externalId: 'xa', role: 'teacher', archivedAt: 1 })
  await w.db.classes.insertOne({ _id: 'k', connectionId: 'r', teacherUserId: 'b', coTeacherIds: [], projectId: 'p', orgId: null })
  await w.db.projects.insertOne({ _id: 'p', rootId: 'p', parentId: null, ownerId: 'b', orgId: null, roster: { classId: 'k' } })
  await w.db.projectAccess.insertOne({ _id: 'g', projectId: 'p', kind: 'user', userId: 'a', role: 'editor' })
  const seat = { userId: 'a', projectIds: ['p'] }
  const look = async () => [await w.access.roleFor({ _id: 'a' }, 'p'), (await w.prints([seat])).get(seat)]
  const [role, print] = await look()
  await w.db.classes.updateOne({ _id: 'k' }, { $set: { coTeacherIds: ['xa'] } })
  const [now, reads] = await look()
  assert.deepEqual([role, now], ['editor', null])
  assert.notEqual(print, reads)
})

test('a student\'s own project, which their teacher sees as the team\'s admin: the student\'s roster shows in it', async () => {
  const w = school()
  await w.db.users.insertMany([{ _id: 'a', orgId: 'T1', teams: [{ orgId: 'T1' }] }, { _id: 's', orgId: 'T1', teams: [], classroom: { student: true } }])
  await w.db.permissions.insertOne({ _id: 'c', userId: 'a', orgId: 'T1', claimId: 'admin' })
  await w.db.identities.insertMany([{ _id: 'i', userId: 'a', connectionId: 'r', role: 'teacher', archivedAt: null }, { _id: 'j', userId: 's', connectionId: 'r', role: 'student', archivedAt: null }])
  await w.db.projects.insertOne({ _id: 'p', rootId: 'p', parentId: null, ownerId: 's', orgId: 'T1' })
  const seat = { userId: 'a', projectIds: ['p'] }
  const look = async () => [await w.access.roleFor({ _id: 'a' }, 'p'), (await w.prints([seat])).get(seat)]
  const [role, print] = await look()
  await w.db.identities.updateOne({ _id: 'j' }, { $set: { connectionId: 'r2' } })
  const [now, reads] = await look()
  assert.deepEqual([role, now], ['manager', null])
  assert.notEqual(print, reads)
})

test('a student\'s own project in their teacher\'s team: when the student\'s account is no longer a student\'s, that shows in it', async () => {
  const w = school()
  await w.db.users.insertMany([{ _id: 'a', orgId: 'T1', teams: [{ orgId: 'T1' }] }, { _id: 's', orgId: 'T1', teams: [], classroom: { student: true } }])
  await w.db.permissions.insertOne({ _id: 'c', userId: 'a', orgId: 'T1', claimId: 'admin' })
  await w.db.identities.insertMany([{ _id: 'i', userId: 'a', connectionId: 'r', role: 'teacher', archivedAt: null }, { _id: 'j', userId: 's', connectionId: 'r2', role: 'student', archivedAt: null }])
  await w.db.projects.insertOne({ _id: 'p', rootId: 'p', parentId: null, ownerId: 's', orgId: 'T1' })
  const seat = { userId: 'a', projectIds: ['p'] }
  const look = async () => [await w.access.roleFor({ _id: 'a' }, 'p'), (await w.prints([seat])).get(seat)]
  const [role, print] = await look()
  await w.db.users.updateOne({ _id: 's' }, { $set: { classroom: { student: false } } })
  const [now, reads] = await look()
  assert.notEqual(role, now)
  assert.notEqual(print, reads)
})

test('a grant of a project that is gone still lists it: when the grant goes, that shows', async () => {
  const w = school()
  await w.db.users.insertOne({ _id: 'a', orgId: null, teams: [] })
  await w.db.projectAccess.insertOne({ _id: 'g', projectId: 'p', kind: 'user', userId: 'a', role: 'editor' })
  const seat = { userId: 'a', projectIds: ['p'] }
  const look = async () => [(await w.access.readableDriveIds({ _id: 'a' })).includes('p'), (await w.prints([seat])).get(seat)]
  const [listed, print] = await look()
  await w.db.projectAccess.deleteOne({ _id: 'g' })
  const [now, reads] = await look()
  assert.deepEqual([listed, now], [true, false])
  assert.notEqual(print, reads)
})

test('roles in many projects at once are the roles in each', seeded(1, async (random) => {
  let given = 0
  for (let nth = 1; nth <= 150; nth += 1) {
    const w = school()
    await fill(w.db, dice(apart(random)))
    for (const options of [{}, { token: true }]) {
      for (const user of [...PEOPLE.map((_id) => ({ _id })), { _id: 'nobody' }, null]) {
        const together = await w.access.rolesFor(user, PLACES, options)
        for (const id of PLACES) {
          const alone = await w.access.roleFor(user, id, options)
          assert.equal(together.get(id), alone, `school ${nth}: ${user?._id} in ${id}`)
          if (alone) given += 1
        }
      }
    }
    const drives = await w.access.drivesOf([...PLACES, null, 7])
    for (const id of PLACES) assert.deepEqual(drives.get(id), await w.access.driveOf(id))
    assert.deepEqual([drives.get(null), drives.get(7)], [null, null])
  }
  assert.ok(given > 1500, `${given} roles`)
}))

/** People with projects of their own, nothing else: what nearly everyone has. */
async function own(db, people, projects) {
  for (let i = 0; i < people; i += 1) {
    await db.users.insertOne({ _id: `u${i}`, orgId: null, teams: [] })
    for (let k = 0; k < projects; k += 1) await db.projects.insertOne({ _id: `u${i}-${k}`, rootId: `u${i}-${k}`, parentId: null, ownerId: `u${i}`, orgId: null })
  }
  return Array.from({ length: people }, (_, i) => ({ userId: `u${i}`, projectIds: Array.from({ length: projects }, (_unused, k) => `u${i}-${k}`) }))
}

test('150 people with 15 projects each are read as one person with one is: once a collection', async () => {
  const w = school()
  const seats = await own(w.db, 150, 15)
  const all = await w.counted(() => w.prints(seats))
  assert.equal(new Set(all.answer.values()).size, 150)
  assert.deepEqual(all.reads.sort(), ['classes', 'identities', 'organizations', 'permissions', 'projectAccess', 'projects', 'users'])
  const one = await w.counted(() => w.prints(seats.slice(0, 1).map((seat) => ({ ...seat, projectIds: seat.projectIds.slice(0, 1) }))))
  assert.equal(one.reads.length, all.reads.length)
})

test('a list\'s roles and folders, asked for project by project, are read in one go', async () => {
  const w = school()
  const [{ userId, projectIds }] = await own(w.db, 1, 15)
  await w.db.projects.insertOne({ _id: 'in', rootId: 'u0-3', parentId: 'u0-3', ownerId: 'u0', orgId: null })
  const many = await w.counted(() => Promise.all(projectIds.map((id) => w.api.roleFor(userId, id))))
  assert.deepEqual(many.answer, projectIds.map(() => 'owner'))
  const single = await w.counted(() => w.api.roleFor(userId, projectIds[0]))
  assert.equal(many.reads.length, single.reads.length)
  assert.ok(single.reads.length <= 6, `${single.reads}`)
  const folders = await w.counted(() => Promise.all([...projectIds, 'in', 'nowhere'].map((id) => w.api.folders(id))))
  assert.deepEqual(folders.answer.map((rows) => rows.map((row) => row._id)), [...projectIds.map((id) => (id === 'u0-3' ? ['in'] : [])), ['in'], []])
  assert.deepEqual(folders.reads, ['projects', 'projects'])
  // someone else asking in the same turn gets their own answer
  assert.deepEqual(await Promise.all([w.api.roleFor(userId, 'u0-1'), w.api.roleFor('other', 'u0-1'), w.api.roleFor(null, 'u0-1')]), ['owner', null, null])
  w.away(true)
  await assert.rejects(w.api.roleFor(userId, projectIds[0]), /away/)
})

test('asked together: one reading a turn and group, a key left out is null, a failure is everyone\'s, and nothing is kept', async () => {
  const loads = []
  let fails = false
  const ask = askedTogether(async (keys, group) => { loads.push([group, keys]); if (fails) throw new Error('away'); return new Map(keys.filter((key) => key !== 'c').map((key) => [key, `${group}${key}`])) })
  assert.deepEqual(await Promise.all([ask('1', 'a'), ask('1', 'b'), ask('2', 'a'), ask('1', 'a'), ask('1', 'c')]), ['1a', '1b', '2a', '1a', null])
  assert.deepEqual(loads, [['1', ['a', 'b', 'c']], ['2', ['a']]])
  await ask('1', 'a')
  assert.equal(loads.length, 3, 'read afresh')
  fails = true
  assert.deepEqual((await Promise.allSettled([ask('1', 'a'), ask('1', 'b')])).map((one) => one.reason?.message), ['away', 'away'])
})

test('a read that fails is a no at a door, and not known to what is open already', async () => {
  const w = school()
  const drive = { _id: 'p', ownerId: 'a', roster: { classId: 'k' } }
  w.away(true)
  assert.equal(await w.reach.driveRight('a', drive), false)
  await assert.rejects(onlyKnown(() => w.reach.driveRight('a', drive)), /away/)
  // each asks in its own way, also in one turn
  await w.db.users.insertOne({ _id: 'a', orgId: null, teams: [] })
  const seen = []
  const api = createProjectsApi({ stores: { users: w.db.users }, access: { rolesFor: async (user, ids) => { seen.push([isOnlyKnown(), ids]); return new Map() } } })
  await Promise.all([api.roleFor('a', '1'), onlyKnown(() => api.roleFor('a', '2')), api.roleFor('a', '3')])
  assert.deepEqual(seen.sort(), [[false, ['1', '3']], [true, ['2']]])
  assert.equal(notKnown(new Error('away'), 'no'), 'no')
})
