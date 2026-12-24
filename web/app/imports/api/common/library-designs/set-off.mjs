// A checklist for a day's walk, set out on the map: the trail runs from one box to the next and ends at the summit.
import { SHAPES, brushes, circle, drawing, group, oval, page, path, plain, r1, rect, smooth, words } from './kit.mjs'

const C = Object.freeze({
  low: '#0b3a2b', slope1: '#0f4733', slope2: '#15563c', slope3: '#1d6747', slope4: '#39855a', slope5: '#79b06a', slope6: '#bcd57f', top: '#f3f2b8',
  rule: '#2f7a58', ink: '#06251b', paper: '#f6f7dc', route: '#ff6a2b', lake: '#58c1c9', ripple: '#c9f0ee', pine: '#082d21',
})
const { fill, line } = brushes(C)
const HEAD = 'IBM Plex Mono'

// ─── The ground: hills given as [x, y, height, reach across, reach down, turn], drawn as stepped layers ─────────
// Away from the hills it is one flat color, which is where the words go.
const heights = (hills) => (x, y) => hills.reduce((sum, [hx, hy, tall, rx, ry, turn = 0]) => {
  const a = (turn * Math.PI) / 180
  const [dx, dy] = [x - hx, y - hy]
  const [u, v] = [(dx * Math.cos(a) + dy * Math.sin(a)) / rx, (dy * Math.cos(a) - dx * Math.sin(a)) / ry]
  return sum + tall * Math.exp(-(u * u + v * v))
}, 0.1 + 0.09 * Math.sin(x / 170 + y / 260) + 0.07 * Math.sin(y / 140 - x / 310) + 0.04 * Math.sin((x + y) / 83))

/** The closed curves where the ground passes `level`, over a page w by h. The edge of the map counts as low ground. */
function rings(height, level, w, h, step = 45) {
  const [cols, rows] = [Math.ceil(w / step) + 3, Math.ceil(h / step) + 3]
  const at = (i, j) => (i === 0 || j === 0 || i === cols - 1 || j === rows - 1 ? -1 : height((i - 1) * step, (j - 1) * step)) - level
  const cross = (i, j, k, l) => { const [a, b] = [at(i, j), at(k, l)]; const t = a / (a - b); return [(i - 1 + (k - i) * t) * step, (j - 1 + (l - j) * t) * step] }
  const next = new Map() // from one crossed grid edge to the next, the high ground always on the same side
  const point = new Map()
  for (let i = 0; i < cols - 1; i++) {
    for (let j = 0; j < rows - 1; j++) {
      const up = [at(i, j) > 0, at(i + 1, j) > 0, at(i + 1, j + 1) > 0, at(i, j + 1) > 0]
      const edges = [[`h${i},${j}`, () => cross(i, j, i + 1, j)], [`v${i + 1},${j}`, () => cross(i + 1, j, i + 1, j + 1)], [`h${i},${j + 1}`, () => cross(i, j + 1, i + 1, j + 1)], [`v${i},${j}`, () => cross(i, j, i, j + 1)]]
      // walking round the cell: an edge where the ground rises is where a curve comes in, one where it falls is where it leaves
      const into = [0, 1, 2, 3].filter((e) => !up[e] && up[(e + 1) % 4])
      for (const e of into) {
        let f = (e + 1) % 4
        while (!(up[f] && !up[(f + 1) % 4])) f = (f + 1) % 4
        next.set(edges[f][0], edges[e][0])
        for (const k of [e, f]) if (!point.has(edges[k][0])) point.set(edges[k][0], edges[k][1]())
      }
    }
  }
  const out = []
  while (next.size) {
    const ring = []
    let key = next.keys().next().value
    while (next.has(key)) { ring.push(point.get(key)); const to = next.get(key); next.delete(key); key = to }
    // points almost on top of each other put kinks in the smoothed curve
    const even = ring.filter((p, i) => { const [a, b] = ring[(i + ring.length - 1) % ring.length]; return i % 2 === 0 || Math.hypot(p[0] - a, p[1] - b) > step * 0.55 }).filter((p, i, all) => { const [a, b] = all[(i + all.length - 1) % all.length]; return Math.hypot(p[0] - a, p[1] - b) > step * 0.42 })
    if (even.length > 5) out.push(even)
  }
  return out
}
const LAYERS = ['slope1', 'slope2', 'slope3', 'slope4', 'slope5', 'slope6', 'top']
/** The map itself: each layer of ground, its edge, and a thin line between it and the next. */
function land(hills, w, h) {
  const height = heights(hills)
  const curve = (level) => rings(height, level, w, h).map((ring) => smooth(ring, true)).join('')
  let m = ''
  LAYERS.forEach((paint, k) => {
    const level = 0.42 + k * 0.24
    const d = curve(level)
    if (!d) return
    m += `<path d="${d}" fill-rule="evenodd" ${fill(paint)}/>`
    const between = curve(level + 0.12)
    if (between) m += path(between, line(k > 3 ? 'slope3' : 'rule', 2.5, k > 3 ? 0.35 : 0.6))
  })
  return m
}

