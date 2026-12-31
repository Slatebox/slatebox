// A graduation, said in four short words as tall as the page, with a cap hung on them and its tassel swinging down
// the side. The cap and the tassel are light, so words that run into them stay readable.
import { SHAPES, brushes, circle, describe, drawing, group, oval, page, path, r1, rect, smooth, saysParts, words } from './kit.mjs'

const C = Object.freeze({ orange: '#ff7a1f', deep: '#ee5a08', ink: '#1d0b05', pink: '#ffc4dc', rose: '#ff9ec4', white: '#fff6ea', lemon: '#ffe24d', gold: '#ffbf1f' })
const { fill, line } = brushes(C)
const HEAD = 'Inter'
const TEXT = 'Courier Prime'

/** A tassel hanging from (x, y): its cord with a bend each way to its knot at `at`, and `long` threads carried sideways by `swing`. */
function tassel(x, y, { at, out, long, wide, swing }) {
  const rope = `M${x} ${y}C${r1(x + out)} ${r1(y + (at[1] - y) * 0.34)} ${r1(at[0] - swing * 0.24)} ${r1(y + (at[1] - y) * 0.6)} ${r1(at[0])} ${r1(at[1])}`
  const n = 23
  // a thread falls from the knot, bows out and is carried along by the swing: t is -1 to 1 across the skirt
  const thread = (t, cut) => {
    const p = (k) => [t * wide * (0.15 + 0.35 * Math.sin(Math.min(1, k * 1.5) * Math.PI * 0.5)) + swing * k ** 1.7, wide * 0.3 + (long - cut) * k]
    return smooth([0, 0.2, 0.45, 0.72, 1].map(p))
  }
  let skirt = ''
  for (let i = 0; i < n; i++) {
    const t = (i / (n - 1)) * 2 - 1
    skirt += path(thread(t, Math.abs(t) * 26 + (i % 3) * 9), line('gold', wide / n + 7))
  }
  for (let i = 0; i < n; i++) {
    const t = (i / (n - 1)) * 2 - 1
    skirt += path(thread(t, Math.abs(t) * 26 + (i % 3) * 9), line(i % 5 === 2 ? 'white' : 'lemon', (wide / n) * (i % 5 === 2 ? 0.4 : 0.74)))
  }
  const [k, h] = [wide * 0.21, wide * 0.32]
  return path(rope, line('gold', 20)) + path(rope, line('lemon', 11))
    + group(skirt + rect(-k, wide * 0.05, k * 2, h, fill('rose'), wide * 0.07) + path(`M${r1(-k * 0.8)} ${r1(wide * 0.16)}H${r1(k * 0.8)}M${r1(-k * 0.8)} ${r1(wide * 0.27)}H${r1(k * 0.8)}`, line('white', wide * 0.028)) + circle(0, -4, wide * 0.15, fill('gold')) + circle(-3, -7, wide * 0.125, fill('lemon')), `translate(${r1(at[0])} ${r1(at[1])}) rotate(${r1(-swing * 0.03)})`)
}
/** A cap, its board centered on (x, y), and the cord over it from the button to its right corner. */
function cap(x, y, s, turn, [top, side, glint, low] = ['pink', 'rose', 'white']) {
  const cord = 'M0 0Q170 -26 300 6'
  return group(
    path('M-178 40V160Q-176 214 -110 232Q0 256 110 232Q176 214 178 160V40Z', fill(side)) + path('M-178 40H178V100L0 190L-178 100Z', fill('deep', 0.3)) + (low ? path('M-152 176Q-140 204 -92 214', line(low, 9)) : '')
    + path('M-330 0L0 -128L330 0V24L0 156L-330 24Z', fill(side)) + path('M-330 0L0 -128L330 0L0 132Z', fill(top)) + path('M-262 -4L-20 -98', line(glint, 11))
    + path(cord, line('gold', 20)) + path(cord, line('lemon', 11)) + oval(0, 0, 25, 17, fill('gold')) + oval(0, -4, 21, 13, fill('lemon')), `translate(${x} ${y}) rotate(${turn}) scale(${s})`)
}
/** Where the cap's right corner lands, for the tassel to hang from. */
const corner = (x, y, s, turn) => { const a = (turn * Math.PI) / 180; return [r1(x + (306 * Math.cos(a) - 6 * Math.sin(a)) * s), r1(y + (306 * Math.sin(a) + 6 * Math.cos(a)) * s)] }

