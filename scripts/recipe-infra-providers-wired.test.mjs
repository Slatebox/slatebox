// Living architecture: infrastructure with the six registry clouds wired in (AWS, Google Cloud, Azure,
// Linode, Scaleway, Kubernetes): their rows in the clouds picker and the install wizard, Connect off until
// each one's owner setup, the keys and the AWS role kept sealed and never shown back, a run's read through
// the registry as the recipe's answer, Kubernetes only through the person's own snapshots, and drift that
// never calls missing what a run did not read (partialProviders, lists not read, regions not read).
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-infra-providers-wired.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { INFRA_KEY_ADDRESSES, INFRA_PROVIDER_IDS, INFRA_PROVIDERS, OWNER_SETUP, REGISTRY_PROVIDER_IDS, RESOURCE_KINDS, infraProvider } from '../enterprise/common/recipes/infra-providers.mjs'
import { PROVIDERS, providerCard, inventoryAll } from '../enterprise/server/infra/registry.mjs'
import { REGIONS as SCALEWAY_REGIONS, VAULT_ADDRESS as SCALEWAY_ADDRESS } from '../enterprise/server/infra/providers/scaleway.mjs'
import { GOOGLE_CLOUD_ADDRESS, createAccountRecords, credentialKind } from '../enterprise/server/credential-accounts.mjs'
import { createRegistryClouds } from '../enterprise/server/recipes/vendors/clouds/registry-clouds.mjs'
import { liveFromInventory } from '../enterprise/server/recipes/vendors/clouds/registry-shape.mjs'
import { createCloudsVendor } from '../enterprise/server/recipes/vendors/clouds/index.mjs'
import { findDrift } from '../enterprise/recipes/github-infrastructure/drift.mjs'
import { terraformFacts } from '../enterprise/recipes/github-infrastructure/extract.mjs'
import { buildInfraModel } from '../enterprise/recipes/github-infrastructure/model.mjs'
import infra from '../enterprise/recipes/github-infrastructure/index.mjs'
import { manifestFor } from '../enterprise/common/recipes/catalog.mjs'
import { validateManifest } from '../enterprise/common/recipes/manifest.mjs'
import { installBlock, picksDone } from '../enterprise/common/recipes/install-plan.mjs'
import { recipeActions } from '../enterprise/server/recipes/actions.mjs'
import { createTestContext, memoryLedger } from './fakes/github-recipe-context.mjs'
import { SECRET_FORMATS } from '../web/app/imports/api/common/pasted-secret.mjs'
import { createFakeGithub } from './fakes/github-api.mjs'

const USER = 'u1'
const LINODE_TOKEN = 'a'.repeat(64)
const SCW = { accessKey: 'SCWABCDEFGHIJKLMNOPQ', secretKey: '11111111-2222-3333-4444-555555555555', projectId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' }
const AWS_ENV = { SLATEBOX_AWS_PRINCIPAL_ARN: 'arn:aws:iam::111122223333:user/slatebox-infra-reader', SLATEBOX_AWS_ACCESS_KEY_ID: 'AKIDTESTPRINCIPAL', SLATEBOX_AWS_SECRET_ACCESS_KEY: 'test-principal-secret' }
const AWS_TEMPLATE = 'https://slatebox-templates.s3.amazonaws.com/aws-role.cfn.yaml'
const STS_ANSWER = readFileSync(new URL('./fixtures/infra/aws/sts.AssumeRole.xml', import.meta.url), 'utf8')

function memoryVault() {
  const rows = new Map()
  const k = (userId, address) => `${userId} ${address}`
  return {
    rows,
    async save({ userId, address, kind, tokens }) { rows.set(k(userId, address), { kind, status: 'ok', token: tokens.accessToken }) },
    async describe(userId, address) { const r = rows.get(k(userId, address)); return r ? { kind: r.kind, status: r.status } : null },
    async tokenFor(userId, address) { return rows.get(k(userId, address))?.token ?? null },
    async remove(userId, address) { rows.delete(k(userId, address)); return { removed: true } },
  }
}

function recordingFetch(answer) {
  const calls = []
  const fetch = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || 'GET', headers: init.headers || {} })
    return answer(String(url), init)
  }
  return { fetch, calls }
}

function k8sService({ owner = USER } = {}) {
  const asked = []
  const snapshot = {
    collectedAt: '2026-12-03T11:59:00Z',
    items: {
      nodes: [{ name: 'node-a', labels: { 'topology.kubernetes.io/region': 'nyc3' }, ready: true }],
      namespaces: [{ name: 'shop' }, { name: 'kube-system' }],
      deployments: [
        { kind: 'Deployment', name: 'checkout', namespace: 'shop', replicas: 2, images: ['acme/checkout:1'] },
        { kind: 'Deployment', name: 'stray-worker', namespace: 'shop', replicas: 1 },
        { kind: 'Deployment', name: 'coredns', namespace: 'kube-system', replicas: 2 },
        { kind: 'Deployment', name: 'web-nginx', namespace: 'shop', replicas: 1 },
      ],
      services: [{ name: 'checkout', namespace: 'shop', type: 'LoadBalancer', external: ['203.0.113.9'], selector: {} }],
    },
  }
  return {
    asked,
    connections: {
      async list({ ownerId }) { return ownerId === owner ? [{ id: 'c1', name: 'prod', mode: 'agent', state: 'active' }, { id: 'c2', name: 'new', mode: 'agent', state: 'waiting' }] : [] },
      snapshotsFor(ownerId) {
        return { latest: async (id) => { asked.push([ownerId, id]); return ownerId === owner && id === 'c1' ? { receivedAt: Date.parse('2026-12-03T11:59:00Z'), snapshot } : null } }
      },
      // a run never reads a snapshot without the owner check
      latest() { throw new Error('latest() has no owner check: inventory runs use snapshotsFor') },
    },
  }
}

