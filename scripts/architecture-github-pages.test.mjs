// Living architecture's diagrams, browsable on GitHub (owner 2026-12-02: "linked mermaid diagrams,
// that presumably a user could browse directly in github"): the Diagrams as code companion keeps a
// Markdown page per view beside the .mmd files (README.md first, then containers.md,
// components/<part>.md at any depth, data.md, api.md), each with the view's Mermaid in a block GitHub
// draws, "Up:" to the page above, "Drill into" the pages inside, a line per part and "Open the live
// slate". Checked here:
//   the plan: every page there is a view for, every relative link resolves to a kept file, every
//   child page is linked from its parent and leads back up to README.md; a part inside a part (L4)
//   gets its page under its parent's; names that look like Markdown stay plain words
//   the diagrams: every page's mermaid block is read by Mermaid itself (scripts/mermaid-oracle.mjs)
//   end to end (the recipes runtime, the recorded GitHub): the companion's pull request carries the
//   pages, every link in them resolves on the branch, every diagram parses
//   stale files: a file the companion kept and no longer keeps is taken out of the branch at once,
//   in a full run refreshCompanions starts, also when a later run names only some slates
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/architecture-github-pages.test.mjs
import assert from 'node:assert/strict'
import { generateKeyPairSync, randomBytes } from 'node:crypto'
import { posix } from 'node:path'
import { test } from 'node:test'
import G1 from '../enterprise/recipes/github-architecture/index.mjs'
import G3 from '../enterprise/recipes/github-mermaid-sync/index.mjs'
import { DIAGRAM_LINE, pageMermaid, pagesFor, relativeLink, renderPage } from '../enterprise/recipes/github-mermaid-sync/pages.mjs'
import { companionFiles, followedFor } from '../enterprise/server/recipes/companions.mjs'
import { FILES, REPO } from '../web/app/imports/api/common/architecture/fixtures/acme-monorepo.mjs'
import { canonicalBody, writeCanonical } from '../web/app/imports/api/common/mermaid/canonical.mjs'
import { memoryCollection } from '../enterprise/server/recipes/vendors/github/store.mjs'
import { createVendor } from '../enterprise/server/recipes/vendors/github/index.mjs'
import { loadMasterKey } from '../web/app/server/metering/vault.mjs'
import { createFakeGithub } from './fakes/github-api.mjs'
import { createRecipeWorld } from './fakes/recipe-world.mjs'
import { mermaidAccepts } from './mermaid-oracle.mjs'

const DIR = 'docs/architecture/'
const BRANCH = 'slatebox/architecture'

// A spec three levels deep: the system, two containers with components, and a component (Boards)
// whose own parts have a slate of their own (L4), plus names that look like Markdown.
function deepSpec() {
  const el = (key, kind, name, purpose, more = {}) => ({ key, kind, name, purpose, ...more })
  const elements = [
    el('sys', 'system', 'Acme *platform*', 'Runs the shop'),
    el('p:buyer', 'person', 'Buyer', 'Buys things'),
    el('x:stripe', 'external', 'Stripe', 'Takes payments'),
    el('ctr:web', 'container', 'Web app', 'What people use', { tech: 'React', parent: 'sys' }),
    el('ctr:api', 'container', 'API [v2] | server', 'Answers the web app', { tech: 'Node', parent: 'sys' }),
    el('ctr:worker', 'container', 'Worker', 'Runs jobs', { parent: 'sys' }),
    el('st:db', 'store', 'Postgres', 'Keeps orders'),
    el('cmp:boards', 'component', 'Boards', 'Draws boards', { parent: 'ctr:web' }),
    el('cmp:chat', 'component', 'Chat', 'Talks', { parent: 'ctr:web' }),
    el('cmp:orders', 'component', 'Orders', 'Keeps orders', { parent: 'ctr:api' }),
    el('cmp:pay', 'component', 'Payments', 'Charges cards', { parent: 'ctr:api' }),
    el('cmp:boards:canvas', 'component', 'Canvas', 'The drawing surface', { parent: 'cmp:boards' }),
    el('cmp:boards:lines', 'component', 'Lines', 'Routes connectors', { parent: 'cmp:boards' }),
  ]
  return {
    repo: REPO, sha: 'abcdef1234567',
    elements,
    views: { context: ['p:buyer', 'sys', 'x:stripe'], containers: ['ctr:web', 'ctr:api', 'ctr:worker'], components: { 'ctr:web': ['cmp:boards', 'cmp:chat'], 'ctr:api': ['cmp:orders', 'cmp:pay'], 'cmp:boards': ['cmp:boards:canvas', 'cmp:boards:lines'] } },
    flows: [],
  }
}
const deepSlateMap = () => ({
  [`arch-context/${REPO}`]: 's-ctx', [`arch-containers/${REPO}`]: 's-ctr', [`arch-data/${REPO}`]: 's-data', [`api/${REPO}`]: 's-api',
  'arch-components/ctr:web': 's-web', 'arch-components/ctr:api': 's-api2', 'arch-components/cmp:boards': 's-boards',
})
const shareIdOf = (slateMap) => new Map(Object.values(slateMap).map((id) => [id, `sh${id.replace(/[^a-z0-9]/gi, '')}`]))

