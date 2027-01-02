// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Reading what runs in a cloud, read-only by construction (owner 2026-12-03: "it only lists and
// describes"). Pure apart from the calls handed in, so the tests drive it with stubbed providers.
//
// MCP providers (DigitalOcean, OVHcloud, Vultr): the server's tools are listed, and only a tool that is
// a read is ever called: marked readOnlyHint and not destructive, or, when unmarked, named as a list or
// get ("droplet-list", "list_instances", "get_kubernetes_clusters") and nothing that changes anything
// (create, delete, update, power, attach, ...). A wanted kind no read tool covers is left out, never
// guessed. DigitalOcean's router (one sign-in for every service) is asked to find_tools for each kind,
// and invoke_tool runs only a read found that way.
// Hetzner: its REST API, GET only, with the person's read-only token.
// Each answer is reduced to names: { id, kind, name, region, status } per resource, nothing else kept.

import { asksBeforeSpending } from '../../../../common/spending.mjs'
import { moneyTool } from '../../../money.mjs'
import { plainLookup } from '../../../plain-names.mjs'

// Its name has to say plainly that it looks something up too, while Slatebox asks before a tool spends: any other call
// would wait for a person then (money.mjs), and nobody is asked here.
const plainlyReads = (tool) => !asksBeforeSpending() || plainLookup(tool.name)

export const READ_LIMITS = Object.freeze({ toolsPerProvider: 12, resourcesPerKind: 200, pages: 3 })

// a tool name that changes something: never called, whatever its annotations say
const WRITES = /(^|[-_.\s])(create|delete|destroy|remove|update|patch|put|post|set|power|reboot|restart|start|stop|shutdown|resize|rebuild|restore|attach|detach|assign|unassign|enable|disable|install|uninstall|upgrade|migrate|exec|execute|run|apply|add|tag|untag|snapshot|backup|reset|rotate|revoke|upload|move|rename|cancel|approve|deploy|scale|action|actions|write|send)([-_.\s]|$)/i
const READS = /(^|[-_.\s])(list|get|describe|show|read|search|find)([-_.\s]|$)|(^|[-_.])(list|get)$/i

/** Whether a tool may be called: a read by its annotations or, unmarked, by its name; never a write. */
export function isReadTool(tool) {
  const name = `${tool?.name ?? ''}`
  // One that can spend or move money is never a read, whatever its annotations say.
  if (!name || WRITES.test(name) || moneyTool(tool)) return false
  const a = tool?.annotations || {}
  if (a.destructiveHint === true || a.readOnlyHint === false) return false
  if (a.readOnlyHint === true) return true
  return READS.test(name)
}

// What each kind is called in tool names, across the providers
// (most specific first: a "database cluster" is a database, a "load balancer" not a server)
const KIND_WORDS = Object.freeze({
  database: ['database', 'databases', 'dbaas', 'db'],
  loadbalancer: ['load-balancer', 'load_balancer', 'loadbalancer', 'loadbalancers', 'load-balancers', 'load_balancers', 'lb'],
  registry: ['registry', 'registries', 'container-registry'],
  bucket: ['bucket', 'buckets', 'spaces', 'object-storage', 'object_storage', 'objectstorage'],
  volume: ['volume', 'volumes', 'block-storage', 'block_storage', 'blockstorage'],
  network: ['vpc', 'vpcs', 'network', 'networks', 'private-network'],
  domain: ['domain', 'domains', 'dns'],
  cluster: ['kubernetes', 'k8s', 'doks', 'kube', 'cluster', 'clusters', 'vke'],
  server: ['droplet', 'droplets', 'instance', 'instances', 'server', 'servers', 'bare-metal', 'baremetal'],
  app: ['app', 'apps'],
})
export const LISTED_KINDS = Object.freeze(Object.keys(KIND_WORDS))
const words = (name) => `${name}`.toLowerCase().split(/[-_.\s]+/)
/** The kind a read tool lists, from its name, or null (a tool that lists one thing, never "all"). */
export function kindOfTool(name) {
  const w = words(name)
  if (!w.some((x) => /^(list|get|describe|show|search)$/.test(x))) return null
  // a tool about one resource's parts (droplet-list-snapshots, cluster-get-nodepool) is not the list
  if (w.some((x) => /^(snapshots?|backups?|actions?|nodes?|nodepools?|node-pools?|kernels?|neighbors|records?|rules?|users?|pools?|metrics?|logs?|sizes?|images?|regions?|keys?|tags?|credentials?|kubeconfig|options|upgrades|firewalls?|certificates?)$/.test(x))) return null
  for (const [kind, names] of Object.entries(KIND_WORDS)) {
    const parts = names.map(words)
    if (parts.some((p) => p.every((x) => w.includes(x)))) return kind
  }
  return null
}

