// Someone who left a school's roster (server/roster/departed.mjs), over a real MongoDB with transactions: every class of
// theirs leaves them (past term and archived too, and after their roster row is deleted), with their students' work, the
// trash a restore reads, and the links and invitations they made; the 30-day delete of a class stops the steps after it
// when it fails; a roster owner or co-teacher who left keeps nothing; sign-in cards from before still work until replaced,
// and whoever has the class now is offered to replace them. Each world is its own database.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { openReplicaSet, replicaSetUnavailable } from './mongo-replset.mjs'
import { ADMIN, DAY, feedWorld, rosterOf } from './fixtures/roster/school.mjs'
import { createProjectAccess } from '../web/app/server/projects/project-access.mjs'
import { createProjectsCore } from '../web/app/server/projects/core.mjs'
import { createDepartedHolds } from '../web/app/server/roster/departed.mjs'
import { createStaffReach } from '../web/app/server/roster/staff-reach.mjs'
import { createTrash } from '../web/app/server/trash/core.mjs'
import { createPrivateRemoval } from '../web/app/server/account-data/private-rows.mjs'
import { createHeldSlates } from '../web/app/server/roster/held-slates.mjs'
import { resolveSlateRole } from '../web/app/server/methods/slate-role.mjs'
import { holderIdOf } from '../web/app/server/roster/service.mjs'
import { heldSlatesNote } from '../web/app/imports/ui/classes/school-signin.mjs'
import { MAX_TEAMS, activeMemberships, isMemberOf } from '../web/app/server/teams/memberships.mjs'
import { createNamedAccess } from '../web/app/server/sharing/named-access.mjs'
import { createDeletedSlates } from '../web/app/server/deleted-slates/core.mjs'
import { isClassesTeam } from '../web/app/server/teams/classes-team.mjs'
import { endRoles } from '../web/app/server/teams/end-roles.mjs'
import CONSTANTS from '../web/app/imports/api/common/constants.js'
import ROSTER_INDEXES from '../web/app/server/indexes/roster.mjs'
import PROJECT_INDEXES from '../web/app/server/indexes/projects.mjs'

const ADMIN_CLAIM = CONSTANTS.claims.admin._id
const PORT = 'SLATEBOX_TEST_WORKSHOP_MONGO_PORT'
const skip = replicaSetUnavailable(PORT)
let mongo
before(async () => { if (!skip) mongo = await openReplicaSet(PORT) })
after(async () => { await mongo?.close() })
const as = (userId) => ({ kind: 'person', userId })
const tx = (fn) => mongo.client.withSession((s) => s.withTransaction(() => fn(s)))
const it = (name, fn) => test(name, { skip }, fn)

/** The roster with Jordan (t1) gone and Biology named to Sam (t9), who has never signed in. */
function newTeacher(extra = {}) {
  const roster = rosterOf({ users: (u) => u.externalId !== 't1', enrollments: (e) => e.userId !== 't1' }, extra)
  roster.users.push({ externalId: 't9', role: 'teacher', first: 'Sam', last: 'Ortiz', email: 't9@mvsd.example', grades: [], orgIds: ['s2'], status: 'active' })
  roster.enrollments.push({ externalId: 'e-t9', classId: 'k-bio-3', userId: 't9', role: 'teacher', primary: true, status: 'active' })
  return roster
}
/** A delta that marks one person deleted. */
const deltaGone = (externalId) => ({ ...rosterOf(), mode: 'delta', classes: [], enrollments: [], orgs: [], terms: [], courses: [], users: rosterOf().users.filter((u) => u.externalId === externalId).map((u) => ({ ...u, status: 'tobedeleted' })) })

async function world(t, options = {}) {
  const db = mongo.client.db(`dr_${randomUUID().slice(0, 8)}`)
  t.after(() => db.dropDatabase())
  const w = await feedWorld({ collection: (name) => db.collection(name), ...options })
  const S = w.stores
  const departed = createDepartedHolds({ identities: S.identities, classes: S.classes, projects: S.projects, connections: S.connections, organizations: S.organizations })
  // AuthManager.userHasClaim(admin): the claim in the current team, behind the roster's gate
  const isTeamAdmin = async (userId) => {
    const user = await S.users.findOne({ _id: userId })
    if (!user?.orgId || (await departed.heldTeam(userId, user.orgId))) return false
    return Boolean(await S.permissions.findOne({ userId, orgId: user.orgId, claimId: 'admin-claim' }))
  }
  // as roster/staff-reach-meteor.js and projects/access-meteor.js wire it (asked fresh each time: no answer kept)
  const reach = () => createStaffReach({ identities: S.identities, classes: S.classes, users: S.users, projects: S.projects })
  const access = createProjectAccess({ projects: S.projects, projectAccess: S.projectAccess, users: S.users, isTeamAdmin, heldDrives: departed.heldDrives, driveRight: (userId, drive) => reach().driveRight(userId, drive), slateReach: (userId, slate) => reach().slateReach(userId, slate) })
  // methods/slates.js deleteOwnedSlate: a drive's owner's slates go to the trash (the trash is made below)
  let trashNow = null
  const deleteOwnedSlate = async (one) => ({ deleted: Boolean(await trashNow.put(await S.slates.findOne({ _id: one._id }), { by: null })) })
  const core = createProjectsCore({ stores: S, access, newId: () => randomUUID().slice(0, 12), generateKey: () => randomUUID(), withTransaction: tx, hasClaim: async (u) => isTeamAdmin(u), deleteOwnedSlate })
  // server/roster/meteor.js: the hand-over and the 30-day delete through the projects core
  w.io.handOverProject = (id, to) => core.handOver(id, to)
  // the roster's leftTeam (roster/meteor.js): a leaver's own projects stay theirs; their grants in the team end, kept 30 days
  w.io.leftTeam = (userId, orgId, { until }) => core.personLeftTeam(userId, orgId, { keepDrives: true, keepUntil: until })
  w.io.askedAgain = (orgId) => core.teamAskedAgain(orgId)
  w.io.adminAskedAgain = (orgId) => core.adminAskedAgain(orgId)
  w.io.deleteProject = async (projectId) => {
    w.deleted.projects.push(projectId)
    await core.removeClassDrive(projectId)
  }
  // server/trash/meteor.js
  const trash = createTrash({ slates: S.slates, trash: S.slateTrash, withTransaction: tx,
    projectRoleOf: (b, u, { token }) => access.slateProjectRole(b, u, { token }),
    projectExists: async (id) => Boolean(await S.projects.findOne({ _id: id })),
    ownedProjectIds: async (id) => { const d = await S.projects.find({ ownerId: id, parentId: null }).toArray(); return (await S.projects.find({ rootId: { $in: d.map((x) => x._id) } }).toArray()).map((x) => x._id) },
    inTeam: async (id, orgId) => isMemberOf(await S.users.findOne({ _id: id }), orgId),
    teamExists: async (id) => Boolean(await S.organizations.findOne({ _id: id })),
    classesTeam: (orgId) => isClassesTeam({ organizations: S.organizations, ltiPlatforms: null }, orgId),
    teamsOwnedBy: async (id) => { const u = await S.users.findOne({ _id: id }); const held = (await departed.holds(id)).orgIds; return activeMemberships(u).filter((m) => m.owner && !held.has(m.orgId)).map((m) => m.orgId) } })
  trashNow = trash
  // common/slate-access.js canReadSlate, by named grants too
  const slateAccess = db.collection('slateAccess')
  w.slateRole = async (userId, slateId, o = {}) => {
    const board = await S.slates.findOne({ _id: slateId })
    const user = await S.users.findOne({ _id: userId })
    // common/slate-access.js slateAdmin (roster/staff-reach-meteor.js slateAdminOf)
    const admin = user ? await reach().slateAdmin(user, board, { teamAdmin: Boolean(user.orgId && user.orgId === board.orgId && (await isTeamAdmin(userId))) }) : false
    return resolveSlateRole(board, user, admin, await slateAccess.find({ slateId }).toArray(), undefined, await access.slateProjectRole(board, user, o))
  }
  const id = async (x) => (await S.identities.findOne({ externalId: x }))?.userId
  const bio = await S.classes.findOne({ externalId: 'k-bio-3' })
  const answer = (promise) => promise.then(() => 'yes', (error) => (error?.status === 404 || error?.status === 403 ? 'no' : `error ${error?.message}`))
  /** Every class door for this person and Biology. */
  w.doors = async (userId) => {
    const row = await S.classes.findOne({ externalId: 'k-bio-3' })
    return {
      list: (await w.service.listClasses(as(userId))).classes.some((c) => c.classId === row._id) ? 'yes' : 'no',
      view: await answer(w.service.classView(as(userId), row._id)),
      cards: await answer(w.service.cards(as(userId), row._id)),
      project: (await access.roleFor({ _id: userId }, row.projectId)) || 'no',
    }
  }
  w.signsIn = async (externalId = 't9', _id = 'sam') => {
    await S.users.insertOne({ _id, profile: { firstName: 'Sam', lastName: 'Ortiz' }, emails: [{ address: `${externalId}@mvsd.example`, verified: true }] })
    await S.identities.updateOne({ externalId }, { $set: { userId: _id, linkedAt: new Date(w.at()) } })
    return _id
  }
  return Object.assign(w, { db, departed, access, core, trash, slateAccess, isTeamAdmin, id, answer, bio, jordan: bio.teacherUserId, maya: await id('u1') })
}
const slate = (w, _id, more) => ({ _id, shareId: _id, userId: w.maya, orgId: w.bio.orgId, sharingRevision: 0, options: { name: 'Maya essay', isPrivate: true }, ...more })
const NONE = { list: 'no', view: 'no', cards: 'no', project: 'no' }

it('a class whose teacher left goes, 30 days on, by the server: its project, then its row, then its people', async (t) => {
  const w = await world(t)
  const S = w.stores
  await S.slates.insertOne(slate(w, 's-in', { projectId: w.bio.projectId }))
  // and the teacher's own, ended with them: held by an account; at the end, one they made alone goes to their own trash,
  // one a student changed is deleted with the class
  await S.slates.insertOne(slate(w, 'j-in', { userId: w.jordan, projectId: w.bio.projectId, revision: 1 }))
  await S.slates.insertOne(slate(w, 'j-group', { userId: w.jordan, projectId: w.bio.projectId, revision: 2 }))
  await S.slateEvents.insertMany([{ slateId: 'j-in', revision: 1, actor: { userId: w.jordan } }, { slateId: 'j-group', revision: 1, actor: { userId: w.jordan } }, { slateId: 'j-group', revision: 2, actor: { userId: w.maya } }])
  const ownerless = async () => {
    const out = []
    // held rows (a student's go with their account, by the roster's student removal, which this world does not run)
    for (const [name, store] of [['slates', S.slates], ['trash', S.slateTrash]]) for (const one of await store.find({ heldOwnerId: { $exists: true } }).toArray()) if (!(await S.users.findOne({ _id: one.userId }))) out.push(`${name} ${one._id} of ${one.userId}`)
    return out
  }
  const without = () => rosterOf({ users: (u) => u.externalId !== 't1', classes: (c) => c.externalId !== 'k-bio-3', enrollments: (e) => e.userId !== 't1' && e.classId !== 'k-bio-3' })
  await w.leave(without())
  // ended with them: it stays where it is (archived, not moved: putting it back stays exact) for its last 30 days, shut to
  // them by every door, its students' slates too
  const row = await S.classes.findOne({ _id: w.bio._id })
  assert.ok(row.archivedAt)
  assert.equal(row.teacherUserId, w.jordan, 'an archived class is not moved')
  const shut = async (day) => {
    assert.deepEqual(await w.doors(w.jordan), NONE, `day ${day}`)
    assert.equal(await w.slateRole(w.jordan, 's-in'), null, `a student's slate, day ${day}`)
  }
  await shut(0)
  for (const _id of ['j-in', 'j-group']) {
    const held = await S.slates.findOne({ _id })
    assert.deepEqual([held.userId, held.heldOwnerId], [holderIdOf(w.connectionId), w.jordan], `${_id}: held by the roster's holder, an account nobody signs in to`)
  }
  assert.deepEqual(await ownerless(), [])
  for (let i = 1; i <= 33; i += 1) {
    await w.sync(without(), { after: DAY })
    await w.service.sweep()
    if (i === 28) assert.ok(await S.projects.findOne({ _id: w.bio.projectId }), 'not before its 30 days')
    if (await S.projects.findOne({ _id: w.bio.projectId })) await shut(i)
    if (await S.projects.findOne({ _id: w.bio.projectId })) for (const _id of ['j-in', 'j-group']) assert.equal(await w.slateRole(w.jordan, _id).catch(() => null), null, `their own slate in it, ${_id}, day ${i}`)
  }
  // the one they made alone went with the class to their own trash, the usual 30 days; the one a student changed is
  // deleted with the class (the holder's, which nobody can sign in to): they cannot see it or restore it
  assert.deepEqual([await S.slates.findOne({ _id: 'j-in' }), await S.slates.findOne({ _id: 'j-group' })], [null, null])
  const trashed = await S.slateTrash.findOne({ _id: 'j-in' })
  assert.deepEqual([trashed?.userId, trashed?.heldOwnerId], [w.jordan, undefined])
  assert.deepEqual((await w.trash.list(as(w.jordan))).slates.map((one) => one._id ?? one.slateId ?? one.name).length, 1)
  const group = await S.slateTrash.findOne({ _id: 'j-group' })
  assert.notEqual(group?.userId, w.jordan)
  assert.equal(await w.trash.restore(as(w.jordan), 'j-group').then(() => 'restored', () => 'refused'), 'refused')
  assert.equal(await w.trash.restore(as(w.jordan), 'j-in').then(() => 'restored', () => 'refused'), 'restored')
  assert.equal((await S.slates.findOne({ _id: 'j-in' })).userId, w.jordan)
  assert.deepEqual(await ownerless(), [])
  assert.equal(await S.projects.findOne({ _id: w.bio.projectId }), null, 'the class project is deleted, whoever holds it')
  assert.equal(await S.classes.findOne({ _id: w.bio._id }), null)
  assert.equal(await S.identities.findOne({ externalId: 't1' }), null)
  assert.equal(w.logged.filter((line) => /could not delete/.test(line)).length, 0, w.logged.join('\n'))
  assert.equal(await w.access.roleFor({ _id: w.jordan }, w.bio.projectId), null)
  // their class and roster row are gone, and the team the roster made for them is still no team of theirs to run
  assert.equal(await w.departed.heldTeam(w.jordan, w.bio.orgId), true)
  assert.equal(await w.isTeamAdmin(w.jordan), false)
})

