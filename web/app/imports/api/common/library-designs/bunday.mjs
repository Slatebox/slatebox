// A bakery's weekend box, seen from above: six buns, each on its own square of paper, and the words in the room left over.
import { SHAPES, brushes, circle, describe, drawing, group, oval, page, path, plain, polar, r1, rect, seeded, smooth, saysParts, words } from './kit.mjs'

const C = Object.freeze({
  jam: '#c4143f', pink: '#ffb0c4', rose: '#f0728f', sky: '#9fd2f0', butter: '#ffcf4d', mint: '#9ad9b8', milk: '#fff7e8', choc: '#3b1511', crust: '#dc8a33', bake: '#b05c1c', glow: '#f4b860', orange: '#ff7a2f',
})
const { fill, line } = brushes(C)
const HEAD = 'Fraunces'
const TEXT = 'Inter'

// ─── The buns, each about 260 across, round (0, 0) ─────────────────────────────────────────────
const under = (marks) => group(marks, 'translate(9 16)')
/** `count` points between two radii of a bun's middle, no two nearer than `apart`. */
function strewn(next, count, from, to, apart) {
  const out = []
  for (let tries = 0; out.length < count && tries < 4000; tries++) { const at = polar(0, 0, next() * 360, from + next() * (to - from)); if (out.every(([x, y]) => Math.hypot(x - at[0], y - at[1]) > apart)) out.push(at) }
  return out
}
const cinnamon = () => {
  const swirl = Array.from({ length: 74 }, (_, i) => polar(0, 0, i * 15.5, 6 + (112 * i) / 73))
  const outer = Array.from({ length: 24 }, (_, i) => polar(0, 0, i * 15, 126 + Math.sin(i * 1.1) * 4 + (i > 18 ? (i - 18) * 2 : 0)))
  return under(path(smooth(outer, true), fill('choc', 0.2))) + path(smooth(outer, true), fill('bake')) + path(smooth(outer.map(([x, y]) => [x * 0.955, y * 0.955]), true), fill('crust'))
    + path(smooth(swirl), line('bake', 17)) + path(smooth(swirl.map(([x, y]) => [x - 4, y - 5])), line('glow', 5))
    + path('M-92 -52C-40 -92 30 -96 78 -66C40 -58 -40 -44 -104 0C-40 -26 50 -42 112 -14C50 -10 -40 8 -98 48C-30 18 50 8 104 34C50 40 -20 54 -56 88C-10 72 40 66 74 78', line('milk', 19)) + path('M-52 -72C-24 -82 10 -84 34 -78M-60 -22C-40 -30 -20 -34 0 -36M-50 24C-30 16 -10 12 10 10', line('sky', 4, 0.75))
}
const cross = () => under(rect(-120, -120, 240, 240, fill('choc', 0.2), 74)) + rect(-122, -122, 244, 244, fill('bake'), 76) + rect(-116, -118, 230, 226, fill('crust'), 70) + path('M-92 -58C-88 -84 -70 -98 -44 -100', line('glow', 15)) + path('M50 -100C68 -98 78 -92 88 -80', line('glow', 9))
  + [[-62, 34], [-74, 70], [-34, 82], [56, 54], [82, 32], [40, 86], [74, -40], [46, -66], [-54, -38], [90, -58], [-88, -8]].map(([x, y]) => oval(x, y, 11, 8, fill('choc'), x * 3)).join('')
  + path('M-14 -121C-10 -60 -16 0 -12 60L-14 113L14 113C10 60 16 0 12 -60L14 -121ZM-121 -14C-60 -10 0 -16 60 -12L113 -14L113 14C60 10 0 16 -60 12L-121 14Z', fill('milk'))
