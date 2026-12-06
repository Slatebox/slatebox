// Sync to GitHub's keepers (enterprise/server/recipes/repo-sync.mjs): one per owner, repository and
// branch; recipes that sync to the same place share it (one branch, one pull request), each owning only
// the files it lists, so folders nest; an equal folder is refused; another person gets their own branch;
// turning one recipe off keeps the other's files. Living architecture: infrastructure joins Living
// architecture: code's keeper (its companion) on slatebox/architecture.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-repo-sync-keepers.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { repoSyncWorld } from './fixtures/recipes/repo-sync-world.mjs'

const on = (repo, folder, branch = 'slatebox/shared', extra = {}) => ({ repoSync: { on: true, repo, folder, branch, ...extra } })

test('two recipes, one person, one repository and branch: one keeper, one pull request; folders nest and each keeps its own files', async () => {
  const { w, made, keepers } = repoSyncWorld()
  const code = await made('ana', { name: 'Roadmap' })
  const infra = await made('ana', { name: 'Roadmap infra' })
  const first = await w.service.setRepoSync(w.person('ana'), code, on('acme/web', 'docs/plan/'))
  assert.equal(first.repoSync.on, true)
  assert.equal(first.repoSync.line, 'acme/web docs/plan/, through a pull request you merge')
  await w.service.setRepoSync(w.person('ana'), infra, on('acme/web', 'docs/plan/infra/'))
  const all = await keepers()
  assert.equal(all.length, 1, 'one keeper')
  const [keeper] = all
  assert.deepEqual([keeper.config.repo, keeper.config.branch, keeper.ownerId], ['acme/web', 'slatebox/shared', 'ana'])
  assert.deepEqual(keeper.config.sources.map((s) => [s.instanceId, s.folder]), [[code, 'docs/plan/'], [infra, 'docs/plan/infra/']])
  assert.deepEqual(keeper.config.sources[0].files.map((f) => [f.kind, f.file]), [['diagram', 'docs/plan/map.mmd'], ['board', 'docs/plan/changes.md']])
  assert.ok(keeper.config.sources[1].files.every((f) => f.file.startsWith('docs/plan/infra/')))
  assert.deepEqual(keeper.sourceIds, [code, infra])
  assert.equal(keeper.state, 'active', 'on with its recipes')
  assert.ok(keeper.triggers.some((t) => t.kind === 'recipe_event' && t.event === 'recipe.updated'))
  assert.equal(keeper.watchSlates.length, 4, 'it follows both recipes\' slates')
  // a grant per recipe, each for its own folder
  const grants = await w.store.grants.find({ instanceId: keeper._id, revokedAt: null }).toArray()
  assert.deepEqual(grants.map((g) => [g.grantedFor, g.kind, g.scope.paths[0], g.scope.branchPrefix]).sort(), [[code, 'github.pull_request', 'docs/plan/**', 'slatebox/shared'], [infra, 'github.pull_request', 'docs/plan/infra/**', 'slatebox/shared']].sort())
  // the status says what it shares
  const status = await w.service.repoSyncStatus(w.person('ana'), code)
  assert.deepEqual(status.sharesWith, [{ instanceId: infra, name: 'Roadmap infra' }])
  assert.equal(status.keeperId, keeper._id)
  assert.equal(status.grants.length, 1)
  // no file of one is ever retired by the other
  const again = (await keepers())[0]
  assert.ok(again.config.sources.every((s) => !(s.retired || []).length))
})

const installed = async (_userId, repo) => ({ installed: true, installationId: '42', canRead: true, canWrite: true, private: true, defaultBranch: 'main', branchExists: false, branchProtected: false, settingsUrl: 'https://github.com/settings/installations/42' })

test('an equal folder in the same keeper is refused (folder_taken), and nothing changes', async () => {
  const { w, made, instance } = repoSyncWorld({ repoCheck: installed })
  const a = await made('ana', { name: 'A' })
  const b = await made('ana', { name: 'B' })
  await w.service.setRepoSync(w.person('ana'), a, on('acme/web', 'docs/plan/'))
  await assert.rejects(() => w.service.setRepoSync(w.person('ana'), b, on('acme/web', 'docs/plan')), (e) => e.status === 409 && e.code === 'folder_taken' && e.details?.by?.instanceId === a)
  assert.equal((await instance(b)).repoSync ?? null, null, 'its setting stays as it was')
  const check = await w.service.checkRepoSync(w.person('ana'), { repo: 'acme/web', branch: 'slatebox/shared', folder: 'docs/plan/', instanceId: b })
  assert.deepEqual(check.folderTaken, { instanceId: a, name: 'A' })
  assert.equal(check.fix.code, 'folder_taken')
  assert.deepEqual(check.sharesWith, [{ instanceId: a, name: 'A' }])
})

