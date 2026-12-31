// Evenings: paper lanterns, strings of bulbs, a lamp over one drawn thing. Light is a few soft rings, never a filter. Our own drawings.
import { along, circle, cut, dot, fade, group, oval, path, polar, r1, rect, ridge, scatter, scenic, seeded, smooth } from './pens.mjs'
import { mix } from '../lib/theme.mjs'
import { THINGS } from '../../things/index.mjs'
import { legible } from '../../things/paint.mjs'

const light = (h) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); return (r * 0.3 + g * 0.59 + b * 0.11) / 255 }
/** The colors of an evening from anybody's colors: a dark ground whatever the paper is, light words, two warm lights. */
export function nights(c) {
  const dark = light(c.paper) < 0.4, ground = dark ? c.paper : mix(c.main, '#05070f', 0.45), warm = light(c.sun) > 0.45 ? c.sun : mix(c.sun, '#ffffff', 0.45), ink = mix('#fffaf0', warm, 0.06)
  return { ground, top: mix(ground, '#000000', 0.35), lift: mix(ground, warm, 0.14), rise: mix(ground, c.accent, 0.2), ink, soft: mix(ink, ground, 0.26), faint: mix(ink, ground, 0.62), warm, hot: mix(warm, '#ffffff', 0.6), ember: mix(c.accent, warm, 0.2), coal: mix(mix(c.accent, warm, 0.1), ground, 0.42), cord: mix(warm, ground, 0.5), black: mix(ground, '#000000', 0.55) }
}
const halo = (p, id, color, stops) => `<radialGradient id="${id}">${stops.map(([at, o]) => p.stop(color, at, o)).join('')}</radialGradient>`
/** A paper lantern hanging at x, y (its middle), r wide. tall: 0.8 flat, 1.25 long. */
function lantern(p, x, y, r, tall, tone, id, string = true) {
  const h = r * tall, ribs = [-0.78, -0.56, -0.32, -0.06, 0.2, 0.45, 0.68, 0.86].map((f) => { const w = Math.sqrt(Math.max(0, 1 - f * f)) * r, yy = y + f * h; return `M${r1(x - w)} ${r1(yy)}Q${r1(x)} ${r1(yy + h * 0.13)} ${r1(x + w)} ${r1(yy)}` }).join('')
  return (string ? path(`M${r1(x)} ${r1(y - h)}V-4`, p.line('cord', Math.max(0.8, r * 0.022))) : '') + `<circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(r * 2.5)}" fill="url(#${id}halo)"/>` + `<ellipse cx="${r1(x)}" cy="${r1(y)}" rx="${r1(r)}" ry="${r1(h)}" fill="url(#${id}${tone})"/>` + path(ribs, p.line('coal', r * 0.03, 0.45))
    + rect(x - r * 0.3, y - h * 1.045, r * 0.6, r * 0.13, p.fill('black'), r * 0.04) + rect(x - r * 0.24, y + h * 0.95, r * 0.48, r * 0.11, p.fill('black'), r * 0.04) + path(`M${r1(x)} ${r1(y + h * 1.03)}v${r1(r * 0.24)}`, p.line('ember', r * 0.035)) + path(cut(x - r * 0.05, y + h * 1.03 + r * 0.2, x - r * 0.09, y + h * 1.03 + r * 0.62, r * 0.05) + cut(x + r * 0.05, y + h * 1.03 + r * 0.2, x + r * 0.09, y + h * 1.03 + r * 0.62, r * 0.05) + cut(x, y + h * 1.03 + r * 0.2, x, y + h * 1.03 + r * 0.68, r * 0.05), p.fill('ember'))
}
const defs = (p, id) => `<defs>${halo(p, `${id}halo`, 'warm', [[0, 0.5], [0.3, 0.3], [0.6, 0.09], [1, 0]])}<radialGradient id="${id}a" cx="0.5" cy="0.58" r="0.62">${p.stop('hot', 0)}${p.stop('warm', 0.42)}${p.stop('ember', 1)}</radialGradient><radialGradient id="${id}b" cx="0.5" cy="0.58" r="0.62">${p.stop('hot', 0)}${p.stop('warm', 0.55)}${p.stop('ember', 1.0, 0.85)}</radialGradient><radialGradient id="${id}c" cx="0.5" cy="0.58" r="0.66">${p.stop('warm', 0)}${p.stop('ember', 0.55)}${p.stop('coal', 1)}</radialGradient></defs>`
const ground = (p, W, H, id) => fade(p, `${id}sky`, 0, 0, W, H, [['top', 0], ['ground', 0.45], ['rise', 1]])
/** Trees against the last light, at the foot. */
const treeline = (p, W, H, y, s, next) => { const crowns = (y0, big, step) => { let d = `M-20 ${H + 4}V${r1(y0)}`, x = -20; while (x < W + 40) { const w = (step + next() * step) * s, up = (big * (0.5 + next())) * s; d += `q${r1(w * 0.5)} ${r1(-up)} ${r1(w)} ${r1((next() - 0.5) * 5 * s)}`; x += w } return `${d}V${H + 4}Z` }; return path(crowns(y - 4 * s, 26, 34), p.fill('black', 0.3)) + path(crowns(y + 9 * s, 20, 22), p.fill('black', 0.6)) }

