// A slate deleted for good stays deleted (2026-12-20). A save from a page still open when the slate went (an autosave,
// an offline save arriving late, a first save racing the delete) used to make the slate again: saveNativeSlate took an
// id it could not find as a new slate. Seen on TEST: a slate deleted with a removed teammate answered slates.open again.
// Now every path that deletes a slate for good records its id and share id first (server/deleted-slates), and a first
// save, opening its address and the workshop creators refuse them.
// Run: node --import ./scripts/one-engine.mjs --test --test-concurrency=1 scripts/deleted-slates.test.mjs
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import test from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { memoryCollection, runOnce } from './sharing-test-stores.mjs'
import { createDeletedSlates, DELETED_SLATE_DAYS, DELETED_SLATE_TTL_SECONDS } from '../web/app/server/deleted-slates/core.mjs'
import { saveNativeSlate } from '../web/app/server/methods/native-slate-save.mjs'
import { createTrash } from '../web/app/server/trash/core.mjs'
import { createShareIdGenerator, SHARE_ID_TRIES } from '../web/app/server/methods/share-id.mjs'
import sweeps from '../web/app/server/indexes/sweeps.mjs'

const T0 = Date.UTC(2026, 11, 20, 12)
const denied = () => Object.assign(new Error('save-denied'), { error: 'save-denied' })
const request = (id, shareId, nodes = []) => ({ slate: { shareId, options: { id }, nodes } })

// The first-save dependencies over memory stores: what saveCore.create made is kept in `made`.
function saveDeps(slates, extra = {}) {
  const made = []
  return {
    made,
    deps: {
      slates,
      saveCore: { create: async ({ row }) => { made.push(row); await slates.insertOne(row); return { created: true } } },
      access: memoryCollection(),
      guestViews: memoryCollection(),
      isTeamAdmin: async () => false,
      rememberInvitedEdit: async () => {},
      recordGuestEdit: async () => {},
      denied,
      now: T0,
      ...extra,
    },
  }
}

// ---------------------------------------------------------------- the record

test('the record keeps ids only, for at least 90 days, by a TTL index declared with the other sweeps', async () => {
  const deleted = memoryCollection()
  const record = createDeletedSlates({ deleted, now: () => T0 })
  assert.equal(await record.record([{ _id: 's1', shareId: 'share1', userId: 'ana', options: { name: 'Secret plan' }, nodes: [{ text: 'x' }] }, { _id: 's2' }, { shareId: 'no-id' }]), 2)
  assert.deepEqual(deleted.docs(), [{ _id: 's1', deletedAt: new Date(T0), shareId: 'share1' }, { _id: 's2', deletedAt: new Date(T0) }], 'no name, owner or content')
  assert.ok(DELETED_SLATE_DAYS >= 90)
  assert.equal(DELETED_SLATE_TTL_SECONDS, DELETED_SLATE_DAYS * 86400)
  assert.deepEqual(sweeps.filter(([name]) => name === 'deletedSlates'), [
    ['deletedSlates', { shareId: 1 }, { sparse: true }],
    ['deletedSlates', { madeBy: 1 }, { sparse: true }],
    ['deletedSlates', { deletedAt: 1 }, { expireAfterSeconds: DELETED_SLATE_TTL_SECONDS }],
  ])
  // holds: by id or by share id, never by a query from a caller
  assert.equal(await record.holds({ id: 's1' }), true)
  assert.equal(await record.holds({ shareId: 'share1' }), true)
  assert.equal(await record.holds({ id: 'fresh', shareId: 'share1' }), true)
  assert.equal(await record.holds({ id: 'fresh', shareId: 'fresh-share' }), false)
  assert.equal(await record.holds({}), false)
  assert.equal(await record.holds({ id: { $ne: null }, shareId: { $ne: null } }), false)
  // recorded twice (a purge retried): one row
  await record.record({ _id: 's1', shareId: 'share1' })
  assert.equal(deleted.docs().length, 2)
})

