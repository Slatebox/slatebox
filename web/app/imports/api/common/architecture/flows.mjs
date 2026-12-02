// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The lines of each architecture view (owner 2026-12-01: "a spiderweb far too detailed"): the spec's
// flows are kept at the finest level (component to component, rules.mjs), and each view draws ONE
// line per pair of its own boxes, rolled up from every flow between their parts. A line says what it
// is for and how it travels ("reads and writes [MongoDB]"), never a bare count. Weak import-only
// lines stay off the slate, and a slate draws at most 16 lines: the rest are named in its legend.
// steadyFlows keeps lines calm across runs: a new import line appears only once it is strong
// enough (T_on), and a line that weakens goes only after it stayed weak for T_off runs.
// Pure: JSON in, JSON out.

export const FLOW_LIMITS = Object.freeze({ lines: 16, evidence: 3, on: 3, off: 2 })
// lines to any one box around a view (an outside system, another container), and the share of a
// slate's lines those may take while the view's own boxes still have lines to draw
const BOUNDARY_PER_BOX = 2
const BOUNDARY_SHARE = 0.4

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0)
const idOf = (f) => `${f.from}->${f.to}`

/**
 * The boxes of one view.
 *   level 'context'     the System context view (people, the system, outside systems)
 *   level 'containers'  the containers and stores, with the people and outside systems around them
 *   level 'components'  one container's components (parent: its key), with the boxes its parts
 *                       talk to: other containers and stores, people and outside systems
 * → { nodes: [key] (in view order), boundary: [key] (the boxes around the view's own) }
 */
export function viewNodes(spec, level, { parent = null } = {}) {
  const views = spec.views || {}
  const kindOf = new Map((spec.elements || []).map((e) => [e.key, e.kind]))
  const around = (views.context || []).filter((k) => ['person', 'external'].includes(kindOf.get(k)))
  if (level === 'context') return { nodes: [...(views.context || [])], boundary: [] }
  if (level === 'containers') return { nodes: [...(views.containers || [])], boundary: around }
  if (level === 'components') {
    const own = [...((views.components || {})[parent] || [])]
    const boundary = [...(views.containers || []).filter((k) => k !== parent), ...around]
    return { nodes: own, boundary }
  }
  throw new Error(`No view level ${level}.`)
}

/** The box of a view an element is drawn in: itself or its nearest ancestor among the view's boxes. */
function liftTo(spec, boxes) {
  const parentOf = new Map((spec.elements || []).map((e) => [e.key, e.parent]))
  const memo = new Map()
  return (key) => {
    if (memo.has(key)) return memo.get(key)
    let k = key
    const seen = new Set()
    while (k && !boxes.has(k) && !seen.has(k)) {
      seen.add(k)
      k = parentOf.get(k) ?? null
    }
    const out = k && boxes.has(k) ? k : null
    memo.set(key, out)
    return out
  }
}

const importOnly = (f) => f.evidence.every((e) => e.kind === 'import')

/**
 * One view's lines. → { nodes, boundary, flows, hidden, legend }
 *   frame   a components view's container key (its lines to the boxes around it start there), or null
 *   flows   [{ from, to, label, intent, protocol, weight, evidence }] at most FLOW_LIMITS.lines, one per
 *           pair of boxes (each direction once), strongest first by kind (not only imports) then weight
 *   hidden  the lines left off (weaker than minWeight, or past the cap), for the legend
 *   legend  one sentence naming what is not drawn, or null
 * minWeight: an import-only line needs at least this many imports (default 2 between components,
 * 1 elsewhere). Lines between two boundary boxes are not the view's and are never drawn.
 */
