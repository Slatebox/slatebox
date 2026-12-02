// Living architecture keeps its slates in a folder tree that mirrors the architecture, top to bottom
// (owner, 2026-12-01): Architecture › <product> holds System context, Containers and Data; each
// container with components has its folder there, holding its Components view
// (enterprise/recipes/github-architecture/folders.mjs, pure) and the runner placing each slate and
// linking them (enterprise/server/recipes/runner.mjs folderOf, keepPlace, links), end to end through the
// real recipes runtime and GitHub vendor over a fake GitHub (scripts/fakes/recipe-world.mjs): every
// drill-in and breadcrumb link resolves on the first run; stable folder keys, found by key after a
// person renames one; a slate a person moved is never moved back; a deleted folder is made again only
// when a slate goes in it.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/architecture-folders.test.mjs
import assert from 'node:assert/strict'
import { generateKeyPairSync, randomBytes } from 'node:crypto'
import { test } from 'node:test'
import G1 from '../enterprise/recipes/github-architecture/index.mjs'
import { ARCH_FOLDER, specFolders } from '../enterprise/recipes/github-architecture/folders.mjs'
import { FILES, REPO } from '../web/app/imports/api/common/architecture/fixtures/acme-monorepo.mjs'
import { memoryCollection } from '../enterprise/server/recipes/vendors/github/store.mjs'
import { createVendor } from '../enterprise/server/recipes/vendors/github/index.mjs'
import { loadMasterKey } from '../web/app/server/metering/vault.mjs'
import { createFakeGithub } from './fakes/github-api.mjs'
import { createRecipeWorld } from './fakes/recipe-world.mjs'

const spec = (repo, containers) => ({
  repo,
  elements: [{ key: `sys:${repo}`, kind: 'system', name: 'Platform' }, ...containers.map(([key, name]) => ({ key, kind: 'container', name }))],
  views: { components: Object.fromEntries(containers.filter(([, , parts]) => parts).map(([key]) => [key, ['c1', 'c2', 'c3', 'c4', 'c5']])) },
})

test('the folders mirror the architecture: Architecture › product, and a folder per container with components', () => {
  const out = specFolders(spec('acme/platform', [['ctr:acme/platform:app-server', 'App server', true], ['ctr:acme/platform:browser-app', 'Browser app', true], ['ctr:acme/platform:proxy', 'Proxy']]))
  assert.deepEqual(out.product, [ARCH_FOLDER, { key: 'arch:acme/platform', name: 'Platform' }])
  assert.deepEqual([...out.container.keys()], ['ctr:acme/platform:app-server', 'ctr:acme/platform:browser-app'], 'only containers with components')
  assert.deepEqual(out.container.get('ctr:acme/platform:app-server').map((f) => f.name), ['Architecture', 'Platform', 'App server'])
  assert.equal(out.container.get('ctr:acme/platform:app-server').at(-1).key, 'arch:acme/platform/app-server')
  // keys are stable whatever the container is called later, and differ across repositories
  const other = specFolders(spec('acme/other', [['ctr:acme/other:app-server', 'App server', true]]))
  assert.notEqual(other.container.get('ctr:acme/other:app-server').at(-1).key, out.container.get('ctr:acme/platform:app-server').at(-1).key)
  assert.equal(other.product[0].key, 'arch', 'one Architecture folder for every product')
})

// The sample monorepo, with code enough for its API to have components (6 areas of 4 files). Restated
// 2026-12-01 (redesign S8): packages/api is built by the compose service api, so its code is the API
// container's (its own Components view and folder), not the shipped libraries'.
const BIG = { ...FILES, 'packages/api/src/db.ts': 'export const db = 1\n' }
for (const area of ['billing', 'accounts', 'boards', 'search', 'files', 'teams'])
  for (let i = 0; i < 4; i += 1) BIG[`packages/api/src/${area}/${area}${i}.ts`] = `import { db } from '../db'\n${i ? `import './${area}0'\n` : ''}export const x${i} = 1\n`
const L3 = `arch-components/ctr:${REPO}:api`

