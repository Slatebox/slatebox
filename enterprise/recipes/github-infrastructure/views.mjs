// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The slates Living architecture: infrastructure keeps, by key, never by place (reconcile changes only
// what differs). Every box is drawn by its role (roles.mjs: shape, colors, icon) with the vendor's own
// icon where Slatebox carries its set (AWS, Azure, Google Cloud, Kubernetes): never a plain rectangle.
//   infra-overview/<repo>    environments as frames (a network inside, when the files say), bands top to
//                            bottom: ways in (domains, CDNs, load balancers, ingress hosts), compute
//                            (clusters, servers, apps, functions), data (databases, caches, queues,
//                            buckets, volumes); drift marked on the box; with one repository and clouds
//                            connected, a frame of what runs in no repository
//   infra-cluster/<cluster>  namespaces as frames: Ingress → Service → workloads → claims
//   infra-deploys/<repo>     each workflow: when it runs → its jobs → the registry its images go to → where
//                            it deploys, per environment, and where it publishes (npm, the MCP Registry,
//                            GitHub Releases); a docker-compose file is a stack (a frame round its services)
//   infra-runtime            across repositories, with what the clouds run that no repository declares
//   infra-drift              a board: one card per drift item (only with clouds connected)
import { boardText } from '../../common/recipes/board-text.mjs'
import { infraProvider } from '../../common/recipes/infra-providers.mjs'
import { blobUrl, commitUrl, iconCredits, IMPACT, roleLook, shortSha } from '../_github-code/look.mjs'
import { BANDS, k8sIcon, kindWords, ROLE_OF } from './resources.mjs'
import { registryOf } from './extract.mjs'

export const VIEW_ROLES = Object.freeze({ overview: 'infra-overview', cluster: 'infra-cluster', deploys: 'infra-deploys', runtime: 'infra-runtime', drift: 'infra-drift' })
const productOf = (repo) => `${repo}`.split('/').pop()
export const infraFolder = (repo) => [{ key: 'infra', name: 'Infrastructure' }, { key: `infra:${repo}`, name: productOf(repo) }]
const ENV_NAMES = Object.freeze({ prod: 'Production', staging: 'Staging', dev: 'Development', test: 'Test', qa: 'QA', preview: 'Preview', sandbox: 'Sandbox', uat: 'UAT', preprod: 'Pre-production', demo: 'Demo' })
const envName = (env) => ENV_NAMES[env] || `${env}`.replace(/^./, (c) => c.toUpperCase())
// drift on a box: red dashed for "not running", amber for "not in any repository"
const DRIFT_LOOK = Object.freeze({ missing: { ...IMPACT.removed, borderStyle: 'dashed' }, unmanaged: { ...IMPACT.touched } })
const DRIFT_WORDS = Object.freeze({ missing: 'In the repo, not running', unmanaged: 'Running, not in any repository' })
const withCredits = (notes, nodes) => {
  const credit = iconCredits(nodes)
  return credit ? [...notes, credit] : notes
}
// The legend card (reconcile.mjs legendCard) keeps ONE link: its crumb row ("crumb:…", drawn last), else
// its "synced" row's commit. Keyed otherwise, the drill line and the commit link were dropped (dogfood
// 2026-12-06: "How it ships ›" and "Up: Infrastructure ›" opened nothing). A slate of one repository
// names its row "synced"; the runtime map, one row per repository, keys each by its repository.
const legend = (m, key = 'synced') => ({ key, text: `Synced from ${m.repo} @ ${shortSha(m.sha)}`, ...(m.sha && { link: { url: commitUrl(m.repo, m.sha) } }), anchor: 'legend' })
const refOf = (m) => m.branch || m.sha
const providerName = (id) => infraProvider(id)?.name || (id ? `${id}`.replace(/^./, (c) => c.toUpperCase()) : null)

