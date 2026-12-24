// A work anniversary drawn as a chart: the same plant once a year for ten years, each a little bigger, until it
// carries fruit. Two shelves of five on the tall pages, one long row on the wide one.
import { SHAPES, brushes, circle, describe, drawing, group, oval, page, path, plain, polar, r1, rect, seeded, words } from './kit.mjs'

const C = Object.freeze({
  blush: '#ffcdbf', wine: '#6a1030', dark: '#480a20', deep: '#0f4f3b', leaf: '#1d7d55', fresh: '#46a86b', stem: '#7d4a2c', cobalt: '#2c49cf', sky: '#9fb7ff',
  white: '#fff7ee', mustard: '#f2ab1d', orange: '#ff7a1a', glow: '#ffb35c', earth: '#4a2a1c',
})
const { fill, line } = brushes(C)
const HEAD = 'Lora'
const TEXT = 'PT Sans'

/** One leaf from (x, y), pointing `turn` degrees clockwise from the right. */
const leaf = (x, y, long, turn, paint) => { const w = long * 0.27; return path(`M0 0C${r1(long * 0.24)} ${r1(-w * 1.25)} ${r1(long * 0.72)} ${r1(-w)} ${r1(long)} 0C${r1(long * 0.72)} ${r1(w)} ${r1(long * 0.24)} ${r1(w * 1.25)} 0 0Z`, fill(paint), ` transform="translate(${r1(x)} ${r1(y)}) rotate(${r1(turn)})"`) }

