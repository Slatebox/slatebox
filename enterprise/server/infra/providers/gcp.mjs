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
// POST, to Google's token endpoint) lives apart in ../cloud-connect.mjs.
//
// Scopes: read-only ones and nothing else (docs/infra-gcp.md has the owner's steps). Each API's lists
// take a read-only scope of their own, and those are what is asked for: GCP_NARROW_READ_SCOPES. Google's
// pages disagree about one of them. The projects:search page (updated 2025-06-11) takes
// cloudplatformprojects.readonly; Resource Manager's own API description
// (cloudresourcemanager.googleapis.com/$discovery/rest?version=v3, revision 20261210) and Google's list of
// scopes (updated 2026-09-14) name only the broader cloud-platform.read-only for it. So that broader one
// (CLOUD_READONLY_SCOPE) stands in for projects, buckets and DNS where Google turns the narrow one down
// (askScopes; all read 2026-12-22). Cloud Asset Inventory, Cloud SQL Admin, Pub/Sub and Cloud Functions
// have no read-only scope at all, so a person's sign-in never reads them (a write scope is never asked
// for): they are named as not read, and drift never calls one of them missing. What a person sees is still
// bounded by their own IAM roles on each project: Viewer (roles/viewer) covers every list below.
//
// How a project is read, per project:
//   1. Cloud Asset Inventory, GET cloudasset.googleapis.com/v1/projects/{id}:searchAllResources
//      (the asset types in ASSET_KINDS, 500 a page). One search covers every service below and GKE's
//      Kubernetes objects (namespaces, workloads, services, ingresses).
//   2. When that API is off for the project or the person may not use it (403, 404), each service's own
//      list call instead (LISTS): Compute (instances, networks, subnetworks, firewalls, forwarding
//      rules), GKE (clusters with their node pools), Cloud SQL, Cloud Storage, Cloud Run, Cloud DNS,
//      Memorystore for Redis, Pub/Sub and Cloud Functions. A list whose API is off is skipped and
//      named in `skipped` with its reason (api_off, scope, forbidden) and the kinds it would have
//      shown; the rest still land.
// Every region at once ("-") is asked only of the APIs whose reference takes it: GKE, Memorystore and Cloud
// Functions. Cloud Run refuses it ("cannot be the "-" wildcard", run v2 services.list, updated 2026-02-10),
// and Google has no call that names the regions a project uses, so Cloud Run is read region by region: the
// ones picked, or every one Google lists for the project (GET run.googleapis.com/v1/projects/{id}/locations),
// at most GCP_LIMITS.runRegions a project and GCP_LIMITS.regionReads a run.
// An answer that says some region or zone could not be reached (`unreachable`, `unreachables`,
// `missingZones`, Cloud SQL's warnings) is named in `skipped` too, with its kinds and those regions: what
// it left out is not gone. One kind not fully read never makes the rest of the run doubtful.
// ctx.scopes (what the person allowed) decides which of these are asked at all: a list none of them
// covers is not called, and is named in `skipped` once.
// Projects come from Resource Manager (GET cloudresourcemanager.googleapis.com/v3/projects:search),
// ACTIVE ones only, unless the caller names them.
//
// Bounded: at most GCP_LIMITS.resources resources a run (2000), GCP_LIMITS.projects projects (50) and
// GCP_LIMITS.pages pages per listing (40). Whatever was cut short is named in `capped`, so the slate
// can say "showing 2000 of more" instead of pretending it saw everything; where only some kinds were cut
// short, the entry names them (`onlyKinds`).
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
//   scopes?                        the scopes the sign-in holds; without them every list is tried
//   signal?                        an AbortSignal: a stopped run stops between pages
// }
// inventory(ctx, { regions, projects }) -> { resources, edges, projects, source, capped, skipped, notes }
//   resources: [{ id, provider: 'gcp', kind, name, region, parentId, attrs }]
//   edges:     [{ from, to, kind }]  kind: 'network' (sits in a network or subnet), 'protects'
//              (a firewall guards a network), 'routes' (a load balancer sends to its target)
//   id is Google's full resource name (//compute.googleapis.com/projects/p/zones/z/instances/n), the
//   same name Cloud Asset Inventory uses, so a resource keeps its id between runs.

export const GCP_PROVIDER_ID = 'gcp'
export const CLOUD_READONLY_SCOPE = 'https://www.googleapis.com/auth/cloud-platform.read-only'

