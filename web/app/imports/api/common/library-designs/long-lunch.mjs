// A birthday: a long lunch seen from above. The words are served on the plate, and the table is set around them. Every
// dish is a note of its own, so the wine can go when the party is a child's.
import { SHAPES, brushes, circle, describe, drawing, group, oval, page, path, polar, r1, rect, seeded, smooth, saysParts, words } from './kit.mjs'

const C = Object.freeze({
  cloth: '#fbf7ec', green: '#4f9a6a', white: '#fffdf6', rim: '#e3d6ba', cobalt: '#1f4fa3', ink: '#17304f', lemon: '#ffd23c', pith: '#fff0a8', peel: '#f0a91c',
  leaf: '#2d7a4b', wine: '#8e1f3c', pink: '#ff9fae', coral: '#ee5a44', steel: '#c3ced4', shade: '#174a33', crust: '#d08a3c',
})
const { fill, line } = brushes(C)
const HEAD = 'Fraunces'
const TEXT = 'Lora'

/** Gingham: stripes both ways, darker where they cross. */
function gingham(x, y, w, h, cell) {
  let marks = ''
  for (let a = x - (x % (cell * 2)); a < x + w; a += cell * 2) marks += rect(a, y, cell, h, fill('green', 0.55))
  for (let b = y - (y % (cell * 2)); b < y + h; b += cell * 2) marks += rect(x, b, w, cell, fill('green', 0.55))
  return marks
}
const shadow = (marks, dx = 10, dy = 14) => group(marks, `translate(${dx} ${dy})`)
const DARK = `${fill('shade', 0.32)}`

/** A plate from above: r to its edge, a painted ring of leaves and lemons on the rim. */
function plate(x, y, r) {
  let marks = circle(x + r * 0.03, y + r * 0.05, r, DARK) + circle(x, y, r, fill('white')) + circle(x, y, r * 0.985, line('cobalt', r * 0.014))
  marks += circle(x, y, r * 0.838, line('rim', r * 0.012))
  const n = 30
  for (let i = 0; i < n; i++) {
    const a = (i * 360) / n
    if (i % 5 === 0) {
      const [lx, ly] = polar(x, y, a, r * 0.902)
      marks += oval(lx, ly, r * 0.056, r * 0.041, fill('lemon'), a + 90) + oval(lx, ly, r * 0.056, r * 0.041, line('cobalt', r * 0.007), a + 90)
      const [tx, ty] = polar(x, y, a - 4.6, r * 0.902)
      marks += circle(tx, ty, r * 0.007, fill('cobalt'))
    } else {
      const [px, py] = polar(x, y, a, r * 0.902)
      for (const side of [-1, 1]) { const [qx, qy] = polar(px, py, a + (side > 0 ? 52 : 128) - 0, r * 0.034 * 1); marks += oval(side > 0 ? qx : 2 * px - qx, side > 0 ? qy : 2 * py - qy, r * 0.034, r * 0.013, fill('cobalt'), a + (side > 0 ? 52 : 128)) }
    }
  }
  return marks
}

