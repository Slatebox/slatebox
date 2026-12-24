// A club looking for members: people who swim in cold water. Seen from a gull's height, they cross the page in one
// diagonal line, and the beach they left cuts off the corner.
import { SHAPES, brushes, circle, describe, drawing, group, oval, page, path, plain, r1, rect, seeded, smooth, words } from './kit.mjs'

const C = Object.freeze({
  sea: '#17b9ae', shallow: '#5fd3c4', deep: '#0b8f8d', foam: '#f3fffb', ink: '#04303a', cap: '#ff4a36', yolk: '#ffd23f', rose: '#ff9ec4', navy: '#24408e',
  sand: '#ffdca0', wet: '#edbf7a', dent: '#dfa964', light: '#f2bd95', tan: '#c98256', brown: '#7a4a2e',
})
const { fill, line } = brushes(C)
const HEAD = 'Space Grotesk'

/** One swimmer seen from above, heading right along y = 0, the head at (0, 0): k picks the stroke, `cap` and `skin` the colors. */
function swimmer(x, y, turn, s, k, cap, skin, suit = 'ink') {
  const up = k % 2 ? 1 : -1 // which arm is reaching
  let m = ''
  // the water they push aside, and the kick behind them
  m += path('M-92 -44C-150 -78 -206 -92 -276 -104C-226 -62 -170 -44 -110 -30ZM-92 44C-150 78 -206 92 -276 104C-226 62 -170 44 -110 30Z', fill('shallow', 0.75)) + path('M-150 -104C-186 -116 -214 -122 -250 -126M-150 104C-186 116 -214 122 -250 126', line('foam', 7, 0.8))
  m += path('M-190 0C-250 -30 -300 10 -352 -8C-330 14 -300 30 -262 22C-236 40 -204 24 -190 0Z', fill('foam', 0.7)) + circle(-206, -26, 12, fill('foam')) + circle(-232, 26, 15, fill('foam')) + circle(-262, -20, 9, fill('foam')) + circle(-290, 24, 7, fill('foam')) + circle(-318, -22, 5, fill('foam'))
  // the body, under the water
  m += path('M-14 -26C-44 -38 -78 -34 -104 -24C-140 -18 -172 -14 -214 -16L-216 -4L-150 2L-214 8L-212 20C-170 18 -138 20 -104 24C-78 34 -44 38 -14 26Z', fill(skin)) + path('M-52 -34C-80 -34 -100 -26 -128 -19L-126 20C-100 26 -80 34 -52 35C-44 14 -44 -14 -52 -34Z', fill(suit))
  m += path('M-14 -26C-44 -38 -78 -34 -104 -24C-140 -18 -172 -14 -214 -16L-216 -4L-150 2L-214 8L-212 20C-170 18 -138 20 -104 24C-78 34 -44 38 -14 26Z', fill('sea', 0.38))
  // one arm reaches ahead, the other pulls back
  m += path(`M-26 ${22 * up}C10 ${46 * up} 54 ${44 * up} 112 ${26 * up}`, line(skin, 21)) + oval(121, 23 * up, 16, 10, fill(skin), -14 * up)
  m += path(`M-30 ${-24 * up}C-22 ${-62 * up} -52 ${-86 * up} -92 ${-74 * up}`, line(skin, 20)) + oval(-101, -70 * up, 14, 10, fill(skin), 24 * up)
  m += path(`M136 ${14 * up}Q152 ${26 * up} 140 ${42 * up}M152 ${8 * up}Q174 ${28 * up} 156 ${50 * up}`, line('foam', 5))
  m += circle(-112, -86 * up, 7, fill('foam')) + circle(-128, -66 * up, 10, fill('foam')) + circle(-96, -100 * up, 5, fill('foam'))
  // the head
  m += oval(6, 0, 34, 28, fill('ink', 0.18)) + oval(0, 0, 33, 27, fill(cap)) + path('M-32 1C-10 -2 12 -2 32 1', line('ink', 3, 0.45)) + path('M-12 -17Q4 -22 17 -15', line('foam', 5, 0.8))
  return group(m, `translate(${r1(x)} ${r1(y)}) rotate(${r1(turn)}) scale(${s})`)
}
/** A gull going over, seen from above, with its shadow on the water. */
const gull = (x, y, turn, s) => {
  const wings = 'M0 -10C-34 -44 -84 -52 -150 -22C-104 -26 -60 -10 -30 14C-12 20 12 20 30 14C60 -10 104 -26 150 -22C84 -52 34 -44 0 -10Z'
  const body = 'M0 -46C11 -40 13 -22 12 2C11 28 8 42 13 62L0 55L-13 62C-8 42 -11 28 -12 2C-13 -22 -11 -40 0 -46Z'
  return group(path(wings + body, fill('deep', 0.55), ' transform="translate(46 74) scale(0.9)"') + path(wings, fill('foam')) + path('M-150 -22C-128 -36 -108 -42 -92 -43L-100 -28ZM150 -22C128 -36 108 -42 92 -43L100 -28Z', fill('ink')) + path(body, fill('foam')) + path('M-4 -45L0 -60L4 -45Z', fill('yolk')) + path('M-22 6C-10 12 10 12 22 6', line('shallow', 5)), `translate(${r1(x)} ${r1(y)}) rotate(${turn}) scale(${s})`)
}

