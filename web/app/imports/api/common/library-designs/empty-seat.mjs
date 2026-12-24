// A hiring flyer as a rowing eight seen from above: seven people pulling, and one seat with nobody in it.
import { SHAPES, brushes, circle, describe, drawing, group, oval, page, part, path, r1, rect, words } from './kit.mjs'

const C = Object.freeze({ water: '#ff5a36', wake: '#ff8a6b', deep: '#e2411f', navy: '#14213d', hull: '#fff4e2', wood: '#e8c9a0', grain: '#c99f6b', oar: '#fff4e2', blade: '#14213d', skin1: '#f3c19a', skin2: '#8c5230', skin3: '#d1915f', skin4: '#5b3420', shirt: '#2a9d8f', white: '#ffffff' })
const { fill, line } = brushes(C)
const HEAD = 'Anton'
const TEXT = 'PT Sans'
const SKIN = ['skin1', 'skin4', 'skin3', 'skin2']

/** One rower from above, facing down the page, arms out to the oar's handle at (0, 26); `side` is where the oar goes. */
function rower(i, side) {
  const skin = SKIN[(i * 3) % 4]
  const hair = ['navy', 'navy', 'grain', 'deep', 'navy', 'grain', 'navy', 'navy'][i]
  return path(`M-19 4C-24 14 -14 24 ${side * 3 - 6} 27M19 4C24 14 14 24 ${side * 3 + 6} 27`, line(skin, 8)) + path('M-25 2C-26 -10 -14 -14 0 -14C14 -14 26 -10 25 2C24 11 14 13 0 13C-14 13 -24 11 -25 2Z', fill('shirt')) + path('M-6 -14L-9 13M6 -14L9 13', line('white', 2.4))
    + circle(0, 0, 11, fill(hair)) + (i % 3 === 1 ? circle(0, -10, 5.6, fill(hair)) : i % 3 === 2 ? oval(0, 3.4, 8, 6.6, fill(skin)) : path('M-7 -5Q0 -10 7 -5', line('wood', 1.6)))
}
/** The boat, bow at (0, 0), `L` long, with its eight seats; seat `gap` (from the bow, 0 to 7) is empty. */
function eight(L, gap) {
  const step = (L * 0.72) / 8
  const seat = (i) => L * 0.17 + i * step
  let oars = ''
  let seats = ''
  for (let i = 0; i < 8; i++) {
    const side = i % 2 ? 1 : -1
    const y = seat(i)
    const none = i === gap
    // the empty seat's oar lies along the boat, waiting
    if (none) oars += group(path('M0 0H170', line('oar', 7)) + path('M160 -14H228C236 -14 238 -8 238 0C238 8 236 14 228 14H160C152 8 152 -8 160 -14Z', fill('oar')), `translate(${side * 30} ${r1(y + 26)}) scale(${side} 1) rotate(38)`)
    else oars += group(path('M-6 0H170', line('oar', 7)) + path('M160 -14H228C236 -14 238 -8 238 0C238 8 236 14 228 14H160C152 8 152 -8 160 -14Z', fill('blade')) + path('M178 -5H222', line('shirt', 5)) + path('M247 -18Q259 0 247 18M257 -25Q272 0 257 25', line('wake', 5)), `translate(0 ${r1(y + 26)}) scale(${side} 1) rotate(-9)`) + path(`M${side * 16} ${r1(y + 6)}L${side * 58} ${r1(y + 18)}L${side * 16} ${r1(y + 32)}`, line('navy', 4))
    seats += rect(-19, y - 11, 38, 22, fill('grain'), 6) + rect(-19, y - 11, 38, 16, fill(none ? 'white' : 'wood'), 6) + path(`M-10 ${r1(y + 16)}V${r1(y + 40)}M10 ${r1(y + 16)}V${r1(y + 40)}`, line('grain', 2.6)) + (none ? '' : group(rower(i, side), `translate(0 ${r1(y)})`))
  }
  const hull = `M0 0C20 ${r1(L * 0.08)} 36 ${r1(L * 0.2)} 37 ${r1(L * 0.42)}V${r1(L * 0.62)}C36 ${r1(L * 0.84)} 18 ${r1(L * 0.95)} 0 ${L}C-18 ${r1(L * 0.95)} -36 ${r1(L * 0.84)} -37 ${r1(L * 0.62)}V${r1(L * 0.42)}C-36 ${r1(L * 0.2)} -20 ${r1(L * 0.08)} 0 0Z`
  return path(hull, fill('deep'), ' transform="translate(10 14)"') + path(hull, fill('hull')) + path(`M0 ${r1(L * 0.13)}C18 ${r1(L * 0.17)} 28 ${r1(L * 0.24)} 28 ${r1(L * 0.42)}V${r1(L * 0.62)}C28 ${r1(L * 0.8)} 18 ${r1(L * 0.87)} 0 ${r1(L * 0.91)}C-18 ${r1(L * 0.87)} -28 ${r1(L * 0.8)} -28 ${r1(L * 0.62)}V${r1(L * 0.42)}C-28 ${r1(L * 0.24)} -18 ${r1(L * 0.17)} 0 ${r1(L * 0.13)}Z`, fill('navy')) + path(`M0 ${r1(L * 0.02)}V${r1(L * 0.115)}`, line('grain', 3)) + oars + seats
}

