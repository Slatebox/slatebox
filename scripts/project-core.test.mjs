// The projects core (server/projects/core.mjs) on in-memory collections: making drives and folders
// (the depth cap), who may move which slate where, deleting a drive (the owner's slates deleted,
// everyone else's given back), sharing and unsharing a person, a team, an address and the link (and
// rotating it), team grants, a removed member, invitations claimed at sign-in, and the activity log.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { projectWorld } from './project-test-stores.mjs'
import { accessIds } from '../web/app/server/projects/core.mjs'
import { createProjectsApi } from '../web/app/server/projects/api.mjs'
import { createProjectsHost } from '../web/app/server/projects/host.mjs'

const refuses = (promise, status, code) => assert.rejects(promise, (error) => error.status === status && (!code || error.code === code))

async function withDrive(w = projectWorld()) {
  const drive = await w.core.create(w.person('ana'), { name: '  Platform   team ', description: 'Our architecture' })
  return { w, drive }
}

test('a person makes a drive: they own it, it is their team\'s, and the log says so', async () => {
  const { w, drive } = await withDrive()
  assert.equal(drive.name, 'Platform team')
  assert.equal(drive.kind, 'drive')
  assert.equal(drive.role, 'owner')
  assert.equal(drive.orgId, 't1')
  assert.equal(drive.driveId, drive.projectId)
  assert.equal(drive.url, `https://app.example/projects/${drive.projectId}`)
  assert.deepEqual(w.recorded.map((e) => e.action), ['project.created'])
  assert.deepEqual(w.recorded[0].target, { type: 'project', id: drive.projectId, name: 'Platform team' })
  const fay = await w.core.create(w.person('fay'), { name: 'Mine' })
  assert.equal(fay.orgId, null, 'someone in no team has a personal drive')
})

test('a guest account cannot make projects; names are checked', async () => {
  const w = projectWorld()
  await refuses(w.core.create(w.person('gus'), { name: 'x' }), 403, 'registration_required')
  await refuses(w.core.create(w.person('ana'), { name: '   ' }), 400)
  await refuses(w.core.create(w.person('ana'), { name: 'x'.repeat(121) }), 400)
  await refuses(w.core.create(w.person('ana'), { name: 'ok', color: 99 }), 400)
})

// Restated (project folders, 2026-11-30): the cap went from three to six (a repository's tree fits);
// the boundary is checked the same way, six allowed and the seventh refused.
test('folders nest at most six deep, and only an editor makes them', async () => {
  const { w, drive } = await withDrive()
  const chain = []
  let parentId = drive.projectId
  for (const name of ['A', 'B', 'C', 'D', 'E', 'F']) {
    const folder = await w.core.create(w.person('ana'), { name, parentId })
    chain.push(folder)
    parentId = folder.projectId
  }
  const [a] = chain
  assert.deepEqual(chain.map((f) => f.depth), [1, 2, 3, 4, 5, 6])
  assert.equal(chain[5].driveId, drive.projectId)
  await refuses(w.core.create(w.person('ana'), { name: 'G', parentId: chain[5].projectId }), 400)
  // no role: as if it did not exist; a viewer: refused
  await refuses(w.core.create(w.person('ben'), { name: 'x', parentId: drive.projectId }), 404)
  await w.core.share(w.person('ana'), drive.projectId, { userId: 'ben', role: 'viewer' })
  await refuses(w.core.create(w.person('ben'), { name: 'x', parentId: drive.projectId }), 403)
  await w.core.share(w.person('ana'), drive.projectId, { userId: 'ben', role: 'editor' })
  const byBen = await w.core.create(w.person('ben'), { name: 'Ben\'s', parentId: a.projectId })
  assert.equal(byBen.role, 'editor')
  assert.ok(w.recorded.some((e) => e.action === 'project.folder_created'))
})

test('get answers the way up, the folders in it and its slate count', async () => {
  const { w, drive } = await withDrive()
  const a = await w.core.create(w.person('ana'), { name: 'A', parentId: drive.projectId })
  const b = await w.core.create(w.person('ana'), { name: 'B', parentId: a.projectId })
  await w.slate('s1', 'ana', b.projectId)
  const got = await w.core.get(w.person('ana'), b.projectId)
  assert.deepEqual(got.path.map((p) => p.projectId), [drive.projectId, a.projectId])
  assert.equal(got.slateCount, 1)
  assert.equal(got.ownerName, 'Ana Lima')
  const top = await w.core.get(w.person('ana'), drive.projectId)
  assert.deepEqual(top.folders.map((f) => f.name), ['A'])
  await refuses(w.core.get(w.person('ben'), drive.projectId), 404)
  await refuses(w.core.get(w.person('ana'), 'nope'), 404)
})

test('an owner with no name: their team reads the start of their address as before, someone outside it never does', async () => {
  const w = projectWorld({ users: [{ _id: 'nan', orgId: 't1', emails: [{ address: 'nan.private@example.com', verified: true }] }] })
  const drive = await w.core.create(w.person('nan'), { name: 'Plans' })
  for (const userId of ['ben', 'eve']) await w.core.share(w.person('nan'), drive.projectId, { userId, role: 'viewer' })
  assert.equal((await w.core.get(w.person('ben'), drive.projectId)).ownerName, 'nan.private')
  assert.equal((await w.core.get(w.person('eve'), drive.projectId)).ownerName, 'A Slatebox user')
})

test('list: owned drives first, then shared, each with the caller\'s role; parentId lists folders', async () => {
  const w = projectWorld()
  const mine = await w.core.create(w.person('ben'), { name: 'Zeta' })
  const theirs = await w.core.create(w.person('ana'), { name: 'Alpha' })
  await w.core.share(w.person('ana'), theirs.projectId, { userId: 'ben', role: 'commenter' })
  const listed = await w.core.list(w.person('ben'))
  assert.deepEqual(listed.map((p) => [p.name, p.role]), [['Zeta', 'owner'], ['Alpha', 'commenter']])
  await w.core.create(w.person('ana'), { name: 'F', parentId: theirs.projectId })
  assert.deepEqual((await w.core.list(w.person('ben'), { parentId: theirs.projectId })).map((p) => p.name), ['F'])
  assert.equal(mine.role, 'owner')
})

