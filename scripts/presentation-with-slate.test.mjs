// A presentation goes with the slate it was made from when that slate is deleted for good, whoever made it: with its pictures,
// its preview, its published link and the chat that planned it. In the trash it waits with the slate. Before a teacher deletes a
// student or ends a class they read how many go, with the titles of their own.
// The app's own methods over the in-memory database (meteor-stubs.mjs) and a file store in memory.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/presentation-with-slate.test.mjs
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'

process.env.SLATEBOX_DESIGN = '1'
meteor.mock('server/exec/meteor', { createMeteorExec: () => ({}), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null })
process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
const files = new Set()
const store = await import('../web/app/server/common/fileStore.js')
meteor.mock('server/common/fileStore', { ...store, deleteStoredFile: async (key) => files.delete(key), listUploadsOf: async () => [], listUploadFolder: async () => [], listPreviews: async () => [...files] })
const { Accounts } = await import('meteor/accounts-base')
const { db } = meteor
Accounts.createUserAsync = async () => 'made'
await import('../web/app/server/permissions.js')
await import('../web/app/server/methods/slateAccess.js')
await import('../web/app/server/methods/users.js')
const { createPresentationFor } = await import('../web/app/server/methods/presentations.js')
const { registry } = await import('../web/app/server/actions/mount.js')
const { rosters } = await import('../web/app/server/roster/meteor.js')
await import('../web/app/server/learn/meteor.js')
const { deletedSlates, deleteSlatesForGood } = await import('../web/app/server/deleted-slates/meteor.js')
const { uploadRemoval } = await import('../web/app/server/upload-removal.js')
const { FILE_KEYS_001 } = await import('../web/app/server/common/file-keys.mjs')

const idOf = (name) => name.padEnd(17, '0')
const [ANN, KIM, TEACHER] = ['ann', 'kim', 'teacher'].map(idOf)
const base = store.storedFileBase()
const quiet = async (fn) => { const { log, error, warn } = console; console.log = console.error = console.warn = () => {}; try { return await fn() } finally { Object.assign(console, { log, error, warn }) } }
const nodes = () => [['intro', 0], ['two', 300]].map(([id, x]) => ({ options: { id, text: id, xPos: x, yPos: 0, width: 200, height: 80 }, relationships: { associations: [] } }))
const person = (_id, more = {}) => db.users.insertOne({ _id, createdAt: new Date(0), profile: { firstName: _id.replace(/0+$/, '') }, emails: [{ address: `${_id}@example.com`, verified: true }], ...more })
const slate = (_id, userId, more = {}) => db.slates.insertOne({ _id, shareId: `s-${_id}`, userId, revision: 2, options: { id: _id, name: _id, isPrivate: true }, nodes: nodes(), ...more })
/** A published presentation of this slate, a picture of its own on it, its preview in the store. */
const deck = async (name, of, userId, more = {}) => {
  const _id = idOf(name), preview = `2026/12/20/present_${_id}_gen1.png`, picture = `2026/12/20/u_${userId}_${_id}.png`
  files.add(preview); files.add(picture)
  await db.slatePresentations.insertOne({ _id, userId, slateShareId: `s-${of}`, name, version: 1, viewpoints: [{ nodeIds: ['one'], image: `${base}/${picture}` }], isPublished: true, publishedFor: `s-${of}`, snapshotGeneration: 'gen1', imageUrl: `${base}/${preview}`, ...more })
  await db.slatePresentationConversations.insertOne({ _id: `chat-${name}`, slateShareId: `s-${of}`, userId, prompt: 'x' })
  return [preview, picture]
}
const run = (userId, id, input) => quiet(() => registry.run({ kind: 'person', userId, scopes: ['slates:read', 'slates:write', 'slates:delete'] }, id, input, { surface: 'ddp' }))
const played = (of) => quiet(() => meteor.call('presentations.forPlayer', { userId: null }, { slateShareId: `s-${of}`, asPublished: true })).then((out) => Boolean(out?.presentation), () => false)
const names = async () => (await db.slatePresentations.find({}).toArray()).map((row) => row.name).sort()
const chats = async () => (await db.slatePresentationConversations.find({}).toArray()).map((row) => row._id).sort()
const queued = async () => (await db.uploadRemovals.find({}).toArray()).map((row) => row.key).sort()
const long = () => new Date(Date.now() - 40 * 864e5)

beforeEach(() => { meteor.resetDb(); files.clear() })

