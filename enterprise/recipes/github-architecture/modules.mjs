// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// One level below the components (owner 2026-12-02: "drilling into the other parts of the system should
// show finer grained concepts too ... each node should be smartly defined"): the code concepts inside one
// part, drawn on its Modules view (views.mjs moduleView). Deterministic from the files' names and facts
// (never code):
//   groups    the folders one level below the part's own folder; a flat part (most of its files side by
//             side in one folder) is split by the first word its file names share (billing-checkout,
//             billing-portal -> "Billing"); at most 12 boxes, the smallest together as "+N more folders"
//   names     plain words, never a file or folder path: a generic folder is named by what it is
//             (utils -> Utilities), the part's own files are its "Core"; the agent may name them better
//             (architect.mjs nameConcepts), a name it gives is checked like every other name
//   detail    what each concept holds, from the facts: the collections it defines, the method areas it
//             serves, the routes it answers, the outside services it calls; no file counts (a file added
//             changes no box)
//   look      a role shape and icon from what it holds (collections: data model, methods and routes: API,
//             screens: interface, outside services: integration, else its name's capability)
// Which parts get one (deeperParts): every part the person asked for (architecture.drill), and, on
// their own, the largest parts with at least 12 files and 3 concepts, at most 24 a run across repositories.
import { fileLike, ownsFile, SPEC_LIMITS } from '/imports/api/common/architecture/spec.mjs'
import { GENERIC_NAMES, humanize } from '/imports/api/common/architecture/rules.mjs'
import { elementRole } from '/imports/api/common/architecture/element-look.mjs'

export const MODULE_LIMITS = Object.freeze({ boxes: 12, autoMinBoxes: 3, autoMinFiles: 12, autoPerRun: 24, autoPerRepoMin: 4, flatShare: 0.4, flatMinFiles: 4, detailChars: 44, listed: 3 })

const sortStr = (list) => [...list].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
const dirOf = (f) => f.split('/').slice(0, -1).join('/')
const words = (s) => String(s || '').trim().split(/\s+/).filter(Boolean)
// file-name words that say nothing about a concept (index.js, types.ts, the part's own constants)
const NOT_A_STEM = new Set(['index', 'main', 'mod', 'init', 'types', 'type', 'constants', 'const', 'utils', 'util', 'helpers', 'helper', 'common', 'shared', 'base', 'core', 'lib', 'default', 'config', 'setup', 'app', 'server', 'client', 'use', 'get', 'set', 'is', 'to', 'with', 'on'])
const UI_FILE = /\.(?:jsx|tsx|vue|svelte)$/
// folders that say where code sits, not what it does: a concept is named by the folder below them
// (web/app/server/metering -> Metering, not Server)
const WHERE = new Set(['src', 'source', 'app', 'apps', 'packages', 'pkg', 'internal', 'imports', 'server', 'client', 'common', 'shared', 'lib', 'libs', 'modules', 'api'])
// names people write their own way
const BRANDS = Object.freeze({ github: 'GitHub', gitlab: 'GitLab', google: 'Google', linear: 'Linear', slack: 'Slack', stripe: 'Stripe', zoom: 'Zoom', vanta: 'Vanta', jira: 'Jira', notion: 'Notion', figma: 'Figma', miro: 'Miro', openai: 'OpenAI', mongo: 'Mongo', mongodb: 'MongoDB', keycloak: 'Keycloak', zapier: 'Zapier', webhooks: 'webhooks', pr: 'PR', mcp: 'MCP', sso: 'SSO', ai: 'agent' })
const branded = (name) => name.split(' ').map((w, i) => {
  const b = BRANDS[w.toLowerCase()]
  if (!b) return w
  return i === 0 && /^[a-z]/.test(b) ? b[0].toUpperCase() + b.slice(1) : b
}).join(' ')
const UI_DIR = /(?:^|\/)(?:components|pages|ui|views|screens|widgets|dialogs|panels)(?:\/|$)/