export function rollUp(spec, level, { parent = null, minWeight, maxLines = FLOW_LIMITS.lines } = {}) {
  const { nodes, boundary } = viewNodes(spec, level, { parent })
  const own = new Set(nodes)
  // a components view is drawn inside its container's frame (key: parent): the container's own lines
  // to the boxes around it (its database, its relay) start at the frame
  const frame = level === 'components' && parent ? parent : null
  const boxes = new Set([...nodes, ...boundary, ...(frame ? [frame] : [])])
  const lift = liftTo(spec, boxes)
  const min = minWeight ?? (level === 'components' ? 2 : 1)
  const pairs = new Map()
  for (const f of spec.flows || []) {
    const a = lift(f.from)
    const b = lift(f.to)
    if (!a || !b || a === b) continue
    // a view draws the lines that touch its own boxes (or its frame)
    if (!own.has(a) && !own.has(b) && a !== frame && b !== frame) continue
    // inside one container's view, a line between its frame and its own part is not a line
    if (frame && ((a === frame && own.has(b)) || (b === frame && own.has(a)))) continue
    const id = `${a}->${b}`
    const p = pairs.get(id) || pairs.set(id, { from: a, to: b, weight: 0, intents: new Map(), protocols: new Map(), said: new Map(), saidHow: new Map(), evidence: [] }).get(id)
    const w = Number(f.weight) || 1
    p.weight += w
    p.intents.set(f.intent, (p.intents.get(f.intent) || 0) + w)
    if (f.protocol) p.protocols.set(f.protocol, (p.protocols.get(f.protocol) || 0) + w)
    // what a flow shown by more than imports says (a DDP call, a compose link, an SDK) names the line
    if (!importOnly(f)) {
      p.said.set(f.intent, (p.said.get(f.intent) || 0) + w)
      if (f.protocol) p.saidHow.set(f.protocol, (p.saidHow.get(f.protocol) || 0) + w)
    }
    for (const e of f.evidence || []) if (!p.evidence.some((x) => x.kind === e.kind && x.ref === e.ref)) p.evidence.push(e)
  }
  const top = (m) => [...m].sort((x, y) => y[1] - x[1] || cmp(x[0], y[0]))[0]?.[0] ?? null
  const lines = [...pairs.values()].map((p) => {
    // evidence: the strongest kinds first (a compose reference or an SDK says more than an import)
    const evidence = [...p.evidence].sort((x, y) => (x.kind === 'import') - (y.kind === 'import') || cmp(x.kind, y.kind) || cmp(x.ref, y.ref)).slice(0, FLOW_LIMITS.evidence)
    const intent = top(p.said) || top(p.intents) || 'uses'
    const protocol = p.said.size ? top(p.saidHow) : top(p.protocols)
    return { from: p.from, to: p.to, intent, protocol, label: labelOf(intent, protocol), weight: p.weight, evidence, importOnly: evidence.every((e) => e.kind === 'import') }
  })
  // Which lines a slate keeps, in order: a person's lines; lines between the view's own boxes shown
  // by more than imports (compose, DDP, routes); the view's own import lines, heaviest first; then the
  // lines to the boxes around the view (outside systems, other containers), heaviest first, at most
  // BOUNDARY_PER_BOX to any one of them and at most BOUNDARY_SHARE of the slate's lines while its own
  // lines still need room. A line between two boxes is drawn once whatever the number of imports.
  const person = new Set((spec.elements || []).filter((e) => e.kind === 'person').map((e) => e.key))
  // (the container frame's own lines, to its database or relay, count with the view's own structure)
  const classOf = (l) => (person.has(l.from) || person.has(l.to) ? 0 : own.has(l.from) && own.has(l.to) ? (l.importOnly ? 2 : 1) : frame && (l.from === frame || l.to === frame) && !l.importOnly ? 1 : 3)
  lines.sort((a, b) => classOf(a) - classOf(b) || a.importOnly - b.importOnly || b.weight - a.weight || cmp(idOf(a), idOf(b)))
  const drawn = []
  const hidden = []
  const perBox = new Map()
  const outside = (l) => (own.has(l.from) || l.from === frame ? l.to : l.from)
  const candidates = []
  for (const l of lines) {
    if (l.importOnly && l.weight < min) hidden.push({ ...l, why: 'weak' })
    else if (classOf(l) === 3 && (perBox.get(outside(l)) || 0) >= BOUNDARY_PER_BOX) hidden.push({ ...l, why: 'cap' })
    else {
      if (classOf(l) === 3) perBox.set(outside(l), (perBox.get(outside(l)) || 0) + 1)
      candidates.push(l)
    }
  }
  const ownLines = candidates.filter((l) => classOf(l) < 3)
  // around the view: each box's strongest line first, then each box's second
  const rank = new Map()
  const seenBox = new Map()
  for (const l of candidates.filter((x) => classOf(x) === 3)) {
    const n = seenBox.get(outside(l)) || 0
    seenBox.set(outside(l), n + 1)
    rank.set(l, n)
  }
  const around = candidates.filter((l) => classOf(l) === 3).sort((a, b) => rank.get(a) - rank.get(b) || b.weight - a.weight || cmp(idOf(a), idOf(b)))
  const aroundRoom = Math.max(maxLines - ownLines.length, Math.floor(maxLines * BOUNDARY_SHARE))
  const keptAround = around.slice(0, aroundRoom)
  const keptOwn = ownLines.slice(0, maxLines - Math.min(keptAround.length, aroundRoom))
  const room = maxLines - keptOwn.length
  for (const l of candidates) {
    if (keptOwn.includes(l) || (keptAround.includes(l) && keptAround.indexOf(l) < room)) drawn.push(l)
    else hidden.push({ ...l, why: 'cap' })
  }
  const strip = ({ importOnly: _, ...l }) => l
  drawn.sort((a, b) => cmp(idOf(a), idOf(b)))
  return { nodes, boundary, frame, flows: drawn.map(strip), hidden: hidden.map(({ importOnly: _, ...l }) => l), legend: legendOf(spec, hidden) }
}