/** The painted pots: each year's own. w is half the pot's width at its rim. */
function pot(x, floor, w, k) {
  const [body, mark, kind] = [['cobalt', 'white', 0], ['white', 'cobalt', 1], ['mustard', 'wine', 2], ['wine', 'blush', 1], ['white', 'orange', 3], ['cobalt', 'sky', 2], ['mustard', 'white', 0], ['white', 'wine', 2], ['wine', 'mustard', 3], ['cobalt', 'white', 1]][k]
  const h = w * 1.5
  const [t, b] = [w * 0.9, w * 0.68]
  const at = (d) => b + (t - b) * (d / h) // half the width, d above the floor
  const band = (lo, hi) => `M${r1(-at(lo))} ${r1(-lo)}L${r1(-at(hi))} ${r1(-hi)}H${r1(at(hi))}L${r1(at(lo))} ${r1(-lo)}Z`
  let marks = path(band(0, h), fill(body))
  if (kind === 0) marks += path(band(h * 0.3, h * 0.42), fill(mark)) + path(band(h * 0.5, h * 0.56), fill(mark))
  if (kind === 1) marks += path(Array.from({ length: 7 }, (_, i) => `${i ? 'L' : 'M'}${r1((i / 3 - 1) * at(h * 0.2) * 0.8)} ${r1(i % 2 ? -h * 0.56 : -h * 0.22)}`).join(''), line(mark, Math.max(3, w * 0.09)))
  if (kind === 2) for (const [r, n, off] of [[0.22, 4, 0.5], [0.44, 5, 0.5], [0.64, 4, 0.5]]) for (let i = 0; i < n; i++) marks += circle(-at(h * r) * 0.98 + ((i + off) / n) * 2 * at(h * r) * 0.98, -h * r, w * 0.065, fill(mark))
  if (kind === 3) marks += path(band(0, h * 0.32), fill(mark))
  marks += path(`M${r1(t)} ${r1(-h)}H${r1(t * 0.55)}L${r1(b * 0.55)} 0H${r1(b)}Z`, fill('dark', 0.16))
  marks += rect(-w, -h - w * 0.16, w * 2, w * 0.42, fill(body), w * 0.08) + rect(-w, -h - w * 0.16, w * 2, w * 0.42, fill('white', body === 'white' ? 0 : 0.14), w * 0.08) + rect(-t, -h + w * 0.26, t * 2, w * 0.08, fill('dark', 0.2))
  return { top: floor - h - w * 0.1, marks: group(oval(w * 0.1, 0, w * 0.86, w * 0.1, fill('dark', 0.35)) + marks, `translate(${r1(x)} ${floor})`) }
}
/** The plant in its year k (0 to 9), `high` from rim to tip and `half` wide each way; a grown one's crown is `full` times as high as wide. */
function plant(x, y, high, half, k, full) {
  const next = seeded(k * 97 + 13)
  if (k === 0) return path(`M${x} ${y}V${r1(y - high * 0.5)}`, line('fresh', 6)) + leaf(x, y - high * 0.46, high * 0.62, -142, 'fresh') + leaf(x, y - high * 0.46, high * 0.7, -44, 'leaf')
  const greens = ['leaf', 'fresh', 'leaf', 'deep']
  let marks = ''
  if (k < 5) {
    // young: pairs of leaves up a stem
    const n = k + 1
    marks += path(`M${x} ${y}Q${r1(x + half * 0.12)} ${r1(y - high * 0.5)} ${x} ${r1(y - high * 0.86)}`, line(k < 3 ? 'fresh' : 'stem', 4 + k * 1.4))
    for (let i = 0; i < n; i++) {
      const t = 0.26 + (i / n) * 0.62
      const long = half * (1.12 - t * 0.44)
      const tilt = 16 + t * 34
      marks += leaf(x, y - high * t, long, -tilt, greens[(i + 1) % 4]) + leaf(x, y - high * (t + 0.05), long, 180 + tilt, greens[i % 4])
    }
    return marks + leaf(x, y - high * 0.85, half * 0.6, -100, 'fresh') + leaf(x, y - high * 0.85, half * 0.5, -58, 'leaf')
  }
  // grown: a trunk, two boughs and a round crown
  const wide = half * 1.08
  const crown = half * full
  const cy = y - high + crown
  const trunk = 7 + (k - 4) * 3
  marks += path(`M${x} ${y}Q${r1(x - half * 0.07)} ${r1((y + cy) / 2)} ${x} ${r1(cy)}`, line('stem', trunk)) + path(`M${r1(x - half * 0.02)} ${r1(cy + crown * 1.08)}L${r1(x - half * 0.5)} ${r1(cy + crown * 0.3)}M${r1(x - half * 0.02)} ${r1(cy + crown * 1.24)}L${r1(x + half * 0.5)} ${r1(cy + crown * 0.36)}`, line('stem', trunk * 0.6))
  marks += oval(x, cy, wide * 0.8, crown * 0.8, fill('deep'))
  const long = half * (0.66 - k * 0.022)
  const rings = [[0.76, 20 + k, ['deep', 'leaf']], [0.56, 16 + k, ['leaf', 'leaf', 'fresh']], [0.34, 11 + k, ['leaf', 'fresh']], [0.1, 8, ['fresh', 'leaf']]]
  for (const [r, n, paints] of rings) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 360 + next() * 16
      const [px, py] = polar(0, 0, a, 1)
      marks += leaf(x + px * wide * (r - 0.12), cy + py * (crown * r - long * 0.3), long * (0.86 + next() * 0.3), a + (next() - 0.5) * 34, paints[Math.floor(next() * paints.length)])
    }
  }
  if (k === 8) for (const [a, r] of [[200, 0.62], [250, 0.5], [310, 0.66], [20, 0.55], [80, 0.6], [140, 0.4], [280, 0.12]]) {
    const [bx, by] = [x + polar(0, 0, a, wide * r)[0], cy + polar(0, 0, a, crown * r)[1]]
    marks += [0, 72, 144, 216, 288].map((t) => { const [qx, qy] = polar(bx, by, t, half * 0.07); return circle(qx, qy, half * 0.058, fill('white')) }).join('') + circle(bx, by, half * 0.045, fill('mustard'))
  }
  if (k === 9) for (const [a, r] of [[196, 0.6], [238, 0.68], [292, 0.6], [340, 0.68], [22, 0.44], [70, 0.62], [128, 0.62], [262, 0.2], [160, 0.22]]) {
    const [bx, by] = [x + polar(0, 0, a, wide * r)[0], cy + polar(0, 0, a, crown * r)[1]]
    const q = half * 0.125
    marks += circle(bx + q * 0.12, by + q * 0.14, q, fill('dark', 0.35)) + circle(bx, by, q, fill('orange')) + circle(bx - q * 0.28, by - q * 0.3, q * 0.34, fill('glow')) + leaf(bx, by - q * 0.94, q * 1.2, -52, 'fresh')
  }
  return marks
}
const ten = (at) => words('ten', { text: 'Ten years\nof Marcus', font: HEAD, weight: 700, color: C.wine, tall: 1.06, spacing: -0.02, role: 'title', ...at })
const summer = (at) => words('summer', { text: 'He only came for the summer.', font: TEXT, weight: 700, color: C.wine, tall: 1.3, ...at })

