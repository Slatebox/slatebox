// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Google Cloud as an infrastructure provider for Living architecture: what runs in the Google Cloud
// projects a person can see, read as an inventory of resources and the edges between them. No Meteor,
// no stores: the person's token and a guarded fetch come in through ctx.
//
// READ-ONLY BY DESIGN. Every call this module makes goes through readOnlyGet(): GET only, to the
// Google Cloud API hosts listed in GCP_HOSTS, and a custom verb (the ":verb" ending of a Google path)
// only when it is one of the two searches in READ_VERBS. Nothing here creates, changes or deletes
// anything, and scripts/infra-gcp.test.mjs proves no other call is reachable. The sign-in (the one
// POST, to Google's token endpoint) lives apart in ../gcp-connect.mjs.
//
// Scope: https://www.googleapis.com/auth/cloud-platform.read-only (Google calls it "sensitive": the
// OAuth app needs Google's verification before people outside the test users can grant it; see
// ../gcp-connect.mjs for the owner's steps). What a person sees is still bounded by their own IAM
// roles on each project: Viewer (roles/viewer) covers every list below; Cloud Asset Viewer
// (roles/cloudasset.viewer) adds the one-call search.
//
// How a project is read, per project:
//   1. Cloud Asset Inventory, GET cloudasset.googleapis.com/v1/projects/{id}:searchAllResources
//      (the asset types in ASSET_KINDS, 500 a page). One search covers every service below and GKE's
//      Kubernetes objects (namespaces, workloads, services, ingresses).
//   2. When that API is off for the project or the person may not use it (403, 404), each service's own
//      list call instead (LISTS): Compute (instances, networks, subnetworks, firewalls, forwarding
//      rules), GKE (clusters with their node pools), Cloud SQL, Cloud Storage, Cloud Run, Cloud DNS,
//      Memorystore for Redis, Pub/Sub and Cloud Functions. A list whose API is off is skipped and
//      named in `skipped` with its reason (api_off, scope, forbidden); the rest still land. Google
//      documents the read-only Cloud scope on Resource Manager, Storage and DNS; the others may answer
//      "insufficient scopes" (reason scope) until the owner adds their narrow read-only scope
//      (../gcp-connect.mjs, step 6). Nothing here ever asks for a read-write scope.
// Projects come from Resource Manager (GET cloudresourcemanager.googleapis.com/v3/projects:search),
// ACTIVE ones only, unless the caller names them.
//
// Bounded: at most GCP_LIMITS.resources resources a run (2000), GCP_LIMITS.projects projects (50) and
// GCP_LIMITS.pages pages per listing (40). Whatever was cut short is named in `capped`, so the slate
// can say "showing 2000 of more" instead of pretending it saw everything.
//
// Kept small and safe: a resource's attrs are a fixed short list per kind (status, machine type,
// version, tier and the like). Labels, environment variables, metadata, startup scripts, keys and
// connection strings are never copied, so a secret in a Cloud Run or Cloud Functions setting never
// reaches a slate, a log or an answer.
//
// ctx: {
//   fetch(url, init) -> Response   the guarded fetch (mcp-fetch.mjs createMcpFetch), Google's hosts
//   token({ force }) -> string     the person's access token from the vault (google://cloud);
//                                  force renews it once after a 401
//   bases?                         { [host key]: origin } a development fake (tests); else GCP_BASES
//   limits?                        overrides for GCP_LIMITS (tests)
//   signal?                        an AbortSignal: a stopped run stops between pages
// }
// inventory(ctx, { regions, projects }) -> { resources, edges, projects, source, capped, skipped }
//   resources: [{ id, provider: 'gcp', kind, name, region, parentId, attrs }]
//   edges:     [{ from, to, kind }]  kind: 'network' (sits in a network or subnet), 'protects'
//              (a firewall guards a network), 'routes' (a load balancer sends to its target)
//   id is Google's full resource name (//compute.googleapis.com/projects/p/zones/z/instances/n), the
//   same name Cloud Asset Inventory uses, so a resource keeps its id between runs.