/** A resource's note. */
function resourceNode(m, r, { drift = null, cluster = null } = {}) {
  // a stack's service says what it runs (its image), not "service"
  const detail = (r.stack ? [r.image ? `${r.image}`.split('/').pop() : kindWords(r.kind)] : [kindWords(r.kind), providerName(r.provider), r.region, r.size]).filter(Boolean).join(' · ')
  const lines = [`${r.name}${cluster ? ' ›' : ''}`, detail, ...(drift ? [DRIFT_WORDS[drift]] : [])]
  return {
    key: r.key,
    text: lines.join('\n'),
    tier: BANDS[r.band] ?? BANDS.other,
    ...roleLook(r.role || ROLE_OF[r.kind] || 'service', { vendorIconId: r.icon || null, brand: r.brand || null, ...(drift && { colors: DRIFT_LOOK[drift] }) }),
    ...(cluster ? { link: { slate: { role: VIEW_ROLES.cluster, key: cluster.key } } } : r.file && refOf(m) ? { link: { url: blobUrl(m.repo, refOf(m), r.file) } } : {}),
  }
}

/** A running resource no repository declares, as a note. */
function liveNode(item) {
  return {
    key: `live:${item.provider}:${item.kind}:${item.name}`,
    text: [item.name, [kindWords(item.kind), providerName(item.provider), item.region].filter(Boolean).join(' · '), DRIFT_WORDS.unmanaged].join('\n'),
    tier: BANDS[{ domain: 'in', cdn: 'in', loadbalancer: 'in', ip: 'in', database: 'data', cache: 'data', bucket: 'data', volume: 'data', registry: 'data', queue: 'data' }[item.kind] || 'compute'],
    ...roleLook(ROLE_OF[item.kind] || 'service', { colors: DRIFT_LOOK.unmanaged }),
  }
}

/** Each stack (a compose file, a bundled image) as a frame round its services: [{ key, text, members, parent? }] */
function stackFrames(m, shown, parentOf = () => null) {
  const out = []
  for (const st of m.resources.filter((r) => r.kind === 'stack')) {
    const members = shown.filter((r) => r.stack === st.key).map((r) => r.key)
    if (!members.length) continue
    const parent = parentOf(st)
    out.push({ key: `stack:${st.key}`, text: st.name, members, ...(parent && { parent }) })
  }
  return out
}
// the workflows that ship, in words: "2 deploy and 4 publish workflows"
export function shipsWords(deploys) {
  const publish = deploys.filter((w) => w.jobs.some((j) => j.publishes?.length)).length
  const deploy = deploys.length - publish
  const parts = [deploy ? `${deploy} deploy` : null, publish ? `${publish} publish` : null].filter(Boolean)
  return `${parts.join(' and ')} workflow${deploys.length === 1 ? '' : 's'}`
}

