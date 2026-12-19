// The Kubernetes infrastructure provider (enterprise/server/infra): the read-only collector and its
// GET-only client, the in-cluster reporter, the snapshot intake (auth, size cap, rate limits, the
// allowlist), connections and install codes, the manifest and Helm chart RBAC, the provider
// adapter (resources, edges, caps), self-host kubeconfigs and the connect card.
// Fixtures: scripts/fixtures/infra/kubernetes (documented API response shapes; no live calls).
// Run with --import ./scripts/enterprise-resolve.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import jsyaml from 'js-yaml'
import { createMemoryCollection } from './fakes/mongo-memory.mjs'
import { ALLOWED_PATH, collect, METADATA_ACCEPT, RESOURCES } from '../enterprise/server/infra/kubernetes/collect.mjs'
import { createKubeClient } from '../enterprise/server/infra/kubernetes/kube-client.mjs'
import { sanitizeSnapshot } from '../enterprise/server/infra/kubernetes/sanitize.mjs'
import { createConnections, MANIFEST_PATH, SNAPSHOT_PATH } from '../enterprise/server/infra/kubernetes/connections.mjs'
import { createIntake, INTAKE_LIMITS } from '../enterprise/server/infra/kubernetes/intake.mjs'
import { rbacRules, renderManifest, READ_VERBS } from '../enterprise/server/infra/kubernetes/manifest.mjs'
import { kubernetesRoutes } from '../enterprise/server/infra/kubernetes/routes.mjs'
import { requestBucket } from '../web/app/server/metering/client-address.mjs'
import { createKubernetesService } from '../enterprise/server/infra/kubernetes/service.mjs'
import { kubernetesActions } from '../enterprise/server/infra/kubernetes/actions.mjs'
import { registerInfraKubernetes } from '../enterprise/server/infra/kubernetes/index.mjs'
import { clientOptionsFromKubeconfig, kubeconfigClient } from '../enterprise/server/infra/kubernetes/kube-config.mjs'
import kubernetes, { card, inventoryFromSnapshot, INVENTORY_LIMITS } from '../enterprise/server/infra/providers/kubernetes.mjs'
import { fitBody, runOnce, send, snapshotUrl } from '../enterprise/infra-agent/kubernetes/reporter.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { ACTION_AUDIT } from '../web/app/server/audit/action-specs.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const FIXTURES = join(root, 'scripts/fixtures/infra/kubernetes')
const fixture = (name) => JSON.parse(readFileSync(join(FIXTURES, `${name}.json`), 'utf8'))
const source = (path) => readFileSync(join(root, path), 'utf8')
const ORIGIN = 'https://slatebox.example'
const KINDS = new Set(['compute', 'network', 'subnet', 'firewall', 'loadBalancer', 'database', 'cache', 'queue', 'bucket', 'dns', 'cdn', 'cluster', 'nodePool', 'namespace', 'workload', 'service', 'ingress', 'function', 'container'])

// A fake API server over the fixtures: list paths, the Deployment list in two pages, no Gateway API
// unless asked. Records every call.
function fakeCluster({ gateways = true } = {}) {
  const calls = []
  const page1 = fixture('deployments-page1')
  const byPath = {
    '/version': fixture('version'),
    '/api/v1/namespaces': fixture('namespaces'),
    '/api/v1/nodes': fixture('nodes'),
    '/apis/apps/v1/statefulsets': fixture('statefulsets'),
    '/apis/apps/v1/daemonsets': fixture('daemonsets'),
    '/api/v1/services': fixture('services'),
    '/apis/networking.k8s.io/v1/ingresses': fixture('ingresses'),
    '/api/v1/configmaps': fixture('configmaps'),
    '/api/v1/persistentvolumeclaims': fixture('persistentvolumeclaims'),
    ...(gateways && { '/apis/gateway.networking.k8s.io/v1/gateways': fixture('gateways') }),
  }
  async function get(path, options = {}) {
    calls.push({ path, accept: options.accept || null })
    const url = new URL(path, 'https://k8s.invalid')
    if (url.pathname === '/apis/apps/v1/deployments') return url.searchParams.get('continue') === page1.metadata.continue ? fixture('deployments-page2') : page1
    const body = byPath[url.pathname]
    if (!body) throw Object.assign(new Error('404'), { status: 404 })
    return body
  }
  return { get, calls }
}

// A fake https.request: records what would be sent, answers from a fake cluster.
function fakeTransport(cluster) {
  const sent = []
  const transport = (options, onResponse) => {
    sent.push({ method: options.method, path: options.path, headers: options.headers, rejectUnauthorized: options.rejectUnauthorized })
    const req = new EventEmitter()
    req.end = () => {
      setImmediate(async () => {
        const res = new EventEmitter()
        try {
          const body = await cluster.get(options.path, { accept: options.headers.Accept })
          res.statusCode = 200
          onResponse(res)
          res.emit('data', Buffer.from(JSON.stringify(body)))
        } catch (error) {
          res.statusCode = error.status || 500
          onResponse(res)
        }
        res.emit('end')
      })
    }
    req.destroy = (error) => req.emit('error', error)
    req.write = () => { throw new Error('a GET has no body') }
    return req
  }
  return { transport, sent }
}