/** The first word of a file's name ("billing-portal.mjs", "BillingPortal.jsx" -> "billing"), or null. */
export function stemOf(file) {
  const base = file.split('/').pop().replace(/\..*$/, '')
  const first = base.replace(/([a-z0-9])([A-Z])/g, '$1 $2').split(/[\s\-_.]+/).filter(Boolean)[0]?.toLowerCase() || ''
  return first.length >= 3 && !NOT_A_STEM.has(first) && !/^\d/.test(first) ? first : null
}

/**
 * A part's files grouped into the concepts its Modules view draws. → { root, groups: [{ id, label, dir,
 * files }], more } (groups biggest first, at most MODULE_LIMITS.boxes, the last "(more)" when folders
 * were put together; more: how many).
 */
export function moduleGroupsOf(part, files) {
  const mine = sortStr(files.filter((f) => ownsFile(part, f)))
  const dirs = mine.map((f) => dirOf(f).split('/'))
  const common = (a, b) => {
    let i = 0
    while (i < a.length && i < b.length && a[i] === b[i]) i += 1
    return a.slice(0, i)
  }
  const root = dirs.length ? dirs.reduce(common).join('/') : ''
  const rel = (f) => (root && f.startsWith(`${root}/`) ? f.slice(root.length + 1) : f)
  const folderOf = (f) => {
    const segs = rel(f).split('/')
    if (segs.length < 2) return '(top)'
    // past folders that only say where code sits, while there is a folder below them
    let i = 0
    while (i + 2 < segs.length && WHERE.has(segs[i].toLowerCase())) i += 1
    return `d:${segs.slice(0, i + 1).join('/')}`
  }
  const at = new Map(mine.map((f) => [f, folderOf(f)]))
  // a flat part: its own files, side by side, split by the word their names share
  const top = mine.filter((f) => at.get(f) === '(top)')
  const folders = new Set([...at.values()].filter((g) => g !== '(top)'))
  if (top.length >= MODULE_LIMITS.flatMinFiles && (top.length >= mine.length * MODULE_LIMITS.flatShare || folders.size < 2)) {
    const stems = new Map()
    for (const f of top) {
      const s = stemOf(f)
      if (s) stems.set(s, (stems.get(s) || 0) + 1)
    }
    for (const f of top) {
      const s = stemOf(f)
      // (a stem that is also a folder's name joins that folder: billing.js beside billing/)
      if (s && (stems.get(s) >= 2 || folders.has(`d:${s}`))) at.set(f, folders.has(`d:${s}`) ? `d:${s}` : `s:${s}`)
    }
  }
  const sizes = new Map()
  for (const g of at.values()) sizes.set(g, (sizes.get(g) || 0) + 1)
  const ranked = [...sizes].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
  const keep = new Set(ranked.slice(0, ranked.length > MODULE_LIMITS.boxes ? MODULE_LIMITS.boxes - 1 : MODULE_LIMITS.boxes).map(([g]) => g))
  const more = ranked.filter(([g]) => !keep.has(g)).length
  const byGroup = new Map()
  for (const f of mine) {
    const g = keep.has(at.get(f)) ? at.get(f) : '(more)'
    ;(byGroup.get(g) || byGroup.set(g, []).get(g)).push(f)
  }
  const groups = [...byGroup].map(([id, list]) => ({
    id: id.replace(/^[ds]:/, ''),
    kind: id.startsWith('d:') ? 'folder' : id.startsWith('s:') ? 'stem' : id,
    label: id.replace(/^[ds]:/, '').split('/').pop(),
    dir: id.startsWith('d:') ? [root, id.slice(2)].filter(Boolean).join('/') : root,
    files: list,
  }))
  // ids are unique across folders and stems (a stem never shares a folder's name: it joined it above)
  groups.sort((a, b) => (a.id === '(more)') - (b.id === '(more)') || b.files.length - a.files.length || (a.id < b.id ? -1 : 1))
  return { root, groups, more }
}