test('update: managers rename the drive, editors rename folders, managers move folders within the depth cap', async () => {
  const { w, drive } = await withDrive()
  const a = await w.core.create(w.person('ana'), { name: 'A', parentId: drive.projectId })
  const b = await w.core.create(w.person('ana'), { name: 'B', parentId: a.projectId })
  const c = await w.core.create(w.person('ana'), { name: 'C', parentId: drive.projectId })
  await w.core.share(w.person('ana'), drive.projectId, { userId: 'ben', role: 'editor' })
  await refuses(w.core.update(w.person('ben'), drive.projectId, { name: 'Renamed' }), 403)
  assert.equal((await w.core.update(w.person('ben'), a.projectId, { name: 'A2' })).name, 'A2')
  await refuses(w.core.update(w.person('ben'), b.projectId, { parentId: c.projectId }), 403)
  await w.core.share(w.person('ana'), drive.projectId, { userId: 'ben', role: 'manager' })
  const renamed = await w.core.update(w.person('ben'), drive.projectId, { name: 'Platform' })
  assert.equal(renamed.name, 'Platform')
  assert.ok(w.recorded.some((e) => e.action === 'project.renamed' && e.details.from === 'Platform team' && e.details.to === 'Platform'))
  // a folder moves with its folders; never into itself, never past the cap, never to another drive
  const moved = await w.core.update(w.person('ben'), a.projectId, { parentId: c.projectId })
  assert.equal(moved.depth, 2)
  assert.equal((await w.projects.findOne({ _id: b.projectId })).depth, 3)
  await refuses(w.core.update(w.person('ana'), c.projectId, { parentId: b.projectId }), 400)
  const other = await w.core.create(w.person('ana'), { name: 'Other' })
  await refuses(w.core.update(w.person('ana'), c.projectId, { parentId: other.projectId }), 400)
  await refuses(w.core.update(w.person('ana'), drive.projectId, { parentId: other.projectId }), 400)
  // B is three deep now: three more levels go under it, then nothing
  let under = b.projectId
  for (const name of ['B1', 'B2', 'B3']) under = (await w.core.create(w.person('ana'), { name, parentId: under })).projectId
  assert.equal((await w.projects.findOne({ _id: under })).depth, 6)
  await refuses(w.core.create(w.person('ana'), { name: 'B4', parentId: under }), 400)
  // a folder with three levels under it cannot go below depth two (its bottom would be seven deep)
  const y = await w.core.create(w.person('ana'), { name: 'Y', parentId: drive.projectId })
  const d1 = await w.core.create(w.person('ana'), { name: 'D1', parentId: y.projectId })
  const d2 = await w.core.create(w.person('ana'), { name: 'D2', parentId: d1.projectId })
  const d3 = await w.core.create(w.person('ana'), { name: 'D3', parentId: d2.projectId })
  assert.equal(d3.depth, 4)
  await refuses(w.core.update(w.person('ana'), y.projectId, { parentId: b.projectId }), 400)
  const x = await w.core.create(w.person('ana'), { name: 'X', parentId: drive.projectId })
  const x2 = await w.core.create(w.person('ana'), { name: 'X2', parentId: x.projectId })
  // Y (height 3) under X2 (depth 2) ends at 6: allowed, and its folders shift down with it
  await w.core.update(w.person('ana'), y.projectId, { parentId: x2.projectId })
  assert.equal((await w.projects.findOne({ _id: d3.projectId })).depth, 6)
  await refuses(w.core.update(w.person('ana'), d1.projectId, { parentId: d3.projectId }), 400)
})

test('update: recipes pause for a whole project, by a manager, in the log', async () => {
  const { w, drive } = await withDrive()
  const folder = await w.core.create(w.person('ana'), { name: 'F', parentId: drive.projectId })
  await w.core.share(w.person('ana'), drive.projectId, { userId: 'ben', role: 'editor' })
  await refuses(w.core.update(w.person('ben'), drive.projectId, { recipesPaused: true }), 403)
  await refuses(w.core.update(w.person('ana'), folder.projectId, { recipesPaused: true }), 400)
  const paused = await w.core.update(w.person('ana'), drive.projectId, { recipesPaused: true })
  assert.equal(paused.recipesPaused, true)
  assert.ok(w.recorded.some((e) => e.action === 'project.recipes_paused' && e.details.mode === 'paused'))
})

test('moving slates: the owner into what they edit, out of anything; a manager within their drive', async () => {
  const { w, drive } = await withDrive()
  const other = await w.core.create(w.person('cy'), { name: 'Cy\'s' })
  const folder = await w.core.create(w.person('ana'), { name: 'F', parentId: drive.projectId })
  await w.slate('b1', 'ben')
  // Ben has no role in Ana's drive: he cannot put his slate there
  await refuses(w.core.moveSlate(w.person('ben'), 's-b1', drive.projectId), 404)
  await w.core.share(w.person('ana'), drive.projectId, { userId: 'ben', role: 'viewer' })
  await refuses(w.core.moveSlate(w.person('ben'), 's-b1', drive.projectId), 403)
  await w.core.share(w.person('ana'), drive.projectId, { userId: 'ben', role: 'editor' })
  assert.deepEqual(await w.core.moveSlate(w.person('ben'), 's-b1', folder.projectId), { shareId: 's-b1', projectId: folder.projectId, moved: true })
  const moved = await w.slates.findOne({ _id: 'b1' })
  assert.equal(moved.projectId, folder.projectId)
  assert.equal(moved.userId, 'ben', 'putting a slate in a drive never changes its owner')
  assert.equal(moved.sharingRevision, 1, 'who can open it changed')
  const entry = w.recorded.find((e) => e.action === 'project.slate_moved')
  assert.deepEqual(entry.details, { projectId: 'none', targetProjectId: folder.projectId, mode: 'into a project' })
  // between drives: an editor of both
  await refuses(w.core.moveSlate(w.person('ben'), 's-b1', other.projectId), 404)
  await w.core.share(w.person('cy'), other.projectId, { userId: 'ben', role: 'editor' })
  await w.core.moveSlate(w.person('ben'), 's-b1', other.projectId)
  assert.equal((await w.slates.findOne({ _id: 'b1' })).projectId, other.projectId)
  // the owner takes it out even after losing their role
  await w.core.share(w.person('cy'), other.projectId, { userId: 'ben', role: 'none' })
  await w.core.moveSlate(w.person('ben'), 's-b1', null)
  assert.equal((await w.slates.findOne({ _id: 'b1' })).projectId, null)
  // a manager moves anyone's slate within the drive, or gives it back, but not to another drive
  await w.slate('e1', 'eve', drive.projectId)
  await w.core.share(w.person('ana'), drive.projectId, { userId: 'cy', role: 'manager' })
  await w.core.moveSlate(w.person('cy'), 's-e1', folder.projectId)
  assert.equal((await w.slates.findOne({ _id: 'e1' })).projectId, folder.projectId)
  await refuses(w.core.moveSlate(w.person('cy'), 's-e1', other.projectId), 403)
  await w.core.moveSlate(w.person('cy'), 's-e1', null)
  assert.equal((await w.slates.findOne({ _id: 'e1' })).projectId, null)
  // an editor cannot move someone else's slate
  await w.slate('e2', 'eve', drive.projectId)
  await refuses(w.core.moveSlate(w.person('ben'), 's-e2', null), 403)
  // a slate the caller neither owns nor can see in a drive is not found
  await w.slate('z1', 'eve')
  await refuses(w.core.moveSlate(w.person('ben'), 's-z1', drive.projectId), 404)
  assert.deepEqual(await w.core.moveSlate(w.person('ana'), 's-e2', drive.projectId), { shareId: 's-e2', projectId: drive.projectId, moved: false })
})

