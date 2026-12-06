// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The organization overview (dogfood 2026-12-05: an organization with several repositories had no top
// view): one slate above every repository's System context, with each repository as one box (named as
// its System context names it, drawn as what it is: an app, a library, a docs site, an agent plugin)
// that drills into that System context, and a line wherever one repository's code shows it uses
// another's:
//   package   a package.json in A depends on a package B publishes (the app's web/app depends on
//             slateboxjs, the engine's package): "builds on", over npm
//   MCP       an MCP server A's plugin manifest connects to is at B's own domain (a .mcp.json naming
//             https://app.slatebox.com/mcp, and B is slatebox): "calls tools", over MCP
// Only with evidence, never guessed. Drawn when the recipe keeps two or more repositories; its notes are
// the recipe's, locked to people like every note it keeps (reconcile, MAINTAINED_NOTE). Pure: the
// repositories' specs and models in, one DesiredSet slate out.
import { elementLook, iconCredits } from '../_github-code/look.mjs'
import { elementOf, keys } from '/imports/api/common/architecture/spec.mjs'
import { childSlateCount } from './views.mjs'

export const OVERVIEW_ROLE = 'arch-overview'
export const OVERVIEW_KEY = 'overview'
export const OVERVIEW_LIMITS = Object.freeze({ repos: 10, lines: 16, perRow: 5 })

const sorted = (list) => [...list].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
const squash = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '')

/** What a repository is, from its spec: { kind, words, role, tier } (tier: plugins and docs above, apps, libraries below). */
export function repoKind(spec) {
  const sys = elementOf(spec, keys.system(spec.repo))
  const parts = (spec.elements || []).filter((e) => e.parent === sys?.key && (e.kind === 'container' || e.kind === 'store'))
  if (parts.some((e) => e.role === 'plugin')) return { kind: 'plugin', words: 'Agent plugin', role: 'plugin', tier: 0 }
  if (sys?.tags?.includes('cli')) return { kind: 'cli', words: 'Command-line tool', role: 'library', tier: 2 }
  if (sys?.tags?.includes('library')) return { kind: 'library', words: 'Library', role: 'library', tier: 2 }
  // a docs site: sections of pages, and at most a little code of its own (the site's scripts)
  if (parts.some((e) => e.role === 'docs') && !parts.some((e) => (e.files || 0) >= 10 || e.service)) return { kind: 'docs', words: 'Docs site', role: 'docs', tier: 0 }
  return { kind: 'app', words: 'Application', role: 'system', tier: 1 }
}

/**
 * The packages each repository publishes and the packages its code builds on (from its model's
 * package.json facts), and the MCP servers its plugin manifests connect to.
 */
function surfaceOf(model) {
  const ev = model?.evidence || {}
  const packages = ev.packages || []
  // a package it publishes: the root package of a library, every workspace package, any package not marked private
  const publishes = new Map()
  for (const p of packages) if (p.name && (!p.private || (ev.workspaces || []).some((w) => w.dir === p.dir))) publishes.set(p.name, p.file || `${p.dir ? `${p.dir}/` : ''}package.json`)
  const uses = new Map()
  for (const p of packages) for (const d of p.deps || []) if (!uses.has(d)) uses.set(d, p.file || `${p.dir ? `${p.dir}/` : ''}package.json`)
  const servers = (ev.plugins || []).flatMap((m) => (m.servers || []).filter((s) => s.url).map((s) => ({ url: s.url, file: m.file })))
  return { publishes, uses, servers }
}

/** The second-level name of an address's host: https://app.slatebox.com/mcp -> slatebox. */
const domainName = (url) => {
  try {
    const parts = new URL(url).hostname.split('.')
    return parts.length >= 2 ? parts[parts.length - 2] : parts[0]
  } catch {
    return null
  }
}

/**
 * The lines between repositories, each with its evidence: [{ from, to, label, protocol, evidence }]
 *   entries  [{ repo, spec, model }]
 */