const REGION_KEYS = ['region', 'location', 'datacenter', 'zone', 'region_slug']
const regionOf = (o) => {
  for (const k of REGION_KEYS) {
    const v = o?.[k]
    if (typeof v === 'string') return v.slice(0, 40)
    if (v && typeof v === 'object') return `${v.slug ?? v.name ?? v.id ?? ''}`.slice(0, 40) || null
  }
  return null
}
const SAFE = /^[\w .:@/()-]{1,120}$/
const clean = (v) => {
  const t = `${v ?? ''}`.trim()
  return SAFE.test(t) ? t : null
}

function dataOf(answer) {
  if (answer?.structuredContent) return answer.structuredContent
  for (const part of answer?.content || []) {
    if (part?.type !== 'text') continue
    try {
      return JSON.parse(part.text)
    } catch {
      // not JSON: no resources
    }
  }
  return null
}

// A list read with no page size of our own is taken as whole only below the smallest default page any of
// these providers uses (DigitalOcean's 20): a fuller one may be the first page of more.
export const UNKNOWN_PAGE = 20
const PAGE_SIZE_KEY = /^(per_?page|page_?size|limit|max_?results|max_?items)$/i
/** The argument that sets a list tool's page size, and the size asked for (the most it allows, at most our cap). */
export function pageSizeArg(tool) {
  const props = tool?.inputSchema?.properties || {}
  const key = Object.keys(props).find((k) => PAGE_SIZE_KEY.test(k))
  if (!key || !['integer', 'number', undefined].includes(props[key]?.type)) return null
  const max = Number.isFinite(props[key]?.maximum) ? props[key].maximum : READ_LIMITS.resourcesPerKind
  return { key, size: Math.max(1, Math.min(max, READ_LIMITS.resourcesPerKind)) }
}

/**
 * Whether an answer may hold only part of the list (a next page or cursor, a total above what came back,
 * or as many as a page holds): its kind is then never called missing, since what is not on this page may
 * still be running.
 */
export function listPartial(answer, count, pageSize = null) {
  if (count >= READ_LIMITS.resourcesPerKind || count >= (pageSize ?? UNKNOWN_PAGE)) {
    // a total that says this is all of it outweighs a full page
    return !hasTotal(dataOf(answer), count)
  }
  return morePages(dataOf(answer), count, 0)
}
const MORE_KEYS = /^(next|next_?page|next_?cursor|next_?token|next_?link|cursor|has_?more|more|truncated|is_?truncated)$/i
const TOTAL_KEYS = /^(total|total_?count|total_?items|count)$/i
function morePages(v, count, depth) {
  if (!v || typeof v !== 'object' || Array.isArray(v) || depth > 3) return false
  for (const [k, x] of Object.entries(v)) {
    if (MORE_KEYS.test(k) && x !== null && x !== false && x !== '' && x !== 0) return true
    if (TOTAL_KEYS.test(k) && Number.isFinite(x) && x > count) return true
    if (x && typeof x === 'object' && !Array.isArray(x) && morePages(x, count, depth + 1)) return true
  }
  return false
}
function hasTotal(v, count, depth = 0) {
  if (!v || typeof v !== 'object' || Array.isArray(v) || depth > 3) return false
  if (morePages(v, count, 0)) return false
  for (const [k, x] of Object.entries(v)) {
    if (TOTAL_KEYS.test(k) && x === count && count < READ_LIMITS.resourcesPerKind) return true
    if (x && typeof x === 'object' && !Array.isArray(x) && hasTotal(x, count, depth + 1)) return true
  }
  return false
}

// the first list of objects an answer holds (at most 3 deep)
function listIn(answer) {
  const find = (v, depth) => {
    if (Array.isArray(v)) return v.some((x) => x && typeof x === 'object' && !Array.isArray(x)) ? v : null
    if (!v || typeof v !== 'object' || depth > 3) return null
    for (const key of Object.keys(v)) {
      const hit = find(v[key], depth + 1)
      if (hit) return hit
    }
    return null
  }
  return find(dataOf(answer), 0) || []
}

