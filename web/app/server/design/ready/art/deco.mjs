// The deco evening: a fan of rays, stepped frames and scales in gold line, the middle left free for a number or a glass.
import { brushes, circle, path, polar, r1, rect } from './bold.mjs'

/** A fan standing on x, y: rays between two arcs, alternately filled, with small beads on the outside. */
export function fan(p, x, y, inner, outer, n, { from = 180, to = 360, line = 'sun', fill = 'sun', back = null, bead = true, wide = 2 } = {}) {
  const step = (to - from) / n, at = (a, r) => { const [X, Y] = polar(x, y, a, r); return `${r1(X)} ${r1(Y)}` }; let out = ''
  if (back) out += path(`M${at(from, outer)}A${r1(outer)} ${r1(outer)} 0 ${to - from > 180 ? 1 : 0} 1 ${at(to, outer)}L${at(to, inner)}A${r1(inner)} ${r1(inner)} 0 ${to - from > 180 ? 1 : 0} 0 ${at(from, inner)}Z`, p.fill(back))
  for (let i = 0; i < n; i++) {
    const a = from + step * i, m = a + step / 2, long = i % 2 ? 0.86 : 1, r = inner + (outer - inner) * long
    // each ray a long kite with a round shoulder
    out += path(`M${at(m, inner)}L${at(a + step * 0.1, r * 0.93)}A${r1(r * 0.07)} ${r1(r * 0.07)} 0 0 1 ${at(m, r)}A${r1(r * 0.07)} ${r1(r * 0.07)} 0 0 1 ${at(a + step * 0.9, r * 0.93)}Z`, i % 2 ? p.line(line, wide) : p.fill(fill))
    if (i % 2 === 0) out += path(`M${at(m, inner + (r - inner) * 0.3)}L${at(m, r * 0.95)}`, p.line(back ?? 'ground', wide))
    if (bead && i % 2) { const [bx, by] = polar(x, y, m, outer * 0.95); out += circle(bx, by, wide * 1.5, p.fill(fill)) }
  }
  return out
}
/** Two frames with stepped corners, the inner one finer. */
export function frame(p, w, h, m, step, wide, role = 'sun') {
  const one = (m, s) => { const [l, t, r, b] = [m, m, w - m, h - m]; return `M${r1(l + 2 * s)} ${r1(t)}H${r1(r - 2 * s)}V${r1(t + s)}H${r1(r - s)}V${r1(t + 2 * s)}H${r1(r)}V${r1(b - 2 * s)}H${r1(r - s)}V${r1(b - s)}H${r1(r - 2 * s)}V${r1(b)}H${r1(l + 2 * s)}V${r1(b - s)}H${r1(l + s)}V${r1(b - 2 * s)}H${r1(l)}V${r1(t + 2 * s)}H${r1(l + s)}V${r1(t + s)}H${r1(l + 2 * s)}Z` }
  return path(one(m, step), p.line(role, wide * 1.8)) + path(one(m + wide * 4, step), p.line(role, wide * 0.8))
}
/** Scales along the foot, each a small fan: rows of them, the lowest in front. */
export function scales(p, w, y0, y1, n, wide, { ground = 'ground', line = 'sun' } = {}) {
  const r = w / n / 2, rows = Math.ceil((y1 - y0) / (r * 0.98)) + 1; let out = ''
  for (let k = 0; k < rows; k++) for (let i = -1; i <= n; i++) {
    const x = (i + (k % 2 ? 1 : 0.5)) * r * 2, y = y0 + r + k * r * 0.98
    if (x < -r || x > w + r) continue
    out += circle(x, y, r, `${p.fill(ground)}`) + [1, 0.76, 0.52, 0.28].map((q) => circle(x, y, r * q - wide / 2, p.line(line, wide))).join('') + circle(x, y, r * 0.09, p.fill(line))
  }
  return out
}
/** Two glasses that meet, plain gold: for an evening with no number of its own. */
export function coupes(p, x, y, s) {
  const glass = (turn, side) => `<g transform="translate(${r1(x)} ${r1(y)}) scale(${(s * side).toFixed(3)} ${s.toFixed(3)}) rotate(${turn})">${path('M-62 -78C-60 -46 -40 -30 -4 -28C32 -30 52 -46 54 -78Z', p.fill('sun'))}${path('M-62 -78H54', p.line('sun-pale', 4))}${path('M-56 -64H49C46 -46 28 -36 -4 -35C-36 -36 -52 -46 -56 -64Z', p.fill('sun-pale'))}${path('M-4 -28V44', p.line('sun', 5))}${path('M-34 48C-22 40 14 40 26 48Z', p.fill('sun'))}</g>`
  return `<g transform="translate(${r1(-58 * s)} 0)">${glass(-12, 1)}</g><g transform="translate(${r1(58 * s)} 0)">${glass(-12, -1)}</g>` + [[-20, -112, 5], [8, -130, 7], [26, -108, 4], [-2, -98, 3.5]].map(([a, b, r]) => circle(x + a * s, y + b * s, r * s, p.fill('sun-pale'))).join('')
}
export { brushes, rect }
