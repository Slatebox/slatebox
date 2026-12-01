// Writes web/app/imports/api/common/vendor-icons/manifest.mjs from the vendor icon files kept,
// untouched, in web/app/private/vendor-icons (THIRD_PARTY.md): each icon's key, name, file, size
// (an SVG's viewBox, a PNG's pixels) and words. The files are read as data only, never run.
//
//   node scripts/vendor-icon-manifest.mjs           write the manifest
//   node scripts/vendor-icon-manifest.mjs --check   fail when the manifest is not what the files say
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const assets = join(root, 'web/app/private/vendor-icons')
const out = join(root, 'web/app/imports/api/common/vendor-icons/manifest.mjs')

const walk = (dir) => readdirSync(dir).sort().flatMap((name) => {
  const path = join(dir, name)
  return statSync(path).isDirectory() ? walk(path) : [path]
})
const slug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')

/** An SVG's size: its viewBox's width and height (or its width and height), rounded to 0.01. */
function svgSize(svg) {
  const head = svg.match(/<svg\b[^>]*>/i)?.[0] ?? ''
  const box = head.match(/viewBox="\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)\s*"/i)
  const num = (v) => Number.parseFloat(v)
  const w = box ? num(box[1]) : num(head.match(/\swidth="([\d.]+)/i)?.[1])
  const h = box ? num(box[2]) : num(head.match(/\sheight="([\d.]+)/i)?.[1])
  if (!(w > 0 && h > 0)) throw new Error('no size')
  return [Math.round(w * 100) / 100, Math.round(h * 100) / 100]
}

/** A PNG's size in pixels (its IHDR chunk). */
function pngSize(bytes) {
  if (bytes.readUInt32BE(0) !== 0x89504e47 || bytes.toString('latin1', 12, 16) !== 'IHDR') throw new Error('not a PNG')
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)]
}

// ─── AWS: the AWS Icons for PlantUML package's icons (dist/<Category>/<Name>.png, CC BY-ND 2.0).
// The names are its file names in words ("SimpleStorageService" → "Simple Storage Service"). ───────
const words = (camel) => camel.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').replace(/\s+/g, ' ').trim()
function aws() {
  const base = join(assets, 'aws')
  return keyed(walk(join(base, 'dist')).filter((p) => p.endsWith('.png')).map((path) => {
    const file = relative(base, path)
    const [, category, name] = file.split('/')
    return { name: words(name.replace(/\.png$/, '')), file, words: [words(category).toLowerCase()], hash: sha(path), size: pngSize(readFileSync(path)) }
  }).sort((a, b) => a.name.localeCompare(b.name) || a.file.localeCompare(b.file)))
}

// ─── Google Cloud: the product icons Google publishes, under Apache-2.0, in its own repository
// GoogleCloudPlatform/terraform-dynamic-javascript-webapp (infra/google-cloud-icons/<name>.svg). ──
const GCP_NAMES = { bigquery: 'BigQuery', pubsub: 'Pub/Sub', gke_on_prem: 'GKE On-Prem', iot_core: 'IoT Core', iot_edge: 'IoT Edge', api: 'API', cloud_apis: 'Cloud APIs', cloud_api_gateway: 'API Gateway', vertexai: 'Vertex AI', automl: 'AutoML', cloud_dns: 'Cloud DNS', cloud_cdn: 'Cloud CDN', cloud_sql: 'Cloud SQL', cloud_nat: 'Cloud NAT', cloud_vpn: 'Cloud VPN', cloud_hsm: 'Cloud HSM', cloud_ids: 'Cloud IDS', cloud_ekm: 'Cloud EKM', cloud_gpu: 'Cloud GPU', cloud_tpu: 'Cloud TPU', local_ssd: 'Local SSD', ai_hub: 'AI Hub', ai_platform: 'AI Platform', ai_platform_unified: 'AI Platform Unified', data_qna: 'Data QnA' }
function gcp() {
  const base = join(assets, 'gcp')
  return keyed(walk(join(base, 'infra/google-cloud-icons')).filter((p) => p.endsWith('.svg')).map((path) => {
    const file = relative(base, path)
    const stem = file.split('/').pop().replace(/\.svg$/, '')
    const id = stem.replace(/-/g, '_')
    const name = GCP_NAMES[id] ?? stem.split(/[_]+/).map((w) => (w === '-' ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(' ').replace(/ - /g, ': ')
    return { name, file, words: [], hash: sha(path), size: svgSize(readFileSync(path, 'utf8')) }
  }).sort((a, b) => a.name.localeCompare(b.name)))
}

// ─── Azure: Icons/<category>/<number>-icon-service-<Name>.svg; the same file in several categories
// is one icon (its categories are words for it). ───────────────────────────────────────────────────
function azure() {
  const base = join(assets, 'azure')
  const byFile = new Map()
  for (const path of walk(join(base, 'Icons')).filter((p) => p.endsWith('.svg'))) {
    const file = relative(base, path)
    const [, category, name] = file.split('/')
    const entry = byFile.get(name)
    if (entry) {
      // The same art in another category: one icon, kept at its first (non "other", "general") place.
      if (sha(path) !== entry.hash) throw new Error(`${name} differs between categories`)
      entry.categories.push(category)
      if (['other', 'general'].includes(entry.category) && !['other', 'general'].includes(category)) Object.assign(entry, { file, category })
      continue
    }
    const title = name.replace(/\.svg$/, '').replace(/^\d+\s*-icon-service-/i, '').replace(/-/g, ' ').replace(/\s+/g, ' ').trim()
    byFile.set(name, { name: title, file, category, categories: [category], hash: sha(path), size: svgSize(readFileSync(path, 'utf8')) })
  }
  return keyed([...byFile.values()].sort((a, b) => a.name.localeCompare(b.name)).map((e) => ({
    ...e,
    words: [...new Set(e.categories.filter((c) => !['other', 'general'].includes(c)).map((c) => c.replace(/\s*\+\s*/g, ' ')))],
  })))
}

// ─── Kubernetes: icons/svg/<group>/<labeled|unlabeled>/<abbreviation>.svg. The unlabeled art where
// there is one (the note's words name it), else the labeled. ca.svg is left out: the set does not
// say what it stands for. ───────────────────────────────────────────────────────────────────────
const K8S = {
  'control_plane_components/api': ['API server', 'kube-apiserver apiserver'],
  'control_plane_components/c-c-m': ['Cloud controller manager', 'cloud-controller-manager ccm'],
  'control_plane_components/c-m': ['Controller manager', 'kube-controller-manager'],
  'control_plane_components/k-proxy': ['kube-proxy', 'proxy'],
  'control_plane_components/kubelet': ['kubelet', 'agent'],
  'control_plane_components/sched': ['Scheduler', 'kube-scheduler'],
  'infrastructure_components/control-plane': ['Control plane', 'cluster master eks aks gke kubernetes cluster'],
  'infrastructure_components/node': ['Node', 'worker node machine'],
  'infrastructure_components/etcd': ['etcd', 'key value store'],
  'resources/c-role': ['ClusterRole', 'cluster role rbac'],
  'resources/cm': ['ConfigMap', 'config map configuration'],
  'resources/crb': ['ClusterRoleBinding', 'cluster role binding rbac'],
  'resources/crd': ['CustomResourceDefinition', 'custom resource definition crd'],
  'resources/cronjob': ['CronJob', 'cron job schedule'],
  'resources/deploy': ['Deployment', 'deploy rollout'],
  'resources/ds': ['DaemonSet', 'daemon set'],
  'resources/ep': ['Endpoints', 'endpoint'],
  'resources/group': ['Group', 'rbac'],
  'resources/hpa': ['HorizontalPodAutoscaler', 'horizontal pod autoscaler hpa autoscaling'],
  'resources/ing': ['Ingress', 'ingress route'],
  'resources/job': ['Job', 'batch'],
  'resources/limits': ['LimitRange', 'limit range limits'],
  'resources/netpol': ['NetworkPolicy', 'network policy netpol'],
  'resources/ns': ['Namespace', 'namespace ns'],
  'resources/pod': ['Pod', 'pod container'],
  'resources/psp': ['PodSecurityPolicy', 'pod security policy psp'],
  'resources/pv': ['PersistentVolume', 'persistent volume pv'],
  'resources/pvc': ['PersistentVolumeClaim', 'persistent volume claim pvc'],
  'resources/quota': ['ResourceQuota', 'resource quota'],
  'resources/rb': ['RoleBinding', 'role binding rbac'],
  'resources/role': ['Role', 'rbac'],
  'resources/rs': ['ReplicaSet', 'replica set replicas'],
  'resources/sa': ['ServiceAccount', 'service account sa'],
  'resources/sc': ['StorageClass', 'storage class sc'],
  'resources/secret': ['Secret', 'secret credentials'],
  'resources/sts': ['StatefulSet', 'stateful set sts'],
  'resources/svc': ['Service', 'service svc'],
  'resources/user': ['User', 'rbac person'],
  'resources/vol': ['Volume', 'volume disk'],
  'resources/vpa': ['VerticalPodAutoscaler', 'vertical pod autoscaler vpa'],
}
function kubernetes() {
  const base = join(assets, 'kubernetes')
  const files = new Set(walk(join(base, 'icons/svg')).map((p) => relative(base, p)))
  const entries = Object.entries(K8S).map(([at, [name, words]]) => {
    const [group, abbr] = at.split('/')
    const file = [`icons/svg/${group}/unlabeled/${abbr}.svg`, `icons/svg/${group}/labeled/${abbr}.svg`].find((f) => files.has(f))
    if (!file) throw new Error(`no Kubernetes icon ${at}`)
    const path = join(base, file)
    return { name, file, words: words.split(' '), hash: sha(path), size: svgSize(readFileSync(path, 'utf8')), key: slug(name) }
  })
  return entries
}

function sha(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex').slice(0, 16)
}
// Keys from names, made unique in the pack.
function keyed(entries) {
  const seen = new Map()
  return entries.map((e) => {
    const base = slug(e.name) || 'icon'
    const n = (seen.get(base) ?? 0) + 1
    seen.set(base, n)
    return { ...e, key: n === 1 ? base : `${base}-${n}` }
  })
}

const row = (e) => [e.key, e.name, e.file, e.size[0], e.size[1], e.words.join(' '), e.hash]
const packs = { 'azure-icons': azure(), 'kubernetes-icons': kubernetes(), 'aws-icons': aws(), 'gcp-icons': gcp() }
const text = `// Written by scripts/vendor-icon-manifest.mjs (do not edit by hand): the vendor icon files kept,
// untouched, in web/app/private/vendor-icons. Each row: key, name, file (in the pack's folder),
// width, height (the SVG's viewBox), search words, and the first 16 hex of the file's SHA-256.
// The icons are NOT under the MIT License: see THIRD_PARTY.md and the credits page (/credits).
export const VENDOR_ICON_ROWS = Object.freeze({
${Object.entries(packs).map(([id, list]) => `  '${id}': Object.freeze([\n${list.map((e) => `    ${JSON.stringify(row(e))},`).join('\n')}\n  ]),`).join('\n')}
})
`
if (process.argv.includes('--check')) {
  const now = readFileSync(out, 'utf8')
  if (now !== text) {
    console.error('vendor-icons/manifest.mjs is not what the icon files say: run node scripts/vendor-icon-manifest.mjs')
    process.exit(1)
  }
  console.log('vendor icon manifest matches the files')
} else {
  writeFileSync(out, text)
  console.log(Object.entries(packs).map(([id, list]) => `${id}: ${list.length}`).join(', '))
}