// The read-only scope each API's lists take, the narrowest there is.
export const GCP_NARROW_READ_SCOPES = Object.freeze({
  resourcemanager: 'https://www.googleapis.com/auth/cloudplatformprojects.readonly',
  compute: 'https://www.googleapis.com/auth/compute.readonly',
  container: 'https://www.googleapis.com/auth/container.read-only',
  run: 'https://www.googleapis.com/auth/run.readonly',
  storage: 'https://www.googleapis.com/auth/devstorage.read_only',
  dns: 'https://www.googleapis.com/auth/ndev.clouddns.readonly',
  redis: 'https://www.googleapis.com/auth/redis.read-only',
})
// What the broader read-only scope can stand in for (each of the three pages names it too).
const BROAD_FOR = Object.freeze(['resourcemanager', 'storage', 'dns'])
/** Every scope Slatebox may ever hold for Google Cloud, all read-only. */
export const GCP_READ_SCOPES = Object.freeze([CLOUD_READONLY_SCOPE, ...Object.values(GCP_NARROW_READ_SCOPES)])
// The scopes each API's lists take, any one of them (none: Google has no read-only one, so a sign-in never reads it).
export const API_SCOPES = Object.freeze({
  ...Object.fromEntries(Object.entries(GCP_NARROW_READ_SCOPES).map(([api, scope]) => [api, Object.freeze([scope, ...(BROAD_FOR.includes(api) ? [CLOUD_READONLY_SCOPE] : [])])])),
  cloudasset: Object.freeze([]), sqladmin: Object.freeze([]), pubsub: Object.freeze([]), cloudfunctions: Object.freeze([]),
})
// What each API's lists draw, in words (a scope left unticked is said with them).
const AREA_WORDS = Object.freeze({
  compute: 'virtual machines and networks', container: 'GKE clusters', run: 'Cloud Run services',
  storage: 'Cloud Storage buckets', dns: 'Cloud DNS zones', redis: 'Memorystore',
})
const covered = (scopes, api) => !Array.isArray(scopes) || (API_SCOPES[api.split('.')[0]] || []).some((scope) => scopes.includes(scope))
/** Whether a sign-in holding these scopes can list the person's projects: without that there is nothing to pick. */
export const listsProjects = (scopes) => Array.isArray(scopes) && covered(scopes, 'resourcemanager.projects')
/**
 * What to ask Google for, of the scopes Google verified for this Slatebox. The narrow ones; the broader
 * read-only one only while one of the three it stands in for is not verified, and then in their place.
 */
