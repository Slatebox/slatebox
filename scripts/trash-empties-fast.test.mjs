// "Delete all" in the trash took 35 seconds for about 58 slates (2026-12-24): each slate went on its own, with some 50 to
// 65 database calls one after another. Now a group goes together. What this holds: every slate of a call leaves the trash
// at once and none of them comes back; a right that ends meanwhile counts; a server that stops at any step leaves
// nothing half deleted; one slate that fails stops no other; the activity log keeps one entry a slate.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/trash-empties-fast.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'
import { memoryCollection, runOnce } from './sharing-test-stores.mjs'

process.env.SLATEBOX_MULTI_TEAM = '1'
process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
const app = '../web/app/server'
const { createTrash, purgeSelectors, PURGE_ALL_FAILURES, PURGE_LEASE_MS } = await import(`${app}/trash/core.mjs`)
const { createDeletedSlates } = await import(`${app}/deleted-slates/core.mjs`)
const { ddpMethodsFor } = await import(`${app}/actions/ddp.mjs`)
const { slatesPurgeAll } = await import(`${app}/actions/slate-trash.mjs`)

const T0 = Date.UTC(2026, 11, 24, 12)
const MINUTE = 60_000
const ana = { userId: 'ana', kind: 'person' }
const listOf = (given) => [].concat(given)
const tick = () => new Promise((resolve) => { setImmediate(resolve) })

/** n slates of Ana's in the trash, each with a row in every collection that goes with a slate; more: createTrash's own. */
async function world(n, more = {}) {
  const clock = { t: T0 }
  const slates = memoryCollection()
  const trash = memoryCollection()
  const deleted = memoryCollection()
  const kept = new Map()
  const parts = (name) => { if (!kept.has(name)) kept.set(name, memoryCollection()); return kept.get(name) }
  const record = createDeletedSlates({ deleted, parts, now: () => clock.t })
  const make = (own = {}) => createTrash({
    slates, trash, withTransaction: runOnce, now: () => clock.t, pause: async () => {},
    recordDeleted: (rows) => record.record(rows), isRecorded: (id) => record.holds({ id }), onPurge: (rows) => record.removeParts(listOf(rows)), ...more, ...own,
  })
  const bin = make()
  for (let i = 0; i < n; i += 1) {
    const _id = `s${String(i).padStart(3, '0')}`
    const slate = { _id, shareId: `${_id}-share`, userId: 'ana', options: { name: _id }, nodes: [] }
    await slates.insertOne(slate)
    await bin.put(slate)
    let k = 0
    for (const { collection, selector } of purgeSelectors(slate)) { k += 1; await parts(collection).insertOne({ _id: `${_id}-${k}`, ...selector }) }
  }
  const left = () => [...kept].flatMap(([name, rows]) => rows.docs().map((row) => `${name}:${row._id}`))
  return { clock, slates, trash, deleted, parts, record, make, bin, left }
}
const refused = (code) => (error) => error.code === code

test('from the press on no slate of the call is in the trash, and none of them can be restored', async () => {
  let go
  const gate = new Promise((resolve) => { go = resolve })
  const w = await world(120, { onPurge: () => gate })
  const emptying = w.bin.purgeAll(ana)
  for (let i = 0; i < 20; i += 1) await tick()
  assert.equal((await w.bin.list(ana)).total, 0, 'all of them left together')
  await assert.rejects(w.bin.restore(ana, 's119-share'), refused('being_deleted'), 'the last one, whose turn has not come')
  assert.equal((await w.bin.lookup(ana, 's119-share')).mayRestore, false, 'its address offers no Restore')
  go()
  assert.deepEqual(await emptying, { purged: 120, failed: 0, more: false })
  assert.equal(w.trash.docs().length, 0)
  assert.equal(w.slates.docs().length, 0)
})

test('a restore that came first keeps its slate, whatever was read before it', async () => {
  const w = await world(3)
  // the restore lands after the list was read and before the claim
  const find = w.trash.updateMany.bind(w.trash)
  let restored = false
  w.trash.updateMany = async (...args) => {
    if (!restored) { restored = true; await w.bin.restore(ana, 's001-share') }
    return find(...args)
  }
  const updateOne = w.trash.updateOne.bind(w.trash)
  w.trash.updateOne = async (...args) => {
    if (!restored && args[0]._id === 's001') { restored = true; await w.bin.restore(ana, 's001-share') }
    return updateOne(...args)
  }
  assert.equal((await w.bin.purgeAll(ana)).purged, 2)
  assert.ok(await w.slates.findOne({ _id: 's001' }))
  assert.ok(await w.parts('comments').findOne({ slateId: 's001' }), 'with everything of it')
})

