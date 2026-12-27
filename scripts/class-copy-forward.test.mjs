// A new term's copies of a class's slates (rosters.copyForward, roster/meteor.js), run for real: each one counts as a class slate,
// also once it is out of the class, and carries nothing else the server keeps on the slate it was made from (whose it was held for).
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

process.env.SLATEBOX_MULTI_TEAM = '1'
// the script runner finds its worker in the built app; no script runs here
meteor.mock('server/exec/meteor', { createMeteorExec: () => ({}), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null })

const { rosters } = await import('../web/app/server/roster/meteor.js')
const { createHeldSlates } = await import('../web/app/server/roster/held-slates.mjs')
const { db } = meteor
const { agentPicturesRefusal } = await import('../web/app/server/classroom/outside-search-meteor.js')
const quiet = async (fn) => { const { log, error, warn } = console; console.log = console.error = console.warn = () => {}; try { return await fn() } finally { Object.assign(console, { log, error, warn }) } }
beforeEach(async () => {
  meteor.resetDb()
  await db.organizations.insertOne({ _id: 'A', name: 'A' })
  await db.users.insertMany([{ _id: 'tess', orgId: 'A', teams: [{ orgId: 'A', owner: true }], profile: {} }, { _id: 'sam', classroom: { student: true } }])
  await db.projects.insertMany([{ _id: 'p1', rootId: 'p1', parentId: null, ownerId: 'tess', orgId: 'A', name: 'Fall', roster: { classId: 'k1' } }, { _id: 'p2', rootId: 'p2', parentId: null, ownerId: 'tess', orgId: 'A', name: 'Spring', roster: { classId: 'k2' } }])
  await db.rosterClasses.insertMany([{ _id: 'k1', name: 'Fall', teacherUserId: 'tess', connectionId: 'c', projectId: 'p1', orgId: 'A' }, { _id: 'k2', name: 'Spring', teacherUserId: 'tess', connectionId: 'c', projectId: 'p2', orgId: 'A' }])
  await db.slates.insertMany([
    { _id: 's1', shareId: 'one', userId: 'tess', orgId: 'A', projectId: 'p1', revision: 1, nodes: [], options: { id: 's1', name: 'One' } },
    { _id: 's2', shareId: 'two', userId: 'tess', orgId: 'A', projectId: 'p1', revision: 1, studentTouched: true, heldOwnerId: 'x', held: { touched: true }, nodes: [], options: { id: 's2', name: 'Two' } },
  ])
})
const forward = () => quiet(() => rosters.copyForward({ kind: 'person', userId: 'tess' }, { fromClassId: 'k1', toClassId: 'k2' }))
test('copy forward, run for real: each copy is marked and has no agent picture, also once it is out of the class', async () => {
  const out = await forward(); assert.equal(out.copied, 2)
  const copies = await db.slates.find({ projectId: 'p2' }).toArray(); assert.equal(copies.length, 2)
  for (const c of copies) { assert.equal(c.classCopy, true, c.options.name); await db.slates.updateOne({ _id: c._id }, { $set: { projectId: null } }); assert.match(String(await agentPicturesRefusal({ userId: 'tess', shareId: c.shareId })), /I didn't look for pictures here/) }
})
test('a forward copy does not carry the source\'s other server marks', async () => {
  await forward()
  const two = (await db.slates.find({ projectId: 'p2' }).toArray()).find((c) => c.options.name === 'Two')
  assert.deepEqual(['studentTouched', 'heldOwnerId', 'held'].filter((k) => k in two), [])
})
test('the class the copy went into is deleted at last: the copy stays its teacher\'s, not the person\'s who left', async () => {
  await db.users.insertOne({ _id: 'x', profile: {} })
  await db.slates.updateOne({ _id: 's2' }, { $unset: { studentTouched: '' }, $set: { held: { classId: 'k1' } } })
  await forward()
  const held = createHeldSlates({ slates: db.slates, slateTrash: db.slateTrash, slateAccess: db.slateAccess, projects: db.projects, events: db.slateEvents, users: db.users, comments: db.comments })
  await held.beforeClassDeleted('p2')
  const two = (await db.slates.find({ projectId: 'p2' }).toArray()).find((c) => c.options.name === 'Two')
  assert.equal(two.userId, 'tess')
})