/** Small waves over the area, off the areas in `keep`. */
function ripples(x, y, w, h, count, seed, keep = []) {
  const next = seeded(seed)
  const put = []
  let m = ''
  for (let i = 0; i < count; i++) {
    const [px, py, k] = [x + next() * w, y + next() * h, 0.7 + next() * 0.7]
    if (keep.some((inside) => inside(px, py)) || put.some(([a, b]) => Math.abs(a - px) < 130 && Math.abs(b - py) < 34)) continue
    put.push([px, py])
    m += path(`M${r1(px - 40 * k)} ${r1(py)}q${r1(20 * k)} ${r1(-17 * k)} ${r1(40 * k)} 0t${r1(40 * k)} 0`, line(i % 3 ? 'shallow' : 'foam', 6, i % 3 ? 1 : 0.75))
  }
  return m
}

/** A towel laid on the sand, its things beside it. */
const towel = (x, y, turn, s, a, b, k) => group(
  rect(-62 + 7, -104 + 9, 124, 208, fill('dent')) + rect(-62, -104, 124, 208, fill(a)) + (k ? [-78, -42, -6, 30, 66].map((t) => rect(-62, t, 124, 16, fill(b))).join('') : rect(-62, -84, 124, 14, fill(b)) + rect(-62, 70, 124, 14, fill(b)) + circle(0, 0, 32, fill(b)))
  + path(Array.from({ length: 12 }, (_, i) => `M${-57 + i * 10.4} -104v-11M${-57 + i * 10.4} 104v11`).join(''), line(b, 3.5)),
  `translate(${r1(x)} ${r1(y)}) rotate(${turn}) scale(${s})`)
const shoes = (x, y, turn, s, paint) => group([[-17, 0, -7], [17, 6, 9]].map(([dx, dy, t]) => group(oval(3, 5, 14, 31, fill('dent')) + path('M0 -31C15 -31 16 -8 12 4C10 14 14 30 0 30C-14 30 -10 14 -12 4C-16 -8 -15 -31 0 -31Z', fill(paint)) + path('M-11 4Q-6 -8 0 -18Q6 -8 11 4', line('foam', 5)), `translate(${dx} ${dy}) rotate(${t})`)).join(''), `translate(${r1(x)} ${r1(y)}) rotate(${turn}) scale(${s})`)
const flask = (x, y, turn, s, paint) => group(rect(-13, -44, 34, 98, fill('dent'), 14) + rect(-17, -50, 34, 98, fill(paint), 13) + rect(-17, -52, 34, 30, fill('ink'), 9) + rect(-10, -14, 6, 48, fill('foam', 0.6), 3), `translate(${r1(x)} ${r1(y)}) rotate(${turn}) scale(${s})`)
const cup = (x, y, s) => group(circle(5, 7, 25, fill('dent')) + circle(0, 0, 25, fill('foam')) + circle(0, 0, 18, fill('brown')) + path('M-9 -5Q-2 -12 7 -8', line('light', 3.5)) + path('M23 -9C42 -12 42 14 22 11', line('foam', 7)), `translate(${r1(x)} ${r1(y)}) scale(${s})`)
/** Footprints from the towels down to the water. */
const prints = (x1, y1, x2, y2, count) => Array.from({ length: count }, (_, i) => {
  const t = i / (count - 1)
  const a = Math.atan2(y2 - y1, x2 - x1)
  const side = i % 2 ? 12 : -12
  return oval(x1 + (x2 - x1) * t - Math.sin(a) * side, y1 + (y2 - y1) * t + Math.cos(a) * side, 12, 6.5, fill('dent'), (a * 180) / Math.PI)
}).join('')