export const GCP_PROVIDER_ID = 'gcp'
export const CLOUD_READONLY_SCOPE = 'https://www.googleapis.com/auth/cloud-platform.read-only'

export const GCP_BASES = Object.freeze({
  resourcemanager: 'https://cloudresourcemanager.googleapis.com',
  cloudasset: 'https://cloudasset.googleapis.com',
  compute: 'https://compute.googleapis.com',
  container: 'https://container.googleapis.com',
  sqladmin: 'https://sqladmin.googleapis.com',
  storage: 'https://storage.googleapis.com',
  run: 'https://run.googleapis.com',
  dns: 'https://dns.googleapis.com',
  redis: 'https://redis.googleapis.com',
  pubsub: 'https://pubsub.googleapis.com',
  cloudfunctions: 'https://cloudfunctions.googleapis.com',
})
export const GCP_HOSTS = Object.freeze(Object.values(GCP_BASES).map((base) => new URL(base).host))
// The only custom verbs (".../projects:search") a call may end in: both are searches.
export const READ_VERBS = Object.freeze(['search', 'searchAllResources'])
export const GCP_LIMITS = Object.freeze({ resources: 2000, projects: 50, pages: 40, pageSize: 500 })

/** The connect card (gallery style): what it is, what it reads, how to connect. Plain words. */
export const GCP_CARD = Object.freeze({
  id: 'googlecloud',
  provider: GCP_PROVIDER_ID,
  kind: 'infra',
  name: 'Google Cloud',
  job: 'What runs in your Google Cloud projects',
  reads: Object.freeze([
    'The Google Cloud projects you can see',
    'Virtual machines, networks, subnets, firewall rules and load balancers',
    'GKE clusters, node pools and what runs in them',
    'Cloud SQL, Memorystore, Pub/Sub, Cloud Storage buckets and Cloud DNS zones',
    'Cloud Run services and Cloud Functions',
  ]),
  never: 'Read only. Slatebox never creates, changes or deletes anything in Google Cloud, and never reads your data, secrets or settings values.',
  lands: 'Draws your Google Cloud setup on the architecture slate and marks what changed since the last look.',
  connect: Object.freeze([
    'Click Connect.',
    'Pick your Google account and allow "View your data across Google Cloud services" (read only).',
    'Pick the projects to draw. You see only what your own Google Cloud roles let you see.',
  ]),
  signIn: 'google',
  scopes: Object.freeze([CLOUD_READONLY_SCOPE]),
  cost: 'Uses your Google account',
  accessLinks: Object.freeze([
    Object.freeze({ label: 'Your Google third-party connections', href: 'https://myaccount.google.com/connections' }),
  ]),
})

// Cloud Asset Inventory's asset types, and the kind each one draws as.
export const ASSET_KINDS = Object.freeze({
  'compute.googleapis.com/Instance': 'compute',
  'compute.googleapis.com/Network': 'network',
  'compute.googleapis.com/Subnetwork': 'subnet',
  'compute.googleapis.com/Firewall': 'firewall',
  'compute.googleapis.com/ForwardingRule': 'loadBalancer',
  'compute.googleapis.com/GlobalForwardingRule': 'loadBalancer',
  'container.googleapis.com/Cluster': 'cluster',
  'container.googleapis.com/NodePool': 'nodePool',
  'k8s.io/Namespace': 'namespace',
  'apps.k8s.io/Deployment': 'workload',
  'apps.k8s.io/StatefulSet': 'workload',
  'apps.k8s.io/DaemonSet': 'workload',
  'k8s.io/Service': 'service',
  'networking.k8s.io/Ingress': 'ingress',
  'sqladmin.googleapis.com/Instance': 'database',
  'spanner.googleapis.com/Instance': 'database',
  'redis.googleapis.com/Instance': 'cache',
  'pubsub.googleapis.com/Topic': 'queue',
  'storage.googleapis.com/Bucket': 'bucket',
  'dns.googleapis.com/ManagedZone': 'dns',
  'run.googleapis.com/Service': 'container',
  'cloudfunctions.googleapis.com/CloudFunction': 'function',
  'cloudfunctions.googleapis.com/Function': 'function',
})

