// What a roster ends in a team, and gives back when it lists the person again: server/roster's service with the real project
// core (server/projects), names on slates (server/sharing/named-access.mjs) and the record itself (projects/left-shares.mjs),
// over one in-memory database. Wired as server/roster/meteor.js does.
import assert from 'node:assert/strict'
import test from 'node:test'
import { accessIds, createProjectsCore } from '../web/app/server/projects/core.mjs'
import { createProjectAccess } from '../web/app/server/projects/project-access.mjs'
import { expireLeft, extendLeft, forgetLeft } from '../web/app/server/projects/left-shares.mjs'
import { createNamedAccess, ENDED } from '../web/app/server/sharing/named-access.mjs'
import { membershipDisabledUpdate } from '../web/app/server/teams/memberships.mjs'
import { createMemoryCollection } from './fakes/mongo-memory.mjs'
import { ADMIN, DAY, feedWorld, rosterOf } from './fixtures/roster/school.mjs'

const without = (...ids) => rosterOf({ users: (u) => !ids.includes(u.externalId), enrollments: (e) => !ids.includes(e.userId) })

/** Min (a1) helps in Biology, and has beside it: a share made by hand, a name on a slate, and a project with a folder of their own. */
async function world({ roles = { share: 'manager', name: 'EDIT' }, takenOver = false } = {}) {
  const w = await feedWorld({ collection: (name) => createMemoryCollection(name) })
  const { stores } = w
  stores.slateAccess = createMemoryCollection('slateAccess')
  stores.slateTrash = createMemoryCollection('slateTrash')
  const now = () => new Date(w.at())
  const access = createProjectAccess({ projects: stores.projects, projectAccess: stores.projectAccess, users: stores.users, slates: stores.slates })
  let n = 0
  const core = createProjectsCore({ stores, access, now, newId: () => `p${(n += 1)}`, generateKey: () => `k${(n += 1)}` })
  const named = createNamedAccess({ ...stores, now: w.at, forgetProjects: (userId, orgId) => forgetLeft(stores.projects, userId, orgId) })
  const bio = await stores.classes.findOne({ externalId: 'k-bio-3' })
  const { orgId, teacherUserId: teacher } = bio
  const min = (await stores.identities.findOne({ externalId: 'a1' })).userId
  Object.assign(w.io, {
    leftTeam: async (userId, team, { until }) => {
      // takenOver: an entry as a roster wrote it before 2026-12-21 (handedTo)
      const owned = takenOver ? await stores.projects.find({ ownerId: userId, parentId: null, orgId: team }).toArray() : []
      const out = await core.personLeftTeam(userId, team, { keepDrives: true, keepUntil: until })
      for (const one of owned) {
        const theirGrant = await stores.projectAccess.findOne({ projectId: one._id, kind: 'user', userId: teacher })
        await stores.projects.updateOne({ _id: one._id }, { $push: { leftShares: { userId, orgId: team, until, handedTo: teacher, theirGrant } } })
        await stores.projects.updateMany({ rootId: one._id }, { $set: { ownerId: teacher, formerOwnerId: userId } })
        await stores.projectAccess.deleteMany({ projectId: one._id, kind: 'user', userId: teacher })
      }
      return out
    },
    endNamedAccess: (userId, team, { until }) => named.membershipEnded(userId, team, ENDED.roster, { until }),
    membershipStarting: named.membershipStarting,
    forgetLeft: named.forgetLeft,
    returned: async (userId, team) => { await core.returnedToTeam(userId, team); await named.returned(userId, team) },
    extendLeft: async (userId, teams, until) => { await extendLeft(stores.projects, userId, teams, until, now()); await named.extendLeft(userId, teams, until) },
    expireLeft: async () => { await expireLeft(stores.projects, now()); await named.expireLeft() },
  })
  const drive = (_id, ownerId) => ({ _id, ownerId, orgId, rootId: _id, parentId: null, depth: 0, name: _id, sharingRevision: 0 })
  await stores.projects.insertOne(drive('shared', teacher))
  await stores.projects.insertOne(drive('theirs', min))
  await stores.projects.insertOne({ ...drive('folder', min), rootId: 'theirs', parentId: 'theirs', depth: 1 })
  const grant = (projectId, userId, role) => ({ _id: accessIds.user(userId, projectId), projectId, kind: 'user', userId, orgId: null, role, accessKey: null, grantedBy: 'someone', granted: now() })
  const grants = { min: grant('shared', min, roles.share), teacher: grant('theirs', teacher, 'viewer') }
  for (const one of Object.values(grants)) await stores.projectAccess.insertOne(one)
  await stores.slates.insertOne({ _id: 's1', shareId: 's1', userId: teacher, orgId, options: {} })
  await stores.slateAccess.insertOne({ _id: 'name', slateId: 's1', type: 'private', userId: min, orgId, slateAccessPermissionId: roles.name })
  const active = async () => (await stores.users.findOne({ _id: min })).teams.some((m) => m.orgId === orgId && !m.disabled)
  /** What Min holds now, and what waits. */
  const holds = async () => {
    const rows = await stores.projectAccess.find({ userId: min }).toArray()
    const name = await stores.slateAccess.findOne({ _id: 'name' })
    const theirs = await stores.projects.find({ rootId: 'theirs' }).toArray()
    return {
      team: await active(), share: rows.find((row) => row.projectId === 'shared')?.role ?? null, name: name && !name.endedAt ? name.slateAccessPermissionId : null,
      owns: theirs.filter((row) => row.ownerId === min).length, on: rows.find((row) => row.projectId === 'theirs')?.role ?? null,
      place: rows.some((row) => row.projectId === bio.projectId), teacher: (await stores.projectAccess.findOne({ projectId: 'theirs', userId: teacher }))?.role ?? null,
    }
  }
  const waits = async () => (await stores.projects.find({}).toArray()).flatMap((row) => row.leftShares || []).length + await stores.slateAccess.countDocuments({ endedUntil: { $exists: true } })
  return Object.assign(w, { core, named, orgId, teacher, min, holds, waits, bio })
}
const ALL = { team: true, share: 'manager', name: 'EDIT', owns: 2, on: null, place: true, teacher: 'viewer' }
// the project they made, and what it is shared with, stays as it is all along
const NOTHING = { team: false, share: null, name: null, owns: 2, on: null, place: false, teacher: 'viewer' }
const LATE = { ...NOTHING, team: true, place: true }

