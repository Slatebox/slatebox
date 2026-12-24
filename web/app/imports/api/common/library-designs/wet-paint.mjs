// An open studio night. The page has just been painted, and the paint is still running.
import { SHAPES, brushes, circle, describe, drawing, group, oval, page, path, r1, rect, seeded, smooth, words } from './kit.mjs'

const C = Object.freeze({ blush: '#ffd9dd', blue: '#1b34e0', shine: '#7d92ff', touch: '#3d57f2', red: '#ff4b1f', ink: '#0b1452', steel: '#c9d1e6', bristle: '#2a2140', wood: '#ffb52e' })
const { fill, line } = brushes(C)
const HEAD = 'Inter'

/**
 * Paint run down from the top of the page: `runs` is [x, y, half width] for each drip, left to right, and `level` is where
 * the coat itself ends between them. Every drip ends in a round drop, and the coat curves into it.
 */
function coat(left, right, runs, level) {
  let d = `M${left} -10L${left} ${r1(level(left))}`
  runs.forEach(([x, y, r], i) => {
    const n = r * 0.7
    const before = i ? (runs[i - 1][0] + x) / 2 : Math.max(left, x - r - 40)
    const after = i < runs.length - 1 ? (x + runs[i + 1][0]) / 2 : Math.min(right, x + r + 40)
    const [up, down] = [level(before), level(after)]
    const neck = level(x) + Math.min(110, (y - level(x)) * 0.34)
    const swell = Math.max(neck, y - r * 3.4)
    d += `L${r1(before)} ${r1(up)}C${r1(x - n - 6)} ${r1(up)} ${r1(x - n)} ${r1(up + 14)} ${r1(x - n)} ${r1(neck)}L${r1(x - n)} ${r1(swell)}C${r1(x - n)} ${r1(y - r * 2.3)} ${r1(x - r)} ${r1(y - r * 1.9)} ${r1(x - r)} ${r1(y - r)}`
    d += `C${r1(x - r)} ${r1(y + r * 0.32)} ${r1(x + r)} ${r1(y + r * 0.32)} ${r1(x + r)} ${r1(y - r)}C${r1(x + r)} ${r1(y - r * 1.9)} ${r1(x + n)} ${r1(y - r * 2.3)} ${r1(x + n)} ${r1(swell)}L${r1(x + n)} ${r1(neck)}C${r1(x + n)} ${r1(down + 14)} ${r1(x + n + 6)} ${r1(down)} ${r1(after)} ${r1(down)}`
  })
  return `${d}L${right} ${r1(level(right))}L${right} -10Z`
}
/** The light on a drip: a long stroke down its left side, and a curve on the drop. */
const light = (runs, level, color) => runs.map(([x, y, r]) => {
  const from = level(x) + 70
  const long = y - r * 3.6 > from ? path(`M${r1(x - r * 0.34)} ${r1(from)}L${r1(x - r * 0.34)} ${r1(y - r * 3.6)}`, line(color, r * 0.17)) : ''
  return long + path(`M${r1(x - r * 0.62)} ${r1(y - r * 1.35)}C${r1(x - r * 0.68)} ${r1(y - r * 0.9)} ${r1(x - r * 0.56)} ${r1(y - r * 0.6)} ${r1(x - r * 0.4)} ${r1(y - r * 0.42)}`, line(color, r * 0.2))
}).join('')

/** Points round a pad, pushed in and out a little: skin leaves no straight edge. */
const pressed = (points, next, by) => smooth(points.map(([x, y]) => [x + (next() - 0.5) * by, y + (next() - 0.5) * by]), true)

