// Living architecture: infrastructure gets the code recipe's "Anyone with the link can view the
// architecture" (owner decision 2026-12-06: match the code recipe): same words, same choices, same default
// (on for public repositories, off for private ones), applied on every run to the slates it keeps for a
// repository (overview, each cluster, How it ships) through the same mechanism as the code recipe since
// v2.13.5 (public-view.mjs linkSharingPlan + runner shareByLink). Its status slate, the runtime map and
// the Drift board stay with the team.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-infra-public-view.test.mjs
import assert from 'node:assert/strict'
import { generateKeyPairSync, randomBytes } from 'node:crypto'
import { test } from 'node:test'
import INFRA from '../enterprise/recipes/github-infrastructure/index.mjs'
import { manifest as infraManifest } from '../enterprise/recipes/github-infrastructure/manifest.mjs'
import { manifest as codeManifest } from '../enterprise/recipes/github-architecture/manifest.mjs'
import { memoryCollection } from '../enterprise/server/recipes/vendors/github/store.mjs'
import { createVendor } from '../enterprise/server/recipes/vendors/github/index.mjs'
import { createPublicView, INFRASTRUCTURE_RECIPE, linkSharingPlan, publicViewOf, repoOfRoleKey } from '../enterprise/server/recipes/public-view.mjs'
import { configFields, selectValue } from '../enterprise/client/recipes/recipesModel.mjs'
import { INFRA_PUBLIC_ROLES } from '../web/app/imports/api/common/architecture-public.mjs'
import { loadMasterKey } from '../web/app/server/metering/vault.mjs'
import { createFakeGithub } from './fakes/github-api.mjs'
import { byRoleKey, storedKey } from '../enterprise/server/recipes/role-keys.mjs'
import { createRecipeWorld } from './fakes/recipe-world.mjs'

const NOW = Date.UTC(2026, 11, 6, 12)
const REPO = 'acme/ops'

test('the setting: the code recipe\'s, word for word, with its default', () => {
  const infra = infraManifest.configSchema.properties.publicView
  const code = codeManifest.configSchema.properties.publicView
  for (const k of ['type', 'enum', 'default', 'title', 'x-slatebox-labels']) assert.deepEqual(infra[k], code[k], k)
  assert.equal(infra.default, 'public-repos')
  assert.equal(infra['x-slatebox-labels']['public-repos'], 'On for public repositories, off for private ones')
  const field = configFields(infraManifest.configSchema).find((f) => f.key === 'publicView')
  assert.equal(field.kind, 'select')
  assert.equal(selectValue(field, undefined), 'public-repos', 'the select shows the default while nothing is set')
})

const instanceOf = ({ isPrivate = false, mode, state = 'active', visibilityAt = NOW } = {}) => ({
  _id: 'gi1', recipeId: INFRASTRUCTURE_RECIPE, state, ownerId: 'ana', projectId: 'p1',
  config: { repos: [REPO], ...(mode && { publicView: mode }) },
  cursor: { repos: { [REPO]: { private: isPrivate, visibilityAt, sha: 'abc' } } },
  slateMap: {
    'recipe-status': 's-status',
    [`infra-overview/${REPO}`]: 's-overview',
    [`infra-cluster/cl:${REPO}:prod-cluster`]: 's-cluster',
    [`infra-deploys/${REPO}`]: 's-deploys',
    'infra-runtime/runtime': 's-runtime',
    'infra-drift/drift': 's-drift',
  },
})

test('which slates open: a public repository\'s overview, clusters and How it ships; never status, runtime map or Drift', () => {
  assert.deepEqual([...INFRA_PUBLIC_ROLES], ['infra-overview', 'infra-cluster', 'infra-deploys'])
  assert.equal(repoOfRoleKey(`infra-cluster/cl:${REPO}:prod-cluster`), REPO)
  assert.equal(repoOfRoleKey(`infra-overview/${REPO}`), REPO)
  assert.equal(repoOfRoleKey('infra-runtime/runtime'), null)
  const open = instanceOf()
  for (const id of ['s-overview', 's-cluster', 's-deploys']) assert.deepEqual(publicViewOf(open, id, NOW)?.repo, REPO, id)
  for (const id of ['s-status', 's-runtime', 's-drift']) assert.equal(publicViewOf(open, id, NOW), null, id)
  assert.equal(publicViewOf(open, 's-overview', NOW).indexable, false, 'search engines are asked not to list it')
})

