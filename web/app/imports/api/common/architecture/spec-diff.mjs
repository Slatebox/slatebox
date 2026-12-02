// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// What changed between two specs of the same repository, in the terms a person reads the diagrams in
// (spec.mjs): parts added, removed, renamed or moved to another container, lines between them added or
// dropped, and import cycles between parts that are new. Calm by design (owner 2026-12-01: a push that
// only edits code changes nothing): a file count, a line's weight or its evidence is not a change; a line
// that only imports counts once it carries as many imports as the views need to draw it (flows.mjs
// FLOW_LIMITS.on), so one stray import makes no card. An empty diff means no slate operation,
// no What changed card and no pull request. Pure: two specs in, a diff out.
import { findCycles } from './extract/cycles.mjs'
import { FLOW_LIMITS } from './flows.mjs'
import { ownsFile } from './spec.mjs'

const FIELDS = ['name', 'kind', 'parent', 'role', 'tech', 'purpose']
const byKey = (list) => new Map((list || []).map((x) => [x.key, x]))
const flowId = (f) => `${f.from}->${f.to}`
const sortKeys = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

/**
 * The lines of a spec that count: one per pair of elements; a line that only imports counts from
 * FLOW_LIMITS.on imports.
 */
export function countedFlows(spec, { on = FLOW_LIMITS.on } = {}) {
  const el = byKey(spec?.elements)
  const out = new Map()
  for (const f of spec?.flows || []) {
    const a = el.get(f.from)
    const b = el.get(f.to)
    if (!a || !b) continue
    // as the views draw them (flows.mjs steadyFlows): a line that only imports shows from `on` imports
    const importOnly = (f.evidence || []).every((ev) => ev.kind === 'import')
    if (importOnly && (f.weight || 0) < on) continue
    const id = flowId(f)
    if (!out.has(id)) out.set(id, f)
  }
  return out
}

/**
 * The import cycles between parts of the code (components, and containers of code with no components),
 * as lists of keys.
 */
export function partCycles(spec) {
  const parents = new Set((spec?.elements || []).filter((e) => e.kind === 'component').map((e) => e.parent))
  const parts = (spec?.elements || []).filter((e) => e.kind === 'component' || (e.kind === 'container' && e.owns?.length && !parents.has(e.key))).map((e) => e.key).sort(sortKeys)
  const set = new Set(parts)
  // every import counts here: a cycle of one import each is still a cycle
  const edges = (spec?.flows || []).filter((f) => set.has(f.from) && set.has(f.to) && f.from !== f.to).map((f) => ({ from: f.from, to: f.to, weight: f.weight || 1 }))
  return findCycles(parts, edges)
}

// An element's files, each relative to the folder of the glob that owns it (so packages/ledger/src/a.ts
// and packages/books/src/a.ts are the same file of a renamed part).
function relFiles(el, files) {
  const out = new Set()
  for (const f of files) {
    if (!ownsFile(el, f)) continue
    const g = (el.owns || []).find((x) => ownsFile({ owns: [x] }, f))
    const base = g && g.endsWith('/**') ? g.slice(0, -3) : ''
    out.add(base ? f.slice(base.length + 1) : f)
  }
  return out
}

/**
 * before, after: specs (before may be null: a first spec is not a change). options.files: { before,
 * after } every code file of each, to tell a part moved to a new folder (the same files, at least 70% of
 * them: a rename, its key changes) from one removed and another added.
 * → { added: { elements, flows }, removed: { elements, flows }, renamed: [{ key, from, to }],
 *     moved: [{ key, from, to }], changed: [{ key, fields }], newCycles: [[key]], empty }
 */