it('a failed 30-day delete of a class stops the steps after it: its row and its people stay, and nothing reopens', async (t) => {
  const w = await world(t)
  const S = w.stores
  w.io.deleteProject = async () => { throw new Error('the drive is busy') }
  const without = () => rosterOf({ users: (u) => u.externalId !== 't1', classes: (c) => c.externalId !== 'k-bio-3', enrollments: (e) => e.userId !== 't1' && e.classId !== 'k-bio-3' })
  await w.leave(without())
  for (let i = 0; i < 33; i += 1) { await w.sync(without(), { after: DAY }); await w.service.sweep() }
  assert.ok(w.logged.some((line) => /could not delete class project/.test(line)))
  assert.ok(await S.classes.findOne({ _id: w.bio._id }), 'the class row waits for its project')
  assert.ok(await S.identities.findOne({ externalId: 't1' }), 'the teacher\'s roster row waits too')
  assert.deepEqual(await w.doors(w.jordan), NONE)
})

it('a student\'s own slates and trash in the team of someone who left stay where they are, hers, shut to them; the class\'s go with the class to the teacher who takes it, and a restore lands where its slate is', async (t) => {
  const w = await world(t)
  const S = w.stores
  await S.slates.insertOne(slate(w, 'own'))
  await S.slates.insertOne(slate(w, 'own-trashed'))
  await S.slates.insertOne(slate(w, 'class-trashed', { projectId: w.bio.projectId }))
  await w.trash.put(await S.slates.findOne({ _id: 'own-trashed' }))
  await w.trash.put(await S.slates.findOne({ _id: 'class-trashed' }))
  assert.equal(await w.slateRole(w.jordan, 'own'), 'EDIT', 'before: the team owner, present staff on her roster, edits a member\'s slate')
  await w.leave(newTeacher())
  const row = await S.classes.findOne({ _id: w.bio._id })
  assert.equal(row.orgId, w.bio.orgId, 'the class waits where it is')
  // while it waits: everything stays where it is, open to her alone
  assert.equal((await S.slates.findOne({ _id: 'own' })).orgId, w.bio.orgId)
  assert.deepEqual([await w.slateRole(w.jordan, 'own'), await w.slateRole(ADMIN.userId, 'own'), await w.slateRole(w.maya, 'own')], [null, null, 'EDIT'])
  assert.deepEqual([(await S.slateTrash.findOne({ _id: 'own-trashed' })).orgId, (await S.slateTrash.findOne({ _id: 'class-trashed' })).orgId], [w.bio.orgId, w.bio.orgId])
  assert.deepEqual((await w.trash.list(as(w.jordan))).slates.map((s) => s.name), [], 'none of it in their Trash')
  await assert.rejects(w.trash.restore(as(w.jordan), 'own-trashed'))
  await assert.rejects(w.trash.restore(as(ADMIN.userId), 'own-trashed'))
  // Sam takes the class: the class's work goes to his team, the trash too; her own outside the class stays hers where it is
  const sam = await w.signsIn()
  await w.sync(newTeacher())
  const now = await S.classes.findOne({ _id: w.bio._id })
  assert.equal(now.teacherUserId, sam)
  assert.notEqual(now.orgId, w.bio.orgId)
  const kept = await S.slateTrash.findOne({ _id: 'class-trashed' })
  assert.deepEqual([kept.orgId, kept.slate.orgId], [now.orgId, now.orgId])
  await w.trash.restore(as(w.maya), 'class-trashed')
  await w.trash.restore(as(w.maya), 'own-trashed')
  assert.equal((await S.slates.findOne({ _id: 'class-trashed' })).orgId, now.orgId, 'class-trashed restored into the class\'s team')
  for (const _id of ['own-trashed', 'own']) assert.equal((await S.slates.findOne({ _id })).orgId, w.bio.orgId, `${_id} where it was`)
  for (const _id of ['class-trashed', 'own-trashed', 'own']) {
    assert.equal(await w.slateRole(w.maya, _id), 'EDIT', `${_id}: hers`)
    assert.equal(await w.slateRole(w.jordan, _id), null, `${_id}: not the teacher who left`)
    assert.equal(await w.slateRole(ADMIN.userId, _id), null, `${_id}: not whoever oversees the roster`)
  }
  assert.equal(await w.slateRole(sam, 'class-trashed'), 'EDIT', 'the class\'s present teacher')
  for (const _id of ['own-trashed', 'own']) assert.equal(await w.slateRole(sam, _id), null, `${_id}: not in his team`)
})

it('a past-term class leaves its teacher too, and stays gone after their roster row is deleted', async (t) => {
  const w = await world(t)
  await w.stores.connections.updateOne({ _id: w.connectionId }, { $set: { retentionDays: 365 } })
  await w.stores.classes.updateOne({ _id: w.bio._id }, { $set: { readOnly: true, readOnlyAt: new Date(w.at()), term: { externalId: 'spring', title: 'Spring', start: '2026-01-10', end: '2026-06-10' } } })
  await w.stores.projects.updateOne({ _id: w.bio.projectId }, { $set: { lastTerm: true } })
  const gone = () => {
    const r = newTeacher()
    r.classes = r.classes.map((c) => (c.externalId === 'k-bio-3' ? { ...c, termIds: ['spring'] } : c))
    r.terms = [...r.terms, { externalId: 'spring', title: 'Spring', start: '2026-01-10', end: '2026-06-10', type: 'term', status: 'active' }]
    return r
  }
  await w.leave(gone())
  const row = await w.stores.classes.findOne({ _id: w.bio._id })
  // it waits where it is, theirs no more
  assert.deepEqual([row.teacherUserId, row.teacherLeft, row.readOnly], [w.jordan, w.jordan, true])
  assert.deepEqual(await w.doors(w.jordan), NONE)
  for (let i = 0; i < 32; i += 1) { await w.sync(gone(), { after: DAY }); await w.service.sweep() }
  assert.equal(await w.stores.identities.findOne({ externalId: 't1' }), null, 'their roster row is deleted')
  assert.equal((await w.stores.classes.findOne({ _id: w.bio._id })).teacherLeft, w.jordan, 'still waiting')
  assert.deepEqual(await w.doors(w.jordan), NONE)
  // the teacher the roster names takes it at their first sign-in
  const sam = await w.signsIn()
  await w.sync(gone())
  assert.equal((await w.stores.classes.findOne({ _id: w.bio._id })).teacherUserId, sam)
  assert.deepEqual(await w.doors(w.jordan), NONE)
})

it('a class whose teacher\'s roster row is gone leaves them at the next sync', async (t) => {
  const w = await world(t)
  await w.stores.identities.deleteOne({ externalId: 't1' })
  assert.deepEqual(await w.doors(w.jordan), NONE, 'no current row on the roster: they left, even before the sync')
  await w.sync(newTeacher())
  const row = await w.stores.classes.findOne({ _id: w.bio._id })
  assert.deepEqual([row.teacherUserId, row.teacherLeft], [w.jordan, w.jordan], 'it waits where it is')
  assert.deepEqual(await w.doors(w.jordan), NONE)
  // the teacher the roster names takes it at their first sign-in
  const sam = await w.signsIn()
  await w.sync(newTeacher())
  assert.equal((await w.stores.classes.findOne({ _id: w.bio._id })).teacherUserId, sam)
})

it('a co-teacher who left keeps no place in the class, whatever its row still lists', async (t) => {
  const w = await world(t)
  const a1 = await w.id('a1')
  assert.equal(await w.access.roleFor({ _id: a1 }, w.bio.projectId), 'editor')
  // half way: archived, the class row not written yet
  await w.stores.identities.updateOne({ externalId: 'a1' }, { $set: { archivedAt: new Date(w.at()) } })
  assert.equal(await w.access.roleFor({ _id: a1 }, w.bio.projectId), null)
  await w.stores.identities.updateOne({ externalId: 'a1' }, { $unset: { archivedAt: '' } })
  // by a delta, confirmed
  await w.sync(deltaGone('a1'))
  const { stopped } = await w.connection()
  if (stopped) await w.service.confirmRemoval(ADMIN, w.connectionId, stopped.key)
  assert.ok((await w.stores.identities.findOne({ externalId: 'a1' })).archivedAt)
  assert.deepEqual(await w.doors(a1), NONE)
})

it('a roster owner who left oversees it no more, and cannot put themself back', async (t) => {
  const w = await world(t, { source: 'csv' })
  // (a sync writes the roster's admins from the file: here, nobody else oversees it)
  await w.stores.connections.updateOne({ _id: w.connectionId }, { $set: { ownerUserId: w.jordan } })
  await w.service.run(await w.connection(), { roster: newTeacher(), trigger: 'upload' })
  const c = await w.connection()
  if (c.stopped) await w.service.confirmRemoval(ADMIN, w.connectionId, c.stopped.key)
  assert.ok((await w.stores.identities.findOne({ externalId: 't1' })).archivedAt)
  const row = await w.stores.classes.findOne({ _id: w.bio._id })
  assert.deepEqual([row.teacherUserId, row.teacherLeft], [w.jordan, w.jordan], 'it waits where it is, not the owner\'s who left')
  // nobody oversees it now: this server's administrator answers what waits, and sees the class waiting
  assert.equal((await w.service.unattendedRosters(ADMIN)).length, 1)
  assert.deepEqual((await w.service.status(as(w.jordan))).connections, [])
  assert.equal(await w.answer(w.service.studentsOf(as(w.jordan), w.connectionId)), 'no')
  assert.equal(await w.answer(w.service.exportAll(as(w.jordan), w.connectionId)), 'no')
  assert.equal(await w.answer(w.service.putBack(as(w.jordan), w.connectionId, 'any')), 'no')
  assert.equal(await w.answer(w.service.disconnect(as(w.jordan), w.connectionId)), 'no')
  assert.deepEqual(await w.doors(w.jordan), NONE)
})