const ready = { infra: { aws: { templateUrl: AWS_TEMPLATE }, azure: { enabled: true }, kubernetes: { enabled: true } }, connectors: { google: { verifiedScopes: ['https://www.googleapis.com/auth/cloud-platform.read-only'] } } }

test('every registry cloud is listed once, as data: its card, what it lists, where its key is kept, what its owner setup is', () => {
  assert.deepEqual(INFRA_PROVIDER_IDS, ['digitalocean', 'ovhcloud', 'vultr', 'hetzner', 'aws', 'gcp', 'azure', 'linode', 'scaleway', 'kubernetes'])
  assert.deepEqual(REGISTRY_PROVIDER_IDS, PROVIDERS.map((p) => p.id), 'the same six as the registry, in its order')
  for (const id of REGISTRY_PROVIDER_IDS) {
    const p = infraProvider(id)
    const card = providerCard(id)
    assert.ok(card.name && card.summary, `${id}: a card to show`)
    assert.ok(p.kinds.length && p.kinds.every((k) => RESOURCE_KINDS.includes(k)), `${id}: kinds the drift check knows`)
    if (p.setup) assert.ok(OWNER_SETUP[p.setup], `${id}: says what it waits for`)
  }
  assert.deepEqual(infraProvider('scaleway').regions, [...SCALEWAY_REGIONS], 'Scaleway\'s regions are the provider\'s own')
  assert.deepEqual(['aws', 'gcp', 'azure', 'kubernetes'].map((id) => infraProvider(id).setup), ['aws', 'gcp', 'azure', 'kubernetes'])
  assert.equal(infraProvider('linode').setup, undefined, 'Linode needs nothing from the owner')
  assert.equal(infraProvider('scaleway').setup, undefined, 'Scaleway needs nothing from the owner')
  assert.equal(infraProvider('scaleway').address, SCALEWAY_ADDRESS)
  assert.equal(infraProvider('gcp').address, GOOGLE_CLOUD_ADDRESS)
})

test('the install wizard shows the clouds picker after the repositories; none picked is fine', () => {
  const m = manifestFor('github-infrastructure')
  assert.equal(validateManifest(m), null)
  assert.deepEqual(installBlock(m).picks, ['repos', 'live'])
  assert.deepEqual(m.configSchema.properties.live.items.properties.provider.enum, INFRA_PROVIDER_IDS)
  assert.equal(m.configSchema.properties.live['x-slatebox-picker'], 'infra-providers')
  assert.equal(picksDone(m, { repos: ['acme/ops'] }), true, 'the clouds are optional')
})

test('Connect is off until each owner setup is done, saying so; Linode and Scaleway are on from the start', async () => {
  const vault = memoryVault()
  const off = createRegistryClouds({ vault: () => vault, fetch: () => async () => { throw new Error('no read') }, settings: () => ({}), env: {} })
  assert.deepEqual(Object.fromEntries(REGISTRY_PROVIDER_IDS.map((id) => [id, off.notReady(id)])), {
    aws: OWNER_SETUP.aws, gcp: OWNER_SETUP.gcp, azure: OWNER_SETUP.azure, linode: null, scaleway: null, kubernetes: OWNER_SETUP.kubernetes,
  })
  const rows = await Promise.all(REGISTRY_PROVIDER_IDS.map((id) => off.option(USER, id)))
  assert.deepEqual(rows.map((r) => [r.value, r.available, r.connected]), [['aws', false, false], ['gcp', false, false], ['azure', false, false], ['linode', true, false], ['scaleway', true, false], ['kubernetes', false, false]])
  assert.ok(rows.every((r) => r.summary && Array.isArray(r.steps)), 'each row carries its card')
  await assert.rejects(off.connect(USER, 'aws', { step: 'start' }), { code: 'not_set_up' })
  assert.deepEqual(await off.read(USER, 'aws', {}), { provider: 'aws', ok: false, error: 'not_set_up' })
  const on = createRegistryClouds({ vault: () => vault, fetch: () => async () => { throw new Error('no read') }, settings: () => ready, env: AWS_ENV, kubernetes: () => k8sService() })
  assert.deepEqual(Object.fromEntries(REGISTRY_PROVIDER_IDS.map((id) => [id, on.notReady(id)])), {
    aws: null, gcp: null, azure: null, linode: null, scaleway: null, kubernetes: null,
  })
  // Google Cloud and Azure also need something to sign in with on this server (scripts/infra-cloud-connect.test.mjs)
  for (const id of ['gcp', 'azure']) assert.equal((await on.option(USER, id)).available, false, `${id}: no sign-in here, no Connect`)
  const noTemplate = createRegistryClouds({ vault: () => vault, fetch: () => null, settings: () => ({ infra: { aws: {} } }), env: AWS_ENV })
  assert.equal(noTemplate.notReady('aws'), OWNER_SETUP.aws, 'a principal without the role template is not enough')
  const allEnv = createRegistryClouds({ vault: () => vault, fetch: () => null, settings: () => ({}), env: { ...AWS_ENV, SLATEBOX_AWS_TEMPLATE_URL: AWS_TEMPLATE } })
  assert.equal(allEnv.notReady('aws'), null, 'all four values may come from the environment')
  const noService = createRegistryClouds({ vault: () => vault, fetch: () => null, settings: () => ready, env: {}, kubernetes: () => null })
  assert.equal(noService.notReady('kubernetes'), OWNER_SETUP.kubernetes, 'switched on but not started is still off')
})