test('a slate that becomes someone else\'s before its turn is not deleted, and is whole in their trash', async () => {
  const w = await world(3)
  let turns = 0
  const bin = w.make({ onPurge: async (rows) => {
    turns += 1
    if (turns === 1) await w.trash.updateMany({ _id: 's002' }, { $set: { userId: 'ben' } })
    await w.record.removeParts(listOf(rows))
  } })
  assert.equal((await bin.purgeAll(ana, { batch: 1 })).purged, 2)
  assert.ok(await w.parts('comments').findOne({ slateId: 's002' }))
  assert.deepEqual((await bin.list({ userId: 'ben', kind: 'person' })).slates.map((s) => s.shareId), ['s002-share'], 'Ben can restore it')
  // and one handed over between the reading and the claim
  const claim = w.trash.updateMany.bind(w.trash)
  await w.trash.updateOne({ _id: 's002' }, { $set: { userId: 'ana' } })
  w.trash.updateMany = async (...args) => { await w.trash.updateOne({ _id: 's002' }, { $set: { userId: 'ben' } }); return claim(...args) }
  assert.equal((await bin.purgeAll(ana)).purged, 0)
  assert.ok((await w.trash.findOne({ _id: 's002' })) && !(await w.trash.findOne({ _id: 's002' })).purgingAt)
})

test('a server that stops at any step: another finishes it when the claim lapses, and nothing half deleted is offered', async () => {
  const steps = new Set(purgeSelectors({ _id: 'x', shareId: 'y' }).map((one) => one.collection))
  for (const stopAt of ['record', ...steps, 'row']) {
    const w = await world(4)
    const never = new Promise(() => {})
    const stopped = createDeletedSlates({ deleted: w.deleted, parts: (name) => (name === stopAt ? { deleteMany: () => never } : w.parts(name)) })
    const deleteMany = w.trash.deleteMany.bind(w.trash)
    const deleteOne = w.trash.deleteOne.bind(w.trash)
    if (stopAt === 'row') { w.trash.deleteMany = () => never; w.trash.deleteOne = () => never }
    w.make({ recordDeleted: (rows) => (stopAt === 'record' ? never : w.record.record(rows)), onPurge: (rows) => stopped.removeParts(listOf(rows)) }).purgeAll(ana)
    for (let i = 0; i < 40; i += 1) await tick()
    Object.assign(w.trash, { deleteMany, deleteOne })
    assert.equal((await w.bin.list(ana)).total, 0, `${stopAt}: none of them is offered for Restore`)
    // still claimed: left to the server that may be at it
    assert.equal(await w.make().sweep(), 0, stopAt)
    w.clock.t += PURGE_LEASE_MS + MINUTE
    assert.equal(await w.make().sweep(), 4, `${stopAt}: the next sweep finds them`)
    assert.deepEqual(w.trash.docs(), [], stopAt)
    assert.deepEqual(w.left(), [], stopAt)
    assert.equal(w.deleted.docs().length, 4, `${stopAt}: their ids are recorded`)
  }
})

test('a slow server whose claim another took over deletes no row of the other\'s', async () => {
  const w = await world(1)
  let go
  const slow = w.make({ onPurge: () => new Promise((resolve) => { go = resolve }) }).purgeAll(ana)
  for (let i = 0; i < 20; i += 1) await tick()
  w.clock.t += PURGE_LEASE_MS + MINUTE
  let finish
  const second = w.make({ onPurge: () => new Promise((resolve) => { finish = resolve }) }).sweep()
  for (let i = 0; i < 20; i += 1) await tick()
  go()
  await slow
  assert.equal(w.trash.docs().length, 1, 'the row is the second server\'s to end')
  finish()
  await second
  assert.equal(w.trash.docs().length, 0)
})

