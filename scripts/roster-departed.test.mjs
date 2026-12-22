// Someone off a school's roster who still holds one of its classes (server/roster/departed.mjs): a class that waits for
// the teacher the roster names, a hand-over that stopped half way. Every class door, the project role and the team
// claim gate answer that they have no right in it; back on the roster, it is theirs again. The class itself waits where it
// is (service.mjs handOverClasses), and moves once, to the teacher the roster names, when they can take it.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createDepartedHolds } from '../web/app/server/roster/departed.mjs'
import { createProjectAccess } from '../web/app/server/projects/project-access.mjs'
import { holderIdOf } from '../web/app/server/roster/service.mjs'
import { ADMIN, feedWorld, has, rosterOf } from './fixtures/roster/school.mjs'

const as = (userId) => ({ kind: 'person', userId })
/** The roster with Jordan (t1) gone and Biology named to t9, who has never signed in. */
function newTeacher({ keep = false } = {}) {
  const roster = rosterOf(keep ? {} : { users: (u) => u.externalId !== 't1', enrollments: (e) => e.userId !== 't1' })
  // kept: Jordan co-teaches Science 7 now, and is still on the roster
  if (keep) roster.enrollments = [...roster.enrollments.filter((e) => !(e.userId === 't1' && e.classId === 'k-bio-3')), { externalId: 'e-t1-sci', classId: 'k-sci7-1', userId: 't1', role: 'teacher', primary: false, status: 'active' }]
  roster.users.push({ externalId: 't9', role: 'teacher', first: 'Sam', last: 'Ortiz', email: 't9@mvsd.example', grades: [], orgIds: ['s2'], status: 'active' })
  roster.enrollments.push({ externalId: 'e-t9', classId: 'k-bio-3', userId: 't9', role: 'teacher', primary: true, status: 'active' })
  return roster
}

async function world() {
  const w = await feedWorld()
  const departed = createDepartedHolds({ identities: w.stores.identities, classes: w.stores.classes, projects: w.stores.projects, connections: w.stores.connections, organizations: w.stores.organizations })
  const guarded = createProjectAccess({ projects: w.stores.projects, projectAccess: w.stores.projectAccess, users: w.stores.users, heldDrives: departed.heldDrives })
  const bio = await w.stores.classes.findOne({ externalId: 'k-bio-3' })
  const jordan = bio.teacherUserId
  /** Every door, for this person and Biology: what each answers. */
  const doors = async (userId = jordan) => {
    const row = await w.stores.classes.findOne({ externalId: 'k-bio-3' })
    const answer = (promise) => promise.then(() => 'yes', (error) => (error?.status === 404 ? 'no' : `error ${error?.message}`))
    return {
      list: (await w.service.listClasses(as(userId))).classes.some((c) => c.classId === row._id) ? 'yes' : 'no',
      view: await answer(w.service.classView(as(userId), row._id)),
      cards: await answer(w.service.cards(as(userId), row._id)),
      code: await answer(w.service.rotateCode(as(userId), row._id)),
      project: (await guarded.roleFor({ _id: userId }, row.projectId)) || 'no',
      drives: (await guarded.readableDriveIds({ _id: userId })).includes(row.projectId) ? 'yes' : 'no',
      team: (await w.stores.users.findOne({ _id: userId }))?.teams?.some((m) => m.orgId === row.orgId && !m.disabled) && !(await departed.heldTeam(userId, row.orgId)) ? 'yes' : 'no',
    }
  }
  return Object.assign(w, { departed, guarded, bio, jordan, doors })
}
const ALL = { list: 'yes', view: 'yes', cards: 'yes', code: 'yes', project: 'owner', drives: 'yes', team: 'yes' }
const NONE = { list: 'no', view: 'no', cards: 'no', code: 'no', project: 'no', drives: 'no', team: 'no' }

