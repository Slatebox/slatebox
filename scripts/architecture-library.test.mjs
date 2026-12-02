// Living architecture on a library repository (2026-12-02, seen on the owner's rebuilt project: the
// engine, Slatebox/slateboxjs, "17 modules, 0 services, 0 endpoints"):
//   1. no API surface slate for a repository with no endpoints (it only said "No endpoints found
//      yet"); one drawn before is deleted on the next run as a person's Delete would (to the trash).
//      A repository with endpoints keeps its API surface (recipe-github-architecture.test.mjs).
//   2. a library's parts are drawn as what they do for the code that uses it (renderer, data model,
//      layout engine, plugin API, export, interaction, shapes), each a role shape with its Noun
//      Project icon, never ten identical server racks. Deterministic: the same spec draws the same.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/architecture-library.test.mjs
import assert from 'node:assert/strict'
import { generateKeyPairSync, randomBytes } from 'node:crypto'
import { test } from 'node:test'
import G1 from '../enterprise/recipes/github-architecture/index.mjs'
import { specViews } from '../enterprise/recipes/github-architecture/views.mjs'
import { elementLook } from '../enterprise/recipes/_github-code/look.mjs'
import { elementRole, libraryParts, libraryRepo, libraryRole } from '../web/app/imports/api/common/architecture/element-look.mjs'
import { C4_ROLES, ROLE_LOOKS, roleIcon, roleShape } from '../web/app/imports/api/common/architecture/roles.mjs'
import { FILES as ACME_FILES, REPO as ACME } from '../web/app/imports/api/common/architecture/fixtures/acme-monorepo.mjs'
import { memoryCollection } from '../enterprise/server/recipes/vendors/github/store.mjs'
import { createVendor } from '../enterprise/server/recipes/vendors/github/index.mjs'
import { loadMasterKey } from '../web/app/server/metering/vault.mjs'
import { createFakeGithub } from './fakes/github-api.mjs'
import { createRecipeWorld } from './fakes/recipe-world.mjs'
import { createTestContext, memoryLedger } from './fakes/github-recipe-context.mjs'

const LIB = 'acme/drawkit'
const NOW = Date.parse('2026-12-02T22:00:00Z')
// A drawing library: one package at the root (no service, no route, no store), its code in top
// folders that import each other, as the engine's is.
const FILES = {
  'package.json': JSON.stringify({ name: 'drawkit', version: '1.0.0', main: 'dist/index.js', dependencies: { 'svg.js': '3' } }),
  'README.md': '# drawkit\n\nA small library that draws diagrams in the browser.\n',
  'render/index.ts': "import { nodes } from '../model/index'\nexport const draw = () => nodes\n",
  'render/svg.ts': "import { draw } from './index'\nexport const svg = draw\n",
  'model/index.ts': 'export const nodes = []\n',
  'model/delta.ts': "import { nodes } from './index'\nexport const delta = nodes\n",
  'layout/index.ts': "import { nodes } from '../model/index'\nexport const arrange = () => nodes\n",
  'plugins/index.ts': "import { draw } from '../render/index'\nexport const register = () => draw\n",
  'export/index.ts': "import { svg } from '../render/svg'\nexport const toPng = () => svg\n",
  'dragology/index.ts': "import { arrange } from '../layout/index'\nexport const drag = () => arrange\n",
  'shapes/index.ts': "import { svg } from '../render/svg'\nexport const shapes = [svg]\n",
}
const CONFIG = { repos: [LIB], labels: false }

async function firstRun(repo, files) {
  const github = createFakeGithub()
  github.addRepo(repo, { files })
  const { ctx } = createTestContext({ github, config: { repos: [repo], labels: false }, ledger: memoryLedger(), now: () => NOW })
  return G1.run(ctx)
}

test('a repository with no endpoints draws no API surface, and asks for one drawn before to go', async () => {
  const out = await firstRun(LIB, FILES)
  assert.match(out.summary, /0 services, 0 endpoints/)
  assert.ok(!out.desired.slates.some((s) => s.role === 'api'), 'no API surface slate')
  assert.ok(!JSON.stringify(out.desired.slates).includes('No endpoints found yet'))
  assert.ok(out.desired.drop.includes(`api/${LIB}`), 'an API surface drawn before is dropped')
  // the rest of the views are drawn as before
  assert.ok(out.desired.slates.some((s) => s.role === 'arch-containers' && s.key === LIB))
  assert.ok(out.desired.slates.some((s) => s.role === 'arch-context' && s.key === LIB))
})

test('a repository with endpoints keeps its API surface and drops none', async () => {
  const out = await firstRun(ACME, ACME_FILES)
  const api = out.desired.slates.find((s) => s.role === 'api' && s.key === ACME)
  assert.ok(api?.graph.nodes.length, 'the API surface, with its endpoints')
  assert.ok(!out.desired.drop.includes(`api/${ACME}`))
})