const pines = (at, s) => at.map(([x, y, k = 1]) => group(path('M0 -46L20 -12L9 -12L25 14L-25 14L-9 -12L-20 -12Z', fill('pine')) + rect(-3.5, 14, 7, 9, fill('pine')), `translate(${r1(x)} ${r1(y)}) scale(${r1(s * k * 100) / 100})`)).join('')
const lake = (x, y, s, turn = 0) => group(path('M-120 6C-126 -34 -70 -58 -18 -48C22 -42 40 -66 82 -52C130 -36 128 18 88 34C54 48 34 30 0 46C-44 66 -112 54 -120 6Z', fill('lake')) + path('M-70 -8q14 -12 28 0t28 0M10 12q14 -12 28 0t28 0M-46 24q12 -10 24 0t24 0', line('ripple', 5)), `translate(${r1(x)} ${r1(y)}) rotate(${turn}) scale(${s})`)
const compass = (x, y, s) => group(circle(0, 0, 52, line('paper', 4)) + path('M0 -76L15 0L0 0ZM0 76L-15 0L0 0Z', fill('paper')) + path('M0 -76L-15 0L0 0ZM0 76L15 0L0 0Z', fill('rule')) + path('M-66 0H-42M42 0H66', line('paper', 4)), `translate(${r1(x)} ${r1(y)}) rotate(18) scale(${s})`)
/** The trail through these points, from the first box to the flag. */
function trail(points, s = 1) {
  const d = smooth(points, false, 5)
  const [fx, fy] = points.at(-1)
  return path(d, line('ink', 22 * s, 0.35)) + `<path d="${d}" ${line('route', 11 * s)} stroke-dasharray="${r1(2 * s)} ${r1(25 * s)}"/>`
    + group(oval(8, 3, 26, 8, fill('ink', 0.35)) + path('M0 0V-118', line('ink', 9)) + path('M2 -116C30 -132 50 -100 88 -112L74 -84L90 -58C52 -46 32 -76 2 -62Z', fill('route')), `translate(${r1(fx)} ${r1(fy)}) scale(${s})`)
}
const tick = (id, x, y, s) => drawing(id, { x: x + 4 * s, y: y - 34 * s, w: 104 * s, h: 116 * s, marks: path(`M${r1(x + 14 * s)} ${r1(y + 42 * s)}C${r1(x + 24 * s)} ${r1(y + 50 * s)} ${r1(x + 32 * s)} ${r1(y + 60 * s)} ${r1(x + 38 * s)} ${r1(y + 70 * s)}C${r1(x + 48 * s)} ${r1(y + 36 * s)} ${r1(x + 66 * s)} ${r1(y + 2 * s)} ${r1(x + 92 * s)} ${r1(y - 20 * s)}`, line('route', 17 * s)), palette: C, says: 'A check mark' })

const ITEMS = ['Tell someone your route.', 'Pack twice the water.', 'Check when it gets dark.', 'Pick a time to turn back.']
/** The four boxes at `at` ([x, y] each) and their words, `w` wide. The first two are checked. */
const list = (at, box, w, size, h) => at.flatMap(([x, y], k) => [
  plain(`box_${k + 1}`, { x, y, w: box, h: box, fill: C.paper, style: { borderWidth: 7, borderColor: C.ink } }),
  words(`item_${k + 1}`, { x: x + box + 18, y: y + box / 2 - h / 2, w: w[k], h, text: ITEMS[k], size, font: HEAD, weight: 700, color: C.paper, tall: 1.18, valign: 'middle' }),
  ...(k < 2 ? [tick(`tick_${k + 1}`, x + box * 0.06, y + box * 0.02, box / 88)] : []),
])
// The check mark's note starts inside its box: a note that wholly held the box would go behind it.
const title = (at) => words('title', { text: 'Before you\nset off', font: HEAD, weight: 700, color: C.paper, tall: 0.98, spacing: -0.05, role: 'title', ...at })
const club = (at) => words('club', { text: 'Fernhill Walking Group', font: HEAD, weight: 700, color: C.top, role: 'kicker', ...at })