const thing = (at) => words('thing', { text: 'You\ndid\nthe\nthing.', font: HEAD, weight: 900, color: C.ink, tall: 0.86, spacing: -0.04, role: 'title', ...at })
const who = (at) => words('who', { text: 'Congratulations, Imani.\nFour years, two jobs,\none degree.', font: TEXT, weight: 700, color: C.ink, tall: 1.3, valign: 'middle', ...at })

/** The cap with its tassel. Its box holds the headline too, so pressing the cap never lifts it over the words. */
const hat = (box, x, y, s, turn, fall) => drawing('cap', { ...box, marks: cap(x, y, s, turn) + tassel(...corner(x, y, s, turn), fall), palette: C, says: 'A pink graduation cap, its long yellow tassel swinging' })
/** More caps, thrown in the air: [x, y, size, turn, colors, how far its tassel is carried to the side]. */
const thrown = (box, list) => drawing('caps', {
  ...box, palette: C, says: 'Graduation caps thrown in the air',
  marks: list.map(([x, y, s, turn, colors, side]) => {
    const [cx, cy] = corner(x, y, s, turn)
    return cap(x, y, s, turn, colors) + group(tassel(0, 0, { at: [side * 0.5, 92], out: side * 0.1, long: 220, wide: 120, swing: side }), `translate(${cx} ${cy}) scale(${s})`)
  }).join(''),
})
const [PINK, WHITE, LEMON] = [['pink', 'rose', 'white', 'white'], ['white', 'pink', 'lemon', 'lemon'], ['lemon', 'gold', 'white', 'white']]

function post() {
  const at = [346, 142, 0.88, -9]
  return [
    page(SHAPES.post, C.orange),
    hat({ x: 0, y: 0, w: 1080, h: 1350 }, ...at, { at: [738, 322], out: 20, long: 560, wide: 190, swing: 112 }),
    thing({ x: 48, y: 301, w: 635, h: 799, valign: 'bottom', size: 206 }),
    who({ x: 56, y: 1120, w: 970, h: 174, size: 39 }),
  ]
}
function story() {
  const at = [346, 232, 0.88, -9]
  return [
    page(SHAPES.story, C.orange),
    hat({ x: 0, y: 116, w: 1080, h: 1000 }, ...at, { at: [738, 416], out: 20, long: 520, wide: 184, swing: 112 }),
    thrown({ x: 0, y: 1260, w: 1080, h: 660 }, [[786, 1396, 0.8, 13, WHITE, -84], [276, 1462, 0.68, -15, LEMON, 70], [560, 1806, 0.9, -7, PINK, 96]]),
    thing({ x: 48, y: 413, w: 643, h: 677, valign: 'bottom', size: 174 }),
    who({ x: 56, y: 1088, w: 970, h: 162, size: 37 }),
  ]
}
function wide() {
  const at = [316, 122, 0.74, -9]
  return [
    page(SHAPES.wide, C.orange),
    hat({ x: 20, y: 20, w: 1010, h: 1040 }, ...at, { at: [650, 262], out: 20, long: 500, wide: 172, swing: 118 }),
    thrown({ x: 980, y: 40, w: 940, h: 1040 }, [[1520, 250, 0.98, 13, WHITE, -84], [1236, 610, 0.74, -16, LEMON, 50], [1640, 850, 0.78, -7, PINK, 40]]),
    thing({ x: 68, y: 222, w: 529, h: 654, valign: 'bottom', size: 168 }),
    who({ x: 70, y: 894, w: 953, h: 130, valign: 'top', size: 44, text: 'Congratulations, Imani. Four years,\ntwo jobs, one degree.' }),
  ]
}

const PARTS = saysParts('thing', ['who'])
export default Object.freeze({
  slug: 'design-did-the-thing', title: 'Graduation', parts: PARTS,
  summary: 'A graduation as a post, a story and a wide picture: four short words as tall as the page, the first one wearing the cap.',
  description: describe('The words are text notes, the orange page is a plain colored note, and the caps with their tassels are drawings you can move.'),
  synonyms: ['graduation', 'congratulations', 'graduate', 'school', 'degree', 'celebration'],
  pages: [{ shape: SHAPES.post, notes: post() }, { shape: SHAPES.story, notes: story() }, { shape: SHAPES.wide, notes: wide() }],
})