test('the default follows GitHub: a private repository stays with the team; "all" opens it; "none" keeps everything', () => {
  assert.equal(publicViewOf(instanceOf({ isPrivate: true }), 's-overview', NOW), null)
  assert.ok(publicViewOf(instanceOf({ isPrivate: true, mode: 'all' }), 's-overview', NOW))
  assert.equal(publicViewOf(instanceOf({ mode: 'none' }), 's-overview', NOW), null)
  assert.equal(publicViewOf(instanceOf({ visibilityAt: NOW - 3 * 24 * 3600 * 1000 }), 's-overview', NOW), null, 'not read lately: private')
  assert.equal(publicViewOf(instanceOf({ state: 'draft' }), 's-overview', NOW), null)
})

test('linkSharingPlan: the same plan the code recipe gets, for the infrastructure\'s own slates', () => {
  assert.deepEqual(linkSharingPlan(instanceOf(), NOW), [{ slateId: 's-overview', open: true }, { slateId: 's-cluster', open: true }, { slateId: 's-deploys', open: true }])
  const closed = { ...instanceOf({ mode: 'none' }), linkOpened: { 's-overview': true } }
  assert.deepEqual(linkSharingPlan(closed, NOW), [{ slateId: 's-overview', open: false }], 'only a link the recipe opened closes')
})

test('the app\'s hook finds the infrastructure recipe too', async () => {
  const asked = []
  const instances = { find: (query) => { asked.push(query); return { toArray: async () => [instanceOf()] } } }
  const view = createPublicView({ instances, now: () => NOW })
  assert.ok(await view({ _id: 's-overview', projectId: 'p1' }))
  assert.ok(asked[0].recipeId.$in.includes(INFRASTRUCTURE_RECIPE))
  assert.ok(asked[0].recipeId.$in.includes('github-architecture'))
  assert.equal(await view({ _id: 's-drift', projectId: 'p1' }), null)
})

const FILES = Object.freeze({
  'k8s/app.yaml': 'apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: api\n  namespace: shop\nspec:\n  template:\n    spec:\n      containers:\n        - name: api\n          image: ghcr.io/acme/api:1.2.3\n---\napiVersion: v1\nkind: Service\nmetadata:\n  name: api\n  namespace: shop\nspec:\n  selector:\n    app: api\n',
  'Dockerfile': 'FROM node:22-alpine\nEXPOSE 3000\nCMD ["node", "server.js"]\n',
  '.github/workflows/deploy.yml': 'name: Deploy\non:\n  push:\n    branches: [main]\njobs:\n  build:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - uses: docker/build-push-action@v6\n        with:\n          push: true\n          tags: ghcr.io/acme/api:latest\n  deploy:\n    needs: build\n    environment: production\n    runs-on: ubuntu-latest\n    steps:\n      - run: kubectl apply -f k8s/\n',
})

async function setup({ isPrivate = false, recipe = INFRA, clouds = null, more = [], files = FILES } = {}) {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const github = createFakeGithub({ now: () => NOW })
  for (const repo of [REPO, ...more]) github.addRepo(repo, { files, isPrivate })
  const collections = { installations: memoryCollection(), deliveries: memoryCollection(), appSettings: memoryCollection(), flows: memoryCollection() }
  const settings = { appId: '123', slug: 'slatebox', clientId: 'Iv1.abc', clientSecret: 'cs_test', privateKey: privateKey.export({ type: 'pkcs1', format: 'pem' }), webhookSecret: 'whsec_github_app_test' }
  const vendor = createVendor({
    collections, master: loadMasterKey({ SLATEBOX_KEY_ENCRYPTION_KEY: randomBytes(32).toString('base64') }), settings: () => settings,
    fetch: github.fetch, now: () => NOW, origin: () => 'https://app.test', later: () => {},
  })
  const w = createRecipeWorld({ recipes: [recipe], realVendors: { github: vendor }, ...(clouds && { vendors: { clouds } }), now: NOW })
  const drive = w.projects.addDrive({ ownerId: 'ana', name: 'Infrastructure' })
  await vendor.stores.installations.upsert('42', { account: 'acme', repos: [REPO, ...more], allRepos: false, suspended: false })
  await vendor.stores.installations.linkUser('42', 'ana')
  return { w, drive, ana: w.person('ana') }
}