/** Year k (0 to 9) in its pot at x: `s` is its size, `trunk` how long a grown one's trunk is. */
function year(k, x, floor, s, trunk = 1) {
  const w = (36 + k * 3) * s
  const p = pot(x, floor, w, k)
  // young ones grow in height first; from the sixth year on there is a trunk and a round crown on it
  const half = k > 4 ? (49 + (k - 5) * 4.8) * s : (46 + k * 6) * s
  const high = k > 4 ? half * 2 + (52 + (k - 5) * 11) * s * trunk : [68, 104, 138, 170, 200][k] * s
  return p.marks + oval(x, p.top + 1, w * 0.86, w * 0.09, fill('earth')) + plant(x, p.top, high, half, k, 1)
}
/** Years `first` and on, side by side across the page. → { marks, places: each one's middle } */
function row(first, count, x, w, floor, s, trunk) {
  const places = Array.from({ length: count }, (_, i) => x + ((i + 0.5) * w) / count)
  return { places, marks: places.map((mid, i) => year(first + i, mid, floor, s, trunk)).join('') }
}
/** An orange, big enough to pick. */
const orange = (x, y, r, turn) => circle(x, y, r, fill('orange')) + path(`M${r1(x - r * 0.72)} ${r1(y + r * 0.69)}A${r} ${r} 0 0 0 ${r1(x + r * 0.94)} ${r1(y - r * 0.34)}A${r1(r * 1.1)} ${r1(r * 1.1)} 0 0 1 ${r1(x - r * 0.72)} ${r1(y + r * 0.69)}Z`, fill('dark', 0.18))
  + oval(x - r * 0.4, y - r * 0.46, r * 0.26, r * 0.15, fill('glow'), -38) + group(path(`M0 ${r1(-r * 0.1)}L${r1(r * 0.05)} ${r1(r * 0.08)}M${r1(-r * 0.09)} 0H${r1(r * 0.1)}`, line('stem', r * 0.05)), `translate(${r1(x + r * 0.16)} ${r1(y - r * 0.12)}) rotate(${turn})`)
const plants = (id, at, marks, says) => drawing(id, { ...at, marks, palette: C, says })
/** The numbers under a row, in the band its pots stand on. */
const count = (first, places, y, size) => places.map((x, i) => {
  const wide = first + i > 8 ? size * 3.2 : size * 2
  return words(`year_${first + i + 1}`, { x: r1(x - wide / 2), y, w: r1(wide), h: r1(size * 1.3 + 16), text: String(first + i + 1), size, font: TEXT, weight: 700, color: C.blush, align: 'middle', valign: 'middle', role: 'label' })
})
const band = (id, W, y, h) => plain(id, { x: 0, y, w: W, h, fill: C.wine })
const [YOUNG, GROWN] = ['The first five years: a sprout in a pot, a little bigger each time', 'The next five: a small tree with a round crown, then blossom, then oranges']

