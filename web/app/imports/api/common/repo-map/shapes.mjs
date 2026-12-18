// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The shapes a map's boxes are drawn with: the product's role shapes (architecture/roles.mjs), measured and stretched to
// a box as the engine stretches them, and where a line meets one's edge. Pure.
import { OUTLINES, OUTLINE_TEXT_BOXES, ROLE_LOOKS, roleShape } from '../architecture/roles.mjs'

// A map's boxes are one size and low: the product's outlines whose inner lines would meet the icon or the words there
// are drawn with those lines nearer the edge.
const OWN = {
  rack: 'M0 0H100V90H0ZM0 0H100V13H0ZM0 77H100V90H0Z',
  cylinder: 'M0 9A50 9 0 0 1 100 9V91A50 9 0 0 1 0 91ZM0 9A50 9 0 0 1 100 9A50 9 0 0 1 0 9Z',
  disk: 'M0 5A50 5 0 0 1 100 5V55A50 5 0 0 1 0 55ZM0 5A50 5 0 0 1 100 5A50 5 0 0 1 0 5Z',
  bucket: 'M0 8A50 8 0 0 1 100 8L88 92A38 8 0 0 1 12 92ZM0 8A50 8 0 0 1 100 8A50 8 0 0 1 0 8Z',
  card: 'M0 0H100V64H0ZM0 5H100V11H0Z',
  window: 'M0 0H100V80H0ZM0 0H100V12H0Z',
}
// Where the icon and the words go in each, in 0..1 of the box: clear of its inner lines and sloping edges.
const ROOM = {
  rack: [0.05, 0.16, 0.9, 0.68], cylinder: [0.05, 0.2, 0.9, 0.72], disk: [0.05, 0.2, 0.9, 0.72], bucket: [0.14, 0.19, 0.72, 0.72], card: [0.05, 0.2, 0.9, 0.76], window: [0.05, 0.18, 0.9, 0.78],
  folded: [0.05, 0.1, 0.9, 0.84], hexagon: [0.14, 0.1, 0.72, 0.8], octagon: [0.1, 0.08, 0.8, 0.84], pentagon: [0.15, 0.24, 0.7, 0.72], oval: [0.12, 0.12, 0.76, 0.76], gateway: [0.04, 0.17, 0.76, 0.66], relay: [0.12, 0.22, 0.76, 0.56], shield: [0.08, 0.12, 0.84, 0.66], cloud: [0.2, 0.28, 0.62, 0.64], pipe: [0.06, 0.08, 0.84, 0.84],
}
// Where the engine centers words in each of these on a slate (slateboxjs/shapes shapeTextBox of the paths above; the
// others' are in roles.mjs): the words of a note are moved from there to where the picture has them.
const ENGINE_ROOM = { cylinder: [0.042, 0.063, 0.917, 0.875], disk: [0.04, 0.063, 0.92, 0.875], bucket: [0.104, 0.042, 0.792, 0.75] }
const outlineName = (role) => (typeof lookOf(role).shape === 'object' ? lookOf(role).shape.outline : null)
const within = (b, [x, y, w, h]) => ({ x: b.x + b.width * x, y: b.y + b.height * y, width: b.width * w, height: b.height * h })
export const roomOf = (role, box) => within(box, ROOM[outlineName(role)] || [0.06, 0.08, 0.88, 0.84])
export function engineRoomOf(role, box) {
  const name = outlineName(role)
  const t = OUTLINE_TEXT_BOXES[name]
  return within(box, ENGINE_ROOM[name] || (t ? [t.x, t.y, t.w, t.h] : [0, 0, 1, 1]))
}
const lookOf = (role) => ROLE_LOOKS[role] || ROLE_LOOKS.library
const outlineOf = (role) => {
  const shape = lookOf(role).shape
  return typeof shape === 'object' ? OWN[shape.outline] || OUTLINES[shape.outline] : null
}
/** A role's shape as an operation takes it (a note on the slate is drawn as the picture is). */
export function mapShape(role) {
  const shape = roleShape(lookOf(role) === ROLE_LOOKS[role] ? role : 'library')
  return typeof shape === 'object' && OWN[shape.name] ? { ...shape, d: OWN[shape.name] } : shape
}

const COMMANDS = /([MLHVAQZ])([^MLHVAQZ]*)/g
const numbers = (s) => (s.match(/-?\d*\.?\d+/g) || []).map(Number)
const round = (x) => String(Math.round(x * 10) / 10)

/** Points along an arc (SVG's endpoint form), its end included. */
function arcPoints(x1, y1, rx, ry, large, sweep, x2, y2, steps = 16) {
  const dx = (x1 - x2) / 2
  const dy = (y1 - y2) / 2
  const k = (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry)
  if (k > 1) {
    rx *= Math.sqrt(k)
    ry *= Math.sqrt(k)
  }
  const q = Math.max(0, (rx * rx * ry * ry - rx * rx * dy * dy - ry * ry * dx * dx) / (rx * rx * dy * dy + ry * ry * dx * dx || 1))
  const s = (large === sweep ? -1 : 1) * Math.sqrt(q)
  const cx0 = (s * rx * dy) / ry
  const cy0 = (-s * ry * dx) / rx
  const cx = cx0 + (x1 + x2) / 2
  const cy = cy0 + (y1 + y2) / 2
  const from = Math.atan2((dy - cy0) / ry, (dx - cx0) / rx)
  let turn = Math.atan2((-dy - cy0) / ry, (-dx - cx0) / rx) - from
  if (sweep && turn < 0) turn += 2 * Math.PI
  if (!sweep && turn > 0) turn -= 2 * Math.PI
  return Array.from({ length: steps }, (_, i) => [cx + rx * Math.cos(from + (turn * (i + 1)) / steps), cy + ry * Math.sin(from + (turn * (i + 1)) / steps)])
}

