// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The Azure infrastructure provider (enterprise/server/infra/providers/azure.mjs), against fixtures
// written from Azure's documented answers (Tenants - List and Subscriptions - List 2022-12-01,
// Resource Graph Resources 2022-10-01): no live calls. Covers the mapping, paging, caps, the
// read-only guard (no create, update or delete call is reachable), the token never leaving, and the
// connect card.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import provider, {
  ALLOWED_CALLS, AZURE_SCOPE, AzureRefused, azureAuthorizeUrl, card, checkGrantedScopes, checkReadOnlyCall, cleanRegions, connect, inventory, inventoryQuery, readOnlyFetch,
} from '../enterprise/server/infra/providers/azure.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const SOURCE = readFileSync(join(root, 'enterprise/server/infra/providers/azure.mjs'), 'utf8')
const fixture = (name) => JSON.parse(readFileSync(join(root, 'scripts/fixtures/infra/azure', name), 'utf8'))
const M = 'https://management.azure.com'
const T1 = '11111111-1111-4111-8111-111111111111'
const T2 = '22222222-2222-4222-8222-222222222222'
const TOKENS = { [T1]: 'tok-contoso-secret-value', [T2]: 'tok-fabrikam-secret-value' }
const KINDS = new Set(['compute', 'network', 'subnet', 'firewall', 'loadBalancer', 'database', 'cache', 'queue', 'bucket', 'dns', 'cdn', 'cluster', 'nodePool', 'namespace', 'workload', 'service', 'ingress', 'function', 'container'])

const json = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } })

/** A fake Azure Resource Manager: answers the fixtures by token (directory), path and page. */
function fakeAzure({ overrides = {} } = {}) {
  const calls = []
  const fetch = async (url, init = {}) => {
    const u = new URL(url)
    const method = init.method || 'GET'
    const auth = init.headers?.Authorization || ''
    const tenant = Object.keys(TOKENS).find((t) => auth === `Bearer ${TOKENS[t]}`)
    const body = init.body ? JSON.parse(init.body) : null
    calls.push({ method, url, path: u.pathname, tenant, body, headers: init.headers })
    const key = `${method} ${u.pathname.toLowerCase()}`
    if (overrides[key]) {
      const answer = overrides[key](calls.filter((c) => `${c.method} ${c.path.toLowerCase()}` === key).length, { tenant, body, u })
      if (answer) return answer
    }
    if (!tenant) return json(401, { error: { code: 'InvalidAuthenticationToken' } })
    if (key === 'GET /tenants') return json(200, fixture('tenants.json'))
    if (key === 'GET /subscriptions') {
      if (tenant === T2) return json(200, fixture('subscriptions-fabrikam.json'))
      return json(200, fixture(u.searchParams.get('$skiptoken') === 'page-2' ? 'subscriptions-contoso-2.json' : 'subscriptions-contoso-1.json'))
    }
    if (key === 'POST /providers/microsoft.resourcegraph/resources') {
      if (tenant === T2) return json(200, fixture('resourcegraph-fabrikam.json'))
      const skip = body.options.$skipToken
      return json(200, fixture(skip === 'page-3' ? 'resourcegraph-contoso-3.json' : skip === 'page-2' ? 'resourcegraph-contoso-2.json' : 'resourcegraph-contoso-1.json'))
    }
    return json(404, { error: { code: 'NotFound' } })
  }
  return { fetch, calls }
}
const accessToken = async ({ tenantId } = {}) => TOKENS[tenantId || T1]
const ctxFor = (az, extra = {}) => ({ fetch: az.fetch, accessToken, sleep: async () => {}, ...extra })
const byName = (result, name) => result.resources.find((r) => r.name === name)