/** The beach: below the wavering line through `edge`, down to the page's corner. Foam, wet sand, dry sand. */
function beach(edge, corner) {
  const shift = (d) => edge.map(([x, y], i) => [x + d * 0.62, y + d + Math.sin(i * 2.1 + d) * 7])
  const under = (d) => `${smooth(shift(d))}L${corner.map((p) => p.join(' ')).join('L')}Z`
  return path(under(-74), fill('shallow')) + path(under(-26), fill('foam')) + path(under(0), fill('wet')) + path(under(46), fill('sand'))
}

/** Deeper water: soft dark patches, an uneven shore round each and a deeper middle. */
const deeps = (at) => at.map(([x, y, rx, ry, turn], k) => {
  const next = seeded(31 + k)
  const reach = Array.from({ length: 11 }, () => 0.74 + next() * 0.42)
  const ring = (f) => path(smooth(reach.map((n, i) => { const a = (i / reach.length) * Math.PI * 2; return [Math.cos(a) * rx * n * f, Math.sin(a) * ry * n * f] }), true), fill('deep', 0.24))
  return group(ring(1.12) + ring(0.72), `translate(${r1(x)} ${r1(y)}) rotate(${turn})`)
}).join('')
/** Swimmers one behind another: n of them from (x, y), each (dx, dy) further on. */
const LOOKS = [['cap', 'light', 'ink'], ['yolk', 'brown', 'navy'], ['foam', 'tan', 'ink'], ['cap', 'brown', 'ink'], ['rose', 'light', 'navy'], ['yolk', 'tan', 'ink']]
const chain = (x, y, dx, dy, n, s, from = 0) => Array.from({ length: n }, (_, k) => swimmer(x + dx * k, y + dy * k, (Math.atan2(dy, dx) * 180) / Math.PI, s, k, ...LOOKS[(k + from) % LOOKS.length])).join('')

const cold = (at) => words('cold', { text: 'It’s cold.\nCome\nanyway.', font: HEAD, weight: 700, color: C.ink, tall: 0.95, spacing: -0.045, role: 'title', ...at })
const club = (at) => words('club', { text: 'Slip Cove Swimmers', font: HEAD, weight: 700, color: C.ink, role: 'kicker', ...at })
const when = (at) => words('when', { text: 'Every Sunday at eight.\nTea after, always.', font: HEAD, weight: 700, color: C.ink, tall: 1.25, ...at })

