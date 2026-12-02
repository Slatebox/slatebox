// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The architecture views' lines as the engine draws them (owner 2026-12-01: line labels collided
// with boxes and with each other, "seats t…", "nethods and subscribes"): each orthogonal line's path
// (slateboxjs src/vendor/svg-connectable utils/geometry.js computeConnectorCoordinates: its ends where
// the line from one box's middle to the other's leaves each box, then the router's elbows), and where
// along it each line's label sits (the connector's labelPosition, 0.05 to 0.95) so that no label is on
// a box or on another label. Pure: boxes in, paths and places out. Read by reconcile (labelPosition
// on the lines of a c4 slate) and by the views test.

/** The engine's label: 13 point Arial on a chip 10 wider and 4 taller than its words. */
export const LABEL = Object.freeze({ fontSize: 13, charWidth: 0.56, padX: 10, padY: 4, height: 19 })
// The router's own numbers: a run this close to straight is drawn straight; its least elbow.
const SNAP = 32
const RADIUS = 20
// where a label may sit along its line, nearest the middle first
const AT = [0.5, 0.42, 0.58, 0.34, 0.66, 0.27, 0.73, 0.2, 0.8, 0.14, 0.86, 0.08, 0.92]

const center = (b) => [b.x + b.width / 2, b.y + b.height / 2]

/** Where the line from a box's middle toward a point leaves the box. */
export function edgePoint(box, toward) {
  const [cx, cy] = center(box)
  const dx = toward[0] - cx
  const dy = toward[1] - cy
  if (!dx && !dy) return [cx, cy]
  const tx = dx ? box.width / 2 / Math.abs(dx) : Infinity
  const ty = dy ? box.height / 2 / Math.abs(dy) : Infinity
  const t = Math.min(tx, ty)
  return [cx + dx * t, cy + dy * t]
}

/** An orthogonal line's points from box a to box b, as the engine routes it. */
export function routeOf(a, b) {
  const ca = center(a)
  const cb = center(b)
  const p1 = edgePoint(a, cb)
  const p2 = edgePoint(b, ca)
  const dx = p2[0] - p1[0]
  const dy = p2[1] - p1[1]
  const sourceIsLeft = p1[0] < ca[0]
  const sourceIsTop = p1[1] < ca[1]
  const targetIsLeft = p2[0] < cb[0]
  const targetIsTop = p2[1] < cb[1]
  if (Math.abs(dx) <= SNAP && Math.abs(dy) > SNAP) {
    const x = (p1[0] + p2[0]) / 2
    return [[x, p1[1]], [x, p2[1]]]
  }
  if (Math.abs(dy) <= SNAP && Math.abs(dx) > SNAP) {
    const y = (p1[1] + p2[1]) / 2
    return [[p1[0], y], [p2[0], y]]
  }
  if (Math.abs(dx) > Math.abs(dy)) {
    if (sourceIsLeft === targetIsLeft) {
      const offset = Math.max(RADIUS, Math.abs(dy) / 2)
      const y = p1[1] + (dy > 0 ? -offset : offset)
      return [p1, [p1[0], y], [p2[0], y], p2]
    }
    const x = p1[0] + dx / 2
    return [p1, [x, p1[1]], [x, p2[1]], p2]
  }
  if (sourceIsTop === targetIsTop) {
    const offset = Math.max(RADIUS, Math.abs(dx) / 2)
    const x = p1[0] + (dx > 0 ? -offset : offset)
    return [p1, [x, p1[1]], [x, p2[1]], p2]
  }
  const y = p1[1] + dy / 2
  return [p1, [p1[0], y], [p2[0], y], p2]
}

/** The point a share (0..1) of the way along a path. */
export function pointAt(points, share) {
  const lengths = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]))
  let left = lengths.reduce((s, l) => s + l, 0) * share
  for (let i = 0; i < lengths.length; i++) {
    if (left <= lengths[i] || i === lengths.length - 1) {
      const f = lengths[i] ? Math.min(1, left / lengths[i]) : 0
      return [points[i][0] + (points[i + 1][0] - points[i][0]) * f, points[i][1] + (points[i + 1][1] - points[i][1]) * f]
    }
    left -= lengths[i]
  }
  return points[0]
}

/** A label's chip around a point. */
export function labelBoxAt(label, at) {
  const width = String(label).length * LABEL.fontSize * LABEL.charWidth + LABEL.padX
  return { x: at[0] - width / 2, y: at[1] - LABEL.height / 2, width, height: LABEL.height }
}

const area = (a, b) => Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y))
const grow = (b, by) => ({ x: b.x - by, y: b.y - by, width: b.width + 2 * by, height: b.height + 2 * by })

