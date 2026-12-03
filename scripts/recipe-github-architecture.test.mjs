// G1 Living architecture (catalog acceptance criteria), against a GitHub that answers as GitHub
// does (scripts/fakes/github-api.mjs) and the recipe context of design B.7. The recipe says what the
// project should hold (a DesiredSet): these tests read it. Reconcile's own rules (positions, person
// edits, locks) are the runtime's and are tested there.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-github-architecture.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import recipe from '../enterprise/recipes/github-architecture/index.mjs'
import { FILES, PUSH_NEW_EDGE, REPO } from '../web/app/imports/api/common/architecture/fixtures/acme-monorepo.mjs'
import { createFakeGithub } from './fakes/github-api.mjs'
import { createTestContext, memoryLedger, testBudget } from './fakes/github-recipe-context.mjs'

const NOW = Date.parse('2026-11-27T12:00:00Z')
const CONFIG = { repos: [REPO], labels: false }

function world() {
  const github = createFakeGithub()
  const root = github.addRepo(REPO, { files: FILES })
  return { github, root, ledger: memoryLedger() }
}
// The API's three file imports of the ledger (a folder import is none), as many as a line needs to be
// drawn (flows.mjs FLOW_LIMITS.on): PUSH_NEW_EDGE with one more in invoices.ts and one in index.ts.
const INVOICES = 'packages/api/src/routes/invoices.ts'
const API_INDEX = 'packages/api/src/index.ts'
const THREE_IMPORTS = Object.freeze({
  [INVOICES]: PUSH_NEW_EDGE[INVOICES].replace("import { listEntries } from '../../../ledger/src'\n", "import { listEntries } from '../../../ledger/src/index'\nimport { postEntry } from '../../../ledger/src/entries'\n"),
  [API_INDEX]: FILES[API_INDEX].replace("import { invoices } from './routes/invoices'\n", "import { invoices } from './routes/invoices'\nimport { listEntries } from '../../ledger/src/entries'\n"),
})
const slate = (out, role, key) => out.desired.slates.find((s) => s.role === role && (key === undefined || s.key === key))
const keys = (list) => list.map((x) => x.key).sort()

test('a first run reads the sample monorepo with one tarball call and keeps every slate', async () => {
  const w = world()
  const { ctx, events } = createTestContext({ github: w.github, config: CONFIG, ledger: w.ledger, now: () => NOW })
  const out = await recipe.run(ctx)
  const gets = w.github.calls.map((c) => `${c.method} ${c.path}`)
  assert.deepEqual(gets, [`GET /repos/${REPO}`, `GET /repos/${REPO}/branches/main`, `GET /repos/${REPO}/tarball/${w.root}`])
  // the architecture, top to bottom: Containers before System context (every slate is made before
  // any links to it), then the API surface and the board; one repository draws no service map
  assert.deepEqual(out.desired.slates.map((s) => `${s.role}:${s.key}`), [`arch-containers:${REPO}`, `arch-context:${REPO}`, `api:${REPO}`, 'changes:changes'])

  const l2 = slate(out, 'arch-containers')
  const byName = Object.fromEntries(l2.graph.nodes.map((n) => [n.text.split('\n')[0], n]))
  // (restated 2026-12-01, redesign S8: packages/api and packages/worker are what the compose services build,
  // so they are those containers' code; the ledger package alone is shipped as a library)
  assert.deepEqual(Object.keys(byName).sort(), ['API', 'Ledger library', 'PostgreSQL', 'Redis', 'Worker'])
  // each part drawn by its role (roles.mjs): a database a cylinder, never a plain rectangle, each with its icon
  assert.equal(byName.PostgreSQL.shape.name, 'cylinder')
  assert.ok(l2.graph.nodes.every((n) => n.shape !== 'rectangle' && n.icon && n.colors.textYAlign === 'middle'), 'role shapes and icons')
  assert.match(l2.notes.find((n) => n.key === 'icons').text, /^Icons from Noun Project \(public domain\): /)
  assert.deepEqual(l2.graph.edges.map((e) => `${e.from.split(':').pop()}->${e.to.split(':').pop()}: ${e.label}`).sort(), ['api->postgresql: reads and writes [SQL]', 'api->redis: reads and writes [Redis]', 'worker->ledger-library: uses', 'worker->postgresql: reads and writes [SQL]', 'worker->redis: reads and writes [Redis]'])
  assert.equal(l2.graph.layout, 'c4')
  assert.deepEqual(l2.graph.frames.map((f) => f.text), ['Platform', 'Shipped to developers'])
  // its breadcrumb links up to the System context, whose system box drills down to it
  assert.deepEqual(l2.notes.find((n) => n.key === 'crumb:0').link, { slate: { role: 'arch-context', key: REPO } })
  const l1 = slate(out, 'arch-context')
  assert.deepEqual(l1.graph.nodes.map((n) => [n.text, n.link]), [['Platform\n5 containers ›', { slate: { role: 'arch-containers', key: REPO } }]])
  assert.deepEqual(l1.folder.map((f) => f.name), ['platform'], 'the repository\'s folder, straight under the project')
  // the spec is kept in the ledger: what the slates are drawn from
  assert.equal(w.ledger.rows.get(`spec:${REPO}`).data.source, 'rules')

  const api = slate(out, 'api')
  assert.deepEqual(api.graph.nodes.filter((n) => n.key.startsWith('api:')).map((n) => n.text).sort(), ['GET /health', 'GET /invoices', 'GET /invoices/{id}', 'POST /invoices'])
  assert.deepEqual(api.graph.frames.map((f) => f.text).sort(), ['health', 'invoices'])
  assert.match(api.graph.nodes.find((n) => n.text === 'GET /invoices/{id}').link.url, new RegExp(`^https://github.com/${REPO}/blob/main/openapi.yaml#L13$`))
  assert.deepEqual(slate(out, 'changes').boards[0].cards, [], 'a first scan is not a change')
  assert.deepEqual(events, [])
  // The ledger holds paths and names, never a file's body.
  const stored = JSON.stringify([...w.ledger.rows.values()])
  assert.ok(!stored.includes('select * from entries'), 'no source in the ledger')
  assert.ok(!stored.includes('secret@postgres'), 'no connection strings in the ledger')
})