const why = (x) => JSON.stringify({ state: x?.state, error: x?.run?.error || x?.error || null, log: (x?.run?.log || x?.log || []).map((l) => `${l.code}: ${l.msg}`) })
const sharingOf = (w, instance) => Object.fromEntries(Object.entries(instance.slateMap).map(([k, id]) => [k, w.projects.slates.get(id)?.sharing || 'private']))
const opens = (roleKey) => INFRA_PUBLIC_ROLES.includes(roleKey.split('/')[0])

async function firstRun(config, { keep = false, ...options } = {}) {
  const { w, drive, ana } = await setup(options)
  const { recipe } = await w.service.create(ana, drive, { recipeId: 'github-infrastructure', config: { repos: [REPO], ...config } })
  await w.service.activate(ana, recipe.instanceId)
  const [first] = await w.drain()
  assert.ok(['done', 'partial'].includes(first.state), why(first))
  const instance = await w.store.instances.findOne({ _id: recipe.instanceId })
  // what the first run suggested is kept, and later runs save by themselves
  if (keep) {
    for (const id of Object.values(instance.slateMap)) w.slates.keepAll(id)
    await w.service.update(ana, recipe.instanceId, { applyMode: 'auto' })
  }
  return { w, ana, instance }
}

test('a run records what GitHub says of each repository\'s visibility, as the code recipe does', async () => {
  const { instance } = await firstRun({})
  assert.equal(instance.cursor.repos[REPO].private, false)
  assert.equal(instance.cursor.repos[REPO].visibilityAt, NOW)
  assert.ok(instance.cursor.repos[REPO].sha, 'the scan\'s own sha is kept beside it')
})

test('by default (nothing set) a public repository\'s slates open by link; the status slate stays with the team', async () => {
  const { w, instance } = await firstRun({})
  const sharing = sharingOf(w, instance)
  const opened = Object.entries(sharing).filter(([k]) => opens(k))
  assert.ok(opened.length >= 2, JSON.stringify(sharing))
  for (const [k, s] of opened) assert.equal(s, 'unlisted', `${k} opens to anyone with the link`)
  const kept = Object.entries(sharing).filter(([k]) => !opens(k))
  assert.ok(kept.length >= 1, 'the status slate is there')
  for (const [k, s] of kept) assert.equal(s, 'private', `${k} stays with the team`)
  assert.equal(Object.keys(instance.linkOpened || {}).length, opened.length)
})

test('a private repository, or the setting off, keeps every slate with the team', async () => {
  for (const [config, isPrivate] of [[{}, true], [{ publicView: 'none' }, false]]) {
    const { w, instance } = await firstRun(config, { isPrivate })
    for (const [k, s] of Object.entries(sharingOf(w, instance))) assert.equal(s, 'private', `${JSON.stringify(config)} ${isPrivate}: ${k}`)
  }
})

test('turned off later: the next run closes the links the recipe opened', async () => {
  const { w, ana, instance } = await firstRun({ publicView: 'public-repos' })
  await w.service.update(ana, instance._id, { config: { ...instance.config, publicView: 'none' } })
  await w.service.runNow(ana, instance._id)
  const [second] = await w.drain()
  assert.ok(['done', 'partial', 'skipped'].includes(second.state), why(second))
  const after = await w.store.instances.findOne({ _id: instance._id })
  for (const [k, s] of Object.entries(sharingOf(w, after))) assert.equal(s, 'private', k)
  assert.deepEqual(after.linkOpened, {})
})

// ---- with a cloud connected -----------------------------------------------------------------------