test('Linode: the token is checked with one GET, kept sealed, never shown back; a token Linode refuses is not kept', async () => {
  const vault = memoryVault()
  const { fetch, calls } = recordingFetch((url, init) => new Response(JSON.stringify({ data: [], page: 1, pages: 1 }), { status: init.headers.authorization === `Bearer ${LINODE_TOKEN}` ? 200 : 401 }))
  const clouds = createRegistryClouds({ vault: () => vault, fetch: () => fetch, settings: () => ({}), env: {} })
  await assert.rejects(clouds.connect(USER, 'linode', { token: 'short' }), { code: 'invalid_key' })
  await assert.rejects(clouds.connect(USER, 'linode', { token: 'b'.repeat(64) }), { code: 'invalid_key' })
  assert.equal(vault.rows.size, 0)
  assert.deepEqual(await clouds.connect(USER, 'linode', { token: LINODE_TOKEN }), { connected: true })
  assert.deepEqual(calls.map((c) => [c.method, new URL(c.url).origin, new URL(c.url).pathname]), [['GET', 'https://api.linode.com', '/v4/linode/instances'], ['GET', 'https://api.linode.com', '/v4/linode/instances']])
  assert.equal(vault.rows.get(`${USER} infra:linode`).token, LINODE_TOKEN)
  const row = await clouds.option(USER, 'linode')
  assert.equal(row.connected, true)
  assert.ok(!JSON.stringify(row).includes(LINODE_TOKEN), 'never shown back')
  await clouds.disconnect(USER, 'linode')
  assert.equal(vault.rows.size, 0)
})

test('Scaleway: the three values checked as Scaleway writes them, then with one GET; sealed together', async () => {
  const vault = memoryVault()
  const { fetch, calls } = recordingFetch((url, init) => new Response('{"servers":[]}', { status: init.headers['X-Auth-Token'] === SCW.secretKey ? 200 : 401 }))
  const clouds = createRegistryClouds({ vault: () => vault, fetch: () => fetch, settings: () => ({}), env: {} })
  await assert.rejects(clouds.connect(USER, 'scaleway', { ...SCW, accessKey: 'nope' }), { code: 'invalid_key' })
  assert.equal(calls.length, 0, 'nothing sent for a key that is not one')
  await assert.rejects(clouds.connect(USER, 'scaleway', { ...SCW, secretKey: '99999999-2222-3333-4444-555555555555' }), { code: 'invalid_key' })
  assert.deepEqual(await clouds.connect(USER, 'scaleway', SCW), { connected: true })
  assert.ok(calls.every((c) => c.method === 'GET' && c.url.startsWith('https://api.scaleway.com/instance/v1/zones/fr-par-1/servers?')))
  assert.deepEqual(JSON.parse(vault.rows.get(`${USER} ${SCALEWAY_ADDRESS}`).token), SCW)
  assert.ok(!JSON.stringify(await clouds.option(USER, 'scaleway')).includes(SCW.secretKey))
})

test('AWS: Connect opens AWS\'s own stack page for a new ExternalId; the account number is checked by taking the role once and nothing listed', async () => {
  const vault = memoryVault()
  const { fetch, calls } = recordingFetch(() => new Response(STS_ANSWER, { status: 200, headers: { 'content-type': 'text/xml' } }))
  const clouds = createRegistryClouds({ vault: () => vault, fetch: () => fetch, settings: () => ready, env: AWS_ENV })
  await assert.rejects(clouds.connect(USER, 'aws', { step: 'finish', accountId: '123456789012' }), { code: 'not_started' })
  const begun = await clouds.connect(USER, 'aws', { step: 'start' })
  assert.equal(begun.connected, false)
  const link = new URL(begun.link)
  assert.equal(link.hostname, 'us-east-1.console.aws.amazon.com')
  assert.match(begun.link, /param_ExternalId=sbx-[a-f0-9]{32}/)
  assert.ok(!begun.link.includes('test-principal-secret'), 'the principal\'s key never leaves')
  assert.equal((await clouds.option(USER, 'aws')).waiting, true)
  await assert.rejects(clouds.connect(USER, 'aws', { step: 'finish', accountId: '12345' }), { code: 'invalid_request' })
  assert.deepEqual(await clouds.connect(USER, 'aws', { step: 'finish', accountId: '1234-5678-9012' }), { connected: true })
  assert.equal(calls.length, 1, 'one AssumeRole, nothing listed')
  assert.equal(new URL(calls[0].url).hostname, 'sts.us-east-1.amazonaws.com')
  const kept = JSON.parse(vault.rows.get(`${USER} infra:aws`).token)
  assert.deepEqual(Object.keys(kept).sort(), ['accountId', 'externalId', 'roleName'])
  assert.equal(kept.accountId, '123456789012')
  assert.equal((await clouds.option(USER, 'aws')).connected, true)
  // a role AWS refuses is not kept
  const other = memoryVault()
  const refusing = createRegistryClouds({ vault: () => other, fetch: () => async () => new Response('<ErrorResponse><Error><Code>AccessDenied</Code></Error></ErrorResponse>', { status: 403 }), settings: () => ready, env: AWS_ENV })
  await refusing.connect(USER, 'aws', { step: 'start' })
  await assert.rejects(refusing.connect(USER, 'aws', { step: 'finish', accountId: '123456789012' }), { code: 'invalid_key' })
  assert.equal(JSON.parse(other.rows.get(`${USER} infra:aws`).token).accountId, undefined, 'still waiting: nothing connected')
})