const fit = (text, n = MODULE_LIMITS.detailChars) => (text.length <= n ? text : `${text.slice(0, n - 1).replace(/[\s,]+\S*$/, '')}…`)
/** "data: slates, users +3": as many names as fit in one short line, then how many more. */
function listed(prefix, names, n = MODULE_LIMITS.detailChars) {
  let shown = 0
  const line = (k) => `${prefix}${names.slice(0, k).join(', ')}${k < names.length ? ` +${names.length - k}` : ''}`
  while (shown < Math.min(names.length, MODULE_LIMITS.listed) && line(shown + 1).length <= n) shown += 1
  return shown ? line(shown) : fit(line(1), n)
}

/**
 * What one group holds, from each file's facts (names only): the collections it defines, method areas,
 * publications, the routes it answers, the outside services it calls, and how much of it is interface.
 * vendors: model.evidence.vendors ([{ name, files }]).
 */
export function signalsOf(group, facts = {}, vendors = []) {
  const collections = new Set()
  const methods = new Set()
  const routes = new Set()
  const outside = new Set()
  let ui = 0
  const set = new Set(group.files)
  for (const f of group.files) {
    const x = facts[f] || {}
    for (const c of x.meteor?.collections || []) collections.add(c)
    for (const m of x.meteor?.methods || []) methods.add(m.split(/[./]/)[0])
    for (const h of x.meteor?.http || []) routes.add(h)
    for (const e of x.endpoints || []) routes.add(e.path)
    if (UI_FILE.test(f) || UI_DIR.test(f)) ui += 1
  }
  for (const v of vendors || []) if ((v.files || []).some((f) => set.has(f))) outside.add(v.name)
  return { collections: sortStr(collections), methods: sortStr(methods), routes: sortStr(routes), outside: sortStr(outside), ui: group.files.length ? ui / group.files.length : 0 }
}

/**
 * The role a concept is drawn as, from what it holds, else from its name (element-look.mjs capabilities).
 * Code that defines collections is the part's data model (a card), never storage: the bucket is for
 * files and media (a name that says so still draws one), and a view of buckets read as many databases.
 */
export function conceptRole(name, signals) {
  if (signals.collections.length && signals.collections.length >= signals.methods.length) return 'model'
  if (signals.methods.length || signals.routes.length) return 'api'
  if (signals.outside.length) return 'integration'
  if (signals.ui >= 0.6) return 'ui'
  return elementRole({ kind: 'component', name, role: 'service' })
}

/** One short line of what a concept holds ("collections: slates, users +2"), or null. */
export function conceptDetail(signals) {
  if (signals.collections.length) return listed('data: ', signals.collections)
  if (signals.methods.length) return listed('methods: ', signals.methods.map((m) => `${m}.*`))
  if (signals.routes.length) return listed('routes: ', signals.routes)
  if (signals.outside.length) return listed('calls ', signals.outside)
  return null
}

/** A concept's name in plain words (never a path or a file's name), unique in its view. */
function plainName(group, part, taken) {
  let name
  if (group.id === '(top)') name = 'Core'
  else if (group.id === '(more)') name = null
  else name = GENERIC_NAMES[group.label.toLowerCase()] || branded(humanize(group.label))
  if (!name) return null
  name = words(name).slice(0, SPEC_LIMITS.nameWords).join(' ')
  if (fileLike(name)) name = humanize(name.replace(/[./]/g, ' '))
  if (taken.has(name.toLowerCase())) {
    // two folders named alike: the folder above tells them apart
    const above = humanize(group.dir.split('/').slice(-2, -1)[0] || part.name)
    const alt = words(`${above} ${name.toLowerCase()}`).slice(0, SPEC_LIMITS.nameWords).join(' ')
    name = taken.has(alt.toLowerCase()) ? `${name} ${taken.size + 1}` : alt
  }
  taken.add(name.toLowerCase())
  return name
}

/** Whether a name from the agent may be drawn: 1 to 4 words, never a file's or folder's name. */
export const goodConceptName = (name) => {
  const n = words(name).length
  return n >= 1 && n <= SPEC_LIMITS.nameWords && !fileLike(name) && !/[\\/]/.test(name)
}

