// Sync to GitHub, review fixes (2026-12-06): one recipe's yes (a public repository, the default
// branch) never covers another's; "Each repository it reads" is checked and can be confirmed; a keeper
// writes one way and never spans projects; a diagram file that looks like it holds a secret is held;
// a slate's visibility is read at the run; Slatebox's own Mermaid files count as its own in commit
// modes; a recipe's files never replace a person's in a pull request; an agent's yes takes a
// confirmationId; Living architecture: code turned off keeps infrastructure's keeper.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-repo-sync-review.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import recipe from '../enterprise/recipes/github-mermaid-sync/index.mjs'
import { publicHeldSources } from '../enterprise/recipes/github-mermaid-sync/sources.mjs'
import { isOurs, performWrite } from '../enterprise/server/recipes/vendors/github/perform.mjs'
import { createGithubClient } from '../enterprise/server/recipes/vendors/github/client.mjs'
import { mergeTrigger } from '../enterprise/server/recipes/queue.mjs'
import { createFakeGithub } from './fakes/github-api.mjs'
import { createTestContext, memoryLedger } from './fakes/github-recipe-context.mjs'
import { repoSyncWorld } from './fixtures/recipes/repo-sync-world.mjs'

const facts = (extra = {}) => async () => ({ installed: true, installationId: '42', canRead: true, canWrite: true, private: true, defaultBranch: 'main', branchExists: false, branchProtected: false, settingsUrl: 'https://github.com/settings/installations/42', ...extra })
const on = (repo, folder, extra = {}) => ({ repoSync: { on: true, repo, folder, ...extra } })
const agent = (scopes = ['recipes:read', 'recipes:write', 'recipes:grant']) => ({ kind: 'agent', userId: 'ana', tokenId: 't_ana', tokenName: 'Claude', scopes })

test('a merged grant commits to the default branch only when every grant it covers files with says so', async () => {
  const { w, made, keepers } = repoSyncWorld()
  const a = await made('ana', { name: 'A' })
  await w.service.setRepoSync(w.person('ana'), a, on('acme/web', 'docs/a/', { branch: 'slatebox/shared' }))
  const [keeper] = await keepers()
  await w.store.grants.deleteMany({ instanceId: keeper._id })
  const scope = (paths, extra = {}) => ({ repos: ['acme/web'], branch: 'develop', paths, ...extra })
  await w.store.grants.insertOne({ _id: 'gA', instanceId: keeper._id, kind: 'github.commit', grantedFor: 'a', scope: scope(['docs/a/**'], { defaultBranch: true }), revokedAt: null, grantedAt: new Date() })
  await w.store.grants.insertOne({ _id: 'gB', instanceId: keeper._id, kind: 'github.commit', grantedFor: 'b', scope: scope(['docs/b/**']), revokedAt: null, grantedAt: new Date() })
  const write = { kind: 'github.commit', target: { repo: 'acme/web', branch: 'refs/heads/develop' }, body: { files: [{ path: 'docs/a/x.md', content: 'x' }, { path: 'docs/b/y.md', content: 'y' }], sync: true } }
  const decided = await w.permissions.check({ ...keeper, recipeId: 'github-mermaid-sync' }, write)
  assert.equal(decided.decision, 'allow')
  assert.equal(decided.grant.scope.defaultBranch, undefined, 'B\'s files never ride on A\'s yes to the default branch')
})

test('a keeper writes one way: another recipe asking another way on its branch is refused (mode_conflict)', async () => {
  const { w, made } = repoSyncWorld()
  const a = await made('ana', { name: 'A' })
  const b = await made('ana', { name: 'B' })
  await w.service.setRepoSync(w.person('ana'), a, on('acme/web', 'docs/a/', { branch: 'slatebox/shared' }))
  await assert.rejects(() => w.service.setRepoSync(w.person('ana'), b, on('acme/web', 'docs/b/', { mode: 'branch', branch: 'slatebox/shared' })), (e) => e.status === 409 && e.code === 'mode_conflict')
})