test('the module has the provider shape: id, name, connect, inventory', () => {
  assert.equal(provider.id, 'azure')
  assert.equal(provider.name, 'Microsoft Azure')
  assert.equal(typeof provider.inventory, 'function')
  assert.equal(provider.connect.kind, 'oauth')
  assert.deepEqual([...connect.scopes], [AZURE_SCOPE, 'offline_access'])
  assert.equal(AZURE_SCOPE, 'https://management.azure.com/user_impersonation')
  for (const k of provider.kinds) assert.ok(KINDS.has(k), k)
})

test('inventory maps every subscription the person can read, across directories, into resources and edges', async () => {
  const az = fakeAzure()
  const result = await inventory(ctxFor(az), {})
  assert.equal(result.provider, 'azure')
  for (const r of result.resources) {
    assert.ok(KINDS.has(r.kind), `${r.id} has kind ${r.kind}`)
    assert.equal(r.provider, 'azure')
    assert.equal(r.id, r.id.toLowerCase(), 'ids are lowercased')
    assert.ok(r.name)
    assert.equal(typeof r.attrs, 'object')
  }
  const kinds = (k) => result.resources.filter((r) => r.kind === k).map((r) => r.name).sort()
  assert.deepEqual(kinds('network'), ['prod-vnet', 'stage-vnet'])
  assert.deepEqual(kinds('subnet'), ['aks', 'app', 'appgw', 'data', 'default'])
  assert.deepEqual(kinds('firewall'), ['app-nsg'])
  assert.deepEqual(kinds('compute'), ['api-vm-1', 'prod-plan'])
  assert.deepEqual(kinds('loadBalancer'), ['api-lb', 'edge-agw'])
  assert.deepEqual(kinds('cluster'), ['prod-aks'])
  assert.deepEqual(kinds('nodePool'), ['system', 'user'])
  assert.deepEqual(kinds('service'), ['contoso-web'])
  assert.deepEqual(kinds('function'), ['contoso-jobs'])
  assert.deepEqual(kinds('database'), ['contoso-cosmos', 'contoso-pg', 'contoso-sql', 'orders'])
  assert.deepEqual(kinds('bucket'), ['contosoassets'])
  assert.deepEqual(kinds('dns'), ['contoso.com'])
  assert.deepEqual(kinds('cache'), ['contoso-cache'])
  assert.deepEqual(kinds('queue'), ['contoso-bus'])
  assert.deepEqual(kinds('container'), ['shared-api'], 'the second directory is read with its own token')
  // helpers and types it does not draw never become resources
  assert.ok(!result.resources.some((r) => /networkinterfaces|privateendpoints|keyvault/.test(r.id)))

  // placement (parentId)
  const app = byName(result, 'app')
  assert.equal(byName(result, 'app').parentId, byName(result, 'prod-vnet').id)
  assert.equal(byName(result, 'api-vm-1').parentId, app.id, 'a VM sits in its primary NIC subnet')
  assert.equal(byName(result, 'api-lb').parentId, app.id)
  assert.equal(byName(result, 'edge-agw').parentId, byName(result, 'appgw').id)
  assert.equal(byName(result, 'contoso-pg').parentId, byName(result, 'data').id)
  assert.equal(byName(result, 'system').parentId, byName(result, 'prod-aks').id)
  assert.equal(byName(result, 'orders').parentId, byName(result, 'contoso-sql').id)
  assert.equal(byName(result, 'app').attrs.cidr, '10.0.1.0/24')
  assert.equal(byName(result, 'user').attrs.max, 5)
  assert.equal(byName(result, 'contoso-web').attrs.host, 'contoso-web.azurewebsites.net')
  assert.equal(byName(result, 'contoso.com').region, 'global')

  const has = (from, to, kind) => result.edges.some((e) => e.from === byName(result, from).id && e.to === byName(result, to).id && e.kind === kind)
  assert.ok(has('app-nsg', 'app', 'protects'), 'an NSG spelled in another case still matches its subnet')
  assert.ok(has('app-nsg', 'api-vm-1', 'protects'))
  assert.ok(has('api-lb', 'api-vm-1', 'routes'))
  assert.ok(has('edge-agw', 'contoso-web', 'routes'), 'a gateway backend host matches the app it points at')
  assert.ok(has('prod-vnet', 'stage-vnet', 'peers'))
  assert.ok(has('system', 'aks', 'in'))
  assert.ok(has('contoso-web', 'prod-plan', 'runsOn'))
  assert.ok(has('contoso-web', 'app', 'in'))
  assert.ok(has('contosoassets', 'data', 'privateLink'))
  const ids = new Set(result.resources.map((r) => r.id))
  for (const e of result.edges) assert.ok(ids.has(e.from) && ids.has(e.to), `edge ${e.from} -> ${e.to} names known resources`)
  assert.deepEqual(result.capped, [])
  assert.deepEqual(result.scanned, { tenants: 2, subscriptions: 3, pages: 4 })
})

