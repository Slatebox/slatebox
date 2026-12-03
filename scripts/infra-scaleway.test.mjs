// The Scaleway infrastructure provider (enterprise/server/infra/providers/scaleway.mjs): reads a
// Project from fixtures shaped like Scaleway's published API responses (no live calls), proves it can
// only ever read, pages through lists, stops at the resource cap and says so, keeps the key sealed and
// out of every result, and carries the connect card data.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/infra-scaleway.test.mjs
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import * as scaleway from '../enterprise/server/infra/providers/scaleway.mjs'
import { createVault } from '../enterprise/server/credentials.mjs'
import { loadMasterKey } from '../web/app/server/metering/vault.mjs'

const fixtures = new URL('./fixtures/infra/scaleway/', import.meta.url)
const { responses, projectId } = JSON.parse(readFileSync(new URL('responses.json', fixtures), 'utf8'))
const bucketsPage1 = readFileSync(new URL('buckets-fr-par.xml', fixtures), 'utf8')
const bucketsPage2 = readFileSync(new URL('buckets-fr-par-2.xml', fixtures), 'utf8')
const emptyBuckets = '<?xml version="1.0" encoding="UTF-8"?><ListAllMyBucketsResult><Buckets></Buckets></ListAllMyBucketsResult>'

// Made-up test values in the documented formats.
const connection = { accessKey: 'SCWEXAMPLE0000000000', secretKey: 'deadbeef-0000-4000-8000-00000000c0de', projectId }
const KINDS = new Set(['compute', 'network', 'subnet', 'firewall', 'loadBalancer', 'database', 'cache', 'queue', 'bucket', 'dns', 'cdn', 'cluster', 'nodePool', 'namespace', 'workload', 'service', 'ingress', 'function', 'container'])

/** Answers like Scaleway: slices each fixture list by page, totals in the body (or X-Total-Count for Instances). */
function fakeScaleway({ refuse = {} } = {}) {
  const requests = []
  const fetch = async (href, init = {}) => {
    const url = new URL(href)
    const method = init.method || 'GET'
    requests.push({ method, host: url.host, path: url.pathname, query: Object.fromEntries(url.searchParams), headers: init.headers || {} })
    if (method !== 'GET') throw new Error(`write reached the network: ${method} ${url.pathname}`)
    if (url.host.endsWith('.scw.cloud')) {
      assert.match(init.headers.authorization, /^AWS4-HMAC-SHA256 Credential=SCWEXAMPLE0000000000\/\d{8}\/[a-z-]+\/s3\/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/)
      const xml = url.host !== 's3.fr-par.scw.cloud' ? emptyBuckets : url.searchParams.get('continuation-token') === 'page-2-token' ? bucketsPage2 : bucketsPage1
      return new Response(xml, { status: 200, headers: { 'content-type': 'application/xml' } })
    }
    assert.equal(url.host, 'api.scaleway.com')
    assert.equal(init.headers['X-Auth-Token'], connection.secretKey)
    if (refuse[url.pathname]) return new Response(JSON.stringify({ message: 'permission denied', type: 'permissions_denied' }), { status: refuse[url.pathname] })
    const body = responses[url.pathname]
    if (!body) return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } })
    const key = Object.keys(body).find((k) => Array.isArray(body[k]))
    const instance = url.pathname.startsWith('/instance/')
    const size = Number(url.searchParams.get(instance ? 'per_page' : 'page_size')) || 50
    const page = Number(url.searchParams.get('page')) || 1
    const all = body[key]
    const sliced = { ...body, [key]: all.slice((page - 1) * size, page * size) }
    if (instance) delete sliced.total_count
    else sliced.total_count = all.length
    return new Response(JSON.stringify(sliced), { status: 200, headers: { 'content-type': 'application/json', ...(instance && { 'x-total-count': String(all.length) }) } })
  }
  return { fetch, requests }
}

