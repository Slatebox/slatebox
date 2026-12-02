// Diagrams as code with draw.io and Excalidraw files (gap W2.6, save to repo): the slate written as
// a .drawio or .excalidraw file through the same one pull request on a slatebox/ branch (never the
// default branch), the same file updated next time, nothing when nothing changed, one way (an edit
// to the file never changes the slate), and a person's commit on the branch never written over.
// GitHub answers as GitHub does (scripts/fakes/github-api.mjs); the slate store applies plans with the
// engine's own applier, as the runtime does.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-github-diagram-files.test.mjs
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import recipe from '../enterprise/recipes/github-mermaid-sync/index.mjs'
import { manifest } from '../enterprise/recipes/github-mermaid-sync/manifest.mjs'
import { fileKindOf } from '../enterprise/recipes/github-mermaid-sync/run.mjs'
import { followedFor } from '../enterprise/server/recipes/companions.mjs'
import { performWrite } from '../enterprise/server/recipes/vendors/github/perform.mjs'
import { createGithubClient } from '../enterprise/server/recipes/vendors/github/client.mjs'
import { diagramPlans, parseMermaid } from '../web/app/imports/api/common/mermaid/index.mjs'
import { slateToDrawio, slateToExcalidraw } from '../web/app/imports/api/common/diagram-export/index.mjs'
import { readDiagram } from '../web/app/server/diagram-import/index.mjs'
import { createFakeGithub } from './fakes/github-api.mjs'
import { createTestContext, memoryLedger } from './fakes/github-recipe-context.mjs'

const { applyPlanToJSON } = createRequire(new URL('../web/app/package.json', import.meta.url))('slateboxjs/operations')
const REPO = 'acme/api'
const NOW = Date.parse('2026-11-30T12:00:00Z')
const GRANT = { scope: { repos: [REPO], branchPrefix: 'slatebox/', paths: ['docs/architecture/**'] } }

const apply = (slate, plans, message = 'edit') => plans.reduce((s, plan) => applyPlanToJSON(s, { message, ...plan }, { userMessage: message, requireMatches: true }).slate, slate)

function world(config) {
  const github = createFakeGithub()
  github.addRepo(REPO, { files: { 'README.md': '# api\n' } })
  const drawn = diagramPlans(parseMermaid('flowchart LR\n  api["Api"]\n  ledger["Ledger"]\n  db(["Postgres"])\n  api --> ledger\n  ledger -->|"sql"| db'), { origin: { x: 0, y: 0 } })
  const store = { slate: apply({ shareId: 'svcmap', options: { name: 'Service map' }, nodes: [] }, drawn.plans), revision: 3, meta: [] }
  const slates = {
    async read(which) {
      return which?.shareId === 'svcmap' ? { slate: structuredClone(store.slate), revision: store.revision, slateId: 'slate-1', metaNoteIds: [...store.meta] } : null
    },
  }
  const client = createGithubClient({ fetch: github.fetch, installationId: '42', token: async () => 't' })
  return { github, store, slates, client, config, cursor: {}, ledger: memoryLedger() }
}

async function runOnce(w, trigger, { runId = 'run-1' } = {}) {
  const t = createTestContext({ github: w.github, config: w.config, cursor: w.cursor, trigger, slates: w.slates, ledger: w.ledger, runId, now: () => NOW })
  const out = await recipe.run(t.ctx)
  for (const s of out.desired.slates) if (s.plans.length) {
    w.store.slate = apply(w.store.slate, s.plans, 'sync')
    w.store.revision += 1
  }
  w.cursor = t.state.cursor
  return { out, events: t.events, log: t.log }
}
const branchFile = (w, path, branch = 'slatebox/architecture') => {
  const repo = w.github.repos.get(REPO)
  return repo.commits.get(repo.branches.get(branch)).files.get(path)
}
const mergeBranch = (w, path) => w.github.commit(REPO, { changes: { [path]: branchFile(w, path) }, message: 'Merge pull request #1 from acme/slatebox/architecture\n\nUpdate architecture diagrams' })
const move = (w, id, x, y) => {
  w.store.slate = apply(w.store.slate, [{ operations: [{ kind: 'update_nodes', target: { ids: [id] }, changes: { x, y } }] }])
  w.store.revision += 1
}