const leafAt = (x, y, long, angle, paint = 'leaf') => group(path(`M0 0Q${r1(long * 0.34)} ${r1(-long * 0.27)} ${r1(long)} 0Q${r1(long * 0.34)} ${r1(long * 0.27)} 0 0Z`, fill(paint)) + path(`M${r1(long * 0.08)} 0L${r1(long * 0.82)} 0`, line('pith', long * 0.018, 0.7)), `translate(${r1(x)} ${r1(y)}) rotate(${r1(angle)})`)
const lemonShape = 'M-100 0C-92 -8 -86 -16 -78 -30C-50 -74 40 -78 74 -32C84 -18 92 -8 106 0C92 8 84 18 74 32C40 78 -50 74 -78 30C-86 16 -92 8 -100 0Z'
function lemon(x, y, s, turn) {
  const leaves = leafAt(-88, -8, 92, 208) + leafAt(-86, -4, 78, 262)
  return shadow(group(path(lemonShape, DARK), `translate(${r1(x)} ${r1(y)}) rotate(${turn}) scale(${s})`)) + group(leaves + path(lemonShape, fill('lemon')) + path('M-70 26C-36 66 44 66 72 26C40 48 -36 50 -70 26Z', fill('peel')) + path('M-44 -40Q-10 -56 28 -46', line('pith', 9)), `translate(${r1(x)} ${r1(y)}) rotate(${turn}) scale(${s})`)
}
/** Half a lemon, cut side up. */
function half(x, y, r, turn = 0) {
  let marks = circle(x + r * 0.09, y + r * 0.13, r, DARK) + circle(x, y, r, fill('peel')) + circle(x, y, r * 0.94, fill('white'))
  for (let i = 0; i < 9; i++) {
    const a = turn + i * 40
    const [p0, p1, p2] = [polar(x, y, a + 20, r * 0.1), polar(x, y, a + 4, r * 0.8), polar(x, y, a + 36, r * 0.8)].map((p) => p.map(r1).join(' '))
    const outer = polar(x, y, a + 20, r * 0.96).map(r1).join(' ')
    marks += path(`M${p0}L${p1}Q${outer} ${p2}Z`, `fill="${C.lemon}" data-sb-token-fill="lemon" stroke="${C.lemon}" data-sb-token-stroke="lemon" stroke-width="${r1(r * 0.05)}" stroke-linejoin="round"`)
  }
  const [sx, sy] = polar(x, y, turn + 60, r * 0.44)
  return marks + oval(sx, sy, r * 0.075, r * 0.042, fill('white'), turn + 60)
}
/** A glass of wine from above. */
const glass = (x, y, r) => circle(x + r * 0.12, y + r * 0.18, r, DARK) + circle(x, y, r, fill('white', 0.5)) + circle(x, y, r * 0.98, line('white', r * 0.05)) + circle(x, y, r * 0.8, fill('wine')) + oval(x + r * 0.05, y + r * 0.09, r * 0.62, r * 0.56, fill('coral', 0.22))
  + path(`M${r1(x - r * 0.6)} ${r1(y - r * 0.16)}A${r1(r * 0.62)} ${r1(r * 0.62)} 0 0 1 ${r1(x - r * 0.08)} ${r1(y - r * 0.6)}`, line('white', r * 0.07, 0.8))

