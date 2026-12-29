// A part of the architecture one level deeper, only on request (Living architecture redesign S9, owner
// 2026-12-01: "L4 only on request"): architecture.drill (MCP, API, CLI and chat: one action of the
// registry, the same Run now path the recipe's card uses) draws one part's Modules view: at most 12
// boxes, each linking to its folder on GitHub (never to a file diagram), a breadcrumb up to the part's
// Components view, which now links to it; later runs keep it.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/architecture-drill.test.mjs
import assert from 'node:assert/strict'
import { generateKeyPairSync, randomBytes } from 'node:crypto'
import { test } from 'node:test'
import G1 from '../enterprise/recipes/github-architecture/index.mjs'
import { MODULE_LIMITS, specViews, VIEW_ROLES } from '../enterprise/recipes/github-architecture/views.mjs'
import { recipeActions } from '../enterprise/server/recipes/actions.mjs'
import { FLOW_LIMITS } from '../web/app/imports/api/common/architecture/flows.mjs'
import { buildModel, scanFiles } from '../web/app/imports/api/common/architecture/model.mjs'
import { humanize, rulesSpec } from '../web/app/imports/api/common/architecture/rules.mjs'
import { FILES, REPO } from '../web/app/imports/api/common/architecture/fixtures/acme-monorepo.mjs'
import { memoryCollection } from '../enterprise/server/recipes/vendors/github/store.mjs'
import { createVendor } from '../enterprise/server/recipes/vendors/github/index.mjs'
import { loadMasterKey } from '../web/app/server/metering/vault.mjs'
import { createFakeGithub } from './fakes/github-api.mjs'
import { createRecipeWorld } from './fakes/recipe-world.mjs'

// One part with 15 folders and two files of its own: 16 groups, so 11 boxes and "+5 more folders".
function oneBigPart() {
  const folders = Array.from({ length: 15 }, (_, k) => `f${String(k).padStart(2, '0')}`)
  const files = ['src/app/main.js', 'src/app/boot.js', ...folders.flatMap((f) => [`src/app/${f}/a.js`, `src/app/${f}/b.js`]), 'src/other/x.js']
  const fileEdges = folders.map((f, k) => ({ from: `src/app/${f}/a.js`, to: `src/app/${folders[(k + 1) % folders.length]}/a.js` }))
  fileEdges.push({ from: 'src/app/main.js', to: 'src/app/f00/a.js' })
  const part = (name, owns) => ({ key: `cmp:r/app:app:${name.toLowerCase()}`, kind: 'component', name, parent: 'ctr:r/app:app', owns, purpose: `The ${name} part.`, files: 2, role: 'service' })
  const others = ['Billing', 'Accounts', 'Search', 'Teams'].map((n) => part(n, [`src/${n.toLowerCase()}/**`]))
  const spec = {
    version: 1, repo: 'r/app', sha: 'a'.repeat(40),
    elements: [
      { key: 'sys:r/app', kind: 'system', name: 'App', purpose: 'An app.' },
      { key: 'ctr:r/app:app', kind: 'container', name: 'App server', parent: 'sys:r/app', owns: ['src/**'], purpose: 'Serves it.', tech: 'Node', role: 'service' },
      part('Core', ['src/app/**']), ...others,
    ],
    flows: [],
    views: { context: ['sys:r/app'], containers: ['ctr:r/app:app'], components: { 'ctr:r/app:app': ['cmp:r/app:app:core', ...others.map((o) => o.key)] } },
    legend: [],
  }
  return { spec, files, fileEdges }
}

