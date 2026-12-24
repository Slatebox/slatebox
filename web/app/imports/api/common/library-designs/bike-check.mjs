// Three tips as a diagram: each one's line runs from its words to the part of the bicycle it is about.
import { SHAPES, brushes, circle, describe, drawing, group, oval, page, path, plain, polar, r1, rect, words } from './kit.mjs'

const C = Object.freeze({
  mint: '#9fe8cf', road: '#5fcbab', ink: '#0e2621', red: '#ff3f2e', dark: '#c71f12', white: '#ffffff', steel: '#c3d6d1', gray: '#7e9a93', tan: '#d08a4e', pink: '#ff9fc0',
})
const { fill, line } = brushes(C)
const HEAD = 'IBM Plex Mono'
const TEXT = 'Inter'

// The bicycle in its own space: the back hub at 0,0, wheels 200 in radius, the front hub 588 ahead.
const FRONT = 588
const CRANK = [253, 41]
const wheel = (x, turn) => circle(x, 0, 193, line('ink', 17)) + circle(x, 0, 180, line('tan', 7)) + circle(x, 0, 172, line('steel', 8))
  + path(Array.from({ length: 28 }, (_, i) => { const a = (i / 28) * 360 + turn; const [p, q] = [polar(x, 0, a + (i % 2 ? 62 : -62), 12), polar(x, 0, a, 169)]; return `M${r1(p[0])} ${r1(p[1])}L${r1(q[0])} ${r1(q[1])}` }).join(''), line('gray', 2))
  + circle(x, 0, 15, fill('ink')) + circle(x, 0, 6, fill('steel'))
const tube = (d, w) => path(d, line('red', w)) + path(d, line('pink', w * 0.2), ` transform="translate(${r1(-w * 0.14)} ${r1(-w * 0.2)})"`)