export class GcpError extends Error {
  constructor(code, message, status = 0) {
    super(message)
    this.name = 'GcpError'
    this.code = code
    this.status = status
  }
}

/** The guard every call passes: GET, a Google Cloud API host, and only a search as a custom verb. */
export function assertReadOnly(method, url, hosts = GCP_HOSTS) {
  if (method !== 'GET') throw new GcpError('read_only', 'Slatebox only reads Google Cloud.')
  let parsed
  try {
    parsed = new URL(url)
  } catch {
    throw new GcpError('read_only', 'Not a Google Cloud address.')
  }
  if (!hosts.includes(parsed.host) || (parsed.protocol !== 'https:' && !/^(127\.0\.0\.1|localhost)$/.test(parsed.hostname))) throw new GcpError('read_only', 'Not a Google Cloud address.')
  const verb = /:([A-Za-z]+)$/.exec(parsed.pathname)?.[1]
  if (verb && !READ_VERBS.includes(verb)) throw new GcpError('read_only', 'Slatebox only reads Google Cloud.')
  return parsed
}

const PROJECT_ID = /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/
const ZONE = /^([a-z]+-[a-z]+\d+)-[a-z]$/
/** us-central1-a -> us-central1; a region stays; "global" and multi-regions (US, EU) lower-cased. */
export const regionOf = (location) => {
  if (typeof location !== 'string' || !location) return 'global'
  const value = location.toLowerCase()
  return ZONE.exec(value)?.[1] || value
}
const last = (link) => (typeof link === 'string' ? link.split('/').filter(Boolean).pop() || null : null)
/**
 * A selfLink, a relative name or a full name, as Google's full resource name:
 * https://www.googleapis.com/compute/v1/projects/p/zones/z/instances/n -> //compute.googleapis.com/projects/p/zones/z/instances/n
 * projects/p/global/networks/default (with service compute) -> //compute.googleapis.com/projects/p/global/networks/default
 */
export function fullName(link, service = 'compute') {
  if (typeof link !== 'string' || !link) return null
  if (link.startsWith('//')) return link
  const compute = /^https:\/\/(?:www|compute)\.googleapis\.com\/compute\/(?:v1|beta|alpha)\/(projects\/.+)$/.exec(link)
  if (compute) return `//compute.googleapis.com/${compute[1]}`
  const other = /^https:\/\/([a-z]+)\.googleapis\.com\/[^/]+\/(projects\/.+)$/.exec(link)
  if (other) return `//${other[1]}.googleapis.com/${other[2]}`
  if (link.startsWith('projects/')) return `//${service}.googleapis.com/${link}`
  return null
}
const networkName = (project, ref) => (ref && !ref.includes('/') ? `//compute.googleapis.com/projects/${project}/global/networks/${ref}` : fullName(ref))

// Only these attrs, per kind, ever leave this module: no labels, env, metadata, keys or addresses
// that carry credentials.
const pick = (source, keys) => {
  const out = {}
  for (const [to, value] of Object.entries(keys)) {
    const v = typeof value === 'function' ? value(source) : source?.[value]
    if (v === undefined || v === null || v === '') continue
    if (typeof v === 'string') out[to] = v.slice(0, 200)
    else if (typeof v === 'number' || typeof v === 'boolean') out[to] = v
  }
  return out
}