/**
 * The concepts of one part, ready to draw: each group with its name, detail line and role.
 *   facts    { [file]: facts } (the scan's, names only); vendors: model.evidence.vendors
 *   named    { [group id]: { name, summary } } the agent's names (architect.mjs nameConcepts), checked again here
 * → { root, more, concepts: [{ id, name, detail, role, dir, files, signals }] }
 */
export function partConcepts(part, { files = [], facts = {}, vendors = [], named = {} } = {}) {
  const { root, groups, more } = moduleGroupsOf(part, files)
  const taken = new Set()
  const concepts = groups.map((g) => {
    const signals = signalsOf(g, facts, vendors)
    const agent = named?.[g.id]
    const agentName = agent && g.id !== '(more)' && goodConceptName(agent.name) ? words(agent.name).join(' ') : null
    let name
    let summary = null
    if (agentName && !taken.has(agentName.toLowerCase())) {
      name = agentName
      taken.add(name.toLowerCase())
      const said = typeof agent.summary === 'string' ? agent.summary.trim().replace(/\.$/, '') : ''
      if (said && !fileLike(said) && !/[\\/]/.test(said)) summary = fit(said)
    } else name = g.id === '(more)' ? `+${more} more folders` : plainName(g, part, taken)
    return { id: g.id, kind: g.kind, name, detail: summary || (g.id === '(more)' ? null : conceptDetail(signals)), role: g.id === '(more)' ? 'library' : conceptRole(name, signals), dir: g.dir, files: g.files, signals }
  })
  return { root, more, concepts }
}

/**
 * The material the agent names one part's concepts from (names only, never code): the part, and each
 * concept's folder, a few file names, what it holds and the name the rules gave it.
 */
export function conceptMaterial(part, ctr, concepts) {
  return {
    part: { name: part.name, purpose: part.purpose, container: ctr?.name },
    concepts: concepts.filter((c) => c.id !== '(more)').map((c) => ({
      key: c.id,
      folder: c.dir || '.',
      draft: c.name,
      sample: c.files.map((f) => f.split('/').pop()).slice(0, 8),
      ...(c.signals.collections.length && { collections: c.signals.collections.slice(0, 12) }),
      ...(c.signals.methods.length && { methodAreas: c.signals.methods.slice(0, 12) }),
      ...(c.signals.routes.length && { routes: c.signals.routes.slice(0, 8) }),
      ...(c.signals.outside.length && { outside: c.signals.outside }),
    })),
  }
}

/** The structure the agent's names depend on: the concepts' keys, folders and what they hold (not their files). */
export function conceptsHash(concepts) {
  // (by key: a concept that grows past another changes no answer)
  const value = concepts.filter((c) => c.id !== '(more)').map((c) => [c.id, c.dir, c.signals.collections, c.signals.methods, c.signals.routes, c.signals.outside]).sort((x, y) => (x[0] < y[0] ? -1 : 1))
  let a = 0x811c9dc5
  for (const ch of JSON.stringify(value)) a = Math.imul(a ^ ch.charCodeAt(0), 0x01000193) >>> 0
  return a.toString(16)
}

/**
 * The parts drawn one level deeper: every one asked for (requested, kept in the cursor), then, on their
 * own (auto), the largest parts with at least 12 files and 3 concepts, at most `limit`. → [part keys]
 */
export function deeperParts(spec, files, { requested = [], auto = true, limit = MODULE_LIMITS.autoPerRun } = {}) {
  const parts = (spec.elements || []).filter((e) => e.kind === 'component')
  const keys = new Set(parts.map((e) => e.key))
  const out = requested.filter((k) => keys.has(k))
  if (!auto || limit <= 0) return out
  const sized = parts
    .filter((p) => !out.includes(p.key))
    .map((p) => ({ p, n: files.filter((f) => ownsFile(p, f)).length }))
    .filter((x) => x.n >= MODULE_LIMITS.autoMinFiles)
    .sort((a, b) => b.n - a.n || (a.p.key < b.p.key ? -1 : 1))
  let added = 0
  for (const { p } of sized) {
    if (added >= limit) break
    if (moduleGroupsOf(p, files).groups.length < MODULE_LIMITS.autoMinBoxes) continue
    out.push(p.key)
    added += 1
  }
  return out
}