// What a cloud makes on its own for something else (never drift, drift.mjs): a managed Kubernetes
// cluster's nodes (DigitalOcean tags them k8s), the volumes and load balancers a cluster asks for
// (pvc-<uuid>, DigitalOcean's a<32 hex>, Hetzner's hcloud-ccm labels), autoscaled node groups.
const AUTO_NAME = /^(pvc-[0-9a-f]{8}-|a[0-9a-f]{31}$)/i
const AUTO_TAG = /^(k8s(:|$)|kubernetes(:|$)|vke(-|:|$))/i
const AUTO_LABEL = /hcloud-ccm|node-group|cluster-autoscaler|kubernetes|k8s/i
export function madeByCloud(o) {
  if (!o || typeof o !== 'object') return false
  if (AUTO_NAME.test(`${o.name ?? o.label ?? ''}`)) return true
  if (Array.isArray(o.tags) && o.tags.some((t) => AUTO_TAG.test(`${typeof t === 'object' ? t?.name ?? '' : t}`))) return true
  return Boolean(o.labels && typeof o.labels === 'object' && !Array.isArray(o.labels) && Object.keys(o.labels).some((k) => AUTO_LABEL.test(k)))
}

/** The resources an answer holds: the first list of objects found (at most 3 deep), as names only. */
export function resourcesIn(answer, kind) {
  return listIn(answer).slice(0, READ_LIMITS.resourcesPerKind).map((o) => {
    if (!o || typeof o !== 'object') return null
    const name = clean(o.name ?? o.label ?? o.hostname ?? o.display_name ?? o.displayName ?? o.id ?? o.uuid)
    const id = clean(o.id ?? o.uuid ?? o.urn ?? name)
    return name ? { id, kind: o.engine && /redis|valkey/i.test(o.engine) ? 'cache' : kind, name, region: regionOf(o), status: clean(o.status ?? o.state), ...(madeByCloud(o) && { auto: true }) } : null
  }).filter(Boolean)
}

/** One list tool's answer: its resources, and whether more may be running than it shows (listPartial). */
function readAnswer(answer, kind, pageSize) {
  return { resources: resourcesIn(answer, kind), partial: listPartial(answer, listIn(answer).length, pageSize) }
}

/**
 * One MCP provider's resources. mcp: { listTools(), callTool(name, args) } for one session (the caller
 * opens it with the person's token); router: DigitalOcean's (find_tools / invoke_tool).
 * → { ok: true, kinds: [kind], partial: [kind], resources } (partial: kinds whose list may go on past
 * what came back: listPartial)
 */
export async function readMcp(mcp, { router = false, kinds = LISTED_KINDS } = {}) {
  const tools = await mcp.listTools()
  const resources = []
  const covered = []
  const partial = []
  const take = (kind, answer, page) => {
    const got = readAnswer(answer, kind, page?.size ?? null)
    covered.push(kind)
    if (got.partial) partial.push(kind)
    resources.push(...got.resources)
  }
  if (router) {
    const find = tools.find((t) => t.name === 'find_tools')
    const invoke = tools.find((t) => t.name === 'invoke_tool')
    if (!find || !invoke) return { ok: false, error: 'no_read_tools' }
    const queryKey = Object.keys(find.inputSchema?.properties || { query: 1 }).find((k) => /query|q|search/i.test(k)) || 'query'
    const props = Object.keys(invoke.inputSchema?.properties || {})
    const nameKey = props.find((k) => /name|tool/i.test(k) && !/arg|input|param/i.test(k)) || 'name'
    const argsKey = props.find((k) => /arg|input|param/i.test(k)) || 'arguments'
    let calls = 0
    for (const kind of kinds) {
      if (calls >= READ_LIMITS.toolsPerProvider) break
      const found = await mcp.callTool('find_tools', { [queryKey]: `list ${KIND_WORDS[kind][1] || KIND_WORDS[kind][0]}` })
      calls += 1
      const candidates = candidatesIn(found).filter((t) => isReadTool(t) && plainlyReads(t) && kindOfTool(t.name) === kind)
      if (!candidates.length) continue
      const page = pageSizeArg(candidates[0])
      const answer = await mcp.callTool('invoke_tool', { [nameKey]: candidates[0].name, [argsKey]: page ? { [page.key]: page.size } : {} })
      calls += 1
      if (answer?.isError) continue
      take(kind, answer, page)
    }
    return { ok: true, kinds: covered, partial, resources }
  }
  const reads = tools.filter((t) => isReadTool(t) && plainlyReads(t)).map((t) => ({ tool: t, kind: kindOfTool(t.name) })).filter((x) => x.kind && kinds.includes(x.kind))
  const seen = new Set()
  for (const { tool, kind } of reads) {
    if (seen.has(kind) || seen.size >= READ_LIMITS.toolsPerProvider) continue
    // a tool that needs an argument (one cluster's id) is not a list of all
    if ((tool.inputSchema?.required || []).length) continue
    seen.add(kind)
    const page = pageSizeArg(tool)
    const answer = await mcp.callTool(tool.name, page ? { [page.key]: page.size } : {})
    if (answer?.isError) continue
    take(kind, answer, page)
  }
  return { ok: true, kinds: covered, partial, resources }
}