test('one slate that fails stops no other: Delete all, the sweep, an account\'s deletion', async () => {
  const bad = (w) => ({ onPurge: async (rows) => {
    if (listOf(rows).some((row) => row._id === 's007')) throw new Error('store down')
    await w.record.removeParts(listOf(rows))
  } })
  const all = await world(50)
  assert.deepEqual(await all.make(bad(all)).purgeAll(ana), { purged: 49, failed: 1, more: false })
  assert.deepEqual(all.trash.docs().map((row) => row._id), ['s007'])
  assert.deepEqual((await all.bin.list(ana)).slates, [], 'begun, so never offered again')
  all.clock.t += PURGE_LEASE_MS + MINUTE
  await all.bin.sweep()
  assert.deepEqual([all.trash.docs(), all.left()], [[], []], 'finished by the sweep')

  const due = await world(50)
  due.clock.t += 31 * 24 * 60 * MINUTE
  await due.make(bad(due)).sweep()
  assert.deepEqual(due.trash.docs().map((row) => row._id), ['s007'])

  const account = await world(50)
  const bin = account.make(bad(account))
  await assert.rejects((async () => {
    if (bin.purgeOf) return bin.purgeOf('ana')
    for (const row of await bin.ofOwner('ana')) await bin.purgeRow(row) // as the account's deletion did
    return null
  })(), /store down/, 'whoever deletes the account hears of it')
  assert.deepEqual(account.trash.docs().map((row) => row._id), ['s007'], 'and the other 49 went')
})

test('nothing can be deleted: it stops, and what it had not begun is back in the trash, whole', async () => {
  const w = await world(40)
  const failing = w.make({ onPurge: async () => { throw new Error('store down') } })
  const answer = await failing.purgeAll(ana, { batch: 10 })
  assert.equal(answer.purged, 0)
  assert.equal(answer.more, true)
  const back = (await w.bin.list(ana)).total
  assert.equal(back, 30, 'the three groups it had not begun')
  assert.equal(answer.failed + back, 40, `every slate is accounted for (it stopped after ${PURGE_ALL_FAILURES} failures)`)
  assert.equal((await w.bin.restore(ana, 's039-share')).restored, true)
  assert.ok(await w.parts('comments').findOne({ slateId: 's039' }))
})

test('the ids are recorded before anything of a slate goes', async () => {
  const w = await world(3)
  const order = []
  await w.make({ recordDeleted: async (rows) => { order.push(...rows.map((row) => `ids ${row._id}`)) }, onPurge: async (rows) => { order.push(...listOf(rows).map((row) => `parts ${row._id}`)) } }).purgeAll(ana)
  for (const id of ['s000', 's001', 's002']) assert.ok(order.indexOf(`ids ${id}`) >= 0 && order.indexOf(`ids ${id}`) < order.indexOf(`parts ${id}`), id)
})

test('the same call from two servers deletes each slate once', async () => {
  const seen = []
  const w = await world(60, { onPurge: async (rows) => { seen.push(...listOf(rows).map((row) => row._id)); await tick() } })
  const [a, b] = await Promise.all([w.bin.purgeAll(ana), w.make().purgeAll(ana)])
  assert.equal(a.purged + b.purged, 60)
  assert.equal(new Set(seen).size, seen.length)
})

test('the page\'s own call takes all; any other keeps its limit and says there is more', async () => {
  const asked = []
  const deps = { trash: { purgeAll: async (_who, options) => { asked.push(options.max); return { purged: 0, failed: 0, more: false } } } }
  await slatesPurgeAll.handler(ana, {}, { deps, inPage: true })
  await slatesPurgeAll.handler(ana, {}, { deps })
  assert.deepEqual(asked, [Infinity, undefined])
  const w = await world(1003)
  assert.deepEqual(await w.bin.purgeAll(ana), { purged: 1000, failed: 0, more: true })
  assert.deepEqual(await w.bin.purgeAll(ana), { purged: 3, failed: 0, more: false })
})

/** The trash of w as one more server sees it, on which first() happens between the reading of a row and its claim. */
function between(w, first, own = {}) {
  let done = false
  const store = { ...w.trash, updateMany: async (...args) => {
    if (!done) { done = true; await first() }
    return w.trash.updateMany(...args)
  } }
  return w.make({ trash: store, ...own })
}

