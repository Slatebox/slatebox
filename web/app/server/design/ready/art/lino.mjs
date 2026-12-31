// Linocuts: a black block, what is white cut out of it with a gouge, and one more color. They print on any copier.
import { along, brushes, circle, cut, dot, group, leaf, lineOf, oval, path, polar, r1, rays, rect, ridge, scatter, scenic, seeded, smooth, taper, twig, wedge } from './pens.mjs'
import { art } from '../lib/theme.mjs'
import { THINGS } from '../../things/index.mjs'
import { legible } from '../../things/paint.mjs'

/** Cuts along a hill, following its fall: rows from its crest down, longer and wider in front. */
function field(hill, W, H, foot, next, { rows = 9, wide = 1.6, long = 60, first = 8, step = 7, skip = 0.12, lean = 0 } = {}) {
  let d = '', off = first
  for (let r = 0; r < rows; r++) {
    let x = -20 + next() * long
    while (x < W + 20) {
      const l = long * (0.6 + next() * 0.8) * (0.7 + r * 0.12), y0 = hill.at(x) + off, y1 = hill.at(x + l) + off + lean * l
      if (next() > skip && Math.min(y0, y1) < foot) d += cut(x, y0, x + l, y1, wide * (0.6 + r * 0.11) * (0.8 + next() * 0.4))
      x += l + long * (0.12 + next() * 0.25)
    }
    off += step * (1 + r * 0.22)
  }
  return d
}
/** Ploughed land: furrows that run to one point behind the hill. */
function furrows(hill, W, H, vx, vy, n, wide, next, spread = 1) {
  let d = ''
  for (let i = 0; i <= n; i++) {
    const f = i / n, bx = W * (0.5 + (f - 0.5) * 3.4 * spread), by = H + 12
    let t = 0
    for (let k = 1; k <= 200 && !t; k++) { const q = k / 200, x = vx + (bx - vx) * q, y = vy + (by - vy) * q; if (y > hill.at(Math.max(0, Math.min(W, x))) + 5) t = q }
    if (!t) continue
    const at = (q) => [vx + (bx - vx) * q, vy + (by - vy) * q], far = Math.abs(f - 0.5) * 3.4 * spread * W
    // (one long cut to the front, a second beside it where the ground is near)
    const e = Math.min(1.06, t + (1.06 - t) * (0.82 + next() * 0.2)), [ax, ay] = at(t), [cx, cy] = at(e)
    if (Math.min(ax, cx) < W + 20 && Math.max(ax, cx) > -20) d += wedge(ax, ay, cx, cy, wide * 0.12, wide * 0.85)
    if (t < 0.5 && next() > 0.35) { const [px, py] = at(t + (1 - t) * 0.35), [qx, qy] = at(t + (1 - t) * (0.6 + next() * 0.3)), o = wide * (1.5 + next()); if (Math.min(px, qx) < W && Math.max(px, qx) > 0) d += cut(px + o, py, qx + o * 1.5, qy, wide * 0.4) }
  }
  return d
}
/** A round tree with its leaves cut out of it, light on the side of the sun. */
function tree(p, x, y, s, next, sun = 1) {
  const blobs = [[0, -118, 50], [-40, -92, 40], [42, -94, 42], [-24, -142, 36], [28, -146, 34], [0, -80, 40], [-62, -112, 24], [64, -118, 26]].map(([a, b, r]) => [x + a * s, y + b * s, r * s])
  const trunk = taper([[x - 3 * s, y + 6 * s], [x + 2 * s, y - 40 * s], [x, y - 90 * s]], [17 * s, 10 * s, 8 * s]) + taper([[x, y - 46 * s], [x - 18 * s, y - 70 * s], [x - 34 * s, y - 92 * s]], [7 * s, 3 * s]) + taper([[x, y - 52 * s], [x + 22 * s, y - 74 * s], [x + 38 * s, y - 94 * s]], [7 * s, 3 * s])
  const cx = x, cy = y - 106 * s, inside = (a, b, k = 1) => blobs.some(([bx, by, r]) => Math.hypot(a - bx, b - by) < r * k)
  let d = '', edge = ''
  const many = Math.round(66 + 84 * Math.min(1.5, s))
  // leaves stand out all round it, so its edge is leaves too
  for (let i = 0; i < 46; i++) { const a = i * (360 / 46) + next() * 4; let q = 40 * s; while (inside(...polar(cx, cy, a, q))) q += 2 * s; const [ax, ay] = polar(cx, cy, a, q - 7 * s), [ex, ey] = polar(ax, ay, a + (next() - 0.5) * 80, (15 + next() * 10) * s); edge += cut(ax, ay, ex, ey, 7.4 * s) }
  for (let i = 0; i < many; i++) {
    const [bx, by, r] = blobs[i % blobs.length], a = next() * 360, q = Math.sqrt(next()) * r * 0.96, [lx, ly] = polar(bx, by, a, q)
    const lit = ((lx - x) * sun + (y - 110 * s - ly) * 0.9) / (70 * s)
    if (next() > 0.7 + lit * 0.45) continue
    const out = (Math.atan2(ly - (y - 80 * s), lx - x) * 180) / Math.PI, [ex, ey] = polar(lx, ly, out + (next() - 0.5) * 76, (10 + next() * 7) * s)
    d += cut(lx, ly, ex, ey, (2.6 + Math.max(0, lit)) * s)
  }
  const all = blobs.map(([a, b, r]) => `M${r1(a - r)} ${r1(b)}a${r1(r)} ${r1(r)} 0 1 1 ${r1(2 * r)} 0a${r1(r)} ${r1(r)} 0 1 1 ${r1(-2 * r)} 0Z`).join('') + edge
  return path(trunk, p.line('paper', 5 * s)) + path(all, p.line('paper', 4.6 * s)) + path(trunk, p.fill('ink')) + path(all, p.fill('ink')) + path(cut(x - 3 * s, y, x - 1 * s, y - 50 * s, 1.4 * s) + cut(x + 3 * s, y - 4 * s, x + 3 * s, y - 34 * s, 1 * s) + d, p.fill('paper'))
}
/** A fir with snow on it: ink, the snow cut out. */
function fir(p, x, y, s, next) {
  let ink = `M${r1(x - 3 * s)} ${r1(y + 3 * s)}v${r1(-14 * s)}h${r1(6 * s)}v${r1(14 * s)}Z`, snow = ''
  for (let k = 0; k < 5; k++) {
    const top = y - (112 - k * 21) * s, w = (12 + k * 9.5) * s, h = 34 * s
    ink += `M${r1(x)} ${r1(top)}Q${r1(x + w * 0.45)} ${r1(top + h * 0.7)} ${r1(x + w)} ${r1(top + h)}Q${r1(x + w * 0.6)} ${r1(top + h * 0.98)} ${r1(x + w * 0.5)} ${r1(top + h * 1.12)}Q${r1(x)} ${r1(top + h * 0.86)} ${r1(x - w * 0.5)} ${r1(top + h * 1.12)}Q${r1(x - w * 0.6)} ${r1(top + h * 0.98)} ${r1(x - w)} ${r1(top + h)}Q${r1(x - w * 0.45)} ${r1(top + h * 0.7)} ${r1(x)} ${r1(top)}Z`
    for (const side of [-1, 1]) for (let i = 0; i < 2 + k; i++) { const f = 0.2 + (i / (2 + k)) * 0.75, ax = x + side * w * f * 0.55, ay = top + h * (0.25 + f * 0.5); if (side < 0 || i % 2) snow += cut(ax, ay, x + side * w * Math.min(1, f + 0.16), top + h * (0.55 + f * 0.42), (side < 0 ? 2.6 : 1.4) * s) }
  }
  return path(ink, p.line('paper', 4 * s)) + path(ink, p.fill('ink')) + path(snow, p.fill('paper'))
}
const flock = (x, y, s) => [[0, 0, 1], [34, -15, 0.8], [58, 6, 0.7], [-30, -20, 0.65]].map(([a, b, k]) => [x + a * s, y + b * s, k * s]).map(([a, b, k]) => cut(a, b, a - 13 * k, b - 7 * k, 2 * k, 3 * k) + cut(a, b, a + 13 * k, b - 7 * k, 2 * k, -3 * k)).join('')
/** The block itself, a little uneven at its edge as a print is. */
const block = (p, W, H) => rect(0, 0, W, H, p.fill('ink'))

