// A two for one class pass, for a dance class. The steps cross the floor in two shoes, and both are left ones.
import { SHAPES, brushes, circle, describe, drawing, group, page, path, r1, rect, smooth, words } from './kit.mjs'

const C = Object.freeze({
  floor: '#0d4f55', plank: '#115b61', gap: '#0a4248', cream: '#fff0d8', coral: '#ff6a4d', brick: '#c43f2a', gold: '#ffc145', amber: '#cc8a14', sole: '#f7d9b0', chalk: '#bfe5dc',
})
const { fill, line, stop } = brushes(C)
const HEAD = 'Fraunces'
const TEXT = 'Inter'

/**
 * A herringbone floor over a w x h page: the planks that lean the other way, as one drawing. The planks fade
 * out into the plain floor within `from` of (x, y), where the headline is, and are whole again at `to`. */
function parquet(w, h, [x, y, from, to], long = 210, wide = 52) {
  const turn = Math.SQRT1_2
  let [planks, joints] = ['', '']
  const reach = Math.ceil((w + h) / long) + 2
  const steps = Math.ceil(long / wide)
  for (let j = -reach; j <= reach; j++) {
    for (let i = -reach * steps; i <= reach * steps * 2; i++) {
      const [ox, oy] = [i * wide + j * long, i * wide - j * long]
      const corners = [[long, wide - long], [long + wide, wide - long], [long + wide, wide], [long, wide]].map(([a, b]) => [((a + ox) - (b + oy)) * turn + w / 2, ((a + ox) + (b + oy)) * turn - long])
      if (corners.every(([x, y]) => x < 0 || x > w || y < 0 || y > h)) continue
      planks += `M${corners.map((p) => p.map(Math.round).join(' ')).join('L')}Z`
      const other = [[0, 0], [long, 0]].map(([a, b]) => [((a + ox) - (b + oy)) * turn + w / 2, ((a + ox) + (b + oy)) * turn - long])
      joints += `M${other.map((p) => p.map(Math.round).join(' ')).join('L')}`
    }
  }
  const fade = (name) => `<radialGradient id="${name}" gradientUnits="userSpaceOnUse" cx="${x}" cy="${y}" r="${to}">${stop(name, 0, 0)}${stop(name, r1((from / to) * 100) / 100, 0)}${stop(name, 1)}</radialGradient>`
  return `<defs>${fade('plank')}${fade('gap')}</defs>` + path(planks, 'fill="url(#plank)"') + path(planks + joints, 'fill="none" stroke="url(#gap)" stroke-width="3"')
}

// Both shoes are left ones: the big toe is on the right side of each. About 200 long, toe up, round (0, 0).
const OUTLINE = 'M12 -104C38 -104 49 -76 46 -46C43 -18 33 2 34 28C36 62 34 101 2 102C-32 102 -38 64 -33 28C-30 4 -47 -14 -46 -42C-45 -70 -22 -103 12 -104Z'
const laced = () => path(OUTLINE, fill('gap', 0.75), ' transform="translate(9 13)"') + path(OUTLINE, fill('gold')) + path('M-43 -56C-22 -40 24 -42 46 -62', line('amber', 5)) + path('M12 -96C-14 -94 -34 -72 -38 -52', line('cream', 5, 0.8))
  + path('M-18 -30C-20 6 -28 40 -22 64C-16 92 18 92 22 64C28 40 18 6 20 -34C8 -40 -8 -38 -18 -30Z', fill('amber')) + path('M-14 26C-20 46 -20 60 -16 70C-8 86 12 86 17 70C22 56 18 42 14 26Z', fill('sole')) + path('M-22 -22L24 -10M24 -26L-22 -6M-23 -4L22 8M22 -8L-24 12', line('cream', 6)) + path('M-4 -30C-34 -48 -40 -20 -4 -28C30 -50 38 -24 0 -28', line('cream', 5))
  + [[-14, -74], [2, -80], [18, -78], [-4, -66], [12, -66]].map(([x, y]) => circle(x, y, 3.2, fill('amber'))).join('')
