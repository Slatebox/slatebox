// "Sync to GitHub" in the keeper's run (enterprise/recipes/github-mermaid-sync/run.mjs + sources.mjs), over
// the in-memory GitHub: each slate kind's files, manifest.json, a second run that writes nothing, moved
// notes that write nothing, what was not carried over and what was held, the public-repository hold, and
// the commit modes.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-repo-sync-run.test.mjs
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import recipe from '../enterprise/recipes/github-mermaid-sync/index.mjs'
import { performWrite } from '../enterprise/server/recipes/vendors/github/perform.mjs'
import { diagramPlans, parseMermaid } from '../web/app/imports/api/common/mermaid/index.mjs'
import { createFakeGithub } from './fakes/github-api.mjs'
import { createTestContext, memoryLedger } from './fakes/github-recipe-context.mjs'

const { applyPlanToJSON } = createRequire(new URL('../web/app/package.json', import.meta.url))('slateboxjs/operations')
const REPO = 'acme/web'
const NOW = Date.parse('2026-12-06T12:00:00Z')
const apply = (slate, plans) => plans.reduce((s, plan) => applyPlanToJSON(s, { message: 'x', ...plan }, { userMessage: 'x', requireMatches: true }).slate, slate)
const drawn = (text, extra = {}) => apply({ options: { name: 'Plan', ...extra } , nodes: [] }, diagramPlans(parseMermaid(text), { origin: { x: 0, y: 0 } }).plans)

function world({ isPrivate = true, cards = [{ id: 'c1', laneId: 'l1', label: 'Ship refunds', owner: 'Ana' }] } = {}) {
  const github = createFakeGithub()
  github.addRepo(REPO, { files: { 'README.md': '# web\n' }, isPrivate })
  const slates = {
    S1: { slate: drawn('flowchart LR\n  a["Web"] --> b["Api"]'), revision: 3, name: 'Service map' },
    S2: { slate: { options: { name: 'Board' }, nodes: [], creative: { model: { kind: 'workshop', workshop: { title: 'Roadmap', lanes: [{ id: 'l1', label: 'Now' }], cards } } } }, revision: 1, name: 'Roadmap board' },
    S3: { slate: drawn('flowchart TD\n  r["Goals"] --> c["Speed"]', { mindMapMode: true }), revision: 2, name: 'Goals' },
    S4: { slate: drawn('flowchart TD\n  s["Last run: done"] --> t["2 slates changed"]'), revision: 9, name: 'Roadmap status' },
  }
  const reader = { async read({ shareId }) { const s = slates[shareId]; return s ? { slate: structuredClone(s.slate), revision: s.revision, slateId: `id-${shareId}`, name: s.name, metaNoteIds: [], captionNoteIds: [] } : null } }
  const client = createGithubClientFor(github)
  return { github, slates, reader, client, cursor: {}, ledger: memoryLedger() }
}
import { createGithubClient } from '../enterprise/server/recipes/vendors/github/client.mjs'
const createGithubClientFor = (github) => createGithubClient({ fetch: github.fetch, installationId: '42', token: async () => 't' })

const SOURCE = {
  instanceId: 'roadmap-1', recipeId: 'test-roadmap', name: 'Roadmap', folder: 'docs/roadmap/', layout: 'generic',
  files: [
    { shareId: 'S1', role: 'map', kind: 'diagram', file: 'docs/roadmap/map.mmd', page: 'docs/roadmap/map.md', name: 'Service map', public: true },
    { shareId: 'S2', role: 'board', kind: 'board', file: 'docs/roadmap/board.md', name: 'Roadmap board' },
    { shareId: 'S3', role: 'goals', kind: 'mindmap', file: 'docs/roadmap/goals.mmd', page: 'docs/roadmap/goals.md', name: 'Goals' },
    { shareId: 'S4', role: 'status', kind: 'status', file: 'docs/roadmap/status.md', name: 'Roadmap status' },
  ],
}
const config = (extra = {}) => ({ repo: REPO, folder: 'docs/roadmap/', branch: 'slatebox/roadmap', mode: 'pull_request', origin: 'https://app.test', sources: [SOURCE], ...extra })

async function runOnce(w, trigger, cfg = config()) {
  const t = createTestContext({ github: w.github, config: cfg, cursor: w.cursor, trigger, slates: w.reader, ledger: w.ledger, now: () => NOW })
  const out = await recipe.run(t.ctx)
  w.cursor = t.state.cursor
  return { out, log: t.log }
}
const pathsOf = (write) => write.body.files.map((f) => f.path).sort()
const fileOf = (write, path) => write.body.files.find((f) => f.path === path)?.content

