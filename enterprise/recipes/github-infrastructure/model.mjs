// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// A repository's infrastructure as a model, from its files' facts (extract.mjs), with no agent call:
//   resources   what the repository declares (Terraform resources, each Kubernetes cluster it deploys to,
//               each docker-compose file as a stack named by its folder with its services inside it, and
//               a Dockerfile that bundles several products as an image stack), with their kind, band,
//               role, provider, environment and network (a stack's services: stack, its key)
//   clusters    each Kubernetes cluster's namespaces, workloads, Services, Ingress hosts and claims
//   deploys     the GitHub Actions workflows that build, push or deploy, job by job
//   envs        the environments the files name (a folder like envs/prod, a workflow job's environment)
// Keys: res:<repo>:<tf id>, cl:<repo>:<name>, k8s:<repo>:<cluster>:<ns>/<Kind>/<name>, wf:<repo>:<file>.
import { roleOf } from '/imports/api/common/architecture/roles.mjs'
import { brandOf } from '/imports/api/common/architecture/element-look.mjs'
import { humanize } from '/imports/api/common/architecture/rules.mjs'
import { kindOf } from '/imports/api/common/architecture/extract/kinds.mjs'
import { BAND_OF, ROLE_OF, tfResource } from './resources.mjs'
import { TF_NAME_ATTRS } from './extract.mjs'

const ENV_WORDS = /^(prod|production|staging|stage|stg|preprod|uat|qa|test|testing|dev|development|preview|sandbox|demo)$/i
const ENV_FOLDERS = /^(envs?|environments?|stages?|live|overlays|workspaces?)$/i
const CANON = Object.freeze({ production: 'prod', stage: 'staging', stg: 'staging', development: 'dev', testing: 'test' })
const canonEnv = (word) => {
  const w = `${word}`.toLowerCase()
  return CANON[w] || w
}

/** The environment a file's path names (envs/prod/main.tf, k8s/overlays/staging/...), or null. */
export function envOfPath(path) {
  const parts = `${path}`.split('/').slice(0, -1)
  for (let k = 0; k < parts.length; k++) {
    if (ENV_WORDS.test(parts[k])) return canonEnv(parts[k])
    if (ENV_FOLDERS.test(parts[k]) && parts[k + 1] && /^[\w-]{1,30}$/.test(parts[k + 1]) && k + 1 < parts.length) return canonEnv(parts[k + 1])
  }
  const base = `${path}`.split('/').pop().replace(/\.(tf|ya?ml)$/, '')
  const m = base.match(/(?:^|[-_.])(prod|production|staging|stage|dev|development|test|qa|preview)$/i)
  return m ? canonEnv(m[1]) : null
}

const sortKey = (a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)