// the tools a router's find_tools answered with: [{ name, annotations? }]
function candidatesIn(answer) {
  const out = []
  const take = (v) => {
    if (Array.isArray(v)) v.forEach(take)
    else if (v && typeof v === 'object') {
      const name = v.qualified_name ?? v.qualifiedName ?? v.name ?? v.tool
      if (typeof name === 'string' && /^[\w.:/-]{1,120}$/.test(name)) out.push({ name, annotations: v.annotations || {}, ...((v.inputSchema ?? v.input_schema ?? v.parameters) && typeof (v.inputSchema ?? v.input_schema ?? v.parameters) === 'object' && { inputSchema: v.inputSchema ?? v.input_schema ?? v.parameters }) })
      else for (const x of Object.values(v)) if (x && typeof x === 'object') take(x)
    }
  }
  take(answer?.structuredContent)
  for (const part of answer?.content || []) {
    if (part?.type !== 'text') continue
    try {
      take(JSON.parse(part.text))
    } catch {
      // plain words: one tool name per line, as some routers answer
      for (const line of `${part.text}`.split('\n')) {
        const m = line.match(/^\s*[-*]?\s*`?([\w.:/-]{3,120})`?/)
        if (m) out.push({ name: m[1], annotations: {} })
      }
    }
  }
  return out
}

// Hetzner Cloud's REST API: each list, GET only
export const HETZNER_LISTS = Object.freeze([
  ['servers', 'servers', 'server'],
  ['load_balancers', 'load_balancers', 'loadbalancer'],
  ['volumes', 'volumes', 'volume'],
  ['networks', 'networks', 'network'],
  ['firewalls', 'firewalls', 'firewall'],
  ['primary_ips', 'primary_ips', 'ip'],
  ['floating_ips', 'floating_ips', 'ip'],
])

/** Hetzner Cloud: get(path) → parsed JSON (GET only, the caller attaches the token). */
export async function readHetzner(get, { regions = [] } = {}) {
  const resources = []
  const partial = new Set()
  for (const [path, field, kind] of HETZNER_LISTS) {
    for (let page = 1; page <= READ_LIMITS.pages; page++) {
      const body = await get(`/${path}?per_page=50&page=${page}`)
      // more pages than we read: what is past them may still be running
      if (page === READ_LIMITS.pages && body?.meta?.pagination?.next_page) partial.add(kind)
      for (const o of body?.[field] || []) {
        const region = `${o.datacenter?.location?.name ?? o.location?.name ?? o.home_location?.name ?? o.assignee_type ?? ''}` || null
        if (regions.length && region && !regions.includes(region)) continue
        const name = clean(o.name ?? o.ip ?? o.id)
        // a primary IP made with its server (auto_delete) is the server's, never drift
        const auto = madeByCloud(o) || (path === 'primary_ips' && o.auto_delete === true)
        if (name) resources.push({ id: clean(o.id), kind, name, region: clean(region), status: clean(o.status), ...(auto && { auto: true }) })
      }
      if (!body?.meta?.pagination?.next_page) break
    }
  }
  return { ok: true, kinds: [...new Set(HETZNER_LISTS.map(([, , k]) => k))], partial: [...partial], resources }
}
