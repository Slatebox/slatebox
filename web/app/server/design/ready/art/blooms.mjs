// Flowers and branches, each drawn from its own shape: a poppy's four loose petals, a daisy's many, a ranunculus wound in rings,
// eucalyptus in round pairs, an olive branch. Flat color with a second tone, no outline. Used by the flower card and the sprig.
import { circle, contrast, leaf, mix, onLine, oval, path, place, polar, r1, seeded, smooth, taper } from './bold.mjs'

/** The colors plants need, from the page's own. */
export const garden = (color) => { const night = contrast(color.paper, '#ffffff') > 5, light = night ? '#fff4e6' : color.paper
  return { leaf1: mix(color.main, '#5d9a62', 0.55), leaf2: mix(color.main, '#3e7b55', night ? 0.7 : 0.34), leaf3: mix(mix(color.main, '#8fb98a', 0.75), light, 0.2), petal1: color.accent, petal2: mix(color.accent, '#2a0d12', 0.2), petal3: mix(color.accent, light, 0.5), petal4: mix(color.accent, light, 0.74), sun2: mix(color.sun, '#8a3b0c', 0.3), white: mix(light, '#ffffff', 0.7), white2: mix(light, night ? '#8fa6a6' : color.main, night ? 0.4 : 0.16), heart: night ? '#1b1a20' : color.ink } }
/** One round petal from 0, 0 upward, r long, wide at its end. dent: a notch in its edge. */
const petal = (r, w, dent = 0) => `M0 0C${r1(-w * 0.62)} ${r1(-r * 0.3)} ${r1(-w * 0.72)} ${r1(-r * 0.86)} ${r1(-w * 0.26)} ${r1(-r * 0.985)}Q${r1(0)} ${r1(-r * (1.03 - dent))} ${r1(w * 0.26)} ${r1(-r * 0.985)}C${r1(w * 0.72)} ${r1(-r * 0.86)} ${r1(w * 0.62)} ${r1(-r * 0.3)} 0 0Z`
/** A path of M, L, C, Q and Z moved to x, y and turned: many leaves become one path, so a garden stays a small file. */
const moved = (d, x, y, turn = 0) => { const t = (turn * Math.PI) / 180, [cos, sin] = [Math.cos(t), Math.sin(t)]; return d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, a, b) => `${r1(x + a * cos - b * sin)} ${r1(y + a * sin + b * cos)}`) }
const spun = (n, turn, d) => Array.from({ length: n }, (_, i) => moved(d, 0, 0, (360 / n) * i + turn)).join('')
/** Dots as one path: short lines with round ends. */
const dots = (p, points, r, tone) => path(points.map(([x, y]) => `M${r1(x)} ${r1(y)}l0.1 0`).join(''), p.line(tone, r * 2))
const around = (n, turn, r) => Array.from({ length: n }, (_, i) => polar(0, 0, (360 / n) * i + turn, r))