test('Delete on one slate that a restore took first: not "purged", and the slate is back whole', async () => {
  const w = await world(3)
  await assert.rejects(between(w, () => w.bin.restore(ana, 's001-share')).purge(ana, 's001-share'), (error) => error.status === 404 && error.code === 'not_found')
  assert.ok(await w.slates.findOne({ _id: 's001' }))
  assert.ok(await w.parts('comments').findOne({ slateId: 's001' }))
})

test('Delete on one slate that becomes someone else\'s in that moment: refused, and it is whole in their trash', async () => {
  const w = await world(3)
  const bin = between(w, () => w.trash.updateOne({ _id: 's001' }, { $set: { userId: 'ben' } }))
  // ana has no role on it any more: she is told what link protection and projects tell such a person, that there is no slate like that
  await assert.rejects(bin.purge(ana, 's001-share'), (error) => error.status === 404 && error.code === 'not_found')
  assert.deepEqual((await w.bin.list({ userId: 'ben', kind: 'person' })).slates.map((s) => s.shareId), ['s001-share'])
  assert.ok(await w.parts('comments').findOne({ slateId: 's001' }))
})

test('a slate in the trash of a project: who may look at it but not delete it is told so, and who is not in the project that it is not there', async () => {
  for (const [role, status, code] of [['viewer', 403, 'forbidden'], ['editor', 403, 'forbidden'], [null, 404, 'not_found']]) {
    const w = await world(1, { projectRoleOf: async () => role })
    await w.trash.updateOne({ _id: 's000' }, { $set: { userId: 'ben', projectId: 'p1' } })
    for (const ask of ['purge', 'restore']) await assert.rejects(w.bin[ask](ana, 's000-share'), { status, code }, `${role} ${ask}`)
    assert.ok(await w.trash.findOne({ _id: 's000' }))
  }
})

test('Delete on one slate that only moved to another project in that moment: it is deleted, as asked', async () => {
  const w = await world(3)
  const bin = between(w, () => w.trash.updateOne({ _id: 's001' }, { $set: { projectId: 'p2' } }))
  assert.deepEqual(await bin.purge(ana, 's001-share'), { shareId: 's001-share', purged: true })
  assert.equal(await w.trash.findOne({ _id: 's001' }), null)
  assert.deepEqual(w.left().filter((id) => id.includes(':s001')), [])
})

test('Delete on one slate that another deletion holds: "purged" once it is gone, else it says it is being deleted', async () => {
  const w = await world(3)
  let finish
  const other = w.make({ onPurge: async (rows) => { await new Promise((resolve) => { finish = resolve }); await w.record.removeParts(listOf(rows)) } }).purgeAll(ana)
  for (let i = 0; i < 20; i += 1) await tick()
  // still running, or its server stopped: the rows are there
  await assert.rejects(w.bin.purge(ana, 's001-share'), (error) => error.status === 409 && error.code === 'being_deleted')
  assert.ok(await w.trash.findOne({ _id: 's001' }))
  assert.ok(await w.parts('comments').findOne({ slateId: 's001' }))
  // it ends while the second one waits
  let waits = 0
  const waiting = w.make({ pause: async () => { waits += 1; if (waits === 2) { finish(); await other } } })
  assert.deepEqual(await waiting.purge(ana, 's001-share'), { shareId: 's001-share', purged: true })
  assert.ok(waits >= 2)
  assert.equal(await w.trash.findOne({ _id: 's001' }), null)
})

test('Delete on one slate that fails half way says that it is being deleted, and the log hears why', async () => {
  const w = await world(3)
  const heard = []
  const bin = w.make({ onPurge: async () => { throw new Error('store down') } })
  await assert.rejects(bin.purge(ana, 's001-share', { onFailure: (error) => heard.push(error.message) }), (error) => error.status === 409 && error.code === 'being_deleted')
  assert.deepEqual(heard, ['store down'])
  await assert.rejects(w.bin.restore(ana, 's001-share'), refused('being_deleted'))
  w.clock.t += PURGE_LEASE_MS + MINUTE
  await w.bin.sweep()
  assert.equal(await w.trash.findOne({ _id: 's001' }), null, 'and it was true')
  // nothing of it was begun: the failure itself, and the slate is whole in the trash
  const down = w.make({ trash: { ...w.trash, updateMany: async () => { throw new Error('no claim') } } })
  await assert.rejects(down.purge(ana, 's002-share'), /no claim/)
  assert.equal((await w.bin.list(ana)).total, 2)
})

