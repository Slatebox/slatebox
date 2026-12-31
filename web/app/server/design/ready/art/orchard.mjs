// A border of fruit and leaves for a page: branches that grow in from two corners and down the sides, each fruit drawn by us.
import { brushes, circle, group, path, polar, r1, rect, seeded } from '../../../../imports/api/common/design/lines.mjs'

/** A long leaf from 0,0 to the right with a lit half and its rib. */
export const leaf = (p, l, w, a = 'leaf', b = 'fern') => path(`M0 0C${r1(l * 0.22)} ${r1(-w)} ${r1(l * 0.68)} ${r1(-w * 0.94)} ${l} 0C${r1(l * 0.68)} ${r1(w * 0.94)} ${r1(l * 0.22)} ${r1(w)} 0 0Z`, p.fill(a)) + path(`M0 0C${r1(l * 0.22)} ${r1(-w)} ${r1(l * 0.68)} ${r1(-w * 0.94)} ${l} 0C${r1(l * 0.6)} ${r1(-w * 0.16)} ${r1(l * 0.3)} ${r1(-w * 0.1)} 0 0Z`, p.fill(b)) + [0.3, 0.48, 0.66].map((t) => path(`M${r1(l * t)} ${r1(-w * 0.06)}L${r1(l * (t + 0.13))} ${r1(-w * 0.52)}M${r1(l * t)} ${r1(w * 0.02)}L${r1(l * (t + 0.13))} ${r1(w * 0.52)}`, p.line('vein', 1.1, 0.5))).join('')
export const blossom = (p, s = 1) => group([0, 72, 144, 216, 288].map((a) => group(path('M0 -5C-17 -18 -15 -37 0 -35C15 -37 17 -18 0 -5Z', p.fill('petal')) + path('M0 -9V-22', p.line('blush', 2, 0.7)), `rotate(${a})`)).join('') + circle(0, 0, 6, p.fill('sun')) + [18, 90, 162, 234, 306].map((a) => { const [x, y] = polar(0, 0, a, 13); return circle(x, y, 2, p.fill('wood')) }).join(''), `scale(${s})`)
export const FRUIT = {
  lemon: (p) => path('M0 -46C10 -46 12 -38 20 -33C40 -20 42 14 24 32C16 40 10 40 6 49C3 55 -5 54 -7 48C-10 40 -18 38 -25 31C-42 13 -40 -18 -20 -33C-12 -38 -10 -46 0 -46Z', p.fill('sun')) + path('M20 -33C40 -20 42 14 24 32C16 40 10 40 6 49C3 55 -5 54 -7 48C20 34 32 0 14 -36Z', p.fill('fruit', 0.34)) + path('M-24 -6C-24 -18 -18 -25 -11 -28', p.line('paper', 5, 0.7)),
  orange: (p) => circle(0, 0, 41, p.fill('fruit')) + path('M29 -29A41 41 0 0 1 -29 29A44 44 0 0 0 29 -29Z', p.fill('fruit2', 0.5)) + path('M-26 -10C-25 -20 -18 -27 -9 -29', p.line('paper', 5, 0.5)) + path('M-7 -40L0 -33L7 -40L4 -32L10 -28L0 -29L-10 -28L-4 -32Z', p.fill('leaf')) + [[8, -10], [-6, 6], [14, 8], [-14, 20], [2, 24]].map(([x, y]) => circle(x, y, 1.6, p.fill('fruit2', 0.7))).join(''),
  pomegranate: (p) => path('M-12 -38L-17 -58L-6 -49L0 -61L6 -49L17 -58L12 -38Z', p.fill('fruit2')) + path('M0 -42C28 -46 45 -24 44 2C43 30 22 43 0 43C-22 43 -43 30 -44 2C-45 -24 -28 -46 0 -42Z', p.fill('fruit')) + path('M31 -30C41 -21 44 -8 44 2C43 30 22 43 0 43C-9 43 -18 41 -25 36C16 34 36 6 31 -30Z', p.fill('fruit2', 0.6)) + path('M-29 -4C-29 -16 -23 -25 -14 -29', p.line('paper', 5, 0.5)),
  olive: (p) => group(path('M0 -30C15 -30 21 -14 20 2C19 18 11 29 0 29C-11 29 -19 18 -20 2C-21 -14 -15 -30 0 -30Z', p.fill('olive')) + path('M12 -25C20 -17 21 -6 20 2C19 18 11 29 0 29C12 16 16 -4 12 -25Z', p.fill('deep', 0.24)) + path('M-11 -8C-11 -15 -8 -20 -4 -22', p.line('paper', 3.6, 0.6)), 'scale(1)'),
  fig: (p) => path('M-3 -52C-2 -58 6 -58 6 -51C7 -38 34 -20 36 10C37 32 20 43 0 43C-20 43 -37 32 -36 10C-34 -20 -6 -36 -3 -52Z', p.fill('fruit')) + path('M6 -51C7 -38 34 -20 36 10C37 32 20 43 0 43C24 24 18 -18 6 -51Z', p.fill('fruit2', 0.55)) + [-20, -8].map((x) => path(`M${x} 34C${x * 1.5} 10 ${x * 0.9} -14 ${x * 0.2} -32`, p.line('paper', 1.8, 0.45))).join(''),
}
/** One branch along a curve (three points), with leaves at both sides and what hangs on it: [[place along it, which, side, size]]. */
export function branch(p, [[x0, y0], [x1, y1], [x2, y2]], { leaves = 12, long = 92, wide = 21, hangs = [], seed = 1, from = 0.02, plain = false } = {}) {
  const rand = seeded(seed), at = (t) => [(1 - t) ** 2 * x0 + 2 * t * (1 - t) * x1 + t * t * x2, (1 - t) ** 2 * y0 + 2 * t * (1 - t) * y1 + t * t * y2], way = (t) => (Math.atan2(2 * (1 - t) * (y1 - y0) + 2 * t * (y2 - y1), 2 * (1 - t) * (x1 - x0) + 2 * t * (x2 - x1)) * 180) / Math.PI
  let out = path(`M${x0} ${y0}Q${x1} ${y1} ${x2} ${y2}`, p.line('wood', 5))
  for (let i = 0; i < leaves; i++) { const t = from + ((1 - from) * (i + 0.5)) / leaves, [x, y] = at(t), side = i % 2 ? 1 : -1, k = (1 - 0.36 * t) * (0.86 + rand() * 0.24); out += group(leaf(p, r1(long * k), r1(wide * k), i % 3 === 1 ? 'fern' : 'leaf', i % 3 === 1 ? 'pale' : 'fern'), `translate(${r1(x)} ${r1(y)}) rotate(${r1(way(t) + side * (38 + rand() * 24))})`) }
  { const [x, y] = at(1); out += group(leaf(p, r1(long * 0.66), r1(wide * 0.66)), `translate(${r1(x)} ${r1(y)}) rotate(${r1(way(1) + 4)})`) }
  for (const [t, what, side, s, turn = 0] of hangs) { const [x, y] = at(t), a = ((way(t) + 90 * side) * Math.PI) / 180, off = what === 'blossom' ? 12 : 44 * s, fx = x + Math.cos(a) * off, fy = y + Math.sin(a) * off; out += (what === 'blossom' ? group(blossom(p, s), `translate(${r1(fx)} ${r1(fy)}) rotate(${turn})`) : path(`M${r1(x)} ${r1(y)}L${r1(x + Math.cos(a) * 14)} ${r1(y + Math.sin(a) * 14)}`, p.line('wood', 4)) + group(FRUIT[what](p), `translate(${r1(fx)} ${r1(fy)}) rotate(${r1((a * 180) / Math.PI - 90 + turn)}) scale(${s})`)) }
  return out
}
/** The whole border for a page W x H (816 wide measures): heavy in the top left and the bottom right, light in the other two corners. */
export function border(p, W, H, fruit) {
  const u = W / 816, w = 816, h = H / u, B = 'blossom'
  return group(
    branch(p, [[-30, h * 0.44], [66, h * 0.22], [44, 20]], { leaves: 15, seed: 3, hangs: [[0.18, fruit, -1, 1.02], [0.36, B, 1, 0.9, 20], [0.52, fruit, -1, 0.9], [0.8, B, -1, 0.7]] }) +
    branch(p, [[-34, 70], [200, -6], [430, 40]], { leaves: 15, seed: 8, hangs: [[0.3, fruit, 1, 1.12], [0.42, B, 1, 1, 10], [0.62, fruit, 1, 0.9], [0.8, B, 1, 0.74]] }) +
    branch(p, [[846, -20], [780, 90], [776, 214]], { leaves: 9, seed: 5, long: 74, wide: 17, hangs: [[0.4, B, 1, 0.86, 30], [0.72, fruit, 1, 0.72]] }) +
    branch(p, [[850, h - 0.42 * h], [752, h - 0.2 * h], [776, h - 20]], { leaves: 15, seed: 13, hangs: [[0.2, fruit, 1, 1], [0.38, B, -1, 0.9, 40], [0.55, fruit, 1, 1.08], [0.8, B, 1, 0.76]] }) +
    branch(p, [[850, h - 62], [610, h + 12], [386, h - 36]], { leaves: 15, seed: 21, hangs: [[0.26, fruit, 1, 1.06], [0.4, B, 1, 1], [0.6, fruit, 1, 0.92], [0.8, B, 1, 0.72]] }) +
    branch(p, [[-30, h + 20], [40, h - 96], [40, h - 214]], { leaves: 9, seed: 17, long: 74, wide: 17, hangs: [[0.42, B, 1, 0.86], [0.74, fruit, 1, 0.72]] }), `scale(${r1(u * 100) / 100})`)
}
export { brushes, circle, group, path, r1, rect }