test('a drilled part: one Modules view of at most 12 boxes, each linking to its folder, a breadcrumb up, linked from its box', () => {
  const { spec, files, fileEdges } = oneBigPart()
  const key = 'cmp:r/app:app:core'
  const plain = specViews(spec, { ref: 'main' })
  assert.ok(!plain.some((v) => v.role === VIEW_ROLES.modules), 'not drawn unless asked for')
  const views = specViews(spec, { ref: 'main', drills: [key], files, fileEdges })
  const at = views.findIndex((v) => v.role === VIEW_ROLES.modules)
  const l4 = views[at]
  assert.equal(l4.key, key)
  assert.ok(at < views.findIndex((v) => v.role === VIEW_ROLES.components), 'made before the Components view that links to it')
  assert.equal(l4.graph.nodes.length, MODULE_LIMITS.boxes)
  assert.ok(l4.graph.nodes.some((n) => n.text === '+5 more folders'), 'the smallest folders together')
  assert.ok(l4.graph.nodes.some((n) => n.text === 'Core'), 'the part\'s own files as one box, named in plain words')
  for (const n of l4.graph.nodes) {
    assert.match(n.link.url, /^https:\/\/github\.com\/r\/app\/tree\/main\/src\/app(\/f\d\d)?$/, `${n.text} links to its folder`)
    assert.notEqual(n.shape, 'rectangle')
    assert.ok(n.icon)
  }
  assert.ok(l4.graph.edges.length > 0 && l4.graph.edges.length <= FLOW_LIMITS.lines)
  assert.ok(l4.graph.edges.every((e) => e.label === 'uses'))
  // breadcrumb: System context › Containers › Up: the part's Components view
  const up = l4.notes.find((n) => n.key === 'crumb:2')
  assert.equal(up.text, 'Up: Components: App server ›')
  assert.deepEqual(up.link, { slate: { role: VIEW_ROLES.components, key: 'ctr:r/app:app' } })
  // the part's box on the Components view drills to it
  const l3 = views.find((v) => v.role === VIEW_ROLES.components)
  const box = l3.graph.nodes.find((n) => n.key === key)
  assert.deepEqual(box.link, { slate: { role: VIEW_ROLES.modules, key } })
  assert.equal(box.text, `Core\n${MODULE_LIMITS.boxes} modules ›`, 'says how many modules it opens, as a container says its components')
  assert.ok(l3.graph.nodes.filter((n) => n.key !== key && n.key.startsWith('cmp:')).every((n) => n.link?.url), 'the others still link to GitHub')
})

test('architecture.drill is one registry action (MCP tool, HTTP route, CLI and chat through exec) on the Run now path', async () => {
  const calls = []
  const fake = { drillArchitecture: async (...args) => { calls.push(args); return { runId: 'r1', state: 'queued' } } }
  const action = recipeActions(() => fake).find((a) => a.id === 'architecture.drill')
  assert.ok(action, 'defined')
  assert.equal(action.tool.name, 'architecture_drill')
  assert.equal(action.scope, 'recipes:run')
  assert.deepEqual(action.mounts.http, { method: 'POST', path: '/recipes/{instanceId}/architecture/drill', operationId: 'drillArchitecture' })
  assert.deepEqual(action.principals, ['person', 'agent'])
  const principal = { userId: 'ana' }
  const answer = await action.handler(principal, { instanceId: 'i1', component: 'cmp:acme/platform:api:billing' }, { mayChange: async () => {} })
  assert.deepEqual(answer, { status: 200, body: { runId: 'r1', state: 'queued' } })
  // the same call the app's own button makes
  assert.deepEqual(calls, [[principal, 'i1', { component: 'cmp:acme/platform:api:billing', reason: undefined }]])
})

// ─── Through the recipes runtime, over a fake GitHub ──────────────────────────────────────────

const BIG = { ...FILES, 'packages/api/src/db.ts': 'export const db = 1\n' }
for (const area of ['billing', 'accounts', 'boards', 'search', 'files', 'teams'])
  for (let i = 0; i < 4; i += 1) BIG[`packages/api/src/${area}/${area}${i}.ts`] = `import { db } from '../db'\n${i ? `import './${area}0'\n` : ''}export const x${i} = 1\n`
// folders inside areas, so some part spans folders of its own
for (const sub of ['invoices', 'refunds']) for (let i = 0; i < 3; i += 1) BIG[`packages/api/src/billing/${sub}/${sub}${i}.ts`] = `import '../billing0'\nexport const y${i} = 1\n`

