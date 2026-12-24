// A business card for people who look after buildings: the front is a wall with an enamel house number on it, the back is the plate itself.
import { SHAPES, brushes, circle, describe, drawing, group, page, part, path, r1, rect, seeded, words } from './kit.mjs'

const C = Object.freeze({ brick: '#a83f2a', warm: '#b94c33', deep: '#8f3322', mortar: '#d9b9a2', enamel: '#fbf8ef', gleam: '#ffffff', rim: '#dcd6c6', ink: '#14171c', brass: '#d9a441', bronze: '#94681f', shadow: '#5f1f14' })
const { fill, line } = brushes(C)
const HEAD = 'Abril Fatface'
const TEXT = 'Inter'

/** A wall: long bricks and short ones turn about, no two quite the same red. */
function wall(W, H) {
  const rand = seeded(14)
  const [bw, bh, gap] = [44, 14.6, 2.6]
  let out = rect(0, 0, W, H, fill('mortar'))
  for (let y = -4, row = 0; y < H; y += bh + gap, row++) {
    const w = row % 2 ? bw / 2 - gap / 2 : bw
    for (let x = row % 2 ? -14 : -30; x < W; x += w + gap) out += rect(r1(x), r1(y), w, bh, fill(['brick', 'warm', 'deep', 'brick', 'brick'][Math.floor(rand() * 5)]), 1.4)
  }
  return out
}
const screw = (x, y, turn) => group(circle(0, 0, 4.4, fill('bronze')) + circle(0, 0, 3.6, fill('brass')) + path('M-2.6 0H2.6', line('bronze', 1.2)), `translate(${r1(x)} ${r1(y)}) rotate(${turn})`)
/** The plate: a domed sheet of white enamel with a black line round it and a screw at each corner. */
const plate = (x, y, w, h) => rect(x + 2.4, y + 3.6, w, h, fill('shadow', 0.55), 9) + rect(x, y, w, h, fill('rim'), 9) + rect(x + 1.2, y + 1, w - 2.4, h - 3, fill('enamel'), 8) + rect(x + 6, y + 6, w - 12, h - 12, line('ink', 2), 5)
  + [[x + 14, y + 14, 20], [x + w - 14, y + 14, 70], [x + 14, y + h - 14, -40], [x + w - 14, y + h - 14, 5]].map(([a, b, t]) => screw(a, b, t)).join('')

const PARTS = Object.freeze([
  part('number', 'the number on the door', { needed: true }), part('name', 'the name', { needed: true }), part('work', 'what they do', { needed: true }),
  part('phone', 'the phone number'), part('place', 'the address'),
])

function front(shape) {
  const { width: W, height: H } = shape
  const [w, h] = [174, H - 62]
  const [x, y] = [r1((W - w) / 2), 31]
  return [
    page(shape, C.brick),
    drawing('wall', { x: 0, y: 0, w: W, h: H, marks: wall(W, H) + plate(x, y, w, h), palette: C, says: 'An enamel house number screwed to a brick wall' }),
    words('number', { x: x + 22, y: y + 6, w: w - 44, h: h - 12, size: r1((h - 34) / 1.38), font: HEAD, color: C.ink, tall: 1, align: 'middle', valign: 'middle', role: 'title', one: true, text: '14' }),
  ]
}
function back(shape) {
  const { width: W, height: H } = shape
  const small = { font: TEXT, size: 10.4, color: C.ink }
  return [
    page(shape, C.enamel),
    drawing('plate', { x: 0, y: 0, w: W, h: H, marks: rect(9, 9, W - 18, H - 18, line('ink', 2), 7) + [[20, 20, 20], [W - 20, 20, 70], [20, H - 20, -40], [W - 20, H - 20, 5]].map(([a, b, t]) => screw(a, b, t)).join(''), palette: C, says: 'A black line round the card and a screw at each corner' }),
    words('name', { x: 32, y: 34, w: W - 64, h: 48, size: 28, font: HEAD, color: C.ink, tall: 1, valign: 'bottom', role: 'title', one: true, text: 'Marta Halden' }),
    words('work', { x: 32, y: 80, w: W - 64, h: 38, ...small, size: 11, text: 'Repairs old windows' }),
    words('phone', { x: 32, y: H - 76, w: 110, h: 44, ...small, weight: 700, valign: 'bottom', text: '555 0114' }),
    words('place', { x: 146, y: H - 76, w: W - 178, h: 44, ...small, valign: 'bottom', align: 'right', text: '14 Halden Row' }),
  ]
}

export default Object.freeze({
  slug: 'design-house-number', title: 'Business card, house number', kind: 'business', parts: PARTS,
  summary: 'A business card for a building trade: an enamel house number on a brick wall, with the details on the back.',
  description: describe('The number, name, work, phone number and address are each a text note of their own.', 'business'),
  synonyms: ['business card', 'builder', 'architect', 'repairs', 'real estate', 'contact'],
  pages: [{ shape: SHAPES.us_front, notes: front(SHAPES.us_front) }, { shape: SHAPES.us_back, notes: back(SHAPES.us_back) }, { shape: SHAPES.eu_front, notes: front(SHAPES.eu_front) }, { shape: SHAPES.eu_back, notes: back(SHAPES.eu_back) }],
})
