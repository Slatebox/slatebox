// Living architecture quality (dogfood on Slatebox's own repositories, 2026-12-05; DOGFOOD-ARCH-4/5/7):
//   5  with labels off a library is named from its package (never "Application", never the folder), its
//      parts are drawn with the imports between them (not 15 unconnected folder boxes), and a docs site
//      or an agent plugin is drawn from what it is, never as an empty slate or one "Assets" box
//   7  an organization overview above every repository: each repository one box that drills into its
//      System context, a line where one repository's package.json depends on another's package or its
//      plugin calls an MCP server at another's address; kept like every recipe slate
//   4  infrastructure reads as infrastructure: a compose file is a stack named by its folder, its services
//      by their own names (never "docker-compose.yml server"), one-click kits that copy one stack drawn
//      once, publish and release workflows counted in How it ships, tag filters in words, and MongoDB,
//      Docker, GitHub Actions and Caddy drawn with their own icons (Simple Icons, CC0, credited); Keycloak's
//      Simple Icons entry carries a license of its own (not CC0), so it keeps its role's public domain icon
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-living-arch-quality.test.mjs
import assert from 'node:assert/strict'
import { generateKeyPairSync, randomBytes } from 'node:crypto'
import { test } from 'node:test'
import G1 from '../enterprise/recipes/github-architecture/index.mjs'
import infra from '../enterprise/recipes/github-infrastructure/index.mjs'
import { manifest } from '../enterprise/recipes/github-architecture/manifest.mjs'
import { infraFacts } from '../enterprise/recipes/github-infrastructure/extract.mjs'
import { buildInfraModel } from '../enterprise/recipes/github-infrastructure/model.mjs'
import { BRAND_ICONS } from '../web/app/imports/api/common/architecture/brand-icons.mjs'
import { cc0, scalePath } from './architecture-brand-icons.mjs'
import { memoryCollection } from '../enterprise/server/recipes/vendors/github/store.mjs'
import { createVendor } from '../enterprise/server/recipes/vendors/github/index.mjs'
import { loadMasterKey } from '../web/app/server/metering/vault.mjs'
import { createFakeGithub } from './fakes/github-api.mjs'
import { createRecipeWorld } from './fakes/recipe-world.mjs'
import { createTestContext, memoryLedger } from './fakes/github-recipe-context.mjs'

const NOW = Date.parse('2026-12-05T22:00:00Z')

// ---- fixtures ---------------------------------------------------------------------------------

// A canvas library shaped like the engine: one package at the root that exports code, its source in
// src/ (folders that import each other) and a few one-file entry folders at the top.
const LIB = 'acme/sketchjs'
function libraryFiles() {
  const files = {
    'package.json': JSON.stringify({ name: 'sketchjs', version: '4.1.0', description: 'SketchJS: the MIT-licensed SVG canvas engine behind Acme.', main: 'dist/sketchjs.js', module: 'dist/sketchjs.mjs', exports: { '.': './dist/sketchjs.mjs', './boards': './dist/boards.mjs' }, types: 'dist/index.d.ts' }),
    'src/index.ts': "import { Slate } from './core/slate'\nimport { apply } from './operations/apply'\nexport { Slate, apply }\n",
    'boards/index.js': "export * from '../src/boards/grid'\n",
    'lines/index.js': "export * from '../src/core/line'\n",
    'shapes/index.js': "export * from '../src/shapes/catalog'\n",
    // subpath shims of the built output (the engine's root boards/, workshops/, canvas/...): build files
    'workshops/index.js': "module.exports = require('../dist/workshops.cjs')\n",
    'workshops/model.js': "module.exports = require('../dist/workshop-model.cjs')\n",
    'canvas/index.js': "module.exports = require('../dist/canvas.cjs')\n",
  }
  for (const f of ['slate', 'line', 'note', 'zoom', 'paint', 'export', 'media', 'path']) files[`src/core/${f}.ts`] = `import { keys } from '../operations/keys'\nexport const ${f} = keys\n`
  for (const f of ['apply', 'plan', 'values', 'keys', 'undo']) files[`src/operations/${f}.ts`] = `import { catalog } from '../shapes/catalog'\nexport const ${f} = catalog\n`
  for (const f of ['catalog', 'outline', 'icons']) files[`src/shapes/${f}.ts`] = `export const ${f} = []\n`
  for (const f of ['grid', 'nest', 'axis', 'still']) files[`src/boards/${f}.ts`] = `import { slate } from '../core/slate'\nexport const ${f} = slate\n`
  for (const f of ['board', 'learn', 'model', 'rules', 'samples']) files[`src/workshops/${f}.ts`] = `import { grid } from '../boards/grid'\nimport { note } from '../core/note'\nexport const ${f} = grid || note\n`
  return files
}

