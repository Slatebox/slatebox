// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The architecture views' layout (owner 2026-12-01: "nested top to bottom with detail as you drill
// in"): boxes in tier bands from top to bottom (people, ways in, the core, data and support,
// outside systems), each frame's members kept together as one block of columns (a frame inside a
// frame at most, two deep), and each band's order chosen by barycenter sweeps so lines cross as
// little as they can (the fewest-crossings order seen wins; ties by the order given, then key).
// Pure and deterministic: the same graph and sizes give the same places.
//
// c4Layout({ nodes: [{ key, tier }], edges: [{ from, to }], frames: [{ key, members, parent }] }, size)
//   size: Map key → { width, height } (the boxes are drawn at these sizes; the layout never resizes)
//   → Map key → { x, y, width, height } relative to (0, 0), frames' title and margins included
//   gapX and gapY are the least gaps: a view with long line labels gets wider columns apart, and one
//   with a box many lines meet gets taller rows apart (c4Gaps), so the lines have room to go around the
//   boxes and their labels room to sit beside them (owner 2026-12-02: "spaced correctly")
//   gapXMost grows with the views' label size (160 at the engine's 13 px), so the longest label that fits between
//   two columns at 13 px still fits at ARCH_LABEL_SIZE.
export const C4_LAYOUT = Object.freeze({ gapX: 80, gapY: 90, gapXMost: Math.round((160 * LABEL.fontSize) / 13), gapYMost: 150, framePad: 24, frameTitle: 36, frameTop: 16, frameBottom: 24, sweeps: 8, swapRounds: 12 })

import { LABEL, runsThrough, straightOf, usualRouteOf } from './routes.mjs'

/**
 * The gaps a view's boxes are set apart by: columns as far apart as half the longest label's chip and
 * the router's margins on both sides (a label sits on a line's run between two columns), rows 10 more
 * for each line past 3 that meets the busiest box (their runs between the rows, each with room for its
 * label), within C4_LAYOUT's least and most. → { gapX, gapY }
 */
export function c4Gaps(edges, keys) {
  const L = C4_LAYOUT
  const chip = (label) => (label ? String(label).length * LABEL.fontSize * LABEL.charWidth + LABEL.padX : 0)
  const longest = Math.max(0, ...edges.map((e) => chip(e.label)))
  const degree = new Map()
  for (const e of edges) for (const k of [e.from, e.to]) degree.set(k, (degree.get(k) || 0) + 1)
  const busiest = Math.max(0, ...(keys || [...degree.keys()]).map((k) => degree.get(k) || 0))
  const gapX = Math.round(Math.min(L.gapXMost, Math.max(L.gapX, longest / 2 + 40)))
  const gapY = Math.round(Math.min(L.gapYMost, L.gapY + 10 * Math.max(0, busiest - 3)))
  return { gapX, gapY }
}

/**
 * How many times a line runs through a box other than its own two ends: on its usual elbows (the
 * engine routes around such a box, ortho-route.mjs, but a layout that needs no detour reads better and
 * scores fast), and only where a straight line would too (drawn straight where only that is clear).
 */
export function throughBoxes(places, edges) {
  let n = 0
  for (const e of edges) {
    const a = places.get(e.from)
    const b = places.get(e.to)
    if (!a || !b || e.from === e.to) continue
    // (as reconcile draws it: orthogonal, or straight where only that is clear, routes.mjs lineTypeFor)
    const others = [...places].filter(([k]) => k !== e.from && k !== e.to).map(([, box]) => box)
    const usual = usualRouteOf(a, b)
    const orth = others.filter((box) => runsThrough(usual, box)).length
    if (orth) n += Math.min(orth, others.filter((box) => runsThrough(straightOf(a, b), box)).length)
  }
  return n
}
// What a layout costs: lines crossing, and lines run through boxes (each counted as much as a crossing).
const costOf = (places, edges) => crossings(places, edges) + throughBoxes(places, edges)

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

/** Lines that cross, drawn straight between box centers (each pair of lines with four distinct ends). */
export function crossings(places, edges) {
  const segs = []
  for (const e of edges) {
    const a = places.get(e.from)
    const b = places.get(e.to)
    if (!a || !b || e.from === e.to) continue
    segs.push([e.from, e.to, a.x + a.width / 2, a.y + a.height / 2, b.x + b.width / 2, b.y + b.height / 2])
  }
  const side = (ax, ay, bx, by, cx, cy) => Math.sign((bx - ax) * (cy - ay) - (by - ay) * (cx - ax))
  let n = 0
  for (let i = 0; i < segs.length; i++) {
    for (let j = i + 1; j < segs.length; j++) {
      const [p, q, x1, y1, x2, y2] = segs[i]
      const [r, s, x3, y3, x4, y4] = segs[j]
      if (p === r || p === s || q === r || q === s) continue
      const d1 = side(x3, y3, x4, y4, x1, y1)
      const d2 = side(x3, y3, x4, y4, x2, y2)
      const d3 = side(x1, y1, x2, y2, x3, y3)
      const d4 = side(x1, y1, x2, y2, x4, y4)
      if (d1 * d2 < 0 && d3 * d4 < 0) n += 1
    }
  }
  return n
}