/** The overview of one repository's infrastructure. drift: findDrift's answer (or null). */
export function overviewSlate(m, { drift = null, alone = false } = {}) {
  const nodes = []
  const edges = []
  const frames = []
  const notes = [legend(m)]
  const missing = new Map((drift?.items || []).filter((d) => d.type === 'missing').map((d) => [d.resourceKey, d]))
  const clusterOf = new Map(m.clusters.map((c) => [c.tfKey || c.key, c]))
  // (a stack is a frame round its services, not a box)
  const shown = m.resources.filter((r) => r.kind !== 'network' && r.kind !== 'firewall' && r.kind !== 'stack')
  for (const r of shown) nodes.push(resourceNode(m, r, { drift: missing.has(r.key) ? 'missing' : null, cluster: clusterOf.get(r.key) || null }))
  const keys = new Set(nodes.map((n) => n.key))
  for (const e of m.edges) if (keys.has(e.from) && keys.has(e.to)) edges.push({ from: e.from, to: e.to, ...(e.via === 'ingress' && { label: 'https' }) })
  // environments as frames, networks inside them
  for (const env of m.envs) {
    const members = shown.filter((r) => r.env === env && !r.network).map((r) => r.key)
    const nets = m.networks.filter((n) => shown.some((r) => r.network === n && r.env === env))
    if (!members.length && !nets.length) continue
    frames.push({ key: `env:${env}`, text: envName(env), members: [...members, ...shown.filter((r) => r.env === env && r.network).map((r) => r.key)] })
  }
  for (const n of m.networks) {
    const net = m.resources.find((r) => r.key === n)
    const members = shown.filter((r) => r.network === n).map((r) => r.key)
    if (!members.length) continue
    frames.push({ key: `net:${n}`, text: `${net?.name || 'Network'} (network)`, members, ...(net?.env && m.envs.includes(net.env) && { parent: `env:${net.env}` }) })
  }
  frames.push(...stackFrames(m, shown, (st) => (st.env && frames.some((f) => f.key === `env:${st.env}`) ? `env:${st.env}` : null)))
  for (const st of m.resources.filter((r) => r.kind === 'stack' && r.alsoIn?.length)) notes.push({ key: `also:${st.key}`, text: `${st.name}: the same images in ${[st.file, ...st.alsoIn].join(', ')}, drawn once.`, anchor: 'legend' })
  if (alone && drift?.items?.some((d) => d.type === 'unmanaged')) {
    const live = drift.items.filter((d) => d.type === 'unmanaged').slice(0, 30).map(liveNode)
    nodes.push(...live)
    frames.push({ key: 'live:unmanaged', text: 'Running, not in any repository', members: live.map((n) => n.key) })
  }
  if (m.deploys.length) notes.push({ key: 'crumb:0', text: `How it ships: ${shipsWords(m.deploys)} ›`, link: { slate: { role: VIEW_ROLES.deploys, key: m.repo } }, anchor: 'top-left' })
  if (m.charts.length) notes.push({ key: 'charts', text: `Helm charts: ${m.charts.map((c) => c.name).join(', ')} (read from Chart.yaml; templates are not rendered)`, anchor: 'legend' })
  if (drift?.checked?.length) notes.push({ key: 'live', text: `Checked against what runs in ${drift.checked.map(providerName).join(', ')}`, anchor: 'legend' })
  if (!nodes.length) notes.push({ key: 'empty', text: m.warnings[0] || 'No infrastructure found yet.', anchor: 'top-left' })
  return { role: VIEW_ROLES.overview, key: m.repo, name: `Infrastructure — ${productOf(m.repo)}`, folder: infraFolder(m.repo), graph: { nodes, edges, frames, layout: 'c4' }, notes: withCredits(notes, nodes) }
}

const K8S_TIER = Object.freeze({ Ingress: 0, Service: 1, Deployment: 2, StatefulSet: 2, DaemonSet: 2, CronJob: 2, Job: 2, PersistentVolumeClaim: 3 })
const K8S_ROLE = Object.freeze({ Ingress: 'gateway', Service: 'service', PersistentVolumeClaim: 'storage' })

/** A cluster's drill-down: its namespaces as frames. */
export function clusterSlate(m, c) {
  const nodes = []
  const frames = []
  for (const [ns, list] of Object.entries(c.namespaces)) {
    for (const o of list) {
      const detail = [o.kind === 'Service' ? `${o.type || 'ClusterIP'} Service` : o.kind, o.replicas ? `${o.replicas} replica${o.replicas === 1 ? '' : 's'}` : null, o.size || null, o.hosts?.length ? o.hosts.join(', ') : null, o.image ? `${o.image}`.split('/').pop() : null].filter(Boolean).join(' · ')
      nodes.push({ key: o.key, text: `${o.name}\n${detail}`, tier: K8S_TIER[o.kind] ?? 2, ...roleLook(K8S_ROLE[o.kind] || o.role || 'service', { vendorIconId: k8sIcon(o.kind) }), ...(o.file && refOf(m) && { link: { url: blobUrl(m.repo, refOf(m), o.file) } }) })
    }
    frames.push({ key: `ns:${ns}`, text: `${ns} (namespace)`, members: list.map((o) => o.key) })
  }
  const keys = new Set(nodes.map((n) => n.key))
  const edges = c.edges.filter((e) => keys.has(e.from) && keys.has(e.to)).map((e) => ({ from: e.from, to: e.to }))
  const notes = [
    legend(m),
    { key: 'crumb:0', text: `Up: Infrastructure — ${productOf(m.repo)} ›`, link: { slate: { role: VIEW_ROLES.overview, key: m.repo } }, anchor: 'top-left' },
    ...(!nodes.length ? [{ key: 'empty', text: 'No workloads found in the manifests.', anchor: 'top-left' }] : []),
  ]
  return { role: VIEW_ROLES.cluster, key: c.key, name: `Cluster — ${productOf(m.repo)} › ${c.name}`, folder: infraFolder(m.repo), graph: { nodes, edges, frames, layout: 'c4' }, notes: withCredits(notes, nodes) }
}

