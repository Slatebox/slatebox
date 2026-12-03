// The Linode (Akamai Cloud) infrastructure provider (enterprise/server/infra/providers/linode.mjs):
// fixtures recorded from the Linode API v4 reference's documented response shapes, no live calls.
// Proves: the inventory and its edges, pagination, the caps (and that they are named), region
// filtering, areas the token cannot read, the token never leaving the Authorization header, the
// connect card data, and that no create, update or delete call is reachable.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/infra-linode.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import provider, { assertReadOnly, card, connect, inventory, LIMITS, LINODE_API, READ_PATHS, SCOPES } from '../enterprise/server/infra/providers/linode.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const FIX = join(root, 'scripts/fixtures/infra/linode')
const fixture = (name) => JSON.parse(readFileSync(join(FIX, name), 'utf8'))
const SOURCE = readFileSync(join(root, 'enterprise/server/infra/providers/linode.mjs'), 'utf8')
const TOKEN = 'lin-test-token-5f2a9c0b7e14d3a8'

// path (+ page) -> fixture file
const ROUTES = {
  '/linode/instances': (page) => (page === 2 ? 'linode-instances.p2.json' : 'linode-instances.p1.json'),
  '/lke/clusters': () => 'lke-clusters.json',
  '/lke/clusters/201/pools': () => 'lke-pools-201.json',
  '/vpcs': () => 'vpcs.json',
  '/nodebalancers': () => 'nodebalancers.json',
  '/nodebalancers/601/configs': () => 'nodebalancer-601-configs.json',
  '/nodebalancers/601/configs/701/nodes': () => 'nodebalancer-601-config-701-nodes.json',
  '/nodebalancers/602/configs': () => 'nodebalancer-602-configs.json',
  '/nodebalancers/602/configs/702/nodes': () => 'nodebalancer-602-config-702-nodes.json',
  '/networking/firewalls': () => 'firewalls.json',
  '/domains': () => 'domains.json',
  '/domains/1001/records': () => 'domain-1001-records.json',
  '/databases/instances': () => 'databases.json',
  '/object-storage/buckets': () => 'buckets.json',
}

function fakeLinode({ status = {}, body = {} } = {}) {
  const sent = []
  const fetch = async (href, init = {}) => {
    const url = new URL(href)
    sent.push({ href, url, init })
    const path = url.pathname.replace(/^\/v4/, '')
    if (status[path]) return new Response(JSON.stringify({ errors: [{ reason: 'nope' }] }), { status: status[path], headers: { 'retry-after': '7' } })
    if (body[path]) return Response.json(body[path](Number(url.searchParams.get('page')) || 1))
    const route = ROUTES[path]
    if (!route) return new Response(JSON.stringify({ errors: [{ reason: 'Not found' }] }), { status: 404 })
    return Response.json(fixture(route(Number(url.searchParams.get('page')) || 1)))
  }
  return { fetch, sent }
}
const ctxWith = (fake, extra = {}) => ({ token: async () => TOKEN, fetch: fake.fetch, ...extra })
const byId = (result) => new Map(result.resources.map((r) => [r.id, r]))
const has = (result, from, to, kind) => result.edges.some((e) => e.from === from && e.to === to && e.kind === kind)
const KINDS = new Set(['compute', 'network', 'subnet', 'firewall', 'loadBalancer', 'database', 'cache', 'queue', 'bucket', 'dns', 'cdn', 'cluster', 'nodePool', 'namespace', 'workload', 'service', 'ingress', 'function', 'container'])

test('the module has the provider shape', () => {
  assert.equal(provider.id, 'linode')
  assert.equal(provider.name, 'Linode')
  assert.equal(typeof provider.inventory, 'function')
  assert.equal(provider.connect.kind, 'token')
  assert.deepEqual([...SCOPES].sort(), ['databases:read_only', 'domains:read_only', 'firewall:read_only', 'linodes:read_only', 'lke:read_only', 'nodebalancers:read_only', 'object_storage:read_only', 'vpc:read_only'])
  assert.ok(SCOPES.every((s) => s.endsWith(':read_only')), 'only read_only scopes are asked for')
  assert.ok(connect.help.steps.length >= 2)
})

