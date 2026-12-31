// A book bound in cloth: a stamped frame, a plant climbing on each side, one thing in a round field over the title, all in foil. Our own drawings.
import { along, circle, cut, dot, group, leaf, oval, path, polar, r1, rect, scenic, seeded, smooth, taper, twig } from './pens.mjs'
import { contrast, mix } from '../lib/theme.mjs'
import { THINGS } from '../../things/index.mjs'
import { legible } from '../../things/paint.mjs'

/** A color that can be read on the cloth: more of the paper in it until it can. */
const read = (color, on, to, least) => { for (let k = 0; k < 1; k += 0.05) if (contrast(mix(color, to, k), on) >= least) return mix(color, to, k); return to }
export const foils = (c) => ({ cloth: c.main, weave: mix(c.main, '#ffffff', 0.07), weave2: mix(c.main, '#000000', 0.12), foil: read(mix(c.sun, c.paper, 0.12), c.main, c.paper, 5), foil2: mix(read(mix(c.sun, c.paper, 0.12), c.main, c.paper, 5), c.main, 0.3), second: read(mix(c.accent, c.paper, 0.14), c.main, c.paper, 2.6), pale: mix(c.paper, c.sun, 0.12) })
/** A plant that climbs one side: a stem in three soft bends, leaves in pairs, flowers or berries at the turns. */
function vine(p, H, kind) {
  const f = H / 1080, pts = [[60, 1010], [96, 860], [44, 690], [118, 520], [58, 350], [110, 200], [84, 96]].map(([x, y]) => [x * f, y * f]), next = seeded(kind.length + 4)
  const out = { stem: path(taper(pts, [7 * f, 5 * f, 2 * f]), p.fill('foil')) }
  const flower = (x, y, q, a) => Array.from({ length: 5 }, (_, i) => { const l = leaf(x, y, a + i * 72, q, q * 0.42, { bend: 0, fat: 0.66 }); return path(l.all, p.fill('second')) + path(l.rib, p.line('cloth', 1.6 * f)) }).join('') + circle(x, y, q * 0.24, p.fill('foil')) + circle(x, y, q * 0.1, p.fill('cloth'))
  const berry = (x, y, q) => circle(x, y, q, p.fill('second')) + circle(x - q * 0.3, y - q * 0.3, q * 0.25, p.fill('pale'))
  const at = along(pts, 100); let marks = ''
  const side = (i, s, l, w, a0) => { const [x, y, nx, ny] = at[i], a = (Math.atan2(-nx, ny) * 180) / Math.PI + s * a0, one = leaf(x, y, a, l * f, w * f, { bend: -0.12 * s, fat: 0.4 }); marks += path(one.up, p.fill('foil')) + path(one.down, p.fill('foil2')) + path(one.rib, p.line('cloth', 1.8 * f)) }
  if (kind === 'fern') for (let i = 6; i < 98; i += 5) { const t = i / 100, l = 92 - t * 40; side(i, 1, l, 15, 50); side(i + 2, -1, l, 15, 50) }
  else for (let i = 8; i < 96; i += 11) { const l = 104 - (i / 100) * 34; side(i, i % 2 ? 1 : -1, l, 27, 46); side(Math.min(99, i + 4), i % 2 ? -1 : 1, l * 0.8, 21, 52) }
  const spots = kind === 'fern' ? [] : [[20, 1], [43, -1], [64, 1], [84, -1]]
  for (const [i, s] of spots) { const [x, y, nx, ny] = at[i], a = (Math.atan2(-nx, ny) * 180) / Math.PI + s * 68, [ex, ey] = polar(x, y, a, 88 * f); marks += path(taper([[x, y], [(x + ex) / 2, (y + ey) / 2 - 10 * f], [ex, ey]], [3.4 * f, 2 * f]), p.fill('foil')); if (kind === 'flowers') marks += flower(ex, ey, 40 * f, a); else for (const [q, l] of [[-26, 24], [10, 32], [48, 22]]) { const [bx, by] = polar(ex, ey, a + q, l * f); marks += path(cut(ex, ey, bx, by, 1.6 * f), p.fill('foil')) + berry(bx, by, 12.5 * f) } }
  const [tx, ty] = pts.at(-1), tip = leaf(tx, ty, -74, 62 * f, 17 * f, { bend: 0.05 })
  marks += path(tip.up, p.fill('foil')) + path(tip.down, p.fill('foil2'))
  if (kind === 'flowers') marks += flower(tx + 14 * f, ty - 16 * f, 34 * f, 20)
  return out.stem + marks
}
/** The night on both sides: stars at threads of different lengths. */
const nightSide = (p, H) => { const f = H / 1080, star = (x, y, q, n = 8) => path(Array.from({ length: n }, (_, i) => cut(...polar(x, y, (i * 360) / n, 0), ...polar(x, y, (i * 360) / n, i % 2 ? q * 0.5 : q), q * 0.16)).join(''), p.fill('foil')), rows = [[34, 430, 34], [92, 250, 24], [150, 590, 40], [206, 170, 22]]; return rows.map(([x, y, q]) => path(`M${r1(x * f)} ${r1(60 * f)}V${r1((y - q) * f)}`, p.line('foil2', 2.4 * f)) + star(x * f, y * f, q * f) + circle(x * f, y * f, q * f * 0.2, p.fill('second'))).join('') + path(Array.from({ length: 30 }, (_, i) => { const n = seeded(i + 3); n(); return dot((10 + n() * 220) * f, (640 + n() * 330) * f, (2 + n() * 3) * f) }).join(''), p.fill('foil')) }
/** Waves in scales at the foot: the sea. */
function scales(p, W, H, x0, x1, y1) { const f = H / 1080, q = 62 * f, n = Math.round((x1 - x0) / (2 * q)), s = (x1 - x0) / (2 * n); let d = ''; for (let row = 2; row >= 0; row--) { const y = y1 - row * s * 0.62; for (let i = 0; i < n + (row % 2); i++) { const x = x0 + s * (2 * i + (row % 2 ? 0 : 1)); d += `<g transform="translate(${r1(x)} ${r1(y)})">${circle(0, 0, s, p.fill('cloth')) + [1, 0.72, 0.44].map((k, j) => circle(0, 0, s * k - 3 * f, p.line(j === 1 ? 'second' : 'foil', (j ? 3 : 4.4) * f))).join('')}</g>` } } return d }
function cloth(p, W, H, { scene = 'leaves', thing = null, top = 0.27, id = 'b' } = {}) {
  const f = H / 1080, e = 44 * f, g = 60 * f, cx = W / 2, cy = H * top, q = 116 * f, one = THINGS[thing]
  const weave = `<defs><pattern id="${id}w" width="7" height="7" patternUnits="userSpaceOnUse">${path('M0 1.6H7M0 5.1H7', p.line('weave', 1)) + path('M1.6 0V7M5.1 0V7', p.line('weave2', 1))}</pattern><clipPath id="${id}in"><rect x="${r1(g)}" y="${r1(g)}" width="${r1(W - 2 * g)}" height="${r1(H - 2 * g)}"/></clipPath></defs>`
  const frame = rect(e, e, W - 2 * e, H - 2 * e, p.line('foil', 7 * f)) + rect(g, g, W - 2 * g, H - 2 * g, p.line('foil', 2.2 * f))
  let sides = '', field = ''
  if (scene === 'leaves' || scene === 'flowers' || scene === 'fern') { const v = vine(p, H, scene === 'leaves' ? 'berries' : scene), sx = 92 * f; sides = `<g transform="translate(${r1(sx)} ${r1(80 * f)}) scale(0.93)">${v}</g><g transform="translate(${r1(W - sx)} ${r1(80 * f)}) scale(-0.93 0.93)">${v}</g>` }
  if (scene === 'stars') { const v = nightSide(p, H); sides = `<g transform="translate(${r1(92 * f)} 0)">${v}</g><g transform="translate(${r1(W - 92 * f)} 0) scale(-1 1)">${v}</g>` }
  if (scene === 'sea') sides = `<g clip-path="url(#${id}in)">${scales(p, W, H, g, W - g, H - g + 34 * f)}</g>`
  if (one) { // the thing in foil, on a round field with rays about it
    const k = Math.min((q * 1.38) / one.w, (q * 1.3) / one.h), ink = { A: 'cloth', B: 'second', C: 'pale', L: 'second', D: 'pale', K: 'cloth', W: 'cloth', F: 'second', P: 'pale', ...(one.white && { D: 'cloth' }) }, hexOf = (n) => p.fill(n).match(/#[0-9a-f]{6}/)[0], clear = legible(one, ink, hexOf, hexOf('foil'), ['second', 'cloth', 'weave2'])
    field = path(Array.from({ length: 48 }, (_, i) => { const [a, b] = polar(cx, cy, i * 7.5, q * 1.13), [c, d] = polar(cx, cy, i * 7.5, q * (i % 2 ? 1.27 : 1.42)); return cut(a, b, c, d, 2.8 * f) }).join(''), p.fill('foil')) + circle(cx, cy, q, p.fill('foil')) + circle(cx, cy, q * 0.93, p.line('cloth', 2 * f)) + `<g transform="translate(${r1(cx - (one.w * k) / 2)} ${r1(cy - (one.h * k) / 2)}) scale(${k.toFixed(4)})">${one.marks.replace(/\b(fill|stroke)="([PABLCDKWF])([+-]?)"/g, (_, key, l, t) => { const n = clear(l, t === '-' && l === 'A' ? 'weave2' : ink[l]); return `${key}="${hexOf(n)}" data-sb-token-${key}="${n}"` })}</g>`
  } else { const s = 40 * f; field = path(Array.from({ length: 16 }, (_, i) => cut(...polar(cx, cy, i * 22.5, s * 0.55), ...polar(cx, cy, i * 22.5, s * (i % 2 ? 1.2 : 1.9)), 4 * f)).join(''), p.fill('foil')) + circle(cx, cy, s * 0.3, p.fill('second')) }
  return weave + rect(0, 0, W, H, p.fill('cloth')) + `<rect width="${W}" height="${H}" fill="url(#${id}w)" opacity="0.6"/>` + sides + frame + field
}
const SAYS = { leaves: 'A stamped cloth binding with climbing leaves and berries', flowers: 'A stamped cloth binding with climbing flowers', fern: 'A stamped cloth binding with ferns', stars: 'A stamped cloth binding with stars on threads', sea: 'A stamped cloth binding with waves' }
export const binding = (scene, o) => scenic(cloth, SAYS[scene], { ...o, scene, more: foils })