test('Google Cloud and Azure: never connected with a pasted value, never read without a sign-in', async () => {
  const vault = memoryVault()
  const clouds = createRegistryClouds({ vault: () => vault, fetch: () => null, settings: () => ready, env: {} })
  await assert.rejects(clouds.connect(USER, 'gcp', {}), { code: 'not_set_up' })
  await assert.rejects(clouds.connect(USER, 'azure', {}), { code: 'not_set_up' })
  const started = []
  const signIns = { ready: async () => true, status: async () => ({ connected: false }), contextOf: async () => null, start: async (...args) => { started.push(args); return { flowId: 'f1', authHost: 'vendor' } } }
  const on = createRegistryClouds({ vault: () => vault, fetch: () => null, settings: () => ready, env: {}, signIns: () => signIns })
  assert.deepEqual(await on.connect(USER, 'gcp', { token: 'x'.repeat(30) }), { connected: false, flowId: 'f1', authHost: 'vendor' })
  assert.deepEqual(started, [[USER, 'gcp', { directory: undefined }]], 'what was pasted goes nowhere')
  assert.equal(vault.rows.size, 0)
  for (const id of ['gcp', 'azure']) assert.deepEqual(await on.read(USER, id, { projects: ['shop-prod'] }), { provider: id, ok: false, error: 'sign_in_needed' })
})

test('AWS: a second Connect keeps the role already begun (a stack may be made for it) and never unseats a connection that works', async () => {
  const vault = memoryVault()
  const { fetch } = recordingFetch(() => new Response(STS_ANSWER, { status: 200, headers: { 'content-type': 'text/xml' } }))
  const clouds = createRegistryClouds({ vault: () => vault, fetch: () => fetch, settings: () => ready, env: AWS_ENV })
  const first = await clouds.connect(USER, 'aws', { step: 'start' })
  assert.deepEqual(await clouds.connect(USER, 'aws', { step: 'start' }), first, 'the same external ID and role')
  assert.equal((await clouds.option(USER, 'aws')).link, first.link, 'still there after the page is reloaded')
  await clouds.connect(USER, 'aws', { step: 'finish', accountId: '1234 5678 9012' })
  const kept = vault.rows.get(`${USER} infra:aws`).token
  assert.deepEqual(await clouds.connect(USER, 'aws', { step: 'start' }), { connected: true })
  assert.equal(vault.rows.get(`${USER} infra:aws`).token, kept)
  // the account number as AWS's console writes it passes the check that keeps an autofilled password out
  assert.match('1234-5678-9012', SECRET_FORMATS['aws.accountId'].pattern)
  assert.doesNotMatch('me@example.com', SECRET_FORMATS['aws.accountId'].pattern)
})

test('Kubernetes: a run reads only the person\'s own clusters, through snapshotsFor(owner); workloads only, the cluster\'s own namespaces never drift', async () => {
  const service = k8sService()
  const clouds = createRegistryClouds({ vault: () => memoryVault(), fetch: () => null, settings: () => ready, env: {}, kubernetes: () => service })
  const live = await clouds.read(USER, 'kubernetes', {})
  assert.deepEqual(service.asked, [[USER, 'c1']], 'only the active cluster, as its owner')
  assert.equal(live.ok, true)
  assert.deepEqual(live.kinds, ['workload'])
  assert.deepEqual(live.partial, ['workload'], 'a workload is never called missing: a manifest may be for another cluster')
  assert.deepEqual(live.resources.map((r) => [r.name, r.ns, Boolean(r.auto)]).sort(), [['checkout', 'shop', false], ['coredns', 'kube-system', true], ['stray-worker', 'shop', false], ['web-nginx', 'shop', false]])
  // someone else asking reads nothing
  assert.deepEqual(await clouds.read('someone-else', 'kubernetes', {}), { provider: 'kubernetes', ok: false, error: 'sign_in_needed' })
  const row = await clouds.option(USER, 'kubernetes')
  assert.deepEqual([row.connected, row.clusters.map((c) => c.state)], [true, ['active', 'waiting']])
  // drift: what the manifests and charts declare is accounted for; the rest is "running, not in any repository"
  const models = [{ repo: 'acme/ops', resources: [], clusters: [{ namespaces: { shop: [{ key: 'k8s:acme/ops:prod:shop/Deployment/checkout', kind: 'Deployment', name: 'checkout' }] } }], charts: [{ name: 'nginx', file: 'charts/web/Chart.yaml' }] }]
  const drift = findDrift(models, [live])
  assert.deepEqual(drift.items.map((d) => [d.type, d.name, d.ns]), [['unmanaged', 'stray-worker', 'shop']])
})