const WITH_TERRAFORM = Object.freeze({
  ...FILES,
  'infra/main.tf': 'resource "digitalocean_droplet" "staging" {\n  name   = "staging-web"\n  region = "nyc3"\n  size   = "s-1vcpu-1gb"\n}\n\nresource "digitalocean_droplet" "prod" {\n  name   = "prod-web"\n  region = "nyc3"\n  size   = "s-1vcpu-1gb"\n}\n',
})
// what the cloud answers: one that is in no repository, and not staging-web
const CLOUD = { list: async ({ provider }) => ({ provider, ok: true, kinds: ['server'], resources: [
  { id: '1', kind: 'server', name: 'prod-web', region: 'nyc3' },
  { id: '2', kind: 'server', name: 'old-jumpbox', region: 'nyc1' },
] }) }
const FROM_A_CLOUD = /old-jumpbox|not running|Running, not in|Checked against/
const drawnOf = (w, instance) => Object.entries(instance.slateMap).map(([roleKey, id]) => ({ role: roleKey.split('/')[0], says: JSON.stringify(w.projects.slates.get(id)) }))

// a name may hold a dot: a repository's, and every cluster Terraform makes (its address: type.name)
const DOTTED = 'acme/next.js'
const TERRAFORM = { ...FILES, 'infra/cluster.tf': 'resource "digitalocean_kubernetes_cluster" "shop" {\n  name = "shop"\n  region = "nyc3"\n  version = "1.31"\n}\n' }
const noDots = (row) => { for (const field of ['slateMap', 'placedIn']) for (const [key, value] of Object.entries(row[field] || {})) { assert.doesNotMatch(key, /[.$]/, field); assert.ok(value === null || typeof value === 'string', `${field} ${key}`) } }

test('a repository with a dot in its name, and a cluster made by Terraform, keep their slates from run to run, and open by link', async () => {
  const { w, drive, ana } = await setup({ more: [DOTTED], files: TERRAFORM })
  const { recipe } = await w.service.create(ana, drive, { recipeId: 'github-infrastructure', config: { repos: [DOTTED, REPO], publicView: 'public-repos' } })
  await w.service.activate(ana, recipe.instanceId)
  await w.drain()
  const first = await w.store.instances.findOne({ _id: recipe.instanceId })
  const made = w.projects.slates.size
  const keys = Object.keys(byRoleKey(first.slateMap))
  assert.ok(keys.includes(`infra-overview/${DOTTED}`), keys.join())
  assert.ok(keys.some((key) => /^infra-cluster\/.*digitalocean_kubernetes_cluster\.shop/.test(key)), keys.join())
  noDots(first)
  for (let run = 0; run < 2; run += 1) {
    await w.service.runNow(ana, recipe.instanceId)
    await w.drain()
  }
  const last = await w.store.instances.findOne({ _id: recipe.instanceId })
  assert.equal(w.projects.slates.size, made, 'no run draws them anew')
  assert.deepEqual(last.slateMap, first.slateMap)
  // each repository's slates open by their link; the status slate stays with the team
  for (const [key, id] of Object.entries(byRoleKey(last.slateMap))) assert.equal(w.projects.slates.get(id)?.sharing || 'private', opens(key) ? 'unlisted' : 'private', key)
  // and the recipe's own list names them as they are called
  const { recipe: shown } = await w.service.get(ana, recipe.instanceId)
  assert.ok(shown.slates.some((s) => s.role === `infra-overview/${DOTTED}`))
})

test('a recipe stored before with a dot in a name finds its slates again, once and for good', async () => {
  const { w, drive, ana } = await setup({ more: [DOTTED], files: TERRAFORM })
  const { recipe } = await w.service.create(ana, drive, { recipeId: 'github-infrastructure', config: { repos: [DOTTED] } })
  await w.service.activate(ana, recipe.instanceId)
  await w.drain()
  const { slateMap } = await w.store.instances.findOne({ _id: recipe.instanceId })
  const made = w.projects.slates.size
  // as it lay: every dot a step inward
  const before = {}
  for (const [key, id] of Object.entries(byRoleKey(slateMap))) {
    const steps = key.split('.')
    let at = before
    for (const step of steps.slice(0, -1)) at = at[step] ||= {}
    at[steps.at(-1)] = id
  }
  assert.notDeepEqual(before, slateMap)
  await w.store.instances.updateOne({ _id: recipe.instanceId }, { $set: { slateMap: before } })
  assert.deepEqual(byRoleKey(before), byRoleKey(slateMap))
  await w.service.runNow(ana, recipe.instanceId)
  await w.drain()
  const after = await w.store.instances.findOne({ _id: recipe.instanceId })
  assert.equal(w.projects.slates.size, made)
  assert.deepEqual(byRoleKey(after.slateMap), byRoleKey(slateMap))
  noDots(after)
})