test('a public repository: each recipe gives its own yes; a recipe with no slates yet asks too; the yes stays with its own files', async () => {
  const { w, made, keepers } = repoSyncWorld({ repoCheck: facts({ private: false }) })
  const a = await made('ana', { name: 'A' })
  await w.service.setRepoSync(w.person('ana'), a, { ...on('acme/web', 'docs/a/', { branch: 'slatebox/shared' }), confirmPublic: true })
  // a recipe with no slates yet (just installed): its slates are not known, so it asks
  const b = await made('ana', { name: 'B', slates: {} })
  await assert.rejects(() => w.service.setRepoSync(w.person('ana'), b, on('acme/web', 'docs/b/', { branch: 'slatebox/shared' })), (e) => e.code === 'confirm_public' && /what this recipe keeps there/.test(e.message))
  const check = await w.service.checkRepoSync(w.person('ana'), { repo: 'acme/web', branch: 'slatebox/shared' })
  assert.deepEqual(check.publicWarning, { privateSlates: 0, fresh: true }, 'the wizard (no recipe yet) shows the confirm')
  const [keeper] = await keepers()
  assert.equal(keeper.config.confirmedPublic, undefined, 'never keeper-wide')
  assert.equal(keeper.config.sources.find((s) => s.instanceId === a).confirmedPublic, true)
  // the run holds only the sources without their own yes
  const held = publicHeldSources({ sources: [{ instanceId: a, confirmedPublic: true, files: [{ shareId: 'S1' }] }, { instanceId: b, files: [{ shareId: 'S2' }] }] }, false)
  assert.deepEqual([...held], [b])
})

test('"Each repository it reads" on a public repository: checked, refused without a yes, and confirmable', async () => {
  const { w, made, keepers } = repoSyncWorld({ repoCheck: facts({ private: false }) })
  const infra = await made('ana', { recipeId: 'github-infrastructure', name: 'Living architecture: infrastructure', config: { repos: ['acme/api'] }, slates: { 'infra-overview/acme/api': 'Infrastructure', 'infra-runtime': 'Runtime map' } })
  await assert.rejects(() => w.service.setRepoSync(w.person('ana'), infra, { repoSync: { on: true, repo: '@read' } }), (e) => e.code === 'confirm_public' && /acme\/api is public\. .* the Runtime map and Drift are among them: what runs in your cloud\. Confirm to go on\.$/.test(e.message) && /Runtime map and Drift/.test(e.details.also))
  const check = await w.service.checkRepoSync(w.person('ana'), { repo: '@read', instanceId: infra })
  assert.deepEqual(check.publicWarning.repos, ['acme/api'])
  const yes = await w.service.setRepoSync(w.person('ana'), infra, { repoSync: { on: true, repo: '@read' }, confirmPublic: true })
  assert.deepEqual(yes.repoSync.confirmedPublic.repos, ['acme/api'])
  const [keeper] = await keepers()
  assert.equal(keeper.config.sources[0].confirmedPublic, true)
  // not installed on a repository it reads: refused with Connect
  const n = repoSyncWorld({ repoCheck: async () => ({ installed: false }) })
  const other = await n.made('ana', { recipeId: 'github-infrastructure', name: 'Infra', config: { repos: ['acme/api'] }, slates: { 'infra-runtime': 'Runtime map' } })
  await assert.rejects(() => n.w.service.setRepoSync(n.w.person('ana'), other, { repoSync: { on: true, repo: '@read' } }), (e) => e.code === 'github_not_installed')
})

test('an agent\'s yes to a public repository takes the confirmationId its first call was given, once', async () => {
  const { w, made } = repoSyncWorld({ repoCheck: facts({ private: false }) })
  const a = await made('ana')
  let id = null
  await assert.rejects(() => w.service.setRepoSync(agent(), a, { ...on('acme/web', 'docs/a/'), confirmPublic: true }), (e) => {
    id = e.details?.confirmationId
    return e.code === 'confirm_public' && /^rsc_[A-Za-z0-9]{20}$/.test(id || '')
  })
  await assert.rejects(() => w.service.setRepoSync(agent(), a, { ...on('acme/web', 'docs/a/'), confirmPublic: true, confirmationId: 'rsc_AAAAAAAAAAAAAAAAAAAA' }), (e) => e.code === 'confirm_public', 'another id: no')
  const latest = (await w.store.instances.findOne({ _id: a })).repoSyncConfirm.id
  const yes = await w.service.setRepoSync(agent(), a, { ...on('acme/web', 'docs/a/'), confirmPublic: true, confirmationId: latest })
  assert.equal(yes.repoSync.on, true)
  assert.equal((await w.store.instances.findOne({ _id: a })).repoSyncConfirm, undefined, 'used once')
  // a person's own yes needs no id
  const b = await made('ana', { name: 'B' })
  assert.equal((await w.service.setRepoSync(w.person('ana'), b, { ...on('acme/web', 'docs/b/'), confirmPublic: true })).repoSync.on, true)
})