/** The whole bicycle; its lines are in one space, so a larger page draws it larger. */
function bicycle() {
  const [cx, cy] = CRANK
  const crank = (turn, paint) => group(rect(-9, -8, 112, 16, fill(paint), 8) + rect(74, -14, 58, 14, fill('ink'), 5), `translate(${cx} ${cy}) rotate(${turn})`)
  const teeth = path(Array.from({ length: 32 }, (_, i) => { const [p, q] = [polar(cx, cy, i * 11.25, 47), polar(cx, cy, i * 11.25, 54)]; return `M${r1(p[0])} ${r1(p[1])}L${r1(q[0])} ${r1(q[1])}` }).join(''), line('ink', 5))
  // the chain: over both wheels of it, its links as dashes
  const chain = `M2 -25L${cx + 4} ${cy - 53}A53 53 0 0 1 ${cx + 4} ${cy + 53}L-4 25A25 25 0 0 1 2 -25Z`
  return wheel(0, 0) + wheel(FRONT, 5)
    + crank(200, 'gray')
    // the back of the frame, then the front
    + tube(`M0 0L166 -248`, 12) + tube(`M0 0L${cx} ${cy}`, 14)
    + path('M160 -262L142 -326', line('steel', 14)) + path('M74 -338C104 -350 134 -346 168 -340C186 -338 206 -338 212 -330C208 -320 178 -322 152 -314C122 -306 84 -310 74 -338Z', fill('ink'))
    + path(`M496 -213C510 -150 524 -70 ${FRONT} 0`, line('dark', 17)) + path(`M496 -213C510 -150 524 -70 ${FRONT} 0`, line('red', 10))
    + tube(`M168 -242L478 -270`, 18) + tube(`M494 -222L${cx} ${cy}`, 22) + tube(`M${cx} ${cy}L160 -264`, 19)
    + path('M498 -206L470 -294', line('dark', 26)) + path('M470 -294L466 -306', line('ink', 24))
    // a bottle in its cage
    + group(rect(-17, -58, 34, 92, fill('white'), 9) + rect(-11, -78, 22, 24, fill('ink'), 6) + rect(-17, -30, 34, 12, fill('red')) + path('M-21 -8H21M-21 18H21', line('ink', 5)), 'translate(392 -122) rotate(43)')
    // the bars, the lever and its cable
    + path('M466 -310L528 -326', line('steel', 15)) + path('M528 -326C566 -334 604 -330 606 -290C608 -248 572 -232 532 -234', line('ink', 16)) + path('M572 -332C586 -344 604 -342 610 -326L602 -306C590 -314 580 -318 572 -332Z', fill('ink'))
    + path('M604 -324C632 -306 634 -266 616 -236', line('steel', 9)) + path('M596 -336C640 -372 560 -392 500 -300', line('ink', 4))
    + group(path('M-15 -10Q0 -24 15 -10L18 22M-15 -10L-18 22', line('ink', 7)) + rect(-24, 16, 12, 22, fill('ink'), 3) + rect(12, 16, 12, 22, fill('ink'), 3), 'translate(503 -196) rotate(-14)')
    + path(chain, line('ink', 11)) + path(chain, line('steel', 5), ' stroke-dasharray="1 11"') + circle(0, 0, 22, fill('ink')) + circle(0, 0, 10, fill('steel'))
    + circle(cx, cy, 47, line('ink', 9)) + teeth + path([0, 72, 144, 216, 288].map((a) => { const [p, q] = polar(cx, cy, a + 10, 44); return `M${cx} ${cy}L${r1(p)} ${r1(q)}` }).join(''), line('ink', 9))
    + crank(20, 'steel') + circle(cx, cy, 13, fill('ink')) + circle(cx, cy, 5, fill('steel'))
}
/** A tip's line, from under its words to the part, ending in a ring. `turns` are the corners it takes. */
function lead(points) {
  const r = 34
  let d = `M${points[0][0]} ${points[0][1]}`
  for (let i = 1; i < points.length - 1; i++) {
    const [a, b, c] = [points[i - 1], points[i], points[i + 1]]
    const toward = (p, q) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [r1(p[0] + ((q[0] - p[0]) / l) * r), r1(p[1] + ((q[1] - p[1]) / l) * r)] }
    d += `L${toward(b, a).join(' ')}Q${b.join(' ')} ${toward(b, c).join(' ')}`
  }
  const [x, y] = points.at(-1)
  // the ring has a white edge, so it shows on the black tire too
  return path(`${d}L${x} ${y - 33}`, line('ink', 6)) + circle(x, y, 31, line('white', 15)) + circle(x, y, 31, line('ink', 6)) + circle(x, y, 9, fill('white'))
}

const bike = (at, x, y, flip = 1, s = 1) => drawing('bicycle', { ...at, marks: group(oval(294, 204, 420, 11, fill('ink', 0.28)) + bicycle(), `translate(${x} ${y}) scale(${flip * s} ${s})`), palette: C, says: 'A red bicycle seen from the side' })
const lines = (at, marks) => drawing('lines', { ...at, marks, palette: C, says: 'A line from each tip to its part: the tire, the brake lever and the chain' })
const TIPS = [['air', 'Air.', 'Press each tire. It should barely give.'], ['brakes', 'Brakes.', 'Squeeze both. The wheels should lock.'], ['chain', 'Chain.', 'Pedal backward. It should run quiet.']]
/** Tip number k at (x, y): its word in a note `tall` high, and under it how to check it, in `lines` lines and `room` high. */
function tip(k, { x, y, w, tall, room, big, small, lines = 1 }) {
  const [id, name, says] = TIPS[k]
  const how = lines > 1 ? says.replace('. ', '.\n') : says
  return [
    words(id, { x, y, w, h: tall, text: name, size: big, font: HEAD, weight: 700, color: C.ink, tall: 1, spacing: -0.05, valign: 'bottom', role: 'title' }),
    words(`${id}_how`, { x: x + 5, y: y + tall, w, h: room, text: how, size: small, font: TEXT, weight: 500, color: C.ink, tall: lines > 1 ? 1.25 : 1.12 }),
  ]
}
const before = (at) => words('before', { text: 'Ten seconds before you ride', font: TEXT, weight: 700, color: C.ink, role: 'title', ...at })

