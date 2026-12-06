// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Living architecture's views (owner 2026-12-01: "nested top to bottom with detail as you drill in...
// high level specs users can look at to understand systems"): linked slates drawn from one spec per
// repository (spec.mjs, rules.mjs), each with its title, a breadcrumb up, a legend, and boxes that
// drill in.
//   arch-overview    overview         Overview (two or more repositories): each repository as one box,
//                                     the packages and MCP servers one uses from another (overview.mjs)
//   arch-context     <repo>           System context: the people, the system, outside systems (9 at most)
//   arch-containers  <repo>           Containers: what runs and ships, in the system's frame (12 at most),
//                                     its outside systems as one "Outside services" box (details on L1)
//   arch-components  <container key>  Components: one container's parts (5 to 12), in its frame, with the
//                                     boxes around it that its parts talk to
//   arch-data        <repo>           Data: each store with its collections, grouped by the part that keeps them
//   arch-modules     <component key>  Modules: the code concepts inside one part (modules.mjs), for the
//                                     larger parts on their own and any part a person asked for
// One line per pair of boxes per view (flows.mjs rollUp, calm across runs with steadyFlows), at most 16;
// the rest are named in the legend. Boxes below the components view link to their folder on GitHub.
// Pure: a spec in, DesiredSet slate entries out. Children come first, so the runner makes every slate
// before it links any of them.
import { elementOf, keys, ownsFile } from '/imports/api/common/architecture/spec.mjs'
import { FLOW_LIMITS, rollUp, steadyFlows } from '/imports/api/common/architecture/flows.mjs'
import { elementRole } from '/imports/api/common/architecture/element-look.mjs'
import { commitUrl, elementLook, iconCredits, shortSha } from '../_github-code/look.mjs'
import { MODULE_LIMITS, partConcepts } from './modules.mjs'

export { MODULE_LIMITS }

export const VIEW_ROLES = Object.freeze({ overview: 'arch-overview', context: 'arch-context', containers: 'arch-containers', components: 'arch-components', data: 'arch-data', modules: 'arch-modules' })
export const VIEW_LIMITS = Object.freeze({ perRow: 6, collections: 11, around: 6 })

// Bands from top to bottom: people; what runs and ships (ways in, the core, what is shipped); data and
// support; outside systems. Few bands: a view reads at fit-to-screen.
const TIER = Object.freeze({
  actor: 0,
  proxy: 1, 'web-app': 1, frontend: 1, ui: 1, gateway: 1, cdn: 1,
  system: 1, server: 1, relay: 1, api: 1, library: 1, service: 1, agent: 1, integration: 1, billing: 1, admin: 1, worker: 1,
  plugin: 1, renderer: 1, model: 1, layout: 1, export: 1, interaction: 1, shapes: 1,
  auth: 2, store: 2, storage: 2, database: 2, cache: 2, search: 2, objectstore: 2, queue: 2, stream: 2, job: 2, scheduler: 2,
  external: 3, observability: 3,
})
const tierOf = (el) => TIER[elementRole(el)] ?? 1
// The Containers view's bands: people; ways in (and what is shipped to developers, beside them); the
// core; data and support; outside systems.
// (a library's parts: its ways in, the plugin API and its operations, beside what is shipped; the rest its core)
const L2_TIER = Object.freeze({ actor: 0, proxy: 1, 'web-app': 1, gateway: 1, cdn: 1, api: 1, library: 1, plugin: 1, server: 2, relay: 2, service: 2, worker: 2, store: 3, job: 3, auth: 3, database: 3, cache: 3, search: 3, objectstore: 3, queue: 3, stream: 3, external: 4, observability: 4 })
const l2TierOf = (el) => L2_TIER[elementRole(el)] ?? 2

const productOf = (spec) => elementOf(spec, keys.system(spec.repo))?.name || String(spec.repo).split('/').pop()
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

/**
 * A band with more boxes than a row holds is split into rows (a band of 12 reads as two rows of 6),
 * counted per frame (frames: [{ members }]): a frame's boxes are a block of their own.
 */