function fork(x, y, long, turn = 0) {
  const s = long / 520
  const shape = 'M-13 -92L-9 238Q0 262 9 238L13 -92Q36 -112 36 -152L36 -258Q31 -266 26 -258L23 -170L17 -170L15 -258Q10 -266 5 -258L3 -170L-3 -170L-5 -258Q-10 -266 -15 -258L-17 -170L-23 -170L-26 -258Q-31 -266 -36 -258L-36 -152Q-36 -112 -13 -92Z'
  const at = `translate(${r1(x)} ${r1(y)}) rotate(${turn}) scale(${r1(s * 100) / 100})`
  return shadow(group(path(shape, DARK), at), 8, 10) + group(path(shape, fill('steel')) + path('M-3 -80L-1 226', line('white', 5, 0.85)), at)
}
/** A knife, its blade's edge to the left: toward a plate it lies right of, as a table is set. */
function knife(x, y, long, turn = 0) {
  const s = long / 520
  const shape = 'M12 20L12 -238Q10 -262 -12 -254Q-30 -190 -26 -40Q-24 8 -12 20L-13 238Q0 262 13 238Z'
  const at = `translate(${r1(x)} ${r1(y)}) rotate(${turn}) scale(${r1(s * 100) / 100})`
  return shadow(group(path(shape, DARK), at), 8, 10) + group(path(shape, fill('steel')) + path('M5 -236L5 10', line('white', 5, 0.85)), at)
}
/** Two sardines and a slice of lemon on an oval dish. */
function fish(x, y, s, turn) {
  const one = (dy, flip) => group(
    path('M-150 0C-110 -46 40 -52 118 -8L166 -40Q152 0 166 40L118 8C40 52 -110 46 -150 0Z', fill('cobalt')) + path('M-150 0C-110 34 40 40 118 6C40 52 -110 46 -150 0Z', fill('steel'))
    + circle(-116, -7, 8, fill('white')) + circle(-116, -7, 4, fill('ink')) + path('M-88 -24Q-76 0 -88 22', line('steel', 4)) + path('M-60 -18q14 14 0 28M-28 -22q14 16 0 32M4 -22q14 16 0 32M36 -18q12 14 0 27M66 -14q10 11 0 21', line('steel', 3.4)),
    `translate(0 ${dy}) scale(${flip} 1)`)
  return shadow(group(oval(0, 0, 236, 142, DARK), `translate(${r1(x)} ${r1(y)}) rotate(${turn}) scale(${s})`)) + group(oval(0, 0, 236, 142, fill('white')) + oval(0, 0, 228, 134, line('coral', 5)) + oval(0, 0, 190, 106, fill('rim')) + one(-42, 1) + one(46, -1) + leafAt(-20, 4, 70, -14) + leafAt(-20, 4, 60, 160), `translate(${r1(x)} ${r1(y)}) rotate(${turn}) scale(${s})`)
}
/** The cake from above: icing, cherries, eight candles alight. */
function cake(x, y, r) {
  const wave = Array.from({ length: 40 }, (_, i) => polar(x, y, i * 9, r * (i % 2 ? 0.8 : 0.9)))
  let marks = circle(x + r * 0.06, y + r * 0.1, r * 1.16, DARK) + circle(x, y, r * 1.16, fill('white')) + circle(x, y, r * 1.12, line('cobalt', r * 0.025)) + circle(x, y, r * 0.95, fill('crust'))
  marks += path(smooth(wave, true), fill('pink')) + circle(x, y, r * 0.62, line('white', r * 0.05))
  for (let i = 0; i < 8; i++) {
    const [px, py] = polar(x, y, i * 45 + 22, r * 0.62)
    marks += circle(px + 3, py + 5, r * 0.085, fill('wine')) + circle(px, py, r * 0.085, fill('coral')) + circle(px - r * 0.025, py - r * 0.03, r * 0.02, fill('white'))
  }
  for (let i = 0; i < 8; i++) {
    const [px, py] = polar(x, y, i * 45, r * 0.36)
    marks += circle(px, py, r * 0.125, fill('white', 0.6)) + circle(px, py + r * 0.03, r * 0.05, fill('cobalt')) + path(`M${r1(px)} ${r1(py - r * 0.13)}Q${r1(px + r * 0.07)} ${r1(py - r * 0.02)} ${r1(px)} ${r1(py + r * 0.03)}Q${r1(px - r * 0.07)} ${r1(py - r * 0.02)} ${r1(px)} ${r1(py - r * 0.13)}Z`, fill('lemon'))
  }
  return marks
}
/** A small bowl of olives. */
function olives(x, y, r) {
  const next = seeded(21)
  let marks = circle(x + r * 0.08, y + r * 0.13, r, DARK) + circle(x, y, r, fill('cobalt')) + circle(x, y, r * 0.88, fill('ink'))
  for (const [a, d] of [[10, 0.52], [70, 0.56], [130, 0.52], [190, 0.55], [250, 0.52], [310, 0.56], [20, 0]]) {
    const [px, py] = polar(x, y, a, r * d)
    const turn = next() * 180
    marks += oval(px, py, r * 0.23, r * 0.17, fill('leaf'), turn) + oval(px - r * 0.03, py - r * 0.05, r * 0.1, r * 0.05, fill('green'), turn)
    const [hx, hy] = polar(px, py, turn, r * 0.17)
    marks += circle(hx, hy, r * 0.055, fill('coral'))
  }
  return marks
}
/** Slices of bread. */
const slice = (x, y, s, turn) => {
  const shape = 'M-62 62Q-70 -4 -78 -22Q-84 -66 -30 -70Q0 -80 30 -70Q84 -66 78 -22Q70 -4 62 62Q0 74 -62 62Z'
  const at = `translate(${r1(x)} ${r1(y)}) rotate(${turn}) scale(${s})`
  return shadow(group(path(shape, DARK), at), 7, 10) + group(path(shape, fill('crust')) + group(path(shape, fill('pith')), 'scale(0.86)') + circle(-22, -16, 7, fill('crust', 0.35)) + circle(16, 8, 9, fill('crust', 0.35)) + circle(24, -32, 5, fill('crust', 0.35)) + circle(-14, 30, 6, fill('crust', 0.35)), at)
}
/** An olive branch from (x, y). */
function sprig(x, y, long, angle, count = 6) {
  let marks = path(`M0 0Q${r1(long * 0.5)} ${r1(long * 0.1)} ${r1(long)} 0`, line('leaf', long * 0.018))
  for (let i = 1; i <= count; i++) {
    const t = i / (count + 0.4)
    const y0 = long * 0.2 * t * (1 - t)
    marks += leafAt(long * t, y0, long * 0.26, -46 - i * 2) + leafAt(long * (t - 0.05), y0, long * 0.26, 48 + i * 2)
  }
  return group(marks + leafAt(long, 0, long * 0.24, 2), `translate(${r1(x)} ${r1(y)}) rotate(${angle})`)
}

