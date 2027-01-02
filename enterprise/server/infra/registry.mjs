// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The infrastructure provider registry for Living architecture: one list of the live-cloud
// providers (AWS, Google Cloud, Azure, Linode, Scaleway, Kubernetes), one card shape for the
// connect step, one inventory shape, one read-only check per provider, and a plain diff between
// two inventories (drift).
//
// Every provider module keeps its own connect, vault and read-only guard; this file only reads
// their exports. It never holds a token: ctx is passed straight to the provider, and an error
// becomes a code and a short message, never the request or its headers.
//
// READ-ONLY BY DESIGN. readOnlyCheck(id) gives each provider's own guard as one function
// (method, target) -> throws unless the call is a list/describe/get it makes;
// scripts/infra-providers.test.mjs proves every create/update/delete shape is refused for all six.
import aws, { assertReadOnly as awsAssert } from './providers/aws.mjs'
import gcp, { assertReadOnly as gcpAssert } from './providers/gcp.mjs'
import azure, { checkReadOnlyCall as azureCheck } from './providers/azure.mjs'
import linode, { assertReadOnly as linodeAssert } from './providers/linode.mjs'
import scaleway, { READS as SCALEWAY_READS, ReadRefused as ScalewayRefused } from './providers/scaleway.mjs'
import kubernetes from './providers/kubernetes.mjs'
import { ALLOWED_PATH as K8S_ALLOWED_PATH } from './kubernetes/collect.mjs'

export const RESOURCE_KINDS = Object.freeze([
  'compute', 'network', 'subnet', 'firewall', 'loadBalancer', 'database', 'cache', 'queue', 'bucket',
  'dns', 'cdn', 'cluster', 'nodePool', 'namespace', 'workload', 'service', 'ingress', 'function', 'container',
])
export const CONNECT_KINDS = Object.freeze(['oauth', 'token', 'role', 'agent'])
export const REGISTRY_LIMITS = Object.freeze({ maxResources: 2000, maxEdges: 10000, notes: 20, noteChars: 300 })

// Order is the order the install wizard lists them in.
export const PROVIDERS = Object.freeze([aws, gcp, azure, linode, scaleway, kubernetes])
const BY_ID = new Map(PROVIDERS.map((p) => [p.id, p]))

export const providerIds = () => PROVIDERS.map((p) => p.id)
export function getProvider(id) {
  const provider = BY_ID.get(String(id || ''))
  if (!provider) throw Object.assign(new Error(`Not an infrastructure provider: ${String(id).slice(0, 40)}`), { code: 'unknown_provider' })
  return provider
}

class InfraReadOnly extends Error {
  constructor(id, what) {
    super(`Slatebox only reads ${getProvider(id).name}: ${what} is not a read it makes.`)
    this.name = 'InfraReadOnly'
    this.code = 'read_only'
  }
}

// ---- read-only checks: each provider's own guard behind one signature ------------------------
// target: AWS { service, action }; Google Cloud and Azure a full URL (Azure also { url, body });
// Linode, Scaleway and Kubernetes an API path.
const GUARDS = Object.freeze({
  aws: (method, target) => awsAssert(target?.service, target?.action, method),
  gcp: (method, target) => gcpAssert(method, target),
  azure: (method, target) => (typeof target === 'object' && target ? azureCheck(method, target.url, target.body) : azureCheck(method, target)),
  linode: (method, target) => linodeAssert(method, target),
  scaleway: (method, target) => {
    if (method !== 'GET' || !SCALEWAY_READS.some((re) => re.test(String(target)))) throw new ScalewayRefused(`Not a read this provider makes: ${method} ${String(target).slice(0, 120)}`)
  },
  kubernetes: (method, target) => {
    if (method !== 'GET' || !K8S_ALLOWED_PATH.test(String(target))) throw new InfraReadOnly('kubernetes', `${method} ${String(target).slice(0, 120)}`)
  },
})

export function readOnlyCheck(id) {
  getProvider(id)
  return GUARDS[id]
}

// ---- cards: one shape for the connect step, built from each module's own card ------------------
const list = (value) => (Array.isArray(value) ? value.filter((x) => typeof x === 'string' && x) : typeof value === 'string' && value ? [value] : [])
const words = (value) => (Array.isArray(value) ? value.filter(Boolean).join(' ') : typeof value === 'string' ? value : '')

