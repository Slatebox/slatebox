// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The architecture views' lines as the engine draws them (owner 2026-12-01: line labels collided
// with boxes and with each other, "seats t…", "nethods and subscribes"): each orthogonal line's path
// (slateboxjs src/vendor/svg-connectable utils/geometry.js computeConnectorCoordinates: its ends where
// the line from one box's middle to the other's leaves each box, then the router's elbows), and where
// along it each line's label sits (the connector's labelPosition, 0.05 to 0.95) so that no label is on
// a box or on another label. Pure: boxes in, paths and places out. Read by reconcile (labelPosition
// on the lines of a c4 slate) and by the views test.
//
// Since 2026-12-02 the engine's orthogonal lines go around the boxes in their way, leave each end
// straight out of a side and never from a corner (ortho-route.mjs, a copy of the engine's router):
// routeOf takes the other boxes and draws the line as the engine does.

/** How far a label keeps from a port dot or a line's end (owner 2026-12-02: "routes requests to HTTPS" sat on the dots). */
export const PORT_CLEAR = 12

/**
 * The places a label must keep off: every line's two ends, and the middle of each side of every box a
 * line reaches (where the engine draws its port dots), each grown by PORT_CLEAR.
 */
export function portZones(paths, boxes = []) {
  const zone = ([x, y]) => ({ x: x - PORT_CLEAR, y: y - PORT_CLEAR, width: 2 * PORT_CLEAR, height: 2 * PORT_CLEAR })
  const out = []
  for (const path of paths) if (path.length) out.push(zone(path[0]), zone(path[path.length - 1]))
  for (const b of boxes) {
    const cx = b.x + b.width / 2
    const cy = b.y + b.height / 2
    out.push(zone([cx, b.y]), zone([b.x + b.width, cy]), zone([cx, b.y + b.height]), zone([b.x, cy]))
  }
  return out
}

import { DEFAULT_FONT } from './geometry.mjs'
import { defaultOrthogonal, orthogonalPoints } from './ortho-route.mjs'

/**
 * The size the architecture views' line labels are drawn at (the line's labelFontSize): 3/4 of the
 * notes' 20 px words (DEFAULT_FONT), just under the frames' 16 px titles. The engine's default 13 px
 * read too small beside the notes (owner 2026-12-17, PROD /canvas/4a3f28d306). 16 px left a label on
 * a box or another label in this repository's own views (scripts/architecture-*.test.mjs); 15 px clears.
 */
export const ARCH_LABEL_SIZE = Math.round(DEFAULT_FONT * 0.75)

/** The engine's label at a size: Arial words on a chip 10 wider and 4 taller than its words (13 px: 19 tall). */
export const labelLook = (fontSize) => Object.freeze({ fontSize, charWidth: 0.56, padX: 10, padY: 4, height: Math.round(fontSize * 1.15) + 4 })

/** An architecture view's label, as reconcile draws it (ARCH_LABEL_SIZE). */
export const LABEL = labelLook(ARCH_LABEL_SIZE)

// The router's least elbow (the engine's curveRadius default).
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

/** An orthogonal line's usual elbows from box a to box b (as the engine draws it when nothing is in the way). */
export function usualRouteOf(a, b) {
  const ca = center(a)
  const cb = center(b)
  return defaultOrthogonal(edgePoint(a, cb), edgePoint(b, ca), ca, cb, RADIUS)
}

/**
 * An orthogonal line's points from box a to box b, as the engine routes it: the usual elbows, or
 * around the other boxes (others: every other note's box; a box may name its group, so a box with
 * its own icon on it is not taken for a frame).
 */