// A docs site (Retype) with sections of pages that link to each other.
const DOCS = 'acme/acme-docs'
const DOCS_FILES = {
  'package.json': JSON.stringify({ name: 'acme-documentation', private: true }),
  'retype.yml': 'input: .\noutput: .retype\n',
  'README.md': '# Acme documentation\n',
  'CONTRIBUTING.md': '# Contributing\n',
  'Installation/self-hosting.md': '# Self-hosting\n\nSee [the API](../Developers/api.md) and [sign-in](/Installation/sso/).\n',
  'Installation/sso.md': '# Single sign-on\n',
  'Installation/docker.md': '# Install with Docker\n',
  'Developers/api.md': '# The HTTP API\n\nStart with [self-hosting](../Installation/self-hosting.md).\n',
  'Developers/mcp.md': '---\ntitle: The MCP server\n---\nUse it from [Examples](../Examples/one.md).\n',
  'Examples/one.md': '# A first example\n',
  'Examples/two.md': '# A second example\n\n[API](/Developers/api/)\n',
}

// An agent plugin: Claude and Codex manifests, skills, commands and the MCP server it connects to.
const PLUGIN = 'acme/acme-plugin'
const PLUGIN_FILES = {
  'package.json': JSON.stringify({ name: 'acme-plugin', private: true, description: 'Build and check scripts for the plugin.' }),
  '.claude-plugin/marketplace.json': JSON.stringify({ name: 'acme', plugins: [{ name: 'acme' }] }),
  'plugin/.claude-plugin/plugin.json': JSON.stringify({ name: 'acme', displayName: 'Acme', description: 'Draw diagrams on an Acme canvas. More words here.' }),
  'plugin/.codex-plugin/plugin.json': JSON.stringify({ name: 'acme', description: 'Draw diagrams on an Acme canvas.' }),
  'plugin/.mcp.json': JSON.stringify({ mcpServers: { acme: { type: 'http', url: 'https://app.acme.dev/mcp?token=nope' } } }),
  'plugin/skills/make-flowchart/SKILL.md': '---\nname: make-flowchart\ndescription: Draw a flowchart.\n---\n# Flowchart\n',
  'plugin/skills/make-mind-map/SKILL.md': '---\nname: make-mind-map\ndescription: Draw a mind map.\n---\n',
  'plugin/commands/plan.md': '---\ndescription: Plan a project\n---\n',
  'scripts/check.mjs': "import fs from 'node:fs'\nexport const ok = fs\n",
}

// The app: a server with an API that builds on the library (web/package.json depends on sketchjs).
const APP = 'acme/acme'
const APP_FILES = {
  'package.json': JSON.stringify({ name: 'acme', private: true, workspaces: ['web'] }),
  'web/package.json': JSON.stringify({ name: 'acme-web', private: true, dependencies: { sketchjs: 'file:../../sketchjs', express: '4' }, scripts: { start: 'node server.js' } }),
  'web/server.js': "import express from 'express'\nimport { Slate } from 'sketchjs'\nconst app = express()\napp.get('/api/slates', (req, res) => res.json([Slate]))\napp.listen(3000)\n",
}