function stepsOf(p) {
  const c = p.card || {}
  const help = p.connect?.help
  return list(c.connect?.steps).length ? list(c.connect.steps)
    : list(c.connectSteps).length ? list(c.connectSteps)
      : Array.isArray(c.connect) ? list(c.connect)
        : Array.isArray(help?.steps) ? list(help.steps)
          : typeof help === 'string' ? help.split('\n').filter(Boolean) : []
}

/** The connect card for one provider: data only, the same shape for all six. */
export function providerCard(id) {
  const p = getProvider(id)
  const c = p.card || {}
  const links = [...(c.accessLinks || []), ...(c.keyLinks || []), ...(p.connect?.help?.links || [])]
  const seen = new Set()
  return Object.freeze({
    id: p.id,
    name: p.name,
    vendor: c.vendor || null,
    group: 'infrastructure',
    connectKind: p.connect.kind,
    button: c.connect?.button || `Connect ${p.name}`,
    summary: c.summary || c.lands || c.job || '',
    reads: Object.freeze(list(c.reads)),
    never: words(c.never || [...list(c.neverDoes), ...list(c.neverReads).map((x) => `Never reads ${x.toLowerCase()}.`)]),
    steps: Object.freeze(stepsOf(p)),
    fields: Object.freeze((p.connect.fields || c.fields || []).map((f) => Object.freeze({ key: f.key, label: f.label, secret: Boolean(f.secret) }))),
    scopes: Object.freeze([...(p.connect.scopes || [])]),
    worksWith: Object.freeze(list(c.worksWith)),
    remove: c.connect?.remove || (typeof p.connect?.help?.revoke === 'string' ? p.connect.help.revoke : null),
    admin: c.admin || null,
    accessLinks: Object.freeze(links.filter((l) => l?.href && !seen.has(l.href) && seen.add(l.href)).map((l) => Object.freeze({ label: l.label, href: l.href }))),
    galleryId: c.id && c.id !== p.id ? c.id : null,
  })
}
export const providerCards = () => PROVIDERS.map((p) => providerCard(p.id))

// ---- inventory: one shape, checked ----------------------------------------------------------
function isCapped(capped) {
  if (!capped) return false
  // a cut that only shortened some kinds, named (`onlyKinds`), is those kinds' business: partialKinds below
  if (Array.isArray(capped)) return capped.some((c) => !Array.isArray(c?.onlyKinds))
  if (typeof capped === 'object' && 'reached' in capped) return Boolean(capped.reached) || (capped.skipped || []).length > 0
  return true
}
// A list a provider could not read this run. Steady refusals (the role or token was never allowed
// that area, the API is off) read the same way every run, so they are not "partial"; anything else
// (a timeout, throttling, a 5xx, a sign-in that stopped working) is, and drift then never reports
// that provider's missing resources as removed. A list that names its kinds (Google Cloud's all do) makes
// only those kinds partial: one that failed never makes the rest of the estate doubtful.
const STEADY = /^(AccessDenied\w*|UnauthorizedOperation|OptInRequired|AuthFailure|UnrecognizedClientException|SubscriptionRequiredException|api_off|scope|forbidden|not_found|not_allowed)$/
const transient = (entry) => {
  const code = typeof entry === 'string' ? entry : entry?.code ?? entry?.reason ?? ''
  return !STEADY.test(String(code))
}
const namesKinds = (entry) => Array.isArray(entry?.kinds)
const someTransient = (value) => (Array.isArray(value) ? value.some((entry) => transient(entry) && !namesKinds(entry)) : false)
const clip = (text) => String(text ?? '').replace(/[\u0000-\u001f]+/g, ' ').slice(0, REGISTRY_LIMITS.noteChars) // eslint-disable-line no-control-regex

/**
 * Checks and evens out one provider's inventory: every resource carries the provider id and a known
 * kind; ids are unique; edges join resources that landed; parents that did not land are cleared;
 * the run is held to REGISTRY_LIMITS and says in words what was cut.
 */
