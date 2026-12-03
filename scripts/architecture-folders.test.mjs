// Living architecture keeps its slates in a folder tree that mirrors the architecture, top to bottom
// (owner, 2026-12-01; 2026-12-02: the project is the top level, no "Architecture" wrapper, and each
// repository's folder is named after the repository): <repo> holds System context, Containers, Data
// and API surface; each container with components has its folder there, holding its Components view
// (enterprise/recipes/github-architecture/folders.mjs, pure) and the runner placing each slate and
// linking them (enterprise/server/recipes/runner.mjs folderOf, keepPlace, links), end to end through the
// real recipes runtime and GitHub vendor over a fake GitHub (scripts/fakes/recipe-world.mjs): every
// drill-in and breadcrumb link resolves on the first run; stable folder keys, found by key after a
// person renames one; a slate a person moved is never moved back; a deleted folder is made again only
// when a slate goes in it; an install on the old layout (Architecture › <system name> › …) moves to the
// new one on its next run, its slates keeping their ids and links, and a person's folders and slates
// are never touched.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/architecture-folders.test.mjs
import assert from 'node:assert/strict'
import { generateKeyPairSync, randomBytes } from 'node:crypto'
import { test } from 'node:test'
import G1 from '../enterprise/recipes/github-architecture/index.mjs'
import { repoFolderName, specFolders } from '../enterprise/recipes/github-architecture/folders.mjs'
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