// Restated 2026-12-01 (redesign S8): changes are read from the spec (spec-diff.mjs), not from folder
// modules: the API's first import of the ledger library is one new line on Containers and one card.
test('a push adding the API\'s first imports of the ledger library adds one line and one change card (1 compare + 2 contents calls)', async () => {
  const w = world()
  const first = createTestContext({ github: w.github, config: CONFIG, ledger: w.ledger, now: () => NOW })
  const before = await recipe.run(first.ctx)
  const three = THREE_IMPORTS
  const sha = w.github.commit(REPO, { changes: three, message: 'Read invoices from the ledger' })
  w.github.reset()
  const push = { kind: 'vendor', event: 'github.push', repo: REPO, before: w.root, after: sha }
  const { ctx, events } = createTestContext({ github: w.github, config: CONFIG, ledger: w.ledger, cursor: first.state.cursor, trigger: push, now: () => NOW + 60000 })
  const after = await recipe.run(ctx)
  assert.deepEqual(w.github.calls.map((c) => `${c.method} ${c.path}`), [
    `GET /repos/${REPO}`, `GET /repos/${REPO}/branches/main`, `GET /repos/${REPO}/compare/${w.root}...${sha}`, `GET /repos/${REPO}/contents/packages/api/src/index.ts`, `GET /repos/${REPO}/contents/packages/api/src/routes/invoices.ts`,
  ])
  // the System context is as it was; Containers has one more line, API -> Ledger library, and nothing else moves
  assert.deepEqual(slate(after, 'arch-context').graph, slate(before, 'arch-context').graph)
  const lines = (out) => slate(out, 'arch-containers').graph.edges.map((e) => `${e.from}->${e.to}`)
  assert.deepEqual(lines(after).filter((l) => !lines(before).includes(l)), [`ctr:${REPO}:api->ctr:${REPO}:ledger-library`])
  assert.deepEqual(slate(after, 'arch-containers').graph.nodes, slate(before, 'arch-containers').graph.nodes)
  const cards = slate(after, 'changes').boards[0].cards
  assert.equal(cards.length, 1)
  assert.equal(cards[0].label, 'New link: API → Ledger library (uses)')
  assert.equal(cards[0].lane, 'this-week')
  assert.equal(cards[0].link.url, `https://github.com/${REPO}/commit/${sha}`)
  assert.deepEqual(events.map((e) => e.event).sort(), ['architecture.new_flow', 'architecture.updated'])
  assert.deepEqual(events.find((e) => e.event === 'architecture.new_flow').data, { repo: REPO, from: `ctr:${REPO}:api`, to: `ctr:${REPO}:ledger-library`, fromName: 'API', toName: 'Ledger library', intent: 'uses', protocol: 'import' })
})

