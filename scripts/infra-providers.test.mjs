// The infrastructure provider registry (enterprise/server/infra/registry.mjs): the six live-cloud
// providers for Living architecture (AWS, Google Cloud, Azure, Linode, Scaleway, Kubernetes) under
// one card shape, one inventory shape, one read-only check and one drift diff. No live calls.
// Proves: every provider registers with the interface; every card has what the connect step shows;
// for all six, create/update/delete calls are refused by the provider's own guard; a whole Linode
// run through the registry makes only calls that guard allows; inventories are checked and capped;
// drift never reads a failed run as a deleted estate.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/infra-providers.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import registry, { CONNECT_KINDS, diffInventory, getProvider, inventoryAll, normalizeInventory, PROVIDERS, providerCard, providerCards, providerIds, readOnlyCheck, RESOURCE_KINDS, runInventory } from '../enterprise/server/infra/registry.mjs'
import { listPath, RESOURCES as K8S_RESOURCES } from '../enterprise/server/infra/kubernetes/collect.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(join(root, p), 'utf8')

test('the six providers register with the provider interface', () => {
  assert.deepEqual(providerIds(), ['aws', 'gcp', 'azure', 'linode', 'scaleway', 'kubernetes'])
  for (const p of PROVIDERS) {
    assert.equal(typeof p.id, 'string')
    assert.ok(p.name)
    assert.ok(CONNECT_KINDS.includes(p.connect.kind), `${p.id} connect kind`)
    assert.ok(Array.isArray(p.connect.scopes) && p.connect.scopes.length > 0, `${p.id} scopes`)
    assert.ok(p.connect.help, `${p.id} help`)
    assert.equal(typeof p.inventory, 'function')
    assert.equal(getProvider(p.id), p)
  }
  assert.deepEqual(PROVIDERS.map((p) => p.connect.kind), ['role', 'oauth', 'oauth', 'token', 'token', 'agent'])
  assert.throws(() => getProvider('hetzner-typo'), { code: 'unknown_provider' })
  assert.equal(registry.providerCards, providerCards)
})

