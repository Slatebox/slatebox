// A wedding under one enormous dahlia, too large for its page: ring over ring of petals, dark at the rim and light at the
// heart, and two bees who have both found it.
import { SHAPES, brushes, circle, describe, drawing, group, oval, page, part, path, r1, seeded, words } from './kit.mjs'

const C = Object.freeze({ blush: '#ffd3c9', plum: '#520f31', wine: '#8f1240', red: '#cf2348', coral: '#f4524f', salmon: '#ff8a6e', peach: '#ffb48c', butter: '#ffd98f', wing: '#fff4ea', honey: '#f6a81c' })
const { fill, line } = brushes(C)
const FONT = 'Fraunces'

/** One petal pointing up from (0, 0): two halves in two tones, a darker rim that parts it from its neighbors, and a fold. */
const petal = (long, wide, [light, dark, rim]) => {
  const [l, w] = [long, wide / 2]
  const half = (s, k = 1) => `M0 0C${r1(s * w * 0.5 * k)} ${r1(-l * 0.2)} ${r1(s * w * 1.1 * k)} ${r1(-l * 0.5)} ${r1(s * w * 0.9 * k)} ${r1(-l * 0.74)}C${r1(s * w * 0.76 * k)} ${r1(-l * 0.88)} ${r1(s * w * 0.3 * k)} ${r1(-l * 0.93)} 0 ${r1(-l * (k > 1 ? 1.02 : 1))}Z`
  return path(half(-1, 1.1) + half(1, 1.1), fill(rim)) + path(half(-1), fill(light)) + path(half(1), fill(dark)) + path(`M${r1(-w * 0.34)} ${r1(-l * 0.46)}Q${r1(-w * 0.4)} ${r1(-l * 0.66)} ${r1(-w * 0.26)} ${r1(-l * 0.82)}`, line(dark, Math.max(0.8, wide * 0.03)))
}
/** The flower about (0, 0), R to its rim, only the petals `seen` says can be seen. */
function dahlia(R, seen) {
  const rand = seeded(23)
  // from the rim in: how far the tips reach, how many petals, how long, and their two tones
  const rings = [[1, 20, 0.44, ['wine', 'plum', 'plum']], [0.91, 20, 0.42, ['red', 'wine', 'plum']], [0.795, 20, 0.4, ['red', 'wine', 'plum']], [0.685, 18, 0.37, ['coral', 'red', 'wine']], [0.58, 18, 0.33, ['coral', 'red', 'wine']], [0.48, 16, 0.29, ['salmon', 'coral', 'red']],
    [0.385, 14, 0.25, ['salmon', 'coral', 'red']], [0.295, 12, 0.2, ['peach', 'salmon', 'coral']], [0.21, 10, 0.155, ['peach', 'salmon', 'coral']], [0.135, 8, 0.11, ['butter', 'peach', 'salmon']]]
  let out = circle(0, 0, R * 0.62, fill('plum'))
  rings.forEach(([far, n, long, tones], k) => {
    // every other petal first, then the ones that lie over both their neighbors
    for (const i of [...Array(n).keys()].sort((a, b) => (a % 2) - (b % 2) || a - b)) {
      const turn = (360 / n) * (i + (k % 2) / 2) + (rand() - 0.5) * 3
      const l = R * long * (0.97 + rand() * 0.06)
      const from = R * far - l
      const a = ((turn - 90) * Math.PI) / 180
      if (!seen(Math.cos(a) * R * far, Math.sin(a) * R * far, R * 0.2)) continue
      out += group(petal(l, (2 * Math.PI * R * far) / n * 1.16, tones), `rotate(${r1(turn)}) translate(0 ${r1(-from)})`)
    }
  })
  return out + circle(0, 0, R * 0.05, fill('butter')) + Array.from({ length: 6 }, (_, i) => group(petal(R * 0.055, R * 0.04, ['butter', 'peach', 'salmon']), `rotate(${i * 60})`)).join('')
}
/** A bee flying up and to the right, `s` 1: about 60 long. */
const bee = (x, y, s, turn) => group(
  group(oval(-6, -24, 9, 21, fill('wing')) + path('M-6 -5V-38', line('salmon', 1.4)), 'rotate(-24)') + group(oval(8, -23, 8, 19, fill('wing')) + path('M8 -5V-35', line('salmon', 1.4)), 'rotate(14)')
  + `<clipPath id="bee${r1(x)}"><path d="M-30 0C-30 -14 -14 -17 2 -16C18 -15 26 -8 26 0C26 8 18 15 2 16C-14 17 -30 14 -30 0Z"/></clipPath>` + group(path('M-30 0C-30 -14 -14 -17 2 -16C18 -15 26 -8 26 0C26 8 18 15 2 16C-14 17 -30 14 -30 0Z', fill('honey')) + path('M-31 -20H-21V20H-31ZM-13 -20H-5V20H-13ZM4 -20H12V20H4Z', fill('plum')), '', ` clip-path="url(#bee${r1(x)})"`)
  + circle(27, 0, 9, fill('plum')) + path('M32 -6C36 -14 42 -16 46 -15M34 -2C40 -7 46 -7 49 -4', line('plum', 2.2)) + circle(30, -3, 1.8, fill('wing')), `translate(${r1(x)} ${r1(y)}) rotate(${turn}) scale(${s})`)