const strapped = () => path(OUTLINE, fill('gap', 0.75), ' transform="translate(9 13)"') + path(OUTLINE, fill('coral')) + path('M16 -95C-10 -92 -30 -72 -35 -54', line('cream', 5, 0.8))
  + path('M-28 -34C-20 -52 20 -56 34 -38C26 -10 24 14 25 34C26 66 24 90 1 91C-24 90 -28 64 -24 34C-22 10 -34 -14 -28 -34Z', fill('brick')) + path('M-20 -30C-14 -42 16 -44 26 -32C20 -8 17 14 18 34C19 62 18 83 1 83C-17 83 -20 60 -17 34C-15 10 -26 -14 -20 -30Z', fill('sole')) + path('M-34 14C-14 2 16 2 34 12', line('coral', 17)) + path('M-34 14C-14 2 16 2 34 12', line('brick', 3, 0.7), ' transform="translate(0 11)"') + circle(30, 11, 8, fill('gold')) + rect(-3, 58, 8, 12, fill('coral'), 3)

/** Points `step` apart along a curve, with the way it is going there. */
function along(points, step, from) {
  // the same curve as smooth(), sampled
  const at = (i) => points[Math.max(0, Math.min(points.length - 1, i))]
  const line = []
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b, c, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
    const [p, q] = [[b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6], [c[0] - (e[0] - b[0]) / 6, c[1] - (e[1] - b[1]) / 6]]
    for (let k = 0; k < 40; k++) { const t = k / 40; const u = 1 - t; line.push([0, 1].map((n) => u ** 3 * b[n] + 3 * u * u * t * p[n] + 3 * u * t * t * q[n] + t ** 3 * c[n])) }
  }
  const out = []
  let gone = step * from
  for (let i = 1; i < line.length; i++) {
    const [dx, dy] = [line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]]
    gone += Math.hypot(dx, dy)
    if (gone < step) continue
    gone -= step
    // how far the line bends away over half a shoe's length: a shoe on the inside of a bend stands that much farther off
    const [near, far] = [line[Math.max(0, i - 24)], line[Math.min(line.length - 1, i + 24)]]
    const long = Math.hypot(dx, dy) || 1
    const bend = [near, far].reduce((sum, q) => sum + (dx * (q[1] - line[i][1]) - dy * (q[0] - line[i][0])) / long, 0) / 2
    out.push({ x: line[i][0], y: line[i][1], turn: (Math.atan2(dy, dx) * 180) / Math.PI, bend })
  }
  return out
}
/** The dance: a chalk line with an arrow at its end, and a shoe to each side of it, step by step. */
function dance(points, { step = 168, s = 1, apart = 66, from = 0.5 } = {}) {
  const [x, y] = points.at(-1)
  const [px, py] = points.at(-2)
  const turn = (Math.atan2(y - py, x - px) * 180) / Math.PI
  let marks = path(smooth(points), `${line('chalk', 6)} stroke-dasharray="2 22"`) + group(path('M-30 -26L4 0L-30 26', line('chalk', 8)), `translate(${r1(x)} ${r1(y)}) rotate(${r1(turn)})`)
  along(points, step, from).forEach((at, i) => {
    if (Math.hypot(at.x - x, at.y - y) < 150) return
    marks += group(i % 2 ? strapped() : laced(), `translate(${r1(at.x)} ${r1(at.y)}) rotate(${r1(at.turn + 90)}) translate(${r1(i % 2 ? apart + Math.max(0, at.bend) * 0.45 : -apart - Math.max(0, -at.bend) * 0.45)} 0) rotate(${i % 2 ? 9 : -9}) scale(${s})`)
  })
  return marks
}