// Google's two error shapes (google.rpc.Status details, and Compute's older errors[]) as one code:
// api_off (the API is not turned on in that project), scope (the sign-in's scope does not cover that
// API: see gcp-connect.mjs), forbidden (the person's roles), not_found, busy, gcp_failed.
export function errorCode(status, json) {
  const reasons = [...(json?.error?.details || []), ...(json?.error?.errors || [])].map((d) => d?.reason).filter(Boolean)
  if (reasons.some((x) => x === 'SERVICE_DISABLED' || x === 'accessNotConfigured')) return 'api_off'
  if (reasons.some((x) => x === 'ACCESS_TOKEN_SCOPE_INSUFFICIENT' || x === 'insufficientPermissions') || /insufficient authentication scopes/i.test(json?.error?.message || '')) return 'scope'
  if (status === 403) return 'forbidden'
  if (status === 404) return 'not_found'
  if (status === 429) return 'busy'
  return 'gcp_failed'
}

/** One run's reader: every call read-only, budgeted by pages, a 401 renewed once. */
function reader(ctx) {
  const bases = { ...GCP_BASES, ...(ctx.bases || {}) }
  const limits = { ...GCP_LIMITS, ...(ctx.limits || {}) }
  const hosts = Object.values(bases).map((base) => new URL(base).host)
  let calls = 0
  async function readOnlyGet(url, retried = false) {
    assertReadOnly('GET', url, hosts)
    if (ctx.signal?.aborted) throw new GcpError('stopped', 'The run was stopped.')
    const token = await ctx.token({ force: retried }).catch(() => null)
    if (!token) throw new GcpError('needs_sign_in', 'Connect Google Cloud again on the Integrations page.', 401)
    calls += 1
    let response
    try {
      response = await ctx.fetch(url, { method: 'GET', headers: { authorization: `Bearer ${token}`, accept: 'application/json' }, ...(ctx.signal && { signal: ctx.signal }) })
    } catch {
      throw new GcpError('gcp_unreachable', 'Couldn\'t reach Google Cloud. Try again in a minute.', 502)
    }
    if (response.status === 401 && !retried) return readOnlyGet(url, true)
    if (response.status === 401) throw new GcpError('needs_sign_in', 'Connect Google Cloud again on the Integrations page.', 401)
    let json = null
    try {
      json = await response.json()
    } catch {
      json = null
    }
    if (!response.ok) {
      throw new GcpError(errorCode(response.status, json), `Google Cloud answered ${response.status}`, response.status)
    }
    return json || {}
  }
  /** Every page of a listing (pageToken), until it ends, the page budget runs out or enough are in. */
  async function* pages(url, { tokenParam = 'pageToken', what }, capped) {
    let next = null
    for (let page = 0; page < limits.pages; page += 1) {
      const u = new URL(url)
      if (next) u.searchParams.set(tokenParam, next)
      const json = await readOnlyGet(u.toString())
      yield json
      next = typeof json.nextPageToken === 'string' && json.nextPageToken ? json.nextPageToken : null
      if (!next) return
    }
    if (next) capped.push({ what, limit: limits.pages, unit: 'pages' })
  }
  return { readOnlyGet, pages, bases, limits, calls: () => calls }
}

/** The ACTIVE projects the person can see: [{ projectId, name, number }]. */
export async function listProjects(ctx, { capped = [] } = {}) {
  const r = reader(ctx)
  const out = []
  for await (const page of r.pages(`${r.bases.resourcemanager}/v3/projects:search?pageSize=${Math.min(r.limits.pageSize, 500)}`, { what: 'projects' }, capped)) {
    for (const p of page.projects || []) {
      if (p?.state && p.state !== 'ACTIVE') continue
      if (!PROJECT_ID.test(p?.projectId || '')) continue
      if (out.length >= r.limits.projects) {
        capped.push({ what: 'projects', limit: r.limits.projects, unit: 'projects' })
        return out
      }
      out.push({ projectId: p.projectId, name: String(p.displayName || p.projectId).slice(0, 120), number: last(p.name) })
    }
  }
  return out
}

// ---- Cloud Asset Inventory -------------------------------------------------------------------------

