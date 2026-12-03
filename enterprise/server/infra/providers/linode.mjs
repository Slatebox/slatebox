// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The Linode (Akamai Cloud) infrastructure provider for Living architecture: what runs in a
// person's Linode account, read through the Linode API v4 (https://api.linode.com/v4) and turned
// into resources and edges for the infrastructure slate.
//
// READ-ONLY BY DESIGN. Every request goes through get(), which sends GET and nothing else, and only
// to a path in READ_PATHS (list and describe endpoints). Nothing here can create, change, reboot,
// resize or delete anything, whatever the token allows; scripts/infra-linode.test.mjs proves it.
//
// Connect: a personal access token the person makes in Cloud Manager with Read Only on the eight
// areas below and No Access on everything else. It is kept sealed in the sign-in vault; the runner
// hands this module ctx.token(), which opens it for one run. The token is sent only to
// api.linode.com (the address is fixed here, never taken from input) and never appears in a
// result, an error message or a log line.
//
// Pages: Linode answers { data, page, pages, results } and takes page_size up to 500. Each list is
// read page by page, at most LIMITS.pages pages a list and LIMITS.calls requests a run; a run keeps
// at most LIMITS.resources resources. Whatever was cut is named in `capped`, and an area the token
// cannot read (403) is named in `skipped`, so the slate can say what it does not show.
//
// Edges: a cluster contains its node pools, a pool its nodes, a VPC its subnets, a subnet the
// Linodes and databases on it; a firewall protects the Linodes and NodeBalancers it is attached to;
// a NodeBalancer routes to the Linodes behind it (matched by private address); a domain's A and
// AAAA records resolve to Linodes and NodeBalancers; a cluster manages the NodeBalancers it made.

export const LINODE_API = 'https://api.linode.com/v4'
export const LIMITS = Object.freeze({ resources: 2000, pages: 20, pageSize: 500, calls: 300, timeoutMs: 15000, recordPages: 2 })

// Everything this module may ask Linode for. List and describe endpoints only.
export const READ_PATHS = Object.freeze([
  /^\/linode\/instances$/,
  /^\/lke\/clusters$/,
  /^\/lke\/clusters\/\d+\/pools$/,
  /^\/nodebalancers$/,
  /^\/nodebalancers\/\d+\/configs$/,
  /^\/nodebalancers\/\d+\/configs\/\d+\/nodes$/,
  /^\/vpcs$/,
  /^\/networking\/firewalls$/,
  /^\/domains$/,
  /^\/domains\/\d+\/records$/,
  /^\/databases\/instances$/,
  /^\/object-storage\/buckets$/,
])

// Linode's token scopes: read_only on each area this reads, nothing else.
export const SCOPES = Object.freeze([
  'linodes:read_only', 'lke:read_only', 'nodebalancers:read_only', 'vpc:read_only',
  'domains:read_only', 'firewall:read_only', 'databases:read_only', 'object_storage:read_only',
])

const TOKEN_PAGE = 'https://cloud.linode.com/profile/tokens'
const TOKEN_DOCS = 'https://techdocs.akamai.com/cloud-computing/docs/manage-personal-access-tokens'
const API_DOCS = 'https://techdocs.akamai.com/linode-api/reference/api'

export const connect = Object.freeze({
  kind: 'token',
  scopes: SCOPES,
  help: Object.freeze({
    steps: Object.freeze([
      'In Cloud Manager, open your profile and choose API Tokens, then Create a Personal Access Token.',
      'Name it "Slatebox", pick an expiry, and set Linodes, Kubernetes, NodeBalancers, VPCs, Domains, Firewalls, Databases and Object Storage to Read Only. Leave everything else at No Access.',
      'Copy the token and paste it into Slatebox. It is kept sealed and only ever sent to Linode.',
    ]),
    links: Object.freeze([
      Object.freeze({ label: 'Linode: API tokens', href: TOKEN_PAGE }),
      Object.freeze({ label: 'Linode: managing personal access tokens', href: TOKEN_DOCS }),
    ]),
    revoke: 'Revoke the token under API Tokens in Cloud Manager at any time; Slatebox then stops reading.',
  }),
})

