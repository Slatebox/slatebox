// A wedding as a reef knot: two ropes, one for each of them, and each name is the color of its rope. A reef knot holds
// because both ends of each rope leave on the same side of the other's loop, which is how it is drawn here.
import { SHAPES, along, brushes, describe, drawing, group, page, part, path, r1, smooth, words } from './kit.mjs'

const C = Object.freeze({ pine: '#0b3b33', deep: '#062a25', coral: '#ff7a59', rust: '#a8321c', cream: '#fff0d6', sand: '#b58b4e' })
const { line } = brushes(C)
const HEAD = 'Abril Fatface'
const TEXT = 'Fraunces'

/** A laid rope along points: its body, a dark edge, and the strands that wind round it. */
function rope(points, w, [body, dark]) {
  const d = smooth(points)
  let long = 0
  for (let i = 1; i < points.length; i++) long += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1])
  const n = Math.round(long / (w * 0.5))
  const strands = along(points, n).map(([x, y, nx, ny]) => {
    const [tx, ty] = [ny, -nx] // the way the rope runs
    const at = (across, on) => `${r1(x + nx * across * w + tx * on * w)} ${r1(y + ny * across * w + ty * on * w)}`
    return `M${at(-0.44, -0.42)}C${at(-0.2, -0.36)} ${at(0.2, 0.36)} ${at(0.44, 0.42)}`
  }).join('')
  return [path(d, line('deep', w * 1.3)) + path(d, line(dark, w)), path(d, line(body, w * 0.88)) + path(strands, line(dark, w * 0.075))]
}

/** The knot about (0, 0), its ropes 100 wide. `left` and `right` are where each rope's two ends go, from the outside in. */
function knot(left, right) {
  const loop = (s) => [[-250, -76], [-120, -98], [0, -156], [116, -222], [236, -200], [306, -104], [318, 0], [306, 104], [236, 200], [116, 222], [0, 156], [-120, 98], [-250, 76]].map(([x, y]) => [x * s, y])
  const one = [...left[0], ...loop(1), ...left[1]]
  const two = [...right[0], ...loop(-1), ...right[1]]
  const coral = ['coral', 'rust'], cream = ['cream', 'sand']
  // the cream rope goes over again where the two cross in the middle, above and below: the same rope, seen through a
  // window that follows it from one clear stretch to the next
  const way2 = along(two, 400)
  const over = (way, name) => {
    // its shade stops a little before its body does, so neither end of the window shows
    const window = (far) => {
      const seg = way2.filter(([x, y]) => x > -far && x < far && y * way > 90)
      const d = [...seg.map(([x, y, nx, ny]) => [x + nx * 66, y + ny * 66]), ...seg.map(([x, y, nx, ny]) => [x - nx * 66, y - ny * 66]).reverse()].map((p) => p.map(r1).join(' ')).join('L')
      return `<path d="M${d}Z"/>`
    }
    const [shade, body] = rope(two, 100, cream)
    return `<clipPath id="${name}">${window(104)}</clipPath><clipPath id="${name}2">${window(118)}</clipPath>` + group(shade, '', ` clip-path="url(#${name})"`) + group(body, '', ` clip-path="url(#${name}2)"`)
  }
  return rope(two, 100, cream).join('') + rope(one, 100, coral).join('') + over(-1, 'above') + over(1, 'below')
}

const PARTS = Object.freeze([
  part('names', 'who is getting married', { needed: true, notes: ['first', 'second'], put: ([a, b]) => ({ first: a, second: b ? `& ${b}` : '' }) }),
  part('day', 'the day', { needed: true }), part('time', 'what time it starts'), part('place', 'where it is', { needed: true }), part('reply', 'who to reply to, and by when'),
])

const SAYS = 'A coral rope and a cream rope tied in a reef knot'

