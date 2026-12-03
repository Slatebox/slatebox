// Google Cloud as a Living architecture infrastructure provider (enterprise/server/infra/providers/gcp.mjs)
// and its sign-in (enterprise/server/infra/gcp-connect.mjs). Against fixtures recorded from Google's
// documented response shapes (scripts/fixtures/infra/gcp): no live Google calls, no credentials.
//   - the provider's shape (id, name, connect, inventory) and the connect card's words
//   - projects:search, paged, ACTIVE projects only
//   - Cloud Asset Inventory first; when it is off, each service's own list; a list refused for its
//     scope is skipped and named, the rest still land
//   - regions, the resource cap, the page cap, each named in `capped`
//   - nothing secret copied (env, metadata, labels, keys, certificates)
//   - READ-ONLY: every call is a GET to a Google Cloud API host; the guard refuses anything else; the
//     module has no other way to call out
//   - connect: only offered once Google verified the scope; sealed at google://cloud; more than asked
//     is handed back; no token in any answer
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/infra-gcp.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import gcpProvider, { assertReadOnly, ASSET_KINDS, CLOUD_READONLY_SCOPE, errorCode, fullName, GCP_CARD, GCP_HOSTS, inventory, LISTS, listProjects, regionOf } from '../enterprise/server/infra/providers/gcp.mjs'
import { createGcpConnect, gcpOffered, gcpScopes, GCP_ADDRESS, GCP_NARROW_READ_SCOPES } from '../enterprise/server/infra/gcp-connect.mjs'
import { credentialKind } from '../enterprise/server/credential-accounts.mjs'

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
    [/^run\.googleapis\.com\/v2\/projects\/shop-dev\/locations\/-\/services$/, () => [200, fixture('run-services.json')]],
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
  assert.deepEqual([...gcpProvider.connect.scopes], ['https://www.googleapis.com/auth/cloud-platform.read-only'])
  assert.match(gcpProvider.connect.help, /Connect/)
  assert.equal(typeof gcpProvider.inventory, 'function')
  for (const kind of Object.values(ASSET_KINDS)) assert.ok(KINDS.includes(kind), kind)
})

