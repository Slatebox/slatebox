// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The Kubernetes provider for Living architecture's infrastructure view: any cluster (EKS, GKE, AKS,
// DOKS, LKE, Kapsule, k3s on Hetzner, kind). Connect kind 'agent': a one-line install of a small
// read-only reporter in the cluster, which posts snapshots out to Slatebox (../kubernetes). Slatebox
// never connects in. On a self-hosted install an admin may instead name a kubeconfig on the server
// (mode 'kubeconfig'), read live with the same GET-only collector.
//
// inventory(ctx, { regions }) → { resources, edges, notes, capped?, observedAt }
//   ctx: { connection: { id, name, mode: 'agent'|'kubeconfig', kubeconfig?: { path, context? } },
//          snapshots: { latest(connectionId) → { receivedAt, snapshot } | null },
//          kube?: { get(path) }, via, clock, limits?: { maxResources } }
// Resource kinds used: cluster, nodePool, compute (nodes), namespace, workload, service,
// loadBalancer (Services of type LoadBalancer), ingress (Ingresses and Gateways). Edges: 'routes'
// (load balancer → service, ingress → service, service → workload). Parents: cluster → node pool →
// node; cluster → namespace → workload, service, ingress.
import { collect } from '../kubernetes/collect.mjs'
import { sanitizeSnapshot } from '../kubernetes/sanitize.mjs'
import { kubeconfigClient } from '../kubernetes/kube-config.mjs'
import { RESOURCES } from '../kubernetes/collect.mjs'
import { rbacRules } from '../kubernetes/manifest.mjs'

export const INVENTORY_LIMITS = Object.freeze({ maxResources: 2000, staleMinutes: 30 })

const REGION_LABELS = ['topology.kubernetes.io/region', 'failure-domain.beta.kubernetes.io/region']
const ZONE_LABELS = ['topology.kubernetes.io/zone', 'failure-domain.beta.kubernetes.io/zone']
const TYPE_LABELS = ['node.kubernetes.io/instance-type', 'beta.kubernetes.io/instance-type']
const POOL_LABELS = ['eks.amazonaws.com/nodegroup', 'karpenter.sh/nodepool', 'cloud.google.com/gke-nodepool', 'kubernetes.azure.com/agentpool', 'agentpool', 'doks.digitalocean.com/node-pool', 'lke.linode.com/pool-id', 'k8s.scaleway.com/pool-name', 'hcloud/node-group', 'vke.vultr.com/node-pool', 'node.kubernetes.io/pool']
// where the nodes run, from their providerID (aws:///eu-west-1a/i-0abc → aws)
const HOSTS = { aws: 'AWS', gce: 'Google Cloud', azure: 'Azure', digitalocean: 'DigitalOcean', linode: 'Akamai (Linode)', scaleway: 'Scaleway', hcloud: 'Hetzner', vultr: 'Vultr', ovhcloud: 'OVHcloud', openstack: 'OpenStack', k3s: 'k3s', kind: 'kind' }