test('removeForGood records each slate before its document is removed, and only recorded slates are removed', async () => {
  const deleted = memoryCollection()
  const record = createDeletedSlates({ deleted, now: () => T0 })
  const slates = memoryCollection([
    { _id: 'a1', shareId: 'sa1', userId: 'ana' }, { _id: 'a2', shareId: 'sa2', userId: 'ana' }, { _id: 'b1', shareId: 'sb1', userId: 'ben' },
  ])
  const removeMany = slates.deleteMany
  let lateMade = false
  slates.deleteMany = async (selector) => {
    // at the moment of removal every slate it removes is recorded already
    for (const doc of slates.docs().filter((row) => selector.$and[1]._id.$in.includes(row._id))) {
      assert.ok(await deleted.findOne({ _id: doc._id }), `${doc._id} recorded before it is removed`)
    }
    // a slate of ana's made while the first round ran: not recorded yet, so not removed by this round
    if (!lateMade) { lateMade = true; await slates.insertOne({ _id: 'a3', shareId: 'sa3', userId: 'ana' }) }
    return removeMany(selector)
  }
  const removed = await record.removeForGood(slates, { userId: 'ana' })
  assert.deepEqual(removed.map((row) => row._id).sort(), ['a1', 'a2', 'a3'], 'the late slate is taken by the next round')
  assert.deepEqual(slates.docs().map((row) => row._id), ['b1'])
  for (const id of ['a1', 'a2', 'a3']) assert.equal(await record.holds({ id }), true)
  assert.equal(await record.holds({ id: 'b1' }), false)
  assert.deepEqual(await record.removeForGood(slates, { userId: 'nobody' }), [])
})

// ---------------------------------------------------------------- the first save

test('a save for a slate deleted for good is refused and makes nothing: by its id, and by its share id', async () => {
  const deleted = memoryCollection()
  const record = createDeletedSlates({ deleted, now: () => T0 })
  const slates = memoryCollection([{ _id: 'gone', shareId: 'gone-share', userId: 'ana', options: {} }])
  await record.removeForGood(slates, { _id: 'gone' })
  const { deps, made } = saveDeps(slates, { wasDeleted: record.holds })
  // the open page's autosave (same id and share id), the id under another share id, the share id under another id
  await assert.rejects(saveNativeSlate(deps, { _id: 'ana' }, request('gone', 'gone-share', [{ options: { id: 'n1' } }])), /save-denied/)
  await assert.rejects(saveNativeSlate(deps, { _id: 'ana' }, request('gone', 'other-share')), /save-denied/)
  await assert.rejects(saveNativeSlate(deps, { _id: 'eve' }, request('other-id', 'gone-share')), /save-denied/)
  assert.deepEqual(made, [])
  assert.equal(slates.docs().length, 0, 'the slate is not made again')
  // a new slate saves as before
  assert.equal(await saveNativeSlate(deps, { _id: 'ana' }, request('fresh', 'fresh-share')), T0)
  assert.equal(made.length, 1)
  assert.equal((await slates.findOne({ _id: 'fresh' })).userId, 'ana')
})

test('a save refused for a deleted slate is the ordinary save-denied error, whoever sends it', async () => {
  const deleted = memoryCollection([{ _id: 'gone', shareId: 'gone-share', deletedAt: new Date(T0) }])
  const record = createDeletedSlates({ deleted })
  const { deps } = saveDeps(memoryCollection(), { wasDeleted: record.holds })
  for (const user of [{ _id: 'ana' }, { _id: 'ana', orgId: 'other-team' }]) {
    await assert.rejects(saveNativeSlate(deps, user, request('gone', 'gone-share')), (error) => error.error === 'save-denied')
  }
  // into a project too: refused before the placement is asked
  let placed = 0
  const into = saveDeps(memoryCollection(), { wasDeleted: record.holds, placeSlate: async () => { placed += 1; return { projectId: 'p1', orgId: 't1' } } })
  await assert.rejects(saveNativeSlate(into.deps, { _id: 'ana' }, { ...request('gone', 'gone-share'), projectId: 'p1' }), /save-denied/)
  assert.equal(placed, 0)
})

test('a delete for good recorded between the first save\'s check and its insert wins: the slate does not survive', async () => {
  const deleted = memoryCollection()
  const record = createDeletedSlates({ deleted, now: () => T0 })
  const slates = memoryCollection([{ _id: 'other', shareId: 'other-share', userId: 'ana', options: {} }])
  const asked = []
  const { deps, made } = saveDeps(slates, { wasDeleted: async (query) => { asked.push(query); return record.holds(query) } })
  // the save core's insert resolves only after the delete for good recorded the slate (and finished its rounds)
  deps.saveCore = {
    create: async ({ row }) => {
      assert.equal(await record.holds({ id: row._id }), false, 'the check before the insert passed')
      await record.record({ _id: row._id, shareId: row.shareId })
      made.push(row)
      await slates.insertOne(row)
      return { created: true }
    },
  }
  await assert.rejects(saveNativeSlate(deps, { _id: 'ana' }, request('racing', 'racing-share')), (error) => error.error === 'save-denied')
  assert.equal(made.length, 1, 'it was inserted')
  assert.equal(await slates.findOne({ _id: 'racing' }), null, 'and removed again')
  assert.ok(await slates.findOne({ _id: 'other' }), 'nothing else goes')
  assert.equal(asked.length, 2, 'asked before and after the insert')
  // without a delete in between, one insert and the slate stays
  const quiet = saveDeps(memoryCollection(), { wasDeleted: record.holds })
  assert.equal(await saveNativeSlate(quiet.deps, { _id: 'ana' }, request('calm', 'calm-share')), T0)
  assert.ok(await quiet.deps.slates.findOne({ _id: 'calm' }))
})

