// The versions Slatebox keeps by itself (server/slate-versions: auto.mjs while people work) and the ones it keeps before a restore (core.mjs, before.mjs), at the
// app's own doors and with its own save wiring: who reads them after a slate changed hands, and what goes with an account.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/slate-version-doors.test.mjs
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { keepTokens } from './token-rows.mjs'

meteor.Meteor.settings.public = { ...meteor.Meteor.settings.public }
const { settings } = meteor.Meteor
meteor.mock('server/exec/meteor', { createMeteorExec: () => ({}), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null })
const wallet = await import('../web/app/server/methods/wallet.js')
meteor.mock('server/methods/wallet', { ...wallet, refundBalance: async () => {} })
await import('../web/app/server/methods/slates.js')
await import('../web/app/server/methods/users.js')
await import('../web/app/server/methods/guest-handover.js')
const { slateSaveCore } = await import('../web/app/server/slate-save.js')
const { Accounts } = await import('meteor/accounts-base')
const { registry } = await import('../web/app/server/actions/mount.js')
const { BEFORE_LIMITS, beforeToDrop, createBeforeTrim } = await import('../web/app/server/slate-versions/before.mjs')
const { createEditReceipts, ENDING_MS } = await import('../web/app/server/edit-receipts.mjs')
const { SlateOperationRuns, SlateSnapshots } = await import('../web/app/imports/api/common/models.js')
const { db } = meteor
const note = (id, text = id) => ({ options: { id, text, xPos: 0, yPos: 0, width: 100, height: 60 }, relationships: { associations: [] } })
const slate = (id, nodes, more = {}) => ({ _id: id, shareId: `share-${id}`, userId: 'owner', sharingRevision: 1, revision: 1, nodes, options: { id, name: id, isPrivate: true }, ...more })
const as = (userId) => ({ userId, connection: { id: `conn-${userId}`, clientAddress: '127.0.0.1', httpHeaders: {} }, setUserId: async () => {} })
const save = async (slateId, nodes, userId = 'owner') => {
  await slateSaveCore.save({ slateId, actor: { kind: 'person', userId }, source: 'autosave', build: () => ({ set: { nodes } }) })
  await new Promise((resolve) => { setTimeout(resolve, 60) }) // (a version is kept beside the save, which waits for none)
}
const rows = (query = {}) => db.slateSnapshots.find(query).toArray()
const panel = (userId, slateId, more = {}) => meteor.call('slates.getSnapshots', as(userId), { slateId, skip: 0, limit: 10, ...more })
const texts = (row) => JSON.parse(row.snapshot).nodes.map((one) => one.options.text)

const agent = { kind: 'agent', userId: 'owner', tokenId: 't1', tokenName: 'Claude', scopes: ['slates:read', 'slates:write'] }
const ask = (action, input) => registry.run(agent, action, input, { confirm: true }).then(({ body }) => body, (error) => ({ status: error.status, code: error.code, message: error.message }))
const undos = (slateId, nodes, _id = `undo-${slateId}`) => db.slateSnapshots.insertOne({ _id, slateId, userId: 'owner', created: new Date(), snapshot: JSON.stringify({ options: { id: slateId, name: 'Then' }, nodes }) })
const runs = () => db.slateOperationRuns.find({}).toArray()

beforeEach(async () => {
  delete settings.slateVersions // (as a server is that says nothing of it)
  delete settings.public.slateVersions
  meteor.resetDb()
  await db.users.insertMany(['owner', 'other'].map((_id) => ({ _id, emails: [{ address: `${_id}@x.example`, verified: true }], profile: { firstName: _id } })))
  await keepTokens(db, agent)
})

