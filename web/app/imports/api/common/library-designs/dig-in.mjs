// A community garden with beds to give away: the page is cut through the ground, and the words are planted in it beside
// one enormous carrot.
import { SHAPES, brushes, circle, describe, drawing, group, oval, page, path, plain, r1, rect, seeded, smooth, words } from './kit.mjs'

const C = Object.freeze({
  dawn: '#ffb8a1', sun: '#ffd9b0', soil: '#33161f', crumb: '#54303a', stone: '#8a6a70', pale: '#b89a9c', cream: '#ffeede',
  carrot: '#ff7a1a', shade: '#d9500c', light: '#ffa552', leaf: '#2f8f4e', dark: '#17603a', lime: '#8fcf5a',
  beet: '#c2185b', plum: '#8c0f43', blush: '#ff8fb0', radish: '#f0325a', worm: '#f58f86',
  spud: '#d59a55', peel: '#f0c587', eye: '#8f5a2a',
})
const { fill, line } = brushes(C)
const HEAD = 'Anton'
const TEXT = 'Courier Prime'
// kit's words() with the typewriter face, whose ascent (0.784) it has no row for: hung from the top by the same rule.
const typed = (id, { y, size, style = {}, ...more }) => words(id, { ...more, size, y: y + 0.2 * 0.784 * size, font: TEXT, valign: 'middle', style: { textYAlign: 'top', ...style } })

/** One feathery carrot leaf from (x, y): a stem `long` at `lean` degrees off upright, narrow leaflets down both sides, all one shape. */
function frond(x, y, long, lean, paint, s) {
  const n = 13
  const rad = Math.PI / 180
  const bend = lean * 0.012
  const at = (t) => [bend * long * t * t * 0.9, -long * t]
  // a leaflet of length l from (px, py), turned `deg` clockwise from straight up
  const leaflet = (px, py, deg, l) => {
    const [c, z] = [Math.cos(deg * rad), Math.sin(deg * rad)]
    const q = (u, v) => `${Math.round(px + u * c - v * z)} ${Math.round(py + u * z + v * c)}`
    return `M${q(0, 0)}C${q(-l * 0.19, -l * 0.35)} ${q(-l * 0.15, -l)} ${q(0, -l)}C${q(l * 0.15, -l)} ${q(l * 0.19, -l * 0.35)} ${q(0, 0)}Z`
  }
  let d = ''
  for (let i = 3; i <= n; i++) {
    const t = i / n
    const [px, py] = at(t)
    const size = long * 0.215 * Math.sin(Math.min(1, t * 0.8 + 0.1) * Math.PI) ** 0.8 + 6 * s
    for (const side of [-1, 1]) {
      const turn = side * (62 - 30 * t) + lean * t * 0.6
      const [bx, by] = [px + Math.sin(turn * rad) * size * 0.3, py - Math.cos(turn * rad) * size * 0.3]
      d += leaflet(px, py, turn, size) + leaflet(bx, by, turn - 26, size * 0.62) + leaflet(bx, by, turn + 26, size * 0.62)
    }
  }
  const [tx, ty] = at(1)
  const m = path(d, fill(paint)) + oval(tx + lean * 0.12 * s, ty - 10 * s, 8 * s, 22 * s, fill(paint), lean * 0.7) + path(smooth([0, 0.33, 0.66, 1].map(at)), line(paint, 9 * s))
  return group(m, `translate(${r1(x)} ${r1(y)}) rotate(${r1(lean * 0.45)})`)
}