test('a registry run as the recipe\'s answer: kinds mapped, what a cloud makes itself marked, a cut-short or refused list calls nothing missing', async () => {
  const resources = [
    { id: 'i-1', provider: 'aws', kind: 'compute', name: 'bastion', region: 'us-east-1', attrs: {} },
    { id: 'i-2', provider: 'aws', kind: 'compute', name: 'eks-node-1', region: 'us-east-1', parentId: 'ng-1', attrs: {} },
    { id: 'ng-1', provider: 'aws', kind: 'nodePool', name: 'general', region: 'us-east-1', attrs: {} },
    { id: 'db-1', provider: 'aws', kind: 'database', name: 'orders', region: 'us-east-1', attrs: { status: 'available' } },
    { id: 'z-1', provider: 'aws', kind: 'dns', name: 'acme.com', attrs: {} },
    { id: 's-1', provider: 'aws', kind: 'subnet', name: 'private-a', attrs: {} },
  ]
  const full = liveFromInventory('aws', { resources, runs: [{ provider: 'aws', count: 6, partial: false, gaps: 0 }], partialProviders: [] }, { regions: [] })
  assert.deepEqual(full.resources.map((r) => [r.kind, r.name, Boolean(r.auto)]), [['server', 'bastion', false], ['server', 'eks-node-1', true], ['database', 'orders', false], ['domain', 'acme.com', false]])
  assert.deepEqual([full.partial, full.regions, full.regionScoped], [[], ['us-east-1'], true], 'AWS reads us-east-1 when no region is picked')
  const cut = liveFromInventory('aws', { resources, runs: [{ provider: 'aws', partial: true, gaps: 0 }], partialProviders: ['aws'] })
  assert.deepEqual([cut.partial, cut.partialRun], [infraProvider('aws').kinds, true], 'partialProviders: every kind it lists is partial')
  const refused = liveFromInventory('aws', { resources, runs: [{ provider: 'aws', partial: false, gaps: 1 }], partialProviders: [] })
  assert.deepEqual([refused.partial, refused.partialRun], [infraProvider('aws').kinds, undefined], 'a list the role may not read: nothing called missing, but not a cut-short run either')
  assert.deepEqual(liveFromInventory('aws', { resources: [], runs: [{ provider: 'aws', error: { code: 'needs_sign_in' } }], partialProviders: ['aws'] }), { provider: 'aws', ok: false, error: 'sign_in_needed' })
  assert.deepEqual(liveFromInventory('aws', { resources: [], runs: [{ provider: 'aws', error: { code: 'throttled' } }], partialProviders: ['aws'] }), { provider: 'aws', ok: false, error: 'throttled' })

  const models = [{ repo: 'acme/ops', resources: [
    { key: 'tf:db', source: 'tf', provider: 'aws', kind: 'database', name: 'orders', tfName: 'orders', region: 'us-east-1' },
    { key: 'tf:cache', source: 'tf', provider: 'aws', kind: 'cache', name: 'sessions', tfName: 'sessions', region: 'us-east-1' },
    { key: 'tf:eu', source: 'tf', provider: 'aws', kind: 'server', name: 'eu-worker', tfName: 'eu', region: 'eu-west-1' },
    { key: 'tf:where', source: 'tf', provider: 'aws', kind: 'bucket', name: 'assets', tfName: 'assets', region: null },
  ] }]
  const whole = findDrift(models, [full])
  assert.deepEqual(whole.items.filter((d) => d.type === 'missing').map((d) => d.name), ['sessions'], 'read whole: a declared cache in a region read is missing; another region and an unknown one are not')
  assert.deepEqual(whole.items.filter((d) => d.type === 'unmanaged').map((d) => d.name).sort(), ['acme.com', 'bastion'])
  for (const live of [cut, refused]) assert.deepEqual(findDrift(models, [live]).items.filter((d) => d.type === 'missing'), [], 'nothing missing from a run that did not read everything')
})

test('inventoryAll\'s partialProviders reaches the recipe: a capped provider calls nothing missing, and a later run names nothing gone', async () => {
  const github = createFakeGithub()
  github.addRepo('acme/ops', { files: { 'infra/main.tf': 'resource "aws_db_instance" "orders" {\n  identifier = "orders"\n}\nresource "aws_elasticache_cluster" "sessions" {\n  cluster_id = "sessions"\n}\n' } })
  const ledger = memoryLedger()
  let answer = null
  const clouds = { list: async () => answer }
  const runWith = async (live, now) => {
    answer = live
    const t = createTestContext({ github, config: { repos: ['acme/ops'], live: [{ provider: 'aws' }] }, ledger, now: () => now, vendors: { clouds } })
    t.ctx.vendor.clouds = clouds
    const out = await infra.run(t.ctx)
    return { out, log: t.log }
  }
  const all = [{ id: 'db-1', kind: 'database', name: 'orders', region: 'us-east-1' }, { id: 'i-9', kind: 'server', name: 'old-box', region: 'us-east-1' }]
  const first = liveFromInventory('aws', { resources: all.map((r) => ({ ...r, provider: 'aws', kind: r.kind === 'server' ? 'compute' : r.kind, attrs: {} })), runs: [{ provider: 'aws', partial: false, gaps: 0 }], partialProviders: [] })
  const a = await runWith(first, Date.parse('2026-12-03T12:00:00Z'))
  const board = a.out.desired.slates.find((s) => s.role === 'infra-drift')
  assert.ok(board, 'the drift board')
  const capped = liveFromInventory('aws', { resources: [{ id: 'db-1', provider: 'aws', kind: 'database', name: 'orders', region: 'us-east-1', attrs: {} }], runs: [{ provider: 'aws', partial: true, gaps: 0 }], partialProviders: ['aws'] })
  const b = await runWith(capped, Date.parse('2026-12-03T18:00:00Z'))
  const kept = ledger.rows.get('live:aws').data
  assert.equal(kept.partialRun, true)
  assert.deepEqual(kept.partial, infraProvider('aws').kinds)
  const drift = findDrift([ledger.rows.get('model:acme/ops').data], [kept])
  assert.deepEqual(drift.items.filter((d) => d.type === 'missing'), [], 'sessions is not called missing from a capped run')
  assert.ok(b.out.summary)
})