export function routeOf(a, b, others = []) {
  const ca = center(a)
  const cb = center(b)
  return orthogonalPoints({ source: a, target: b, start: edgePoint(a, cb), end: edgePoint(b, ca), c1: ca, c2: cb, curveRadius: RADIUS, boxes: others }).points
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

/** A line's path for its type: the router's elbows (around the other boxes) for 'orthogonal', else straight. */
export const pathOf = (a, b, type = 'orthogonal', others = []) => (type === 'orthogonal' ? routeOf(a, b, others) : straightOf(a, b))

/**
 * The type a c4 line is drawn with: orthogonal, unless even routed around the other boxes it runs
 * through one (no way around) and a straight line would not, → 'orthogonal' | 'straight'.
 */
export function lineTypeFor(a, b, others, frames = []) {
  // frames: the frames the line crosses (each with its title, ortho-route.mjs titleBandOf); a line goes
  // around a frame's title as around a box, and the router keeps it off a frame's edge
  const touches = (r, e) => r.x < e.x + e.width && e.x < r.x + r.width && r.y < e.y + e.height && e.y < r.y + r.height
  const titles = frames.map((f) => f.title).filter((t) => t && !touches(t, a) && !touches(t, b))
  const through = (path) => others.some((o) => runsThrough(path, o)) || titles.some((t) => runsThrough(path, t))
  if (!through(routeOf(a, b, [...others, ...frames]))) return 'orthogonal'
  return through(straightOf(a, b)) ? 'orthogonal' : 'straight'
}

/** A line end's plug dot (the engine draws one at each end of a selected or hovered line): a label keeps off it. */
export const PORT = 14
const portBox = (p) => ({ x: p[0] - PORT / 2, y: p[1] - PORT / 2, width: PORT, height: PORT })

/**
 * Where each line's label goes: lines [{ id, from, to, label, type?, obstacles? }], boxes Map key → box (every
 * note on the slate: boxes, icons, frames' titles as given). A line's obstacles are the boxes the engine
 * routes it around (default none: the usual elbows). Labels are placed one by one (the order given):
 * each at the place along its line nearest the middle where its chip is clear of every box, every
 * line's end (its plug dot) and every label placed so far, else where it covers least (without its
 * "[protocol]" when only that fits).
 * → Map id → { at, box, clear, label }
 */
export function placeLabels(lines, boxes) {
  const out = new Map()
  const all = [...boxes.values()]
  const drawn = lines.filter((l) => boxes.get(l.from) && boxes.get(l.to)).map((l) => ({ ...l, path: pathOf(boxes.get(l.from), boxes.get(l.to), l.type, l.obstacles || []) }))
  // every line's two ends, where the engine draws its plug dots (unlabelled lines too)
  const ends = drawn.flatMap((l) => [portBox(l.path[0]), portBox(l.path[l.path.length - 1])])
  all.push(...ends)
  // every line's segments as thin boxes: a label is better on a stretch of its line no other line shares
  const strokes = drawn.map((l) => l.path.slice(1).map((p, i) => {
    const q = l.path[i]
    return { id: l.id, x: Math.min(p[0], q[0]) - 1, y: Math.min(p[1], q[1]) - 1, width: Math.abs(p[0] - q[0]) + 2, height: Math.abs(p[1] - q[1]) + 2 }
  }))
  // the ports: every line's ends and the side middles of the boxes lines reach
  const linked = [...new Set(drawn.flatMap((l) => [l.from, l.to]))].map((k) => boxes.get(k))
  const ports = portZones(drawn.map((l) => l.path), linked)
  const placeLine = (line, placed) => {
    const others = strokes.flat().filter((st) => st.id !== line.id)
    const place = (label) => {
      let best = null
      for (const at of AT) {
        const box = labelBoxAt(label, pointAt(line.path, at))
        const pad = grow(box, 3)
        const cover = all.reduce((s, o) => s + area(pad, o), 0) * 4 + placed.reduce((s, o) => s + area(pad, o), 0) * 40 + others.reduce((s, o) => s + area(pad, o), 0) * 6 + ports.reduce((s, o) => s + area(box, o), 0) * 20 + Math.abs(at - 0.5) * 40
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
  const labelled = drawn.filter((l) => l.label)
  for (const line of labelled) out.set(line.id, placeLine(line, [...out.values()].map((o) => o.box)))
  // then each label still on another one is placed again, knowing where all the others are
  for (let pass = 0; pass < 4; pass++) {
    let moved = false
    for (const line of labelled) {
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
