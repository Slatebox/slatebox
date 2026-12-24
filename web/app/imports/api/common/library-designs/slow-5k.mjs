// A neighborhood run for people who don't run. The snail's shell is the track, lanes and all.
import { SHAPES, brushes, circle, describe, drawing, group, page, path, plain, polar, r1, rect, seeded, smooth, words } from './kit.mjs'

const C = Object.freeze({
  lime: '#c5e84c', grass: '#a9d32f', pine: '#12372a', track: '#e2502f', clay: '#b9381b', chalk: '#fff8e6', body: '#ffd9a0', fold: '#eeb572', pink: '#ff9aa8', sky: '#3f7bff', butter: '#ffd23a',
})
const { fill, line } = brushes(C)
const HEAD = 'Space Grotesk'
const NOTE = 'Courier Prime'

/** The snail, going right: its shell round (x, y) with radius r. Everything else is drawn from the shell. */
function snail(x, y, r) {
  const u = r / 400
  const at = (px, py) => [x + px * u, y + py * u]
  const p = (list) => list.map(([a, b]) => at(a, b))
  let marks = ''
  // the foot and the neck
  const back = p([[-560, 440], [-420, 392], [-250, 380], [60, 384], [300, 372], [420, 300], [470, 150], [486, 0], [530, -92], [620, -122], [706, -84], [738, 10], [716, 130], [688, 270], [668, 372], [640, 432], [560, 452], [200, 458], [-300, 456]])
  marks += path(smooth(back, true), fill('body'))
  marks += path(smooth(p([[-520, 446], [-300, 424], [100, 424], [420, 418], [560, 392], [640, 330]])), line('fold', 9 * u))
  for (const [i, k] of [[0, 0], [1, 1], [2, 2], [3, 3]]) marks += path(smooth(p([[452 + i * 22, 246 + k * 34], [510 + i * 18, 262 + k * 34], [560 + i * 12, 250 + k * 34]])), line('fold', 8 * u))
  // eyes on their stalks
  for (const [sx, sy, ex, ey] of [[572, -90, 548, -300], [664, -92, 700, -290]]) {
    marks += path(smooth(p([[sx, sy], [(sx + ex) / 2 + 10, (sy + ey) / 2], [ex, ey]])), line('body', 40 * u))
    const [cx, cy] = at(ex, ey - 20)
    marks += circle(cx, cy, 52 * u, fill('body')) + circle(cx, cy, 41 * u, fill('chalk')) + circle(cx + 11 * u, cy + 5 * u, 20 * u, fill('pine')) + circle(cx + 17 * u, cy - 3 * u, 6 * u, fill('chalk'))
    marks += path(`M${at(ex - 52, ey - 24).map(r1).join(' ')}A${r1(52 * u)} ${r1(52 * u)} 0 0 1 ${at(ex + 52, ey - 24).map(r1).join(' ')}Z`, fill('fold'))
  }
  // the sweatband, the cheek, the smile
  marks += path(smooth(p([[496, -34], [560, -72], [640, -76], [728, -40]])), line('chalk', 46 * u)) + path(smooth(p([[496, -34], [560, -72], [640, -76], [728, -40]])), line('sky', 16 * u))
  marks += path(smooth(p([[640, 62], [672, 78], [704, 60]])), line('pine', 9 * u)) + circle(...at(620, 44), 21 * u, fill('pink'))
  // the shell: a running track that goes round and round
  const turns = 3.25
  const spiral = (inner, outer, from = 0, to = 1) => {
    const n = Math.round(110 * (to - from))
    return Array.from({ length: n + 1 }, (_, i) => { const t = from + ((to - from) * i) / n; return polar(x, y, 62 - t * turns * 360, inner + (outer - inner) * t ** 0.92) })
  }
  marks += circle(x + 10 * u, y + 22 * u, r, fill('clay')) + circle(x, y, r, fill('track'))
  const lane = (off, wide, paint, from = 0.02) => path(smooth(spiral(6 * u + off, r + off * 0.9, from, 1)), line(paint, wide))
  marks += lane(-2 * u, 13 * u, 'chalk', 0) + lane(-42 * u, 5 * u, 'chalk', 0.3) + lane(-80 * u, 5 * u, 'chalk', 0.55)
  // the finish line, where the lanes come out
  const end = 62 - turns * 360
  marks += path(`M${polar(x, y, end, r * 0.745).map(r1).join(' ')}L${polar(x, y, end, r).map(r1).join(' ')}`, line('chalk', 14 * u))
  marks += circle(x, y, r - 4 * u, line('chalk', 12 * u))
  return marks
}
/** The race number pinned on the shell; its words are a note of their own. */
const pins = (x, y, w, h, turn) => group(rect(-w / 2 + 8, -h / 2 + 12, w, h, fill('clay')) + rect(-w / 2, -h / 2, w, h, fill('chalk')) + rect(-w / 2, -h / 2, w, h * 0.2, fill('sky')) + [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => circle(a * (w / 2 - 18), b * (h / 2 - 18), 6, fill('pine'))).join(''), `translate(${x} ${y}) rotate(${turn})`)