/** The carrot: its shoulders at (x, y), half `half` wide, running `long` down. Its leaves stand `up` high. */
function carrot(x, y, half, long, up) {
  const s = half / 130
  const wave = (t) => Math.sin(t * 9) * half * 0.025
  const wide = (t) => half * (1 - t) ** 0.62 * (1 + 0.05 * Math.sin(t * 15))
  const T = Array.from({ length: 15 }, (_, i) => 0.03 + (i / 14) * 0.95)
  const left = T.map((t) => [x - wide(t) + wave(t), y + long * t])
  const right = T.map((t) => [x + wide(t) + wave(t), y + long * t]).reverse()
  const tip = [x + half * 0.1, y + long]
  const d = smooth([[x - half * 0.62, y - half * 0.13], ...left, tip, ...right, [x + half * 0.62, y - half * 0.13]], true)
  let m = `<clipPath id="root"><path d="${d}"/></clipPath>`
  let leaves = ''
  for (const [lean, k, paint] of [[-46, 0.78, 'dark'], [44, 0.8, 'dark'], [-24, 0.95, 'dark'], [25, 0.92, 'leaf'], [-34, 0.7, 'leaf'], [4, 1, 'dark'], [-9, 0.86, 'leaf'], [13, 0.74, 'lime'], [-20, 0.58, 'lime']]) leaves += frond(x + lean * 0.5 * s, y - half * 0.06, up * k, lean, paint, s)
  m += leaves
  m += path(d, fill('carrot'))
  let on = path(smooth([...T.map((t) => [x + wide(t) * 0.42 + wave(t), y + long * t]), [x + half * 0.1, y + long]]) + `L${r1(x + half * 1.3)} ${r1(y + long)}L${r1(x + half * 1.3)} ${r1(y - half * 0.3)}L${r1(x + half * 0.4)} ${r1(y - half * 0.3)}Z`, fill('shade'))
  on += path(smooth(T.slice(1, 9).map((t) => [x - wide(t) * 0.66 + wave(t), y + long * t])), line('light', 17 * s))
  // its rings: short lines round it, from one side or the other
  const next = seeded(8)
  for (let i = 0; i < 15; i++) {
    const t = 0.06 + i * 0.058
    const w = wide(t)
    const from = i % 3 === 1 ? 1 : -1
    const reach = w * (0.5 + next() * 0.6)
    const [ax, ay] = [x + wave(t) + from * w * 1.02, y + long * t]
    on += path(`M${r1(ax)} ${r1(ay)}Q${r1(ax - from * reach * 0.5)} ${r1(ay + 13 * s)} ${r1(ax - from * reach)} ${r1(ay + 11 * s)}`, line(from > 0 ? 'soil' : 'shade', 5.5 * s, from > 0 ? 0.35 : 0.9))
  }
  on += oval(x, y - half * 0.1, half * 0.62, half * 0.17, fill('shade'))
  m += group(on, '', ' clip-path="url(#root)"')
  // the thin end of the root and a few hairs
  m += path(`M${r1(tip[0])} ${r1(tip[1] - 14 * s)}q${r1(6 * s)} ${r1(26 * s)} ${r1(-5 * s)} ${r1(52 * s)}`, line('shade', 6 * s))
  for (const [t, side, l] of [[0.34, -1, 46], [0.52, 1, 54], [0.68, -1, 40], [0.8, 1, 34]]) m += path(`M${r1(x + side * wide(t) * 0.96 + wave(t))} ${r1(y + long * t)}q${r1(side * l * 0.6 * s)} ${r1(4 * s)} ${r1(side * l * s)} ${r1(20 * s)}`, line('shade', 4 * s))
  return m
}