const cloth = (shape, cell) => drawing('cloth', { x: 0, y: 0, w: shape.width, h: shape.height, marks: gingham(0, 0, shape.width, shape.height, cell), palette: C, says: 'A checked tablecloth' })
/** One thing on the table, a note of its own: its box reaches rx and ry from (x, y), and stops at the page's edge. */
const thing = (shape, id, says, x, y, rx, ry, marks) => {
  const [x0, y0, x1, y1] = [Math.max(0, x - rx), Math.max(0, y - ry), Math.min(shape.width, x + rx + 14), Math.min(shape.height, y + ry + 18)]
  return drawing(id, { x: x0, y: y0, w: x1 - x0, h: y1 - y0, marks, palette: C, says })
}
const things = (shape) => ({
  lemon: (x, y, s, turn) => thing(shape, 'lemon', 'A lemon with two leaves', x, y, 158 * s, 158 * s, lemon(x, y, s, turn)),
  half: (x, y, r, turn) => thing(shape, 'half', 'Half a lemon', x, y, r + 2, r + 2, half(x, y, r, turn)),
  wine: (x, y, r) => thing(shape, 'wine', 'A glass of wine', x, y, r + 6, r + 12, glass(x, y, r)),
  fork: (x, y, long, turn) => thing(shape, 'fork', 'A fork', x, y, long * 0.12, long * 0.52, fork(x, y, long, turn)),
  knife: (x, y, long, turn) => thing(shape, 'knife', 'A knife', x, y, long * 0.12, long * 0.52, knife(x, y, long, turn)),
  bread: (x, y, s) => thing(shape, 'bread', 'Two slices of bread', x, y, 150 * s, 108 * s, slice(x - 50 * s, y - 6 * s, s, -16) + slice(x + 52 * s, y + 8 * s, s, 12)),
  fish: (x, y, s, turn) => thing(shape, 'fish', 'Two sardines on a dish', x, y, 244 * s, 164 * s, fish(x, y, s, turn)),
  cake: (x, y, r) => thing(shape, 'cake', 'A birthday cake, eight candles alight', x, y, r * 1.18, r * 1.18, cake(x, y, r)),
  olives: (x, y, r) => thing(shape, 'olives', 'A bowl of olives', x, y, r + 2, r + 4, olives(x, y, r)),
})
const plateNote = (x, y, r) => drawing('plate', { x: x - r - 4, y: y - r - 4, w: r * 2 + r * 0.05 + 8, h: r * 2 + r * 0.07 + 8, marks: plate(x, y, r), palette: C, says: 'A plate with lemons painted round its rim' })
/** The words on a plate centered on (x, y), `s` times as large as on the post. */
const served = (x, y, s) => {
  const at = (dy, w, h) => ({ x: x - (w * s) / 2, y: y + dy * s, w: w * s, h: h * s })
  return [
    words('day', { ...at(-272, 390, 94), text: 'Sunday, August 8', size: r1(41 * s), font: TEXT, weight: 700, color: C.cobalt, align: 'middle', valign: 'bottom', tall: 1.1, role: 'kicker' }),
    words('bea', { ...at(-184, 600, 342), text: 'Bea is\neighty!', size: r1(152 * s), font: HEAD, weight: 800, color: C.ink, align: 'middle', valign: 'middle', tall: 0.94, spacing: -0.035, role: 'title' }),
    words('lunch', { ...at(161, 436, 119), text: 'Lunch from one\n9 Olmo Road', size: r1(39 * s), font: TEXT, weight: 700, color: C.cobalt, align: 'middle', tall: 1.24 }),
  ]
}