/** Breakfast at the finish, in place of the number on a story, whose lower third is no place for words. */
const pancakes = (x, y, turn) => group([44, 22, 0].map((d) => rect(-78, d - 6, 156, 24, fill('fold'), 12) + rect(-78, d - 10, 156, 20, fill('body'), 10)).join('')
  + path('M-58 -8C-30 -18 30 -18 58 -8C64 6 52 8 50 22C48 36 34 34 34 20C32 6 14 10 8 10C-6 10 -8 16 -10 34C-12 48 -28 46 -28 32C-28 14 -44 14 -52 6C-60 0 -62 -4 -58 -8Z', fill('clay')) + rect(-20, -28, 40, 20, fill('butter'), 4) + rect(-20, -28, 40, 7, fill('chalk'), 3), `translate(${x} ${y}) rotate(${turn}) scale(1.22)`)

/** Grass blades along the ground from x to x + w. */
function blades(x, w, y, seed) {
  const next = seeded(seed)
  let d = ''
  for (let at = x; at < x + w; at += 34 + next() * 60) { const h = 16 + next() * 26; d += `M${r1(at)} ${r1(y)}q${r1(2)} ${r1(-h * 0.6)} ${r1(-6 + next() * 4)} ${r1(-h)}M${r1(at + 10)} ${r1(y)}q0 ${r1(-h * 0.5)} ${r1(9)} ${r1(-h * 0.8)}` }
  return path(d, line('pine', 5))
}

/** Two rows of finish line checks across the top. */
const checks = (w, size) => Array.from({ length: Math.ceil(w / size) }, (_, i) => rect(i * size, 0, size, size, fill(i % 2 ? 'chalk' : 'pine')) + rect(i * size, size, size, size, fill(i % 2 ? 'pine' : 'chalk'))).join('')

const slow = (at) => words('slow', { text: 'Slow\n5K', font: HEAD, weight: 700, color: C.pine, tall: 0.84, spacing: -0.055, role: 'title', ...at })
const details = (at) => words('details', { text: 'Saturday, April 17, 9 am\nMillpond Park, the long way', font: NOTE, weight: 700, color: C.pine, tall: 1.3, ...at })
const rule = (at) => words('rule', { text: 'Last one in gets the first pancake.', font: NOTE, weight: 700, color: C.pine, tall: 1.25, ...at })
const bib = (cx, cy, w, h, size, turn) => words('bib', { x: cx - w / 2, y: cy - h / 2 + 17, w, h, text: '01', size, font: HEAD, weight: 700, color: C.pine, align: 'middle', valign: 'middle', turn, role: 'label' })
const ground = (shape, y) => plain('ground', { x: 0, y, w: shape.width, h: shape.height - y, fill: C.grass })

function post() {
  const { width: W, height: H } = SHAPES.post
  const [x, y, r] = [360, 834, 284]
  return [
    page(SHAPES.post, C.lime),
    ground(SHAPES.post, 1096),
    drawing('snail', { x: 0, y: 500, w: W, h: 700, marks: snail(x, y, r) + blades(0, W, 1158, 3) + pins(x, y + 10, 270, 200, -8), palette: C, says: 'A snail in a sweatband with a running track for a shell' }),
    bib(x, y + 10, 170, 156, 112, -8),
    slow({ x: 48, y: 34, w: 879, h: 558, valign: 'bottom', size: 256 }),
    details({ x: 60, y: 1196, w: 980, h: 108, size: 36 }),
  ]
}

function story() {
  const { width: W, height: H } = SHAPES.story
  const [x, y, r] = [374, 1476, 322]
  return [
    page(SHAPES.story, C.lime),
    ground(SHAPES.story, 1800),
    drawing('finish', { x: 0, y: 0, w: W, h: 144, marks: checks(W, 72), palette: C, says: 'The checks of a finish line' }),
    drawing('snail', { x: 0, y: 1090, w: W, h: 780, marks: snail(x, y, r) + blades(0, W, 1858, 3) + pins(x, y + 10, 270, 200, -8) + pancakes(x + 2, y + 18, -8), palette: C, says: 'A snail in a sweatband with a running track for a shell and pancakes on its bib' }),
    slow({ x: 44, y: 231, w: 973, h: 618, valign: 'middle', size: 284 }),
    details({ x: 60, y: 824, w: 980, h: 158, size: 38 }),
    rule({ x: 60, y: 950, w: 980, h: 80, size: 38 }),
  ]
}

function wide() {
  const { width: W, height: H } = SHAPES.wide
  const [x, y, r] = [1216, 556, 352]
  return [
    page(SHAPES.wide, C.lime),
    ground(SHAPES.wide, 890),
    drawing('snail', { x: 0, y: 100, w: W, h: 880, marks: snail(x, y, r) + blades(0, W, 962, 3) + pins(x, y + 10, 300, 222, -8), palette: C, says: 'A snail in a sweatband with a running track for a shell' }),
    bib(x, y + 10, 188, 174, 124, -8),
    slow({ x: 60, y: 50, w: 700, h: 588, valign: 'middle', size: 262 }),
    details({ x: 74, y: 626, w: 780, h: 240, size: 44 }),
  ]
}

export default Object.freeze({
  slug: 'design-slow-5k', title: 'Neighborhood run',
  summary: 'A friendly run as a post, a story and a wide picture: a snail in a sweatband whose shell is the running track.',
  description: describe('The words, the race number included, are text notes, the page and the grass are plain colored notes, and the snail is a drawing you can move.'),
  synonyms: ['run', 'race', 'fun run', '5K', 'walk', 'charity run', 'running club'],
  pages: [{ shape: SHAPES.post, notes: post() }, { shape: SHAPES.story, notes: story() }, { shape: SHAPES.wide, notes: wide() }],
})