test('the tab\'s other pages answer while a deletion runs', async () => {
  const unblocked = []
  const actions = ['trash.purgeAll', 'trash.purge', 'slates.delete'].map((id) => ({ id, mounts: { ddp: true }, idempotency: 'none' }))
  const methods = ddpMethodsFor({ run: async () => ({ body: {} }) }, actions, { makeError: (error) => error, loadUser: async () => ({ _id: 'ana' }), scopes: [] })
  for (const name of Object.keys(methods)) await methods[name].call({ userId: 'ana', unblock: () => unblocked.push(name) }, {}).catch(() => {})
  assert.deepEqual(unblocked.sort(), ['trash.purge', 'trash.purgeAll'])
})

// ---------- the real removals (trash/meteor.js) over the in-memory database

const { trash: real } = await import(`${app}/trash/meteor.js`)
await import(`${app}/audit/meteor.js`)
const { db } = meteor

test('each slate has one entry in the activity log, also when a step had to run again', async () => {
  meteor.resetDb()
  await db.users.insertOne({ _id: 'ana', orgId: 'A', isOrgOwner: true, teams: [{ orgId: 'A', owner: true, via: 'invite' }], profile: { firstName: 'Ana' } })
  await db.organizations.insertOne({ _id: 'A', name: 'A' })
  for (let i = 0; i < 12; i += 1) {
    const slate = { _id: `log${i}`, shareId: `log${i}-share`, userId: 'ana', orgId: 'A', nodes: [], options: { name: `Plan ${i}` } }
    await db.slates.insertOne(slate)
    await real.put(slate)
    await db.comments.insertOne({ _id: `c${i}`, slateId: `log${i}` })
  }
  // the comments can't be deleted the first time
  const deleteMany = db.comments.deleteMany
  let failures = 1
  db.comments.deleteMany = async (...args) => { if (failures) { failures -= 1; throw new Error('store down') } return deleteMany(...args) }
  try { assert.deepEqual(await real.purgeAll(ana), { purged: 12, failed: 0, more: false }) } finally { db.comments.deleteMany = deleteMany }
  const entries = [...db.auditEvents.docs.values()].filter((row) => row.action === 'slate.purged')
  assert.deepEqual(entries.map((row) => row.target.name).sort(), Array.from({ length: 12 }, (_, i) => `Plan ${i}`).sort())
  assert.ok(entries.every((row) => row.scope === entries[0].scope && row.orgId === 'A'), 'in the team\'s log')
  assert.deepEqual(entries.map((row) => row.seq).sort((a, b) => a - b), Array.from({ length: 12 }, (_, i) => i + 1), 'no gap in its numbers')
  assert.equal(await db.comments.countDocuments({}), 0)
})