function githubWorld(clock) {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const github = createFakeGithub({ now: clock })
  github.addRepo(REPO, { files: BIG })
  const collections = { installations: memoryCollection(), deliveries: memoryCollection(), appSettings: memoryCollection(), flows: memoryCollection() }
  const settings = { appId: '123', slug: 'slatebox', clientId: 'Iv1.abc', clientSecret: 'cs_test', privateKey: privateKey.export({ type: 'pkcs1', format: 'pem' }), webhookSecret: 'whsec_x' }
  const vendor = createVendor({
    collections, master: loadMasterKey({ SLATEBOX_KEY_ENCRYPTION_KEY: randomBytes(32).toString('base64') }), settings: () => settings,
    fetch: github.fetch, now: clock, origin: () => 'https://app.test', later: () => {},
  })
  return { github, vendor }
}
const why = (outcome) => JSON.stringify({ state: outcome?.state, error: outcome?.error?.message || outcome?.run?.error || null, log: outcome?.run?.log || null })

async function installed() {
  let at = Date.UTC(2026, 10, 30, 12)
  const gh = githubWorld(() => at)
  const w = createRecipeWorld({ recipes: [G1], realVendors: { github: gh.vendor }, now: at })
  const tick = async (ms = 60_000) => { at += ms; w.advance(ms) }
  const ana = w.person('ana')
  const drive = w.projects.addDrive({ ownerId: 'ana', name: 'Platform architecture' })
  await gh.vendor.stores.installations.upsert('42', { account: 'acme', repos: [REPO], allRepos: false, suspended: false })
  await gh.vendor.stores.installations.linkUser('42', 'ana')
  const { recipe } = await w.service.create(ana, drive, { recipeId: 'github-architecture', config: { repos: [REPO], labels: false } })
  await w.service.activate(ana, recipe.instanceId)
  const [first] = await w.drain()
  assert.equal(first.state, 'done', why(first))
  const instance = async () => w.store.instances.findOne({ _id: recipe.instanceId })
  const slateIdOf = async (roleKey) => (await instance()).slateMap[roleKey]
  const placeOf = async (roleKey) => w.projects.slates.get(await slateIdOf(roleKey)).projectId
  const folderNamed = (name) => [...w.projects.projects.values()].find((p) => p.name === name)
  const rerun = async () => {
    await tick()
    await w.service.runNow(ana, recipe.instanceId)
    const [done] = await w.drain()
    assert.equal(done.state === 'done' || done.state === 'skipped', true, why(done))
    return done
  }
  return { w, drive, recipe, instance, slateIdOf, placeOf, folderNamed, rerun }
}

const linkOf = (slate, text) => {
  const node = slate.nodes.find((n) => String(n.options.text || '').startsWith(text))
  const link = node?.options?.link
  return typeof link === 'string' ? link : link?.data ?? link?.url ?? null
}

test('a first run puts each view in the folder tree, and every drill-in and breadcrumb link resolves', async () => {
  const { w, drive, placeOf, folderNamed, slateIdOf } = await installed()
  const arch = folderNamed('Architecture')
  const product = folderNamed('Platform')
  const apiFolder = folderNamed('API')
  assert.equal(arch.parentId, drive)
  assert.equal(product.parentId, arch._id)
  assert.equal(apiFolder.parentId, product._id)
  assert.equal(await placeOf(`arch-context/${REPO}`), product._id)
  assert.equal(await placeOf(`arch-containers/${REPO}`), product._id)
  assert.equal(await placeOf(L3), apiFolder._id)
  // the first run suggests; kept, the notes are the slates'
  for (const roleKey of [`arch-context/${REPO}`, `arch-containers/${REPO}`, L3]) w.slates.keepAll(await slateIdOf(roleKey))
  const slate = async (roleKey) => w.projects.slates.get(await slateIdOf(roleKey))
  const url = async (roleKey) => `https://app.test/canvas/${(await slate(roleKey)).shareId}`
  // down: the system to its containers, a container to its components
  assert.equal(linkOf(await slate(`arch-context/${REPO}`), 'Platform\n5 containers'), await url(`arch-containers/${REPO}`))
  assert.equal(linkOf(await slate(`arch-containers/${REPO}`), 'API\n'), await url(L3))
  // up: each child's breadcrumb, on the first run
  assert.equal(linkOf(await slate(`arch-containers/${REPO}`), 'Up: System context: Platform'), await url(`arch-context/${REPO}`))
  assert.equal(linkOf(await slate(L3), 'System context: Platform'), await url(`arch-context/${REPO}`))
  assert.equal(linkOf(await slate(L3), 'Up: Containers: Platform'), await url(`arch-containers/${REPO}`))
  // a part below the components view links to its folder on GitHub, never to a file diagram
  assert.match(linkOf(await slate(L3), 'Billing'), new RegExp(`^https://github.com/${REPO}/tree/main/packages/api/src/billing$`))
})