export function specDiff(before, after, options = {}) {
  const delta = { added: { elements: [], flows: [] }, removed: { elements: [], flows: [] }, renamed: [], moved: [], changed: [], newCycles: [], empty: true }
  if (!before || !after) return delta
  const a = byKey(before.elements)
  const b = byKey(after.elements)
  for (const key of [...b.keys()].sort(sortKeys)) if (!a.has(key)) delta.added.elements.push(b.get(key))
  for (const key of [...a.keys()].sort(sortKeys)) if (!b.has(key)) delta.removed.elements.push(a.get(key))
  // renamed in code: a removed part and an added one of the same kind with the same files
  if (options.files?.before && options.files?.after) {
    for (const gone of [...delta.removed.elements]) {
      if (!gone.owns?.length) continue
      const was = relFiles(gone, options.files.before)
      let best = null
      for (const born of delta.added.elements) {
        if (born.kind !== gone.kind || !born.owns?.length) continue
        const now = relFiles(born, options.files.after)
        const shared = [...was].filter((f) => now.has(f)).length
        const overlap = shared / Math.max(was.size, now.size, 1)
        if (overlap >= 0.7 && (!best || overlap > best.overlap)) best = { born, overlap }
      }
      if (!best) continue
      delta.removed.elements = delta.removed.elements.filter((e) => e !== gone)
      delta.added.elements = delta.added.elements.filter((e) => e !== best.born)
      delta.renamed.push({ key: best.born.key, fromKey: gone.key, from: gone.name, to: best.born.name })
    }
  }
  const renamedTo = new Map(delta.renamed.filter((r) => r.fromKey).map((r) => [r.fromKey, r.key]))
  for (const key of [...b.keys()].sort(sortKeys)) {
    const was = a.get(key)
    const now = b.get(key)
    if (!was) continue
    if (was.name !== now.name) delta.renamed.push({ key, from: was.name, to: now.name })
    if ((was.parent ?? null) !== (now.parent ?? null)) delta.moved.push({ key, from: was.parent ?? null, to: now.parent ?? null })
    const fields = FIELDS.filter((f) => f !== 'name' && f !== 'parent' && (was[f] ?? null) !== (now[f] ?? null))
    if (fields.length) delta.changed.push({ key, fields })
  }
  const fa = countedFlows(before, options)
  const fb = countedFlows(after, options)
  // a renamed part's lines are the same lines
  const asNow = (f) => `${renamedTo.get(f.from) ?? f.from}->${renamedTo.get(f.to) ?? f.to}`
  const was = new Set([...fa.values()].map(asNow))
  for (const id of [...fb.keys()].sort(sortKeys)) if (!was.has(id)) delta.added.flows.push(fb.get(id))
  for (const id of [...fa.keys()].sort(sortKeys)) if (!fb.has(asNow(fa.get(id)))) delta.removed.flows.push(fa.get(id))
  const seen = new Set(partCycles(before).map((c) => c.map((k) => renamedTo.get(k) ?? k).join('|')))
  delta.newCycles = partCycles(after).filter((c) => !seen.has(c.join('|')))
  // what the views show also changes when a box joins or leaves a view
  const viewsSame = JSON.stringify(before.views || {}) === JSON.stringify(after.views || {})
  delta.empty = viewsSame && !delta.added.elements.length && !delta.removed.elements.length && !delta.added.flows.length && !delta.removed.flows.length &&
    !delta.renamed.length && !delta.moved.length && !delta.changed.length && !delta.newCycles.length
  return delta
}

/** How many of each a diff holds, flat (an event's data is names and numbers). */
export function diffCounts(delta) {
  const count = (list, kind) => list.filter((e) => e.kind === kind).length
  return {
    containersAdded: count(delta.added.elements, 'container'), componentsAdded: count(delta.added.elements, 'component'),
    outsideAdded: count(delta.added.elements, 'external'), storesAdded: count(delta.added.elements, 'store'), flowsAdded: delta.added.flows.length,
    containersRemoved: count(delta.removed.elements, 'container'), componentsRemoved: count(delta.removed.elements, 'component'),
    outsideRemoved: count(delta.removed.elements, 'external'), storesRemoved: count(delta.removed.elements, 'store'), flowsRemoved: delta.removed.flows.length,
    renamed: delta.renamed.length, moved: delta.moved.length,
  }
}
