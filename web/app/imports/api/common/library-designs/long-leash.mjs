// A dog walker's card: the leash is in a dreadful tangle on the front, and has been pulled quite straight on the back.
import { SHAPES, along, brushes, circle, describe, drawing, group, oval, page, part, path, r1, words } from './kit.mjs'

const C = Object.freeze({ grass: '#12805c', shade: '#0c6447', leash: '#ffd93b', under: '#0a5239', white: '#fffaf0', patch: '#2b1d1a', gray: '#e3dccd', tongue: '#ff7d8c', red: '#e8432e', cream: '#fffaf0' })
const { fill, line } = brushes(C)
const FONT = 'Space Grotesk'

/** The dog, 100 wide, sitting on y = 0, looking up and out at you. */
const dog = () => path('M30 -8C52 -8 60 -26 54 -42', line('white', 9)) + path('M-22 0C-30 -40 -22 -76 2 -78C28 -78 40 -36 38 0Z', fill('white')) + path('M14 -76C32 -66 40 -34 38 0H22C28 -30 26 -58 14 -76Z', fill('gray')) + path('M10 0C8 -18 18 -32 30 -30C44 -28 46 -10 44 0Z', fill('white')) + path('M44 0C46 -10 44 -28 30 -30C38 -24 38 -10 36 0Z', fill('gray')) + path('M-20 0C-22 -20 -20 -40 -16 -52M-4 0C-4 -16 -4 -30 -4 -40', line('gray', 2.4)) + path('M-28 0C-28 -8 -10 -8 -10 0ZM-10 0C-10 -8 6 -8 6 0Z', fill('white'))
  + path('M-22 -70C-10 -60 14 -60 24 -70L22 -62C12 -52 -10 -52 -20 -62Z', fill('red')) + circle(1, -56, 4.6, fill('leash'))
  + path('M-34 -106C-34 -128 -14 -136 2 -136C22 -136 34 -122 34 -104C34 -84 18 -66 0 -66C-20 -66 -34 -84 -34 -106Z', fill('white')) + path('M4 -136C24 -136 34 -122 34 -104C34 -94 30 -86 24 -80C8 -86 0 -110 4 -136Z', fill('patch'))
  + path('M-28 -124C-44 -132 -56 -116 -54 -92C-52 -80 -42 -80 -38 -90C-34 -100 -32 -112 -28 -124ZM26 -126C42 -136 56 -120 54 -96C52 -84 42 -84 38 -94C34 -104 30 -114 26 -126Z', fill('patch'))
  + circle(-14, -108, 4.6, fill('patch')) + circle(16, -108, 4.6, fill('white')) + circle(16, -108, 3, fill('patch')) + path('M-6 -78C-6 -68 8 -68 8 -78Z', fill('tongue')) + path('M-14 -84Q-6 -76 1 -84Q8 -76 16 -84', line('patch', 2.8)) + oval(1, -93, 7.5, 5.4, fill('patch'))

/** The leash, all over the place: one line, laid a short length at a time, so that it always goes over what is already there. */
function tangle(points, w) {
  const p = along(points, 320)
  let out = ''
  for (let i = 0; i < 320; i += 16) {
    const d = `M${p.slice(Math.max(0, i - 1), i + 17).map(([x, y]) => `${r1(x)} ${r1(y)}`).join('L')}`
    out += path(d, line('under', w * 2.1).replace('stroke-linecap="round"', 'stroke-linecap="butt"')) + path(d, line('leash', w))
  }
  return out
}

const PARTS = Object.freeze([
  part('name', 'the name', { needed: true }), part('work', 'what they do', { needed: true }), part('phone', 'the phone number'), part('place', 'where they work'),
])

function front(shape) {
  const { width: W, height: H } = shape
  const k = H / 192
  const x = W - 74
  const leash = [[-20, 30], [36, 34], [92, 66], [120, 112], [92, 150], [50, 134], [52, 82], [104, 44], [166, 46], [196, 88], [174, 140], [118, 150], [86, 112], [104, 62], [150, 28], [196, 52], [190, 110], [138, 166], [66, 164], [26, 118], [44, 68], [90, 88], [140, 124], [196, 126]].map(([a, b]) => [a, b * k]).concat([[x - 22, H - 84], [x + 4, H - 82]])
  return [
    page(shape, C.grass),
    drawing('leash', { x: 0, y: 0, w: W, h: H, marks: oval(x + 4, H - 24, 50, 7, fill('shade')) + tangle(leash, 4.4) + group(dog(), `translate(${r1(x)} ${r1(H - 24)})`), palette: C, says: 'A pleased dog sitting at the end of a very tangled leash' }),
  ]
}
function back(shape) {
  const { width: W, height: H } = shape
  const m = shape.margin + 6
  const small = { font: FONT, size: 11.5, color: C.cream }
  const y = r1(H * 0.52)
  return [
    page(shape, C.grass),
    drawing('leash', { x: 0, y: y - 11, w: W, h: 22, marks: path(`M-6 ${y}H${W - m - 14}`, line('leash', 4.4)) + circle(W - m - 7, y, 6, line('leash', 3)) + path(`M${W - m - 20} ${y}h7`, line('white', 6)), palette: C, says: 'The same leash, pulled straight' }),
    words('name', { x: m - 6, y: y - 66, w: W - 2 * m + 12, h: 54, size: 33, font: FONT, weight: 700, spacing: -0.04, color: C.cream, tall: 1, valign: 'bottom', role: 'title', one: true, text: 'Juno Park' }),
    words('work', { x: m - 6, y: y + 12, w: 150, h: 40, ...small, text: 'walks dogs' }),
    words('phone', { x: W - m - 144, y: y + 12, w: 150, h: 26, ...small, weight: 700, align: 'right', text: '555 0142' }),
    words('place', { x: W - m - 144, y: y + 38, w: 150, h: 40, ...small, align: 'right', text: 'River North' }),
  ]
}

export default Object.freeze({
  slug: 'design-long-leash', title: 'Business card, dog walker', kind: 'business', parts: PARTS,
  summary: 'A business card for a dog walker: a tangled leash on the front, pulled straight on the back.',
  description: describe('The name, the work, the phone number and the place are each a text note of their own, and the leash is one drawing.', 'business'),
  synonyms: ['business card', 'dog walker', 'pets', 'dog', 'contact'],
  pages: [{ shape: SHAPES.us_front, notes: front(SHAPES.us_front) }, { shape: SHAPES.us_back, notes: back(SHAPES.us_back) }, { shape: SHAPES.eu_front, notes: front(SHAPES.eu_front) }, { shape: SHAPES.eu_back, notes: back(SHAPES.eu_back) }],
})