const byKind = (resources) => resources.reduce((acc, r) => ({ ...acc, [r.kind]: (acc[r.kind] || 0) + 1 }), {})
const has = (edges, from, to, kind) => edges.some((e) => e.from === from && e.to === to && e.kind === kind)
const run = (fake, extra = {}, options = { regions: ['fr-par'] }) => scaleway.inventory({ connection, fetch: fake.fetch, now: () => Date.parse('2026-12-03T12:00:00Z'), ...extra }, options)

test('reads a whole Project into resources and edges of the shared kinds', async () => {
  const fake = fakeScaleway()
  const { resources, edges, capped, notes } = await run(fake)
  assert.deepEqual(byKind(resources), {
    network: 1, subnet: 2, firewall: 1, compute: 3, cluster: 1, nodePool: 1, loadBalancer: 1, cache: 1, database: 1,
    namespace: 2, container: 1, function: 1, bucket: 3, dns: 2,
  })
  for (const r of resources) {
    assert.ok(KINDS.has(r.kind), r.kind)
    assert.equal(r.provider, 'scaleway')
    for (const key of ['id', 'kind', 'name', 'region', 'parentId', 'attrs']) assert.ok(key in r, `${r.id} has ${key}`)
  }
  assert.equal(new Set(resources.map((r) => r.id)).size, resources.length, 'ids are unique')
  const ids = new Set(resources.map((r) => r.id))
  for (const e of edges) assert.ok(ids.has(e.from) && ids.has(e.to), `edge ends were read: ${e.from} -> ${e.to}`)

  const R = (type, x) => `scaleway:${type}:${x}`
  const S = (n) => R('server', `44444444-0000-4000-8000-00000000000${n}`)
  const LB = R('lb', '66666666-0000-4000-8000-000000000001')
  const PN1 = R('pn', '22222222-0000-4000-8000-000000000001')
  const PN2 = R('pn', '22222222-0000-4000-8000-000000000002')
  assert.ok(has(edges, LB, S(1), 'routes') && has(edges, LB, S(2), 'routes'), 'the Load Balancer routes to its backends')
  assert.ok(!has(edges, LB, S(3), 'routes'), 'a server outside the backend pool is not routed to')
  for (const n of [1, 2, 3]) assert.ok(has(edges, R('sg', '33333333-0000-4000-8000-000000000001'), S(n), 'protects'))
  assert.ok(has(edges, S(1), PN1, 'attached') && has(edges, S(3), PN2, 'attached'))
  assert.ok(has(edges, R('vpc', '11111111-0000-4000-8000-000000000001'), PN1, 'contains'))
  assert.ok(has(edges, R('k8s', '55555555-0000-4000-8000-000000000001'), R('pool', '55555555-0000-4000-8000-000000000002'), 'contains'))
  assert.ok(has(edges, R('k8s', '55555555-0000-4000-8000-000000000001'), PN1, 'attached'))
  assert.ok(has(edges, LB, PN1, 'attached'))
  assert.ok(has(edges, R('rdb', '77777777-0000-4000-8000-000000000001'), PN2, 'attached'))
  assert.ok(has(edges, R('redis', '88888888-0000-4000-8000-000000000001'), PN2, 'attached'))
  assert.ok(has(edges, R('containers-ns', '99999999-0000-4000-8000-000000000001'), R('container', '99999999-0000-4000-8000-000000000002'), 'contains'))
  assert.ok(has(edges, R('functions-ns', '99999999-0000-4000-8000-000000000003'), R('function', '99999999-0000-4000-8000-000000000004'), 'contains'))

  const pool = resources.find((r) => r.kind === 'nodePool')
  assert.equal(pool.parentId, R('k8s', '55555555-0000-4000-8000-000000000001'))
  assert.deepEqual(resources.find((r) => r.name === 'app-net').attrs.cidrs, ['172.16.0.0/22'])
  assert.deepEqual(resources.filter((r) => r.kind === 'bucket').map((r) => r.name), ['assets-prod', 'backups & logs', 'uploads'], 'buckets across both S3 pages, XML unescaped')
  assert.deepEqual(resources.filter((r) => r.kind === 'dns').map((r) => r.name).sort(), ['api.example.com', 'example.com'])
  assert.equal(capped.reached, false)
  assert.deepEqual(notes, [])

  // Only the Project asked for is listed.
  for (const r of fake.requests.filter((q) => q.host === 'api.scaleway.com')) {
    assert.equal(r.query.project ?? r.query.project_id ?? projectId, projectId, r.path)
  }
})