test('it keeps no secrets or account names in attrs, and the token never leaves', async () => {
  const az = fakeAzure()
  const result = await inventory(ctxFor(az), {})
  const text = JSON.stringify(result)
  for (const token of Object.values(TOKENS)) assert.ok(!text.includes(token))
  assert.ok(!/administratorLogin|sqladmin|pgadmin|adminUsername|azureuser|servicePrincipal|securityRules/i.test(text))
  // the token goes only in the Authorization header, only to management.azure.com
  for (const c of az.calls) {
    assert.ok(c.url.startsWith(`${M}/`))
    assert.ok(!c.url.includes('tok-'))
    assert.ok(!(c.body && JSON.stringify(c.body).includes('tok-')))
  }
})

test('paging: subscriptions follow nextLink, Resource Graph follows $skipToken, disabled subscriptions are skipped', async () => {
  const az = fakeAzure()
  await inventory(ctxFor(az), {})
  const subs = az.calls.filter((c) => c.path === '/subscriptions' && c.tenant === T1)
  assert.equal(subs.length, 2)
  assert.equal(new URL(subs[1].url).searchParams.get('$skiptoken'), 'page-2')
  const graph = az.calls.filter((c) => c.method === 'POST' && c.tenant === T1)
  assert.equal(graph.length, 3)
  assert.deepEqual(graph.map((c) => c.body.options.$skipToken), [undefined, 'page-2', 'page-3'])
  for (const c of graph) {
    assert.deepEqual(c.body.subscriptions, ['aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002'])
    assert.equal(c.body.options.$top, 1000)
    assert.equal(c.body.options.resultFormat, 'objectArray')
  }
  const fab = az.calls.filter((c) => c.method === 'POST' && c.tenant === T2)
  assert.deepEqual(fab[0].body.subscriptions, ['bbbbbbbb-0000-4000-8000-000000000003'])
})

test('caps: resources stop at the limit, the rest is never fetched, and the result says what was cut', async () => {
  const az = fakeAzure()
  const result = await inventory(ctxFor(az, { limits: { resources: 6 } }), {})
  assert.equal(result.resources.length, 6)
  assert.ok(result.capped.some((c) => c.what === 'resources' && c.limit === 6 && /first 6 resources/.test(c.message)))
  assert.equal(az.calls.filter((c) => c.method === 'POST').length, 1, 'no further page once full')
  for (const e of result.edges) assert.ok(result.resources.some((r) => r.id === e.from) && result.resources.some((r) => r.id === e.to))

  const pages = await inventory(ctxFor(fakeAzure(), { limits: { pagesPerTenant: 1 } }), {})
  assert.ok(pages.capped.some((c) => c.what === 'pages' && c.limit === 1))
  const subs = await inventory(ctxFor(fakeAzure(), { limits: { subscriptionsPerTenant: 1 } }), {})
  assert.ok(subs.capped.some((c) => c.what === 'subscriptions'))
  const chunked = fakeAzure()
  await inventory(ctxFor(chunked, { limits: { subscriptionsPerQuery: 1 } }), {})
  assert.ok(chunked.calls.filter((c) => c.method === 'POST' && c.tenant === T1).every((c) => c.body.subscriptions.length === 1))
  // caps can only be lowered
  const big = await inventory(ctxFor(fakeAzure(), { limits: { resources: 10_000_000 } }), {})
  assert.ok(big.resources.length < 2000)
})