/** Lanterns at different distances, low at the sides and high over the words. top: how much of the height is theirs. */
export function lanterns(p, W, H, { id = 'n', top = 0.4 } = {}) {
  const next = seeded(42), s = Math.min(W / 816, (H * top) / 400) * 1.02, T = H * top
  const far = [[0.31, 0.2, 17], [0.42, 0.42, 13], [0.6, 0.16, 15], [0.695, 0.5, 14], [0.2, 0.68, 15], [0.8, 0.12, 14], [0.05, 0.16, 14], [0.955, 0.72, 15], [0.51, 0.1, 12]], near = [[0.115, 0.44, 60, 1.02, 'a'], [0.305, 0.63, 38, 1.2, 'c'], [0.47, 0.31, 54, 0.86, 'b'], [0.635, 0.66, 34, 1.02, 'a'], [0.775, 0.4, 66, 1.08, 'c'], [0.93, 0.27, 40, 0.9, 'a']]
  return defs(p, id) + ground(p, W, H, id) + path(scatter(44, 0, 0, W, T * 1.02, next).map(([x, y]) => dot(x, y, 0.7 + next() * 1.1)).join(''), p.fill('ink', 0.4)) + `<ellipse cx="${r1(W / 2)}" cy="${r1(T * 0.52)}" rx="${r1(W * 0.62)}" ry="${r1(T * 0.7)}" fill="url(#${id}halo)" fill-opacity="0.55"/>`
    + `<g opacity="0.62">${far.map(([x, y, r], i) => lantern(p, W * x, T * y, r * s, 0.95 + (i % 3) * 0.12, 'abc'[i % 3], id)).join('')}</g>` + near.map(([x, y, r, k, tone]) => lantern(p, W * x, T * y, r * s, k, tone, id)).join('') + treeline(p, W, H, H * 0.965, s, next)
}
/** Strings of bulbs crossing over the page. */
export function bulbs(p, W, H, { id = 'n', top = 0.4 } = {}) {
  const next = seeded(12), T = H * top, s = Math.min(W / 816, T / 400) * 1.02
  const lines = [[[-10, T * 0.12], [W * 0.3, T * 0.54], [W * 0.66, T * 0.44], [W + 10, T * 0.05], 17], [[-10, T * 0.5], [W * 0.34, T * 0.86], [W * 0.7, T * 0.82], [W + 10, T * 0.4], 15], [[W * 0.18, -10], [W * 0.38, T * 0.24], [W * 0.62, T * 0.22], [W * 0.84, -10], 9]]
  const one = ([x, y], i) => `<circle cx="${r1(x)}" cy="${r1(y + 21 * s)}" r="${r1(48 * s)}" fill="url(#${id}halo)"/>` + rect(x - 4.4 * s, y - 1 * s, 8.8 * s, 11 * s, p.fill('black'), 1.6 * s) + path(`M${r1(x - 4 * s)} ${r1(y + 9 * s)}C${r1(x - 5 * s)} ${r1(y + 15 * s)} ${r1(x - 12 * s)} ${r1(y + 17 * s)} ${r1(x - 12 * s)} ${r1(y + 26 * s)}A${r1(12 * s)} ${r1(12 * s)} 0 0 0 ${r1(x + 12 * s)} ${r1(y + 26 * s)}C${r1(x + 12 * s)} ${r1(y + 17 * s)} ${r1(x + 5 * s)} ${r1(y + 15 * s)} ${r1(x + 4 * s)} ${r1(y + 9 * s)}Z`, `fill="url(#${id}a)"`) + path(`M${r1(x - 4 * s)} ${r1(y + 27 * s)}q${r1(2 * s)} ${r1(-7 * s)} ${r1(4 * s)} 0t${r1(4 * s)} 0`, p.line('hot', 1.4 * s))
  return defs(p, id) + ground(p, W, H, id) + `<ellipse cx="${r1(W / 2)}" cy="${r1(T * 0.55)}" rx="${r1(W * 0.7)}" ry="${r1(T * 0.7)}" fill="url(#${id}halo)" fill-opacity="0.5"/>` + path(scatter(30, 0, 0, W, T, next).map(([x, y]) => dot(x, y, 0.7 + next())).join(''), p.fill('ink', 0.35))
    + lines.map(([a, b, c, d, n]) => { const pts = along([a, b, c, d], n), rope = smooth([a, b, c, d]); return path(rope, p.line('black', 2.6 * s)) + path(rope, p.line('cord', 1 * s)) + pts.slice(1, -1).filter(([, y]) => y > 6).map(one).join('') }).join('') + treeline(p, W, H, H * 0.965, s, next)
}
/** One lamp from above and, in its light, the thing the evening is about. */
export function lamp(p, W, H, { id = 'n', top = 0.4, thing = 'knight' } = {}) {
  const T = H * top, x = W / 2, one = THINGS[thing === 'piano' ? 'note' : thing] ?? THINGS.knight, s = Math.min(W / 816, T / 400), floor = T * 0.95, high = Math.min(T * 0.6, 270 * s), k = Math.min(high / one.h, (W * 0.44) / one.w), hang = Math.max(20 * s, floor - high * 1.2 - 40 * s), w = one.w * k
  const inks = { A: 'warm', B: 'ember', C: 'hot', L: 'hot', D: 'black', K: 'cord', W: 'ink', F: 'warm', P: 'ground' }, dark = { A: 'ember', B: 'coal', C: 'warm', L: 'warm', D: 'black', K: 'coal', W: 'soft', F: 'ember', P: 'ground' }, hexOf = (n) => p.fill(n).match(/#[0-9a-f]{6}/)[0]
  const lit = mix(hexOf('ground'), hexOf('warm'), 0.3), clear = legible(one, inks, hexOf, lit, ['hot', 'ink', 'warm', 'black'])
  const marks = one.marks.replace(/\b(fill|stroke)="([PABLCDKWF])([+-]?)"/g, (_, key, l, t) => { const n = clear(l, t === '-' ? dark[l] : inks[l]); return `${key}="${hexOf(n)}" data-sb-token-${key}="${n}"` })
  return defs(p, id) + ground(p, W, H, id) + `<defs><linearGradient id="${id}cone" x1="0" y1="0" x2="0" y2="1">${p.stop('warm', 0, 0.62)}${p.stop('warm', 1, 0.1)}</linearGradient></defs>` + path(`M${r1(x - 30 * s)} ${r1(hang)}H${r1(x + 30 * s)}L${r1(x + Math.max(w * 0.86, 190 * s))} ${r1(floor)}H${r1(x - Math.max(w * 0.86, 190 * s))}Z`, `fill="url(#${id}cone)"`) + `<ellipse cx="${r1(x)}" cy="${r1(floor)}" rx="${r1(Math.max(w * 0.86, 190 * s))}" ry="${r1(24 * s)}" ${p.fill('warm', 0.34)}/>` + `<ellipse cx="${r1(x)}" cy="${r1(floor + 2 * s)}" rx="${r1(w * 0.52)}" ry="${r1(9 * s)}" ${p.fill('black', 0.5)}/>`
    + `<g transform="translate(${r1(x - w / 2)} ${r1(floor - one.h * k)}) scale(${k.toFixed(4)})">${marks}</g>`
    + path(`M${r1(x)} -4V${r1(hang - 34 * s)}`, p.line('cord', 3 * s)) + `<circle cx="${r1(x)}" cy="${r1(hang + 3 * s)}" r="${r1(80 * s)}" fill="url(#${id}halo)"/>` + path(`M${r1(x - 9 * s)} ${r1(hang - 40 * s)}H${r1(x + 9 * s)}C${r1(x + 12 * s)} ${r1(hang - 24 * s)} ${r1(x + 46 * s)} ${r1(hang - 22 * s)} ${r1(x + 50 * s)} ${r1(hang)}H${r1(x - 50 * s)}C${r1(x - 46 * s)} ${r1(hang - 22 * s)} ${r1(x - 12 * s)} ${r1(hang - 24 * s)} ${r1(x - 9 * s)} ${r1(hang - 40 * s)}Z`, p.fill('ember')) + path(`M${r1(x + 9 * s)} ${r1(hang - 40 * s)}C${r1(x + 12 * s)} ${r1(hang - 24 * s)} ${r1(x + 46 * s)} ${r1(hang - 22 * s)} ${r1(x + 50 * s)} ${r1(hang)}H${r1(x + 20 * s)}C${r1(x + 18 * s)} ${r1(hang - 18 * s)} ${r1(x + 6 * s)} ${r1(hang - 24 * s)} ${r1(x + 2 * s)} ${r1(hang - 40 * s)}Z`, p.fill('coal')) + oval(x, hang + 1 * s, 17 * s, 8 * s, p.fill('hot'))
}
export const EVENINGS = { lanterns: [lanterns, 'Lit paper lanterns hanging in the evening'], bulbs: [bulbs, 'Strings of lit bulbs across an evening sky'], lamp: [lamp, null] }
export const evening = (name, o) => scenic(EVENINGS[name][0], EVENINGS[name][1] ?? `A lamp shining on: ${THINGS[o.thing]?.says ?? 'a chess knight'}`, { ...o, more: nights })