export function askScopes(verified = []) {
  const has = (scope) => verified.includes(scope)
  const broad = has(CLOUD_READONLY_SCOPE) && !BROAD_FOR.every((api) => has(GCP_NARROW_READ_SCOPES[api]))
  return [...(broad ? [CLOUD_READONLY_SCOPE] : []), ...Object.entries(GCP_NARROW_READ_SCOPES).filter(([api, scope]) => has(scope) && !(broad && BROAD_FOR.includes(api))).map(([, scope]) => scope)]
}
/** What was asked for and not allowed, in words: areas `asked` would have read and `held` does not. */
export const leftOut = (asked, held) => Object.keys(AREA_WORDS).filter((api) => covered(asked, api) && !covered(held, api)).map((api) => AREA_WORDS[api])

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
// runRegions: Google listed 43 Cloud Run regions on 2026-12-18; each region answers 3,000 reads a minute a project.
export const GCP_LIMITS = Object.freeze({ resources: 2000, projects: 50, pages: 40, pageSize: 500, runRegions: 60, regionReads: 1500, regionsAtOnce: 8 })
// Google's own list of Cloud Run regions (docs.cloud.google.com/run/docs/locations, updated 2026-12-18): read
// only where Google does not list a project's regions itself. A region added since is then said to be not read.
export const RUN_REGIONS = Object.freeze({
  asOf: '2026-12-18',
  regions: Object.freeze(('africa-south1 asia-east1 asia-east2 asia-northeast1 asia-northeast2 asia-northeast3 asia-south1 asia-south2 asia-southeast1 asia-southeast2 asia-southeast3 australia-southeast1 australia-southeast2 '
    + 'europe-central2 europe-north1 europe-north2 europe-southwest1 europe-west1 europe-west10 europe-west12 europe-west2 europe-west3 europe-west4 europe-west6 europe-west8 europe-west9 me-central1 me-central2 me-west1 '
    + 'northamerica-northeast1 northamerica-northeast2 northamerica-south1 southamerica-east1 southamerica-west1 us-central1 us-east1 us-east4 us-east5 us-south1 us-west1 us-west2 us-west3 us-west4').split(' ')),
})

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
    'GKE clusters and node pools, and Cloud Run services',
    'Cloud Storage buckets, Cloud DNS zones and Memorystore',
  ]),
  never: 'Slatebox only reads. It never creates, changes or deletes anything in Google Cloud, never opens your files or databases, and never keeps secrets or settings values.',
  lands: 'Draws your Google Cloud setup on the architecture slate and marks what changed since the last look.',
  connect: Object.freeze([
    'Click Connect.',
    'Pick your Google account and leave every box ticked: each one only lets Slatebox look.',
    'Pick the projects to draw. You see only what your own Google Cloud roles let you see. Google has no read-only permission for Cloud SQL, Pub/Sub or Cloud Functions, so they are not drawn.',
  ]),
  signIn: 'google',
  scopes: Object.freeze(Object.values(GCP_NARROW_READ_SCOPES)),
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
// API: docs/infra-gcp.md), forbidden (the person's roles), not_found, busy, gcp_failed.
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
    if (!token) throw new GcpError('needs_sign_in', 'Connect Google Cloud again in the recipe\'s settings.', 401)
    calls += 1
    let response
    try {
      response = await ctx.fetch(url, { method: 'GET', headers: { authorization: `Bearer ${token}`, accept: 'application/json' }, ...(ctx.signal && { signal: ctx.signal }) })
    } catch {
      throw new GcpError('gcp_unreachable', 'Couldn\'t reach Google Cloud. Try again in a minute.', 502)
    }
    if (response.status === 401 && !retried) return readOnlyGet(url, true)
    if (response.status === 401) throw new GcpError('needs_sign_in', 'Connect Google Cloud again in the recipe\'s settings.', 401)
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
  async function* pages(url, { tokenParam = 'pageToken', what, onlyKinds = null }, capped) {
    let next = null
    for (let page = 0; page < limits.pages; page += 1) {
      const u = new URL(url)
      if (next) u.searchParams.set(tokenParam, next)
      const json = await readOnlyGet(u.toString())
      yield json
      next = typeof json.nextPageToken === 'string' && json.nextPageToken ? json.nextPageToken : null
      if (!next) return
    }
    if (next) capped.push({ what, limit: limits.pages, unit: 'pages', ...(onlyKinds && { onlyKinds: [...onlyKinds] }) })
  }
  return { readOnlyGet, pages, bases, limits, regionReads: 0, calls: () => calls }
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
// words: what it lists, said when it could not be read. missed(page): the regions, zones or things an answer
// itself says it left out. Compute and Storage answer without them only when asked to (returnPartialSuccess);
// else one zone that is down fails the whole list.
const aggregated = (page, key) => Object.values(page.items || {}).flatMap((scope) => scope?.[key] || [])
const strings = (value) => (Array.isArray(value) ? value.filter((x) => typeof x === 'string' && x) : [])
// Compute: `unreachables`, or a zone whose own warning says so (UNREACHABLE)
const zonesMissed = (page) => [...strings(page.unreachables), ...Object.entries(page.items || {}).filter(([, scope]) => scope?.warning?.code === 'UNREACHABLE').map(([name]) => name), ...(page.warning?.code === 'UNREACHABLE' && !page.unreachables?.length ? ['some zones'] : [])]
const locationsMissed = (page) => strings(page.unreachable)
// Memorystore puts a stand-in named "-" where a region did not answer
const isStandIn = (i) => last(i?.name) === '-'
export const LISTS = Object.freeze([
  {
    api: 'compute.instances',
    words: 'virtual machines',
    kinds: ['compute'],
    url: (b, p, n) => `${b.compute}/compute/v1/projects/${p}/aggregated/instances?maxResults=${n}&returnPartialSuccess=true`,
    missed: zonesMissed,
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
    words: 'networks',
    kinds: ['network'],
    url: (b, p, n) => `${b.compute}/compute/v1/projects/${p}/global/networks?maxResults=${n}`,
    items: (page) => page.items || [],
    map: (i) => ({ id: fullName(i.selfLink), kind: 'network', name: i.name, region: 'global', parentId: null, attrs: pick(i, { autoSubnets: 'autoCreateSubnetworks', routingMode: (x) => x.routingConfig?.routingMode }) }),
  },
  {
    api: 'compute.subnetworks',
    words: 'subnets',
    kinds: ['subnet'],
    url: (b, p, n) => `${b.compute}/compute/v1/projects/${p}/aggregated/subnetworks?maxResults=${n}&returnPartialSuccess=true`,
    missed: zonesMissed,
    items: (page) => aggregated(page, 'subnetworks'),
    map: (i) => ({ id: fullName(i.selfLink), kind: 'subnet', name: i.name, region: regionOf(last(i.region)), parentId: fullName(i.network), attrs: pick(i, { cidr: 'ipCidrRange', purpose: 'purpose' }) }),
  },
  {
    api: 'compute.firewalls',
    words: 'firewall rules',
    kinds: ['firewall'],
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
    words: 'load balancers',
    kinds: ['loadBalancer'],
    url: (b, p, n) => `${b.compute}/compute/v1/projects/${p}/aggregated/forwardingRules?maxResults=${n}&returnPartialSuccess=true`,
    missed: zonesMissed,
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
    words: 'GKE clusters',
    kinds: ['cluster', 'nodePool'],
    // GKE lists every cluster in one answer (no pages); node pools ride along.
    url: (b, p) => `${b.container}/v1/projects/${p}/locations/-/clusters`,
    items: (page) => page.clusters || [],
    missed: (page) => strings(page.missingZones),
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
    words: 'Cloud SQL databases',
    kinds: ['database'],
    url: (b, p, n) => `${b.sqladmin}/v1/projects/${p}/instances?maxResults=${n}`,
    missed: (page) => (page.warnings || []).filter((w) => w?.code === 'REGION_UNREACHABLE' || w?.code === 'MAX_RESULTS_EXCEEDS_LIMIT').map((w) => String(w.region || 'some regions')),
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
    words: 'Cloud Storage buckets',
    kinds: ['bucket'],
    url: (b, p, n) => `${b.storage}/storage/v1/b?project=${p}&maxResults=${n}&returnPartialSuccess=true`,
    // bucket names, not regions
    missed: (page) => strings(page.unreachable).map(() => 'some buckets'),
    items: (page) => page.items || [],
    map: (i) => ({ id: `//storage.googleapis.com/${i.name}`, kind: 'bucket', name: i.name, region: regionOf(i.location), parentId: null, attrs: pick(i, { storageClass: 'storageClass', locationType: 'locationType' }) }),
  },
  {
    api: 'run.services',
    words: 'Cloud Run services',
    kinds: ['container'],
    // one region at a time: Google refuses "-" here
    regional: true,
    locations: (b, p) => `${b.run}/v1/projects/${p}/locations?pageSize=100`,
    url: (b, p, n, region) => `${b.run}/v2/projects/${p}/locations/${region}/services?pageSize=${n}`,
    missed: locationsMissed,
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
    words: 'Cloud DNS zones',
    kinds: ['dns'],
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
    words: 'Memorystore',
    kinds: ['cache'],
    url: (b, p, n) => `${b.redis}/v1/projects/${p}/locations/-/instances?pageSize=${n}`,
    items: (page) => (page.instances || []).filter((i) => !isStandIn(i)),
    missed: (page) => [...locationsMissed(page), ...(page.instances || []).filter(isStandIn).map((i) => String(i.name).split('/')[3])],
    map(i, p, edge) {
      const id = fullName(i.name, 'redis')
      if (i.authorizedNetwork) edge(id, networkName(p, i.authorizedNetwork), 'network')
      return { id, kind: 'cache', name: last(i.name), region: regionOf(i.name.split('/')[3]), parentId: null, attrs: pick(i, { status: 'state', tier: 'tier', version: 'redisVersion', sizeGb: 'memorySizeGb' }) }
    },
  },
  {
    api: 'pubsub.topics',
    words: 'Pub/Sub topics',
    kinds: ['queue'],
    url: (b, p, n) => `${b.pubsub}/v1/projects/${p}/topics?pageSize=${n}`,
    items: (page) => page.topics || [],
    map: (t) => ({ id: fullName(t.name, 'pubsub'), kind: 'queue', name: last(t.name), region: 'global', parentId: null, attrs: {} }),
  },
  {
    api: 'cloudfunctions.functions',
    words: 'Cloud Functions',
    kinds: ['function'],
    url: (b, p, n) => `${b.cloudfunctions}/v2/projects/${p}/locations/-/functions?pageSize=${n}`,
    items: (page) => page.functions || [],
    missed: locationsMissed,
    // Never serviceConfig's environment variables or secrets: name, state, runtime.
    map: (f) => ({ id: fullName(f.name, 'cloudfunctions'), kind: 'function', name: last(f.name), region: regionOf(f.name.split('/')[3]), parentId: null, attrs: pick(f, { status: 'state', runtime: (x) => x.buildConfig?.runtime, environment: 'environment' }) }),
  },
])

