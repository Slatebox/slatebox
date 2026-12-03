// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The service map across repositories (Living architecture: infrastructure's Runtime map since
// 2026-12-03; Living architecture: code drew it before): a frame per repository, a layered diagram by
// tier (ways in, services, queues, stores, outside), connections labeled with their protocol; each part
// drawn by its role (roles.mjs: shape, colors, icon, the vendor's own icon where Slatebox carries it)
// and the people using it when the map has a way in.
import { blobUrl, commitUrl, iconCredits, isTool, roleLook, roleOf, shortSha, TIERS } from './look.mjs'

// The roles people reach first: the map's users point at those nothing else calls.
const ENTRY_ROLES = new Set(['frontend', 'mobile', 'cdn', 'gateway'])
const refOf = (m) => m.branch || m.sha
const withCredits = (notes, nodes) => {
  const credit = iconCredits(nodes)
  return credit ? [...notes, credit] : notes
}
// The legend names the commit, never a time: a run that changes nothing changes no note.
const legend = (models) => models.map((m) => ({ key: `legend:${m.repo}`, text: `Synced from ${m.repo} @ ${shortSha(m.sha)}`, ...(m.sha && { link: { url: commitUrl(m.repo, m.sha) } }), anchor: 'legend' }))

/** options.role/key/name: the slate it is drawn as (the code recipe's service-map; infrastructure's infra-runtime). extra: { nodes, edges, frames } added (live resources). */
export function serviceMap(models, { deploys = {}, now = Date.now(), role = 'service-map', key = 'service-map', name = 'Service map', extra = null } = {}) {
  const nodes = []
  const edges = []
  const frames = []
  const notes = legend(models)
  for (const m of models) {
    const members = []
    const called = new Set(m.serviceEdges.map((e) => e.to))
    const entries = []
    for (const s of m.services) {
      members.push(s.key)
      const role = roleOf(s)
      if (ENTRY_ROLES.has(role) && !called.has(s.key) && !isTool(s)) entries.push(s.key)
      nodes.push({ key: s.key, text: s.label, ...roleLook(role, { service: s }), group: TIERS[s.kind] ?? 1, ...(s.file && refOf(m) && { link: { url: blobUrl(m.repo, refOf(m), s.file) } }) })
    }
    for (const e of m.serviceEdges) edges.push({ from: e.from, to: e.to, ...(e.protocol && { label: e.protocol }) })
    if (members.length) frames.push({ key: `repo:${m.repo}`, text: m.repo, members })
    // The people using it, outside the repository's frame, pointing at its ways in.
    if (entries.length) {
      nodes.push({ key: `actor:${m.repo}`, text: 'Users', ...roleLook('actor'), group: 0 })
      for (const to of entries) edges.push({ from: `actor:${m.repo}`, to })
    }
    for (const w of m.warnings.filter((x) => /^Helm/.test(x))) notes.push({ key: `warn:${m.repo}:${w.slice(0, 60)}`, text: w, anchor: 'legend' })
  }
  if (!nodes.length) notes.push({ key: 'empty', text: 'No services found yet: the map is drawn from docker-compose, Kubernetes, Terraform, Helm and serverless files.', anchor: 'top-left' })
  for (const [env, d] of Object.entries(deploys).sort()) notes.push({ key: `deploy:${env}`, text: `Deployed ${d.version} to ${env}${d.service ? ` (${d.service})` : ''} · ${new Date(d.at).toISOString().slice(0, 10)}`, anchor: 'legend' })
  if (extra) {
    nodes.push(...(extra.nodes || []))
    edges.push(...(extra.edges || []))
    frames.push(...(extra.frames || []))
    notes.push(...(extra.notes || []))
  }
  return { role, key, name, graph: { nodes, edges, frames, layout: 'layered' }, notes: withCredits(notes, nodes) }
}