async function firstRun(repos, files) {
  const github = createFakeGithub()
  for (const repo of repos) github.addRepo(repo, { files: files[repo] })
  const { ctx } = createTestContext({ github, config: { repos, labels: false }, ledger: memoryLedger(), now: () => NOW })
  return G1.run(ctx)
}
const slateOf = (out, role, key) => out.desired.slates.find((s) => s.role === role && (key === undefined || s.key === key))
const first = (n) => n.text.split('\n')[0]
const parts = (s) => s.graph.nodes.filter((n) => n.key.startsWith('ctr:'))

// ---- 5: labels off ----------------------------------------------------------------------------

test('5: a library is named from its package, as its description spells it (never the repository folder, never "Application")', async () => {
  const out = await firstRun([LIB], { [LIB]: libraryFiles() })
  const context = slateOf(out, 'arch-context', LIB)
  assert.equal(context.name, 'System context — SketchJS')
  assert.ok(context.graph.nodes.some((n) => first(n) === 'SketchJS'), 'the system box')
  assert.ok(context.graph.nodes.some((n) => first(n) === 'Developers'), 'the people who build on it')
  assert.ok(context.graph.edges.length >= 1, 'developers import it')
  assert.ok(!JSON.stringify(out.desired.slates).match(/Sketchjs\b|Application/), 'no folder-name system, no "Application"')
})

test('5: a library\'s parts are drawn with the imports between them, not a box per top folder', async () => {
  const out = await firstRun([LIB], { [LIB]: libraryFiles() })
  const l2 = slateOf(out, 'arch-containers', LIB)
  const names = parts(l2).map(first)
  assert.ok(names.length >= 3 && names.length <= 12, names.join(', '))
  assert.ok(!names.includes('Lines') && !names.includes('Src'), `not a box per top folder: ${names.join(', ')}`)
  const inner = l2.graph.edges.filter((e) => e.from.startsWith('ctr:') && e.to.startsWith('ctr:'))
  assert.ok(inner.length >= 2, `imports between the parts: ${inner.length}`)
  assert.ok(names.includes('Public API'), 'the part holding src/index is its public API')
  assert.ok(l2.graph.edges.some((e) => e.from === 'person:developers'), 'developers import its public API')
  // (review 2026-12-05) shims that only re-export dist/ are build files, never a part named like a real one
  assert.ok(!names.some((n) => /canvas/i.test(n)), `no part made of dist shims: ${names.join(', ')}`)
  assert.equal(names.filter((n) => /^workshops\b/i.test(n)).length, 1, `one Workshops part (src/workshops), not its shim folder too: ${names.join(', ')}`)
  // every part of a library is the library: all inside its frame, no "Shipped to developers" frame beside it
  assert.ok(!l2.graph.frames.some((f) => /shipped/i.test(f.text)), l2.graph.frames.map((f) => f.text).join(', '))
  const frame = l2.graph.frames.find((f) => f.text === 'SketchJS')
  assert.ok(parts(l2).every((n) => frame.members.includes(n.key)), 'every part in the library\'s frame')
})

test('5: a docs site is drawn as its site and its sections, with the links between them, never empty', async () => {
  const out = await firstRun([DOCS], { [DOCS]: DOCS_FILES })
  const l2 = slateOf(out, 'arch-containers', DOCS)
  const names = parts(l2).map(first)
  assert.deepEqual([...names].sort(), ['Developers', 'Docs site', 'Examples', 'Installation'])
  assert.ok(l2.graph.nodes.some((n) => first(n) === 'Docs site' && n.text.includes('[Retype]')))
  assert.ok(parts(l2).filter((n) => first(n) !== 'Docs site').every((n) => n.role === 'docs'), 'sections drawn as docs')
  const by = (name) => parts(l2).find((n) => first(n) === name).key
  // (two sections that link to each other share one line with an arrow at each end)
  assert.ok(l2.graph.edges.some((e) => [e.from, e.to].sort().join() === [by('Installation'), by('Developers')].sort().join()), 'a page links to another section')
  assert.ok(l2.graph.edges.some((e) => e.from === by('Docs site') && e.to === by('Examples')), 'the site publishes its sections')
  assert.ok(!names.includes('Assets') && !names.some((n) => /contributing/i.test(n)), 'community files are not a section')
  const context = slateOf(out, 'arch-context', DOCS)
  assert.ok(context.graph.nodes.some((n) => first(n) === 'Readers'))
})