const REGION = /^[a-z]+-[a-z]+\d+$/
// Refusals that read the same in every region: one is enough.
const SAME_EVERYWHERE = new Set(['api_off', 'scope', 'forbidden'])
const stops = (error) => error?.code === 'needs_sign_in' || error?.code === 'stopped'

/**
 * A list Google answers only one region at a time: the regions to read (the ones picked, or every one Google
 * lists for the project), read a few at once, every page of each. → { answers: [pages of one region],
 * unread: [regions], reason, listed (false: Google did not list the regions, its published list was read) }
 */
async function byRegion(r, list, project, wanted, capped) {
  let regions = []
  let listed = true
  try {
    for await (const page of r.pages(list.locations(r.bases, project), { what: `${project}: ${list.api} regions`, onlyKinds: list.kinds }, capped)) {
      for (const l of page.locations || []) if (REGION.test(l?.locationId || '')) regions.push(l.locationId)
    }
  } catch (error) {
    if (stops(error) || error?.code === 'api_off') throw error
    listed = false
    regions = [...RUN_REGIONS.regions, ...[...wanted].filter((x) => REGION.test(x) && !RUN_REGIONS.regions.includes(x))]
  }
  regions = [...new Set(regions)].sort().filter((x) => !wanted.size || wanted.has(x))
  const max = Math.min(r.limits.runRegions, Math.max(0, r.limits.regionReads - r.regionReads))
  if (regions.length > max) capped.push({ what: `${project}: ${list.api}`, limit: max, unit: 'regions', onlyKinds: [...list.kinds] })
  regions = regions.slice(0, max)
  r.regionReads += regions.length
  const answers = []
  const unread = []
  let reason = null
  const one = async (region) => {
    const pages = []
    try {
      for await (const page of r.pages(list.url(r.bases, project, Math.min(r.limits.pageSize, 500), region), { what: `${project}: ${list.api} in ${region}`, onlyKinds: list.kinds }, capped)) pages.push(page)
    } catch (error) {
      if (stops(error)) throw error
      // the pages that came before it still count
      return { region, pages, error }
    }
    return { region, pages }
  }
  // The first on its own: an API that is off, or a role that may not look, answers for them all.
  for (let at = 0; at < regions.length;) {
    const batch = regions.slice(at, at + (at === 0 ? 1 : r.limits.regionsAtOnce))
    at += batch.length
    for (const got of await Promise.all(batch.map(one))) {
      if (got.pages.length) answers.push(got.pages)
      if (!got.error) continue
      if (!answers.length && SAME_EVERYWHERE.has(got.error.code)) throw got.error
      unread.push(got.region)
      reason = reason || got.error.code || 'gcp_failed'
    }
    // Google is not answering for this just now: the rest is not asked.
    if (unread.length > 5) {
      unread.push(...regions.slice(at))
      break
    }
  }
  return { answers, unread, reason, listed }
}