test('another person on the same repository and branch gets their own branch (slatebox/<name>-<tag>)', async () => {
  const { w, made, keepers } = repoSyncWorld()
  const a = await made('ana')
  const b = await made('ben')
  await w.service.setRepoSync(w.person('ana'), a, on('acme/web', 'docs/a/'))
  await w.service.setRepoSync(w.person('ben'), b, on('acme/web', 'docs/b/'))
  const all = await keepers()
  assert.equal(all.length, 2)
  const bens = all.find((k) => k.ownerId === 'ben')
  assert.match(bens.config.branch, /^slatebox\/shared-[a-z0-9]+$/)
  assert.equal(all.find((k) => k.ownerId === 'ana').config.branch, 'slatebox/shared')
})

test('turning one recipe off keeps the other\'s files and its own (nothing is deleted from the repository); the last one off removes the keeper', async () => {
  const { w, made, keepers, instance } = repoSyncWorld()
  const a = await made('ana', { name: 'A' })
  const b = await made('ana', { name: 'B' })
  await w.service.setRepoSync(w.person('ana'), a, on('acme/web', 'docs/a/'))
  await w.service.setRepoSync(w.person('ana'), b, on('acme/web', 'docs/a/b/'))
  const off = await w.service.setRepoSync(w.person('ana'), a, { repoSync: { on: false } })
  assert.equal(off.repoSync.state, 'off')
  const [keeper] = await keepers()
  assert.deepEqual(keeper.config.sources.map((s) => s.instanceId), [b])
  assert.ok(!(keeper.config.sources[0].retired || []).length, 'the other recipe\'s files are not taken out')
  assert.equal((await w.store.grants.find({ instanceId: keeper._id, grantedFor: a, revokedAt: null }).toArray()).length, 0, 'its permission goes')
  assert.equal((await instance(a)).repoSync.folder, 'docs/a/', 'its choice is kept for next time')
  await w.service.setRepoSync(w.person('ana'), b, { repoSync: { on: false } })
  assert.equal((await keepers()).length, 0)
  // deleting a recipe lets its keeper go too
  await w.service.setRepoSync(w.person('ana'), b, on('acme/web', 'docs/a/b/'))
  await w.service.remove(w.person('ana'), b)
  assert.equal((await keepers()).length, 0)
})

test('Living architecture: infrastructure joins Living architecture: code\'s keeper on slatebox/architecture (one pull request), in docs/architecture/infra/', async () => {
  const { w, made, keepers } = repoSyncWorld()
  // Living architecture: code's companion, as it is today (its files its own)
  const archId = 'arch-1'
  await w.store.instances.insertOne({ _id: archId, recipeId: 'github-architecture', projectId: 'p1', ownerId: 'ana', name: 'Living architecture: code', state: 'active', config: { repos: ['acme/api'], keepInRepo: true }, slateMap: {}, created: new Date(), updated: new Date() })
  await w.store.instances.insertOne({ _id: `${archId}-dac-x`, recipeId: 'github-mermaid-sync', recipeVersion: 1, projectId: 'p1', ownerId: 'ana', name: 'Diagrams as code · acme/api', companionOf: archId, state: 'active', config: { repo: 'acme/api', folder: 'docs/architecture/', branch: 'slatebox/architecture', followed: [] }, triggers: [{ kind: 'manual' }], match: {}, watchSlates: [], cursor: { files: { keep: 1 } }, slateMap: {}, failures: 0, created: new Date(), updated: new Date(), rev: 0 })
  const infra = await made('ana', { recipeId: 'github-infrastructure', name: 'Living architecture: infrastructure', config: { repos: ['acme/api'] }, slates: { 'infra-overview/acme/api': 'Infrastructure', 'infra-runtime': 'Runtime map', 'infra-drift': 'Drift' } })
  const set = await w.service.setRepoSync(w.person('ana'), infra, { repoSync: { on: true, repo: '@read' } })
  assert.equal(set.repoSync.folder, 'docs/architecture/infra/')
  assert.equal(set.repoSync.branch, 'slatebox/architecture')
  const all = await keepers()
  assert.equal(all.length, 1, 'no second keeper, no second pull request')
  const [keeper] = all
  assert.equal(keeper._id, `${archId}-dac-x`, 'the companion, its id, branch and cursor kept')
  assert.deepEqual(keeper.cursor, { files: { keep: 1 } })
  assert.deepEqual(keeper.config.sources[0].files.map((f) => f.file), ['docs/architecture/infra/overview.mmd', 'docs/architecture/infra/runtime.mmd', 'docs/architecture/infra/drift.md'])
  assert.equal(keeper.config.sources[0].layout, 'infra')
  // its folder may not be Living architecture: code's own
  const other = await made('ana', { name: 'Other' })
  await assert.rejects(() => w.service.setRepoSync(w.person('ana'), other, on('acme/api', 'docs/architecture/', 'slatebox/architecture')), (e) => e.code === 'folder_taken')
})
