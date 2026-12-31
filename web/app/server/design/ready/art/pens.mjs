// The pens the calm drawings are made with: a cut of a gouge, a leaf, a twig, a hill, a glow. Every maker of marks returns
// path data or marks in the picture's own units, so one drawing suits a page, a post and a story. Our own drawings.
import { art } from '../lib/theme.mjs'
import { brushes, circle, group, oval, path, polar, r1, rect, seeded, smooth, taper, along } from '../../../../imports/api/common/design/lines.mjs'
export { brushes, circle, group, oval, path, polar, r1, rect, seeded, smooth, taper, along }

/** A scene as a block for a page: draw(p, W, H, o) fills its box, whatever its shape. says: what it shows. more: colors of its own by role. */
export const scenic = (draw, says, { id = 'picture', part = 'Picture', more = null, ...o } = {}) => (x, y, w, h, c) => {
  const cc = more ? { ...c, color: { ...c.color, ...more(c.color) } } : c
  return art(id, part, [x, y, w, h], [0, 0, w, h], draw(brushes(cc.color), w, h, { u: c.u, free: c.free ?? 0, ...o }), says, cc)
}
const tight = (list) => list.map((n) => { const t = String(r1(n)).replace(/^(-?)0\./, '$1.'); return t }).reduce((s, t) => (s && !t.startsWith('-') ? `${s} ${t}` : s + t), '')
const rad = (a) => (a * Math.PI) / 180
/** One cut of a gouge from a to b: thin, thick, thin. */
export const cut = (ax, ay, bx, by, wide, lean = 0) => {
  const dx = bx - ax, dy = by - ay, long = Math.hypot(dx, dy) || 1, nx = -dy / long, ny = dx / long, mx = ax + dx * 0.45 + nx * lean, my = ay + dy * 0.45 + ny * lean
  // (relative, one decimal, no leading zero: a linocut holds thousands of these)
  const q = (ux, uy, vx, vy) => `q${tight([ux, uy, vx, vy])}`
  return `M${tight([ax, ay])}${q(mx + nx * wide - ax, my + ny * wide - ay, dx, dy)}${q(mx - nx * wide - bx, my - ny * wide - by, -dx, -dy)}Z`
}
/** A cut that starts at a point and ends wide and round. */
export const wedge = (ax, ay, bx, by, w0, w1) => { const long = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / long, ny = (bx - ax) / long, dx = bx - ax, dy = by - ay, e = w1 * 0.8; return `M${tight([ax + nx * w0, ay + ny * w0])}L${tight([bx + nx * w1, by + ny * w1])}q${tight([(dx / long) * e - nx * w1, (dy / long) * e - ny * w1, -2 * nx * w1, -2 * ny * w1])}L${tight([ax - nx * w0, ay - ny * w0])}Z` }
/** Cuts that stream away from a point: the light of a sun, a candle, a window. until(x, y): false where something stands. */
export function rays(x, y, from, to, n, wide, next, { a0 = 0, a1 = 360, gap = 0.5, long = 26, until = () => true, grow = 1 } = {}) {
  let d = ''
  for (let i = 0; i < n; i++) {
    const a = a0 + ((a1 - a0) * (i + (next() - 0.5) * 0.3)) / n
    let r = from + (i % 2) * long * 0.45 + next() * long * 0.2
    while (r < to) {
      const l = long * (0.8 + next() * 0.7) * (1 + ((r - from) / Math.max(1, to)) * 2.2), [ax, ay] = polar(x, y, a, r), [bx, by] = polar(x, y, a, Math.min(to, r + l))
      if (until(ax, ay) && until(bx, by)) d += cut(ax, ay, bx, by, wide * (0.75 + next() * 0.5) * (1 + ((r - from) / Math.max(1, to)) * grow))
      r += l + long * gap * (0.6 + next() * 0.8)
    }
  }
  return d
}
/** A leaf from x, y in the direction a: its upper half, its lower half, its rib. fat: where it is widest (0.3 near the stem, 0.6 near the tip). */
export function leaf(x, y, a, long, wide, { bend = 0.1, fat = 0.42 } = {}) {
  const c = Math.cos(rad(a)), s = Math.sin(rad(a)), at = (u, v) => `${r1(x + u * c - v * s)} ${r1(y + u * s + v * c)}`, b = long * bend
  const tip = at(long, b * 1.6), rib = `C${at(long * 0.3, b * 0.1)} ${at(long * 0.65, b * 0.55)} ${tip}`, back = `C${at(long * 0.65, b * 0.55)} ${at(long * 0.3, b * 0.1)} ${at(0, 0)}`
  return {
    up: `M${at(0, 0)}C${at(long * fat * 0.5, -wide * 0.95)} ${at(long * (fat + 0.32), -wide * 0.8 + b)} ${tip}${back}Z`,
    down: `M${at(0, 0)}C${at(long * fat * 0.5, wide * 0.9)} ${at(long * (fat + 0.32), wide * 0.85 + b)} ${tip}${back}Z`,
    rib: `M${at(long * 0.04, 0)}C${at(long * 0.3, b * 0.1)} ${at(long * 0.65, b * 0.55)} ${at(long * 0.86, b * 1.2)}`,
    all: `M${at(0, 0)}C${at(long * fat * 0.5, -wide * 0.95)} ${at(long * (fat + 0.32), -wide * 0.8 + b)} ${tip}C${at(long * (fat + 0.32), wide * 0.85 + b)} ${at(long * fat * 0.5, wide * 0.9)} ${at(0, 0)}Z`,
  }
}
/**
 * A twig along points with leaves on both sides, the last at its tip. → { stem, up, down, rib, ends } path data.
 * n: leaves on a side; long: [at the foot, at the tip]; open: the angle between stem and leaf; pairs: opposite each other.
 */