const feet = (at) => words('feet', { text: 'Two\nleft\nfeet?', font: HEAD, italic: true, color: C.cream, tall: 0.86, spacing: -0.03, role: 'title', ...at })
const deal = (at) => words('deal', { text: 'Two people, one price.', font: TEXT, weight: 800, color: C.gold, tall: 1.12, spacing: -0.02, role: 'subtitle', ...at })
const details = (at) => words('details', { text: 'Beginner swing, Thursdays at 7\nGarnet Hall, shoes are optional', font: TEXT, weight: 500, color: C.cream, tall: 1.38, ...at })
const floor = (shape, calm) => drawing('floor', { x: 0, y: 0, w: shape.width, h: shape.height - 1, marks: parquet(shape.width, shape.height, calm), palette: C, says: 'A herringbone dance floor' })
const steps = (box, points, more) => drawing('steps', { ...box, marks: dance(points, more), palette: C, says: 'Dance steps across the floor in two left shoes' })

function post() {
  const { width: W } = SHAPES.post
  return [
    page(SHAPES.post, C.floor),
    floor(SHAPES.post, [285, 380, 370, 560]),
    steps({ x: 0, y: 0, w: W, h: 1090 }, [[960, -90], [930, 120], [856, 330], [826, 520], [896, 670], [930, 800], [850, 905], [680, 912], [480, 915], [290, 900], [90, 925]]),
    feet({ x: 52, y: 33, w: 575, h: 649, valign: 'bottom', size: 214 }),
    deal({ x: 48, y: 1046, w: 648, h: 90, valign: 'bottom', size: 58 }),
    details({ x: 50, y: 1131.5, w: 702, h: 163, valign: 'middle', size: 45 }),
  ]
}

function story() {
  const { width: W, height: H } = SHAPES.story
  return [
    page(SHAPES.story, C.floor),
    floor(SHAPES.story, [400, 740, 540, 700]),
    steps({ x: 0, y: 0, w: W, h: H - 2 }, [[-90, 120], [120, 130], [360, 90], [620, 110], [820, 230], [890, 430], [830, 640], [860, 830], [912, 990], [905, 1200], [780, 1350], [560, 1360], [330, 1400], [220, 1560], [300, 1730], [520, 1780], [760, 1700], [930, 1720]], { s: 1.05, step: 178 }),
    feet({ x: 52, y: 282, w: 519, h: 649, valign: 'bottom', size: 214 }),
    deal({ x: 48, y: 922, w: 582, h: 111, valign: 'middle', size: 52 }),
    details({ x: 50, y: 1030, w: 718, h: 166, valign: 'top', size: 46 }),
  ]
}

function wide() {
  const { width: W, height: H } = SHAPES.wide
  return [
    page(SHAPES.wide, C.floor),
    floor(SHAPES.wide, [400, 560, 560, 760]),
    steps({ x: 740, y: 0, w: W - 740, h: H - 2 }, [[1900, -80], [1800, 120], [1620, 220], [1400, 180], [1160, 190], [1000, 330], [1040, 530], [1220, 620], [1440, 560], [1640, 560], [1770, 700], [1720, 880], [1520, 940], [1300, 900], [1110, 940]], { s: 1.05, step: 178 }),
    feet({ x: 66, y: 35, w: 530, h: 691, valign: 'bottom', size: 228 }),
    deal({ x: 68, y: 736.5, w: 626, h: 119, valign: 'middle', size: 56 }),
    details({ x: 70, y: 850, w: 718, h: 166, valign: 'top', size: 46 }),
  ]
}

export default Object.freeze({
  slug: 'design-two-left-feet', title: 'Two for one class pass',
  summary: 'A two for one dance class pass as a post, a story and a wide picture: steps across the floor in two left shoes.',
  description: describe('The words are text notes, the floor’s color is a plain colored note, and the planks and the dance steps are drawings you can move.'),
  synonyms: ['dance class', 'two for one', 'class pass', 'lessons', 'studio', 'workshop', 'bring a friend'],
  pages: [{ shape: SHAPES.post, notes: post() }, { shape: SHAPES.story, notes: story() }, { shape: SHAPES.wide, notes: wide() }],
})
