// "Sync to GitHub", a standard option on every recipe (owner 2026-12-06): the shared model the server and
// the client read (enterprise/common/recipes/repo-sync.mjs), the manifest block, the file layouts and the
// manifest.json writer. Pure.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-repo-sync-model.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CATALOG, manifestFor } from '../enterprise/common/recipes/catalog.mjs'
import { validateManifest } from '../enterprise/common/recipes/manifest.mjs'
import {
  EACH_READ_REPO, REPO_SYNC_DEFAULT, REPO_SYNC_ERRORS, REPO_SYNC_SCHEMA, defaultRepoSync, kindOf, normalizeRepoSync, permissionWords, recipeSlug,
  repoSyncBlock, repoSyncLine, repoSyncPlan,
} from '../enterprise/common/recipes/repo-sync.mjs'
import { genericFilesFor } from '../enterprise/recipes/github-mermaid-sync/files-generic.mjs'
import { infraFilesFor } from '../enterprise/recipes/github-mermaid-sync/files-infra.mjs'
import { manifestFileText } from '../enterprise/recipes/github-mermaid-sync/manifest-file.mjs'

const roadmap = { id: 'test-roadmap', label: 'Roadmap', outputs: [{ role: 'plan', kind: 'diagram' }, { role: 'board', kind: 'board', component: 'team-board' }] }

test('off by default, for every recipe but the keeper itself; the manifest block validates', () => {
  assert.equal(REPO_SYNC_DEFAULT.on, false)
  for (const m of CATALOG) {
    const block = repoSyncBlock(m)
    assert.equal(block.offered, m.id !== 'github-mermaid-sync', m.id)
    assert.equal(validateManifest(m), null, m.id)
    if (block.offered) assert.equal(defaultRepoSync(m, { name: m.label }).on, false, m.id)
  }
  const arch = repoSyncBlock(manifestFor('github-architecture'))
  assert.deepEqual([arch.folder, arch.branch, arch.perRepo, arch.layout, arch.share, arch.status], ['docs/architecture/', 'slatebox/architecture', true, 'c4', 'architecture', false])
  const infra = repoSyncBlock(manifestFor('github-infrastructure'))
  assert.deepEqual([infra.folder, infra.branch, infra.layout, infra.share], ['docs/architecture/infra/', 'slatebox/architecture', 'infra', 'architecture'], 'code and infra share one branch, so one pull request')
  assert.deepEqual(defaultRepoSync(roadmap, { name: 'Acme roadmap!' }), { ...REPO_SYNC_DEFAULT, include: { status: true, roles: null }, reviewers: [], repo: null, folder: 'docs/acme-roadmap/', branch: 'slatebox/acme-roadmap' })
  assert.match(validateManifest({ ...manifestFor('slack-digest'), repoSync: { folder: '/etc/' } }), /repoSync\.folder/)
  assert.match(validateManifest({ ...manifestFor('slack-digest'), repoSync: { branch: 'main' } }), /repoSync\.branch/)
  assert.match(validateManifest({ ...manifestFor('slack-digest'), repoSync: { nope: 1 } }), /not a repoSync field/)
  assert.equal(REPO_SYNC_SCHEMA.additionalProperties, false)
  assert.ok(!('keeperId' in REPO_SYNC_SCHEMA.properties), 'the input form has no server-kept fields')
})

test('the slug: the name capped at 40, else the recipe id', () => {
  assert.equal(recipeSlug('Living architecture: infrastructure'), 'living-architecture-infrastructure')
  assert.equal(recipeSlug('x'.repeat(80)).length, 40)
  assert.equal(recipeSlug({ name: '!!!', recipeId: 'slack-digest' }), 'slack-digest')
  assert.equal(recipeSlug('Café Plan'), 'cafe-plan')
})