const ASSET_ATTRS = {
  compute: { status: 'state', machineType: (a) => last(a.additionalAttributes?.machineType) },
  database: { status: 'state', version: (a) => a.additionalAttributes?.databaseVersion },
  cluster: { status: 'state' },
  nodePool: { status: 'state' },
  container: { status: 'state' },
  function: { status: 'state' },
  cache: { status: 'state' },
}
function fromAsset(a, project) {
  const kind = ASSET_KINDS[a?.assetType]
  if (!kind || typeof a.name !== 'string' || !a.name.startsWith('//')) return null
  const parent = typeof a.parentFullResourceName === 'string' && !/\/projects\/[^/]+$/.test(a.parentFullResourceName) && !a.parentFullResourceName.startsWith('//cloudresourcemanager') ? a.parentFullResourceName : null
  return {
    id: a.name,
    provider: GCP_PROVIDER_ID,
    kind,
    name: String(a.displayName || last(a.name)).slice(0, 200),
    region: regionOf(a.location),
    parentId: parent,
    attrs: { project, type: a.assetType, ...pick(a, ASSET_ATTRS[kind] || { status: 'state' }) },
  }
}
function assetEdges(a, edges) {
  const extra = a.additionalAttributes || {}
  const subnets = [].concat(extra.networkInterfaceSubnetworks || []).map((s) => fullName(s)).filter(Boolean)
  const networks = [].concat(extra.networkInterfaceNetworks || []).map((s) => fullName(s)).filter(Boolean)
  for (const to of subnets.length ? subnets : networks) edges.push({ from: a.name, to, kind: 'network' })
}

async function viaAssets(r, project, capped, room, keep) {
  const resources = []
  const edges = []
  const types = Object.keys(ASSET_KINDS).map((t) => `assetTypes=${encodeURIComponent(t)}`).join('&')
  const url = `${r.bases.cloudasset}/v1/projects/${project}:searchAllResources?${types}&pageSize=${Math.min(r.limits.pageSize, 500)}`
  for await (const page of r.pages(url, { what: `${project}: Cloud Asset Inventory` }, capped)) {
    for (const a of page.results || []) {
      const resource = fromAsset(a, project)
      if (!resource || !keep(resource)) continue
      if (resources.length >= room) return { resources, edges, full: true }
      resources.push(resource)
      assetEdges(a, edges)
    }
  }
  return { resources, edges, full: false }
}

// ---- Each service's own list call -------------------------------------------------------------------