test('a keeper never spans projects: the same person in another project gets their own keeper and branch', async () => {
  const { w, made, keepers } = repoSyncWorld()
  const a = await made('ana', { name: 'A' })
  await w.service.setRepoSync(w.person('ana'), a, on('acme/web', 'docs/a/', { branch: 'slatebox/shared' }))
  const other = w.projects.addDrive({ ownerId: 'ana', name: 'Ana 2' })
  const { recipe: { instanceId: b } } = await w.service.create(w.person('ana'), other, { recipeId: 'test-graph', config: { repo: 'acme/api' }, name: 'B' })
  await w.service.setRepoSync(w.person('ana'), b, on('acme/web', 'docs/b/', { branch: 'slatebox/shared' }))
  const all = await keepers()
  assert.equal(all.length, 2)
  assert.ok(all.every((k) => (k.sourceIds || []).length === 1 && !(k.sourceProjects || []).length))
  assert.notEqual(all[0].config.branch, all[1].config.branch, 'its own branch, its own pull request')
  // the same folder another keeper keeps in that repository is refused
  const c = await made('ana', { name: 'C' })
  await assert.rejects(() => w.service.setRepoSync(w.person('ana'), c, on('acme/web', 'docs/b/', { mode: 'branch', branch: 'docs-site' })), (e) => e.code === 'folder_taken')
})

const REPO = 'acme/web'
const NOW = Date.parse('2026-12-06T12:00:00Z')
function runWorld(slates, isPrivate = true, files = {}) {
  const github = createFakeGithub()
  github.addRepo(REPO, { files: { 'README.md': '# web\n', ...files }, isPrivate })
  const reader = { async read({ shareId }) { const s = slates[shareId]; return s ? { slate: structuredClone(s.slate), revision: 1, slateId: `id-${shareId}`, name: s.name, metaNoteIds: [], captionNoteIds: [], ...(s.public !== undefined && { public: s.public }) } : null } }
  return { github, reader, cursor: {}, ledger: memoryLedger() }
}
const node = (id, text, x = 0) => ({ options: { id, text, xPos: x, yPos: 0, width: 120, height: 60 } })
const flow = (texts) => ({ options: { name: 'Map' }, nodes: texts.map((t, i) => node(`n${i}`, t, i * 200)) })
async function runOnce(w, cfg) {
  const t = createTestContext({ github: w.github, config: cfg, cursor: w.cursor, trigger: { kind: 'manual' }, slates: w.reader, ledger: w.ledger, now: () => NOW })
  const out = await recipe.run(t.ctx)
  w.cursor = t.state.cursor
  return { out, log: t.log }
}
const source = (files, extra = {}) => ({ instanceId: 'r1', recipeId: 'test', name: 'Roadmap', folder: 'docs/roadmap/', layout: 'generic', files, ...extra })
const cfg = (src, extra = {}) => ({ repo: REPO, folder: 'docs/roadmap/', branch: 'slatebox/roadmap', mode: 'pull_request', origin: 'https://app.test', sources: [src], ...extra })

test('a diagram file that looks like it holds a secret is held (its page too), never written', async () => {
  const w = runWorld({ S1: { slate: flow(['Web', 'token ghp_abcdefghijklmnopqrstuv']), name: 'Map' } })
  const { out, log } = await runOnce(w, cfg(source([{ shareId: 'S1', role: 'map', kind: 'diagram', file: 'docs/roadmap/map.mmd', page: 'docs/roadmap/map.md', name: 'Map', public: true }])))
  const paths = (out.writes[0]?.body.files || []).map((f) => f.path)
  assert.ok(!paths.includes('docs/roadmap/map.mmd'), 'the .mmd is held')
  assert.ok(!(out.writes[0]?.body.files || []).some((f) => /ghp_/.test(f.content || '')), 'the key is nowhere')
  assert.ok(log.some((l) => l.code === 'secret_held' && /map\.mmd/.test(l.msg)))
  assert.match(out.writes[0].body.body, /Held: looks like it contains a secret[\s\S]*docs\/roadmap\/map\.mmd/)
})