/** A broad leaf on a colored stem, from (0, 0) up: beets, radishes. */
const broad = (long, lean, wide, paint, vein) => group(path(`M0 0Q${r1(-wide * 0.12)} ${r1(-long * 0.3)} 0 ${r1(-long * 0.55)}`, line(vein, wide * 0.16)) + path(`M0 ${r1(-long * 0.36)}C${r1(-wide * 0.95)} ${r1(-long * 0.44)} ${r1(-wide * 0.7)} ${r1(-long * 0.94)} 0 ${r1(-long)}C${r1(wide * 0.7)} ${r1(-long * 0.94)} ${r1(wide * 0.95)} ${r1(-long * 0.44)} 0 ${r1(-long * 0.36)}Z`, fill(paint)) + path(`M0 ${r1(-long * 0.3)}L0 ${r1(-long * 0.88)}M0 ${r1(-long * 0.52)}L${r1(-wide * 0.36)} ${r1(-long * 0.66)}M0 ${r1(-long * 0.52)}L${r1(wide * 0.36)} ${r1(-long * 0.66)}M0 ${r1(-long * 0.68)}L${r1(-wide * 0.28)} ${r1(-long * 0.8)}M0 ${r1(-long * 0.68)}L${r1(wide * 0.28)} ${r1(-long * 0.8)}`, line(vein, wide * 0.07)), `rotate(${lean})`)

/** A beet with its leaves, its crown at (x, y). */
const beet = (x, y, s) => group(
  broad(190, -30, 78, 'dark', 'beet') + broad(196, 28, 80, 'dark', 'beet') + broad(230, -3, 92, 'leaf', 'blush')
  + path('M0 -8C46 -14 88 22 86 74C84 124 36 142 12 166C6 190 8 214 0 236C-6 214 -6 190 -12 166C-36 142 -84 124 -86 74C-88 22 -46 -14 0 -8Z', fill('beet'))
  + path('M22 -6C58 -2 87 28 86 74C84 124 36 142 12 166C8 184 8 210 0 236C2 180 44 130 50 78C54 38 40 10 22 -6Z', fill('plum')) + path('M-62 48Q-58 22 -34 12', line('blush', 9)) + path('M-68 104Q-50 120 -28 124M58 128Q42 138 26 142', line('plum', 5)),
  `translate(${r1(x)} ${r1(y)}) scale(${s})`)
/** A radish with its leaves. */
const radish = (x, y, s, turn = 0) => group(
  broad(120, -26, 44, 'leaf', 'lime') + broad(126, 24, 46, 'leaf', 'lime') + broad(146, 0, 50, 'lime', 'leaf')
  + path('M0 -4C32 -8 50 16 46 44C42 74 14 86 6 104C4 122 4 136 -2 152C-6 136 -4 120 -8 104C-16 86 -44 74 -47 44C-50 16 -32 -8 0 -4Z', fill('radish')) + path('M-30 73C-20 86 -10 92 -8 104C-4 120 -6 136 -2 152C4 136 4 122 6 104C10 92 22 84 31 72C10 80 -10 80 -30 73Z', fill('cream')) + path('M-31 30Q-28 14 -14 9', line('cream', 7)),
  `translate(${r1(x)} ${r1(y)}) rotate(${turn}) scale(${s})`)