export function twig(points, { n = 7, long = [40, 22], wide = 0.3, open = 48, stem = [4, 1.2], pairs = false, bend = 0.1, fat = 0.42, start = 0.16, tip = true, next = seeded(3), stalk = 0.06 } = {}) {
  const at = along(points, 60), out = { stem: taper(points, stem), up: '', down: '', rib: '', all: '', ends: [] }
  const put = (f, side, k) => {
    const i = Math.min(59, Math.round(f * 60)), [x, y, nx, ny] = at[i], a = (Math.atan2(-nx, ny) * 180) / Math.PI, l = (long[0] + (long[1] - long[0]) * f) * (0.92 + next() * 0.16), turn = side * (open - f * 14 + (next() - 0.5) * 9)
    const [sx, sy] = polar(x, y, a + turn, l * stalk), one = leaf(sx, sy, a + turn, l, l * wide, { bend: bend * -side, fat })
    // the light falls from above: the half that looks up is the light one
    const light = Math.sin(rad(a + turn + 90)) > 0
    out.up += light ? one.up : one.down; out.down += light ? one.down : one.up; out.rib += one.rib; out.all += one.all
    if (stalk > 0.08) out.stem += cut(x, y, ...polar(sx, sy, a + turn, l * 0.2), Math.max(0.6, stem[1] * 0.7))
    out.ends.push([...polar(x, y, a + turn, l * 0.5), a + turn, k])
  }
  for (let k = 0; k < n; k++) { const f = start + ((1 - start) * k) / n; put(f, 1, k); put(Math.min(0.98, f + (pairs ? 0 : (0.5 * (1 - start)) / n)), -1, k) }
  if (tip) { const [x, y, nx, ny] = at[59], a = (Math.atan2(-nx, ny) * 180) / Math.PI, one = leaf(x, y, a, long[1] * 1.05, long[1] * wide, { bend: 0.05, fat }); out.up += one.up; out.down += one.down; out.rib += one.rib; out.all += one.all }
  return out
}
export const drawTwig = (p, t, { stem = 'pine', up = 'leaf', down = 'pine', rib = null, wide = 1 } = {}) => path(t.stem, p.fill(stem)) + path(t.up, p.fill(up)) + path(t.down, p.fill(down)) + (rib ? path(t.rib, p.line(rib, wide)) : '')
/** Hills: a soft line across the picture at y, down to its foot. ups: how high it moves. */
export function ridge(W, H, y, up, n, next, o = {}) {
  const pts = Array.from({ length: n + 1 }, (_, i) => [(-0.06 + (1.12 * i) / n) * W, y + (next() - 0.5) * 2 * up + (o.lean ?? 0) * (i / n - 0.5)])
  return { d: `${smooth(pts)}L${r1(W * 1.08)} ${r1(H + 4)}L${r1(-W * 0.08)} ${r1(H + 4)}Z`, line: smooth(pts), pts, at: (x) => { const f = (x / W + 0.06) / 1.12 * n, i = Math.max(0, Math.min(n - 1, Math.floor(f))), t = f - i, s = t * t * (3 - 2 * t); return pts[i][1] + (pts[i + 1][1] - pts[i][1]) * s } }
}
/** A soft light: rings that fade, all in one color. */
export const glow = (p, id, x, y, r, color, most = 0.6) => `<defs><radialGradient id="${id}">${p.stop(color, 0, most)}${p.stop(color, 0.25, most * 0.55)}${p.stop(color, 0.55, most * 0.2)}${p.stop(color, 1, 0)}</radialGradient></defs><circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(r)}" fill="url(#${id})"/>`
/** A gradient from top to foot over a box. */
export const fade = (p, id, x, y, w, h, stops) => `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stops.map(([c, at, o]) => p.stop(c, at, o ?? 1)).join('')}</linearGradient></defs><rect x="${r1(x)}" y="${r1(y)}" width="${r1(w)}" height="${r1(h)}" fill="url(#${id})"/>`
export const lineOf = (d, p, tone, wide, cap = 'round') => path(d, p.line(tone, wide)).replace('stroke-linecap="round"', `stroke-linecap="${cap}"`)
/** n points spread evenly over a box and yet by chance (one in each cell of a grid), as path data of dots. size(next) → a radius. */
export const scatter = (n, x0, y0, W, H, next) => { const cols = Math.max(1, Math.round(Math.sqrt((n * W) / H))), rows = Math.max(1, Math.round(n / cols)); return Array.from({ length: cols * rows }, (_, i) => [x0 + ((i % cols) + 0.08 + next() * 0.84) * (W / cols), y0 + (Math.floor(i / cols) + 0.08 + next() * 0.84) * (H / rows)]) }
export const dot = (x, y, q) => `M${tight([x - q, y])}a${tight([q, q])} 0 1 1 ${tight([2 * q, 0])}a${tight([q, q])} 0 1 1 ${tight([-2 * q, 0])}Z`