test('a slate made team-only since it was listed is held from a public repository (read at the run)', async () => {
  const w = runWorld({ S1: { slate: flow(['Web', 'Api']), name: 'Map', public: false } }, false)
  const { out, log } = await runOnce(w, cfg(source([{ shareId: 'S1', role: 'map', kind: 'diagram', file: 'docs/roadmap/map.mmd', name: 'Map', public: true }])))
  assert.deepEqual(out.writes, [])
  assert.ok(log.some((l) => l.code === 'confirm_public'))
})

test('commit modes: Slatebox\'s own Mermaid file is its own (a second change goes); a person\'s file never is', async () => {
  assert.equal(isOurs('%% slatebox:S1 rev:3 hash:abc\nflowchart LR\n'), true)
  assert.equal(isOurs('<mxfile host="Slatebox" type="device">'), true)
  assert.equal(isOurs('{"type":"excalidraw","version":2,"source":"https://slatebox.com"}'), true)
  assert.equal(isOurs('# Our docs\n'), false)
  const github = createFakeGithub()
  github.addRepo(REPO, { files: { 'README.md': '# web\n', 'docs/roadmap/README.md': '# a person\'s own\n' } })
  const client = createGithubClient({ fetch: github.fetch, installationId: '42', token: async () => 't' })
  const grant = { scope: { repos: [REPO], branch: 'docs-site', paths: ['docs/roadmap/**'] } }
  const commit = (files) => ({ kind: 'github.commit', target: { repo: REPO, branch: 'refs/heads/docs-site' }, body: { files, message: 'Update files kept by Slatebox', trailer: 'Slatebox-Recipe-Run: r1', sync: true } })
  const v1 = await performWrite(client, commit([{ path: 'docs/roadmap/main.mmd', content: '%% slatebox:S1 rev:1 hash:aaa\nflowchart LR\n  a --> b\n' }]), { grant })
  assert.ok(!v1.refused)
  const v2 = await performWrite(client, commit([{ path: 'docs/roadmap/main.mmd', content: '%% slatebox:S1 rev:2 hash:bbb\nflowchart LR\n  a --> c\n' }]), { grant })
  assert.equal(v2.refused, undefined, 'the second change goes')
  // a pull request never replaces a person's file with a recipe's (onlyOursPaths)
  const pr = { kind: 'github.pull_request', target: { repo: REPO, branch: 'refs/heads/slatebox/roadmap' }, body: { files: [{ path: 'docs/roadmap/README.md', content: '<!-- Kept by Slatebox -->\n' }], title: 't', message: 't', body: 'b', trailer: 'Slatebox-Recipe-Run: r1', sync: true, onlyOursPaths: ['docs/roadmap/README.md'] } }
  assert.equal((await performWrite(client, pr, { grant: { scope: { repos: [REPO], branchPrefix: 'slatebox/roadmap', paths: ['docs/roadmap/**'] } } })).refused, 'not_ours')
})

test('a run that names its recipe\'s files guards them in its pull request (onlyOursPaths)', async () => {
  const w = runWorld({ S2: { slate: { options: { name: 'Board' }, nodes: [], creative: { model: { kind: 'workshop', workshop: { title: 'Roadmap', lanes: [{ id: 'l1', label: 'Now' }], cards: [{ id: 'c1', laneId: 'l1', label: 'Ship' }] } } } }, name: 'Board' } })
  const { out } = await runOnce(w, cfg(source([{ shareId: 'S2', role: 'board', kind: 'board', file: 'docs/roadmap/board.md', name: 'Board' }])))
  assert.deepEqual(out.writes[0].body.onlyOursPaths.sort(), out.writes[0].body.files.map((f) => f.path).sort())
})