test('deleting a drive: the owner only; their slates are deleted, everyone else\'s go back; hooks hear it', async () => {
  const { w, drive } = await withDrive()
  const folder = await w.core.create(w.person('ana'), { name: 'F', parentId: drive.projectId })
  await w.core.share(w.person('ana'), drive.projectId, { userId: 'ben', role: 'manager' })
  await w.core.share(w.person('ana'), drive.projectId, { link: 'viewer' })
  await w.slate('a1', 'ana', drive.projectId)
  await w.slate('a2', 'ana', folder.projectId)
  await w.slate('b1', 'ben', folder.projectId)
  await w.slate('a3', 'ana')
  await refuses(w.core.remove(w.person('ben'), drive.projectId), 403)
  const preview = await w.core.remove(w.person('ana'), drive.projectId, { preview: true })
  assert.deepEqual(preview, { projectId: drive.projectId, deleted: false, folders: 1, deletedSlates: 2, returnedSlates: 1 })
  assert.equal(await w.projects.countDocuments({}), 2, 'a preview changes nothing')
  const done = await w.core.remove(w.person('ana'), drive.projectId)
  assert.equal(done.deleted, true)
  assert.deepEqual([done.deletedSlates, done.returnedSlates], [2, 1])
  assert.deepEqual(w.deleted.sort(), ['s-a1', 's-a2'])
  assert.deepEqual(w.leaving, [{ ids: [drive.projectId, folder.projectId], slates: 4, deleted: 0 }], 'what a class told of its slates is kept first, of every folder')
  const ben = await w.slates.findOne({ _id: 'b1' })
  assert.equal(ben.projectId, null)
  assert.equal(ben.userId, 'ben')
  assert.ok(await w.slates.findOne({ _id: 'a3' }), 'slates outside the drive stay')
  assert.equal(await w.projects.countDocuments({}), 0)
  assert.equal(await w.projectAccess.countDocuments({}), 0)
  assert.deepEqual(w.hookCalls.deleted, [drive.projectId])
  assert.ok(w.recorded.some((e) => e.action === 'project.deleted' && e.details.count === 2))
})

test('deleting a drive: a slate held for its owner while they are off a school roster goes with it, one held for someone else goes back', async () => {
  const { w, drive } = await withDrive()
  await w.slate('h1', 'rosterholder-c1', drive.projectId)
  await w.slates.updateOne({ _id: 'h1' }, { $set: { heldOwnerId: 'ana', held: { classId: 'k1' } } })
  await w.slate('h2', 'rosterholder-c1', drive.projectId)
  await w.slates.updateOne({ _id: 'h2' }, { $set: { heldOwnerId: 'zed', held: { classId: 'k2' } } })
  const done = await w.core.remove(w.person('ana'), drive.projectId)
  assert.deepEqual([done.deletedSlates, done.returnedSlates], [1, 1])
  assert.deepEqual(w.deleted, ['s-h1'])
  assert.equal((await w.slates.findOne({ _id: 'h2' })).projectId, null)
})

test('deleting a folder: empty by a manager; with contents by the owner, which move up or where named', async () => {
  const { w, drive } = await withDrive()
  const a = await w.core.create(w.person('ana'), { name: 'A', parentId: drive.projectId })
  const b = await w.core.create(w.person('ana'), { name: 'B', parentId: a.projectId })
  const c = await w.core.create(w.person('ana'), { name: 'C', parentId: b.projectId })
  const empty = await w.core.create(w.person('ana'), { name: 'Empty', parentId: drive.projectId })
  await w.slate('s1', 'ana', a.projectId)
  await w.core.share(w.person('ana'), drive.projectId, { userId: 'ben', role: 'manager' })
  await refuses(w.core.remove(w.person('ben'), a.projectId), 403)
  assert.equal((await w.core.remove(w.person('ben'), empty.projectId)).deleted, true)
  const done = await w.core.remove(w.person('ana'), a.projectId)
  assert.equal(done.movedSlates, 1)
  assert.equal((await w.slates.findOne({ _id: 's1' })).projectId, drive.projectId)
  const bAfter = await w.projects.findOne({ _id: b.projectId })
  assert.deepEqual([bAfter.parentId, bAfter.depth], [drive.projectId, 1])
  assert.equal((await w.projects.findOne({ _id: c.projectId })).depth, 2)
  assert.equal(await w.projects.findOne({ _id: a.projectId }), null)
  // contents never move into the folder being deleted
  await refuses(w.core.remove(w.person('ana'), b.projectId, { moveContentsTo: c.projectId }), 400)
  assert.ok(w.recorded.some((e) => e.action === 'project.folder_deleted'))
})

test('sharing a person: managers share up to manager; the owner is never granted; none takes it away', async () => {
  const { w, drive } = await withDrive()
  const view = await w.core.share(w.person('ana'), drive.projectId, { userId: 'ben', role: 'editor' })
  assert.deepEqual(view.grants.map((g) => [g.kind, g.userId, g.role, g.name]), [['user', 'ben', 'editor', 'Ben']])
  assert.equal((await w.projectAccess.findOne({ _id: accessIds.user('ben', drive.projectId) })).role, 'editor')
  assert.equal((await w.projects.findOne({ _id: drive.projectId })).sharingRevision, 1)
  // an editor may not share; a manager may, up to manager
  await refuses(w.core.share(w.person('ben'), drive.projectId, { userId: 'cy', role: 'viewer' }), 403)
  await w.core.share(w.person('ana'), drive.projectId, { userId: 'ben', role: 'manager' })
  await w.core.share(w.person('ben'), drive.projectId, { userId: 'cy', role: 'manager' })
  await refuses(w.core.share(w.person('ben'), drive.projectId, { userId: 'cy', role: 'owner' }), 400)
  await refuses(w.core.share(w.person('ben'), drive.projectId, { userId: 'ana', role: 'viewer' }), 400)
  await refuses(w.core.share(w.person('ana'), drive.projectId, { userId: 'gus', role: 'viewer' }), 404)
  // cross-team people may be invited to a drive
  await w.core.share(w.person('ana'), drive.projectId, { userId: 'eve', role: 'viewer' })
  assert.equal(await w.access.roleFor({ _id: 'eve' }, drive.projectId), 'viewer')
  // unsharing: the grant goes, the hook hears who lost access, the log keeps it
  await w.core.share(w.person('ana'), drive.projectId, { userId: 'cy', role: 'none' })
  assert.equal(await w.access.roleFor({ _id: 'cy' }, drive.projectId), null)
  assert.deepEqual(w.hookCalls.accessLost.at(-1), { projectId: drive.projectId, userId: 'cy', orgId: null })
  const entries = w.recorded.filter((e) => e.action === 'project.access_changed')
  assert.deepEqual(entries.at(-1).details, { role: 'none', mode: 'person', projectId: drive.projectId })
  // lowering an editor to viewer is a loss of access to what ran for them
  await w.core.share(w.person('ana'), drive.projectId, { userId: 'ben', role: 'viewer' })
  assert.deepEqual(w.hookCalls.accessLost.at(-1), { projectId: drive.projectId, userId: 'ben', orgId: null })
})

test('a removed person\'s slates in the drive stay there, and stay theirs', async () => {
  const { w, drive } = await withDrive()
  await w.core.share(w.person('ana'), drive.projectId, { userId: 'ben', role: 'editor' })
  await w.slate('b1', 'ben')
  await w.core.moveSlate(w.person('ben'), 's-b1', drive.projectId)
  await w.core.share(w.person('ana'), drive.projectId, { userId: 'ben', role: 'none' })
  const slate = await w.slates.findOne({ _id: 'b1' })
  assert.deepEqual([slate.projectId, slate.userId], [drive.projectId, 'ben'])
})

