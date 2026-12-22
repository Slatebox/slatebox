// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// What a repository's infrastructure files say, as names only (never values, never secrets):
//   Terraform        resource and module blocks (type, name, the few plain attributes that say where and
//                    what: name, region, location, size...), the provider they belong to, what they refer to
//   Kubernetes       Deployments, StatefulSets, DaemonSets, Jobs, CronJobs, Services, Ingresses (hosts),
//                    PersistentVolumeClaims and Namespaces, by namespace (and the kustomize overlay or
//                    folder that names an environment)
//   Helm             Chart.yaml (the chart and the charts it depends on)
//   docker-compose   its services (the code recipe's reader)
//   Dockerfiles      base images and the ports they expose
//   GitHub Actions   workflows that build, push, deploy or publish: when they run, each job's environment,
//                    the images they push (and to which registry), where they deploy (kubectl, Helm,
//                    Terraform, doctl, hcloud, flyctl, a cloud's deploy action) and what they publish
//                    (npm, the MCP registry, a GitHub release, PyPI, crates.io, RubyGems)
// Pure: the scan (scan.mjs) hands each file's text in, the facts go to the ledger.
import { nextOf, upTo, withoutBetween, withoutTrailing } from '/imports/api/common/mermaid/text-scan.mjs'
import { parseYamlAll, parseYaml } from '/imports/api/common/architecture/yaml.mjs'
import * as compose from '/imports/api/common/architecture/extract/compose.mjs'
import * as helm from '/imports/api/common/architecture/extract/helm.mjs'
import * as dockerfile from '/imports/api/common/architecture/extract/dockerfile.mjs'
import * as serverless from '/imports/api/common/architecture/extract/serverless.mjs'

