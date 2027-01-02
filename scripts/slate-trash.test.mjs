// Sharing safety (gap W1.4, 2026-11-30): the trash, free for everyone (server/trash). Delete moves a
// slate out of the slates collection into the trash for 30 days; its owner, or the owner of its
// project, and their agents list it and restore it (trash.list, trash.restore); only the person deletes
// for good (trash.purge, trash.purgeAll; trash-person-only.test.mjs); the hourly sweep deletes what is older.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createTrash, PURGE_ALL_FAILURES, PURGE_LEASE_MS, purgeSelectors, TRASH_DAYS } from '../web/app/server/trash/core.mjs'
import { saveNativeSlate } from '../web/app/server/methods/native-slate-save.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { memoryCollection, runOnce } from './sharing-test-stores.mjs'
import { createApiTokenService, API_TOKEN_SCOPES } from '../web/app/server/api-token-core.mjs'
import { principalFromUser } from '../web/app/server/actions/principal.mjs'
import { OVER } from './drawing-samples.mjs'
import { NOT_DELETABLE, removeSlates } from '../web/app/server/methods/slates-remove.mjs'

const DAY = 86400000
const T0 = Date.UTC(2026, 10, 30, 12)
const body = (result) => { const { mode: _mode, ...rest } = result.body ?? result; return rest }

function world({ projectRoles = {}, projects = ['p1'] } = {}) {
  let now = T0
  const slates = memoryCollection([
    { _id: 's1', shareId: 'share1', userId: 'ana', orgId: 't1', options: { name: 'Roadmap', url_name: 'roadmap' }, nodes: [{ options: { id: 'n1', text: 'secret plan' }, relationships: { associations: [] } }] },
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
    onPurge: async (rows) => events.purged.push(...rows.map((row) => row.shareId)),
    now: () => now,
  })
  const registry = createAppRegistry({ deps: { trash: bin }, now: () => now })
  const agent = (userId, scopes = ['slates:read', 'slates:write', 'slates:delete']) => ({ kind: 'agent', userId, tokenId: `t-${userId}`, tokenName: 'Agent', scopes })
  const person = (userId) => principalFromUser({ _id: userId }, API_TOKEN_SCOPES)
  const del = async (id) => bin.put(await slates.findOne({ _id: id }), { by: 'ana' })
  return { slates, trash, bin, events, registry, agent, person, del, later: (ms) => { now += ms } }
}

test('Delete moves a slate into the trash for 30 days: no door that reads slates finds it', async () => {
  const w = world()
  const row = await w.del('s1')
  assert.equal(TRASH_DAYS, 30)
  assert.equal(await w.slates.findOne({ shareId: 'share1' }), null)
  assert.equal(row.purgeAt.getTime(), T0 + 30 * DAY)
  assert.equal(row.slate.nodes[0].options.text, 'secret plan', 'kept whole, to come back')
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
  assert.deepEqual(back.nodes, [{ options: { id: 'n1', text: 'secret plan' }, relationships: { associations: [] } }])
  assert.equal(back.options.url_name, undefined)
  assert.equal(await w.trash.findOne({ shareId: 'share1' }), null)
  assert.deepEqual(w.events.restored, ['share1'])
  await w.del('s3')
  assert.equal(body(await w.registry.run(w.agent('ana'), 'trash.restore', { shareId: 'share3' })).projectId, null)
  assert.equal((await w.slates.findOne({ shareId: 'share3' })).projectId, undefined, 'its project is gone: among its owner\'s slates')
})

test('a slate comes back with its colors and fonts as plain values, its words as they were', async () => {
  const w = world()
  await w.slates.insertOne({ _id: 's9', shareId: 'share9', userId: 'ana', options: { name: 'Old; {one}' }, nodes: [{ options: { id: 'a', text: 'red;x:y', backgroundColor: 'red;x:y', lineColor: '#123456' } }] })
  await w.del('s9')
  await w.registry.run(w.agent('ana'), 'trash.restore', { shareId: 'share9' })
  const back = await w.slates.findOne({ shareId: 'share9' })
  assert.deepEqual(back.nodes[0].options, { id: 'a', text: 'red;x:y', backgroundColor: '#ffffff', lineColor: '#123456' })
  assert.equal(back.options.name, 'Old; {one}')
})

