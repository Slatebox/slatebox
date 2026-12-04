// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// What Slatebox reads from a Kubernetes cluster, and the small shape it keeps. One module for both
// ways in: the in-cluster reporter (enterprise/infra-agent/kubernetes/reporter.mjs) and, on a
// self-hosted install, a kubeconfig on the server (kube-config.mjs). Read-only by design: the only
// call is get(path), a GET of a list endpoint in RESOURCES, paged with limit/continue.
//
// Each item is cut down to an allowlist (reduce*): names, labels a diagram needs, replicas, images,
// ports, routing rules, which ConfigMaps and claims a workload names. Never Secrets (not even read),
// never ConfigMap contents (asked for as metadata only, and dropped again here), never env values,
// annotations, pod specs, logs or IP plans. The server runs the same allowlist again on what it
// receives (sanitizeSnapshot), so nothing else is kept even if a reporter sends it.

export const SNAPSHOT_VERSION = 1

// The list endpoints, in the order they are read. The ClusterRole (manifest.mjs, the Helm chart)
// grants get and list on exactly these and nothing else (no watch: it never streams).
export const RESOURCES = Object.freeze([
  { key: 'namespaces', group: '', version: 'v1', plural: 'namespaces' },
  { key: 'nodes', group: '', version: 'v1', plural: 'nodes' },
  { key: 'deployments', group: 'apps', version: 'v1', plural: 'deployments' },
  { key: 'statefulsets', group: 'apps', version: 'v1', plural: 'statefulsets' },
  { key: 'daemonsets', group: 'apps', version: 'v1', plural: 'daemonsets' },
  { key: 'services', group: '', version: 'v1', plural: 'services' },
  { key: 'ingresses', group: 'networking.k8s.io', version: 'v1', plural: 'ingresses' },
  { key: 'gateways', group: 'gateway.networking.k8s.io', version: 'v1', plural: 'gateways', optional: true },
  // metadata only: the API server sends names and labels, never data (PartialObjectMetadataList)
  { key: 'configmaps', group: '', version: 'v1', plural: 'configmaps', metadataOnly: true },
  { key: 'persistentvolumeclaims', group: '', version: 'v1', plural: 'persistentvolumeclaims' },
])

export const COLLECT_LIMITS = Object.freeze({ pageSize: 500, maxPerKind: 5000, maxPages: 50 })
export const METADATA_ACCEPT = 'application/json;as=PartialObjectMetadataList;g=meta.k8s.io;v=v1,application/json'

/** The list path for a resource, with its page. */
export function listPath(resource, { limit, cont } = {}) {
  const base = resource.group ? `/apis/${resource.group}/${resource.version}/${resource.plural}` : `/api/${resource.version}/${resource.plural}`
  const query = new URLSearchParams()
  if (limit) query.set('limit', String(limit))
  if (cont) query.set('continue', cont)
  const text = query.toString()
  return text ? `${base}?${text}` : base
}

/** Every path collect() may ask for (the read-only guard test checks each call against these). */
export const ALLOWED_PATH = new RegExp(`^(/version|${RESOURCES.map((r) => listPath(r).replace(/\./g, '\\.')).join('|')})(\\?(limit=\\d+)(&continue=[^&]+)?)?$`)

// Labels worth keeping (where a node runs, which pool, what it is); others are dropped.
const NODE_LABELS = [
  'topology.kubernetes.io/region', 'topology.kubernetes.io/zone', 'failure-domain.beta.kubernetes.io/region', 'failure-domain.beta.kubernetes.io/zone',
  'node.kubernetes.io/instance-type', 'beta.kubernetes.io/instance-type', 'kubernetes.io/os', 'kubernetes.io/arch',
  'eks.amazonaws.com/nodegroup', 'karpenter.sh/nodepool', 'cloud.google.com/gke-nodepool', 'kubernetes.azure.com/agentpool', 'agentpool',
  'doks.digitalocean.com/node-pool', 'lke.linode.com/pool-id', 'k8s.scaleway.com/pool-name', 'hcloud/node-group', 'vke.vultr.com/node-pool',
  'node.kubernetes.io/pool', 'node-role.kubernetes.io/control-plane',
]
const KEEP_LABEL = /^(app|app\.kubernetes\.io\/(name|instance|component|part-of|version)|component|tier|role|k8s-app)$/

const str = (value, max = 253) => (typeof value === 'string' && value ? value.slice(0, max) : undefined)
const int = (value) => (Number.isFinite(value) ? Math.trunc(value) : undefined)
const clean = (object) => Object.fromEntries(Object.entries(object).filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length)))

function pickLabels(labels, keep) {
  const out = {}
  if (!labels || typeof labels !== 'object') return out
  for (const [key, value] of Object.entries(labels)) {
    if (Object.keys(out).length >= 20) break
    if (typeof value !== 'string' || key.length > 120) continue
    if (keep(key)) out[key] = value.slice(0, 63)
  }
  return out
}
const appLabels = (labels) => pickLabels(labels, (key) => KEEP_LABEL.test(key))
// selectors are matched against templates, so they keep every key (values only, capped)
const selectorLabels = (labels) => pickLabels(labels, () => true)