// ---------------------------------------------------------------- a new share id

test('a new share id or slate id is never one a slate deleted for good had, and a retry asks for the same kind', async () => {
  const deleted = memoryCollection([{ _id: 'gone-id', shareId: 'gone-share', deletedAt: new Date(T0) }])
  const record = createDeletedSlates({ deleted })
  const asks = []
  const generator = (candidates) => {
    const queue = [...candidates]
    return createShareIdGenerator({
      random: () => queue.shift(),
      taken: async (candidate, asId) => { asks.push([candidate, asId]); return record.holds(asId ? { id: candidate } : { shareId: candidate }) },
    })
  }
  assert.equal(await generator(['gone-share', 'fresh-share'])(), 'fresh-share')
  assert.deepEqual(asks.splice(0), [['gone-share', false], ['fresh-share', false]])
  // a slate id: a deleted slate's id is skipped, and the retry is still checked as an id (it used to drop asId)
  assert.equal(await generator(['gone-id', 'gone-share'])(true), 'gone-share', 'a share id is not an id')
  assert.deepEqual(asks.splice(0), [['gone-id', true], ['gone-share', true]])
  // never an endless loop
  await assert.rejects(createShareIdGenerator({ random: () => 'x', taken: async () => true })(), /No free share id/)
  assert.ok(SHARE_ID_TRIES >= 10)
})

// ---------------------------------------------------------------- the trash's delete for good

test('the trash records a slate as deleted for good before anything of it is removed; after that it never comes back', async () => {
  const deleted = memoryCollection()
  const record = createDeletedSlates({ deleted, now: () => T0 })
  const slates = memoryCollection([{ _id: 's1', shareId: 'share1', userId: 'ana', options: { name: 'Roadmap' } }])
  const trash = memoryCollection()
  const order = []
  const bin = createTrash({
    slates,
    trash,
    withTransaction: runOnce,
    recordDeleted: async (rows) => { order.push(['record', rows.map((row) => row._id)]); await record.record(rows) },
    onPurge: async (rows) => { for (const row of rows) order.push(['purge', row._id, Boolean(await trash.findOne({ _id: row._id }))]) },
    now: () => T0,
  })
  await bin.put(await slates.findOne({ _id: 's1' }), { by: 'ana' })
  assert.deepEqual(order, [], 'into the trash is not for good: its ids wait there (trash.holds)')
  await bin.purge({ userId: 'ana', kind: 'user' }, 'share1')
  assert.deepEqual(order, [['record', ['s1']], ['purge', 's1', true]], 'recorded first, while the trash row is still there')
  assert.equal(await trash.findOne({ _id: 's1' }), null)
  assert.deepEqual(deleted.docs(), [{ _id: 's1', deletedAt: new Date(T0), shareId: 'share1' }])
  // the page still open on it: neither the trash nor the slates hold it now, and the save is refused
  const { deps, made } = saveDeps(slates, { isTrashed: bin.holds, wasDeleted: record.holds })
  await assert.rejects(saveNativeSlate(deps, { _id: 'ana' }, request('s1', 'share1')), /save-denied/)
  assert.deepEqual(made, [])
  // the hourly sweep and Empty the trash record too (removeGroup, the one way out of the trash)
  await slates.insertOne({ _id: 's2', shareId: 'share2', userId: 'ana', options: {} })
  await slates.insertOne({ _id: 's3', shareId: 'share3', userId: 'ana', options: {} })
  await bin.put(await slates.findOne({ _id: 's2' }))
  await bin.put(await slates.findOne({ _id: 's3' }))
  await bin.purgeAll({ userId: 'ana', kind: 'user' })
  assert.equal(await record.holds({ shareId: 'share2' }), true)
  assert.equal(await record.holds({ id: 's3' }), true)
})

// ---------------------------------------------------------------- removing a teammate (the TEST incident)

