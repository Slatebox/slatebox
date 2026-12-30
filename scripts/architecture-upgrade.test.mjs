// Upgrading Living architecture (redesign S10, owner 2026-12-01: greenfield, no archive): on the first
// run after the upgrade, the slates an earlier version made and this one no longer draws (its module
// graph, 25 drill-downs, and the service map of a one-repository install) are deleted as their owner
// would delete them (to the trash), with the folders made for them once empty; the new views are drawn
// and every link on them resolves; a second run changes nothing. The companion's next pull request
// takes the old .mmd files out of docs/architecture/.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/architecture-upgrade.test.mjs
import assert from 'node:assert/strict'
import { generateKeyPairSync, randomBytes } from 'node:crypto'
import { test } from 'node:test'
import G1 from '../enterprise/recipes/github-architecture/index.mjs'
import G3 from '../enterprise/recipes/github-mermaid-sync/index.mjs'
import { FILES, REPO } from '../web/app/imports/api/common/architecture/fixtures/acme-monorepo.mjs'
import { memoryCollection } from '../enterprise/server/recipes/vendors/github/store.mjs'
import { createVendor } from '../enterprise/server/recipes/vendors/github/index.mjs'
import { createGithubClient } from '../enterprise/server/recipes/vendors/github/client.mjs'
import { performWrite } from '../enterprise/server/recipes/vendors/github/perform.mjs'
import { loadMasterKey } from '../web/app/server/metering/vault.mjs'
import { createFakeGithub } from './fakes/github-api.mjs'
import { createRecipeWorld } from './fakes/recipe-world.mjs'
import { createTestContext, memoryLedger } from './fakes/github-recipe-context.mjs'

// the sample monorepo, with code enough for the API to have its components
const BIG = { ...FILES, 'packages/api/src/db.ts': 'export const db = 1\n' }
for (const area of ['billing', 'accounts', 'boards', 'search', 'files', 'teams'])
  for (let i = 0; i < 4; i += 1) BIG[`packages/api/src/${area}/${area}${i}.ts`] = `import { db } from '../db'\n${i ? `import './${area}0'\n` : ''}export const x${i} = 1\n`

async function oldInstall() {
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
  // What the earlier version left: its module graph and service map in a repository folder, and 25
  // drill-down slates in folders that mirrored the repository (its own folders, by key).
  const api = w.projects.api
  const repoFolder = await api.ensureManagedFolder('ana', drive, { key: `repo:${REPO}`, name: 'platform', instanceId: recipe.instanceId })
  const packages = await api.ensureManagedFolder('ana', repoFolder._id, { key: `repo:${REPO}/packages`, name: 'packages', instanceId: recipe.instanceId })
  const slateMap = {}
  const make = async (roleKey, name, folder) => {
    const made = await api.createSlate('ana', folder, { name, source: 'recipe:github-architecture' })
    slateMap[roleKey] = made.slateId
  }
  await make(`modules/${REPO}`, `Modules — ${REPO}`, repoFolder._id)
  await make('service-map', 'Service map', repoFolder._id)
  for (let k = 0; k < 25; k += 1) await make(`drill/mod:${REPO}:packages/m${k}`, `Modules — ${REPO} › m${k}`, k < 20 ? packages._id : repoFolder._id)
  // a person's own slate in the old folder is never touched
  const mine = await api.createSlate('ana', repoFolder._id, { name: 'My notes', source: 'person' })
  await w.store.instances.updateOne({ _id: recipe.instanceId }, { $set: { slateMap } })
  await w.service.activate(ana, recipe.instanceId)
  const instance = async () => w.store.instances.findOne({ _id: recipe.instanceId })
  const runAgain = async () => {
    at += 60_000
    w.advance(60_000)
    await w.service.runNow(ana, recipe.instanceId)
    return (await w.drain())[0]
  }
  return { w, ana, recipe, instance, runAgain, repoFolder, packages, mine, oldIds: Object.values(slateMap) }
}