// Each list: where it reads, how a page's items are found, and how one item becomes a resource.
// add(resource) returns false once the run is full; edge(from, to, kind) records a link.
const aggregated = (page, key) => Object.values(page.items || {}).flatMap((scope) => scope?.[key] || [])
export const LISTS = Object.freeze([
  {
    api: 'compute.instances',
    url: (b, p, n) => `${b.compute}/compute/v1/projects/${p}/aggregated/instances?maxResults=${n}`,
    items: (page) => aggregated(page, 'instances'),
    map(i, p, edge) {
      const id = fullName(i.selfLink)
      for (const nic of i.networkInterfaces || []) {
        const to = fullName(nic.subnetwork) || networkName(p, nic.network)
        if (to) edge(id, to, 'network')
      }
      return { id, kind: 'compute', name: i.name, region: regionOf(last(i.zone)), parentId: null, attrs: pick(i, { status: 'status', machineType: (x) => last(x.machineType), zone: (x) => last(x.zone) }) }
    },
  },
  {
    api: 'compute.networks',
    url: (b, p, n) => `${b.compute}/compute/v1/projects/${p}/global/networks?maxResults=${n}`,
    items: (page) => page.items || [],
    map: (i) => ({ id: fullName(i.selfLink), kind: 'network', name: i.name, region: 'global', parentId: null, attrs: pick(i, { autoSubnets: 'autoCreateSubnetworks', routingMode: (x) => x.routingConfig?.routingMode }) }),
  },
  {
    api: 'compute.subnetworks',
    url: (b, p, n) => `${b.compute}/compute/v1/projects/${p}/aggregated/subnetworks?maxResults=${n}`,
    items: (page) => aggregated(page, 'subnetworks'),
    map: (i) => ({ id: fullName(i.selfLink), kind: 'subnet', name: i.name, region: regionOf(last(i.region)), parentId: fullName(i.network), attrs: pick(i, { cidr: 'ipCidrRange', purpose: 'purpose' }) }),
  },
  {
    api: 'compute.firewalls',
    url: (b, p, n) => `${b.compute}/compute/v1/projects/${p}/global/firewalls?maxResults=${n}`,
    items: (page) => page.items || [],
    map(i, p, edge) {
      const id = fullName(i.selfLink)
      if (i.network) edge(id, fullName(i.network), 'protects')
      return { id, kind: 'firewall', name: i.name, region: 'global', parentId: null, attrs: pick(i, { direction: 'direction', priority: 'priority', disabled: 'disabled' }) }
    },
  },
  {
    api: 'compute.forwardingRules',
    url: (b, p, n) => `${b.compute}/compute/v1/projects/${p}/aggregated/forwardingRules?maxResults=${n}`,
    items: (page) => aggregated(page, 'forwardingRules'),
    map(i, p, edge) {
      const id = fullName(i.selfLink)
      const target = fullName(i.backendService) || fullName(i.target)
      if (target) edge(id, target, 'routes')
      const net = fullName(i.subnetwork) || (i.network && fullName(i.network))
      if (net) edge(id, net, 'network')
      return { id, kind: 'loadBalancer', name: i.name, region: regionOf(last(i.region) || 'global'), parentId: null, attrs: pick(i, { scheme: 'loadBalancingScheme', protocol: 'IPProtocol', ports: 'portRange' }) }
    },
  },
  {
    api: 'container.clusters',
    // GKE lists every cluster in one answer (no pages); node pools ride along.
    url: (b, p) => `${b.container}/v1/projects/${p}/locations/-/clusters`,
    items: (page) => page.clusters || [],
    map(c, p, edge, add) {
      const id = `//container.googleapis.com/projects/${p}/locations/${c.location}/clusters/${c.name}`
      const region = regionOf(c.location)
      const subnet = c.subnetwork ? `//compute.googleapis.com/projects/${p}/regions/${region}/subnetworks/${c.subnetwork}` : null
      edge(id, subnet || networkName(p, c.network || 'default'), 'network')
      const cluster = { id, kind: 'cluster', name: c.name, region, parentId: null, attrs: pick(c, { status: 'status', version: 'currentMasterVersion', nodes: 'currentNodeCount' }) }
      if (!add(cluster)) return null
      for (const pool of c.nodePools || []) {
        if (!add({ id: `${id}/nodePools/${pool.name}`, kind: 'nodePool', name: pool.name, region, parentId: id, attrs: pick(pool, { status: 'status', version: 'version', machineType: (x) => x.config?.machineType, nodes: 'initialNodeCount', autoscaling: (x) => x.autoscaling?.enabled }) })) return null
      }
      return null // already added
    },
    noPages: true,
  },
  {
    api: 'sqladmin.instances',
    url: (b, p, n) => `${b.sqladmin}/v1/projects/${p}/instances?maxResults=${n}`,
    items: (page) => page.items || [],
    map(i, p, edge) {
      const id = `//cloudsql.googleapis.com/projects/${p}/instances/${i.name}`
      const net = i.settings?.ipConfiguration?.privateNetwork
      if (net) edge(id, networkName(p, net), 'network')
      return { id, kind: 'database', name: i.name, region: regionOf(i.region), parentId: null, attrs: pick(i, { status: 'state', version: 'databaseVersion', tier: (x) => x.settings?.tier, availability: (x) => x.settings?.availabilityType }) }
    },
  },
  {
    api: 'storage.buckets',
    url: (b, p, n) => `${b.storage}/storage/v1/b?project=${p}&maxResults=${n}`,
    items: (page) => page.items || [],
    map: (i) => ({ id: `//storage.googleapis.com/${i.name}`, kind: 'bucket', name: i.name, region: regionOf(i.location), parentId: null, attrs: pick(i, { storageClass: 'storageClass', locationType: 'locationType' }) }),
  },
  {
    api: 'run.services',
    url: (b, p, n) => `${b.run}/v2/projects/${p}/locations/-/services?pageSize=${n}`,
    items: (page) => page.services || [],
    map(s, p, edge) {
      const id = fullName(s.name, 'run')
      for (const nic of s.template?.vpcAccess?.networkInterfaces || []) {
        const to = nic.subnetwork ? `//compute.googleapis.com/projects/${p}/regions/${regionOf(s.name.split('/')[3])}/subnetworks/${last(nic.subnetwork)}` : nic.network ? networkName(p, last(nic.network)) : null
        if (to) edge(id, to, 'network')
      }
      // Never the template's env, secrets, image digests or service account: name, ingress, generation.
      return { id, kind: 'container', name: last(s.name), region: regionOf(s.name.split('/')[3]), parentId: null, attrs: pick(s, { ingress: 'ingress', image: (x) => (x.template?.containers?.[0]?.image || '').replace(/@sha256:.*$/, '') || null }) }
    },
  },
  {
    api: 'dns.managedZones',
    url: (b, p, n) => `${b.dns}/dns/v1/projects/${p}/managedZones?maxResults=${n}`,
    items: (page) => page.managedZones || [],
    map(z, p, edge) {
      const id = `//dns.googleapis.com/projects/${p}/managedZones/${z.name}`
      for (const net of z.privateVisibilityConfig?.networks || []) if (net?.networkUrl) edge(id, fullName(net.networkUrl), 'network')
      return { id, kind: 'dns', name: z.dnsName || z.name, region: 'global', parentId: null, attrs: pick(z, { visibility: 'visibility' }) }
    },
  },
  {
    api: 'redis.instances',
    url: (b, p, n) => `${b.redis}/v1/projects/${p}/locations/-/instances?pageSize=${n}`,
    items: (page) => page.instances || [],
    map(i, p, edge) {
      const id = fullName(i.name, 'redis')
      if (i.authorizedNetwork) edge(id, networkName(p, i.authorizedNetwork), 'network')
      return { id, kind: 'cache', name: last(i.name), region: regionOf(i.name.split('/')[3]), parentId: null, attrs: pick(i, { status: 'state', tier: 'tier', version: 'redisVersion', sizeGb: 'memorySizeGb' }) }
    },
  },
  {
    api: 'pubsub.topics',
    url: (b, p, n) => `${b.pubsub}/v1/projects/${p}/topics?pageSize=${n}`,
    items: (page) => page.topics || [],
    map: (t) => ({ id: fullName(t.name, 'pubsub'), kind: 'queue', name: last(t.name), region: 'global', parentId: null, attrs: {} }),
  },
  {
    api: 'cloudfunctions.functions',
    url: (b, p, n) => `${b.cloudfunctions}/v2/projects/${p}/locations/-/functions?pageSize=${n}`,
    items: (page) => page.functions || [],
    // Never serviceConfig's environment variables or secrets: name, state, runtime.
    map: (f) => ({ id: fullName(f.name, 'cloudfunctions'), kind: 'function', name: last(f.name), region: regionOf(f.name.split('/')[3]), parentId: null, attrs: pick(f, { status: 'state', runtime: (x) => x.buildConfig?.runtime, environment: 'environment' }) }),
  },
])