test('sharing a team: one\'s own team, by an admin or someone who may make team slates; members get it', async () => {
  const { w, drive } = await withDrive()
  await refuses(w.core.share(w.person('ana'), drive.projectId, { orgId: 't1', role: 'viewer' }), 403)
  await w.core.share(w.person('ana'), drive.projectId, { userId: 'ben', role: 'manager' })
  await refuses(w.core.share(w.person('ben'), drive.projectId, { orgId: 't2', role: 'viewer' }), 403)
  const view = await w.core.share(w.person('ben'), drive.projectId, { orgId: 't1', role: 'commenter' })
  assert.deepEqual(view.grants.find((g) => g.kind === 'team'), { kind: 'team', role: 'commenter', userId: null, orgId: 't1', email: null, pending: false, name: 'Acme', granted: '2026-11-27T12:00:00.000Z' })
  assert.equal(await w.access.roleFor({ _id: 'cy' }, drive.projectId), 'commenter')
  assert.equal(await w.access.roleFor({ _id: 'eve' }, drive.projectId), null)
  // a member who leaves the team leaves the team's access with it
  await w.users.updateOne({ _id: 'cy' }, { $set: { orgId: null } })
  assert.equal(await w.access.roleFor({ _id: 'cy' }, drive.projectId), null)
  await w.core.share(w.person('ben'), drive.projectId, { orgId: 't1', role: 'none' })
  assert.deepEqual(w.hookCalls.accessLost.at(-1), { projectId: drive.projectId, userId: null, orgId: 't1' })
})

test('the link: a role and a 24-character key; the same key until rotated; none turns it off', async () => {
  const { w, drive } = await withDrive()
  const first = await w.core.share(w.person('ana'), drive.projectId, { link: 'viewer' })
  assert.equal(first.link.role, 'viewer')
  const key = first.link.url.split('/p/')[1]
  assert.equal(key.length, 24)
  assert.deepEqual(await w.core.resolveLink(key), { projectId: drive.projectId, role: 'viewer' })
  const again = await w.core.share(w.person('ana'), drive.projectId, { link: 'editor' })
  assert.equal(again.link.url, first.link.url, 'changing the role keeps the link')
  const rotated = await w.core.share(w.person('ana'), drive.projectId, { link: 'editor', rotate: true })
  assert.notEqual(rotated.link.url, first.link.url)
  assert.equal(await w.core.resolveLink(key), null, 'the old key stops working')
  assert.equal(await w.access.roleFor({ _id: 'zed' }, drive.projectId, { linkKey: key }), null)
  await refuses(w.core.share(w.person('ana'), drive.projectId, { link: 'manager' }), 400)
  const off = await w.core.share(w.person('ana'), drive.projectId, { link: 'none' })
  assert.deepEqual(off.link, { role: 'none', url: null })
  assert.ok(w.recorded.some((e) => e.action === 'project.link_changed' && e.details.mode === 'link'))
  await refuses(w.core.share(w.person('ana'), drive.projectId, { link: 'viewer', userId: 'ben', role: 'viewer' }), 400)
})

test('an address: a person with that address is granted; one with no account gets an invitation, claimed at sign-in', async () => {
  const { w, drive } = await withDrive()
  const known = await w.core.share(w.person('ana'), drive.projectId, { email: 'BEN@example.com ', role: 'editor' })
  assert.equal(known.grants[0].userId, 'ben')
  const invited = await w.core.share(w.person('ana'), drive.projectId, { email: 'new@example.com', role: 'commenter' })
  const pending = invited.grants.find((g) => g.pending)
  assert.deepEqual([pending.email, pending.role, pending.userId], ['new@example.com', 'commenter', null])
  await refuses(w.core.share(w.person('ana'), drive.projectId, { email: 'not-an-address', role: 'viewer' }), 400)
  // signing in unverified claims nothing; verified, the invitation becomes a grant
  await w.users.insertOne({ _id: 'neo', orgId: 't9', emails: [{ address: 'new@example.com', verified: false }] })
  assert.equal(await w.core.claimInvites(await w.users.findOne({ _id: 'neo' })), 0)
  await w.users.updateOne({ _id: 'neo' }, { $set: { emails: [{ address: 'New@Example.com', verified: true }] } })
  assert.equal(await w.core.claimInvites(await w.users.findOne({ _id: 'neo' })), 1)
  assert.equal(await w.access.roleFor({ _id: 'neo' }, drive.projectId), 'commenter')
  assert.equal((await w.core.getAccess(w.person('ana'), drive.projectId)).grants.filter((g) => g.pending).length, 0)
})

test('an invitation used later never lowers a role held by then, and gives an owner nothing in their own project', async () => {
  const { w, drive } = await withDrive()
  await w.users.insertOne({ _id: 'neo', orgId: 't9', emails: [{ address: 'neo@example.com', verified: true }] })
  const invite = (projectId, role) => w.projectAccess.insertOne({ _id: `invite_neo_${projectId}`, projectId, kind: 'user', userId: null, email: 'neo@example.com', role, grantedBy: 'ana' })
  const claim = async () => w.core.claimInvites(await w.users.findOne({ _id: 'neo' }))
  const grant = async (projectId) => (await w.projectAccess.find({ projectId, kind: 'user' }).toArray()).filter((one) => one.userId === 'neo' || one.userId === null).map((one) => [one.userId, one.role])
  await w.core.share(w.person('ana'), drive.projectId, { userId: 'neo', role: 'manager' })
  await invite(drive.projectId, 'viewer')
  await claim()
  assert.deepEqual(await grant(drive.projectId), [['neo', 'manager']], 'a higher role stays')
  await w.core.share(w.person('ana'), drive.projectId, { userId: 'neo', role: 'viewer' })
  await invite(drive.projectId, 'editor')
  await claim()
  assert.deepEqual(await grant(drive.projectId), [['neo', 'editor']], 'a lower one rises')
  await w.projects.insertOne({ _id: 'own', rootId: 'own', parentId: null, ownerId: 'neo', orgId: 't9', name: 'Own', sharingRevision: 0 })
  await invite('own', 'viewer')
  await claim()
  assert.deepEqual(await grant('own'), [], 'the invitation goes and leaves no grant')
  assert.equal(await w.access.roleFor({ _id: 'neo' }, 'own'), 'owner')
})

test('only managers read who a project is shared with', async () => {
  const { w, drive } = await withDrive()
  await w.core.share(w.person('ana'), drive.projectId, { userId: 'ben', role: 'editor' })
  await refuses(w.core.getAccess(w.person('ben'), drive.projectId), 403)
  const view = await w.core.getAccess(w.person('ana'), drive.projectId)
  assert.deepEqual(view.owner, { userId: 'ana', name: 'Ana Lima' })
})

test('a team admin manages the team\'s drives; a token never does', async () => {
  const { w, drive } = await withDrive()
  assert.equal((await w.core.get(w.person('dee'), drive.projectId)).role, 'manager')
  await w.core.share(w.person('dee'), drive.projectId, { userId: 'cy', role: 'viewer' })
  await refuses(w.core.get(w.token('dee'), drive.projectId), 404)
})

test('listing a project\'s slates: nested by default, whoever owns them, filtered by name', async () => {
  const { w, drive } = await withDrive()
  const folder = await w.core.create(w.person('ana'), { name: 'F', parentId: drive.projectId })
  await w.slate('a1', 'ana', drive.projectId, { lastSaved: 3 })
  await w.slate('b1', 'ben', folder.projectId, { lastSaved: 5, options: { name: 'Service map' } })
  await w.slate('x1', 'ana', null)
  await w.core.share(w.person('ana'), drive.projectId, { userId: 'cy', role: 'viewer' })
  assert.deepEqual((await w.core.listSlates(w.person('cy'), drive.projectId)).map((s) => s._id), ['b1', 'a1'])
  assert.deepEqual((await w.core.listSlates(w.person('cy'), drive.projectId, { nested: false })).map((s) => s._id), ['a1'])
  assert.deepEqual((await w.core.listSlates(w.person('cy'), drive.projectId, { q: 'service' })).map((s) => s._id), ['b1'])
  await refuses(w.core.listSlates(w.person('eve'), drive.projectId), 404)
  await w.slates.updateOne({ _id: 'b1' }, { $set: { 'options.name': 'CO₂ (home)' } })
  for (const q of ['CO2 (', 'co₂']) assert.deepEqual((await w.core.listSlates(w.person('cy'), drive.projectId, { q })).map((s) => s._id), ['b1'], q)
})

