// Views through an arch: soft layers of land and air, a twig in front. Each draws a tall or a wide place. Our own drawings.
import { circle, cut, dot, drawTwig, fade, group, leaf, oval, path, polar, r1, rays, rect, ridge, scatter, scenic, seeded, smooth, taper, twig } from './pens.mjs'
import { mix } from '../lib/theme.mjs'

/** The colors of the air: between two of theirs and the paper. */
export const airs = (c) => ({ high: mix(c.main, c.paper, 0.62), low: mix(c.sun, c.paper, 0.45), glow: mix(c.sun, c.paper, 0.72), land1: mix(mix(c.main, c.accent, 0.3), c.paper, 0.62), land2: mix(c.main, c.paper, 0.44), land3: mix(c.main, c.paper, 0.2), land4: c.main, warm: mix(c.accent, c.paper, 0.2), blush: mix(c.accent, c.paper, 0.6), leafy: mix(c.main, c.paper, 0.3), snow: mix(c.main, c.paper, 0.92) })
const cypress = (x, y, s) => `M${r1(x)} ${r1(y)}C${r1(x - 13 * s)} ${r1(y - 22 * s)} ${r1(x - 8 * s)} ${r1(y - 74 * s)} ${r1(x)} ${r1(y - 104 * s)}C${r1(x + 8 * s)} ${r1(y - 74 * s)} ${r1(x + 13 * s)} ${r1(y - 22 * s)} ${r1(x)} ${r1(y)}Z`
const cypressLit = (x, y, s) => `M${r1(x)} ${r1(y)}C${r1(x + 13 * s)} ${r1(y - 22 * s)} ${r1(x + 8 * s)} ${r1(y - 74 * s)} ${r1(x)} ${r1(y - 104 * s)}C${r1(x + 1 * s)} ${r1(y - 60 * s)} ${r1(x + 3 * s)} ${r1(y - 24 * s)} ${r1(x)} ${r1(y)}Z`
const corner = (p, W, H, s, { up = 'leafy', down = 'land4', flip = false, next = seeded(4) } = {}) => { const f = flip ? -1 : 1, x0 = flip ? W * 1.03 : -W * 0.03; return [[[x0, H * 0.98], [x0 + f * 46 * s, H - 92 * s], [x0 + f * 68 * s, H - 190 * s], [x0 + f * 118 * s, H - 262 * s]], [[x0 + f * 10 * s, H + 6], [x0 + f * 92 * s, H - 44 * s], [x0 + f * 156 * s, H - 74 * s], [x0 + f * 212 * s, H - 142 * s]]].map((pts, i) => drawTwig(p, twig(pts, { n: 7 - i, long: [54 * s, 30 * s], wide: 0.24, open: 46, stem: [4 * s, 1.2 * s], next, start: 0.2 }), { stem: down, up, down })).join('') }