export function reduceNamespace(item) {
  return clean({ name: str(item?.metadata?.name), labels: appLabels(item?.metadata?.labels) })
}

export function reduceNode(item) {
  const conditions = Array.isArray(item?.status?.conditions) ? item.status.conditions : []
  const ready = conditions.find((c) => c?.type === 'Ready')
  return clean({
    name: str(item?.metadata?.name),
    labels: pickLabels(item?.metadata?.labels, (key) => NODE_LABELS.includes(key)),
    providerID: str(item?.spec?.providerID, 300),
    ready: ready ? ready.status === 'True' : undefined,
    capacity: item?.status?.capacity ? clean({ cpu: str(item.status.capacity.cpu, 20), memory: str(item.status.capacity.memory, 20) }) : undefined,
    kubeletVersion: str(item?.status?.nodeInfo?.kubeletVersion, 40),
  })
}

// Which ConfigMaps and claims a pod template names (names only; never env values, never Secrets).
function templateRefs(spec) {
  const configMaps = new Set()
  const claims = new Set()
  for (const volume of Array.isArray(spec?.volumes) ? spec.volumes : []) {
    if (str(volume?.configMap?.name)) configMaps.add(volume.configMap.name)
    if (str(volume?.persistentVolumeClaim?.claimName)) claims.add(volume.persistentVolumeClaim.claimName)
    for (const source of Array.isArray(volume?.projected?.sources) ? volume.projected.sources : []) if (str(source?.configMap?.name)) configMaps.add(source.configMap.name)
  }
  const containers = [...(Array.isArray(spec?.containers) ? spec.containers : []), ...(Array.isArray(spec?.initContainers) ? spec.initContainers : [])]
  for (const container of containers) {
    for (const from of Array.isArray(container?.envFrom) ? container.envFrom : []) if (str(from?.configMapRef?.name)) configMaps.add(from.configMapRef.name)
    for (const env of Array.isArray(container?.env) ? container.env : []) if (str(env?.valueFrom?.configMapKeyRef?.name)) configMaps.add(env.valueFrom.configMapKeyRef.name)
  }
  return { configMaps: [...configMaps].slice(0, 50), claims: [...claims].slice(0, 50) }
}

export function reduceWorkload(item, kind) {
  const spec = item?.spec?.template?.spec
  const containers = Array.isArray(spec?.containers) ? spec.containers : []
  const refs = templateRefs(spec)
  const claimTemplates = (Array.isArray(item?.spec?.volumeClaimTemplates) ? item.spec.volumeClaimTemplates : []).map((t) => str(t?.metadata?.name)).filter(Boolean)
  return clean({
    kind,
    namespace: str(item?.metadata?.namespace),
    name: str(item?.metadata?.name),
    labels: appLabels(item?.metadata?.labels),
    selector: selectorLabels(item?.spec?.selector?.matchLabels),
    templateLabels: selectorLabels(item?.spec?.template?.metadata?.labels),
    replicas: kind === 'DaemonSet' ? int(item?.status?.desiredNumberScheduled) : int(item?.spec?.replicas),
    readyReplicas: kind === 'DaemonSet' ? int(item?.status?.numberReady) : int(item?.status?.readyReplicas),
    images: containers.map((c) => str(c?.image, 300)).filter(Boolean).slice(0, 20),
    ports: containers.flatMap((c) => (Array.isArray(c?.ports) ? c.ports : []).map((p) => int(p?.containerPort))).filter((p) => p !== undefined).slice(0, 20),
    serviceAccount: str(spec?.serviceAccountName),
    configMaps: refs.configMaps,
    claims: [...refs.claims, ...claimTemplates].slice(0, 50),
  })
}

export function reduceService(item) {
  const ingress = Array.isArray(item?.status?.loadBalancer?.ingress) ? item.status.loadBalancer.ingress : []
  return clean({
    namespace: str(item?.metadata?.namespace),
    name: str(item?.metadata?.name),
    labels: appLabels(item?.metadata?.labels),
    type: str(item?.spec?.type, 20) || 'ClusterIP',
    selector: selectorLabels(item?.spec?.selector),
    ports: (Array.isArray(item?.spec?.ports) ? item.spec.ports : []).slice(0, 20).map((p) => clean({ name: str(p?.name, 63), port: int(p?.port), targetPort: int(p?.targetPort) ?? str(p?.targetPort, 63), protocol: str(p?.protocol, 10) })),
    externalName: str(item?.spec?.externalName),
    external: ingress.map((i) => str(i?.hostname) || str(i?.ip, 45)).filter(Boolean).slice(0, 5),
  })
}

