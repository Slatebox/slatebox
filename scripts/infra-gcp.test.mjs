// Google Cloud as a Living architecture infrastructure provider (enterprise/server/infra/providers/gcp.mjs);
// its sign-in is scripts/infra-cloud-connect.test.mjs. Against fixtures recorded from Google's
// documented response shapes (scripts/fixtures/infra/gcp): no live Google calls, no credentials.
//   - the provider's shape (id, name, connect, inventory) and the connect card's words
//   - projects:search, paged, ACTIVE projects only
//   - Cloud Asset Inventory first; when it is off, each service's own list; a list refused for its
//     scope is skipped and named, the rest still land
//   - regions, the resource cap, the page cap, each named in `capped`
//   - nothing secret copied (env, metadata, labels, keys, certificates)
//   - READ-ONLY: every call is a GET to a Google Cloud API host; the guard refuses anything else; the
//     module has no other way to call out
//   - what the person allowed decides which lists are asked for
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/infra-gcp.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import gcpProvider, { API_SCOPES, askScopes, assertReadOnly, ASSET_KINDS, CLOUD_READONLY_SCOPE, errorCode, fullName, GCP_CARD, GCP_HOSTS, GCP_NARROW_READ_SCOPES, GCP_READ_SCOPES, inventory, leftOut, LISTS, listProjects, listsProjects, regionOf, RUN_REGIONS } from '../enterprise/server/infra/providers/gcp.mjs'
import { diffInventory, inventoryAll } from '../enterprise/server/infra/registry.mjs'
import { liveFromInventory } from '../enterprise/server/recipes/vendors/clouds/registry-shape.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const fixture = (name) => JSON.parse(readFileSync(join(here, 'fixtures/infra/gcp', name), 'utf8'))
const KINDS = ['compute', 'network', 'subnet', 'firewall', 'loadBalancer', 'database', 'cache', 'queue', 'bucket', 'dns', 'cdn', 'cluster', 'nodePool', 'namespace', 'workload', 'service', 'ingress', 'function', 'container']
const SECRETS = ['hunter2', 'sk_test_run_env_secret', 'never-here', 'LS0tLS1CRUdJTi', 'do-not-copy', 'ya29.']

// A fake Google: each route a (url) -> [status, body] | null, every call recorded.
function fakeGoogle(overrides = {}) {
  const calls = []
  const tokens = { current: 'ya29.fake-access', renewed: 'ya29.fake-renewed', forced: 0, expired: new Set() }
  const json = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body })
  const routes = [
    [/^cloudresourcemanager\.googleapis\.com\/v3\/projects:search$/, (u) => [200, fixture(u.searchParams.get('pageToken') === 'proj-page-2' ? 'projects-search.page2.json' : 'projects-search.page1.json')]],
    [/^cloudasset\.googleapis\.com\/v1\/projects\/shop-prod:searchAllResources$/, (u) => [200, fixture(u.searchParams.get('pageToken') === 'asset-page-2' ? 'asset-search.shop-prod.page2.json' : 'asset-search.shop-prod.page1.json')]],
    [/^cloudasset\.googleapis\.com\/v1\/projects\/shop-dev:searchAllResources$/, () => [403, fixture('error-service-disabled.json')]],
    [/^compute\.googleapis\.com\/compute\/v1\/projects\/shop-dev\/aggregated\/instances$/, () => [200, fixture('compute-instances.aggregated.json')]],
    [/^compute\.googleapis\.com\/compute\/v1\/projects\/shop-dev\/global\/networks$/, () => [200, fixture('compute-networks.json')]],
    [/^compute\.googleapis\.com\/compute\/v1\/projects\/shop-dev\/aggregated\/subnetworks$/, () => [200, fixture('compute-subnetworks.aggregated.json')]],
    [/^compute\.googleapis\.com\/compute\/v1\/projects\/shop-dev\/global\/firewalls$/, () => [200, fixture('compute-firewalls.json')]],
    [/^compute\.googleapis\.com\/compute\/v1\/projects\/shop-dev\/aggregated\/forwardingRules$/, () => [200, fixture('compute-forwarding-rules.aggregated.json')]],
    [/^container\.googleapis\.com\/v1\/projects\/shop-dev\/locations\/-\/clusters$/, () => [200, fixture('gke-clusters.json')]],
    [/^sqladmin\.googleapis\.com\/v1\/projects\/shop-dev\/instances$/, () => [200, fixture('sql-instances.json')]],
    [/^storage\.googleapis\.com\/storage\/v1\/b$/, () => [200, fixture('storage-buckets.json')]],
    // Cloud Run answers one region at a time and refuses "-" (run v2 services.list: "cannot be the "-" wildcard").
    // Google's page gives the rule, not the error's shape: a 400 is the ordinary one for a bad argument.
    [/^run\.googleapis\.com\/v2\/projects\/[^/]+\/locations\/-\/services$/, () => [400, fixture('error-run-wildcard.json')]],
    [/^run\.googleapis\.com\/v1\/projects\/shop-dev\/locations$/, (u) => [200, fixture(u.searchParams.get('pageToken') === 'locations-2' ? 'run-locations.page2.json' : 'run-locations.page1.json')]],
    [/^run\.googleapis\.com\/v2\/projects\/shop-dev\/locations\/us-east1\/services$/, () => [200, fixture('run-services.json')]],
    [/^run\.googleapis\.com\/v2\/projects\/shop-dev\/locations\/(europe-west1|us-central1)\/services$/, () => [200, {}]],
    [/^dns\.googleapis\.com\/dns\/v1\/projects\/shop-dev\/managedZones$/, () => [200, fixture('dns-zones.json')]],
    [/^redis\.googleapis\.com\/v1\/projects\/shop-dev\/locations\/-\/instances$/, () => [200, fixture('redis-instances.json')]],
    [/^pubsub\.googleapis\.com\/v1\/projects\/shop-dev\/topics$/, (u) => [200, fixture(u.searchParams.get('pageToken') === 'topics-2' ? 'pubsub-topics.page2.json' : 'pubsub-topics.page1.json')]],
    [/^cloudfunctions\.googleapis\.com\/v2\/projects\/shop-dev\/locations\/-\/functions$/, () => [403, fixture('error-scope-insufficient.json')]],
  ]
  async function fetch(url, init = {}) {
    const u = new URL(url)
    calls.push({ method: init.method, url, host: u.host, auth: init.headers?.authorization })
    if (tokens.expired.has(init.headers?.authorization?.slice(7))) return json(401, { error: { code: 401, status: 'UNAUTHENTICATED' } })
    const key = u.host + u.pathname
    for (const [pattern, answer] of [...(overrides.routes || []), ...routes]) {
      if (pattern.test(key)) {
        const [status, body] = answer(u)
        return json(status, body)
      }
    }
    return json(404, { error: { code: 404, status: 'NOT_FOUND' } })
  }
  const ctx = {
    fetch,
    token: async ({ force = false } = {}) => {
      if (force) {
        tokens.forced += 1
        return tokens.renewed
      }
      return tokens.current
    },
  }
  return { ctx, calls, tokens }
}

