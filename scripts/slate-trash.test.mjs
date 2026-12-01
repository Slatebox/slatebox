// Sharing safety (gap W1.4, 2026-11-30): the trash, free for everyone (server/trash). Delete moves a
// slate out of the slates collection into the trash for 30 days; its owner, or the owner of its
// project, and their agents list it, restore it or delete it for good (trash.list, trash.restore,
// trash.purge); the hourly sweep deletes what is older.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createTrash, PURGE_LEASE_MS, purgeSelectors, TRASH_DAYS } from '../web/app/server/trash/core.mjs'
import { saveNativeSlate } from '../web/app/server/methods/native-slate-save.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { memoryCollection, runOnce } from './sharing-test-stores.mjs'

const DAY = 86400000
const T0 = Date.UTC(2026, 10, 30, 12)
const body = (result) => { const { mode: _mode, ...rest } = result.body ?? result; return rest }

function world({ projectRoles = {}, projects = ['p1'] } = {}) {
  let now = T0
  const slates = memoryCollection([
    { _id: 's1', shareId: 'share1', userId: 'ana', orgId: 't1', options: { name: 'Roadmap', url_name: 'roadmap' }, nodes: [{ text: 'secret plan' }] },
    { _id: 's2', shareId: 'share2', userId: 'ben', orgId: 't1', projectId: 'p1', options: { name: 'Ben in Ana\'s project' } },
    { _id: 's3', shareId: 'share3', userId: 'ana', projectId: 'gone', options: { name: 'In a deleted project' } },
  ])
  const trash = memoryCollection()
  const events = { trashed: [], restored: [], purged: [] }
  const projectRoleOf = async (board, user) => (board.projectId === 'p1' ? projectRoles[user?._id] ?? null : null)
  const bin = createTrash({
    slates,
    trash,
    withTransaction: runOnce,
    projectRoleOf,
    projectExists: async (id) => projects.includes(id),
    ownedProjectIds: async (userId) => Object.entries(projectRoles).filter(([who, role]) => who === userId && role === 'owner').map(() => 'p1'),
    onTrashed: async (row) => events.trashed.push(row.shareId),
    onRestored: async (row) => events.restored.push(row.shareId),
    onPurge: async (row) => events.purged.push(row.shareId),
    now: () => now,
  })
  const registry = createAppRegistry({ deps: { trash: bin }, now: () => now })
  const agent = (userId, scopes = ['slates:read', 'slates:write', 'slates:delete']) => ({ kind: 'agent', userId, tokenId: `t-${userId}`, tokenName: 'Agent', scopes })
  const del = async (id) => bin.put(await slates.findOne({ _id: id }), { by: 'ana' })
  return { slates, trash, bin, events, registry, agent, del, later: (ms) => { now += ms } }
}

test('Delete moves a slate into the trash for 30 days: no door that reads slates finds it', async () => {
  const w = world()
  const row = await w.del('s1')
  assert.equal(TRASH_DAYS, 30)
  assert.equal(await w.slates.findOne({ shareId: 'share1' }), null)
  assert.equal(row.purgeAt.getTime(), T0 + 30 * DAY)
  assert.equal(row.slate.nodes[0].text, 'secret plan', 'kept whole, to come back')
  assert.deepEqual(w.events.trashed, ['share1'])
  // A second delete of the same slate finds nothing to move.
  assert.equal(await w.bin.put({ _id: 's1' }), null)
})

test('the trash lists your own deleted slates, and those in projects you own, without their content', async () => {
  const w = world({ projectRoles: { ana: 'owner', cy: 'editor' } })
  await w.del('s1')
  await w.del('s2')
  const mine = body(await w.registry.run(w.agent('ana'), 'trash.list', {}))
  assert.deepEqual(mine.slates.map((row) => [row.shareId, row.yours]).sort(), [['share1', true], ['share2', false]])
  assert.equal(mine.keptDays, 30)
  assert.doesNotMatch(JSON.stringify(mine), /secret plan|nodes/)
  assert.equal(mine.slates[0].purgeAt, new Date(T0 + 30 * DAY).toISOString())
  assert.deepEqual(body(await w.registry.run(w.agent('ben'), 'trash.list', {})).slates.map((row) => row.shareId), ['share2'])
  assert.deepEqual(body(await w.registry.run(w.agent('cy'), 'trash.list', {})).slates, [], 'a project editor sees none')
  await assert.rejects(w.registry.run(w.agent('ana', ['slates:write']), 'trash.list', {}), (error) => error.code === 'insufficient_scope')
})