// The gallery-style card for the infrastructure connect step.
export const card = Object.freeze({
  id: 'linode',
  group: 'infrastructure',
  name: 'Linode',
  vendor: 'Akamai Cloud',
  job: 'Cloud infrastructure',
  lands: 'Draws what runs in your Linode account: Linodes, Kubernetes clusters and node pools, NodeBalancers, VPCs and subnets, firewalls, domains, managed databases and Object Storage buckets, and how they connect.',
  reads: Object.freeze(['Linodes', 'Kubernetes (LKE) clusters and node pools', 'NodeBalancers', 'VPCs and subnets', 'Cloud Firewalls', 'Domains and DNS records', 'Managed databases', 'Object Storage buckets']),
  never: 'Read only: Slatebox never creates, changes or deletes anything in your account.',
  try: 'Draw our Linode setup in us-east',
  signIn: 'token',
  keyHint: 'A personal access token with Read Only on the areas listed',
  keyLinks: connect.help.links,
  accessLinks: Object.freeze([Object.freeze({ label: 'Linode: API tokens', href: TOKEN_PAGE })]),
  docs: API_DOCS,
  cost: 'Uses your Linode account (reading is free)',
})

export class LinodeError extends Error {
  constructor(code, status, message, extra = {}) {
    super(message || `Linode answered ${code}`)
    this.name = 'LinodeError'
    this.code = code
    this.status = status
    Object.assign(this, extra)
  }
}

export function assertReadOnly(method, path) {
  if (method !== 'GET') throw new LinodeError('not_read_only', 0, `Refused ${method}: the Linode provider only reads`)
  if (!READ_PATHS.some((re) => re.test(path))) throw new LinodeError('not_read_only', 0, 'Refused a Linode path that is not a list or describe call')
}

const clip = (value, n = 120) => (value == null ? null : String(value).replace(/[\u0000-\u001f]+/g, ' ').slice(0, n)) // eslint-disable-line no-control-regex
const tagsOf = (tags) => (Array.isArray(tags) ? tags.slice(0, 20).map((t) => clip(t, 60)) : [])
const ipOf = (address) => {
  const s = String(address || '')
  const v6 = /^\[([^\]]+)\]:\d+$/.exec(s)
  if (v6) return v6[1]
  const v4 = /^(\d{1,3}(?:\.\d{1,3}){3})(?::\d+)?$/.exec(s)
  return v4 ? v4[1] : null
}
const WORLD = new Set(['0.0.0.0/0', '::/0'])

function makeSession(ctx, limits, note) {
  const fetchImpl = ctx.fetch || globalThis.fetch
  let calls = 0
  let token = null

  async function get(path, query = {}) {
    assertReadOnly('GET', path)
    if (calls >= limits.calls) throw new LinodeError('call_cap', 0, 'Reached the request cap for one run')
    calls += 1
    if (token == null) {
      token = await ctx.token()
      if (typeof token !== 'string' || !token) throw new LinodeError('needs_sign_in', 401, 'Connect Linode again to keep drawing this account.')
    }
    const url = new URL(LINODE_API + path)
    for (const [k, v] of Object.entries(query)) url.searchParams.set(k, String(v))
    let res
    try {
      res = await fetchImpl(url.href, {
        method: 'GET',
        headers: { authorization: `Bearer ${token}`, accept: 'application/json', 'user-agent': 'Slatebox (+https://slatebox.com)' },
        redirect: 'error',
        signal: ctx.signal || AbortSignal.timeout(limits.timeoutMs),
      })
    } catch {
      throw new LinodeError('unreachable', 0, 'Linode could not be reached')
    }
    if (res.status === 401) throw new LinodeError('needs_sign_in', 401, 'Connect Linode again to keep drawing this account.')
    if (res.status === 403) throw new LinodeError('not_allowed', 403, 'The token cannot read this area')
    if (res.status === 429) throw new LinodeError('rate_limited', 429, 'Linode asked Slatebox to slow down', { retryable: true, retryAfter: Number(res.headers?.get?.('retry-after')) || 60 })
    if (!res.ok) throw new LinodeError('http_error', res.status, `Linode answered ${res.status}`, { retryable: res.status >= 500 })
    try {
      return await res.json()
    } catch {
      throw new LinodeError('bad_answer', res.status, 'Linode sent an answer that is not JSON')
    }
  }

  // Every page of one list, up to the page cap.
  async function list(path, area, maxPages = limits.pages) {
    const out = []
    let page = 1
    for (;;) {
      const body = await get(path, { page, page_size: limits.pageSize })
      const data = Array.isArray(body?.data) ? body.data : []
      out.push(...data)
      const pages = Number(body?.pages) || 1
      if (page >= pages) break
      if (page >= maxPages) {
        note.capped.push({ what: area, limit: `${maxPages} pages of ${limits.pageSize}`, reason: 'pages', total: Number(body?.results) || null })
        break
      }
      page += 1
    }
    return out
  }

  return { get, list, callsUsed: () => calls }
}

