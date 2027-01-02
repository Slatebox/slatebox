// Sync to GitHub's permissions (spec §5) and actions (§6.5): a grant per recipe on its keeper, each file
// covered by some grant or left waiting (and listed), revoking one turns that recipe's sync off,
// "Changes outside Slatebox" lists the keeper's grants for the recipe, an agent turns it on only with
// recipes:grant, the public-repository and default-branch confirmations, and free everywhere.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-repo-sync-permissions.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { coverFilesWith } from '../enterprise/server/recipes/permissions.mjs'
import { recipeActions } from '../enterprise/server/recipes/actions.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { repoSyncWorld } from './fixtures/recipes/repo-sync-world.mjs'

const facts = (extra = {}) => async () => ({ installed: true, installationId: '42', canRead: true, canWrite: true, private: true, defaultBranch: 'main', branchExists: false, branchProtected: false, settingsUrl: 'https://github.com/settings/installations/42', ...extra })
const on = (repo, folder, extra = {}) => ({ repoSync: { on: true, repo, folder, ...extra } })
const agent = (w, scopes) => ({ kind: 'agent', userId: 'ana', tokenId: 't_ana', tokenName: 'Claude', scopes })

test('coverFiles: covered files go, the rest wait (listed), per repository, branch and kind', () => {
  const live = [
    { _id: 'g1', kind: 'github.pull_request', grantedFor: 'a', scope: { repos: ['acme/web'], branchPrefix: 'slatebox/shared', paths: ['docs/a/**'] } },
    { _id: 'g2', kind: 'github.pull_request', grantedFor: 'b', scope: { repos: ['acme/web'], branchPrefix: 'slatebox/shared', paths: ['docs/b/**'] } },
    { _id: 'g3', kind: 'github.pull_request', grantedFor: 'c', scope: { repos: ['acme/other'], branchPrefix: 'slatebox/shared', paths: ['docs/c/**'] } },
  ]
  const write = { kind: 'github.pull_request', target: { repo: 'acme/web', branch: 'refs/heads/slatebox/shared' }, body: { files: [{ path: 'docs/a/x.md', content: 'x' }, { path: 'docs/b/y.md', content: 'y' }, { path: 'docs/c/z.md', content: 'z' }] } }
  const { allowed, waiting, grants } = coverFilesWith(live, write)
  assert.deepEqual(allowed.body.files.map((f) => f.path), ['docs/a/x.md', 'docs/b/y.md'])
  assert.deepEqual(waiting, ['docs/c/z.md'], 'another repository\'s grant covers nothing here')
  assert.deepEqual(grants.map((g) => g._id), ['g1', 'g2'])
  assert.equal(coverFilesWith(live, { ...write, target: { repo: 'acme/web', branch: 'refs/heads/slatebox/other' } }).allowed, null, 'another branch: none')
  assert.equal(coverFilesWith(live, { ...write, kind: 'github.commit' }).allowed, null, 'another kind: none')
})

test('a keeper\'s write: the files some grant covers go, the rest wait and are said in the pull request', async () => {
  const { w, made, keepers } = repoSyncWorld()
  const a = await made('ana', { name: 'A' })
  await w.service.setRepoSync(w.person('ana'), a, on('acme/web', 'docs/a/', { branch: 'slatebox/shared' }))
  const [keeper] = await keepers()
  const write = { kind: 'github.pull_request', target: { repo: 'acme/web', branch: 'refs/heads/slatebox/shared' }, body: { files: [{ path: 'docs/a/x.md', content: 'x' }, { path: 'docs/zz/y.md', content: 'y' }], body: 'Slatebox keeps these.' }, key: 'mermaid-sync:acme/web' }
  const decided = await w.permissions.check(keeper, write)
  assert.equal(decided.decision, 'allow')
  assert.deepEqual(decided.write.body.files.map((f) => f.path), ['docs/a/x.md'])
  assert.deepEqual(decided.waiting, ['docs/zz/y.md'])
  assert.match(decided.write.body.body, /Waiting for permission[\s\S]*docs\/zz\/y\.md/)
  const none = await w.permissions.check(keeper, { ...write, body: { ...write.body, files: [{ path: 'docs/zz/y.md', content: 'y' }] } })
  assert.equal(none.decision, 'card', 'nothing covered: the action card, as before')
})