function wrapBands(nodes, perRow = VIEW_LIMITS.perRow, frames = [], edges = []) {
  // a box with lines to the bands above goes in the upper row, one with lines below in the lower row
  const tierAt = new Map(nodes.map((n) => [n.key, n.tier]))
  const lean = (n) => edges.reduce((sum, e) => {
    const other = e.from === n.key ? e.to : e.to === n.key ? e.from : null
    const t = other !== null ? tierAt.get(other) : undefined
    return t === undefined || t === n.tier ? sum : sum + (t < n.tier ? -1 : 1)
  }, 0)
  const frameOf = new Map()
  for (const f of frames) for (const m of f.members) frameOf.set(m, f.key)
  const byTier = new Map()
  for (const n of nodes) {
    const k = `${n.tier}|${frameOf.get(n.key) ?? ''}`
    ;(byTier.get(k) || byTier.set(k, []).get(k)).push(n)
  }
  for (const [k, list] of byTier) {
    // a band whose boxes have many lines among themselves (Command-line tools' parts all use each
    // other) is drawn as two staggered rows: in one row every line between two boxes that are not side
    // by side runs through the boxes between them (2026-12-01 polish)
    const keysIn = new Set(list.map((n) => n.key))
    const inner = edges.filter((e) => e.from !== e.to && keysIn.has(e.from) && keysIn.has(e.to)).length
    if (list.length >= 3 && list.length <= perRow && inner >= list.length - 1) {
      // boxes with lines between them go to different rows where they can (most lines first), each
      // row at most half the band, rounded up
      const near = new Map(list.map((n) => [n.key, new Set()]))
      for (const e of edges) if (e.from !== e.to && keysIn.has(e.from) && keysIn.has(e.to)) {
        near.get(e.from).add(e.to)
        near.get(e.to).add(e.from)
      }
      const cap = Math.ceil(list.length / 2)
      const rowOf = new Map()
      const order = new Map(list.map((n, i) => [n.key, i]))
      for (const n of [...list].sort((a, b) => near.get(b.key).size - near.get(a.key).size || order.get(a.key) - order.get(b.key))) {
        const count = [0, 1].map((r) => [...rowOf.values()].filter((x) => x === r).length)
        const clash = [0, 1].map((r) => [...near.get(n.key)].filter((k) => rowOf.get(k) === r).length)
        const pick = count[0] >= cap ? 1 : count[1] >= cap ? 0 : clash[0] !== clash[1] ? (clash[0] < clash[1] ? 0 : 1) : count[0] <= count[1] ? 0 : 1
        rowOf.set(n.key, pick)
      }
      for (const n of list) n.tier += rowOf.get(n.key) / 3
      continue
    }
    if (list.length <= perRow) continue
    const order = new Map(list.map((n, i) => [n.key, i]))
    list.sort((a, b) => lean(a) - lean(b) || order.get(a.key) - order.get(b.key))
    byTier.set(k, list)
    const rows = Math.ceil(list.length / perRow)
    const per = Math.ceil(list.length / rows)
    list.forEach((n, i) => {
      n.tier += Math.floor(i / per) / (rows + 1)
    })
  }
  return nodes
}

/**
 * The folder a part's link opens: the deepest folder holding most of it (at least 3/4: a whole folder it
 * owns counts as 10 files, a single file as 1), so a stray file placed in it moves no link; or null.
 */
export function folderOf(el) {
  const owns = el.owns || []
  if (!owns.length) return null
  const weighted = owns.map((g) => (g.endsWith('/**') ? { dir: g.slice(0, -3), w: 10 } : { dir: g.split('/').slice(0, -1).join('/'), w: 1 }))
  const total = weighted.reduce((n, x) => n + x.w, 0)
  const cover = new Map()
  for (const { dir, w } of weighted) {
    const parts = dir.split('/').filter(Boolean)
    for (let i = 1; i <= parts.length; i++) {
      const d = parts.slice(0, i).join('/')
      cover.set(d, (cover.get(d) || 0) + w)
    }
  }
  const best = [...cover].filter(([, w]) => w >= total * 0.75).sort((a, b) => b[0].split('/').length - a[0].split('/').length || b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]
  return best ? best[0] : null
}
const treeUrl = (repo, ref, dir) => (ref && dir ? `https://github.com/${repo}/tree/${ref}/${dir.split('/').map(encodeURIComponent).join('/')}` : null)