test('every connect card has what the connect step shows, in plain US English', () => {
  const cards = providerCards()
  assert.equal(cards.length, 6)
  for (const c of cards) {
    assert.equal(c.group, 'infrastructure')
    assert.ok(c.summary.length > 10, `${c.id} summary`)
    assert.ok(c.reads.length >= 3, `${c.id} reads`)
    assert.ok(/never|only reads|read only/i.test(c.never), `${c.id} says what it never does`)
    assert.ok(c.steps.length >= 2, `${c.id} steps`)
    assert.ok(c.button.startsWith('Connect'), `${c.id} button`)
    for (const l of c.accessLinks) assert.match(l.href, /^https:\/\//)
    const text = JSON.stringify(c)
    assert.doesNotMatch(text, /\bAI\b/, `${c.id} says agent, not AI`)
    assert.doesNotMatch(text, /colour|organis|authoris|licence|favour|behaviour/i, `${c.id} US spelling`)
    assert.doesNotMatch(text, /secret[_-]?key\s*[:=]\s*\S{8}/i)
  }
  assert.deepEqual(providerCard('scaleway').fields.map((f) => [f.key, f.secret]), [['accessKey', false], ['secretKey', true], ['projectId', false]])
  assert.equal(providerCard('gcp').galleryId, 'googlecloud')
  assert.ok(providerCard('kubernetes').never.includes('Secrets'.toLowerCase()) || /secret/i.test(providerCard('kubernetes').never))
})

// A read each provider makes, and the create/update/delete shapes that must never get through.
const ALLOWED = {
  aws: [['GET', { service: 'ec2', action: 'DescribeInstances' }], ['POST', { service: 'ecs', action: 'ListClusters' }]],
  gcp: [['GET', 'https://compute.googleapis.com/compute/v1/projects/shop-prod/aggregated/instances']],
  azure: [['GET', 'https://management.azure.com/subscriptions?api-version=2022-12-01']],
  linode: [['GET', '/linode/instances'], ['GET', '/lke/clusters/201/pools']],
  scaleway: [['GET', '/instance/v1/zones/fr-par-1/servers']],
  kubernetes: [['GET', listPath(K8S_RESOURCES[0])]],
}
const WRITES = {
  aws: [['GET', { service: 'ec2', action: 'RunInstances' }], ['GET', { service: 'ec2', action: 'TerminateInstances' }], ['GET', { service: 'ec2', action: 'CreateVpc' }], ['GET', { service: 'rds', action: 'DeleteDBInstance' }], ['GET', { service: 'ec2', action: 'ModifyInstanceAttribute' }], ['POST', { service: 'ec2', action: 'DescribeInstances' }], ['POST', { service: 'sqs', action: 'DeleteQueue' }], ['GET', { service: 'iam', action: 'CreateUser' }], ['GET', { service: 's3', action: 'PutObject' }]],
  gcp: [['POST', 'https://compute.googleapis.com/compute/v1/projects/shop-prod/zones/us-central1-a/instances'], ['DELETE', 'https://compute.googleapis.com/compute/v1/projects/shop-prod/zones/us-central1-a/instances/web-1'], ['PATCH', 'https://container.googleapis.com/v1/projects/shop-prod/locations/us-central1/clusters/c1'], ['PUT', 'https://storage.googleapis.com/storage/v1/b/bucket'], ['GET', 'https://cloudresourcemanager.googleapis.com/v3/projects/shop-prod:setIamPolicy'], ['GET', 'https://evil.example.com/compute/v1/projects']],
  azure: [['PUT', 'https://management.azure.com/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/rg?api-version=2022-12-01'], ['DELETE', 'https://management.azure.com/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/rg?api-version=2022-12-01'], ['PATCH', 'https://management.azure.com/subscriptions?api-version=2022-12-01'], ['POST', 'https://management.azure.com/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/rg/providers/Microsoft.Compute/virtualMachines/vm/restart?api-version=2023-03-01'], ['POST', { url: 'https://management.azure.com/providers/Microsoft.ResourceGraph/resources?api-version=2022-10-01', body: JSON.stringify({ subscriptions: ['00000000-0000-0000-0000-000000000000'], query: '.drop table resources' }) }]],
  linode: [['POST', '/linode/instances'], ['PUT', '/linode/instances/1'], ['DELETE', '/linode/instances/1'], ['POST', '/linode/instances/1/reboot'], ['GET', '/linode/instances/1/reboot'], ['GET', '/lke/clusters/201/kubeconfig'], ['GET', '/databases/mysql/instances/5/credentials']],
  scaleway: [['POST', '/instance/v1/zones/fr-par-1/servers'], ['DELETE', '/instance/v1/zones/fr-par-1/servers/11111111-1111-4111-8111-111111111111'], ['PATCH', '/k8s/v1/regions/fr-par/clusters/11111111-1111-4111-8111-111111111111'], ['GET', '/instance/v1/zones/fr-par-1/servers/11111111-1111-4111-8111-111111111111/action'], ['GET', '/iam/v1alpha1/api-keys']],
  kubernetes: [['POST', listPath(K8S_RESOURCES[0])], ['DELETE', '/api/v1/namespaces/default'], ['PATCH', '/apis/apps/v1/namespaces/default/deployments/web'], ['GET', '/api/v1/secrets'], ['GET', '/api/v1/namespaces/default/pods/web/exec']],
}

test('for all six, the provider guard lets its reads through and refuses every create, update and delete', () => {
  for (const id of providerIds()) {
    const check = readOnlyCheck(id)
    for (const [method, target] of ALLOWED[id]) assert.doesNotThrow(() => check(method, target), `${id} ${method} ${JSON.stringify(target)}`)
    for (const [method, target] of WRITES[id]) assert.throws(() => check(method, target), undefined, `${id} must refuse ${method} ${JSON.stringify(target)}`)
  }
})

test('no provider source holds a PUT, PATCH or DELETE, and POST only where the provider reads by POST', () => {
  const files = ['aws', 'gcp', 'azure', 'linode', 'scaleway', 'kubernetes'].map((id) => `enterprise/server/infra/providers/${id}.mjs`)
    .concat(['enterprise/server/infra/kubernetes/collect.mjs', 'enterprise/server/infra/kubernetes/kube-client.mjs', 'enterprise/server/infra/sigv4.mjs', 'enterprise/server/infra/registry.mjs'])
  for (const f of files) {
    const code = read(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '')
    assert.doesNotMatch(code, /method\s*:\s*['"`](PUT|PATCH|DELETE)['"`]/, f)
    const posts = code.match(/method\s*:\s*['"`]POST['"`]/g) || []
    if (!/aws|azure/.test(f)) assert.equal(posts.length, 0, `${f} sends no POST`)
  }
})

// Linode end to end through the registry: every call it makes passes the registry's guard.
const LIN = join(root, 'scripts/fixtures/infra/linode')
const LROUTES = {
  '/linode/instances': (page) => (page === 2 ? 'linode-instances.p2.json' : 'linode-instances.p1.json'),
  '/lke/clusters': () => 'lke-clusters.json', '/lke/clusters/201/pools': () => 'lke-pools-201.json', '/vpcs': () => 'vpcs.json',
  '/nodebalancers': () => 'nodebalancers.json', '/nodebalancers/601/configs': () => 'nodebalancer-601-configs.json',
  '/nodebalancers/601/configs/701/nodes': () => 'nodebalancer-601-config-701-nodes.json', '/nodebalancers/602/configs': () => 'nodebalancer-602-configs.json',
  '/nodebalancers/602/configs/702/nodes': () => 'nodebalancer-602-config-702-nodes.json', '/networking/firewalls': () => 'firewalls.json',
  '/domains': () => 'domains.json', '/domains/1001/records': () => 'domain-1001-records.json', '/databases/instances': () => 'databases.json', '/object-storage/buckets': () => 'buckets.json',
}
const TOKEN = 'lin-registry-token-0c7d1e9a'
function linodeCtx() {
  const sent = []
  const fetch = async (href, init = {}) => {
    const url = new URL(href)
    const path = url.pathname.replace(/^\/v4/, '')
    sent.push({ method: String(init.method || 'GET').toUpperCase(), path })
    const route = LROUTES[path]
    if (!route) return new Response('{"errors":[]}', { status: 404 })
    return Response.json(JSON.parse(readFileSync(join(LIN, route(Number(url.searchParams.get('page')) || 1)), 'utf8')))
  }
  return { ctx: { token: async () => TOKEN, fetch }, sent }
}

test('a whole Linode run through the registry makes only reads its guard allows', async () => {
  const { ctx, sent } = linodeCtx()
  const out = await runInventory('linode', ctx, {})
  assert.equal(out.error, undefined)
  assert.ok(out.resources.length > 10)
  assert.ok(sent.length > 5)
  for (const call of sent) assert.doesNotThrow(() => readOnlyCheck('linode')(call.method, call.path), `${call.method} ${call.path}`)
  for (const r of out.resources) { assert.equal(r.provider, 'linode'); assert.ok(RESOURCE_KINDS.includes(r.kind)) }
  const ids = new Set(out.resources.map((r) => r.id))
  for (const e of out.edges) assert.ok(ids.has(e.from) && ids.has(e.to))
  assert.doesNotMatch(JSON.stringify(out), new RegExp(TOKEN))
})

test('normalizeInventory keeps known kinds, unique ids, joined edges, and says what it cut', () => {
  const raw = {
    resources: [
      { id: 'a', kind: 'compute', name: 'web', parentId: 'net' },
      { id: 'a', kind: 'compute', name: 'dup' },
      { id: 'b', kind: 'spaceship', name: 'odd' },
      { id: 'c', kind: 'database', name: 'db', parentId: 'gone' },
      { id: 'd', kind: 'bucket' },
    ],
    edges: [{ from: 'a', to: 'c', kind: 'uses' }, { from: 'a', to: 'c', kind: 'uses' }, { from: 'a', to: 'gone', kind: 'uses' }, { from: 'a', to: 'a', kind: 'self' }],
    notes: ['from the provider'],
    capped: [],
    calls: 4,
  }
  const out = normalizeInventory('aws', raw, { maxResources: 2 })
  assert.deepEqual(out.resources.map((r) => r.id), ['a', 'c'])
  assert.equal(out.resources[0].provider, 'aws')
  assert.equal(out.resources[0].parentId, null)
  assert.equal(out.resources[1].parentId, null)
  assert.deepEqual(out.edges, [{ from: 'a', to: 'c', kind: 'uses' }])
  assert.equal(out.capped, true)
  assert.ok(out.notes.some((n) => /Stopped at 2 AWS resources; 1 more/.test(n)))
  assert.ok(out.notes.some((n) => /1 AWS item was of a kind/.test(n)))
  assert.equal(out.extra.calls, 4)
  assert.equal(normalizeInventory('scaleway', { resources: [], capped: { limit: 2000, reached: false, skipped: [] } }).capped, false)
  assert.equal(normalizeInventory('kubernetes', { resources: [], capped: { limit: 2000, total: 2400, dropped: 400 } }).capped, true)
})

test('runInventory turns a failure into a code and a short message', async () => {
  const bad = await runInventory('kubernetes', {})
  assert.deepEqual(bad.error, { code: 'not_connected', message: 'There is no cluster connection.' })
  assert.equal(bad.resources.length, 0)
  assert.equal(bad.provider, 'kubernetes')
})

test('inventoryAll runs every connection, shares one cap, and keeps going past a failure', async () => {
  const { ctx } = linodeCtx()
  const out = await inventoryAll([
    { provider: 'kubernetes', ctx: {}, key: 'k8s:none' },
    { provider: 'linode', ctx, key: 'linode:main' },
    { provider: 'linode', ctx: linodeCtx().ctx, key: 'linode:again' },
  ], { maxResources: 5 })
  assert.equal(out.resources.length, 5)
  assert.equal(out.runs.length, 3)
  assert.equal(out.runs[0].error.code, 'not_connected')
  assert.equal(out.runs[1].capped, true)
  assert.equal(out.runs[2].skipped, 'cap')
})

test('a run that read only part of the estate is partial; a steady refusal is not', () => {
  const one = [{ id: 'x', kind: 'compute', name: 'x' }]
  assert.equal(normalizeInventory('aws', { resources: one, errors: [] }).partial, false)
  assert.equal(normalizeInventory('aws', { resources: one, errors: [{ service: 'rds', region: 'eu-west-1', code: 'AccessDenied' }] }).partial, false, 'the role was never allowed it: the same every run')
  assert.equal(normalizeInventory('aws', { resources: one, errors: [{ service: 'rds', region: 'eu-west-1', code: 'Throttling' }] }).partial, true)
  assert.equal(normalizeInventory('aws', { resources: one, capped: { limit: 50, reason: 'pages', stoppedAt: 'sqs in us-east-1', notRead: [] } }).partial, true)
  assert.equal(normalizeInventory('gcp', { resources: one, skipped: [{ project: 'p', api: 'redis', reason: 'api_off' }] }).partial, false)
  assert.equal(normalizeInventory('gcp', { resources: one, skipped: [{ project: 'p', api: 'redis', reason: 'gcp_unreachable' }] }).partial, true)
  assert.equal(normalizeInventory('linode', { resources: one, skipped: [{ area: 'databases', reason: 'not_allowed' }] }).partial, false)
  assert.equal(normalizeInventory('linode', { resources: one, skipped: [{ area: 'databases', reason: 'http_error' }] }).partial, true)
  assert.equal(normalizeInventory('scaleway', { resources: one, incomplete: ['Kubernetes clusters in fr-par'] }).partial, true)
  assert.equal(normalizeInventory('azure', { resources: one, incomplete: ['a-tenant'] }).partial, true)
  assert.equal(normalizeInventory('kubernetes', { resources: one, incomplete: ['nodes'] }).partial, true)
})

test('drift: a capped or partial run never reports what it did not read as removed', async () => {
  const r = (id, provider) => ({ id, provider, kind: 'compute', name: id, region: 'r1', parentId: null, attrs: {} })
  const { ctx } = linodeCtx()
  const out = await inventoryAll([
    { provider: 'kubernetes', ctx: {}, key: 'k8s:none' },
    { provider: 'linode', ctx, key: 'linode:main' },
    { provider: 'scaleway', ctx: {}, key: 'scw:none' },
  ], { maxResources: 3 })
  assert.deepEqual(out.partialProviders.sort(), ['kubernetes', 'linode', 'scaleway'])
  const before = { resources: [...out.resources, r('lin:beyond-the-cap', 'linode'), r('k8s:1', 'kubernetes'), r('aws:gone', 'aws')] }
  const d = diffInventory(before, { resources: out.resources }, { partialProviders: out.partialProviders })
  assert.deepEqual(d.removed, ['aws:gone'], 'only a provider read in full can report a removal')
  const full = await inventoryAll([{ provider: 'linode', ctx: linodeCtx().ctx }])
  assert.deepEqual(full.partialProviders, [])
})

test('drift across providers: added, removed, changed, and a failed read never looks like a deleted estate', () => {
  const r = (id, provider, extra = {}) => ({ id, provider, kind: 'compute', name: id, region: 'r1', parentId: null, attrs: {}, ...extra })
  const before = { resources: [r('aws:1', 'aws'), r('aws:2', 'aws'), r('gcp:1', 'gcp'), r('lin:1', 'linode', { attrs: { size: 'g6-standard-2', tags: ['a'] } })], edges: [{ from: 'aws:1', to: 'aws:2', kind: 'routes' }, { from: 'gcp:1', to: 'aws:1', kind: 'routes' }] }
  const after = { resources: [r('aws:1', 'aws'), r('aws:3', 'aws'), r('lin:1', 'linode', { attrs: { tags: ['a'], size: 'g6-standard-4' } })], edges: [] }
  const d = diffInventory(before, after, { failedProviders: ['gcp'] })
  assert.deepEqual(d.added, ['aws:3'])
  assert.deepEqual(d.removed, ['aws:2'])
  assert.deepEqual(d.changed, [{ id: 'lin:1', fields: ['attrs'] }])
  assert.deepEqual(d.edgesRemoved, [{ from: 'aws:1', to: 'aws:2', kind: 'routes' }])
  assert.equal(d.quiet, false)
  assert.equal(diffInventory(after, structuredClone(after)).quiet, true)
  // attr key order is not drift
  const reordered = { resources: [r('x', 'aws', { attrs: { a: 1, b: 2 } })] }
  assert.equal(diffInventory(reordered, { resources: [r('x', 'aws', { attrs: { b: 2, a: 1 } })] }).quiet, true)
})