test('recipes.get lists the keeper\'s grants for the recipe (via repoSync); revoking one turns that sync off and keeps the keeper for the others', async () => {
  const { w, made, keepers, instance } = repoSyncWorld()
  const a = await made('ana', { name: 'A' })
  const b = await made('ana', { name: 'B' })
  await w.service.setRepoSync(w.person('ana'), a, on('acme/web', 'docs/a/', { branch: 'slatebox/shared' }))
  await w.service.setRepoSync(w.person('ana'), b, on('acme/web', 'docs/b/', { branch: 'slatebox/shared' }))
  const got = await w.service.get(w.person('ana'), a)
  const row = got.permissions.find((p) => p.via === 'repoSync')
  assert.ok(row, 'listed under Changes outside Slatebox')
  assert.match(row.describe, /acme\/web from slatebox\/shared, changing only docs\/a\/\*\*/)
  assert.equal(got.recipe.repoSync.on, true)
  assert.equal(got.recipe.repoSync.state, 'waiting', 'before its first sync')
  await w.service.revoke(w.person('ana'), row.grantId)
  assert.equal((await instance(a)).repoSync.on, false, 'that recipe\'s sync is off')
  const [keeper] = await keepers()
  assert.equal(keeper.state, 'active', 'the keeper keeps going for the other recipe')
  assert.deepEqual(keeper.config.sources.map((s) => s.instanceId), [b])
  assert.ok(w.audits.some((e) => e.action === 'recipe.repo_sync_changed' && e.details?.mode === 'off' && e.details?.outcome === 'revoked'))
})

test('an agent: with recipes:grant it turns sync on for its person (and the grant is made); without it, 403', async () => {
  const { w, made, keepers } = repoSyncWorld()
  const a = await made('ana')
  await assert.rejects(() => w.service.setRepoSync(agent(w, ['recipes:read', 'recipes:write']), a, on('acme/web', 'docs/a/')), (e) => e.status === 403 && e.code === 'insufficient_scope')
  assert.equal((await keepers()).length, 0)
  const done = await w.service.setRepoSync(agent(w, ['recipes:read', 'recipes:write', 'recipes:grant']), a, on('acme/web', 'docs/a/'))
  assert.equal(done.repoSync.on, true)
  const [keeper] = await keepers()
  assert.equal((await w.store.grants.find({ instanceId: keeper._id, grantedFor: a, revokedAt: null }).toArray()).length, 1)
  // (that the log names the agent: scripts/activity-log-complete.test.mjs)
  assert.ok(w.audits.some((e) => e.action === 'recipe.repo_sync_changed' && e.details?.to === 'acme/web' && e.details?.mode === 'pull_request'))
  // turning it off narrows: recipes:write is enough
  await w.service.setRepoSync(agent(w, ['recipes:read', 'recipes:write']), a, { repoSync: { on: false } })
  assert.equal((await keepers()).length, 0)
  // another person's recipe: never
  const b = await made('ben')
  await assert.rejects(() => w.service.setRepoSync(w.person('ana'), b, on('acme/web', 'docs/b/')), (e) => [403, 404].includes(e.status))
})