/** The calm lines of a view: rollUp's, kept across runs (state per view key), at most 16. */
function viewFlows(spec, level, { parent = null, flowState = {}, stateOut = {}, viewKey }) {
  const r = rollUp(spec, level, { parent })
  const steady = steadyFlows(r.flows, flowState[viewKey] ?? null)
  stateOut[viewKey] = steady.state
  // this run's lines first; a line kept only for calm fills what room is left
  const now = new Set(r.flows.map((f) => `${f.from}->${f.to}`))
  const flows = [...steady.flows.filter((f) => now.has(`${f.from}->${f.to}`)), ...steady.flows.filter((f) => !now.has(`${f.from}->${f.to}`))].slice(0, FLOW_LIMITS.lines)
  return { ...r, flows }
}

/**
 * Containers' outside systems folded into one "Outside services" box (owner 2026-12-01): its key
 * outside:<repo>; every line to or from an outside system goes to it, one line per container (the
 * line's words when one system, else "uses N outside services"). → { r, box, text, names }
 */
export function foldOutside(spec, r, { el, repo }) {
  const outside = r.boundary.filter((k) => el.get(k)?.kind === 'external')
  if (!outside.length) return { r, box: null, text: null, names: [] }
  const key = `outside:${repo}`
  const names = outside.map((k) => el.get(k).name)
  const box = { key, kind: 'external', role: 'external', name: 'Outside services', purpose: `The outside services ${spec.repo} uses.`, tech: '', tags: [] }
  const into = (k) => (outside.includes(k) ? key : k)
  const merged = new Map()
  for (const f of r.flows) {
    const id = `${into(f.from)}->${into(f.to)}`
    const at = merged.get(id)
    if (!at) merged.set(id, { ...f, from: into(f.from), to: into(f.to), systems: new Set(outside.includes(f.to) ? [f.to] : outside.includes(f.from) ? [f.from] : []) })
    else {
      at.weight = (at.weight || 0) + (f.weight || 0)
      for (const k of [f.from, f.to]) if (outside.includes(k)) at.systems.add(k)
    }
  }
  const flows = [...merged.values()].map(({ systems, ...f }) => (systems.size > 1 ? { ...f, label: `uses ${systems.size} outside services`, intent: `uses ${systems.size} outside services` } : f))
  return { r: { ...r, flows, boundary: [...r.boundary.filter((k) => !outside.includes(k)), key] }, box, text: `Outside services\n${outside.length} on System context ›`, names }
}

/**
 * What a view leaves out, in one short line (owner 2026-12-01: one tidy legend card, not a column of
 * notes): the spec's and the lines' "not drawn" sentences (rules.mjs spec.legend, flows.mjs legendOf),
 * named by kind only. No counts and no list of links, so a push that only edits code changes no word
 * (SPEC.md and the spec keep the details). alsoUsed: boxes around a Components view left off, by name.
 */
export function notDrawnLine(sentences = [], alsoUsed = []) {
  const said = sentences.filter(Boolean).join(' ')
  const parts = []
  if (/Not drawn: tooling/.test(said)) parts.push('tooling, tests and build files')
  if (/Seen once and not drawn/.test(said)) parts.push('services seen only once')
  if (/More links not drawn/.test(said)) parts.push('more links between these parts')
  if (/Weak code links/.test(said)) parts.push('single-import links')
  if (/More imports between these folders/.test(said)) parts.push('more imports between these folders')
  if (alsoUsed.length) parts.push(`also used: ${alsoUsed.join(', ')}`)
  return parts.length ? `Not drawn: ${parts.join('; ')}.` : null
}
const sentence = (text) => { const t = String(text ?? '').trim(); return t && !/[.!?]$/.test(t) ? `${t}.` : t }
const NOT_DRAWN = /^(Not drawn: tooling|Seen once and not drawn|More imports between these folders)/

function legendNotes(spec, { legend = null, extra = [], nodes = [], alsoUsed = [] }) {
  // the commit the architecture last changed at (spec.drawnSha), not the newest push: a push that only
  // edits code changes no note (owner 2026-12-01: calm diagrams)
  const sha = spec.drawnSha ?? spec.sha
  const notes = [{ key: 'synced', text: `As of ${spec.repo} @ ${shortSha(sha)}`, ...(sha && { link: { url: commitUrl(spec.repo, sha) } }), anchor: 'legend' }]
  // (the "not drawn" sentences become one line; everything else keeps its own)
  const lines = notDrawnLine([legend, ...extra.filter((t) => NOT_DRAWN.test(t))], alsoUsed)
  if (lines) notes.push({ key: 'lines', text: lines, anchor: 'legend' })
  for (const [k, text] of extra.filter((t) => !NOT_DRAWN.test(t)).entries()) notes.push({ key: `about:${k}`, text, anchor: 'legend' })
  const credit = iconCredits(nodes)
  if (credit) notes.push(credit)
  return notes
}