test('a photo an agent suggested goes three days after its slate is deleted for good, by hand, by the clock and with the account; in the trash nothing changes', async () => {
  const { removeSuggestionsOfSlates } = await import(`${app}/agents/suggestions-removal.js`)
  const { deleteSlatesForGood } = await import(`${app}/deleted-slates/meteor.js`)
  const { releaseUploads, releaseUploadsOfSlates } = await import(`${app}/upload-removal.js`)
  const DAY = 86_400_000, key = (n) => `2026/12/24/u_anaanaanaanaanaan_suggest000000000${n}.png`
  // how long after `from` the queue lets go of a picture: when the last row that names it is due
  const waits = async (n, from) => Math.round((Math.max(...(await db.uploadRemovals.find({ key: key(n) }).toArray()).map((row) => row.dueAt)) - from) / DAY * 10) / 10
  const DOORS = {
    'by hand': async (slate) => { await real.put(slate); await real.purgeAll(ana) },
    'by the clock': async (slate) => {
      await real.put(slate)
      assert.equal(await waits(1, Date.now()), 8, 'in the trash: as before')
      assert.equal(await db.agentSuggestions.countDocuments({}), 1, 'in the trash: the suggestion waits')
      await db.slateTrash.updateMany({}, { $set: { purgeAt: new Date(Date.now() - 1000) } })
      await real.sweep()
    },
    'account, team, class': async (slate) => {
      await releaseUploadsOfSlates({ _id: slate._id })
      await removeSuggestionsOfSlates({ _id: slate._id })
      await deleteSlatesForGood({ _id: slate._id })
    },
  }
  for (const [door, press] of Object.entries(DOORS)) {
    meteor.resetDb()
    await db.users.insertOne({ _id: 'ana', teams: [], profile: { firstName: 'Ana' } })
    const slate = { _id: 'sug', shareId: 'sug-share', userId: 'ana', options: { name: 'S' }, nodes: [] }
    await db.slates.insertOne(slate)
    const from = Date.now()
    await db.agentSuggestions.insertOne({ _id: 'act', slateId: 'sug', expiresAt: new Date(from + 7 * DAY), items: [{ id: 'i', kind: 'add', state: 'pending', node: { options: { id: 'n', image: `/files/${key(1)}` } } }] })
    // as the suggestion was made (agents/suggestions.mjs holdFiles), here and on a slate that stays
    await releaseUploads([key(1)], { notBefore: from + 8 * DAY, suggestedOn: 'sug' })
    await releaseUploads([key(2)], { notBefore: from + 8 * DAY, suggestedOn: 'stays' })
    // and one with a reason of its own: somebody took it off another slate
    await releaseUploads([key(3)], { notBefore: from + 8 * DAY, suggestedOn: 'sug' })
    await releaseUploads([key(3)])
    await press(slate)
    assert.equal(await db.agentSuggestions.countDocuments({}), 0, `${door}: the suggestion goes with the slate`)
    assert.equal(await db.slates.countDocuments({}) + await db.slateTrash.countDocuments({}), 0, `${door}: the slate is gone`)
    assert.deepEqual([await waits(1, from), await waits(2, from), await waits(3, from)], [3, 8, 7], door)
  }
})

test('a photo no suggestion names any more waits no longer: one the agent replaced, one kept on the slate, and a deletion that stopped half way', async () => {
  const { releaseUploads } = await import(`${app}/upload-removal.js`)
  const DAY = 86_400_000, key = (n) => `2026/12/24/u_anaanaanaanaanaan_suggest000000000${n}.png`
  meteor.resetDb()
  await db.users.insertOne({ _id: 'ana', teams: [], profile: { firstName: 'Ana' } })
  // the second photo was kept: it is a note, and the suggestion that brought it is no longer there
  const slate = { _id: 'sug', shareId: 'sug-share', userId: 'ana', options: { name: 'S' }, nodes: [{ options: { id: 'n', image: `/files/${key(2)}` } }] }
  await db.slates.insertOne(slate)
  const from = Date.now()
  for (const n of [1, 2]) await releaseUploads([key(n)], { notBefore: from + 8 * DAY, suggestedOn: 'sug' })
  await real.put(slate)
  await real.purgeAll(ana)
  const due = (await db.uploadRemovals.find({}).toArray()).map((row) => [row._id.split(':')[0], row.key, Math.round((row.dueAt - from) / DAY * 10) / 10])
  assert.deepEqual(due.sort(), [['gone', key(2), 3], ['suggested', key(1), 3], ['suggested', key(2), 3]])
})

test('the slates\' pictures are queued together before their rows go; when they can\'t be, the slate stays to be tried again', async () => {
  meteor.resetDb()
  await db.users.insertOne({ _id: 'ana', teams: [], profile: { firstName: 'Ana' } })
  const key = (n) => `2026/12/24/u_anaanaanaanaanaan_picture000000000${n}.png`
  const put = async (n) => {
    const slate = { _id: `pic${n}`, shareId: `pic${n}-share`, userId: 'ana', options: { name: `P${n}` }, nodes: [{ options: { id: 'a', image: `https://slatebox.example/files/${key(n)}` } }] }
    await db.slates.insertOne(slate)
    await real.put(slate)
  }
  for (let n = 0; n < 8; n += 1) await put(n)
  const queue = db.uploadRemovals
  const { bulkWrite, updateOne } = queue
  const down = async () => { throw new Error('store down') }
  Object.assign(queue, { bulkWrite: down, updateOne: down })
  try { await real.purgeAll(ana) } finally { Object.assign(queue, { bulkWrite, updateOne }) }
  assert.ok(await db.slateTrash.countDocuments({}) > 0, 'no slate went without its pictures being queued')
  await db.slateTrash.updateMany({}, { $unset: { purgingAt: '', purgingBy: '' } })
  let writes = 0
  Object.assign(queue, { bulkWrite: (...args) => { writes += 1; return bulkWrite.apply(queue, args) }, updateOne: (...args) => { writes += 1; return updateOne.apply(queue, args) } })
  try { await real.purgeAll(ana) } finally { Object.assign(queue, { bulkWrite, updateOne }) }
  assert.equal(await db.slateTrash.countDocuments({}), 0)
  const queued = [...queue.docs.values()].map((row) => row.key).filter(Boolean).sort()
  assert.deepEqual(queued, Array.from({ length: 8 }, (_, n) => key(n)))
  assert.ok(writes >= 1)
})

