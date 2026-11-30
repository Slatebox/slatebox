// Living architecture keeps its slates in a folder tree that mirrors each repository (owner,
// 2026-11-30): enterprise/recipes/github-architecture/folders.mjs (pure) and the runner placing each
// slate (enterprise/server/recipes/runner.mjs folderOf, keepPlace), end to end through the real recipes
// runtime and GitHub vendor over a fake GitHub (scripts/fakes/recipe-world.mjs):
//   chains of one folder collapse ("web/app"), a one-slate folder merges up, at most 3 levels below the
//   repository's folder, stable keys; folders found by key after a person renames one; a slate a person
//   moved is never moved back; a deleted folder is made again only when a slate goes in it; and the first
//   run after the upgrade moves drill-downs out of the old "Modules" folder (removed once empty).
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/architecture-folders.test.mjs
import assert from 'node:assert/strict'
import { generateKeyPairSync, randomBytes } from 'node:crypto'
import { test } from 'node:test'
import G1 from '../enterprise/recipes/github-architecture/index.mjs'
import { REPO_FOLDER_LEVELS, repoFolders } from '../enterprise/recipes/github-architecture/folders.mjs'
import { FILES, REPO } from '../web/app/imports/api/common/architecture/fixtures/acme-monorepo.mjs'
import { memoryCollection } from '../enterprise/server/recipes/vendors/github/store.mjs'
import { createVendor } from '../enterprise/server/recipes/vendors/github/index.mjs'
import { loadMasterKey } from '../web/app/server/metering/vault.mjs'
import { createFakeGithub } from './fakes/github-api.mjs'
import { createRecipeWorld } from './fakes/recipe-world.mjs'

const mod = (key, path) => ({ key, path, name: path.split('/').pop(), drill: true })
const model = (repo, paths) => ({ repo, modules: paths.map((p, i) => mod(`m${i}`, p)), drills: Object.fromEntries(paths.map((_, i) => [`m${i}`, { groups: [], edges: [] }])) })
const names = (path) => path.map((f) => f.name).join(' › ')

test('the tree mirrors the repository: one folder per repository, chains collapsed, one-slate folders merged up', () => {
  const m = model('Slatebox/slatebox', [
    'web/app/server', 'web/app/imports', 'web/app/client',
    'enterprise/server', 'enterprise/recipes',
    'packages/slatebox-mcp',
    'scripts',
  ])
  const out = repoFolders(m)
  assert.deepEqual(out.repo, [{ key: 'repo:Slatebox/slatebox', name: 'slatebox' }])
  // web/app holds three: one folder, the web/app chain collapsed
  assert.equal(names(out.drill.get('m0')), 'slatebox › web/app')
  assert.equal(out.drill.get('m0').at(-1).key, 'repo:Slatebox/slatebox/web/app')
  assert.equal(names(out.drill.get('m3')), 'slatebox › enterprise')
  // packages would hold one slate and no folder: it sits in the repository's folder; so does a top-level module
  assert.equal(names(out.drill.get('m5')), 'slatebox')
  assert.equal(names(out.drill.get('m6')), 'slatebox')
  // a module that is not drilled has no place here (it is on the module graph)
  assert.equal(out.drill.size, 7)
})

test('at most three levels below the repository\'s folder; deeper is the deepest folder\'s name joined with /', () => {
  const m = model('acme/deep', [
    'a/b1/c/d/e/x', 'a/b1/c/d/e/y',
    'a/b1/c/d/f/x', 'a/b1/c/d/f/y',
    'a/b1/c/g/x', 'a/b1/c/g/y',
    'a/b2/x', 'a/b2/y',
  ])
  const out = repoFolders(m)
  for (const path of out.drill.values()) assert.ok(path.length - 1 <= REPO_FOLDER_LEVELS, names(path))
  assert.equal(names(out.drill.get('m0')), 'deep › a › b1/c › d/e')
  assert.equal(names(out.drill.get('m2')), 'deep › a › b1/c › d/f')
  assert.equal(names(out.drill.get('m4')), 'deep › a › b1/c › g')
  assert.equal(names(out.drill.get('m6')), 'deep › a › b2')
  // keys are stable: the same tree gives the same keys
  assert.deepEqual(repoFolders(m).drill.get('m0'), out.drill.get('m0'))
  // two repositories never share a folder
  const other = repoFolders(model('acme/other', ['a/b2/x', 'a/b2/y']))
  assert.notEqual(other.drill.get('m0').at(-1).key, out.drill.get('m6').at(-1).key)
})

