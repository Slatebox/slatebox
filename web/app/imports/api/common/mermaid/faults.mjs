// What a reader would find wrong with a drawing, counted as the canvas draws it: a line through a note, a frame or a
// frame's title that is not its own; a label over a note, a title, a frame or another label; two lines running opposite
// ways between the same two ends, drawn as one; two boxes over each other where neither holds the other. plan.mjs takes the drawing with the fewest.
import { grow, labelSize, segment, segmentHitsBox, titleBox, titleSize } from './layout.mjs'

const NEAR = 4 // a line keeps at least this far from what it does not join
const STEPS = 32 // stretches a curve is measured in
const SIDE = { right: [1, 0, 1, 0.5], left: [-1, 0, 0, 0.5], bottom: [0, 1, 0.5, 1], top: [0, -1, 0.5, 0] }
export const SIDE_HANDLE = 0.12 + 0.55 * 0.3

/** The line from box a to box b, both ends at the middle of one side, as points along the curve (svg.connectable geometry). */
export function sideCurve(a, b, name, steps = STEPS) {
  const [nx, ny, px, py] = SIDE[name]
  const p1 = { x: a.x + px * a.width, y: a.y + py * a.height }
  const p2 = { x: b.x + px * b.width, y: b.y + py * b.height }
  const handle = Math.max(20, Math.hypot(p2.x - p1.x, p2.y - p1.y) * SIDE_HANDLE)
  const at = (k, axis, n) => {
    const t = k / steps
    const u = 1 - t
    return u * u * u * p1[axis] + 3 * u * u * t * (p1[axis] + n * handle) + 3 * u * t * t * (p2[axis] + n * handle) + t * t * t * p2[axis]
  }
  return Array.from({ length: steps + 1 }, (_, k) => ({ x: at(k, 'x', nx), y: at(k, 'y', ny) }))
}

/** The point a share of the way along, by length. */
export function pointAlong(points, share) {
  const lengths = points.slice(1).map((q, i) => Math.hypot(q.x - points[i].x, q.y - points[i].y))
  let left = lengths.reduce((sum, l) => sum + l, 0) * share
  for (let i = 0; i < lengths.length; i += 1) {
    if (left <= lengths[i] || i === lengths.length - 1) {
      const t = lengths[i] ? Math.min(1, left / lengths[i]) : 0
      return { x: points[i].x + (points[i + 1].x - points[i].x) * t, y: points[i].y + (points[i + 1].y - points[i].y) * t }
    }
    left -= lengths[i]
  }
  return points[0]
}

const over = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const within = (a, b) => a.x >= b.x && a.y >= b.y && a.x + a.width <= b.x + b.width && a.y + a.height <= b.y + b.height
export const meetsBox = (points, box) => points.slice(1).some((q, i) => segmentHitsBox(points[i], q, box))

/**
 * boxes: [{name, x, y, width, height, title}] (title: a frame's; a note has none), lines: [{from, to, label, at, side}],
 * holds(outer, name): whether that frame is `name` or holds it. → how many of each: [lines through a note or a frame,
 * lines through a title, labels, boxes, pairs].
 */
export function faultsOf({ boxes, lines, holds }) {
  const known = new Map(boxes.map((box) => [box.name, box]))
  const frames = boxes.filter((box) => box.title !== undefined).map((box) => ({ box, title: titleBox(box, titleSize(box.title)) }))
  const titles = new Map(frames.map(({ box, title }) => [box.name, title]))
  // (a frame drawn too small for what it holds does not hold it for the eye)
  const inside = (outer, box) => holds(outer.name, box.name) && within(box, outer)
  const found = [0, 0, 0, 0, 0]
  const chips = []
  const drawn = new Map()
  for (const line of lines) {
    const pair = `${line.from}\u0000${line.to}`
    if (line.from === line.to || drawn.has(pair)) continue
    drawn.set(pair, line)
    const [a, b] = [known.get(line.from), known.get(line.to)]
    const path = line.side ? sideCurve(a, b, line.side) : segment(a, b)
    const xs = path.map((p) => p.x)
    const ys = path.map((p) => p.y)
    const reach = { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) }
    let chip = null
    if (line.label) {
      const mid = pointAlong(path, line.at)
      const { width, height } = labelSize(line.label)
      chip = { x: mid.x - width / 2, y: mid.y - height / 2, width, height }
      for (const other of chips) if (over(chip, other)) found[2] += 1
      chips.push(chip)
    }
    const near = grow(reach, NEAR + 1)
    for (const box of boxes) {
      const byLine = over(near, box)
      const byChip = chip !== null && over(chip, box)
      if (!byLine && !byChip) continue
      const title = titles.get(box.name)
      const end = box === a || box === b
      const own = inside(box, a) || inside(box, b)
      const behind = inside(a, box) || inside(b, box)
      if (byLine && !own && !behind && meetsBox(path, grow(box, NEAR))) found[0] += 1
      if (byLine && title && !end && meetsBox(path, title)) found[1] += 1
      if (byChip && (title ? over(chip, title) || !own : true)) found[2] += 1
    }
  }
  for (const line of drawn.values()) {
    const back = drawn.get(`${line.to}\u0000${line.from}`)
    if (back && line.from < line.to && (line.side ?? null) === (back.side ?? null)) found[4] += 1
  }
  // (by their left edges, so that each is held against its neighbours alone)
  const across = [...boxes].sort((a, b) => a.x - b.x)
  across.forEach((a, i) => {
    for (let k = i + 1; k < across.length && across[k].x < a.x + a.width; k += 1) if (over(a, across[k]) && !inside(a, across[k]) && !inside(across[k], a)) found[3] += 1
  })
  return found
}