const jammy = () => {
  const next = seeded(7)
  const rim = Array.from({ length: 16 }, (_, i) => polar(0, 0, i * 22.5, i % 2 ? 122 : 130))
  const sugar = strewn(next, 34, 84, 110, 15).map(([x, y]) => rect(x - 3.5, y - 3.5, 7, 7, fill('milk'), 1.5)).join('')
  const hole = Array.from({ length: 10 }, (_, i) => polar(0, 0, i * 36 + 10, i % 2 ? 46 : 68))
  return under(path(smooth(rim, true), fill('choc', 0.2))) + path(smooth(rim, true), fill('bake')) + path(smooth(rim.map(([x, y]) => [x * 0.94 - 2, y * 0.94 - 3]), true), fill('crust')) + path(smooth([200, 218, 236, 254, 272].map((a) => polar(0, 0, a, 100))), line('glow', 14))
    + path(smooth(hole.map(([x, y]) => [x * 1.14, y * 1.14]), true), fill('glow')) + path(smooth(hole, true), fill('jam')) + path('M-34 -18C-28 -36 -14 -42 2 -42', line('pink', 9)) + circle(20, -32, 5, fill('pink')) + sugar
}
const iced = () => {
  const next = seeded(21)
  let bits = ''
  for (let i = 0; i < 27; i++) { // an even scatter inside the icing, clear of its edge, of each other and of the light
    const [x, y] = [-108 + (i % 9) * 26 + (Math.floor(i / 9) % 2) * 9 + next() * 5, -31 + Math.floor(i / 9) * 22 + next() * 5]
    if (y < -20 && x < -14) continue
    bits += group(rect(-10, -3.5, 20, 7, fill(['jam', 'butter', 'sky', 'mint'][i % 4]), 3.5), `translate(${r1(x)} ${r1(y)}) rotate(${Math.round(next() * 180)})`)
  }
  return under(rect(-152, -62, 304, 128, fill('choc', 0.2), 64)) + rect(-154, -66, 308, 134, fill('bake'), 67) + rect(-150, -66, 300, 122, fill('crust'), 61) + path('M-138 18C-120 30 -100 40 -60 40M60 42C100 42 124 34 138 18', line('glow', 8))
    + path('M-134 -14C-138 -56 -96 -54 -60 -52C-20 -50 20 -56 60 -52C104 -50 140 -54 134 -10C134 14 118 34 98 28C86 24 82 38 66 38C48 38 46 26 28 28C8 30 6 42 -12 40C-32 38 -32 26 -50 28C-66 30 -74 40 -92 34C-116 28 -134 16 -134 -14Z', fill('pink')) + path('M-112 -28C-100 -40 -76 -38 -50 -38M-32 -38L-22 -38', line('milk', 9)) + bits
}
const knot = () => {
  // three ropes of dough over and under each other, sprinkled with sugar
  const shade = (points) => path(smooth(points), line('choc', 66))
  const rope = (points) => path(smooth(points), line('bake', 66)) + path(smooth(points), line('crust', 54)) + path(smooth(points.map(([x, y]) => [x - 7, y - 9])), line('glow', 9)) + path(smooth(points.map(([x, y]) => [x + 9, y + 12])), line('bake', 5, 0.8))
  const loop = (a) => [polar(0, 0, a - 74, 52), polar(0, 0, a - 40, 84), polar(0, 0, a, 96), polar(0, 0, a + 40, 84), polar(0, 0, a + 78, 48)]
  const next = seeded(3)
  const sugar = strewn(next, 26, 14, 102, 21).map(([x, y]) => rect(x - 5, y - 5, 10, 10, fill('milk'), 3)).join('')
  const cross = [polar(0, 0, 40, 70), [0, 0], polar(0, 0, 205, 46)]
  const ropes = [loop(90), loop(210), loop(330)]
  return group(circle(0, 0, 90, fill('choc')) + ropes.map(shade).join(''), 'translate(9 16)', ' opacity="0.2"') + circle(0, 0, 90, fill('bake')) + ropes.map(rope).join('') + rope(cross) + sugar
}
const shell = () => {
  // a sweet bread with a sugar crust cut like a seashell
  const dome = Array.from({ length: 18 }, (_, i) => polar(0, 0, i * 20, 129 + (i % 2) * 2))
  let cuts = ''
  for (const [bend, x] of [[-96, -92], [-60, -54], [-20, -17], [24, 21], [64, 58], [100, 95]]) cuts += path(`M${r1(x * 0.18)} 104Q${r1(bend * 1.16)} ${r1(20)} ${x} ${r1(-Math.sqrt(Math.max(0, 114 * 114 - x * x)) + 6)}`, line('crust', 10))
  return under(circle(0, 0, 130, fill('choc', 0.2))) + path(smooth(dome, true), fill('bake')) + circle(-1, -3, 122, fill('crust')) + path(smooth(dome.map(([x, y], i) => [x * (0.88 + (i % 3) * 0.012), y * 0.89 - 2]), true), fill('rose')) + cuts + path('M-84 -44C-74 -66 -60 -78 -44 -86', line('pink', 12)) + path('M-20 -98C-12 -100 -4 -100 4 -100', line('pink', 9))
}
const BUNS = { cinnamon: [cinnamon, 'A cinnamon roll with icing'], cross: [cross, 'A bun with a white cross and raisins'], jammy: [jammy, 'A sugared bun full of jam'], iced: [iced, 'A long bun with pink icing and sprinkles'], knot: [knot, 'A knotted bun with sugar'], shell: [shell, 'A round sweet bread with a pink shell crust'] }

/** One square of paper and the bun on it. */
function treat(name, x, y, w, h, paper, s = 1, turn = 0) {
  const [draw, says] = BUNS[name]
  return [
    plain(`paper_${name}`, { x, y, w, h, fill: C[paper] }),
    drawing(name, { x: x + 4, y: y + 4, w: w - 8, h: h - 8, marks: group(draw(), `translate(${r1(x + w / 2)} ${r1(y + h / 2)}) rotate(${turn}) scale(${s})`), palette: C, says }),
  ]
}