test('a public repository with slates only the team can see: 409 confirm_public with the words, then confirmPublic (recorded); the default branch the same way', async () => {
  const { w, made } = repoSyncWorld({ repoCheck: facts({ private: false }) })
  const a = await made('ana')
  for (const who of [w.person('ana'), agent(w, ['recipes:read', 'recipes:write', 'recipes:grant'])]) {
    await assert.rejects(() => w.service.setRepoSync(who, a, on('acme/web', 'docs/a/')), (e) => e.status === 409 && e.code === 'confirm_public' && e.details.count === 2 && /acme\/web is public\. Anyone on the internet will be able to read these 2 slates, including ones only your team can see now\. Confirm to go on\.$/.test(e.message) && !('also' in e.details))
  }
  const yes = await w.service.setRepoSync(w.person('ana'), a, { ...on('acme/web', 'docs/a/'), confirmPublic: true })
  assert.equal(yes.repoSync.on, true)
  assert.ok(w.audits.some((e) => e.action === 'recipe.repo_sync_confirmed' && e.details?.mode === 'public'))
  const d = repoSyncWorld({ repoCheck: facts({ branchProtected: false }) })
  const b = await d.made('ana')
  await assert.rejects(() => d.w.service.setRepoSync(d.w.person('ana'), b, on('acme/web', 'docs/b/', { mode: 'default_branch' })), (e) => e.code === 'confirm_default_branch' && /straight to main/.test(e.message))
  const direct = await d.w.service.setRepoSync(d.w.person('ana'), b, { ...on('acme/web', 'docs/b/', { mode: 'default_branch' }), confirmDefaultBranch: true })
  assert.deepEqual([direct.repoSync.mode, direct.repoSync.branch], ['default_branch', 'main'])
  const [keeper] = await d.keepers()
  const grant = await d.w.store.grants.findOne({ instanceId: keeper._id, grantedFor: b, revokedAt: null })
  assert.deepEqual([grant.kind, grant.scope.branch, grant.scope.defaultBranch], ['github.commit', 'main', true])
  assert.match(grant.describe, /^Commit to main \(no review\) in acme\/web, changing only docs\/b\//)
  // a protected default branch: refused with the fix
  const p = repoSyncWorld({ repoCheck: facts({ branchProtected: true }) })
  const c = await p.made('ana')
  await assert.rejects(() => p.w.service.setRepoSync(p.w.person('ana'), c, { ...on('acme/web', 'docs/c/', { mode: 'default_branch' }), confirmDefaultBranch: true }), (e) => e.code === 'protected_branch' && e.details.fix === 'switchToPr')
  // the App not on the repository: connect first; the App without write: accept its permissions
  const n = repoSyncWorld({ repoCheck: async () => ({ installed: false }) })
  await assert.rejects(async () => n.w.service.setRepoSync(n.w.person('ana'), await n.made('ana'), on('acme/web', 'docs/a/')), (e) => e.code === 'github_not_installed')
  const r = repoSyncWorld({ repoCheck: facts({ canWrite: false }) })
  await assert.rejects(async () => r.w.service.setRepoSync(r.w.person('ana'), await r.made('ana'), on('acme/web', 'docs/a/')), (e) => e.status === 403 && e.code === 'app_cannot_write' && /settings\/installations\/42/.test(e.details.fixUrl))
  const o = repoSyncWorld({ repoCheck: facts({ writeStop: 'person_cannot_write' }) })
  await assert.rejects(async () => o.w.service.setRepoSync(o.w.person('ana'), await o.made('ana'), on('acme/web', 'docs/a/')), (e) => e.status === 403 && e.code === 'person_cannot_write' && /Ask an admin/.test(e.message))
  const checked = await o.w.service.checkRepoSync(o.w.person('ana'), { repo: 'acme/web', writeMode: 'pull_request' })
  assert.deepEqual([checked.canRead, checked.canWrite, checked.fix.code], [true, false, 'person_cannot_write'])
})

test('the actions: three new ones with their scopes, mounts and MCP tools; saveNow takes a recipe that syncs; grant takes github.commit', async () => {
  const { w, made, keepers } = repoSyncWorld()
  const registry = createAppRegistry({ extraActions: recipeActions(() => w.service) })
  const expect = {
    'recipes.setRepoSync': ['PUT', '/recipes/{instanceId}/repo-sync', 'recipes:write', 'recipes_set_repo_sync'],
    'recipes.checkRepoSync': ['POST', '/recipes/repo-sync/check', 'recipes:read', 'recipes_check_repo_sync'],
    'recipes.repoSyncStatus': ['GET', '/recipes/{instanceId}/repo-sync', 'recipes:read', 'recipes_repo_sync_status'],
  }
  for (const [id, [method, path, scope, tool]] of Object.entries(expect)) {
    const action = registry.get(id)
    assert.ok(action, id)
    assert.deepEqual([action.mounts.http.method, action.mounts.http.path, action.scope, action.tool.name], [method, path, scope, tool], id)
    assert.deepEqual(action.principals, ['person', 'agent'], id)
  }
  assert.deepEqual(registry.get('recipes.setRepoSync').alsoScopes, ['recipes:grant'])
  assert.ok(registry.get('recipes.grant').input.properties.kind.enum.includes('github.commit'))
  for (const id of ['recipes.create', 'recipes.update']) assert.ok(registry.get(id).input.properties.repoSync, `${id} takes repoSync`)
  // through the registry, as an agent's call goes
  const a = await made('ana')
  const caller = agent(w, ['recipes:read', 'recipes:write', 'recipes:run', 'recipes:grant'])
  const res = await registry.run(caller, 'recipes.setRepoSync', { instanceId: a, repoSync: { on: true, repo: 'acme/web', folder: 'docs/a/' } })
  assert.equal(res.body.repoSync.line, 'acme/web docs/a/, through a pull request you merge')
  const status = await registry.run(caller, 'recipes.repoSyncStatus', { instanceId: a })
  assert.equal(status.body.on, true)
  // Save to repo now on the recipe itself goes to its keeper
  const saved = await w.service.saveNow(w.person('ana'), a)
  const [keeper] = await keepers()
  assert.equal((await w.store.runs.findOne({ _id: saved.runId })).instanceId, keeper._id)
})

test('free everywhere: no plan or license check on any Sync to GitHub path, on Cloud or self-hosted', async () => {
  for (const file of ['enterprise/server/recipes/repo-sync.mjs', 'enterprise/common/recipes/repo-sync.mjs', 'enterprise/recipes/github-mermaid-sync/sources.mjs']) {
    const text = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
    assert.doesNotMatch(text, /requirePro|requirePlan|planGate|isPro\b|requireBusiness|licen[cs]eLock|hasFeature\(/, file)
  }
  const actions = readFileSync(new URL('../enterprise/server/recipes/actions.mjs', import.meta.url), 'utf8')
  const ours = actions.slice(actions.indexOf("id: 'recipes.setRepoSync'"), actions.indexOf("id: 'recipes.saveNow'"))
  assert.doesNotMatch(ours, /requirePro|plan|Pro\b|Business/)
  const self = repoSyncWorld({ via: 'self-host' })
  const a = await self.made('ana')
  const done = await self.w.service.setRepoSync(self.w.person('ana'), a, on('acme/web', 'docs/a/'))
  assert.equal(done.repoSync.on, true, 'self-hosted, the install\'s own App')
})