test('recipe.updated is debounced and folds: changed slates are unioned, a full one stays full', () => {
  const a = mergeTrigger(null, { kind: 'recipe_event', event: 'recipe.updated', shareIds: ['S1'] })
  assert.deepEqual(mergeTrigger(a, { kind: 'recipe_event', event: 'recipe.updated', shareIds: ['S2'] }).shareIds, ['S1', 'S2'])
  assert.equal(mergeTrigger(a, { kind: 'recipe_event', event: 'recipe.updated', full: true }).shareIds, undefined)
})

test('Living architecture: code removed keeps infrastructure\'s keeper (its sync, its grant), only code\'s own files leave it', async () => {
  const { w, made, keepers } = repoSyncWorld()
  const archId = 'arch-1'
  const drive = (await w.store.instances.findOne({ _id: await made('ana', { name: 'probe' }) })).projectId
  await w.store.instances.insertOne({ _id: archId, recipeId: 'github-architecture', projectId: drive, ownerId: 'ana', name: 'Living architecture: code', state: 'active', config: { repos: ['acme/api'], keepInRepo: true }, slateMap: {}, triggers: [], created: new Date(), updated: new Date(), rev: 0 })
  await w.store.instances.insertOne({ _id: `${archId}-dac-x`, recipeId: 'github-mermaid-sync', recipeVersion: 1, projectId: drive, ownerId: 'ana', name: 'Diagrams as code · acme/api', companionOf: archId, state: 'active', config: { repo: 'acme/api', folder: 'docs/architecture/', branch: 'slatebox/architecture', followed: [{ shareId: 'X1', role: 'arch-context', file: 'docs/architecture/context.mmd' }] }, triggers: [{ kind: 'manual' }], match: {}, watchSlates: ['X1'], cursor: {}, slateMap: {}, failures: 0, created: new Date(), updated: new Date(), rev: 0 })
  await w.store.grants.insertOne({ _id: 'g-code', instanceId: `${archId}-dac-x`, kind: 'github.pull_request', scope: { repos: ['acme/api'], branchPrefix: 'slatebox/architecture', paths: ['docs/architecture/**'] }, revokedAt: null, grantedAt: new Date() })
  const infra = await made('ana', { recipeId: 'github-infrastructure', name: 'Living architecture: infrastructure', config: { repos: ['acme/api'] }, slates: { 'infra-runtime': 'Runtime map' } })
  await w.service.setRepoSync(w.person('ana'), infra, { repoSync: { on: true, repo: '@read' } })
  await w.service.remove(w.person('ana'), archId).catch(() => null)
  const all = await keepers()
  assert.equal(all.length, 1, 'infrastructure\'s keeper stays')
  const [keeper] = all
  assert.equal(keeper.companionOf, undefined)
  assert.deepEqual(keeper.config.followed, [])
  assert.deepEqual(keeper.sourceIds, [infra])
  assert.equal((await w.store.grants.findOne({ _id: 'g-code' })).revokedAt instanceof Date, true, 'code\'s permission goes')
  assert.ok(await w.store.grants.findOne({ instanceId: keeper._id, grantedFor: infra, revokedAt: null }), 'infrastructure\'s stays')
})

test('the last sync names what it left and what it went over, of every write the run made', async () => {
  const { w, made, keepers } = repoSyncWorld()
  const a = await made('ana', { name: 'A' })
  await w.service.setRepoSync(w.person('ana'), a, { ...on('acme/web', 'docs/a/', { mode: 'default_branch' }), confirmDefaultBranch: true })
  const [keeper] = await keepers()
  const one = { kind: 'github.commit', target: 'acme/web', state: 'done', commit: 'c1' }
  await w.store.runs.insertOne({ _id: 'last', instanceId: keeper._id, writes: [{ ...one, held: ['docs/a/x.md', 'docs/other/y.md'] }, { ...one, replaced: ['docs/a/README.md'], onto: 'main' }] })
  await w.store.instances.updateOne({ _id: keeper._id }, { $set: { lastRun: { runId: 'last', at: new Date(), outcome: 'done' } } })
  const { last } = await w.service.repoSyncStatus(w.person('ana'), a)
  assert.deepEqual([last.held, last.replaced, last.onto], [[{ path: 'docs/a/x.md', why: 'person' }], ['docs/a/README.md'], 'main'])
})
