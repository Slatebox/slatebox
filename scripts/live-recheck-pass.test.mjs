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
const { followViewer, keepProjectList, keepProjectOpen, keepSlateEditing, keepSlateManaged, keepSlateReadable, keepTeamOpen } = await import('../web/app/server/link-protection/live-recheck-meteor.js')
const { regularPass } = await import('../web/app/server/link-protection/regular-pass-meteor.js')
const { projectAccess } = await import('../web/app/server/projects/access-meteor.js')
const { canReadTalk, findSlate } = await import('../web/app/server/common/slate-access.js')
const { VIEWER_FIELDS } = await import('../web/app/server/common/slate-people.mjs')
const { default: AuthManager } = await import('../web/app/imports/api/common/AuthManager.js')
const { default: CONSTANTS } = await import('../web/app/imports/api/common/constants.js')
const { endTeamRoles } = await import('../web/app/server/teams/end-roles-meteor.js')
const { createProjectsApi } = await import('../web/app/server/projects/api.mjs')
const { recipeHooks, setRecipeHooks } = await import('../web/app/server/recipes-hooks.mjs')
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

test('a team\'s people, opened later than the team, are asked about at the next pass', async () => {
  const sees = CONSTANTS.claims.canViewUsers._id
  const ended = []
  const stops = []
  const keep = (name, options) => keepTeamOpen({ userId: 'ben', stop: () => ended.push(name), onStop: (fn) => stops.push(fn) }, 'team1', options)
  await keep('the team')
  await halfMinute()
  await db.permissions.insertOne({ _id: 'role', userId: 'ben', orgId: 'team1', claimId: sees })
  await keep('its people', { name: 'sees its people', right: (userId, orgId) => AuthManager.userHasClaim(userId, [sees], undefined, { inTeam: orgId }) })
  assert.deepEqual(ended, [])
  await endTeamRoles({ userId: 'ben', orgId: 'team1', claimId: sees })
  await halfMinute()
  assert.deepEqual(ended, ['its people'])
  stops.forEach((fn) => fn())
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

test('its recipe cannot be read for a moment: a drawing open by the link stays, and nothing opens on it', async (t) => {
  t.mock.method(console, 'warn', () => {}) // a door says so in the log
  await slate({ project: {} })
  faster = 10
  let opens = async () => ({ repo: 'r' })
  setRecipeHooks({ publicView: () => opens() })
  const visitor = await open(null, { architectureLink: true })
  opens = async () => { throw new Error('the database is away') }
  await halfMinute()
  assert.equal(visitor.ended, 0)
  assert.equal(await recipeHooks.publicView({ _id: 'S', projectId: 'D' }), null, 'a door: a no')
  opens = async () => ({ repo: 'r' })
  await wait(ASK_AGAIN_MS / faster + 200)
  assert.equal(visitor.ended, 0)
  opens = async () => null
  await halfMinute()
  assert.equal(visitor.ended, 1)
  opens = async () => { throw new Error('the database is away') }
  const none = { ended: 0 }
  await keepSlateReadable({ userId: null, stop: () => { none.ended += 1 }, onStop() {} }, await findSlate({ slateId: 'S' }), { architectureLink: true })
  assert.equal(none.ended, 1, 'nothing opens')
})

/** People with projects of their own, each with the list of them and two of them open, as pages have. → what is open */
async function pages(people, projects) {
  const api = createProjectsApi({ stores: { users: db.users, projects: db.projects }, access: projectAccess, driveTree: async () => [] })
  const all = []
  const sub = (userId) => { const one = { userId, ended: 0, stops: [], stop: () => { one.ended += 1 }, onStop: (fn) => one.stops.push(fn) }; all.push(one); return one }
  for (let i = 0; i < people; i += 1) {
    const [userId, ids] = [`p${i}`, Array.from({ length: projects }, (_, k) => `p${i}-${k}`)]
    await db.users.insertOne({ _id: userId, orgId: null, teams: [] })
    await db.projects.insertMany(ids.map((_id) => ({ _id, rootId: _id, parentId: null, ownerId: userId, orgId: null, sharingRevision: 0 })))
    const list = async () => { const now = new Set(await projectAccess.readableDriveIds({ _id: userId })); return ids.every((id) => now.has(id)) }
    await Promise.all([
      keepProjectList(sub(userId), 'all', ids, list),
      keepProjectList(sub(userId), 'live', ids, async () => (await Promise.all(ids.map((id) => api.roleFor(userId, id)))).every(Boolean)),
      ...ids.slice(0, 2).map((id) => keepProjectOpen(sub(userId), id, () => api.roleFor(userId, id))),
    ])
  }
  assert.ok(all.every((one) => !one.ended))
  return { all, over: () => all.filter((one) => one.ended).map((one) => one.userId), leave: () => all.forEach((one) => one.stops.forEach((fn) => fn())) }
}
const EVERY = ['slates', 'slateAccess', 'users', 'permissions', 'projects', 'projectAccess', 'rosterIdentities', 'rosterClasses', 'rosterConnections', 'organizations', 'guestViews']
/** Every read of the database goes through on(collection) from now on. → the way back */
function reads(on) {
  const kept = EVERY.flatMap((name) => ['find', 'findOne'].map((read) => [name, read, db[name][read]]))
  for (const [name, read, fn] of kept) db[name][read] = (...args) => { on(name); return fn.apply(db[name], args) }
  return () => { for (const [name, read, fn] of kept) db[name][read] = fn }
}

test('a quiet pass over sixty pages with fifteen projects each is a few reads, and a change costs what it changed', async (t) => {
  const open = await pages(60, 15)
  const seen = []
  const back = reads((name) => seen.push(name))
  t.after(back)
  for (let i = 0; i < 2; i += 1) {
    seen.length = 0
    await halfMinute()
    assert.ok(seen.length > 0 && seen.length <= 8, `${seen.length} reads: ${seen}`)
  }
  // one project given away, and no notice of it comes: its own page is asked, and is over
  await db.projects.updateOne({ _id: 'p7-3' }, { $set: { ownerId: 'cat' } })
  seen.length = 0
  await halfMinute()
  assert.deepEqual(open.over(), ['p7', 'p7'], 'both lists; the two projects open beside them are still theirs')
  assert.ok(seen.length <= 60, `${seen.length} reads`)
  await db.projects.updateOne({ _id: 'p8-0' }, { $set: { ownerId: 'cat' } })
  await halfMinute()
  assert.deepEqual(open.over(), ['p7', 'p7', 'p8', 'p8', 'p8'])
  open.leave()
})

test('the database is away for 50, 75 and 195 seconds: every page keeps what it has, and what changed meanwhile ends after', async (t) => {
  t.mock.method(console, 'warn', () => {})
  let back = () => {}
  t.after(() => back())
  await slate({ project: {} })
  const reader = await open('ben')
  const lists = await pages(6, 5)
  let gone = 0
  for (const seconds of [50, 75, 195]) {
    // no read is answered, or each fails
    back = reads(() => { throw new Error('the database is away') })
    for (let at = 0; at < seconds; at += 30) await halfMinute()
    back()
    assert.equal(lists.over().length, gone, `${seconds} s`)
    await db.projects.updateOne({ _id: `p${gone / 3}-1` }, { $set: { ownerId: 'cat' } })
    await halfMinute()
    gone += 3
    assert.equal(lists.over().length, gone)
    assert.equal(reader.ended, 0)
  }
  assert.deepEqual([...new Set(lists.over())], ['p0', 'p1', 'p2'])
  lists.leave()
  reader.stop()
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
  const { findOne } = db.users // (the driver's read: common/known-read.js)
  const reads = []
  db.users.findOne = async (...args) => {
    const was = await findOne(...args)
    // the first account read for this list only
    if (!reads.length && Object.keys(args[1]?.projection ?? {}).join() === Object.keys(VIEWER_FIELDS).join()) await new Promise((resolve) => { reads.push(resolve) })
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
  db.users.findOne = findOne
  one.stops.forEach((fn) => fn())
})
