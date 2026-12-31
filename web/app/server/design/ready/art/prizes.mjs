// What the certificates are drawn with: a pleated rosette with its tails, paper confetti, a scalloped edge, and the fine turning lines
// that banknotes and diplomas have. Marks in the page's own units, colored by the page's roles.
import { brushes, circle, path, polar, r1, rect, seeded } from './bold.mjs'
import { path as trace } from '../../../../imports/api/common/design/lines.mjs'

const TAU = Math.PI * 2, tight = (n) => Math.round(n * 10) / 10
/** Points → one closed or open line of straight pieces, short enough to look round. */
const run = (points, closed = true) => `M${points.map(([x, y]) => `${tight(x)} ${tight(y)}`).join('L')}${closed ? 'Z' : ''}`
export const star = (x, y, r, inner = 0.46, n = 5, turn = -90) => run(Array.from({ length: n * 2 }, (_, i) => polar(x, y, turn + (i * 180) / n, i % 2 ? r * inner : r)))

/** A prize rosette: two tails, pleats in two tones, a ring, a plain middle. tones: roles { a, b, ring, middle, tail, tailDark }. */
export function rosette(p, x, y, r, { a = 'main', b = 'pleat', ring = 'sun', middle = 'paper', tail = 'accent', dark = 'tail', n = 26 } = {}) {
  const tailOf = (turn, wide, long, tone) => `<g transform="translate(${r1(x)} ${r1(y)}) rotate(${turn})">${path(`M${r1(-wide / 2)} 0H${r1(wide / 2)}V${r1(long)}L0 ${r1(long - wide * 0.42)}L${r1(-wide / 2)} ${r1(long)}Z`, p.fill(tone))}</g>`
  const pleats = (R, from, one, two) => Array.from({ length: n }, (_, i) => { const w = 360 / n, s = from + i * w, [x1, y1] = polar(x, y, s, R), [xm, ym] = polar(x, y, s + w / 2, R * 1.045), [x2, y2] = polar(x, y, s + w, R); const half = (ax, ay, bx, by, tone) => path(`M${r1(x)} ${r1(y)}L${r1(ax)} ${r1(ay)}L${r1(bx)} ${r1(by)}Z`, p.fill(tone)); return half(x1, y1, xm, ym, one) + half(xm, ym, x2, y2, two) }).join('')
  return tailOf(20, r * 0.62, r * 2.05, dark) + tailOf(-16, r * 0.62, r * 2.2, tail) + pleats(r, 0, a, b) + circle(x, y, r * 0.735, p.fill(ring)) + circle(x, y, r * 0.66, p.fill(a)) + circle(x, y, r * 0.6, p.fill(middle))
}
/** Cut paper falling: small pieces in a box, none of them inside `off` (boxes the words have). */
export function confetti(p, [x, y, w, h], n, tones, { seed = 7, size = 13, off = [] } = {}) {
  const next = seeded(seed), out = []
  for (let i = 0, tries = 0; i < n && tries < n * 12; tries += 1) {
    const px = x + next() * w, py = y + next() * h, s = size * (0.6 + next() * 0.75), turn = next() * 180, kind = Math.floor(next() * 4), tone = p.fill(tones[i % tones.length])
    if (off.some(([a, b, c, d]) => px > a - s && px < a + c + s && py > b - s && py < b + d + s)) continue
    out.push(`<g transform="translate(${r1(px)} ${r1(py)}) rotate(${r1(turn)})">${kind === 0 ? circle(0, 0, s * 0.42, tone) : kind === 1 ? rect(-s / 2, -s * 0.2, s, s * 0.4, tone, s * 0.2) : kind === 2 ? trace(star(0, 0, s * 0.66), tone) : trace(`M${r1(-s * 0.5)} ${r1(s * 0.4)}L0 ${r1(-s * 0.5)}L${r1(s * 0.5)} ${r1(s * 0.4)}Z`, tone)}</g>`)
    i += 1
  }
  return out.join('')
}
/** A border of half rounds along the four sides, the page's color inside. */
export function scallops(p, W, H, band, step, tone, inside) {
  const nx = Math.round((W - 2 * band) / step), ny = Math.round((H - 2 * band) / step), sx = (W - 2 * band) / nx, sy = (H - 2 * band) / ny
  let d = `M${r1(band)} ${r1(band)}`
  for (let i = 0; i < nx; i += 1) d += `a${r1(sx / 2)} ${r1(sx * 0.42)} 0 0 0 ${r1(sx)} 0`
  for (let i = 0; i < ny; i += 1) d += `a${r1(sy * 0.42)} ${r1(sy / 2)} 0 0 0 0 ${r1(sy)}`
  for (let i = 0; i < nx; i += 1) d += `a${r1(sx / 2)} ${r1(sx * 0.42)} 0 0 0 ${r1(-sx)} 0`
  for (let i = 0; i < ny; i += 1) d += `a${r1(sy * 0.42)} ${r1(sy / 2)} 0 0 0 0 ${r1(-sy)}`
  return rect(-1, -1, W + 2, H + 2, p.fill(tone)) + path(`${d}Z`, p.fill(inside)) + [[band, band], [W - band, band], [band, H - band], [W - band, H - band]].map(([x, y]) => circle(x, y, step * 0.4, p.fill(tone))).join('')
}
// (a wave from top to foot is one curve, its handles level: that is a sine to within a hair, in a sixth of the letters)
const HANDLE = 0.3642
/** A wave along a side: from [x, y] by [dx, dy], n waves, a: how far it swings to its side. */
function wave(x, y, dx, dy, n, a, f) {
  const long = Math.hypot(dx, dy), ux = dx / long, uy = dy / long, half = long / n / 2, at = (s, v) => [x + ux * s - uy * v, y + uy * s + ux * v], first = -half * f * 2
  let d = '', from = null
  for (let i = 0, s = first; s < long + half; i += 1, s += half) { const v = i % 2 ? -a : a, here = at(s, v); if (!from) d = `M${tight(here[0])} ${tight(here[1])}`; else { const [c1, c2] = [at(s - half + half * HANDLE, -v), at(s - half * HANDLE, v)]; d += `c${[c1, c2, here].map(([px, py]) => `${tight(px - from[0])} ${tight(py - from[1])}`).join(' ')}` } from = [tight(here[0]), tight(here[1])] }
  return d
}
/** Fine lines that run around a page's edge and cross each other, as on a banknote. band: how wide. Its corners are for `turned`. */
export function turning(p, W, H, m, band, tone, { lines = 5, width = 0.9, faint = null } = {}) {
  const w = W - 2 * m - band, h = H - 2 * m - band, x0 = m + band / 2, y0 = m + band / 2, step = band * 0.86, nx = Math.round(w / step), ny = Math.round(h / step), a = band * 0.47
  return Array.from({ length: lines }, (_, k) => { const f = k / lines; return path(wave(x0, y0, w, 0, nx, a, f) + wave(x0 + w, y0, 0, h, ny, a, f) + wave(x0 + w, y0 + h, -w, 0, nx, a, f) + wave(x0, y0 + h, 0, -h, ny, a, f), p.line(k % 2 && faint ? faint : tone, width)) }).join('')
}
/** A round of the same lines: what stands behind a seal, or in the corners. */
export function turned(p, x, y, r, tone, { petals = 12, rings = 6, width = 0.9, inner = 0.42 } = {}) {
  const n = petals * 2, turn = TAU / n, out = []
  for (let k = 0; k < rings; k += 1) {
    const mid = r * (inner + (1 - inner) * ((k + 0.5) / rings)), a = ((r * (1 - inner)) / rings) * 1.25, far = (i) => mid + ((i + k) % 2 ? -a : a), at = (i) => [x + Math.cos(i * turn) * far(i), y + Math.sin(i * turn) * far(i)], hand = (i, way) => { const [px, py] = at(i), long = far(i) * turn * HANDLE * way; return [px - Math.sin(i * turn) * long, py + Math.cos(i * turn) * long] }
    out.push(`M${at(0).map(tight).join(' ')}${Array.from({ length: n }, (_, i) => `C${[hand(i, 1), hand(i + 1, -1), at(i + 1)].map((one) => one.map(tight).join(' ')).join(' ')}`).join('')}Z`)
  }
  return path(out.join(''), p.line(tone, width))
}
/** A seal with a toothed edge, stamped into the paper: a disc, a ring of the page, a star. */
export function seal(p, x, y, r, { tone = 'accent', on = 'paper', teeth = 44 } = {}) {
  return trace(run(Array.from({ length: teeth * 2 }, (_, i) => polar(x, y, (i * 180) / teeth, i % 2 ? r * 0.925 : r))), p.fill(tone)) + circle(x, y, r * 0.8, p.line(on, r * 0.028)) + circle(x, y, r * 0.74, p.line(on, r * 0.012)) + trace(star(x, y, r * 0.44), p.fill(on)) + [0, 1, 2, 3, 4].map((i) => circle(...polar(x, y, -54 + i * 72, r * 0.6), r * 0.035, p.fill(on))).join('')
}
export { brushes, circle, path, r1, rect }