test('the connect card: name, what it reads, how to connect, in plain US words', () => {
  assert.equal(GCP_CARD.name, 'Google Cloud')
  assert.equal(GCP_CARD.signIn, 'google')
  assert.ok(GCP_CARD.reads.length >= 4)
  assert.ok(GCP_CARD.connect.length >= 2 && GCP_CARD.connect[0] === 'Click Connect.')
  assert.deepEqual([...GCP_CARD.scopes], [CLOUD_READONLY_SCOPE])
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
    { project: 'shop-dev', api: 'cloudasset.searchAllResources', reason: 'api_off' },
    { project: 'shop-dev', api: 'cloudfunctions.functions', reason: 'scope' },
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
  for (const list of LISTS) assertReadOnly('GET', list.url(bases, 'shop-dev', 500))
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

// ---- connect ------------------------------------------------------------------------------------

function connectWorld({ verified = true, granted = CLOUD_READONLY_SCOPE, refresh = true, cloudScopes = [] } = {}) {
  const calls = []
  const saved = []
  const removed = []
  const rows = new Map()
  const vault = {
    available: () => true,
    save: async (doc) => saved.push(doc),
    tokenFor: async () => 'ya29.fake-access',
    remove: async (userId, address, opts) => removed.push({ userId, address, opts }),
  }
  const integrations = {
    findOne: async (q) => [...rows.values()].find((r) => r.ownerId === q.ownerId && r.address === q.address) || null,
    insert: async (doc) => rows.set(doc._id, doc),
    update: async (id, fields) => rows.set(id, { ...rows.get(id), ...fields }),
    remove: async (id) => rows.delete(id),
  }
  const google = fakeGoogle()
  const fetch = async (url, init = {}) => {
    calls.push({ method: init.method, url })
    if (url.startsWith('https://oauth2.googleapis.com/token')) return { ok: true, status: 200, json: async () => ({ access_token: 'ya29.fake-access', refresh_token: refresh ? '1//fake-refresh' : undefined, expires_in: 3599, scope: granted, token_type: 'Bearer' }) }
    if (url.startsWith('https://oauth2.googleapis.com/revoke')) return { ok: true, status: 200, json: async () => ({}) }
    return google.ctx.fetch(url, init)
  }
  const settings = { connectors: { google: { verifiedScopes: verified ? [CLOUD_READONLY_SCOPE] : [], cloudScopes } } }
  const service = createGcpConnect({ vault, integrations, fetch, config: () => ({ clientId: 'client.apps.googleusercontent.com', clientSecret: 'fake-secret', bases: { oauth: 'https://oauth2.googleapis.com' } }), settings: () => settings, log: { warn: () => {} } })
  return { service, calls, saved, removed, rows }
}
const person = { kind: 'person', userId: 'u1' }

test('connect: offered only once Google verified the read-only scope', async () => {
  assert.equal(gcpOffered({}), false)
  const w = connectWorld({ verified: false })
  await assert.rejects(w.service.connect(person, { code: '4/fake-code' }), { code: 'not_offered' })
  assert.equal((await w.service.status(person)).clientId, null)
  await assert.rejects(connectWorld().service.connect({ kind: 'guest', userId: 'g' }, { code: '4/fake-code' }), { code: 'sign_in' })
})

test('connect: sealed at google://cloud with the read-only scope; projects listed; no token in any answer', async () => {
  const w = connectWorld()
  const result = await w.service.connect(person, { code: '4/fake-code' })
  assert.equal(w.saved.length, 1)
  assert.equal(w.saved[0].address, GCP_ADDRESS)
  assert.equal(credentialKind(GCP_ADDRESS), 'googlecloud', 'the hourly sweep knows it')
  assert.deepEqual(w.saved[0].tokens.scopes, [CLOUD_READONLY_SCOPE])
  assert.deepEqual(result.projects.map((p) => p.projectId), ['shop-prod', 'shop-dev'])
  const status = await w.service.status(person)
  assert.equal(status.connected, true)
  assert.equal(status.card.name, 'Google Cloud')
  for (const answer of [result, status, [...w.rows.values()]]) for (const secret of ['ya29.', '1//fake-refresh', 'fake-secret']) assert.ok(!JSON.stringify(answer).includes(secret), secret)
  // The only non-GET calls are the sign-in's own, to Google's token endpoint.
  for (const call of w.calls) if (call.method !== 'GET') assert.equal(call.url, 'https://oauth2.googleapis.com/token')
  await w.service.disconnect(person)
  assert.deepEqual(w.removed, [{ userId: 'u1', address: GCP_ADDRESS, opts: { revoke: true } }])
  assert.equal(w.rows.size, 0)
})

test('connect: more than asked (full cloud-platform, Drive) is handed back; less is refused; no lasting access is refused', async () => {
  for (const extra of ['https://www.googleapis.com/auth/cloud-platform', 'https://www.googleapis.com/auth/drive.file']) {
    const w = connectWorld({ granted: `${CLOUD_READONLY_SCOPE} ${extra}` })
    await assert.rejects(w.service.connect(person, { code: '4/fake-code' }), { code: 'scope_wrong' })
    assert.ok(w.calls.some((c) => c.url.endsWith('/revoke')))
    assert.equal(w.saved.length, 0)
  }
  await assert.rejects(connectWorld({ granted: 'openid email' }).service.connect(person, { code: '4/fake-code' }), { code: 'scope_missing' })
  await assert.rejects(connectWorld({ refresh: false }).service.connect(person, { code: '4/fake-code' }), { code: 'no_offline' })
  const ok = connectWorld({ granted: `${CLOUD_READONLY_SCOPE} openid https://www.googleapis.com/auth/userinfo.email` })
  await ok.service.connect(person, { code: '4/fake-code' })
})

test('connect: an owner may add only narrow read-only scopes, never a read-write one', async () => {
  assert.deepEqual(gcpScopes({}), [CLOUD_READONLY_SCOPE])
  const asked = gcpScopes({ connectors: { google: { cloudScopes: ['https://www.googleapis.com/auth/compute.readonly', 'https://www.googleapis.com/auth/cloud-platform', 'https://www.googleapis.com/auth/compute'] } } })
  assert.deepEqual(asked, [CLOUD_READONLY_SCOPE, 'https://www.googleapis.com/auth/compute.readonly'])
  for (const scope of GCP_NARROW_READ_SCOPES) assert.match(scope, /read-?only$/)
  const w = connectWorld({ cloudScopes: ['https://www.googleapis.com/auth/compute.readonly'], granted: `${CLOUD_READONLY_SCOPE} https://www.googleapis.com/auth/compute.readonly` })
  await w.service.connect(person, { code: '4/fake-code' })
})