/** The links a Markdown text holds: [text](target). */
const linksOf = (text) => [...text.matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1])
const resolve = (from, link) => posix.normalize(posix.join(posix.dirname(from), decodeURIComponent(link)))
const blocksOf = (text) => [...text.matchAll(/```mermaid\n([\s\S]*?)\n```/g)].map((m) => m[1])

test('the plan: a page per view, any depth; every link resolves; every child page is linked and leads back up', () => {
  const spec = deepSpec()
  const slateMap = deepSlateMap()
  const followed = followedFor({ repo: REPO, slateMap, shareIdOf: shareIdOf(slateMap), spec })
  // a part inside a part (Boards, L4) follows the containers' components and the API surface
  assert.deepEqual(followed.map((f) => [f.role, f.file.slice(DIR.length), f.key ?? null]), [
    ['arch-context', 'c4/context/platform.mmd', null],
    ['arch-containers', 'c4/containers/platform.mmd', null],
    ['arch-data', 'c4/data/platform.mmd', null],
    ['arch-components', 'c4/components/web-app.mmd', 'ctr:web'],
    ['arch-components', 'c4/components/api-v2-server.mmd', 'ctr:api'],
    ['api', 'api.mmd', null],
    ['arch-components', 'c4/components/boards.mmd', 'cmp:boards'],
  ])
  const documents = [{ file: `${DIR}SPEC.md`, text: '# x\n' }]
  const pages = pagesFor({ spec, followed, slateUrl: (shareId) => `https://app.test/canvas/${shareId}`, documents })
  const files = pages.map((p) => p.file.slice(DIR.length))
  assert.deepEqual(files, ['README.md', 'containers.md', 'data.md', 'api.md', 'components/web-app.md', 'components/api-v2-server.md', 'components/boards.md'])
  assert.deepEqual(pages.map((p) => p.diagram), [followed[0], followed[1], followed[2], followed[5], followed[3], followed[4], followed[6]].map((f) => f.file), 'each page draws its own view')
  const kept = new Set(companionFiles({ followed, documents, pages }))
  for (const page of pages) {
    assert.equal(page.text.split(DIAGRAM_LINE).length, 2, `${page.file}: one place for its diagram`)
    for (const link of linksOf(page.text).filter((l) => !/^https?:/.test(l))) assert.ok(kept.has(resolve(page.file, link)), `${page.file} links ${link}, a file the companion keeps`)
    assert.match(page.text, /\[Open the live slate\]\(https:\/\/app\.test\/canvas\/sh/, `${page.file} opens its live slate`)
  }
  const byFile = new Map(pages.map((p) => [p.file, p]))
  const upOf = (page) => {
    const m = page.text.match(/^Up: \[[^\]]*\]\(([^)]+)\)/m)
    return m ? resolve(page.file, m[1]) : null
  }
  assert.equal(upOf(pages[0]), null, 'README.md is the top')
  for (const page of pages.slice(1)) {
    // Up leads back to README.md, and the page above lists this one under "Drill into"
    let at = page
    for (let hops = 0; at.file !== `${DIR}README.md`; hops += 1) {
      assert.ok(hops < 6)
      const up = upOf(at)
      assert.ok(byFile.has(up), `${at.file}: Up resolves`)
      const drill = byFile.get(up).text.split('## Drill into')[1] || ''
      assert.ok(linksOf(drill).some((l) => resolve(up, l) === at.file), `${up} drills into ${at.file}`)
      at = byFile.get(up)
    }
  }
  assert.equal(upOf(byFile.get(`${DIR}components/boards.md`)), `${DIR}components/web-app.md`, 'an L4 page hangs from its parent\'s Components')
  assert.match(byFile.get(`${DIR}components/boards.md`).text, /^Path: \[Acme \\\*platform\\\*\]\(\.\.\/README\.md\) › \[Containers\]\(\.\.\/containers\.md\) › \[Web app\]\(web-app\.md\) › Boards$/m, 'the path from the top')
  assert.doesNotMatch(byFile.get(`${DIR}containers.md`).text, /^Path:/m, 'one level down, Up is the path')
  // a line per part; names stay plain words; the parts with a page of their own under Drill into
  const ctr = byFile.get(`${DIR}containers.md`).text
  assert.match(ctr, /- \*\*Web app\*\* \(React\): What people use\./)
  assert.match(ctr, /- \*\*API \\\[v2\\\] \\\| server\*\* \(Node\): Answers the web app\./)
  assert.match(ctr, /- \*\*Worker\*\*: Runs jobs\./)
  assert.deepEqual(linksOf(ctr.split('## Drill into')[1]), ['components/web-app.md', 'components/api-v2-server.md'], 'Worker has no page of its own')
  assert.match(byFile.get(`${DIR}README.md`).text, /\[SPEC\.md\]\(SPEC\.md\)/, 'README.md leads to the architecture in words')
  assert.match(byFile.get(`${DIR}data.md`).text, /\*\*Postgres\*\*: Keeps orders\./)
  // no live slate without the app's address; no pages without a System context or a spec
  assert.ok(!pagesFor({ spec, followed }).some((p) => /Open the live slate/.test(p.text)))
  assert.deepEqual(pagesFor({ spec, followed: followed.slice(1) }), [])
  assert.deepEqual(pagesFor({ spec: null, followed }), [])
  // the same spec makes the same pages (a push that changes nothing writes nothing)
  assert.deepEqual(pagesFor({ spec: deepSpec(), followed, slateUrl: (s) => `https://app.test/canvas/${s}`, documents }), pages)
})