test('restore brings the slate back whole; a taken vanity name and a deleted project are let go', async () => {
  const w = world()
  await w.del('s1')
  await w.slates.insertOne({ _id: 'other', shareId: 'other', userId: 'eve', options: { name: 'Took the name', url_name: 'roadmap' } })
  const out = body(await w.registry.run(w.agent('ana'), 'trash.restore', { shareId: 'share1' }))
  assert.deepEqual(out, { shareId: 'share1', restored: true, projectId: null })
  const back = await w.slates.findOne({ shareId: 'share1' })
  assert.equal(back.nodes[0].text, 'secret plan')
  assert.equal(back.options.url_name, undefined)
  assert.equal(await w.trash.findOne({ shareId: 'share1' }), null)
  assert.deepEqual(w.events.restored, ['share1'])
  await w.del('s3')
  assert.equal(body(await w.registry.run(w.agent('ana'), 'trash.restore', { shareId: 'share3' })).projectId, null)
  assert.equal((await w.slates.findOne({ shareId: 'share3' })).projectId, undefined, 'its project is gone: among its owner\'s slates')
})

test('permission denied: someone else, a project editor, a token without slates:delete; the project owner may', async () => {
  const w = world({ projectRoles: { ana: 'owner', cy: 'editor' } })
  await w.del('s2')
  for (const action of ['trash.restore', 'trash.purge']) {
    await assert.rejects(w.registry.run(w.agent('eve'), action, { shareId: 'share2' }), (error) => error.status === 403 && error.code === 'forbidden', action)
    await assert.rejects(w.registry.run(w.agent('cy'), action, { shareId: 'share2' }), (error) => error.status === 403, action)
    await assert.rejects(w.registry.run(w.agent('ben', ['slates:read', 'slates:write']), action, { shareId: 'share2' }), (error) => error.code === 'insufficient_scope', action)
  }
  assert.ok(await w.trash.findOne({ shareId: 'share2' }), 'still in the trash')
  assert.deepEqual(w.events.purged, [])
  // Ana owns the project: she restores Ben's slate, and it stays Ben's, in the project.
  assert.deepEqual(body(await w.registry.run(w.agent('ana'), 'trash.restore', { shareId: 'share2' })), { shareId: 'share2', restored: true, projectId: 'p1' })
  assert.equal((await w.slates.findOne({ shareId: 'share2' })).userId, 'ben')
  await assert.rejects(w.registry.run(w.agent('ana'), 'trash.restore', { shareId: 'share2' }), (error) => error.status === 404)
})

test('delete for good runs the removal and leaves nothing to restore', async () => {
  const w = world()
  await w.del('s1')
  assert.deepEqual(body(await w.registry.run(w.agent('ana'), 'trash.purge', { shareId: 'share1' })), { shareId: 'share1', purged: true })
  assert.deepEqual(w.events.purged, ['share1'])
  assert.equal(await w.trash.findOne({ shareId: 'share1' }), null)
  await assert.rejects(w.registry.run(w.agent('ana'), 'trash.restore', { shareId: 'share1' }), (error) => error.status === 404)
  assert.equal(w.registry.get('trash.purge').destructive, true)
})

test('the sweep deletes for good what has been in the trash 30 days, and keeps the rest', async () => {
  const w = world()
  await w.del('s1')
  w.later(10 * DAY)
  await w.del('s3')
  w.later(20 * DAY)
  assert.equal(await w.bin.sweep(), 1)
  assert.deepEqual(w.events.purged, ['share1'])
  assert.ok(await w.trash.findOne({ shareId: 'share3' }))
  w.later(10 * DAY)
  assert.equal(await w.bin.sweep(), 1)
  assert.deepEqual(w.trash.docs(), [])
})