const PARTS = Object.freeze([
  part('team', 'who is hiring', { needed: true }), part('jobs', 'the job, or the jobs', { needed: true }), part('place', 'where the work is'),
  part('about', 'what the work is like'), part('reply', 'how to apply, and by when', { needed: true }),
])
const SAYS = 'A rowing eight from above with one empty seat'

/** The same layout at Letter and A4: sizes are for a page 816 wide. */
function sheet(shape) {
  const { width: W, height: H } = shape
  const u = W / 816
  const n = (v) => r1(v * u)
  const small = { font: TEXT, size: n(21), color: C.navy }
  return [
    page(shape, C.water),
    drawing('boat', { x: 0, y: 0, w: W, h: H, marks: group(eight(H / u + 130, 4), `translate(${n(694)} ${n(-64)}) rotate(4) scale(${u})`), palette: C, says: SAYS }),
    words('what', { x: n(38), y: n(36), w: n(352), h: n(434), size: n(118), font: HEAD, color: C.navy, tall: 1.02, caps: true, role: 'title', valign: 'bottom', text: 'Seat\nfive is\nyours.' }),
    words('team', { x: n(38), y: n(492), w: n(352), h: n(86), valign: 'bottom', text: 'Rowan & Daughters is hiring', ...small, size: n(26), weight: 700 }),
    words('jobs', { x: n(38), y: n(578), w: n(352), h: n(72), text: 'A bookbinder, four days a week', ...small, size: n(24) }),
    words('about', { x: n(38), y: n(664), w: n(316), h: n(110), text: 'We pull together, stop for lunch, and go home on time.', ...small }),
    words('place', { x: n(38), y: H - n(190), w: n(352), h: n(62), valign: 'bottom', text: '18 Dock Street, second floor', ...small }),
    words('reply', { x: n(38), y: H - n(128), w: n(352), h: n(90), text: 'Send Ama something you made by June 12: 555 0186', ...small, weight: 700 }),
  ]
}

export default Object.freeze({
  slug: 'design-empty-seat', title: 'We are hiring', kind: 'flyer', parts: PARTS,
  summary: 'A hiring flyer: a rowing eight from above, seven people pulling and one seat empty.',
  description: describe('The headline, team, job, place, note and how to apply are each a text note of their own, and the boat is one drawing.', 'flyer'),
  synonyms: ['hiring', 'job', 'jobs', 'recruiting', 'team', 'careers'],
  pages: [SHAPES.letter, SHAPES.a4].map((shape) => ({ shape, notes: sheet(shape) })),
})