it('a deleted staff row takes its oversight with it, so it never comes back', async (t) => {
  const w = await world(t)
  await w.stores.connections.updateOne({ _id: w.connectionId }, { $set: { adminUserIds: [w.jordan] } })
  await w.leave(newTeacher())
  for (let i = 0; i < 32; i += 1) { await w.sync(newTeacher(), { after: DAY }); await w.service.sweep() }
  assert.equal(await w.stores.identities.findOne({ externalId: 't1' }), null)
  assert.deepEqual((await w.connection()).adminUserIds, [])
  assert.deepEqual((await w.service.status(as(w.jordan))).connections, [])
})

it('sign-in cards from before keep working while the class waits; the teacher who takes it is offered, at the top, to replace them', async (t) => {
  const w = await world(t)
  const { cards } = await w.service.cards(as(w.jordan), w.bio._id)
  const secretOf = (one) => one.link.split('#s=')[1]
  const rows = await Promise.all(cards.map((one) => w.stores.identities.findOne({ externalId: one.studentId })))
  await w.leave(newTeacher())
  // while it waits nobody has it: whoever oversees the roster sees it waiting, and prints nothing for it
  assert.equal((await w.service.listClasses(ADMIN)).classes.some((c) => c.classId === w.bio._id), false)
  assert.equal(await w.answer(w.service.cards(ADMIN, w.bio._id, { before: true })), 'no')
  // not voided by themselves: a young student is never locked out
  const signIn = (i) => w.service.signInWithCard({ cardId: rows[i]._id, secret: secretOf(cards[i]) })
  assert.equal((await signIn(0)).userId, rows[0].userId)
  const sam = await w.signsIn()
  await w.sync(newTeacher())
  const theirs = () => w.service.listClasses(as(sam)).then((out) => out.classes.find((c) => c.classId === w.bio._id))
  assert.deepEqual([(await theirs()).role, (await theirs()).held, (await theirs()).cardsBefore], ['teacher', undefined, cards.length])
  assert.equal((await signIn(0)).userId, rows[0].userId, 'still working once it moved')
  const fresh = await w.service.cards(as(sam), w.bio._id, { before: true })
  assert.equal(fresh.cards.length, cards.length)
  // a print that never came back whole replaces nothing: the old cards still work, and the offer stays
  assert.equal((await signIn(0)).userId, rows[0].userId, 'the old card works until the print is back')
  assert.equal((await theirs()).cardsBefore, cards.length)
  const ended = []
  w.io.endSessions = async (userId) => { ended.push(userId) }
  const back = await w.service.cardsPrinted(as(sam), w.bio._id, { studentIds: fresh.cards.map((c) => c.studentId) })
  assert.equal(back.replaced, cards.length)
  await assert.rejects(signIn(0), { status: 404 }, 'replaced: the old card stops')
  assert.deepEqual(ended.sort(), rows.map((r) => r.userId).filter(Boolean).sort(), 'whoever signed in with an old card is signed out')
  assert.equal((await theirs()).cardsBefore, 0)
  assert.deepEqual((await w.service.listClasses(ADMIN)).moved, [], 'whoever oversees the roster is not told it moved')
})

it('closing the moved notice keeps the history: the cards from before are still offered to the new teacher', async (t) => {
  const w = await world(t)
  // an ordinary hand-over: Jordan stays on the roster (co-teaching Science 7)
  const roster = newTeacher()
  const jordan = rosterOf().users.find((u) => u.externalId === 't1')
  roster.users.push(jordan)
  roster.enrollments.push({ externalId: 'e-t1-sci', classId: 'k-sci7-1', userId: 't1', role: 'teacher', primary: false, status: 'active' })
  const { cards } = await w.service.cards(as(w.jordan), w.bio._id)
  await w.sync(roster)
  const sam = await w.signsIn()
  await w.sync(roster)
  assert.equal((await w.stores.classes.findOne({ _id: w.bio._id })).teacherUserId, sam)
  const count = async () => (await w.service.listClasses(as(sam))).classes.find((c) => c.classId === w.bio._id).cardsBefore
  assert.equal(await count(), cards.length)
  assert.equal((await w.service.listClasses(as(w.jordan))).moved.length, 1)
  await w.service.closeMoved(as(w.jordan), w.bio._id)
  assert.deepEqual((await w.service.listClasses(as(w.jordan))).moved, [], 'the notice is closed')
  assert.equal(await count(), cards.length, 'and the offer to replace the cards stays')
  // until the teacher prints, or says they are safe
  await w.service.cardsSafe(as(sam), w.bio._id)
  assert.equal(await count(), 0)
  assert.equal(await w.answer(w.service.cardsSafe(as(w.jordan), w.bio._id)), 'no', 'only its teacher says so')
})

it('cards a co-teacher printed are offered to replace once that co-teacher left the roster', async (t) => {
  const w = await world(t)
  const a1 = await w.id('a1')
  const { cards } = await w.service.cards(as(a1), w.bio._id)
  const count = async () => (await w.service.listClasses(as(w.jordan))).classes.find((c) => c.classId === w.bio._id).cardsBefore
  assert.equal(await count(), 0, 'printed by a co-teacher still here: nothing to replace')
  await w.sync(deltaGone('a1'))
  const { stopped } = await w.connection()
  if (stopped) await w.service.confirmRemoval(ADMIN, w.connectionId, stopped.key)
  assert.equal(await count(), cards.length)
})

it('a project shared by hand in the old teacher\'s team stays shared while the person is on the roster, and ends when they leave it', async (t) => {
  const w = await world(t)
  const S = w.stores
  // Lab club: Jordan's own project in Jordan's team, shared with Maya and with the co-teacher by hand
  const a1 = await w.id('a1')
  await S.projects.insertOne({ _id: 'lab-board', ownerId: w.jordan, orgId: w.bio.orgId, rootId: 'lab-board', parentId: null, depth: 0, name: 'Lab club', sharingRevision: 0 })
  for (const userId of [w.maya, a1]) await S.projectAccess.insertOne({ _id: `lab-${userId}`, projectId: 'lab-board', kind: 'user', userId, role: 'editor', orgId: null, accessKey: null })
  await S.slates.insertOne(slate(w, 'lab-notes', { userId: w.jordan, projectId: 'lab-board', options: { name: 'Lab notes', isPrivate: true } }))
  const revision = async () => (await S.slates.findOne({ _id: 'lab-notes' })).sharingRevision || 0
  // an ordinary hand-over: Jordan stays on the roster (co-teaching Science 7)
  const roster = newTeacher()
  roster.users.push(rosterOf().users.find((u) => u.externalId === 't1'))
  roster.enrollments.push({ externalId: 'e-t1-sci', classId: 'k-sci7-1', userId: 't1', role: 'teacher', primary: false, status: 'active' })
  await w.sync(roster)
  const sam = await w.signsIn()
  // the class goes to Sam's team: whoever has a slate open of a project shared with Jordan's whole team is asked again, once for
  // everyone who left it, when they are out
  const orgId = w.bio.orgId
  const asked = [], ask = w.io.askedAgain
  w.io.askedAgain = async (team) => { if (team === orgId) asked.push(await Promise.all([w.maya, a1].map(async (userId) => isMemberOf(await S.users.findOne({ _id: userId }), orgId)))); await ask(team) }
  await w.sync(roster)
  assert.deepEqual(asked, [[false, false]])
  assert.equal((await S.classes.findOne({ _id: w.bio._id })).teacherUserId, sam)
  for (const userId of [w.maya, a1]) assert.equal(isMemberOf(await S.users.findOne({ _id: userId }), w.bio.orgId), false, 'out of Jordan\'s team')
  assert.deepEqual([await w.access.roleFor({ _id: w.maya }, 'lab-board'), await w.access.roleFor({ _id: a1 }, 'lab-board')], ['editor', 'editor'], 'still on the roster: the shares stay')
  // the project's slates open the same way (every door of a slate reads this role: page, live seat, comments, download)
  assert.deepEqual([await w.slateRole(w.maya, 'lab-notes'), await w.slateRole(a1, 'lab-notes')], ['EDIT', 'EDIT'])
  const before = await revision()
  // Maya leaves the roster: her share ends with it, and the co-teacher's stays
  const without = () => { const r = newTeacher({ }); r.users = r.users.filter((u) => u.externalId !== 'u1'); r.enrollments = r.enrollments.filter((e) => e.userId !== 'u1'); r.users.push(rosterOf().users.find((u) => u.externalId === 't1')); r.enrollments.push({ externalId: 'e-t1-sci', classId: 'k-sci7-1', userId: 't1', role: 'teacher', primary: false, status: 'active' }); return r }
  await w.sync(without())
  const c = await w.connection()
  if (c.stopped) await w.service.confirmRemoval(ADMIN, w.connectionId, c.stopped.key)
  assert.ok((await S.identities.findOne({ externalId: 'u1' })).archivedAt)
  assert.deepEqual([await w.access.roleFor({ _id: w.maya }, 'lab-board'), await w.access.roleFor({ _id: a1 }, 'lab-board')], [null, 'editor'])
  assert.deepEqual([await w.slateRole(w.maya, 'lab-notes'), await w.slateRole(a1, 'lab-notes')], [null, 'EDIT'])
  assert.ok(await revision() > before, 'what is open of it (a live seat, comments, chat) is asked again')
  assert.equal((await S.identities.findOne({ externalId: 'u1' })).sharesIn, undefined, 'nothing left to end')
})

it('the links and invitations of someone who left stop with the move; an ordinary hand-over keeps them', async (t) => {
  const w = await world(t)
  const S = w.stores
  await w.core.share(as(w.jordan), w.bio.projectId, { link: 'editor' })
  const key = (await S.projectAccess.findOne({ projectId: w.bio.projectId, kind: 'link' })).accessKey
  await S.projectAccess.insertOne({ _id: 'invite', projectId: w.bio.projectId, kind: 'user', userId: null, email: 'someone@x.test', role: 'editor' })
  await S.slates.insertOne(slate(w, 's8', { projectId: w.bio.projectId }))
  assert.equal(await w.slateRole(w.jordan, 's8', { linkKey: key }), 'EDIT')
  await w.leave(newTeacher())
  assert.equal(await S.projectAccess.findOne({ projectId: w.bio.projectId, kind: 'link' }), null)
  assert.equal(await S.projectAccess.findOne({ _id: 'invite' }), null)
  assert.equal(await w.access.roleFor({ _id: w.jordan }, w.bio.projectId, { linkKey: key }), null)
  assert.equal(await w.access.slateProjectRole(await S.slates.findOne({ _id: 's8' }), null, { linkKey: key }), null)

  // an ordinary hand-over: Jordan stays on the roster (co-teaching Science 7), Biology goes to Sam, who has signed in
  const v = await world(t)
  await v.core.share(as(v.jordan), v.bio.projectId, { link: 'viewer' })
  await v.stores.projectAccess.insertOne({ _id: 'invite', projectId: v.bio.projectId, kind: 'user', userId: null, email: 'someone@x.test', role: 'editor' })
  const kept = newTeacher()
  kept.users.push(rosterOf().users.find((u) => u.externalId === 't1'))
  kept.enrollments.push({ externalId: 'e-t1-sci', classId: 'k-sci7-1', userId: 't1', role: 'teacher', primary: false, status: 'active' })
  await v.sync(kept)
  await v.signsIn()
  await v.sync(kept)
  assert.equal((await v.stores.classes.findOne({ _id: v.bio._id })).teacherUserId, 'sam')
  assert.ok(await v.stores.projectAccess.findOne({ projectId: v.bio.projectId, kind: 'link' }))
  assert.ok(await v.stores.projectAccess.findOne({ _id: 'invite' }))
})