test('nothing secret or private leaves: no key, no environment variables, no secret hashes', async () => {
  const lines = []
  const result = await run(fakeScaleway({ refuse: { '/rdb/v1/regions/fr-par/instances': 403 } }), { log: (...args) => lines.push(JSON.stringify(args)) })
  const text = JSON.stringify(result) + lines.join('\n')
  for (const leak of [connection.secretKey, 'SECRET-HASH-MUST-NOT-LEAK', 'plain-env-value-must-not-leak', 'DB_PASSWORD', 'STRIPE_KEY', 'cloud-init', 'environment_variables']) {
    assert.ok(!text.includes(leak), `${leak} must not appear`)
  }
})

test('READ-ONLY: only GET reaches the network, only to list paths, and no write call exists in the module', async () => {
  const fake = fakeScaleway()
  await run(fake, {}, {})
  assert.ok(fake.requests.length > 40, 'all regions and zones were walked')
  assert.ok(fake.requests.every((r) => r.method === 'GET'))
  for (const r of fake.requests.filter((q) => q.host === 'api.scaleway.com')) assert.ok(scaleway.READS.some((p) => p.test(r.path)), r.path)
  for (const r of fake.requests.filter((q) => q.host !== 'api.scaleway.com')) assert.equal(r.path, '/', 'S3: list buckets only')

  // The allow-list holds list endpoints only: no action, create, update or delete path matches it.
  const uuid = '44444444-0000-4000-8000-000000000001'
  for (const path of [
    `/instance/v1/zones/fr-par-1/servers/${uuid}`, `/instance/v1/zones/fr-par-1/servers/${uuid}/action`, `/instance/v1/zones/fr-par-1/security_groups/${uuid}/rules`,
    `/k8s/v1/regions/fr-par/clusters/${uuid}`, `/k8s/v1/regions/fr-par/clusters/${uuid}/kubeconfig`, `/k8s/v1/regions/fr-par/clusters/${uuid}/upgrade`,
    `/rdb/v1/regions/fr-par/instances/${uuid}/certificate`, `/rdb/v1/regions/fr-par/instances/${uuid}/users`, `/lb/v1/zones/fr-par-1/lbs/${uuid}/migrate`,
    `/containers/v1beta1/regions/fr-par/containers/${uuid}/deploy`, `/functions/v1beta1/regions/fr-par/functions/${uuid}/download-url`,
    '/secret-manager/v1beta1/regions/fr-par/secrets', '/iam/v1alpha1/api-keys', '/instance/v1/zones/fr-par-1/servers/../ips',
  ]) assert.ok(!scaleway.READS.some((p) => p.test(path)), `${path} is not readable`)
  assert.throws(() => scaleway.signS3Get({ host: 's3.fr-par.scw.cloud', region: 'fr-par', path: '/assets-prod', ...connection, now: 0 }), scaleway.ReadRefused)

  // The source has exactly one request method, GET, and names no write verb or action endpoint.
  const source = readFileSync(new URL('../enterprise/server/infra/providers/scaleway.mjs', import.meta.url), 'utf8')
  const methods = [...source.matchAll(/method:\s*'([A-Z]+)'/g)].map((m) => m[1])
  assert.ok(methods.length >= 2 && methods.every((m) => m === 'GET'), `methods: ${methods}`)
  for (const verb of ['POST', 'PUT', 'PATCH', 'DELETE']) assert.ok(!new RegExp(`['"\`]${verb}['"\`]`).test(source), `${verb} never appears`)
  assert.ok(!/\/(action|deploy|upgrade|kubeconfig|certificate|users|secrets?)\b/.test(source.replace(/\/\/.*$/gm, '')), 'no action, credential or secret endpoint is named')
})

