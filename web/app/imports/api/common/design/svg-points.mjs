// Where the lines of a drawing go: its paths as points, its transforms as matrices. Used where a design is checked (server/design/drawing.mjs) and
// to know what lies behind words (behind.mjs). Pure.
export const numbers = (value) => (String(value ?? '').match(/-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/gi) ?? []).map(Number).filter(Number.isFinite)

export const IDENTITY = [1, 0, 0, 1, 0, 0]
export const times = ([a, b, c, d, e, g], [h, i, j, k, l, m]) => [a * h + c * i, b * h + d * i, a * j + c * k, b * j + d * k, a * l + c * m + e, b * l + d * m + g]
/** What a transform does, or an error for one that cannot be read. */
export function matrixOf(transform) {
  let out = IDENTITY
  const all = String(transform ?? '')
  for (const [, name, args] of all.slice(0, all.lastIndexOf(')') + 1).matchAll(/(?<!\w)(\w+)\s*\(([^)]*)\)/g)) {
    const n = numbers(args)
    const turn = ((n[0] ?? 0) * Math.PI) / 180
    if (name === 'translate') out = times(out, [1, 0, 0, 1, n[0] ?? 0, n[1] ?? 0])
    else if (name === 'scale') out = times(out, [n[0] ?? 1, 0, 0, n[1] ?? n[0] ?? 1, 0, 0])
    else if (name === 'rotate') out = times(times(times(out, [1, 0, 0, 1, n[1] ?? 0, n[2] ?? 0]), [Math.cos(turn), Math.sin(turn), -Math.sin(turn), Math.cos(turn), 0, 0]), [1, 0, 0, 1, -(n[1] ?? 0), -(n[2] ?? 0)])
    else if (name === 'skewX') out = times(out, [1, 0, Math.tan(turn), 1, 0, 0])
    else if (name === 'skewY') out = times(out, [1, Math.tan(turn), 0, 1, 0, 0])
    else if (name === 'matrix' && n.length === 6) out = times(out, n)
    else throw new Error('a move that cannot be read')
  }
  return out
}