it('a class changes teacher: students named on the old teacher\'s group slate in it keep their role while in the class', async (t) => {
  const w = await world(t)
  const S = w.stores
  const n = createNamedAccess({ slateAccess: w.slateAccess, slates: S.slates, slateTrash: S.slateTrash, users: S.users })
  w.io.endNamedAccess = (u, o, { until = null, studentsKeep = false } = {}) => n.membershipEnded(u, o, 'removed by the school roster', { until, studentsKeep })
  w.io.membershipStarting = (u, o, { byRoster = false } = {}) => n.membershipStarting(u, o, { byRoster })
  w.io.returned = (u, o) => n.returned(u, o)
  const noah = await w.id('u2')
  // jordan-group: Jordan's slate in the class, Maya and Noah named EDIT; jordan-plan: Jordan's, outside the class, Maya named
  await S.slates.insertOne(slate(w, 'jordan-group', { userId: w.jordan, projectId: w.bio.projectId, options: { name: 'Group work', isPrivate: true } }))
  await S.slates.insertOne(slate(w, 'jordan-plan', { userId: w.jordan, options: { name: 'Plan', isPrivate: true } }))
  for (const [slateId, userId] of [['jordan-group', w.maya], ['jordan-group', noah], ['jordan-plan', w.maya]]) await w.slateAccess.insertOne({ _id: `${slateId}-${userId}`, slateId, userId, type: 'private', orgId: w.bio.orgId, slateAccessPermissionId: 'EDIT' })
  const roster = newTeacher()
  roster.users.push(rosterOf().users.find((u) => u.externalId === 't1'))
  roster.enrollments.push({ externalId: 'e-t1-sci', classId: 'k-sci7-1', userId: 't1', role: 'teacher', primary: false, status: 'active' })
  await w.sync(roster)
  const sam = await w.signsIn()
  await w.sync(roster)
  assert.equal((await S.classes.findOne({ _id: w.bio._id })).teacherUserId, sam)
  assert.deepEqual([await w.slateRole(w.maya, 'jordan-group'), await w.slateRole(noah, 'jordan-group')], ['EDIT', 'EDIT'], 'still in the class: named roles hold')
  assert.equal(await w.slateRole(w.jordan, 'jordan-group'), 'EDIT', 'still theirs')
  assert.equal((await S.slates.findOne({ _id: 'jordan-group' })).userId, w.jordan)
  // outside the class: the name ends with the move, kept to come back within 30 days
  assert.equal(await w.slateRole(w.maya, 'jordan-plan'), null)
  const ended = await w.slateAccess.findOne({ _id: `jordan-plan-${w.maya}` })
  assert.deepEqual([ended.slateAccessPermissionId, ended.endedRole, Boolean(ended.endedUntil)], ['NONE', 'EDIT', true])
})

/** Jordan's things: a public slate in the class with its link, Maya named on it, and a published deck of it; one in
 * the class in the trash; one outside every class. */
async function jordansThings(w) {
  const S = w.stores
  await S.slates.insertOne(slate(w, 'j-group', { userId: w.jordan, projectId: w.bio.projectId, options: { name: 'Group work', isPublic: true, isPrivate: false } }))
  await S.slates.insertOne(slate(w, 'j-moved', { userId: w.jordan, projectId: w.bio.projectId, options: { name: 'Moved out later', isPrivate: true } }))
  await S.slates.insertOne(slate(w, 'j-out', { userId: w.jordan, projectId: null, options: { name: 'Mine, no class', isPrivate: true } }))
  const kept = { _id: 'j-trash', shareId: 'j-trash', userId: w.jordan, projectId: w.bio.projectId, orgId: w.bio.orgId, options: { isPublic: true } }
  await S.slateTrash.insertOne({ _id: 'j-trash', shareId: 'j-trash', userId: w.jordan, projectId: w.bio.projectId, orgId: w.bio.orgId, deletedAt: new Date(w.at()), slate: kept })
  await w.slateAccess.insertOne({ _id: 'j-group', slateId: 'j-group', owningUserId: w.jordan, type: 'public', accessKey: 'jkey', slateAccessPermissionId: 'READ' })
  // named while the slate was public: a name of that visibility
  await w.slateAccess.insertOne({ _id: 'j-maya', slateId: 'j-group', owningUserId: w.jordan, userId: w.maya, type: 'public', orgId: w.bio.orgId, slateAccessPermissionId: 'EDIT' })
  await S.presentations.insertOne({ _id: 'deck', slateShareId: 'j-group', userId: w.jordan, isPublished: true })
}

it('a departed teacher\'s own slates in the class are held while it waits, then go with it: no door opens for them, and they come back exactly', async (t) => {
  const w = await world(t)
  const S = w.stores
  await jordansThings(w)
  const owner = async (id) => (await S.slates.findOne({ _id: id }))?.userId
  await w.leave(newTeacher())
  // waiting for Sam, the class stays where it is; Jordan's slates in it are held by the roster's holder, an account
  // nobody can sign in to
  const holder = holderIdOf(w.connectionId)
  const held = await S.slates.findOne({ _id: 'j-group' })
  assert.deepEqual([held.userId, held.heldOwnerId, held.held.classId, held.held.options.isPublic], [holder, w.jordan, w.bio._id, true])
  assert.deepEqual([held.options.isPublic, held.options.isUnlisted, held.options.isPrivate], [false, false, true], 'it could show the students: private now')
  assert.equal(await owner('j-out'), w.jordan, 'a slate outside every class stays theirs')
  const trashed = await S.slateTrash.findOne({ _id: 'j-trash' })
  assert.deepEqual([trashed.userId, trashed.slate.userId, trashed.heldOwnerId, trashed.slate.options.isPublic], [holder, holder, w.jordan, false])
  assert.equal(await w.slateAccess.findOne({ _id: 'j-group' }), null, 'the link they made stops')
  assert.ok(await w.slateAccess.findOne({ _id: 'j-maya' }), 'a name on it stays')
  assert.equal((await S.presentations.findOne({ _id: 'deck' })).isPublished, false, 'a published deck of it stops')
  assert.equal((await w.slateAccess.findOne({ _id: 'j-maya' })).type, 'private')
  // every door, for the person who left: nothing in the class; their own slate outside it as before
  const refused = (promise) => promise.then(() => 'opened', (error) => (error?.status === 404 || error?.status === 403 ? 'refused' : `error ${error?.message}`))
  assert.deepEqual(await w.doors(w.jordan), NONE)
  for (const id of ['j-group', 'j-moved']) assert.equal(await w.slateRole(w.jordan, id), null, `${id}: page, live seat, comments, download, export, API and presentations all read this role`)
  assert.equal(await w.slateRole(w.jordan, 'j-out'), 'EDIT')
  assert.equal(await refused(w.core.moveSlate(as(w.jordan), 'j-group', null)), 'refused', 'moving it out of the class')
  assert.equal(await refused(w.core.deleteOwnSlate(as(w.jordan), 'j-group')), 'refused', 'deleting it')
  assert.deepEqual((await w.trash.list(as(w.jordan))).slates.map((one) => one.shareId), [], 'their trash shows none of it')
  assert.equal(await refused(w.trash.restore(as(w.jordan), 'j-trash')), 'refused', 'restoring it')
  // nor whoever oversees the roster while it waits; Maya keeps hers
  assert.equal(await w.slateRole(ADMIN.userId, 'j-group'), null)
  assert.equal(await w.slateRole(w.maya, 'j-group'), 'EDIT', 'Maya keeps her place on it')
  // Sam takes the class: the held slates go on with it
  const sam = await w.signsIn()
  await w.sync(newTeacher())
  assert.equal((await S.classes.findOne({ _id: w.bio._id })).teacherUserId, sam, w.logged.join('\n'))
  assert.deepEqual([await owner('j-group'), await owner('j-moved'), (await S.slateTrash.findOne({ _id: 'j-trash' })).userId], [sam, sam, sam])
  const seen = (await w.service.listClasses(as(sam))).classes.find((c) => c.classId === w.bio._id)
  assert.equal(seen.madePrivate, 1, 'the teacher who has the class is told it is private now')
  assert.equal(seen.heldSlates, 2, 'and how many slates came from the teacher before (a count, no name)')
  assert.equal(heldSlatesNote(seen.heldSlates), '2 slates here came from a teacher who left your school\'s roster. If the roster puts them back in this class, the slates return to them, with your changes.')
  assert.equal(heldSlatesNote(1), '1 slate here came from a teacher who left your school\'s roster. If the roster puts them back in this class, the slate returns to them, with your changes.')
  assert.ok(!JSON.stringify(seen).includes('Jordan'), 'no name')
  assert.equal((await w.service.listClasses(as(w.jordan))).classes.find((c) => c.classId === w.bio._id), undefined)
  assert.equal(await w.slateRole(sam, 'j-group'), 'EDIT')
  assert.equal(await w.slateRole(w.jordan, 'j-group'), null)
  // Sam moves one out of the class and adds a name: that one stays as Sam left it; the name stays
  await S.slates.updateOne({ _id: 'j-moved' }, { $set: { projectId: null } })
  await w.slateAccess.insertOne({ _id: 'sam-noah', slateId: 'j-group', userId: await w.id('u2'), type: 'private', orgId: (await S.classes.findOne({ _id: w.bio._id })).orgId, slateAccessPermissionId: 'COMMENT' })
  // the roster lists Jordan with the class again, and Jordan signs in from the school portal
  await S.identities.updateOne({ externalId: 't1' }, { $set: { linkedAt: new Date(w.at()) } })
  await w.sync(rosterOf())
  const back = await S.classes.findOne({ _id: w.bio._id })
  assert.equal(back.teacherUserId, w.jordan)
  const mine = await S.slates.findOne({ _id: 'j-group' })
  assert.deepEqual([mine.userId, mine.heldOwnerId, mine.held], [w.jordan, undefined, undefined])
  assert.equal(mine.options.isPrivate, true, 'not public again: whoever had the class decided about sharing')
  assert.equal(await w.slateAccess.findOne({ _id: 'j-group' }), null, 'and its link stays off')
  assert.ok(await w.slateAccess.findOne({ _id: 'sam-noah' }), 'a name added meanwhile stays')
  assert.equal(await owner('j-moved'), sam, 'moved out of the class: as it was left')
  assert.equal((await S.slateTrash.findOne({ _id: 'j-trash' })).userId, w.jordan)
  assert.equal(await w.slateRole(w.jordan, 'j-group'), 'EDIT')
})

it('the teacher who left deletes their account: what is held stays held for the class with nobody named, goes on to each next teacher, and is never given back', async (t) => {
  for (const when of ['while the class waits', 'after the next teacher has it']) {
    const w = await world(t)
    const S = w.stores
    await jordansThings(w)
    const held = createHeldSlates({ slates: S.slates, slateTrash: S.slateTrash, slateAccess: w.slateAccess, presentations: S.presentations, projects: S.projects })
    const rowOf = async (rows, id) => rows.findOne({ _id: id })
    // what runs when any account ends (account-data/private-rows.mjs)
    const warned = []
    const removeRows = createPrivateRemoval({ collection: (name) => w.db.collection(name), releaseUploadsOfDocs: async () => {}, log: { warn: (...said) => warned.push(said) } })
    const ends = async () => { assert.ok((await removeRows(w.jordan)).formerOwner >= 3); assert.deepEqual(warned, []); await S.users.deleteOne({ _id: w.jordan }) }
    await w.leave(newTeacher())
    if (when === 'while the class waits') await ends()
    const sam = await w.signsIn()
    await w.sync(newTeacher())
    if (when !== 'while the class waits') await ends()
    for (const again of [1, 2]) {
      const [group, trashed] = [await rowOf(S.slates, 'j-group'), await rowOf(S.slateTrash, 'j-trash')]
      assert.deepEqual([group.userId, group.heldOwnerId, group.held.classId], [sam, null, w.bio._id], `${when}, sync ${again}`)
      assert.deepEqual([trashed.userId, trashed.slate.userId, trashed.heldOwnerId], [sam, sam, null], `${when}, sync ${again}`)
      assert.equal(await w.slateRole(sam, 'j-group'), 'EDIT')
      assert.equal(await w.slateRole(w.maya, 'j-group'), 'EDIT')
      await w.sync(newTeacher())
    }
    for (const rows of [S.slates, S.slateTrash, S.presentations, w.slateAccess]) assert.equal(JSON.stringify((await rows.find({ $or: [{ held: { $exists: true } }, { slateId: 'j-group' }] }).toArray()).map(({ heldOwnerId, slate: kept, owningUserId, userId }) => [heldOwnerId, kept?.heldOwnerId, kept?.userId, userId === w.jordan, owningUserId === w.jordan])).includes(w.jordan), false)
    const seen = (await w.service.listClasses(as(sam))).classes.find((c) => c.classId === w.bio._id)
    assert.equal(seen.heldSlates, undefined, 'nobody it could go back to: the note about that is not shown')
    // the class goes on to whoever has it next: so do they
    await held.settle(await S.classes.findOne({ _id: w.bio._id }), { to: 'kim', left: async () => false, hasClass: async () => true, seen: await held.survey([await S.classes.findOne({ _id: w.bio._id })], new Set()) })
    assert.deepEqual([(await rowOf(S.slates, 'j-group')).userId, (await rowOf(S.slateTrash, 'j-trash')).userId], ['kim', 'kim'])
    // the class is deleted at last: not anybody's again, so they go with it
    const last = createHeldSlates({ slates: S.slates, slateTrash: S.slateTrash, projects: S.projects, events: S.slateEvents || w.db?.slateEvents || { find: () => ({ toArray: async () => [] }) }, users: S.users, comments: { find: () => ({ toArray: async () => [] }) } })
    assert.equal(await last.beforeClassDeleted((await S.classes.findOne({ _id: w.bio._id })).projectId), 0)
    assert.equal((await rowOf(S.slates, 'j-group')).userId, 'kim')
  }
})