test('each slate kind makes its files, with a README and manifest.json; nothing at the top of the repository', async () => {
  const w = world()
  const { out } = await runOnce(w, { kind: 'manual' })
  assert.equal(out.writes.length, 1)
  const write = out.writes[0]
  assert.equal(write.kind, 'github.pull_request')
  assert.equal(write.target.branch, 'refs/heads/slatebox/roadmap')
  assert.equal(write.body.title, 'Update files kept by Slatebox')
  assert.deepEqual(pathsOf(write), ['docs/roadmap/README.md', 'docs/roadmap/board.md', 'docs/roadmap/goals.md', 'docs/roadmap/goals.mmd', 'docs/roadmap/manifest.json', 'docs/roadmap/map.md', 'docs/roadmap/map.mmd', 'docs/roadmap/status.md'])
  assert.match(fileOf(write, 'docs/roadmap/map.mmd'), /^%% slatebox:/, 'a diagram: canonical Mermaid')
  assert.match(fileOf(write, 'docs/roadmap/map.md'), /```mermaid\nflowchart/, 'and its page GitHub draws')
  assert.match(fileOf(write, 'docs/roadmap/board.md'), /\| Now \| Ship refunds \| Ana \|/)
  assert.match(fileOf(write, 'docs/roadmap/goals.mmd'), /\nmindmap/, 'a mind map stays a mind map')
  assert.match(fileOf(write, 'docs/roadmap/status.md'), /# Roadmap status|Last run: done/)
  const readme = fileOf(write, 'docs/roadmap/README.md')
  assert.match(readme, /^<!-- Kept by Slatebox/)
  assert.match(readme, /\[Service map\]\(map\.md\) \(diagram\) · \[Open in Slatebox\]\(https:\/\/app\.test\/canvas\/S1\)/, 'a public slate links to Slatebox')
  assert.doesNotMatch(readme, /canvas\/S2/, 'a slate only the team can see is not linked')
  const manifest = JSON.parse(fileOf(write, 'docs/roadmap/manifest.json'))
  assert.equal(manifest.schema, 'slatebox.repo-sync/1')
  assert.deepEqual(manifest.recipe, { instanceId: 'roadmap-1', name: 'Roadmap', recipeId: 'test-roadmap' })
  assert.deepEqual(manifest.files.map((f) => [f.path, f.kind]), [['docs/roadmap/board.md', 'board'], ['docs/roadmap/goals.mmd', 'mindmap'], ['docs/roadmap/map.mmd', 'diagram'], ['docs/roadmap/status.md', 'status']])
  // each with its content hash: the file's SHA-1, or for Mermaid the canonical header's (16 hex characters)
  assert.ok(manifest.files.every((f) => /^sha1:[0-9a-f]{16,40}$/.test(f.contentHash)), 'each with its content hash')
  assert.equal(manifest.files.find((f) => f.kind === 'diagram').contentHash, `sha1:${/hash:([0-9a-f]+)/.exec(fileOf(write, 'docs/roadmap/map.mmd'))[1]}`)
  assert.equal(manifest.files.find((f) => f.kind === 'diagram').revision, 3, 'the slate revision its file was written at')
  for (const f of write.body.files) assert.ok(f.path.startsWith('docs/roadmap/'), f.path)
  // the pull request is opened (the grant names the folder) and main never moves
  const done = await performWrite(w.client, write, { grant: { scope: { repos: [REPO], branchPrefix: 'slatebox/roadmap', paths: ['docs/roadmap/**'] } } })
  assert.equal(done.opened, true)
})

test('idempotent: a second run writes nothing, and moving notes writes nothing', async () => {
  const w = world()
  const first = await runOnce(w, { kind: 'manual' })
  await performWrite(w.client, first.out.writes[0])
  const again = await runOnce(w, { kind: 'recipe_event', event: 'recipe.updated', shareIds: ['S1', 'S2', 'S3', 'S4'] })
  assert.deepEqual(again.out.writes, [], 'the same manifest: nothing to write')
  // notes moved on the diagram: its revision goes up, its file does not change
  const s = w.slates.S1
  s.slate = { ...s.slate, nodes: s.slate.nodes.map((n) => ({ ...n, options: { ...n.options, xPos: (n.options.xPos || 0) + 300 } })) }
  s.revision += 1
  const moved = await runOnce(w, { kind: 'slate_saved', shareIds: ['S1'] })
  assert.deepEqual(moved.out.writes, [], 'moving notes changes nothing')
  // a card added: only the board and the manifest change
  w.slates.S2.slate.creative.model.workshop.cards.push({ id: 'c2', laneId: 'l1', label: 'Faster checkout' })
  const grown = await runOnce(w, { kind: 'slate_saved', shareIds: ['S2'] })
  assert.deepEqual(pathsOf(grown.out.writes[0]), ['docs/roadmap/board.md', 'docs/roadmap/manifest.json'])
})

test('what an exporter cannot carry over is listed; a file that looks like it holds a secret is held, not redacted', async () => {
  const w = world({ cards: [{ id: 'c1', laneId: 'l1', label: 'token ghp_abcdefghijklmnopqrstuv' }] })
  const { out, log } = await runOnce(w, { kind: 'manual' }, config({ sources: [{ ...SOURCE, files: [...SOURCE.files, { shareId: 'S3', role: 'plan', kind: 'gantt', file: 'docs/roadmap/plan.mmd', name: 'Plan' }] }] }))
  const write = out.writes[0]
  assert.ok(!pathsOf(write).includes('docs/roadmap/board.md'), 'held: not written')
  assert.match(write.body.body, /Held: looks like it contains a secret[\s\S]*docs\/roadmap\/board\.md/)
  assert.ok(log.some((l) => l.code === 'secret_held' && /board\.md/.test(l.msg)))
  assert.match(write.body.body, /Not carried over:\n- docs\/roadmap\/plan\.mmd: /, 'a Gantt chart of a slate with no launch plan is said, never dropped')
  assert.ok(log.some((l) => l.code === 'not_carried'))
  assert.ok(!fileOf(write, 'docs/roadmap/README.md').includes('ghp_'), 'nothing of it elsewhere')
  // Sync it anyway (allowHeld): written as it is
  w.cursor = {}
  const anyway = await runOnce(w, { kind: 'manual' }, config({ allowHeld: ['docs/roadmap/board.md'] }))
  assert.match(fileOf(anyway.out.writes[0], 'docs/roadmap/board.md'), /ghp_abcdefghijklmnopqrstuv/)
})

test('a public repository with slates only the team can see: held until the person confirms; a repository made public later is held too', async () => {
  const w = world({ isPrivate: false })
  const held = await runOnce(w, { kind: 'manual' })
  assert.deepEqual(held.out.writes, [], 'nothing is written')
  assert.ok(held.log.some((l) => l.code === 'confirm_public' && /acme\/web is public/.test(l.msg)))
  assert.match(held.out.summary, /confirm to keep syncing/)
  // a yes on the keeper (another recipe's, or a keeper-wide flag from before) never covers this recipe's slates
  w.cursor = {}
  assert.deepEqual((await runOnce(w, { kind: 'manual' }, config({ confirmedPublic: true }))).out.writes, [], 'a keeper-wide yes is not this recipe\'s yes')
  const confirmed = await runOnce(w, { kind: 'manual' }, config({ sources: [{ ...SOURCE, confirmedPublic: true }] }))
  assert.equal(confirmed.out.writes.length, 1)
  // private when synced, made public since (no yes was ever given for a public repository): held
  const v = world()
  assert.equal((await runOnce(v, { kind: 'manual' })).out.writes.length, 1)
  v.github.repos.get(REPO).private = false
  v.cursor = {}
  assert.deepEqual((await runOnce(v, { kind: 'manual' })).out.writes, [])
  // every slate public: nothing to confirm
  const p = world({ isPrivate: false })
  const allPublic = { ...SOURCE, files: SOURCE.files.map((f) => ({ ...f, public: true })) }
  assert.equal((await runOnce(p, { kind: 'manual' }, config({ sources: [allPublic] }))).out.writes.length, 1)
})

test('commit modes: github.commit to the named branch, or to the default branch (marked), never a pull request', async () => {
  const w = world()
  const branch = await runOnce(w, { kind: 'manual' }, config({ mode: 'branch', branch: 'docs-site' }))
  assert.equal(branch.out.writes[0].kind, 'github.commit')
  assert.equal(branch.out.writes[0].target.branch, 'refs/heads/docs-site')
  const v = world()
  const direct = await runOnce(v, { kind: 'manual' }, config({ mode: 'default_branch', branch: 'main', defaultBranch: 'main' }))
  assert.equal(direct.out.writes[0].kind, 'github.commit')
  assert.deepEqual([direct.out.writes[0].target.branch, direct.out.writes[0].target.targetsDefaultBranch], ['refs/heads/main', true])
  // it says which files only it makes: an edit there is named, not left
  for (const { body } of [branch.out.writes[0], direct.out.writes[0]]) assert.deepEqual([body.files.filter((x) => !body.keeps.includes(x.path)), body.reads], [[], {}])
  // a keeper of Living architecture's or hand-mapped slates only stays a pull request whatever its mode says
  const legacy = await runOnce(world(), { kind: 'manual' }, { repo: REPO, maps: [{ shareId: 'S1', file: 'docs/x/map.mmd' }], mode: 'branch', branch: 'slatebox/architecture' })
  assert.equal(legacy.out.writes[0].kind, 'github.pull_request')
  assert.equal(legacy.out.writes[0].body.title, 'Update architecture diagrams', 'its title as always')
})
