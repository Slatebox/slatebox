// Living architecture, dogfooded on Slatebox's own repositories on PROD v2.13.1 (2026-12-06):
//   1. "Anyone with the link can view the architecture": the settings select showed its label as if chosen
//      while the value was blank, and a run never set the slates' own sharing (they stayed Private in the
//      Share dialog). The select shows the default; every run sets each slate's link from the setting,
//      slates made before included, and a person's own choice wins.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-arch-dogfood.test.mjs
import assert from 'node:assert/strict'
import { generateKeyPairSync, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import G1 from '../enterprise/recipes/github-architecture/index.mjs'
import { FILES, REPO } from '../web/app/imports/api/common/architecture/fixtures/acme-monorepo.mjs'
import { memoryCollection } from '../enterprise/server/recipes/vendors/github/store.mjs'
import { createVendor } from '../enterprise/server/recipes/vendors/github/index.mjs'
import { linkSharingPlan } from '../enterprise/server/recipes/public-view.mjs'
import { configFields, selectValue } from '../enterprise/client/recipes/recipesModel.mjs'
import { manifest } from '../enterprise/recipes/github-architecture/manifest.mjs'
import { recipeLinkSharing } from '../web/app/server/methods/general-slate-link.mjs'
import { PUBLIC_ROLES } from '../web/app/imports/api/common/architecture-public.mjs'
import { loadMasterKey } from '../web/app/server/metering/vault.mjs'
import { fakeCollection } from './project-test-stores.mjs'
import { createFakeGithub } from './fakes/github-api.mjs'
import { createRecipeWorld } from './fakes/recipe-world.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

async function setup({ isPrivate = false } = {}) {
  const at = Date.UTC(2026, 11, 6, 12)
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const github = createFakeGithub({ now: () => at })
  github.addRepo(REPO, { files: FILES, isPrivate })
  const collections = { installations: memoryCollection(), deliveries: memoryCollection(), appSettings: memoryCollection(), flows: memoryCollection() }
  const settings = { appId: '123', slug: 'slatebox', clientId: 'Iv1.abc', clientSecret: 'cs_test', privateKey: privateKey.export({ type: 'pkcs1', format: 'pem' }), webhookSecret: 'whsec_github_app_test' }
  const vendor = createVendor({
    collections, master: loadMasterKey({ SLATEBOX_KEY_ENCRYPTION_KEY: randomBytes(32).toString('base64') }), settings: () => settings,
    fetch: github.fetch, now: () => at, origin: () => 'https://app.test', later: () => {},
  })
  const w = createRecipeWorld({ recipes: [G1], realVendors: { github: vendor }, now: at })
  const drive = w.projects.addDrive({ ownerId: 'ana', name: 'Architecture' })
  await vendor.stores.installations.upsert('42', { account: 'acme', repos: [REPO], allRepos: false, suspended: false })
  await vendor.stores.installations.linkUser('42', 'ana')
  return { w, drive, ana: w.person('ana') }
}

const why = (x) => JSON.stringify({ state: x?.state, error: x?.run?.error || x?.error || null, log: (x?.run?.log || x?.log || []).map((l) => `${l.code}: ${l.msg}`) })
const sharingOf = (w, instance) => Object.fromEntries(Object.entries(instance.slateMap).map(([k, id]) => [k, w.projects.slates.get(id)?.sharing || 'private']))
const isPublicRole = (roleKey) => PUBLIC_ROLES.includes(roleKey.split('/')[0])

test('1a. the link select shows its default while nothing is set, never a blank box under its label', () => {
  const field = configFields(manifest.configSchema).find((f) => f.key === 'publicView')
  assert.equal(field.kind, 'select')
  assert.equal(selectValue(field, undefined), 'public-repos')
  assert.equal(selectValue(field, ''), 'public-repos')
  assert.equal(selectValue(field, null), 'public-repos')
  assert.equal(selectValue(field, 'none'), 'none')
  assert.equal(selectValue(field, 'all'), 'all')
  assert.equal(selectValue(field, 'nonsense'), 'public-repos')
  assert.deepEqual(selectValue({ ...field, multiple: true }, undefined), [])
  assert.equal(selectValue({ kind: 'select', options: ['a', 'b'] }, undefined), '', 'no default: empty')
  assert.match(read('enterprise/client/recipes/ConfigForm.jsx'), /value=\{selectValue\(f, v\)\}/)
})

test('1b. recipeLinkSharing: open makes a Private slate Unlisted can-view; a person\'s own choice wins', async () => {
  const boards = fakeCollection([
    { _id: 's1', userId: 'ana', options: { isPrivate: true } },
    { _id: 's2', userId: 'ana', options: { isPublic: true } },
    { _id: 's3', userId: 'ana', options: {} },
  ])
  const grants = fakeCollection([])
  const key = () => 'k1234567'
  const board = async (id) => boards.findOne({ _id: id })
  assert.equal(await recipeLinkSharing({ board: await board('s1'), boards, grants }, { open: true, generateKey: key }), true)
  assert.deepEqual((await board('s1')).options, { isPrivate: false, isUnlisted: true, isPublic: false })
  const link = await grants.findOne({ _id: 's1' })
  assert.equal(link.type, 'unlisted')
  assert.equal(link.slateAccessPermissionId, 'READ')
  assert.equal(await recipeLinkSharing({ board: await board('s1'), boards, grants }, { open: true, generateKey: key }), false, 'already open: nothing to do')
  assert.equal(await recipeLinkSharing({ board: await board('s2'), boards, grants }, { open: true, generateKey: key }), false, 'Public stays Public')
  assert.equal(await recipeLinkSharing({ board: await board('s3'), boards, grants }, { open: true, generateKey: key }), true, 'no flags at all reads as Private')
  // close: back to Private while the link is still what open made
  assert.equal(await recipeLinkSharing({ board: await board('s1'), boards, grants }, { open: false, generateKey: key }), true)
  assert.equal((await board('s1')).options.isPrivate, true)
  assert.equal(await grants.findOne({ _id: 's1' }), null)
  // a person made the link can-edit: closing leaves it
  await recipeLinkSharing({ board: await board('s3'), boards, grants }, { open: true, generateKey: key })
  await grants.updateOne({ _id: 's3' }, { $set: { slateAccessPermissionId: 'EDIT' } })
  assert.equal(await recipeLinkSharing({ board: await board('s3'), boards, grants }, { open: false, generateKey: key }), false)
  assert.equal(await recipeLinkSharing({ board: await board('s2'), boards, grants }, { open: false, generateKey: key }), false, 'Public is never closed by a recipe')
})

test('1c. a run sets each architecture slate\'s link from the setting; the status slate stays with the team', async () => {
  const { w, drive, ana } = await setup({ isPrivate: false })
  const { recipe } = await w.service.create(ana, drive, { recipeId: 'github-architecture', config: { repos: [REPO], labels: false, publicView: 'public-repos' } })
  await w.service.activate(ana, recipe.instanceId)
  const [first] = await w.drain()
  assert.ok(['done', 'partial'].includes(first.state), why(first))
  const instance = await w.store.instances.findOne({ _id: recipe.instanceId })
  const sharing = sharingOf(w, instance)
  const opened = Object.entries(sharing).filter(([k]) => isPublicRole(k))
  assert.ok(opened.length >= 2, JSON.stringify(sharing))
  for (const [k, s] of opened) assert.equal(s, 'unlisted', `${k} opens to anyone with the link`)
  for (const [k, s] of Object.entries(sharing).filter(([k]) => !isPublicRole(k))) assert.equal(s, 'private', `${k} stays with the team`)
  assert.equal(Object.keys(instance.linkOpened || {}).length, opened.length)
})

test('1d. slates made before follow on the next run; turned off, the recipe\'s own links close; a person\'s choice wins', async () => {
  const { w, drive, ana } = await setup({ isPrivate: false })
  const { recipe } = await w.service.create(ana, drive, { recipeId: 'github-architecture', config: { repos: [REPO], labels: false, publicView: 'none' } })
  await w.service.activate(ana, recipe.instanceId)
  const [first] = await w.drain()
  assert.ok(['done', 'partial'].includes(first.state), why(first))
  let instance = await w.store.instances.findOne({ _id: recipe.instanceId })
  for (const [k, s] of Object.entries(sharingOf(w, instance))) assert.equal(s, 'private', `${k}: off keeps it with the team`)

  // the owner sets "On for public repositories" and runs it again: the slates made before open
  await w.service.update(ana, recipe.instanceId, { config: { ...instance.config, publicView: 'public-repos' } })
  await w.service.runNow(ana, recipe.instanceId)
  const [second] = await w.drain()
  assert.ok(['done', 'partial', 'skipped'].includes(second.state), why(second))
  instance = await w.store.instances.findOne({ _id: recipe.instanceId })
  const keys = Object.keys(instance.slateMap).filter(isPublicRole)
  for (const k of keys) assert.equal(sharingOf(w, instance)[k], 'unlisted', `${k} opened on the next run`)

  // a person makes one Public; the setting goes off: the recipe's other links close, the person's stays
  const mine = instance.slateMap[keys[0]]
  w.projects.slates.get(mine).sharing = 'public'
  await w.service.update(ana, recipe.instanceId, { config: { ...instance.config, publicView: 'none' } })
  await w.service.runNow(ana, recipe.instanceId)
  await w.drain()
  instance = await w.store.instances.findOne({ _id: recipe.instanceId })
  const after = sharingOf(w, instance)
  assert.equal(after[keys[0]], 'public', 'a person\'s Public stays')
  for (const k of keys.slice(1)) assert.equal(after[k], 'private', `${k} closed again`)
  assert.deepEqual(instance.linkOpened, {})
})

test('1e. a private repository: "On for public repositories" opens nothing', () => {
  const instance = {
    _id: 'i', recipeId: 'github-architecture', state: 'active', config: { repos: ['acme/api'], publicView: 'public-repos' },
    slateMap: { 'arch-context/acme/api': 's1', 'status': 's0' }, cursor: { repos: { 'acme/api': { private: true, visibilityAt: 1000 } } },
  }
  assert.deepEqual(linkSharingPlan(instance, 2000), [])
  assert.deepEqual(linkSharingPlan({ ...instance, config: { ...instance.config, publicView: 'all' } }, 2000), [{ slateId: 's1', open: true }])
  assert.deepEqual(linkSharingPlan({ ...instance, linkOpened: { s1: true } }, 2000), [{ slateId: 's1', open: false }])
})