test('off the roster everything is off at once; on it again within 30 days everything is back, once', async () => {
  const w = await world()
  assert.deepEqual(await w.holds(), ALL)
  await w.sync(without('a1'))
  assert.deepEqual([await w.holds(), await w.waits()], [NOTHING, 2])
  await w.sync(without('a1'), { after: 28 * DAY })
  await w.sync(rosterOf(), { after: DAY / 2 })
  assert.deepEqual([await w.holds(), await w.waits()], [ALL, 0])
  // and a second time, from what they have by then
  await w.stores.projectAccess.updateOne({ projectId: 'shared', userId: w.min }, { $set: { role: 'viewer' } })
  await w.sync(without('a1'))
  await w.sync(rosterOf())
  assert.deepEqual([await w.holds(), await w.waits()], [{ ...ALL, share: 'viewer' }, 0])
})

test('after 30 days only the class comes back, also when no sweep ran; the sweep deletes the record', async () => {
  const w = await world()
  await w.sync(without('a1'))
  w.tick(31 * DAY)
  await w.sync(rosterOf())
  assert.deepEqual([await w.holds(), await w.waits()], [LATE, 0 + 1])
  await w.service.sweep()
  assert.deepEqual([await w.waits(), await w.stores.slateAccess.countDocuments({})], [0, 0])
})

