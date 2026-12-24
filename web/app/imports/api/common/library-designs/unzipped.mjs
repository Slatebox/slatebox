// An open day for a team, as a page that is being unzipped: what is behind it is bright.
import { SHAPES, along, brushes, circle, describe, drawing, group, page, part, path, r1, rect, words } from './kit.mjs'

const C = Object.freeze({ blue: '#1733c9', night: '#0f2391', seam: '#0a1a70', sun: '#ffd400', gold: '#f0b400', ink: '#0d1238', steel: '#dfe4ee', iron: '#8b95ad', white: '#ffffff', tape: '#2a49ea' })
const { fill, line } = brushes(C)
const FONT = 'Inter'

/** One edge of the opening, from the top of the page down to where the slider is; `side` is -1 or 1. The page is 816 wide. */
const edge = (side, W, top, foot) => {
  const m = W / 2
  const s = (x) => m + side * x
  return [[s(m * 1.06), top], [s(m * 0.99), top + (foot - top) * 0.2], [s(m * 0.82), top + (foot - top) * 0.46], [s(m * 0.5), top + (foot - top) * 0.72], [s(m * 0.17), top + (foot - top) * 0.91], [s(3), foot]]
}
const curve = (points) => { const p = along(points, 60); return `M${p.map(([x, y]) => `${r1(x)} ${r1(y)}`).join('L')}` }

/** The page, unzipped as far as `foot`; closed teeth run on below it. */
function zipper(W, H, foot) {
  const u = W / 816
  const sides = [-1, 1].map((side) => {
    const points = edge(side, W, -20 * u, foot)
    const p = along(points, 60)
    const flap = `${curve(points)}L${W / 2} ${H}H${side < 0 ? 0 : W}V${-20 * u}Z`
    // the cloth beside the teeth, its stitching, and the teeth, set square to the edge
    const out = (k) => `M${p.map(([x, y, nx, ny]) => { const s = Math.sign(nx) === side ? 1 : -1; return `${r1(x + nx * s * k)} ${r1(y + ny * s * k)}` }).join('L')}`
    const teeth = along(points, Math.round((foot * 1.2) / (17 * u))).map(([x, y, nx, ny]) => { const s = Math.sign(nx) === side ? 1 : -1; return group(rect(-13 * u, -4.4 * u, 22 * u, 8.8 * u, fill('steel'), 2.4 * u) + rect(-13 * u, 0.8 * u, 22 * u, 3.6 * u, fill('iron'), 1.6 * u), `translate(${r1(x)} ${r1(y)}) rotate(${r1((Math.atan2(ny * s, nx * s) * 180) / Math.PI)})`) }).join('')
    return path(`${curve(points)}`, line('gold', 46 * u)) + path(flap, fill('blue')) + path(`${out(20 * u)}`, line('tape', 30 * u)) + path(out(38 * u), line('white', 2.6 * u), ` stroke-dasharray="${r1(11 * u)} ${r1(8 * u)}"`) + teeth
  }).join('')
  let shut = rect(W / 2 - 36 * u, foot, 72 * u, H - foot, fill('tape')) + path(`M${W / 2 - 38 * u} ${foot}V${H}M${W / 2 + 38 * u} ${foot}V${H}`, line('white', 2.6 * u), ` stroke-dasharray="${r1(11 * u)} ${r1(8 * u)}"`) + path(`M${W / 2} ${foot}V${H}`, line('seam', 26 * u))
  for (let y = foot, i = 0; y < H; y += 8.4 * u, i++) shut += rect(W / 2 + (i % 2 ? -4 : -18) * u, y, 22 * u, 7 * u, fill(i % 2 ? 'steel' : 'iron'), 2 * u)
  // the slider and its pull
  const slider = path('M-34 -46C-20 -58 20 -58 34 -46L24 34C22 46 -22 46 -24 34Z', fill('iron')) + path('M-30 -46C-18 -56 18 -56 30 -46L21 28C19 38 -19 38 -21 28Z', fill('steel')) + rect(-7, -30, 14, 42, fill('iron'), 7)
    + group(path('M-15 -6C-15 -16 15 -16 15 -6L22 96C22 122 -22 122 -22 96Z', fill('gold')) + path('M-13 -5C-13 -12 13 -12 13 -5L19 92C19 114 -19 114 -19 92Z', fill('sun')) + path('M-8 52C-8 46 8 46 8 52L11 88C11 98 -11 98 -11 88Z', fill('blue')), 'translate(0 2) rotate(11)')
  return sides + shut + group(slider, `translate(${W / 2} ${foot}) scale(${r1(u * 100) / 100})`)
}

const PARTS = Object.freeze([
  part('team', 'who is opening the doors', { needed: true }), part('day', 'the day', { needed: true }), part('time', 'when it starts and ends', { needed: true }),
  part('place', 'where it is', { needed: true }), part('about', 'what there is to see'), part('reply', 'who to reply to, and by when'),
])
const SAYS = 'The page unzipped down its middle, bright yellow behind it'

/** The same layout at Letter, A4 and 18 x 24 in: sizes are for a page 816 wide. */
function sheet(shape) {
  const { width: W, height: H } = shape
  const u = W / 816
  const n = (v) => r1(v * u)
  const foot = H - n(312)
  const small = { font: FONT, size: n(22), color: C.white, weight: 500 }
  return [
    page(shape, C.sun),
    drawing('zipper', { x: 0, y: 0, w: W, h: H, marks: zipper(W, H, foot), palette: C, says: SAYS }),
    words('what', { x: n(148), y: n(40), w: W - n(296), h: n(366), size: n(162), font: FONT, weight: 900, spacing: -0.045, color: C.ink, tall: 0.95, align: 'middle', valign: 'bottom', role: 'title', text: 'Open\nday' }),
    words('team', { x: n(38), y: H - n(266), w: n(316), h: n(86), valign: 'bottom', text: 'Alder & Finch Furniture', ...small, size: n(25), weight: 800 }),
    words('about', { x: n(38), y: H - n(180), w: n(316), h: n(138), text: 'Try the saws, meet the people, take home a spoon you made.', ...small, size: n(19), tall: 1.35 }),
    words('day', { x: n(462), y: H - n(266), w: n(316), h: n(86), valign: 'bottom', text: 'Thursday, October 8', ...small, size: n(25), weight: 800, color: C.sun }),
    words('time', { x: n(462), y: H - n(180), w: n(316), h: n(38), text: 'four to eight', ...small, size: n(19) }),
    words('place', { x: n(462), y: H - n(146), w: n(316), h: n(58), text: 'Dock 3, 22 Canal Street', ...small, size: n(19) }),
    words('reply', { x: n(462), y: H - n(90), w: n(316), h: n(50), valign: 'bottom', text: 'Tell us by October 1: 555 0154', ...small, size: n(16.5) }),
  ]
}

export default Object.freeze({
  slug: 'design-unzipped', title: 'Open day', kind: 'poster', parts: PARTS,
  summary: 'An open day flyer for a team: the page is unzipped down its middle and is bright yellow behind.',
  description: describe('The headline, team, day, time, place, note and reply line are each a text note of their own, and the zipper is one drawing.', 'poster'),
  synonyms: ['open day', 'open house', 'team', 'office', 'event', 'visit'],
  pages: [SHAPES.letter, SHAPES.a4, SHAPES.poster].map((shape) => ({ shape, notes: sheet(shape) })),
})