/** Where a part is on the page, for a bicycle whose back hub is at (x, y); flip -1 when it faces left. */
const parts = (x, y, flip = 1, s = 1) => ({ tire: [x + 748 * flip * s, y - 118 * s], lever: [x + 620 * flip * s, y - 266 * s], chain: [x + 58 * flip * s, y - 24 * s] })
const road = (W, H, y) => plain('road', { x: 0, y, w: W, h: H - y, fill: C.road })
/** The three tips one under the other, `step` apart, each line leaving to the right and dropping to its part. */
function stacked(top, step, sizes, { tire, lever, chain }) {
  const rule = (k) => top + k * step + sizes.tall + sizes.room + 2
  return {
    words: [0, 1, 2].flatMap((k) => tip(k, { x: 50, y: top + k * step, w: [900, 900, 785][k], ...sizes })),
    marks: [tire, lever, chain].map((part, k) => lead([[62, rule(k)], [part[0], rule(k)], part])).join(''),
  }
}

function post() {
  const { width: W, height: H } = SHAPES.post
  const [bx, by] = [246, 1088]
  const tips = stacked(131, 202, { big: 84, tall: 120, small: 36, room: 76 }, parts(bx, by))
  return [
    page(SHAPES.post, C.mint),
    road(W, H, by + 200),
    bike({ x: 0, y: 640, w: W, h: 670 }, bx, by),
    lines({ x: 40, y: 280, w: 1010, h: 870 }, tips.marks),
    before({ x: 54, y: 57, w: 859, h: 105, valign: 'top', size: 60 }),
    ...tips.words,
  ]
}
function story() {
  const { width: W, height: H } = SHAPES.story
  const [bx, by] = [246, 1510]
  const tips = stacked(354, 236, { big: 112, tall: 157, small: 38, room: 76 }, parts(bx, by))
  return [
    page(SHAPES.story, C.mint),
    road(W, H, by + 200),
    bike({ x: 0, y: 1100, w: W, h: 632 }, bx, by),
    lines({ x: 40, y: 510, w: 1010, h: 1100 }, tips.marks),
    before({ x: 54, y: 266, w: 873, h: 129, valign: 'top', size: 61 }),
    ...tips.words,
  ]
}
function wide() {
  const { width: W, height: H } = SHAPES.wide
  const [bx, by, s] = [1480, 812, 1.1]
  const { tire, lever, chain } = parts(bx, by, -1, s)
  const rule = 394
  const sizes = { y: 38, big: 84, tall: 200, small: 44, room: 150, lines: 2 }
  return [
    page(SHAPES.wide, C.mint),
    road(W, H, by + 200 * s),
    bike({ x: 600, y: 370, w: 1160, h: 700 }, bx, by, -1, s),
    lines({ x: 60, y: 360, w: 1800, h: 500 }, lead([[78, rule], [tire[0], rule], tire]) + lead([[1310, rule], [lever[0], rule], lever]) + lead([[1826, rule], [chain[0], rule], chain])),
    ...tip(0, { x: 66, w: 700, ...sizes }), ...tip(1, { x: 792, w: 570, ...sizes }), ...tip(2, { x: 1410, w: 462, ...sizes }),
    before({ x: 68, y: 560, w: 553, h: 437, valign: 'top', size: 82, text: 'Ten seconds\nbefore\nyou ride' }),
  ]
}

export default Object.freeze({
  slug: 'design-bike-check', title: 'Three quick tips',
  summary: 'Tips as a post, a story and a wide picture: three short checks, each with a line to the part of the bicycle it is about.',
  description: describe('The words are text notes, the page and the road are plain colored notes, and the bicycle and the lines to it are drawings you can move.'),
  synonyms: ['tips', 'how to', 'checklist', 'safety', 'bike', 'explainer'],
  pages: [{ shape: SHAPES.post, notes: post() }, { shape: SHAPES.story, notes: story() }, { shape: SHAPES.wide, notes: wide() }],
})