/** Somebody touched it: a whole hand's print, its palm's middle at (x, y), where the paint came off on them. */
function touched(x, y, s, turn, paint) {
  const next = seeded(11)
  // one solid pad a finger, thick at the tip and thinner where it leaves the palm
  const finger = ([fx, fy], lean, long, wide) => group(path(pressed([
    [-wide * 0.4, 6], [-wide * 0.45, -long * 0.3], [-wide * 0.44, -long * 0.52], [-wide * 0.52, -long * 0.74], [-wide * 0.42, -long * 0.93], [0, -long * 1.02],
    [wide * 0.42, -long * 0.93], [wide * 0.52, -long * 0.74], [wide * 0.44, -long * 0.52], [wide * 0.45, -long * 0.3], [wide * 0.4, 6], [0, 14],
  ], next, 3.4), fill(paint)), `translate(${fx} ${fy}) rotate(${lean})`)
  const palm = pressed([[-84, -46], [-56, -64], [-20, -70], [22, -69], [60, -62], [84, -42], [92, -6], [88, 34], [76, 76], [52, 108], [16, 122], [-22, 120], [-54, 106], [-78, 78], [-92, 42], [-96, 0]], next, 5)
  // the creases of the palm, which hold no paint, and a few dry specks
  const crease = (points, wide) => path(smooth(points), line('blue', wide))
  const dry = crease([[-70, -6], [-38, -20], [0, -18], [40, -34]], 6) + crease([[-58, 22], [-16, 4], [30, 6], [66, -8]], 5) + crease([[-40, 10], [-22, 44], [-20, 86], [-28, 106]], 6)
    + [[34, 44, 13, 4, -38], [50, 60, 9, 3, -44], [20, 66, 7, 3, -30], [-60, 62, 8, 3, 50]].map(([dx, dy, rx, ry, a]) => oval(dx, dy, rx, ry, fill('blue'), a)).join('')
  return group(finger([-62, -58], -14, 136, 45) + finger([-21, -68], -4, 166, 47) + finger([24, -66], 6, 152, 46) + finger([64, -50], 18, 116, 39) + finger([-80, 44], -52, 134, 52) + path(palm, fill(paint)) + dry, `translate(${x} ${y}) rotate(${turn}) scale(${s})`)
}

/** A flat brush lying at `turn` degrees, its hair at (0, 0), loaded with red. */
const brush = (x, y, s, turn) => group(
  path('M-62 196C-62 214 -30 232 -24 262L-17 560C-17 596 17 596 17 560L24 262C30 232 62 214 62 196Z', fill('wood')) + circle(0, 556, 7, fill('blush'))
  + path('M-34 226C-22 244 -12 260 -10 300L-7 500', line('blush', 5, 0.7))
  + rect(-68, 112, 136, 90, fill('steel'), 6) + path('M-68 134L68 134M-68 180L68 180', line('ink', 4, 0.4)) + path('M-46 118L-46 196', line('blush', 9, 0.8))
  + path('M-64 116L-70 10C-60 -12 -40 6 -24 -10C-8 -24 10 0 28 -14C46 -24 62 -6 70 8L64 116Z', fill('bristle')) + path('M-71 26C-70 0 -72 -26 -52 -30C-34 -34 -24 -18 -6 -30C16 -44 24 -20 44 -28C64 -34 72 -12 71 26C70 62 52 56 44 72C36 84 24 60 8 70C-8 82 -20 56 -34 70C-52 84 -70 60 -71 26Z', fill('red')) + path('M-52 -8C-36 -16 -22 -6 -4 -12', line('blush', 6, 0.75)),
  `translate(${x} ${y}) rotate(${turn}) scale(${s})`)

const paint = (at) => words('paint', { text: 'Wet\npaint', font: HEAD, weight: 900, color: C.blush, tall: 0.92, spacing: -0.04, role: 'title', ...at })
const event = (at) => words('event', { text: 'Open studios', font: HEAD, weight: 800, color: C.ink, tall: 1.1, spacing: -0.02, role: 'subtitle', ...at })
const details = (at) => words('details', { text: 'Friday, May 14, 6 to 10\nThe Button Works, all four floors', font: HEAD, weight: 600, color: C.ink, tall: 1.35, ...at })

const under = (shape, runs, level, y, more = '') => drawing('under', { x: 0, y, w: shape.width, h: shape.height - y, marks: path(coat(0, shape.width, runs, level), fill('red')) + light(runs, level, 'blush') + more, palette: C, says: `Red paint running down the page${more ? ', and a brush' : ''}` })
const coated = (shape, runs, level, h, hand) => drawing('coat', { x: 0, y: 0, w: shape.width, h, marks: path(coat(0, shape.width, runs, level), fill('blue')) + light(runs, level, 'shine') + hand, palette: C, says: 'Blue paint running down over the red, with a handprint in it' })