function post() {
  const { width: W, height: H } = SHAPES.post
  const [young, grown] = [row(0, 5, 50, 980, 714, 1), row(5, 5, 50, 980, 1240, 1.12)]
  return [
    page(SHAPES.post, C.blush),
    band('shelf', W, 714, 74), band('floor', W, 1240, H - 1240),
    plants('young', { x: 0, y: 420, w: W, h: 304 }, young.marks, YOUNG),
    plants('grown', { x: 0, y: 794, w: W, h: 460 }, grown.marks, GROWN),
    ten({ x: 50, y: 49.5, w: 985, h: 313, valign: 'middle', size: 128 }),
    summer({ x: 58, y: 356, w: 960, h: 70, size: 40 }),
    ...count(0, young.places, 720, 36), ...count(5, grown.places, 1240, 36),
  ]
}
/** A phone draws over a story's foot, so all ten years and their numbers stand above it, and the foot holds the harvest. */
function story() {
  const { width: W, height: H } = SHAPES.story
  const [young, grown] = [row(0, 5, 50, 980, 830, 0.72), row(5, 5, 50, 980, 1176, 0.92, 0.5)]
  const heap = [[1912, [140, 340, 540, 740, 940]], [1740, [240, 440, 640, 840]], [1568, [340, 540, 740]], [1396, [440, 640]]]
  return [
    page(SHAPES.story, C.blush),
    band('shelf', W, 830, 66), band('floor', W, 1176, H - 1176),
    plants('young', { x: 0, y: 600, w: W, h: 240 }, young.marks, YOUNG),
    plants('grown', { x: 0, y: 900, w: W, h: 290 }, grown.marks, GROWN),
    plants('harvest', { x: 0, y: 1250, w: W, h: H - 1250 }, heap.map(([y, xs], r) => xs.map((x, i) => orange(x, y, 100, (r * 70 + i * 47) % 180)).join('')).join('') + leaf(654, 1300, 140, -6, 'fresh') + leaf(652, 1300, 112, 188, 'leaf') + path('M653 1312V1294', line('stem', 11)), 'A heap of big oranges'),
    ten({ x: 50, y: 251.5, w: 955, h: 304, valign: 'middle', size: 124 }),
    summer({ x: 58, y: 546, w: 960, h: 74, size: 42 }),
    ...count(0, young.places, 832, 36), ...count(5, grown.places, 1180, 38),
  ]
}
function wide() {
  const { width: W, height: H } = SHAPES.wide
  // one row here: each year has a little more of the width than the one before
  const share = [98, 106, 120, 140, 162, 186, 206, 236, 270, 312]
  const sum = share.reduce((a, b) => a + b)
  let from = 56
  const places = share.map((s) => { const cell = (s / sum) * 1816; from += cell; return r1(from - cell / 2) })
  const marks = places.map((x, k) => year(k, x, 956, [1.06, 1.04, 1.04, 1.08, 1.12, 1.26, 1.5, 1.62, 1.74, 1.86][k], [0, 0, 0, 0, 0, 1.4, 1.5, 1.6, 1.7, 1.8][k])).join('')
  return [
    page(SHAPES.wide, C.blush),
    band('floor', W, 956, H - 956),
    plants('plants', { x: 0, y: 60, w: W, h: 916 }, marks, 'The same plant in ten pots, from a sprout to a small orange tree'),
    ten({ x: 66, y: 46, w: 1046, h: 333, valign: 'bottom', size: 136 }),
    summer({ x: 74, y: 366, w: 583, h: 124, valign: 'top', size: 44 }),
    ...count(0, places, 958, 44),
  ]
}

export default Object.freeze({
  slug: 'design-ten-years', title: 'Work anniversary',
  summary: 'A work anniversary as a post, a story and a wide picture: one plant, once a year for ten years, until it carries fruit.',
  description: describe('The words and the numbers are text notes, the page and the shelves are plain colored notes, and the plants are drawings you can move.'),
  synonyms: ['anniversary', 'years of service', 'milestone', 'thank you', 'staff', 'congratulations'],
  pages: [{ shape: SHAPES.post, notes: post() }, { shape: SHAPES.story, notes: story() }, { shape: SHAPES.wide, notes: wide() }],
})