/** Each view's level, as the canvas's trail names it ("Containers · Slatebox"). */
export const VIEW_LEVELS = Object.freeze({ [VIEW_ROLES.overview]: 'Overview', [VIEW_ROLES.context]: 'System context', [VIEW_ROLES.containers]: 'Containers', [VIEW_ROLES.components]: 'Components', [VIEW_ROLES.data]: 'Data', [VIEW_ROLES.modules]: 'Modules' })

/**
 * The view's place for nested-slate navigation: `up`, the slate above it (its breadcrumb's last
 * step, { role, key }; the runner makes it the slate's options.up), and its `level`. System context
 * is the top: no up.
 */
export function withPlace(view) {
  const crumbs = (view.notes || []).filter((n) => /^crumb:\d+$/.test(n.key) && n.link?.slate?.role)
  const last = crumbs[crumbs.length - 1]
  return { ...view, level: VIEW_LEVELS[view.role] || null, ...(last && { up: { role: last.link.slate.role, key: last.link.slate.key } }) }
}

/** The title and breadcrumb: a note per level above, each linking to it (the last one is "Up"). */
function header(title, trail) {
  return [
    { key: 'title', text: title, anchor: 'top-left' },
    ...trail.map((t, k) => ({ key: `crumb:${k}`, text: `${k === trail.length - 1 ? 'Up: ' : ''}${t.text} ›`, link: { slate: { role: t.role, key: t.key } }, anchor: 'top-left' })),
  ]
}

const boxText = (el, more) => [el.name, ...(el.tech ? [`[${el.tech}]`] : []), ...(more ? [more] : [])].join('\n')
const node = (el, { tier = tierOf(el), text, link } = {}) => ({ key: el.key, text: text ?? boxText(el), tier, ...elementLook(el), ...(link && { link }) })
const edge = (f) => ({ from: f.from, to: f.to, label: f.label })
/**
 * A view's lines: two boxes that use each other get ONE line with an arrow at each end (its words
 * once, or both: "uses / reads"), not two lines drawn over each other with their labels on top of one
 * another (2026-12-01 polish). The line keeps the first one's direction.
 */
export function viewEdges(flows) {
  const out = []
  const at = new Map()
  for (const f of flows) {
    const back = at.get(`${f.to}->${f.from}`)
    if (back) {
      if (back.label !== f.label) back.label = `${back.label} / ${f.label}`
      back.both = true
      continue
    }
    const e = edge(f)
    at.set(`${f.from}->${f.to}`, e)
    out.push(e)
  }
  return out
}

/**
 * Every view of one repository's spec, children first.
 *   ref        the branch (or commit) folder links name
 *   flowState  the last run's line state per view key (ledger flows:<repo>); stateOut gets this run's
 *   folders    specFolders(spec): { product, container: Map(key -> path) }
 *   collections  model.evidence.meteor.collections ({ name: { files } }), for the Data view
 *   deploys    the inbound deploy stamps, on the Containers view's legend
 *   drills     the parts drawn one level deeper (modules.mjs deeperParts), with files and fileEdges:
 *              every code file of the repository and the imports between them; facts (the scan's, names
 *              only) and vendors (model.evidence.vendors) say what each concept holds; conceptNames
 *              { [part key]: { [concept id]: { name, summary } } } the agent's names (architect.mjs)
 */
/**
 * How many slates a repository's Containers view opens one level down: each part with components (its
 * Components view) and, when a store has collections drawn, the one Data view. The Overview's
 * "<repo>: N parts ›" counts these (review 2026-12-06: it said 6 parts where 5 open a slate of their own;
 * a part that only links to its folder on GitHub is not one).
 *   collections  the model's Meteor collections (model.evidence.meteor.collections)
 */