test('5: an agent plugin is drawn as its manifests, skills, commands and the MCP server it calls (its address, never a query)', async () => {
  const out = await firstRun([PLUGIN], { [PLUGIN]: PLUGIN_FILES })
  const l2 = slateOf(out, 'arch-containers', PLUGIN)
  assert.deepEqual(parts(l2).map(first).sort(), ['Claude plugin', 'Codex plugin', 'Skills', 'Slash commands'])
  assert.ok(parts(l2).find((n) => first(n) === 'Skills').text, 'skills')
  assert.ok(l2.graph.edges.length >= 4, `lines: ${l2.graph.edges.length}`)
  const context = slateOf(out, 'arch-context', PLUGIN)
  assert.ok(context.graph.nodes.some((n) => first(n) === 'Acme MCP server'), 'the MCP server it connects to')
  assert.ok(context.graph.nodes.some((n) => first(n) === 'Agent users'))
  assert.ok(!JSON.stringify(out.desired.slates).includes('token=nope'), 'an address\'s query is never kept')
})

// ---- 7: the organization overview -------------------------------------------------------------

test('7: with several repositories, an overview: one box per repository drilling into its System context, lines from package dependencies and MCP addresses', async () => {
  const repos = [APP, LIB, PLUGIN, DOCS]
  const out = await firstRun(repos, { [APP]: APP_FILES, [LIB]: libraryFiles(), [PLUGIN]: PLUGIN_FILES, [DOCS]: DOCS_FILES })
  const ov = slateOf(out, 'arch-overview', 'overview')
  assert.ok(ov, 'the overview slate')
  assert.equal(ov.name, 'Overview — acme')
  assert.equal(ov.graph.nodes.length, 4)
  for (const repo of repos) {
    const n = ov.graph.nodes.find((x) => x.key === `repo:${repo}`)
    assert.deepEqual(n.link, { slate: { role: 'arch-context', key: repo } }, `${repo} drills into its System context`)
  }
  const kinds = Object.fromEntries(ov.graph.nodes.map((n) => [n.key, n.text.split('\n')[1]]))
  assert.deepEqual(kinds, { [`repo:${APP}`]: '[Application]', [`repo:${LIB}`]: '[Library]', [`repo:${PLUGIN}`]: '[Agent plugin]', [`repo:${DOCS}`]: '[Docs site]' })
  const lines = ov.graph.edges.map((e) => `${e.from} -> ${e.to}: ${e.label}`).sort()
  assert.deepEqual(lines, [`repo:${APP} -> repo:${LIB}: builds on (npm)`, `repo:${PLUGIN} -> repo:${APP}: calls tools (MCP)`])
  assert.match(ov.notes.find((n) => n.key === 'lines').text, /web\/package\.json depends on sketchjs/)
  // each box's "N parts ›" is the slates its Containers view opens one level down (Components, Data): never a
  // part that only links to its folder on GitHub (review 2026-12-06: "slateboxjs: 6 parts" over 5 child slates)
  for (const repo of repos) {
    const l2 = slateOf(out, 'arch-containers', repo)
    const opens = new Set(l2.graph.nodes.filter((n) => ['arch-components', 'arch-data'].includes(n.link?.slate?.role)).map((n) => `${n.link.slate.role}/${n.link.slate.key}`))
    const said = ov.graph.nodes.find((x) => x.key === `repo:${repo}`).text.split('\n')[2]
    assert.equal(said, opens.size ? `${repo.split('/')[1]}: ${opens.size} part${opens.size === 1 ? '' : 's'} ›` : `${repo.split('/')[1]} ›`, `${repo}: ${l2.graph.nodes.filter((n) => n.key.startsWith('ctr:') || n.key.startsWith('store:')).length} parts drawn, ${opens.size} open a slate`)
  }
  assert.ok(repos.some((repo) => parts(slateOf(out, 'arch-containers', repo)).some((n) => !n.link?.slate)), 'the fixture has a part that opens no slate')
  // every repository's trail starts at the overview, and the overview comes after the slates it links to
  const ctx = slateOf(out, 'arch-context', LIB)
  assert.deepEqual(ctx.up, { role: 'arch-overview', key: 'overview' })
  assert.ok(ctx.notes.some((n) => n.text === 'Up: Overview: acme ›'))
  const order = out.desired.slates.map((s) => s.role)
  assert.ok(order.lastIndexOf('arch-context') < order.indexOf('arch-overview'))
  assert.ok(!out.desired.drop.includes('arch-overview/overview'))
})