test('regions: only checked Azure region names reach the query', async () => {
  assert.deepEqual(cleanRegions(['East US', 'westeurope', 'eastus']), ['eastus', 'westeurope'])
  assert.throws(() => cleanRegions(["eastus') | project secret"]), AzureRefused)
  assert.throws(() => cleanRegions('eastus'), AzureRefused)
  const q = inventoryQuery(['eastus'])
  assert.match(q, /^resources\n\| where type in~ \(/)
  assert.match(q, /location in~ \('eastus'\) or location =~ 'global'/)
  const az = fakeAzure()
  await inventory(ctxFor(az), { regions: ['eastus'] })
  assert.ok(az.calls.filter((c) => c.method === 'POST').every((c) => c.body.query.includes("location in~ ('eastus')")))
})

test('read-only guard: only the three list and query calls can be made; no create, update or delete is reachable', async () => {
  assert.deepEqual(ALLOWED_CALLS.map((c) => c.method).sort(), ['GET', 'GET', 'POST'])
  const vm = `${M}/subscriptions/aaaaaaaa-0000-4000-8000-000000000001/resourceGroups/prod-rg/providers/Microsoft.Compute/virtualMachines/api-vm-1`
  const refused = [
    ['PUT', `${vm}?api-version=2024-07-01`],
    ['PATCH', `${vm}?api-version=2024-07-01`],
    ['DELETE', `${vm}?api-version=2024-07-01`],
    ['POST', `${vm}/powerOff?api-version=2024-07-01`],
    ['POST', `${vm}/start?api-version=2024-07-01`],
    ['GET', `${vm}?api-version=2024-07-01`],
    ['POST', `${M}/subscriptions/aaaaaaaa-0000-4000-8000-000000000001/resourceGroups/prod-rg/providers/Microsoft.Storage/storageAccounts/contosoassets/listKeys?api-version=2023-05-01`],
    ['POST', `${M}/subscriptions/aaaaaaaa-0000-4000-8000-000000000001/providers/Microsoft.Resources/deployments/x?api-version=2022-09-01`],
    ['PUT', `${M}/subscriptions?api-version=2022-12-01`],
    ['DELETE', `${M}/tenants?api-version=2022-12-01`],
    ['GET', `${M}/subscriptions?api-version=2016-06-01`],
    ['GET', `https://evil.example/subscriptions?api-version=2022-12-01`],
    ['GET', `http://management.azure.com/subscriptions?api-version=2022-12-01`],
    ['GET', `${M}/subscriptions?api-version=2022-12-01&$expand=everything`],
    ['POST', `${M}/providers/Microsoft.ResourceGraph/resources?api-version=2021-03-01`],
  ]
  let sent = 0
  const guarded = readOnlyFetch(async () => {
    sent++
    return json(200, {})
  }, 'tok')
  for (const [method, url] of refused) {
    assert.throws(() => checkReadOnlyCall(method, url, undefined), (e) => e instanceof AzureRefused && e.code !== undefined, `${method} ${url}`)
    await assert.rejects(guarded(url, { method }), AzureRefused)
  }
  // Resource Graph: a query only, of the fixed shape
  const graph = `${M}/providers/Microsoft.ResourceGraph/resources?api-version=2022-10-01`
  const S = ['aaaaaaaa-0000-4000-8000-000000000001']
  for (const body of [
    undefined,
    'not json',
    JSON.stringify({ subscriptions: S, query: '.drop table resources' }),
    JSON.stringify({ subscriptions: S, query: 'resources | take 1\n.set-or-append x <| resources' }),
    JSON.stringify({ subscriptions: S, query: 'resourcechanges | take 1' }),
    JSON.stringify({ subscriptions: S, query: 'resources | take 1', managementGroups: ['root'] }),
    JSON.stringify({ subscriptions: S, query: 'resources | take 1', options: { authorizationScopeFilter: 'AtScopeAboveAndBelow' } }),
    JSON.stringify({ subscriptions: ['*'], query: 'resources | take 1' }),
  ]) {
    assert.throws(() => checkReadOnlyCall('POST', graph, body), AzureRefused, String(body))
    await assert.rejects(guarded(graph, { method: 'POST', body }), AzureRefused)
  }
  assert.equal(sent, 0, 'nothing refused was ever sent')
  assert.doesNotThrow(() => checkReadOnlyCall('POST', graph, JSON.stringify({ subscriptions: S, query: inventoryQuery([]), options: { $top: 1000, resultFormat: 'objectArray' } })))

  // a whole run makes only allowed calls
  const az = fakeAzure()
  await inventory(ctxFor(az), { regions: ['eastus', 'westeurope'] })
  for (const c of az.calls) {
    const path = c.path.toLowerCase()
    assert.ok(ALLOWED_CALLS.some((a) => a.method === c.method && a.path === path), `${c.method} ${c.path}`)
  }
  // a nextLink that points anywhere else is refused, not followed
  const hostile = fakeAzure({ overrides: { 'GET /subscriptions': (n, { tenant }) => (tenant === T1 && n === 1 ? json(200, { value: [], nextLink: `${M}/subscriptions/aaaaaaaa-0000-4000-8000-000000000001/resourceGroups/rg?api-version=2021-04-01` }) : null) } })
  await assert.rejects(inventory(ctxFor(hostile), {}), (e) => e instanceof AzureRefused && e.code === 'read_only')
  assert.ok(!hostile.calls.some((c) => c.path.includes('resourceGroups')))

  // the source has no write verbs and no other way out
  assert.ok(!/['"](PUT|PATCH|DELETE)['"]/.test(SOURCE), 'no write verb appears in the provider')
  assert.ok(!/^\s*import\s/m.test(SOURCE), 'the provider imports nothing (no SDK, no other client)')
  assert.ok(!/console\.|log\(/.test(SOURCE), 'the provider logs nothing')
})

test('throttling: a 429 is retried after Retry-After, a bounded number of times', async () => {
  const waits = []
  const az = fakeAzure({ overrides: { 'POST /providers/microsoft.resourcegraph/resources': (n) => (n === 1 ? json(429, fixture('error-throttled.json'), { 'retry-after': '3' }) : null) } })
  const result = await inventory(ctxFor(az, { sleep: async (ms) => waits.push(ms) }), {})
  assert.deepEqual(waits, [3000])
  assert.ok(result.resources.length > 10)
  const always = fakeAzure({ overrides: { 'POST /providers/microsoft.resourcegraph/resources': () => json(429, fixture('error-throttled.json')) } })
  await assert.rejects(inventory(ctxFor(always), {}), (e) => e instanceof AzureRefused && e.status === 429)
  assert.equal(always.calls.filter((c) => c.method === 'POST').length, 3)
})

test('errors: plain words, Azure\'s code only, never its message, the account or the token', async () => {
  const az = fakeAzure({ overrides: { 'POST /providers/microsoft.resourcegraph/resources': () => json(403, fixture('error-forbidden.json')) } })
  await assert.rejects(inventory(ctxFor(az), {}), (e) => {
    assert.equal(e.code, 'forbidden')
    assert.match(e.message, /Reader role/)
    assert.ok(!/person@contoso|object id|tok-/.test(e.message))
    return true
  })
  const odd = fakeAzure({ overrides: { 'GET /tenants': () => json(500, { error: { code: 'InternalServerError', message: 'secret detail tok-contoso-secret-value' } }) } })
  await assert.rejects(inventory(ctxFor(odd), {}), (e) => /InternalServerError/.test(e.message) && !/secret detail|tok-/.test(e.message))
  await assert.rejects(inventory({ fetch: async () => json(200, {}) }, {}), (e) => e.code === 'signed_out')
  await assert.rejects(inventory({ fetch: async () => json(200, {}), accessToken: async () => null }, {}), (e) => e.code === 'signed_out')
  const expired = fakeAzure({ overrides: { 'GET /tenants': () => json(401, { error: { code: 'ExpiredAuthenticationToken' } }) } })
  await assert.rejects(inventory(ctxFor(expired), {}), (e) => e.code === 'signed_out' && /Connect Azure again/.test(e.message))
})

test('a directory the sign-in does not reach is skipped with a note, the rest is drawn', async () => {
  const az = fakeAzure()
  const result = await inventory(ctxFor(az, { accessToken: async ({ tenantId } = {}) => (tenantId === T2 ? Promise.reject(new Error('interaction_required')) : TOKENS[T1]) }), {})
  assert.ok(result.notes.some((n) => /Skipped the directory Fabrikam/.test(n)))
  assert.ok(!result.resources.some((r) => r.kind === 'container'))
  assert.ok(result.resources.some((r) => r.name === 'prod-vnet'))
  assert.ok(!result.notes.join(' ').includes('interaction_required'))
})

test('connect: the Slatebox Microsoft sign-in app, PKCE, read-only scopes, and a grant asking for more is refused', () => {
  const clientId = '33333333-3333-4333-8333-333333333333'
  const url = new URL(azureAuthorizeUrl({ clientId, redirectUri: 'https://app.slatebox.com/connectors/oauth/callback', state: 's1', codeChallenge: 'c1' }))
  assert.equal(url.origin + url.pathname, 'https://login.microsoftonline.com/organizations/oauth2/v2.0/authorize')
  assert.equal(url.searchParams.get('scope'), 'https://management.azure.com/user_impersonation offline_access')
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256')
  assert.equal(url.searchParams.get('client_id'), clientId)
  assert.equal(connect.app, 'microsoft-signin')
  assert.throws(() => azureAuthorizeUrl({ clientId: 'nope', redirectUri: 'x', state: 's', codeChallenge: 'c' }), (e) => e.code === 'not_set_up')
  assert.throws(() => azureAuthorizeUrl({ clientId, redirectUri: 'x', state: 's', codeChallenge: 'c', tenant: 'evil.com/x' }), (e) => e.code === 'bad_tenant')
  assert.throws(() => azureAuthorizeUrl({ clientId, redirectUri: 'x', state: 's' }), (e) => e.code === 'bad_request')
  assert.deepEqual(checkGrantedScopes('https://management.azure.com/user_impersonation offline_access'), ['https://management.azure.com/user_impersonation', 'offline_access'])
  assert.throws(() => checkGrantedScopes('offline_access'), (e) => e.code === 'scope_missing')
  assert.throws(() => checkGrantedScopes('https://management.azure.com/user_impersonation https://graph.microsoft.com/Directory.ReadWrite.All'), (e) => e.code === 'scope_wrong')
})

test('the connect card: name, what it reads, how to connect, in plain US English', () => {
  assert.equal(card.id, 'azure')
  assert.equal(card.name, 'Microsoft Azure')
  assert.equal(card.signIn, 'oauth')
  assert.ok(card.reads.length >= 8)
  for (const word of ['Virtual machines', 'AKS', 'Storage', 'DNS', 'App Service']) assert.ok(card.reads.some((r) => r.includes(word)), word)
  assert.ok(card.connectSteps.length >= 2 && /Connect/.test(card.connectSteps[0]))
  assert.match(card.lands, /Read only/)
  assert.match(card.never, /Never creates, changes/)
  for (const l of card.accessLinks) assert.match(l.href, /^https:\/\//)
  const words = [card.job, card.lands, card.never, card.admin, connect.help, ...card.reads, ...card.connectSteps].join(' ')
  assert.ok(!/\bAI\b/.test(words), 'agent, not AI')
  assert.ok(!/\b(authoris|organis|recognis|colour|behaviour|licence)/i.test(words), 'US spelling')
})
