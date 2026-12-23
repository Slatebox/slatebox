// What is open on a slate when no notice of a change arrives, and when the database does not answer: the regular pass
// (web/app/server/link-protection/regular-pass.mjs) and the recheck (live-recheck.mjs) on the real sharing rules, with the in-memory database (scripts/meteor-stubs.mjs). Its observers are told of a change only by
// meteor.observed(), so without it every notice is lost.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/live-recheck-pass.test.mjs
import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
meteor.mock('server/exec/meteor', { createMeteorExec: () => ({ service: {} }), execLimits: () => ({}), ensureExecCollections() {} }) // the sealed runner is not needed either
const { ANSWER_MS, ASK_AGAIN_MS } = await import('../web/app/server/link-protection/live-recheck.mjs')
const { followViewer, keepProjectOpen, keepSlateEditing, keepSlateManaged, keepSlateReadable } = await import('../web/app/server/link-protection/live-recheck-meteor.js')
const { regularPass } = await import('../web/app/server/link-protection/regular-pass-meteor.js')
const { projectAccess } = await import('../web/app/server/projects/access-meteor.js')
const { canReadTalk, findSlate } = await import('../web/app/server/common/slate-access.js')
const { VIEWER_FIELDS } = await import('../web/app/server/common/slate-people.mjs')
const { setRecipeHooks } = await import('../web/app/server/recipes-hooks.mjs')
const { db, Meteor } = meteor

const wait = (ms) => new Promise((done) => { setTimeout(done, ms) })
const now = Date.now
let ahead = 0
// the waits of the code under test, this many times shorter
const later = Meteor.setTimeout
let faster = 1
Meteor.setTimeout = (fn, ms) => later(fn, ms / faster)
const halfMinute = async () => { ahead += 31_000; await regularPass.look(); await wait(60) }

beforeEach(async () => {
  Date.now = () => now() + ahead
  meteor.resetDb()
  await db.users.insertMany([{ _id: 'owner', orgId: 'team1' }, { _id: 'ben', orgId: 'team1' }, { _id: 'cat', orgId: 'team1' }])
})
afterEach(() => { Date.now = now; faster = 1; setRecipeHooks({ publicView: async () => null }); meteor.resetDb() })

/** A private slate ben may read: named on it, or by its project (a class's, with roster). → how each takes that away */
async function slate({ project = null } = {}) {
  await db.slates.insertOne({ _id: 'S', shareId: 'share', userId: 'owner', orgId: 'team1', ...(project && { projectId: 'D' }), sharingRevision: 1, nodes: [], options: { name: 'Plan', isPrivate: true } })
  if (project) {
    await db.projects.insertOne({ _id: 'D', rootId: 'D', parentId: null, ownerId: 'owner', orgId: 'team1', name: 'Plans', sharingRevision: 0, ...project })
    await db.projectAccess.insertOne({ _id: 'g', projectId: 'D', kind: 'user', userId: 'ben', role: 'viewer', orgId: null })
    return () => db.projectAccess.deleteOne({ _id: 'g' })
  }
  await db.slateAccess.insertOne({ _id: 'g', slateId: 'S', type: 'private', userId: 'ben', owningUserId: 'owner', slateAccessPermissionId: 'EDIT', accessKey: 'k' })
  return () => db.slateAccess.deleteOne({ _id: 'g' })
}

/** Something open on the slate for this person. → { ended, stop } */
async function open(userId, options) {
  const one = { ended: 0, stops: [] }
  await keepSlateReadable({ userId, stop: () => { one.ended += 1 }, onStop: (fn) => one.stops.push(fn) }, await findSlate({ slateId: 'S' }), options)
  await wait(20 + 300 / faster) // the pass reads what opened together, a moment later
  assert.equal(one.ended, 0, 'open to begin with')
  one.stop = () => one.stops.forEach((fn) => fn())
  return one
}

for (const [where, options] of [['named on it', {}], ['in a project', { project: {} }], ['in a class', { project: { roster: { classId: 'c' } } }]]) {
  test(`taken off a slate, ${where}, and no notice came: over at the next pass`, async () => {
    const before = regularPass.size()
    const off = await slate(options)
    const [ben, owner] = [await open('ben'), await open('owner')]
    assert.equal(regularPass.size(), before + 2)
    await halfMinute()
    assert.deepEqual([ben.ended, owner.ended], [0, 0], 'nothing changed')
    await off()
    await halfMinute()
    assert.deepEqual([ben.ended, owner.ended], [1, 0])
    owner.stop()
    assert.equal(regularPass.size(), before)
  })
}

test('a slate given to someone else, and no notice came: over for who had it', async () => {
  await slate()
  const [owner, ben] = [await open('owner'), await open('ben')]
  await db.slates.updateOne({ _id: 'S' }, { $set: { userId: 'cat' } })
  await halfMinute()
  assert.deepEqual([owner.ended, ben.ended], [1, 0])
  ben.stop()
})