/** Warm hills with a white path and cypresses: any month but winter, nobody's in particular. */
export function garden(p, W, H, { id = 'a' } = {}) {
  const next = seeded(8), s = Math.min(H / 430, Math.max(W, H * 0.62) / 290), a = ridge(W, H, H * 0.5, H * 0.03, 4, next), b = ridge(W, H, H * 0.59, H * 0.035, 3, next), c = ridge(W, H, H * 0.7, H * 0.03, 3, next, { lean: -H * 0.05 }), d = ridge(W, H, H * 0.85, H * 0.012, 2, next, { lean: H * 0.05 })
  const px = W * 0.56, road = smooth([[px, c.at(px) + 2], [px + 26 * s, H * 0.745], [px - 14 * s, H * 0.79], [px + 6 * s, H * 0.85], [px + 40 * s, H * 1.02]]), back = smooth([[px + 128 * s, H * 1.02], [px + 40 * s, H * 0.85], [px + 6 * s, H * 0.79], [px + 38 * s, H * 0.745], [px + 5 * s, c.at(px) + 2]]).replace('M', 'L')
  const rows = Array.from({ length: 9 }, (_, i) => { const f = i / 8, x = W * (-0.1 + f * 0.62), y0 = b.at(Math.max(0, x)) + 8 * s; return cut(x, y0, x - (0.5 - f) * 46 * s, y0 + 52 * s, 1.1 * s) }).join('')
  return fade(p, `${id}sky`, 0, 0, W, H * 0.66, [['high', 0], ['glow', 0.62], ['low', 1]]) + circle(W * 0.66, H * 0.37, 32 * s, p.fill('sun')) + path(a.d, p.fill('land1')) + path(b.d, p.fill('land2')) + path(rows, p.fill('land3', 0.55))
    + [[0.12, 0.42], [0.17, 0.52], [0.22, 0.4]].map(([x, k]) => path(cypress(W * x, b.at(W * x) + 6 * s, k * s), p.fill('land4', 0.75))).join('') + path(c.d, p.fill('land3')) + path(`${road}${back}Z`, p.fill('glow'))
    + [[0.75, 1.02], [0.83, 1.28], [0.915, 0.94]].map(([x, k]) => path(cypress(W * x, c.at(W * x) + 22 * s, k * s), p.fill('land4')) + path(cypressLit(W * x, c.at(W * x) + 22 * s, k * s), p.fill('warm', 0.35))).join('') + path(d.d, p.fill('land4', 0.32)) + corner(p, W, H, s)
}
/** A calm sea under a low sun, a headland, a small sail. */
export function sea(p, W, H, { id = 'a' } = {}) {
  const next = seeded(14), s = Math.min(H / 430, Math.max(W, H * 0.62) / 290), hz = H * 0.52, sx = W * 0.6, bx = Math.min(W * 0.83, W - 38 * s)
  let glitter = '', calm = ''
  for (let i = 0; i < 26; i++) { const f = i / 26, y = hz + 7 * s + f * f * H * 0.36, w = (12 + f * 46) * s * (0.6 + next() * 0.8), x = sx + (next() - 0.5) * (16 + f * 70) * s; glitter += cut(x - w, y, x + w, y, (1.2 + f * 2.6) * s) }
  for (let i = 0; i < 40; i++) { const f = next(), y = hz + 10 * s + f * H * 0.4, w = (10 + f * 40) * s, x = next() * W; calm += cut(x - w, y, x + w, y, (0.7 + f * 1.4) * s) }
  const head = smooth([[-W * 0.06, hz - 62 * s], [W * 0.1, hz - 58 * s], [W * 0.2, hz - 34 * s], [W * 0.29, hz - 24 * s], [W * 0.37, hz + 1]]), dune = ridge(W, H, H * 0.93, H * 0.012, 2, next, { lean: H * 0.04 })
  const grass = Array.from({ length: 34 }, (_, i) => { const x = W * (0.5 + 0.55 * (i / 34)) + next() * 8 * s, y = dune.at(Math.min(W, x)) + 10 * s, l = (54 + next() * 70) * s, b = (-12 + next() * 40) * s; return cut(x, y, x + b, y - l, 2 * s, 9 * s) }).join('')
  return fade(p, `${id}sky`, 0, 0, W, hz + 2, [['high', 0], ['glow', 0.7], ['low', 1]]) + circle(sx, hz - 40 * s, 30 * s, p.fill('sun')) + fade(p, `${id}sea`, 0, hz, W, H - hz, [['land2', 0], ['land3', 0.5], ['land4', 1]]) + path(calm, p.fill('high', 0.5)) + path(glitter, p.fill('glow', 0.9)) + path(`${head}V${r1(hz + 2)}H${r1(-W * 0.06)}Z`, p.fill('land3'))
    + path(`M${r1(bx)} ${r1(hz + 26 * s)}V${r1(hz - 26 * s)}C${r1(bx + 20 * s)} ${r1(hz - 8 * s)} ${r1(bx + 24 * s)} ${r1(hz + 8 * s)} ${r1(bx + 25 * s)} ${r1(hz + 20 * s)}Z`, p.fill('paper')) + path(`M${r1(bx - 3 * s)} ${r1(hz + 20 * s)}V${r1(hz - 14 * s)}C${r1(bx - 10 * s)} ${r1(hz)} ${r1(bx - 15 * s)} ${r1(hz + 12 * s)} ${r1(bx - 17 * s)} ${r1(hz + 20 * s)}Z`, p.fill('warm')) + path(`M${r1(bx - 20 * s)} ${r1(hz + 25 * s)}h${r1(46 * s)}q${r1(-6 * s)} ${r1(10 * s)} ${r1(-14 * s)} ${r1(10 * s)}h${r1(-22 * s)}q${r1(-6 * s)} 0 ${r1(-10 * s)} ${r1(-10 * s)}Z`, p.fill('land4'))
    + path(dune.d, p.fill('low')) + path(grass, p.fill('land4'))
}
/** Snow on the hills, birches in front. */
export function winter(p, W, H, { id = 'a' } = {}) {
  const next = seeded(19), s = Math.min(H / 430, Math.max(W, H * 0.62) / 290), a = ridge(W, H, H * 0.5, H * 0.04, 4, next), b = ridge(W, H, H * 0.62, H * 0.03, 3, next), c = ridge(W, H, H * 0.78, H * 0.02, 2, next, { lean: H * 0.05 })
  const fir = (x, y, k) => [0, 1, 2, 3].map((i) => { const t = y - (78 - i * 17) * k, w = (9 + i * 7) * k; return `M${r1(x)} ${r1(t)}L${r1(x + w)} ${r1(t + 27 * k)}Q${r1(x)} ${r1(t + 21 * k)} ${r1(x - w)} ${r1(t + 27 * k)}Z` }).join('')
  let flakes = ''
  for (const [x, y] of scatter(70, 0, 0, W, H * 0.9, next)) flakes += dot(x, y, (0.9 + next() * 1.9) * s)
  const birch = (x, w, lean) => { const pts = [[x, H + 6], [x + lean * 0.3, H * 0.6], [x + lean, -10]], marks = Array.from({ length: 15 }, (_, i) => { const f = 0.06 + i * 0.062 + next() * 0.02, y = H * (1 - f), cx = x + lean * f * f * 0.9 + lean * 0.12 * f, side = i % 2 ? 1 : -1; return cut(cx + side * w * 0.5, y, cx - side * w * (0.05 + next() * 0.3), y - 2 * s, (1.2 + next() * 1.8) * s) }).join(''), arm = taper([[x + lean * 0.5, H * 0.3], [x + lean * 0.5 + 34 * s, H * 0.2], [x + lean * 0.5 + 52 * s, H * 0.08]], [w * 0.36, w * 0.12]) + taper([[x + lean * 0.34, H * 0.44], [x - 30 * s, H * 0.33], [x - 46 * s, H * 0.2]], [w * 0.3, w * 0.1]); return path(arm, p.fill('land3')) + path(taper(pts, [w, w * 0.82, w * 0.66]), p.fill('paper')) + path(taper(pts.map(([a, b]) => [a + w * 0.3, b]), [w * 0.4, w * 0.3, w * 0.24]), p.fill('high', 0.45)) + path(marks, p.fill('land4')) }
  return fade(p, `${id}sky`, 0, 0, W, H * 0.7, [['land2', 0], ['high', 0.45], ['low', 1]]) + circle(W * 0.42, H * 0.36, 28 * s, p.fill('glow')) + path(a.d, p.fill('high')) + path(b.d, p.fill('glow', 0.75)) + path([0.46, 0.53, 0.59, 0.68].map((x, i) => fir(W * x, b.at(W * x) + 8 * s, (0.8 + (i % 2) * 0.35) * s)).join(''), p.fill('land3')) + path(c.d, p.fill('snow')) + path([0.8, 0.92].map((x, i) => fir(W * x, c.at(W * x) + 10 * s, (1.5 + i * 0.5) * s)).join(''), p.fill('land4'))
    + path(Array.from({ length: 12 }, () => { const x = next() * W, l = (30 + next() * 40) * s, y = c.at(x) + (16 + next() * 60) * s; return cut(x, y, x + l, y + 3 * s, 1 * s) }).join(''), p.fill('high')) + birch(W * 0.16, 27 * s, 26 * s) + birch(W * 0.3, 15 * s, -14 * s) + path(flakes, p.fill('paper'))
}
/** A sill at night: a candle, a twig in a glass, stars. For sad news and for quiet seasons. */
export function sill(p, W, H, { id = 'a' } = {}) {
  const next = seeded(27), s = Math.min(H / 430, Math.max(W, H * 0.62) / 290), y = H * 0.86, x = W * 0.36
  let stars = ''
  for (const [x, y] of scatter(42, 0, 0, W, H * 0.56, next)) stars += dot(x, y, (0.6 + next() * 1.2) * s)
  const hill = ridge(W, H, H * 0.68, H * 0.03, 3, next), top = y - 112 * s, f = top - 30 * s, vx = W * 0.72, vt = y - 74 * s
  const light = `<defs><radialGradient id="${id}light">${p.stop('sun', 0, 0.75)}${p.stop('sun', 0.3, 0.32)}${p.stop('sun', 1, 0)}</radialGradient></defs><circle cx="${r1(x)}" cy="${r1(f)}" r="${r1(150 * s)}" fill="url(#${id}light)"/>`
  const branch = [[[vx, y - 20 * s], [vx + 4 * s, vt - 40 * s], [vx + 24 * s, vt - 110 * s], [vx + 18 * s, vt - 176 * s]], [[vx, y - 20 * s], [vx - 6 * s, vt - 26 * s], [vx - 26 * s, vt - 74 * s], [vx - 34 * s, vt - 112 * s]]].map((pts) => drawTwig(p, twig(pts, { n: 6, long: [40 * s, 24 * s], wide: 0.27, stem: [3.4 * s, 1.1 * s], start: 0.34, next }), { stem: 'land2', up: 'high', down: 'land2' })).join('')
  return fade(p, `${id}sky`, 0, 0, W, H, [['deep', 0], ['land4', 0.55], ['land3', 1]]) + path(stars, p.fill('low', 0.85)) + path(hill.d, p.fill('deep')) + light + branch
    + path(`M${r1(vx - 24 * s)} ${r1(vt)}H${r1(vx + 24 * s)}L${r1(vx + 19 * s)} ${r1(y)}H${r1(vx - 19 * s)}Z`, p.fill('high', 0.42)) + path(`M${r1(vx - 22 * s)} ${r1(vt + 26 * s)}H${r1(vx + 22 * s)}L${r1(vx + 19 * s)} ${r1(y)}H${r1(vx - 19 * s)}Z`, p.fill('high', 0.4)) + path(`M${r1(vx - 24 * s)} ${r1(vt)}H${r1(vx + 24 * s)}`, p.line('paper', 2 * s, 0.7))
    + rect(x - 17 * s, top, 34 * s, y - top, p.fill('paper'), 3 * s) + rect(x + 4 * s, top + 3 * s, 13 * s, y - top - 3 * s, p.fill('low')) + path(`M${r1(x)} ${r1(top)}V${r1(top - 10 * s)}`, p.line('deep', 2.2 * s)) + path(`M${r1(x)} ${r1(top - 58 * s)}C${r1(x + 5 * s)} ${r1(top - 42 * s)} ${r1(x + 15 * s)} ${r1(top - 32 * s)} ${r1(x + 12 * s)} ${r1(top - 17 * s)}C${r1(x + 9 * s)} ${r1(top - 5 * s)} ${r1(x - 9 * s)} ${r1(top - 5 * s)} ${r1(x - 12 * s)} ${r1(top - 17 * s)}C${r1(x - 15 * s)} ${r1(top - 32 * s)} ${r1(x - 4 * s)} ${r1(top - 40 * s)} ${r1(x)} ${r1(top - 58 * s)}Z`, p.fill('sun')) + oval(x, top - 19 * s, 5.4 * s, 10 * s, p.fill('paper'))
    + rect(0, y, W, H - y, p.fill('glow')) + rect(0, y, W, 5 * s, p.fill('low')) + oval(x, y, 30 * s, 4.6 * s, p.fill('land2')) + rect(0, y + 22 * s, W, H, p.fill('low', 0.7))
}
export const VIEWS = { garden: [garden, 'Hills with cypresses and a white path, seen through an arch'], sea: [sea, 'A calm sea at sunset with a small sailboat, seen through an arch'], winter: [winter, 'Snowy hills behind two birch trees, seen through an arch'], sill: [sill, 'A candle and a green twig on a window sill at night'] }
const archD = (x, y, w, h) => { const r = Math.min(w / 2, h); return `M${r1(x)} ${r1(y + h)}V${r1(y + r)}A${r1(w / 2)} ${r1(r)} 0 0 1 ${r1(x + w / 2)} ${r1(y)}A${r1(w / 2)} ${r1(r)} 0 0 1 ${r1(x + w)} ${r1(y + r)}V${r1(y + h)}Z` }
/** A view with an arch round it and a fine line outside of that. */
export const arched = (name, { ring = 8, id = 'picture', line = 'main' } = {}) => scenic((p, W, H, o) => { const k = ring * o.u, w = W - 2 * k, h = H - k; return `<defs><clipPath id="${id}arch"><path d="${archD(k, k, w, h)}"/></clipPath></defs><g clip-path="url(#${id}arch)"><g transform="translate(${r1(k)} ${r1(k)})">${VIEWS[name][0](p, w, h, { ...o, id })}</g></g>` + path(archD(0.8 * o.u, 0.8 * o.u, W - 1.6 * o.u, H - 1.6 * o.u).replace('Z', ''), p.line(line, 1.5 * o.u)) }, VIEWS[name][1], { id, more: airs })
/** The view without its arch, for a wide place. */
export const viewed = (name, { id = 'picture' } = {}) => scenic((p, W, H, o) => VIEWS[name][0](p, W, H, { ...o, id }), VIEWS[name][1], { id, more: airs })
export { archD }
