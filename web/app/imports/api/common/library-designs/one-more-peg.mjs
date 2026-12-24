// A baby shower on a washing line: two people's enormous clothes have been pushed apart to make room for something very small.
import { SHAPES, brushes, circle, describe, drawing, group, oval, page, part, path, r1, rect, words } from './kit.mjs'

const C = Object.freeze({ lilac: '#c9b8f5', dusk: '#a893e6', plum: '#3a1650', cream: '#fff6e6', shade: '#e9d9c4', sun: '#ffc233', amber: '#e59a10', teal: '#127475', pine: '#0b5456', coral: '#ff6f59', rust: '#d94a38', peg: '#c98a4b', bark: '#8f5a2a', blue: '#3f7ae0', white: '#ffffff' })
const { fill, line } = brushes(C)
const HEAD = 'Lora'
const TEXT = 'PT Sans'

const clip = (id, d, inside) => `<clipPath id="${id}"><path d="${d}"/></clipPath>` + group(inside, '', ` clip-path="url(#${id})"`)
/** A wooden peg over the line at (x, y). */
const pegAt = (x, y, turn = 0, s = 1) => group(path('M-7 -20C-7 -24 -1 -24 -1 -20V20C-1 24 -6 24 -6.4 20Z', fill('peg')) + path('M7 -20C7 -24 1 -24 1 -20V20C1 24 6 24 6.4 20Z', fill('bark')) + path('M-6 -4H6', line('plum', 2.6)), `translate(${r1(x)} ${r1(y)}) rotate(${turn}) scale(${s})`)

/** A grown-up's striped shirt, 300 wide, hung by its shoulders. */
function shirt() {
  const d = 'M-52 -4C-34 18 34 18 52 -4L112 16C122 20 128 26 133 36L166 112C170 122 167 130 158 134L122 148C113 151 106 148 102 139L92 118C90 190 94 270 100 344C101 354 96 360 86 361C30 368 -30 368 -86 361C-96 360 -101 354 -100 344C-94 270 -90 190 -92 118L-102 139C-106 148 -113 151 -122 148L-158 134C-167 130 -170 122 -166 112L-133 36C-128 26 -122 20 -112 16Z'
  let bars = ''
  for (let i = 0; i < 10; i++) bars += path(`M-190 ${40 + i * 36}Q0 ${56 + i * 36} 190 ${40 + i * 36}`, line('blue', 14))
  return path(d, fill('cream')) + clip('shirt', d, bars + path('M52 -10L118 8L142 30L182 126L122 160L92 118C90 190 94 270 100 344V372H62C72 250 74 110 34 6Z', fill('plum', 0.13)) + path('M-54 -8C-36 22 36 22 54 -8', line('blue', 15)))
}
/** Overalls, 230 wide, hung by their straps. */
function overalls() {
  const d = 'M-62 -6L-44 -8L-38 74H38L44 -8L62 -6L66 96C70 128 88 142 100 158L122 470C122 478 118 482 110 482H26C20 482 16 478 15 470L4 262C2 254 -2 254 -4 262L-15 470C-16 478 -20 482 -26 482H-110C-118 482 -122 478 -122 470L-100 158C-88 142 -70 128 -66 96Z'
  return path(d, fill('coral')) + clip('overalls', d, path('M66 60C70 128 88 142 100 158L130 490H84C86 380 78 260 62 180C52 150 48 110 46 74Z', fill('rust')) + path('M4 262C2 254 -2 254 -4 262L-15 482H-36C-30 380 -18 300 -4 232Z', fill('rust')))
    + path('M-98 170Q0 184 98 170', line('rust', 5)) + path('M-28 96H28V132C28 142 14 150 0 152C-14 150 -28 142 -28 132Z', line('cream', 4.5)) + path('M-84 194C-80 216 -66 228 -44 230M84 194C80 216 66 228 44 230', line('cream', 4.5)) + path('M-118 452H-16M16 452H118', line('rust', 5))
    + circle(-50, 84, 9, fill('sun')) + circle(50, 84, 9, fill('sun'))
}
/** The small one, 96 wide: a baby's one-piece with feet in the air, and a star on its front. */
function onesie() {
  const d = 'M-28 -4C-18 8 18 8 28 -4L62 12C68 16 70 22 67 28L56 50C53 55 47 56 42 53L35 49C34 70 36 90 38 106C34 112 28 113 24 117C16 122 10 132 0 132C-10 132 -16 122 -24 117C-28 113 -34 112 -38 106C-36 90 -34 70 -35 49L-42 53C-47 56 -53 55 -56 50L-67 28C-70 22 -68 16 -62 12Z'
  const star = Array.from({ length: 10 }, (_, i) => { const a = ((i * 36 - 90) * Math.PI) / 180; const r = i % 2 ? 8.5 : 19; return `${i ? 'L' : 'M'}${r1(Math.cos(a) * r)} ${r1(60 + Math.sin(a) * r)}` }).join('') + 'Z'
  return path(d, fill('sun')) + clip('onesie', d, path('M28 -4L62 12L70 30L56 56L35 49C34 70 36 90 38 106C34 112 28 113 24 117L20 118C26 90 26 40 18 6Z', fill('amber')) + path('M-28 -6C-18 10 18 10 28 -6', line('cream', 8)) + path('M-38 106C-20 100 -12 116 0 118C12 116 20 100 38 106', line('cream', 5)))
    + path(star, fill('cream')) + [-9, 0, 9].map((x) => circle(x, 122 - Math.abs(x) * 0.5, 2.2, fill('plum'))).join('')
}