function post() {
  const shape = SHAPES.post
  const [x, y, r] = [540, 606, 426]
  const on = things(shape)
  return [
    page(shape, C.cloth),
    cloth(shape, 54),
    on.lemon(140, 128, 0.86, 28),
    on.wine(946, 138, 96),
    on.fork(64, 630, 440, -2),
    on.knife(1014, 630, 440, 2),
    on.fish(226, 1182, 0.86, -10),
    on.bread(566, 1240, 0.8),
    on.cake(862, 1176, 138),
    plateNote(x, y, r),
    ...served(x, y, 1.02),
  ]
}

function story() {
  const shape = SHAPES.story
  const [x, y, r] = [540, 746, 430]
  const on = things(shape)
  return [
    page(shape, C.cloth),
    cloth(shape, 54),
    on.lemon(158, 152, 1.12, 24),
    on.wine(908, 164, 118),
    on.fork(62, 780, 440, -2),
    on.knife(1016, 780, 440, 2),
    on.cake(728, 1494, 236),
    on.bread(230, 1346, 1.1),
    on.fish(276, 1752, 0.94, -12),
    on.half(880, 1826, 74, 25),
    plateNote(x, y, r),
    ...served(x, y, 1.02),
  ]
}

function wide() {
  const shape = SHAPES.wide
  const [x, y, r] = [960, 540, 456]
  const on = things(shape)
  return [
    page(shape, C.cloth),
    cloth(shape, 60),
    on.lemon(200, 190, 1.2, 24),
    on.half(396, 150, 78, 10),
    on.bread(214, 516, 1.14),
    on.fish(226, 880, 0.8, -12),
    on.fork(446, 548, 500, -2),
    on.knife(1478, 548, 500, 2),
    on.wine(1700, 176, 120),
    on.cake(1706, 558, 142),
    on.olives(1652, 886, 104),
    plateNote(x, y, r),
    ...served(x, y, 1.13),
  ]
}

const PARTS = saysParts('bea', ['lunch'], ['day'])
export default Object.freeze({
  slug: 'design-long-lunch', title: 'Birthday lunch', parts: PARTS,
  summary: 'A birthday as a post, a story and a wide picture: the words on a plate, the table set around them.',
  description: describe('The words are text notes on the plate, and the cloth, the plate and every dish are drawings of their own, so the same table can carry another name and another day, with or without the wine.'),
  synonyms: ['birthday', 'party', 'lunch', 'dinner', 'anniversary', 'celebration', 'story'],
  pages: [{ shape: SHAPES.post, notes: post() }, { shape: SHAPES.story, notes: story() }, { shape: SHAPES.wide, notes: wide() }],
})