test('relative links: across folders, encoded, from any page', () => {
  assert.equal(relativeLink('docs/architecture/README.md', 'docs/architecture/components/a b.md'), 'components/a%20b.md')
  assert.equal(relativeLink('docs/architecture/components/x.md', 'docs/architecture/README.md'), '../README.md')
  assert.equal(relativeLink('docs/architecture/components/x.md', 'docs/architecture/components/y.md'), 'y.md')
  assert.equal(relativeLink('README.md', 'components/y.md'), 'components/y.md')
})

test('the diagrams: each page\'s mermaid block is read by Mermaid itself; no header, no click links', async () => {
  const graph = {
    frames: [{ id: 'f1', text: 'Web "app" [edge]', parent: null }],
    nodes: [
      { id: 'a', text: 'Boards | canvas', shape: 'rectangle', frame: 'f1', link: 'https://app.test/canvas/x y' },
      { id: 'b', text: 'end', shape: 'roundedrectangle', frame: null },
      { id: 'c', text: 'Größe #1 <b>bold</b> `code`', shape: 'hexagon', frame: null },
      { id: 'd', text: 'graph TD; click a', shape: 'diamond', frame: null },
    ],
    edges: [{ from: 'a', to: 'b', arrow: 'end', stroke: 'normal', label: 'reads "it" | writes' }, { from: 'b', to: 'c', arrow: 'none', stroke: 'dotted', label: '' }, { from: 'c', to: 'd', arrow: 'both', stroke: 'thick', label: 'end' }],
  }
  const file = writeCanonical(graph, { shareId: 'abc', revision: 3 }).text
  const pages = pagesFor({ spec: deepSpec(), followed: followedFor({ repo: REPO, slateMap: deepSlateMap(), shareIdOf: shareIdOf(deepSlateMap()), spec: deepSpec() }) })
  for (const page of pages) {
    const text = renderPage(page, file)
    const [block, ...more] = blocksOf(text)
    assert.equal(more.length, 0, `${page.file}: one diagram`)
    assert.equal(block, canonicalBody(graph).split('\n').filter((l) => !/^\s*click /.test(l)).join('\n'))
    assert.doesNotMatch(block, /^%% slatebox:|^\s*click /m)
    await mermaidAccepts(block)
  }
  assert.match(renderPage(pages[0], ''), /no notes yet/, 'a view with no notes says so, and keeps its links')
  assert.equal(pageMermaid('%% slatebox:a rev:1 hash:0123456789abcdef\nflowchart LR\n  a --> b\n  click a "x" _blank\n'), 'flowchart LR\n  a --> b')
})