test('normalizeRepoSync: branch rules per mode, folders (no .., no hidden, trailing /)', () => {
  const ok = normalizeRepoSync({ on: true, repo: 'acme/web', folder: 'docs/roadmap' }, roadmap, { name: 'Roadmap' })
  assert.deepEqual(ok.problems, [])
  assert.equal(ok.value.folder, 'docs/roadmap/', 'normalized to end in /')
  assert.equal(ok.value.branch, 'slatebox/roadmap')
  assert.equal(ok.value.mode, 'pull_request')
  const bad = (input) => normalizeRepoSync({ on: true, repo: 'acme/web', ...input }, roadmap, { name: 'Roadmap' }).problems
  assert.match(bad({ folder: '../secrets/' })[0], /climb out/)
  assert.match(bad({ folder: 'docs/../../x' })[0], /climb out/)
  assert.match(bad({ folder: '.github/workflows/' })[0], /hidden folder/)
  assert.match(bad({ folder: 'docs/.cursor/' })[0], /hidden folder/)
  assert.match(bad({ folder: '/docs/' })[0], /leading \//)
  assert.match(bad({ branch: 'feature/x' })[0], /slatebox\/<name>/, 'a pull request comes from slatebox/<name>')
  assert.deepEqual(bad({ mode: 'branch', branch: 'docs-site' }), [], 'branch mode: any valid name')
  assert.match(bad({ mode: 'branch', branch: 'main' })[0], /default branch/)
  assert.match(bad({ mode: 'branch', branch: 'a..b' })[0], /not a branch name/)
  const direct = normalizeRepoSync({ on: true, repo: 'acme/web', mode: 'default_branch' }, roadmap, { name: 'Roadmap' })
  assert.deepEqual(direct.problems, [])
  assert.equal(direct.value.branch, null, 'default_branch: the server fills the name in')
  assert.match(bad({ repo: 'not a repo' })[0], /owner\/name/)
  assert.match(normalizeRepoSync({ on: true }, roadmap).problems[0], /Pick a repository/)
  assert.match(bad({ repo: EACH_READ_REPO })[0], /Pick one repository/, "'@read' only for a recipe that reads repositories")
  assert.deepEqual(normalizeRepoSync({ on: true, repo: EACH_READ_REPO }, manifestFor('github-infrastructure')).problems, [])
  assert.match(bad({ reviewers: ['ok', 'not ok!'] })[0], /Reviewers/)
  assert.match(bad({ diagramFormat: 'png' })[0], /diagram format/)
  assert.match(bad({ extra: 1 })[0], /not a Sync to GitHub setting/)
  assert.deepEqual(normalizeRepoSync({ on: true, repo: 'a/b' }, manifestFor('github-mermaid-sync')).problems, ['This recipe keeps files itself; it has no Sync to GitHub option.'])
  assert.deepEqual(normalizeRepoSync({ on: false }, roadmap).problems, [], 'off needs nothing else')
})

test('kindOf: each output and slate', () => {
  const board = { creative: { model: { kind: 'workshop', workshop: { kind: 'lanes', lanes: [], cards: [] } } } }
  const plan = { creative: { model: { kind: 'workshop', workshop: { kind: 'release-plan', lanes: [], cards: [] } } } }
  assert.equal(kindOf({ role: 'status' }, null), 'status')
  assert.equal(kindOf({ role: 'map', kind: 'diagram' }, { nodes: [] }), 'diagram')
  assert.equal(kindOf({ role: 'map', kind: 'diagram' }, { nodes: [], options: { mindMapMode: true } }), 'mindmap')
  assert.equal(kindOf({ role: 'b', kind: 'board' }, null), 'board')
  assert.equal(kindOf({ role: 'map', kind: 'diagram' }, board), 'board', 'a slate with a board is a board')
  assert.equal(kindOf({ role: 'b', kind: 'board' }, plan), 'gantt', 'a launch plan is a Gantt chart')
  assert.equal(kindOf({ role: 'i', kind: 'index' }, null), 'document')
  assert.equal(kindOf({ role: 'p', kind: 'presentation' }, null), 'document')
  assert.equal(kindOf({ role: 'x' }, { boards: { b2: { model: { kind: 'workshop', workshop: { lanes: [] } } } } }), 'board', 'a further board counts')
})

test('repoSyncPlan: stable, deduplicated paths, a README and manifest.json', () => {
  const sync = { on: true, repo: 'acme/web', folder: 'docs/roadmap/', include: { status: true, roles: null }, diagramFormat: 'mmd', pages: true }
  const outputs = [{ role: 'plan', shareId: 'S1' }, { role: 'plan', shareId: 'S2' }, { role: 'board', shareId: 'S3' }, { role: 'status', shareId: 'S4' }]
  const plan = repoSyncPlan({ manifest: roadmap, outputs, repoSync: sync })
  assert.deepEqual(plan.map((p) => p.files), [
    ['docs/roadmap/plan.mmd', 'docs/roadmap/plan.md'],
    ['docs/roadmap/plan-s2.mmd', 'docs/roadmap/plan-s2.md'],
    ['docs/roadmap/board.md'],
    ['docs/roadmap/status.md'],
    ['docs/roadmap/README.md', 'docs/roadmap/manifest.json'],
  ])
  assert.deepEqual(repoSyncPlan({ manifest: roadmap, outputs, repoSync: sync }), plan, 'the same every time')
  const fewer = repoSyncPlan({ manifest: roadmap, outputs, repoSync: { ...sync, include: { status: false, roles: ['board'] } } })
  assert.deepEqual(fewer.map((p) => p.role), ['board', 'index'])
  const drawio = repoSyncPlan({ manifest: roadmap, outputs: [outputs[0]], repoSync: { ...sync, diagramFormat: 'drawio' } })
  assert.deepEqual(drawio[0].files, ['docs/roadmap/plan.drawio'], 'a drawing file has no page')
  const before = repoSyncPlan({ manifest: roadmap, repoSync: sync })
  assert.deepEqual(before.map((p) => p.role), ['plan', 'board', 'status', 'index'], 'before it runs: from the manifest, with the status slate')
})

test('words: the card line, the permission sentence, every error with its fix', () => {
  assert.equal(repoSyncLine({ on: true, repo: 'acme/api', folder: 'docs/roadmap/', mode: 'pull_request' }), 'acme/api docs/roadmap/, through a pull request you merge')
  assert.equal(repoSyncLine({ on: true, repo: 'acme/api', folder: 'docs/roadmap/', mode: 'branch', branch: 'docs-site' }), 'acme/api docs/roadmap/, committed to docs-site')
  assert.equal(repoSyncLine({ on: true, repo: 'acme/api', folder: 'docs/roadmap/', mode: 'default_branch', branch: 'main' }), 'acme/api docs/roadmap/, committed to main (no review)')
  assert.equal(repoSyncLine({ on: false }), 'Not synced to GitHub')
  assert.equal(permissionWords({ repo: 'acme/api', folder: 'docs/roadmap/', mode: 'pull_request', branch: 'slatebox/roadmap' }), 'Open one pull request in acme/api from slatebox/roadmap, changing only docs/roadmap/')
  assert.equal(permissionWords({ repo: 'acme/api', folder: 'docs/roadmap/', mode: 'branch', branch: 'docs-site' }), 'Commit to docs-site in acme/api, changing only docs/roadmap/')
  assert.equal(permissionWords({ repo: 'acme/api', folder: 'docs/roadmap/', mode: 'default_branch', branch: 'main' }), 'Commit to main in acme/api (no review), changing only docs/roadmap/')
  for (const code of ['repo_access_lost', 'app_cannot_write', 'protected_branch', 'branch_moved', 'held', 'not_ours', 'confirm_public', 'confirm_default_branch', 'folder_taken', 'repo_sync_failing', 'github_not_installed']) {
    assert.ok(REPO_SYNC_ERRORS[code]?.words, code)
    assert.ok(['link', 'switchToPr', 'pickBranch', 'pickFolder', 'confirm'].includes(REPO_SYNC_ERRORS[code].fix), code)
    assert.doesNotMatch(REPO_SYNC_ERRORS[code].words, /\bAI\b|colour|organis|behaviour|licence/)
  }
})

test('file layouts: generic (role, key, dedupe) and infra (overview, clusters, deploys, runtime, drift); manifest.json is the same bytes for the same files', () => {
  const generic = genericFilesFor({ folder: 'docs/acme/', slates: [{ role: 'plan', shareId: 'S1', output: { kind: 'diagram' } }, { role: 'plan', shareId: 'S2Xy', output: { kind: 'diagram' } }, { role: 'board', key: 'Q1 Goals', shareId: 'S3', output: { kind: 'board' } }, { role: 'status', shareId: 'S4' }] })
  assert.deepEqual(generic.map((f) => [f.kind, f.file, f.page ?? null]), [
    ['diagram', 'docs/acme/plan.mmd', 'docs/acme/plan.md'], ['diagram', 'docs/acme/plan-s2xy.mmd', 'docs/acme/plan-s2xy.md'], ['board', 'docs/acme/board-q1-goals.md', null], ['status', 'docs/acme/status.md', null],
  ])
  const slateMap = { 'infra-overview/acme/api': 'a', 'infra-overview/acme/web': 'b', 'infra-cluster/prod east': 'c', 'infra-deploys/acme/api': 'd', 'infra-runtime': 'e', 'infra-drift': 'f' }
  const shareIdOf = new Map(Object.entries({ a: 'SA', b: 'SB', c: 'SC', d: 'SD', e: 'SE', f: 'SF' }))
  const infra = infraFilesFor({ repo: 'acme/api', slateMap, shareIdOf, folder: 'docs/architecture/infra/' })
  assert.deepEqual(infra.map((f) => f.file), ['docs/architecture/infra/overview.mmd', 'docs/architecture/infra/clusters/prod-east.mmd', 'docs/architecture/infra/deploys.mmd', 'docs/architecture/infra/runtime.mmd', 'docs/architecture/infra/drift.md'])
  assert.equal(infra.find((f) => f.role === 'infra-drift').kind, 'board')
  assert.ok(!infra.some((f) => f.shareId === 'SB'), "another repository's overview is not this one's")
  const files = [{ path: 'docs/acme/b.md', kind: 'board', shareId: 'S3', role: 'board', contentHash: 'sha1:2' }, { path: 'docs/acme/a.mmd', page: 'docs/acme/a.md', kind: 'diagram', shareId: 'S1', role: 'plan', revision: 41, contentHash: 'sha1:1' }]
  const one = manifestFileText({ recipe: { instanceId: 'i1', recipeId: 'r', name: 'Roadmap' }, folder: 'docs/acme/', files })
  const two = manifestFileText({ recipe: { name: 'Roadmap', recipeId: 'r', instanceId: 'i1' }, folder: 'docs/acme/', files: [...files].reverse() })
  assert.equal(one, two, 'deterministic: sorted keys and files, no timestamps')
  const doc = JSON.parse(one)
  assert.equal(doc.schema, 'slatebox.repo-sync/1')
  assert.deepEqual(doc.files.map((f) => f.path), ['docs/acme/a.mmd', 'docs/acme/b.md'])
  assert.match(one.split('\n').slice(0, 3).join('\n'), /Kept by Slatebox/, 'its first lines say Slatebox keeps it')
})

// ---------- Build your own (recipes.draft): a repository is the standard option, never a spec write ----------
import { DRAFT_SCHEMA, draftRepoSync } from '../enterprise/server/recipes/draft.mjs'
import { stripRecipe, validateSpec } from '../web/app/imports/api/common/recipe-spec.mjs'

test('recipes.draft: repoSync when the words ask for a repository (the one they named), never part of the spec; new drafts write no pull request', () => {
  const spec = { name: 'Web roadmap' }
  const repos = [{ value: 'acme/web', label: 'acme/web (acme)' }, { value: 'acme/api', label: 'acme/api (acme)' }]
  assert.deepEqual(draftRepoSync({ on: true, repo: 'acme/web', folder: 'docs/roadmap' }, spec, repos), { on: true, repo: 'acme/web', folder: 'docs/roadmap/', mode: 'pull_request', branch: 'slatebox/web-roadmap', include: { status: true, roles: null }, diagramFormat: 'mmd', pages: true, reviewers: [] })
  assert.equal(draftRepoSync({ on: true }, spec, repos).repo, null, 'none named among several: the person picks')
  assert.equal(draftRepoSync({ on: true, folder: '../../etc' }, spec, repos).folder, 'docs/web-roadmap/', 'a folder that does not check falls back to the recipe\'s own')
  assert.deepEqual([draftRepoSync({ on: true, mode: 'branch', branch: 'docs-site' }, spec, repos).mode, draftRepoSync({ on: true, mode: 'branch', branch: 'docs-site' }, spec, repos).branch], ['branch', 'docs-site'])
  assert.equal(draftRepoSync(undefined, spec, repos), null)
  assert.equal(draftRepoSync({ on: false }, spec, repos), null)
  assert.ok(!DRAFT_SCHEMA.properties.spec.properties.write.items.properties.kind.enum.includes('github.pull_request'), 'new drafts stop emitting a pull request write')
  assert.ok(DRAFT_SCHEMA.properties.repoSync)
  // an existing spec's pull request write still checks; repoSync never rides along in a spec (library items, copies)
  const old = { schema: 'slatebox.recipe/1', engine: 'custom', name: 'Arch diagram', summary: 'Keeps an architecture diagram of the code up to date.', when: { kind: 'manual' }, read: [{ op: 'github.contents', slot: 'repo', as: 'code', path: 'src/index.ts' }], make: { kind: 'mermaid', via: 'agent', instruction: 'Draw it.' }, into: { slate: 'new', name: 'Arch', per: 'run', merge: 'replace' }, write: [{ kind: 'github.pull_request', to: '{repo}', path: 'docs/arch/overview.mmd', mode: 'approve' }], slots: { repo: { picker: 'repos', max: 1 } } }
  assert.equal(validateSpec(old).ok, true, validateSpec(old).problems?.join('; '))
  assert.equal(stripRecipe({ ...old, repoSync: { on: true, repo: 'acme/web' } }).repoSync, undefined)
})