test('a slate comes back with the drawing it had, also one that is more than a slate draws at once: nothing stored is taken away', async () => {
  const w = world()
  await w.slates.insertOne({ _id: 's9', shareId: 'share9', userId: 'ana', options: { name: 'Old' }, nodes: [{ options: { id: 'a', text: 'kept', svgContent: OVER } }] })
  await w.del('s9')
  await w.registry.run(w.agent('ana'), 'trash.restore', { shareId: 'share9' })
  assert.deepEqual((await w.slates.findOne({ shareId: 'share9' })).nodes[0].options, { id: 'a', text: 'kept', svgContent: OVER })
})

test('permission denied: someone else, a project editor, a token without slates:delete; the project owner may', async () => {
  const w = world({ projectRoles: { ana: 'owner', cy: 'editor' } })
  await w.del('s2')
  for (const action of ['trash.restore', 'trash.purge']) {
    // Restated (2026-12-21): only a person deletes for good, so the rule of who may is asked of people there
    const as = action === 'trash.purge' ? w.person : w.agent
    // Restated with the trash's answers: whoever has no role on a slate hears what opening it says to them, that it is not there.
    await assert.rejects(w.registry.run(as('eve'), action, { shareId: 'share2' }), (error) => error.status === 404 && error.code === 'not_found', action)
    await assert.rejects(w.registry.run(as('cy'), action, { shareId: 'share2' }), (error) => error.status === 403 && error.code === 'forbidden', action)
    await assert.rejects(w.registry.run(w.agent('ben', ['slates:read', 'slates:write']), action, { shareId: 'share2' }), (error) => error.code === (action === 'trash.purge' ? 'person_required' : 'insufficient_scope'), action)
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
  assert.deepEqual(body(await w.registry.run(w.person('ana'), 'trash.purge', { shareId: 'share1' })), { shareId: 'share1', purged: true })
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
  // the share id generator (share-id.mjs, its taken check in slates.js) skips a slate in the trash, by id or share id
  assert.match(slates, /if \(await SlateTrash\.findOneAsync\(asId \? \{ _id: shareId \} : \{ shareId \}, \{ fields: \{ _id: 1 \} \}\)\) return true/)
  for (const file of ['methods/users.js', 'methods/team-member-slates.js']) {
    const text = await read(file)
    assert.ok(text.indexOf('await purgeTrashOf(') > text.indexOf('await projectsCore.personGone('), `${file}: after the projects rule, which may delete more`)
  }
  // deleting a team removes no account (2026-12-24), so it empties no account's trash
  assert.doesNotMatch(await read('methods/organizations.js'), /purgeTrashOf/)
  // the sweep, on one server at a time (singleton). Restated (2026-12-24): as often as a claim lapses, so that a deletion
  // whose server stopped is finished soon after
  assert.match(await read('trash/meteor.js'), /singleton\('trash\.sweep', PURGE_LEASE_MS, sweepSoon, \{ firstAfterMs: 5 \* 60 \* 1000 \}\)/)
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

test('the account of its former owner deleted while a slate is being restored: it comes back without their id', async () => {
  const slates = memoryCollection([{ _id: 'h', shareId: 'share-h', userId: 'ana', formerOwnerId: 'lee', heldOwnerId: 'lee', held: { classId: 'c' }, options: { name: 'Handed over' }, nodes: [] }])
  const trash = memoryCollection()
  let deleted = false
  const bin = createTrash({
    slates, trash, projectRoleOf: async () => null, projectExists: async () => true, ownedProjectIds: async () => [], onTrashed: async () => {}, onRestored: async () => {}, onPurge: async () => {},
    // between the read of the row and the write: account-data/private-rows.mjs
    withTransaction: async (action) => {
      if (deleted) await trash.updateMany({ 'slate.formerOwnerId': 'lee' }, { $unset: { 'slate.formerOwnerId': '' }, $set: { heldOwnerId: null, 'slate.heldOwnerId': null } })
      return runOnce(action)
    },
  })
  const restored = async () => { await bin.restore({ kind: 'person', userId: 'ana' }, 'share-h'); return slates.findOne({ _id: 'h' }) }
  await bin.put({ _id: 'h' }, { by: 'ana' })
  const whose = (row) => [row.formerOwnerId, row.heldOwnerId, row.held.classId]
  assert.deepEqual(whose(await restored()), ['lee', 'lee', 'c'], 'kept while the account is there')
  await bin.put({ _id: 'h' }, { by: 'ana' })
  deleted = true
  assert.deepEqual(whose(await restored()), [undefined, null, 'c'])
  // held for nobody: in the trash too
  assert.deepEqual((({ heldOwnerId, held }) => [heldOwnerId, held])(await bin.put({ _id: 'h' }, { by: 'ana' })), [null, { classId: 'c' }])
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
  // presentations go in the same step, not by this list (deleted-slates/core.mjs removePresentations)
  assert.ok(!sel.some((row) => row.collection === 'slatePresentations'))
  assert.ok(!purgeSelectors({ _id: 's2', shareId: null }).some((row) => 'slateShareId' in row.selector), 'no share id: nothing by share id')
  // one field each, by the slate's id or its share id
  for (const { collection, selector } of sel) assert.deepEqual(Object.values(selector).length === 1 && ['s1', 'share1'].includes(Object.values(selector)[0]), true, collection)
  // the Meteor side removes each by its collection's name, the one way every deletion for good uses
  const meteor = await readFile(new URL('../web/app/server/trash/meteor.js', import.meta.url), 'utf8')
  // (restated 2026-12-24: a group of slates at once)
  assert.match(meteor, /await deletedSlates\.removeParts\(rows\)/)
  const deleted = await readFile(new URL('../web/app/server/deleted-slates/meteor.js', import.meta.url), 'utf8')
  assert.match(deleted, /createDeletedSlates\(\{ deleted: DeletedSlates\.rawCollection\(\), parts: raw, users: raw\('users'\), onRecorded: \(rows\) => openedRows\.forgetSlates\(rows\), removePresentations: removePresentationsMadeFrom \}\)/)
})

// Empty the trash (owner 2026-12-02: "should be able to delete all permanently up top"): one call
// deletes for good every slate the person could delete for good one by one, with the same removals.

test('empty the trash: deletes for good what you could delete one by one, never anyone else\'s', async () => {
  const w = world({ projectRoles: { ana: 'owner', cy: 'editor' } })
  await w.slates.insertOne({ _id: 's5', shareId: 'share5', userId: 'eve', orgId: 't1', options: { name: 'Eve\'s own' } })
  await w.slates.insertOne({ _id: 's6', shareId: 'share6', userId: 'cy', orgId: 't1', projectId: 'p1', options: { name: 'Cy in Ana\'s project' } })
  for (const id of ['s1', 's2', 's3', 's5', 's6']) await w.del(id)
  // the count the page shows is what it deletes
  assert.equal(body(await w.registry.run(w.agent('ana'), 'trash.list', {})).total, 4)
  assert.equal(body(await w.registry.run(w.agent('eve'), 'trash.list', {})).total, 1)
  assert.equal(body(await w.registry.run(w.agent('cy'), 'trash.list', {})).total, 1, 'a project editor: only her own')
  // an editor of the project empties hers only: Ben's slate in the project stays
  assert.deepEqual(body(await w.registry.run(w.person('cy'), 'trash.purgeAll', {})), { purged: 1, failed: 0, more: false })
  assert.deepEqual(w.events.purged, ['share6'])
  // Ana: her own and Ben's in the project she owns; never Eve's
  assert.deepEqual(body(await w.registry.run(w.person('ana'), 'trash.purgeAll', {})), { purged: 3, failed: 0, more: false })
  assert.deepEqual(w.events.purged.slice(1).sort(), ['share1', 'share2', 'share3'], 'each removed and logged once (onPurge)')
  assert.deepEqual(w.trash.docs().map((row) => row.shareId), ['share5'], 'Eve\'s stays in her trash')
  assert.equal(body(await w.registry.run(w.agent('ana'), 'trash.list', {})).total, 0)
  // again: nothing left, nothing removed twice
  assert.deepEqual(body(await w.registry.run(w.person('ana'), 'trash.purgeAll', {})), { purged: 0, failed: 0, more: false })
  assert.equal(w.events.purged.length, 4)
  // no token may, whatever its permissions; nor may a call with fields it does not declare
  for (const scopes of [['slates:read', 'slates:write'], API_TOKEN_SCOPES])
    await assert.rejects(w.registry.run(w.agent('eve', scopes), 'trash.purgeAll', {}), (error) => error.status === 403 && error.code === 'person_required')
  await assert.rejects(w.registry.run(w.person('eve'), 'trash.purgeAll', { userId: 'ana' }), (error) => error.status === 400)
  assert.ok(await w.trash.findOne({ shareId: 'share5' }))
  const action = w.registry.get('trash.purgeAll')
  assert.equal(action.destructive, true)
  assert.equal(action.scope, 'slates:delete')
  assert.ok(['optional', 'required'].includes(action.idempotency))
  assert.equal(await w.bin.purgeAll(null).then((out) => out.purged), 0, 'no one signed in: nothing')
})

test('empty the trash walks in batches, stops at its limit with more: true, and passes rows it may not touch', async () => {
  const w = world()
  // Eve's slates sit in a project Ana's drive lists, but the project rule says Ana is not its owner
  // (mayManage, the rule of the single delete, decides): they are in her query, never deleted.
  const purged = []
  const bin = createTrash({
    slates: w.slates, trash: w.trash, withTransaction: runOnce, now: () => T0,
    projectRoleOf: async () => 'editor',
    ownedProjectIds: async (userId) => (userId === 'ana' ? ['p9'] : []),
    onPurge: async (rows) => { purged.push(...rows.map((row) => row.shareId)) },
  })
  for (let i = 0; i < 12; i += 1) {
    const n = String(i).padStart(2, '0')
    await w.slates.insertOne({ _id: `x${n}a`, shareId: `ana${i}`, userId: 'ana', options: { name: `A${i}` } })
    await w.slates.insertOne({ _id: `x${n}b`, shareId: `eve${i}`, userId: 'eve', projectId: 'p9', options: { name: `E${i}` } })
  }
  for (const doc of w.slates.docs()) if (/^x\d\d[ab]$/.test(doc._id)) await bin.put(doc)
  // a row another server is deleting is left to it
  await w.trash.updateOne({ _id: 'x11a' }, { $set: { purgingAt: new Date(T0) } })
  const ana = { userId: 'ana', kind: 'user' }
  assert.equal(await bin.count(ana), 11)
  assert.deepEqual(await bin.purgeAll(ana, { batch: 3, max: 5 }), { purged: 5, failed: 0, more: true })
  assert.deepEqual(await bin.purgeAll(ana, { batch: 3, max: 5 }), { purged: 5, failed: 0, more: true })
  assert.deepEqual(await bin.purgeAll(ana, { batch: 3, max: 5 }), { purged: 1, failed: 0, more: false })
  assert.deepEqual(await bin.purgeAll(ana, { batch: 3, max: 5 }), { purged: 0, failed: 0, more: false })
  assert.equal(purged.length, 11)
  assert.ok(purged.every((id) => id.startsWith('ana')), 'never Eve\'s')
  assert.deepEqual(w.trash.docs().filter((row) => row.userId === 'ana').map((row) => row._id), ['x11a'])
  assert.equal(w.trash.docs().filter((row) => row.userId === 'eve').length, 12)
  // a list longer than one page still counts every row
  assert.equal((await bin.list({ userId: 'eve', kind: 'user' }, { limit: 5 })).total, 12)
})

test('the Trash page: Delete all up top with the count, a confirm that names it, rate-limited', async () => {
  const page = await readFile(new URL('../web/app/imports/ui/pages/Trash.jsx', import.meta.url), 'utf8')
  assert.match(page, /actions=\{actions\}/, 'in the page header, right side')
  // Restated (2026-12-24): the count leaves out slates being deleted, and the call carries a key of its own, so that the
  // same request sent again after a lost connection is answered once (behavior in trash-page.test.mjs)
  assert.match(page, /const actions = rows && rows\.length > 0 && left > 0 \?/, 'hidden when the trash is empty')
  assert.match(page, /`Delete all \(\$\{left\.toLocaleString\('en-US'\)\}\)`/)
  assert.match(page, /variant="outlined" color="error"[^>]*onClick=\{\(\) => purgeAll\(\)\}/, 'the row button\'s destructive outline')
  assert.match(page, /title: `Delete \$\{slatesWord\(count\)\}\?`/)
  assert.match(page, /This cannot be undone\./)
  assert.match(page, /label: `Delete \$\{slatesWord\(count\)\}`, return: true \}, \{ key: 'keep', label: 'Cancel', return: false \}/)
  assert.match(await readFile(new URL('../web/app/imports/api/common/trash-page.mjs', import.meta.url), 'utf8'), /once\('trash\.purgeAll', \{\}\)/)
  const meteor = await readFile(new URL('../web/app/server/trash/meteor.js', import.meta.url), 'utf8')
  assert.match(meteor, /DDPRateLimiter\.addRule\(\{ type: 'method', name: emptyTrash, userId: \(userId\) => Boolean\(userId\) \}, 5, 60000\)/)
  assert.match(meteor, /const emptyTrash = \(name\) => name === 'trash\.purgeAll'/)
})

test('empty the trash: a slate whose removals fail stops nothing else, is counted, and is left to the sweep', async () => {
  const w = world()
  const purged = []
  const failures = []
  const bin = createTrash({
    slates: w.slates, trash: w.trash, withTransaction: runOnce, now: () => T0,
    // Restated (2026-12-24): a group goes together; when it fails, each of its slates is deleted on its own
    onPurge: async (rows) => {
      if (rows.some((row) => row.shareId === 'bad1' || row.shareId === 'bad2')) throw new Error('store down')
      purged.push(...rows.map((row) => row.shareId))
    },
  })
  for (const id of ['ok1', 'bad1', 'ok2', 'bad2', 'ok3']) await w.slates.insertOne({ _id: `y-${id}`, shareId: id, userId: 'ana', options: { name: id } })
  for (const doc of w.slates.docs()) if (doc._id.startsWith('y-')) await bin.put(doc)
  const ana = { userId: 'ana', kind: 'user' }
  const answer = await bin.purgeAll(ana, { onFailure: (error, row) => failures.push([error.message, row.shareId]) })
  assert.deepEqual(answer, { purged: 3, failed: 2, more: false }, 'the answer says how many went, and how many did not')
  assert.deepEqual(purged.sort(), ['ok1', 'ok2', 'ok3'])
  assert.deepEqual(failures.map(([, id]) => id).sort(), ['bad1', 'bad2'])
  // the failed rows keep their claim: out of the list and of the next call, until the lease lapses and the sweep takes them
  assert.deepEqual(w.trash.docs().map((row) => row.shareId).sort(), ['bad1', 'bad2'])
  assert.ok(w.trash.docs().every((row) => row.purgingAt))
  assert.deepEqual(await bin.purgeAll(ana), { purged: 0, failed: 0, more: false })
  // too many failures in one call: it stops (more: true) instead of failing on every row
  const many = createTrash({ slates: w.slates, trash: w.trash, withTransaction: runOnce, now: () => T0, onPurge: async () => { throw new Error('store down') } })
  for (let i = 0; i < 8; i += 1) await w.slates.insertOne({ _id: `z${i}`, shareId: `z${i}`, userId: 'bo', options: { name: `z${i}` } })
  for (const doc of w.slates.docs()) if (/^z\d$/.test(doc._id)) await many.put(doc)
  // Restated (2026-12-24): what it had begun is counted and finished by the sweep, what it had not is back in the list
  const bo = { userId: 'bo', kind: 'user' }
  assert.deepEqual(await many.purgeAll(bo, { batch: 1 }), { purged: 0, failed: PURGE_ALL_FAILURES, more: true })
  assert.equal((await many.list(bo)).total, 8 - PURGE_ALL_FAILURES)
})

// ---- guests ----------------------------------------------------------------------------------------------------
// A guest cleans up its own slates (posture audit 2026-12-11: "Guests get 403 deleting their own slates"). The
// Slates page's and the menus' Delete (slates.remove → methods/slates-remove.mjs) runs the slates.delete action
// for a guest by the rule a member's delete follows: the slate's owner, or the owner of its project. Here over
// the real pieces a delete goes through: the session principal (principal.mjs), the registry, the slate rule
// (api-token-core.mjs authorizeTokenForSlate) and the trash (trash/core.mjs): the slate goes to the trash for 30
// days, the guest's Trash lists it and restore brings it back; nobody else's slate is touched.
const G0 = Date.UTC(2026, 11, 12, 12)

function guestWorld() {
  const slates = memoryCollection([
    { _id: 'g1', shareId: 'guestOwn1', userId: 'guest-a', options: { id: 'g1', name: 'My first board', isPrivate: true }, nodes: [{ options: { id: 'n1', text: 'idea' } }] },
    { _id: 'g2', shareId: 'guestOwn2', userId: 'guest-a', options: { id: 'g2', name: 'Second board', isPrivate: true }, nodes: [] },
    { _id: 'm1', shareId: 'memberOne', userId: 'member-b', orgId: 't1', options: { id: 'm1', name: 'Team plan', isPublic: true }, nodes: [] },
    { _id: 'o1', shareId: 'otherGuest', userId: 'guest-c', options: { id: 'o1', name: 'Another guest', isPublic: true }, nodes: [] },
  ])
  const grants = memoryCollection([
    // anyone with the link may edit the member's and the other guest's slates: editing is not deleting
    { _id: 'a1', slateId: 'm1', type: 'public', userId: null, slateAccessPermissionId: 'EDIT' },
    { _id: 'a2', slateId: 'o1', type: 'public', userId: null, slateAccessPermissionId: 'EDIT' },
  ])
  const trash = memoryCollection()
  const bin = createTrash({ slates, trash, withTransaction: runOnce, now: () => G0 })
  const tokens = createApiTokenService({
    apiTokens: { findOneAsync: async () => null, updateAsync: async () => 0 },
    users: { findOneAsync: async () => null },
    slates: { findOneAsync: (query) => slates.findOne(query) },
    slateAccess: { find: (query) => ({ fetchAsync: () => grants.find({ slateId: query.slateId, type: query.type }).toArray() }) },
    now: () => G0,
  })
  const trashed = []
  const registry = createAppRegistry({
    deps: {
      authorizeTokenForSlate: tokens.authorizeTokenForSlate,
      // a member's session rule (mount.js resolveSlateForUser), read here through the same slate rule
      resolveSlateForUser: async (shareId, userId) => {
        const { slate, access } = await tokens.authorizeTokenForSlate({ _id: null, userId, name: null }, shareId, false)
        return slate ? { slate, canRead: Boolean(access?.role), canEdit: Boolean(access?.canEdit) } : null
      },
      trash: bin,
      // methods/slates.js deleteOwnedSlate: into the trash, by whoever asked
      deleteSlate: async (slate) => { const row = await bin.put(slate, { by: 'session' }); if (row) trashed.push(row.shareId); return { deleted: Boolean(row) } },
    },
    now: () => G0,
  })
  // the web's batch (methods/slates.js): rows by the ids the page holds
  const slateRows = (ids) => slates.find({ _id: { $in: ids } }, { projection: { _id: 1, shareId: 1 } }).toArray()
  const guest = (id) => principalFromUser({ _id: id, isAnonymous: true }, API_TOKEN_SCOPES)
  const member = (id) => principalFromUser({ _id: id }, API_TOKEN_SCOPES)
  return { slates, trash, bin, registry, slateRows, guest, member, trashed }
}

test('a guest moves its own slate to the trash from the Slates page, and restores it', async () => {
  const w = guestWorld()
  const ana = w.guest('guest-a')
  assert.equal(ana.kind, 'guest')
  assert.deepEqual(await removeSlates({ registry: w.registry, slateRows: w.slateRows }, ana, ['g1']), { deleted: 1 })
  assert.equal(await w.slates.findOne({ _id: 'g1' }), null, 'out of the slates collection')
  const row = await w.trash.findOne({ _id: 'g1' })
  assert.equal(row.userId, 'guest-a')
  assert.equal(row.purgeAt.getTime(), G0 + TRASH_DAYS * DAY, 'kept 30 days')
  // the guest's Trash page lists it, and Restore brings it back whole
  const listed = await w.registry.run(ana, 'trash.list', {})
  assert.deepEqual(listed.body.slates.map((s) => s.shareId), ['guestOwn1'])
  const restored = await w.registry.run(ana, 'trash.restore', { shareId: 'guestOwn1' })
  assert.equal(restored.body.restored, true)
  assert.equal((await w.slates.findOne({ _id: 'g1' })).nodes[0].options.text, 'idea')
})

test('a guest deletes several of its own slates at once; the canvas menu deletes by the same rule', async () => {
  const w = guestWorld()
  const ana = w.guest('guest-a')
  assert.deepEqual(await removeSlates({ registry: w.registry, slateRows: w.slateRows }, ana, ['g1', 'g2']), { deleted: 2 })
  assert.deepEqual(w.trashed.sort(), ['guestOwn1', 'guestOwn2'])
})

test('a guest cannot delete someone else\'s slate, even one it may edit by its link: 403, nothing moved', async () => {
  const w = guestWorld()
  const ana = w.guest('guest-a')
  for (const id of ['m1', 'o1']) {
    // the page shows why, not "not deletable"
    await assert.rejects(removeSlates({ registry: w.registry, slateRows: w.slateRows }, ana, [id]), { status: 403, message: NOT_DELETABLE })
  }
  await assert.rejects(w.registry.run(ana, 'slates.delete', { shareId: 'memberOne' }), { status: 403 })
  assert.ok(await w.slates.findOne({ _id: 'm1' }))
  assert.ok(await w.slates.findOne({ _id: 'o1' }))
  assert.deepEqual(w.trashed, [])
  // a mixed batch deletes the guest's own and leaves the rest (the page says how many it left)
  assert.deepEqual(await removeSlates({ registry: w.registry, slateRows: w.slateRows }, ana, ['g1', 'm1', 'o1']), { deleted: 1 })
  assert.deepEqual(w.trashed, ['guestOwn1'])
  // nor restore another's slate from the trash
  await w.registry.run(w.member('member-b'), 'slates.delete', { shareId: 'memberOne' })
  await assert.rejects(w.registry.run(ana, 'trash.restore', { shareId: 'memberOne' }), { status: 404, code: 'not_found' })
  assert.deepEqual((await w.registry.run(ana, 'trash.list', {})).body.slates.map((s) => s.shareId), ['guestOwn1'])
})

test('the same ownership check as a member: a member deletes only its own slate too', async () => {
  const w = guestWorld()
  await assert.rejects(removeSlates({ registry: w.registry, slateRows: w.slateRows }, w.member('member-b'), ['g1']), { status: 403 })
  assert.deepEqual(await removeSlates({ registry: w.registry, slateRows: w.slateRows }, w.member('member-b'), ['m1']), { deleted: 1 })
  // signed out: nothing
  await assert.rejects(removeSlates({ registry: w.registry, slateRows: w.slateRows }, null, ['g1']), { status: 403 })
})

test('a slate in the trash whose owner left the team: a team\'s owner manages it, a teacher never gets a student\'s', async () => {
  for (const classes of [false, true]) {
    const slates = memoryCollection([{ _id: 'm1', shareId: 'maya1', userId: 'maya', orgId: 't1', options: { name: 'Essay', isPrivate: true } }])
    const members = new Set(['maya', 'lead'])
    const bin = createTrash({
      slates, trash: memoryCollection(), withTransaction: runOnce, now: () => T0,
      inTeam: async (id) => members.has(id), teamsOwnedBy: async (id) => (id === 'lead' ? ['t1'] : []), classesTeam: async () => classes,
    })
    const as = (userId) => ({ kind: 'person', userId })
    const seen = async (id) => (await bin.list(as(id))).slates.map((row) => [row.shareId, row.yours])
    await bin.put(await slates.findOne({ _id: 'm1' }), { by: 'maya' })
    assert.deepEqual([await seen('maya'), await seen('lead')], [[['maya1', true]], []], 'while Maya is in the team it is Maya\'s')
    members.delete('maya')
    const [holder, other] = classes ? ['maya', 'lead'] : ['lead', 'maya']
    assert.deepEqual([await seen(holder), await seen(other)], [[['maya1', true]], []], classes ? 'a student\'s work stays theirs' : 'the team keeps its work')
    assert.equal(await bin.count(as(other)), 0)
    await assert.rejects(bin.restore(as(other), 'maya1'), { code: 'not_found' })
    await assert.rejects(bin.purge(as(other), 'maya1'), { code: 'not_found' })
    await bin.restore(as(holder), 'maya1')
    assert.equal((await slates.findOne({ _id: 'm1' })).userId, holder)
  }
  // which teams hold a teacher's classes: the roster's mark, or a school's LMS connected to the team
  const meteor = await readFile(new URL('../web/app/server/trash/meteor.js', import.meta.url), 'utf8')
  // (teams/classes-team.mjs: the roster's mark, the mark an LMS leaves for good, or one still connected)
  assert.match(meteor, /classesTeam: \(orgId\) => isClassesTeam\(\{ organizations: Organizations\.rawCollection\(\), ltiPlatforms: Organizations\.rawDatabase\(\)\.collection\('ltiPlatforms'\) \}, orgId\)/)
  assert.match(await readFile(new URL('../web/app/server/lti/meteor.js', import.meta.url), 'utf8'), /new Mongo\.Collection\('ltiPlatforms'\)/)
})

test('someone leaves a team: what they deleted goes to whoever takes over their slates, but a student\'s stays theirs', async () => {
  for (const classes of [false, true]) {
    const slates = memoryCollection([{ _id: 'm1', shareId: 'maya1', userId: 'maya', orgId: 't1', options: { name: 'Essay', isPrivate: true } }])
    const members = new Set(['maya', 'lead'])
    const bin = createTrash({
      slates, trash: memoryCollection(), withTransaction: runOnce, now: () => T0,
      inTeam: async (id) => members.has(id), teamsOwnedBy: async (id) => (id === 'lead' ? ['t1'] : []), classesTeam: async (id) => classes && id === 't1',
    })
    const as = (userId) => ({ kind: 'person', userId })
    await bin.put(await slates.findOne({ _id: 'm1' }), { by: 'maya' })
    // teams.leave, organizations.removeMember and the company directory all hand over through this
    assert.equal(await bin.handOver('t1', 'maya', 'lead'), classes ? 0 : 1)
    members.delete('maya')
    const [holder, other] = classes ? ['maya', 'lead'] : ['lead', 'maya']
    assert.equal(await bin.count(as(other)), 0)
    await assert.rejects(bin.restore(as(other), 'maya1'), { code: 'not_found' })
    await bin.restore(as(holder), 'maya1')
    assert.equal((await slates.findOne({ _id: 'm1' })).userId, holder)
  }
})