test('a schedule run on the same commit reads nothing more and changes nothing', async () => {
  const w = world()
  const first = createTestContext({ github: w.github, config: CONFIG, ledger: w.ledger, now: () => NOW })
  const one = await recipe.run(first.ctx)
  w.github.reset()
  const { ctx, events } = createTestContext({ github: w.github, config: CONFIG, ledger: w.ledger, cursor: first.state.cursor, trigger: { kind: 'schedule' }, now: () => NOW + 3600000 })
  const two = await recipe.run(ctx)
  assert.equal(w.github.calls.length, 2, 'repo + branch only')
  assert.deepEqual(two.desired, one.desired)
  assert.deepEqual(events, [])
})

test('a part renamed in code is a rename, and an import cycle is flagged', async () => {
  const w = world()
  const first = createTestContext({ github: w.github, config: CONFIG, ledger: w.ledger, now: () => NOW })
  await recipe.run(first.ctx)
  const moved = {
    'packages/ledger/package.json': null, 'packages/ledger/src/index.ts': null, 'packages/ledger/src/entries.ts': null,
    'packages/books/package.json': JSON.stringify({ name: '@acme/books' }),
    'packages/books/src/index.ts': "export { listEntries, postEntry } from './entries'\nimport '@acme/worker'\n",
    'packages/books/src/entries.ts': FILES['packages/ledger/src/entries.ts'],
    'packages/worker/src/index.ts': "import { Worker } from 'bullmq'\nimport { postEntry } from '@acme/books'\nnew Worker('ledger', async (job) => postEntry(job.data))\n",
  }
  const sha = w.github.commit(REPO, { changes: moved, message: 'Rename ledger to books' })
  const { ctx, events } = createTestContext({ github: w.github, config: CONFIG, ledger: w.ledger, cursor: first.state.cursor, trigger: { kind: 'vendor', event: 'github.push', repo: REPO, after: sha }, now: () => NOW + 60000 })
  const out = await recipe.run(ctx)
  assert.ok(events.some((e) => e.event === 'architecture.renamed' && e.data.from === 'Ledger library' && e.data.to === 'Books library'), JSON.stringify(events))
  assert.ok(events.some((e) => e.event === 'architecture.cycle_detected'))
  assert.ok(slate(out, 'arch-containers').graph.nodes.length > 0, 'the views are drawn')
  const labels = slate(out, 'changes').boards[0].cards.map((c) => c.label)
  assert.ok(labels.includes('Renamed Ledger library → Books library'), JSON.stringify(labels))
  assert.ok(labels.some((l) => l.startsWith('Import cycle between parts: ')))
  assert.ok(!labels.some((l) => /^(New|Removed) container: (Books|Ledger) library/.test(l)), 'a rename is not an add')
})

test('the spec is built once per commit: a run on the same commit asks no agent and draws the same slates', async () => {
  const w = world()
  const ai = () => ({ label: 'x', purpose: 'y' })
  const first = createTestContext({ github: w.github, config: { ...CONFIG, labels: true }, ledger: w.ledger, ai, now: () => NOW })
  const one = await recipe.run(first.ctx)
  const spec = JSON.stringify(w.ledger.rows.get(`spec:${REPO}`).data)
  w.github.reset()
  const again = createTestContext({ github: w.github, config: { ...CONFIG, labels: true }, ledger: w.ledger, cursor: first.state.cursor, ai, trigger: { kind: 'schedule' }, now: () => NOW + 3600000 })
  const two = await recipe.run(again.ctx)
  assert.equal(w.github.calls.length, 2, 'repo + branch only: the code is not read again')
  assert.equal(again.aiCalls.length, 0)
  assert.equal(JSON.stringify(w.ledger.rows.get(`spec:${REPO}`).data), spec)
  assert.deepEqual(two.desired, one.desired)
})

// An install from before the views (a model kept, no spec yet): the next run on the same commit
// builds the spec from the facts it kept, with no call to GitHub beyond the head.
test('a run on the same commit with no spec yet builds it from the facts kept', async () => {
  const w = world()
  const first = createTestContext({ github: w.github, config: CONFIG, ledger: w.ledger, now: () => NOW })
  const one = await recipe.run(first.ctx)
  w.ledger.rows.delete(`spec:${REPO}`)
  w.github.reset()
  const again = createTestContext({ github: w.github, config: CONFIG, ledger: w.ledger, cursor: first.state.cursor, trigger: { kind: 'schedule' }, now: () => NOW + 3600000 })
  const two = await recipe.run(again.ctx)
  assert.equal(w.github.calls.length, 2)
  assert.ok(w.ledger.rows.get(`spec:${REPO}`))
  assert.deepEqual(slate(two, 'arch-containers').graph, slate(one, 'arch-containers').graph)
})