// an image without its registry's tag or digest: ghcr.io/slatebox/slatebox:2.9.1@sha256:… -> ghcr.io/slatebox/slatebox
const imageBase = (image) => (image && !/\$\{/.test(image) ? `${image}`.replace(/@sha256:[0-9a-f]+$/i, '').replace(/:[\w.-]+$/, '') : null)
const words = (name) => `${name}`.replace(/[-_.]+/g, ' ').replace(/^./, (c) => c.toUpperCase())
// the folder words that say nothing about a stack (apps/, kits/, one-click/, deploy/, docker/)
const GENERIC_DIRS = /^(apps?|kits?|one-click|deploy(ments?)?|docker|compose|infra(structure)?|ops|\.?github|src|config)$/i
/** A stack's name from its folders: self-host/compose.yaml -> "Self-host stack"; the root -> "<repo> stack". */
export function stackName(repo, files) {
  // (a folder named like the repository or its owner says nothing either: umbrel/slatebox is Umbrel's)
  const own = `${repo}`.toLowerCase().split('/')
  const nameOf = (file) => {
    const dirs = `${file}`.split('/').slice(0, -1).filter((d) => !GENERIC_DIRS.test(d) && !own.includes(d.toLowerCase()))
    return humanize(dirs.length ? dirs[dirs.length - 1] : `${repo}`.split('/').pop())
  }
  const names = [...new Set(files.map(nameOf))]
  return names.length === 1 ? `${names[0]} stack` : `${names.slice(0, 3).join(', ')}${names.length > 3 ? ` and ${names.length - 3} more` : ''} stacks`
}
const imageStackName = (repo, file) => stackName(repo, [file]).replace(/ stack$/, ' image')
// a compose service by its own name, or the product its image is when the name says less (mongo -> MongoDB)
const PRODUCT_NAMES = Object.freeze({ mongo: 'MongoDB', postgres: 'PostgreSQL', mysql: 'MySQL', mariadb: 'MariaDB', redis: 'Redis', valkey: 'Valkey', caddy: 'Caddy', nginx: 'nginx', traefik: 'Traefik', keycloak: 'Keycloak', cloudflared: 'Cloudflare Tunnel', rabbitmq: 'RabbitMQ', minio: 'MinIO' })
function serviceName(s) {
  const product = `${imageBase(s.image) || ''}`.split('/').pop()
  if (PRODUCT_NAMES[s.name]) return PRODUCT_NAMES[s.name]
  if (PRODUCT_NAMES[product] && (s.kind === 'store' || s.kind === 'queue')) return PRODUCT_NAMES[product]
  return words(s.name)
}
// the products a one-container image bundles, by its build stages' images and names
const BUNDLED_PRODUCTS = [
  [/\bmongo(db)?\b/i, { name: 'MongoDB', kind: 'database', role: 'database' }],
  [/\bcaddy\b/i, { name: 'Caddy', kind: 'service', role: 'proxy' }],
  [/\bnginx\b/i, { name: 'nginx', kind: 'service', role: 'proxy' }],
  [/\bkeycloak\b/i, { name: 'Keycloak', kind: 'service', role: 'auth' }],
  [/\bcloudflared\b/i, { name: 'Cloudflare Tunnel', kind: 'service', role: 'gateway' }],
  [/\bredis\b/i, { name: 'Redis', kind: 'cache', role: 'cache' }],
  [/\bpostgres\b/i, { name: 'PostgreSQL', kind: 'database', role: 'database' }],
  [/\bmeteor\b|\bnode\b/i, { name: 'App server', kind: 'service', role: 'service' }],
]

/** facts: { [path]: infraFacts }. → the model (plain JSON). */
export function buildInfraModel({ repo, sha = null, facts }) {
  const paths = Object.keys(facts || {}).sort()
  const resources = new Map()
  const edges = []
  const envs = new Set()
  const networks = new Map()
  const warnings = []

  // Terraform: the resources a diagram is about, joined by what they refer to
  const blocks = paths.flatMap((p) => (facts[p].terraform || []).map((b) => ({ ...b, file: b.file || p })))
  const byId = new Map()
  for (const b of blocks) {
    const env = envOfPath(b.file)
    const id = env ? `${env}/${b.id}` : b.id
    if (b.type === 'module') continue
    const what = tfResource(b.type)
    if (!what) continue
    if (env) envs.add(env)
    const key = `res:${repo}:${id}`
    if (resources.has(key)) continue
    const label = TF_NAME_ATTRS.map((a) => b.attrs?.[a]).find(Boolean) || b.name
    const r = {
      key, source: 'tf', type: b.type, tfId: b.id, name: label, tfName: b.name, kind: what.kind, band: BAND_OF[what.kind] || 'other',
      role: what.role, provider: what.provider, icon: what.icon, env, file: b.file,
      region: b.attrs?.region || b.attrs?.location || b.attrs?.zone || b.attrs?.datacenter || null,
      size: b.attrs?.size || b.attrs?.server_type || b.attrs?.plan || b.attrs?.instance_type || b.attrs?.machine_type || b.attrs?.flavor_name || null,
      ...(b.attrs?.engine && { engine: b.attrs.engine }),
      // a name Terraform fills in (drift matches it as a pattern, never by the block's label), and a
      // block that makes any number of resources (count, for_each)
      ...(b.namePattern && { namePattern: b.namePattern }),
      ...(b.many && { many: true }),
    }
    // a managed Redis or Valkey is a cache, not a database
    if (r.kind === 'database' && /redis|valkey|memcache/i.test(`${r.engine || ''} ${r.type}`)) Object.assign(r, { kind: 'cache', role: 'cache' })
    resources.set(key, r)
    byId.set(`${env || ''}|${b.id}`, r)
  }
  for (const b of blocks) {
    const me = byId.get(`${envOfPath(b.file) || ''}|${b.id}`)
    if (!me) continue
    for (const ref of b.refs || []) {
      const to = byId.get(`${envOfPath(b.file) || ''}|${ref}`)
      if (!to || to === me) continue
      // a network a resource sits in is its frame, not a line
      if (to.kind === 'network') {
        if (me.kind !== 'network') me.network = to.key
        networks.set(to.key, to)
        continue
      }
      if (me.kind === 'firewall') continue
      edges.push({ from: me.key, to: to.key, via: 'reference' })
    }
  }
  const modules = blocks.filter((b) => b.type === 'module').map((b) => ({ name: b.name, source: b.source || null, file: b.file }))

  // Kubernetes: one cluster per Terraform cluster the manifests can be put on, else one named by the repository
  const objects = paths.flatMap((p) => (facts[p].k8s || []).map((o) => ({ ...o, file: p, env: envOfPath(p) })))
  const tfClusters = [...resources.values()].filter((r) => r.kind === 'cluster')
  const clusters = []
  if (objects.length) {
    const host = tfClusters.length === 1 ? tfClusters[0] : null
    const clusterKey = host ? host.key.replace(/^res:/, 'cl:') : `cl:${repo}:kubernetes`
    const name = host ? host.name : 'Kubernetes'
    const namespaces = new Map()
    const nsOf = (o) => o.ns || (o.env ? o.env : 'default')
    for (const o of objects) {
      if (o.kind === 'Namespace') {
        if (!namespaces.has(o.name)) namespaces.set(o.name, [])
        continue
      }
      const ns = nsOf(o)
      if (!namespaces.has(ns)) namespaces.set(ns, [])
      const key = `k8s:${repo}:${clusterKey.split(':').slice(2).join(':')}:${ns}/${o.kind}/${o.name}`
      if (namespaces.get(ns).some((x) => x.key === key)) continue
      namespaces.get(ns).push({ key, kind: o.kind, name: o.name, ns, file: o.file, ...(o.image && { image: o.image }), ...(o.replicas !== null && o.replicas !== undefined && { replicas: o.replicas }), ...(o.hosts && { hosts: o.hosts }), ...(o.backends && { backends: o.backends }), ...(o.selector && { selector: o.selector }), ...(o.labels && { labels: o.labels }), ...(o.claims?.length && { claims: o.claims }), ...(o.type && { type: o.type }), ...(o.size && { size: o.size }) })
      if (o.env) envs.add(o.env)
    }
    // inside the cluster: Ingress → Service → workloads (by selector) → claims
    const inner = []
    for (const list of namespaces.values()) {
      const workloads = list.filter((x) => ['Deployment', 'StatefulSet', 'DaemonSet', 'CronJob', 'Job'].includes(x.kind))
      const services = list.filter((x) => x.kind === 'Service')
      for (const ing of list.filter((x) => x.kind === 'Ingress')) for (const b of ing.backends || []) {
        const svc = services.find((s) => s.name === b)
        if (svc) inner.push({ from: ing.key, to: svc.key })
      }
      for (const svc of services) {
        const sel = Object.entries(svc.selector || {})
        if (!sel.length) continue
        for (const w of workloads) if (sel.every(([k, v]) => w.labels?.[k] === v)) inner.push({ from: svc.key, to: w.key })
      }
      for (const w of workloads) for (const c of w.claims || []) {
        const pvc = list.find((x) => x.kind === 'PersistentVolumeClaim' && x.name === c)
        if (pvc) inner.push({ from: w.key, to: pvc.key })
      }
      for (const w of workloads) w.role = roleOf({ kind: kindOf(w.image || '', w.name), image: w.image || null, name: w.name, source: 'k8s', workload: w.kind })
    }
    const hosts = [...new Set([...namespaces.values()].flat().filter((x) => x.kind === 'Ingress').flatMap((x) => x.hosts || []))].sort()
    clusters.push({ key: clusterKey, name, provider: host?.provider || null, tfKey: host?.key || null, env: host?.env || null, namespaces: Object.fromEntries([...namespaces].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([ns, list]) => [ns, list.sort(sortKey)])), edges: inner, hosts })
    if (!host) {
      resources.set(clusterKey, { key: clusterKey, source: 'k8s', type: 'kubernetes', name, kind: 'cluster', band: 'compute', role: 'container', provider: 'kubernetes', icon: 'kubernetes-icons/control-plane', env: null, file: objects[0].file, region: null, size: null })
    }
    // the ways in its Ingresses give
    for (const h of hosts.slice(0, 12)) {
      const key = `host:${repo}:${h}`
      resources.set(key, { key, source: 'k8s', type: 'ingress-host', name: h, kind: 'domain', band: 'in', role: 'gateway', provider: 'kubernetes', icon: 'kubernetes-icons/ingress', env: null, file: null, region: null, size: null })
      edges.push({ from: key, to: host ? host.key : clusterKey, via: 'ingress' })
    }
  }

  // docker-compose: what runs together on one host, as a stack named by its folder (self-host/compose.yaml
  // is the "Self-host stack", never "compose.yaml server"), its services inside it by their own names and
  // the services they call (dogfood 2026-12-05). One stack copied into several folders (one-click kits
  // that ship the same images) is drawn once, naming every folder it is in.
  const composeFiles = paths.filter((p) => (facts[p].services || []).some((s) => s.source === 'compose')).sort((a, b) => a.split('/').length - b.split('/').length || (a < b ? -1 : 1))
  const bySignature = new Map()
  for (const p of composeFiles) {
    const svcs = facts[p].services.filter((s) => s.source === 'compose' && !s.oneOff)
    const images = [...new Set(svcs.map((s) => imageBase(s.image)).filter(Boolean))].sort()
    const signature = images.length ? `img:${images.join(',')}` : `svc:${svcs.map((s) => s.name).sort().join(',')}`
    const same = bySignature.get(signature)
    if (same) {
      same.alsoIn = [...(same.alsoIn || []), p]
      same.name = stackName(repo, [same.file, ...same.alsoIn])
      continue
    }
    const env = envOfPath(p)
    const key = `compose:${repo}:${p}`
    const stack = { key, source: 'compose', type: 'docker-compose', name: stackName(repo, [p]), kind: 'stack', band: 'compute', role: 'server', provider: null, icon: null, env, file: p, region: null, size: null, runs: svcs.map((s) => s.name).slice(0, 20) }
    resources.set(key, stack)
    bySignature.set(signature, stack)
    for (const s of svcs.slice(0, 12)) {
      const k = `${key}#${s.name}`
      const data = s.kind === 'store' || s.kind === 'queue'
      const kind = s.kind === 'queue' ? 'queue' : data ? (/redis|valkey|memcache/i.test(s.image || s.name) ? 'cache' : 'database') : 'service'
      const role = data ? ROLE_OF[kind] : roleOf({ name: s.name, label: s.name, kind: s.kind, image: s.image || null, source: 'compose' })
      const brand = brandOf(imageBase(s.image), s.name)
      resources.set(k, { key: k, source: 'compose', type: s.image || s.name, name: serviceName(s), kind, band: data ? 'data' : 'compute', role, provider: null, icon: null, env, file: p, region: null, size: null, stack: key, ...(imageBase(s.image) && { image: imageBase(s.image) }), ...(brand && { brand }) })
    }
    for (const s of svcs) for (const r of s.refs || []) if (resources.has(`${key}#${s.name}`) && resources.has(`${key}#${r.to ?? r}`)) edges.push({ from: `${key}#${s.name}`, to: `${key}#${r.to ?? r}`, via: 'compose' })
  }

  // a Dockerfile that bundles several products in one image (a one-container self-host image: the app,
  // MongoDB, Caddy, Keycloak, a Cloudflare tunnel): an image stack with each product inside it
  for (const p of paths.filter((x) => facts[x].dockerfile)) {
    const found = new Map()
    for (const st of facts[p].dockerfile.stages || []) {
      const said = `${st.image || ''} ${st.name || ''}`
      const hit = BUNDLED_PRODUCTS.find(([re]) => re.test(said))
      if (hit && !found.has(hit[1].name)) found.set(hit[1].name, hit[1])
    }
    if (found.size < 3) continue
    const key = `image:${repo}:${p}`
    const env = envOfPath(p)
    resources.set(key, { key, source: 'dockerfile', type: 'image', name: imageStackName(repo, p), kind: 'stack', band: 'compute', role: 'server', provider: null, icon: null, env, file: p, region: null, size: null, runs: [...found.keys()] })
    for (const look of found.values()) {
      const k = `${key}#${look.name}`
      resources.set(k, { key: k, source: 'dockerfile', type: look.name, name: look.name, kind: look.kind, band: look.kind === 'database' ? 'data' : 'compute', role: look.role, provider: null, icon: null, env, file: p, region: null, size: null, stack: key, ...(brandOf(look.name) && { brand: brandOf(look.name) }) })
    }
  }

  // GitHub Actions: build → registry → target, per environment
  const deploys = paths.filter((p) => facts[p].workflow).map((p) => facts[p].workflow).map((w) => ({ key: `wf:${repo}:${w.file}`, ...w }))
  for (const w of deploys) for (const j of w.jobs) if (j.env) envs.add(canonEnv(j.env))
  const images = new Set(paths.flatMap((p) => (facts[p].dockerfile ? [p] : [])))

  if (!resources.size && !deploys.length) warnings.push('No infrastructure files found: Terraform, Kubernetes, Helm, docker-compose, Dockerfiles or GitHub Actions deploy workflows.')
  const charts = paths.flatMap((p) => (facts[p].services || []).filter((s) => s.source === 'helm' && !s.label?.includes(':')).map((s) => ({ name: s.label || s.name, file: p }))).filter((c, k, all) => all.findIndex((x) => x.name === c.name) === k)

  return {
    repo,
    sha,
    resources: [...resources.values()].sort(sortKey),
    edges: edges.filter((e, k, all) => all.findIndex((x) => x.from === e.from && x.to === e.to) === k),
    networks: [...networks.keys()].sort(),
    clusters,
    deploys,
    dockerfiles: [...images].sort(),
    charts,
    modules,
    envs: [...envs].sort(),
    warnings,
    files: paths.length,
  }
}

export { ROLE_OF }
