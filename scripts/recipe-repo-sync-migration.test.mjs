// The migration (enterprise/server/recipes/migrations/repo-sync-2026-12.mjs): Living architecture: code's
// keepInRepo becomes its repoSync, its companion names it as its source and keeps its id, branch, cursor
// and files (so its pull request goes on), its grants name the source; a second run changes nothing,
// undoRepoSync puts every row back, and a keeper not yet migrated still runs.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-repo-sync-migration.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { MIGRATION_ID, migrateRepoSync, runRepoSyncOnce, undoRepoSync } from '../enterprise/server/recipes/migrations/repo-sync-2026-12.mjs'
import { companionRepos } from '../enterprise/server/recipes/companions.mjs'
import { createMemoryDb } from './fakes/mongo-memory.mjs'

function db() {
  const d = createMemoryDb()
  const c = (name) => d[name]
  return { instances: c('recipeInstances'), grants: c('recipeGrants'), backups: c('recipeMigrationBackups'), migrations: c('recipeMigrations') }
}
async function seed(s) {
  await s.instances.insertOne({ _id: 'arch1', recipeId: 'github-architecture', state: 'active', ownerId: 'ana', config: { repos: ['Slatebox/slatebox'], keepInRepo: true } })
  await s.instances.insertOne({ _id: 'arch2', recipeId: 'github-architecture', state: 'active', ownerId: 'ana', config: { repos: ['acme/x'], keepInRepo: false } })
  await s.instances.insertOne({ _id: 'arch1-dac-k', recipeId: 'github-mermaid-sync', companionOf: 'arch1', state: 'active', ownerId: 'ana', config: { repo: 'Slatebox/slatebox', folder: 'docs/architecture/', branch: 'slatebox/architecture', followed: [{ shareId: 's1', role: 'arch-context', file: 'docs/architecture/c4/context/slatebox.mmd' }] }, cursor: { files: { 'docs/architecture/c4/context/slatebox.mmd': { proposed: ['abc'] } } } })
  await s.instances.insertOne({ _id: 'hand', recipeId: 'github-mermaid-sync', state: 'paused', ownerId: 'ana', config: { repo: 'acme/y', maps: [{ shareId: 's9' }] } })
  await s.grants.insertOne({ _id: 'g1', instanceId: 'arch1-dac-k', kind: 'github.pull_request', scope: { repos: ['Slatebox/slatebox'], branchPrefix: 'slatebox/architecture', paths: ['docs/architecture/**'] }, revokedAt: null })
}

test('keepInRepo becomes repoSync; the companion keeps its id, branch, cursor and files (PR #86 goes on) and names its source; grants too', async () => {
  const s = db()
  await seed(s)
  const before = structuredClone(await s.instances.findOne({ _id: 'arch1-dac-k' }))
  const out = await migrateRepoSync(s)
  assert.deepEqual(out, { architectures: 2, companions: 1, grants: 1 })
  const arch = await s.instances.findOne({ _id: 'arch1' })
  assert.deepEqual([arch.repoSync.on, arch.repoSync.repo, arch.repoSync.folder, arch.repoSync.branch, arch.repoSync.mode, arch.repoSync.include.status, arch.repoSync.diagramFormat], [true, '@read', 'docs/architecture/', 'slatebox/architecture', 'pull_request', false, 'mmd'])
  assert.equal(arch.config.keepInRepo, true, 'kept, and read by nothing once repoSync is there')
  assert.equal((await s.instances.findOne({ _id: 'arch2' })).repoSync.on, false)
  const companion = await s.instances.findOne({ _id: 'arch1-dac-k' })
  assert.deepEqual(companion.sourceIds, ['arch1'])
  for (const key of ['_id', 'recipeId', 'config', 'cursor', 'state']) assert.deepEqual(companion[key], before[key], key)
  assert.equal((await s.grants.findOne({ _id: 'g1' })).grantedFor, 'arch1')
  assert.deepEqual((await s.grants.findOne({ _id: 'g1' })).scope, { repos: ['Slatebox/slatebox'], branchPrefix: 'slatebox/architecture', paths: ['docs/architecture/**'] }, 'scope unchanged')
  const hand = await s.instances.findOne({ _id: 'hand' })
  assert.equal(hand.sourceIds, undefined, 'mapped by hand: untouched')
  assert.equal(hand.state, 'paused', 'paused stays paused')
  // the switch is repoSync now
  assert.deepEqual(companionRepos(arch), ['Slatebox/slatebox'])
  assert.deepEqual(companionRepos({ ...arch, repoSync: { ...arch.repoSync, on: false } }), [])
})

test('twice is a no-op; once per database under a lease; undoRepoSync puts every row back', async () => {
  const s = db()
  await seed(s)
  const original = { arch1: structuredClone(await s.instances.findOne({ _id: 'arch1' })), companion: structuredClone(await s.instances.findOne({ _id: 'arch1-dac-k' })), g1: structuredClone(await s.grants.findOne({ _id: 'g1' })) }
  const first = await runRepoSyncOnce(s)
  assert.equal(first.architectures, 2)
  assert.equal(await runRepoSyncOnce(s), null, 'done: not again')
  assert.deepEqual(await migrateRepoSync(s), { architectures: 0, companions: 0, grants: 0 }, 'run again by hand: nothing to change')
  assert.equal((await s.migrations.findOne({ _id: MIGRATION_ID })).done, true)
  const undone = await undoRepoSync(s)
  assert.equal(undone.restored, 4, 'the two architectures, the companion and its grant')
  assert.deepEqual(await s.instances.findOne({ _id: 'arch1' }), original.arch1)
  assert.deepEqual(await s.instances.findOne({ _id: 'arch1-dac-k' }), original.companion)
  assert.deepEqual(await s.grants.findOne({ _id: 'g1' }), original.g1)
})