test('a teacher off the roster, whose class waits for a teacher who never signed in, has no right in it at any door', async () => {
  const w = await world()
  assert.deepEqual(await w.doors(), ALL)
  const students = await Promise.all(['u1', 'u2'].map((id) => has(w, 'k-bio-3', id)))
  await w.leave(newTeacher())
  const row = await w.stores.classes.findOne({ externalId: 'k-bio-3' })
  assert.equal((await w.stores.identities.findOne({ externalId: 't1' })).archivedAt instanceof Date || Boolean((await w.stores.identities.findOne({ externalId: 't1' })).archivedAt), true)
  assert.equal(row.primaryTeacherId, 't9')
  assert.deepEqual(await w.doors(), NONE)
  // the students keep their places
  assert.deepEqual(await Promise.all(['u1', 'u2'].map((id) => has(w, 'k-bio-3', id))), students)
  // back on the roster, and Biology's teacher again: everything is theirs again
  await w.sync(rosterOf())
  assert.deepEqual(await w.doors(), ALL)
})

test('still on the roster but named to no class, a teacher keeps a class that waits (a new term\'s continuity)', async () => {
  const w = await world()
  await w.leave(newTeacher({ keep: true }))
  assert.equal(Boolean((await w.stores.identities.findOne({ externalId: 't1' })).archivedAt), false)
  assert.deepEqual((await w.departed.holds(w.jordan)).classIds.size, 0)
  assert.equal(await w.guarded.roleFor({ _id: w.jordan }, w.bio.projectId), 'owner')
})

test('a hand-over that stopped after the project moved: its project is still nobody\'s to them', async () => {
  const w = await world()
  // off the roster, with the move away from them not yet made (as a stop before its first write leaves it)
  await w.leave(newTeacher())
  await w.stores.classes.updateOne({ _id: w.bio._id }, { $set: { teacherUserId: w.jordan, orgId: w.bio.orgId } })
  await w.stores.projects.updateMany({ rootId: w.bio.projectId }, { $set: { ownerId: w.jordan, orgId: w.bio.orgId } })
  // the class row already names someone else; the project is still Jordan's
  await w.stores.classes.updateOne({ _id: w.bio._id }, { $set: { teacherUserId: 'someone-else', handingOver: [w.bio.orgId] } })
  const held = await w.departed.holds(w.jordan)
  assert.deepEqual([held.classIds.has(w.bio._id), held.projectIds.has(w.bio.projectId), held.orgIds.has(w.bio.orgId)], [true, true, true])
  assert.equal(await w.guarded.roleFor({ _id: w.jordan }, w.bio.projectId), null)
  // and the other way: the project already moved, the row still names Jordan
  await w.stores.classes.updateOne({ _id: w.bio._id }, { $set: { teacherUserId: w.jordan } })
  await w.stores.projects.updateMany({ rootId: w.bio.projectId }, { $set: { ownerId: 'someone-else' } })
  assert.equal((await w.departed.holds(w.jordan)).classIds.has(w.bio._id), true)
  await assert.rejects(w.service.cards(as(w.jordan), w.bio._id), { status: 404 })
})

test('people the roster still lists hold nothing here: another teacher, a co-teacher, a student, the admin', async () => {
  const w = await world()
  await w.leave(newTeacher())
  for (const id of ['t2', 'a1', 'u1', 'u3']) {
    const { userId } = await w.stores.identities.findOne({ externalId: id })
    const held = await w.departed.holds(userId)
    assert.deepEqual([id, held.classIds.size, held.projectIds.size, held.orgIds.size], [id, 0, 0, 0])
  }
  assert.equal((await w.departed.holds(ADMIN.userId)).classIds.size, 0)
  assert.equal((await w.departed.holds('nobody')).classIds.size, 0)
  // a student off the roster holds nothing either: their own doors are the account's (students are signed out)
  await w.leave(rosterOf({ users: (u) => u.externalId !== 'u1', enrollments: (e) => e.userId !== 'u1' }))
  const u1 = (await w.stores.identities.findOne({ externalId: 'u1' })).userId
  assert.equal((await w.departed.holds(u1)).orgIds.size, 0)
})

test('a co-teacher off the roster is no co-teacher at the class doors, even before the roster takes them off the class', async () => {
  const w = await world()
  const a1 = (await w.stores.identities.findOne({ externalId: 'a1' })).userId
  const row = await w.stores.classes.findOne({ externalId: 'k-bio-3' })
  assert.ok((row.coTeacherIds || []).includes('a1'))
  // the row says they left; the class still lists them (a sync that stopped between the two)
  await w.stores.identities.updateOne({ externalId: 'a1' }, { $set: { archivedAt: new Date(w.at()) } })
  await assert.rejects(w.service.cards(as(a1), row._id), { status: 404 })
  assert.equal((await w.service.listClasses(as(a1))).classes.some((c) => c.classId === row._id), false)
})