test('Delete everywhere goes to the trash; deleting an account empties its trash at once', async () => {
  const read = (path) => readFile(new URL(`../web/app/server/${path}`, import.meta.url), 'utf8')
  const slates = await read('methods/slates.js')
  const del = slates.slice(slates.indexOf('export async function deleteOwnedSlate'), slates.indexOf('method[CONSTANTS.methods.slates.remove]'))
  assert.match(del, /await trash\.put\(slate,/)
  assert.doesNotMatch(del, /removeAsync/)
  // a new slate never takes the id of one in the trash
  assert.match(slates, /exists = await SlateTrash\.findOneAsync\(asId \? \{ _id: shareId \} : \{ shareId \}/)
  for (const file of ['methods/users.js', 'methods/organizations.js', 'methods/team-member-slates.js']) {
    const text = await read(file)
    assert.ok(text.indexOf('await purgeTrashOf(') > text.indexOf('await projectsCore.personGone('), `${file}: after the projects rule, which may delete more`)
  }
  // the hourly sweep
  assert.match(await read('trash/meteor.js'), /Meteor\.setInterval\(sweepSoon, 60 \* 60 \* 1000\)/)
})

// Review fixes (2026-11-30): a trashed slate keeps its address; deleting for good is claimed once;
// a restore never races a purge; deleting for good removes chat by share id too.

test('a trashed slate keeps its address: the owner is told it is in the trash, anyone else is turned away', async () => {
  const w = world({ projectRoles: { ana: 'owner' } })
  await w.del('s1')
  await w.del('s2')
  for (const key of ['share1', 's1', 'roadmap']) {
    const found = await w.bin.lookup({ userId: 'ana', kind: 'user' }, key)
    assert.equal(found.inTrash, true, key)
    assert.equal(found.mayRestore, true, key)
    assert.equal(found.entry.shareId, 'share1', key)
    assert.doesNotMatch(JSON.stringify(found), /secret plan/)
  }
  // a former collaborator (or anyone) finds it there, may not restore it, and gets no new slate there
  assert.equal((await w.bin.lookup({ userId: 'eve', kind: 'user' }, 'share1')).mayRestore, false)
  // the project's owner may restore Ben's slate in it
  assert.equal((await w.bin.lookup({ userId: 'ana', kind: 'user' }, 'share2')).mayRestore, true)
  assert.equal(await w.bin.lookup({ userId: 'ana', kind: 'user' }, 'nothing-here'), null)
  assert.equal(await w.bin.lookup({ userId: 'ana' }, { $ne: null }), null, 'never a query from a caller')
  // slates.get answers { inTrash } to who may restore, null to anyone else, before making a new id
  const slates = await readFile(new URL('../web/app/server/methods/slates.js', import.meta.url), 'utf8')
  const branch = slates.slice(slates.indexOf("} else if (user && !/^[a-zA-Z0-9]{8}$/.test(opts.shareId)) {"), slates.indexOf('const newId = await attempt(true)'))
  assert.match(branch, /const trashed = await trash\.lookup\(\{ userId: user\._id, kind: 'user' \}, opts\.shareId\)/)
  assert.match(branch, /if \(trashed\) return trashed\.mayRestore \? \{ inTrash: true, shareId: trashed\.entry\.shareId, name: trashed\.entry\.name \} : null/)
  assert.match(slates, /isTrashed: trash\.holds,/)
  const canvas = await readFile(new URL('../web/app/imports/ui/pages/Canvas.jsx', import.meta.url), 'utf8')
  assert.ok(canvas.indexOf('if (getSlate?.inTrash) {') < canvas.indexOf('if (getSlate?.exists === false) {'), 'the canvas sends it to the Trash page before it could make a slate')
})

test('a first save may take neither the id nor the share id of a slate in the trash', async () => {
  const w = world()
  await w.del('s1')
  const denied = () => Object.assign(new Error('save-denied'), { error: 'save-denied' })
  const made = []
  const deps = {
    slates: w.slates,
    saveCore: { create: async ({ row }) => { made.push(row); await w.slates.insertOne(row); return { created: true } } },
    access: memoryCollection(),
    guestViews: memoryCollection(),
    isTeamAdmin: async () => false,
    isTrashed: w.bin.holds,
    rememberInvitedEdit: async () => {},
    recordGuestEdit: async () => {},
    denied,
    now: T0,
  }
  const request = (id, shareId) => ({ slate: { shareId, options: { id }, nodes: [] } })
  // the old bookmark (the trashed share id) under a new id, and the trashed id under a new share id
  await assert.rejects(saveNativeSlate(deps, { _id: 'eve' }, request('fresh1', 'share1')), /save-denied/)
  await assert.rejects(saveNativeSlate(deps, { _id: 'ana' }, request('s1', 'fresh-share')), /save-denied/)
  assert.deepEqual(made, [])
  // anything else is a new slate as before
  await saveNativeSlate(deps, { _id: 'eve' }, request('fresh2', 'fresh-share2'))
  assert.equal(made.length, 1)
  assert.equal(await w.bin.holds({ id: 'fresh2', shareId: 'fresh-share2' }), false)
  assert.equal(await w.bin.holds({}), false)
})

test('restore refuses when another slate has its share id now: never two slates at one address', async () => {
  const w = world()
  await w.del('s1')
  await w.slates.insertOne({ _id: 'squatter', shareId: 'share1', userId: 'eve', options: { name: 'Blank' } })
  await assert.rejects(w.registry.run(w.agent('ana'), 'trash.restore', { shareId: 'share1' }), (error) => error.status === 409 && error.code === 'share_id_taken')
  assert.equal(w.slates.docs().filter((doc) => doc.shareId === 'share1').length, 1)
  assert.ok(await w.trash.findOne({ shareId: 'share1' }), 'still waiting in the trash')
})

test('delete for good claims the row once: two sweeps on two servers delete and log it once', async () => {
  const w = world()
  await w.del('s1')
  await w.del('s3')
  w.later(31 * DAY)
  const [a, b] = await Promise.all([w.bin.sweep(), w.bin.sweep()])
  assert.ok(a + b >= 2)
  assert.deepEqual(w.events.purged.sort(), ['share1', 'share3'], 'each one removed and logged once')
  assert.deepEqual(w.trash.docs(), [])
  // a row another server claimed (and is deleting) is left to it, and is not listed
  await w.slates.insertOne({ _id: 's4', shareId: 'share4', userId: 'ana', options: { name: 'Four' } })
  await w.del('s4')
  await w.trash.updateOne({ _id: 's4' }, { $set: { purgingAt: new Date(T0 + 31 * DAY) } })
  assert.equal(await w.bin.purgeRow(await w.trash.findOne({ _id: 's4' })), false)
  assert.deepEqual(body(await w.registry.run(w.agent('ana'), 'trash.list', {})).slates, [])
  // a server that stopped half way: its claim runs out and the next one finishes
  w.later(PURGE_LEASE_MS + 1000)
  assert.equal(await w.bin.purgeRow(await w.trash.findOne({ _id: 's4' })), true)
  assert.equal(w.events.purged.filter((id) => id === 'share4').length, 1)
})

test('restore never brings back a slate being deleted for good, and a purge never deletes a restored one', async () => {
  const w = world()
  await w.del('s1')
  // a purge has claimed the row (its removals are running): the restore is refused, nothing comes back
  let release
  const gate = new Promise((resolve) => { release = resolve })
  const slow = createTrash({
    slates: w.slates, trash: w.trash, withTransaction: runOnce, now: () => T0,
    onPurge: async () => { await gate },
  })
  const purging = slow.purgeRow(await w.trash.findOne({ _id: 's1' }))
  await new Promise((resolve) => setImmediate(resolve))
  await assert.rejects(w.registry.run(w.agent('ana'), 'trash.restore', { shareId: 'share1' }), (error) => error.status === 409 && error.code === 'being_deleted')
  assert.equal(await w.slates.findOne({ shareId: 'share1' }), null)
  release()
  assert.equal(await purging, true)
  assert.deepEqual(w.trash.docs(), [])
  // the other way round: restored first, the purge finds nothing to claim and removes nothing
  await w.del('s3')
  const row = await w.trash.findOne({ _id: 's3' })
  await w.registry.run(w.agent('ana'), 'trash.restore', { shareId: 'share3' })
  assert.equal(await w.bin.purgeRow(row), false)
  assert.ok(await w.slates.findOne({ shareId: 'share3' }))
  assert.deepEqual(w.events.purged, [])
})

test('delete for good removes chat by the share id too, and transcripts and versions', async () => {
  const sel = purgeSelectors({ _id: 's1', shareId: 'share1', userId: 'ana', slate: { creative: { model: { kind: 'workshop' } } } })
  const has = (collection, selector) => sel.some((row) => row.collection === collection && JSON.stringify(row.selector) === JSON.stringify(selector))
  assert.ok(has('messages', { slateShareId: 'share1' }), 'chat messages carry only slateShareId')
  assert.ok(has('messages', { slateId: 's1' }))
  assert.ok(has('transcripts', { slateShareId: 'share1' }))
  assert.ok(has('slateSnapshots', { slateId: 's1' }))
  for (const name of ['slateAccess', 'slateLinkSecrets', 'slateLinkUnlocks', 'comments', 'agentTasks']) assert.ok(has(name, { slateId: 's1' }), name)
  assert.ok(has('slatePresentations', { slateShareId: 'share1', userId: 'ana', workshop: { $exists: true } }))
  assert.ok(!purgeSelectors({ _id: 's2', shareId: null }).some((row) => 'slateShareId' in row.selector), 'no share id: nothing by share id')
  // every collection it names is one the Meteor side removes from
  const meteor = await readFile(new URL('../web/app/server/trash/meteor.js', import.meta.url), 'utf8')
  const table = meteor.slice(meteor.indexOf('const PURGED = {'), meteor.indexOf('}', meteor.indexOf('const PURGED = {')))
  for (const { collection } of sel) assert.match(table, new RegExp(`\\b${collection}: `), collection)
  assert.match(meteor, /for \(const \{ collection, selector \} of purgeSelectors\(row\)\) await PURGED\[collection\]\.removeAsync\(selector\)/)
})