function post() {
  const back = [[78, 872, 30], [214, 812, 19], [392, 900, 34], [566, 830, 22], [742, 1040, 36], [968, 1290, 46]]
  const front = [[26, 790, 21], [142, 850, 30], [300, 782, 21], [478, 824, 27], [652, 920, 35], [852, 1160, 46], [1046, 950, 30]]
  return [
    page(SHAPES.post, C.blush),
    under(SHAPES.post, back, (x) => 738 + Math.sin(x / 90) * 10, 620),
    coated(SHAPES.post, front, (x) => 694 + Math.sin(x / 120) * 14, 1210, touched(884, 390, 1.36, 8, 'touch')),
    paint({ x: 47, y: 63.5, w: 683, h: 579, valign: 'middle', size: 264 }),
    event({ x: 57, y: 1000, w: 620, h: 110, size: 58 }),
    details({ x: 57, y: 1092, w: 640, h: 200, size: 35 }),
  ]
}

function story() {
  const back = [[66, 1504, 30], [212, 1430, 19], [404, 1570, 36], [566, 1450, 22], [742, 1700, 40], [968, 1880, 50]]
  const front = [[26, 1390, 21], [142, 1486, 32], [300, 1396, 22], [478, 1450, 29], [652, 1540, 37], [852, 1700, 48], [1040, 1520, 32]]
  return [
    page(SHAPES.story, C.blush),
    under(SHAPES.story, back, (x) => 1350 + Math.sin(x / 90) * 10, 1200, brush(608, 1812, 0.86, 97)),
    coated(SHAPES.story, front, (x) => 1300 + Math.sin(x / 120) * 14, 1770, touched(894, 520, 1.28, 8, 'touch')),
    paint({ x: 47, y: 242, w: 678, h: 600, valign: 'middle', size: 276 }),
    event({ x: 56, y: 906, w: 960, h: 110, size: 76, color: C.blush }),
    details({ x: 58, y: 1018, w: 980, h: 200, size: 40, color: C.blush }),
  ]
}

function wide() {
  const back = [[84, 860, 30], [246, 806, 19], [444, 880, 34], [660, 820, 22], [872, 900, 36], [1136, 1020, 44], [1480, 900, 32], [1706, 970, 40], [1880, 850, 26]]
  const front = [[26, 776, 21], [158, 836, 30], [350, 780, 22], [552, 816, 28], [764, 860, 34], [1000, 950, 42], [1300, 1010, 48], [1590, 836, 32], [1800, 890, 38]]
  return [
    page(SHAPES.wide, C.blush),
    under(SHAPES.wide, back, (x) => 738 + Math.sin(x / 90) * 10, 620, brush(700, 986, 0.8, 94)),
    coated(SHAPES.wide, front, (x) => 700 + Math.sin(x / 120) * 14, 1070, touched(1050, 372, 1.36, 8, 'touch')),
    paint({ x: 58, y: 50, w: 774, h: 662, valign: 'middle', size: 284 }),
    event({ x: 1298, y: 62, w: 580, h: 100, size: 51, color: C.blush }),
    details({ x: 1300, y: 160, w: 570, h: 360, size: 45, color: C.blush, text: 'Friday, May 14, 6 to 10\nThe Button Works,\nall four floors' }),
  ]
}

export default Object.freeze({
  slug: 'design-wet-paint', title: 'Open studios',
  summary: 'An open studio night as a post, a story and a wide picture: two coats of paint still running, and one handprint.',
  description: describe('The words are text notes, the pale page is a plain colored note, and each coat of paint is a drawing you can move.'),
  synonyms: ['open studio', 'gallery night', 'art show', 'exhibition', 'opening', 'artists', 'studio tour'],
  pages: [{ shape: SHAPES.post, notes: post() }, { shape: SHAPES.story, notes: story() }, { shape: SHAPES.wide, notes: wide() }],
})