test('the clouds vendor lists all ten, sends registry clouds to the registry, and keeps Hetzner\'s key as before', async () => {
  const saved = new Map()
  const registry = {
    option: async (userId, id) => ({ value: id, label: id, via: infraProvider(id).via, connected: false, available: id === 'linode' }),
    read: async (userId, id, { regions }) => ({ provider: id, ok: true, kinds: [], partial: [], resources: [], regions }),
    connect: async (userId, id, given) => ({ connected: true, id, keys: Object.keys(given).sort() }),
    disconnect: async (userId, id) => ({ connected: false, id }),
  }
  const vendor = createCloudsVendor({
    tokenFor: async (u, a) => saved.get(`${u} ${a}`) || null, saveKey: async (u, a, t) => saved.set(`${u} ${a}`, t), removeKey: async () => {}, hasCredential: async () => false,
    mcpSession: async () => { throw new Error('no session') }, restGet: async () => ({ servers: [] }), registry,
  })
  const listed = await vendor.connections(USER)
  assert.deepEqual(listed.map((o) => o.value), INFRA_PROVIDER_IDS)
  assert.ok(listed.filter((o) => !infraProvider(o.value).registry).every((o) => o.available === true))
  assert.deepEqual((await vendor.connectKey(USER, 'scaleway', SCW)).keys, ['accessKey', 'projectId', 'secretKey'])
  assert.deepEqual((await vendor.connectKey(USER, 'aws', { step: 'start' })).id, 'aws')
  // Restated 2026-12-21: a sign-in cloud goes to its own sign-in, which ignores a pasted key (the test above)
  assert.equal((await vendor.connectKey(USER, 'gcp', {})).id, 'gcp')
  assert.deepEqual(await vendor.connectKey(USER, 'hetzner', 'good-token-0123456789abcdef'), { connected: true }, 'a bare token still connects Hetzner')
  const session = await vendor.session({ ownerId: USER })
  assert.deepEqual(await session.list({ provider: 'linode', regions: ['us-east'] }), { provider: 'linode', ok: true, kinds: [], partial: [], resources: [], regions: ['us-east'] })
  const none = createCloudsVendor({ tokenFor: async () => null, saveKey: async () => {}, removeKey: async () => {}, hasCredential: async () => false, mcpSession: async () => null, restGet: async () => ({}) })
  assert.deepEqual(await (await none.session({ ownerId: USER })).list({ provider: 'aws' }), { provider: 'aws', ok: false, error: 'not_set_up' })
})

test('the keys a person pastes for a cloud are kept by the connectors sweep until they forget them', async () => {
  const hasAccount = createAccountRecords({ linear: { get: async () => null }, miro: { get: async () => null }, vanta: { get: async () => null }, evidence: { get: async () => null } })
  for (const address of INFRA_KEY_ADDRESSES) {
    assert.equal(credentialKind(address), 'infra', address)
    assert.equal(await hasAccount({ ownerId: USER, address }), true, address)
  }
  assert.ok(INFRA_KEY_ADDRESSES.includes('https://api.hetzner.cloud/v1'), 'Hetzner\'s key too (its address is an https one)')
  assert.equal(credentialKind('https://mcp.vultr.com/mcp'), 'mcp', 'a hosted MCP cloud is still its integration row\'s')
})

test('recipes.clouds.connect takes the new clouds, keeps no idempotency record, and marks every secret write-only', () => {
  const actions = recipeActions(() => ({}))
  const connect = actions.find((a) => a.id === 'recipes.clouds.connect')
  assert.equal(connect.idempotency, 'none')
  assert.deepEqual(connect.input.properties.provider.enum, ['hetzner', 'linode', 'scaleway', 'aws', 'gcp', 'azure'])
  for (const key of ['token', 'accessKey', 'secretKey']) assert.equal(connect.input.properties[key].writeOnly, true, key)
  assert.deepEqual(connect.principals, ['person'])
  const disconnect = actions.find((a) => a.id === 'recipes.clouds.disconnect')
  assert.deepEqual(disconnect.input.properties.provider.enum, ['hetzner', 'linode', 'scaleway', 'aws', 'gcp', 'azure'])
})

test('a registry read only ever goes through the providers\' own read-only guards (inventoryAll over stubbed fetches)', async () => {
  const sent = []
  const fetch = async (url, init = {}) => {
    sent.push([init.method || 'GET', String(url)])
    return new Response(JSON.stringify({ data: [], page: 1, pages: 1, results: 0 }), { status: 200 })
  }
  const out = await inventoryAll([{ provider: 'linode', ctx: { fetch, token: async () => LINODE_TOKEN }, regions: [] }])
  assert.equal(out.runs[0].error, undefined)
  assert.ok(sent.length > 0 && sent.every(([method, url]) => method === 'GET' && url.startsWith('https://api.linode.com/v4/')))
  assert.equal(INFRA_PROVIDERS.filter((p) => p.registry).length, 6)
})