it('held slates: a stop at any write leaves each one as it was or held whole, and the next run finishes', async (t) => {
  const NAMES = ['slates', 'slateTrash', 'slateAccess', 'presentations']
  const WRITES = ['insertOne', 'updateOne', 'updateMany', 'deleteOne', 'deleteMany', 'bulkWrite']
  const stopAt = (w, nth) => {
    let seen = 0
    for (const name of NAMES) for (const write of WRITES) {
      const store = w.stores[name]
      const real = store[write]
      store[write] = async (...args) => { seen += 1; if (seen === nth) throw new Error('stopped'); return real.apply(store, args) }
    }
    return () => { for (const name of NAMES) for (const write of WRITES) delete w.stores[name][write]; return seen }
  }
  const shape = async (w) => {
    const S = w.stores
    const slates = await S.slates.find({ _id: { $in: ['j-group', 'j-moved', 'j-out'] } }).sort({ _id: 1 }).toArray()
    return JSON.stringify({
      slates: slates.map((one) => [one._id, one.userId, one.heldOwnerId ?? null, one.options?.isPublic ?? null]),
      trash: (await S.slateTrash.find({}).toArray()).map((one) => [one._id, one.userId, one.slate?.userId, one.heldOwnerId ?? null]),
      links: (await w.slateAccess.find({}).sort({ _id: 1 }).toArray()).map((one) => one._id),
      deck: (await S.presentations.findOne({ _id: 'deck' })).isPublished,
    })
  }
  const whole = await world(t)
  await jordansThings(whole)
  const count = stopAt(whole, 0)
  await whole.leave(newTeacher())
  const writes = count()
  const end = await shape(whole)
  assert.ok(writes >= 5, `writes: ${writes}`)
  for (let n = 1; n <= writes; n += 1) {
    const w = await world(t)
    await jordansThings(w)
    const undo = stopAt(w, n)
    await w.leave(newTeacher()).catch(() => {})
    undo()
    // each slate as it was or held whole: never owned by someone else without the record, or the record without the owner
    for (const one of await w.stores.slates.find({ _id: { $in: ['j-group', 'j-moved'] } }).toArray()) {
      assert.ok((one.userId === w.jordan && !one.heldOwnerId && !one.held) || (one.userId !== w.jordan && one.heldOwnerId === w.jordan && one.held && one.options.isPrivate === true), `stop at ${n}: ${one._id}`)
    }
    await w.sync(newTeacher())
    assert.equal(await shape(w), end, `stop at ${n}, then a sync`)
  }
})

it('a name with no end date counts again when the roster lists the person again', async (t) => {
  const w = await world(t)
  const noah = await w.id('u2')
  await w.stores.slates.insertOne(slate(w, 'mayas', { projectId: w.bio.projectId }))
  await w.slateAccess.insertOne({ _id: 'n1', slateId: 'mayas', userId: noah, type: 'private', orgId: w.bio.orgId, slateAccessPermissionId: 'EDIT' })
  // a name with no end date on it
  const without = () => rosterOf({ users: (u) => u.externalId !== 'u2', enrollments: (e) => e.userId !== 'u2' })
  await w.sync(without())
  const c = await w.connection()
  if (c.stopped) await w.service.confirmRemoval(ADMIN, w.connectionId, c.stopped.key)
  assert.equal(isMemberOf(await w.stores.users.findOne({ _id: noah }), w.bio.orgId), false)
  assert.equal((await w.slateAccess.findOne({ _id: 'n1' })).endedAt, undefined)
  // this version: listed again
  const n = createNamedAccess({ slateAccess: w.slateAccess, slates: w.stores.slates, slateTrash: w.stores.slateTrash, users: w.stores.users })
  w.io.endNamedAccess = (u, o, { until = null, studentsKeep = false } = {}) => n.membershipEnded(u, o, 'removed by the school roster', { until, studentsKeep })
  w.io.membershipStarting = (u, o, { byRoster = false } = {}) => n.membershipStarting(u, o, { byRoster })
  w.io.returned = (u, o) => n.returned(u, o)
  await w.sync(rosterOf())
  assert.equal(isMemberOf(await w.stores.users.findOne({ _id: noah }), w.bio.orgId), true)
  assert.equal(await w.slateRole(noah, 'mayas'), 'EDIT', 'the name they had counts again')
  // and one who joins some other way does not get an old name back
  assert.equal(await n.membershipStarting('someone', w.bio.orgId), 0)
})

// every write is stopped, one after another, each in a world of its own: in four parts, so that none comes near the time limit on a busy machine
const PARTS = 4
for (let part = 1; part <= PARTS; part += 1) it(`into the new team first: a stop at any write leaves no student in neither team, and a name on a classmate's slate holds (${part} of ${PARTS})`, async (t) => {
  const NAMES = ['users', 'organizations', 'permissions', 'projects', 'projectAccess', 'classes', 'identities', 'slates', 'slateTrash']
  const stopAt = (w, nth) => {
    let seen = 0
    for (const name of NAMES) for (const write of ['insertOne', 'updateOne', 'updateMany', 'deleteOne', 'deleteMany', 'bulkWrite', 'findOneAndUpdate']) {
      const store = w.stores[name]
      const real = store[write]
      store[write] = async (...args) => { seen += 1; if (seen === nth) throw new Error('stopped'); return real.apply(store, args) }
    }
    return () => { for (const name of NAMES) for (const write of ['insertOne', 'updateOne', 'updateMany', 'deleteOne', 'deleteMany', 'bulkWrite', 'findOneAndUpdate']) delete w.stores[name][write]; return seen }
  }
  const named = async (w) => {
    const n = createNamedAccess({ slateAccess: w.slateAccess, slates: w.stores.slates, slateTrash: w.stores.slateTrash, users: w.stores.users })
    w.io.endNamedAccess = (u, o, { until = null, studentsKeep = false } = {}) => n.membershipEnded(u, o, 'removed by the school roster', { until, studentsKeep })
    w.io.membershipStarting = (u, o, { byRoster = false } = {}) => n.membershipStarting(u, o, { byRoster })
    w.io.returned = (u, o) => n.returned(u, o)
    await w.stores.slates.insertOne(slate(w, 'mayas', { projectId: w.bio.projectId }))
    await w.slateAccess.insertOne({ _id: 'n1', slateId: 'mayas', userId: await w.id('u2'), type: 'private', orgId: w.bio.orgId, slateAccessPermissionId: 'EDIT' })
  }
  const first = await world(t)
  await named(first)
  await first.leave(newTeacher())
  assert.equal(await first.slateRole(await first.id('u2'), 'mayas'), 'EDIT', 'Noah, named on Maya\'s slate by hand, still edits it')
  const whole = await world(t)
  const count = stopAt(whole, 0)
  await whole.leave(newTeacher())
  const writes = count()
  assert.ok(writes >= PARTS, 'every part has a write to stop')
  const lost = []
  for (let nth = part; nth <= writes; nth += PARTS) {
    const w = await world(t)
    const go = stopAt(w, nth)
    await w.leave(newTeacher()).catch(() => {})
    go()
    const project = await w.stores.projects.findOne({ _id: w.bio.projectId })
    for (const x of ['u1', 'u2']) {
      const active = activeMemberships(await w.stores.users.findOne({ _id: await w.id(x) })).map((m) => m.orgId)
      if (!active.includes(project.orgId) && !active.includes(w.bio.orgId)) lost.push(`${nth}:${x}`)
    }
    if ((await w.stores.identities.findOne({ externalId: 't1' })).archivedAt) assert.equal(await w.access.roleFor({ _id: w.jordan }, w.bio.projectId), null, `stop ${nth}: no role once they left`)
  }
  assert.deepEqual(lost, [])
})

// A classmate's name a student put on their own slate stays when the class moves the two of
// them out of the old team. The same role, on that slate only; the student sees it and removes it; it ends at once when
// either of them leaves the roster (or the slate goes); it never lets them into the old team, its projects or its lists.
async function classmateNamed(t) {
  const w = await world(t)
  const oldOrg = w.bio.orgId
  const noah = await w.id('u2')
  const n = createNamedAccess({ slateAccess: w.slateAccess, slates: w.stores.slates, slateTrash: w.stores.slateTrash, users: w.stores.users })
  w.io.endNamedAccess = (u, o, { until = null, studentsKeep = false } = {}) => n.membershipEnded(u, o, 'removed by the school roster', { until, studentsKeep })
  w.io.ownerLeft = (u, o, { until = null } = {}) => n.ownerLeft(u, o, 'removed by the school roster', { until })
  w.io.membershipStarting = (u, o, { byRoster = false } = {}) => n.membershipStarting(u, o, { byRoster })
  w.io.returned = (u, o) => n.returned(u, o)
  // Maya's own slates in the old team, in no project: one she named Noah on, one she did not
  await w.stores.slates.insertOne(slate(w, 'maya-note', {}))
  await w.stores.slates.insertOne(slate(w, 'maya-other', {}))
  await w.slateAccess.insertOne({ _id: 'n1', slateId: 'maya-note', userId: noah, type: 'private', orgId: oldOrg, slateAccessPermissionId: 'COMMENT' })
  await w.stores.projects.insertOne({ _id: 'club', name: 'Lab club', orgId: oldOrg, ownerId: w.jordan, parentId: null, rootId: 'club', sharingRevision: 0 })
  await w.leave(newTeacher())
  await w.signsIn()
  await w.sync(newTeacher())
  return { w, n, noah, oldOrg }
}
const withoutStudent = (externalId) => {
  const roster = newTeacher()
  roster.users = roster.users.filter((u) => u.externalId !== externalId)
  roster.enrollments = roster.enrollments.filter((e) => e.userId !== externalId)
  return roster
}

it('a classmate\'s kept name: the same role on that slate only, never the old team, its projects or its lists', async (t) => {
  const { w, noah, oldOrg } = await classmateNamed(t)
  const person = await w.stores.users.findOne({ _id: noah })
  assert.equal(isMemberOf(person, oldOrg), false, 'the class move took Noah out of the old team (else this tests nothing)')
  assert.equal(await w.slateRole(noah, 'maya-note'), 'COMMENT', 'the role Maya gave Noah, as before')
  assert.equal(await w.slateRole(noah, 'maya-other'), null, 'nothing on Maya\'s other slate')
  assert.equal(await w.access.roleFor({ _id: noah }, 'club'), null, 'nothing in the old team\'s projects')
  assert.equal(activeMemberships(person).some((m) => m.orgId === oldOrg), false, 'not in the old team\'s lists (its members)')
  assert.equal(await w.isTeamAdmin(noah), false)
})

it('a classmate\'s kept name shows in the student\'s share panel, and removing it there ends it at once', async (t) => {
  const { w, noah } = await classmateNamed(t)
  // the share panel lists the slate's rows by name that have not ended (sharing/named-access.mjs standingGrants)
  const shown = await w.slateAccess.find({ slateId: 'maya-note', type: 'private', endedAt: null }).toArray()
  assert.deepEqual(shown.map((row) => [row.userId, row.slateAccessPermissionId]), [[noah, 'COMMENT']])
  const before = (await w.stores.slates.findOne({ _id: 'maya-note' })).sharingRevision
  // what the panel's remove does (methods/slateAccess.js): the row goes, and the slate's open pages ask again
  await w.slateAccess.deleteOne({ _id: 'n1' })
  await w.stores.slates.updateOne({ _id: 'maya-note' }, { $inc: { sharingRevision: 1 } })
  assert.equal(await w.slateRole(noah, 'maya-note'), null)
  assert.ok((await w.stores.slates.findOne({ _id: 'maya-note' })).sharingRevision > before, 'open canvases are told')
})