test('a role key is stored without a dot or a dollar sign and read back as it was; one without them is stored as it is', () => {
  for (const key of ['status', 'arch-context/acme/api', 'arch-components/ctr:acme/api:web']) assert.equal(storedKey(key), key)
  for (const key of ['api/acme/next.js', 'infra-cluster/cl:acme/ops:digitalocean_kubernetes_cluster.shop', 'api/a%2Eb.c', 'x/$first.$second', '.']) {
    assert.doesNotMatch(storedKey(key), /[.$]/)
    assert.deepEqual(byRoleKey({ [storedKey(key)]: 'id' }), { [key]: 'id' })
  }
  assert.deepEqual(byRoleKey(undefined), {})
  assert.deepEqual(byRoleKey({ 'arch-context/acme/api': null }), { 'arch-context/acme/api': null })
})

test('the overview, each cluster and How it ships are drawn from the repository alone, whatever the setting and however many repositories', async () => {
  for (const publicView of ['public-repos', 'all', 'none']) for (const more of [[], ['acme/web']]) {
    const { w, instance } = await firstRun({ publicView, live: [{ provider: 'digitalocean' }], repos: [REPO, ...more] }, { keep: true, clouds: CLOUD, more, files: WITH_TERRAFORM })
    const drawn = drawnOf(w, instance)
    for (const role of INFRA_PUBLIC_ROLES) {
      const mine = drawn.filter((one) => one.role === role)
      assert.ok(mine.length > more.length, `${role} is drawn: ${drawn.map((one) => one.role)}`)
      for (const one of mine) assert.doesNotMatch(one.says, FROM_A_CLOUD, `${publicView}, ${1 + more.length}: ${role}`)
    }
    assert.match(drawn.find((one) => one.role === 'infra-overview').says, /staging-web/, 'what the repository declares is there')
    const runtime = drawn.find((one) => one.role === 'infra-runtime')
    for (const word of ['old-jumpbox', 'In the repo, not running', 'Running, not in any repository', 'Checked against']) assert.ok(runtime.says.includes(word), `the runtime map: ${word}`)
  }
})

test('an overview drawn another way before is the repository\'s own again after the next run, which comes by itself', async () => {
  let before = true
  // as it was drawn until December 28: the runtime map's marks, frame and line on the overview
  const recipe = { ...INFRA, run: async (ctx) => {
    const out = await INFRA.run(ctx)
    if (!before) return out
    const of = (role) => out.desired.slates.find((one) => one.role === role)
    const overview = of('infra-overview'), runtime = of('infra-runtime'), frame = runtime.graph.frames.find((one) => one.key === 'live:unmanaged')
    const marked = new Map(runtime.graph.nodes.map((node) => [node.key, node]))
    overview.graph.nodes = [...overview.graph.nodes.map((node) => (/not running/.test(marked.get(node.key)?.text) ? marked.get(node.key) : node)), ...runtime.graph.nodes.filter((node) => frame.members.includes(node.key))]
    overview.graph.frames.push(frame)
    overview.notes.push(runtime.notes.find((note) => note.key === 'live'))
    return out
  } }
  const { w, instance } = await firstRun({ live: [{ provider: 'digitalocean' }] }, { keep: true, recipe, clouds: CLOUD, files: WITH_TERRAFORM })
  const overview = async () => drawnOf(w, await w.store.instances.findOne({ _id: instance._id })).find((one) => one.role === 'infra-overview').says
  for (const word of ['old-jumpbox', 'In the repo, not running', 'Running, not in any repository', 'Checked against']) assert.ok((await overview()).includes(word), word)
  before = false
  // nobody pushes, nothing changes in the cloud, nobody presses Run now
  w.advance(6 * 3600 * 1000 + 60 * 1000)
  await w.scheduler.tick()
  const [next] = await w.drain()
  assert.equal(next?.run?.trigger?.kind, 'schedule', why(next))
  assert.ok(['done', 'partial'].includes(next.state), why(next))
  assert.doesNotMatch(await overview(), FROM_A_CLOUD)
  assert.match(await overview(), /staging-web/)
})