test('7: one repository: no overview, and one drawn before goes', async () => {
  const out = await firstRun([LIB], { [LIB]: libraryFiles() })
  assert.equal(slateOf(out, 'arch-overview'), undefined)
  assert.ok(out.desired.drop.includes('arch-overview/overview'))
  assert.equal(slateOf(out, 'arch-context', LIB).up, undefined, 'System context stays the top')
})

test('7: the overview is a slate the recipe keeps (declared, drawn by the runner like every recipe slate, so its notes are locked to people)', async () => {
  assert.ok(manifest.outputs.some((o) => o.role === 'arch-overview'))
  let at = NOW
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const github = createFakeGithub({ now: () => at })
  github.addRepo(APP, { files: APP_FILES })
  github.addRepo(LIB, { files: libraryFiles() })
  const settings = { appId: '1', slug: 's', clientId: 'c', clientSecret: 'x', privateKey: privateKey.export({ type: 'pkcs1', format: 'pem' }), webhookSecret: 'w' }
  const vendor = createVendor({ collections: { installations: memoryCollection(), deliveries: memoryCollection(), appSettings: memoryCollection(), flows: memoryCollection() }, master: loadMasterKey({ SLATEBOX_KEY_ENCRYPTION_KEY: randomBytes(32).toString('base64') }), settings: () => settings, fetch: github.fetch, now: () => at, origin: () => 'https://app.test', later: () => {} })
  const w = createRecipeWorld({ recipes: [G1], realVendors: { github: vendor }, now: at })
  const drive = w.projects.addDrive({ ownerId: 'ana', name: 'Acme architecture' })
  await vendor.stores.installations.upsert('42', { account: 'acme', repos: [APP, LIB], allRepos: false, suspended: false })
  await vendor.stores.installations.linkUser('42', 'ana')
  const { recipe } = await w.service.create(w.person('ana'), drive, { recipeId: 'github-architecture', config: { repos: [APP, LIB], labels: false } })
  const preview = await w.service.preview(w.person('ana'), recipe.instanceId)
  const ov = preview.slates.find((s) => s.role === 'arch-overview')
  assert.ok(ov, 'the runner keeps it')
  assert.ok(ov.slate.nodes.some((n) => String(n.options.text).startsWith('SketchJS')))
  assert.ok(ov.slate.nodes.some((n) => (n.relationships?.associations || []).some((a) => a.label === 'builds on (npm)')))
})

// ---- 4: infrastructure -------------------------------------------------------------------------