// The sample monorepo, with two packages big enough to have drill-downs (more than 8 files each).
const BIG = { ...FILES }
for (let i = 0; i < 10; i += 1) {
  BIG[`packages/api/src/handlers/h${i}.ts`] = `export const h${i} = () => ${i}\n`
  BIG[`packages/ledger/src/books/b${i}.ts`] = `export const b${i} = ${i}\n`
}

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

test('a run puts the repository\'s slates in its folder tree; renaming a folder makes no second one', async () => {
  const { w, drive, slateIdOf, placeOf, folderNamed, rerun, instance } = await installed()
  const repoFolder = folderNamed('platform')
  assert.ok(repoFolder, 'the repository\'s folder, named by its short name')
  assert.deepEqual(repoFolder.managedBy?.key, `repo:${REPO}`)
  assert.equal(await placeOf('service-map/service-map'), drive, 'the service map stays at the top')
  assert.equal(await placeOf(`modules/${REPO}`), repoFolder._id)
  const packages = folderNamed('packages')
  assert.ok(packages, 'the two drill-downs share their parent directory\'s folder')
  assert.equal(packages.parentId, repoFolder._id)
  const drills = Object.keys((await instance()).slateMap).filter((k) => k.startsWith('drill/'))
  assert.equal(drills.length, 2)
  for (const roleKey of drills) assert.equal(await placeOf(roleKey), packages._id, roleKey)
  // a person renames the repository's folder: the next run finds it by key
  w.projects.projects.get(repoFolder._id).name = 'Platform (ours)'
  const count = w.projects.projects.size
  await rerun()
  assert.equal(w.projects.projects.size, count, 'no second folder')
  assert.equal(await placeOf(`modules/${REPO}`), repoFolder._id)
  assert.equal(w.projects.projects.get(repoFolder._id).name, 'Platform (ours)', 'the person\'s name stays')
  void slateIdOf
})

test('a slate a person moved stays where they put it; the recipe still keeps it', async () => {
  const { w, drive, slateIdOf, placeOf, rerun, instance } = await installed()
  const roleKey = Object.keys((await instance()).slateMap).find((k) => k.startsWith('drill/'))
  const slate = w.projects.slates.get(await slateIdOf(roleKey))
  await w.projects.api.moveSlate('ana', slate.shareId, drive)
  await rerun()
  assert.equal(await placeOf(roleKey), drive, 'never moved back')
  assert.equal((await instance()).placedIn[roleKey], null, 'the recipe stopped placing it')
  assert.equal((await instance()).slateMap[roleKey], slate._id, 'and still keeps its content')
})

test('a deleted folder is made again only when a slate goes in it', async () => {
  const { w, drive, placeOf, folderNamed, rerun, instance } = await installed()
  const packages = folderNamed('packages')
  const drills = Object.keys((await instance()).slateMap).filter((k) => k.startsWith('drill/'))
  // a person deletes the folder: its slates move up (as projects.delete does), so the person placed them
  for (const s of w.projects.slates.values()) if (s.projectId === packages._id) s.projectId = packages.parentId
  w.projects.projects.delete(packages._id)
  await rerun()
  assert.equal(folderNamed('packages'), undefined, 'nothing had to go in it: not made again')
  for (const roleKey of drills) assert.notEqual(await placeOf(roleKey), drive)
})