function memoryStore() {
  return { connections: createMemoryCollection('connections'), codes: createMemoryCollection('codes'), snapshots: createMemoryCollection('snapshots') }
}

async function connectedCluster({ clock } = {}) {
  const store = memoryStore()
  let now = Date.parse('2026-12-03T10:00:00Z')
  const tick = clock || (() => now)
  const connections = createConnections({ store, clock: tick, origin: () => ORIGIN })
  const intake = createIntake({ connections, store, clock: tick })
  const made = await connections.create({ ownerId: 'u1', name: 'prod-eu' })
  const { token } = await connections.redeem(made.install.code)
  return { store, connections, intake, made, token, advance: (ms) => { now += ms }, now: () => now }
}

const post = (intake, token, body, ip = '198.51.100.7') => intake.handle({ headers: { Authorization: `Bearer ${token}` }, rawBody: Buffer.from(typeof body === 'string' ? body : JSON.stringify(body)), ip })

// ---------------------------------------------------------------- collector

test('collect follows continue tokens, reads every list once, and asks for ConfigMaps as metadata only', async () => {
  const cluster = fakeCluster()
  const snapshot = await collect(cluster.get, { clusterName: 'prod-eu', clock: () => Date.parse('2026-12-03T10:00:00Z') })
  assert.equal(snapshot.v, 1)
  assert.deepEqual(snapshot.cluster, { name: 'prod-eu', version: 'v1.31.2-eks-7f9249a' })
  const deploymentCalls = cluster.calls.filter((c) => c.path.startsWith('/apis/apps/v1/deployments'))
  assert.equal(deploymentCalls.length, 2, 'two pages')
  assert.match(deploymentCalls[0].path, /\?limit=500$/)
  assert.match(deploymentCalls[1].path, /&continue=eyJ2/)
  assert.deepEqual(snapshot.items.deployments.map((d) => d.name), ['coredns', 'web', 'api'])
  assert.equal(cluster.calls.find((c) => c.path.startsWith('/api/v1/configmaps')).accept, METADATA_ACCEPT)
  for (const call of cluster.calls) assert.match(call.path, ALLOWED_PATH)
  assert.deepEqual(snapshot.items.configmaps, [{ namespace: 'kube-system', name: 'coredns' }, { namespace: 'shop', name: 'shop-common' }, { namespace: 'shop', name: 'web-settings' }])
})

test('collect keeps names and shape, never env values, Secret names, annotations or addresses', async () => {
  const snapshot = await collect(fakeCluster().get, { clusterName: 'prod-eu' })
  const text = JSON.stringify(snapshot)
  for (const never of ['do-not-keep-me', 'shop-secrets', 'shop-tls', 'wildcard-tls', 'last-applied', 'DB_PASSWORD', 'api-key', '10.0.1.11', '172.20.10.4', 'podCIDR', 'taints', 'nodePort', '"pg"']) assert.ok(!text.includes(never), `kept ${never}`)
  const web = snapshot.items.deployments.find((d) => d.name === 'web')
  assert.deepEqual(web.configMaps.sort(), ['shop-common', 'web-settings'])
  assert.deepEqual(web.images, ['ghcr.io/example/shop-web:2.4.1'])
  assert.equal(web.replicas, 3)
  const node = snapshot.items.nodes[0]
  assert.equal(node.labels['eks.amazonaws.com/nodegroup'], 'general')
  assert.equal(node.labels['k8s.io/cloud-provider-aws'], undefined, 'labels outside the allowlist are dropped')
  assert.deepEqual(snapshot.items.statefulsets[0].claims, ['data-postgres-0'])
})

test('a cluster without the Gateway API is read anyway; caps say what they cut', async () => {
  const snapshot = await collect(fakeCluster({ gateways: false }).get)
  assert.deepEqual(snapshot.items.gateways, [])
  assert.equal(snapshot.skipped.gateways, 'not_installed')
  const capped = await collect(fakeCluster().get, { limits: { pageSize: 1, maxPerKind: 2, maxPages: 50 } })
  assert.equal(capped.items.deployments.length, 2)
  assert.equal(capped.truncated.deployments, true)
  const paged = await collect(fakeCluster().get, { limits: { pageSize: 500, maxPerKind: 5000, maxPages: 1 } })
  assert.equal(paged.items.deployments.length, 2, 'stops at the page cap')
  assert.equal(paged.truncated.deployments, true)
})

// ---------------------------------------------------------------- read-only guard

test('read-only: the cluster client can only GET the named lists, with the CA checked', async () => {
  const { transport, sent } = fakeTransport(fakeCluster())
  const client = createKubeClient({ server: 'https://203.0.113.10:6443', token: 'fixture-token', ca: 'CA', transport })
  assert.deepEqual(Object.keys(client), ['get'], 'the client has no other method')
  await collect(client.get, { clusterName: 'x' })
  assert.ok(sent.length >= RESOURCES.length)
  for (const call of sent) {
    assert.equal(call.method, 'GET')
    assert.match(call.path, ALLOWED_PATH)
    assert.equal(call.rejectUnauthorized, true)
  }
  const before = sent.length
  for (const path of ['/api/v1/secrets', '/api/v1/namespaces/shop/secrets/shop-secrets', '/api/v1/namespaces/shop/pods/web-1/exec?command=sh', '/api/v1/namespaces/shop/pods/web-1/log', '/api/v1/namespaces/shop/services/web/proxy/', '/apis/apps/v1/deployments?watch=true', '/api/v1/configmaps/../secrets', '/api/v1/nodes/n1']) {
    await assert.rejects(client.get(path), { code: 'refused' }, path)
  }
  assert.equal(sent.length, before, 'a refused path never leaves the process')
  assert.throws(() => createKubeClient({ server: 'http://203.0.113.10:6443' }), { code: 'refused' })
})