test('through the recipe: architecture.drill draws the Modules view on its run; the next runs keep it, linked both ways', async () => {
  let at = Date.UTC(2026, 11, 1, 12)
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const github = createFakeGithub({ now: () => at })
  github.addRepo(REPO, { files: BIG })
  const collections = { installations: memoryCollection(), deliveries: memoryCollection(), appSettings: memoryCollection(), flows: memoryCollection() }
  const settings = { appId: '123', slug: 'slatebox', clientId: 'Iv1.abc', clientSecret: 'cs_test', privateKey: privateKey.export({ type: 'pkcs1', format: 'pem' }), webhookSecret: 'whsec_x' }
  const vendor = createVendor({ collections, master: loadMasterKey({ SLATEBOX_KEY_ENCRYPTION_KEY: randomBytes(32).toString('base64') }), settings: () => settings, fetch: github.fetch, now: () => at, origin: () => 'https://app.test', later: () => {} })
  const w = createRecipeWorld({ recipes: [G1], realVendors: { github: vendor }, now: at })
  const ana = w.person('ana')
  const drive = w.projects.addDrive({ ownerId: 'ana', name: 'Platform architecture' })
  await vendor.stores.installations.upsert('42', { account: 'acme', repos: [REPO], allRepos: false, suspended: false })
  await vendor.stores.installations.linkUser('42', 'ana')
  const { recipe } = await w.service.create(ana, drive, { recipeId: 'github-architecture', config: { repos: [REPO], labels: false } })
  await w.service.activate(ana, recipe.instanceId)
  const [first] = await w.drain()
  assert.equal(first.state, 'done')
  // the part to drill: the API's billing, as the spec names it (labels off: the rules' spec)
  const scanned = scanFiles(Object.entries(BIG))
  const spec = rulesSpec(buildModel({ repo: REPO, sha: 'x', facts: scanned.facts, context: scanned.context }), { context: scanned.context })
  // the part spanning the most folders (its files' folders below its own)
  const dirsOf = (e) => new Set(Object.keys(scanned.facts).filter((f) => e.owns.some((g) => f === g || f.startsWith(`${g.replace(/\/\*\*$/, '')}/`))).map((f) => f.split('/').slice(0, -1).join('/')))
  const billing = spec.elements.filter((e) => e.kind === 'component').sort((x, y) => dirsOf(y).size - dirsOf(x).size || (x.key < y.key ? -1 : 1))[0]
  assert.ok(billing && dirsOf(billing).size >= 2, JSON.stringify(spec.elements.filter((e) => e.kind === 'component').map((e) => [e.key, [...dirsOf(e)]])))
  // a key that is not a part is refused before any run
  await assert.rejects(w.service.drillArchitecture(ana, recipe.instanceId, { component: 'ctr:acme/platform:api' }), (e) => e.code === 'bad_payload')
  const instance = async () => w.store.instances.findOne({ _id: recipe.instanceId })
  for (const roleKey of Object.keys((await instance()).slateMap)) w.slates.keepAll((await instance()).slateMap[roleKey])
  at += 60_000
  w.advance(60_000)
  await w.service.drillArchitecture(ana, recipe.instanceId, { component: billing.key })
  const [drilled] = await w.drain()
  assert.equal(drilled.state, 'done')
  const roleKey = `arch-modules/${billing.key}`
  const id = (await instance()).slateMap[roleKey]
  assert.ok(id, 'the Modules view is made')
  w.slates.keepAll(id)
  const slate = w.projects.slates.get(id)
  const texts = slate.nodes.map((n) => String(n.options.text || ''))
  // a box per folder below the part's own (and one for its own files), each named in plain words (never
  // the folder's path) with what it holds on its second line, linking to that folder
  const folders = [...dirsOf(billing)].sort()
  const root = folders.reduce((a, d) => (d.length < a.length ? d : a))
  const subs = [...new Set(folders.filter((d) => d !== root).map((d) => d.slice(root.length + 1).split('/')[0]))]
  assert.ok(subs.length >= 1, JSON.stringify(folders))
  for (const t of subs) assert.ok(texts.some((x) => x.split('\n')[0] === humanize(t)), `${t} box: ${JSON.stringify(texts)}`)
  assert.ok(texts.some((x) => x === 'Routes\nroutes: /invoices'), 'a concept says what it holds')
  const linkOf = (s, text) => {
    const node = s.nodes.find((n) => String(n.options.text || '').startsWith(text))
    const link = node?.options?.link
    return typeof link === 'string' ? link : link?.data ?? link?.url ?? null
  }
  assert.equal(linkOf(slate, humanize(subs[0])), `https://github.com/${REPO}/tree/main/${root}/${subs[0]}`)
  // the Components view's change (the part's box now drills down) is a suggestion on a kept slate: kept
  const componentsId = (await instance()).slateMap[`arch-components/${billing.parent}`]
  w.slates.keepAll(componentsId)
  const components = w.projects.slates.get(componentsId)
  // Up is the legend card's last line (one note since 2026-12-02), and the card's link
  const card = slate.nodes.find((n) => /\nUp: Components:[^\n]*›$/.test(String(n.options.text || '')))
  assert.ok(card, 'the card ends in Up: Components: … ›')
  const cardLink = typeof card.options.link === 'string' ? card.options.link : card.options.link?.data ?? card.options.link?.url
  assert.equal(cardLink, `https://app.test/canvas/${components.shareId}`)
  assert.equal(linkOf(components, billing.name), `https://app.test/canvas/${slate.shareId}`, 'the part\'s box drills to it')
  assert.ok(components.nodes.some((n) => new RegExp(`^${billing.name}\\n\\d+ modules? ›$`).test(String(n.options.text || ''))))
  // a later run keeps it
  at += 60_000
  w.advance(60_000)
  await w.service.runNow(ana, recipe.instanceId)
  const [again] = await w.drain()
  assert.ok(['done', 'skipped'].includes(again.state))
  assert.equal((await instance()).slateMap[roleKey], id)
  assert.deepEqual((await instance()).cursor.drills, [billing.key])
})