test('someone who leaves: their drives go by the drive rule, their grants go, the hooks hear it', async () => {
  const { w, drive } = await withDrive()
  const bens = await w.core.create(w.person('ben'), { name: 'Ben\'s' })
  await w.core.share(w.person('ben'), bens.projectId, { userId: 'ana', role: 'editor' })
  await w.slate('a1', 'ana')
  await w.core.moveSlate(w.person('ana'), 's-a1', bens.projectId)
  await w.slate('b1', 'ben', bens.projectId)
  await w.core.share(w.person('ana'), drive.projectId, { userId: 'ben', role: 'editor' })
  assert.deepEqual(await w.core.personGone('ben'), { drives: 1 })
  assert.equal(await w.projects.findOne({ _id: bens.projectId }), null)
  assert.equal((await w.slates.findOne({ _id: 'a1' })).projectId, null, 'Ana\'s slate went back to her')
  assert.deepEqual(w.deleted, ['s-b1'])
  assert.equal(await w.access.roleFor({ _id: 'ben' }, drive.projectId), null)
  assert.ok(w.hookCalls.deleted.includes(bens.projectId))
  assert.ok(w.hookCalls.accessLost.some((e) => e.userId === 'ben' && e.projectId === drive.projectId))
})

test('someone who leaves one team and keeps their account keeps none of its drives: handed to the owner, or by the drive rule', async () => {
  // a drive's owner reads every slate in it whatever their team (project-role.mjs), so a person who
  // leaves team t1 for their other team must not stay the owner of t1's drives (server/teams)
  const w = projectWorld()
  const bens = await w.core.create(w.person('ben'), { name: 'Ben\'s t1 drive' })
  await w.core.create(w.person('ben'), { name: 'F', parentId: bens.projectId })
  await w.slate('c1', 'cy', bens.projectId)
  const anas = await w.core.create(w.person('ana'), { name: 'Ana\'s' })
  await w.core.share(w.person('ana'), anas.projectId, { userId: 'ben', role: 'editor' })
  // a drive of Ben's in another team stays his
  await w.projects.insertOne({ _id: 'other', rootId: 'other', parentId: null, depth: 0, name: 'Elsewhere', ownerId: 'ben', orgId: 't9' })
  assert.equal(await w.access.roleFor({ _id: 'ben', orgId: 't9' }, bens.projectId), 'owner', 'before: Ben owns it whatever his current team')
  assert.deepEqual(await w.core.personLeftTeam('ben', 't1', { handOverTo: 'ana' }), { drives: 1, handedOver: 1 })
  assert.deepEqual((await w.projects.find({ rootId: bens.projectId }).toArray()).map((p) => p.ownerId), ['ana', 'ana'])
  assert.equal(await w.access.roleFor({ _id: 'ben', orgId: 't9' }, bens.projectId), null, 'Ben no longer reads Cy\'s slate')
  assert.equal(await w.access.roleFor({ _id: 'ben', orgId: 't9' }, anas.projectId), null, 'his grant on a t1 drive ended')
  assert.equal(await w.access.roleFor({ _id: 'ana' }, bens.projectId), 'owner')
  assert.equal((await w.slates.findOne({ _id: 'c1' })).projectId, bens.projectId, 'the team keeps the drive and its slates')
  assert.equal((await w.projects.findOne({ _id: 'other' })).ownerId, 'ben', 'his drive in another team stays')
  assert.ok(w.hookCalls.accessLost.some((e) => e.userId === 'ben' && e.projectId === anas.projectId))
  assert.ok(w.hookCalls.accessLost.some((e) => e.userId === 'ben' && e.projectId === bens.projectId))
  // without anyone to hand it to, and asked to keep it (a school roster's change): nothing is deleted, their grants end
  const k = projectWorld()
  const mine = await k.core.create(k.person('ben'), { name: 'Ben\'s' })
  await k.slate('b1', 'ben', mine.projectId)
  const shared = await k.core.create(k.person('ana'), { name: 'Ana\'s' })
  await k.core.share(k.person('ana'), shared.projectId, { userId: 'ben', role: 'editor' })
  assert.deepEqual(await k.core.personLeftTeam('ben', 't1', { keepDrives: true }), { drives: 1, handedOver: 0, kept: 1 })
  assert.equal((await k.projects.findOne({ _id: mine.projectId })).ownerId, 'ben')
  assert.deepEqual([k.deleted, Boolean(await k.slates.findOne({ _id: 'b1' }))], [[], true])
  assert.equal(await k.access.roleFor({ _id: 'ben', orgId: 't9' }, shared.projectId), null)
  // without anyone to hand it to (a removal): the drive rule, as when an account goes
  const v = projectWorld()
  const drive = await v.core.create(v.person('ben'), { name: 'Ben\'s' })
  await v.slate('b1', 'ben', drive.projectId)
  await v.slate('c1', 'cy', drive.projectId)
  assert.deepEqual(await v.core.personLeftTeam('ben', 't1'), { drives: 1, handedOver: 0 })
  assert.equal(await v.projects.findOne({ _id: drive.projectId }), null)
  assert.deepEqual(v.deleted, ['s-b1'])
  assert.equal((await v.slates.findOne({ _id: 'c1' })).projectId, null, 'Cy\'s slate went back to Cy')
  // a slate of theirs that is not the team's comes out of a drive that goes, and stays theirs
  const o = projectWorld()
  const both = await o.core.create(o.person('ben'), { name: 'Ben\'s' })
  const inner = await o.core.create(o.person('ben'), { name: 'F', parentId: both.projectId })
  await o.slate('b1', 'ben', both.projectId)
  await o.slate('b2', 'ben', inner.projectId)
  await o.slates.updateOne({ _id: 'b1' }, { $set: { orgId: 't1' } })
  await o.slates.updateOne({ _id: 'b2' }, { $set: { orgId: null } })
  await o.core.personLeftTeam('ben', 't1', { keepOutside: true })
  assert.deepEqual(o.deleted, ['s-b1'])
  assert.equal((await o.slates.findOne({ _id: 'b2' })).projectId, null)
  assert.equal(await o.projects.findOne({ _id: both.projectId }), null)
  // nothing named: nothing done
  assert.deepEqual(await v.core.personLeftTeam('', 't1'), { drives: 0, handedOver: 0 })
  assert.deepEqual(await v.core.personLeftTeam('ben', null), { drives: 0, handedOver: 0 })
})

test('a team made for someone takes their projects with it', async () => {
  const w = projectWorld()
  const drive = await w.core.create(w.person('fay'), { name: 'Fay\'s' })
  await w.core.create(w.person('fay'), { name: 'F', parentId: drive.projectId })
  await w.core.ownerJoinedTeam('fay', 'tNew')
  assert.deepEqual((await w.projects.find({ ownerId: 'fay' }).toArray()).map((p) => p.orgId), ['tNew', 'tNew'])
})