test('read-only: no code path names a write verb toward a cluster; the reporter\'s one POST goes to Slatebox', () => {
  const clusterSide = ['enterprise/server/infra/kubernetes/collect.mjs', 'enterprise/server/infra/kubernetes/kube-client.mjs', 'enterprise/server/infra/kubernetes/kube-config.mjs', 'enterprise/server/infra/providers/kubernetes.mjs']
  for (const path of clusterSide) {
    const text = source(path)
    assert.ok(!/['"](POST|PUT|PATCH|DELETE)['"]/.test(text), `${path} names a write verb`)
    assert.ok(!/\b(fetch|createConnection|connect)\(/.test(text.replace(/connect:/g, '')), `${path} opens its own connection`)
  }
  assert.equal((source('enterprise/server/infra/kubernetes/kube-client.mjs').match(/method:/g) || []).length, 1)
  assert.match(source('enterprise/server/infra/kubernetes/kube-client.mjs'), /method: 'GET',/)
  const reporter = source('enterprise/infra-agent/kubernetes/reporter.mjs')
  assert.equal((reporter.match(/'(POST|PUT|PATCH|DELETE)'/g) || []).length, 1)
  assert.match(reporter, /method: 'POST',/)
  // the POST only ever goes to <server>/infra/k8s/snapshots
  assert.equal(snapshotUrl('https://slatebox.example/infra/k8s/snapshots'), 'https://slatebox.example/infra/k8s/snapshots')
  for (const bad of ['http://slatebox.example/infra/k8s/snapshots', 'https://203.0.113.10:6443/api/v1/namespaces', 'https://slatebox.example/infra/k8s/snapshots?x=1', 'https://u:p@slatebox.example/infra/k8s/snapshots', 'nope']) assert.throws(() => snapshotUrl(bad), bad)
})

test('read-only: the ClusterRole (manifest and Helm chart) allows get and list on the named lists only (no watch)', () => {
  const rules = rbacRules()
  const all = rules.flatMap((rule) => rule.resources)
  assert.deepEqual(new Set(all), new Set(RESOURCES.map((r) => r.plural)))
  for (const rule of rules) {
    assert.deepEqual(rule.verbs, [...READ_VERBS])
    assert.ok(!rule.verbs.includes('watch'), 'no watch: the reporter never streams')
    assert.ok(!rule.resources.some((r) => /^(secrets|pods|\*|.*\/.*)$/.test(r)), 'no Secrets, pods, wildcards or subresources')
    assert.ok(!rule.apiGroups.includes('*'))
  }
  const normalize = (list) => list.map((rule) => ({ apiGroups: rule.apiGroups, resources: [...rule.resources].sort(), verbs: rule.verbs })).sort((a, b) => a.apiGroups[0].localeCompare(b.apiGroups[0]))
  const chart = jsyaml.load(source('enterprise/infra-agent/kubernetes/chart/templates/clusterrole.yaml'))
  assert.deepEqual(normalize(chart.rules), normalize(rules), 'the Helm chart grants exactly what the manifest grants')
  const docs = jsyaml.loadAll(renderManifest({ origin: ORIGIN, token: 'sbk8s.' + 'a'.repeat(24) + '.' + 'b'.repeat(43), clusterName: 'prod-eu' }))
  const roles = docs.filter((d) => d.kind === 'ClusterRole' || d.kind === 'Role')
  assert.equal(roles.length, 1)
  assert.deepEqual(normalize(roles[0].rules), normalize(rules))
  for (const text of [source('enterprise/infra-agent/kubernetes/chart/templates/clusterrole.yaml'), source('enterprise/infra-agent/kubernetes/chart/templates/rbac.yaml')]) {
    assert.ok(!/\b(create|update|patch|delete|deletecollection|escalate|bind|impersonate)\b/.test(text.replace(/^#.*$/gm, '')))
  }
})

test('the reporter reads, fits and sends one snapshot to Slatebox, and nothing else', async () => {
  const cluster = fakeCluster()
  const posts = []
  const fetchImpl = async (url, init) => {
    posts.push({ url, method: init.method, auth: init.headers.Authorization, body: init.body, redirect: init.redirect })
    return { status: 202, headers: new Headers() }
  }
  const token = 'sbk8s.' + 'c'.repeat(24) + '.' + 'd'.repeat(43)
  const out = await runOnce({ get: cluster.get, url: snapshotUrl(`${ORIGIN}${SNAPSHOT_PATH}`), token, clusterName: 'prod-eu', fetchImpl })
  assert.equal(out.status, 202)
  assert.equal(posts.length, 1)
  assert.equal(posts[0].url, `${ORIGIN}${SNAPSHOT_PATH}`)
  assert.equal(posts[0].method, 'POST')
  assert.equal(posts[0].redirect, 'error', 'a redirect never carries the token elsewhere')
  assert.equal(posts[0].auth, `Bearer ${token}`)
  assert.ok(sanitizeSnapshot(JSON.parse(posts[0].body)).counts.deployments === 3)
  const retry = await send({ url: `${ORIGIN}${SNAPSHOT_PATH}`, token, body: '{}', fetchImpl: async () => ({ status: 429, headers: new Headers({ 'retry-after': '60' }) }) })
  assert.deepEqual(retry, { status: 429, retryAfterSeconds: 60 })
  // too large: the least useful lists go first, and the snapshot says so
  const big = await collect(cluster.get)
  big.items.configmaps = Array.from({ length: 4000 }, (_, i) => ({ namespace: 'n', name: `cm-${i}-${'x'.repeat(200)}` }))
  const fitted = JSON.parse(fitBody(big, { bodyBytes: 200_000 }))
  assert.deepEqual(fitted.items.configmaps, [])
  assert.equal(fitted.truncated.configmaps, true)
  assert.equal(fitted.items.deployments.length, 3)
})

// ---------------------------------------------------------------- connections, intake

test('an install code works once, for 30 minutes; only hashes of codes and tokens are stored', async () => {
  const store = memoryStore()
  let now = Date.parse('2026-12-03T10:00:00Z')
  const connections = createConnections({ store, clock: () => now, origin: () => ORIGIN })
  await assert.rejects(connections.create({ ownerId: '', name: 'x' }), { code: 'signed_out' })
  await assert.rejects(connections.create({ ownerId: 'u1', name: '  ' }), { code: 'bad_input' })
  const made = await connections.create({ ownerId: 'u1', name: 'prod-eu' })
  assert.equal(made.install.command, `kubectl apply -f '${ORIGIN}${MANIFEST_PATH}?code=${made.install.code}'`)
  assert.equal(made.connection.state, 'waiting')
  const { token, connection } = await connections.redeem(made.install.code)
  assert.match(token, /^sbk8s\.[a-f0-9]{24}\.[A-Za-z0-9_-]{43}$/)
  assert.equal(connection.id, made.connection.id)
  await assert.rejects(connections.redeem(made.install.code), { status: 404 }, 'used once')
  const stored = JSON.stringify([...(await store.connections.find({}).toArray()), ...(await store.codes.find({}).toArray())])
  assert.ok(!stored.includes(made.install.code) && !stored.includes(token.split('.')[2]), 'no code or token in the database')
  assert.equal((await connections.authenticate(token))._id, made.connection.id)
  assert.equal(await connections.authenticate(token.slice(0, -1) + (token.endsWith('A') ? 'B' : 'A')), null)
  assert.equal(await connections.authenticate('Bearer junk'), null)
  // another code, past its 30 minutes
  const again = await connections.installCode({ ownerId: 'u1', connectionId: made.connection.id })
  now += 31 * 60_000
  await assert.rejects(connections.redeem(again.code), { status: 404 })
  await assert.rejects(connections.installCode({ ownerId: 'u2', connectionId: made.connection.id }), { status: 404 }, 'another person\'s cluster is not found')
  // Helm: a new token replaces the old one
  const helm = await connections.issueToken({ ownerId: 'u1', connectionId: made.connection.id })
  assert.equal(helm.snapshotUrl, `${ORIGIN}${SNAPSHOT_PATH}`)
  assert.equal(await connections.authenticate(token), null)
  assert.ok(await connections.authenticate(helm.token))
  const listed = await connections.list({ ownerId: 'u1' })
  assert.equal(listed.length, 1)
  assert.ok(!JSON.stringify(listed).includes('tokenHash'))
})

test('the intake checks the token, the size, the rate, and keeps only the allowlist', async () => {
  const { intake, connections, store, made, token, advance } = await connectedCluster()
  const snapshot = await collect(fakeCluster().get, { clusterName: 'prod-eu' })
  assert.equal((await intake.handle({ headers: {}, rawBody: Buffer.from('{}') })).status, 401)
  assert.equal((await post(intake, 'sbk8s.' + 'f'.repeat(24) + '.' + 'g'.repeat(43), snapshot)).status, 401)
  const ok = await post(intake, token, snapshot)
  assert.equal(ok.status, 202)
  assert.equal(ok.body.counts.deployments, 3)
  const again = await post(intake, token, snapshot)
  assert.equal(again.status, 429, 'one a minute')
  assert.equal(again.headers['Retry-After'], '60')
  advance(61_000)
  assert.equal((await post(intake, token, 'not json')).status, 400)
  assert.equal((await post(intake, token, { v: 99, items: {} })).status, 400)
  assert.equal((await post(intake, token, 'x'.repeat(INTAKE_LIMITS.bodyBytes + 1))).status, 413)
  // a hostile snapshot: Secrets, ConfigMap data, env values and annotations are not kept
  const hostile = structuredClone(snapshot)
  hostile.items.secrets = [{ namespace: 'shop', name: 'shop-secrets', data: { note: 'hostile-secret-marker' } }]
  hostile.items.configmaps[0].data = { STRIPE_KEY: 'do-not-keep-me' }
  hostile.items.deployments[0].env = [{ name: 'DB_PASSWORD', value: 'do-not-keep-me' }]
  hostile.items.namespaces[0].annotations = { note: 'do-not-keep-me' }
  hostile.items.namespaces[1].labels = { ['__proto__']: 'x', ok: 'yes' }
  hostile.cluster.token = 'do-not-keep-me'
  assert.equal((await post(intake, token, hostile)).status, 202)
  const row = await store.snapshots.findOne({ _id: made.connection.id })
  for (const never of ['do-not-keep-me', 'hostile-secret-marker', 'secrets', 'annotations', '__proto__']) assert.ok(!row.json.includes(never), `kept ${never}`)
  assert.equal((await connections.latest(made.connection.id)).snapshot.items.deployments.length, 3)
  const doc = await store.connections.findOne({ _id: made.connection.id })
  assert.equal(doc.state, 'active')
  // disconnect: the token stops at once and the snapshot is gone
  const removed = await connections.revoke({ ownerId: 'u1', connectionId: made.connection.id })
  assert.match(removed.uninstall, /kubectl delete namespace slatebox-agent/)
  advance(61_000)
  assert.equal((await post(intake, token, snapshot)).status, 401)
  assert.equal(await connections.latest(made.connection.id), null)
})

test('too many refused tokens from one address are held off for ten minutes', async () => {
  const { intake, token, advance } = await connectedCluster()
  for (let i = 0; i < INTAKE_LIMITS.badAuthPerWindow; i += 1) assert.equal((await post(intake, 'wrong', {}, '203.0.113.9')).status, 401)
  assert.equal((await post(intake, token, {}, '203.0.113.9')).status, 429)
  assert.equal((await post(intake, token, { v: 1, items: {} }, '198.51.100.1')).status, 202, 'other addresses are not held off')
  advance(INTAKE_LIMITS.badAuthWindowMs + 1)
  assert.notEqual((await post(intake, token, {}, '203.0.113.9')).status, 429)
})

// ---------------------------------------------------------------- manifest, routes, actions

test('the manifest installs the reporter with its token in its own Secret, non-root, with nothing coming in', () => {
  const token = 'sbk8s.' + 'a'.repeat(24) + '.' + 'b'.repeat(43)
  const text = renderManifest({ origin: ORIGIN, token, clusterName: 'prod "eu"' })
  const docs = jsyaml.loadAll(text)
  assert.deepEqual(docs.map((d) => d.kind), ['Namespace', 'ServiceAccount', 'ClusterRole', 'ClusterRoleBinding', 'Secret', 'Deployment', 'NetworkPolicy'])
  assert.equal(text.split(token).length, 2, 'the token appears once, in the Secret')
  assert.equal(docs[4].stringData.token, token)
  const pod = docs[5].spec.template.spec
  assert.equal(pod.securityContext.runAsNonRoot, true)
  assert.equal(pod.containers[0].securityContext.readOnlyRootFilesystem, true)
  assert.deepEqual(pod.containers[0].securityContext.capabilities.drop, ['ALL'])
  assert.equal(pod.containers[0].ports, undefined, 'no port')
  assert.equal(pod.containers[0].env.find((e) => e.name === 'SLATEBOX_SNAPSHOT_URL').value, `${ORIGIN}${SNAPSHOT_PATH}`)
  assert.equal(pod.containers[0].env.find((e) => e.name === 'SLATEBOX_CLUSTER_NAME').value, 'prod "eu"')
  assert.deepEqual(docs[6].spec.ingress, [])
  assert.throws(() => renderManifest({ origin: 'http://slatebox.example', token, clusterName: 'x' }))
})

function fakeRes() {
  const res = { statusCode: 0, headers: {}, body: '' }
  res.setHeader = (k, v) => { res.headers[k.toLowerCase()] = v }
  res.end = (text) => { res.body = String(text ?? '') }
  return res
}

test('the routes: the manifest once per code, the snapshot with its raw body', async () => {
  const store = memoryStore()
  const service = createKubernetesService({ store, origin: () => ORIGIN })
  const logs = []
  const routes = kubernetesRoutes({ running: () => service, origin: () => ORIGIN, log: (entry) => logs.push(entry) })
  assert.deepEqual(routes.map((r) => `${r.method} ${r.path}`), [`GET ${MANIFEST_PATH}`, `POST ${SNAPSHOT_PATH}`])
  const made = await service.connect({ userId: 'u1', kind: 'person' }, { name: 'prod-eu' })
  const res = fakeRes()
  await routes[0].handler({ query: { code: made.install.code } }, res)
  assert.equal(res.statusCode, 200)
  assert.match(res.headers['content-type'], /yaml/)
  assert.equal(res.headers['cache-control'], 'no-store')
  const token = jsyaml.loadAll(res.body).find((d) => d.kind === 'Secret').stringData.token
  const again = fakeRes()
  await routes[0].handler({ query: { code: made.install.code } }, again)
  assert.equal(again.statusCode, 404)
  const snap = fakeRes()
  await routes[1].handler({ headers: { authorization: `Bearer ${token}` }, body: Buffer.from(JSON.stringify(await collect(fakeCluster().get))), ip: '198.51.100.7' }, snap)
  assert.equal(snap.statusCode, 202)
  assert.ok(!JSON.stringify(logs).includes(token) && !JSON.stringify(logs).includes(made.install.code), 'no token or code in a log line')
  const starting = kubernetesRoutes({ running: () => null, origin: () => ORIGIN })
  const wait = fakeRes()
  await starting[1].handler({ headers: {}, body: Buffer.from('{}') }, wait)
  assert.equal(wait.statusCode, 503)
})

test('the snapshot route reads no body until the token checks out, and counts refusals by the caller behind the proxy', async () => {
  const { intake, token } = await connectedCluster()
  let reads = 0
  const lazy = () => { reads += 1; return Promise.resolve(Buffer.from(JSON.stringify({ v: 1, items: {} }))) }
  assert.equal((await intake.handle({ headers: {}, rawBody: lazy, ip: '203.0.113.20' })).status, 401)
  assert.equal((await intake.handle({ headers: { authorization: 'Bearer sbk8s.' + 'a'.repeat(24) + '.' + 'b'.repeat(43) }, rawBody: lazy, ip: '203.0.113.20' })).status, 401)
  assert.equal(reads, 0, 'a caller without a live token never makes the server read its body')
  assert.equal((await intake.handle({ headers: { authorization: `Bearer ${token}` }, rawBody: lazy, ip: '203.0.113.20' })).status, 202)
  assert.equal(reads, 1)
  // behind one proxy, the caller is the X-Forwarded-For entry the proxy wrote, not the proxy itself
  const req = (xff) => ({ socket: { remoteAddress: '10.0.0.5' }, headers: { 'x-forwarded-for': xff } })
  const addressOf = (r, forwardedCount) => requestBucket(r, { forwardedCount })
  assert.equal(addressOf(req('198.51.100.1, 203.0.113.50'), 1), '203.0.113.50')
  assert.equal(addressOf(req('spoofed, 203.0.113.50'), 1), '203.0.113.50', 'entries the caller wrote further left are never trusted')
  assert.equal(addressOf(req('203.0.113.50'), 0), '10.0.0.5')
  // refusals from one caller behind the proxy do not lock out another
  const { intake: shared, token: good } = await connectedCluster()
  for (let i = 0; i < INTAKE_LIMITS.badAuthPerWindow; i += 1) await shared.handle({ headers: {}, rawBody: lazy, ip: addressOf(req('203.0.113.66'), 1) })
  assert.equal((await shared.handle({ headers: {}, rawBody: lazy, ip: addressOf(req('203.0.113.66'), 1) })).status, 429)
  assert.equal((await shared.handle({ headers: { authorization: `Bearer ${good}` }, rawBody: lazy, ip: addressOf(req('203.0.113.77'), 1) })).status, 202)
})

test('tenant isolation: an inventory run reads only its own person\'s live clusters', async () => {
  const { connections, intake, made, token } = await connectedCluster()
  assert.equal((await post(intake, token, await collect(fakeCluster().get))).status, 202)
  const id = made.connection.id
  assert.ok(await connections.snapshotsFor('u1').latest(id), 'the owner sees it')
  assert.equal(await connections.snapshotsFor('u2').latest(id), null, 'another person never does')
  assert.equal(await connections.snapshotsFor('').latest(id), null)
  const other = await kubernetes.inventory({ connection: { id, name: 'theirs', mode: 'agent' }, snapshots: connections.snapshotsFor('u2') })
  assert.equal(other.resources.length, 0)
  const mine = await kubernetes.inventory({ connection: { id, name: 'prod-eu', mode: 'agent' }, snapshots: connections.snapshotsFor('u1') })
  assert.ok(mine.resources.length > 5)
  await connections.revoke({ ownerId: 'u1', connectionId: id })
  assert.equal(await connections.snapshotsFor('u1').latest(id), null, 'a removed connection is gone for its owner too')
})

test('actions: people connect and disconnect, agents may list, every write is audited; off unless switched on', async () => {
  const actions = kubernetesActions(() => null)
  const registry = createAppRegistry({ extraActions: actions })
  const ids = actions.map((a) => a.id)
  assert.deepEqual(ids, ['infra.kubernetes.list', 'infra.kubernetes.connect', 'infra.kubernetes.installCommand', 'infra.kubernetes.helmToken', 'infra.kubernetes.disconnect'])
  for (const action of registry.list().filter((a) => ids.includes(a.id))) {
    if (action.kind === 'write') {
      assert.ok(action.audit || ACTION_AUDIT[action.id], `${action.id} is audited`)
      assert.deepEqual(action.principals, ['person'])
    }
  }
  // an answer holding an install code or a reporter token is never kept in an idempotency record
  for (const id of ['infra.kubernetes.connect', 'infra.kubernetes.installCommand', 'infra.kubernetes.helmToken']) {
    const action = registry.list().find((a) => a.id === id)
    assert.equal(action.idempotency, 'none', `${id} keeps no stored answer`)
    assert.equal(action.replay, null)
  }
  const service = createKubernetesService({ store: memoryStore(), origin: () => ORIGIN })
  await assert.rejects(service.connect({ kind: 'guest', userId: 'g1' }, { name: 'x' }), { code: 'sign_in' })
  const routes = []
  const added = []
  const api = { addActions: (list) => added.push(...list), addRoute: (r) => routes.push(r), onStartup: () => {} }
  assert.equal(registerInfraKubernetes(api, { settings: {} }), null)
  assert.equal(routes.length + added.length, 0, 'nothing is added while off')
  registerInfraKubernetes(api, { settings: { infra: { kubernetes: { enabled: true } } }, via: 'cloud' })
  assert.equal(routes.length, 2)
  assert.equal(added.length, 5)
})

// ---------------------------------------------------------------- the provider adapter

async function inventoryOf({ maxResources, regions, staleBy = 0 } = {}) {
  const { intake, connections, made, token, now } = await connectedCluster()
  await post(intake, token, await collect(fakeCluster().get, { clusterName: 'prod-eu' }))
  return kubernetes.inventory({ connection: { id: made.connection.id, name: 'prod-eu', mode: 'agent' }, snapshots: connections, clock: () => now() + staleBy, ...(maxResources && { limits: { maxResources } }) }, { regions })
}

test('the adapter: the interface, and the cluster as resources and edges', async () => {
  assert.equal(kubernetes.id, 'kubernetes')
  assert.equal(kubernetes.connect.kind, 'agent')
  assert.ok(kubernetes.connect.scopes.includes('core/namespaces:get,list'))
  assert.ok(!kubernetes.connect.scopes.some((s) => /secret/.test(s)))
  const out = await inventoryOf()
  for (const r of out.resources) {
    assert.ok(KINDS.has(r.kind), r.kind)
    assert.deepEqual(Object.keys(r).sort(), ['attrs', 'id', 'kind', 'name', 'parentId', 'provider', 'region'])
    assert.equal(r.provider, 'kubernetes')
  }
  const by = (kind) => out.resources.filter((r) => r.kind === kind)
  const cluster = by('cluster')[0]
  assert.equal(cluster.name, 'prod-eu')
  assert.equal(cluster.region, 'eu-west-1')
  assert.equal(cluster.attrs.hostedOn, 'AWS')
  assert.deepEqual(by('nodePool').map((p) => [p.name, p.attrs.nodes, p.attrs.instanceType]).sort(), [['general', 2, 'm6i.large'], ['memory', 1, 'r6i.xlarge']])
  assert.equal(by('compute').length, 3)
  assert.ok(by('compute').every((n) => n.parentId.includes('/nodepool/')))
  assert.deepEqual(by('namespace').map((n) => n.name).sort(), ['data', 'default', 'kube-system', 'shop'])
  assert.deepEqual(by('workload').map((w) => w.name).sort(), ['api', 'aws-node', 'coredns', 'postgres', 'web'])
  const postgres = by('workload').find((w) => w.name === 'postgres')
  assert.equal(postgres.attrs.stateful, true)
  assert.deepEqual(postgres.attrs.volumes, [{ name: 'data-postgres-0', size: '50Gi', storageClass: 'gp3' }])
  assert.equal(by('loadBalancer')[0].name, 'a1b2c3d4e5f6-123456789.eu-west-1.elb.amazonaws.com')
  assert.deepEqual(by('ingress').map((i) => i.name).sort(), ['public', 'shop'])
  const ids = new Set(out.resources.map((r) => r.id))
  for (const r of out.resources) if (r.parentId) assert.ok(ids.has(r.parentId), `${r.id} has its parent`)
  const name = (id) => out.resources.find((r) => r.id === id)
  const edges = out.edges.map((e) => `${name(e.from).kind}:${name(e.from).name} -> ${name(e.to).kind}:${name(e.to).name}`).sort()
  assert.deepEqual(edges, [
    'ingress:shop -> service:api',
    'ingress:shop -> service:web',
    'loadBalancer:a1b2c3d4e5f6-123456789.eu-west-1.elb.amazonaws.com -> service:web',
    'service:api -> workload:api',
    'service:kube-dns -> workload:coredns',
    'service:postgres -> workload:postgres',
    'service:web -> workload:web',
  ])
  assert.ok(out.edges.every((e) => e.kind === 'routes'))
  assert.equal(out.capped, undefined)
})

test('the adapter: regions, no snapshot yet, a stale snapshot', async () => {
  assert.equal((await inventoryOf({ regions: ['eu-west-1'] })).resources.length > 0, true)
  const elsewhere = await inventoryOf({ regions: ['us-east-1'] })
  assert.deepEqual(elsewhere.resources, [])
  assert.match(elsewhere.notes[0], /eu-west-1/)
  const none = await kubernetes.inventory({ connection: { id: 'a'.repeat(24), mode: 'agent' }, snapshots: { latest: async () => null } }, {})
  assert.deepEqual(none.resources, [])
  assert.match(none.notes[0], /No snapshot yet/)
  const stale = await inventoryOf({ staleBy: 45 * 60_000 })
  assert.ok(stale.notes.some((n) => /45 minutes old/.test(n)))
})

test('the adapter caps resources per run (2000 by default), most useful first, and says what it cut', async () => {
  const small = await inventoryOf({ maxResources: 10 })
  assert.equal(small.resources.length, 10)
  assert.equal(small.capped.limit, 10)
  assert.equal(small.capped.dropped, small.capped.total - 10)
  assert.ok(small.notes.some((n) => /^Showing 10 of \d+ resources/.test(n)))
  assert.ok(!small.resources.some((r) => r.kind === 'compute'), 'nodes go first')
  const ids = new Set(small.resources.map((r) => r.id))
  for (const e of small.edges) assert.ok(ids.has(e.from) && ids.has(e.to))
  // the default cap, on a big cluster
  assert.equal(INVENTORY_LIMITS.maxResources, 2000)
  const deployments = Array.from({ length: 2600 }, (_, i) => ({ kind: 'Deployment', namespace: `team-${i % 40}`, name: `svc-${i}`, templateLabels: { app: `svc-${i}` } }))
  const services = deployments.slice(0, 300).map((d) => ({ namespace: d.namespace, name: d.name, type: 'ClusterIP', selector: { app: d.name } }))
  const big = sanitizeSnapshot({ v: 1, cluster: { name: 'big' }, items: { deployments, services } }).snapshot
  const out = inventoryFromSnapshot(big, { connectionId: 'b'.repeat(24), clusterName: 'big' })
  assert.equal(out.resources.length, 2000)
  assert.equal(out.capped.total, 1 + 40 + 300 + 2600)
  assert.equal(out.capped.byKind.workload, out.capped.dropped)
  assert.equal(out.resources.filter((r) => r.kind === 'service').length, 300, 'services kept before workloads')
})

// ---------------------------------------------------------------- self-host kubeconfig

test('self-host: a kubeconfig on the server, read with the same GET-only client; never on Cloud', async () => {
  const text = readFileSync(join(FIXTURES, 'kube-config-token.json'), 'utf8')
  assert.throws(() => clientOptionsFromKubeconfig(text, { via: 'cloud' }), /self-hosted installs only/)
  const options = clientOptionsFromKubeconfig(text, { via: 'self-host' })
  assert.equal(options.server, 'https://203.0.113.10:6443')
  assert.equal(options.token, 'fixture-not-a-real-token')
  assert.match(options.ca.toString(), /BEGIN CERTIFICATE/)
  assert.throws(() => clientOptionsFromKubeconfig(readFileSync(join(FIXTURES, 'kube-config-exec.json'), 'utf8'), { via: 'self-host' }), /running a program/)
  assert.throws(() => clientOptionsFromKubeconfig(text.replace('"certificate-authority-data"', '"insecure-skip-tls-verify": true, "x"'), { via: 'self-host' }), /certificate checks/)
  assert.throws(() => clientOptionsFromKubeconfig('apiVersion: v1\nkind: Config', { via: 'self-host' }), /kubectl config view --raw --minify --flatten -o json/)
  assert.throws(() => kubeconfigClient({ path: 'relative/config' }, { via: 'self-host' }), /absolute path/)
  // through the provider, with a fake transport behind the real client
  const { transport, sent } = fakeTransport(fakeCluster())
  const kube = kubeconfigClient({ path: '/etc/slatebox/kube/prod.json' }, { via: 'self-host', readFile: () => text, transport })
  const out = await kubernetes.inventory({ connection: { id: 'kubeconfig-prod', name: 'prod', mode: 'kubeconfig' }, kube, via: 'self-host' }, {})
  assert.equal(out.resources.filter((r) => r.kind === 'workload').length, 5)
  assert.ok(sent.every((call) => call.method === 'GET' && call.headers.Authorization === 'Bearer fixture-not-a-real-token'))
  const service = createKubernetesService({ store: memoryStore(), via: 'self-host', settings: { infra: { kubernetes: { kubeconfigs: [{ id: 'prod', name: 'Prod', path: '/etc/slatebox/kube/prod.json' }] } } } })
  const listed = await service.list({ userId: 'u1', kind: 'person' })
  assert.deepEqual(listed.clusters, [{ id: 'kubeconfig:prod', name: 'Prod', mode: 'kubeconfig', state: 'active' }])
  assert.ok(!JSON.stringify(listed).includes('/etc/slatebox'), 'the path stays on the server')
  const cloud = createKubernetesService({ store: memoryStore(), via: 'cloud', settings: { infra: { kubernetes: { kubeconfigs: [{ id: 'prod', path: '/x' }] } } } })
  assert.deepEqual((await cloud.list({ userId: 'u1', kind: 'person' })).clusters, [])
})

// ---------------------------------------------------------------- the connect card

test('the connect card: name, what it reads and never reads, how to connect, in plain words', () => {
  assert.equal(card.name, 'Kubernetes')
  assert.ok(card.reads.length >= 5)
  assert.ok(card.neverReads.includes('Secrets'))
  assert.ok(card.neverReads.includes('ConfigMap contents'))
  assert.ok(card.neverDoes.some((s) => /Change anything/.test(s)))
  assert.equal(card.connect.button, 'Connect a cluster')
  assert.equal(card.connect.steps.length, 3)
  for (const name of ['Amazon EKS', 'Google GKE', 'Azure AKS', 'DigitalOcean DOKS', 'Akamai LKE', 'Scaleway Kapsule']) assert.ok(card.worksWith.includes(name), name)
  const words = JSON.stringify(card) + kubernetes.connect.help
  assert.ok(!/\bAI\b/.test(words), 'agent, not AI')
  assert.ok(!/(colour|behaviour|organis|licence)/i.test(words), 'US spelling')
})
