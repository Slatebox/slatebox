// A folded thank-you card: an elephant whose trunk goes off the front, round the fold, and comes out on the back holding a flower.
import { SHAPES, along, brushes, circle, describe, drawing, group, oval, page, part, path, polar, r1, taper, words } from './kit.mjs'

const C = Object.freeze({ sky: '#8fd3c4', gray: '#7683a8', dark: '#566285', shade: '#657198', light: '#96a3c6', ear: '#e79aa8', blush: '#d67f92', ink: '#1f2440', cream: '#fff6e0', red: '#e5432f', rust: '#b92d1b', sun: '#ffc53a', leaf: '#1f6e54' })
const { fill, line } = brushes(C)
const HEAD = 'Fraunces'
const HAND = 'Caveat'

/** The trunk: thick to thin along `points`, darker on its under side, with a crease every little way. */
function trunk(points, widths, id, creases, from = 0) {
  const d = taper(points, widths)
  const at = (t) => { const k = t * (widths.length - 1); const j = Math.min(widths.length - 2, Math.floor(k)); return widths[j] + (widths[j + 1] - widths[j]) * (k - j) }
  const fine = along(points, 90)
  // the shade starts at nothing and grows, so it never begins with an edge
  const inner = fine.slice(from).map(([x, y, nx, ny], i) => { const w = at((i + from) / 90); const k = 0.5 - 0.27 * Math.min(1, from ? i / 26 : 1); return `${r1(x - nx * w * k)} ${r1(y - ny * w * k)}` })
  const outer = fine.slice(from).map(([x, y, nx, ny], i) => { const w = at((i + from) / 90); return `${r1(x - nx * w * 0.6)} ${r1(y - ny * w * 0.6)}` }).reverse()
  const lines = along(points, creases).slice(from ? 2 : 1, -1).map(([x, y, nx, ny], i) => { const w = at((i + (from ? 2 : 1)) / creases); return `M${r1(x + nx * w * 0.46)} ${r1(y + ny * w * 0.46)}Q${r1(x + nx * w * 0.1 + ny * w * 0.12)} ${r1(y + ny * w * 0.1 - nx * w * 0.12)} ${r1(x - nx * w * 0.1)} ${r1(y - ny * w * 0.1)}` }).join('')
  return `<clipPath id="${id}"><path d="${d}"/></clipPath>` + path(d, fill('gray')) + group(path(`M${inner.join('L')}L${outer.join('L')}Z`, fill('shade')) + path(lines, line('dark', 3)), '', ` clip-path="url(#${id})"`)
}
/** One big ear, its root at (0, 0), spreading to the left. */
const ear = () => path('M6 -78C-40 -150 -150 -158 -186 -96C-214 -44 -200 40 -160 88C-124 128 -50 118 6 60Z', fill('gray')) + path('M-6 -64C-46 -122 -134 -130 -164 -82C-188 -38 -176 32 -144 70C-114 100 -50 92 -6 44Z', fill('ear')) + path('M-22 -40C-60 -84 -112 -92 -140 -62M-26 0C-70 -30 -126 -30 -152 0M-28 34C-66 24 -104 32 -130 56', line('blush', 5))
/** A red flower on its stalk, its face at (0, 0). */
function flower(s) {
  let out = path('M0 0C8 40 -6 80 6 128', line('leaf', 9)) + path('M2 76C-30 70 -52 48 -54 26C-26 28 0 44 2 76ZM2 98C30 90 46 72 48 52C22 56 2 72 2 98Z', fill('leaf'))
  for (const [k, color] of [[1, 'rust'], [0.92, 'red']]) for (let i = 0; i < 7; i++) { const [x, y] = polar(0, 0, i * (360 / 7) + 8, 34 * k); out += oval(x, y, 33 * k, 21 * k, fill(color), i * (360 / 7) + 8) }
  return group(out + circle(0, 0, 19, fill('rust')) + circle(0, 0, 16, fill('sun')) + [0, 72, 144, 216, 288].map((a) => { const [x, y] = polar(0, 0, a, 8.5); return circle(x, y, 2.4, fill('rust')) }).join(''), `scale(${s})`)
}

const PARTS = Object.freeze([
  part('to', 'who is being thanked', { needed: true, put: (n) => ({ to: `Dear ${n},` }) }), part('why', 'what they did', { needed: true }), part('from', 'who it is from', { needed: true }),
])