test('createSlate and ensureFolder (the interface recipes use): private to the drive, owned by the person, the drive\'s team\'s', async () => {
  const { w, drive } = await withDrive()
  await w.core.share(w.person('ana'), drive.projectId, { userId: 'eve', role: 'editor' })
  const api = createProjectsApi(w.core)
  const folder = await api.ensureFolder('eve', drive.projectId, 'Pull requests')
  const same = await api.ensureFolder('eve', drive.projectId, 'Pull requests')
  assert.equal(folder._id, same._id, 'idempotent by parent and name')
  const made = await api.createSlate('eve', folder._id, { name: 'Service map', source: 'recipe' })
  const row = await w.slates.findOne({ _id: made.slateId })
  assert.deepEqual([row.userId, row.orgId, row.projectId, row.options.isPrivate, row.options.name], ['eve', 't1', folder._id, true, 'Service map'])
  assert.equal(w.created.at(-1).source, 'recipe')
  assert.equal(await api.roleFor('eve', folder._id), 'editor')
  assert.equal(await api.roleFor('dee', drive.projectId), null, 'the interface runs as a token: no team admin rights')
  assert.deepEqual((await api.listSlates(drive.projectId)).map((s) => s.shareId), [made.shareId])
  await api.moveSlate('eve', made.shareId, drive.projectId)
  assert.equal((await w.slates.findOne({ _id: made.slateId })).projectId, drive.projectId)
  assert.equal(await api.isRecipesPaused(folder._id), false)
  await assert.rejects(api.setRecipesPaused('eve', drive.projectId, true), { status: 403 })
  await api.setRecipesPaused('ana', drive.projectId, true)
  assert.equal(await api.isRecipesPaused(folder._id), true)
  await assert.rejects(api.createSlate('cy', drive.projectId, { name: 'x' }), { status: 404 })
  assert.equal((await api.get(drive.projectId)).name, 'Platform team')
})

test('the host: enterprise holds the interface before the core exists; hooks added early are kept', async () => {
  const host = createProjectsHost()
  const heard = []
  host.api.onDeleted((id) => heard.push(id))
  await assert.rejects(host.api.get('x'), /not ready/)
  const w = projectWorld()
  // a core made with the host's hooks, as server/projects/meteor.js makes it
  const { createProjectsCore } = await import('../web/app/server/projects/core.mjs')
  const core = createProjectsCore({ stores: { projects: w.projects, projectAccess: w.projectAccess, slates: w.slates, users: w.users }, access: w.access, hooks: host.hooks, newId: (() => { let i = 0; return () => `h${(i += 1)}` })(), generateKey: () => 'k'.repeat(24) })
  host.bind(core)
  const drive = await core.create({ kind: 'person', userId: 'ana' }, { name: 'Bound' })
  assert.equal((await host.api.get(drive.projectId)).name, 'Bound')
  await core.remove({ kind: 'person', userId: 'ana' }, drive.projectId)
  assert.deepEqual(heard, [drive.projectId])
})

// Project folders (2026-11-30): counts per folder, sorted lists, moving many slates at once (the
// page's drag and drop, Move to… and Undo), a person's view, and folders a recipe keeps by key.
async function tidyWorld() {
  const { w, drive } = await withDrive()
  const a = await w.core.create(w.person('ana'), { name: 'A', parentId: drive.projectId })
  const b = await w.core.create(w.person('ana'), { name: 'B', parentId: a.projectId })
  await w.core.share(w.person('ana'), drive.projectId, { userId: 'ben', role: 'editor' })
  await w.core.share(w.person('ana'), drive.projectId, { userId: 'cy', role: 'manager' })
  await w.slate('a1', 'ana', drive.projectId, { lastSaved: 5, created: 1, options: { name: 'beta' } })
  await w.slate('a2', 'ana', a.projectId, { lastSaved: 3, created: 2, options: { name: 'Alpha' } })
  await w.slate('b1', 'ben', b.projectId, { lastSaved: 4, created: 3, options: { name: 'gamma' } })
  await w.slate('e1', 'eve', null)
  return { w, drive, a, b }
}

test('get counts the slates in each folder and below it, and says which folders a recipe keeps', async () => {
  const { w, drive, a, b } = await tidyWorld()
  const got = await w.core.get(w.person('ana'), drive.projectId)
  const row = (id) => got.driveFolders.find((f) => f.projectId === id)
  assert.deepEqual([row(a.projectId).slateCount, row(a.projectId).totalCount], [1, 2])
  assert.deepEqual([row(b.projectId).slateCount, row(b.projectId).totalCount], [1, 1])
  assert.deepEqual([got.slateCount, got.totalCount], [1, 3])
  assert.equal(row(a.projectId).managed, false)
  assert.deepEqual(got.view, { view: 'grid', sort: 'updated', dir: 'desc', tree: true, nested: false })
})

test('listSlates sorts by updated, name, created or owner, either way', async () => {
  const { w, drive } = await tidyWorld()
  const names = async (sort, dir) => (await w.core.listSlates(w.person('ana'), drive.projectId, { sort, dir })).map((s) => s.shareId)
  assert.deepEqual(await names(), ['s-a1', 's-b1', 's-a2'])
  assert.deepEqual(await names('updated', 'asc'), ['s-a2', 's-b1', 's-a1'])
  assert.deepEqual(await names('created', 'desc'), ['s-b1', 's-a2', 's-a1'])
  assert.deepEqual(await names('owner'), ['s-a1', 's-a2', 's-b1'])
  assert.deepEqual(await names('owner', 'desc'), ['s-b1', 's-a1', 's-a2'])
  assert.deepEqual(await names('bogus'), ['s-a1', 's-b1', 's-a2'], 'an unknown sort is the default')
})

test('moveSlates: an editor moves their own slates, a manager anyone\'s, all or none, within one project', async () => {
  const { w, drive, a, b } = await tidyWorld()
  // ben (editor) moves his own slate up; ana's is refused, so nothing moves
  await assert.rejects(w.core.moveSlates(w.person('ben'), drive.projectId, [
    { shareId: 's-b1', projectId: drive.projectId },
    { shareId: 's-a1', projectId: b.projectId },
  ]), (error) => error.status === 403 && error.details.refused.length === 1 && error.details.refused[0].shareId === 's-a1' && error.details.refused[0].code === 'forbidden')
  assert.equal((await w.slates.findOne({ _id: 'b1' })).projectId, b.projectId, 'nothing moved')
  const done = await w.core.moveSlates(w.person('ben'), a.projectId, [{ shareId: 's-b1', projectId: drive.projectId }])
  assert.deepEqual(done, { projectId: drive.projectId, moved: 1, slates: [{ shareId: 's-b1', from: b.projectId, projectId: drive.projectId, moved: true }] })
  // cy (manager) moves anyone's; a slate already there is not moved
  const tidy = await w.core.moveSlates(w.person('cy'), drive.projectId, [
    { shareId: 's-a1', projectId: b.projectId },
    { shareId: 's-b1', projectId: a.projectId },
    { shareId: 's-a2', projectId: a.projectId },
  ])
  assert.equal(tidy.moved, 2)
  assert.deepEqual(tidy.slates.map((s) => s.moved), [true, true, false])
  const moves = w.recorded.filter((e) => e.action === 'project.slate_moved')
  assert.equal(moves.length, 3, 'one log entry per slate moved')
  assert.equal(moves.at(-1).details.mode, 'to another folder')
})