test('what every account or network starts with is never drift: AWS default VPC and "default" security group, Google Cloud default-allow rules, Scaleway defaults', () => {
  const ran = (id, resources) => liveFromInventory(id, { resources: resources.map((r) => ({ provider: id, region: 'us-east-1', attrs: {}, ...r })), runs: [{ provider: id, partial: false, gaps: 0 }], partialProviders: [] })
  const aws = ran('aws', [
    { id: 'vpc-0abc', kind: 'network', name: 'vpc-0abc', attrs: { isDefault: true } },
    { id: 'sg-1', kind: 'firewall', name: 'default' },
    { id: 'sg-2', kind: 'firewall', name: 'web-ingress' },
  ])
  const gcp = ran('gcp', [{ id: 'fw-1', kind: 'firewall', name: 'default-allow-ssh' }, { id: 'fw-2', kind: 'firewall', name: 'allow-web' }])
  const scw = ran('scaleway', [
    { id: 'vpc-1', kind: 'network', name: 'my-vpc', attrs: { is_default: true } },
    { id: 'sg-3', kind: 'firewall', name: 'Default security group', attrs: { project_default: true } },
  ])
  const none = [{ repo: 'acme/ops', resources: [] }]
  assert.deepEqual(findDrift(none, [aws]).items.map((d) => d.name), ['web-ingress'])
  assert.deepEqual(findDrift(none, [gcp]).items.map((d) => d.name), ['allow-web'])
  assert.deepEqual(findDrift(none, [scw]).items, [])
})

test('a run with a list not read, or other regions than last time, names nothing gone since the last read', async () => {
  const github = createFakeGithub()
  github.addRepo('acme/ops', { files: { 'infra/main.tf': 'resource "aws_db_instance" "orders" {\n  identifier = "orders"\n}\n' } })
  const ledger = memoryLedger()
  let answer = null
  const clouds = { list: async () => answer }
  const runWith = async (live, now, regions) => {
    answer = live
    const t = createTestContext({ github, config: { repos: ['acme/ops'], live: [{ provider: 'aws', ...(regions && { regions }) }] }, ledger, now: () => now, vendors: { clouds } })
    t.ctx.vendor.clouds = clouds
    await infra.run(t.ctx)
    return t.log.filter((l) => l.code === 'cloud_changed').map((l) => l.msg)
  }
  const res = (list) => list.map(([id, name]) => ({ id, provider: 'aws', kind: 'database', name, region: 'us-east-1', attrs: {} }))
  const whole = (list) => liveFromInventory('aws', { resources: res(list), runs: [{ provider: 'aws', partial: false, gaps: 0 }], partialProviders: [] })
  await runWith(whole([['db-1', 'orders'], ['db-2', 'billing']]), Date.parse('2026-12-03T12:00:00Z'))
  const refused = liveFromInventory('aws', { resources: res([['db-1', 'orders']]), runs: [{ provider: 'aws', partial: false, gaps: 1 }], partialProviders: [] })
  assert.equal(refused.unread, true)
  const b = await runWith(refused, Date.parse('2026-12-03T18:00:00Z'))
  assert.ok(b.every((m) => !/[1-9]\d* gone/.test(m)), `a list not read names nothing gone: ${b}`)
  assert.equal(ledger.rows.get('live:aws').data.unread, true)
  await runWith(whole([['db-1', 'orders'], ['db-2', 'billing']]), Date.parse('2026-12-04T00:00:00Z'))
  const c = await runWith(whole([['db-3', 'eu-orders']]), Date.parse('2026-12-04T06:00:00Z'), ['eu-west-1'])
  assert.ok(c.every((m) => !/[1-9]\d* gone/.test(m)), `other regions name nothing gone: ${c}`)
  const d = await runWith(whole([]), Date.parse('2026-12-04T12:00:00Z'), ['eu-west-1'])
  assert.ok(d.some((m) => /0 new and 1 gone/.test(m)), `the same regions read whole still name what is gone: ${d}`)
})