test('a run past its GitHub budget stops with code budget and writes nothing outside Slatebox', async () => {
  const w = world()
  const { ctx } = createTestContext({ github: w.github, config: CONFIG, ledger: w.ledger, budget: testBudget({ vendorCalls: 2 }), now: () => NOW })
  await assert.rejects(recipe.run(ctx), (error) => error.code === 'budget')
  assert.deepEqual(w.github.writes(), [])
})

test('with the check permission asked for, a push proposes one neutral check (the runtime decides whether it goes out)', async () => {
  const w = world()
  const first = createTestContext({ github: w.github, config: { ...CONFIG, checkRun: true }, ledger: w.ledger, now: () => NOW })
  const none = await recipe.run(first.ctx)
  assert.deepEqual(none.writes, [], 'no check on a first scan')
  const sha = w.github.commit(REPO, { changes: THREE_IMPORTS })
  const { ctx } = createTestContext({ github: w.github, config: { ...CONFIG, checkRun: true }, ledger: w.ledger, cursor: first.state.cursor, trigger: { kind: 'vendor', event: 'github.push', repo: REPO, after: sha }, now: () => NOW + 1 })
  const out = await recipe.run(ctx)
  assert.equal(out.writes.length, 1)
  assert.deepEqual({ kind: out.writes[0].kind, target: out.writes[0].target, key: out.writes[0].key }, { kind: 'github.check_run', target: { repo: REPO, headSha: sha }, key: `check:${REPO}:${sha}` })
  assert.match(out.writes[0].body.summary, /^0 parts added or removed, 1 new link, 0 new import cycles\.$/)
  assert.deepEqual(w.github.writes(), [], 'the recipe itself never writes to GitHub')
})

test('an inbound deploy call stamps the Containers legend', async () => {
  const w = world()
  const { ctx } = createTestContext({ github: w.github, config: CONFIG, ledger: w.ledger, trigger: { kind: 'inbound', input: { env: 'prod', version: 'v2.3' } }, now: () => NOW })
  const out = await recipe.run(ctx)
  assert.ok(slate(out, 'arch-containers').notes.some((n) => n.key.startsWith('about:') && n.text.startsWith('Deployed v2.3 to prod')))
})

test('the manifest is complete and keys stay stable', () => {
  const m = recipe.manifest
  assert.equal(m.id, 'github-architecture')
  assert.equal(m.idPrefix, 'ga')
  assert.equal(m.agentName, 'GitHub architect')
  // (2026-12-03, Living architecture: code: pull requests too, only while "Comment on pull requests" is on)
  assert.deepEqual(m.triggers.map((t) => t.event || t.kind), ['github.push', 'github.pull_request', 'schedule', 'manual', 'inbound'])
  assert.equal(m.triggers[0].debounceMs, 120000)
  assert.equal(m.triggers[1].when, 'prComments')
  assert.deepEqual(m.writes.map((x) => x.kind), ['github.check_run', 'github.pr_comment'])
  assert.equal(m.writes[0].describe({ repos: ['acme/api'] }), 'Add a neutral "Slatebox architecture" check to pushes in acme/api')
  assert.ok(Object.isFrozen(m))
})

test('history rewritten (the last commit is gone): the next run reads the repository again in full', async () => {
  const w = world()
  const first = createTestContext({ github: w.github, config: CONFIG, ledger: w.ledger, now: () => NOW })
  await recipe.run(first.ctx)
  const repo = w.github.repos.get(REPO)
  repo.commits.delete(w.root)
  const fresh = 'f'.repeat(40)
  repo.commits.set(fresh, { sha: fresh, files: new Map(Object.entries(FILES)), message: 'Rewritten', parents: [] })
  repo.branches.set('main', fresh)
  w.github.reset()
  const { ctx } = createTestContext({ github: w.github, config: CONFIG, ledger: w.ledger, cursor: first.state.cursor, trigger: { kind: 'schedule' }, now: () => NOW + 1 })
  const out = await recipe.run(ctx)
  assert.ok(w.github.calls.some((c) => c.path.includes('/tarball/')))
  assert.equal(slate(out, 'arch-containers').graph.nodes.length, 5)
})