export function childSlateCount(spec, collections = {}) {
  const el = new Map((spec?.elements || []).map((e) => [e.key, e]))
  const components = spec?.views?.components || {}
  const drawn = spec?.views?.containers || []
  const drills = drawn.filter((k) => (components[k] || []).length > 0).length
  const stores = drawn.filter((k) => el.get(k)?.kind === 'store')
  const hasData = stores.length > 0 && dataGroupsOf(spec, stores, collections).some((g) => g.groups.length)
  return drills + (hasData ? 1 : 0)
}

export function specViews(spec, { ref = null, flowState = {}, stateOut = {}, folders = null, collections = {}, deploys = {}, drills = [], files = [], fileEdges = [], facts = {}, vendors = [], conceptNames = {}, overview = null } = {}) {
  const repo = spec.repo
  const product = productOf(spec)
  const sys = elementOf(spec, keys.system(repo))
  const el = new Map(spec.elements.map((e) => [e.key, e]))
  const components = spec.views.components || {}
  const drillable = (key) => (components[key] || []).length > 0
  // with several repositories, the organization overview is the top (overview.mjs): every trail starts there
  const top = overview ? [{ role: overview.role, key: overview.key, text: overview.text }] : []
  const ctxCrumb = { role: VIEW_ROLES.context, key: repo, text: `System context: ${product}` }
  const ctrCrumb = { role: VIEW_ROLES.containers, key: repo, text: `Containers: ${product}` }
  const stores = spec.views.containers.filter((k) => el.get(k)?.kind === 'store')
  const dataGroups = dataGroupsOf(spec, stores, collections)
  const hasData = dataGroups.some((g) => g.groups.length)
  const out = []
  const drilled = new Set(drills.filter((k) => el.get(k)?.kind === 'component'))

  // L4: each drilled part's modules (before its Components view, which links to it)
  const modules = new Map()
  for (const key of [...drilled].sort()) {
    const view = moduleView(spec, el.get(key), { ref, folders, files, fileEdges, facts, vendors, named: conceptNames[key] || {}, ctxCrumb, ctrCrumb, product, top })
    modules.set(key, view.graph.nodes.length)
    out.push(view)
  }

  // L3: each code container's components
  for (const [ctrKey, list] of Object.entries(components).sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const ctr = el.get(ctrKey)
    if (!ctr) continue
    const r = viewFlows(spec, 'components', { parent: ctrKey, flowState, stateOut, viewKey: `components:${ctrKey}` })
    // the boxes around the view: only those its lines reach, at most VIEW_LIMITS.around below it (the
    // ones with the most lines; the rest are named in the legend), and the callers above it
    const linesOf = (k) => r.flows.filter((f) => f.from === k || f.to === k).length
    const calls = (k) => r.flows.some((f) => f.from === k) && !r.flows.some((f) => f.to === k)
    const touched = r.boundary.filter((k) => el.has(k) && linesOf(k) > 0)
    const above = touched.filter((k) => el.get(k).kind === 'person' || calls(k))
    const below = touched.filter((k) => !above.includes(k)).sort((a, b) => linesOf(b) - linesOf(a) || (a < b ? -1 : 1))
    const kept = new Set([...above, ...below.slice(0, VIEW_LIMITS.around)])
    const left = below.slice(VIEW_LIMITS.around)
    const flows = r.flows.filter((f) => (kept.has(f.from) || f.from === ctrKey || list.includes(f.from)) && (kept.has(f.to) || f.to === ctrKey || list.includes(f.to)))
    const frames = [{ key: ctrKey, text: `${ctr.name}${ctr.tech ? ` [${ctr.tech}]` : ''}`, members: list }]
    const nodes = wrapBands([
      ...list.map((k) => {
        const c = el.get(k)
        const url = treeUrl(repo, ref, folderOf(c))
        // (no file count: a file added changes no box; SPEC.md lists each part's folders)
        // a part drawn one level deeper links to its Modules view ("6 modules ›", as a container says
        // "12 components ›"); the others to their folder on GitHub
        const link = drilled.has(k) ? { slate: { role: VIEW_ROLES.modules, key: k } } : url ? { url } : null
        return node(c, { tier: 10, ...(link && { link }), text: boxText({ ...c, tech: '' }, drilled.has(k) ? `${plural(modules.get(k), 'module')} ›` : null) })
      }),
      ...[...kept].map((k) => {
        const b = el.get(k)
        const tier = above.includes(k) ? 0 : b.kind === 'external' ? 30 : 20
        const link = drillable(k) ? { slate: { role: VIEW_ROLES.components, key: k } } : b.kind === 'store' && hasData ? { slate: { role: VIEW_ROLES.data, key: repo } } : null
        return node(b, { tier, ...(link && { link }), text: boxText(b, drillable(k) ? `${plural(components[k].length, 'component')} ›` : null) })
      }),
    ], VIEW_LIMITS.perRow, frames, flows)
    // outside systems and other containers below share one band when they fit in a row
    const low = nodes.filter((n) => n.tier >= 20)
    if (low.length <= VIEW_LIMITS.perRow) for (const n of low) n.tier = 20
    const legend = r.legend || null
    const deeper = list.some((k) => drilled.has(k))
    const extra = [`${ctr.name}: ${sentence(ctr.purpose)} ${deeper ? 'A part with modules opens them; the others link to their folder on GitHub.' : 'Each part links to its folder on GitHub.'}`]
    out.push({
      role: VIEW_ROLES.components,
      key: ctrKey,
      name: `Components — ${product} › ${ctr.name}`,
      ...(folders && { folder: folders.container.get(ctrKey) || folders.product }),
      graph: { nodes, edges: viewEdges(flows), frames, layout: 'c4' },
      notes: [...header(`Components: ${ctr.name}`, [...top, ctxCrumb, ctrCrumb]), ...legendNotes(spec, { legend, extra, nodes, alsoUsed: left.map((k) => el.get(k).name) })],
    })
  }

  // Data: each store and its collections, grouped by the part that keeps them
  if (hasData) {
    const nodes = []
    const frames = []
    for (const { store, groups } of dataGroups) {
      if (!groups.length) continue
      const members = []
      for (const g of groups) {
        const k = `data:${store.key}:${g.key}`
        members.push(k)
        // a box that links to its part's container says so with "›", as every drill link does (a click on that line opens it)
        nodes.push({ key: k, text: `${g.name}\n${plural(g.count, 'collection')}${g.link ? ' ›' : ''}`, tier: 1, ...elementLook({ kind: 'component', name: 'storage', role: 'storage' }), ...(g.link && { link: g.link }) })
      }
      frames.push({ key: store.key, text: `${store.name}${store.tech ? ` [${store.tech}]` : ''}`, members })
    }
    const extra = [`Collections by the part of the code that keeps them; each box links to that part's container.`, ...dataGroups.filter((g) => g.more).map((g) => `${g.store.name}: ${g.more} smaller groups of collections are shown together.`)]
    out.push({
      role: VIEW_ROLES.data,
      key: repo,
      name: `Data — ${product}`,
      ...(folders && { folder: folders.product }),
      graph: { nodes: wrapBands(nodes), edges: [], frames, layout: 'c4' },
      notes: [...header(`Data: ${product}`, [...top, ctxCrumb, ctrCrumb]), ...legendNotes(spec, { extra, nodes })],
    })
  }

  // L2: containers in the system's frame (what it ships to developers in a frame of its own), people
  // above, outside systems below
  {
    const viewed = viewFlows(spec, 'containers', { flowState, stateOut, viewKey: 'containers' })
    // owner 2026-12-01: the outside systems are ONE box here, linking to System context, where each is drawn
    const fold = foldOutside(spec, viewed, { el, repo })
    const r = fold.r
    // (a repository that is one library ships all of it: its parts stay in its own frame, never split
    // into the system and a "Shipped to developers" frame drawn outside it; review 2026-12-05)
    const wholeLibrary = Boolean(sys?.tags?.some((t) => t === 'library' || t === 'cli'))
    const shipped = wholeLibrary ? [] : r.nodes.filter((k) => ['library', 'api'].includes(elementRole(el.get(k))) || el.get(k)?.tags?.includes('shipped'))
    const inside = r.nodes.filter((k) => !shipped.includes(k))
    const frames = [{ key: `boundary:${repo}`, text: product, members: inside }]
    if (shipped.length) frames.push({ key: `shipped:${repo}`, text: 'Shipped to developers', members: shipped })
    const nodes = wrapBands([
      ...r.boundary.filter((k) => el.get(k)?.kind === 'person').map((k) => node(el.get(k), { tier: l2TierOf(el.get(k)) })),
      ...r.nodes.map((k) => {
        const c = el.get(k)
        const link = drillable(k) ? { slate: { role: VIEW_ROLES.components, key: k } } : c.kind === 'store' && hasData ? { slate: { role: VIEW_ROLES.data, key: repo } } : treeUrl(repo, ref, folderOf(c)) ? { url: treeUrl(repo, ref, folderOf(c)) } : null
        // a library's parts are one band (two staggered rows of three for six parts): bands by role made it
        // three rows of two, a tall slate that opened off-center and clipped at fit-to-screen (DOGFOOD 2026-12-06)
        return node(c, { tier: wholeLibrary && c.kind === 'container' ? L2_TIER.service : l2TierOf(c), ...(link && { link }), text: boxText(c, drillable(k) ? `${plural(components[k].length, 'component')} ›` : c.kind === 'store' && hasData ? 'Collections ›' : null) })
      }),
      ...(fold.box ? [node(fold.box, { tier: l2TierOf(fold.box), text: fold.text, link: { slate: { role: VIEW_ROLES.context, key: repo } } })] : []),
    ], VIEW_LIMITS.perRow, frames, r.flows)
    const extra = [...(spec.legend || [])]
    if (fold.box) extra.push(`Outside services: ${fold.names.join(', ')} (each drawn on System context).`)
    // how much code is newer than the agent's last look, in steps of 5% (so it moves rarely)
    const drift = Math.floor((spec.drift || 0) * 20) * 5
    if (drift >= 5) extra.push(`Accuracy: about ${drift}% of the code in the agent's parts is newer than its last look; it looks again past 15%.`)
    for (const [env, d] of Object.entries(deploys).sort()) extra.push(`Deployed ${d.version} to ${env}${d.service ? ` (${d.service})` : ''} · ${new Date(d.at).toISOString().slice(0, 10)}`)
    out.push({
      role: VIEW_ROLES.containers,
      key: repo,
      name: `Containers — ${product}`,
      ...(folders && { folder: folders.product }),
      graph: { nodes, edges: viewEdges(r.flows), frames, layout: 'c4' },
      notes: [...header(`Containers: ${product}`, [...top, ctxCrumb]), ...legendNotes(spec, { legend: r.legend, extra, nodes })],
    })
  }

  // L1: the system in its context
  {
    const r = viewFlows(spec, 'context', { flowState, stateOut, viewKey: 'context' })
    const count = spec.views.containers.length
    const nodes = r.nodes.map((k) => {
      const e = el.get(k)
      if (k === sys?.key) return node(e, { text: `${e.name}\n${plural(count, 'container')} ›`, link: { slate: { role: VIEW_ROLES.containers, key: repo } } })
      return node(e, { text: e.name })
    })
    out.push({
      role: VIEW_ROLES.context,
      key: repo,
      name: `System context — ${product}`,
      ...(folders && { folder: folders.product }),
      graph: { nodes, edges: viewEdges(r.flows), frames: [], layout: 'c4' },
      notes: [...header(`System context: ${product}`, top), ...legendNotes(spec, { legend: r.legend, extra: sys?.purpose ? [`${product}: ${sys.purpose}`] : [], nodes })],
    })
  }
  return out.map(withPlace)
}

