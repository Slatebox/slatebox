// A tiled kitchen wall with a counter: tiles with an ornament of our own, a board, bowls and plants on it. And the sign that hangs there.
import { thingMarks } from './bits.mjs'
import { brushes, circle, group, oval, path, r1, rect } from '../../../../imports/api/common/design/lines.mjs'

/** Tiles s wide over a field: plain ones and ones with a flower of four leaves, corners that join to a ring. */
export function tiles(p, W, H, s) {
  const nx = Math.ceil(W / s) + 1, ny = Math.ceil(H / s) + 1, x0 = (W - nx * s) / 2, m = s / 2, g = s * 0.02, side = r1(s - 2 * g), d = { a: '', b: '', orn: '', eye: '', dot: '' }
  const box = (x, y) => `M${r1(x + g)} ${r1(y + g)}h${side}v${side}h${-side}Z`, R = r1(m * 0.6), q = r1(m * 0.34)
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + i * s, y = j * s
    if (x > W || y > H) continue
    if ((i + j) % 2) {
      d.a += box(x, y); d.dot += `M${r1(x + m - m * 0.15)} ${r1(y + m)}a${r1(m * 0.15)} ${r1(m * 0.15)} 0 1 1 ${r1(m * 0.3)} 0a${r1(m * 0.15)} ${r1(m * 0.15)} 0 1 1 ${r1(-m * 0.3)} 0Z`
      for (const a of [0, 90, 180, 270]) { const at = (u, v) => { const t = (a * Math.PI) / 180; return `${r1((u * Math.cos(t) - v * Math.sin(t)) * m)} ${r1((u * Math.sin(t) + v * Math.cos(t)) * m)}` }; d.orn += `M${r1(x + m)} ${r1(y + m)}c${at(0.36, -0.24)} ${at(0.36, -0.62)} ${at(0, -0.82)}c${at(-0.36, 0.2)} ${at(-0.36, 0.58)} ${at(0, 0.82)}Z` }
    } else {
      d.b += box(x, y); const [l, t, r, f] = [r1(x + g), r1(y + g), r1(x + s - g), r1(y + s - g)]
      for (const [k, n] of [[R, 'orn'], [q, 'eye']]) d[n] += `M${l} ${t}h${k}a${k} ${k} 0 0 1 ${-k} ${k}ZM${r} ${t}v${k}a${k} ${k} 0 0 1 ${-k} ${-k}ZM${r} ${f}h${-k}a${k} ${k} 0 0 1 ${k} ${-k}ZM${l} ${f}v${-k}a${k} ${k} 0 0 1 ${k} ${k}Z`
    }
  }
  return rect(0, 0, W, H, p.fill('grout')) + path(d.a, p.fill('tile')) + path(d.b, p.fill('tile2')) + path(d.orn, p.fill('orn')) + path(d.eye, p.fill('tile2')) + path(d.dot, p.fill('sun'))
}
const lemon = (p, x, y, s, a = 0) => group(path('M-34 0C-34 -26 -10 -30 8 -27C22 -25 30 -14 40 -6C46 -1 46 4 40 7C30 15 20 26 4 27C-14 29 -34 22 -34 0Z', p.fill('sun')) + path('M4 27C-14 29 -34 22 -34 0C-34 -4 -33 -8 -32 -11C-24 14 8 20 36 9C28 16 18 26 4 27Z', p.fill('deep', 0.14)) + oval(-8, -12, 9, 4, p.fill('paper', 0.6), -20), `translate(${x} ${y}) rotate(${a}) scale(${s})`)
export const bowl = (p, x, y, s) => group(oval(0, 2, 118, 9, p.fill('deep', 0.22)) + lemon(p, -58, -92, 1, -12) + lemon(p, 8, -112, 1.06, 14) + lemon(p, 64, -88, 0.96, 30) + path('M20 -134C30 -170 66 -176 84 -168C76 -146 50 -130 20 -134Z', p.fill('leaf')) + path('M10 -136C2 -166 -22 -176 -44 -170C-40 -150 -16 -134 10 -136Z', p.fill('fern')) + path('M-122 -84H122C120 -34 84 -4 44 0H-44C-84 -4 -120 -34 -122 -84Z', p.fill('main')) + path('M70 -84H122C120 -34 84 -4 44 0H10C52 -16 72 -46 70 -84Z', p.fill('deep', 0.3)) + path('M-117 -58C-60 -40 60 -40 117 -58', p.line('paper', 8)) + [-84, -50, -16, 18, 52, 84].map((i) => circle(i, -28 + Math.abs(i) * 0.02 - (Math.abs(i) > 80 ? 8 : 0), 5, p.fill('sun'))).join(''), `translate(${x} ${y}) scale(${s})`)
export const pot = (p, x, y, s) => group(oval(0, 2, 66, 8, p.fill('deep', 0.22)) + [[-70, 150, 0.72], [-46, 196, 0.86], [-24, 216, 1], [-4, 236, 1.05], [18, 218, 1], [42, 192, 0.86], [66, 152, 0.72]].map(([a, long, k], i) => `<g transform="translate(${a * 0.18} -92) rotate(${r1(a * 0.86)})">${path(`M0 0C${r1(-26 * k)} ${r1(-long * 0.35)} ${r1(-20 * k)} ${r1(-long * 0.72)} 0 ${-long * 0.86}C${r1(20 * k)} ${r1(-long * 0.72)} ${r1(26 * k)} ${r1(-long * 0.35)} 0 0Z`, p.fill(i % 2 ? 'leaf' : 'fern'))}${path(`M0 -12V${r1(-long * 0.7)}`, p.line('deep', 2.4, 0.35))}</g>`).join('') + path('M-58 -96H58L44 0H-44Z', p.fill('accent')) + path('M22 -96H58L44 0H14Z', p.fill('deep', 0.22)) + rect(-66, -112, 132, 26, p.fill('accent'), 4) + rect(-66, -90, 132, 7, p.fill('deep', 0.22)), `translate(${x} ${y}) scale(${s})`)
/** The outline of the sign: corners cut in as round bites. */
export const bitten = (w, h, r) => `M${r1(r)} 0H${r1(w - r)}A${r1(r)} ${r1(r)} 0 0 0 ${r1(w)} ${r1(r)}V${r1(h - r)}A${r1(r)} ${r1(r)} 0 0 0 ${r1(w - r)} ${r1(h)}H${r1(r)}A${r1(r)} ${r1(r)} 0 0 0 0 ${r1(h - r)}V${r1(r)}A${r1(r)} ${r1(r)} 0 0 0 ${r1(r)} 0Z`
/** The wall, the counter with what stands on it, the sign on its cord. sign: [x, y, w, h] in page units; top: how high the counter is. */
export function kitchenWall(p, c, W, H, [x, y, w, h], top, name) {
  const u = W / 1080, r = 46 * u, tokens = {}, nail = [W / 2, y - 118 * u], at = (dx) => W / 2 + dx * w * 0.33
  let out = tiles(p, W, top, 135 * u) + rect(0, top - 14 * u, W, H - top + 14 * u, p.fill('board')) + rect(0, top - 14 * u, W, 14 * u, p.fill('paper', 0.35)) + rect(0, top + 34 * u, W, 8 * u, p.fill('deep', 0.25)) + rect(0, top + 42 * u, W, H - top - 42 * u, p.fill('main')) + Array.from({ length: 7 }, (_, i) => rect(((i + 0.5) * W) / 7 - 1.5 * u, top + 42 * u, 3 * u, H - top - 42 * u, p.fill('deep', 0.4))).join('')
  out += group(path(bitten(w, h, r), p.fill('deep', 0.26)), `translate(${r1(x + 9 * u)} ${r1(y + 18 * u)})`)
  out += path(`M${r1(at(-1))} ${r1(y + 30 * u)}L${r1(nail[0])} ${r1(nail[1])}L${r1(at(1))} ${r1(y + 30 * u)}`, p.line('ink', 7 * u)) + circle(nail[0], nail[1], 13 * u, p.fill('ink')) + circle(nail[0] - 4 * u, nail[1] - 4 * u, 4 * u, p.fill('paper', 0.7))
  out += group(path(bitten(w, h, r), p.fill('paper')) + group(path(bitten(w - 36 * u, h - 36 * u, r * 0.86), p.line('accent', 5 * u)), `translate(${r1(18 * u)} ${r1(18 * u)})`) + group(path(bitten(w - 56 * u, h - 56 * u, r * 0.8), p.line('main', 2 * u)), `translate(${r1(28 * u)} ${r1(28 * u)})`), `translate(${r1(x)} ${r1(y)})`) + [-1, 1].map((i) => circle(at(i), y + 30 * u, 9 * u, p.fill('ink'))).join('')
  const foot = top + 16 * u
  out += pot(p, W * 0.115, foot, 0.98 * u)
  if (name) { const [marks, own] = thingMarks(name, [W * 0.37, foot - 205 * u, W * 0.26, 208 * u], c, { on: 'page' }); out += oval(W * 0.5, foot + 2 * u, 100 * u, 8 * u, p.fill('deep', 0.2)) + marks; Object.assign(tokens, own) }
  out += bowl(p, W * 0.855, foot, 0.92 * u)
  return [out, tokens]
}
export { brushes, circle, group, path, r1, rect }