export function c4Layout(graph, size) {
  const L0 = C4_LAYOUT
  const nodes = graph.nodes || []
  const keys = nodes.map((n) => n.key)
  const known = new Set(keys)
  const tierOf = new Map(nodes.map((n) => [n.key, Number.isFinite(n.tier) ? n.tier : Number.isFinite(n.group) ? n.group : 0]))
  const bands = [...new Set(tierOf.values())].sort((a, b) => a - b)
  const edges = (graph.edges || []).filter((e) => known.has(e.from) && known.has(e.to) && e.from !== e.to)
  const L = { ...L0, ...c4Gaps(edges, keys) }

  // Frames: a tree two deep at most (a frame in a frame in a frame hangs on its grandparent).
  const frames = (graph.frames || []).filter((f) => f && f.key)
  const byKey = new Map(frames.map((f) => [f.key, f]))
  const parentOf = new Map()
  for (const f of frames) {
    let p = f.parent && byKey.has(f.parent) && f.parent !== f.key ? f.parent : null
    if (p && byKey.get(p).parent && byKey.has(byKey.get(p).parent)) p = null
    parentOf.set(f.key, p)
  }
  // a node is in its deepest frame
  const home = new Map()
  for (const f of frames) for (const m of f.members || []) if (known.has(m) && (!home.has(m) || parentOf.get(f.key) === home.get(m))) home.set(m, f.key)
  const depthOf = (fk) => (fk ? (parentOf.get(fk) ? 2 : 1) : 0)
  const maxDepth = Math.max(0, ...frames.map((f) => depthOf(f.key)))
  const block = (fk) => ({ key: fk, own: keys.filter((k) => (home.get(k) ?? null) === fk), children: frames.filter((f) => (parentOf.get(f.key) ?? null) === fk && f.key !== fk).map((f) => block(f.key)) })
  const root = block(null)
  const all = (b) => [...b.own, ...b.children.flatMap(all)]
  const findBlock = (b, key) => (b.key === key ? b : b.children.map((c) => findBlock(c, key)).find(Boolean) || null)

  // Band places: the same y for a band across every block; a band that a frame starts or ends at has
  // room for the frame's title and margins (two deep at most).
  const bandHeight = new Map(bands.map((t) => [t, Math.max(0, ...keys.filter((k) => tierOf.get(k) === t).map((k) => size.get(k).height))]))
  // a frame's title and top margin go above the band it starts in, its bottom margin below the band it
  // ends in (once per frame level there); a band no frame starts or ends at needs no room for one
  const levels = (pick) => {
    const at = new Map()
    for (const f of frames) {
      const ts = all(findBlock(root, f.key) || { own: [], children: [] }).map((k) => tierOf.get(k))
      if (!ts.length) continue
      const t = pick(ts)
      at.set(t, Math.max(at.get(t) || 0, depthOf(f.key) === 2 ? 1 : (frames.some((g) => parentOf.get(g.key) === f.key) ? 2 : 1)))
    }
    return at
  }
  const starts = levels((ts) => Math.min(...ts))
  const ends = levels((ts) => Math.max(...ts))
  const bandY = new Map()
  let y = 0
  for (const t of bands) {
    y += (starts.get(t) || 0) * (L.frameTitle + L.frameTop)
    bandY.set(t, y)
    y += bandHeight.get(t) + L.gapY + (ends.get(t) || 0) * L.frameBottom
  }

  const rowWidth = (list) => list.reduce((w, k) => w + size.get(k).width, 0) + Math.max(0, list.length - 1) * L.gapX
  const inBand = (list, t) => list.filter((k) => tierOf.get(k) === t)

  // Measure a block (its members' order given): its own nodes beside its child frames in the bands
  // the children use, as a column of their own; across the whole block where they do not.
  function measure(b, order) {
    const sorted = (list) => [...list].sort((x, z) => order.get(x) - order.get(z))
    const kids = [...b.children].sort((x, z) => mean(all(x), order) - mean(all(z), order) || cmp(x.key, z.key)).map((c) => ({ c, m: measure(c, order) }))
    const kidBands = new Set(kids.flatMap(({ c }) => all(c).map((k) => tierOf.get(k))))
    const own = sorted(b.own)
    const colOwn = own.filter((k) => kidBands.has(tierOf.get(k)))
    const span = own.filter((k) => !kidBands.has(tierOf.get(k)))
    const colW = Math.max(0, ...bands.map((t) => rowWidth(inBand(colOwn, t))))
    const cols = [...(colW ? [{ own: true, width: colW }] : []), ...kids.map(({ c, m }) => ({ c, m, width: m.width + 2 * L.framePad }))]
    const colsW = cols.reduce((w, c) => w + c.width, 0) + Math.max(0, cols.length - 1) * L.gapX
    const spanW = Math.max(0, ...bands.map((t) => rowWidth(inBand(span, t))))
    const width = Math.max(colsW, spanW)
    return { width, place: (x0, out) => {
      // the columns, centered in the block
      let x = x0 + (width - colsW) / 2
      for (const col of cols) {
        if (col.own) for (const t of bands) row(inBand(colOwn, t), t, x, col.width, out)
        else col.m.place(x + L.framePad + (col.width - 2 * L.framePad - col.m.width) / 2, out)
        x += col.width + L.gapX
      }
      for (const t of bands) row(inBand(span, t), t, x0, width, out)
    } }
  }
  function row(list, t, x0, width, out) {
    if (!list.length) return
    let x = x0 + (width - rowWidth(list)) / 2
    for (const k of list) {
      const s = size.get(k)
      out.set(k, { x: Math.round(x), y: Math.round(bandY.get(t) + (bandHeight.get(t) - s.height) / 2), width: s.width, height: s.height })
      x += s.width + L.gapX
    }
  }
  const layoutWith = (order) => {
    const out = new Map()
    measure(root, order).place(maxDepth * L.framePad, out)
    return out
  }

  // Barycenter sweeps: each node toward the mean place of the nodes it has lines with; keep the
  // order with the fewest crossings (the first such, so the result is stable).
  const neighbors = new Map(keys.map((k) => [k, []]))
  for (const e of edges) {
    neighbors.get(e.from).push(e.to)
    neighbors.get(e.to).push(e.from)
  }
  let order = new Map(keys.map((k, i) => [k, i]))
  let best = { order, places: layoutWith(order) }
  best.crossings = costOf(best.places, edges)
  let places = best.places
  for (let sweep = 0; sweep < L.sweeps && best.crossings > 0; sweep++) {
    const center = (k) => places.get(k).x + places.get(k).width / 2
    const bc = new Map(keys.map((k) => {
      const ns = neighbors.get(k)
      return [k, ns.length ? ns.reduce((s, n) => s + center(n), 0) / ns.length : center(k)]
    }))
    const next = [...keys].sort((a, b) => bc.get(a) - bc.get(b) || order.get(a) - order.get(b) || cmp(a, b))
    order = new Map(next.map((k, i) => [k, i]))
    places = layoutWith(order)
    const n = costOf(places, edges)
    if (n < best.crossings) best = { order, places, crossings: n }
  }
  // Then boxes swapped, band by band: each swap of two boxes in a band that leaves
  // fewer crossings is kept, until none does (Browser app's Components view had 13 crossings after
  // the sweeps alone, 2026-12-01). Deterministic: bands top to bottom, left to right.
  for (let round = 0; round < L.swapRounds && best.crossings > 0; round++) {
    let improved = false
    for (const t of bands) {
      const inBandKeys = keys.filter((k) => tierOf.get(k) === t).sort((a, b) => best.order.get(a) - best.order.get(b))
      for (let i = 0; i + 1 < inBandKeys.length && best.crossings > 0; i++) for (let j = i + 1; j < inBandKeys.length && best.crossings > 0; j++) {
        const a = inBandKeys[i]
        const b = inBandKeys[j]
        // (only boxes in the same frame trade places: a frame's boxes stay one block)
        if ((home.get(a) ?? null) !== (home.get(b) ?? null)) continue
        const next = new Map(best.order)
        next.set(a, best.order.get(b))
        next.set(b, best.order.get(a))
        const placesNext = layoutWith(next)
        const n = costOf(placesNext, edges)
        if (n < best.crossings) {
          best = { order: next, places: placesNext, crossings: n }
          inBandKeys[i] = b
          inBandKeys[j] = a
          improved = true
        }
      }
    }
    if (!improved) break
  }
  return best.places
}

function mean(list, order) {
  return list.length ? list.reduce((s, k) => s + order.get(k), 0) / list.length : 0
}