test('moveSlates refuses what leaves the project, what is not in it, a slate moved meanwhile, and too many', async () => {
  const { w, drive, a, b } = await tidyWorld()
  const other = await w.core.create(w.person('ana'), { name: 'Other' })
  await refuses(w.core.moveSlates(w.person('ana'), drive.projectId, [{ shareId: 's-a1', projectId: other.projectId }]), 400, 'invalid_request')
  await refuses(w.core.moveSlates(w.person('ana'), drive.projectId, [{ shareId: 's-e1', projectId: a.projectId }]), 404, 'not_found')
  await refuses(w.core.moveSlates(w.person('ana'), drive.projectId, [{ shareId: 's-nope', projectId: a.projectId }]), 404, 'not_found')
  // an undo names where the slate was put: it is refused once someone moved it on
  await refuses(w.core.moveSlates(w.person('ana'), drive.projectId, [{ shareId: 's-a1', projectId: a.projectId, from: b.projectId }]), 409, 'slate_changed')
  const undone = await w.core.moveSlates(w.person('ana'), drive.projectId, [{ shareId: 's-a1', projectId: a.projectId, from: drive.projectId }])
  assert.equal(undone.moved, 1)
  await refuses(w.core.moveSlates(w.person('ana'), drive.projectId, []), 400)
  await refuses(w.core.moveSlates(w.person('ana'), drive.projectId, Array.from({ length: 101 }, (_, i) => ({ shareId: `s-x${i}`, projectId: a.projectId }))), 400)
  await refuses(w.core.moveSlates(w.person('ana'), drive.projectId, [{ shareId: 's-a1', projectId: a.projectId }, { shareId: 's-a1', projectId: b.projectId }]), 400)
  // a viewer moves nothing; no role at all: not found
  await w.core.share(w.person('ana'), drive.projectId, { userId: 'ben', role: 'viewer' })
  await refuses(w.core.moveSlates(w.person('ben'), drive.projectId, [{ shareId: 's-b1', projectId: a.projectId }]), 403, 'forbidden')
  await refuses(w.core.moveSlates(w.person('eve'), drive.projectId, [{ shareId: 's-a1', projectId: a.projectId }]), 404)
  await refuses(w.core.moveSlates(w.person('gus'), drive.projectId, [{ shareId: 's-a1', projectId: a.projectId }]), 403, 'registration_required')
})

test('setView keeps a person\'s view per project, and the last one is the default elsewhere', async () => {
  const { w, drive } = await tidyWorld()
  const other = await w.core.create(w.person('ana'), { name: 'Other' })
  const set = await w.core.setView(w.person('ana'), drive.projectId, { view: 'list', sort: 'name', dir: 'asc', tree: false })
  assert.deepEqual(set, { projectId: drive.projectId, view: 'list', sort: 'name', dir: 'asc', tree: false, nested: false })
  assert.deepEqual((await w.core.get(w.person('ana'), drive.projectId)).view, { view: 'list', sort: 'name', dir: 'asc', tree: false, nested: false })
  assert.equal((await w.core.get(w.person('ana'), other.projectId)).view.view, 'list', 'the last choice is the default')
  await w.core.setView(w.person('ana'), other.projectId, { view: 'large' })
  assert.equal((await w.core.get(w.person('ana'), drive.projectId)).view.view, 'list', 'each project keeps its own')
  // unknown values fall back; ben's view is his own
  assert.equal((await w.core.setView(w.person('ana'), drive.projectId, { view: 'cards' })).view, 'list')
  assert.equal((await w.core.get(w.person('ben'), drive.projectId)).view.view, 'grid')
  await refuses(w.core.setView(w.person('eve'), drive.projectId, { view: 'list' }), 404)
})

test('ensureManagedFolder finds a recipe\'s folder by key, even renamed, and makes it once', async () => {
  const { w, drive } = await tidyWorld()
  const made = await w.core.ensureManagedFolder(w.token('ana'), drive.projectId, { key: 'repo:acme/api', name: 'api', instanceId: 'i1' })
  assert.deepEqual(made.managedBy, { key: 'repo:acme/api', instanceId: 'i1' })
  await w.core.update(w.person('ana'), made._id, { name: 'API (ours)' })
  const again = await w.core.ensureManagedFolder(w.token('ana'), drive.projectId, { key: 'repo:acme/api', name: 'api', instanceId: 'i1' })
  assert.equal(again._id, made._id)
  assert.equal(again.name, 'API (ours)')
  const byKnown = await w.core.ensureManagedFolder(w.token('ana'), drive.projectId, { key: 'repo:acme/api', name: 'api', known: made._id })
  assert.equal(byKnown._id, made._id)
  assert.equal((await w.core.get(w.person('ana'), drive.projectId)).driveFolders.find((f) => f.projectId === made._id).managed, true)
  // deleted by a person: made again when needed
  await w.core.remove(w.person('ana'), made._id)
  const remade = await w.core.ensureManagedFolder(w.token('ana'), drive.projectId, { key: 'repo:acme/api', name: 'api', known: made._id })
  assert.notEqual(remade._id, made._id)
  await assert.rejects(w.core.ensureManagedFolder(w.token('eve'), drive.projectId, { key: 'repo:x/y', name: 'y' }), { status: 404 })
})

test('review of train 25: an empty folder\'s delete never strands a slate dropped in meanwhile; onlyIfEmpty refuses a full one', async () => {
  const { w, drive, a, b } = await tidyWorld()
  const empty = await w.core.create(w.person('ana'), { name: 'Empty', parentId: a.projectId })
  // someone drops a slate (and makes a folder) in it between the emptiness check and the delete
  const deleteOne = w.projects.deleteOne
  w.projects.deleteOne = async (selector, options) => {
    if (selector._id === empty.projectId) {
      await w.slate('late', 'ana', empty.projectId)
      await w.projects.insertOne({ _id: 'late-folder', rootId: drive.projectId, parentId: empty.projectId, depth: 3, name: 'Late' })
    }
    return deleteOne(selector, options)
  }
  const out = await w.core.remove(w.person('ana'), empty.projectId)
  w.projects.deleteOne = deleteOne
  assert.equal(out.deleted, true)
  assert.equal((await w.slates.findOne({ _id: 'late' })).projectId, a.projectId, 'the late slate goes to the parent, never nowhere')
  const late = await w.projects.findOne({ _id: 'late-folder' })
  assert.deepEqual([late.parentId, late.depth], [a.projectId, 2])
  // onlyIfEmpty (Auto-organize's undo) never moves contents, even for the owner
  await assert.rejects(w.core.remove(w.person('ana'), b.projectId, { onlyIfEmpty: true }), { status: 409, code: 'folder_not_empty' })
  assert.ok(await w.projects.findOne({ _id: b.projectId }))
})

test('review of train 25: Owner sorts by the owner\'s name, not their id', async () => {
  const { slatesByOwnerName } = await import('../web/app/server/projects/core.mjs')
  const { fakeCollection } = await import('./project-test-stores.mjs')
  const users = fakeCollection([
    { _id: 'aaa', profile: { firstName: 'Zoe' } },
    { _id: 'zzz', profile: { firstName: 'Adam' } },
    { _id: 'mmm', emails: [{ address: 'maya@example.com' }] },
  ])
  const slates = fakeCollection([
    { _id: '1', userId: 'aaa', projectId: 'p', lastSaved: 1 },
    { _id: '2', userId: 'zzz', projectId: 'p', lastSaved: 2 },
    { _id: '3', userId: 'mmm', projectId: 'p', lastSaved: 3 },
    { _id: '4', userId: 'zzz', projectId: 'p', lastSaved: 9 },
    { _id: '5', userId: 'zzz', projectId: 'q', lastSaved: 9 },
  ])
  const ids = async (dir, extra = {}) => (await slatesByOwnerName({ slates, users }, { projectId: 'p' }, { dir, ...extra })).map((s) => s._id)
  assert.deepEqual(await ids('asc'), ['4', '2', '3', '1'], 'Adam, maya, Zoe; each owner\'s newest first')
  assert.deepEqual(await ids('desc'), ['1', '3', '4', '2'])
  assert.deepEqual(await ids('asc', { skip: 1, limit: 2 }), ['2', '3'])
})