export function reduceIngress(item) {
  const backends = []
  const add = (host, path, backend) => {
    const service = str(backend?.service?.name)
    if (!service) return
    backends.push(clean({ host: str(host), path: str(path, 200), service, port: int(backend?.service?.port?.number) ?? str(backend?.service?.port?.name, 63) }))
  }
  if (item?.spec?.defaultBackend) add(undefined, undefined, item.spec.defaultBackend)
  for (const rule of Array.isArray(item?.spec?.rules) ? item.spec.rules : []) {
    for (const path of Array.isArray(rule?.http?.paths) ? rule.http.paths : []) add(rule?.host, path?.path, path?.backend)
  }
  return clean({
    namespace: str(item?.metadata?.namespace),
    name: str(item?.metadata?.name),
    className: str(item?.spec?.ingressClassName),
    hosts: [...new Set((Array.isArray(item?.spec?.rules) ? item.spec.rules : []).map((r) => str(r?.host)).filter(Boolean))].slice(0, 20),
    backends: backends.slice(0, 50),
    tls: Array.isArray(item?.spec?.tls) && item.spec.tls.length > 0,
  })
}

export function reduceGateway(item) {
  return clean({
    namespace: str(item?.metadata?.namespace),
    name: str(item?.metadata?.name),
    className: str(item?.spec?.gatewayClassName),
    listeners: (Array.isArray(item?.spec?.listeners) ? item.spec.listeners : []).slice(0, 20).map((l) => clean({ name: str(l?.name, 63), protocol: str(l?.protocol, 20), port: int(l?.port), hostname: str(l?.hostname) })),
  })
}

// names only: whatever the server sent, nothing but the name and namespace is kept
export function reduceConfigMap(item) {
  return clean({ namespace: str(item?.metadata?.namespace), name: str(item?.metadata?.name) })
}

export function reduceClaim(item) {
  return clean({
    namespace: str(item?.metadata?.namespace),
    name: str(item?.metadata?.name),
    storageClass: str(item?.spec?.storageClassName),
    size: str(item?.spec?.resources?.requests?.storage, 20) || str(item?.status?.capacity?.storage, 20),
    accessModes: (Array.isArray(item?.spec?.accessModes) ? item.spec.accessModes : []).map((m) => str(m, 30)).filter(Boolean).slice(0, 4),
    phase: str(item?.status?.phase, 20),
  })
}

export const REDUCERS = Object.freeze({
  namespaces: reduceNamespace,
  nodes: reduceNode,
  deployments: (item) => reduceWorkload(item, 'Deployment'),
  statefulsets: (item) => reduceWorkload(item, 'StatefulSet'),
  daemonsets: (item) => reduceWorkload(item, 'DaemonSet'),
  services: reduceService,
  ingresses: reduceIngress,
  gateways: reduceGateway,
  configmaps: reduceConfigMap,
  persistentvolumeclaims: reduceClaim,
})

/**
 * Reads the cluster, one list at a time, following continue tokens.
 * get(path, { accept }) → parsed JSON; throws an error with .status for an HTTP failure.
 * → a snapshot { v, cluster: { name, version }, collectedAt, items: { <key>: [...] }, truncated: { <key>: true }, skipped: { <key>: reason } }
 */
export async function collect(get, { clusterName = '', clock = Date.now, limits = COLLECT_LIMITS } = {}) {
  const items = {}
  const truncated = {}
  const skipped = {}
  let version
  try {
    const info = await get('/version')
    version = str(info?.gitVersion, 40)
  } catch { /* the version is a nicety */ }
  for (const resource of RESOURCES) {
    const list = []
    let cont = ''
    let pages = 0
    try {
      do {
        const page = await get(listPath(resource, { limit: limits.pageSize, cont }), resource.metadataOnly ? { accept: METADATA_ACCEPT } : {})
        pages += 1
        for (const item of Array.isArray(page?.items) ? page.items : []) {
          if (list.length >= limits.maxPerKind) {
            truncated[resource.key] = true
            break
          }
          list.push(REDUCERS[resource.key](item))
        }
        cont = typeof page?.metadata?.continue === 'string' ? page.metadata.continue : ''
        if (truncated[resource.key]) break
        if (cont && pages >= limits.maxPages) {
          truncated[resource.key] = true
          break
        }
      } while (cont)
    } catch (error) {
      // a cluster without the Gateway API answers 404; a role without access answers 403
      skipped[resource.key] = error?.status === 404 ? 'not_installed' : error?.status === 403 ? 'forbidden' : 'error'
      if (!resource.optional || error?.status !== 404) list.length = 0
    }
    items[resource.key] = list
  }
  return clean({
    v: SNAPSHOT_VERSION,
    cluster: clean({ name: str(clusterName, 100), version }),
    collectedAt: new Date(clock()).toISOString(),
    items,
    truncated: Object.keys(truncated).length ? truncated : undefined,
    skipped: Object.keys(skipped).length ? skipped : undefined,
  })
}