for (const [who, externalId] of [['the classmate', 'u2'], ['the student who named them', 'u1']]) {
  it(`a classmate's kept name ends at once when ${who} leaves the roster, open canvases told`, async (t) => {
    const { w, noah } = await classmateNamed(t)
    const before = (await w.stores.slates.findOne({ _id: 'maya-note' })).sharingRevision
    await w.leave(withoutStudent(externalId))
    assert.equal(await w.slateRole(noah, 'maya-note'), null, `Noah still opens maya-note after ${who} left the roster`)
    const row = await w.slateAccess.findOne({ _id: 'n1' })
    assert.ok(!row || row.endedAt, 'the name is ended')
    assert.ok((await w.stores.slates.findOne({ _id: 'maya-note' }))?.sharingRevision > before, 'open canvases are told (sharingRevision)')
  })
}

it('a classmate\'s kept name ends with the slate', async (t) => {
  const { w, noah } = await classmateNamed(t)
  const deleted = createDeletedSlates({ deleted: w.db.collection('deletedSlates'), parts: (name) => w.db.collection(name) })
  await deleted.removeForGood(w.stores.slates, { _id: 'maya-note' })
  assert.equal(await w.slateAccess.findOne({ slateId: 'maya-note' }), null, 'the name went with the slate')
  assert.equal(await w.slateRole(noah, 'maya-other'), null)
})

it('an overseer in too many teams changes nothing: the class waits where it is, and the notice never names the teacher who left', async (t) => {
  const w = await world(t)
  const S = w.stores
  const full = Array.from({ length: MAX_TEAMS }, (_, i) => ({ orgId: `o${i}`, via: 'invite' }))
  await S.users.updateOne({ _id: ADMIN.userId }, { $set: { teams: full, orgId: 'o0' } })
  await w.leave(newTeacher())
  const held = await S.classes.findOne({ _id: w.bio._id })
  assert.deepEqual([held.teacherUserId, held.teacherLeft, held.orgId], [w.jordan, w.jordan, w.bio.orgId])
  assert.equal((await S.identities.findOne({ externalId: 't9' })).teamsFull, undefined, 'the teacher it waits for is not marked')
  const view = (await w.service.status(ADMIN)).connections[0]
  assert.deepEqual(view.unattendedClasses, [{ name: held.name, waitsFor: 'Sam Ortiz' }])
  await S.users.updateOne({ _id: ADMIN.userId }, { $set: { teams: full.slice(0, 3) } })
  await w.sync(newTeacher())
  assert.equal((await S.classes.findOne({ _id: w.bio._id })).teacherUserId, w.jordan, 'room again: still nobody\'s but its teacher\'s to take')
  assert.equal((await w.service.listClasses(ADMIN)).classes.some((c) => c.classId === w.bio._id), false)
  assert.deepEqual(await w.doors(w.jordan), NONE)
  // with nobody overseeing: this server's administrator's notice never names the teacher who left
  await S.connections.updateOne({ _id: w.connectionId }, { $set: { ownerUserId: 'gone', adminUserIds: [] } })
  await w.sync(rosterOf({ users: (u) => u.externalId !== 't1', enrollments: (e) => e.userId !== 't1' }))
  const { profile } = await S.users.findOne({ _id: w.jordan })
  const waiting = (await w.service.unattendedRosters(ADMIN))[0]?.unattendedClasses || []
  assert.ok(waiting.length > 0, 'a class whose roster names no teacher waits, and is shown')
  for (const one of waiting) assert.notEqual(one.waitsFor, `${profile.firstName} ${profile.lastName}`)
  assert.equal((await S.classes.findOne({ _id: w.bio._id })).archivedAt ?? null, null, 'it waits: only the roster dropping the class closes it')
})

it('an overseer with a classes team of their own and a second admin in it: neither they nor that admin reach the waiting class', async (t) => {
  const w = await world(t)
  const S = w.stores
  await S.organizations.insertOne({ _id: 'pats', name: 'Pat', classroom: { teacherId: ADMIN.userId, districtConnectionId: w.connectionId } })
  await S.users.updateOne({ _id: ADMIN.userId }, { $set: { teams: [{ orgId: 'pats', owner: true, via: 'roster' }, ...Array.from({ length: MAX_TEAMS - 1 }, (_, i) => ({ orgId: `o${i}`, via: 'invite' }))], orgId: 'pats', isOrgOwner: true } })
  await S.users.insertOne({ _id: 'aide', profile: {}, teams: [{ orgId: 'pats', via: 'invite' }], orgId: 'pats' })
  await S.permissions.insertOne({ _id: 'second', userId: 'aide', orgId: 'pats', claimId: 'admin-claim' })
  await w.leave(newTeacher())
  for (let i = 0; i < 2; i += 1) await w.sync(newTeacher())
  const row = await S.classes.findOne({ _id: w.bio._id })
  assert.deepEqual([row.teacherUserId, row.teacherLeft, row.orgId], [w.jordan, w.jordan, w.bio.orgId])
  for (const who of [w.jordan, ADMIN.userId, 'aide']) assert.deepEqual(await w.doors(who), NONE, who)
  assert.equal((await S.identities.findOne({ externalId: 't9' })).teamsFull, undefined)
})

it('the sync that takes a teacher off the roster asks whatever is open in their classes again', async (t) => {
  const w = await world(t)
  await w.stores.slates.insertOne(slate(w, 'open', { projectId: w.bio.projectId }))
  const revisions = async () => [(await w.stores.projects.findOne({ _id: w.bio.projectId })).sharingRevision || 0, (await w.stores.slates.findOne({ _id: 'open' })).sharingRevision || 0]
  const [project, board] = await revisions()
  // the class waits for Sam: nothing moves yet but the row
  await w.stores.connections.updateOne({ _id: w.connectionId }, { $set: { ownerUserId: 'gone' } })
  await w.leave(newTeacher())
  const after = await revisions()
  assert.ok(after[0] > project && after[1] > board, JSON.stringify({ before: [project, board], after }))
})

it('a teacher who leaves, comes back or is replaced: every slate the change touches is asked again, the class\'s and its students\' own in the team', async (t) => {
  const w = await world(t)
  const S = w.stores
  await S.slates.insertOne(slate(w, 'in-class', { projectId: w.bio.projectId }))
  await S.slates.insertOne(slate(w, 'her-own'))
  const rev = async () => Object.fromEntries(await Promise.all(['in-class', 'her-own'].map(async (_id) => [_id, (await S.slates.findOne({ _id })).sharingRevision || 0])))
  const asked = async (step, fn, ids = ['in-class', 'her-own']) => {
    const before = await rev()
    await fn()
    const after = await rev()
    for (const _id of ids) assert.ok(after[_id] > before[_id], `${step}: ${_id} asked again (${before[_id]} → ${after[_id]})`)
  }
  await asked('leaves', () => w.leave(newTeacher()))
  // nothing changed since: a sync asks nothing again
  const quiet = await rev()
  await w.sync(newTeacher())
  assert.deepEqual(await rev(), quiet, 'the same sync again asks nothing')
  await asked('comes back', async () => { await S.identities.updateOne({ externalId: 't1' }, { $set: { linkedAt: new Date(w.at()) } }); await w.sync(rosterOf()) })
  assert.equal(await w.slateRole(w.jordan, 'her-own'), 'EDIT', 'back: present staff on her roster')
  await w.leave(newTeacher())
  // replaced: the class's slates go to Sam's team and are asked again; her own outside it opens for the same people as
  // before (her, the people she named; not Jordan, who left), so nothing there to ask
  const roles = async () => Promise.all([w.maya, w.jordan, ADMIN.userId, 'sam'].map((who) => w.slateRole(who, 'her-own')))
  const ownBefore = await roles()
  await asked('replaced', async () => { await w.signsIn(); await w.sync(newTeacher()) }, ['in-class'])
  assert.equal((await S.classes.findOne({ _id: w.bio._id })).teacherUserId, 'sam')
  assert.deepEqual(await roles(), ownBefore)
  assert.deepEqual(ownBefore, ['EDIT', null, null, null])
})

// (server/roster/service.mjs seatPeople, finishTakeOver)
it('who is in a class changes, or its account does: every slate the change touches is asked again, once', async (t) => {
  // (the co-teacher's only class: they are off the roster too, which marks what they held first)
  for (const [externalId, was, marks] of [['u1', 'READ', 1], ['a1', 'EDIT', 2]]) {
    const w = await world(t)
    const S = w.stores
    const userId = await w.id(externalId)
    await S.slates.insertMany([slate(w, 'lesson', { userId: w.jordan, projectId: w.bio.projectId }), slate(w, 'her-own'), slate(w, 'elsewhere', { userId: w.jordan, orgId: 'another' })])
    const revs = async () => Promise.all(['lesson', 'her-own', 'elsewhere'].map(async (_id) => (await S.slates.findOne({ _id })).sharingRevision))
    assert.equal(await w.slateRole(userId, 'lesson'), was, externalId)
    const without = () => rosterOf({ enrollments: (e) => !(e.userId === externalId && e.classId === 'k-bio-3') })
    await w.sync(without())
    assert.equal(await w.slateRole(userId, 'lesson'), null, externalId)
    assert.deepEqual(await revs(), [marks, 1, 0], `${externalId}: the class's slates and its students' own, once, and no other`)
    await w.sync(without())
    assert.deepEqual(await revs(), [marks, 1, 0], `${externalId}: not at every sync`)
    await w.sync(rosterOf())
    assert.equal(await w.slateRole(userId, 'lesson'), was, `${externalId}: back`)
    // the same person with an account of their own takes the row over: the account before is asked again
    await S.users.insertOne({ _id: `own-${externalId}`, profile: {}, emails: [{ address: `${externalId}@own.example`, verified: true }] })
    const before = await revs()
    await S.identities.updateOne({ externalId }, { $set: { userId: `own-${externalId}`, takenFrom: userId, linkedAt: new Date(w.at()) } })
    await w.service.sweep()
    assert.equal((await S.identities.findOne({ externalId })).takenFrom, undefined, 'the take-over is finished')
    assert.equal(await w.slateRole(userId, 'lesson'), null, `${externalId}: the account before`)
    const after = await revs()
    assert.ok(after[0] > before[0], `${externalId}: asked again after the take-over (${before[0]} → ${after[0]})`)
    if (externalId === 'u1') assert.ok(after[1] > before[1], 'and what that account made in the team')
  }
})

it('a student deleted by the district: the class\'s slates are asked again', async (t) => {
  const w = await world(t)
  await w.stores.slates.insertOne(slate(w, 'lesson', { userId: w.jordan, projectId: w.bio.projectId }))
  await w.service.deleteStudent(ADMIN, w.connectionId, 'u1')
  assert.equal(await w.access.roleFor({ _id: w.maya }, w.bio.projectId), null)
  assert.ok((await w.stores.slates.findOne({ _id: 'lesson' })).sharingRevision > 0)
})

it('sharing that ends is written together with the mark that asks again: both, or neither', async (t) => {
  const w = await world(t)
  const S = w.stores
  await S.slates.insertOne(slate(w, 'lesson', { userId: w.jordan, projectId: w.bio.projectId }))
  const real = S.slates.updateMany.bind(S.slates)
  const inside = []
  S.slates.updateMany = (filter, update, options) => { if (update.$inc?.sharingRevision) inside.push(Boolean(options?.session?.inTransaction())); return real(filter, update, options) }
  const a1 = await w.id('a1')
  await w.core.share(as(w.jordan), w.bio.projectId, { userId: a1, role: 'none' })
  assert.deepEqual(inside, [true])
  assert.equal(await w.slateRole(a1, 'lesson'), null)
  assert.equal((await S.slates.findOne({ _id: 'lesson' })).sharingRevision, 1)
})

