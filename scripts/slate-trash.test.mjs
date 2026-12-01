// Sharing safety (gap W1.4, 2026-11-30): the trash, free for everyone (server/trash). Delete moves a
// slate out of the slates collection into the trash for 30 days; its owner, or the owner of its
// project, and their agents list it, restore it or delete it for good (trash.list, trash.restore,
// trash.purge); the hourly sweep deletes what is older.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createTrash, TRASH_DAYS } from '../web/app/server/trash/core.mjs'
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