async function viaLists(r, project, lists, capped, skipped, room, keep, wanted) {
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
  // A region that was not asked for is not missed.
  const asked = (place) => !wanted.size || !REGION.test(regionOf(last(place))) || wanted.has(regionOf(last(place)))
  for (const list of lists) {
    if (full) break
    const missed = new Set()
    const take = (page) => {
      for (const place of list.missed?.(page) || []) if (asked(place)) missed.add(REGION.test(regionOf(last(place))) ? regionOf(last(place)) : place)
      for (const item of list.items(page)) {
        const resource = list.map(item, project, edge, add)
        if (resource) add(resource)
        if (full) return
      }
    }
    try {
      if (list.regional) {
        const { answers, unread, reason, listed } = await byRegion(r, list, project, wanted, capped)
        for (const page of answers.flat()) if (!full) take(page)
        if (unread.length) skipped.push({ project, api: list.api, reason, kinds: [...list.kinds], regions: unread })
        if (!listed) skipped.push({ project, api: list.api, reason: 'regions_not_listed', kinds: [...list.kinds] })
      } else {
        const url = list.url(r.bases, project, Math.min(r.limits.pageSize, 500))
        const source = list.noPages ? [await r.readOnlyGet(url)] : r.pages(url, { what: `${project}: ${list.api}`, onlyKinds: list.kinds }, capped)
        for await (const page of source) {
          take(page)
          if (full) break
        }
      }
    } catch (error) {
      if (stops(error)) throw error
      skipped.push({ project, api: list.api, reason: error?.code || 'gcp_failed', kinds: [...list.kinds] })
    }
    if (missed.size) skipped.push({ project, api: list.api, reason: 'unreachable', kinds: [...list.kinds], regions: [...missed].sort() })
  }
  return { resources, edges, full }
}