/** Potatoes, loose in the soil. */
const potatoes = (x, y, s) => group([[-52, 24, 44, 32, -18], [66, 14, 40, 30, 14], [16, 76, 48, 34, 6]].map(([px, py, rx, ry, t]) => oval(px, py, rx, ry, fill('spud'), t) + oval(px - 9, py - 9, rx * 0.56, ry * 0.4, fill('peel'), t) + path(`M${px + 10} ${py + 8}q7 6 14 -1M${px - 20} ${py + 13}q6 6 12 1M${px - 2} ${py - 9}q5 4 10 0`, line('eye', 3))).join(''), `translate(${r1(x)} ${r1(y)}) scale(${s})`)
/** A worm on its way. */
const worm = (x, y, s, turn = 0) => group(path('M-92 14C-70 -34 -44 -34 -22 4C-2 36 24 34 42 0C56 -24 78 -22 92 -6', line('worm', 24)) + path('M-40 -20L-29 -9M12 14L18 29M27 6L37 17', line('beet', 4, 0.6)) + circle(90, -10, 3, fill('soil')) + path('M84 0Q90 6 96 2', line('soil', 3)), `translate(${r1(x)} ${r1(y)}) rotate(${turn}) scale(${s})`)
const pebble = (x, y, s, k) => path(['M-30 6C-32 -16 -8 -24 12 -20C32 -16 36 4 24 16C8 26 -26 24 -30 6Z', 'M-22 10C-28 -8 -6 -20 8 -14C26 -8 24 12 8 16C-4 20 -18 20 -22 10Z', 'M-36 2C-30 -18 4 -16 24 -10C40 -4 34 14 14 16C-10 18 -40 16 -36 2Z'][k % 3], fill(k % 2 ? 'stone' : 'crumb'), ` transform="translate(${r1(x)} ${r1(y)}) rotate(${(k * 47) % 60 - 30}) scale(${s})"`)
/** Stones and crumbs through the soil, off the areas in `keep`. */
function ground(x, y, w, h, count, seed, keep = []) {
  const next = seeded(seed)
  let m = ''
  for (let i = 0; i < count; i++) {
    const [px, py, k] = [x + next() * w, y + next() * h, next()]
    if (keep.some(([a, b, c, d]) => px > a - 40 && px < a + c + 40 && py > b - 30 && py < b + d + 30)) continue
    m += i % 4 ? oval(px, py, 4 + k * 6, 3 + k * 4, fill('crumb'), k * 90) : pebble(px, py, 0.5 + k * 0.7, i / 4)
  }
  return m
}
/** The first shoots of something else, in a row. */
const shoots = (x, y, count, gap, s) => Array.from({ length: count }, (_, i) => group(path('M0 0V-34', line('dark', 6)) + path('M0 -30C-34 -30 -36 -58 -30 -66C-8 -64 0 -50 0 -30Z', fill('leaf')) + path('M0 -30C30 -28 36 -50 32 -60C10 -60 0 -48 0 -30Z', fill('dark')), `translate(${r1(x + i * gap)} ${r1(y)}) scale(${r1(s * (i % 2 ? 1 : 1.2) * 100) / 100})`)).join('')
const dig = (at) => words('dig', { text: 'Dig\nin.', font: HEAD, color: C.cream, caps: true, tall: 1, role: 'title', ...at })
const who = (at) => typed('who', { text: 'Olive Street\nCommunity Garden', weight: 700, color: C.soil, tall: 1.15, role: 'kicker', ...at })
const beds = (at) => typed('beds', { text: 'Six empty beds.', weight: 700, color: C.sun, tall: 1.2, ...at })
const when = (at) => typed('when', { text: 'Saturdays at nine.\nWe have the tools.', color: C.cream, tall: 1.25, ...at })