test('inventory: every area, parents and edges', async () => {
  const fake = fakeLinode()
  const out = await inventory(ctxWith(fake), {})
  const r = byId(out)
  for (const res of out.resources) {
    assert.ok(KINDS.has(res.kind), `${res.id} has a known kind (${res.kind})`)
    assert.equal(res.provider, 'linode')
    assert.ok(res.name)
    assert.ok(res.attrs && typeof res.attrs === 'object')
  }
  // 5 linodes (2 pages), 1 cluster, 1 pool, 1 vpc, 2 subnets, 2 nodebalancers, 2 firewalls, 2 dbs, 2 buckets, 1 domain
  const count = (kind) => out.resources.filter((x) => x.kind === kind).length
  assert.deepEqual(
    { compute: count('compute'), cluster: count('cluster'), nodePool: count('nodePool'), network: count('network'), subnet: count('subnet'), loadBalancer: count('loadBalancer'), firewall: count('firewall'), database: count('database'), bucket: count('bucket'), dns: count('dns') },
    { compute: 5, cluster: 1, nodePool: 1, network: 1, subnet: 2, loadBalancer: 2, firewall: 2, database: 2, bucket: 2, dns: 1 },
  )
  // parents
  assert.equal(r.get('linode:lke-pool:301').parentId, 'linode:lke:201')
  assert.equal(r.get('linode:instance:103').parentId, 'linode:lke-pool:301')
  assert.equal(r.get('linode:instance:101').parentId, 'linode:subnet:501')
  assert.equal(r.get('linode:subnet:502').parentId, 'linode:vpc:401')
  assert.equal(r.get('linode:database:postgresql:1201').parentId, 'linode:subnet:502')
  assert.equal(r.get('linode:database:mysql:1202').parentId, null)
  // edges
  assert.ok(has(out, 'linode:lke:201', 'linode:lke-pool:301', 'contains'))
  assert.ok(has(out, 'linode:lke-pool:301', 'linode:instance:104', 'contains'))
  assert.ok(has(out, 'linode:vpc:401', 'linode:subnet:501', 'contains'))
  assert.ok(has(out, 'linode:subnet:501', 'linode:instance:102', 'contains'))
  assert.ok(has(out, 'linode:subnet:502', 'linode:database:postgresql:1201', 'contains'))
  assert.ok(has(out, 'linode:nodebalancer:601', 'linode:instance:101', 'routes'), 'backend matched by private address')
  assert.ok(has(out, 'linode:nodebalancer:601', 'linode:instance:102', 'routes'))
  assert.ok(has(out, 'linode:nodebalancer:602', 'linode:instance:103', 'routes'))
  assert.ok(has(out, 'linode:lke:201', 'linode:nodebalancer:602', 'manages'))
  assert.ok(has(out, 'linode:firewall:901', 'linode:instance:101', 'protects'))
  assert.ok(has(out, 'linode:firewall:901', 'linode:nodebalancer:601', 'protects'))
  assert.ok(has(out, 'linode:domain:1001', 'linode:nodebalancer:601', 'resolves'), 'A record')
  assert.ok(has(out, 'linode:domain:1001', 'linode:nodebalancer:602', 'resolves'))
  assert.equal(out.edges.filter((e) => e.from === 'linode:domain:1001' && e.to === 'linode:nodebalancer:601').length, 1, 'A and AAAA to the same target make one edge')
  // every edge joins two drawn resources
  for (const e of out.edges) assert.ok(r.has(e.from) && r.has(e.to), `${e.from} -> ${e.to}`)
  // attrs
  const fw = r.get('linode:firewall:901').attrs
  assert.equal(fw.inboundPolicy, 'DROP')
  assert.deepEqual(fw.inbound.map((x) => [x.ports, x.fromAnywhere]), [['443', true], ['22', false]])
  assert.equal(r.get('linode:lke:201').attrs.highAvailability, true)
  assert.deepEqual(r.get('linode:lke-pool:301').attrs.autoscaler, { enabled: true, min: 2, max: 6 })
  assert.equal(r.get('linode:nodebalancer:601').attrs.ports[0].port, 443)
  assert.equal(r.get('linode:bucket:eu-central/legacy-backups').region, 'eu-central', 'legacy cluster names map to their region')
  // nothing personal or secret is carried over
  const text = JSON.stringify(out)
  assert.ok(!text.includes('admin@example.com'), 'no SOA email')
  assert.ok(!text.includes('192.168.130.0/24'), 'no database allow list entries')
  assert.deepEqual(out.capped, [])
  assert.deepEqual(out.skipped, [])
})