function invitation() {
  const shape = SHAPES.invitation
  const { width: W } = shape
  const [cx, cy, s] = [W / 2, 270, 0.46]
  const to = (x, y) => [(x - cx) / s, (y - cy) / s]
  const marks = group(knot([[to(-80, 120), to(20, 206)], [to(20, 334), to(-80, 420)]], [[to(W + 80, 120), to(W - 20, 206)], [to(W - 20, 334), to(W + 80, 420)]]), `translate(${cx} ${cy}) scale(${s})`)
  const small = { font: TEXT, size: 16, color: C.cream }
  return [
    page(shape, C.pine),
    drawing('ropes', { x: 0, y: 134, w: W, h: 272, marks, palette: C, says: SAYS }),
    words('first', { x: 30, y: 12, w: 420, h: 125, size: 84, font: HEAD, color: C.coral, tall: 0.95, role: 'title', one: true, valign: 'bottom', text: 'Nell' }),
    words('second', { x: 30, y: 402, w: 420, h: 125, size: 84, font: HEAD, color: C.cream, align: 'right', tall: 0.95, role: 'title', one: true, text: '& Idris' }),
    words('what', { x: 30, y: 533, w: 190, h: 52, text: 'are tying the knot', italic: true, ...small, tall: 1.2 }),
    words('day', { x: 204, y: 522, w: 246, h: 34, valign: 'bottom', text: 'Saturday, May 15', align: 'right', ...small, weight: 700 }),
    words('time', { x: 204, y: 556, w: 246, h: 34, text: 'at four o’clock', align: 'right', ...small }),
    words('reply', { x: 30, y: 582, w: 190, h: 61, valign: 'bottom', text: 'Say yes by April 10\n555 0187', ...small, size: 12.4, tall: 1.3 }),
    words('place', { x: 222, y: 582, w: 228, h: 61, align: 'right', valign: 'bottom', text: 'The Boathouse\nTarn Lane, Harrow Bay', ...small, tall: 1.25, size: 15 }),
  ]
}
/** To send: the ropes come down both sides of the words from the top, and the knot hangs under them. */
function story() {
  const shape = SHAPES.story
  const { width: W, height: H } = shape
  const [cx, cy, s] = [W / 2, 1500, 0.86]
  const to = (x, y) => [(x - cx) / s, (y - cy) / s]
  const side = (m) => [[to(m(66), -80), to(m(58), 400), to(m(70), 900), to(m(92), 1230), to(m(196), 1408)], [to(m(196), 1592), to(m(100), 1760), to(m(80), H + 80)]]
  const marks = group(knot(side((x) => x), side((x) => W - x)), `translate(${cx} ${cy}) scale(${s})`)
  const small = { font: TEXT, size: 38, color: C.cream, align: 'middle' }
  return [
    page(shape, C.pine),
    drawing('ropes', { x: 0, y: 0, w: W, h: H, marks, palette: C, says: SAYS }),
    words('first', { x: 150, y: 270, w: 780, h: 257, size: 174, font: HEAD, color: C.coral, align: 'middle', tall: 0.95, role: 'title', one: true, valign: 'bottom', text: 'Nell' }),
    words('second', { x: 150, y: 520, w: 780, h: 257, size: 174, font: HEAD, color: C.cream, align: 'middle', tall: 0.95, role: 'title', one: true, text: '& Idris' }),
    words('what', { x: 190, y: 774, w: 700, h: 66, text: 'are tying the knot', italic: true, ...small, size: 44 }),
    words('day', { x: 190, y: 856, w: 700, h: 66, valign: 'bottom', text: 'Saturday, May 15', ...small, weight: 700, size: 42 }),
    words('time', { x: 190, y: 922, w: 700, h: 62, text: 'at four o’clock', ...small }),
    words('place', { x: 190, y: 1000, w: 700, h: 112, text: 'The Boathouse\nTarn Lane, Harrow Bay', ...small, tall: 1.25 }),
    words('reply', { x: 210, y: 1132, w: 660, h: 104, text: 'Say yes by April 10\n555 0187', ...small, size: 35, tall: 1.25 }),
  ]
}

export default Object.freeze({
  slug: 'design-reef-knot', title: 'Wedding, tying the knot', kind: 'invitation', parts: PARTS,
  summary: 'A wedding invitation with two ropes tied in a reef knot, and each name in the color of its rope.',
  description: describe('The names, day, time, place and reply line are each a text note of their own, and the ropes are one drawing.', 'invitation'),
  synonyms: ['wedding', 'getting married', 'marriage', 'ceremony', 'save the date'],
  pages: [{ shape: SHAPES.invitation, notes: invitation() }, { shape: SHAPES.story, notes: story() }],
})