export function normalizeInventory(id, raw = {}, { maxResources = REGISTRY_LIMITS.maxResources } = {}) {
  const p = getProvider(id)
  const notes = list(raw.notes).map(clip)
  const resources = []
  const have = new Set()
  let unknownKinds = 0
  let overCap = 0
  for (const r of Array.isArray(raw.resources) ? raw.resources : []) {
    if (!r || typeof r.id !== 'string' || !r.id || have.has(r.id)) continue
    if (!RESOURCE_KINDS.includes(r.kind)) { unknownKinds += 1; continue }
    if (resources.length >= maxResources) { overCap += 1; continue }
    have.add(r.id)
    resources.push({ id: r.id, provider: p.id, kind: r.kind, name: String(r.name ?? r.id), region: r.region ?? null, parentId: r.parentId ?? null, attrs: r.attrs && typeof r.attrs === 'object' ? r.attrs : {} })
  }
  for (const r of resources) if (r.parentId && !have.has(r.parentId)) r.parentId = null
  const seen = new Set()
  const edges = []
  for (const e of Array.isArray(raw.edges) ? raw.edges : []) {
    const key = `${e?.from}\n${e?.to}\n${e?.kind}`
    if (!e || !have.has(e.from) || !have.has(e.to) || e.from === e.to || seen.has(key) || edges.length >= REGISTRY_LIMITS.maxEdges) continue
    seen.add(key)
    edges.push({ from: e.from, to: e.to, kind: String(e.kind || 'link') })
  }
  const capped = isCapped(raw.capped) || overCap > 0
  // partial: some of the estate was not read this run (a cap, or a list that failed for a passing reason),
  // and nobody said which kinds
  const partial = capped || someTransient(raw.errors) || someTransient(raw.skipped) || (Array.isArray(raw.incomplete) && raw.incomplete.length > 0)
  // every list not read this run, steady refusals too (an area the role may not read): a caller that
  // would call something missing must not where a list was not read at all
  const cut = (Array.isArray(raw.capped) ? raw.capped : []).filter((c) => Array.isArray(c?.onlyKinds)).map((c) => ({ kinds: c.onlyKinds }))
  const unread = [...[raw.errors, raw.skipped, raw.incomplete].flatMap((x) => (Array.isArray(x) ? x : [])), ...cut]
  const gaps = unread.length
  // which kinds those lists hold, when the provider says so for every one of them; null when it does not
  const partialKinds = [...new Set(unread.filter(namesKinds).flatMap((x) => x.kinds))].filter((k) => RESOURCE_KINDS.includes(k))
  const gapKinds = gaps && unread.every(namesKinds) ? partialKinds : null
  if (overCap) notes.push(`Stopped at ${maxResources} ${p.name} resources; ${overCap} more were not drawn.`)
  else if (isCapped(raw.capped)) notes.push(`${p.name} has more than one run reads; some of it was not drawn.`)
  if (unknownKinds) notes.push(`${unknownKinds} ${p.name} item${unknownKinds === 1 ? ' was' : 's were'} of a kind the slate does not draw yet.`)
  const { resources: _r, edges: _e, notes: _n, capped: detail, ...extra } = raw
  return { provider: p.id, resources, edges, capped, partial, gaps, gapKinds, partialKinds, cappedDetail: detail ?? null, notes: notes.slice(0, REGISTRY_LIMITS.notes), extra }
}

/** Runs one provider's inventory. A failure is { error: { code, message } }, never a throw with the request in it. */
export async function runInventory(id, ctx, { regions, ...rest } = {}) {
  const p = getProvider(id)
  try {
    return normalizeInventory(p.id, await p.inventory(ctx, { regions, ...rest }), ctx?.limits?.registry)
  } catch (error) {
    const code = String(error?.code || 'provider_failed').slice(0, 60)
    const message = code === 'read_only' ? `Slatebox only reads ${p.name}.` : clip(error?.message || `${p.name} could not be read.`)
    return { provider: p.id, resources: [], edges: [], capped: false, partial: true, gaps: 0, gapKinds: null, partialKinds: [], cappedDetail: null, notes: [], extra: {}, error: { code, message } }
  }
}

/**
 * One scheduled run across a person's connections: [{ provider, ctx, regions, only?, key? }] in (only: the
 * projects or subscriptions picked, as the provider's inventory takes them), every
 * resource and edge out, plus how each connection went. Connections run one after another; the
 * total stays within maxResources (later connections get what room is left). partialProviders names
 * every provider with a connection that failed, was capped, was not read, or read only part of the
 * estate; partialKinds ({ provider: [kinds] }) names the kinds not fully read where the provider said which.
 * Pass both to diffInventory so none of them reads as removals.
 */