// the slate goes to the trash and comes back as trash/core.mjs does it
const toTrash = async () => { await db.slateTrash.insertOne({ _id: 'S', userId: (await db.slates.findOne({ _id: 'S' })).userId, shareId: 'share' }); await db.slates.deleteOne({ _id: 'S' }) }
const restored = async (project = null) => {
  const { userId } = await db.slateTrash.findOne({ _id: 'S' })
  await db.slateTrash.deleteOne({ _id: 'S' })
  await db.slates.insertOne({ _id: 'S', shareId: 'share', userId, orgId: 'team1', projectId: project, sharingRevision: 2, nodes: [], options: { name: 'Plan', isPrivate: true } })
}
/** All that a slate's owner may have open there: what they read, by a right of their own, as an editor, and the Share window. */
async function openAll(userId) {
  const parts = { reads: (sub, slate) => keepSlateReadable(sub, slate), talk: (sub, slate) => keepSlateReadable(sub, slate, { inPage: true, may: canReadTalk }), edits: (sub, slate) => keepSlateEditing(sub, slate, true), share: (sub, slate) => keepSlateManaged(sub, slate._id) }
  const ended = []
  const stops = []
  for (const [name, keep] of Object.entries(parts)) await keep({ userId, stop: () => ended.push(name), onStop: (fn) => stops.push(fn) }, await findSlate({ slateId: 'S' }))
  await wait(320)
  assert.deepEqual(ended, [], 'open to begin with')
  return { ended, stop: () => stops.forEach((fn) => fn()) }
}

test('a slate in the trash: its owner keeps all they have open there and after it is restored; everyone else is out at once', async () => {
  await slate()
  const [owner, ben] = [await openAll('owner'), await open('ben')]
  await toTrash()
  await meteor.observed()
  assert.deepEqual([owner.ended, ben.ended], [[], 1])
  await halfMinute()
  await restored()
  await meteor.observed()
  await halfMinute()
  assert.deepEqual(owner.ended, [])
  // it is followed again as before: given to someone else, all of it is over at once
  await db.slates.updateOne({ _id: 'S' }, { $set: { userId: 'cat' } })
  await meteor.observed()
  assert.deepEqual(owner.ended.sort(), ['edits', 'reads', 'share', 'talk'])
  assert.equal(meteor.watches(), 0)
})

test('a slate in the trash, taken by someone else or deleted for good: over for who had it at the next pass, and at once for a new question', async () => {
  for (const happens of [() => db.slateTrash.updateOne({ _id: 'S' }, { $set: { userId: 'cat' } }), () => db.slateTrash.deleteOne({ _id: 'S' })]) {
    meteor.resetDb()
    await slate()
    const owner = await openAll('owner')
    await toTrash()
    await halfMinute()
    assert.deepEqual(owner.ended, [])
    await happens()
    await halfMinute()
    assert.deepEqual(owner.ended.sort(), ['edits', 'reads', 'share', 'talk'])
  }
})

test('how the person came travels with every question, and each way is a question of its own', async () => {
  await slate({ project: {} })
  const asked = []
  const may = async (userId, record, how) => { asked.push(how); return how.projectKey !== 'old' }
  let old = 0
  const stops = []
  const page = (stop) => ({ userId: 'ben', stop, onStop: (fn) => stops.push(fn) })
  const S = await findSlate({ slateId: 'S' })
  await keepSlateReadable(page(() => {}), S, { may, projectKey: 'key', inPage: true })
  await keepSlateReadable(page(() => {}), S, { may, projectKey: 'key', inPage: true })
  assert.deepEqual(asked.splice(0), [{ projectKey: 'key', inPage: true }], 'the same question is asked once')
  await keepSlateReadable(page(() => {}), S, { may, projectKey: 'key' })
  await keepSlateReadable(page(() => {}), S, { may, inPage: true })
  await keepSlateReadable(page(() => { old += 1 }), S, { may, projectKey: 'old' })
  assert.deepEqual(asked.splice(0), [{ projectKey: 'key', inPage: false }, { projectKey: null, inPage: true }, { projectKey: 'old', inPage: false }])
  assert.equal(old, 1, 'one key\'s answer is not another\'s')
  // a right by another name is another question, and one made for each feed is asked for all when it says so
  const made = (says) => async () => { asked.push(says); return true }
  await keepSlateReadable(page(() => {}), S, { may: made('a'), name: 'opens share' })
  await keepSlateReadable(page(() => {}), S, { may: made('b'), name: 'opens share' })
  await keepSlateReadable(page(() => {}), S, { may: made('c') })
  await keepSlateReadable(page(() => {}), S, { may: made('d') })
  assert.deepEqual(asked, ['a', 'c', 'd'])
  stops.forEach((fn) => fn())
  assert.equal(meteor.watches(), 0)
})

