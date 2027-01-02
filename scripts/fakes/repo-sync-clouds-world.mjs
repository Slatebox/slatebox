// Sync to GitHub with clouds connected: the real infrastructure recipe and the real keeper (Diagrams as code) over a
// GitHub in memory, with clouds that each answer with one server no repository names. MIT, test support.
import { generateKeyPairSync, randomBytes } from 'node:crypto'
import INFRA from '../../enterprise/recipes/github-infrastructure/index.mjs'
import SYNC from '../../enterprise/recipes/github-mermaid-sync/index.mjs'
import { memoryCollection } from '../../enterprise/server/recipes/vendors/github/store.mjs'
import { createVendor } from '../../enterprise/server/recipes/vendors/github/index.mjs'
import { loadMasterKey } from '../../web/app/server/metering/vault.mjs'
import { createFakeGithub, linkPerson } from './github-api.mjs'
import { createRecipeWorld } from './recipe-world.mjs'

export const NOW = Date.UTC(2026, 11, 29, 12)
export const REPO = 'acme/ops'
const FILES = {
  'k8s/app.yaml': 'apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: api\n  namespace: shop\nspec:\n  template:\n    spec:\n      containers:\n        - name: api\n          image: ghcr.io/acme/api:1.2.3\n',
  'infra/main.tf': 'resource "digitalocean_droplet" "prod" {\n  name   = "prod-web"\n  region = "nyc3"\n  size   = "s-1vcpu-1gb"\n}\n',
}
// each cloud answers with a server that is in no repository
const NAMES = { digitalocean: 'old-jumpbox', vultr: 'spare-gateway' }
const clouds = { list: async ({ provider }) => ({ provider, ok: true, kinds: ['server'], resources: [{ id: `${provider}-1`, kind: 'server', name: NAMES[provider], region: 'nyc1' }] }) }
export const DO = [{ provider: 'digitalocean' }]
export const BOTH = [...DO, { provider: 'vultr' }]

/** cloudsVendor: another clouds vendor (the real one, with an account of its own); answer: the agent of a recipe built from words; more: a second repository the recipe reads. */
export async function world({ isPrivate = false, live = [], more = null, cloudsVendor = null, answer = null } = {}) {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const github = createFakeGithub({ now: () => NOW })
  const repos = [REPO, ...(more ? [more] : [])]
  github.addRepo(REPO, { files: FILES, isPrivate })
  if (more) github.addRepo(more, { files: FILES, isPrivate: true })
  const repo = github.repos.get(REPO)
  let during = async () => {}
  const collections = { installations: memoryCollection(), deliveries: memoryCollection(), appSettings: memoryCollection(), flows: memoryCollection() }
  const settings = { appId: '123', slug: 'slatebox', clientId: 'Iv1.abc', clientSecret: 'cs_test', privateKey: privateKey.export({ type: 'pkcs1', format: 'pem' }), webhookSecret: 'whsec_github_app_test' }
  const vendor = createVendor({
    collections, master: loadMasterKey({ SLATEBOX_KEY_ENCRYPTION_KEY: randomBytes(32).toString('base64') }), settings: () => settings,
    fetch: async (...call) => { await during(...call); return github.fetch(...call) }, now: () => NOW, origin: () => 'https://app.test', later: () => {},
  })
  const w = createRecipeWorld({
    recipes: [INFRA, SYNC], ...(answer && { answer }), realVendors: { github: vendor, ...(cloudsVendor && { clouds: cloudsVendor }) }, vendors: { clouds }, now: NOW,
    repoCheck: async () => ({ installed: true, installationId: '42', canRead: true, canWrite: true, private: repo.private, defaultBranch: 'main', branchExists: false, branchProtected: false }),
  })
  const drive = w.projects.addDrive({ ownerId: 'ana', name: 'Infrastructure' })
  await vendor.stores.installations.upsert('42', { account: 'acme', repos, allRepos: false, suspended: false })
  await linkPerson(github, vendor.stores.installations, 'ana')
  const ana = w.person('ana')
  const { recipe } = await w.service.create(ana, drive, { recipeId: 'github-infrastructure', config: { repos, publicView: 'none', ...(live.length && { live }) } })
  const id = recipe.instanceId
  await w.service.activate(ana, id)
  await w.drain()
  const row = () => w.store.instances.findOne({ _id: id })
  const keepAll = async () => { for (const slateId of Object.values((await row()).slateMap)) w.slates.keepAll(slateId) }
  await keepAll()
  await w.service.update(ana, id, { applyMode: 'auto' })
  // (a person ticks the box under what the page shows at that moment, unless the test says what it showed)
  const sync = async (extra = {}, who = ana) => w.service.setRepoSync(who, id, { repoSync: { on: true, repo: REPO }, ...(extra.confirmPublic && who.kind !== 'agent' && { confirmSaid: (await shownNow()).said }), ...extra })
  const shownNow = async () => (await w.service.checkRepoSync(ana, { repo: REPO, instanceId: id })).publicWarning || {}
  /** The clouds this recipe draws, as its settings save them; then its own run and whatever follows it. */
  const connect = async (next) => { await w.service.update(ana, id, { config: { ...(await row()).config, live: next } }) }
  const runAll = async () => { await w.service.runNow(ana, id); await w.drain(); await keepAll(); await w.service.saveNow(ana, id).catch(() => null); await w.drain() }
  /** Everything GitHub was sent. */
  const sent = () => JSON.stringify(github.calls.filter((c) => c.method !== 'GET' && !c.path.startsWith('/app/')).map((c) => c.body))
  const keeper = () => w.store.instances.findOne({ recipeId: 'github-mermaid-sync' })
  const status = () => w.service.repoSyncStatus(ana, id)
  /** Something that happens at the next call the keeper's run makes, before GitHub answers. */
  const meanwhile = (what, when = () => true) => { during = async (...call) => { if (!when(...call)) return; during = async () => {}; await what() } }
  const linkUser = (who) => linkPerson(github, vendor.stores.installations, who)
  return { w, drive, ana, id, repo, linkUser, meanwhile, github, sync, shownNow, connect, runAll, sent, keeper, status, row }
}