test('format drawio: the slate goes to one pull request on slatebox/architecture as a .drawio file draw.io and Slatebox open', async () => {
  const w = world({ repo: REPO, format: 'drawio', maps: [{ shareId: 'svcmap' }] })
  const { out } = await runOnce(w, { kind: 'manual' })
  assert.equal(out.writes.length, 1)
  const write = out.writes[0]
  assert.equal(write.kind, 'github.pull_request')
  assert.deepEqual(write.target, { repo: REPO, branch: 'refs/heads/slatebox/architecture' })
  const [file] = write.body.files
  assert.equal(file.path, 'docs/architecture/service-map.drawio')
  assert.equal(file.content, slateToDrawio(w.store.slate).content, 'the same file the Export panel and export_slate write')
  const read = readDiagram('drawio', Buffer.from(file.content))
  assert.deepEqual(read.notes.map((n) => n.text).sort(), ['Api', 'Ledger', 'Postgres'])
  assert.equal(read.lines.find((l) => l.label === 'sql') !== undefined, true)
  assert.match(write.body.body, /service-map\.drawio`: the slate as a draw\.io file \(3 notes, 2 lines\)/)
  assert.match(write.body.body, /follow their slates one way/)
  // Sent under the grant: the branch and the pull request, main never moves.
  const done = await performWrite(w.client, write, { grant: GRANT })
  assert.equal(done.opened, true)
  const repo = w.github.repos.get(REPO)
  assert.equal(repo.branches.get('main'), [...repo.commits.keys()][0], 'main never moves')
  assert.equal(branchFile(w, file.path), file.content)
})

test('nothing changed, nothing written; a move is a change (the file keeps the layout) and updates the same pull request', async () => {
  const w = world({ repo: REPO, format: 'drawio', maps: [{ shareId: 'svcmap' }] })
  const first = await runOnce(w, { kind: 'manual' })
  await performWrite(w.client, first.out.writes[0], { grant: GRANT })
  const quiet = await runOnce(w, { kind: 'slate_saved', shareIds: ['svcmap'] }, { runId: 'run-2' })
  assert.deepEqual(quiet.out.writes, [], 'the slate did not change')
  move(w, 'api', 900, 400)
  const moved = await runOnce(w, { kind: 'slate_saved', shareIds: ['svcmap'] }, { runId: 'run-3' })
  assert.equal(moved.out.writes.length, 1)
  assert.equal(moved.out.writes[0].body.files[0].path, 'docs/architecture/service-map.drawio', 'the same file')
  const done = await performWrite(w.client, moved.out.writes[0], { grant: GRANT })
  assert.equal(done.opened, false, 'the open pull request is updated, not a second one')
  assert.equal(w.github.repos.get(REPO).pulls.size, 1)
})

test('our own merged file changes nothing; a person\'s edit to the file never changes the slate, and the next update carries the slate', async () => {
  const path = 'docs/architecture/service-map.drawio'
  const w = world({ repo: REPO, format: 'drawio', maps: [{ shareId: 'svcmap' }] })
  const first = await runOnce(w, { kind: 'manual' })
  await performWrite(w.client, first.out.writes[0], { grant: GRANT })
  const merged = await runOnce(w, { kind: 'vendor', event: 'github.push', repo: REPO, after: mergeBranch(w, path), paths: [path] }, { runId: 'run-2' })
  assert.deepEqual(merged.out.writes, [])
  assert.equal(w.cursor.files[path].proposed.length, 0, 'what was proposed is merged')
  const before = structuredClone(w.store.slate)
  const repo = w.github.repos.get(REPO)
  const text = repo.commits.get(repo.branches.get('main')).files.get(path)
  const sha = w.github.commit(REPO, { changes: { [path]: text.replace('value="Ledger"', 'value="Ledger service"') }, message: 'Rename in draw.io' })
  const edited = await runOnce(w, { kind: 'vendor', event: 'github.push', repo: REPO, after: sha, paths: [path] }, { runId: 'run-3' })
  assert.ok(edited.out.desired.slates.every((s) => !s.plans.length), 'the slate is not changed')
  assert.deepEqual(w.store.slate, before)
  assert.ok(edited.log.some((l) => l.code === 'one_way' && /replaces the edit/.test(l.msg)), 'the log says the file follows the slate')
  assert.equal(edited.out.writes.length, 1, 'the slate goes back over the edit, in a pull request a person merges')
  assert.match(edited.out.writes[0].body.files[0].content, /value="Ledger"/)
})

test('a person\'s commit to the file on the pull request\'s branch is not written over: the slate says it waits', async () => {
  const path = 'docs/architecture/service-map.drawio'
  const w = world({ repo: REPO, format: 'drawio', maps: [{ shareId: 'svcmap' }] })
  const first = await runOnce(w, { kind: 'manual' })
  await performWrite(w.client, first.out.writes[0], { grant: GRANT })
  w.github.commit(REPO, { branch: 'slatebox/architecture', changes: { [path]: branchFile(w, path).replace('value="Api"', 'value="API"') }, message: 'A person edits' })
  move(w, 'db', 40, 700)
  const next = await runOnce(w, { kind: 'slate_saved', shareIds: ['svcmap'] }, { runId: 'run-2' })
  assert.deepEqual(next.out.writes, [])
  const notes = next.out.desired.slates.find((s) => s.key === 'svcmap').notes
  assert.ok(notes.some((n) => n.key === `held:${path}` && /does not write over a person's commit/.test(n.text)))
  assert.ok(notes.some((n) => n.key === `legend:${path}` && n.text.startsWith(`Saved to ${REPO} ${path}`)))
})

test('a mapped .excalidraw file is an Excalidraw file, whatever the format; the recipe\'s own notes stay out of it', async () => {
  const path = 'docs/boards/services.excalidraw'
  const w = world({ repo: REPO, maps: [{ shareId: 'svcmap', file: path }] })
  w.store.slate = apply(w.store.slate, [{ operations: [{ kind: 'add_nodes', count: 1, ids: ['legend-1'], shape: 'rectangle', text: 'Synced with acme/api', x: 0, y: 900 }] }])
  w.store.meta = ['legend-1']
  const { out } = await runOnce(w, { kind: 'manual' })
  const [file] = out.writes[0].body.files
  assert.equal(file.path, path)
  const scene = JSON.parse(file.content)
  assert.equal(scene.type, 'excalidraw')
  assert.ok(!file.content.includes('Synced with'), 'the legend is the slate\'s, not the diagram\'s')
  const read = readDiagram('excalidraw', Buffer.from(file.content))
  assert.deepEqual(read.notes.map((n) => n.text).sort(), ['Api', 'Ledger', 'Postgres'])
  const without = { ...w.store.slate, nodes: w.store.slate.nodes.filter((n) => n.options.id !== 'legend-1') }
  assert.equal(file.content, slateToExcalidraw(without).content)
})

test('the manifest offers drawio and excalidraw files, kinds come from a file\'s extension, Living architecture\'s files follow the format', () => {
  const props = manifest.configSchema.properties
  assert.deepEqual(props.format.enum, ['mmd', 'md', 'drawio', 'excalidraw'])
  const path = new RegExp(props.maps.items.properties.file.pattern)
  for (const ok of ['docs/a.mmd', 'docs/a.md', 'docs/a.drawio', 'docs/a.excalidraw']) assert.ok(path.test(ok), ok)
  for (const no of ['docs/a.png', '../a.drawio', '/a.drawio', 'docs/a.drawio.svg']) assert.ok(!path.test(no), no)
  assert.equal(fileKindOf('docs/x.drawio'), 'drawio')
  assert.equal(fileKindOf('docs/X.EXCALIDRAW'), 'excalidraw')
  assert.equal(fileKindOf('docs/x.mmd'), 'mermaid')
  assert.equal(fileKindOf('docs/x.md'), 'mermaid')
  const followed = followedFor({ repo: REPO, slateMap: { [`arch-containers/${REPO}`]: 's1' }, shareIdOf: new Map([['s1', 'map1']]), format: 'drawio' })
  assert.deepEqual(followed, [{ shareId: 'map1', role: 'arch-containers', file: `docs/architecture/c4/containers/${REPO.split('/').pop()}.drawio` }])
})