async function viaLists(r, project, capped, skipped, room, keep) {
  const resources = []
  const edges = []
  let full = false
  const add = (resource) => {
    if (!resource?.id || !keep(resource)) return true
    if (resources.length >= room) {
      full = true
      return false
    }
    resources.push({ id: resource.id, provider: GCP_PROVIDER_ID, kind: resource.kind, name: String(resource.name || last(resource.id)).slice(0, 200), region: resource.region, parentId: resource.parentId || null, attrs: { project, ...resource.attrs } })
    return true
  }
  const edge = (from, to, kind) => {
    if (from && to) edges.push({ from, to, kind })
  }
  for (const list of LISTS) {
    if (full) break
    try {
      const url = list.url(r.bases, project, Math.min(r.limits.pageSize, 500))
      const source = list.noPages ? [await r.readOnlyGet(url)] : r.pages(url, { what: `${project}: ${list.api}` }, capped)
      for await (const page of source) {
        for (const item of list.items(page)) {
          const resource = list.map(item, project, edge, add)
          if (resource && !add(resource)) break
          if (full) break
        }
        if (full) break
      }
    } catch (error) {
      if (error?.code === 'needs_sign_in' || error?.code === 'stopped') throw error
      skipped.push({ project, api: list.api, reason: error?.code || 'gcp_failed' })
    }
  }
  return { resources, edges, full }
}