test('the provider: its id, name, connect (Google sign-in, read-only Cloud scope) and inventory', () => {
  assert.equal(gcpProvider.id, 'gcp')
  assert.equal(gcpProvider.name, 'Google Cloud')
  assert.equal(gcpProvider.connect.kind, 'oauth')
  // Restated 2026-12-22: the narrowest read-only scope each API's own page names, in place of the broader
  // cloud-platform.read-only (which now only stands in where Google does not take one of them).
  assert.deepEqual([...gcpProvider.connect.scopes], ['cloudplatformprojects.readonly', 'compute.readonly', 'container.read-only', 'run.readonly', 'devstorage.read_only', 'ndev.clouddns.readonly', 'redis.read-only'].map((x) => `https://www.googleapis.com/auth/${x}`))
  for (const scope of GCP_READ_SCOPES) assert.match(scope, /read[-_]?only$/, 'never one that can change anything')
  assert.match(gcpProvider.connect.help, /Connect/)
  assert.equal(typeof gcpProvider.inventory, 'function')
  for (const kind of Object.values(ASSET_KINDS)) assert.ok(KINDS.includes(kind), kind)
})

test('the connect card: name, what it reads, how to connect, in plain US words', () => {
  assert.equal(GCP_CARD.name, 'Google Cloud')
  assert.equal(GCP_CARD.signIn, 'google')
  assert.ok(GCP_CARD.reads.length >= 4)
  assert.ok(GCP_CARD.connect.length >= 2 && GCP_CARD.connect[0] === 'Click Connect.')
  assert.deepEqual([...GCP_CARD.scopes], Object.values(GCP_NARROW_READ_SCOPES))
  assert.match(GCP_CARD.never, /never creates, changes or deletes/)
  for (const link of GCP_CARD.accessLinks) assert.match(link.href, /^https:\/\//)
  const words = JSON.stringify(GCP_CARD)
  assert.doesNotMatch(words, /\bAI\b/, 'say agent, not AI')
  assert.doesNotMatch(words, /colour|organis|authoris|licence|behaviour/i, 'US spelling')
})

test('projects: projects:search paged, ACTIVE only', async () => {
  const g = fakeGoogle()
  const projects = await listProjects(g.ctx)
  assert.deepEqual(projects.map((p) => p.projectId), ['shop-prod', 'shop-dev'])
  assert.deepEqual(projects[0], { projectId: 'shop-prod', name: 'Shop (prod)', number: '415104041262' })
  assert.equal(g.calls.filter((c) => c.host === 'cloudresourcemanager.googleapis.com').length, 2)
})

test('inventory: Cloud Asset Inventory where it is on, each list where it is off; edges between what landed', async () => {
  const g = fakeGoogle()
  const out = await inventory(g.ctx, {})
  assert.deepEqual(out.projects, ['shop-prod', 'shop-dev'])
  assert.deepEqual(out.source, { 'shop-prod': 'asset', 'shop-dev': 'lists' })
  // A network and its subnet may share a name ("default"): keyed by kind where they do.
  const byName = Object.fromEntries(out.resources.map((r) => [`${r.attrs.project}/${r.kind === 'subnet' ? 'subnet:' : ''}${r.name}`, r]))
  for (const r of out.resources) {
    assert.equal(r.provider, 'gcp')
    assert.ok(KINDS.includes(r.kind), r.kind)
    assert.match(r.id, /^\/\/[a-z]+\.googleapis\.com\//)
    assert.equal(typeof r.region, 'string')
  }
  assert.equal(new Set(out.resources.map((r) => r.id)).size, out.resources.length, 'ids are unique')
  // Asset path (shop-prod), both pages; the service account is not an infrastructure kind.
  assert.equal(byName['shop-prod/web-1'].kind, 'compute')
  assert.equal(byName['shop-prod/web-1'].region, 'us-central1')
  assert.equal(byName['shop-prod/web-1'].attrs.machineType, 'e2-medium')
  assert.equal(byName['shop-prod/default-pool'].parentId, byName['shop-prod/prod-gke'].id)
  assert.equal(byName['shop-prod/checkout'].kind, 'workload')
  assert.equal(byName['shop-prod/checkout'].parentId, byName['shop-prod/shop'].id)
  assert.equal(byName['shop-prod/orders-db'].attrs.version, 'POSTGRES_15')
  assert.equal(byName['shop-prod/shop-prod-assets'].region, 'us')
  assert.equal(byName['shop-prod/prod-vpc'].parentId, null, 'a project is not a resource')
  assert.ok(!out.resources.some((r) => r.name === 'not drawn'))
  // Lists path (shop-dev).
  const dev = (name) => byName[`shop-dev/${name}`]
  assert.deepEqual(['dev-web', 'default', 'allow-http', 'dev-ilb', 'dev-gke', 'pool-a', 'dev-db', 'shop-dev-uploads', 'dev-api', 'dev.internal.', 'dev-cache', 'orders', 'emails'].map((n) => dev(n)?.kind),
    ['compute', 'network', 'firewall', 'loadBalancer', 'cluster', 'nodePool', 'database', 'bucket', 'container', 'dns', 'cache', 'queue', 'queue'])
  assert.equal(out.resources.filter((r) => r.attrs.project === 'shop-dev' && r.kind === 'subnet').length, 1)
  assert.equal(dev('pool-a').parentId, dev('dev-gke').id)
  assert.equal(dev('pool-a').attrs.machineType, 'e2-standard-4')
  assert.equal(dev('dev-web').region, 'us-east1')
  assert.equal(dev('dev-api').attrs.image, 'us-docker.pkg.dev/shop-dev/app/api', 'no digest')
  const subnet = out.resources.find((r) => r.attrs.project === 'shop-dev' && r.kind === 'subnet')
  assert.equal(subnet.parentId, dev('default').id)
  const has = (from, to, kind) => out.edges.some((e) => e.from === from && e.to === to && e.kind === kind)
  assert.ok(has(byName['shop-prod/web-1'].id, byName['shop-prod/subnet:prod-us'].id, 'network'), 'asset instance -> its subnet')
  assert.ok(has(dev('dev-web').id, subnet.id, 'network'))
  assert.ok(has(dev('allow-http').id, dev('default').id, 'protects'))
  assert.ok(has(dev('dev-gke').id, subnet.id, 'network'))
  assert.ok(has(dev('dev-db').id, dev('default').id, 'network'))
  assert.ok(has(dev('dev-api').id, subnet.id, 'network'))
  assert.ok(has(dev('dev.internal.').id, dev('default').id, 'network'))
  assert.ok(has(dev('dev-cache').id, dev('default').id, 'network'))
  assert.ok(!out.edges.some((e) => e.kind === 'routes'), 'a backend service is not drawn, so its edge is dropped')
  const ids = new Set(out.resources.map((r) => r.id))
  for (const e of out.edges) assert.ok(ids.has(e.from) && ids.has(e.to))
  // What could not be read is named, and the rest still landed.
  assert.deepEqual(out.skipped, [
    // kinds, since 2026-12-21: what the list would have shown, so drift never calls those gone
    { project: 'shop-dev', api: 'cloudasset.searchAllResources', reason: 'api_off', kinds: ['namespace', 'workload', 'service', 'ingress'] },
    { project: 'shop-dev', api: 'cloudfunctions.functions', reason: 'scope', kinds: ['function'] },
  ])
  assert.deepEqual(out.capped, [])
})

test('nothing secret leaves: no env, metadata, labels, keys, certificates or tokens', async () => {
  const g = fakeGoogle()
  const out = JSON.stringify(await inventory(g.ctx, {}))
  for (const secret of SECRETS) assert.ok(!out.includes(secret), secret)
  assert.ok(!out.includes('34.1.2.3') && !out.includes('35.1.1.1'), 'no public addresses')
})

test('regions: only the named regions, plus global and multi-region resources', async () => {
  const g = fakeGoogle()
  const out = await inventory(g.ctx, { regions: ['us-central1'], projects: ['shop-prod'] })
  const names = out.resources.map((r) => r.name)
  assert.ok(names.includes('web-1') && !names.includes('eu-worker'))
  assert.ok(names.includes('prod-vpc'), 'global stays')
  assert.ok(names.includes('shop-prod-assets'), 'multi-region stays')
  assert.ok(!g.calls.some((c) => c.host === 'cloudresourcemanager.googleapis.com'), 'named projects are not searched')
})

test('caps: resources and pages stop the run and are named', async () => {
  const g = fakeGoogle()
  const out = await inventory(g.ctx, { projects: ['shop-prod', 'shop-dev'] }, )
  const total = out.resources.length
  const small = await inventory({ ...fakeGoogle().ctx, limits: { resources: 5 } }, { projects: ['shop-prod', 'shop-dev'] })
  assert.equal(small.resources.length, 5)
  assert.ok(total > 5)
  assert.deepEqual(small.capped, [{ what: 'resources', limit: 5, unit: 'resources' }])
  const paged = fakeGoogle()
  const onePage = await inventory({ ...paged.ctx, limits: { pages: 1 } }, {})
  assert.deepEqual(onePage.projects, ['shop-prod'], 'the second projects page is not read')
  assert.deepEqual(onePage.capped.map((c) => c.what), ['projects', 'shop-prod: Cloud Asset Inventory'])
  const fewer = await inventory({ ...fakeGoogle().ctx, limits: { projects: 1 } }, {})
  assert.deepEqual(fewer.projects, ['shop-prod'])
  assert.deepEqual(fewer.capped, [{ what: 'projects', limit: 1, unit: 'projects' }])
  const topics = await inventory({ ...fakeGoogle().ctx, limits: { pages: 1 } }, { projects: ['shop-dev'] })
  assert.ok(topics.capped.some((c) => c.what === 'shop-dev: pubsub.topics'))
  assert.ok(topics.resources.some((r) => r.name === 'orders') && !topics.resources.some((r) => r.name === 'emails'))
})

test('a refused token is renewed once, then "connect again"; a stopped run stops', async () => {
  const g = fakeGoogle()
  g.tokens.expired.add('ya29.fake-access')
  const out = await inventory(g.ctx, { projects: ['shop-prod'] })
  assert.ok(out.resources.length > 0)
  assert.ok(g.tokens.forced >= 1)
  const h = fakeGoogle()
  h.tokens.expired.add('ya29.fake-access')
  h.tokens.expired.add('ya29.fake-renewed')
  await assert.rejects(inventory(h.ctx, {}), { code: 'needs_sign_in' })
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(inventory({ ...fakeGoogle().ctx, signal: controller.signal }, {}), { code: 'stopped' })
})

test('READ-ONLY: every call a whole run makes is a GET to a Google Cloud API host', async () => {
  const g = fakeGoogle()
  await inventory(g.ctx, {})
  await inventory({ ...g.ctx, limits: { resources: 3, pages: 1 } }, { regions: ['us-east1'] })
  assert.ok(g.calls.length > 15)
  for (const call of g.calls) {
    assert.equal(call.method, 'GET', call.url)
    assert.ok(GCP_HOSTS.includes(call.host), call.host)
    assert.doesNotMatch(new URL(call.url).pathname, /:(?!search$|searchAllResources$)[A-Za-z]+$/, call.url)
  }
})

test('READ-ONLY: the guard refuses every other method, verb and host', () => {
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'get']) assert.throws(() => assertReadOnly(method, 'https://compute.googleapis.com/compute/v1/projects/p/global/networks'), { code: 'read_only' })
  for (const url of [
    'https://cloudresourcemanager.googleapis.com/v3/projects/p:setIamPolicy',
    'https://cloudresourcemanager.googleapis.com/v3/projects/p:undelete',
    'https://compute.googleapis.com/compute/v1/projects/p/zones/z/instances/i:start',
    'https://cloudasset.googleapis.com/v1/projects/p:exportAssets',
    'https://iam.googleapis.com/v1/projects/p/serviceAccounts',
    'https://oauth2.googleapis.com/token',
    'http://compute.googleapis.com/compute/v1/projects/p/global/networks',
    'not a url',
  ]) assert.throws(() => assertReadOnly('GET', url), { code: 'read_only' }, url)
  assertReadOnly('GET', 'https://cloudasset.googleapis.com/v1/projects/p:searchAllResources')
  assertReadOnly('GET', 'https://cloudresourcemanager.googleapis.com/v3/projects:search')
  // Every list's address passes the guard as built.
  const bases = Object.fromEntries(GCP_HOSTS.map((h) => [h.split('.')[0], `https://${h}`]))
  for (const list of LISTS) {
    assertReadOnly('GET', list.url(bases, 'shop-dev', 500, 'us-east1'))
    if (list.locations) assertReadOnly('GET', list.locations(bases, 'shop-dev'))
  }
})