function post() {
  const { width: W, height: H } = SHAPES.post
  return [
    page(SHAPES.post, C.sea),
    drawing('water', { x: 0, y: 0, w: W, h: 1200, marks: deeps([[960, 330, 330, 190, -30], [120, 800, 250, 130, -28]]) + ripples(30, 60, W - 60, 1100, 70, 12, [(x, y) => x < 760 && y < 640, (x, y) => Math.abs(y - (1165 - 0.675 * x)) < 170, (x, y) => y > 1390 - 0.62 * x, (x, y) => x > 700 && y < 420]) + gull(900, 200, 38, 0.95), palette: C, says: 'Small waves and a gull going over' }),
    drawing('beach', { x: 0, y: 600, w: W, h: H - 600, marks: beach([[-60, 1364], [160, 1232], [330, 1140], [540, 1020], [760, 886], [930, 796], [1140, 670]], [[W + 60, H + 60], [-60, H + 60]]) + prints(850, 1060, 720, 960, 6) + towel(900, 1110, 24, 0.95, 'cap', 'foam', 1) + shoes(990, 968, -20, 0.95, 'navy') + flask(988, 1172, 38, 1, 'rose') + cup(950, 1262, 1), palette: C, says: 'A beach with a towel, shoes and a flask of tea' }),
    drawing('swimmers', { x: 0, y: 380, w: W, h: 920, marks: chain(128, 1066, 252, -170, 4, 0.74), palette: C, says: 'Swimmers in bright caps crossing the water one behind another' }),
    club({ x: 52, y: 54, w: 700, h: 70, size: 38 }),
    cold({ x: 46, y: 114, w: 580, h: 383, valign: 'top', size: 116 }),
    when({ x: 412, y: 1134, w: 393, h: 153, valign: 'bottom', size: 34 }),
  ]
}
function story() {
  const { width: W, height: H } = SHAPES.story
  return [
    page(SHAPES.story, C.sea),
    drawing('water', { x: 0, y: 0, w: W, h: 1700, marks: deeps([[900, 420, 380, 240, -30], [160, 1180, 320, 160, -28]]) + ripples(30, 40, W - 60, 1600, 110, 12, [(x, y) => x < 820 && y > 250 && y < 960, (x, y) => Math.abs(y - (1650 - 0.675 * x)) < 190, (x, y) => y > 1850 - 0.62 * x, (x, y) => x > 640 && y < 420]) + gull(850, 190, 38, 1.15), palette: C, says: 'Small waves and a gull going over' }),
    drawing('beach', { x: 0, y: 1080, w: W, h: H - 1080, marks: beach([[-60, 1850], [160, 1712], [330, 1620], [540, 1500], [760, 1366], [930, 1276], [1140, 1150]], [[W + 60, H + 60], [-60, H + 60]]) + prints(640, 1690, 600, 1530, 7) + towel(660, 1766, 24, 1, 'cap', 'foam', 1) + towel(900, 1600, 16, 1, 'navy', 'yolk', 0) + shoes(988, 1420, -20, 1.05, 'cap') + shoes(990, 1762, 30, 1.05, 'navy') + flask(800, 1826, 38, 1.1, 'rose') + cup(900, 1840, 1.05), palette: C, says: 'A beach with towels, shoes and a flask of tea' }),
    drawing('swimmers', { x: 0, y: 800, w: W, h: 1000, marks: chain(112, 1556, 258, -174, 4, 0.78), palette: C, says: 'Swimmers in bright caps crossing the water one behind another' }),
    club({ x: 52, y: 262, w: 640, h: 70, size: 38 }),
    cold({ x: 46, y: 326, w: 609, h: 402, valign: 'top', size: 122 }),
    when({ x: 52, y: 750, w: 620, h: 152, size: 36 }),
  ]
}
function wide() {
  const { width: W, height: H } = SHAPES.wide
  return [
    page(SHAPES.wide, C.sea),
    drawing('water', { x: 0, y: 0, w: W, h: H, marks: deeps([[1240, 210, 420, 190, -24], [260, 940, 380, 150, -20]]) + ripples(40, 40, W - 80, H - 80, 120, 21, [(x, y) => x < 1010 && y < 700, (x, y) => x < 740 && y > 840, (x, y) => Math.abs(y - (1420 - 0.675 * x)) < 170, (x, y) => y > 1900 - 0.62 * x, (x, y) => x > 940 && x < 1340 && y < 380]) + gull(1130, 190, 40, 1.05), palette: C, says: 'Small waves and a gull going over' }),
    drawing('swimmers', { x: 500, y: 60, w: W - 500, h: 1020, marks: chain(748, 990, 256, -173, 5, 0.76), palette: C, says: 'Swimmers in bright caps crossing the water one behind another' }),
    drawing('beach', { x: 1040, y: 380, w: W - 1040, h: H - 380, marks: beach([[1000, 1210], [1130, 1130], [1280, 1040], [1470, 916], [1640, 806], [1800, 690], [1980, 560]], [[W + 60, H + 60], [1000, H + 60]]) + prints(1700, 960, 1590, 866, 6) + towel(1690, 994, 24, 0.86, 'cap', 'foam', 1) + shoes(1826, 776, -20, 0.95, 'navy') + flask(1824, 930, 38, 0.95, 'rose') + cup(1826, 1016, 0.95), palette: C, says: 'A beach with a towel, shoes and a flask of tea' }),
    club({ x: 74, y: 66, w: 800, h: 80, size: 44 }),
    cold({ x: 66, y: 146, w: 930, h: 538, valign: 'top', size: 148 }),
    when({ x: 74, y: 838, w: 640, h: 156, valign: 'middle', size: 44 }),
  ]
}

export default Object.freeze({
  slug: 'design-cold-swim', title: 'Swimming club',
  summary: 'A club looking for members as a post, a story and a wide picture: swimmers crossing cold water in one long line.',
  description: describe('The words are text notes, the sea is a plain colored note, and the swimmers, the waves and the beach are drawings you can move.'),
  synonyms: ['club', 'members wanted', 'join us', 'swimming', 'sports club', 'open water', 'beach'],
  pages: [{ shape: SHAPES.post, notes: post() }, { shape: SHAPES.story, notes: story() }, { shape: SHAPES.wide, notes: wide() }],
})