function post() {
  const { width: W, height: H } = SHAPES.post
  const g = 340
  return [
    page(SHAPES.post, C.dawn),
    plain('soil', { x: 0, y: g, w: W, h: H - g, fill: C.soil }),
    drawing('ground', { x: 0, y: g, w: W, h: H - g, marks: ground(10, g + 30, W - 20, H - g - 50, 150, 5, [[0, g, 660, 260], [50, 520, 600, 800], [660, g, 420, 900]]) + pebble(1040, 640, 0.9, 1) + pebble(1010, 1010, 0.7, 2) + worm(965, 1226, 0.8, -8), palette: C, says: 'Stones and a worm in the soil' }),
    drawing('row', { x: 0, y: 110, w: 660, h: 470, marks: beet(148, g + 6, 0.8) + radish(312, g + 4, 0.9, -4) + radish(414, g + 6, 0.76, 5) + beet(548, g + 4, 0.62), palette: C, says: 'Beets and radishes growing in a row' }),
    drawing('carrot', { x: 530, y: 0, w: 550, h: 1330, marks: carrot(814, g + 12, 150, 890, 268), palette: C, says: 'An enormous carrot' }),
    who({ x: 50, y: 52, w: 570, h: 106, size: 34 }),
    dig({ x: 48, y: 501.5, w: 511, h: 644, valign: 'middle', size: 250 }),
    beds({ x: 50, y: 1124, w: 730, h: 62, size: 36 }),
    when({ x: 50, y: 1180, w: 730, h: 112, size: 36 }),
  ]
}
function story() {
  const { width: W, height: H } = SHAPES.story
  const g = 540
  return [
    page(SHAPES.story, C.dawn),
    plain('soil', { x: 0, y: g, w: W, h: H - g, fill: C.soil }),
    drawing('ground', { x: 0, y: g, w: W, h: H - g, marks: ground(10, g + 30, W - 20, H - g - 50, 190, 5, [[50, 560, 600, 700], [660, g, 420, 1300], [40, 1300, 600, 500]]) + pebble(1030, 1010, 1, 1) + potatoes(230, 1480, 1.35) + worm(460, 1740, 1.15, -10) + worm(972, 1690, 0.72, 20), palette: C, says: 'Potatoes, stones and worms in the soil' }),
    drawing('row', { x: 0, y: 430, w: 540, h: 120, marks: shoots(84, g + 6, 5, 94, 1.1), palette: C, says: 'A row of new shoots' }),
    drawing('carrot', { x: 500, y: 80, w: 580, h: 1810, marks: carrot(806, g + 14, 168, 1240, 290), palette: C, says: 'An enormous carrot' }),
    who({ x: 50, y: 267.3, w: 553, h: 89, valign: 'top', size: 34 }),
    dig({ x: 48, y: 522, w: 476, h: 598, valign: 'middle', size: 232 }),
    beds({ x: 50, y: 1080, w: 640, h: 62, size: 35 }),
    when({ x: 50, y: 1134, w: 640, h: 110, size: 35 }),
  ]
}
function wide() {
  const { width: W, height: H } = SHAPES.wide
  const g = 330
  return [
    page(SHAPES.wide, C.dawn),
    plain('soil', { x: 0, y: g, w: W, h: H - g, fill: C.soil }),
    drawing('ground', { x: 0, y: g, w: W, h: H - g, marks: ground(10, g + 30, W - 20, H - g - 50, 190, 5, [[50, 480, 1360, 600], [560, g, 840, 240], [1480, g, 320, 700]]) + worm(1400, 830, 1, -10), palette: C, says: 'Stones and a worm in the soil' }),
    drawing('row', { x: 560, y: 60, w: 830, h: 520, marks: beet(690, g + 6, 0.76) + radish(872, g + 4, 0.92, -4) + radish(1010, g + 6, 0.78, 5) + beet(1160, g + 4, 0.7) + radish(1308, g + 5, 0.86, -3), palette: C, says: 'Beets and radishes growing in a row' }),
    drawing('carrot', { x: 1380, y: 0, w: W - 1380, h: 1070, marks: carrot(1650, g + 14, 150, 640, 268), palette: C, says: 'An enormous carrot' }),
    who({ x: 70, y: 62.9, w: 711, h: 113, valign: 'top', size: 44 }),
    dig({ x: 68, y: 452, w: 1238, h: 482, valign: 'top', size: 310, text: 'Dig in.' }),
    beds({ x: 70, y: 912.9, w: 417, h: 140, valign: 'top', size: 44 }),
    when({ x: 620, y: 913.8, w: 798, h: 117, valign: 'top', size: 44 }),
  ]
}

export default Object.freeze({
  slug: 'design-dig-in', title: 'Community garden',
  summary: 'A garden looking for new growers as a post, a story and a wide picture: words planted beside an enormous carrot.',
  description: describe('The words are text notes, the sky and the soil are plain colored notes, and the carrot, the row of vegetables and the worm are drawings you can move.'),
  synonyms: ['garden', 'community garden', 'volunteers', 'join us', 'growing', 'vegetables', 'neighbors'],
  pages: [{ shape: SHAPES.post, notes: post() }, { shape: SHAPES.story, notes: story() }, { shape: SHAPES.wide, notes: wide() }],
})