/** Sam (t9), the teacher the roster names, signs in for the first time: an account, linked to their roster row. */
async function signsIn(w) {
  await w.stores.users.insertOne({ _id: 'sam', profile: { firstName: 'Sam', lastName: 'Ortiz' }, emails: [{ address: 't9@mvsd.example', verified: true }] })
  await w.stores.identities.updateOne({ externalId: 't9' }, { $set: { userId: 'sam', linkedAt: new Date(w.at()) } })
  return w.stores.identities.findOne({ externalId: 't9' })
}
const studentsOf = async (w) => Promise.all(['u1', 'u2'].map((id) => has(w, 'k-bio-3', id)))
const counts = async (w) => Object.fromEntries(await Promise.all(['users', 'projects', 'projectAccess', 'slates', 'classes', 'identities'].map(async (name) => [name, await w.stores[name].countDocuments({})])))

test('a class whose teacher left the roster waits where it is: its code and links stop, its students stay, the teacher who left reaches nothing; the named teacher has it at their first sign-in', async () => {
  const w = await world()
  await w.service.rotateCode(as(w.jordan), w.bio._id)
  await w.stores.projectAccess.insertOne({ _id: 'link-1', projectId: w.bio.projectId, kind: 'link', role: 'viewer', accessKey: 'k1' })
  const students = await studentsOf(w)
  const before = await counts(w)
  await w.leave(newTeacher())
  const held = await w.stores.classes.findOne({ _id: w.bio._id })
  const project = await w.stores.projects.findOne({ _id: w.bio.projectId })
  assert.deepEqual([held.teacherUserId, held.teacherLeft, project.ownerId, project.orgId, held.orgId, held.codeHash, held.handingOver], [w.jordan, w.jordan, w.jordan, w.bio.orgId, w.bio.orgId, undefined, undefined])
  assert.equal(await w.stores.projectAccess.findOne({ _id: 'link-1' }), null, 'the links the class gave stop')
  assert.deepEqual(await w.doors(), NONE)
  assert.deepEqual(await w.doors(ADMIN.userId), { ...NONE, team: (await w.doors(ADMIN.userId)).team }, 'whoever oversees the roster has no door to it either')
  assert.deepEqual(await studentsOf(w), students, 'the students keep their places')
  assert.deepEqual(w.deleted, { accounts: [], projects: [] }, 'nothing is deleted')
  assert.equal(await w.stores.users.countDocuments({ rosterHolder: { $exists: true } }), 0, 'nobody holds it')
  assert.deepEqual((await counts(w)).projects, before.projects)
  // whoever oversees the roster sees that it waits, and for whom: names only
  const [connection] = (await w.service.status(as(ADMIN.userId))).connections
  assert.deepEqual(connection.unattendedClasses, [{ name: held.name, waitsFor: 'Sam Ortiz' }])
  // again: nothing changes
  await w.sync(newTeacher())
  assert.deepEqual((await w.stores.classes.findOne({ _id: w.bio._id })).teacherUserId, w.jordan)
  // the named teacher's first sign-in (linked): theirs, moved once
  const t9 = await signsIn(w)
  await w.sync(newTeacher())
  const now = await w.stores.classes.findOne({ _id: w.bio._id })
  assert.deepEqual([now.teacherUserId, now.teacherLeft], [t9.userId, undefined])
  assert.notEqual(now.orgId, w.bio.orgId)
  assert.deepEqual(await w.doors(t9.userId), ALL)
  assert.deepEqual(await w.doors(), NONE)
  assert.deepEqual(await studentsOf(w), students)
  assert.equal((await w.service.status(as(ADMIN.userId))).connections[0].unattendedClasses, undefined)
})