const NEEDS = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 }
// an arc, read one number behind the other: two radii, a tilt, two flags and where it ends
const ARC_NUMBER = /[\s,]*([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)/iy, ARC_FLAG = /[\s,]*([01])/y, ARC_END = /\s*(?:,\s*)?$/y
const ARC = [ARC_NUMBER, ARC_NUMBER, ARC_NUMBER, ARC_FLAG, ARC_FLAG, ARC_NUMBER, ARC_NUMBER]
const took = (each, words, at) => { each.lastIndex = at.from; const found = each.exec(words); if (found) at.from = each.lastIndex; return found }
/** A path's rings, as points close enough together for what lies inside it; steps: how many to a curve (its box, to the unit,
 * takes more). Throws when a line cannot be read. */
export const pathRings = (d, steps = 8) => ringsOf(pathParts(d), steps)
const bad = () => { throw new Error('a line that cannot be read') }
/** The commands of a path, read: [[letter, its numbers]]. Throws like pathRings. A letter drawn again and again is read once (ready/lib/letters.mjs). */
export function pathParts(d) {
  if (/[^MLHVCSQTAZmlhvcsqtaz\d\s,.+eE-]/.test(d) || !/^\s*[Mm]/.test(d)) bad()
  const parts = []
  for (const [, letter, rest] of d.matchAll(/([MLHVCSQTAZmlhvcsqtaz])([^MLHVCSQTAZmlhvcsqtaz]*)/g)) {
    const up = letter.toUpperCase(), need = NEEDS[up]
    let n = []
    if (up === 'A') { // its two flags may stand with no space after them
      const at = { from: 0 }
      while (!took(ARC_END, rest, at)) for (const each of ARC) n.push(Number((took(each, rest, at) ?? bad())[1]))
    } else if (need) n = numbers(rest)
    if (need && (!n.length || n.length % need)) bad()
    parts.push([letter, n])
  }
  return parts
}
/** Those commands as rings of points. */
export function ringsOf(parts, steps = 8) {
  const rings = []
  let out = null
  let [x, y, sx, sy] = [0, 0, 0, 0]
  let last = null // the control point a smooth curve mirrors: [command, x, y]
  const curve = (...p) => { for (let i = 1; i <= steps; i += 1) { const t = i / steps, u = 1 - t; out.push(p.length === 4
    ? [u * u * x + 2 * u * t * p[0] + t * t * p[2], u * u * y + 2 * u * t * p[1] + t * t * p[3]]
    : [u ** 3 * x + 3 * u * u * t * p[0] + 3 * u * t * t * p[2] + t ** 3 * p[4], u ** 3 * y + 3 * u * u * t * p[1] + 3 * u * t * t * p[3] + t ** 3 * p[5]]) } }
  for (const [letter, n] of parts) {
    const up = letter.toUpperCase(), rel = letter !== up, need = NEEDS[up]
    if (need === 0) { [x, y] = [sx, sy]; last = null; rings.push(out = [[x, y]]); continue }
    for (let i = 0; i < n.length; i += need) {
      const p = n.slice(i, i + need)
      const [ox, oy] = rel ? [x, y] : [0, 0]
      if (up === 'M' || up === 'L') { [x, y] = [p[0] + ox, p[1] + oy]; if (up === 'M' && i === 0) { [sx, sy] = [x, y]; rings.push(out = []) } out.push([x, y]); last = null }
      else if (up === 'H') { x = p[0] + ox; out.push([x, y]); last = null }
      else if (up === 'V') { y = p[0] + oy; out.push([x, y]); last = null }
      else if (up === 'A') { arc(out, x, y, p[0], p[1], p[2], p[3], p[4], p[5] + ox, p[6] + oy, steps * 2); [x, y] = [p[5] + ox, p[6] + oy]; last = null }
      else {
        const q = p.map((v, k) => v + (k % 2 ? oy : ox))
        const mirror = (kinds) => (last && kinds.includes(last[0]) ? [2 * x - last[1], 2 * y - last[2]] : [x, y])
        if (up === 'C') { curve(...q); last = ['C', q[2], q[3]] }
        else if (up === 'S') { const m = mirror('C'); curve(...m, ...q); last = ['C', q[0], q[1]] }
        else if (up === 'Q') { curve(...q); last = ['Q', q[0], q[1]] }
        else { const m = mirror('Q'); curve(...m, ...q); last = ['Q', ...m] }
        ;[x, y] = q.slice(-2)
      }
    }
  }
  return rings.filter((ring) => ring.length > 1)
}
function arc(out, x1, y1, rx, ry, tilt, large, sweep, x2, y2, steps) {
  rx = Math.abs(rx); ry = Math.abs(ry)
  if (!rx || !ry || (x1 === x2 && y1 === y2)) { out.push([x2, y2]); return }
  const t = (tilt * Math.PI) / 180, cos = Math.cos(t), sin = Math.sin(t)
  const px = (cos * (x1 - x2) + sin * (y1 - y2)) / 2, py = (-sin * (x1 - x2) + cos * (y1 - y2)) / 2
  const k = Math.max(1, Math.sqrt((px / rx) ** 2 + (py / ry) ** 2))
  rx *= k; ry *= k
  const f2 = Math.max(0, (rx * rx * ry * ry - rx * rx * py * py - ry * ry * px * px) / (rx * rx * py * py + ry * ry * px * px))
  const s = (Number(large) === Number(sweep) ? -1 : 1) * Math.sqrt(f2)
  const cx = (s * rx * py) / ry, cy = (-s * ry * px) / rx
  const mx = cos * cx - sin * cy + (x1 + x2) / 2, my = sin * cx + cos * cy + (y1 + y2) / 2
  const from = Math.atan2((py - cy) / ry, (px - cx) / rx), to = Math.atan2((-py - cy) / ry, (-px - cx) / rx)
  let turn = to - from
  if (sweep && turn < 0) turn += 2 * Math.PI
  if (!sweep && turn > 0) turn -= 2 * Math.PI
  for (let i = 1; i <= steps; i += 1) { const a = from + (turn * i) / steps; out.push([mx + rx * Math.cos(a) * cos - ry * Math.sin(a) * sin, my + rx * Math.cos(a) * sin + ry * Math.sin(a) * cos]) }
}