test('the folders mirror the architecture: no wrapper, a folder per repository named after it, and a folder per container with components', () => {
  const out = specFolders(spec('acme/platform', [['ctr:acme/platform:app-server', 'App server', true], ['ctr:acme/platform:browser-app', 'Browser app', true], ['ctr:acme/platform:proxy', 'Proxy']]))
  assert.deepEqual(out.product, [{ key: 'repo:acme/platform', name: 'platform' }], 'straight under the project, named after the repository, not the system ("Platform")')
  assert.deepEqual([...out.container.keys()], ['ctr:acme/platform:app-server', 'ctr:acme/platform:browser-app'], 'only containers with components')
  assert.deepEqual(out.container.get('ctr:acme/platform:app-server').map((f) => f.name), ['platform', 'App server'])
  assert.equal(out.container.get('ctr:acme/platform:app-server').at(-1).key, 'repo:acme/platform#app-server')
  for (const path of [out.product, ...out.container.values()]) assert.ok(path.every((f) => f.key !== 'arch' && f.name !== 'Architecture'), 'no Architecture wrapper')
  // keys are stable whatever the container is called later, and differ across repositories
  const other = specFolders(spec('acme/other', [['ctr:acme/other:app-server', 'App server', true]]))
  assert.notEqual(other.container.get('ctr:acme/other:app-server').at(-1).key, out.container.get('ctr:acme/platform:app-server').at(-1).key)
  assert.notEqual(other.product[0].key, out.product[0].key, 'one folder per repository')
  // two repositories of one product (an app and its engine) each get their repository's name
  const engine = specFolders({ ...spec('Slatebox/slateboxjs', []), elements: [{ key: 'sys:Slatebox/slateboxjs', kind: 'system', name: 'Slatebox Application' }] })
  assert.equal(engine.product[0].name, 'slateboxjs')
  assert.equal(repoFolderName('Slatebox/slatebox'), 'slatebox')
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

async function installed({ before = null } = {}) {
  let at = Date.UTC(2026, 10, 30, 12)
  const gh = githubWorld(() => at)
  const w = createRecipeWorld({ recipes: [G1], realVendors: { github: gh.vendor }, now: at })
  const tick = async (ms = 60_000) => { at += ms; w.advance(ms) }
  const ana = w.person('ana')
  const drive = w.projects.addDrive({ ownerId: 'ana', name: 'Platform architecture' })
  const mine = before ? await before(w, drive) : null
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
  return { w, drive, recipe, instance, slateIdOf, placeOf, folderNamed, rerun, mine }
}

// (the legend card is one note since 2026-12-02: its "Up: … ›" is its last line, and its link)
const linkOf = (slate, text) => {
  const node = slate.nodes.find((n) => String(n.options.text || '').startsWith(text)) ||
    (text.startsWith('Up: ') ? slate.nodes.find((n) => String(n.options.text || '').split('\n').pop().startsWith(text)) : null)
  const link = node?.options?.link
  return typeof link === 'string' ? link : link?.data ?? link?.url ?? null
}

test('a first run puts each view in the folder tree, and every drill-in and breadcrumb link resolves', async () => {
  const { w, drive, placeOf, folderNamed, slateIdOf } = await installed()
  const product = folderNamed('platform')
  const apiFolder = folderNamed('API')
  assert.equal(folderNamed('Architecture'), undefined, 'no wrapper folder')
  assert.equal(product.parentId, drive, 'the repository\'s folder is straight under the project')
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
  // (the levels above Up are the canvas's slate trail, options.up: the card names only Up)
  assert.equal(linkOf(await slate(L3), 'Up: Containers: Platform'), await url(`arch-containers/${REPO}`))
  // a part below the components view links to its folder on GitHub, never to a file diagram
  assert.match(linkOf(await slate(L3), 'Billing'), new RegExp(`^https://github.com/${REPO}/tree/main/packages/api/src/billing$`))
})

test('renaming a folder makes no second one', async () => {
  const { w, placeOf, folderNamed, rerun } = await installed()
  const product = folderNamed('platform')
  assert.deepEqual(product.managedBy?.key, `repo:${REPO}`)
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
  const product = folderNamed('platform')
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

// Owner 2026-12-02: the project is the top level. A person's own folders and slates in the project
// are theirs: the recipe never uses, moves or deletes them, even a folder they called "Architecture".
async function personsContent(w, drive) {
  const api = w.projects.api
  const archOfTheirs = await api.ensureFolder('ana', drive, 'Architecture')
  const test = await api.ensureFolder('ana', drive, 'test')
  const atTop = await api.createSlate('ana', drive, { name: 'Our notes', source: 'create' })
  const inTest = await api.createSlate('ana', test._id, { name: 'Scratch', source: 'create' })
  const inArch = await api.createSlate('ana', archOfTheirs._id, { name: 'Hand-drawn overview', source: 'create' })
  return { archOfTheirs: archOfTheirs._id, test: test._id, slates: { [atTop.slateId]: drive, [inTest.slateId]: test._id, [inArch.slateId]: archOfTheirs._id } }
}
const folderTree = (w, drive) => {
  const rows = [...w.projects.projects.values()]
  const walk = (id, depth) => rows.filter((p) => p.parentId === id).sort((a, b) => a.name.localeCompare(b.name)).flatMap((p) => [`${'  '.repeat(depth)}${p.name}`, ...walk(p._id, depth + 1)])
  return walk(drive, 0)
}

test('an install in a project that holds a person\'s own slates and folders: no wrapper, and theirs stay as they are', async () => {
  const { w, drive, placeOf, folderNamed, mine } = await installed({ before: personsContent })
  const product = folderNamed('platform')
  assert.equal(product.parentId, drive, 'the repository\'s folder is straight under the project')
  assert.equal(await placeOf(`arch-context/${REPO}`), product._id)
  assert.equal(await placeOf(L3), folderNamed('API')._id)
  assert.equal(folderNamed('API').parentId, product._id)
  // theirs: the same folders, unmarked, holding the same slates; the recipe put nothing in them
  const archOfTheirs = w.projects.projects.get(mine.archOfTheirs)
  assert.equal(archOfTheirs.managedBy, undefined)
  assert.equal(w.projects.projects.get(mine.test).managedBy, undefined)
  for (const [slateId, folder] of Object.entries(mine.slates)) assert.equal(w.projects.slates.get(slateId).projectId, folder, 'a person\'s slate is never moved')
  const inTheirs = [...w.projects.slates.values()].filter((s) => s.projectId === mine.archOfTheirs || s.projectId === mine.test)
  assert.equal(inTheirs.length, 2, 'only their own slates in their folders')
  assert.deepEqual(folderTree(w, drive), ['Architecture', 'platform', '  API', 'test'], 'their folders and the repository\'s, nothing else')
})

// An install made before 2026-12-02 has Architecture › <system name> › <container>, and maybe the
// module tree's repository folder (repo:<owner/name>, named after the repository) from before that,
// holding a slate the recipe does not place (Diagrams as code's status). Its next run moves it.
async function onTheOldLayout(t) {
  const { w, drive, recipe, instance } = t
  const id = recipe.instanceId
  const state = await instance()
  const folders = [...w.projects.projects.values()]
  const repoFolder = folders.find((p) => p.managedBy?.key === `repo:${REPO}`)
  const newApi = folders.find((p) => p.managedBy?.key === `repo:${REPO}#api`)
  let n = 0
  const make = (parent, key, name) => {
    const p = w.projects.projects.get(parent)
    const folder = { _id: `old${++n}`, ownerId: 'ana', orgId: null, rootId: drive, parentId: parent, depth: p.depth + 1, name, description: '', color: null, recipesPaused: false, managedBy: { key, instanceId: id } }
    w.projects.projects.set(folder._id, folder)
    return folder._id
  }
  const wrapper = make(drive, 'arch', 'Architecture')
  const product = make(wrapper, `arch:${REPO}`, 'Platform')
  const api = make(product, `arch:${REPO}/api`, 'API')
  const placedIn = {}
  for (const [roleKey, folder] of Object.entries(state.placedIn)) {
    const to = folder === newApi._id ? api : product
    w.projects.slates.get(state.slateMap[roleKey]).projectId = to
    placedIn[roleKey] = to
  }
  w.projects.projects.delete(newApi._id)
  // the old repository folder keeps only what another recipe keeps there
  const companion = await w.projects.api.createSlate('ana', repoFolder._id, { name: 'Diagrams as code · acme/platform status', source: 'recipe:github-mermaid-sync' })
  const mapKey = (key) => encodeURIComponent(key).replace(/\./g, '%2E')
  const folderMap = { [mapKey('arch')]: wrapper, [mapKey(`arch:${REPO}`)]: product, [mapKey(`arch:${REPO}/api`)]: api, [mapKey(`repo:${REPO}`)]: repoFolder._id }
  await w.store.instances.updateOne({ _id: id }, { $set: { placedIn, folderMap } })
  return { wrapper, product, api, repoFolder: repoFolder._id, companion: companion.slateId, slateMap: { ...state.slateMap }, shareIds: Object.fromEntries(Object.entries(state.slateMap).map(([k, s]) => [k, w.projects.slates.get(s)?.shareId])) }
}

test('an install on the old layout moves to the new one on its next run: no wrapper, repository-named, slates keep their ids and links', async () => {
  const t = await installed({ before: personsContent })
  const { w, drive, rerun, instance, placeOf, slateIdOf, mine } = t
  const old = await onTheOldLayout(t)
  const before = folderTree(w, drive)
  assert.deepEqual(before, ['Architecture', 'Architecture', '  Platform', '    API', 'platform', 'test'])
  await rerun()
  const after = folderTree(w, drive)
  assert.deepEqual(after, ['Architecture', 'platform', '  API', 'test'], 'the recipe\'s wrapper and old folders are gone; the person\'s "Architecture" and "test" stay')
  for (const id of [old.wrapper, old.product, old.api]) assert.equal(w.projects.projects.get(id), undefined)
  assert.equal(w.projects.projects.get(old.repoFolder).parentId, drive, 'the repository\'s folder is the one it already had')
  assert.equal(await placeOf(`arch-context/${REPO}`), old.repoFolder)
  assert.equal(await placeOf(`arch-containers/${REPO}`), old.repoFolder)
  const api = [...w.projects.projects.values()].find((p) => p.managedBy?.key === `repo:${REPO}#api`)
  assert.equal(api.parentId, old.repoFolder)
  assert.equal(await placeOf(L3), api._id)
  // the same slates, the same addresses, every link still resolving
  const state = await instance()
  assert.deepEqual(state.slateMap, old.slateMap, 'the same slates')
  for (const [roleKey, slateId] of Object.entries(old.slateMap)) assert.equal(w.projects.slates.get(slateId)?.shareId, old.shareIds[roleKey])
  for (const roleKey of Object.keys(state.placedIn)) assert.equal(state.placedIn[roleKey], await placeOf(roleKey), `${roleKey}: placed by the recipe`)
  for (const roleKey of [`arch-context/${REPO}`, `arch-containers/${REPO}`, L3]) w.slates.keepAll(await slateIdOf(roleKey))
  const slate = async (roleKey) => w.projects.slates.get(await slateIdOf(roleKey))
  const url = async (roleKey) => `https://app.test/canvas/${(await slate(roleKey)).shareId}`
  assert.equal(linkOf(await slate(`arch-containers/${REPO}`), 'API\n'), await url(L3))
  assert.equal(linkOf(await slate(L3), 'Up: Containers: Platform'), await url(`arch-containers/${REPO}`))
  // what the recipe does not place, and everything of the person's, stays
  assert.equal(w.projects.slates.get(old.companion).projectId, old.repoFolder)
  for (const [slateId, folder] of Object.entries(mine.slates)) assert.equal(w.projects.slates.get(slateId).projectId, folder)
  // and a second run changes nothing
  const count = w.projects.projects.size
  await rerun()
  assert.deepEqual(folderTree(w, drive), after)
  assert.equal(w.projects.projects.size, count)
})

test('an old wrapper a person put their own slate in stays; the recipe\'s slates still move out', async () => {
  const t = await installed()
  const { w, drive, rerun, placeOf } = t
  const old = await onTheOldLayout(t)
  const theirs = await w.projects.api.createSlate('ana', old.wrapper, { name: 'Mine', source: 'create' })
  await rerun()
  assert.equal(w.projects.projects.get(old.wrapper)?.parentId, drive, 'not empty: it stays')
  assert.equal(w.projects.slates.get(theirs.slateId).projectId, old.wrapper)
  assert.equal(w.projects.projects.get(old.product), undefined)
  assert.equal(await placeOf(`arch-context/${REPO}`), old.repoFolder)
})