test('review of train 25: a recipe\'s folder is marked as it is made, and two runs at once make one', async () => {
  const { w, drive } = await tidyWorld()
  // another run makes the same key's folder between this run's look and its insert (the unique index refuses the second)
  const insertOne = w.projects.insertOne
  let raced = false
  w.projects.insertOne = async (doc) => {
    if (doc.managedBy && !raced) {
      raced = true
      await insertOne({ ...doc, _id: 'first-run' })
      throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 })
    }
    return insertOne(doc)
  }
  const got = await w.core.ensureManagedFolder(w.token('ana'), drive.projectId, { key: 'repo:acme/web', name: 'web', instanceId: 'i1' })
  w.projects.insertOne = insertOne
  assert.equal(got._id, 'first-run', 'the second finds the first\'s folder')
  assert.equal(w.projects.docs().filter((p) => p.managedBy?.key === 'repo:acme/web').length, 1)
  const made = await w.core.ensureManagedFolder(w.token('ana'), drive.projectId, { key: 'repo:acme/api', name: 'api', instanceId: 'i1' })
  assert.deepEqual((await w.projects.findOne({ _id: made._id })).managedBy, { key: 'repo:acme/api', instanceId: 'i1' })
  // the unique index is declared (server/indexes/projects.mjs) and replaces its first, non-unique build
  const projectIndexes = readFileSync(new URL('../web/app/server/indexes/projects.mjs', import.meta.url), 'utf8')
  assert.match(projectIndexes, /\['projects', \{ rootId: 1, 'managedBy\.key': 1 \}, \{ unique: true, name: 'one_managed_folder_per_key', partialFilterExpression: \{ 'managedBy\.key': \{ \$type: 'string' \} \}, replaces: \['rootId_1_managedBy\.key_1'\] \}\]/)
})

test('last term\'s class (lastTerm) is a read-only archive: its owner opens it and may delete it, nothing else', async () => {
  const { w, drive } = await withDrive()
  await w.core.share(w.person('ana'), drive.projectId, { userId: 'ben', role: 'editor' })
  const unit = await w.core.create(w.person('ana'), { name: 'Unit 1', parentId: drive.projectId })
  await w.projects.updateOne({ _id: drive.projectId }, { $set: { lastTerm: true } })
  // everyone opens it as a viewer, its owner included
  assert.equal((await w.core.get(w.person('ana'), drive.projectId)).role, 'viewer')
  assert.equal((await w.core.get(w.person('ben'), drive.projectId)).role, 'viewer')
  // no one renames it, makes folders in it, shares it or adds slates; the refusal says why
  for (const attempt of [
    w.core.update(w.person('ana'), drive.projectId, { name: 'Renamed' }),
    w.core.update(w.person('ana'), unit.projectId, { name: 'Unit one' }),
    w.core.create(w.person('ana'), { name: 'More', parentId: drive.projectId }),
    w.core.share(w.person('ana'), drive.projectId, { userId: 'cy', role: 'viewer' }),
    w.core.update(w.person('ben'), drive.projectId, { name: 'Renamed' }),
  ]) await assert.rejects(attempt, (error) => error.status === 403 && /past term and is read-only/.test(error.message))
  // a co-teacher may not delete it; its owner may (as a person, in the app)
  await refuses(w.core.remove(w.person('ben'), drive.projectId), 403)
  const removed = await w.core.remove(w.person('ana'), drive.projectId)
  assert.equal(removed.deleted, true)
})

// An open slate's comments, chat, transcripts and agent work watch that slate's sharingRevision (link-protection/live-recheck.mjs).
test('access to a project that ends or gets less is asked again on every slate in it, its folders\' too, and no other', async () => {
  const { w, drive } = await withDrive()
  w.claims.add('ana:canAddSlates')
  const ana = w.person('ana')
  const folder = await w.core.create(ana, { name: 'F', parentId: drive.projectId })
  const other = await w.core.create(ana, { name: 'Other' })
  await w.slate('top', 'ana', drive.projectId)
  await w.slate('deep', 'ana', folder.projectId)
  await w.slate('else', 'ana', other.projectId)
  const seen = async () => Promise.all(['top', 'deep', 'else'].map(async (_id) => (await w.slates.findOne({ _id })).sharingRevision || 0))
  const moved = async (input) => {
    const before = await seen()
    await w.core.share(ana, drive.projectId, input)
    return (await seen()).map((now, i) => now - before[i])
  }
  const asked = [1, 1, 0], left = [0, 0, 0]
  for (const [words, input, expected] of [
    ['a person let in', { userId: 'ben', role: 'commenter' }, left],
    ['given more', { userId: 'ben', role: 'editor' }, left],
    ['the same again', { userId: 'ben', role: 'editor' }, left],
    ['given less', { userId: 'ben', role: 'viewer' }, asked],
    ['taken off', { userId: 'ben', role: 'none' }, asked],
    ['taken off again', { userId: 'ben', role: 'none' }, left],
    ['the team let in', { orgId: 't1', role: 'commenter' }, left],
    ['the team taken off', { orgId: 't1', role: 'none' }, asked],
    ['a link made', { link: 'editor' }, left],
    ['the link lowered', { link: 'viewer' }, asked],
    ['the link raised', { link: 'commenter' }, left],
    ['the link made new', { link: 'commenter', rotate: true }, asked],
    ['the link switched off', { link: 'none' }, asked],
  ]) assert.deepEqual(await moved(input), expected, words)
})

test('someone who leaves a team is asked again on the slates they had through it: shared with the team, or in a drive handed over', async () => {
  const w = projectWorld()
  w.claims.add('ana:canAddSlates')
  const seen = async (_id) => (await w.slates.findOne({ _id })).sharingRevision || 0
  const teams = await w.core.create(w.person('ana'), { name: 'The team\'s' })
  await w.core.share(w.person('ana'), teams.projectId, { orgId: 't1', role: 'viewer' })
  const bens = await w.core.create(w.person('ben'), { name: 'Ben\'s' })
  const kept = await w.core.create(w.person('ana'), { name: 'Ana\'s own' })
  for (const [id, drive] of [['t', teams], ['b', bens], ['k', kept]]) await w.slate(id, 'ana', drive.projectId)
  await w.core.personLeftTeam('ben', 't1', { handOverTo: 'ana' })
  assert.deepEqual([await seen('t'), await seen('b'), await seen('k')], [1, 1, 0])
  // a removal by an admin, and a roster, end the membership last, and ask then; a roster once for everyone who left
  await w.core.teamAskedAgain('t1')
  assert.deepEqual([await seen('t'), await seen('b'), await seen('k')], [2, 1, 0])
  await w.core.personLeftTeam('ben', 't1', { keepDrives: true, keepUntil: new Date(Date.now() + 1000) })
  assert.equal(await seen('t'), 2)
  const removal = readFileSync(new URL('../web/app/server/methods/team-member-slates.js', import.meta.url), 'utf8')
  assert.match(removal, /updateOne\(\{ _id: memberId \}, \{ \.\.\.modifier, [\s\S]{0,350}await projectsCore\.teamAskedAgain\(orgId\)/)
})