test('with the API surface switched off, nothing is dropped on its account', async () => {
  const github = createFakeGithub()
  github.addRepo(LIB, { files: FILES })
  const { ctx } = createTestContext({ github, config: { ...CONFIG, views: { api: false } }, ledger: memoryLedger(), now: () => NOW })
  const out = await G1.run(ctx)
  assert.ok(!out.desired.drop.includes(`api/${LIB}`))
})

// The runner: the "API surface" slate an earlier run drew for the library goes to the trash, once.
async function installWithOldApiSlate() {
  let at = NOW
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const github = createFakeGithub({ now: () => at })
  github.addRepo(LIB, { files: FILES })
  const collections = { installations: memoryCollection(), deliveries: memoryCollection(), appSettings: memoryCollection(), flows: memoryCollection() }
  const settings = { appId: '123', slug: 'slatebox', clientId: 'Iv1.abc', clientSecret: 'cs_test', privateKey: privateKey.export({ type: 'pkcs1', format: 'pem' }), webhookSecret: 'whsec_x' }
  const vendor = createVendor({ collections, master: loadMasterKey({ SLATEBOX_KEY_ENCRYPTION_KEY: randomBytes(32).toString('base64') }), settings: () => settings, fetch: github.fetch, now: () => at, origin: () => 'https://app.test', later: () => {} })
  const w = createRecipeWorld({ recipes: [G1], realVendors: { github: vendor }, now: at })
  const ana = w.person('ana')
  const drive = w.projects.addDrive({ ownerId: 'ana', name: 'Engine architecture' })
  await vendor.stores.installations.upsert('42', { account: 'acme', repos: [LIB], allRepos: false, suspended: false })
  await vendor.stores.installations.linkUser('42', 'ana')
  const { recipe } = await w.service.create(ana, drive, { recipeId: 'github-architecture', config: CONFIG })
  const old = await w.projects.api.createSlate('ana', drive, { name: `API surface — ${LIB}`, source: 'recipe:github-architecture' })
  await w.store.instances.updateOne({ _id: recipe.instanceId }, { $set: { slateMap: { [`api/${LIB}`]: old.slateId } } })
  await w.service.activate(ana, recipe.instanceId)
  const instance = async () => w.store.instances.findOne({ _id: recipe.instanceId })
  const runAgain = async () => {
    at += 60_000
    w.advance(60_000)
    await w.service.runNow(ana, recipe.instanceId)
    return (await w.drain())[0]
  }
  return { w, instance, runAgain, oldId: old.slateId }
}

test('the next run deletes an API surface slate drawn before to the trash, and a later run deletes nothing more', async () => {
  const { w, instance, runAgain, oldId } = await installWithOldApiSlate()
  const [first] = await w.drain()
  assert.equal(first.state, 'done', JSON.stringify(first.run?.error || first.run?.log?.slice(-3)))
  const map = (await instance()).slateMap
  assert.equal(map[`api/${LIB}`], undefined, 'forgotten')
  assert.ok(map[`arch-containers/${LIB}`] && map[`arch-context/${LIB}`], 'the views are drawn')
  assert.deepEqual(w.projects.trash.map((s) => s._id), [oldId], 'to the trash, as a person\'s Delete')
  assert.ok(!w.projects.slates.get(oldId))
  assert.ok(first.run.log.some((l) => l.code === 'slates_retired' && /^Deleted 1 slate /.test(l.msg)))
  const again = await runAgain()
  assert.ok(['done', 'skipped'].includes(again.state))
  assert.equal(w.projects.trash.length, 1)
  assert.ok(!(again.run?.log || []).some((l) => l.code === 'slates_retired'))
})

test('a library\'s parts are drawn as what they do: renderer, data model, layout, plugin API, export, interaction, shapes', async () => {
  const out = await firstRun(LIB, FILES)
  const l2 = out.desired.slates.find((s) => s.role === 'arch-containers' && s.key === LIB)
  const byName = Object.fromEntries(l2.graph.nodes.map((n) => [n.text.split('\n')[0], n]))
  const roles = Object.fromEntries(Object.entries(byName).filter(([, n]) => n.key.startsWith('ctr:')).map(([name, n]) => [name, n.role]))
  assert.deepEqual(roles, { Dragology: 'interaction', Export: 'export', Layout: 'layout', Model: 'model', Plugins: 'plugin', Render: 'renderer', Shapes: 'shapes' })
  // each its role's shape and Noun Project icon: no server rack, no plain rectangle, no two alike
  for (const n of l2.graph.nodes.filter((x) => x.key.startsWith('ctr:'))) {
    assert.notEqual(n.role, 'server', n.text)
    assert.notEqual(n.shape, 'rectangle', n.text)
    assert.deepEqual(n.shape, roleShape(n.role), n.text)
    assert.equal(n.icon?.d, roleIcon(n.role).d, `${n.text}: its role's icon`)
  }
  assert.equal(new Set(Object.values(roles)).size, Object.keys(roles).length)
  assert.match(l2.notes.find((n) => n.key === 'icons').text, /Paint Brush by Kurt Rasos/)
  // the same spec draws the same, run after run
  const again = await firstRun(LIB, FILES)
  assert.deepEqual(again.desired.slates.find((s) => s.role === 'arch-containers').graph.nodes, l2.graph.nodes)
})