const noop = async () => {}
meteor.mock('server/methods/business', { membersChanged() {} })
meteor.mock('server/profile/meteor', { removePersonalData: noop })
meteor.mock('server/audit/recorder', { audit: { record: noop }, auditContext: () => null })
meteor.mock('server/audit/meteor', { personLabel: () => 'Person' })
meteor.mock('server/integrations/meteor', { removeIntegrationsOfAccount: noop })
meteor.mock('server/methods/account-rows', { removeAccountRows: noop })
meteor.mock('server/upload-removal', { releaseUploadsOfSlates: noop, removeUploadsOfAccount: noop, queuePreviews: noop, releaseUploadsOfGone: noop, removePreviewNow: noop })
meteor.mock('server/agents/suggestions-removal', { removeSuggestionsOfSlates: noop, removeSuggestionsOfSlateIds: noop })
meteor.mock('server/projects/meteor', { projectsCore: { personLeftTeam: noop, personGone: noop, teamAskedAgain: noop, adminAskedAgain: noop } })
meteor.mock('server/trash/meteor', { purgeTrashOf: noop, handOverTrash: noop })
await import('../web/app/server/methods/team-member-slates.js')
const { deletedSlates } = await import('../web/app/server/deleted-slates/meteor.js')

test('a removed teammate\'s slates are the owner\'s: a page of theirs still open changes nothing on one', async () => {
  const { db } = meteor
  meteor.resetDb()
  const team = (orgId, more = {}) => ({ orgId, owner: false, via: 'invite', ...more })
  await db.users.insertMany([
    { _id: 'owner', orgId: 'A', isOrgOwner: true, teams: [team('A', { owner: true })], profile: { firstName: 'O' } },
    // in team B too: the account stays, and so may their open page
    { _id: 'both', orgId: 'A', isOrgOwner: false, teams: [team('A'), team('B')], profile: { firstName: 'B' } },
  ])
  await db.permissions.insertMany([{ _id: 'p1', userId: 'owner', orgId: 'A', claimId: 'admin' }])
  await db.slates.insertMany([
    { _id: 's1', shareId: 'share1', userId: 'both', orgId: 'A', options: {} },
    { _id: 's2', shareId: 'share2', userId: 'both', orgId: 'B', options: {} },
  ])
  assert.equal(await meteor.call('organizations.removeMember', { userId: 'owner' }, 'both', { teamId: 'A' }), 1)
  const handed = await db.slates.findOne({ _id: 's1' })
  assert.equal(handed.userId, 'owner')
  assert.equal((await db.slates.findOne({ _id: 's2' })).userId, 'both', 'their slate in the other team stays')
  assert.deepEqual(await db.deletedSlates.find({}).toArray(), [], 'nothing was deleted')
  // their page's autosave arrives after the removal, as them, now in team B
  const { deps, made } = saveDeps(db.slates, { wasDeleted: deletedSlates.holds })
  await assert.rejects(saveNativeSlate(deps, { _id: 'both', orgId: 'B' }, request('s1', 'share1', [{ options: { id: 'n1' } }])), /save-denied/)
  assert.deepEqual(made, [])
  assert.deepEqual(await db.slates.findOne({ _id: 's1' }), handed)
})

// ---------------------------------------------------------------- every delete for good is recorded