// ─── end to end: the recipes runtime and the recorded GitHub ─────────────────────────────────────

// the sample monorepo, with code enough for the API to have its components
const BIG = { ...FILES, 'packages/api/src/db.ts': 'export const db = 1\n' }
for (const area of ['billing', 'accounts', 'boards', 'search', 'files', 'teams'])
  for (let i = 0; i < 4; i += 1) BIG[`packages/api/src/${area}/${area}${i}.ts`] = `import { db } from '../db'\n${i ? `import './${area}0'\n` : ''}export const x${i} = 1\n`

async function keptInRepo() {
  let at = Date.UTC(2026, 11, 2, 12)
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const github = createFakeGithub({ now: () => at })
  github.addRepo(REPO, { files: { ...BIG, 'docs/architecture/modules.mmd': 'flowchart LR\n  a --> b\n' } })
  const collections = { installations: memoryCollection(), deliveries: memoryCollection(), appSettings: memoryCollection(), flows: memoryCollection() }
  const settings = { appId: '123', slug: 'slatebox', clientId: 'Iv1.abc', clientSecret: 'cs_test', privateKey: privateKey.export({ type: 'pkcs1', format: 'pem' }), webhookSecret: 'whsec_x' }
  const vendor = createVendor({ collections, master: loadMasterKey({ SLATEBOX_KEY_ENCRYPTION_KEY: randomBytes(32).toString('base64') }), settings: () => settings, fetch: github.fetch, now: () => at, origin: () => 'https://app.test', later: () => {} })
  const w = createRecipeWorld({ recipes: [G1, G3], realVendors: { github: vendor }, now: at })
  const ana = w.person('ana')
  const drive = w.projects.addDrive({ ownerId: 'ana', name: 'Platform architecture' })
  await vendor.stores.installations.upsert('42', { account: 'acme', repos: [REPO], allRepos: false, suspended: false })
  await vendor.stores.installations.linkUser('42', 'ana')
  const { recipe } = await w.service.create(ana, drive, { recipeId: 'github-architecture', config: { repos: [REPO], labels: false, keepInRepo: true } })
  await w.service.activate(ana, recipe.instanceId)
  const [built] = await w.drain()
  assert.equal(built.state, 'done', JSON.stringify(built?.run?.log || built))
  const arch = await w.store.instances.findOne({ _id: recipe.instanceId })
  for (const [role, slateId] of Object.entries(arch.slateMap)) if (role !== 'status') w.slates.keepAll(slateId)
  await w.service.update(ana, recipe.instanceId, { applyMode: 'auto' })
  await w.drain()
  const repo = () => github.repos.get(REPO)
  const branchFiles = () => repo().commits.get(repo().branches.get(BRANCH))?.files ?? new Map()
  const companion = async () => (await w.store.instances.find({ companionOf: recipe.instanceId }).toArray())[0]
  const tick = (ms) => { at += ms; w.advance(ms) }
  return { w, ana, recipe, repo, branchFiles, companion, tick }
}