test('a slate deleted: in the trash its presentations wait and come back with it; deleted for good they go, whoever made them', async () => {
  await person(ANN); await person(KIM); await slate('plan', ANN); await slate('other', KIM)
  const hers = await deck('hers', 'plan', ANN), kims = await deck('kims', 'plan', KIM); await deck('apart', 'other', KIM)
  await run(ANN, 'slates.delete', { shareId: 's-plan' })
  assert.deepEqual(await names(), ['apart', 'hers', 'kims'])
  await run(ANN, 'trash.restore', { shareId: 's-plan' })
  assert.equal(await played('plan'), true)
  await run(ANN, 'slates.delete', { shareId: 's-plan' })
  await run(ANN, 'trash.purge', { shareId: 's-plan' })
  assert.deepEqual(await names(), ['apart'])
  assert.deepEqual(await chats(), ['chat-apart'])
  assert.equal(await played('plan'), false)
  assert.equal(await played('other'), true)
  // the previews with nothing to wait for, the pictures looked at again in three days
  assert.deepEqual((await queued()).filter((key) => /present_|u_/.test(key)), [...hers, ...kims].sort())
  await db.systemSettings.insertOne({ _id: FILE_KEYS_001 }); await db.uploadRemovals.updateMany({ _id: /^preview:/ }, { $set: { dueAt: 0 } })
  await quiet(() => uploadRemoval.sweep())
  assert.ok([hers[0], kims[0]].every((key) => !files.has(key)))
})

test('a course\'s tour stays when its slate goes: the course takes it along itself', async () => {
  await person(ANN); await slate('lesson', ANN); await deck('tour', 'lesson', ANN, { learn: { compiled: true } }); await deck('own', 'lesson', ANN)
  await quiet(() => deleteSlatesForGood({ _id: 'lesson' }))
  assert.deepEqual(await names(), ['tour'])
})

test('a slate stays, with its record, when its presentations could not be taken along; the next run takes them', async () => {
  await person(ANN); await slate('plan', ANN); await deck('hers', 'plan', ANN)
  const { insertOne, bulkWrite, updateOne } = db.uploadRemovals
  const down = async () => { throw new Error('the store is away') }
  Object.assign(db.uploadRemovals, { insertOne: down, bulkWrite: down, updateOne: down })
  try { await assert.rejects(quiet(() => deleteSlatesForGood({ _id: 'plan' }))) } finally { Object.assign(db.uploadRemovals, { insertOne, bulkWrite, updateOne }) }
  assert.deepEqual(await names(), ['hers'])
  assert.ok(await db.slates.findOne({ _id: 'plan' }))
  await quiet(() => deleteSlatesForGood({ _id: 'plan' }))
  assert.deepEqual(await names(), [])
})

test('one saved after its slate went for good is not kept, and whoever asked for it is told', async () => {
  await person(ANN); await slate('plan', ANN); await slate('there', ANN)
  // the slate's delete is recorded while the presentation is being planned
  await quiet(() => deletedSlates.record([{ _id: 'plan', shareId: 's-plan' }]))
  await assert.rejects(quiet(() => createPresentationFor({ userId: ANN, shareId: 's-plan' })), /deleted meanwhile|not found/i)
  assert.deepEqual(await names(), [])
  await quiet(() => createPresentationFor({ userId: ANN, shareId: 's-there' }))
  assert.equal((await names()).length, 1)
})

const teacher = { kind: 'person', userId: TEACHER }
const classroom = async () => {
  await db.organizations.insertOne({ _id: 'A', name: 'A', createdByUserId: TEACHER })
  await person(TEACHER, { orgId: 'A', isOrgOwner: true, teams: [{ orgId: 'A', owner: true, via: 'invite' }] }); await person(KIM)
  await quiet(() => rosters.createClass(teacher, { name: 'Room 4', namesText: 'Maya Rivera\nNoah Khan', ages: '13+' }))
  const row = await db.rosterClasses.findOne({}), kids = {}
  for (const one of await db.rosterIdentities.find({ role: 'student' }).toArray()) {
    // (the account under the id the roster gave it: createTrustedUser hands that on beside the call)
    await person(one.userId, { orgId: row.orgId, teams: [{ orgId: row.orgId, via: 'roster' }], classroom: { student: true, connectionId: row.connectionId, externalId: one.externalId } })
    kids[one.first] = { userId: one.userId, externalId: one.externalId }
  }
  const inClass = { orgId: row.orgId, projectId: row.projectId }
  await slate('mayas', kids.Maya.userId, inClass); await slate('noahs', kids.Noah.userId, inClass); await slate('wrote-on', TEACHER, inClass); await slate('kept', TEACHER, { ...inClass, revision: 1 })
  await db.slateEvents.insertOne({ _id: 'w1', slateId: 'wrote-on', actor: { userId: kids.Maya.userId } })
  await db.slateEvents.insertOne({ _id: 'k1', slateId: 'kept', actor: { userId: TEACHER } })
  await deck('Mayas essay', 'mayas', TEACHER); await deck('Mayas essay v2', 'mayas', TEACHER, { version: 2 }); await deck('Private title', 'mayas', KIM)
  await deck('Noahs plan', 'noahs', TEACHER); await deck('Lesson', 'wrote-on', TEACHER); await deck('Mine', 'kept', TEACHER)
  return { row, ...kids }
}