const ROOTS = ['web/app/server', 'enterprise/server']
const REPO = join(import.meta.dirname, '..')
function serverFiles(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) { if (name !== 'node_modules') serverFiles(path, out) }
    else if (/\.(m?js|jsx?)$/.test(name) && !/\.test\./.test(name)) out.push(path)
  }
  return out
}
// A slate document removed: Slates.remove/removeAsync, or deleteOne/deleteMany on a slates collection by any name.
const REMOVES_SLATES = /\bSlates\.remove(?:Async)?\(|\bslates\??\.delete(?:One|Many)\(|Slates\.rawCollection\(\)\.delete(?:One|Many)\(|collection\(['"]slates['"]\)\.delete(?:One|Many)\(/g
// Each place that may remove a slate document, and why it needs no record of its own.
const ALLOWED = {
  // after record(): the one way the direct paths delete for good
  'web/app/server/deleted-slates/core.mjs': 1,
  // trash.put: into the trash, not for good; the trash holds its ids (trash.holds) and purgeRow records them when it goes
  'web/app/server/trash/core.mjs': 1,
  // a failed course publish takes back the slates that same call made a moment before: nobody has opened them, and a
  // retried publish makes them again under the same ids (courseSlateId)
  'web/app/server/learn/course-publish.mjs': 1,
  // the first save's own insert, taken back when a delete for good recorded it meanwhile (recorded already)
  'web/app/server/methods/native-slate-save.mjs': 1,
}
// A removal through a collection named at run time: db[name].deleteMany(...), STORES[key].removeAsync(...).
const DYNAMIC_REMOVE = /\]\??\.(?:deleteMany|deleteOne|removeAsync|remove)\(/
const ALLOWED_DYNAMIC = {
  // removeWritten: records the import's slates (recordDeleted) before the tagged removal; checked below
  'web/app/server/team-export/import-core.mjs': true,
}

test('no slate document is removed anywhere else: every delete for good goes through the record', () => {
  const found = {}
  for (const root of ROOTS) {
    for (const file of serverFiles(join(REPO, root))) {
      const hits = readFileSync(file, 'utf8').match(REMOVES_SLATES)
      if (hits) found[relative(REPO, file).split(sep).join('/')] = hits.length
    }
  }
  assert.deepEqual(found, ALLOWED, 'a new place removes slates: record them first (deleteSlatesForGood), or say here why not')
  // removals through a collection named at run time (db[name].deleteMany over a list that holds 'slates')
  const dynamic = {}
  for (const root of ROOTS) {
    for (const file of serverFiles(join(REPO, root))) {
      const text = readFileSync(file, 'utf8')
      if (DYNAMIC_REMOVE.test(text) && /['"](slates|boards)['"]/.test(text)) dynamic[relative(REPO, file).split(sep).join('/')] = true
    }
  }
  assert.deepEqual(Object.keys(dynamic), Object.keys(ALLOWED_DYNAMIC), 'a removal by a collection name that may be slates: record the slates first, or say here why not')
  // the team import's discard (and a failed import's cleanup) records the imported slates before its tagged removal
  const imports = readFileSync(join(REPO, 'web/app/server/team-export/import-core.mjs'), 'utf8')
  assert.ok(imports.indexOf('await recordDeleted([...tagged, ...mapped])') > 0)
  assert.ok(imports.indexOf('await recordDeleted([...tagged, ...mapped])') < imports.indexOf('for (const name of TAGGED) await db[name].deleteMany({ teamImportId: importId })'))
  assert.match(readFileSync(join(REPO, 'web/app/server/team-export/meteor.js'), 'utf8'), /recordDeleted: \(rows\) => deletedSlates\.record\(rows\),/)
  // the paths that used to remove slates directly now delete them through the record
  const read = (path) => readFileSync(join(REPO, 'web/app/server', path), 'utf8')
  for (const [path, calls] of [['methods/team-member-slates.js', 1], ['methods/organizations.js', 1], ['methods/users.js', 1], ['roster/student-removal.mjs', 1]]) {
    assert.equal(read(path).match(/await deleteSlatesForGood\(/g)?.length, calls, path)
  }
  // a roster account's removal is handed the record's own (roster/student-removal.mjs)
  assert.match(read('roster/meteor.js'), /import \{ deleteSlatesForGood \} from '\.\.\/deleted-slates\/meteor'/)
  assert.match(read('roster/meteor.js'), /const deleteAccount = createStudentRemoval\(\{[\s\S]*?\n {2}deleteSlatesForGood,\n[\s\S]*?\n\}\)/)
  // the trash's delete for good is wired to the record, and the first save and opening an address ask it
  assert.match(read('trash/meteor.js'), /recordDeleted: \(rows\) => deletedSlates\.record\(rows\),/)
  const slates = read('methods/slates.js')
  assert.match(slates, /wasDeleted: deletedSlates\.holds,/)
  // the share id generator's taken check asks the record too, by id or share id as it was asked
  assert.match(slates, /const attempt = createShareIdGenerator\(\{[\s\S]*?return deletedSlates\.holds\(asId \? \{ id: shareId \} : \{ shareId \}\)\n {2}\},\n\}\)/)
  assert.match(slates, /if \(await deletedSlates\.holds\(\{ shareId: opts\.shareId \}\)\) return null/)
  assert.ok(slates.indexOf('deletedSlates.holds({ shareId: opts.shareId })') < slates.indexOf('const newId = await attempt(true)'), 'before a new slate is offered at that address')
  // the creators that name a slate's id from the page's request id refuse a deleted one
  assert.match(read('methods/creative-slates.js'), /export async function createWorkshopSlate\(user, content, id, source = 'create'\) \{\n {2}if \(await deletedSlates\.holds\(\{ id \}\)\) throw new Meteor\.Error\('save-denied'/)
  assert.match(read('methods/workshops.js'), /const id = `workshop-\$\{user\._id\}-\$\{requestId\}`\n.*\n {4}if \(await deletedSlates\.holds\(\{ id \}\)\) throw new Meteor\.Error\('save-denied'/)
})