const bunday = (at) => words('bunday', { text: 'Bun\nday', font: HEAD, weight: 800, color: C.pink, tall: 0.84, spacing: -0.03, role: 'title', ...at })
// (nothing to say in it: the page's own red goes on there)
const tile = (at) => ({ ...plain('note', at), beside: 'box', bare: C.jam })
const box = (at) => words('box', { text: 'Six Sunday buns\n$18 a box', font: TEXT, weight: 800, color: C.milk, tall: 1.12, spacing: -0.015, role: 'subtitle', ...at })
const order = (at) => words('order', { text: 'Order by Friday noon\nCrumb Lane Bakery', font: TEXT, weight: 500, color: C.milk, tall: 1.35, ...at })

function post() {
  const w = 360
  // the four rows, on whole pixels: a square that ends on half a pixel shows a hairline of the page beside it
  const [y1, y2, y3, end] = [338, 675, 1013, 1350]
  return [
    page(SHAPES.post, C.jam),
    ...treat('cinnamon', 720, 0, w, y1, 'sky', 1.06),
    ...treat('shell', 720, y1, w, y2 - y1, 'butter', 1.04, -14),
    ...treat('cross', 0, y2, w, y3 - y2, 'mint', 1, 9),
    ...treat('iced', 360, y2, w, y3 - y2, 'milk', 1, -38),
    ...treat('jammy', 720, y2, w, y3 - y2, 'pink', 1.04),
    ...treat('knot', 0, y3, w, end - y3, 'orange', 1.02, 12),
    tile({ x: 360, y: y3, w: 720, h: end - y3, fill: C.choc }),
    bunday({ x: 48, y: 53.5, w: 644, h: 523, valign: 'middle', size: 242 }),
    box({ x: 398, y: 1040, w: 650, h: 130, size: 46 }),
    order({ x: 400, y: 1170, w: 630, h: 104, size: 34 }),
  ]
}

function story() {
  return [
    page(SHAPES.story, C.jam),
    ...treat('cinnamon', 0, 0, 540, 400, 'sky', 1.28),
    ...treat('shell', 540, 0, 540, 400, 'butter', 1.28, -14),
    ...treat('iced', 720, 400, 360, 560, 'milk', 1.32, -82),
    tile({ x: 0, y: 960, w: 1080, h: 288, fill: C.choc }),
    ...treat('knot', 0, 1248, 648, 672, 'orange', 2, 12),
    ...treat('cross', 648, 1248, 432, 336, 'mint', 1.08, 9),
    ...treat('jammy', 648, 1584, 432, 336, 'pink', 1.08),
    bunday({ x: 48, y: 389.5, w: 644, h: 523, valign: 'middle', size: 242 }),
    box({ x: 53, y: 978, w: 980, h: 150, size: 54 }),
    order({ x: 54, y: 1118, w: 980, h: 118, size: 37 }),
  ]
}

function wide() {
  const [w, h] = [384, 360]
  return [
    page(SHAPES.wide, C.jam),
    ...treat('cinnamon', 1152, 0, w, h, 'sky', 1.12),
    ...treat('shell', 1536, 0, w, h, 'butter', 1.12, -14),
    ...treat('iced', 1152, h, w, h, 'milk', 1.06, -36),
    ...treat('cross', 1536, h, w, h, 'mint', 1.06, 9),
    ...treat('knot', 1152, 2 * h, w, h, 'orange', 1.12, 12),
    ...treat('jammy', 1536, 2 * h, w, h, 'pink', 1.12),
    tile({ x: 0, y: 2 * h, w: 1152, h, fill: C.choc }),
    bunday({ x: 56, y: 43.5, w: 978, h: 623, valign: 'middle', size: 292 }),
    box({ x: 68, y: 740, w: 1040, h: 170, size: 62 }),
    order({ x: 70, y: 902, w: 1020, h: 134, size: 45 }),
  ]
}

const PARTS = saysParts('bunday', ['box', 'order'])
export default Object.freeze({
  slug: 'design-bunday', title: 'Bakery weekend box', parts: PARTS,
  summary: 'A bakery’s weekend box as a post, a story and a wide picture: six buns, each on its own bright square.',
  description: describe('The words are text notes, every square is a plain colored note, and each bun is a drawing you can move or swap for a photo.'),
  synonyms: ['bakery', 'offer', 'weekend special', 'pastry', 'buns', 'cafe', 'preorder'],
  pages: [{ shape: SHAPES.post, notes: post() }, { shape: SHAPES.story, notes: story() }, { shape: SHAPES.wide, notes: wide() }],
})