export const BLOOMS = {
  poppy(p, r, [a, b, c] = ['petal1', 'petal2', 'petal3']) {
    return path(spun(3, 14, petal(r * 1.02, r * 1.5, 0.05)), p.fill(b)) + path(spun(3, 74, petal(r, r * 1.42, 0.07)), p.fill(a)) + path(spun(3, 74, `M${r1(-r * 0.16)} ${r1(-r * 0.5)}Q${r1(-r * 0.2)} ${r1(-r * 0.72)} ${r1(-r * 0.12)} ${r1(-r * 0.86)}M${r1(r * 0.12)} ${r1(-r * 0.46)}Q${r1(r * 0.2)} ${r1(-r * 0.66)} ${r1(r * 0.18)} ${r1(-r * 0.82)}`), p.line(b, r * 0.035)) + circle(0, 0, r * 0.27, p.fill('heart')) + dots(p, around(14, 0, r * 0.36), r * 0.032, 'heart') + circle(0, 0, r * 0.12, p.fill('leaf3')) + path(spun(6, 0, `M0 0L0 ${r1(-r * 0.11)}`), p.line('heart', r * 0.02))
  },
  daisy(p, r, [a, b] = ['white', 'white2']) {
    return path(spun(13, 13.8, petal(r * 0.96, r * 0.42, 0.06)), p.fill(b)) + path(spun(13, 0, petal(r, r * 0.38, 0.06)), p.fill(a)) + path(spun(13, 0, `M0 ${r1(-r * 0.36)}L0 ${r1(-r * 0.66)}`), p.line(b, r * 0.028)) + circle(0, 0, r * 0.27, p.fill('sun')) + path(`M${r1(-r * 0.25)} ${r1(r * 0.1)}A${r1(r * 0.27)} ${r1(r * 0.27)} 0 0 0 ${r1(r * 0.25)} ${r1(r * 0.1)}A${r1(r * 0.32)} ${r1(r * 0.32)} 0 0 1 ${r1(-r * 0.25)} ${r1(r * 0.1)}Z`, p.fill('sun2')) + dots(p, [[-0.08, -0.1], [0.05, -0.14], [0.13, -0.03], [-0.02, 0], [-0.15, 0.01], [0.07, 0.07]].map(([x, y]) => [x * r, y * r]), r * 0.022, 'sun2')
  },
  ranunculus(p, r, tones = ['petal3', 'petal4', 'petal1']) {
    return [9, 8, 7, 6, 5].map((k, i) => { const R = r * (1 - i * 0.19); return path(spun(k, i * 23, petal(R, (R * 7.4) / k, 0.02)), p.fill(tones[i % 2])) + path(spun(k, i * 23, `M${r1(-R * 0.3)} ${r1(-R * 0.93)}Q0 ${r1(-R * 1.05)} ${r1(R * 0.3)} ${r1(-R * 0.93)}`), p.line(tones[2], r * 0.018, 0.55)) }).join('') + circle(0, 0, r * 0.13, p.fill('leaf3')) + circle(0, 0, r * 0.06, p.fill('leaf2'))
  },
  cosmos(p, r, [a, b] = ['petal4', 'petal3']) {
    return path(spun(8, 0, `M0 0C${r1(-r * 0.3)} ${r1(-r * 0.3)} ${r1(-r * 0.46)} ${r1(-r * 0.8)} ${r1(-r * 0.32)} ${r1(-r * 0.94)}L${r1(-r * 0.14)} ${r1(-r * 0.9)}L0 ${r1(-r)}L${r1(r * 0.14)} ${r1(-r * 0.9)}L${r1(r * 0.32)} ${r1(-r * 0.94)}C${r1(r * 0.46)} ${r1(-r * 0.8)} ${r1(r * 0.3)} ${r1(-r * 0.3)} 0 0Z`), p.fill(a)) + path(spun(8, 0, `M0 ${r1(-r * 0.24)}L0 ${r1(-r * 0.78)}M${r1(-r * 0.08)} ${r1(-r * 0.3)}L${r1(-r * 0.17)} ${r1(-r * 0.7)}M${r1(r * 0.08)} ${r1(-r * 0.3)}L${r1(r * 0.17)} ${r1(-r * 0.7)}M${r1(-r * 0.3)} ${r1(-r * 0.72)}L${r1(-r * 0.34)} ${r1(-r * 0.86)}`), p.line(b, r * 0.026)) + circle(0, 0, r * 0.19, p.fill('sun')) + dots(p, around(9, 0, r * 0.18), r * 0.045, 'sun2')
  },
  button(p, r, [a, b] = ['sun', 'sun2']) { return circle(0, 0, r, p.fill(a)) + dots(p, [...around(12, 0, r * 0.78), ...around(8, 20, r * 0.48), ...around(4, 0, r * 0.2)], r * 0.085, b) },
  tulip(p, r, [a, b] = ['petal1', 'petal2']) { return path(`M0 ${r1(r * 0.75)}C${r1(-r * 0.95)} ${r1(r * 0.6)} ${r1(-r * 0.8)} ${r1(-r * 0.5)} ${r1(-r * 0.56)} ${r1(-r)}C${r1(-r * 0.3)} ${r1(-r * 0.86)} ${r1(-r * 0.1)} ${r1(-r * 0.6)} 0 ${r1(-r * 0.3)}C${r1(r * 0.1)} ${r1(-r * 0.6)} ${r1(r * 0.3)} ${r1(-r * 0.86)} ${r1(r * 0.56)} ${r1(-r)}C${r1(r * 0.8)} ${r1(-r * 0.5)} ${r1(r * 0.95)} ${r1(r * 0.6)} 0 ${r1(r * 0.75)}Z`, p.fill(b)) + path(`M0 ${r1(r * 0.75)}C${r1(-r * 0.62)} ${r1(r * 0.4)} ${r1(-r * 0.5)} ${r1(-r * 0.5)} 0 ${r1(-r * 1.08)}C${r1(r * 0.5)} ${r1(-r * 0.5)} ${r1(r * 0.62)} ${r1(r * 0.4)} 0 ${r1(r * 0.75)}Z`, p.fill(a)) },
}
/** A flower standing at x, y with radius r, turned. */
export const bloom = (p, name, x, y, r, tones, turn = 0) => place(x, y, turn, BLOOMS[name](p, r, tones))
/** A stem through points, thinner to its end. */
export const stem = (p, points, w, tone = 'leaf2') => path(taper(points, [w, w * 0.85, w * 0.6]), p.fill(tone))
/** Leaves along a line, in pairs or in turn, smaller to the end. kind: olive | round | long. */
export function branch(p, points, { kind = 'olive', n = 9, size = 40, tones = ['leaf1', 'leaf2'], from = 0.16, w = 3, open = 48, end = true, berries = null } = {}) {
  const bags = [[], [], []], line = [], dot = [], half = (long, wide, side) => `M0 0C${r1(long * 0.25)} ${r1(side * wide * 0.72)} ${r1(long * 0.7)} ${r1(side * wide * 0.62)} ${r1(long)} 0Z`
  // (a round leaf: a circle of four curves, a little flat)
  const disk = (R) => { const x = R * 1.28, q = R * 0.9, k = 0.552; return `M${r1(x - R)} 0C${r1(x - R)} ${r1(-q * k)} ${r1(x - R * k)} ${r1(-q)} ${r1(x)} ${r1(-q)}C${r1(x + R * k)} ${r1(-q)} ${r1(x + R)} ${r1(-q * k)} ${r1(x + R)} 0C${r1(x + R)} ${r1(q * k)} ${r1(x + R * k)} ${r1(q)} ${r1(x)} ${r1(q)}C${r1(x - R * k)} ${r1(q)} ${r1(x - R)} ${r1(q * k)} ${r1(x - R)} 0Z` }
  const leafAt = (at, turn, long, wide) => { bags[0].push(moved(half(long, wide, -1), at.x, at.y, turn)); bags[1].push(moved(half(long, wide, 1), at.x, at.y, turn)) }
  for (let i = 0; i < n; i++) {
    const t = from + ((1 - from) * i) / (n - 0.3), at = onLine(points, t), k = 1 - 0.55 * t ** 1.6
    for (const side of kind === 'long' ? [i % 2 ? 1 : -1] : [1, -1]) {
      const turn = at.turn + side * (open - 14 * t + (i % 3) * 4)
      if (kind === 'round') { const R = size * 0.42 * k, b = (i + (side > 0 ? 1 : 0)) % 2; bags[b].push(moved(disk(R), at.x, at.y, turn)); line.push(moved(`M0 0L${r1(R * 1.9)} 0`, at.x, at.y, turn)) }
      else { const long = size * k * (kind === 'long' ? 1.35 : 1); leafAt(at, turn, long, long * (kind === 'long' ? 0.3 : 0.34)) }
    }
    if (berries && i % 2) { const b = polar(at.x, at.y, at.turn - 78, size * 0.42 * k); line.push(`M${r1(at.x)} ${r1(at.y)}L${r1(b[0])} ${r1(b[1])}`); dot.push(b) }
  }
  if (end) { const at = onLine(points, 1); if (kind === 'round') bags[0].push(moved(disk(size * 0.16), at.x - size * 0.1, at.y, at.turn)); else leafAt(at, at.turn, size * 0.5, size * 0.17) }
  const lines = line.length ? path(line.join(''), p.line(tones[1], w * 0.4, 0.8)) : ''
  return stem(p, points, w, tones[1]) + (berries ? lines : '') + path(bags[1].join(''), p.fill(tones[1])) + path(bags[0].join(''), p.fill(tones[0])) + (berries ? dots(p, dot, size * 0.1, berries) : kind === 'round' ? path(line.join(''), p.line('leaf2', w * 0.35, 0.45)) : '')
}
/** A fern of fine line only: for what stands behind the leaves. */
export function fern(p, points, { n = 14, size = 26, tone = 'leaf3', w = 1.3 } = {}) {
  const line = [smooth(points)], dot = []
  for (let i = 1; i < n; i++) { const t = 0.12 + (0.86 * i) / n, at = onLine(points, t), k = 1 - 0.6 * t; for (const side of [1, -1]) { const e = polar(at.x, at.y, at.turn + side * 42, size * k); line.push(`M${r1(at.x)} ${r1(at.y)}L${r1(e[0])} ${r1(e[1])}`); dot.push(e) } }
  return path(line.join(''), p.line(tone, w)) + dots(p, dot, w * 1.6, tone)
}
/** A long leaf from the ground, bending. */
export const blade = (p, x, y, high, lean, wide, tone, rib) => { const a = [x, y], b = [x + lean * 0.35, y - high * 0.55], c = [x + lean, y - high]; return path(taper([a, b, c], [wide * 0.5, wide, 0.5]), p.fill(tone)) + (rib ? path(smooth([a, b, c]), p.line(rib, wide * 0.05, 0.6)) : '') }