/**
 * The inventory of the projects the person can see (or the ones named), in the regions named (all
 * when none are). Global and multi-region resources (networks, firewalls, buckets, DNS) always stay.
 */
export async function inventory(ctx, { regions = [], projects = null } = {}) {
  const r = reader(ctx)
  const capped = []
  const skipped = []
  const source = {}
  const named = Array.isArray(projects) ? projects.map((p) => (typeof p === 'string' ? p : p?.projectId)).filter((p) => PROJECT_ID.test(p || '')) : null
  const ids = named ? named.slice(0, r.limits.projects) : (await listProjects(ctx, { capped })).map((p) => p.projectId)
  if (named && named.length > r.limits.projects) capped.push({ what: 'projects', limit: r.limits.projects, unit: 'projects' })
  const wanted = new Set((regions || []).map((x) => String(x).toLowerCase()))
  const inRegion = (res) => !wanted.size || wanted.has(res.region) || !/\d$/.test(res.region || 'global')
  const resources = []
  const edges = []
  let full = false
  for (const project of ids) {
    if (full) break
    const room = r.limits.resources - resources.length
    let got
    try {
      got = await viaAssets(r, project, capped, room, inRegion)
      source[project] = 'asset'
    } catch (error) {
      if (error?.code === 'needs_sign_in' || error?.code === 'stopped') throw error
      skipped.push({ project, api: 'cloudasset.searchAllResources', reason: error?.code || 'gcp_failed' })
      got = await viaLists(r, project, capped, skipped, room, inRegion)
      source[project] = 'lists'
    }
    resources.push(...got.resources)
    edges.push(...got.edges)
    if (got.full) full = true
  }
  if (full) capped.push({ what: 'resources', limit: r.limits.resources, unit: 'resources' })
  // Edges only between resources that landed; each once.
  const have = new Set(resources.map((x) => x.id))
  const seen = new Set()
  const kept = edges.filter((e) => {
    const key = `${e.from}\n${e.to}\n${e.kind}`
    if (!have.has(e.from) || !have.has(e.to) || e.from === e.to || seen.has(key)) return false
    seen.add(key)
    return true
  })
  for (const res of resources) if (res.parentId && !have.has(res.parentId)) res.parentId = null
  return { resources, edges: kept, projects: ids, source, capped, skipped, calls: r.calls() }
}

export const gcpProvider = Object.freeze({
  id: GCP_PROVIDER_ID,
  name: 'Google Cloud',
  connect: Object.freeze({
    kind: 'oauth',
    scopes: Object.freeze([CLOUD_READONLY_SCOPE]),
    help: 'Click Connect, pick your Google account and allow read-only access to Google Cloud. Slatebox sees only the projects and resources your own Google Cloud roles let you see, and never changes anything.',
  }),
  card: GCP_CARD,
  inventory,
  listProjects,
})
export default gcpProvider