/** Each store's collections, grouped by the part of the code whose files name them (at most 11 groups and "+N more"). */
function dataGroupsOf(spec, stores, collections) {
  const owners = spec.elements.filter((e) => e.kind === 'component' || (e.kind === 'container' && e.owns?.length))
  const containerOf = (e) => (e.kind === 'component' ? e.parent : e.key)
  const names = Object.keys(collections || {}).sort()
  return stores.map((storeKey) => {
    const store = elementOf(spec, storeKey)
    // (one store: every collection is in it; several: none is guessed)
    if (stores.length !== 1 || !/mongo/i.test(`${store.tech} ${store.name}`)) return { store, groups: [], more: 0 }
    const byOwner = new Map()
    for (const name of names) {
      const files = collections[name].files || []
      const counts = new Map()
      for (const f of files) {
        const o = owners.find((e) => e.kind === 'component' && ownsFile(e, f)) || owners.find((e) => ownsFile(e, f))
        if (o) counts.set(o.key, (counts.get(o.key) || 0) + 1)
      }
      const top = [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0] ?? null
      ;(byOwner.get(top) || byOwner.set(top, []).get(top)).push(name)
    }
    let groups = [...byOwner].map(([ownerKey, list]) => {
      const o = ownerKey ? elementOf(spec, ownerKey) : null
      const ctr = o ? containerOf(o) : null
      return { key: ownerKey ? ownerKey.split(':').pop() : 'other', name: o ? o.name : 'Other code', count: list.length, ...(ctr && (spec.views.components || {})[ctr] && { link: { slate: { role: VIEW_ROLES.components, key: ctr } } }) }
    }).sort((a, b) => b.count - a.count || (a.key < b.key ? -1 : 1))
    let more = 0
    if (groups.length > VIEW_LIMITS.collections + 1) {
      const rest = groups.slice(VIEW_LIMITS.collections)
      more = rest.length
      groups = [...groups.slice(0, VIEW_LIMITS.collections), { key: 'more', name: `+${rest.length} more parts`, count: rest.reduce((n, g) => n + g.count, 0) }]
    }
    return { store, groups, more }
  })
}