export async function inventory(ctx = {}, { regions } = {}) {
  if (typeof ctx.token !== 'function') throw new LinodeError('needs_sign_in', 401, 'Connect Linode to draw this account.')
  const limits = { ...LIMITS, ...(ctx.limits || {}) }
  const note = { capped: [], skipped: [] }
  const s = makeSession(ctx, limits, note)
  const wanted = Array.isArray(regions) && regions.length ? new Set(regions.map(String)) : null
  const inRegion = (region) => !wanted || region == null || wanted.has(region)

  // One area at a time: a 403 skips that area, a lost token or a rate limit stops the run.
  async function area(name, fn) {
    try {
      return await fn()
    } catch (error) {
      if (error?.code === 'needs_sign_in' || error?.code === 'rate_limited') throw error
      if (error?.code === 'call_cap') {
        if (!note.capped.some((c) => c.reason === 'calls')) note.capped.push({ what: name, limit: `${limits.calls} requests`, reason: 'calls' })
        return null
      }
      note.skipped.push({ area: name, reason: error?.code || 'error', status: error?.status ?? null })
      return null
    }
  }

  const resources = new Map()
  const edges = []
  let dropped = 0
  const droppedKinds = {}
  const add = (r) => {
    if (!inRegion(r.region)) return null
    if (resources.has(r.id)) return resources.get(r.id)
    if (resources.size >= limits.resources) {
      dropped += 1
      droppedKinds[r.kind] = (droppedKinds[r.kind] || 0) + 1
      return null
    }
    const full = { provider: 'linode', parentId: null, attrs: {}, ...r }
    resources.set(r.id, full)
    return full
  }
  const edge = (from, to, kind) => edges.push({ from, to, kind })
  const id = {
    linode: (n) => `linode:instance:${n}`,
    cluster: (n) => `linode:lke:${n}`,
    pool: (n) => `linode:lke-pool:${n}`,
    nb: (n) => `linode:nodebalancer:${n}`,
    vpc: (n) => `linode:vpc:${n}`,
    subnet: (n) => `linode:subnet:${n}`,
    firewall: (n) => `linode:firewall:${n}`,
    domain: (n) => `linode:domain:${n}`,
    database: (engine, n) => `linode:database:${engine}:${n}`,
    bucket: (region, label) => `linode:bucket:${region}/${label}`,
  }
  const byIp = new Map() // address -> resource id

  // Linodes
  const instances = (await area('linodes', () => s.list('/linode/instances', 'linodes'))) || []
  for (const l of instances) {
    const r = add({
      id: id.linode(l.id), kind: 'compute', name: clip(l.label) || `linode-${l.id}`, region: clip(l.region, 40),
      attrs: { type: clip(l.type, 40), status: clip(l.status, 30), image: clip(l.image, 60), vcpus: l.specs?.vcpus ?? null, memoryMb: l.specs?.memory ?? null, diskMb: l.specs?.disk ?? null, tags: tagsOf(l.tags), lkeClusterId: l.lke_cluster_id ?? null },
    })
    if (!r) continue
    for (const ip of Array.isArray(l.ipv4) ? l.ipv4 : []) byIp.set(String(ip), r.id)
    if (l.ipv6) byIp.set(String(l.ipv6).split('/')[0], r.id)
  }

  // LKE clusters and their node pools
  const clusters = (await area('lke', () => s.list('/lke/clusters', 'lke clusters'))) || []
  for (const c of clusters) {
    const cr = add({
      id: id.cluster(c.id), kind: 'cluster', name: clip(c.label) || `lke-${c.id}`, region: clip(c.region, 40),
      attrs: { k8sVersion: clip(c.k8s_version, 20), status: clip(c.status, 30), highAvailability: !!c.control_plane?.high_availability, tags: tagsOf(c.tags) },
    })
    if (!cr) continue
    const pools = (await area('lke pools', () => s.list(`/lke/clusters/${Number(c.id)}/pools`, `pools of cluster ${c.id}`))) || []
    for (const p of pools) {
      const pr = add({
        id: id.pool(p.id), kind: 'nodePool', name: clip(p.label) || `${clip(p.type, 40) || 'pool'} x${p.count ?? 0}`, region: cr.region, parentId: cr.id,
        attrs: { type: clip(p.type, 40), count: p.count ?? null, autoscaler: p.autoscaler ? { enabled: !!p.autoscaler.enabled, min: p.autoscaler.min ?? null, max: p.autoscaler.max ?? null } : null, tags: tagsOf(p.tags) },
      })
      if (!pr) continue
      edge(cr.id, pr.id, 'contains')
      for (const n of Array.isArray(p.nodes) ? p.nodes : []) {
        if (n?.instance_id == null) continue
        const node = resources.get(id.linode(n.instance_id))
        if (!node) continue
        node.parentId = pr.id
        edge(pr.id, node.id, 'contains')
      }
    }
  }

  // VPCs and subnets (subnets come inside each VPC)
  const vpcs = (await area('vpc', () => s.list('/vpcs', 'vpcs'))) || []
  const subnetOf = new Map()
  for (const v of vpcs) {
    const vr = add({ id: id.vpc(v.id), kind: 'network', name: clip(v.label) || `vpc-${v.id}`, region: clip(v.region, 40), attrs: { description: clip(v.description, 200) } })
    if (!vr) continue
    for (const sn of Array.isArray(v.subnets) ? v.subnets : []) {
      const sr = add({ id: id.subnet(sn.id), kind: 'subnet', name: clip(sn.label) || `subnet-${sn.id}`, region: vr.region, parentId: vr.id, attrs: { ipv4: clip(sn.ipv4, 50), linodes: Array.isArray(sn.linodes) ? sn.linodes.length : 0 } })
      if (!sr) continue
      subnetOf.set(Number(sn.id), sr.id)
      edge(vr.id, sr.id, 'contains')
      for (const ln of Array.isArray(sn.linodes) ? sn.linodes : []) {
        const node = resources.get(id.linode(ln.id))
        if (!node) continue
        if (!node.parentId) node.parentId = sr.id
        edge(sr.id, node.id, 'contains')
      }
    }
  }

  // NodeBalancers, their ports and the Linodes behind them
  const balancers = (await area('nodebalancers', () => s.list('/nodebalancers', 'nodebalancers'))) || []
  for (const b of balancers) {
    const br = add({
      id: id.nb(b.id), kind: 'loadBalancer', name: clip(b.label) || `nodebalancer-${b.id}`, region: clip(b.region, 40),
      attrs: { hostname: clip(b.hostname, 120), ipv4: clip(b.ipv4, 50), ipv6: clip(b.ipv6, 60), tags: tagsOf(b.tags), ports: [] },
    })
    if (!br) continue
    if (b.ipv4) byIp.set(String(b.ipv4), br.id)
    if (b.ipv6) byIp.set(String(b.ipv6), br.id)
    if (b.lke_cluster?.id != null && resources.has(id.cluster(b.lke_cluster.id))) edge(id.cluster(b.lke_cluster.id), br.id, 'manages')
    const configs = (await area('nodebalancer configs', () => s.list(`/nodebalancers/${Number(b.id)}/configs`, `configs of nodebalancer ${b.id}`))) || []
    const seen = new Set()
    for (const cfg of configs) {
      br.attrs.ports.push({ port: cfg.port ?? null, protocol: clip(cfg.protocol, 10), algorithm: clip(cfg.algorithm, 20), up: cfg.nodes_status?.up ?? null, down: cfg.nodes_status?.down ?? null })
      const nodes = (await area('nodebalancer nodes', () => s.list(`/nodebalancers/${Number(b.id)}/configs/${Number(cfg.id)}/nodes`, `nodes of nodebalancer ${b.id}`))) || []
      for (const n of nodes) {
        const target = byIp.get(ipOf(n.address))
        if (!target || seen.has(target)) continue
        seen.add(target)
        edge(br.id, target, 'routes')
      }
    }
  }

  // Cloud Firewalls and what they are attached to
  const firewalls = (await area('firewall', () => s.list('/networking/firewalls', 'firewalls'))) || []
  for (const f of firewalls) {
    const targets = (Array.isArray(f.entities) ? f.entities : [])
      .map((e) => (e.type === 'linode' ? id.linode(e.id) : e.type === 'nodebalancer' ? id.nb(e.id) : null))
      .filter((t) => t && resources.has(t))
    // With a region chosen, a firewall is drawn only when it guards something in that region.
    if (wanted && !targets.length) continue
    const inbound = Array.isArray(f.rules?.inbound) ? f.rules.inbound : []
    const fr = add({
      id: id.firewall(f.id), kind: 'firewall', name: clip(f.label) || `firewall-${f.id}`, region: null,
      attrs: {
        status: clip(f.status, 20), inboundPolicy: clip(f.rules?.inbound_policy, 10), outboundPolicy: clip(f.rules?.outbound_policy, 10), tags: tagsOf(f.tags),
        inbound: inbound.slice(0, 50).map((rule) => ({
          action: clip(rule.action, 10), protocol: clip(rule.protocol, 10), ports: clip(rule.ports, 60),
          fromAnywhere: [...(rule.addresses?.ipv4 || []), ...(rule.addresses?.ipv6 || [])].some((a) => WORLD.has(a)),
        })),
        outboundRules: Array.isArray(f.rules?.outbound) ? f.rules.outbound.length : 0,
      },
    })
    if (!fr) continue
    for (const target of targets) edge(fr.id, target, 'protects')
  }

  // Managed databases
  const databases = (await area('databases', () => s.list('/databases/instances', 'databases'))) || []
  for (const d of databases) {
    const engine = clip(d.engine, 20) || 'db'
    const subnet = d.private_network?.subnet_id != null ? subnetOf.get(Number(d.private_network.subnet_id)) : null
    const dr = add({
      id: id.database(engine, d.id), kind: 'database', name: clip(d.label) || `${engine}-${d.id}`, region: clip(d.region, 40), parentId: subnet || null,
      attrs: { engine, version: clip(d.version, 20), type: clip(d.type, 40), clusterSize: d.cluster_size ?? null, status: clip(d.status, 30), encrypted: d.encrypted ?? null, allowListEntries: Array.isArray(d.allow_list) ? d.allow_list.length : 0 },
    })
    if (dr && subnet) edge(subnet, dr.id, 'contains')
  }

  // Object Storage buckets
  const buckets = (await area('object_storage', () => s.list('/object-storage/buckets', 'buckets'))) || []
  for (const b of buckets) {
    // Older answers carry only the cluster ("us-east-1"), whose region is its name without the number.
    const region = clip(b.region || String(b.cluster || '').replace(/-\d+$/, '') || null, 40)
    add({ id: id.bucket(region, clip(b.label, 63)), kind: 'bucket', name: clip(b.label, 63), region, attrs: { hostname: clip(b.hostname, 120), objects: b.objects ?? null, sizeBytes: b.size ?? null, endpointType: clip(b.endpoint_type, 10) } })
  }

  // Domains, and their A/AAAA records that point at something drawn here
  const domains = (await area('domains', () => s.list('/domains', 'domains'))) || []
  for (const d of domains) {
    const dr = add({ id: id.domain(d.id), kind: 'dns', name: clip(d.domain, 253), region: null, attrs: { type: clip(d.type, 10), status: clip(d.status, 20), tags: tagsOf(d.tags) } })
    if (!dr) continue
    const records = (await area('domain records', () => s.list(`/domains/${Number(d.id)}/records`, `records of ${clip(d.domain, 253)}`, limits.recordPages))) || []
    dr.attrs.records = records.length
    const seen = new Set()
    for (const rec of records) {
      if (rec.type !== 'A' && rec.type !== 'AAAA') continue
      const target = byIp.get(String(rec.target))
      if (!target || seen.has(target)) continue
      seen.add(target)
      edge(dr.id, target, 'resolves')
    }
  }

  if (dropped) note.capped.push({ what: 'resources', limit: `${limits.resources} resources`, reason: 'resources', dropped, kinds: droppedKinds })

  // Only edges between resources that were kept; no duplicates.
  const keys = new Set()
  const kept = edges.filter((e) => {
    const k = `${e.from}>${e.to}>${e.kind}`
    if (keys.has(k) || !resources.has(e.from) || !resources.has(e.to)) return false
    keys.add(k)
    return true
  })
  return { resources: [...resources.values()], edges: kept, capped: note.capped, skipped: note.skipped, calls: s.callsUsed() }
}

export default Object.freeze({ id: 'linode', name: 'Linode', connect, card, inventory })