test('pagination: reads every page with the largest page size', async () => {
  const fake = fakeLinode()
  await inventory(ctxWith(fake), {})
  const pages = fake.sent.filter((s) => s.url.pathname === '/v4/linode/instances').map((s) => s.url.searchParams.get('page'))
  assert.deepEqual(pages, ['1', '2'])
  assert.ok(fake.sent.every((s) => s.url.searchParams.get('page_size') === String(LIMITS.pageSize)))
})

test('caps: pages, resources and requests are capped and named', async () => {
  // 30 pages of instances advertised: only LIMITS.pages are read.
  const many = (page) => ({ data: [{ id: 5000 + page, label: `n${page}`, region: 'us-east', ipv4: [] }], page, pages: 30, results: 30 })
  let fake = fakeLinode({ body: { '/linode/instances': many } })
  let out = await inventory(ctxWith(fake, { limits: { pages: 3 } }), {})
  assert.equal(fake.sent.filter((s) => s.url.pathname === '/v4/linode/instances').length, 3)
  assert.ok(out.capped.some((c) => c.reason === 'pages' && c.what === 'linodes' && c.total === 30))

  fake = fakeLinode()
  out = await inventory(ctxWith(fake, { limits: { resources: 6 } }), {})
  assert.equal(out.resources.length, 6)
  const cap = out.capped.find((c) => c.reason === 'resources')
  assert.ok(cap && cap.dropped > 0 && cap.limit === '6 resources')
  for (const e of out.edges) assert.ok(out.resources.some((x) => x.id === e.from) && out.resources.some((x) => x.id === e.to))

  fake = fakeLinode()
  out = await inventory(ctxWith(fake, { limits: { calls: 4 } }), {})
  assert.equal(fake.sent.length, 4)
  assert.ok(out.capped.some((c) => c.reason === 'calls'))

  assert.equal(LIMITS.resources, 2000)
})

test('regions: only the chosen regions are drawn', async () => {
  const out = await inventory(ctxWith(fakeLinode()), { regions: ['eu-central'] })
  const ids = out.resources.map((r) => r.id).sort()
  assert.deepEqual(ids, ['linode:bucket:eu-central/legacy-backups', 'linode:domain:1001', 'linode:firewall:902', 'linode:instance:105'])
  assert.ok(has(out, 'linode:firewall:902', 'linode:instance:105', 'protects'))
})

test('an area the token cannot read is skipped and named; a lost token or rate limit stops the run', async () => {
  let out = await inventory(ctxWith(fakeLinode({ status: { '/databases/instances': 403 } })), {})
  assert.deepEqual(out.skipped, [{ area: 'databases', reason: 'not_allowed', status: 403 }])
  assert.ok(out.resources.some((r) => r.kind === 'compute'))

  await assert.rejects(inventory(ctxWith(fakeLinode({ status: { '/linode/instances': 401 } })), {}), { code: 'needs_sign_in' })
  await assert.rejects(inventory(ctxWith(fakeLinode({ status: { '/vpcs': 429 } })), {}), (e) => e.code === 'rate_limited' && e.retryable && e.retryAfter === 7)
  await assert.rejects(inventory({ fetch: fakeLinode().fetch }, {}), { code: 'needs_sign_in' })
  await assert.rejects(inventory({ token: async () => '', fetch: fakeLinode().fetch }, {}), { code: 'needs_sign_in' })
})

test('the token goes only to api.linode.com in the Authorization header, and never into results or errors', async () => {
  const fake = fakeLinode()
  const out = await inventory(ctxWith(fake), {})
  for (const s of fake.sent) {
    assert.equal(s.url.origin, 'https://api.linode.com')
    assert.equal(s.init.headers.authorization, `Bearer ${TOKEN}`)
    assert.equal(s.init.redirect, 'error', 'a redirect can never carry the token elsewhere')
    assert.ok(!s.href.includes(TOKEN))
  }
  assert.ok(!JSON.stringify(out).includes(TOKEN))
  for (const code of [401, 403, 429, 500]) {
    const fail = fakeLinode({ status: { '/linode/instances': code } })
    try {
      const r = await inventory(ctxWith(fail), {})
      assert.ok(!JSON.stringify(r).includes(TOKEN))
    } catch (error) {
      assert.ok(!String(error.message).includes(TOKEN) && !JSON.stringify(error).includes(TOKEN))
    }
  }
  const boom = { token: async () => TOKEN, fetch: async () => { throw new Error(`socket closed for ${TOKEN}`) } }
  const r = await inventory(boom, {})
  assert.ok(!JSON.stringify(r).includes(TOKEN), 'a network error message is not passed on')
  assert.ok(!/console\.(log|info|warn|error|debug)/.test(SOURCE), 'the provider logs nothing')
  assert.equal(LINODE_API, 'https://api.linode.com/v4')
})