/** Whether a segment crosses the inside of a box (Liang-Barsky clipping, the box shrunk by inset). */
function segmentThrough([x1, y1], [x2, y2], box, inset) {
  const b = grow(box, -inset)
  if (b.width <= 0 || b.height <= 0) return false
  const dx = x2 - x1
  const dy = y2 - y1
  let t0 = 0
  let t1 = 1
  for (const [p, q] of [[-dx, x1 - b.x], [dx, b.x + b.width - x1], [-dy, y1 - b.y], [dy, b.y + b.height - y1]]) {
    if (p === 0) {
      if (q <= 0) return false
    } else {
      const r = q / p
      if (p < 0) t0 = Math.max(t0, r)
      else t1 = Math.min(t1, r)
      if (t0 >= t1) return false
    }
  }
  return t1 - t0 > 1e-6
}

/** Whether a path's segments run through a box (not just touch its edge). */
export function runsThrough(points, box, inset = 2) {
  for (let i = 0; i + 1 < points.length; i++) if (segmentThrough(points[i], points[i + 1], box, inset)) return true
  return false
}

/** A straight line's points from box a to box b (each end where the line between their middles leaves the box). */
export function straightOf(a, b) {
  return [edgePoint(a, center(b)), edgePoint(b, center(a))]
}

/** A line's path for its type: the router's elbows for 'orthogonal', else straight. */
export const pathOf = (a, b, type = 'orthogonal') => (type === 'orthogonal' ? routeOf(a, b) : straightOf(a, b))

/**
 * The type a c4 line is drawn with: orthogonal, unless its elbows would run through another box and a
 * straight line would not (the engine's router takes no detours), → 'orthogonal' | 'straight'.
 */
export function lineTypeFor(a, b, others) {
  const through = (path) => others.some((o) => runsThrough(path, o))
  if (!through(routeOf(a, b))) return 'orthogonal'
  return through(straightOf(a, b)) ? 'orthogonal' : 'straight'
}

/**
 * Where each line's label goes: lines [{ id, from, to, label, type? }], boxes Map key → box (every note on the
 * slate: boxes, icons, frames' titles as given). Labels are placed one by one (the order given): each
 * at the place along its line nearest the middle where its chip is clear of every box and every label
 * placed so far, else where it covers least (without its "[protocol]" when only that fits).
 * → Map id → { at, box, clear, label }
 */
export function placeLabels(lines, boxes) {
  const out = new Map()
  const all = [...boxes.values()]
  const drawn = lines.filter((l) => l.label && boxes.get(l.from) && boxes.get(l.to)).map((l) => ({ ...l, path: pathOf(boxes.get(l.from), boxes.get(l.to), l.type) }))
  // every line's segments as thin boxes: a label is better on a stretch of its line no other line shares
  const strokes = drawn.map((l) => l.path.slice(1).map((p, i) => {
    const q = l.path[i]
    return { id: l.id, x: Math.min(p[0], q[0]) - 1, y: Math.min(p[1], q[1]) - 1, width: Math.abs(p[0] - q[0]) + 2, height: Math.abs(p[1] - q[1]) + 2 }
  }))
  const placeLine = (line, placed) => {
    const others = strokes.flat().filter((st) => st.id !== line.id)
    const place = (label) => {
      let best = null
      for (const at of AT) {
        const box = labelBoxAt(label, pointAt(line.path, at))
        const pad = grow(box, 3)
        const cover = all.reduce((s, o) => s + area(pad, o), 0) * 4 + placed.reduce((s, o) => s + area(pad, o), 0) * 40 + others.reduce((s, o) => s + area(pad, o), 0) * 6 + Math.abs(at - 0.5) * 40
        if (!best || cover < best.cover) best = { at, box, cover }
      }
      return { ...best, label, clear: !all.some((o) => area(best.box, o) > 0) && !placed.some((o) => area(best.box, o) > 0) }
    }
    let best = place(line.label)
    // a label with no clear place keeps its words and drops how it travels ("sets up [MongoDB]" →
    // "sets up") when that is what fits between two boxes side by side
    const short = String(line.label).replace(/\s*\[[^\]]*\]$/, '')
    if (!best.clear && short && short !== line.label) {
      const shorter = place(short)
      if (shorter.clear) best = shorter
    }
    return best
  }
  for (const line of drawn) out.set(line.id, placeLine(line, [...out.values()].map((o) => o.box)))
  // then each label still on another one is placed again, knowing where all the others are
  for (let pass = 0; pass < 4; pass++) {
    let moved = false
    for (const line of drawn) {
      const mine = out.get(line.id)
      const rest = [...out].filter(([id]) => id !== line.id).map(([, o]) => o.box)
      if (!rest.some((o) => area(mine.box, o) > 0)) continue
      const again = placeLine(line, rest)
      if (again.at !== mine.at || again.label !== mine.label) {
        out.set(line.id, again)
        moved = true
      }
    }
    if (!moved) break
  }
  for (const [id, o] of out) out.set(id, { at: o.at, box: o.box, label: o.label, clear: o.clear && ![...out].some(([k, x]) => k !== id && area(o.box, x.box) > 0) })
  return out
}