/** A line's words: what it is for, and how it travels in brackets (never the import count). */
export function labelOf(intent, protocol) {
  const words = String(intent || 'uses').trim()
  return protocol && protocol !== 'import' ? `${words} [${protocol}]` : words
}

function legendOf(spec, hidden) {
  if (!hidden.length) return null
  const name = new Map((spec.elements || []).map((e) => [e.key, e.name]))
  const cap = hidden.filter((l) => l.why === 'cap')
  const weak = hidden.filter((l) => l.why === 'weak')
  const parts = []
  // no counts, and only lines as strong as the views draw, by name: a push that only edits code (one
  // import more or less) leaves the words as they were (redesign S8, calm pushes)
  if (cap.length) {
    const strong = cap.filter((l) => !l.importOnly || (l.weight || 0) >= FLOW_LIMITS.on).map((l) => `${name.get(l.from) ?? l.from} → ${name.get(l.to) ?? l.to}`).sort()
    parts.push(strong.length ? `More links not drawn: ${strong.slice(0, 6).join(', ')}${cap.length > Math.min(6, strong.length) ? ', and more' : ''}.` : 'More links not drawn.')
  }
  if (weak.length) parts.push('Weak code links (a single import) are not drawn.')
  return parts.join(' ')
}

/**
 * Calm lines across runs (hysteresis). flows: this run's rolled-up lines; state: the last run's
 * { [from->to]: { shown, weak } } (or null on a first run).
 *  - a line that is not only imports (compose, SDK, route, env) is drawn as soon as it is seen
 *  - a new import-only line is drawn once it carries at least `on` imports
 *  - a drawn line stays while it is seen; once it is gone (or no longer drawn by rollUp), it stays
 *    drawn for `off` more runs, then goes
 * → { flows (to draw, sorted), state (to keep for the next run) }
 * A first run (no state) draws every line it is given: there is nothing to keep calm yet.
 */
export function steadyFlows(flows, state, { on = FLOW_LIMITS.on, off = FLOW_LIMITS.off } = {}) {
  const prev = state || null
  const next = {}
  const out = []
  const now = new Map(flows.map((f) => [idOf(f), f]))
  for (const [id, f] of now) {
    const was = prev?.[id]
    const strongKind = (f.evidence || []).some((e) => e.kind !== 'import')
    const shown = !prev || was?.shown || strongKind || f.weight >= on
    next[id] = { shown, weak: 0, last: f }
    if (shown) out.push(f)
  }
  for (const [id, was] of Object.entries(prev || {})) {
    if (now.has(id) || !was.shown) continue
    const weak = (was.weak || 0) + 1
    if (weak < off) {
      next[id] = { shown: true, weak, last: was.last }
      out.push(was.last)
    }
  }
  out.sort((a, b) => cmp(idOf(a), idOf(b)))
  return { flows: out, state: next }
}
