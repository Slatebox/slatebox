// A stage before the evening begins: a heavy curtain drawn aside, a swag along the top, a lit wall and bare boards with one pool of light.
// The cloth is drawn as folds: bands from the top to the hem, each with a dark, a middle and a light side. Our own drawing.
import { brushes, circle, oval, path, r1, rect, seeded } from './bold.mjs'

const spline = (pts) => pts.slice(1).map(([x, y], i) => { const [px, py] = pts[i], my = (py + y) / 2; return `C${r1(px)} ${r1(my)} ${r1(x)} ${r1(my)} ${r1(x)} ${r1(y)}` }).join('')
/** A band between two edges that run from the top to the foot. */
const band = (a, b, brush) => { const back = [...b].reverse(); return path(`M${r1(a[0][0])} ${r1(a[0][1])}${spline(a)}L${r1(back[0][0])} ${r1(back[0][1])}${spline(back)}Z`, brush) }
const SIDES = ['cloth', 'shade', 'cloth', 'light']
/** Cloth between two edges. outer, inner: [[x, y] …] of the same length. */
function cloth(p, outer, inner, folds, seed) {
  const next = seeded(seed + 2), cuts = [0]
  for (let i = 0; i < folds * 4; i += 1) cuts.push(cuts[i] + [0.9, 0.5, 0.8, 0.28][i % 4] * (0.8 + next() * 0.4))
  const all = cuts.at(-1), at = (f) => outer.map(([x, y], i) => [x + (inner[i][0] - x) * f, y + (inner[i][1] - y) * f])
  return cuts.slice(1).map((cut, i) => band(at(cuts[i] / all), at(Math.min(1, cut / all + 0.004)), p.fill(SIDES[i % 4]))).join('')
}
/** One side of the curtain, gathered by a cord. from: the page's edge it hangs at. way: 1 to the right of it, -1 to the left. reach: how far in it hangs at the top. */
export function aside(p, { from, way, top, foot, reach, tie = 0.62, folds = 5, seed = 1 }) {
  const H = foot - top, y = (f) => top + H * f, x = (f) => from + way * reach * f
  const upper = cloth(p, [[from - way * 6, y(0)], [from - way * 6, y(tie * 0.55)], [from - way * 6, y(tie)]], [[x(1), y(0)], [x(0.86), y(tie * 0.55)], [x(0.34), y(tie)]], folds, seed)
  const lower = cloth(p, [[from - way * 6, y(tie)], [from - way * 6, y(tie + (1 - tie) * 0.5)], [from - way * 6, y(1)]], [[x(0.34), y(tie)], [x(0.5), y(tie + (1 - tie) * 0.5)], [x(0.56), y(1)]], folds, seed + 1)
  const w = reach * 0.4, t = y(tie), cord = `M${r1(from - way * 6)} ${r1(t - H * 0.022)}Q${r1(from + way * w * 0.5)} ${r1(t + H * 0.012)} ${r1(from + way * w)} ${r1(t - H * 0.012)}L${r1(from + way * w)} ${r1(t + H * 0.014)}Q${r1(from + way * w * 0.5)} ${r1(t + H * 0.04)} ${r1(from - way * 6)} ${r1(t + H * 0.008)}Z`
  // (a tassel under the cord)
  const kx = x(0.27), ky = t + H * 0.018, s = H * 0.011
  return upper + lower + path(cord, p.fill('sun')) + path(`M${r1(kx - s * 0.5)} ${r1(ky)}L${r1(kx - s)} ${r1(ky + s * 6)}Q${r1(kx)} ${r1(ky + s * 6.8)} ${r1(kx + s)} ${r1(ky + s * 6)}L${r1(kx + s * 0.5)} ${r1(ky)}Z`, p.fill('sun')) + circle(kx, ky, s * 1.05, p.fill('sun'))
}
/** The closed curtain, folds side by side, for words to stand on: only its quiet sides. */
export function closed(p, x0, x1, top, foot, folds, seed = 1) {
  const next = seeded(seed + 9), step = (x1 - x0) / folds
  let out = rect(x0, top, x1 - x0, foot - top, p.fill('cloth'))
  for (let i = 0; i < folds; i += 1) {
    const a = x0 + step * (i + 0.12 + next() * 0.2), w = step * (0.3 + next() * 0.2), sway = step * 0.12 * (next() - 0.5)
    out += band([[a, top], [a + sway, (top + foot) / 2], [a - sway, foot]], [[a + w * 0.7, top], [a + w + sway, (top + foot) / 2], [a + w * 1.1 - sway, foot]], p.fill('shade'))
  }
  return out
}
/** Swags along the top, with a cord under each. */
export function swags(p, x0, x1, deep, n, seed = 1) {
  const step = (x1 - x0) / n, bow = (a, b, d) => `M${r1(a)} -2L${r1(a)} 0C${r1(a + (b - a) * 0.16)} ${r1(d * 1.32)} ${r1(b - (b - a) * 0.16)} ${r1(d * 1.32)} ${r1(b)} 0L${r1(b)} -2Z`
  let out = ''
  for (let i = 0; i < n; i += 1) {
    const a = x0 + i * step - step * 0.03, b = a + step * 1.06
    out += path(bow(a, b, deep * 1.045), p.fill('sun')) + [[1, 'cloth'], [0.84, 'shade'], [0.76, 'cloth'], [0.62, 'light'], [0.57, 'cloth'], [0.42, 'shade'], [0.35, 'cloth'], [0.2, 'light'], [0.16, 'cloth']].map(([f, side]) => path(bow(a + (b - a) * (1 - f) * 0.1, b - (b - a) * (1 - f) * 0.1, deep * f), p.fill(side))).join('')
  }
  // (where two meet, a short tail)
  for (let i = 0; i <= n; i += 1) { const x = x0 + i * step, w = step * 0.052, d = deep * 0.92; out += [['cloth', -1, 1], ['shade', -0.35, 0.1], ['light', 0.5, 0.72]].map(([side, a, b]) => path(`M${r1(x + w * a * 0.6)} -2L${r1(x + w * b * 0.6)} -2L${r1(x + w * b)} ${r1(d)}L${r1(x + w * a)} ${r1(d)}Z`, p.fill(side))).join('') + rect(x - w, d, 2 * w, deep * 0.05, p.fill('sun')) }
  return out
}
/** Bare boards that run away from the eye, with a pool of light on them. */
export function floor(p, x0, x1, y, H) {
  const W = x1 - x0, mid = (x0 + x1) / 2
  return rect(x0, y, W, H - y + 2, p.fill('boards')) + Array.from({ length: 13 }, (_, i) => { const f = (i - 6) / 6; return path(`M${r1(mid + f * W * 0.54)} ${r1(y)}L${r1(mid + f * W * 1.38)} ${r1(H + 2)}`, p.line('seam', 1.2)) }).join('') + oval(mid, y + (H - y) * 0.52, W * 0.3, (H - y) * 0.27, p.fill('pool'))
}
/** The stage between x0 and x1: the lit wall, the boards, a pool of light, the curtain at both sides. */
export function stage(p, { x0, x1, H, floor: ground, reach, tie, folds, seed, deep, swag = 3 }) {
  const W = x1 - x0, mid = (x0 + x1) / 2, y = H * ground
  return rect(x0, 0, W, H, p.fill('wall')) + circle(mid, H * 0.42, W * 0.56, p.fill('glow')) + floor(p, x0, x1, y, H)
    + aside(p, { from: x0, way: 1, top: 0, foot: H * 1.01, reach, tie, folds, seed }) + aside(p, { from: x1, way: -1, top: 0, foot: H * 1.01, reach, tie, folds, seed: seed + 5 }) + swags(p, x0, x1, deep, swag, seed)
}
export { brushes }
