// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The architecture spec as docs/architecture/SPEC.md: the high-level spec a person reads to
// understand the system, top to bottom (System context, Containers, each container's components,
// how the parts talk, what is not drawn). Plain words; no code; the same spec gives the same file.
import { SPEC_LIMITS } from './spec.mjs'
import { FLOW_LIMITS } from './flows.mjs'

const esc = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ')
const list = (items) => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`)
const MAX_LINKS = 12

/** spec → Markdown text. options.slateUrl(key): a link to the element's slate, when there is one. */
export function renderSpecMd(spec, { slateUrl = () => null } = {}) {
  const by = new Map(spec.elements.map((e) => [e.key, e]))
  const name = (k) => by.get(k)?.name ?? k
  const sys = spec.elements.find((e) => e.kind === 'system')
  const out = []
  const linked = (e) => (slateUrl(e.key) ? `[${e.name}](${slateUrl(e.key)})` : e.name)
  out.push(`# ${sys.name} architecture`, '')
  out.push(`${sys.purpose}`, '')
  out.push(`This file is kept by the Living architecture recipe from ${spec.repo}${(spec.drawnSha ?? spec.sha) ? ` as of ${String(spec.drawnSha ?? spec.sha).slice(0, 7)}` : ''}${spec.source === 'rules' ? ', drawn from the code\'s structure alone (no agent)' : ''}. Edits people make on the architecture slates are kept on the next update.`, '')

  out.push('## System context', '')
  const people = spec.views.context.map((k) => by.get(k)).filter((e) => e?.kind === 'person')
  const outside = spec.views.context.map((k) => by.get(k)).filter((e) => e?.kind === 'external')
  if (people.length) {
    out.push('Who uses it:', '')
    for (const p of people) out.push(`- **${esc(p.name)}**: ${esc(p.purpose)}`)
    out.push('')
  }
  if (outside.length) {
    out.push('What it relies on outside itself:', '')
    for (const x of outside) out.push(`- **${esc(x.name)}**: ${esc(x.purpose)}`)
    out.push('')
  }

  out.push('## Containers', '')
  out.push('The parts that run or ship, each on its own.', '')
  out.push('| Part | What it does | Technology |', '| --- | --- | --- |')
  for (const k of spec.views.containers) {
    const c = by.get(k)
    out.push(`| ${esc(linked(c))} | ${esc(c.purpose)} | ${esc(c.tech) || ' '} |`)
  }
  out.push('')
  for (const k of spec.views.containers) {
    const parts = spec.views.components?.[k]
    if (!parts?.length) continue
    const c = by.get(k)
    out.push(`### ${c.name}`, '')
    out.push(`${c.purpose} ${parts.length} components.`, '')
    for (const p of parts.map((x) => by.get(x))) {
      const folders = (p.owns || []).filter((g) => g.endsWith('/**')).map((g) => `\`${g.slice(0, -3)}\``)
      out.push(`- **${esc(p.name)}**: ${esc(p.purpose)}${folders.length ? ` Folders: ${list(folders.slice(0, 4))}${folders.length > 4 ? ` and ${folders.length - 4} more` : ''}.` : ''}`)
    }
    out.push('')
  }

  out.push('## How the parts talk', '')
  const upper = spec.flows.filter((f) => by.get(f.from)?.kind !== 'component' && by.get(f.to)?.kind !== 'component')
  for (const f of upper.slice(0, SPEC_LIMITS.containers * 3)) out.push(`- ${esc(name(f.from))} → ${esc(name(f.to))}: ${esc(f.intent)}${f.protocol ? ` (${esc(f.protocol)})` : ''}`)
  if (!upper.length) out.push('- No connections between deploy units were found.')
  out.push('')
  // the links between components the views draw (as many imports as a line needs), by name: a push
  // that only edits code leaves this file as it was
  const parts = spec.flows.filter((f) => by.get(f.from)?.kind === 'component' && by.get(f.to)?.kind === 'component' && (f.weight || 0) >= FLOW_LIMITS.on)
    .sort((a, b) => (name(a.from) + name(a.to) < name(b.from) + name(b.to) ? -1 : 1)).slice(0, MAX_LINKS)
  if (parts.length) {
    out.push('Main links between components:', '')
    for (const f of parts) out.push(`- ${esc(name(f.from))} → ${esc(name(f.to))}`)
    out.push('')
  }

  if (spec.legend?.length) {
    out.push('## Not drawn', '')
    for (const l of spec.legend) out.push(`- ${esc(l)}`)
    out.push('')
  }
  return `${out.join('\n').replace(/\n{3,}/g, '\n\n').trim()}\n`
}