const firstLabel = (labels, keys) => keys.map((key) => labels?.[key]).find(Boolean)
const mode = (values) => {
  const counts = new Map()
  for (const value of values) if (value) counts.set(value, (counts.get(value) || 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0]
}
const selects = (selector, labels) => {
  const keys = Object.keys(selector || {})
  return keys.length > 0 && keys.every((key) => labels?.[key] === selector[key])
}

export const card = Object.freeze({
  id: 'kubernetes',
  name: 'Kubernetes',
  summary: 'Draws your clusters: node pools, namespaces, workloads, services and how traffic reaches them.',
  worksWith: ['Amazon EKS', 'Google GKE', 'Azure AKS', 'DigitalOcean DOKS', 'Akamai LKE', 'Scaleway Kapsule', 'k3s (Hetzner and others)', 'any conformant cluster'],
  reads: ['Namespaces', 'Nodes and node pools (region, zone, machine type)', 'Deployments, StatefulSets and DaemonSets (replicas, images)', 'Services and load balancers', 'Ingresses and Gateways (hosts, paths, backends)', 'ConfigMap names (never their contents)', 'Volume claims (size, storage class)'],
  neverReads: ['Secrets', 'ConfigMap contents', 'Environment values', 'Pod logs', 'Annotations'],
  neverDoes: ['Change anything in the cluster', 'Open a connection into the cluster'],
  connect: {
    button: 'Connect a cluster',
    steps: ['Name the cluster in Slatebox.', 'Run the one-line command it gives you (kubectl apply), or install the Helm chart.', 'The reporter sends its first snapshot within a minute.'],
    remove: 'Disconnect in Slatebox, then run the command it shows to remove the reporter.',
  },
  selfHost: 'On your own Slatebox server, an admin can also name a kubeconfig file instead of installing the reporter.',
})

export function inventoryFromSnapshot(snapshot, { connectionId, clusterName, regions = [], limits = INVENTORY_LIMITS } = {}) {
  const items = snapshot?.items || {}
  const notes = []
  const nodes = items.nodes || []
  const region = mode(nodes.map((n) => firstLabel(n.labels, REGION_LABELS)))
  const host = mode(nodes.map((n) => (/^([a-z0-9-]+):\/\//.exec(n.providerID || '') || [])[1]))
  if (Array.isArray(regions) && regions.length) {
    if (region && !regions.includes(region)) return { resources: [], edges: [], notes: [`The cluster runs in ${region}, which is not one of the regions asked for.`] }
    if (!region) notes.push('The nodes name no region, so the cluster is shown whatever regions were asked for.')
  }
  const p = `k8s/${connectionId}`
  const ids = { cluster: `${p}/cluster` }
  const out = []
  const add = (rank, resource) => out.push({ rank, resource: { provider: 'kubernetes', region: region || null, ...resource } })
  add(0, { id: ids.cluster, kind: 'cluster', name: clusterName || snapshot?.cluster?.name || 'cluster', parentId: null, attrs: { version: snapshot?.cluster?.version || null, hostedOn: HOSTS[host] || host || null, nodes: nodes.length } })
  // node pools, then nodes in them
  const poolOf = (node) => String(firstLabel(node.labels, POOL_LABELS) || 'default')
  const pools = new Map()
  for (const node of nodes) pools.set(poolOf(node), [...(pools.get(poolOf(node)) || []), node])
  for (const [pool, members] of pools) {
    add(1, { id: `${p}/nodepool/${pool}`, kind: 'nodePool', name: pool, parentId: ids.cluster, attrs: { nodes: members.length, instanceType: mode(members.map((n) => firstLabel(n.labels, TYPE_LABELS))) || null, ready: members.filter((n) => n.ready).length } })
  }
  for (const node of nodes) {
    add(7, { id: `${p}/node/${node.name}`, kind: 'compute', name: node.name, parentId: `${p}/nodepool/${poolOf(node)}`, attrs: { zone: firstLabel(node.labels, ZONE_LABELS) || null, instanceType: firstLabel(node.labels, TYPE_LABELS) || null, ready: node.ready ?? null, cpu: node.capacity?.cpu || null, memory: node.capacity?.memory || null, kubelet: node.kubeletVersion || null } })
  }
  // namespaces (and any a workload names that the list missed)
  const nsId = (ns) => `${p}/ns/${ns}`
  const namespaced = ['deployments', 'statefulsets', 'daemonsets', 'services', 'ingresses', 'gateways'].flatMap((key) => items[key] || [])
  const namespaces = new Set([...(items.namespaces || []).map((n) => n.name), ...namespaced.map((i) => i.namespace).filter(Boolean)])
  const configMapsIn = new Map()
  for (const cm of items.configmaps || []) configMapsIn.set(cm.namespace, (configMapsIn.get(cm.namespace) || 0) + 1)
  const claims = new Map((items.persistentvolumeclaims || []).map((c) => [`${c.namespace}/${c.name}`, c]))
  for (const ns of namespaces) add(2, { id: nsId(ns), kind: 'namespace', name: ns, parentId: ids.cluster, attrs: { configMaps: configMapsIn.get(ns) || 0 } })
  // workloads
  const workloads = []
  for (const key of ['deployments', 'statefulsets', 'daemonsets']) {
    for (const w of items[key] || []) {
      const id = `${p}/ns/${w.namespace}/${String(w.kind || key).toLowerCase()}/${w.name}`
      workloads.push({ id, w })
      const volumes = (w.claims || []).map((name) => claims.get(`${w.namespace}/${name}`)).filter(Boolean).map((c) => ({ name: c.name, size: c.size || null, storageClass: c.storageClass || null }))
      add(6, { id, kind: 'workload', name: w.name, parentId: nsId(w.namespace), attrs: { workloadKind: w.kind || null, replicas: w.replicas ?? null, ready: w.readyReplicas ?? null, images: w.images || [], ports: w.ports || [], configMaps: w.configMaps || [], volumes, stateful: w.kind === 'StatefulSet' || volumes.length > 0 } })
    }
  }
  // services, their load balancers, and which workloads they reach
  const edges = []
  const serviceId = (ns, name) => `${p}/ns/${ns}/service/${name}`
  for (const s of items.services || []) {
    const id = serviceId(s.namespace, s.name)
    add(5, { id, kind: 'service', name: s.name, parentId: nsId(s.namespace), attrs: { type: s.type || 'ClusterIP', ports: (s.ports || []).map((port) => port.port).filter(Boolean), externalName: s.externalName || null } })
    if (s.type === 'LoadBalancer') {
      const lb = `${p}/ns/${s.namespace}/loadbalancer/${s.name}`
      add(3, { id: lb, kind: 'loadBalancer', name: (s.external || [])[0] || s.name, parentId: nsId(s.namespace), attrs: { service: s.name, addresses: s.external || [], ports: (s.ports || []).map((port) => port.port).filter(Boolean) } })
      edges.push({ from: lb, to: id, kind: 'routes' })
    }
    for (const { id: wid, w } of workloads) if (w.namespace === s.namespace && selects(s.selector, w.templateLabels)) edges.push({ from: id, to: wid, kind: 'routes' })
  }
  for (const i of items.ingresses || []) {
    const id = `${p}/ns/${i.namespace}/ingress/${i.name}`
    add(4, { id, kind: 'ingress', name: i.name, parentId: nsId(i.namespace), attrs: { className: i.className || null, hosts: i.hosts || [], tls: Boolean(i.tls) } })
    const seen = new Set()
    for (const b of i.backends || []) {
      const to = serviceId(i.namespace, b.service)
      if (seen.has(to)) continue
      seen.add(to)
      edges.push({ from: id, to, kind: 'routes' })
    }
  }
  for (const g of items.gateways || []) {
    add(4, { id: `${p}/ns/${g.namespace}/gateway/${g.name}`, kind: 'ingress', name: g.name, parentId: nsId(g.namespace), attrs: { gateway: true, className: g.className || null, listeners: (g.listeners || []).map((l) => ({ protocol: l.protocol || null, port: l.port ?? null, hostname: l.hostname || null })) } })
  }
  // the cap: most useful first (cluster, pools, namespaces, entry points, services, workloads, nodes)
  out.sort((a, b) => a.rank - b.rank)
  const max = limits.maxResources
  const kept = out.slice(0, max).map((entry) => entry.resource)
  let capped
  if (out.length > max) {
    const byKind = {}
    for (const { resource } of out.slice(max)) byKind[resource.kind] = (byKind[resource.kind] || 0) + 1
    capped = { limit: max, total: out.length, dropped: out.length - max, byKind }
    notes.push(`Showing ${max} of ${out.length} resources; left out: ${Object.entries(byKind).map(([kind, n]) => `${n} ${kind}`).join(', ')}.`)
  }
  const keptIds = new Set(kept.map((r) => r.id))
  // a parent that was capped away: hang the child on the cluster instead
  for (const r of kept) if (r.parentId && !keptIds.has(r.parentId)) r.parentId = ids.cluster
  const keptEdges = edges.filter((e) => keptIds.has(e.from) && keptIds.has(e.to))
  for (const [key, flag] of Object.entries(snapshot?.truncated || {})) if (flag) notes.push(`The reporter sent only part of the ${key} list (its own cap).`)
  for (const [key, reason] of Object.entries(snapshot?.skipped || {})) {
    if (key === 'gateways' && reason === 'not_installed') continue
    notes.push(reason === 'forbidden' ? `The reporter may not read ${key}; check its ClusterRole.` : `The reporter could not read ${key}.`)
  }
  // lists the reporter could not read or cut short: drift never reads their missing items as removed
  const incomplete = [
    ...Object.entries(snapshot?.truncated || {}).filter(([, flag]) => flag).map(([key]) => key),
    ...Object.entries(snapshot?.skipped || {}).filter(([key, reason]) => !(key === 'gateways' && reason === 'not_installed')).map(([key]) => key),
  ]
  return { resources: kept, edges: keptEdges, notes, ...(capped && { capped }), ...(incomplete.length && { incomplete }) }
}

/** The adapter: { id, name, connect, card, inventory } */
const kubernetes = Object.freeze({
  id: 'kubernetes',
  name: 'Kubernetes',
  connect: Object.freeze({
    kind: 'agent',
    // what the reporter's ClusterRole grants: get and list on these, nothing else (no watch: it never streams)
    scopes: Object.freeze(rbacRules().flatMap((rule) => rule.resources.map((resource) => `${rule.apiGroups[0] || 'core'}/${resource}:${rule.verbs.join(',')}`))),
    help: 'Install a small read-only reporter in the cluster with one kubectl command (or the Helm chart). It sends names, workloads, services and routing to Slatebox every 5 minutes. It never reads Secrets or ConfigMap contents, and Slatebox never connects in.',
  }),
  card,
  resources: RESOURCES.map((r) => r.key),
  async inventory(ctx, { regions = [] } = {}) {
    const connection = ctx?.connection
    if (!connection?.id) throw Object.assign(new Error('There is no cluster connection.'), { code: 'not_connected' })
    const clock = ctx.clock || Date.now
    const limits = { ...INVENTORY_LIMITS, ...(ctx.limits || {}) }
    let snapshot
    let observedAt
    const notes = []
    if (connection.mode === 'kubeconfig') {
      const client = ctx.kube || kubeconfigClient(connection.kubeconfig, { via: ctx.via })
      snapshot = sanitizeSnapshot(await collect(client.get, { clusterName: connection.name, clock })).snapshot
      observedAt = snapshot.collectedAt
    } else {
      const latest = await ctx.snapshots?.latest(connection.id)
      if (!latest) return { resources: [], edges: [], notes: ['No snapshot yet. Install the reporter with the command Slatebox gave you; the first snapshot comes within a minute.'], observedAt: null }
      snapshot = latest.snapshot
      observedAt = new Date(latest.receivedAt).toISOString()
      const minutes = Math.floor((clock() - new Date(latest.receivedAt).getTime()) / 60_000)
      if (minutes > limits.staleMinutes) notes.push(`The last snapshot is ${minutes} minutes old; the reporter may have stopped.`)
    }
    const out = inventoryFromSnapshot(snapshot, { connectionId: connection.id, clusterName: connection.name, regions, limits })
    return { ...out, notes: [...notes, ...out.notes], observedAt }
  },
})

export default kubernetes
