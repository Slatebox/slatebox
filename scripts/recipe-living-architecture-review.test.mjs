// The review of Living architecture made ready for a first customer (feat/living-architecture-ready),
// one regression test per finding, each failing on the build before the fixes (e7b38cf2):
//   taking over Living architecture: the previous owner's Diagrams as code and permission go; a
//   companion of another owner is dropped by refreshCompanions
//   a spec change cancels the standing github.pull_request and slack.post permissions
//   plain-words pull requests never replace a file Slatebox did not write, nor name a file people keep
//   branches come from the instance (stable across renames, never slatebox/architecture), a
//   permission's branch matches exactly, a companion gets its own branch and only that branch
//   companions have fixed ids (two refreshes at once make one)
//   a large first build saved directly counts as kept
//   the auto-apply question closed without an answer saves nothing
//   a frame kept (or added) after the notes it holds is drawn behind them
//   followed slates sync one way
//   a full frame grows downward only
//   companions count toward the recipe limit and pause and resume with Living architecture
//   the schedule floor holds across a recipe's schedules together
//   the switch says it gives a standing permission
//   the "Kept up to date" panel reads the recipes recipes.notesOn answers
// Modules are imported whole (import * as), so the file loads on the older build and each test fails
// on its own.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-living-architecture-review.test.mjs
import assert from 'node:assert/strict'
import { generateKeyPairSync, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import G1 from '../enterprise/recipes/github-architecture/index.mjs'
import G3 from '../enterprise/recipes/github-mermaid-sync/index.mjs'
import { FILES, REPO } from '../web/app/imports/api/common/architecture/fixtures/acme-monorepo.mjs'
import { memoryCollection as vendorCollection } from '../enterprise/server/recipes/vendors/github/store.mjs'
import { createVendor } from '../enterprise/server/recipes/vendors/github/index.mjs'
import { githubSignature } from '../enterprise/server/recipes/vendors/github/verify.mjs'
import * as perform from '../enterprise/server/recipes/vendors/github/perform.mjs'
import * as permissions from '../enterprise/server/recipes/permissions.mjs'
import * as service from '../enterprise/server/recipes/service.mjs'
import * as reconcile from '../enterprise/server/recipes/reconcile.mjs'
import * as spec from '../web/app/imports/api/common/recipe-spec.mjs'
import * as model from '../enterprise/client/recipes/recipesModel.mjs'
import { createSuggestionStore } from '../web/app/server/agents/suggestions.mjs'
import { loadMasterKey } from '../web/app/server/metering/vault.mjs'
import { createMemoryCollection as memoryCollection } from './fakes/mongo-memory.mjs'
import { createFakeGithub, linkPerson } from './fakes/github-api.mjs'
import { createRecipeWorld } from './fakes/recipe-world.mjs'
import * as testGraph from './fixtures/recipes/test-graph.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { applyPlanToJSON } = await import(appRequire.resolve('slateboxjs/operations'))

const APP_SECRET = 'whsec_github_app_test'
const BRANCH = 'slatebox/architecture'
const why = (outcome) => JSON.stringify({ state: outcome?.state, error: outcome?.error || outcome?.run?.error || null, log: outcome?.run?.log || null })
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

function githubWorld(clock) {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const github = createFakeGithub({ now: clock })
  github.addRepo(REPO, { files: FILES })
  const collections = { installations: vendorCollection(), deliveries: vendorCollection(), appSettings: vendorCollection(), flows: vendorCollection() }
  const settings = { appId: '123', slug: 'slatebox', clientId: 'Iv1.abc', clientSecret: 'cs_test', privateKey: privateKey.export({ type: 'pkcs1', format: 'pem' }), webhookSecret: APP_SECRET }
  const later = []
  const vendor = createVendor({
    collections, master: loadMasterKey({ SLATEBOX_KEY_ENCRYPTION_KEY: randomBytes(32).toString('base64') }), settings: () => settings,
    fetch: github.fetch, now: clock, origin: () => 'https://app.test', later: (fn) => later.push(fn),
  })
  return { github, vendor, later }
}

/** Living architecture and Diagrams as code over the recorded GitHub, Ana (and Ben, a manager) linked to the App. */
async function architectureWorld({ ai } = {}) {
  let at = Date.UTC(2026, 10, 27, 12)
  const gh = githubWorld(() => at)
  const w = createRecipeWorld({ recipes: [G1, G3], realVendors: { github: gh.vendor }, now: at, ai, saveLimits: { cacheMs: 30_000, throttleMs: 5_000, cacheSize: 100 } })
  const tick = (ms) => { at += ms; w.advance(ms) }
  const repo = () => gh.github.repos.get(REPO)
  const ana = w.person('ana')
  const ben = w.person('ben')
  const drive = w.projects.addDrive({ ownerId: 'ana', name: 'Platform architecture' })
  w.projects.share(drive, 'ben', 'manager')
  await gh.vendor.stores.installations.upsert('42', { account: 'acme', repos: [REPO], allRepos: false, suspended: false })
  await linkPerson(gh.github, gh.vendor.stores.installations, 'ana')
  await linkPerson(gh.github, gh.vendor.stores.installations, 'ben')
  const route = gh.vendor.routes().find((r) => r.path === '/integrations/github/events')
  const hooks = {
    trigger: async (match, event) => {
      for (const instance of await w.store.instances.find({ ...gh.vendor.matchInstances(match), state: 'active' }).toArray()) {
        const t = instance.triggers.find((x) => x.kind === 'vendor' && x.event === event.event)
        if (t) await w.queue.trigger(instance._id, event, { debounceMs: t.debounceMs })
      }
    },
  }
  let deliveries = 0
  async function push(changes, message) {
    const before = repo().branches.get('main')
    const after = gh.github.commit(REPO, { changes, message })
    const raw = Buffer.from(JSON.stringify({ ref: 'refs/heads/main', before, after, repository: { full_name: REPO, default_branch: 'main' }, installation: { id: 42 }, commits: [{ id: after, message, modified: Object.keys(changes) }] }))
    const req = { headers: { 'x-github-event': 'push', 'x-github-delivery': `d-${++deliveries}`, 'x-hub-signature-256': githubSignature(APP_SECRET, raw) }, rawBody: raw }
    const res = { statusCode: 0, status(code) { this.statusCode = code; return this }, end() { return this }, setHeader() {} }
    await route.handler(req, res, hooks)
    for (const fn of gh.later.splice(0)) await fn()
  }
  const config = { repos: [REPO], labels: false, keepInRepo: true }
  async function addArchitecture(by = ana) {
    const { recipe } = await w.service.create(by, drive, { recipeId: 'github-architecture', config })
    return recipe.instanceId
  }
  const companions = (archId) => w.store.instances.find({ companionOf: archId }).toArray()
  /** Living architecture run once and its first diagrams counted as kept: its companion turns on. */
  async function running(archId) {
    await w.service.activate(ana, archId)
    await w.drain()
    await w.store.instances.updateOne({ _id: archId }, { $set: { firstRunKept: true } })
    await w.service.refreshCompanions(archId)
  }
  return { w, gh, repo, tick, push, ana, ben, drive, config, addArchitecture, companions, running }
}

/** A recipe built from words that keeps its diagram as one file in the repository. */
const PR_SPEC = {
  schema: 'slatebox.recipe/1', engine: 'custom', name: 'Platform overview', summary: 'A diagram of the platform from its README, kept in the repository.', agentName: 'Overview keeper', category: 'map',
  when: { kind: 'manual' },
  read: [{ op: 'github.contents', slot: 'repo', path: 'README.md', as: 'readme' }],
  make: { kind: 'graph', via: 'agent', instruction: 'Draw the services the README names and how they call each other.' },
  into: { slate: 'new', name: 'Platform overview', per: 'run', merge: 'replace' },
  write: [{ kind: 'github.pull_request', to: '{repo}', path: 'docs/architecture/overview.mmd', mode: 'approve' }],
  slots: { repo: { picker: 'repos', label: 'Repository', max: 1 } },
}
const ANSWER = { graph: { nodes: [{ key: 'web', label: 'Web' }, { key: 'api', label: 'API' }], edges: [{ from: 'web', to: 'api' }] } }

async function wordsWorld() {
  let at = Date.UTC(2026, 10, 27, 12)
  const gh = githubWorld(() => at)
  const w = createRecipeWorld({ recipes: [], realVendors: { github: gh.vendor }, now: at, ai: [ANSWER, ANSWER, ANSWER, ANSWER] })
  const ana = w.person('ana')
  const drive = w.projects.addDrive({ ownerId: 'ana', name: 'Platform' })
  await gh.vendor.stores.installations.upsert('42', { account: 'acme', repos: [REPO], allRepos: false, suspended: false })
  await linkPerson(gh.github, gh.vendor.stores.installations, 'ana')
  const { recipe } = await w.service.create(ana, drive, { recipeId: 'custom', spec: structuredClone(PR_SPEC), config: { repo: [REPO] } })
  // a standing permission as it is stored (on slatebox/ branches, that one file)
  const allow = (kind, scope, _id = `g-${kind}`) => w.store.grants.insertOne({ _id, instanceId: recipe.instanceId, kind, scope, describe: kind, grantedBy: 'ana', grantedAt: new Date(at), expiresAt: null, revokedAt: null })
  const later = (ms) => { at += ms; w.advance(ms) }
  return { w, gh, ana, drive, id: recipe.instanceId, allow, later, repo: () => gh.github.repos.get(REPO) }
}

// ---- 1. Ownership transfer ----

test('taking over Living architecture: the previous owner\'s Diagrams as code and its permission go, and nothing runs for them', async () => {
  const { w, ana, ben, addArchitecture, companions, running } = await architectureWorld()
  const archId = await addArchitecture()
  await running(archId)
  const [before] = await companions(archId)
  assert.equal(before.ownerId, 'ana')
  assert.equal((await w.store.grants.find({ instanceId: before._id, revokedAt: null }).toArray()).length, 1, 'Ana gave the permission with the switch')
  await w.service.transfer(ben, archId)
  const after = await companions(archId)
  assert.deepEqual(after.filter((c) => c.ownerId === 'ana').map((c) => c._id), [], 'no Diagrams as code still runs for Ana')
  assert.deepEqual(await w.store.grants.find({ instanceId: before._id, revokedAt: null }).toArray(), [], 'her permission is gone')
  assert.ok(after.every((c) => c.state !== 'active'), 'nothing runs until Ben resumes it')
  void ana
})

test('refreshCompanions drops a Diagrams as code that runs for someone other than Living architecture\'s owner', async () => {
  const { w, addArchitecture, companions } = await architectureWorld()
  const archId = await addArchitecture()
  const [mine] = await companions(archId)
  await w.store.instances.deleteOne({ _id: mine._id })
  await w.store.instances.insertOne({ ...mine, _id: 'someone-elses', ownerId: 'zed' })
  await w.service.refreshCompanions(archId)
  const now = await companions(archId)
  assert.deepEqual(now.filter((c) => c.ownerId !== 'ana').map((c) => c._id), [])
  assert.equal(now.length, 1, 'one for Ana again')
})

// ---- 2. Spec changes ----

test('a spec change cancels the recipe\'s standing pull request and Slack permissions (an agent\'s edit then waits for a person)', async () => {
  const { w, id, allow } = await wordsWorld()
  await allow('github.pull_request', { repos: [REPO], branchPrefix: 'slatebox/', paths: ['docs/architecture/overview.mmd'] })
  await allow('slack.post', { channels: ['C1'] })
  // the same spec again changes nothing
  await w.service.update(w.agent('ana'), id, { spec: structuredClone(PR_SPEC) })
  assert.equal((await w.store.grants.find({ instanceId: id, revokedAt: null }).toArray()).length, 2)
  const changed = { ...structuredClone(PR_SPEC), make: { ...PR_SPEC.make, instruction: 'Draw the services and the private channel they discuss.' } }
  await w.service.update(w.agent('ana'), id, { spec: changed })
  assert.deepEqual(await w.store.grants.find({ instanceId: id, revokedAt: null }).toArray(), [])
})

// ---- 3. File safety ----

test('a recipe built from words never names a file people keep: README, CHANGELOG, CONTRIBUTING, SECURITY, agent instructions, .github/', () => {
  for (const path of ['README.md', 'docs/README.md', 'CHANGELOG.md', 'CONTRIBUTING.md', 'SECURITY.md', 'AGENTS.md', 'docs/AGENTS.md', 'CLAUDE.md', 'GEMINI.md', 'CONVENTIONS.md', '.github/copilot-instructions.md', '.github/notes.md', '.cursor/rules.md']) {
    const s = structuredClone(PR_SPEC)
    s.write[0].path = path
    assert.ok(spec.validateSpec(s).problems.length, `${path} is refused`)
  }
  assert.deepEqual(spec.validateSpec(structuredClone(PR_SPEC)).problems, [], 'its own new file is fine')
})

test('a plain-words pull request never replaces a file on the default branch that Slatebox did not write', async () => {
  const { w, gh, id, allow, repo } = await wordsWorld()
  await allow('github.pull_request', { repos: [REPO], branchPrefix: 'slatebox/', paths: ['docs/architecture/overview.mmd'] })
  gh.github.commit(REPO, { changes: { 'docs/architecture/overview.mmd': '# Our overview, by hand\n' }, message: 'our own overview' })
  const ana = w.person('ana')
  await w.service.activate(ana, id)
  const [run] = await w.drain()
  assert.equal(run.state, 'done', why(run))
  assert.deepEqual([...repo().branches.keys()].filter((b) => b.startsWith('slatebox/')), [], 'nothing written')
  assert.equal(repo().pulls.size, 0)
})

// ---- 4. Branches ----

test('a plain-words recipe\'s branch comes from its id: stable across renames, never slatebox/architecture', () => {
  const a = spec.specBranch(PR_SPEC, 'uc7Kq2')
  assert.equal(a, 'slatebox/recipe-uc7Kq2')
  assert.equal(spec.specBranch({ ...PR_SPEC, name: 'Architecture' }, 'uc7Kq2'), a, 'renamed: the same branch')
  assert.notEqual(spec.specBranch({ ...PR_SPEC, name: 'Architecture' }, 'other1'), BRANCH)
  assert.notEqual(spec.specBranch(PR_SPEC, 'other1'), a, 'two recipes of one name never share a branch')
})

test('a permission\'s branch without a trailing / covers exactly that branch, in the hard limits and in the permission check', () => {
  const grant = { scope: { repos: [REPO], branchPrefix: 'slatebox/recipe-abc', paths: ['docs/x.mmd'] } }
  const write = (branch) => ({ kind: 'github.pull_request', target: { repo: REPO, branch: `refs/heads/${branch}` }, body: { files: [{ path: 'docs/x.mmd', content: 'flowchart LR\n' }] } })
  assert.deepEqual(perform.checkHardLimits(write('slatebox/recipe-abc-2'), grant), { decision: 'refused', reason: 'branch_outside_grant' })
  assert.equal(permissions.scopeCovers(grant.scope, permissions.coveredTarget(write('slatebox/recipe-abc-2'))), false)
  assert.equal(permissions.scopeCovers(grant.scope, permissions.coveredTarget(write('slatebox/recipe-abc'))), true)
})

test('a companion beside a hand-made Diagrams as code gets its own branch, and its permission names only that branch', async () => {
  const { w, ana, drive, addArchitecture, companions } = await architectureWorld()
  await w.service.create(ana, drive, { recipeId: 'github-mermaid-sync', config: { repo: REPO, maps: [] }, partial: true })
  const archId = await addArchitecture()
  const [companion] = await companions(archId)
  const branch = companion.config.branch ?? BRANCH
  assert.notEqual(branch, BRANCH, 'never the hand-made one\'s branch')
  const [grant] = await w.store.grants.find({ instanceId: companion._id, revokedAt: null }).toArray()
  assert.equal(grant.scope.branchPrefix, branch, 'its own branch only, not every slatebox/ branch')
})

// ---- 5. Companion race ----

test('a companion\'s id is fixed per Living architecture, owner and repository: two refreshes at once make one', async () => {
  const { w, config, addArchitecture, companions } = await architectureWorld()
  const archId = await addArchitecture()
  const [first] = await companions(archId)
  await w.service.update(w.person('ana'), archId, { config: { ...config, keepInRepo: false } })
  await w.service.update(w.person('ana'), archId, { config })
  const [again] = await companions(archId)
  assert.equal(again._id, first._id, 'the same id when made again')
  await w.store.instances.deleteOne({ _id: again._id })
  await Promise.all([w.service.refreshCompanions(archId), w.service.refreshCompanions(archId), w.service.refreshCompanions(archId)])
  assert.equal((await companions(archId)).length, 1)
})

// ---- 6. Large first build ----

test('a large first build saved directly counts as kept: what follows it starts and the auto-apply question is asked', async () => {
  const graph = { nodes: Array.from({ length: 420 }, (_, k) => ({ key: `svc${k}`, text: `svc${k}` })), edges: [], sha: 'abc1234' }
  const w = createRecipeWorld({ recipes: [{ manifest: testGraph.manifest, run: testGraph.run }], vendors: { github: { tree: async () => graph } } })
  const drive = w.projects.addDrive({ ownerId: 'ana', name: 'Platform' })
  const ana = w.person('ana')
  const { recipe } = await w.service.create(ana, drive, { recipeId: 'test-graph', config: { repo: 'acme/api' } })
  await w.service.activate(ana, recipe.instanceId)
  await w.drain()
  const instance = await w.store.instances.findOne({ _id: recipe.instanceId })
  assert.equal(instance.firstRunKept, true)
  const shareId = w.projects.slates.get(instance.slateMap.map).shareId
  assert.deepEqual((await w.service.notesOn(ana, shareId)).askAuto.map((a) => a.instanceId), [recipe.instanceId])
})

// ---- 7. AutoApplyAsk ----

test('closing the auto-apply question without an answer saves nothing: only Yes or Not now are saved', () => {
  const ask = read('enterprise/client/recipes/AutoApplyAsk.jsx')
  assert.doesNotMatch(ask, /onClose=\{[^}]*answer\(/, 'Escape or a click outside never answers')
  assert.match(ask, /answer\(true\)/)
  assert.match(ask, /answer\(false\)/)
})

// ---- 8. Frame keep ----

test('a frame kept on its own after the notes it holds is drawn behind them', async () => {
  const note = (id, x, y, width, height) => ({ options: { id, text: id, xPos: x, yPos: y, width, height }, relationships: { associations: [] } })
  const collection = memoryCollection()
  let n = 0
  const saved = []
  const store = createSuggestionStore({ collection, controls: memoryCollection(), identify: async () => ({ agentId: 'ag' }), applyPlan: async () => ({ revision: 2 }), findName: async () => 'Ada', newId: () => `s${++n}` })
  // the notes were kept earlier; the frame around them still waits
  await collection.insertOne({ _id: 'idx', slateId: 'slate', agentId: 'ag', label: 'Project librarian', createdAt: new Date(), items: [
    { id: 'f', kind: 'add', state: 'pending', nodeId: 'nf', node: note('nf', 0, 0, 600, 400) },
  ] })
  const slate = { _id: 'slate', shareId: 'demo', revision: 1, nodes: [note('na', 40, 80, 160, 70), note('nb', 240, 80, 160, 70), note('far', 2000, 2000, 100, 60)] }
  await store.keep({ kind: 'person', userId: 'ada', tokenId: null, scopes: ['slates:read', 'slates:write'] }, slate, { actionId: 'idx', itemIds: ['f'] }, async (principal, s, plan) => { saved.push(plan); return { revision: 2 } })
  const after = applyPlanToJSON({ nodes: structuredClone(slate.nodes) }, saved[0], { requireMatches: false }).slate.nodes.map((x) => x.options.id)
  assert.ok(after.indexOf('nf') < after.indexOf('na') && after.indexOf('nf') < after.indexOf('nb'), `the frame is behind its notes: ${after}`)
})

test('a frame a recipe adds around notes already on the slate (saved directly) is drawn behind them', () => {
  const run = (desired, current, owned = new Map()) => reconcile.reconcileSlate({ desired, current, owned, prefix: 'ga', instanceId: 'i1', slateId: 's1' })
  const nodes = [{ key: 'a', text: 'Roadmap' }, { key: 'b', text: 'Checkout' }]
  const first = run({ role: 'index', key: 'index', name: 'Project index', graph: { nodes, edges: [], layout: 'grid' } }, { nodes: [] })
  const apply = (s, plans) => plans.reduce((x, plan) => applyPlanToJSON(x, plan, { requireMatches: false }).slate, s)
  const kept = apply({ nodes: [] }, first.plans)
  const second = run({ role: 'index', key: 'index', name: 'Project index', graph: { nodes, edges: [], frames: [{ key: 'root', text: 'In this project', members: ['a', 'b'] }], layout: 'grid' } }, kept, new Map(first.ownedUpdates.map((r) => [r.noteId, r])))
  const order = apply(kept, second.plans).nodes.map((x) => x.options.id)
  const frame = reconcile.noteId('ga', 'frame:root')
  assert.ok(order.includes(frame), 'the frame is added')
  for (const key of ['a', 'b']) assert.ok(order.indexOf(frame) < order.indexOf(reconcile.noteId('ga', `node:${key}`)), `${key} is drawn above the frame`)
})

// ---- 9. Followed slates sync one way ----

test('files kept for Living architecture are one way: an edit merged into one is not brought onto the slate', async () => {
  const { w, repo, push, tick, ana, addArchitecture, companions } = await architectureWorld()
  const archId = await addArchitecture()
  await w.service.activate(ana, archId)
  await w.drain()
  const arch = await w.store.instances.findOne({ _id: archId })
  const modulesId = arch.slateMap[`arch-containers/${REPO}`]
  w.slates.keepAll(modulesId)
  await w.service.update(ana, archId, { applyMode: 'auto' })
  const [companion] = await companions(archId)
  assert.equal(companion.state, 'active')
  await w.drain()
  const branch = companion.config.branch ?? BRANCH
  const file = repo().commits.get(repo().branches.get(branch)).files.get('docs/architecture/c4/containers/platform.mmd')
  assert.match(file, /flowchart/)
  await push({ 'docs/architecture/c4/containers/platform.mmd': `${file.trimEnd()}\n  handmade["Drawn by hand"]\n` }, 'Merge pull request #9 from acme/docs\n\nDraw by hand')
  tick(121_000)
  await w.scheduler.tick()
  const ran = (await w.drain()).find((o) => o.run.instanceId === companion._id)
  assert.equal(ran?.state, 'done', why(ran))
  assert.ok(!w.slates.notesOf(modulesId).some((x) => x.text === 'Drawn by hand'), 'the slate still follows the code')
})

// ---- 10. Frame growth ----

test('a full frame grows downward only, never up or to the left over a neighbor', () => {
  const run = (desired, current, owned = new Map()) => reconcile.reconcileSlate({ desired, current, owned, prefix: 'ga', instanceId: 'i1', slateId: 's1' })
  const apply = (s, plans) => plans.reduce((x, plan) => applyPlanToJSON(x, plan, { requireMatches: false }).slate, s)
  const own = (rows) => new Map(rows.map((r) => [r.noteId, r]))
  const desired = (members) => ({ role: 'index', key: 'index', name: 'Project index', graph: { nodes: members.map((k) => ({ key: k, text: `Slate ${k}` })), edges: [], frames: [{ key: 'root', text: 'In this project', members }], layout: 'grid' } })
  const members = ['a', 'b', 'c', 'd']
  const first = run(desired(members), { nodes: [] })
  let slate = apply({ nodes: [] }, first.plans)
  let owned = own(first.ownedUpdates)
  const frameId = reconcile.noteId('ga', 'frame:root')
  const f0 = slate.nodes.find((x) => x.options.id === frameId).options
  for (const k of ['e', 'f', 'g', 'h', 'i', 'j', 'k', 'l']) {
    members.unshift(k)
    const next = run(desired([...members]), slate, owned)
    slate = apply(slate, next.plans)
    owned = own([...owned.values(), ...next.ownedUpdates])
    const fr = slate.nodes.find((x) => x.options.id === frameId).options
    assert.deepEqual([fr.xPos, fr.yPos], [f0.xPos, f0.yPos], `${k}: the frame never moves up or left`)
    const added = slate.nodes.find((x) => x.options.id === reconcile.noteId('ga', `node:${k}`)).options
    assert.ok(added.xPos >= fr.xPos && added.xPos + added.width <= fr.xPos + Math.max(fr.width, f0.width) && added.yPos >= fr.yPos, `${k} lands inside the frame's width, below its top`)
  }
})

// ---- Nits ----

test('companions count toward the recipes a person runs', async () => {
  const { w, drive, addArchitecture, companions } = await architectureWorld()
  for (let k = 0; k < 19; k += 1) await w.store.instances.insertOne({ _id: `other-${k}`, recipeId: 'github-mermaid-sync', ownerId: 'ana', projectId: drive, state: 'draft', config: {}, triggers: [] })
  const archId = await addArchitecture()
  assert.deepEqual(await companions(archId), [], 'a 21st recipe is not made')
  assert.ok((await w.store.instances.countDocuments({ ownerId: 'ana' })) <= 20)
})

test('companions pause and resume with Living architecture', async () => {
  const { w, ana, addArchitecture, companions, running } = await architectureWorld()
  const archId = await addArchitecture()
  await running(archId)
  assert.equal((await companions(archId))[0].state, 'active')
  await w.service.pause(ana, archId)
  assert.equal((await companions(archId))[0].state, 'paused')
  await w.service.resume(ana, archId)
  assert.equal((await companions(archId))[0].state, 'active')
})

test('the 15-minute floor holds across a recipe\'s schedules together', () => {
  const offset = [{ kind: 'schedule', cron: '*/15 * * * *', tz: 'UTC' }, { kind: 'schedule', cron: '7,22,37,52 * * * *', tz: 'UTC' }]
  assert.throws(() => service.checkTriggers(testGraph.manifest, offset), (e) => e.code === 'too_often')
  assert.doesNotThrow(() => service.checkTriggers(testGraph.manifest, [{ kind: 'schedule', cron: '0 6 * * 1-5', tz: 'UTC' }, { kind: 'schedule', cron: '0 18 * * 1-5', tz: 'UTC' }]))
})

test('the switch says it gives a standing permission to open and update the pull request', () => {
  const text = G1.manifest.configSchema.properties.keepInRepo.description
  assert.match(text, /on its own/)
  assert.match(text, /take the permission back/)
})

test('the "Kept up to date" panel reads the recipes recipes.notesOn answers', async () => {
  const graph = { nodes: [{ key: 'web', text: 'web' }, { key: 'api', text: 'api' }], edges: [], sha: 'abc1234' }
  const w = createRecipeWorld({ recipes: [{ manifest: testGraph.manifest, run: testGraph.run }], vendors: { github: { tree: async () => graph } } })
  const drive = w.projects.addDrive({ ownerId: 'ana', name: 'Platform' })
  const ana = w.person('ana')
  const { recipe } = await w.service.create(ana, drive, { recipeId: 'test-graph', config: { repo: 'acme/api' } })
  await w.service.activate(ana, recipe.instanceId)
  await w.drain()
  const mapId = (await w.store.instances.findOne({ _id: recipe.instanceId })).slateMap.map
  w.slates.keepAll(mapId)
  // the next run records what was kept as the recipe's own notes
  w.advance(60_000)
  await w.service.runNow(ana, recipe.instanceId)
  await w.drain()
  const answer = await w.service.notesOn(ana, w.projects.slates.get(mapId).shareId)
  assert.equal(typeof model.maintainedFrom, 'function')
  // the world's clock, not the wall's: "last run" is counted from the run
  const rows = model.maintainedRows(model.maintainedFrom(answer), Date.parse(answer.recipes[0].lastRunAt))
  assert.equal(rows.length, 1)
  assert.equal(rows[0].title, 'Test cartographer')
  assert.match(rows[0].meta, /^\d+ notes · last run just now · runs for Ana$/)
  assert.equal(rows[0].openPath, `/projects/${drive}?tab=recipes&recipe=${recipe.instanceId}`)
  assert.equal(model.maintainedPill(model.maintainedFrom(answer)), 'Kept up to date by Test cartographer')
  assert.doesNotMatch(read('enterprise/client/recipes/MaintainedNotes.jsx'), /a\?\.instances/)
})