test('a student deleted: said before, each maker\'s once, a title only to who gave it; then they go, and a classmate\'s stay', async () => {
  const { row, Maya } = await classroom()
  const list = (await quiet(() => rosters.studentsOf(teacher, row.connectionId))).students
  assert.deepEqual(list.map((s) => [s.name, s.presentations]), [['Maya R.', { names: ['Mayas essay v2'], others: 1 }], ['Noah K.', { names: ['Noahs plan'], others: 0 }]])
  const listed = (await quiet(() => rosters.listClasses(TEACHER).catch(() => null)))
  assert.ok(!JSON.stringify([list, listed]).includes('Private title'))
  await quiet(() => rosters.deleteStudent(teacher, row.connectionId, Maya.externalId))
  assert.equal(await db.users.findOne({ _id: Maya.userId }), null)
  assert.deepEqual(await names(), ['Lesson', 'Mine', 'Noahs plan'])
  assert.equal(await played('mayas'), false)
})

test('one made from a slate the student has in the trash is said too', async () => {
  const { row, Noah } = await classroom()
  const moved = await db.slates.findOne({ _id: 'noahs' })
  await db.slates.deleteOne({ _id: 'noahs' }); await db.slateTrash.insertOne({ _id: 'noahs', shareId: 's-noahs', userId: Noah.userId, slate: moved })
  const noah = (await quiet(() => rosters.studentsOf(teacher, row.connectionId))).students.find((s) => s.name === 'Noah K.')
  assert.deepEqual([noah.slates, noah.presentations], [0, { names: ['Noahs plan'], others: 0 }])
})

test('a colleague\'s slate in the class that a student wrote on goes back to them: nothing made from it is said, and it stays', async () => {
  const { row, Maya } = await classroom()
  await slate('colleagues', KIM, { orgId: row.orgId, projectId: row.projectId })
  await db.slateEvents.insertOne({ _id: 'c1', slateId: 'colleagues', actor: { userId: Maya.userId } })
  await deck('Of a colleague', 'colleagues', TEACHER)
  const said = await quiet(() => rosters.classEnding(teacher, row._id))
  assert.ok(!said.presentations.names.includes('Of a colleague'))
  await quiet(() => rosters.endClass(teacher, { classId: row._id, name: said.name, key: said.key }))
  await db.rosterClasses.updateMany({}, { $set: { archivedAt: long() } }); await db.rosterIdentities.updateMany({ role: 'student' }, { $set: { archivedAt: long() } })
  await quiet(() => rosters.sweep())
  assert.ok(await db.slates.findOne({ _id: 'colleagues' }))
  assert.ok((await names()).includes('Of a colleague'))
})

test('a class ends: said before, asked again when one came since, and gone with the class; the teacher\'s own slate keeps its own', async () => {
  const { row } = await classroom()
  const before = await quiet(() => rosters.classEnding(teacher, row._id))
  assert.deepEqual(before.presentations, { names: ['Lesson', 'Mayas essay v2', 'Noahs plan'], others: 1 })
  await deck('One more', 'noahs', KIM)
  await assert.rejects(quiet(() => rosters.endClass(teacher, { classId: row._id, name: before.name, key: before.key })))
  const now = await quiet(() => rosters.classEnding(teacher, row._id))
  assert.equal(now.presentations.others, 2)
  await quiet(() => rosters.endClass(teacher, { classId: row._id, name: now.name, key: now.key }))
  assert.equal((await names()).length, 7, 'nothing goes on the day')
  await db.rosterClasses.updateMany({}, { $set: { archivedAt: long() } }); await db.rosterIdentities.updateMany({ role: 'student' }, { $set: { archivedAt: long() } })
  await quiet(() => rosters.sweep())
  assert.equal(await db.slates.findOne({ _id: 'mayas' }), null)
  // the teacher's own slate a student wrote on goes to their trash first, and its presentation waits there with it
  assert.deepEqual(await names(), ['Lesson', 'Mine'])
  await run(TEACHER, 'trash.purge', { shareId: 's-wrote-on' })
  assert.deepEqual(await names(), ['Mine'])
})