test('confirmed on day 20, it ends 30 days after that; a confirmation after the 30 days brings nothing back', async () => {
  for (const [confirmed, back, want] of [[20, 49, ALL], [20, 51, LATE], [40, 45, LATE]]) {
    const w = await world()
    await w.sync(without('a1'))
    await w.stores.identities.updateMany({}, { $unset: { gone: '' } })
    const card = async (kind) => (await w.service.status(ADMIN)).connections[0][kind][0]
    w.tick(confirmed * DAY - DAY)
    assert.equal((await card('waiting')).sharesBack, confirmed < 30)
    w.tick(DAY)
    await w.service.confirmGone(ADMIN, w.connectionId, (await card('waiting')).key)
    assert.equal((await card('deleting')).sharesBack, confirmed < 30)
    w.tick((back - confirmed) * DAY)
    await w.sync(rosterOf())
    assert.deepEqual(await w.holds(), want, `confirmed on day ${confirmed}, back on day ${back}`)
  }
})

test('"Put them back" brings it all back too', async () => {
  const w = await world()
  await w.sync(without('a1'))
  await w.stores.identities.updateMany({}, { $unset: { gone: '' } })
  await w.service.putBack(ADMIN, w.connectionId, (await w.service.status(ADMIN)).connections[0].waiting[0].key)
  assert.deepEqual([await w.holds(), await w.waits()], [ALL, 0])
})

test('someone who waits for a confirmation keeps everything; then it is ended for exactly the people shown', async () => {
  const w = await world()
  const gone = rosterOf({ classes: (c) => c.externalId !== 'k-bio-3' })
  assert.equal((await w.sync(gone)).error, 'roster_stopped')
  assert.deepEqual([await w.holds(), await w.waits()], [ALL, 0])
  await w.service.confirmRemoval(ADMIN, w.connectionId, (await w.connection()).stopped.key)
  assert.deepEqual([await w.holds(), await w.waits()], [NOTHING, 2])
  await w.sync(rosterOf())
  assert.deepEqual(await w.holds(), ALL)
})

test('any decision about them by hand ends what waits, for good', async () => {
  const cases = {
    'they leave, or a person removes them': async (w) => { await w.core.personLeftTeam(w.min, w.orgId, { keepDrives: true }); await w.named.membershipEnded(w.min, w.orgId, ENDED.left) },
    'their membership ends by hand': (w) => w.named.membershipEnded(w.min, w.orgId, ENDED.removed),
    'a company directory turns them off, or on': (w) => w.named.forgetLeft(w.min, w.orgId),
    'an invitation takes them in': async (w) => {
      await w.named.membershipStarting(w.min, w.orgId)
      const { selector, modifier } = membershipDisabledUpdate(await w.stores.users.findOne({ _id: w.min }), w.orgId, false)
      await w.stores.users.updateOne(selector, modifier)
    },
    'the account is deleted': async (w) => { await w.core.personGone(w.min); await w.named.accountGone(w.min) },
  }
  for (const [name, decide] of Object.entries(cases)) {
    const w = await world()
    await w.sync(without('a1'))
    await decide(w)
    assert.equal(await w.waits(), 0, name)
    if (name === 'the account is deleted') continue
    await w.sync(rosterOf())
    assert.deepEqual(await w.holds(), LATE, name)
  }
  // in another team nothing changes
  const w = await world()
  await w.sync(without('a1'))
  await w.named.membershipEnded(w.min, 'another-team', ENDED.left)
  assert.equal(await w.waits(), 2)
})

test('what someone changes on a project or a slate meanwhile is what counts', async () => {
  const off = async () => { const w = await world(); await w.sync(without('a1')); return w }
  const owner = { kind: 'person' }
  // shared with them again with less, or shared and taken away
  const less = await off()
  await less.core.share({ ...owner, userId: less.teacher }, 'shared', { userId: less.min, role: 'viewer' })
  await less.sync(rosterOf())
  assert.equal((await less.holds()).share, 'viewer')
  const none = await off()
  for (const role of ['viewer', 'none']) await none.core.share({ ...owner, userId: none.teacher }, 'shared', { userId: none.min, role })
  await none.sync(rosterOf())
  assert.equal((await none.holds()).share, null)
  // in another team, or deleted: nothing
  const moved = await off()
  await moved.stores.projects.updateMany({}, { $set: { orgId: 'another-team' } })
  await moved.stores.slates.updateMany({}, { $set: { orgId: 'another-team' } })
  await moved.sync(rosterOf())
  assert.deepEqual([(await moved.holds()).share, (await moved.holds()).name], [null, null])
  // last term's class is not changed by anyone: their role waits there
  const past = await off()
  await past.stores.projects.updateOne({ _id: 'shared' }, { $set: { lastTerm: true } })
  await past.sync(rosterOf())
  const row = await past.stores.projectAccess.findOne({ projectId: 'shared', userId: past.min })
  assert.deepEqual([row.role, row.roleBefore], ['commenter', 'manager'])
})