/** The way a bee came: dots along a curve. */
const trail = (d, w) => path(d, line('plum', w), ` stroke-dasharray="0 ${r1(w * 3.4)}"`)

const PARTS = Object.freeze([
  part('names', 'who is getting married', { needed: true, notes: ['first', 'second'], put: ([a, b, and = 'and']) => ({ first: a, second: b ? `${and} ${b}` : '' }) }),
  part('day', 'the day', { needed: true }), part('time', 'what time it starts'), part('place', 'where it is', { needed: true }), part('reply', 'who to reply to, and by when'),
])
const SAYS = 'A dahlia so large that the page cuts it, and two bees on their way to it'

function invitation() {
  const shape = SHAPES.invitation
  const { width: W } = shape
  const [cx, cy, R] = [W / 2, 34, 272]
  const flower = group(dahlia(R, (x, y, m) => cy + y > -m && Math.abs(x) < cx + m), `translate(${cx} ${cy})`)
  const bees = trail('M-6 356C24 376 50 360 46 334C43 314 24 316 28 334C33 356 60 348 66 326', 2) + bee(72, 310, 0.56, -62) + trail('M486 246C462 258 446 274 440 290', 2) + bee(431, 304, 0.56, 222)
  const small = { font: FONT, size: 16, color: C.plum, align: 'middle' }
  return [
    page(shape, C.blush),
    drawing('dahlia', { x: 0, y: 0, w: W, h: 372, marks: flower + bees, palette: C, says: SAYS }),
    words('first', { x: 40, y: 323, w: 400, h: 89, size: 64, font: FONT, italic: true, color: C.plum, align: 'middle', valign: 'bottom', tall: 1, role: 'title', one: true, text: 'Marisol' }),
    words('second', { x: 40, y: 402, w: 400, h: 94, size: 64, font: FONT, italic: true, color: C.plum, align: 'middle', tall: 1, role: 'title', one: true, text: 'and Theo' }),
    words('day', { x: 60, y: 490, w: 360, h: 32, valign: 'bottom', text: 'Saturday, June 12', ...small, weight: 700 }),
    words('time', { x: 40, y: 522, w: 400, h: 31, text: 'at three in the afternoon', ...small }),
    words('place', { x: 36, y: 549, w: 408, h: 52, text: 'The walled garden, Quill House', ...small }),
    words('reply', { x: 60, y: 599, w: 360, h: 43, valign: 'bottom', text: 'Please reply by May 1: 555 0142', ...small, size: 12.4 }),
  ]
}
/** To send: the flower grows up from the foot of the picture, and the bees come down to it past the words. */
function story() {
  const shape = SHAPES.story
  const { width: W, height: H } = shape
  const [cx, cy, R] = [W / 2, 1858, 600]
  const flower = group(dahlia(R, (x, y, m) => cy + y < H + m && Math.abs(x) < cx + m), `translate(${cx} ${cy})`)
  const bees = trail('M-10 250C90 330 170 300 150 220C136 170 76 190 96 240C130 320 200 420 122 640C70 800 80 960 128 1080', 5) + bee(150, 1130, 1.5, 62) + trail('M1090 520C980 620 950 760 990 900C1010 980 990 1060 950 1130', 5) + bee(926, 1174, 1.5, 122)
  const small = { font: FONT, size: 38, color: C.plum, align: 'middle' }
  return [
    page(shape, C.blush),
    drawing('dahlia', { x: 0, y: 180, w: W, h: H - 180, marks: flower + bees, palette: C, says: SAYS }),
    words('first', { x: 200, y: 280, w: 680, h: 210, size: 152, font: FONT, italic: true, color: C.plum, align: 'middle', valign: 'bottom', tall: 1, role: 'title', one: true, text: 'Marisol' }),
    words('second', { x: 200, y: 470, w: 680, h: 210, size: 152, font: FONT, italic: true, color: C.plum, align: 'middle', tall: 1, role: 'title', one: true, text: 'and Theo' }),
    words('day', { x: 210, y: 716, w: 660, h: 68, valign: 'bottom', text: 'Saturday, June 12', ...small, weight: 700, size: 42 }),
    words('time', { x: 176, y: 784, w: 728, h: 60, text: 'at three in the afternoon', ...small }),
    words('place', { x: 210, y: 866, w: 660, h: 112, text: 'The walled garden,\nQuill House', ...small, tall: 1.25 }),
    words('reply', { x: 220, y: 1010, w: 640, h: 100, text: 'Please reply by May 1:\n555 0142', ...small, size: 35, tall: 1.25 }),
  ]
}

export default Object.freeze({
  slug: 'design-full-bloom', title: 'Wedding in full bloom', kind: 'invitation', parts: PARTS,
  summary: 'A wedding invitation under one enormous dahlia, with two bees on their way to it.',
  description: describe('The names, day, time, place and reply line are each a text note of their own, and the flower and bees are one drawing.', 'invitation'),
  synonyms: ['wedding', 'getting married', 'garden party', 'flowers', 'floral', 'ceremony'],
  pages: [{ shape: SHAPES.invitation, notes: invitation() }, { shape: SHAPES.story, notes: story() }],
})