test('library roles: from a part\'s name and folders, first match wins, a library module otherwise', () => {
  const part = (name, owns) => ({ kind: 'container', name, owns, role: 'service' })
  // the engine's own parts, as the architect named them on 2026-12-02
  const cases = [
    [part('Drawing Canvas', ['canvas/**']), 'renderer'],
    [part('Item Catalog', ['catalog/**']), 'shapes'],
    [part('Shape Tools', ['shapes/**']), 'shapes'],
    [part('Drag And Drop', ['dragology/**']), 'interaction'],
    [part('Operation Handling', ['operations/**']), 'api'],
    [part('Online Presence', ['presence/**']), 'relay'],
    [part('Helpful Suggestions', ['suggestions/**']), 'agent'],
    [part('Project Boards', ['boards/**']), 'ui'],
    [part('Workshop Sessions', ['workshops/**']), 'ui'],
    [part('Main Program Area', ['src/**']), 'library'],
    [{ kind: 'component', name: 'Canvas Entry Point', owns: ['src/canvas.ts', 'src/index.ts'], role: 'service' }, 'plugin'],
    [{ kind: 'component', name: 'Operation Keys', owns: ['src/operations/keys/**'], role: 'service' }, 'api'],
    // other libraries' words
    [part('Scene graph', ['src/scene/**']), 'model'],
    [part('Auto layout', ['lib/layout/**']), 'layout'],
    [part('PDF output', ['lib/pdf/**']), 'export'],
    [part('Utilities', ['lib/serializers/**']), 'model'],
    [part('Core', ['src/core/**']), 'library'],
  ]
  for (const [el, role] of cases) {
    assert.equal(libraryRole(el), role, el.name)
    assert.ok(C4_ROLES.includes(role) && ROLE_LOOKS[role], `${role} is a view role`)
    // drawn as that role once marked (libraryParts), whatever its words say to the app's rules
    assert.equal(elementRole({ ...el, drawAs: role }), role, el.name)
    assert.equal(elementLook({ ...el, drawAs: role }).role, role, el.name)
  }
})

test('only a library repository is redrawn: an app, a service or a store keeps its own looks', () => {
  const sys = { key: 'sys:a/b', kind: 'system', name: 'B', role: 'service', parent: null, owns: [] }
  const ctr = (name, extra = {}) => ({ key: `ctr:a/b:${name}`, kind: 'container', name, role: 'service', tech: '', parent: sys.key, owns: [`${name}/**`], tags: [], ...extra })
  const spec = (elements) => ({ version: 1, repo: 'a/b', elements: [sys, ...elements], flows: [], views: { context: [sys.key], containers: elements.map((e) => e.key), components: {} } })
  const none = { services: [], endpoints: [] }
  const lib = spec([ctr('render'), ctr('model'), ctr('cli', { role: 'package', tech: 'drawkit-cli', tags: ['shipped', 'cli'] })])
  assert.equal(libraryRepo(lib, none), true)
  const drawn = libraryParts(lib, none)
  assert.deepEqual(drawn.elements.map((e) => e.drawAs ?? null), [null, 'renderer', 'model', null], 'a shipped package keeps its library look')
  assert.equal(elementRole(drawn.elements[3]), 'library')
  // not a library: endpoints, services, a store, a container with its technology (an app server)
  assert.equal(libraryRepo(lib, { services: [], endpoints: [{ key: 'e' }] }), false)
  assert.equal(libraryRepo(lib, { services: [{ key: 's' }], endpoints: [] }), false)
  assert.equal(libraryRepo(spec([ctr('render'), { ...ctr('db'), kind: 'store', role: 'database' }]), none), false)
  assert.equal(libraryRepo(spec([ctr('server', { tech: 'Meteor on Node' })]), none), false)
  assert.equal(libraryRepo(spec([ctr('web', { role: 'frontend' })]), none), false)
  assert.equal(libraryRepo(lib, null), false)
  for (const other of [spec([ctr('server', { tech: 'Meteor on Node' })])]) assert.equal(libraryParts(other, none), other)
  // the views draw what libraryParts marked; with no mark, an app's code container stays an app server
  const marked = specViews(drawn, { ref: 'main' }).find((v) => v.role === 'arch-containers').graph.nodes
  assert.deepEqual(marked.filter((n) => n.key.startsWith('ctr:')).map((n) => n.role), ['renderer', 'model', 'library'])
  const plain = specViews(lib, { ref: 'main' }).find((v) => v.role === 'arch-containers').graph.nodes
  assert.deepEqual(plain.filter((n) => n.key.startsWith('ctr:')).map((n) => n.role), ['server', 'server', 'library'])
})