test('the first run after the upgrade deletes the old module graph, drill-downs and service map, and their folders once empty', async () => {
  const { w, instance, runAgain, repoFolder, packages, mine, oldIds } = await oldInstall()
  const [first] = await w.drain()
  assert.equal(first.state, 'done', JSON.stringify(first.run?.error || first.run?.log?.slice(-3)))
  const map = (await instance()).slateMap
  // only the new views are kept
  assert.deepEqual(Object.keys(map).filter((k) => /^(modules|drill)\//.test(k) || k === 'service-map'), [])
  assert.ok(map[`arch-context/${REPO}`] && map[`arch-containers/${REPO}`], 'System context and Containers')
  assert.ok(Object.keys(map).some((k) => k.startsWith('arch-components/')), 'a Components view')
  // the 27 old slates went to the trash, as a person's Delete; the person's own slate stays
  assert.equal(w.projects.trash.length, 27)
  assert.deepEqual(w.projects.trash.map((s) => s._id).sort(), [...oldIds].sort())
  for (const id of oldIds) assert.ok(!w.projects.slates.get(id), id)
  assert.ok([...w.projects.slates.values()].some((s) => s.shareId === mine.shareId))
  assert.ok(first.run.log.some((l) => l.code === 'slates_retired' && /^Deleted 27 slates/.test(l.msg)))
  // the old folders: the emptied one is gone; the one still holding the person's slate stays
  assert.ok(!w.projects.projects.get(packages._id), 'the emptied drill-down folder is gone')
  assert.ok(w.projects.projects.get(repoFolder._id), 'a folder with a person\'s slate in it stays')
  // no orphaned link: every link to a slate on the new views names a slate that exists
  const shareIds = new Set([...w.projects.slates.values()].map((s) => s.shareId))
  for (const [roleKey, slateId] of Object.entries(map)) {
    w.slates.keepAll(slateId)
    for (const n of w.projects.slates.get(slateId)?.nodes || []) {
      const link = n.options?.link
      const url = typeof link === 'string' ? link : link?.data ?? null
      const m = /\/canvas\/([^/?#]+)$/.exec(url || '')
      if (m) assert.ok(shareIds.has(m[1]), `${roleKey}: ${n.options.text} links to a slate that exists`)
    }
  }
})

test('a second run after the upgrade deletes nothing more', async () => {
  const { w, instance, runAgain } = await oldInstall()
  await w.drain()
  const before = structuredClone((await instance()).slateMap)
  const trashed = w.projects.trash.length
  const folders = w.projects.projects.size
  const again = await runAgain()
  assert.ok(['done', 'skipped'].includes(again.state))
  assert.equal(w.projects.trash.length, trashed)
  assert.equal(w.projects.projects.size, folders)
  assert.deepEqual((await instance()).slateMap, before)
  assert.ok(!(again.run?.log || []).some((l) => l.code === 'slates_retired'))
})

test('the companion\'s next pull request takes the old .mmd files out, once', async () => {
  const github = createFakeGithub()
  const old = { 'docs/architecture/modules.mmd': 'flowchart LR\n  a --> b\n', 'docs/architecture/modules/server.mmd': 'flowchart LR\n  c --> d\n', 'docs/architecture/service-map.mmd': 'flowchart LR\n  e --> f\n' }
  github.addRepo(REPO, { files: { 'README.md': '# platform\n' } })
  github.commit(REPO, { changes: old, message: 'Update architecture diagrams\n\nSlatebox-Recipe-Run: r0', by: 'app' })
  const config = { repo: REPO, folder: 'docs/architecture/', branch: 'slatebox/architecture', followed: [], retired: ['docs/architecture/modules.mmd', 'docs/architecture/modules/server.mmd', 'docs/architecture/service-map.mmd'] }
  const ledger = memoryLedger()
  const one = createTestContext({ github, config, cursor: {}, trigger: { kind: 'manual' }, slates: { read: async () => null }, ledger, now: () => Date.UTC(2026, 11, 1) })
  const out = await G3.run(one.ctx)
  assert.equal(out.writes.length, 1)
  assert.deepEqual(out.writes[0].body.files, config.retired.map((path) => ({ path, remove: true })))
  assert.match(out.writes[0].body.body, /docs\/architecture\/modules\.mmd`: taken out; Living architecture no longer draws it/)
  const client = createGithubClient({ fetch: github.fetch, installationId: '42', token: async () => 't' })
  const done = await performWrite(client, out.writes[0])
  assert.ok(done.created || done.ref, JSON.stringify(done))
  const repo = github.repos.get(REPO)
  const files = repo.commits.get(repo.branches.get('slatebox/architecture')).files
  for (const path of config.retired) assert.ok(!files.has(path), `${path} is gone on the branch`)
  assert.ok(files.has('README.md'), 'nothing else is touched')
  assert.ok(repo.commits.get(repo.branches.get('main')).files.has('docs/architecture/modules.mmd'), 'never the default branch')
  // the next run takes nothing out again
  const two = createTestContext({ github, config, cursor: one.state.cursor, trigger: { kind: 'manual' }, slates: { read: async () => null }, ledger, now: () => Date.UTC(2026, 11, 1, 1) })
  const again = await G3.run(two.ctx)
  assert.deepEqual(again.writes, [])
})