test('the read-only policy and the card ask for list-and-read permission sets only', () => {
  const sets = scaleway.READ_ONLY_POLICY.permissionSets
  assert.ok(sets.length >= 10)
  for (const set of sets) assert.match(set, /(ReadOnly|BucketsRead)$/, set)
  assert.ok(!sets.some((s) => /FullAccess|Write|Delete|Create|Objects/.test(s)))
  assert.deepEqual([...scaleway.connect.scopes], [...sets])
  assert.equal(scaleway.connect.kind, 'token')
  const card = scaleway.card
  assert.equal(card.name, 'Scaleway')
  assert.equal(card.connectKind, 'token')
  assert.ok(card.reads.length >= 8)
  for (const set of sets) assert.ok(card.howToConnect.includes(set), `the steps name ${set}`)
  assert.match(card.never, /Never creates, changes or deletes/)
  assert.ok(!/\bAI\b|colour|organis/i.test(JSON.stringify(card)), 'plain US copy, agent not AI')
  assert.deepEqual(card.fields.map((f) => f.key), ['accessKey', 'secretKey', 'projectId'])
  assert.equal(card.fields.find((f) => f.key === 'secretKey').secret, true)
  const mod = scaleway.default
  assert.equal(mod.id, 'scaleway')
  assert.equal(typeof mod.inventory, 'function')
})

test('pages through every list and follows S3 continuation tokens', async () => {
  const fake = fakeScaleway()
  const paged = await run(fake, { limits: { pageSize: 2 } })
  const whole = await run(fakeScaleway())
  assert.deepEqual(paged.resources.map((r) => r.id).sort(), whole.resources.map((r) => r.id).sort())
  const servers = fake.requests.filter((r) => r.path === '/instance/v1/zones/fr-par-1/servers')
  assert.deepEqual(servers.map((r) => [r.query.page, r.query.per_page]), [['1', '2'], ['2', '2']], 'Instances page with per_page and X-Total-Count')
  const dns = fake.requests.filter((r) => r.path === '/domain/v2beta1/dns-zones')
  assert.deepEqual(dns.map((r) => [r.query.page, r.query.page_size]), [['1', '2']], 'stops once total_count is reached')
  const s3 = fake.requests.filter((r) => r.host === 's3.fr-par.scw.cloud')
  assert.deepEqual(s3.map((r) => r.query['continuation-token'] ?? null), [null, 'page-2-token'])
})

test('stops at the resource cap and says what was capped', async () => {
  const { resources, edges, capped, notes } = await run(fakeScaleway(), { limits: { maxResources: 5 } })
  assert.equal(resources.length, 5)
  assert.equal(capped.reached, true)
  assert.equal(capped.limit, 5)
  assert.ok(capped.skipped.length > 0, 'lists never read are named')
  assert.ok(notes.some((n) => /first 5 resources/.test(n)), notes.join(' | '))
  const ids = new Set(resources.map((r) => r.id))
  for (const e of edges) assert.ok(ids.has(e.from) && ids.has(e.to))
  assert.equal(scaleway.LIMITS.maxResources, 2000)
})

test('stops after the page cap on an endless list and says so', async () => {
  const endless = async (href) => {
    const url = new URL(href)
    if (url.pathname === '/domain/v2beta1/dns-zones') {
      const page = Number(url.searchParams.get('page'))
      return Response.json({ dns_zones: [{ domain: `d${page}.example`, subdomain: '', status: 'active' }], total_count: 10_000 })
    }
    return url.host.endsWith('scw.cloud') ? new Response(emptyBuckets) : Response.json({})
  }
  const { resources, notes } = await scaleway.inventory({ connection, fetch: endless, limits: { pageSize: 1, maxPages: 3 } }, { regions: ['pl-waw'] })
  assert.equal(resources.filter((r) => r.kind === 'dns').length, 3)
  assert.ok(notes.some((n) => /DNS zones: stopped after 3 pages/.test(n)), notes.join(' | '))
})