export function repoLinks(entries) {
  const out = new Map()
  const surfaces = new Map(entries.map((e) => [e.repo, surfaceOf(e.model)]))
  const add = (from, to, label, protocol, ref) => {
    if (from === to) return
    const k = `${from}\n${to}`
    const at = out.get(k) || out.set(k, { from, to, label, protocol, evidence: [] }).get(k)
    if (at.evidence.length < 3 && !at.evidence.includes(ref)) at.evidence.push(ref)
  }
  for (const a of entries) {
    const mine = surfaces.get(a.repo)
    for (const b of entries) {
      if (a === b) continue
      const theirs = surfaces.get(b.repo)
      // a package of B that A's package.json depends on
      for (const name of sorted(theirs.publishes.keys())) if (mine.uses.has(name) && !mine.publishes.has(name)) add(a.repo, b.repo, 'builds on', 'npm', `${mine.uses.get(name)} depends on ${name}`)
      // an MCP server A connects to at B's own domain (the repository or its owner named like the domain)
      const named = squash(String(b.repo).split('/').pop())
      for (const s of mine.servers) if (named && squash(domainName(s.url)) === named) add(a.repo, b.repo, 'calls tools', 'MCP', `${s.file} connects to ${s.url}`)
    }
  }
  return [...out.values()].sort((x, y) => (x.from < y.from ? -1 : x.from > y.from ? 1 : x.to < y.to ? -1 : 1))
}

/**
 * The overview slate, or null with fewer than two repositories drawn.
 *   entries  [{ repo, spec, model }] in the recipe's order
 */
export function overviewSlate(entries) {
  const list = entries.filter((e) => e.spec && e.model).slice(0, OVERVIEW_LIMITS.repos)
  if (list.length < 2) return null
  const owners = sorted(new Set(list.map((e) => String(e.repo).split('/')[0])))
  const org = owners.join(', ')
  const nodes = list.map((e) => {
    const sys = elementOf(e.spec, keys.system(e.repo))
    const what = repoKind(e.spec)
    // the parts that open a slate of their own (Components, Data): what a click on the System context reaches
    const count = childSlateCount(e.spec, e.model?.evidence?.meteor?.collections || {})
    const name = sys?.name || String(e.repo).split('/').pop()
    // drawn as what it is (an app the system's look, a library a folded page, a plugin its piece)
    const look = elementLook(what.role === 'system' ? { kind: 'system', name, role: 'system' } : { kind: 'container', name, role: what.role, drawAs: what.role })
    return {
      key: `repo:${e.repo}`,
      // (a repository none of whose parts opens a slate says only its name: never "0 parts")
      text: [name, `[${what.words}]`, `${String(e.repo).split('/').pop()}${count ? `: ${count} part${count === 1 ? '' : 's'}` : ''} ›`].join('\n'),
      tier: what.tier,
      ...look,
      link: { slate: { role: 'arch-context', key: e.repo } },
    }
  })
  const links = repoLinks(list).slice(0, OVERVIEW_LIMITS.lines)
  const edges = links.map((l) => ({ from: `repo:${l.from}`, to: `repo:${l.to}`, label: `${l.label} (${l.protocol})` }))
  const nameOf = new Map(list.map((e) => [e.repo, elementOf(e.spec, keys.system(e.repo))?.name || String(e.repo).split('/').pop()]))
  const notes = [
    { key: 'title', text: `Overview: ${org}`, anchor: 'top-left' },
    { key: 'about', text: 'Each box is one repository; open it for its System context. A line is a package one repository builds on from another, or an MCP server it calls at another\'s address.', anchor: 'legend' },
    // what each line is drawn from (the evidence, as every view's lines have)
    ...(links.length ? [{ key: 'lines', text: `Lines from the code: ${links.map((l) => `${nameOf.get(l.from)} ${l.label} ${nameOf.get(l.to)} (${l.evidence[0]})`).join('; ')}.`.slice(0, 600), anchor: 'legend' }] : []),
  ]
  const credit = iconCredits(nodes)
  if (credit) notes.push(credit)
  return {
    role: OVERVIEW_ROLE,
    key: OVERVIEW_KEY,
    name: `Overview — ${org}`.slice(0, 120),
    level: 'Overview',
    graph: { nodes, edges, frames: [{ key: `org:${org}`, text: `GitHub: ${org}`, members: nodes.map((n) => n.key) }], layout: 'c4' },
    notes,
  }
}