test('the first run after the upgrade moves drill-downs out of the old Modules folder into the tree, and removes it once empty', async () => {
  const { w, drive, placeOf, folderNamed, rerun, instance, recipe } = await installed()
  // As the recipe left a project before folders: drill-downs in "Modules", the module graph at the top,
  // no placedIn and no folderMap.
  const modulesFolder = await w.projects.api.ensureFolder('ana', drive, 'Modules')
  const state = await instance()
  for (const [roleKey, slateId] of Object.entries(state.slateMap)) {
    const s = w.projects.slates.get(slateId)
    s.projectId = roleKey.startsWith('drill/') ? modulesFolder._id : drive
  }
  await w.store.instances.updateOne({ _id: recipe.instanceId }, { $unset: { placedIn: '', folderMap: '' } })
  for (const p of [...w.projects.projects.values()]) if (p.managedBy) w.projects.projects.delete(p._id)
  const done = await rerun()
  const packages = folderNamed('packages')
  assert.ok(packages, 'the tree is made again')
  for (const roleKey of Object.keys(state.slateMap).filter((k) => k.startsWith('drill/'))) assert.equal(await placeOf(roleKey), packages._id, roleKey)
  assert.equal(await placeOf(`modules/${REPO}`), folderNamed('platform')._id)
  assert.equal(await placeOf('service-map/service-map'), drive)
  assert.equal(folderNamed('Modules'), undefined, 'the emptied Modules folder is removed')
  const lines = JSON.stringify(done.run?.log || done.result?.log || [])
  assert.match(lines, /Moved 4 slates into a folder tree that mirrors platform\./)
  // and the next run moves nothing
  const after = await rerun()
  assert.doesNotMatch(JSON.stringify(after.run?.log || []), /folder tree that mirrors/)
})

// Review of train 25 (2026-11-30).
test('a repository folder a person moved deep does not stop the run: new slates go in the deepest folder that can be made', async () => {
  const { w, rerun, instance, recipe, folderNamed, placeOf } = await installed()
  const repoFolder = folderNamed('platform')
  // a manager drags the repository's folder six levels down (the cap), and the packages folder is gone
  w.projects.projects.get(repoFolder._id).depth = 6
  const packages = folderNamed('packages')
  const state = await instance()
  const drills = Object.keys(state.slateMap).filter((k) => k.startsWith('drill/'))
  for (const roleKey of drills) w.projects.slates.delete(state.slateMap[roleKey])
  w.projects.projects.delete(packages._id)
  const slateMap = Object.fromEntries(Object.entries(state.slateMap).filter(([k]) => !k.startsWith('drill/')))
  const placedIn = Object.fromEntries(Object.entries(state.placedIn || {}).filter(([k]) => !k.startsWith('drill/')))
  await w.store.instances.updateOne({ _id: recipe.instanceId }, { $set: { slateMap, placedIn } })
  const done = await rerun()
  assert.equal(done.state, 'done', why(done))
  for (const roleKey of drills) assert.equal(await placeOf(roleKey), repoFolder._id, `${roleKey}: made in the deepest folder it could reach`)
  assert.equal(folderNamed('packages'), undefined)
})

test('a slate put back in the recipe\'s own folder (an Auto-organize undone) is the recipe\'s to place again', async () => {
  const { w, drive, slateIdOf, placeOf, rerun, instance, folderNamed } = await installed()
  const packages = folderNamed('packages')
  const roleKey = Object.keys((await instance()).slateMap).find((k) => k.startsWith('drill/'))
  const slate = w.projects.slates.get(await slateIdOf(roleKey))
  await w.projects.api.moveSlate('ana', slate.shareId, drive)
  await rerun()
  assert.equal((await instance()).placedIn[roleKey], null)
  // the undo puts it back where the recipe keeps it
  await w.projects.api.moveSlate('ana', slate.shareId, packages._id)
  await rerun()
  assert.equal((await instance()).placedIn[roleKey], packages._id, 'placed by the recipe again')
  assert.equal(await placeOf(roleKey), packages._id)
})