function post() {
  const { width: W, height: H } = SHAPES.post
  const at = [[76, 420], [230, 596], [96, 772], [250, 948]]
  return [
    page(SHAPES.post, C.low),
    drawing('map', { x: 0, y: 0, w: W, h: H, marks: land([[850, 1232, 1.95, 210, 132, -24], [1060, 230, 1.15, 250, 230, 30], [90, 1330, 0.8, 330, 130, 0]], W, H) + lake(190, 1216, 0.95, -8) + pines([[930, 420], [985, 450, 0.85], [1030, 412, 1.1], [960, 482, 0.9]], 1) + compass(440, 1250, 0.82), palette: C, says: 'A map of a hill with a lake, woods and a compass' }),
    drawing('trail', { x: 0, y: 340, w: W, h: 930, marks: trail([[120, 464], [60, 560], [160, 628], [274, 640], [330, 718], [200, 756], [140, 816], [70, 906], [160, 976], [294, 992], [350, 1096], [470, 1146], [640, 1116], [740, 1172], [850, 1186]]), palette: C, says: 'A dotted trail that ends at a flag' }),
    club({ x: 52, y: 54, w: 780, h: 64, size: 34 }),
    title({ x: 46, y: 112, w: 672, h: 277, valign: 'top', size: 104 }),
    ...list(at, 88, [680, 590, 680, 672], 42, 96),
  ]
}
function story() {
  const { width: W, height: H } = SHAPES.story
  const at = [[76, 600], [230, 764], [96, 928], [250, 1092]]
  return [
    page(SHAPES.story, C.low),
    drawing('map', { x: 0, y: 0, w: W, h: H, marks: land([[720, 1660, 2.05, 300, 190, -20], [900, 70, 1.3, 400, 170, 10], [40, 1440, 0.8, 260, 160, 0], [1110, 700, 0.9, 150, 260, 0], [60, 40, 0.8, 260, 150, 0]], W, H) + lake(210, 1700, 1.2, -10) + pines([[120, 120], [178, 150, 0.85], [222, 108, 1.1], [150, 186, 0.9], [330, 1430, 1], [392, 1460, 1.15], [280, 1480, 0.85], [960, 1400, 0.9], [1010, 1440, 1.1]], 1.1) + compass(910, 128, 1), palette: C, says: 'A map of a hill with a lake, woods and a compass' }),
    drawing('trail', { x: 0, y: 520, w: W, h: 1230, marks: trail([[120, 644], [60, 736], [160, 800], [274, 808], [330, 880], [200, 916], [140, 972], [70, 1056], [160, 1124], [294, 1136], [350, 1250], [500, 1320], [720, 1300], [860, 1380], [800, 1480], [620, 1500], [560, 1580], [700, 1640]], 1.05), palette: C, says: 'A dotted trail that ends at a flag' }),
    club({ x: 52, y: 262, w: 755, h: 56, valign: 'top', size: 34 }),
    title({ x: 46, y: 312, w: 672, h: 251, valign: 'top', size: 104 }),
    ...list(at, 88, [680, 590, 680, 672], 42, 116),
  ]
}
function wide() {
  const { width: W, height: H } = SHAPES.wide
  const at = [[930, 100], [1090, 326], [950, 552], [1060, 778]]
  return [
    page(SHAPES.wide, C.low),
    drawing('map', { x: 0, y: 0, w: W, h: H, marks: land([[470, 830, 2, 290, 160, -16], [1720, 1080, 1.2, 360, 120, -6], [20, 560, 0.7, 260, 130, 0]], W, H) + lake(150, 640, 0.9, -8) + pines([[800, 960, 1], [860, 992, 1.15], [744, 1000, 0.85], [1800, 960, 1], [1746, 996, 1.15], [1850, 1010, 0.9]], 1) + compass(800, 560, 0.85), palette: C, says: 'A map of a hill with a lake, woods and a compass' }),
    drawing('trail', { x: 400, y: 40, w: 860, h: 1040, marks: trail([[976, 146], [900, 262], [1010, 350], [1140, 374], [1190, 480], [1060, 520], [994, 600], [900, 720], [980, 806], [1104, 826], [1090, 960], [980, 990], [860, 900], [700, 900], [600, 850], [470, 818]], 1.05), palette: C, says: 'A dotted trail that ends at a flag' }),
    club({ x: 74, y: 62, w: 810, h: 84, valign: 'top', size: 44 }),
    title({ x: 66, y: 134, w: 773, h: 317, valign: 'top', size: 120 }),
    ...list(at, 104, [720, 660, 720, 690], 44, 126),
  ]
}

export default Object.freeze({
  slug: 'design-set-off', title: 'Walking checklist',
  summary: 'A checklist as a post, a story and a wide picture: four boxes along the trail on a map, with the summit at the end.',
  description: 'Three pages side by side, ready to change: the words are text notes, every box is a plain note, each check mark is a small drawing you can copy to the next box, and the map and the trail are drawings. The page and each picture are ordinary notes on the slate, so anyone you share it with can edit them, by hand or by asking.',
  synonyms: ['checklist', 'to do list', 'tips', 'packing list', 'hiking', 'steps'],
  pages: [{ shape: SHAPES.post, notes: post() }, { shape: SHAPES.story, notes: story() }, { shape: SHAPES.wide, notes: wide() }],
})