const isObject = (v) => v && typeof v === 'object' && !Array.isArray(v)
const NAME = /^[\w.@/:-]{1,120}$/
// a name people gave (a workflow's or a job's): words and a few marks, at most 80 characters
const label = (v) => (typeof v === 'string' && /^[\w .@/:()+&,'-]{1,80}$/.test(v.trim()) ? v.trim() : null)
const plain = (v) => (typeof v === 'string' && NAME.test(v) ? v : typeof v === 'number' ? String(v) : null)

export const isTerraform = (path) => /\.tf$/.test(path)
export const isWorkflow = (path) => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(path)
export const isK8s = (path) => /\.ya?ml$/i.test(path) && !isWorkflow(path) && !/(?:^|\/)templates\//.test(path) && !compose.match(path) && !helm.match(path) && !/(?:^|\/)(?:\.github|\.gitlab|\.circleci)\//.test(path) && !/(?:^|\/)(?:package|pnpm|yarn)[^/]*\.ya?ml$/.test(path)
const EXCLUDED = /(?:^|\/)(?:node_modules|vendor|\.terraform|dist|build|coverage|test|tests|__tests__|fixtures|testdata)\//

/** Whether the infrastructure scan reads a path. */
export function infraPath(path) {
  if (EXCLUDED.test(path)) return false
  return isTerraform(path) || isWorkflow(path) || isK8s(path) || compose.match(path) || helm.match(path) || dockerfile.match(path) || serverless.match(path) || /(?:^|\/)kustomization\.ya?ml$/.test(path)
}

// ---- Terraform ---------------------------------------------------------------------------------

// the plain attributes that say what and where (never a value that could be a secret)
// the attributes a resource is named by in its cloud, first found wins (model.mjs labels it so)
// (Linode names by label; AWS by identifier, cluster_identifier, function_name, cluster_id, replication_group_id)
export const TF_NAME_ATTRS = Object.freeze(['name', 'cluster_name', 'bucket', 'domain', 'label', 'identifier', 'cluster_identifier', 'function_name', 'cluster_id', 'replication_group_id'])
const TF_ATTRS = ['name', 'region', 'location', 'zone', 'size', 'server_type', 'plan', 'instance_type', 'machine_type', 'image', 'engine', 'version', 'cluster_name', 'node_count', 'datacenter', 'flavor_name', 'service_name', 'domain', 'bucket', 'project', 'label', 'identifier', 'cluster_identifier', 'function_name', 'cluster_id', 'replication_group_id']
// clouds that pick a name themselves when Terraform gives none (AWS by its Name tag or an id, Linode and
// Scaleway a generated one): a block with no name there is matched by any name, never by its own label
const NAMES_ITSELF = /^(aws|linode|scaleway)_/
// a "Name" tag: what AWS shows as the name of an instance, a VPC, a subnet
const nameTag = (body) => upTo(body, '}').match(/\btags\s*=\s*\{([^}]*)\}/)?.[1]?.match(/(?:^|[\s,{])"?Name"?\s*=\s*("[^"\n]*"|[^\s,}]+)/)?.[1] ?? null

/** The body of the block whose opening brace is at `open`, by brace depth (strings skipped). */
function blockBody(text, open) {
  let depth = 0
  let quote = false
  for (let i = open; i < text.length; i += 1) {
    const ch = text[i]
    if (quote) {
      if (ch === '"' && text[i - 1] !== '\\') quote = false
      continue
    }
    if (ch === '"') quote = true
    else if (ch === '{') depth += 1
    else if (ch === '}') {
      depth -= 1
      if (depth === 0) return text.slice(open + 1, i)
    }
  }
  return text.slice(open + 1)
}
// only the block's own top-level lines (not those of nested blocks)
function topLines(body) {
  const out = []
  let depth = 0
  for (const line of body.split('\n')) {
    if (depth === 0) out.push(line)
    depth += (line.match(/\{/g) || []).length - (line.match(/\}/g) || []).length
    if (depth < 0) depth = 0
  }
  return out
}

export function terraformFacts(path, text) {
  const source = withoutBetween(text, '/*', '*/').replace(/(^|\s)(#|\/\/)[^\n]*/g, '$1')
  const blocks = []
  // (blocks sit side by side: one inside another counts only so far)
  let room = source.length * 4 + 100_000
  for (const m of source.matchAll(/^[^\S\r\n\u2028\u2029]*(resource|module|data)\s+"([\w-]+)"(?:\s+"([\w-]+)")?\s*\{/gm)) {
    if (m[1] === 'data') continue
    const body = blockBody(source, m.index + m[0].length - 1)
    if ((room -= body.length) < 0) break
    const id = m[1] === 'module' ? `module.${m[2]}` : `${m[2]}.${m[3]}`
    const attrs = {}
    // a name the cloud sees only once Terraform fills it in ("${var.env}-web", var.name): kept as a
    // pattern of its plain parts ("*-web", "*"), so drift never takes the block's own label for it
    let namePattern = null
    let named = false
    let many = false
    for (const line of topLines(body)) {
      if (/^\s*(count|for_each)\s*=/.test(line)) many = true
      const a = line.match(/^\s*([a-z_]+)\s*=\s*"([^"$]*)"\s*$/)
      if (a && TF_ATTRS.includes(a[1]) && plain(a[2])) {
        attrs[a[1]] = a[2]
        if (!named && TF_NAME_ATTRS.includes(a[1])) named = true
        continue
      }
      const v = line.match(/^\s*([a-z_]+)\s*=\s*(\S(?:.*\S)?|(?<=\s))\s*$/)
      if (v && !named && TF_NAME_ATTRS.includes(v[1])) {
        named = true
        const quoted = v[2].match(/^"(.*)"$/)
        const parts = quoted ? withoutBetween(quoted[1], '${', '}', '\n').split('\n') : null
        namePattern = parts && parts.every((p) => p === '' || NAME.test(p)) ? parts.join('*').replace(/\*+/g, '*') : '*'
      }
    }
    if (!named && m[1] === 'resource' && NAMES_ITSELF.test(m[2])) {
      const tag = nameTag(body)
      const quoted = tag?.match(/^"(.*)"$/)?.[1] ?? null
      if (quoted !== null && !quoted.includes('$') && plain(quoted)) attrs.name = quoted
      else {
        const parts = quoted !== null ? withoutBetween(quoted, '${', '}', '\n').split('\n') : null
        namePattern = parts && parts.every((p) => p === '' || NAME.test(p)) ? parts.join('*').replace(/\*+/g, '*') : '*'
      }
    }
    const refs = new Set()
    for (const r of body.matchAll(/\b(module\.[\w-]+|[a-z][a-z0-9]*_[\w]+\.[\w-]+)\./g)) if (!/^(var|local|data)\./.test(r[1])) refs.add(r[1])
    const from = m[1] === 'module' ? body.match(/^[^\S\r\n\u2028\u2029]*source\s*=\s*"([^"]+)"/m)?.[1] ?? null : null
    blocks.push({ id, type: m[1] === 'module' ? 'module' : m[2], name: m[1] === 'module' ? m[2] : m[3], attrs, refs: [...refs].filter((r) => r !== id).sort(), ...(from && plain(from) && { source: from }), ...(namePattern && { namePattern }), ...(many && { many: true }), file: path })
  }
  return blocks.length ? { terraform: blocks } : {}
}

// ---- Kubernetes --------------------------------------------------------------------------------

const WORKLOADS = new Set(['Deployment', 'StatefulSet', 'DaemonSet', 'CronJob', 'Job'])

export function k8sFacts(path, text) {
  if (!/^[^\S\r\n\u2028\u2029]*kind\s*:/m.test(text) || !/^[^\S\r\n\u2028\u2029]*apiVersion\s*:/m.test(text)) return {}
  const objects = []
  let docs = []
  try {
    docs = parseYamlAll(text).docs
  } catch {
    return {}
  }
  for (const doc of docs) {
    if (!isObject(doc) || typeof doc.kind !== 'string' || !isObject(doc.metadata)) continue
    const name = plain(`${doc.metadata.name ?? ''}`)
    if (!name) continue
    const ns = plain(`${doc.metadata.namespace ?? ''}`) || null
    if (WORKLOADS.has(doc.kind)) {
      const pod = (doc.kind === 'CronJob' ? doc.spec?.jobTemplate?.spec?.template?.spec : doc.spec?.template?.spec) || {}
      const containers = Array.isArray(pod.containers) ? pod.containers : []
      const labels = isObject(doc.spec?.template?.metadata?.labels) ? doc.spec.template.metadata.labels : isObject(doc.spec?.jobTemplate?.spec?.template?.metadata?.labels) ? doc.spec.jobTemplate.spec.template.metadata.labels : {}
      const claims = (Array.isArray(pod.volumes) ? pod.volumes : []).map((v) => plain(v?.persistentVolumeClaim?.claimName)).filter(Boolean)
      objects.push({ kind: doc.kind, name, ns, image: plain(`${containers[0]?.image ?? ''}`), replicas: Number.isInteger(doc.spec?.replicas) ? doc.spec.replicas : null, labels: Object.fromEntries(Object.entries(labels).filter(([k, v]) => NAME.test(k) && plain(`${v}`)).map(([k, v]) => [k, `${v}`])), claims })
    } else if (doc.kind === 'Service') {
      const selector = isObject(doc.spec?.selector) ? Object.fromEntries(Object.entries(doc.spec.selector).map(([k, v]) => [k, `${v}`])) : {}
      objects.push({ kind: 'Service', name, ns, type: plain(doc.spec?.type) || 'ClusterIP', selector })
    } else if (doc.kind === 'Ingress') {
      const backends = new Set()
      const take = (b) => {
        const svc = plain(b?.service?.name ?? b?.serviceName)
        if (svc) backends.add(svc)
      }
      take(doc.spec?.defaultBackend ?? doc.spec?.backend)
      for (const rule of Array.isArray(doc.spec?.rules) ? doc.spec.rules : []) for (const p of Array.isArray(rule?.http?.paths) ? rule.http.paths : []) take(p?.backend)
      const hosts = (Array.isArray(doc.spec?.rules) ? doc.spec.rules : []).map((r) => plain(r?.host)).filter(Boolean)
      objects.push({ kind: 'Ingress', name, ns, hosts, backends: [...backends] })
    } else if (doc.kind === 'PersistentVolumeClaim') {
      objects.push({ kind: 'PersistentVolumeClaim', name, ns, size: plain(doc.spec?.resources?.requests?.storage), storageClass: plain(doc.spec?.storageClassName) })
    } else if (doc.kind === 'Namespace') {
      objects.push({ kind: 'Namespace', name, ns: null })
    }
  }
  return objects.length ? { k8s: objects } : {}
}

// ---- GitHub Actions ----------------------------------------------------------------------------

// A step's action (uses: owner/name@ref) and what it says: a deploy target, a registry login, a build
const DEPLOY_ACTIONS = [
  [/^azure\/(webapps-deploy|functions-action|k8s-deploy|aks-set-context|container-apps-deploy-action)$/, 'azure'],
  [/^aws-actions\/(amazon-ecs-deploy-task-definition|amazon-ecs-render-task-definition|configure-aws-credentials|aws-cloudformation-github-deploy)$/, 'aws'],
  [/^google-github-actions\/(deploy-cloudrun|deploy-appengine|deploy-cloud-functions|get-gke-credentials)$/, 'gcp'],
  [/^digitalocean\/(action-doctl|app_action)$/, 'digitalocean'],
  [/^hetznercloud\/(setup-hcloud|tps-action)$/, 'hetzner'],
  [/^superfly\/flyctl-actions(\/setup-flyctl)?$/, 'fly'],
  [/^amondnet\/vercel-action$|^vercel\//, 'vercel'],
  [/^nwtgck\/actions-netlify$|^netlify\//, 'netlify'],
  [/^cloudflare\/(wrangler-action|pages-action)$/, 'cloudflare'],
  [/^hashicorp\/setup-terraform$/, 'terraform'],
  [/^azure\/setup-helm$|^deliverybot\/helm$/, 'helm'],
  [/^azure\/setup-kubectl$/, 'kubernetes'],
]
// A step that publishes what the repository ships (dogfood 2026-12-05: "How it ships" counted only deploy
// jobs; npm, MCP registry and release workflows were missed): a package registry or a release
const PUBLISH_ACTIONS = [
  [/^js-devtools\/npm-publish$|^changesets\/action$/i, 'npm'],
  [/^softprops\/action-gh-release$|^actions\/create-release$|^ncipollo\/release-action$|^googleapis\/release-please-action$|^google-github-actions\/release-please-action$/i, 'github-release'],
  [/^pypa\/gh-action-pypi-publish$/i, 'pypi'],
  [/^goreleaser\/goreleaser-action$/i, 'github-release'],
]
const PUBLISH_RUNS = [
  [/\b(npm|pnpm|yarn(\s+npm)?|bun)\s+publish\b|\bchangeset\s+publish\b|\b(npm|pnpm|yarn)\s+run\s+(release|publish)\b/, 'npm'],
  [/\bmcp-publisher\s+publish\b/, 'mcp-registry'],
  [/\bgh\s+release\s+(create|upload|edit)\b/, 'github-release'],
  [/\b(twine\s+upload|uv\s+publish|poetry\s+publish)\b/, 'pypi'],
  [/\bcargo\s+publish\b/, 'crates'],
  [/\bgem\s+push\b/, 'rubygems'],
  [/\b(vsce|ovsx)\s+publish\b/, 'vscode-marketplace'],
]
const RUN_TARGETS = [
  [/\bkubectl\s+(apply|rollout|set\s+image)\b/, 'kubernetes'],
  [/\bhelm\s+(upgrade|install)\b/, 'helm'],
  [/\bterraform\s+apply\b/, 'terraform'],
  [/\bdoctl\b/, 'digitalocean'],
  [/\bhcloud\b/, 'hetzner'],
  [/\bflyctl\s+deploy\b|\bfly\s+deploy\b/, 'fly'],
  [/\bvultr-cli\b/, 'vultr'],
  [/\bovhcloud\b|\bovh\s/, 'ovhcloud'],
  [/\bgcloud\s+run\s+deploy\b/, 'gcp'],
  [/\baz\s+(webapp|containerapp|functionapp)\b/, 'azure'],
  [/\baws\s+(ecs|lambda|s3\s+sync|cloudformation)\b/, 'aws'],
  [/\bwrangler\s+(deploy|publish)\b/, 'cloudflare'],
  [/\bssh\b.*\b(docker|compose|systemctl)\b/, 'server'],
]
const REGISTRIES = [
  [/^ghcr\.io\//, 'GitHub Container Registry'],
  [/^registry\.digitalocean\.com\//, 'DigitalOcean Container Registry'],
  [/^[\w-]+\.dkr\.ecr\.[\w-]+\.amazonaws\.com\//, 'Amazon ECR'],
  [/^[\w-]+\.azurecr\.io\//, 'Azure Container Registry'],
  [/^([\w-]+-)?docker\.pkg\.dev\/|^gcr\.io\//, 'Google Artifact Registry'],
  [/^[\w.-]+\.vultrcr\.com\//, 'Vultr Container Registry'],
  [/^docker\.io\/|^[\w-]+\/[\w.-]+(:|$)/, 'Docker Hub'],
]
export const registryOf = (image) => REGISTRIES.find(([re]) => re.test(`${image ?? ''}`))?.[1] ?? null
/** The text without its ${{ }} expressions: \$\{\{[^}]*\}\} */
export function withoutExpressions(text) {
  const brace = nextOf(text, '}')
  let out = ''
  let kept = 0
  for (let at = text.indexOf('${{'); at >= 0; ) {
    const end = brace(at + 3)
    if (end < 0) break
    if (text[end + 1] !== '}') {
      // (none that starts before this lone brace ends either)
      at = text.indexOf('${{', end + 1)
      continue
    }
    out += text.slice(kept, at)
    kept = end + 2
    at = text.indexOf('${{', kept)
  }
  return kept ? out + text.slice(kept) : text
}
// an image name as names only: no tag, no ${{ }} expression
const imageName = (raw) => {
  const text = withoutTrailing(withoutExpressions(`${raw ?? ''}`.trim().slice(0, 2000)).replace(/[:@][\w.-]*$/, ''), ':/')
  return /^[\w.-]+(?::\d+)?(\/[\w.-]+)+$/.test(text) ? text : null
}

// a workflow's or job's env as plain words only: NAME -> value, for values with no ${{ }} expression
const literalEnv = (env) => Object.fromEntries(Object.entries(isObject(env) ? env : {}).filter(([k, v]) => /^[A-Za-z_]\w{0,63}$/.test(k) && typeof v === 'string' && !v.includes('${{')).map(([k, v]) => [k, v.trim()]))
// ${{ env.NAME }}, $NAME and ${NAME} read from that env; any other expression or variable is dropped
const withEnv = (text, env) => withoutExpressions(`${text ?? ''}`
  .replace(/\$\{\{\s*env\.(\w+)\s*\}\}/g, (all, k) => (k in env ? env[k] : all)))
  .replace(/\$\{(\w+)\}|\$(\w+)/g, (all, a, b) => env[a ?? b] ?? '')
  .replace(/["']/g, '')
// the image a build-push-action step pushes by its outputs (type=image,name=…,push=true)
const outputImages = (outputs) => `${outputs ?? ''}`.split(/\n/).filter((o) => /(^|,)push=true(,|$)/.test(o)).flatMap((o) => (o.match(/(?:^|,)name=([^,]+)/)?.[1] ?? '').split(/[\s,]+/))

function triggersOf(on) {
  const out = []
  const add = (kind, extra = {}) => out.push({ kind, ...extra })
  if (typeof on === 'string') add(on)
  else if (Array.isArray(on)) on.forEach((o) => typeof o === 'string' && add(o))
  else if (isObject(on))
    for (const [kind, spec] of Object.entries(on)) {
      const branches = Array.isArray(spec?.branches) ? spec.branches.map(plain).filter(Boolean).slice(0, 5) : []
      const tags = Array.isArray(spec?.tags) ? spec.tags.map((t) => `${t}`.slice(0, 40)).slice(0, 5) : []
      add(kind, { ...(branches.length && { branches }), ...(tags.length && { tags }) })
    }
  return out.filter((t) => /^[a-z_]{2,40}$/.test(t.kind)).slice(0, 8)
}

export function workflowFacts(path, text) {
  let doc
  try {
    doc = parseYaml(text)
  } catch {
    return {}
  }
  if (!isObject(doc) || !isObject(doc.jobs)) return {}
  // "on" is read by YAML 1.1 readers as true: either key
  const on = doc.on ?? doc.true ?? doc['"on"']
  const jobs = []
  const docEnv = literalEnv(doc.env)
  for (const [id, job] of Object.entries(doc.jobs).slice(0, 30)) {
    if (!isObject(job)) continue
    const jobEnv = { ...docEnv, ...literalEnv(job.env) }
    const steps = Array.isArray(job.steps) ? job.steps : []
    const targets = new Set()
    const publishes = new Set()
    const images = new Set()
    let builds = false
    for (const step of steps) {
      if (!isObject(step)) continue
      const uses = typeof step.uses === 'string' ? step.uses.split('@')[0] : ''
      for (const [re, target] of DEPLOY_ACTIONS) if (re.test(uses)) targets.add(target)
      for (const [re, target] of PUBLISH_ACTIONS) if (re.test(uses)) publishes.add(target)
      for (const [re, target] of PUBLISH_RUNS) if (re.test(typeof step.run === 'string' ? step.run : '')) publishes.add(target)
      if (/^docker\/build-push-action$/.test(uses)) {
        builds = true
        const env = { ...jobEnv, ...literalEnv(step.env) }
        const named = [...withEnv(step.with?.tags, env).split(/[\s,]+/), ...outputImages(withEnv(step.with?.outputs, env))]
        named.map(imageName).filter(Boolean).forEach((t) => images.add(t))
      }
      const run = typeof step.run === 'string' ? step.run : ''
      for (const [re, target] of RUN_TARGETS) if (re.test(run)) targets.add(target)
      if (/\bdocker\s+(build|buildx\s+build)\b/.test(run)) builds = true
      const expanded = withEnv(run, { ...jobEnv, ...literalEnv(step.env) })
      // docker push <image>, and the multi-platform index docker buildx imagetools create -t <image> pushes
      for (const m of expanded.matchAll(/\bdocker\s+push\s+(\S+)|\bdocker\s+buildx\s+imagetools\s+create\b[^\n]*?(?:-t|--tag)[\s=]+(\S+)/g)) {
        const name = imageName(m[1] ?? m[2])
        if (name) images.add(name)
      }
    }
    const env = typeof job.environment === 'string' ? plain(job.environment) : isObject(job.environment) ? plain(job.environment.name) : null
    const needs = (Array.isArray(job.needs) ? job.needs : typeof job.needs === 'string' ? [job.needs] : []).map(plain).filter(Boolean)
    jobs.push({ id: plain(id) || 'job', name: label(job.name) || plain(id) || 'job', ...(env && { env }), needs, builds, images: [...images].slice(0, 10), targets: [...targets].sort(), ...(publishes.size && { publishes: [...publishes].sort() }) })
  }
  // a workflow that ships: it deploys, pushes an image, or publishes a package or a release
  const deploys = jobs.some((j) => j.env || j.targets.length || j.images.length || j.publishes?.length)
  if (!deploys) return {}
  return { workflow: { file: path, name: label(doc.name) || path.split('/').pop().replace(/\.ya?ml$/, ''), triggers: triggersOf(on), jobs } }
}

// ---- every file --------------------------------------------------------------------------------

/** One infrastructure file's facts (names only). */
export function infraFacts(path, text) {
  const out = {}
  const merge = (got) => {
    for (const [k, v] of Object.entries(got || {})) {
      if (Array.isArray(v)) out[k] = [...(out[k] || []), ...v]
      else if (isObject(v)) out[k] = { ...(out[k] || {}), ...v }
      else if (out[k] === undefined) out[k] = v
    }
  }
  const safely = (fn) => {
    try {
      merge(fn())
    } catch {
      // a file that does not parse says nothing
    }
  }
  if (isTerraform(path)) safely(() => terraformFacts(path, text))
  if (isWorkflow(path)) safely(() => workflowFacts(path, text))
  if (isK8s(path)) safely(() => k8sFacts(path, text))
  if (compose.match(path)) safely(() => compose.extract(path, text))
  if (helm.match(path)) safely(() => helm.extract(path, text))
  if (dockerfile.match(path)) safely(() => dockerfile.extract(path, text))
  if (serverless.match(path)) safely(() => serverless.extract(path, text))
  return out
}
