// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// One registry run (enterprise/server/infra/registry.mjs inventoryAll) as the answer the infrastructure
// recipe reads from every cloud: { provider, ok, kinds, partial, regions, resources: [{ id, kind, name,
// region, status, auto?, ns? }] } (read.mjs gives the same for the hosted MCP clouds and Hetzner). Pure.
//
// Nothing is called missing where the run could not show it (drift.mjs reads `partial`):
//   - a provider in inventoryAll's partialProviders (a cap, a list that failed for a passing reason, a
//     connection that did not answer): every kind it lists is partial, so unread is never "not running"
//   - a provider with any list not read at all this run, steady refusals included (gaps: the role may not
//     read RDS, an API is off): the kinds those lists hold when the provider names them (Google Cloud: a list
//     that failed for a passing reason too, or one region that did not answer), else every kind
//   - Kubernetes: its reporter shows what one cluster runs, and a repository's manifest may be for another
//     cluster, so its workloads are never called missing; only "running, not in any repository"
// What a cloud makes on its own for something else is marked auto (never drift): a managed cluster's nodes,
// node pools, the volumes and load balancers it asks for, a cluster's own system namespaces, and what every
// account or network starts with (an AWS default VPC and its "default" security group, Google Cloud's
// default-allow rules, Scaleway's default VPC and security group).
// A run with lists not read at all (gaps) whose kinds are not named is marked unread: what it did not list
// is never counted as gone (where they are named, run.mjs leaves the partial kinds out of that count).
import { infraProvider } from '../../../../common/recipes/infra-providers.mjs'
import { madeByCloud } from './read.mjs'

// the registry's kinds as the drift check's (resources.mjs); the rest is not what a diagram is about
const KIND_OF = Object.freeze({
  compute: 'server', network: 'network', firewall: 'firewall', loadBalancer: 'loadbalancer', database: 'database',
  cache: 'cache', queue: 'queue', bucket: 'bucket', dns: 'domain', cdn: 'cdn', cluster: 'cluster', function: 'function',
  container: 'app', service: 'app',
})
// managed Kubernetes nodes and what a cluster makes, by name, across the clouds
const NODE_NAME = /^(gke-|aks-|eks-|lke\d+-|scw-[\w-]*-pool-|k8s-|pvc-)/i
// a cluster's own system namespaces (and the usual add-ons' own)
const SYSTEM_NS = /^(kube-|gke-|gmp-|aks-|calico-|tigera-|cattle-|local-path-storage$)|-system$/i
const SAFE = /^[\w .:@/()-]{1,120}$/
const clean = (v) => {
  const t = `${v ?? ''}`.trim()
  return SAFE.test(t) ? t : null
}
const SIGN_IN = /needs_sign_in|signed_out|sign_in|not_connected|unauthorized|401/i
// what an account or network starts with: flagged default by the cloud, AWS's reserved "default" security
// group (and any network named default), Google Cloud's rules on its default network
const startsWith = (providerId, kind, name, attrs) => attrs.isDefault === true || attrs.is_default === true || attrs.project_default === true
  || /^default$/i.test(name) || (providerId === 'gcp' && kind === 'firewall' && /^default-allow-/i.test(name))

/**
 * inv: inventoryAll's answer ({ resources, runs, partialProviders }) for one provider's connections.
 * → the recipe's answer for that provider.
 */
export function liveFromInventory(providerId, inv = {}, { regions = [] } = {}) {
  const p = infraProvider(providerId)
  const runs = Array.isArray(inv.runs) ? inv.runs : []
  if (!runs.length) return { provider: providerId, ok: false, error: 'sign_in_needed' }
  if (runs.every((r) => r.error)) {
    const signIn = runs.some((r) => SIGN_IN.test(`${r.error?.code ?? ''}`))
    return { provider: providerId, ok: false, error: signIn ? 'sign_in_needed' : `${runs[0].error?.code || 'unreachable'}`.slice(0, 60) }
  }
  const all = Array.isArray(inv.resources) ? inv.resources : []
  const byId = new Map(all.map((r) => [r.id, r]))
  const kinds = [...(p?.kinds || [])]
  const k8s = providerId === 'kubernetes'
  const partialRun = (inv.partialProviders || []).includes(providerId) || runs.some((r) => r.error)
  const gaps = runs.some((r) => (r.gaps || 0) > 0)
  // the kinds the lists not read would have shown, when every gap names them (runs[].gapKinds)
  const named = gaps && runs.every((r) => !r.gaps || Array.isArray(r.gapKinds))
  const gapKinds = named ? kinds.filter((k) => runs.some((r) => (r.gapKinds || []).some((x) => KIND_OF[x] === k))) : kinds
  const resources = []
  for (const r of all) {
    if (r.provider && r.provider !== providerId) continue
    const kind = k8s ? (r.kind === 'workload' ? 'workload' : null) : KIND_OF[r.kind]
    if (!kind) continue
    const name = clean(r.name ?? r.id)
    if (!name) continue
    const parent = r.parentId ? byId.get(r.parentId) : null
    const attrs = r.attrs && typeof r.attrs === 'object' ? r.attrs : {}
    // a Kubernetes workload's namespace is its parent's name
    const ns = k8s ? clean(parent?.kind === 'namespace' ? parent.name : null) : null
    const auto = k8s
      ? Boolean(ns && SYSTEM_NS.test(ns))
      : NODE_NAME.test(name) || ['nodePool', 'cluster'].includes(parent?.kind) || madeByCloud({ name, tags: attrs.tags, labels: attrs.labels }) || startsWith(providerId, kind, name, attrs)
    resources.push({
      id: typeof r.id === 'string' && /^[\x21-\x7e]{1,300}$/.test(r.id) ? r.id : name, kind, name, region: clean(r.region), status: clean(attrs.status ?? attrs.state),
      ...(ns && { ns }), ...(auto && { auto: true }),
    })
  }
  const asked = Array.isArray(regions) ? regions.filter((r) => typeof r === 'string') : []
  // read in only some regions: picked ones, or AWS's one when none is (a whole account is not one read)
  const scoped = Boolean(p?.regionScoped) || asked.length > 0
  return {
    provider: providerId,
    ok: true,
    kinds,
    partial: partialRun || k8s ? kinds : gaps ? gapKinds : [],
    // the regions this run read, when it reads only some: a declared resource whose region is not known
    // is then never called missing (drift.mjs)
    ...(scoped && { regions: asked.length ? [...asked] : [...(p?.defaultRegions || [])], regionScoped: true }),
    ...(partialRun && { partialRun: true }),
    ...(gaps && !named && !partialRun && { unread: true }),
    resources,
    notes: runs.flatMap((r) => r.notes || []).slice(0, 10),
  }
}