it('a role taken from someone: an admin\'s asks what is open again once it is gone, any other role asks nothing', async (t) => {
  const w = await world(t)
  const permissions = w.db.collection('permissions')
  await permissions.insertMany([
    { _id: 'a', userId: 'ann', orgId: 'one', claimId: ADMIN_CLAIM }, { _id: 'b', userId: 'ann', orgId: 'one', claimId: 'canAddSlates' },
    { _id: 'c', userId: 'ann', orgId: 'two', claimId: ADMIN_CLAIM }, { _id: 'd', userId: 'bo', orgId: 'one', claimId: 'canAddSlates' },
  ])
  const asked = []
  const askAgain = async (orgId) => { asked.push([orgId, await permissions.countDocuments({ userId: 'ann', orgId, claimId: ADMIN_CLAIM })]) }
  assert.equal(await endRoles({ permissions, askAgain }, { userId: 'bo', orgId: 'one' }), 1)
  assert.equal(await endRoles({ permissions, askAgain }, { userId: 'ann', orgId: 'one', claimId: { $in: ['canAddSlates'] } }), 1)
  assert.deepEqual(asked, [], 'the admin role stayed')
  assert.equal(await endRoles({ permissions, askAgain }, { userId: 'ann', orgId: 'one' }), 1)
  assert.equal(await endRoles({ permissions, askAgain }, { userId: 'ann', orgId: 'one' }), 0)
  assert.deepEqual(asked, [['one', 0]], 'once, when the role was gone')
  assert.deepEqual((await permissions.find({ userId: 'ann' }).toArray()).map((row) => row._id), ['c'], 'another team\'s role stays')
})

// (server/roster/service.mjs leaveTeam, waits: the role's row stays, and counts only with the membership)
it('a team admin the roster takes out, and a teacher who leaves it: the team\'s other slates are asked again too, once', async (t) => {
  const gone = (externalId) => () => rosterOf({ users: (u) => u.externalId !== externalId, enrollments: (e) => e.userId !== externalId })
  const cases = {
    'a co-teacher made an admin, in no class any more': ['a1', true, (w, roster) => w.sync(roster()), () => rosterOf({ enrollments: (e) => e.userId !== 'a1' })],
    'a co-teacher made an admin, off the roster': ['a1', true, (w, roster) => w.leave(roster()), gone('a1')],
    'the teacher, off the roster': ['t1', false, (w, roster) => w.leave(roster()), newTeacher],
    'a co-teacher who is no admin': ['a1', null, (w, roster) => w.sync(roster()), () => rosterOf({ enrollments: (e) => e.userId !== 'a1' })],
  }
  for (const [name, [externalId, made, run, roster]] of Object.entries(cases)) {
    const w = await world(t)
    const S = w.stores
    const userId = await w.id(externalId)
    if (made) await S.permissions.insertOne({ _id: 'made', userId, orgId: w.bio.orgId, claimId: 'admin-claim' })
    await S.users.insertOne({ _id: 'colleague', orgId: w.bio.orgId, profile: {}, teams: [{ orgId: w.bio.orgId, via: 'invite' }] })
    await S.slates.insertMany([slate(w, 'plain', { userId: 'colleague' }), slate(w, 'elsewhere', { userId: 'colleague', orgId: 'another' })])
    const marks = async () => Promise.all(['plain', 'elsewhere'].map(async (_id) => (await S.slates.findOne({ _id })).sharingRevision))
    assert.equal(await w.slateRole(userId, 'plain'), made === null ? null : 'EDIT', name)
    await run(w, roster)
    assert.equal(await w.slateRole(userId, 'plain'), null, name)
    assert.deepEqual(await marks(), [made === null ? 0 : 1, 0], name)
    await run(w, roster)
    assert.deepEqual(await marks(), [made === null ? 0 : 1, 0], `${name}: not at every sync`)
  }
})

// (server/roster/service.mjs askMarked: what is to be asked is written on the connection before a membership ends)
it('an asking the database lost is done by the next sync, once per team; two who leave together are one asking', async (t) => {
  const w = await world(t)
  const S = w.stores
  const { orgId } = w.bio
  // a colleague the roster added too, who is in no class either from the next read on
  await S.users.insertOne({ _id: 'second', orgId, profile: {}, teams: [{ orgId, via: 'roster', role: 'coteacher' }] })
  await S.identities.insertOne({ _id: 'second-row', connectionId: (await S.identities.findOne({ externalId: 'a1' })).connectionId, externalId: 'a9', userId: 'second', role: 'teacher' })
  const people = [await w.id('a1'), 'second']
  await S.permissions.insertOne({ _id: 'made', userId: people[0], orgId, claimId: 'admin-claim' })
  await S.users.insertOne({ _id: 'colleague', orgId, profile: {}, teams: [{ orgId, via: 'invite' }] })
  await S.slates.insertOne(slate(w, 'plain', { userId: 'colleague' }))
  const { adminAskedAgain, askedAgain } = w.io
  const asked = []
  w.io.askedAgain = async (id) => { asked.push(id); return askedAgain(id) }
  w.io.adminAskedAgain = async () => { throw new Error('not primary') }
  const roster = () => rosterOf({ enrollments: (e) => e.userId !== 'a1' })
  const marks = async () => (await S.connections.find({ toAsk: { $exists: true } }).toArray()).flatMap((one) => one.toAsk)
  const revision = async () => (await S.slates.findOne({ _id: 'plain' })).sharingRevision
  await w.sync(roster()).catch(() => {})
  for (const id of people) assert.equal((await S.users.findOne({ _id: id })).teams.find((m) => m.orgId === orgId)?.disabled, true, 'out of the team already')
  assert.deepEqual([...new Set((await marks()).map((one) => `${one.orgId} ${one.admin}`))].sort(), [`${orgId} false`, `${orgId} true`])
  assert.deepEqual([await revision(), asked], [0, []])
  w.io.adminAskedAgain = adminAskedAgain
  await w.sync(roster())
  assert.deepEqual([await revision(), asked, await marks()], [1, [orgId], []])
  await w.sync(roster())
  assert.deepEqual([await revision(), asked], [1, [orgId]], 'not at every sync')
})

it('an asking that failed once is done by the next sync, and then not again', async (t) => {
  const w = await world(t)
  const { orgId } = w.bio
  const { askedAgain } = w.io
  const asked = []
  w.io.askedAgain = async () => { throw new Error('not primary') }
  const roster = () => rosterOf({ enrollments: (e) => e.userId !== 'a1' })
  await w.sync(roster()).catch(() => {})
  assert.equal((await w.stores.users.findOne({ _id: await w.id('a1') })).teams.find((m) => m.orgId === orgId)?.disabled, true)
  w.io.askedAgain = async (id) => { asked.push(id); return askedAgain(id) }
  await w.sync(roster())
  assert.deepEqual(asked, [orgId])
  await w.sync(roster())
  assert.deepEqual(asked, [orgId], 'once')
})

