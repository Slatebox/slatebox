// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Shared by Living architecture: code (its pull request comments) and Pull request impact (kept for
// the instances made before it was folded in, owner 2026-12-03).
//
// How a pull request's impact (impactOf, MIT: /imports/api/common/architecture/impact.mjs) is shown: a slate (prSlate: added modules green,
// changed amber, removed red, the modules depending on changed ones grey; new lines green, dropped
// ones red; one summary note; the endpoint changes in a frame; a link back to the pull request) and
// a GitHub comment (prComment: a Mermaid flowchart LR of the same, at most 40 nodes, GitHub draws it).
import { impactMermaid, KIND_WORD } from '/imports/api/common/architecture/impact.mjs'
import { elementLook, iconCredits, IMPACT, LINE, pullUrl, roleLook, roleOf, shortSha, weightWidth } from './look.mjs'

export function prSlate({ repo, pr, impact, summary, merged = false, closed = false, now = Date.now() }) {
  // The architecture's parts (spec-impact.mjs, at most 12) and services keep their role's shape and
  // icon, in the change's colors.
  const nodes = impact.modules.map((m) => ({ key: m.key, text: `${m.name}\n${KIND_WORD[m.kind]}`, ...elementLook({ kind: m.part?.kind || 'component', name: m.name, role: m.part?.role ?? null, tech: m.part?.tech ?? '' }, { colors: IMPACT[m.kind] }) }))
  const edges = impact.edges.map((e) => ({
    from: e.from,
    to: e.to,
    style: e.change === 'added' ? { ...LINE.added } : e.change === 'removed' ? { ...LINE.removed } : { lineWidth: weightWidth(e.weight) },
    ...(e.change === 'removed' && { label: 'dropped' }),
  }))
  const frames = []
  const endpointKeys = []
  for (const e of impact.endpoints.added) {
    endpointKeys.push(e.key)
    nodes.push({ key: e.key, text: `${e.method} ${e.path}`, shape: 'rectangle', colors: IMPACT.added })
  }
  for (const e of impact.endpoints.removed) {
    endpointKeys.push(`gone:${e.key}`)
    nodes.push({ key: `gone:${e.key}`, text: `${e.method} ${e.path}\nremoved`, shape: 'rectangle', colors: IMPACT.removed })
  }
  if (endpointKeys.length) frames.push({ key: 'endpoints', text: 'Endpoints', members: endpointKeys })
  const serviceKeys = []
  for (const s of impact.services.added) {
    serviceKeys.push(s.key)
    nodes.push({ key: s.key, text: `${s.label}\nadded`, ...roleLook(roleOf(s), { colors: IMPACT.added, service: s }) })
  }
  for (const s of impact.services.removed) {
    serviceKeys.push(`gone:${s.key}`)
    nodes.push({ key: `gone:${s.key}`, text: `${s.label}\nremoved`, ...roleLook(roleOf(s), { colors: IMPACT.removed, service: s }) })
  }
  if (serviceKeys.length) frames.push({ key: 'services', text: 'Services', members: serviceKeys })
  const notes = [
    { key: 'pr', text: `#${pr.number} ${pr.title}\n${repo} @ ${shortSha(pr.head.sha)}${merged ? ' · merged' : closed ? ' · closed' : ''}`, link: { url: pullUrl(repo, pr.number) }, anchor: 'top-left' },
    { key: 'summary', text: summary || (impact.empty ? 'No architecture impact.' : 'Changes shown on the diagram.'), anchor: 'legend' },
    ...(impact.dropped ? [{ key: 'more', text: `${impact.dropped} more parts depend on a change; they are not drawn.`, anchor: 'legend' }] : []),
  ]
  const credit = iconCredits(nodes)
  if (credit) notes.push(credit)
  return {
    role: 'pr',
    key: `${repo}#${pr.number}`,
    name: `#${pr.number} ${pr.title}`.slice(0, 120),
    folder: merged ? ['Pull requests', 'Merged'] : ['Pull requests'],
    graph: { nodes, edges, frames, layout: 'layered' },
    notes,
    // A pull request closed without merging: its slate goes after 14 days unless a person edited it.
    ...(closed && !merged && { retention: { deleteAfter: new Date(now + 14 * 86400000).toISOString(), unlessTouched: true } }),
  }
}

export function prComment({ impact, summary, marker }) {
  const { text, dropped } = impactMermaid(impact)
  const lines = ['### Architecture impact', '']
  // a pull request that changes only what the diagrams leave out (tooling, tests, build files)
  if (impact.empty) return { markdown: [...lines, 'No architecture impact.'].join('\n'), marker }
  if (impact.modules.length) lines.push('```mermaid', text, '```', '')
  if (dropped || impact.dropped) lines.push(`_${(dropped || 0) + (impact.dropped || 0)} more parts are on the slate or depend on a change._`, '')
  if (summary) lines.push(summary, '')
  const c = impact.counts
  lines.push(`${c.added} added · ${c.touched} changed · ${c.removed} removed · ${c.newEdges} new dependenc${c.newEdges === 1 ? 'y' : 'ies'} · ${c.endpointsAdded + c.endpointsRemoved} endpoint change${c.endpointsAdded + c.endpointsRemoved === 1 ? '' : 's'}`)
  return { markdown: lines.join('\n'), marker }
}