test('a scheduled run over all ten, end to end with stubbed clouds: off ones say so, read ones reach the drift board, nothing is written, no key is kept anywhere the run writes', async () => {
  const github = createFakeGithub()
  github.addRepo('acme/ops', { files: {
    'infra/main.tf': 'resource "linode_instance" "web" {\n  label = "web"\n}\nresource "hcloud_server" "api" {\n  name = "api"\n}\nresource "aws_db_instance" "orders" {\n  identifier = "orders"\n}\n',
    'k8s/checkout.yaml': 'apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: checkout\n  namespace: shop\n',
  } })
  const HETZNER_TOKEN = 'h'.repeat(40)
  const vault = memoryVault()
  await vault.save({ userId: USER, address: 'infra:linode', kind: 'key', tokens: { accessToken: LINODE_TOKEN } })
  const { fetch, calls } = recordingFetch((url) => {
    const path = new URL(url).pathname
    const data = path === '/v4/linode/instances' ? [{ id: 7, label: 'stray-box', region: 'us-east', status: 'running', type: 'g6-standard-1', ipv4: [] }] : []
    return new Response(JSON.stringify({ data, page: 1, pages: 1, results: data.length }), { status: 200, headers: { 'content-type': 'application/json' } })
  })
  // AWS, Google Cloud and Azure are not set up here; Kubernetes is
  const registry = createRegistryClouds({ vault: () => vault, fetch: () => fetch, settings: () => ({ infra: { kubernetes: { enabled: true } } }), env: {}, kubernetes: () => k8sService() })
  const rest = []
  const vendor = createCloudsVendor({
    registry,
    tokenFor: async (u, a) => (a === infraProvider('hetzner').address ? HETZNER_TOKEN : null),
    saveKey: async () => {}, removeKey: async () => {}, hasCredential: async () => false,
    mcpSession: async () => { throw Object.assign(new Error('Connect this cloud again.'), { code: 'needs_sign_in' }) },
    restGet: async (url) => { rest.push(url); return { servers: [{ id: 1, name: 'api', status: 'running', datacenter: { location: { name: 'fsn1' } } }], meta: { pagination: { next_page: null } } } },
  })
  const t = createTestContext({ github, config: { repos: ['acme/ops'], live: INFRA_PROVIDER_IDS.map((provider) => ({ provider })) }, ledger: memoryLedger(), now: () => Date.parse('2026-12-03T12:00:00Z') })
  t.ctx.vendor.clouds = await vendor.session({ ownerId: USER })
  const out = await infra.run(t.ctx)

  const unanswered = t.log.filter((l) => l.code === 'cloud_unanswered').map((l) => l.msg.split(':')[0]).sort()
  assert.deepEqual(unanswered, ['aws', 'azure', 'digitalocean', 'gcp', 'ovhcloud', 'scaleway', 'vultr'], 'not set up, not connected: each said, none fails the run')
  assert.ok(t.log.some((l) => l.code === 'cloud_unanswered' && /^aws: it is not on here yet/.test(l.msg)))
  assert.ok(calls.length > 0 && calls.every((c) => c.method === 'GET' && c.url.startsWith('https://api.linode.com/v4/')), 'Linode: GETs only')
  assert.ok(rest.every((u) => u.startsWith('https://api.hetzner.cloud/v1/')), 'Hetzner: its API only')

  const board = out.desired.slates.find((s) => s.role === 'infra-drift')
  assert.ok(board, 'the drift board')
  const text = JSON.stringify(board)
  for (const name of ['stray-box', 'stray-worker', 'orders']) assert.equal(text.includes(name), name !== 'orders', `${name} on the board: ${name !== 'orders'}`)
  assert.ok(!text.includes('coredns'), 'a cluster\'s own namespaces never count')
  const drift = findDrift([t.ledger.rows.get('model:acme/ops').data], ['linode', 'hetzner', 'kubernetes'].map((p) => t.ledger.rows.get(`live:${p}`).data))
  assert.deepEqual(drift.items.map((d) => [d.type, d.provider, d.name]).sort(), [['missing', 'linode', 'web'], ['unmanaged', 'kubernetes', 'stray-worker'], ['unmanaged', 'kubernetes', 'web-nginx'], ['unmanaged', 'linode', 'stray-box']])

  const kept = JSON.stringify({ slates: out.desired, ledger: [...t.ledger.rows.values()], log: t.log, events: t.events })
  for (const secret of [LINODE_TOKEN, HETZNER_TOKEN]) assert.ok(!kept.includes(secret), 'no key in anything the run keeps')
})

test('drift matches what AWS, Linode and Scaleway call a declared resource: identifier, label, a Name tag; one they name themselves is matched by any name, never called missing', () => {
  const tf = [
    'resource "aws_db_instance" "main" {\n  identifier = "orders-prod"\n}',
    'resource "aws_instance" "bastion" {\n  instance_type = "t3.micro"\n  tags = {\n    Name = "jump-1"\n  }\n}',
    'resource "aws_security_group" "web" {\n  description = "web"\n}',
    'resource "linode_instance" "app" {\n  label = "app-1"\n  region = "us-east"\n}',
    'resource "scaleway_instance_server" "api" {\n  name = "api-1"\n  zone = "fr-par-1"\n}',
    'resource "scaleway_rdb_instance" "db" {\n  name = "main-db"\n}',
  ].join('\n')
  const blocks = terraformFacts('infra/main.tf', tf).terraform
  const model = buildInfraModel({ repo: 'acme/ops', facts: { 'infra/main.tf': { terraform: blocks } } })
  const named = Object.fromEntries(model.resources.filter((r) => r.source === 'tf').map((r) => [r.tfId, [r.provider, r.kind, r.name, r.namePattern ?? null]]))
  assert.deepEqual(named, {
    'aws_db_instance.main': ['aws', 'database', 'orders-prod', null],
    'aws_instance.bastion': ['aws', 'server', 'jump-1', null],
    'aws_security_group.web': ['aws', 'firewall', 'web', '*'],
    'linode_instance.app': ['linode', 'server', 'app-1', null],
    'scaleway_instance_server.api': ['scaleway', 'server', 'api-1', null],
    'scaleway_rdb_instance.db': ['scaleway', 'database', 'main-db', null],
  })
  const ran = (id, resources) => liveFromInventory(id, { resources: resources.map((r) => ({ provider: id, attrs: {}, ...r })), runs: [{ provider: id, partial: false, gaps: 0 }], partialProviders: [] })
  const live = [
    ran('aws', [{ id: 'db', kind: 'database', name: 'orders-prod', region: 'us-east-1' }, { id: 'i', kind: 'compute', name: 'jump-1', region: 'us-east-1' }, { id: 'sg', kind: 'firewall', name: 'terraform-20261203', region: 'us-east-1' }]),
    ran('linode', [{ id: 'l', kind: 'compute', name: 'app-1', region: 'us-east' }]),
    ran('scaleway', [{ id: 's', kind: 'compute', name: 'api-1', region: 'fr-par-1' }, { id: 'r', kind: 'database', name: 'main-db', region: 'fr-par' }]),
  ]
  assert.deepEqual(findDrift([model], live).items, [], 'every declared resource found by the name its cloud shows')
})