/** An outline read once: its commands, its first closed path as points, its extents. */
const read = new Map()
function outline(d) {
  if (read.has(d)) return read.get(d)
  const commands = [...d.matchAll(COMMANDS)].map(([, c, rest]) => [c, numbers(rest)])
  let x = 0
  let y = 0
  let sub = 0
  const points = []
  const every = []
  const add = (p) => {
    ;[x, y] = p
    every.push(p)
    if (sub === 1) points.push(p)
  }
  for (const [c, v] of commands) {
    if (c === 'M') sub += 1
    if (c === 'H') add([v[0], y])
    else if (c === 'V') add([x, v[0]])
    else if (c === 'A') for (let i = 0; i + 6 < v.length; i += 7) for (const p of arcPoints(x, y, v[i], v[i + 1], v[i + 3], v[i + 4], v[i + 5], v[i + 6])) add(p)
    else if (c !== 'Z') for (let i = 0; i + 1 < v.length; i += 2) add([v[i], v[i + 1]])
  }
  const box = [Math.min(...every.map((p) => p[0])), Math.min(...every.map((p) => p[1])), Math.max(...every.map((p) => p[0])), Math.max(...every.map((p) => p[1]))]
  const out = { commands, points, box }
  read.set(d, out)
  return out
}

/** A role's shape as an SVG path filling a box { x, y, width, height }. */
export function shapePath(role, { x, y, width: w, height: h }) {
  const d = outlineOf(role)
  if (!d) {
    if (lookOf(role).shape === 'parallelogram') return `M${round(x + w * 0.1)} ${round(y)}H${round(x + w)}L${round(x + w * 0.9)} ${round(y + h)}H${round(x)}Z`
    const r = lookOf(role).shape === 'roundedrectangle' ? 16 : 3
    const [x1, y1, x2, y2] = [x, y, x + w, y + h]
    return `M${round(x1 + r)} ${round(y1)}H${round(x2 - r)}Q${round(x2)} ${round(y1)} ${round(x2)} ${round(y1 + r)}V${round(y2 - r)}Q${round(x2)} ${round(y2)} ${round(x2 - r)} ${round(y2)}H${round(x1 + r)}Q${round(x1)} ${round(y2)} ${round(x1)} ${round(y2 - r)}V${round(y1 + r)}Q${round(x1)} ${round(y1)} ${round(x1 + r)} ${round(y1)}Z`
  }
  const { commands, box } = outline(d)
  const sx = w / (box[2] - box[0])
  const sy = h / (box[3] - box[1])
  const px = (v) => round(x + (v - box[0]) * sx)
  const py = (v) => round(y + (v - box[1]) * sy)
  return commands.map(([c, v]) => {
    if (c === 'H') return `H${px(v[0])}`
    if (c === 'V') return `V${py(v[0])}`
    if (c === 'Z') return 'Z'
    const out = []
    if (c === 'A') for (let i = 0; i + 6 < v.length; i += 7) out.push(`${round(v[i] * sx)} ${round(v[i + 1] * sy)} ${v[i + 2]} ${v[i + 3]} ${v[i + 4]} ${px(v[i + 5])} ${py(v[i + 6])}`)
    else for (let i = 0; i + 1 < v.length; i += 2) out.push(`${px(v[i])} ${py(v[i + 1])}`)
    return `${c}${out.join(' ')}`
  }).join('')
}

function inside(role, box, [px, py]) {
  const d = outlineOf(role)
  let ux = (px - box.x) / box.width
  const uy = (py - box.y) / box.height
  if (ux < 0 || ux > 1 || uy < 0 || uy > 1) return false
  if (!d) return lookOf(role).shape === 'parallelogram' ? ux >= 0.1 * (1 - uy) && ux <= 1 - 0.1 * uy : true
  const { points, box: b } = outline(d)
  ux = b[0] + ux * (b[2] - b[0])
  const vy = b[1] + uy * (b[3] - b[1])
  let odd = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i]
    const [xj, yj] = points[j]
    if (yi > vy !== yj > vy && ux < ((xj - xi) * (vy - yi)) / (yj - yi) + xi) odd = !odd
  }
  return odd
}

/** Where a line that ends at a box's side, coming from `from`, meets the shape drawn in that box. */
export function meet(role, box, end, from) {
  const len = Math.hypot(end[0] - from[0], end[1] - from[1]) || 1
  const step = [(end[0] - from[0]) / len, (end[1] - from[1]) / len]
  const far = Math.max(box.width, box.height) * 0.6
  for (let go = 1; go < far; go += 1) if (inside(role, box, [end[0] + step[0] * go, end[1] + step[1] * go])) return [end[0] + step[0] * (go - 1), end[1] + step[1] * (go - 1)]
  return end
}