const PARTS = Object.freeze([
  part('name', 'who the shower is for', { needed: true, notes: ['what', 'name'], put: (n) => ({ what: 'Baby shower', name: `for ${n}` }) }),
  part('day', 'the day', { needed: true }), part('time', 'what time it starts'), part('place', 'where it is', { needed: true }), part('reply', 'who to reply to, and by when'),
])
const SAYS = 'A washing line with a big sweater, big overalls and one very small baby suit between them'

/** The line and all that hangs on it, drawn 480 wide with the line's middle at y = 88. */
const washing = () => path('M-10 62C120 96 360 96 490 58', line('plum', 3))
  + group(shirt(), 'translate(56 78) rotate(3) scale(0.92)') + group(overalls(), 'translate(400 78) rotate(-3) scale(0.77)') + group(onesie(), 'translate(253 88) rotate(1) scale(0.66)')
  + [[-6, 72], [118, 88], [360, 84], [440, 76], [235, 89], [271, 89]].map(([x, y], i) => pegAt(x, y, [2, -4, 3, -3, 4, -4][i], i > 3 ? 0.68 : 1)).join('')

function invitation() {
  const shape = SHAPES.invitation
  const { width: W } = shape
  const small = { font: TEXT, size: 17, color: C.plum }
  return [
    page(shape, C.lilac),
    drawing('line', { x: 0, y: 8, w: W, h: 426, marks: group(washing(), 'translate(0 -26)'), palette: C, says: SAYS }),
    words('what', { x: 26, y: 438, w: 428, h: 70, size: 45, font: HEAD, weight: 700, spacing: -0.02, color: C.plum, tall: 1, valign: 'bottom', role: 'title', text: 'Room for one more' }),
    words('name', { x: 26, y: 508, w: 428, h: 36, one: true, text: 'A baby shower for Priya', ...small, size: 19, weight: 700 }),
    words('day', { x: 26, y: 534, w: 232, h: 52, valign: 'bottom', text: 'Sunday, November 8', ...small, weight: 700 }),
    words('time', { x: 26, y: 586, w: 232, h: 34, text: 'from eleven', ...small }),
    words('place', { x: 264, y: 562, w: 190, h: 56, text: 'Tom’s mother’s\n60 Lark Hill', ...small, tall: 1.25 }),
    words('reply', { x: 26, y: 617, w: 428, h: 27, valign: 'bottom', text: 'Tell Bea by October 20: 555 0171', ...small, size: 13 }),
  ]
}
function story() {
  const shape = SHAPES.story
  const { width: W, height: H } = shape
  const small = { font: TEXT, size: 42, color: C.plum }
  return [
    page(shape, C.lilac),
    drawing('line', { x: 0, y: 1130, w: W, h: H - 1130, marks: group(washing(), 'translate(0 1048) scale(2.25)'), palette: C, says: SAYS }),
    words('what', { x: 60, y: 264, w: 960, h: 420, size: 176, font: HEAD, weight: 700, spacing: -0.03, color: C.plum, tall: 0.95, role: 'title', valign: 'bottom', text: 'Room for\none more' }),
    words('name', { x: 60, y: 690, w: 960, h: 80, one: true, text: 'A baby shower for Priya', ...small, size: 50, weight: 700 }),
    words('day', { x: 60, y: 772, w: 540, h: 94, valign: 'bottom', text: 'Sunday, November 8', ...small, weight: 700 }),
    words('time', { x: 60, y: 866, w: 540, h: 68, text: 'from eleven', ...small }),
    words('place', { x: 620, y: 812, w: 400, h: 122, text: 'Tom’s mother’s\n60 Lark Hill', ...small, tall: 1.25 }),
    words('reply', { x: 60, y: 960, w: 600, h: 110, text: 'Tell Bea by October 20\n555 0171', ...small, size: 36, tall: 1.2 }),
  ]
}

export default Object.freeze({
  slug: 'design-one-more-peg', title: 'Baby shower', kind: 'invitation', parts: PARTS,
  summary: 'A baby shower invitation: a washing line where big clothes have moved over for something very small.',
  description: describe('The headline, name, day, time, place and reply line are each a text note of their own, and the washing line is one drawing.', 'invitation'),
  synonyms: ['baby shower', 'new baby', 'baby', 'laundry', 'party'],
  pages: [{ shape: SHAPES.invitation, notes: invitation() }, { shape: SHAPES.story, notes: story() }],
})