/**
 * One part's modules (L4): the code concepts inside it (modules.mjs partConcepts), at most 12 boxes, each
 * named in plain words with what it holds on its second line (the collections it defines, the method
 * areas it serves, the routes it answers, the outside services it calls) and drawn as its role (data model,
 * API, interface, integration...), linking to its folder on GitHub, never to a file diagram. The imports
 * between them as lines (at most 16, the strongest), each named by what the one used is: "reads and
 * writes" data, "calls" an API, "shows" an interface, else "uses". Breadcrumb: System context ›
 * Containers › the container's Components.
 */
function moduleView(spec, part, { ref, folders, files, fileEdges, facts, vendors, named, ctxCrumb, ctrCrumb, product, top = [] }) {
  const repo = spec.repo
  const ctr = elementOf(spec, part.parent)
  const { more, concepts } = partConcepts(part, { files, facts, vendors, named })
  const keyOf = (id) => `mod:${part.key}:${id}`
  const conceptOf = new Map()
  for (const c of concepts) for (const f of c.files) conceptOf.set(f, c)
  const nodes = wrapBands(concepts.map((c) => {
    const url = treeUrl(repo, ref, c.dir)
    return { key: keyOf(c.id), text: [c.name, ...(c.detail ? [c.detail] : [])].join('\n'), tier: 1, ...elementLook({ kind: 'component', name: c.name, role: 'service', drawAs: c.role }), ...(url && { link: { url } }) }
  }))
  // imports between the boxes, strongest first, at most 16 lines
  const weight = new Map()
  for (const e of fileEdges) {
    const a = conceptOf.get(e.from)
    const b = conceptOf.get(e.to)
    if (a && b && a !== b) weight.set(`${a.id}\n${b.id}`, (weight.get(`${a.id}\n${b.id}`) || 0) + 1)
  }
  const byId = new Map(concepts.map((c) => [c.id, c]))
  const verb = (c) => (c.role === 'model' || c.role === 'storage' ? 'reads and writes' : c.role === 'api' ? 'calls' : c.role === 'ui' ? 'shows' : 'uses')
  const lines = [...weight].sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1))
  const edges = viewEdges(lines.slice(0, FLOW_LIMITS.lines).map(([k]) => {
    const [from, to] = k.split('\n')
    return { from: keyOf(from), to: keyOf(to), label: verb(byId.get(to)) }
  }))
  const extra = [`${part.name}: ${sentence(part.purpose)} Each box is one area of its code, with what it holds, and links to its folder on GitHub.`]
  if (more) extra.push(`${more} smaller folders are shown together as one box.`)
  if (lines.length > FLOW_LIMITS.lines) extra.push('More imports between these folders are not drawn.')
  const compCrumb = { role: VIEW_ROLES.components, key: ctr.key, text: `Components: ${ctr.name}` }
  return {
    role: VIEW_ROLES.modules,
    key: part.key,
    name: `Modules — ${product} › ${part.name}`,
    ...(folders && { folder: folders.container.get(ctr.key) || folders.product }),
    graph: { nodes, edges, frames: [{ key: part.key, text: part.name, members: nodes.map((n) => n.key) }], layout: 'c4' },
    notes: [...header(`Modules: ${part.name}`, [...top, ctxCrumb, ctrCrumb, compCrumb]), ...legendNotes(spec, { extra, nodes })],
  }
}