const INFRA = 'acme/ops'
const INFRA_FILES = {
  'self-host/compose.yaml': 'services:\n  proxy:\n    image: caddy:2.11\n    depends_on: [app]\n  mongo:\n    image: mongo:8.0\n  app:\n    image: ghcr.io/acme/app:1.0\n    depends_on: [mongo]\n',
  'self-host/one-click/apps/casaos/docker-compose.yml': 'services:\n  acme:\n    image: ghcr.io/acme/acme:2.9.1@sha256:f5feab3e6763791a84c62c3b8f7bf3a669d403ae3673694582fc97f0df1ecab9\n',
  'self-host/one-click/apps/umbrel/acme/docker-compose.yml': 'services:\n  app_proxy:\n    environment:\n      APP_PORT: 3000\n  web:\n    image: ghcr.io/acme/acme:2.9.1\n',
  'self-host/Dockerfile': 'FROM node:22 AS node\nFROM mongo:8 AS mongo\nFROM caddy:2 AS caddy\nFROM quay.io/keycloak/keycloak:26 AS keycloak\nFROM ubuntu:24.04 AS base\n',
  '.github/workflows/npm-publish.yml': 'name: Publish to npm\non:\n  push:\n    tags: ["acme-mcp@[0-9]+.[0-9]+.[0-9]+*"]\njobs:\n  publish:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - run: npm publish --provenance\n',
  '.github/workflows/release.yml': 'name: Release\non:\n  push:\n    tags: ["v*"]\njobs:\n  release:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: softprops/action-gh-release@v2\n',
  '.github/workflows/mcp.yml': 'name: MCP registry\non: workflow_dispatch\njobs:\n  publish:\n    runs-on: ubuntu-latest\n    steps:\n      - run: ./mcp-publisher publish\n',
  '.github/workflows/deploy.yml': 'name: Deploy\non:\n  push:\n    branches: [main]\njobs:\n  ship:\n    runs-on: ubuntu-latest\n    environment: production\n    steps:\n      - run: kubectl apply -f k8s/\n',
  '.github/workflows/ci.yml': 'name: CI\non: [push]\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - run: npm test\n',
}
async function infraRun() {
  const github = createFakeGithub()
  github.addRepo(INFRA, { files: INFRA_FILES })
  const { ctx } = createTestContext({ github, config: { repos: [INFRA] }, ledger: memoryLedger(), now: () => NOW })
  return infra.run(ctx)
}

test('4: a compose file is a stack named by its folder, its services by their own names; kits that copy one stack are drawn once', async () => {
  const out = await infraRun()
  const ov = slateOf(out, 'infra-overview', INFRA)
  const texts = [...ov.graph.nodes.map((n) => n.text), ...ov.graph.frames.map((f) => f.text)]
  assert.ok(!texts.some((t) => /\.ya?ml\b|compose\.yaml|docker-compose/.test(t)), `no box or frame named after a file: ${texts.filter((t) => /ya?ml/.test(t)).join(' | ')}`)
  const frames = ov.graph.frames.map((f) => f.text)
  assert.ok(frames.includes('Self-host stack'), frames.join(', '))
  assert.equal(frames.filter((t) => /CasaOS|Umbrel/.test(t)).length, 1, 'the two kits are one stack')
  assert.ok(frames.includes('CasaOS, Umbrel stacks'))
  assert.ok(frames.includes('Self-host image'), 'the one-container image and what it bundles')
  const stack = ov.graph.frames.find((f) => f.text === 'Self-host stack')
  const names = stack.members.map((k) => first(ov.graph.nodes.find((n) => n.key === k)))
  assert.deepEqual(names.sort(), ['App', 'MongoDB', 'Proxy'])
  assert.ok(ov.graph.edges.some((e) => e.from.endsWith('#proxy') && e.to.endsWith('#app')), 'the proxy calls the app')
  assert.ok(ov.notes.some((n) => /the same images in .*casaos.*umbrel/.test(n.text)), 'the legend names every kit folder')
})