test('a deletion slower than its claim: "purged" only when the row is gone, whoever ends it', async () => {
  for (const ends of [false, true]) {
    const w = await world(2)
    const go = []
    const slow = w.make({ onPurge: () => new Promise((resolve) => { go.push(resolve) }) })
    const one = slow.purge(ana, 's000-share').then((answer) => answer, (error) => ({ refused: error.code }))
    const all = slow.purgeAll(ana)
    for (let i = 0; i < 20; i += 1) await tick()
    assert.equal(go.length, 2, 'both have begun')
    w.clock.t += PURGE_LEASE_MS + MINUTE
    let finish = () => {}
    const second = w.make({ onPurge: () => (ends ? null : new Promise((resolve) => { finish = resolve })) }).sweep()
    for (let i = 0; i < 20; i += 1) await tick()
    go.forEach((resolve) => resolve())
    assert.deepEqual([await one, await all], ends
      ? [{ shareId: 's000-share', purged: true }, { purged: 1, failed: 0, more: false }]
      : [{ refused: 'being_deleted' }, { purged: 0, failed: 1, more: false }], ends ? 'gone' : 'still there, and the other server\'s')
    finish()
    await second
  }
})

test('restored and put in the trash again while Delete looks: it is not called purged', async () => {
  const w = await world(1)
  const claim = w.trash.updateMany.bind(w.trash)
  const look = w.slates.findOne.bind(w.slates)
  w.trash.updateMany = async (...args) => {
    w.trash.updateMany = claim
    await w.bin.restore(ana, 's000-share')
    // the trash is looked at now, then the slates: between the two it is deleted again
    w.slates.findOne = async (...asked) => {
      w.slates.findOne = look
      await w.bin.put(w.slates.docs()[0])
      return look(...asked)
    }
    return claim(...args)
  }
  await assert.rejects(w.bin.purge(ana, 's000-share'), refused('not_found'))
  assert.equal(w.trash.docs().length, 1, 'it waits in the trash')
  assert.equal(w.left().length, purgeSelectors({ _id: 's000', shareId: 's000-share' }).length, 'whole')
})

test('another deletion has the slate and has not come to it: no promise that it goes, and it may be back', async () => {
  const w = await world(PURGE_ALL_FAILURES + 1)
  let fail
  const stuck = new Promise((_resolve, reject) => { fail = reject })
  const all = w.make({ onPurge: () => stuck }).purgeAll(ana, { batch: 1 })
  for (let i = 0; i < 20; i += 1) await tick()
  await assert.rejects(w.bin.purge(ana, 's005-share'), refused('delete_waiting'), 'its turn has not come')
  await assert.rejects(w.bin.purge(ana, 's000-share'), refused('being_deleted'), 'begun: this one never comes back')
  fail(new Error('the store is down'))
  assert.deepEqual(await all, { purged: 0, failed: PURGE_ALL_FAILURES, more: true })
  assert.equal((await w.bin.list(ana)).slates[0].shareId, 's005-share', 'and back it is')
})

test('the store stops answering: a slate restored in that moment is not counted as being deleted', async () => {
  const w = await world(2)
  const claim = w.trash.updateMany.bind(w.trash)
  w.trash.updateMany = async (...args) => {
    w.trash.updateMany = claim
    await w.bin.restore(ana, 's000-share')
    const done = await claim(...args)
    w.trash.find = () => ({ toArray: async () => { throw new Error('no answer') } })
    return done
  }
  const { purged, failed, more } = await w.bin.purgeAll(ana)
  assert.deepEqual({ purged, failed, more }, { purged: 0, failed: 0, more: true }, 'nobody knows which: nothing is said to be under way')
  assert.equal(w.slates.docs().length, 1)
})