const back = (userId, slateId, versionId) => registry.run({ kind: 'person', userId, tokenId: null, tokenName: null, scopes: ['slates:read', 'slates:write'] }, 'versions.restore', { shareId: `share-${slateId}`, versionId }, { confirm: true })
// (its own slate in each of these: a server looks after one once in ten minutes)
test('a student who restores keeps what stood there for themselves, and is told of nothing Slatebox kept', async () => {
  await db.organizations.insertOne({ _id: 'school', name: 'School' })
  await db.users.insertMany([{ _id: 'teacher', orgId: 'school', isOrgOwner: true, teams: [{ orgId: 'school', owner: true, via: 'invite' }] },
    // (with an account of their own, in the teacher's class)
    { _id: 'pupil', orgId: 'own', teams: [{ orgId: 'own', owner: true, via: 'invite' }, { orgId: 'school', owner: false, via: 'invite', role: 'student' }] }])
  await db.projects.insertOne({ _id: 'class', orgId: 'school', ownerId: 'teacher', userId: 'teacher', rootId: 'class', ancestors: [], roster: { connectionId: 'c' } })
  await db.slates.insertOne(slate('lesson', [note('a'), note('b')], { userId: 'pupil', projectId: 'class', orgId: 'school' }))
  await save('lesson', [note('a', 'x'), note('b')], 'pupil')
  await db.slateSnapshots.insertOne({ _id: 'then', slateId: 'lesson', userId: 'pupil', created: new Date(), snapshot: JSON.stringify({ options: {}, nodes: [note('a', 'then'), note('b')] }) })
  await back('pupil', 'lesson', 'then')
  const seen = async (userId) => { const { snaps, emptied } = await panel(userId, 'lesson'); for (const row of snaps) for (const key of ['ownerId', 'projectId', 'print']) assert.equal(key in row, false, key); return [emptied, snaps.map((row) => row.kept ?? 'undo').sort()] }
  assert.deepEqual(await seen('pupil'), [false, ['before', 'undo']])
  assert.deepEqual(await seen('teacher'), [true, ['auto']])
})

test('an account deleted: the versions of what was its slate go too, also of one somebody else has now', async () => {
  await db.slates.insertMany([slate('mine', [note('a', 'my words')]), slate('passed', [note('a', 'my words')]), slate('theirs', [note('a')], { userId: 'other' })])
  for (const id of ['mine', 'passed', 'theirs']) await save(id, [note('a', 'x')])
  await db.slates.updateOne({ _id: 'passed' }, { $set: { userId: 'other' } })
  assert.equal((await rows()).length, 3)
  assert.equal((await panel('other', 'passed')).count, 0)
  assert.equal(await meteor.call('users.delete', as('owner')), true)
  assert.deepEqual((await rows()).map((row) => row.slateId), ['theirs'])
})

test('a guest signs in to an account: the versions of their slates come with them', async () => {
  await db.users.updateOne({ _id: 'owner' }, { $set: { isAnonymous: false } })
  await db.users.insertOne({ _id: 'guest', isAnonymous: true, services: { resume: { loginTokens: [{ hashedToken: Accounts._hashLoginToken('token') }] } } })
  await db.slates.insertOne(slate('visit', [note('a', 'made as a guest')], { userId: 'guest' }))
  await save('visit', [note('a', 'x')], 'guest')
  assert.equal((await rows({ ownerId: 'guest' })).length, 1)
  await meteor.call('users.handOverGuest', as('owner'), 'token', 'guest')
  const { snaps } = await panel('owner', 'visit')
  assert.deepEqual(snaps.map(texts), [['made as a guest']])
})

// ---- the switch (settings.slateVersions.on) ----
for (const [i, off] of [{ on: false }, false].entries()) test(`turned off (${JSON.stringify(off)}): saves keep nothing, and a restore what stood there`, async () => {
  settings.slateVersions = off
  const id = `off-${i}`
  await db.slates.insertOne(slate(id, [note('a', 'first')]))
  await save(id, [note('a', 'second')])
  assert.deepEqual(await rows(), [])
  await undos(id, [note('a', 'then')])
  assert.equal((await ask('versions.restore', { shareId: `share-${id}`, versionId: `undo-${id}` })).ok, true)
  assert.deepEqual((await rows()).map((row) => row.kept ?? 'undo').sort(), ['before', 'undo'])
  assert.deepEqual((await db.slates.findOne({ _id: id })).nodes.map((one) => one.options.text), ['then'])
})

test('with nothing said in the settings a save keeps the slate as it was, and a restore what stood there', async () => {
  await db.slates.insertOne(slate('on', [note('a', 'first')]))
  await save('on', [note('a', 'second')])
  await undos('on', [note('a', 'then')])
  await ask('versions.restore', { shareId: 'share-on', versionId: 'undo-on' })
  assert.deepEqual((await rows()).map((row) => [row.kept ?? 'undo', ...texts(row)]).sort(), [['auto', 'first'], ['before', 'second'], ['undo', 'then']])
})