test('an option the recheck does not know is an error, never left out', async () => {
  await slate()
  const S = await findSlate({ slateId: 'S' })
  const sub = { userId: 'ben', stop() {}, onStop() {} }
  for (const [keep, name] of [[() => keepSlateReadable(sub, S, { mayRead: canReadTalk }), /mayRead/], [() => keepSlateReadable(sub, null, { key: 'k' }), /key/], [() => keepSlateEditing(sub, S, true, { linkKey: 'k' }), /linkKey/]]) await assert.rejects(keep(), (error) => error instanceof TypeError && name.test(error.message))
})

test('what is open of a project ends at the next pass too', async () => {
  await slate({ project: {} })
  const one = { ended: 0, stops: [] }
  await keepProjectOpen({ userId: 'ben', stop: () => { one.ended += 1 }, onStop: (fn) => one.stops.push(fn) }, 'D', () => projectAccess.roleFor({ _id: 'ben' }, 'D'))
  await halfMinute()
  assert.equal(one.ended, 0)
  await db.projectAccess.deleteOne({ _id: 'g' })
  await halfMinute()
  assert.equal(one.ended, 1)
})

test('a drawing its recipe opens to anyone with the link: over at the next pass once the recipe closes it, whoever else had let them in', async () => {
  const off = await slate({ project: {} })
  let opens = true
  setRecipeHooks({ publicView: async () => (opens ? { repo: 'r' } : null) })
  const [visitor, ben, own] = [await open(null, { architectureLink: true }), await open('ben', { architectureLink: true }), await open('owner', { architectureLink: true })]
  await halfMinute()
  assert.deepEqual([visitor.ended, ben.ended], [0, 0])
  // ben is taken off the project while the link is open: he stays by the link alone
  await off()
  await halfMinute()
  assert.equal(ben.ended, 0)
  opens = false
  await halfMinute()
  assert.deepEqual([visitor.ended, ben.ended, own.ended], [1, 1, 0])
  own.stop()
})

const COLLECTIONS = ['slates', 'slateAccess', 'users', 'permissions', 'projects', 'projectAccess', 'rosterIdentities', 'rosterClasses']
test('the database does not answer for a moment after a change: what they may still read stays, and what they may not ends', async (t) => {
  const kept = COLLECTIONS.flatMap((name) => ['find', 'findOne'].map((read) => [name, read, db[name][read]]))
  const back = () => { for (const [name, read, fn] of kept) db[name][read] = fn }
  t.after(back)
  faster = 10
  for (const name of COLLECTIONS) {
    meteor.resetDb()
    await db.users.insertMany([{ _id: 'owner', orgId: 'team1' }, { _id: 'ben', orgId: 'team1' }, { _id: 'cat', orgId: 'team1' }])
    await slate({ project: {} })
    await db.slateAccess.insertOne({ _id: 'c', slateId: 'S', type: 'private', userId: 'cat', owningUserId: 'owner', slateAccessPermissionId: 'EDIT', accessKey: 'k2' })
    const [ben, cat] = [await open('ben'), await open('cat')]
    await db.slateAccess.deleteOne({ _id: 'c' })
    await db.slates.updateOne({ _id: 'S' }, { $inc: { sharingRevision: 1 } })
    // the notice arrives, and then nothing can be read there
    let asked = 0
    const looked = meteor.observed(0)
    for (const read of ['find', 'findOne']) db[name][read] = () => { asked += 1; throw new Error('the database is away') }
    await looked.catch(() => {})
    await wait(60)
    assert.ok(asked > 0 || name.startsWith('roster') || name === 'permissions', `${name} is read`)
    assert.equal(ben.ended, 0, name)
    back()
    await wait(ASK_AGAIN_MS / faster + 200)
    assert.deepEqual([ben.ended, cat.ended], [0, 1], name)
    ben.stop()
  }
})

test('who someone is, read twice: the answer that comes back late does not take the place of the later one', async () => {
  await slate()
  faster = 50
  const told = []
  const one = { userId: 'ben', stops: [], stop() {}, onStop: (fn) => one.stops.push(fn) }
  await followViewer(one, { _id: 'S' }, (viewer) => told.push(viewer.orgId))
  const { findOneAsync } = Meteor.users
  const reads = []
  Meteor.users.findOneAsync = async (...args) => {
    const was = await findOneAsync.apply(Meteor.users, args)
    // the first account read for this list only
    if (!reads.length && Object.keys(args[1].fields).join() === Object.keys(VIEWER_FIELDS).join()) await new Promise((resolve) => { reads.push(resolve) })
    return was
  }
  await db.slates.updateOne({ _id: 'S' }, { $inc: { sharingRevision: 1 } })
  await meteor.observed()
  assert.equal(reads.length, 1)
  await db.users.updateOne({ _id: 'ben' }, { $set: { orgId: 'team2' } })
  await wait((ANSWER_MS + ASK_AGAIN_MS) / faster + 200)
  assert.equal(told.at(-1), 'team2')
  const count = told.length
  reads[0]()
  await wait(50)
  assert.equal(told.length, count)
  Meteor.users.findOneAsync = findOneAsync
  one.stops.forEach((fn) => fn())
})
