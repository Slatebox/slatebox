// Whether two drawings look the same at a glance, told by code: what each paints is seen in small squares (paint-grid.mjs), its
// plain ground left out, and laid over the other as it stands, at the same size, and as in a mirror. A choice that is
// nearly the drawing it would replace is no choice, so none is offered (server/design/swap-runs.mjs). Pure.
import { gridOf } from './paint-grid.mjs'

/** From this on, two drawings are one to somebody who looks at both. Set on pairs of our own art (scripts/swap.test.mjs). */
export const TOO_ALIKE = 0.6
/** In the same colors, turned a little, moved or cut at a side: as much of it has to lie on the other. */
const SAME_COLORS = 0.7
const M = 32

function boundsOf(cells, n) {
  let [x0, y0, x1, y1] = [n, n, -1, -1]
  cells.forEach((color, i) => { if (color) { const x = i % n, y = Math.floor(i / n); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) } })
  return x1 < 0 ? null : { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 }
}
/** A drawing without the plain sheet it lies on: a first piece as large as the whole of it. (Under one, its thin lines can't be told apart.) */
function offItsSheet(svg) {
  const [, , wide, high] = /\sviewBox="([^"]*)"/.exec(svg)?.[1].trim().split(/[\s,]+/).map(Number) ?? [], [all, before, rect] = /^(\s*<svg\b[^>]*>(?:\s*<title>[^<]*<\/title>)?\s*)(<rect\b[^>]*?(?:\/>|>\s*<\/rect>))/.exec(svg) ?? []
  const size = (name, of) => { const value = new RegExp(`\\s${name}="([\\d.]+)(%?)"`).exec(rect ?? ''); return value ? (value[2] ? value[1] / 100 : value[1] / of) : 0 }
  return all && size('width', wide) >= 0.98 && size('height', high) >= 0.98 && !/\stransform=/.test(rect) ? before + svg.slice(all.length) : svg
}
/** The one color that lies along most of the edge of what is painted, wherever in its box that is, or null. */
function groundOf(cells, n, { x, y, width, height }) {
  const edge = [...Array.from({ length: width }, (_, i) => [x + i, y]), ...Array.from({ length: width }, (_, i) => [x + i, y + height - 1]), ...Array.from({ length: height }, (_, i) => [x, y + i]), ...Array.from({ length: height }, (_, i) => [x + width - 1, y + i])].map(([a, b]) => cells[b * n + a])
  const count = new Map()
  for (const color of edge) if (color) count.set(color, (count.get(color) ?? 0) + 1)
  const [color, many = 0] = [...count].sort((a, b) => b[1] - a[1])[0] ?? []
  return many >= edge.length * 0.7 ? color : null
}
/** What a drawing shows, without a ground of one color: each square's color by its number, 0 for none. */
function figure(art, box) {
  const bare = offItsSheet(art.svg), grid = (bare !== art.svg && gridOf({ ...art, svg: bare }, box)) || gridOf(art, box)
  if (!grid) return null
  const { n, at } = grid
  let cells = at, bounds = boundsOf(at, n)
  if (!bounds) return null
  const ground = groundOf(at, n, bounds)
  if (ground) {
    // (a thing that is nearly all one color is no ground)
    const rest = at.map((color) => (color === ground ? null : color)), left = boundsOf(rest, n)
    if (left && rest.filter(Boolean).length > 0.04 * n * n) [cells, bounds] = [rest, left]
  }
  const colors = [...new Set(cells.filter(Boolean))]
  return { n, colors, cells: Int16Array.from(cells, (color) => (color ? colors.indexOf(color) + 1 : 0)), ...bounds }
}

