// Tall pictures for the side of a cover: a city at the end of the day, large leaves before a low sun, a harbor of sails.
import { brushes, circle, path, r1, rect, seeded, smooth } from './bold.mjs'
import { blade, branch } from './blooms.mjs'

export const PLACES = {
  city: { says: 'A city at the end of the day', draw(p, w, h) {
    const next = seeded(5), u = w / 800; const bar = (x, y, wide, tone) => rect(w * x, h * y, w * wide, h * 0.022, p.fill(tone), h * 0.011)
    let out = rect(-1, -1, w + 2, h + 2, p.fill('dusk2')) + circle(w * 0.58, h * 0.35, w * 0.25, p.fill('sun')) + bar(0.08, 0.14, 0.3, 'paper') + bar(0.2, 0.172, 0.26, 'paper') + bar(0.66, 0.235, 0.27, 'paper') + bar(0.56, 0.267, 0.24, 'paper') + bar(0.1, 0.36, 0.2, 'paper')
    // three rows of houses, each darker and nearer
    const row = (base, tone, list, light, size) => list.map(([x, wide, high, top]) => { const X = x * w, W = wide * w, y = h * (base - high); let d = rect(X, y, W, h - y + 2, p.fill(tone))
      if (top === 'step') d += rect(X + W * 0.18, y - 34 * u, W * 0.64, 36 * u, p.fill(tone)) + rect(X + W * 0.34, y - 62 * u, W * 0.32, 30 * u, p.fill(tone)) + rect(X + W * 0.48, y - 130 * u, W * 0.04, 70 * u, p.fill(tone))
      if (top === 'slant') d += path(`M${r1(X)} ${r1(y + 1)}V${r1(y - 70 * u)}L${r1(X + W)} ${r1(y + 1)}Z`, p.fill(tone))
      if (top === 'round') d += path(`M${r1(X)} ${r1(y + 1)}A${r1(W / 2)} ${r1(W / 2)} 0 0 1 ${r1(X + W)} ${r1(y + 1)}Z`, p.fill(tone))
      if (top === 'tank') d += rect(X + W * 0.56, y - 26 * u, 5 * u, 28 * u, p.fill(tone)) + rect(X + W * 0.8, y - 26 * u, 5 * u, 28 * u, p.fill(tone)) + rect(X + W * 0.5, y - 78 * u, W * 0.4, 54 * u, p.fill(tone)) + path(`M${r1(X + W * 0.48)} ${r1(y - 77 * u)}L${r1(X + W * 0.7)} ${r1(y - 104 * u)}L${r1(X + W * 0.92)} ${r1(y - 77 * u)}Z`, p.fill(tone))
      if (light) { const cols = Math.max(2, Math.floor(W / (size * 2.1 * u))), gap = W / cols; let on = '', off = ''; for (let k = 0; y + (24 + k * size * 2.3) * u < h - 30 * u; k++) for (let i = 0; i < cols; i++) { const q = next(), mark = `M${r1(X + gap * (i + 0.5) - size * 0.5 * u)} ${r1(y + (24 + k * size * 2.3) * u)}h${r1(size * u)}v${r1(size * 1.25 * u)}h${r1(-size * u)}Z`; if (q > 0.5) on += mark; else off += mark } d += path(off, p.fill(light[1])) + path(on, p.fill(light[0])) }
      return d }).join('')
    out += row(0.66, 'dusk3', [[-0.02, 0.17, 0.2, 'step'], [0.18, 0.13, 0.1, ''], [0.34, 0.12, 0.26, 'slant'], [0.49, 0.16, 0.13, ''], [0.68, 0.13, 0.3, 'round'], [0.85, 0.18, 0.18, 'step']], null)
    out += row(0.8, 'accent', [[0.08, 0.18, 0.19, 'tank'], [0.31, 0.2, 0.09, 'slant'], [0.56, 0.16, 0.24, ''], [0.78, 0.26, 0.12, 'round']], ['sun', 'accent-deep'], 20)
    out += row(0.95, 'main', [[0, 0.21, 0.22, ''], [0.24, 0.17, 0.1, 'step'], [0.44, 0.22, 0.17, 'tank'], [0.66, 0.12, 0.08, ''], [0.8, 0.2, 0.26, 'slant']], ['sun', 'main-deep'], 24)
    return out
  } },
  leaves: { says: 'Large leaves before a low sun', draw(p, w, h) {
    const s = w / 480, F = h / s + 20
    return rect(-1, -1, w + 2, h + 2, p.fill('dusk2')) + circle(w * 0.56, h * 0.4, w * 0.33, p.fill('sun')) + `<g transform="scale(${s.toFixed(4)})">${branch(p, [[90, F], [70, F * 0.62], [130, F * 0.2]], { kind: 'long', n: 15, size: 120, tones: ['leaf2', 'leaf1'], from: 0.14, w: 7 })}${branch(p, [[420, F], [452, F * 0.6], [372, F * 0.26]], { kind: 'olive', n: 11, size: 104, tones: ['leaf3', 'leaf1'], from: 0.08, w: 6 })}${blade(p, 250, F, F * 0.62, -60, 74, 'main', 'leaf1')}${blade(p, 300, F, F * 0.5, 84, 70, 'leaf2', 'leaf3')}${blade(p, 180, F, F * 0.42, -110, 66, 'leaf1', 'leaf2')}${blade(p, 380, F, F * 0.34, 40, 60, 'main', 'leaf1')}${branch(p, [[250, F], [262, F * 0.76], [236, F * 0.52]], { kind: 'olive', n: 9, size: 92, tones: ['accent', 'accent-deep', 'dusk2'], from: 0.12, w: 5 })}</g>`
  } },
  sails: { says: 'Sails on calm water under a large sun', draw(p, w, h) {
    const sea = h * 0.62, u = w / 800; let out = rect(-1, -1, w + 2, sea + 2, p.fill('dusk2')) + circle(w * 0.62, sea - h * 0.12, w * 0.24, p.fill('sun')) + rect(-1, sea, w + 2, h - sea + 2, p.fill('main'))
    const boat = (x, y, s, a, b) => path(`M${r1(x + 6 * s)} ${r1(y - 26 * s)}V${r1(y - 300 * s)}Q${r1(x + 120 * s)} ${r1(y - 170 * s)} ${r1(x + 142 * s)} ${r1(y - 40 * s)}Q${r1(x + 70 * s)} ${r1(y - 22 * s)} ${r1(x + 6 * s)} ${r1(y - 26 * s)}Z`, p.fill(a)) + path(`M${r1(x - 8 * s)} ${r1(y - 34 * s)}V${r1(y - 252 * s)}Q${r1(x - 74 * s)} ${r1(y - 150 * s)} ${r1(x - 112 * s)} ${r1(y - 44 * s)}Q${r1(x - 60 * s)} ${r1(y - 28 * s)} ${r1(x - 8 * s)} ${r1(y - 34 * s)}Z`, p.fill(b)) + rect(x - 4 * s, y - 310 * s, 7 * s, 312 * s, p.fill('main-deep')) + path(`M${r1(x - 140 * s)} ${r1(y - 12 * s)}H${r1(x + 156 * s)}Q${r1(x + 128 * s)} ${r1(y + 36 * s)} ${r1(x + 84 * s)} ${r1(y + 36 * s)}H${r1(x - 90 * s)}Q${r1(x - 124 * s)} ${r1(y + 30 * s)} ${r1(x - 140 * s)} ${r1(y - 12 * s)}Z`, p.fill('accent-deep')) + rect(x - 134 * s, y - 2 * s, 280 * s, 6 * s, p.fill('paper'), 3 * s)
    out += [[0.62, 0.66, 0.3], [0.58, 0.7, 0.24], [0.66, 0.735, 0.19], [0.61, 0.77, 0.13]].map(([x, y, wide]) => rect(w * (x - wide / 2), h * y, w * wide, h * 0.011, p.fill('sun'), h * 0.006)).join('')
    out += boat(w * 0.84, sea + 14 * u, u * 0.62, 'paper', 'accent') + boat(w * 0.34, h * 0.79, u * 1.5, 'paper', 'accent') + [[0.1, 0.88, 0.2], [0.72, 0.9, 0.26], [0.42, 0.945, 0.3]].map(([x, y, wide]) => rect(w * (x - wide / 2), h * y, w * wide, h * 0.008, p.fill('dusk3'), h * 0.004)).join('')
    return out
  } },
}
export { brushes }