test('4: MongoDB, Caddy, Docker and GitHub Actions are drawn with their own icons, credited; Keycloak (not CC0) keeps its role icon', async () => {
  const out = await infraRun()
  const ov = slateOf(out, 'infra-overview', INFRA)
  const brand = (name) => ov.graph.nodes.find((n) => first(n) === name && n.icon?.brand)?.icon.brand
  assert.equal(brand('MongoDB'), 'mongodb')
  assert.equal(brand('Proxy'), 'caddy')
  // Simple Icons lists Keycloak's icon under the Linux Foundation's trademark terms, not CC0: never drawn
  assert.equal(brand('Keycloak'), undefined)
  assert.ok(ov.graph.nodes.find((n) => first(n) === 'Keycloak')?.icon?.d, 'Keycloak keeps its role icon')
  assert.match(ov.notes.find((n) => n.key === 'icons').text, /Caddy, MongoDB icons from Simple Icons \(CC0 1\.0\); each is its owner's trademark\./)
  assert.ok(!/Keycloak/.test(ov.notes.find((n) => n.key === 'icons').text), 'no CC0 credit for an icon that is not CC0')
  const ships = slateOf(out, 'infra-deploys', INFRA)
  assert.ok(ships.graph.nodes.filter((n) => n.key.endsWith('#on')).every((n) => n.icon?.brand === 'githubactions'), 'each workflow by the GitHub Actions icon')
  assert.match(ships.notes.find((n) => n.key === 'icons').text, /GitHub Actions/)
  // the icons: Simple Icons' own paths, scaled to the 100-unit box (never redrawn)
  for (const k of ['mongodb', 'docker', 'githubactions', 'caddy']) {
    assert.ok(BRAND_ICONS[k]?.d && BRAND_ICONS[k].license === 'CC0-1.0' && /simpleicons\.org/.test(BRAND_ICONS[k].credit.url), k)
  }
  assert.equal(BRAND_ICONS.keycloak, undefined, 'no icon Simple Icons gives under a license of its own')
  assert.equal(cc0({ title: 'Keycloak', license: { type: 'custom', url: 'https://www.linuxfoundation.org/legal/trademark-usage' } }), false)
  assert.equal(cc0({ title: 'Caddy' }), true)
  assert.equal(scalePath('M12 0a12 12 0 1 0 0 24A12 12 0 0 0 12 0z', 100 / 24), 'M50 0a50 50 0 1 0 0 100A50 50 0 0 0 50 0z')
  assert.equal(scalePath('M1 1a1.5 1.5 0 01-1.5 1.5', 2), 'M2 2a3 3 0 0 1-3 3')
})

test('4: How it ships counts publish and release workflows, names where they publish, and says tag filters in words', async () => {
  const out = await infraRun()
  const ov = slateOf(out, 'infra-overview', INFRA)
  assert.equal(ov.notes.find((n) => n.key === 'deploys').text, 'How it ships: 1 deploy and 3 publish workflows ›')
  const ships = slateOf(out, 'infra-deploys', INFRA)
  const text = (k) => ships.graph.nodes.find((n) => n.key === k)?.text
  assert.equal(text('publish:npm'), 'npm registry\npublished to')
  assert.equal(text('publish:github-release'), 'GitHub Releases\npublished to')
  assert.equal(text('publish:mcp-registry'), 'MCP Registry\npublished to')
  assert.equal(text(`wf:${INFRA}:.github/workflows/npm-publish.yml#on`), 'Publish to npm\nOn push of a acme-mcp@… version tag')
  assert.equal(text(`wf:${INFRA}:.github/workflows/release.yml#on`), 'Release\nOn push of a v… tag')
  assert.ok(!ships.graph.nodes.some((n) => /\[0-9\]/.test(n.text)), 'no raw tag pattern')
  assert.ok(!ships.graph.frames.some((f) => /\.ya?ml$/.test(f.text)), 'workflows by name, not file')
  assert.ok(!ships.graph.nodes.some((n) => /^CI\b/.test(n.text)), 'a workflow that only tests does not ship')
})

test('4: the model keeps one stack per kit set and a service per compose service (never the file as a server)', () => {
  const facts = Object.fromEntries(Object.entries(INFRA_FILES).map(([p, t]) => [p, infraFacts(p, t)]).filter(([, f]) => Object.keys(f).length))
  const m = buildInfraModel({ repo: INFRA, sha: 'abc', facts })
  const stacks = m.resources.filter((r) => r.kind === 'stack')
  assert.deepEqual(stacks.map((s) => s.name).sort(), ['CasaOS, Umbrel stacks', 'Self-host image', 'Self-host stack'])
  assert.ok(!m.resources.some((r) => r.kind === 'server' && /\.ya?ml$/.test(r.name)))
  assert.deepEqual(m.resources.filter((r) => r.stack === 'compose:acme/ops:self-host/compose.yaml').map((r) => [r.name, r.kind]).sort(), [['App', 'service'], ['MongoDB', 'database'], ['Proxy', 'service']])
})