test('with nobody overseeing the roster who has an account: the class waits where it is all the same, this server\'s administrator sees it, and no account is made to hold it', async () => {
  const w = await world()
  const students = await studentsOf(w)
  await w.stores.connections.updateOne({ _id: w.connectionId }, { $set: { ownerUserId: 'gone', adminUserIds: [] } })
  await w.sync(newTeacher())
  const { stopped } = await w.connection()
  if (stopped) await w.service.confirmRemoval(ADMIN, w.connectionId, stopped.key) // this server's administrator answers
  const row = await w.stores.classes.findOne({ _id: w.bio._id })
  assert.deepEqual([row.teacherUserId, row.teacherLeft], [w.jordan, w.jordan])
  assert.equal(await w.stores.users.findOne({ _id: holderIdOf(w.connectionId) }), null)
  assert.deepEqual(await w.doors(), NONE)
  assert.deepEqual(await studentsOf(w), students)
  const [view] = await w.service.unattendedRosters(ADMIN)
  assert.deepEqual(view.unattendedClasses, [{ name: row.name, waitsFor: 'Sam Ortiz' }])
  const t9 = await signsIn(w)
  await w.sync(newTeacher())
  assert.equal((await w.stores.classes.findOne({ _id: w.bio._id })).teacherUserId, t9.userId)
  assert.equal((await w.service.unattendedRosters(ADMIN))[0]?.unattendedClasses, undefined)
})

/** Each write to these stores counted, and the nth one refused. */
function stopAt(w, nth) {
  let seen = 0
  const undo = []
  for (const name of ['users', 'organizations', 'permissions', 'projects', 'projectAccess', 'classes', 'identities']) for (const write of ['insertOne', 'updateOne', 'updateMany', 'deleteOne', 'deleteMany']) {
    const real = w.stores[name][write]
    if (typeof real !== 'function') continue
    w.stores[name][write] = async (...args) => { seen += 1; if (seen === nth) throw new Error('stopped'); return real.apply(w.stores[name], args) }
    undo.push(() => { w.stores[name][write] = real })
  }
  return () => { undo.forEach((back) => back()); return seen }
}

for (const overseer of [true, false]) {
  test(`stopped at any write of the move to the teacher who takes it (${overseer ? 'a roster someone oversees' : 'a roster nobody oversees'}): the teacher off the roster has nothing at every stop, and the next sync finishes it`, async () => {
    const start = async () => {
      const w = await world()
      if (!overseer) await w.stores.connections.updateOne({ _id: w.connectionId }, { $set: { ownerUserId: 'gone', adminUserIds: [] } })
      // Jordan leaves (the class waits where it is), then Sam signs in
      await w.leave(newTeacher())
      await signsIn(w)
      return w
    }
    const answer = (w) => w.sync(newTeacher())
    const whole = await start()
    const students = await studentsOf(whole)
    const count = stopAt(whole, 0)
    await answer(whole)
    const writes = count()
    assert.equal((await whole.stores.classes.findOne({ _id: whole.bio._id })).teacherUserId, 'sam')
    assert.ok(writes > 8, `${writes} writes`)
    for (let nth = 1; nth <= writes; nth += 1) {
      const w = await start()
      const go = stopAt(w, nth)
      await answer(w).catch(() => {})
      go()
      // at the stop: the teacher who left reaches nothing a teacher would
      assert.deepEqual(await w.doors(), NONE, `write ${nth}`)
      assert.deepEqual(w.deleted, { accounts: [], projects: [] }, `write ${nth}: nothing deleted at the stop`)
      await answer(w)
      await w.sync(newTeacher())
      const row = await w.stores.classes.findOne({ _id: w.bio._id })
      const project = await w.stores.projects.findOne({ _id: w.bio.projectId })
      assert.deepEqual([row.teacherUserId, project.ownerId, project.orgId, row.handingOver, row.codeHash], ['sam', 'sam', row.orgId, undefined, undefined], `write ${nth}: finished`)
      assert.deepEqual(await w.doors(), NONE, `write ${nth}: and nothing for them after`)
      assert.deepEqual(await w.doors('sam'), ALL, `write ${nth}: Sam has it`)
      assert.deepEqual(await studentsOf(w), students, `write ${nth}: students after`)
      assert.deepEqual(w.deleted, { accounts: [], projects: [] }, `write ${nth}: nothing deleted`)
      assert.equal(await w.stores.users.countDocuments({ rosterHolder: { $exists: true } }), 0)
    }
  })
}