const rgb = (color) => (/^#[0-9a-f]{6}$/i.test(color) ? [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)) : null)
/** Whether two colors are one at a glance. */
function near(a, b) {
  const [p, q] = [rgb(a), rgb(b)]
  return a === b || Boolean(p && q && Math.hypot(...p.map((n, i) => n - q[i])) < 48)
}

const AS_IT_IS = { turn: 0, scale: 1, dx: 0, dy: 0 }
const A_LITTLE = [-12, -6, 0, 6, 12].flatMap((turn) => [0.85, 1, 1.18].flatMap((scale) => [-0.08, 0, 0.08].flatMap((dx) => [-0.08, 0, 0.08].map((dy) => ({ turn, scale, dx, dy })))))
/** How often each color of one lies on each of the other, a part of one on a part of the other: { either, pairs }. */
function laid(p, from, q, to, { turn, scale, dx, dy }, flip) {
  const pairs = new Int32Array((p.colors.length + 1) * (q.colors.length + 1)), wide = from.width / from.height
  const cos = Math.cos((turn * Math.PI) / 180) / scale, sin = Math.sin((turn * Math.PI) / 180) / scale
  let either = 0
  for (let j = 0; j < M; j += 1) for (let i = 0; i < M; i += 1) {
    const u = (i + 0.5) / M, v = (j + 0.5) / M, a = p.cells[Math.floor(from.y + v * from.height) * p.n + Math.floor(from.x + u * from.width)]
    const ux = (u - 0.5 - dx) * wide, vy = v - 0.5 - dy, s = (ux * cos + vy * sin) / wide + 0.5, t = vy * cos - ux * sin + 0.5
    const x = Math.floor(to.x + (flip ? 1 - s : s) * to.width), y = Math.floor(to.y + t * to.height), b = x < 0 || y < 0 || x >= q.n || y >= q.n ? 0 : q.cells[y * q.n + x]
    if (a || b) either += 1
    if (a && b) pairs[a * (q.colors.length + 1) + b] += 1
  }
  return { either, pairs }
}

/**
 * 0 (nothing alike) to 1 (the same picture). a, b: { svg, fit?, align?, tokens? }; box: { width, height } of the place both go.
 * A close look at the same thing is another picture, so what is drawn at the same size is compared only when they are
 * about as large. Null when one of them cannot be read.
 */
export function alike(a, b, box) {
  if (a.svg === b.svg) return 1
  const [p, q] = [figure(a, box), figure(b, box)]
  if (!p || !q) return null
  const whole = { x: 0, y: 0, width: p.n, height: p.n }, within = (n, by) => n < by && n > 1 / by, wide = q.colors.length + 1
  const parts = [[whole, whole], ...(within((p.width * p.height) / (q.width * q.height), 2.6) && within(p.width / p.height / (q.width / q.height), 1.5) ? [[p, q]] : [])]
  const sides = parts.flatMap(([from, to]) => [false, true].map((flip) => (how) => laid(p, from, q, to, how, flip)))
  // How much of what either paints, the other paints there too, area on area: a color stands for whichever color of the
  // other it lies on most, so the same drawing in other colors is still the same drawing.
  const inAny = ({ either, pairs }) => {
    const ofP = new Int32Array(p.colors.length + 1), ofQ = new Int32Array(wide)
    pairs.forEach((count, i) => { const [x, y] = [Math.floor(i / wide), i % wide]; ofP[x] = Math.max(ofP[x], count); ofQ[y] = Math.max(ofQ[y], count) })
    return either ? Math.min(ofP.reduce((sum, n) => sum + n, 0), ofQ.reduce((sum, n) => sum + n, 0)) / either : 1
  }
  const best = Math.max(...sides.map((lay) => inAny(lay(AS_IT_IS))))
  if (best >= TOO_ALIKE) return best
  // Turned a little, moved, or larger and cut at a side, it is the same drawing still: then its colors have to be the same,
  // or any two round things would be one.
  const one = Uint8Array.from({ length: (p.colors.length + 1) * wide }, (_, i) => (i >= wide && i % wide && near(p.colors[Math.floor(i / wide) - 1], q.colors[(i % wide) - 1]) ? 1 : 0))
  const inSame = ({ either, pairs }) => (either ? pairs.reduce((sum, count, i) => sum + (one[i] ? count : 0), 0) / either : 1)
  return Math.max(best, ...sides.flatMap((lay) => A_LITTLE.map((how) => (inSame(lay(how)) * TOO_ALIKE) / SAME_COLORS)))
}

/** Whether a drawing is too near one of the others to be offered beside them. */
export const tooAlike = (art, others, box) => others.some((other) => (alike(art, other, box) ?? 0) >= TOO_ALIKE)