test('READ-ONLY: the module has one way out (ctx.fetch, GET, behind the guard), and no write verbs', () => {
  const source = readFileSync(join(here, '../enterprise/server/infra/providers/gcp.mjs'), 'utf8')
  const code = source.split('\n').filter((line) => !/^\s*(\/\/|\*|\/\*\*)/.test(line)).join('\n')
  assert.deepEqual(code.match(/method:\s*'[A-Z]+'/g), ["method: 'GET'"], 'the only method is GET')
  assert.equal((code.match(/fetch\(/g) || []).length, 1, 'one call site')
  assert.match(code, /ctx\.fetch\(url, \{ method: 'GET'/)
  assert.doesNotMatch(code, /\b(POST|PUT|PATCH|DELETE)\b/)
  assert.doesNotMatch(code, /:(insert|delete|patch|update|create|start|stop|reset|setIamPolicy|undelete|exportAssets|move)\b/i)
  assert.doesNotMatch(code, /\bimport\b.*\b(http|https|net|child_process)\b/, 'no other network module')
  // The guard runs before every call.
  assert.match(code, /async function readOnlyGet\(url, retried = false\) \{\n\s+assertReadOnly\('GET', url, hosts\)/)
})

test('errors: Google\'s two shapes read as one code', () => {
  assert.equal(errorCode(403, fixture('error-service-disabled.json')), 'api_off')
  assert.equal(errorCode(403, fixture('error-scope-insufficient.json')), 'scope')
  assert.equal(errorCode(403, { error: { errors: [{ reason: 'accessNotConfigured' }] } }), 'api_off')
  assert.equal(errorCode(403, { error: { errors: [{ reason: 'forbidden' }] } }), 'forbidden')
  assert.equal(errorCode(429, {}), 'busy')
  assert.equal(errorCode(500, null), 'gcp_failed')
  assert.equal(regionOf('us-central1-a'), 'us-central1')
  assert.equal(regionOf('EU'), 'eu')
  assert.equal(regionOf(undefined), 'global')
  assert.equal(fullName('https://www.googleapis.com/compute/v1/projects/p/zones/z/instances/i'), '//compute.googleapis.com/projects/p/zones/z/instances/i')
  assert.equal(fullName('projects/p/topics/t', 'pubsub'), '//pubsub.googleapis.com/projects/p/topics/t')
})

// Connect itself (the sign-in, what is kept, disconnect) is scripts/infra-cloud-connect.test.mjs: since 2026-12-21
// Google Cloud signs in through Slatebox's own sign-in flow (redirect, state, PKCE), not the page's one-time code.

test('what the person allowed decides what is asked: a list whose scope was left unticked is never sent, and is named with its kinds', async () => {
  const google = fakeGoogle()
  const all = await inventory({ ...google.ctx, scopes: [...GCP_READ_SCOPES] }, { projects: ['shop-dev'] })
  const hosts = new Set(google.calls.map((c) => c.host))
  for (const never of ['cloudasset', 'sqladmin', 'pubsub', 'cloudfunctions']) assert.ok(!hosts.has(`${never}.googleapis.com`), `${never}: Google has no read-only scope for it, so it is not asked`)
  assert.ok(all.resources.some((r) => r.kind === 'compute') && all.resources.some((r) => r.kind === 'cluster'))
  const half = fakeGoogle()
  const out = await inventory({ ...half.ctx, scopes: GCP_READ_SCOPES.filter((x) => x !== GCP_NARROW_READ_SCOPES.compute) }, { projects: ['shop-dev'] })
  assert.ok(half.calls.every((c) => c.host !== 'compute.googleapis.com'))
  const gaps = out.skipped.filter((x) => x.api.startsWith('compute.'))
  assert.ok(gaps.length > 0 && gaps.every((x) => x.reason === 'scope'))
  assert.deepEqual(gaps.flatMap((x) => x.kinds).sort(), ['compute', 'firewall', 'loadBalancer', 'network', 'subnet'], 'their kinds, so drift never calls them gone')
  assert.match(out.notes.join(' '), /left unticked at Google/)
  assert.doesNotMatch(all.notes.join(' '), /left unticked/)
})

// ---- one region at a time, and answers that say they are not whole ---------------------------------

const RUN = 'run.googleapis.com'
const runCalls = (g) => g.calls.filter((c) => c.host === RUN).map((c) => new URL(c.url).pathname)
const DEV = { projects: ['shop-dev'] }
const RUN_REGION = /^run\.googleapis\.com\/v2\/projects\/shop-dev\/locations\/([a-z]+-[a-z]+\d+)\/services$/
/** One run as the recipe sees it: the registry's answer, then the recipe's own shape of it. */
const throughRegistry = async (g, only = DEV, scopes = [...GCP_READ_SCOPES]) => {
  const inv = await inventoryAll([{ provider: 'gcp', ctx: { ...g.ctx, ...(scopes && { scopes }) }, regions: only.regions, only: { projects: only.projects } }])
  return { inv, live: liveFromInventory('gcp', inv, { regions: only.regions }) }
}

test('"every region" is asked only of the APIs whose reference takes it: GKE, Memorystore and Cloud Functions', () => {
  const wild = LISTS.filter((list) => list.url({}, 'p', 1, 'us-east1').includes('/locations/-/')).map((list) => list.api)
  assert.deepEqual(wild, ['container.clusters', 'redis.instances', 'cloudfunctions.functions'])
  assert.deepEqual(LISTS.filter((list) => list.regional).map((list) => list.api), ['run.services'])
  // Google fails a whole Compute or Storage list for one zone or region that is down, unless told not to
  for (const api of ['compute.instances', 'compute.subnetworks', 'compute.forwardingRules', 'storage.buckets']) assert.match(LISTS.find((l) => l.api === api).url({}, 'p', 1), /returnPartialSuccess=true/, api)
})

test('Cloud Run: every region Google lists for the project, each on its own; a normal run is whole', async () => {
  const g = fakeGoogle()
  const { inv, live } = await throughRegistry(g)
  assert.deepEqual(runCalls(g), ['/v1/projects/shop-dev/locations', '/v1/projects/shop-dev/locations', ...['europe-west1', 'us-central1', 'us-east1'].map((r) => `/v2/projects/shop-dev/locations/${r}/services`)])
  assert.ok(inv.resources.some((r) => r.kind === 'container' && r.name === 'dev-api'))
  assert.deepEqual(inv.partialProviders, [])
  assert.equal(live.partialRun, undefined)
  assert.ok(!live.partial.includes('app'), 'Cloud Run was read whole')
  assert.ok(!inv.runs[0].notes.join(' ').includes('Cloud Run'))
})

test('Cloud Run: with regions picked, only those are read', async () => {
  const g = fakeGoogle()
  await inventory(g.ctx, { ...DEV, regions: ['us-east1'] })
  assert.deepEqual(runCalls(g).filter((p) => p.startsWith('/v2/')), ['/v2/projects/shop-dev/locations/us-east1/services'])
})

test('one Cloud Run region that does not answer: that kind is named, and the rest of the run stands', async () => {
  const down = fakeGoogle({ routes: [[/^run\.googleapis\.com\/v2\/projects\/shop-dev\/locations\/us-central1\/services$/, () => [503, { error: { code: 503, status: 'UNAVAILABLE' } }]]] })
  const { inv, live } = await throughRegistry(down)
  assert.ok(inv.resources.some((r) => r.name === 'dev-api'), 'the region that answered is drawn')
  assert.deepEqual(inv.partialProviders, [], 'the Google run is not partial')
  assert.ok(inv.partialKinds.gcp.includes('container'))
  assert.equal(live.partialRun, undefined)
  assert.equal(live.unread, undefined)
  assert.ok(live.partial.includes('app') && !live.partial.includes('server') && !live.partial.includes('network') && !live.partial.includes('bucket'))
  assert.match(inv.runs[0].notes.join(' '), /Not fully read this time[^.]*Cloud Run services \(us-central1 in shop-dev\)/)
  // what was there last time: a service is not called gone, a virtual machine is
  const before = { resources: [...inv.resources, { id: 'x-run', provider: 'gcp', kind: 'container', name: 'eu-api' }, { id: 'x-vm', provider: 'gcp', kind: 'compute', name: 'old-vm' }] }
  assert.deepEqual(diffInventory(before, inv, { partialProviders: inv.partialProviders, partialKinds: inv.partialKinds }).removed, ['x-vm'])
})

test('Cloud Run turned off, or not allowed: one answer is enough, and no region is asked after it', async () => {
  const off = fakeGoogle({ routes: [[/^run\.googleapis\.com\/v1\//, () => [403, fixture('error-service-disabled.json')]]] })
  const out = await inventory(off.ctx, DEV)
  assert.equal(runCalls(off).length, 1)
  assert.deepEqual(out.skipped.filter((x) => x.api === 'run.services'), [{ project: 'shop-dev', api: 'run.services', reason: 'api_off', kinds: ['container'] }])
  const denied = fakeGoogle({ routes: [[/^run\.googleapis\.com\//, () => [403, { error: { code: 403, status: 'PERMISSION_DENIED' } }]]] })
  const no = await inventory(denied.ctx, DEV)
  assert.equal(runCalls(denied).length, 2, 'the regions, then one of them')
  assert.deepEqual(no.skipped.filter((x) => x.api === 'run.services').map((x) => x.reason), ['forbidden'])
  assert.match(no.notes.join(' '), /Cloud Run services \(shop-dev\)/)
})

test('Google does not list the regions: the ones it had published are read, and the slate says a newer one is not', async () => {
  const g = fakeGoogle({ routes: [
    [/^run\.googleapis\.com\/v1\//, () => [403, fixture('error-scope-insufficient.json')]],
    [RUN_REGION, (u) => [200, u.pathname.includes('/us-east1/') ? fixture('run-services.json') : {}]],
  ] })
  const { inv, live } = await throughRegistry(g)
  assert.equal(runCalls(g).filter((p) => p.startsWith('/v2/')).length, RUN_REGIONS.regions.length)
  assert.ok(inv.resources.some((r) => r.name === 'dev-api'))
  assert.match(inv.runs[0].notes.join(' '), new RegExp(`published on ${RUN_REGIONS.asOf}`))
  assert.deepEqual(inv.partialProviders, [])
  assert.ok(live.partial.includes('app') && live.partialRun === undefined)
})

test('Cloud Run is bounded: regions a project, reads a run, and Google not answering at all', async () => {
  const few = await inventory({ ...fakeGoogle().ctx, limits: { runRegions: 1 } }, DEV)
  assert.deepEqual(few.capped, [{ what: 'shop-dev: run.services', limit: 1, unit: 'regions', onlyKinds: ['container'] }])
  assert.match(few.notes.join(' '), /Cloud Run services/)
  const none = fakeGoogle()
  await inventory({ ...none.ctx, limits: { regionReads: 0 } }, DEV)
  assert.ok(runCalls(none).every((p) => p.startsWith('/v1/')))
  const many = Array.from({ length: 40 }, (_, i) => ({ locationId: `us-test${i + 1}` }))
  const dead = fakeGoogle({ routes: [[/^run\.googleapis\.com\/v1\//, () => [200, { locations: many }]], [RUN_REGION, () => [500, {}]]] })
  const out = await inventory(dead.ctx, DEV)
  assert.equal(runCalls(dead).filter((p) => p.startsWith('/v2/')).length, 9, 'the first alone, eight together, then no more')
  assert.equal(out.skipped.find((x) => x.api === 'run.services').regions.length, 40, 'and every one of them is named as not read')
})

test('an answer that says some of it is missing: those kinds only, by region', async () => {
  const json = (name, extra) => ({ ...fixture(name), ...extra })
  const g = fakeGoogle({ routes: [
    [/^compute\.googleapis\.com\/compute\/v1\/projects\/shop-dev\/aggregated\/instances$/, (u) => (u.searchParams.get('returnPartialSuccess') === 'true' ? [200, json('compute-instances.aggregated.json', { unreachables: ['projects/shop-dev/zones/europe-west4-a'] })] : [503, {}])],
    [/^container\.googleapis\.com\//, () => [200, json('gke-clusters.json', { missingZones: ['us-west1-b'] })]],
    [/^storage\.googleapis\.com\//, () => [200, json('storage-buckets.json', { unreachable: ['projects/_/buckets/far-away'] })]],
    [/^redis\.googleapis\.com\//, () => [200, { instances: [...fixture('redis-instances.json').instances, { name: 'projects/shop-dev/locations/asia-east1/instances/-', state: 'ERROR', statusMessage: 'location not available for instances.list' }] }]],
    [/^sqladmin\.googleapis\.com\//, () => [200, json('sql-instances.json', { warnings: [{ code: 'REGION_UNREACHABLE', region: 'us-west2' }, { code: 'INTERNAL_STATE_FAILURE' }] })]],
    [/^cloudfunctions\.googleapis\.com\//, () => [200, { functions: [], unreachable: ['us-west4'] }]],
  ] })
  // null: every list is tried, the ones a person's sign-in never reaches too
  const { inv, live } = await throughRegistry(g, DEV, null)
  const raw = await inventory(g.ctx, DEV)
  assert.deepEqual(raw.skipped.filter((x) => x.reason === 'unreachable').map((x) => [x.api, x.regions]), [
    ['compute.instances', ['europe-west4']], ['container.clusters', ['us-west1']], ['sqladmin.instances', ['us-west2']],
    ['storage.buckets', ['some buckets']], ['redis.instances', ['asia-east1']], ['cloudfunctions.functions', ['us-west4']],
  ])
  assert.ok(!inv.resources.some((r) => r.name === '-'), 'Memorystore\'s stand-in for a silent region is not an instance')
  assert.deepEqual(inv.partialProviders, [])
  // app: Cloud Asset Inventory is off in this project, and only it shows what runs inside GKE
  assert.deepEqual([...live.partial].sort(), ['app', 'bucket', 'cache', 'cluster', 'database', 'function', 'server'])
  assert.ok(!live.partial.includes('network'))
  // a region nobody asked for is not missed
  const eu = await inventory(g.ctx, { ...DEV, regions: ['us-east1'] })
  assert.deepEqual(eu.skipped.filter((x) => x.reason === 'unreachable').map((x) => x.api), ['storage.buckets'], 'a bucket name says no region')
})

test('one list that fails for a passing reason makes only its own kinds partial, whichever it is', async () => {
  for (const list of LISTS.filter((l) => !l.regional)) {
    const path = new URL(list.url(Object.fromEntries(GCP_HOSTS.map((h) => [({ cloudresourcemanager: 'resourcemanager' })[h.split('.')[0]] || h.split('.')[0], `https://${h}`])), 'shop-dev', 500))
    const key = path.host + path.pathname
    const { inv, live } = await throughRegistry(fakeGoogle({ routes: [[{ test: (x) => x === key }, () => [500, {}]]] }), DEV, null)
    assert.deepEqual(inv.partialProviders, [], list.api)
    for (const kind of list.kinds) assert.ok(inv.partialKinds.gcp.includes(kind), `${list.api}: ${kind}`)
    assert.equal(live.partialRun, undefined, list.api)
    assert.match(inv.runs[0].notes.join(' '), new RegExp(list.words), list.api)
  }
})

test('scopes: the narrow ones, and the broader read-only one only where a narrow one is not verified', () => {
  const n = GCP_NARROW_READ_SCOPES
  assert.deepEqual(askScopes(Object.values(n)), Object.values(n))
  assert.deepEqual(askScopes([...GCP_READ_SCOPES]), Object.values(n), 'both verified: the broader one is not asked for')
  assert.deepEqual(askScopes([CLOUD_READONLY_SCOPE, n.compute, n.run]), [CLOUD_READONLY_SCOPE, n.compute, n.run])
  assert.deepEqual(askScopes([CLOUD_READONLY_SCOPE, n.storage, n.dns, n.compute]), [CLOUD_READONLY_SCOPE, n.compute], 'without the narrow projects scope the broader one covers all three')
  assert.deepEqual(askScopes(['https://www.googleapis.com/auth/cloud-platform', 'https://www.googleapis.com/auth/compute']), [])
  assert.ok(listsProjects([n.resourcemanager]) && listsProjects([CLOUD_READONLY_SCOPE]) && !listsProjects([n.compute]) && !listsProjects(null))
  assert.deepEqual(leftOut(Object.values(n), [CLOUD_READONLY_SCOPE, n.compute, n.container, n.run, n.redis]), [], 'a sign-in from before covers them another way')
  assert.deepEqual(leftOut(Object.values(n), [n.resourcemanager, n.compute]), ['GKE clusters', 'Cloud Run services', 'Cloud Storage buckets', 'Cloud DNS zones', 'Memorystore'])
  for (const api of ['cloudasset', 'sqladmin', 'pubsub', 'cloudfunctions']) assert.deepEqual([...API_SCOPES[api]], [], `${api}: Google has no read-only scope for it`)
})