/** Morning over the fields: a low sun, a tree, furrows. It belongs to nobody in particular. */
export function morning(p, W, H, { u }) {
  const next = seeded(11), s = Math.min(H / 300, W / 520), sx = W * 0.66, sy = H * 0.52, r = 40 * s, back = ridge(W, H, H * 0.6, H * 0.05, 4, next), mid = ridge(W, H, H * 0.7, H * 0.035, 3, next), front = ridge(W, H, H * 0.79, H * 0.02, 2, next)
  const sky = rays(sx, sy, r + 13 * s, Math.hypot(W, H), Math.round(66 + W / 18), 1.75 * s, next, { a0: 176, a1: 364, long: 38 * s })
  return block(p, W, H) + path(sky, p.fill('paper')) + circle(sx, sy, r, p.fill('accent')) + path(back.d, p.fill('ink')) + path(back.line, p.line('paper', 2.6 * s)) + path(field(back, W, H, mid.at(W / 2) + 10 * s, next, { rows: 6, long: 34 * s, wide: 1.1 * s, first: 7 * s, step: 5.4 * s }), p.fill('paper'))
    + path(mid.d, p.fill('paper')) + path(field(mid, W, H, H, next, { rows: 5, long: 46 * s, wide: 1.5 * s, first: 8 * s, step: 6.5 * s, skip: 0.2 }), p.fill('ink')) + path(front.d, p.fill('ink')) + path(furrows(front, W, H, sx, sy + 8 * s, 34, 5.4 * s, next), p.fill('paper'))
    + tree(p, W * 0.2, H * 0.84, 1.28 * s, next) + path(flock(W * 0.42, H * 0.2, 1.15 * s), p.line('ink', 5 * s)) + path(flock(W * 0.42, H * 0.2, 1.15 * s), p.fill('paper'))
}
function chapel(p, x, y, s) {
  const M = (d, tone) => path(d, p.fill(tone))
  // side of the nave, its roof, the tower with its cap, door and windows
  const roof = Array.from({ length: 15 }, (_, i) => cut(20 + i * 8.4, -62, 27 + i * 8.4 - (i > 12 ? 6 : 0), -33, 0.95)).join('')
  return group(path('M-24 0V-96L0 -150L24 -96V-64H140L154 -30H148V0Z', p.line('paper', 6)) + M('M-24 0V-96L0 -150L24 -96V-64H140L154 -30H148V0Z', 'ink') + M('M20 0V-30H146V0Z', 'paper') + M(roof, 'paper') + M('M-20 0V-90H20V0Z', 'paper') + M('M10 -90H20V0H10Z', 'ink') + M(Array.from({ length: 14 }, (_, i) => cut(10.5, -84 + i * 6, 19.6, -86 + i * 6, 0.8)).join(''), 'paper')
    + M(cut(-14, -100, -2, -136, 1.4) + cut(-5, -100, 0, -132, 1.1) + cut(5, -100, 2, -128, 0.9), 'paper') + M('M-7 0V-18a7 7 0 0 1 14 0V0Z', 'accent') + M('M-4.6 -48v-11a4.6 4.6 0 0 1 9.2 0v11ZM-5.6 -68v-9a5.6 5.6 0 0 1 11.2 0v9Z', 'ink') + M([40, 66, 92, 118].map((a) => `M${a} -7v-10a5 5 0 0 1 10 0v10Z`).join(''), 'ink')
    + path('M0 -150V-172M-7 -164H7', p.line('paper', 3.4)), `translate(${r1(x)} ${r1(y)}) scale(${r1(s * 100) / 100})`)
}
/** The same morning with a small church on the hill, for those who asked for a church. */
export function parish(p, W, H, { u }) {
  const next = seeded(23), s = Math.min(H / 300, W / 520), sx = W * 0.5, sy = H * 0.5, r = 0, back = ridge(W, H, H * 0.66, H * 0.03, 4, next), front = ridge(W, H, H * 0.76, H * 0.018, 2, next)
  const sky = rays(sx, sy, 62 * s, Math.hypot(W, H), Math.round(64 + W / 20), 1.75 * s, next, { a0: 170, a1: 370, long: 42 * s })
  return block(p, W, H) + path(sky, p.fill('paper')) + path(back.d, p.fill('ink')) + path(back.line, p.line('paper', 2.6 * s)) + path(field(back, W, H, H, next, { rows: 6, long: 36 * s, wide: 1.2 * s, first: 7 * s, step: 5.6 * s }), p.fill('paper'))
    + path(front.d, p.fill('ink')) + path(front.line, p.line('paper', 2.4 * s)) + path(furrows(front, W, H, W * 0.5, H * 0.42, 34, 5.2 * s, next), p.fill('paper'))
    + tree(p, W * 0.5 - 168 * s, H * 0.8, 0.98 * s, next, 1) + tree(p, W * 0.5 - 236 * s, H * 0.83, 0.72 * s, next, 1) + tree(p, W * 0.5 + 238 * s, H * 0.81, 0.9 * s, next, -1) + chapel(p, W * 0.5 - 52 * s, H * 0.79, 1.12 * s) + (W > 760 * s ? tree(p, W * 0.5 - 360 * s, H * 0.84, 1.05 * s, next, 1) + tree(p, W * 0.5 + 360 * s, H * 0.85, 1.1 * s, next, -1) : '')
}
/** Winter: an old wooden sled on a white slope, firs, falling snow. sledding false: the same slope with nobody's sled on it, and the moon. */
export function snow(p, W, H, _, sledding = true) {
  const next = seeded(5), s = Math.min(H / 300, W / 520), back = ridge(W, H, H * 0.52, H * 0.04, 4, next), slope = { at: (x) => H * (0.5 + 0.3 * (1 - Math.cos((Math.min(W, Math.max(0, x)) / W) * Math.PI)) / 2 + 0.06 * (x / W)) }
  const pts = Array.from({ length: 9 }, (_, i) => [(-0.05 + (1.1 * i) / 8) * W, slope.at((-0.05 + (1.1 * i) / 8) * W)]), hill = `${smooth(pts)}L${r1(W * 1.06)} ${r1(H + 4)}H${r1(-W * 0.06)}Z`
  let flakes = '', wind = ''
  for (const [x, y] of scatter(130, 0, 0, W, H * 0.62, next)) flakes += dot(x, y, (0.9 + next() * 2.3) * s)
  for (let i = 0; i < 26; i++) { const x = next() * W, y = H * (0.04 + next() * 0.4), l = (40 + next() * 60) * s; wind += cut(x, y, x + l, y + l * 0.13, 1.1 * s, 4 * s) }
  const sledAt = W * 0.6, a = (Math.atan2(slope.at(sledAt + 30) - slope.at(sledAt - 30), 60) * 180) / Math.PI
  // the sled from its side: a runner that curls up in front, three struts, the seat, its rope
  const sled = group(path('M-92 0C-60 5 62 5 88 -2C112 -9 116 -38 96 -46C84 -50 76 -38 85 -32', p.line('ink', 8)) + path('M-92 0C-60 5 62 5 88 -2C112 -9 116 -38 96 -46C84 -50 76 -38 85 -32', p.line('paper', 1.6)) + path('M-58 -1L-52 -40M4 2L4 -40M56 -1L52 -40', p.line('ink', 8)) + rect(-82, -52, 158, 14, p.fill('accent'), 3) + path(cut(-74, -47, -8, -47, 1.3) + cut(0, -47, 66, -47, 1.3) + cut(-60, -42.5, 40, -42.5, 1.1), p.fill('paper')) + path('M94 -44C120 -52 136 -36 152 -52C162 -62 176 -58 182 -48', p.line('ink', 3)), `translate(${r1(sledAt)} ${r1(slope.at(sledAt) + 26 * s)}) rotate(${r1(a)}) scale(${r1(s * 128) / 100})`)
  const shade = field(slope, W, H, H, next, { rows: 8, long: 64 * s, wide: 1.5 * s, first: 20 * s, step: 12 * s, skip: 0.42 }), tracks = [30, 44].map((o) => cut(-10, slope.at(0) + o * s * 0.7, sledAt - 90 * s, slope.at(sledAt - 90 * s) + o * s, 1.9 * s)).join('')
  const moon = sledding ? '' : circle(W * 0.6, H * 0.24, 36 * s, p.fill('accent')), wood = sledding ? sled : [[0.4, 0.5], [0.47, 0.66], [0.66, 0.6]].map(([x, k]) => fir(p, W * x, slope.at(W * x) + 12 * s * k, k * s, next)).join('')
  return block(p, W, H) + moon + path(flakes + wind, p.fill('paper')) + path(back.d, p.fill('ink')) + path(back.line, p.line('paper', 2.2 * s)) + path(field(back, W, H, H, next, { rows: 5, long: 32 * s, wide: 1.1 * s, first: 7 * s, step: 6 * s }), p.fill('paper'))
    + [[0.86, 0.94, 1.1], [0.94, 0.98, 1.45], [0.77, 0.9, 0.8]].map(([x, , k]) => fir(p, W * x, slope.at(W * x) + 5 * s, k * s, next)).join('') + path(hill, p.fill('paper')) + path(shade + (sledding ? tracks : ''), p.fill('ink')) + [[0.07, 1.55], [0.17, 1.15], [0.26, 0.78]].map(([x, k]) => fir(p, W * x, slope.at(W * x) + 14 * s * k, k * s, next)).join('') + wood
}
/** One candle and its light: for sad news, a quiet season, an evening. */
export function candle(p, W, H, { u }) {
  const next = seeded(31), s = Math.min(H / 300, W / 420), x = W * 0.5, y = H * 0.4, top = y + 24 * s
  const light = rays(x, y, 50 * s, Math.hypot(W, H) * 0.7, Math.round(70 + W / 16), 1.8 * s, next, { a0: 0, a1: 360, long: 25 * s, until: (a, b) => b < H * 0.84 && !(Math.abs(a - x) < 40 * s && b > y) })
  const flame = `M${r1(x)} ${r1(y - 40 * s)}C${r1(x + 7 * s)} ${r1(y - 22 * s)} ${r1(x + 20 * s)} ${r1(y - 10 * s)} ${r1(x + 16 * s)} ${r1(y + 5 * s)}C${r1(x + 12 * s)} ${r1(y + 18 * s)} ${r1(x - 12 * s)} ${r1(y + 18 * s)} ${r1(x - 16 * s)} ${r1(y + 5 * s)}C${r1(x - 20 * s)} ${r1(y - 10 * s)} ${r1(x - 6 * s)} ${r1(y - 20 * s)} ${r1(x)} ${r1(y - 40 * s)}Z`
  const wall = Array.from({ length: 5 }, (_, i) => cut(x + (6 + i * 4.4) * s, top + 12 * s, x + (6 + i * 4.4) * s, H * 0.83, 1 * s)).join('')
  const table = Array.from({ length: 5 }, (_, r) => Array.from({ length: 12 }, (_, i) => { const l = W * (0.06 + next() * 0.09), a = (i + next()) * (W / 11) - 20; return cut(a, H * (0.9 + r * 0.026), a + l, H * (0.9 + r * 0.026), 1.2 * s) }).join('')).join('')
  return block(p, W, H) + path(light, p.fill('paper')) + rect(0, H * 0.865, W, H * 0.14, p.fill('ink')) + rect(0, H * 0.865, W, 3 * s, p.fill('paper')) + path(table, p.fill('paper'))
    + rect(x - 30 * s, top, 60 * s, H * 0.85 - top, p.fill('paper'), 5 * s) + path(wall, p.fill('ink')) + path(`M${r1(x)} ${r1(top + 3 * s)}V${r1(top - 14 * s)}`, p.line('paper', 3.4 * s)) + path(flame, p.fill('accent')) + path(cut(x - 2 * s, y - 16 * s, x - 2 * s, y + 9 * s, 5 * s), p.fill('paper'))
    + oval(x, H * 0.85, 62 * s, 9 * s, p.fill('paper')) + oval(x, H * 0.846, 50 * s, 5.4 * s, p.fill('ink')) + rect(x - 30 * s, H * 0.8, 60 * s, H * 0.045, p.fill('paper'))
}
export const LINO = { morning: [morning, 'A linocut of a low sun over ploughed fields with a tree and birds'], parish: [parish, 'A linocut of a small church on a hill between trees, light behind it'], snow: [snow, 'A linocut of a wooden sled on a snowy slope between firs'], firs: [(p, W, H, more) => snow(p, W, H, more, false), 'A linocut of firs on a snowy slope under the moon'], candle: [candle, 'A linocut of a lit candle and its rays'] }
/** The block with its own edge, so a white foreground still ends where the block does. */
export const linocut = (name, o) => scenic((p, W, H, more) => LINO[name][0](p, W, H, more) + rect(1.5, 1.5, W - 3, H - 3, p.line('ink', 3)), LINO[name][1], o)