test('a project someone made is never the teacher\'s: off the roster, taken off a list, for good or back again', async () => {
  const w = await world()
  const theirs = () => w.stores.projects.find({ rootId: 'theirs' }).toArray()
  const same = async (when) => {
    for (const row of await theirs()) assert.deepEqual([row.ownerId, row.formerOwnerId, row.leftShares], [w.min, undefined, undefined], when)
    await assert.rejects(w.core.remove({ kind: 'person', userId: w.teacher }, 'theirs'), { code: 'forbidden' }, when)
  }
  await w.sync(without('a1'))
  await same('left')
  w.tick(31 * DAY)
  await w.service.sweep()
  await same('for good')
  await w.sync(rosterOf())
  await same('back')
})

test('the project core gives a project back that went to the team\'s owner (entries written before 2026-12-21)', async () => {
  const off = async () => { const w = await world({ takenOver: true }); await w.sync(without('a1')); return w }
  const w = await off()
  assert.deepEqual([(await w.holds()).owns, (await w.holds()).teacher, await w.waits()], [0, null, 3])
  await w.sync(rosterOf())
  assert.deepEqual([await w.holds(), await w.waits()], [ALL, 0])
  const none = await off()
  for (const role of ['viewer', 'none']) await none.core.share({ kind: 'person', userId: none.teacher }, 'theirs', { userId: none.min, role })
  await none.sync(rosterOf())
  assert.deepEqual([(await none.holds()).on, (await none.holds()).owns], [null, 0])
  // the project has another owner by then: they edit it
  const other = await off()
  await other.stores.projects.updateMany({ rootId: 'theirs' }, { $set: { ownerId: 'someone-new' } })
  await other.sync(rosterOf())
  assert.deepEqual([(await other.holds()).owns, (await other.holds()).on], [0, 'editor'])
})

/** Each write to these stores counted, and the nth one refused. */
function stopAt(w, nth) {
  let seen = 0
  const undo = []
  for (const name of ['users', 'projects', 'projectAccess', 'slateAccess', 'classes', 'identities']) for (const write of ['insertOne', 'updateOne', 'updateMany', 'deleteOne', 'deleteMany', 'bulkWrite']) {
    const real = w.stores[name][write]
    if (typeof real !== 'function') continue
    w.stores[name][write] = async (...args) => { seen += 1; if (seen === nth) throw new Error('stopped'); return real.apply(w.stores[name], args) }
    undo.push(() => { w.stores[name][write] = real })
  }
  return () => { undo.forEach((back) => back()); return seen }
}
test('stopped at any write, taking someone out and bringing them back both end as if nothing had stopped', async () => {
  const run = async (w, roster) => { const out = await w.sync(roster).catch((error) => ({ error })); return out }
  const steps = { out: [without('a1'), NOTHING], back: [rosterOf(), ALL] }
  for (const [step, [roster, want]] of Object.entries(steps)) {
    const start = async () => { const w = await world(); if (step === 'back') await w.sync(without('a1')); return w }
    const whole = await start()
    const count = stopAt(whole, 0)
    await run(whole, roster)
    const writes = count()
    assert.deepEqual(await whole.holds(), want)
    assert.ok(writes > 8, `${writes} writes`)
    for (let nth = 1; nth <= writes; nth += 1) {
      const w = await start()
      const go = stopAt(w, nth)
      await run(w, roster)
      go()
      await run(w, roster)
      assert.deepEqual(await w.holds(), want, `${step}, write ${nth}`)
      // whichever way it stopped, the other way round is right too
      await run(w, step === 'out' ? rosterOf() : without('a1'))
      assert.deepEqual(await w.holds(), step === 'out' ? ALL : NOTHING, `${step}, write ${nth}, and the other way`)
    }
  }
})