// What this run could not read, by name, in one sentence. An API that is off has nothing to show, and a scope
// that was never asked for is said when connecting, so neither is repeated here.
function notReadWords(skipped, capped) {
  const said = new Map()
  const say = (api, project, regions) => {
    const words = LISTS.find((list) => list.api === api)?.words
    if (!words) return
    if (!said.has(words)) said.set(words, new Set())
    said.get(words).add(`${regions?.length ? `${regions.slice(0, 4).join(', ')}${regions.length > 4 ? ` and ${regions.length - 4} more` : ''} in ` : ''}${project}`)
  }
  for (const x of skipped) if (x.project && x.reason !== 'api_off' && x.reason !== 'regions_not_listed') say(x.api, x.project, x.regions)
  for (const c of capped) if (c.onlyKinds) say(c.what.split(': ')[1]?.split(' ')[0], c.what.split(': ')[0])
  if (!said.size) return null
  const parts = [...said].map(([words, where]) => `${words} (${[...where].slice(0, 3).join('; ')}${where.size > 3 ? `; and ${where.size - 3} more projects` : ''})`)
  return `Not fully read this time, so none of these is called missing: ${parts.join(', ')}.`
}

/**
 * The inventory of the projects the person can see (or the ones named), in the regions named (all
 * when none are). Global and multi-region resources (networks, firewalls, buckets, DNS) always stay.
 */
export async function inventory(ctx, { regions = [], projects = null } = {}) {
  const r = reader(ctx)
  const capped = []
  const skipped = []
  const notes = []
  const source = {}
  // Only what the sign-in's scopes cover is asked for; the rest is named once, with what it would have shown.
  const searchable = covered(ctx.scopes, 'cloudasset.searchAllResources')
  const lists = LISTS.filter((list) => covered(ctx.scopes, list.api))
  for (const list of LISTS) if (!lists.includes(list)) skipped.push({ project: null, api: list.api, reason: 'scope', kinds: [...list.kinds] })
  const unticked = Array.isArray(ctx.scopes) ? leftOut(GCP_READ_SCOPES, ctx.scopes) : []
  if (unticked.length) notes.push(`Not read, because their boxes were left unticked at Google: ${unticked.join(', ')}. Connect Google Cloud again to add them.`)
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
    let got = null
    if (searchable) {
      try {
        got = await viaAssets(r, project, capped, room, inRegion)
        source[project] = 'asset'
      } catch (error) {
        if (error?.code === 'needs_sign_in' || error?.code === 'stopped') throw error
        // the lists below show the rest; only the search shows what runs inside GKE
        skipped.push({ project, api: 'cloudasset.searchAllResources', reason: error?.code || 'gcp_failed', kinds: ['namespace', 'workload', 'service', 'ingress'] })
      }
    }
    if (!got) {
      got = await viaLists(r, project, lists, capped, skipped, room, inRegion, wanted)
      source[project] = 'lists'
    }
    resources.push(...got.resources)
    edges.push(...got.edges)
    if (got.full) full = true
  }
  const notRead = notReadWords(skipped, capped)
  if (notRead) notes.push(notRead)
  if (skipped.some((x) => x.reason === 'regions_not_listed')) notes.push(`Google did not list its Cloud Run regions, so Slatebox read the ones Google had published on ${RUN_REGIONS.asOf}. A service in a newer region is not shown.`)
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
  return { resources, edges: kept, projects: ids, source, capped, skipped, notes, calls: r.calls() }
}

export const gcpProvider = Object.freeze({
  id: GCP_PROVIDER_ID,
  name: 'Google Cloud',
  connect: Object.freeze({
    kind: 'oauth',
    scopes: Object.freeze(Object.values(GCP_NARROW_READ_SCOPES)),
    help: 'Click Connect, pick your Google account and allow read-only access to Google Cloud. Slatebox sees only the projects and resources your own Google Cloud roles let you see, and never changes anything.',
  }),
  card: GCP_CARD,
  inventory,
  listProjects,
})
export default gcpProvider