/** One of our drawn things as a small linocut: white on the block, a halo of cuts round it, one color. */
export const linoThing = (id, name) => (x, y, w, h, c) => {
  const one = THINGS[name]; if (!one) throw new Error(`no drawing called ${name}`)
  const p = brushes(c.color), next = seeded([...name].reduce((s, ch) => s * 31 + ch.charCodeAt(0), 7) % 9973), k = Math.min((w * 0.6) / one.w, (h * 0.6) / one.h), long = Math.min(w, h)
  const hexes = { A: 'paper', B: 'accent', C: 'paper', L: 'accent', D: 'ink', K: 'paper', W: 'paper', F: 'accent', P: 'ink' }, second = { A: 'hill3', B: 'accent', C: 'hill3', L: 'accent', D: 'ink', K: 'hill3', W: 'paper', F: 'accent', P: 'ink' }
  const clear = legible(one, hexes, (n) => c.color[n], c.color.ink, ['paper', 'accent', 'hill3']), marks = one.marks.replace(/\b(fill|stroke)="([PABLCDKWF])([+-]?)"/g, (_, key, l, t) => { const n = clear(l, t === '-' ? second[l] : hexes[l]); return `${key}="${c.color[n]}" data-sb-token-${key}="${n}"` })
  const halo = rays(w / 2, h / 2, 0, Math.hypot(w, h) / 2, 54, 0.9 * c.u, next, { long: long * 0.1, until: (a, b) => { const q = Math.hypot((a - w / 2) / (one.w * k * 0.5 + long * 0.1), (b - h / 2) / (one.h * k * 0.5 + long * 0.1)); return q > 1 && a > 5 && b > 5 && a < w - 5 && b < h - 5 } })
  // (on a square tile one or two strokes are left of it, and look like a slip of the knife)
  return art(id, 'Picture', [x, y, w, h], [0, 0, w, h], rect(0, 0, w, h, p.fill('ink')) + ((halo.match(/M/g) ?? []).length > 11 ? path(halo, p.fill('paper')) : '') + `<g transform="translate(${r1((w - one.w * k) / 2)} ${r1((h - one.h * k) / 2)}) scale(${k.toFixed(4)})">${marks}</g>`, one.says, c)
}