// ---- what an agent's restore replaced ----
test('what an agent\'s restore replaced stays three days in its receipt, and in that of its undo', async () => {
  await db.slates.insertOne(slate('gone', [note('a'), note('b'), note('secret', 'SALARY of Ben')]))
  await undos('gone', [note('a'), note('b'), note('old', 'OLDER WORDS')])
  const before = Date.now()
  assert.equal((await ask('versions.restore', { shareId: 'share-gone', versionId: 'undo-gone' })).ok, true)
  assert.equal((await ask('slates.undo', { shareId: 'share-gone' })).ok, true)
  assert.deepEqual((await db.slates.findOne({ _id: 'gone' })).nodes.map((one) => one.options.id).sort(), ['a', 'b', 'secret'])
  const [made, ...undone] = await runs()
  assert.ok(undone.length)
  assert.ok(made.wordsUntil.valueOf() >= before + 3 * 86_400_000 && made.wordsUntil.valueOf() <= Date.now() + 3 * 86_400_000, `${made.wordsUntil}`)
  for (const run of undone) assert.equal(run.wordsUntil.valueOf(), made.wordsUntil.valueOf(), 'an undo holds the same words, and no longer')
  // (then only ids and numbers stay: server/edit-receipts.mjs)
  await db.slateSnapshots.deleteMany({})
  await createEditReceipts({ runs: SlateOperationRuns.rawCollection(), now: () => made.wordsUntil.valueOf() + ENDING_MS }).sweep()
  assert.deepEqual([JSON.stringify(await runs()).includes('OLDER'), JSON.stringify(await runs()).includes('SALARY')], [false, false])
})

// ---- limits ----
const firstWord = (row) => texts(row)[0].split(' ')[0]
const standing = async (slateId) => (await db.slateSnapshots.find({ slateId, kept: 'before' }).sort({ created: 1 }).toArray())
const SECOND = 1000
const MIN = 60 * SECOND
const DAY = 1440 * MIN
// what stood on a slate at each restore, at made-up times: keep(at, words, whose)
const tries = async (slateId, fill = '') => {
  const of = slate(slateId, [note('a')])
  await db.slates.insertOne(of)
  const trim = createBeforeTrim({ snapshots: SlateSnapshots.rawCollection(), kept: 'before' })
  let made = 0
  return {
    keep: async (at, text, userId = 'owner') => {
      const snapshot = JSON.stringify({ options: {}, nodes: [note('a', `${text}${fill}`)] })
      await db.slateSnapshots.insertOne({ _id: `${slateId}-${made += 1}`, slateId, userId, kept: 'before', snapshot, bytes: snapshot.length, created: new Date(1_800_000_000_000 + at) })
      await trim(of)
    },
    left: async () => (await standing(slateId)).map(firstWord),
  }
}

test('one version after the other put back: what stood there first stays, and the newest, however many', async () => {
  await db.slates.insertOne(slate('tries', [note('a', 'an hour of work')]))
  for (const name of ['A', 'B', 'C', 'D', 'E']) await undos('tries', [note('a', name)], `undo-${name}`)
  for (const name of ['A', 'B', 'C', 'D', 'E']) { assert.equal((await ask('versions.restore', { shareId: 'share-tries', versionId: `undo-${name}` })).ok, true); await new Promise((resolve) => { setTimeout(resolve, 3) }) }
  const seen = (await standing('tries')).map((row) => texts(row)[0])
  assert.deepEqual([seen.length, seen[0], seen.at(-1)], [3, 'an hour of work', 'D'])
})

test('of those between, the one goes that came soonest after another: work done since stays, tries go', async () => {
  const { keep, left } = await tries('days')
  await keep(0, 'Monday')
  for (const [i, text] of ['Tuesday', 'A', 'B', 'C', 'D'].entries()) await keep(DAY + i * 5 * SECOND, text)
  assert.deepEqual(await left(), ['Monday', 'Tuesday', 'D'])
  // (the owner's first an hour before)
  const hour = await tries('hour')
  await hour.keep(0, 'owner')
  for (const [i, text] of ['since', 'A', 'B'].entries()) await hour.keep(60 * MIN + i * 5 * SECOND, text)
  assert.deepEqual(await hour.left(), ['owner', 'since', 'B'])
})

test('they are counted for each person whose they are: a pupil who restores takes none of the teacher\'s away', async () => {
  const { keep } = await tries('two')
  await keep(0, 'teacher')
  for (const [i, text] of ['one', 'two', 'three', 'four'].entries()) await keep((i + 1) * 5 * SECOND, text, 'pupil')
  await keep(MIN, 'more', 'another')
  const seen = (await standing('two')).map((row) => [row.userId, firstWord(row)])
  assert.deepEqual([seen.length, seen[0], seen[1], seen.at(-2), seen.at(-1)], [5, ['owner', 'teacher'], ['pupil', 'one'], ['pupil', 'four'], ['another', 'more']])
})