/** The trunk crosses the fold 470 px down and 64 px thick, on both sides of it. */
function front() {
  const shape = SHAPES.front
  const { width: W, height: H } = shape
  const face = path('M-112 -40C-116 -128 -62 -176 0 -176C62 -176 116 -128 112 -40C110 26 84 62 62 84C30 108 -30 108 -62 84C-84 62 -110 26 -112 -40Z', fill('gray')) + path('M-70 -128C-44 -158 -14 -164 10 -162', line('light', 9)) + path('M-10 -176C-16 -192 -10 -204 -2 -212M2 -176C4 -190 12 -200 22 -204M-20 -173C-32 -186 -34 -196 -32 -206', line('dark', 5))
    + [-1, 1].map((k) => circle(k * 58, -38, 11, fill('ink')) + circle(k * 58 - 3.5, -42, 3.6, fill('cream')) + path(`M${k * 40} -64Q${k * 58} -76 ${k * 78} -62`, line('dark', 6)) + oval(k * 84, 0, 17, 11, fill('ear', 0.75))).join('')
  const tusk = (k) => path(`M${k * 50} 70C${k * 62} 104 ${k * 84} 124 ${k * 104} 122C${k * 96} 96 ${k * 88} 76 ${k * 78} 56Z`, fill('cream'))
  const body = path('M-150 330C-150 180 -96 60 0 60C96 60 158 180 158 330Z', fill('dark'))
  return [
    page(shape, C.sky),
    drawing('elephant', { x: 0, y: 176, w: W, h: H - 176, marks: group(body + group(ear(), 'translate(-84 -44)') + group(ear(), 'translate(84 -44) scale(-1 1)') + face + tusk(1) + tusk(-1), 'translate(262 416)') + trunk([[262, 392], [264, 450], [252, 520], [196, 566], [122, 556], [58, 504], [0, 470], [-50, 450]], [92, 96, 88, 78, 70, 66, 64, 62], 'trunk', 20, 14), palette: C, says: 'An elephant whose trunk goes off the left edge of the card' }),
    words('what', { x: 26, y: 24, w: 428, h: 118, size: 74, font: HEAD, weight: 800, spacing: -0.035, color: C.ink, tall: 1, align: 'middle', role: 'title', text: 'Thank you' }),
  ]
}
function back() {
  const shape = SHAPES.back
  const { width: W } = shape
  return [
    page(shape, C.sky),
    drawing('trunk', { x: 140, y: 170, w: W - 140, h: 360, marks: group(flower(1.05), 'translate(246 254) rotate(-14)') + trunk([[530, 490], [480, 470], [410, 454], [340, 462], [286, 442], [262, 398], [284, 360], [320, 362]], [66, 64, 58, 50, 43, 38, 34, 32], 'tip', 18) + circle(320, 362, 16, fill('gray')) + oval(325, 362, 8.5, 12.5, fill('shade'), 8) + oval(326, 357, 3.2, 3.8, fill('ink')) + oval(327, 367, 3.2, 3.8, fill('ink')), palette: C, says: 'The end of the elephant’s trunk holding a red flower' }),
  ]
}
function left() {
  const shape = SHAPES.left
  return [
    page(shape, C.red),
    words('inside', { x: 34, y: 200, w: 412, h: 270, size: 78, font: HEAD, weight: 800, spacing: -0.03, color: C.cream, tall: 1, valign: 'middle', role: 'title', text: 'I won’t forget it.' }),
  ]
}
function right() {
  const shape = SHAPES.right
  const hand = { font: HAND, color: C.ink, tall: 1.2 }
  return [
    page(shape, C.cream),
    words('to', { x: 40, y: 60, w: 400, h: 64, size: 34, ...hand, weight: 700, valign: 'bottom', one: true, text: 'Dear Beatriz,' }),
    words('why', { x: 40, y: 130, w: 400, h: 330, size: 29, ...hand, text: 'You drove four hours with a sofa on your roof, carried it up three flights, and then asked if we had eaten.' }),
    words('from', { x: 40, y: 514, w: 400, h: 98, size: 34, ...hand, weight: 700, align: 'right', valign: 'bottom', text: 'Love,\nHana and Pete' }),
  ]
}

export default Object.freeze({
  slug: 'design-wont-forget', title: 'Thank-you card', kind: 'card', parts: PARTS,
  summary: 'A folded thank-you card: an elephant on the front whose trunk reaches round to the back with a flower.',
  description: describe('The words on the front and inside, the greeting, the message and the name are each a text note of their own.', 'card'),
  synonyms: ['thank you', 'thanks', 'card', 'note', 'elephant'],
  pages: [{ shape: SHAPES.front, notes: front() }, { shape: SHAPES.left, notes: left() }, { shape: SHAPES.right, notes: right() }, { shape: SHAPES.back, notes: back() }],
})