it('someone who is no longer an admin of the team: its slates and its projects\' slates are asked again, no other team\'s', async (t) => {
  const w = await world(t)
  const S = w.stores
  const orgId = w.bio.orgId
  await S.projects.insertOne({ _id: 'club', ownerId: w.jordan, orgId, rootId: 'club', parentId: null, depth: 0, name: 'Club', sharingRevision: 0 })
  await S.slates.insertMany([slate(w, 'loose', { userId: w.jordan }), slate(w, 'in-club', { userId: 'guest-author', orgId: null, projectId: 'club' }), slate(w, 'elsewhere', { orgId: 'another' })])
  await w.core.adminAskedAgain(orgId)
  await w.core.adminAskedAgain(null)
  assert.deepEqual(await Promise.all(['loose', 'in-club', 'elsewhere'].map(async (_id) => (await S.slates.findOne({ _id })).sharingRevision)), [1, 1, 0])
  // both ways an admin stops being one, after the claim is gone
  // every way an admin stops being one takes the role through endRoles: no other code takes a team's roles away
  const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((one) => (one.isDirectory() ? files(new URL(`${one.name}/`, dir)) : /\.m?js$/.test(one.name) ? [new URL(one.name, dir)] : []))
  const taken = files(new URL('../web/app/server/', import.meta.url)).flatMap((file) => {
    const found = readFileSync(file, 'utf8').match(/\b[Pp]ermissions(?:\.rawCollection\(\))?\.(?:remove|delete)\w*\([^\n]*/g) ?? []
    return found.map((line) => `${file.pathname.split('/app/server/')[1]}: ${line}`)
  })
  assert.deepEqual(taken.sort(), [
    // someone becoming an admin: the people roles it includes
    'methods/users.js: Permissions.removeAsync({ ...team, claimId: { $in: clearedByAdmin() } })',
    'scim/meteor.js: Permissions.removeAsync({ orgId, userId, claimId: { $in: clearedByAdmin() } })',
    // an import undone or matched: rows it made for people who have not come yet
    'team-export/import-core.mjs: permissions.deleteMany({ _id: row._id })',
    'team-export/import-core.mjs: permissions.deleteMany({ teamImportId: importId })',
    'team-export/import-core.mjs: permissions.deleteMany({ teamImportId: importId, userId: from })',
    'team-export/import-core.mjs: permissions.deleteMany({ teamImportId: importId, userId: user._id })',
    'teams/end-roles-meteor.js: Permissions.removeAsync(selector),',
    'teams/end-roles.mjs: permissions.deleteMany(selector)',
  ].sort())
})

test('each place where someone stops being an admin of a team takes the role through endRoles', () => {
  const calls = (file) => [...readFileSync(new URL(`../web/app/server/${file}`, import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, '').matchAll(/await endTeamRoles\((\{.*\})\)|=> endTeamRoles\((\{.*\})\)|await (endRoles)\(/g)].map((found) => found[1] ?? found[2] ?? found[3])
  assert.deepEqual({
    'the review of an account': calls('account-review/meteor.js'),
    'the directory: no longer an admin; signed out of the team': calls('scim/meteor.js'),
    'roles changed on the People page': calls('methods/users.js'),
    'the team deleted, for each person in it': calls('methods/organizations.js'),
    'removed from the team: the account kept; the account deleted': calls('methods/team-member-slates.js'),
    'left the team': calls('teams/teams-core.mjs'),
  }, {
    'the review of an account': ['{ orgId, userId: person, claimId: ADMIN }'],
    'the directory: no longer an admin; signed out of the team': ['{ orgId, userId, claimId: ADMIN }', '{ orgId, userId }'],
    'roles changed on the People page': ['{ ...team, claimId: { $in: claims.map((c) => c._id) } }'],
    'the team deleted, for each person in it': ['{ userId, orgId }'],
    'removed from the team: the account kept; the account deleted': ['{ userId: memberId, orgId }', '{ userId: memberId, orgId }'],
    'left the team': ['endRoles'],
  })
  // each is handed the projects core's own asking
  const server = (file) => readFileSync(new URL(`../web/app/server/${file}`, import.meta.url), 'utf8')
  assert.match(server('teams/store.js'), /^\s*adminAskedAgain: projectsCore\.adminAskedAgain,/m)
  assert.match(server('teams/end-roles-meteor.js'), /askAgain: projectsCore\.adminAskedAgain \}/)
  assert.match(server('roster/meteor.js'), /^\s*adminAskedAgain: \(orgId\) => projectsCore\.adminAskedAgain\(orgId\),/m)
})

it('a class whose roster names no teacher waits: nothing of it closes, nobody\'s account closes, and it closes only when the roster drops the class', async (t) => {
  const w = await world(t)
  const S = w.stores
  const noTeacher = () => rosterOf({ enrollments: (e) => !(e.classId === 'k-bio-3' && e.role === 'teacher') })
  const students = await S.classes.findOne({ _id: w.bio._id })
  await w.leave(noTeacher())
  for (let i = 0; i < 40; i += 1) { await w.sync(noTeacher(), { after: DAY }); await w.service.sweep() }
  const row = await S.classes.findOne({ _id: w.bio._id })
  assert.equal(row.archivedAt ?? null, null, 'still open after 40 days')
  assert.ok(await S.projects.findOne({ _id: w.bio.projectId }))
  assert.deepEqual(w.deleted.accounts, [], 'nobody\'s account closes because a teacher is missing')
  assert.deepEqual((row.studentIds || []).slice().sort(), (students.studentIds || []).slice().sort(), 'its students stay in it')
  // the roster drops the class itself: it closes, as any dropped class
  const dropped = () => rosterOf({ classes: (c) => c.externalId !== 'k-bio-3', enrollments: (e) => e.classId !== 'k-bio-3' })
  await w.leave(dropped())
  assert.ok((await S.classes.findOne({ _id: w.bio._id })).archivedAt, 'dropped: archived')
})

it('a disconnected roster\'s holder goes once it keeps nothing', async (t) => {
  const w = await world(t)
  await w.stores.connections.updateOne({ _id: w.connectionId }, { $set: { ownerUserId: 'gone', adminUserIds: [] } })
  await w.stores.slates.insertOne(slate(w, 'j-in', { userId: w.jordan, projectId: w.bio.projectId }))
  await w.leave(newTeacher())
  const holder = holderIdOf(w.connectionId)
  assert.equal((await w.stores.slates.findOne({ _id: 'j-in' })).userId, holder, 'it holds their slate in the waiting class')
  assert.ok(await w.stores.users.findOne({ _id: holder }))
  // the district's admin, back, disconnects it
  await w.stores.connections.updateOne({ _id: w.connectionId }, { $set: { ownerUserId: ADMIN.userId } })
  await w.service.disconnect(ADMIN, w.connectionId)
  for (let i = 0; i < 40; i += 1) { w.tick(DAY); await w.service.sweep() }
  assert.equal(await w.stores.slates.countDocuments({ userId: holder }), 0)
  // what it still holds in the trash keeps it, until the trash lets those go
  if (!(await w.stores.slateTrash.countDocuments({ userId: holder }))) assert.equal(await w.stores.users.findOne({ _id: holder }), null)
  await w.stores.slateTrash.deleteMany({ userId: holder })
  w.tick(DAY)
  await w.service.sweep()
  assert.equal(await w.stores.users.findOne({ _id: holder }), null)
  assert.equal(await w.stores.organizations.findOne({ 'classroom.teacherId': holder }), null)
})

/** Jordan teaches Biology and Geology; Maya and Liam are in Geology. */
function withGeology(roster = rosterOf()) {
  roster.classes.push({ externalId: 'k-geo', title: 'Geology', courseId: null, schoolId: 's2', termIds: ['fall'], period: null, status: 'active' })
  for (const [userId, role, primary] of [['t1', 'teacher', true], ['u1', 'student', false], ['u4', 'student', false]]) roster.enrollments.push({ externalId: `e-geo-${userId}`, classId: 'k-geo', userId, role, primary, status: 'active' })
  return roster
}

it('a teacher\'s two classes go to two teachers: each student slate goes with its own class, and no one who holds the other opens it', async (t) => {
  const w = await world(t)
  const S = w.stores
  await w.sync(withGeology())
  const geo = await S.classes.findOne({ externalId: 'k-geo' })
  assert.ok(geo.projectId, 'Geology is open')
  const liam = await w.id('u4')
  // Maya's slate in Geology, with Liam (only in Geology) named to edit it; one of hers outside every class
  await S.slates.insertOne(slate(w, 'maya-geo', { projectId: geo.projectId, orgId: geo.orgId, options: { name: 'Rocks', isPrivate: true } }))
  await w.slateAccess.insertOne({ _id: 'liam-geo', slateId: 'maya-geo', owningUserId: w.maya, userId: liam, type: 'private', orgId: geo.orgId, slateAccessPermissionId: 'EDIT' })
  await S.slates.insertOne(slate(w, 'maya-own', { projectId: null, orgId: w.bio.orgId, options: { name: 'Mine', isPrivate: true } }))
  assert.equal(await w.slateRole(liam, 'maya-geo'), 'EDIT')
  // Jordan leaves: Biology is named to Sam (not signed in yet), Geology to Ada (signed in)
  await S.identities.updateOne({ externalId: 't2' }, { $set: { linkedAt: new Date(w.at()) } })
  const ada = await w.id('t2')
  const both = () => {
    const r = withGeology(newTeacher())
    r.enrollments = r.enrollments.filter((e) => !(e.classId === 'k-geo' && e.userId === 't1'))
    r.enrollments.push({ externalId: 'e-geo-t2', classId: 'k-geo', userId: 't2', role: 'teacher', primary: true, status: 'active' })
    return r
  }
  await w.leave(both())
  const check = async (when) => {
    const now = await S.classes.findOne({ externalId: 'k-geo' })
    assert.equal(now.teacherUserId, ada, when)
    assert.equal((await S.slates.findOne({ _id: 'maya-geo' })).orgId, now.orgId, `${when}: Geology's work is in Geology's team`)
    assert.equal(await w.slateRole(liam, 'maya-geo'), 'EDIT', `${when}: Liam keeps his place`)
    assert.equal(await w.slateRole(ADMIN.userId, 'maya-geo'), null, `${when}: whoever oversees the roster does not open Geology's work`)
    assert.equal(await w.slateRole(w.jordan, 'maya-geo'), null, `${when}: nor the teacher who left`)
  }
  await check('while Biology waits')
  assert.deepEqual([(await S.classes.findOne({ _id: w.bio._id })).teacherUserId, (await S.classes.findOne({ _id: w.bio._id })).teacherLeft], [w.jordan, w.jordan], 'Biology waits where it is')
  assert.equal(await w.slateRole(ADMIN.userId, 'maya-own'), null, 'nor Maya\'s own slate outside every class')
  const sam = await w.signsIn()
  for (let i = 0; i < 3; i += 1) await w.sync(both())
  assert.equal((await S.classes.findOne({ _id: w.bio._id })).teacherUserId, sam)
  await check('after Sam has Biology')
  assert.equal(await w.slateRole(sam, 'maya-geo'), null, 'Sam does not open Geology\'s work')
  assert.equal(await w.slateRole(w.maya, 'maya-own'), 'EDIT', 'Maya keeps her own')
})

it('a sync reads the slates once for all its classes, by index, not once per class', async (t) => {
  const w = await world(t)
  const S = w.stores
  for (const [name, key, options] of [...ROSTER_INDEXES, ...PROJECT_INDEXES, ['slateTrash', { userId: 1, trashedAt: -1 }], ['slateTrash', { projectId: 1 }]]) {
    if (name === 'slates' || name === 'slateTrash' || name === 'projects') await w.db.collection(name).createIndex(key, options || {})
  }
  // many slates of other people, and Jordan gone with something held
  const many = []
  for (let i = 0; i < 3000; i += 1) many.push({ _id: `f${i}`, userId: `u${i % 300}`, orgId: 'other', projectId: `p${i % 900}`, options: { name: 'x' } })
  await S.slates.insertMany(many)
  await S.slates.insertOne(slate(w, 'j-in', { userId: w.jordan, projectId: w.bio.projectId }))
  await w.sync(withGeology())
  await w.leave(withGeology(newTeacher()))
  await w.sync(withGeology(newTeacher()))
  const classes = await S.classes.countDocuments({ projectId: { $ne: null } })
  assert.ok(classes >= 3, `${classes} classes`)
  await w.db.command({ profile: 2 })
  await w.sync(withGeology(newTeacher()))
  await w.db.command({ profile: 0 })
  const rows = await w.db.collection('system.profile').find({ ns: { $in: [`${w.db.databaseName}.slates`, `${w.db.databaseName}.slateTrash`] } }).toArray()
  const reads = rows.filter((one) => one.op === 'query' || one.op === 'getmore' || one.command?.find || one.command?.aggregate)
  const of = (name) => reads.filter((one) => one.ns.endsWith(`.${name}`) && one.op !== 'getmore').length
  const scans = rows.filter((one) => /COLLSCAN/.test(one.planSummary || ''))
  assert.deepEqual(scans.map((one) => JSON.stringify(one.command?.filter || one.command?.q || {})), [], 'no full scan')
  assert.ok(of('slates') <= 2 && of('slateTrash') <= 2, `reads, whatever the number of classes (${classes}): slates ${of('slates')}, trash ${of('slateTrash')}`)
})

it('two teachers leave in one sync and their classes go to two others: a student slate opens, at every step, for nobody it did not open for before but the teacher who takes its own class', async (t) => {
  const w = await world(t)
  const S = w.stores
  // Maya is in Biology (Jordan) and Science 7 (Ada)
  const start = () => {
    const r = rosterOf()
    r.enrollments.push({ externalId: 'e-sci-u1', classId: 'k-sci7-1', userId: 'u1', role: 'student', primary: false, status: 'active' })
    return r
  }
  await w.sync(start())
  const sci = await S.classes.findOne({ externalId: 'k-sci7-1' })
  const ada = await w.id('t2')
  const noah = await w.id('u2')
  assert.ok(sci.projectId && sci.orgId !== w.bio.orgId, 'two teachers, two teams')
  // her slates: one in each class, one of her own in each teacher's team outside any class, one she named Noah on
  await S.slates.insertOne(slate(w, 'maya-bio', { projectId: w.bio.projectId, orgId: w.bio.orgId }))
  await S.slates.insertOne(slate(w, 'maya-sci', { projectId: sci.projectId, orgId: sci.orgId }))
  await S.slates.insertOne(slate(w, 'own-jordan', { projectId: null, orgId: w.bio.orgId }))
  await S.slates.insertOne(slate(w, 'own-ada', { projectId: null, orgId: sci.orgId }))
  await w.slateAccess.insertOne({ _id: 'noah-own', slateId: 'own-jordan', owningUserId: w.maya, userId: noah, type: 'private', orgId: w.bio.orgId, slateAccessPermissionId: 'EDIT' })
  // both leave: Biology is named to Rob (t8), Science 7 to Sam (t9), neither signed in
  const swapped = () => {
    const r = start()
    r.users = r.users.filter((u) => u.externalId !== 't1' && u.externalId !== 't2')
    r.enrollments = r.enrollments.filter((e) => e.userId !== 't1' && e.userId !== 't2')
    r.users.push({ externalId: 't8', role: 'teacher', first: 'Rob', last: 'Lane', email: 't8@mvsd.example', grades: [], orgIds: ['s2'], status: 'active' })
    r.users.push({ externalId: 't9', role: 'teacher', first: 'Sam', last: 'Ortiz', email: 't9@mvsd.example', grades: [], orgIds: ['s2'], status: 'active' })
    r.enrollments.push({ externalId: 'e-t8', classId: 'k-bio-3', userId: 't8', role: 'teacher', primary: true, status: 'active' })
    r.enrollments.push({ externalId: 'e-t9', classId: 'k-sci7-1', userId: 't9', role: 'teacher', primary: true, status: 'active' })
    return r
  }
  const opens = async (who) => Object.fromEntries(await Promise.all(['maya-bio', 'maya-sci', 'own-jordan', 'own-ada'].map(async (id) => [id, await w.slateRole(who, id)])))
  const nobody = { 'maya-bio': null, 'maya-sci': null, 'own-jordan': null, 'own-ada': null }
  const step = async (when, { rob = null, sam = null } = {}) => {
    for (const [name, who] of [['Jordan', w.jordan], ['Ada', ada], ['the district admin', ADMIN.userId]]) assert.deepEqual(await opens(who), nobody, `${when}: ${name}`)
    assert.deepEqual(await opens(w.maya), { 'maya-bio': 'EDIT', 'maya-sci': 'EDIT', 'own-jordan': 'EDIT', 'own-ada': 'EDIT' }, `${when}: Maya`)
    assert.equal(await w.slateRole(noah, 'own-jordan'), 'EDIT', `${when}: Noah, whom she named`)
    // the teacher who takes a class opens that class's work; of the rest, at most her slates from that class's team
    const only = async (who, name, mine, theirs) => {
      const got = await opens(who)
      assert.equal(got[mine], 'EDIT', `${when}: ${name} opens their class's work`)
      for (const [id, role] of Object.entries(got)) if (id !== mine && id !== theirs) assert.equal(role, null, `${when}: ${name} on ${id}`)
    }
    if (rob) await only(rob, 'Rob', 'maya-bio', 'own-jordan')
    if (sam) await only(sam, 'Sam', 'maya-sci', 'own-ada')
  }
  await w.leave(swapped())
  await step('both classes wait')
  await w.sync(swapped())
  await step('still waiting')
  const sam = await w.signsIn('t9', 'sam')
  await w.sync(swapped())
  assert.equal((await S.classes.findOne({ _id: sci._id })).teacherUserId, sam)
  await step('Sam has Science 7, Biology waits', { sam })
  const rob = await w.signsIn('t8', 'rob')
  await w.sync(swapped())
  await w.sync(swapped())
  assert.equal((await S.classes.findOne({ _id: w.bio._id })).teacherUserId, rob)
  await step('both taken', { rob, sam })
})
