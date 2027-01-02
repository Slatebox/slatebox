// What a team's activity log says of a member's own recipe: the recipe and what was done, never which repository. Of a recipe in a
// project the whole team can open it keeps the repository's name (enterprise/server/recipes/team-log.mjs).
// Run with --import ./scripts/enterprise-resolve.mjs.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createRecipeLog } from '../enterprise/server/recipes/team-log.mjs'
import { auditEntry } from '../enterprise/server/recipes/index.mjs'
import { buildEntry, describeEntry } from '../web/app/server/audit/events.mjs'
import { createProjectsApi } from '../web/app/server/projects/api.mjs'
import { projectWorld } from './project-test-stores.mjs'

const label = (instance) => (instance.recipeId === 'github-architecture' ? 'Living architecture' : instance.recipeId === 'github-mermaid-sync' ? 'Sync to GitHub' : null)
/** The log over this answer to "can the whole team open its project". → what it wrote, and its sentences */
async function log(openToTeam, entries) {
  const kept = []
  const write = createRecipeLog({ entryOf: auditEntry, openToTeam, labelOf: label, write: async (entry, options) => { kept.push(buildEntry({ scope: 't1', at: new Date(0), via: 'app', actor: { kind: 'person', userId: 'ana' }, ...entry })); return options } })
  for (const one of entries) await write(one)
  return { kept, said: kept.map(describeEntry) }
}
const own = (more = {}) => ({ _id: 'i1', recipeId: 'github-architecture', projectId: 'p1', orgId: 't1', name: 'Living architecture · acme/api, acme/web', config: { repos: ['acme/api', 'acme/web'] }, ...more })
const SYNC = [
  { action: 'recipe.created', instance: own() },
  { action: 'recipe.repo_sync_changed', instance: own(), details: { instanceId: 'i1', to: 'acme/api', mode: 'pull_request' } },
  { action: 'recipe.repo_sync_changed', instance: own(), details: { to: 'each repository it reads', mode: 'pull_request' } },
  { action: 'recipe.repo_sync_changed', instance: own(), details: { to: 'acme/api', mode: 'default_branch' } },
  { action: 'recipe.repo_sync_confirmed', instance: own(), details: { to: 'acme/api', mode: 'public' } },
  { action: 'recipe.repo_sync_confirmed', instance: own(), details: { to: 'acme/api', mode: 'default_branch' } },
  { action: 'recipe.created', instance: own({ _id: 'k1', recipeId: 'github-mermaid-sync', name: 'Sync to GitHub · acme/api', config: { repo: 'acme/api' } }) },
]

test('a member\'s own recipe: the team\'s log says what was done, in a repository of theirs, and names none', async () => {
  const { kept, said } = await log(async () => false, SYNC)
  assert.deepEqual(said, [
    'added the recipe Living architecture',
    'set Sync to GitHub for Living architecture: pull requests in a repository of theirs',
    'set Sync to GitHub for Living architecture: pull requests in each repository it reads',
    'set Sync to GitHub for Living architecture: commits to the default branch of a repository of theirs',
    'agreed that Sync to GitHub for Living architecture writes to a public repository: a repository of theirs',
    'agreed that Sync to GitHub for Living architecture commits to the default branch of a repository of theirs',
    'added the recipe Sync to GitHub',
  ])
  assert.doesNotMatch(JSON.stringify(kept), /acme/, 'not in a name, a target or a detail')
})

test('a recipe in a project the whole team can open: the entry keeps the repository\'s name', async () => {
  const { said } = await log(async () => true, SYNC)
  assert.deepEqual(said.slice(0, 2), ['added the recipe Living architecture · acme/api, acme/web', 'set Sync to GitHub for Living architecture · acme/api, acme/web: pull requests in acme/api'])
  assert.equal(said[4], 'agreed that Sync to GitHub for Living architecture · acme/api, acme/web writes to a public repository: acme/api')
})

test('a name its person gave stays, unless it holds the repository, in full or by its short name', async () => {
  const named = (name, more) => ({ action: 'recipe.paused', instance: own({ name, ...more }), details: { reason: 'person' } })
  const { said } = await log(async () => false, [named('Our map'), named('Map of acme/api'), named('The API, drawn'), named('Notes for acme/other'), named('My own', { recipeId: 'custom', config: {}, repoSync: { on: true, repo: 'acme/my' } })])
  assert.deepEqual(said.map((line) => /^paused the recipe (.*) \(person\)$/.exec(line)[1]), ['Our map', 'Living architecture', 'Living architecture', 'Living architecture', 'a recipe of theirs'])
})

test('not known whether the team can open it, or no project at all: it names no repository; an entry of no recipe goes through as it is', async () => {
  const { kept } = await log(async () => { throw new Error('database away') }, SYNC)
  assert.doesNotMatch(JSON.stringify(kept), /acme/)
  const { said } = await log(async () => false, [{ action: 'recipe.cloud_connected', details: { provider: 'hetzner' } }, { action: 'recipe.hook_added', project: 'p1', details: { kind: 'incoming' } }])
  assert.deepEqual(said, ['connected Hetzner Cloud so a recipe can list what runs there', 'added a incoming webhook to Project webhooks'])
})

test('the whole team can open a project once it is shared with the team, its folders too; one person in it is not the team', async () => {
  const w = projectWorld()
  w.claims.add('ana:canAddSlates')
  const api = createProjectsApi(w.core)
  const { projectId } = await w.core.create(w.person('ana'), { name: 'Platform' })
  const folder = await api.ensureFolder('ana', projectId, 'Maps')
  assert.equal(await api.openToTeam(projectId), false, 'its own team\'s by place, open to nobody but its owner')
  await w.core.share(w.person('ana'), projectId, { userId: 'eve', role: 'editor' })
  assert.equal(await api.openToTeam(projectId), false)
  await w.core.share(w.person('ana'), projectId, { orgId: 't1', role: 'viewer' })
  assert.deepEqual([await api.openToTeam(projectId), await api.openToTeam(folder._id), await api.inItsTeam.openToTeam(projectId)], [true, true, true])
  assert.deepEqual([await api.openToTeam('gone'), await api.openToTeam(null)], [false, false])
})

test('the recipes write to the log through it', () => {
  const index = readFileSync(new URL('../enterprise/server/recipes/index.mjs', import.meta.url), 'utf8')
  assert.match(index, /audit: createRecipeLog\(\{/)
  assert.doesNotMatch(index, /audit: \(entry\) => api\.audit\(/)
})