test('the key never follows a redirect: every request refuses one, so X-Auth-Token cannot reach another host', async () => {
  const fake = fakeScaleway()
  const redirects = []
  const fetch = (href, init = {}) => { redirects.push(init.redirect); return fake.fetch(href, init) }
  await run({ fetch })
  assert.ok(redirects.length > 10)
  assert.ok(redirects.every((r) => r === 'error'), 'API and Object Storage requests both refuse redirects')
})

test('a list that failed for a passing reason, or was cut at the page cap, is named in incomplete; a steady 403 is not', async () => {
  const failed = await run(fakeScaleway({ refuse: { '/rdb/v1/regions/fr-par/instances': 403, '/k8s/v1/regions/fr-par/clusters': 500 } }))
  assert.deepEqual(failed.incomplete, ['Kubernetes clusters in fr-par'])
  const clean = await run(fakeScaleway())
  assert.deepEqual(clean.incomplete, [])
})

test('a refused or failed list becomes a plain note and the rest is still read', async () => {
  const { resources, notes } = await run(fakeScaleway({ refuse: { '/rdb/v1/regions/fr-par/instances': 403, '/k8s/v1/regions/fr-par/clusters': 500 } }))
  assert.ok(!resources.some((r) => r.kind === 'database' || r.kind === 'cluster'))
  assert.ok(resources.some((r) => r.kind === 'compute'))
  assert.ok(notes.includes('Databases in fr-par: the key lacks the read-only permission for it.'), notes.join(' | '))
  assert.ok(notes.includes('Kubernetes clusters in fr-par: it could not be read.'))
})

test('unknown regions are skipped with a note; regions limit what is read', async () => {
  const fake = fakeScaleway()
  const { notes } = await run(fake, {}, { regions: ['fr-par', 'us-east-1'] })
  assert.ok(notes.includes('Skipped regions Scaleway does not have: us-east-1.'))
  assert.ok(!fake.requests.some((r) => /nl-ams|pl-waw/.test(r.path + r.host)))
})

test('the connection is checked, sealed in the vault, opened for a run and forgotten', async () => {
  assert.throws(() => scaleway.parseConnection({ ...connection, accessKey: 'nope' }), /access key/)
  assert.throws(() => scaleway.parseConnection({ ...connection, secretKey: 'short' }), /secret key/)
  assert.throws(() => scaleway.parseConnection({ ...connection, projectId: 'x' }), /Project ID/)
  await assert.rejects(scaleway.inventory({ fetch: async () => { throw new Error('no call') } }), /Connect Scaleway first/)

  const rows = new Map()
  const store = { get: async (k) => rows.get(k) ?? null, put: async (d) => void rows.set(d._id, d), remove: async (k) => void rows.delete(k), update: async () => {}, list: async () => [...rows.values()] }
  const master = loadMasterKey({ SLATEBOX_KEY_ENCRYPTION_KEY: randomBytes(32).toString('base64') })
  const vault = createVault({ store, master, fetch: async () => { throw new Error('no network') } })
  const saved = await scaleway.saveConnection(vault, { userId: 'u1', input: { ...connection, secretKey: connection.secretKey.toUpperCase() } })
  assert.deepEqual(saved, { provider: 'scaleway', projectId, accessKey: connection.accessKey })
  assert.ok(!JSON.stringify([...rows.values()]).includes(connection.secretKey), 'sealed at rest')
  assert.deepEqual(await vault.describe('u1', scaleway.VAULT_ADDRESS), { kind: 'key', issuer: 'scaleway', status: 'ok', scopes: [...scaleway.READ_ONLY_POLICY.permissionSets] })
  assert.deepEqual(await scaleway.connectionFrom(vault, 'u1'), connection)
  assert.equal(await scaleway.connectionFrom(vault, 'u2'), null, 'another person gets nothing')

  const fake = fakeScaleway()
  const { resources } = await scaleway.inventory({ vault, userId: 'u1', fetch: fake.fetch }, { regions: ['fr-par'] })
  assert.ok(resources.length > 10)
  await scaleway.forgetConnection(vault, 'u1')
  assert.equal(await scaleway.connectionFrom(vault, 'u1'), null)
})
