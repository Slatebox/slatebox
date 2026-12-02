// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// A pull request's impact on the architecture's parts (redesign S9): the parts the architecture views
// draw (components, and containers of code with none: spec.mjs), not folders. The base's spec is the
// frame, so a part keeps its name across the pull request: a changed file belongs to the base part that
// owns it; files no base part owns (a new package) are a new part named by their folder. At most 12 boxes:
// the parts added, removed and changed first, then the parts that depend on them. A pull request that
// changes only what the views leave out (tooling, tests, build files) has no architecture impact.
// Same shape as impact.mjs impactOf (modules: [{ key, name, kind }], edges, counts, empty), so the
// slate and the comment draw it the same way; impact.mjs is unchanged.
import { diffModels } from './model.mjs'
import { impactOf } from './impact.mjs'
import { matchAny } from './glob.mjs'
import { ownsFile } from './spec.mjs'

export const PART_IMPACT_LIMITS = Object.freeze({ boxes: 12 })
const ORDER = { added: 0, removed: 1, touched: 2, blast: 3 }
const words = (s) => String(s).replace(/[-_.]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).trim()

/** The parts of a spec that own code: its components, and its containers of code with no components. */
export function codeParts(spec) {
  const parents = new Set((spec.elements || []).filter((e) => e.kind === 'component').map((e) => e.parent))
  return (spec.elements || []).filter((e) => e.kind === 'component' || (e.kind === 'container' && e.owns?.length && !parents.has(e.key)))
}

/**
 * A model of parts (buildModel's shape: modules, moduleEdges, endpoints, services) from a model of the
 * code and the base spec's parts. → { model, ownerOf }
 */
function partsModel(model, parts, spec) {
  const repo = spec.repo
  // what the views leave out: the files counted as tooling, and the patterns they were counted by
  const notDrawn = [...(spec.notDrawn?.globs || []), ...(spec.notDrawn?.patterns || [])]
  const files = [...new Set((model.modules || []).flatMap((m) => m.files))].sort()
  const owner = new Map()
  for (const f of files) {
    if (notDrawn.length && matchAny(notDrawn, f)) continue
    const p = parts.find((x) => ownsFile(x, f))
    if (p) {
      owner.set(f, { key: p.key, name: p.name })
      continue
    }
    // a file no base part owns: a new part, named by its folder (packages/refunds/src/a.ts -> Refunds)
    const dirs = f.split('/').slice(0, -1)
    const top = dirs.slice(0, Math.min(2, dirs.length)).join('/') || '(root)'
    owner.set(f, { key: `new:${repo}:${top}`, name: words(top.split('/').pop()) })
  }
  const modules = new Map()
  for (const [f, o] of owner) {
    if (!modules.has(o.key)) modules.set(o.key, { key: o.key, name: o.name, path: o.key, files: [] })
    modules.get(o.key).files.push(f)
  }
  // lines: file imports, and imports of a whole package or folder (module edges), by the part holding most of each
  const weight = new Map()
  const bump = (a, b, n = 1) => {
    if (!a || !b || a === b) return
    weight.set(`${a}\n${b}`, (weight.get(`${a}\n${b}`) || 0) + n)
  }
  for (const e of model.fileEdges || []) bump(owner.get(e.from)?.key, owner.get(e.to)?.key)
  const holder = (mod) => {
    const n = new Map()
    for (const f of mod?.files || []) if (owner.has(f)) n.set(owner.get(f).key, (n.get(owner.get(f).key) || 0) + 1)
    return [...n].sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1))[0]?.[0] ?? null
  }
  const byKey = new Map((model.modules || []).map((m) => [m.key, m]))
  for (const e of model.moduleEdges || []) {
    const a = holder(byKey.get(e.from))
    const b = holder(byKey.get(e.to))
    if (a && b && a !== b && !weight.has(`${a}\n${b}`)) bump(a, b, e.weight || 1)
  }
  return {
    model: {
      repo,
      modules: [...modules.values()].map((m) => ({ ...m, files: m.files.sort() })).sort((a, b) => (a.key < b.key ? -1 : 1)),
      moduleEdges: [...weight].map(([k, w]) => ({ from: k.split('\n')[0], to: k.split('\n')[1], weight: w })).sort((a, b) => (`${a.from}${a.to}` < `${b.from}${b.to}` ? -1 : 1)),
      endpoints: model.endpoints || [],
      services: model.services || [],
      cycles: [],
    },
    owner,
  }
}

/**
 * The impact of a pull request on the base spec's parts.
 *   baseModel, headModel  buildModel of the base and the head (with fileEdges)
 *   baseSpec              the base's spec (its parts are the frame)
 *   changedPaths          the files the pull request touches (and their old paths)
 * → impactOf's shape, modules capped at 12 (dropped: how many more), and noImpact: true when it changes
 *   no part, no endpoint and no service.
 */
export function partsImpact(baseModel, headModel, baseSpec, changedPaths) {
  const parts = codeParts(baseSpec)
  const base = partsModel(baseModel, parts, baseSpec)
  const head = partsModel(headModel, parts, baseSpec)
  const delta = diffModels(base.model, head.model)
  const drawn = changedPaths.filter((p) => base.owner.has(p) || head.owner.has(p))
  const impact = impactOf(base.model, head.model, delta, drawn)
  const shown = [...impact.modules].sort((a, b) => ORDER[a.kind] - ORDER[b.kind] || (a.key < b.key ? -1 : 1)).slice(0, PART_IMPACT_LIMITS.boxes)
  const keep = new Set(shown.map((m) => m.key))
  const noImpact = !impact.modules.some((m) => m.kind !== 'blast') && !impact.counts.endpointsAdded && !impact.counts.endpointsRemoved && !impact.counts.servicesChanged
  const el = new Map(parts.map((p) => [p.key, p]))
  return {
    ...impact,
    // each part with what it is (its kind and role in the base spec; a new part is code)
    modules: impact.modules.filter((m) => keep.has(m.key)).map((m) => ({ ...m, part: el.has(m.key) ? { kind: el.get(m.key).kind, role: el.get(m.key).role ?? null, tech: el.get(m.key).tech ?? '' } : { kind: 'component', role: null, tech: '' } })),
    edges: impact.edges.filter((e) => keep.has(e.from) && keep.has(e.to)),
    dropped: impact.modules.length - shown.length,
    delta,
    noImpact,
    empty: noImpact,
  }
}