const TARGET_LOOK = Object.freeze({
  kubernetes: { role: 'container', icon: 'kubernetes-icons/deployment', name: 'Kubernetes' },
  helm: { role: 'container', icon: 'kubernetes-icons/deployment', name: 'Helm release' },
  terraform: { role: 'server', name: 'Terraform apply' },
  aws: { role: 'server', name: 'AWS' },
  gcp: { role: 'server', name: 'Google Cloud' },
  azure: { role: 'server', name: 'Azure' },
  digitalocean: { role: 'server', name: 'DigitalOcean' },
  hetzner: { role: 'server', name: 'Hetzner Cloud' },
  vultr: { role: 'server', name: 'Vultr' },
  ovhcloud: { role: 'server', name: 'OVHcloud' },
  fly: { role: 'server', name: 'Fly.io' },
  vercel: { role: 'frontend', name: 'Vercel' },
  netlify: { role: 'frontend', name: 'Netlify' },
  cloudflare: { role: 'cdn', name: 'Cloudflare' },
  server: { role: 'server', name: 'A server (over SSH)' },
})
// where a workflow publishes what the repository ships
const PUBLISH_LOOK = Object.freeze({
  npm: { role: 'library', name: 'npm registry' },
  'mcp-registry': { role: 'api', name: 'MCP Registry' },
  'github-release': { role: 'storage', name: 'GitHub Releases' },
  pypi: { role: 'library', name: 'PyPI' },
  crates: { role: 'library', name: 'crates.io' },
  rubygems: { role: 'library', name: 'RubyGems' },
  'vscode-marketplace': { role: 'plugin', name: 'VS Code Marketplace' },
})
// a tag filter in words: v* -> "a v* tag", v1.2.3 -> "the v1.2.3 tag"
// (a version pattern, v[0-9]+.[0-9]+.[0-9]+*, reads "a v… version tag"; never the raw pattern)
const tagWord = (t) => {
  if (!/[*?[\]]/.test(t)) return `the ${t} tag`
  const prefix = t.split(/[*?[]/)[0]
  if (/\[0-9\]|\\d/.test(t)) return prefix ? `a ${prefix}… version tag` : 'a version tag'
  return prefix ? `a ${prefix}… tag` : 'any tag'
}
const tagWords = (tags) => [...new Set(tags.map(tagWord))].join(' or ')
// One trigger in a few words (lower case: triggerSummary starts the line). Several tag filters fold into "version
// tags" (or "tags"): the trigger's oval holds a line, not a list (owner 2026-12-17, PROD "How it ships": the Release
// oval read "On push of a v… version tag or a slatebox@… version tag or a slatebox-mcp@… version tag or …").
const pushWords = (t) => {
  const tags = [...new Set((t.tags || []).map(tagWord))]
  // a version tag pattern reads "version tags" (the workflow's name already says which package): never a long tag name
  const versions = tags.length > 0 && tags.every((w) => /version tag$/.test(w))
  const tagPart = !tags.length ? '' : versions ? 'version tags' : tags.length === 1 ? tags[0] : 'tags'
  const branches = t.branches || []
  const branchPart = !branches.length ? '' : branches.length <= 2 ? branches.join(' or ') : `${branches.length} branches`
  if (branchPart && tagPart) return `on push to ${branchPart} or of ${tagPart}`
  if (branchPart) return `on push to ${branchPart}`
  if (tagPart) return tags.length === 1 && !versions ? `on push of ${tagPart}` : `on ${tagPart}`
  return 'on every push'
}
const TRIGGER_WORDS = Object.freeze({ workflow_dispatch: 'by hand', workflow_call: 'on workflow call', release: 'on a release', schedule: 'on a schedule', pull_request: 'on pull requests' })
const triggerWords = (t) => (t.kind === 'push' ? pushWords(t) : TRIGGER_WORDS[t.kind] || `on ${t.kind.replace(/_/g, ' ')}`)
/** When a workflow runs, as one short line: "On version tags, by hand, on workflow call". */
export function triggerSummary(triggers = []) {
  const parts = [...new Set(triggers.map(triggerWords))]
  const line = parts.join(', ')
  return line ? line[0].toUpperCase() + line.slice(1) : 'When it is called'
}

/** How one repository ships: its deploy workflows. */
export function deploysSlate(m) {
  const nodes = []
  const edges = []
  const frames = []
  const shared = new Map()
  const once = (key, node) => {
    if (!shared.has(key)) {
      shared.set(key, node)
      nodes.push(node)
    }
    return key
  }
  for (const w of m.deploys) {
    const members = []
    const when = `${w.key}#on`
    nodes.push({ key: when, text: `${w.name}\n${triggerSummary(w.triggers)}`, tier: 0, ...roleLook('scheduler', { brand: 'githubactions' }), link: { url: blobUrl(m.repo, refOf(m) || 'HEAD', w.file) } })
    members.push(when)
    for (const j of w.jobs) {
      const key = `${w.key}#${j.id}`
      nodes.push({ key, text: `${j.name}\n${[j.builds ? 'builds an image' : null, j.publishes?.length ? 'publishes' : null, j.env ? envName(j.env) : null].filter(Boolean).join(' · ') || 'job'}`, tier: 1, ...roleLook('job', { brand: j.builds || j.images.length ? 'docker' : null }) })
      members.push(key)
      if (!j.needs.length) edges.push({ from: when, to: key })
      for (const n of j.needs) if (w.jobs.some((x) => x.id === n)) edges.push({ from: `${w.key}#${n}`, to: key })
      for (const img of j.images) {
        const reg = registryOf(img) || 'A registry'
        once(`reg:${reg}`, { key: `reg:${reg}`, text: `${reg}\ncontainer registry`, tier: 2, ...roleLook('storage') })
        edges.push({ from: key, to: `reg:${reg}`, label: img.split('/').pop() })
      }
      for (const t of j.targets) {
        const look = TARGET_LOOK[t] || { role: 'server', name: t }
        const target = `target:${t}${j.env ? `:${j.env}` : ''}`
        once(target, { key: target, text: `${look.name}${j.env ? `\n${envName(j.env)}` : ''}`, tier: 3, ...roleLook(look.role, { vendorIconId: look.icon || null }) })
        edges.push({ from: key, to: target, label: 'deploys' })
      }
      for (const t of j.publishes || []) {
        const look = PUBLISH_LOOK[t] || { role: 'library', name: t }
        const target = `publish:${t}`
        once(target, { key: target, text: `${look.name}\npublished to`, tier: 3, ...roleLook(look.role) })
        edges.push({ from: key, to: target, label: 'publishes' })
      }
    }
    // (the workflow by its name, its file on the trigger's link: not a list of file names)
    frames.push({ key: w.key, text: `${w.name} (GitHub Actions)`, members })
  }
  const notes = [
    legend(m),
    { key: 'crumb:0', text: `Up: Infrastructure — ${productOf(m.repo)} ›`, link: { slate: { role: VIEW_ROLES.overview, key: m.repo } }, anchor: 'top-left' },
    ...(m.dockerfiles.length ? [{ key: 'images', text: `Images built from ${m.dockerfiles.length} Dockerfile${m.dockerfiles.length === 1 ? '' : 's'}: ${m.dockerfiles.slice(0, 6).join(', ')}${m.dockerfiles.length > 6 ? '…' : ''}`, anchor: 'legend' }] : []),
    ...(!m.deploys.length ? [{ key: 'empty', text: 'No workflows that ship found in .github/workflows (none builds, pushes, deploys or publishes).', anchor: 'top-left' }] : []),
  ]
  return { role: VIEW_ROLES.deploys, key: m.repo, name: `How it ships — ${productOf(m.repo)}`, folder: infraFolder(m.repo), graph: { nodes, edges, frames, layout: 'c4', sameSizePerRole: true }, notes: withCredits(notes, nodes) }
}

/** What runs where across every repository, with what the clouds run that no repository declares. */
export function runtimeSlate(models, { drift = null, deploys = {} } = {}) {
  const nodes = []
  const edges = []
  const frames = []
  const notes = models.map((m) => legend(m, `legend:${m.repo}`))
  const missing = new Set((drift?.items || []).filter((d) => d.type === 'missing').map((d) => d.resourceKey))
  for (const m of models) {
    const shown = m.resources.filter((r) => r.kind !== 'network' && r.kind !== 'firewall' && r.kind !== 'stack')
    for (const r of shown) nodes.push(resourceNode(m, r, { drift: missing.has(r.key) ? 'missing' : null }))
    const keys = new Set(shown.map((r) => r.key))
    for (const e of m.edges) if (keys.has(e.from) && keys.has(e.to)) edges.push({ from: e.from, to: e.to })
    if (shown.length) frames.push({ key: `repo:${m.repo}`, text: m.repo, members: shown.map((r) => r.key) })
    if (shown.length) frames.push(...stackFrames(m, shown, () => `repo:${m.repo}`))
  }
  const live = (drift?.items || []).filter((d) => d.type === 'unmanaged').slice(0, 40).map(liveNode)
  if (live.length) {
    nodes.push(...live)
    frames.push({ key: 'live:unmanaged', text: 'Running, not in any repository', members: live.map((n) => n.key) })
  }
  for (const [env, d] of Object.entries(deploys).sort()) notes.push({ key: `deploy:${env}`, text: `Deployed ${d.version} to ${env}${d.service ? ` (${d.service})` : ''} · ${new Date(d.at).toISOString().slice(0, 10)}`, anchor: 'legend' })
  if (!nodes.length) notes.push({ key: 'empty', text: 'Nothing found yet: the map is drawn from Terraform, Kubernetes, Helm and docker-compose files, and the clouds you connect.', anchor: 'top-left' })
  return { role: VIEW_ROLES.runtime, key: 'runtime', name: 'Runtime map', folder: [{ key: 'infra', name: 'Infrastructure' }], graph: { nodes, edges, frames, layout: 'c4' }, notes: withCredits(notes, nodes) }
}

/** The drift board: one card per item, in two lanes. */
export function driftBoard(drift) {
  const cards = (drift?.items || []).map((d) => ({
    key: d.key,
    label: boardText(`${d.name} (${kindWords(d.kind)}, ${providerName(d.provider)})`),
    lane: d.type,
    fields: { provider: providerName(d.provider), ...(d.repo && { repo: d.repo }), ...(d.env && { env: d.env }), ...(d.region && { region: d.region }) },
  }))
  return {
    role: VIEW_ROLES.drift,
    key: 'drift',
    name: 'Drift',
    folder: [{ key: 'infra', name: 'Infrastructure' }],
    boards: [{
      key: 'drift',
      component: 'team-board',
      title: 'Drift',
      lanes: [{ key: 'missing', label: DRIFT_WORDS.missing }, { key: 'unmanaged', label: DRIFT_WORDS.unmanaged }],
      cards,
    }],
  }
}