test('read-only: only GET to list/describe paths is reachable', async () => {
  // 1. every request a full run makes is a GET to a listed path
  const fake = fakeLinode()
  await inventory(ctxWith(fake), {})
  assert.ok(fake.sent.length > 10)
  for (const s of fake.sent) {
    assert.equal(s.init.method, 'GET')
    assert.equal(s.init.body, undefined)
    const path = s.url.pathname.replace(/^\/v4/, '')
    assert.ok(READ_PATHS.some((re) => re.test(path)), path)
  }
  // 2. the guard refuses every writing method and every action endpoint
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) assert.throws(() => assertReadOnly(method, '/linode/instances'), { code: 'not_read_only' })
  for (const path of ['/linode/instances/101', '/linode/instances/101/reboot', '/linode/instances/101/shutdown', '/linode/instances/101/resize', '/linode/instances/101/rebuild',
    '/linode/instances/101/clone', '/lke/clusters/201/recycle', '/lke/clusters/201/kubeconfig', '/lke/clusters/201/pools/301/recycle', '/nodebalancers/601/configs/701/rebuild',
    '/networking/firewalls/901/rules', '/networking/firewalls/901/devices', '/databases/postgresql/instances/1201/credentials', '/databases/postgresql/instances/1201/credentials/reset',
    '/object-storage/keys', '/object-storage/buckets/us-east/assets/object-url', '/profile/tokens', '/account', '/../account', '/linode/instances?x=1']) {
    assert.throws(() => assertReadOnly('GET', path), { code: 'not_read_only' }, path)
  }
  // 3. no listed path reads secrets or performs an action
  for (const re of READ_PATHS) assert.ok(!/reboot|boot|shutdown|resize|rebuild|clone|recycle|kubeconfig|credentials|keys|tokens|rules|devices|object-url|reset|migrate/.test(re.source), re.source)
  // 4. the source sends no other method and has no other way out
  const code = SOURCE.replace(/^\s*\/\/.*$/gm, '')
  assert.deepEqual([...code.matchAll(/method:\s*'([A-Z]+)'/g)].map((m) => m[1]), ['GET'])
  assert.ok(!/['"`](POST|PUT|PATCH|DELETE)['"`]/.test(code), 'no writing method appears in the code')
  assert.equal((code.match(/fetchImpl\(/g) || []).length, 1, 'one request site, behind the guard')
  assert.ok(/async function get\(path, query = \{\}\) \{\s*assertReadOnly\('GET', path\)/.test(code), 'the guard runs first in the only request function')
  assert.ok(!/\bimport\b/.test(code.replace(/export default/, '')), 'no SDK or other module can make calls for it')
})

test('connect card: name, what it reads, how to connect', () => {
  assert.equal(card.id, 'linode')
  assert.equal(card.name, 'Linode')
  assert.equal(card.group, 'infrastructure')
  assert.equal(card.signIn, 'token')
  assert.ok(card.reads.length === 8)
  assert.match(card.lands, /Linodes/)
  assert.match(card.never, /never creates, changes or deletes/)
  for (const l of [...card.keyLinks, ...card.accessLinks]) assert.match(l.href, /^https:\/\/(cloud\.linode\.com|techdocs\.akamai\.com)\//)
  assert.ok(connect.help.steps.some((s) => /Read Only/.test(s)))
  // copy rules: US spelling, plain words, "agent" not "AI"
  const words = JSON.stringify({ card, connect })
  assert.ok(!/\bAI\b/.test(words))
  assert.ok(!/(organis|authoris|colour|behaviour|centre)/i.test(words))
})