test('renaming a folder makes no second one', async () => {
  const { w, placeOf, folderNamed, rerun } = await installed()
  const product = folderNamed('Platform')
  assert.deepEqual(product.managedBy?.key, `arch:${REPO}`)
  w.projects.projects.get(product._id).name = 'Platform (ours)'
  const count = w.projects.projects.size
  await rerun()
  assert.equal(w.projects.projects.size, count, 'no second folder')
  assert.equal(await placeOf(`arch-containers/${REPO}`), product._id)
  assert.equal(w.projects.projects.get(product._id).name, 'Platform (ours)', 'the person\'s name stays')
})

test('a slate a person moved stays where they put it; the recipe still keeps it', async () => {
  const { w, drive, slateIdOf, placeOf, rerun, instance } = await installed()
  const roleKey = L3
  const slate = w.projects.slates.get(await slateIdOf(roleKey))
  await w.projects.api.moveSlate('ana', slate.shareId, drive)
  await rerun()
  assert.equal(await placeOf(roleKey), drive, 'never moved back')
  assert.equal((await instance()).placedIn[roleKey], null, 'the recipe stopped placing it')
  assert.equal((await instance()).slateMap[roleKey], slate._id, 'and still keeps its content')
})

test('a deleted folder is made again only when a slate goes in it', async () => {
  const { w, drive, placeOf, folderNamed, rerun } = await installed()
  const apiFolder = folderNamed('API')
  // a person deletes the folder: its slates move up (as projects.delete does), so the person placed them
  for (const s of w.projects.slates.values()) if (s.projectId === apiFolder._id) s.projectId = apiFolder.parentId
  w.projects.projects.delete(apiFolder._id)
  await rerun()
  assert.equal(folderNamed('API'), undefined, 'nothing had to go in it: not made again')
  assert.notEqual(await placeOf(L3), drive)
})

// Review of train 25 (2026-11-30).
test('a product folder a person moved deep does not stop the run: new slates go in the deepest folder that can be made', async () => {
  const { w, rerun, instance, recipe, folderNamed, placeOf } = await installed()
  const product = folderNamed('Platform')
  // a manager drags the product's folder six levels down (the cap), and the container's folder is gone
  w.projects.projects.get(product._id).depth = 6
  const apiFolder = folderNamed('API')
  const state = await instance()
  w.projects.slates.delete(state.slateMap[L3])
  w.projects.projects.delete(apiFolder._id)
  const slateMap = Object.fromEntries(Object.entries(state.slateMap).filter(([k]) => k !== L3))
  const placedIn = Object.fromEntries(Object.entries(state.placedIn || {}).filter(([k]) => k !== L3))
  await w.store.instances.updateOne({ _id: recipe.instanceId }, { $set: { slateMap, placedIn } })
  const done = await rerun()
  assert.equal(done.state, 'done', why(done))
  assert.equal(await placeOf(L3), product._id, 'made in the deepest folder it could reach')
  assert.equal(folderNamed('API'), undefined)
})

test('a slate put back in the recipe\'s own folder (an Auto-organize undone) is the recipe\'s to place again', async () => {
  const { w, drive, slateIdOf, placeOf, rerun, instance, folderNamed } = await installed()
  const apiFolder = folderNamed('API')
  const roleKey = L3
  const slate = w.projects.slates.get(await slateIdOf(roleKey))
  await w.projects.api.moveSlate('ana', slate.shareId, drive)
  await rerun()
  assert.equal((await instance()).placedIn[roleKey], null)
  // the undo puts it back where the recipe keeps it
  await w.projects.api.moveSlate('ana', slate.shareId, apiFolder._id)
  await rerun()
  assert.equal((await instance()).placedIn[roleKey], apiFolder._id, 'placed by the recipe again')
  assert.equal(await placeOf(roleKey), apiFolder._id)
})