test('end to end: the pull request carries a page per view; every link resolves on the branch; every diagram parses', async () => {
  const { branchFiles, companion, repo } = await keptInRepo()
  const c = await companion()
  assert.equal(c.state, 'active')
  const files = branchFiles()
  const pages = c.config.pages
  assert.ok(pages.length >= 3, `pages: ${pages.map((p) => p.file)}`)
  assert.equal(pages[0].file, `${DIR}README.md`)
  assert.ok(pages.some((p) => p.file.startsWith(`${DIR}components/`)), 'a part\'s Components page')
  for (const page of pages) {
    const text = files.get(page.file)
    assert.ok(text, `${page.file} is on ${BRANCH}`)
    assert.ok(!text.includes(DIAGRAM_LINE))
    for (const link of linksOf(text).filter((l) => !/^https?:/.test(l))) assert.ok(files.has(resolve(page.file, link)), `${page.file} links ${link}, on the branch`)
    for (const block of blocksOf(text)) await mermaidAccepts(block)
    // the page draws what its .mmd file holds
    const mmd = files.get(page.diagram)
    if (mmd) assert.equal(blocksOf(text)[0], pageMermaid(mmd), `${page.file} and ${page.diagram} agree`)
  }
  assert.ok(blocksOf(files.get(`${DIR}README.md`)).length === 1, 'README.md draws the System context')
  assert.match([...repo().pulls.values()][0].body, /Browse them on GitHub from `docs\/architecture\/README\.md`/)
})

test('stale files: a file the companion no longer keeps is taken out at once, in a full run, also when later runs name only some slates', async () => {
  const { w, recipe, branchFiles, companion, repo } = await keptInRepo()
  let c = await companion()
  // an earlier version kept the module graph (the slateboxjs companion's case): its file list named it
  await w.store.instances.updateOne({ _id: c._id }, { $set: { 'config.followed': [...c.config.followed, { shareId: c.config.followed[0].shareId, role: 'api', file: `${DIR}modules.mmd` }] } })
  const before = repo().pulls.size
  await w.service.refreshCompanions(recipe.instanceId)
  c = await companion()
  assert.ok(c.config.retired.includes(`${DIR}modules.mmd`))
  const runs = await w.drain()
  const full = runs.find((o) => o.run.instanceId === c._id)
  assert.equal(full?.state, 'done', JSON.stringify(full?.run?.log || full))
  assert.equal(full.run.trigger.kind, 'manual')
  assert.ok(!(full.run.trigger.shareIds || []).length, 'a full run, not one naming some slates')
  assert.equal(branchFiles().get(`${DIR}modules.mmd`), undefined, 'taken out on the branch')
  assert.equal(repo().pulls.size, before, 'in the same one pull request')
  // a page gone (a part dropped from the spec) is retired with it
  const page = c.config.pages.at(-1)
  await w.store.instances.updateOne({ _id: c._id }, { $set: { 'config.pages': [...c.config.pages, { ...page, file: `${DIR}components/gone.md` }] } })
  await w.service.refreshCompanions(recipe.instanceId)
  assert.ok((await companion()).config.retired.includes(`${DIR}components/gone.md`))
  // the run (any kind, here one naming only some slates) takes a retired file out once
  const { default: run } = await import('../enterprise/recipes/github-mermaid-sync/run.mjs')
  const calls = []
  const ctx = {
    instance: { config: { repo: REPO, branch: BRANCH, followed: [], retired: [`${DIR}old.mmd`] }, cursor: {} },
    run: { id: 'r1', trigger: { kind: 'slate_saved', shareIds: ['x'] } },
    vendor: { github: {} }, slates: { read: async () => null }, ledger: { get: async () => null, upsert: async () => {} },
    log: () => {}, emit: () => {}, setCursor: (cur) => calls.push(cur),
  }
  const out = await run(ctx)
  assert.deepEqual(out.writes[0].body.files, [{ path: `${DIR}old.mmd`, remove: true }])
  assert.equal(calls[0].removed[`${DIR}old.mmd`], true)
  const again = await run({ ...ctx, instance: { ...ctx.instance, cursor: calls[0] } })
  assert.equal(again.writes.length, 0, 'once')
})