export async function inventoryAll(connections = [], { maxResources = REGISTRY_LIMITS.maxResources } = {}) {
  const resources = []
  const edges = []
  const runs = []
  const partialProviders = new Set()
  const partialKinds = {}
  for (const c of connections) {
    const room = maxResources - resources.length
    const key = c.key || c.provider
    if (room <= 0) { partialProviders.add(c.provider); runs.push({ key, provider: c.provider, skipped: 'cap', notes: [`Not read: the run already holds ${maxResources} resources.`] }); continue }
    const out = await runInventory(c.provider, { ...c.ctx, limits: { ...(c.ctx?.limits || {}), registry: { maxResources: room } } }, { regions: c.regions, ...(c.only || {}) })
    const taken = new Set(resources.map((r) => r.id))
    const fresh = out.resources.filter((r) => !taken.has(r.id))
    resources.push(...fresh)
    edges.push(...out.edges)
    if (out.partial) partialProviders.add(out.provider)
    if (out.partialKinds.length) partialKinds[out.provider] = [...new Set([...(partialKinds[out.provider] || []), ...out.partialKinds])]
    runs.push({ key, provider: out.provider, count: fresh.length, capped: out.capped, partial: out.partial, gaps: out.gaps, gapKinds: out.gapKinds, notes: out.notes, ...(out.error && { error: out.error }) })
  }
  return { resources, edges, runs, partialProviders: [...partialProviders], partialKinds }
}

// ---- drift: what changed between two inventories ---------------------------------------------
const stable = (value) => JSON.stringify(value, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((x) => [x, v[x]])) : v))
const shapeOf = (r) => stable({ kind: r.kind, name: r.name, region: r.region ?? null, parentId: r.parentId ?? null, attrs: r.attrs || {} })

/**
 * Drift between the last inventory and this one, across every provider: added, removed and changed
 * resources (by id), and added/removed edges. A provider whose run failed, was capped or read only
 * part of the estate this time (failedProviders, or inventoryAll's partialProviders) is left out of
 * `removed`, so a failed or cut-short read never looks like a deleted estate; so is a kind that was not fully
 * read (inventoryAll's partialKinds).
 */
export function diffInventory(before = {}, after = {}, { failedProviders = [], partialProviders = [], partialKinds = {} } = {}) {
  const failed = new Set([...failedProviders, ...partialProviders])
  const unsure = (r) => failed.has(r?.provider) || Boolean(partialKinds[r?.provider]?.includes(r?.kind))
  const prev = new Map((before.resources || []).map((r) => [r.id, r]))
  const next = new Map((after.resources || []).map((r) => [r.id, r]))
  const added = []
  const changed = []
  const removed = []
  for (const [id, r] of next) {
    const old = prev.get(id)
    if (!old) added.push(id)
    else if (shapeOf(old) !== shapeOf(r)) changed.push({ id, fields: ['kind', 'name', 'region', 'parentId', 'attrs'].filter((f) => stable(old[f] ?? null) !== stable(r[f] ?? null)) })
  }
  for (const [id, r] of prev) if (!next.has(id) && !unsure(r)) removed.push(id)
  const ek = (e) => `${e.from}\n${e.to}\n${e.kind}`
  const pe = new Set((before.edges || []).map(ek))
  const ne = new Set((after.edges || []).map(ek))
  const known = (id) => prev.get(id) || next.get(id)
  const edgesAdded = [...ne].filter((k) => !pe.has(k)).map((k) => { const [from, to, kind] = k.split('\n'); return { from, to, kind } })
  const edgesRemoved = [...pe].filter((k) => !ne.has(k)).map((k) => { const [from, to, kind] = k.split('\n'); return { from, to, kind } })
    .filter((e) => !unsure(known(e.from)) && !unsure(known(e.to)))
  return { added, removed, changed, edgesAdded, edgesRemoved, quiet: !added.length && !removed.length && !changed.length && !edgesAdded.length && !edgesRemoved.length }
}

export default Object.freeze({ PROVIDERS, RESOURCE_KINDS, CONNECT_KINDS, getProvider, providerIds, providerCard, providerCards, readOnlyCheck, normalizeInventory, runInventory, inventoryAll, diffInventory })