test('too much text together: those from the middle go, whoever they are of, soonest after another first, and no one\'s first or newest', async () => {
  const { keep, left } = await tries('large', ` ${'x'.repeat(Math.ceil(BEFORE_LIMITS.bytes / 6))}`)
  for (const [at, text] of [[0, 't1'], [40, 't2'], [80, 't3']]) await keep(at * MIN, text)
  for (const [at, text] of [[90, 'p1'], [91, 'p2']]) await keep(at * MIN, text, 'pupil')
  assert.deepEqual(await left(), ['t1', 't2', 't3', 'p1', 'p2'])
  await keep(95 * MIN, 'p3', 'pupil')
  assert.deepEqual(await left(), ['t1', 't2', 't3', 'p1', 'p3'], 'the pupil\'s came a minute after, the teacher\'s forty')
  await keep(96 * MIN, 'q1', 'another')
  assert.deepEqual(await left(), ['t1', 't3', 'p1', 'p3', 'q1'])
  await keep(97 * MIN, 'q2', 'another')
  assert.deepEqual(await left(), ['t1', 't3', 'p1', 'p3', 'q1', 'q2'], 'only firsts and newest: all stay')
})

test('a whole class on one large slate: past the outer bound the oldest go, whoever\'s, but never the newest of all nor the owner\'s first', async () => {
  const { keep, left } = await tries('class', ` ${'x'.repeat(9_900_000)}`)
  await keep(0, 'p0', 'p0')
  await keep(MIN, 'owner1'); await keep(2 * MIN, 'owner2')
  for (const i of [1, 2, 3]) await keep((2 + i) * MIN, `p${i}`, `p${i}`)
  assert.deepEqual(await left(), ['p0', 'owner1', 'owner2', 'p1', 'p2', 'p3'], 'within it all stay')
  await keep(6 * MIN, 'p4', 'p4')
  assert.deepEqual(await left(), ['owner1', 'owner2', 'p1', 'p2', 'p3', 'p4'])
  await keep(7 * MIN, 'p5', 'p5'); await keep(8 * MIN, 'p6', 'p6')
  assert.deepEqual(await left(), ['owner1', 'p2', 'p3', 'p4', 'p5', 'p6'], 'the owner\'s newest goes as anybody\'s')
  assert.ok((await standing('class')).reduce((sum, row) => sum + row.bytes, 0) <= 60_000_000)
  // (a slate whose owner sees their own alone: their first counts the same)
  const row = (_id, userId, at) => ({ _id, userId, bytes: 25_000_000, created: at })
  assert.deepEqual(beforeToDrop([row('mine', 'pupil', 1), row('b', 'x', 0), row('c', 'y', 3), row('d', 'z', 4)], 'pupil'), ['b', 'c'])
  assert.deepEqual(beforeToDrop([1, 2].map((at) => ({ ...row(`${at}`, 'pupil', at), bytes: 40_000_000 })), 'pupil'), [], 'those two stay')
})

test('the list of versions comes a page at a time, whatever is asked', async () => {
  await db.slates.insertOne(slate('list', [note('a')]))
  await db.slateSnapshots.insertMany(Array.from({ length: 30 }, (_, i) => ({ _id: `l${i}`, slateId: 'list', userId: 'owner', created: new Date(1000 + i), snapshot: '{"options":{},"nodes":[]}' })))
  const ids = async (more) => { const { snaps, count } = await meteor.call('slates.getSnapshots', as('owner'), { slateId: 'list', ...more }); assert.equal(count, 30); return snaps.map(({ _id }) => _id) }
  const newest = Array.from({ length: 10 }, (_, i) => `l${29 - i}`)
  for (const more of [{}, { limit: 1000 }, { limit: 0 }, { skip: 0, limit: 10 }, { skip: -5 }]) assert.deepEqual(await ids(more), newest, JSON.stringify(more))
  assert.deepEqual(await ids({ skip: 28, limit: 4 }), ['l1', 'l0'])
  for (const more of [{ limit: '4' }, { limit: { $gt: 0 } }, { skip: 1.5 }]) await assert.rejects(ids(more), JSON.stringify(more))
})
