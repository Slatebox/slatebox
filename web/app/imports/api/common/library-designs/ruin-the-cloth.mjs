// Dinner, as a glass of red gone over on a clean tablecloth. The words are in the wine.
import { SHAPES, brushes, circle, describe, drawing, group, oval, page, part, path, r1, smooth, words } from './kit.mjs'

const C = Object.freeze({ linen: '#f6eee0', thread: '#e6d9c3', blue: '#2f5fa8', wine: '#7d0f35', rim: '#5c0826', shine: '#a8294f', blush: '#d99aa6', glass: '#dfe9ea', edge: '#a9bcc2', cream: '#fff3e2' })
const { fill, line } = brushes(C)
const HEAD = 'Fraunces'
const TEXT = 'Inter'

/** The cloth: a fine weave, and blue stripes down one side. */
function cloth(W, H, s, side) {
  let d = ''
  for (let y = 0; y < H; y += 7 * s) d += `M0 ${r1(y)}H${W}`
  let stripes = ''
  for (const [at, w] of side) stripes += path(`M${at} 0V${H}`, line('blue', w)) + path(`M${at} 0V${H}`, line('linen', w * 0.16), ` stroke-dasharray="${r1(2.4 * s)} ${r1(4.6 * s)}"`)
  return path(d, line('thread', 1.1 * s)) + stripes
}
/** Wine on cloth: the pool, the darker edge where it is still running, and a paler ring where the cloth has drunk it. */
function pool(points, s) {
  const d = smooth(points, true)
  return path(d, line('blush', 15 * s)) + path(d, fill('wine')) + path(d, line('rim', 4.5 * s))
}
/** A wine glass lying on its side, its rim's middle at (0, 0), its foot away along +x; 300 long. The last of the wine is in it. */
function glass() {
  const bowl = 'M0 -58C46 -72 104 -66 134 -34C146 -20 152 -8 160 -5V5C152 8 146 20 134 34C104 66 46 72 0 58C-10 40 -10 -40 0 -58Z'
  return path('M156 -5H286V5H156Z', fill('edge')) + path('M156 -5H286V-1H156Z', fill('glass')) + oval(290, 0, 11, 58, fill('edge')) + oval(287, 0, 9, 55, fill('glass')) + oval(287, 0, 3, 14, fill('edge'))
    + path(bowl, fill('glass')) + `<clipPath id="bowl"><path d="${bowl}"/></clipPath>` + group(path('M-20 90V4C30 -8 70 26 124 22C150 20 150 60 120 90Z', fill('wine')) + path('M-20 4C30 -8 70 26 124 22', line('shine', 5)), '', ' clip-path="url(#bowl)"')
    + path(bowl, line('edge', 4)) + oval(0, 0, 14, 58, line('edge', 4)) + path('M34 -50C70 -56 100 -48 120 -30', line('cream', 7))
}
/** Its shadow on the cloth, drawn before the wine. */
const shadow = () => path('M10 62C70 92 130 62 170 24L276 24C284 62 300 78 312 62', line('thread', 12))
const drops = (list) => list.map(([x, y, r]) => circle(x, y, r + r * 0.28, fill('blush')) + circle(x, y, r, fill('wine')) + circle(x - r * 0.3, y - r * 0.32, r * 0.2, fill('shine'))).join('')
/** The cat has been through it: one paw print, the toes pointing up. */
const paw = (x, y, turn, s, ink) => group(path('M0 -3C7 -3 13 5 12 11C11 16 5 14 0 14C-5 14 -11 16 -12 11C-13 5 -7 -3 0 -3Z', fill('wine', ink)) + [[-13, -4, -24], [-5, -12, -8], [5, -12, 8], [13, -4, 24]].map(([a, b, t]) => oval(a, b, 3.8, 5.4, fill('wine', ink), t)).join(''), `translate(${x} ${y}) rotate(${turn}) scale(${s})`)
/** Its way over the cloth, fainter with every step. */
const prints = (list, s) => list.map(([x, y, turn], i) => paw(x, y, turn, s, r1(0.95 - i * 0.62 / list.length * 1))).join('')

const PARTS = Object.freeze([
  part('host', 'whose table it is', { needed: true, put: (n) => ({ host: `Dinner at ${n}` }) }),
  part('day', 'the day', { needed: true }), part('time', 'what time it starts'), part('place', 'where it is', { needed: true }), part('reply', 'who to reply to, and by when'),
])
const SAYS = 'A glass of red wine gone over on a pale tablecloth'

function invitation() {
  const shape = SHAPES.invitation
  const { width: W, height: H } = shape
  const small = { font: TEXT, size: 15, color: C.cream, weight: 500 }
  const spill = pool([[232, 162], [270, 184], [340, 200], [420, 206], [510, 236], [530, 460], [520, 720], [300, 730], [120, 720], [70, 676], [52, 622], [66, 560], [50, 500], [20, 446], [30, 384], [46, 330], [30, 280], [54, 226], [112, 206], [176, 190], [206, 166]], 1)
  const lie = 'translate(248 156) rotate(-34) scale(0.88)'
  return [
    page(shape, C.linen),
    drawing('cloth', { x: 0, y: 0, w: W, h: H, marks: cloth(W, H, 1, [[14, 8], [26, 2.6]]) + group(shadow(), lie) + spill + drops([[196, 126, 5], [214, 104, 3], [452, 176, 5]]) + prints([[104, 176, -20], [132, 150, -8], [102, 122, -14], [130, 92, 4], [104, 62, -6], [134, 34, 8], [112, 8, 2]], 0.95) + group(glass(), lie), palette: C, says: SAYS }),
    words('what', { x: 72, y: 216, w: 382, h: 196, size: 56, font: HEAD, weight: 600, spacing: -0.025, color: C.cream, tall: 0.98, role: 'title', valign: 'bottom', text: 'Come and\nruin the\ntablecloth.' }),
    words('host', { x: 74, y: 416, w: 380, h: 38, one: true, text: 'Dinner at Sofia’s', ...small, size: 20, weight: 700 }),
    words('day', { x: 74, y: 458, w: 380, h: 38, valign: 'bottom', text: 'Friday, November 13', ...small, weight: 700 }),
    words('time', { x: 74, y: 496, w: 380, h: 30, text: 'at half past seven', ...small }),
    words('place', { x: 74, y: 526, w: 380, h: 52, text: 'Apartment 9, 212 Quince Street', ...small }),
    words('reply', { x: 74, y: 604, w: 380, h: 39, valign: 'bottom', text: 'Say if you’re coming by the 10th: 555 0135', ...small, size: 12.6 }),
  ]
}
function story() {
  const shape = SHAPES.story
  const { width: W, height: H } = shape
  const small = { font: TEXT, size: 38, color: C.cream, weight: 500 }
  const spill = pool([[520, 330], [620, 372], [780, 396], [960, 410], [1160, 480], [1190, 900], [1160, 1330], [1020, 1420], [880, 1400], [760, 1450], [600, 1500], [440, 1452], [300, 1470], [150, 1420], [84, 1300], [120, 1160], [70, 1000], [110, 840], [64, 680], [110, 520], [240, 440], [390, 410], [460, 350]], 2.2)
  const lie = 'translate(560 330) rotate(-34) scale(1.86)'
  return [
    page(shape, C.linen),
    drawing('cloth', { x: 0, y: 0, w: W, h: H, marks: cloth(W, H, 2.2, [[30, 18], [57, 6]]) + group(shadow(), lie) + spill + drops([[420, 250, 11], [462, 200, 6], [1010, 330, 11]]) + prints([[470, 1540, 196], [404, 1590, 186], [470, 1650, 190], [398, 1702, 176], [462, 1762, 182], [390, 1818, 172], [452, 1880, 178]], 2.1) + group(glass(), lie), palette: C, says: SAYS }),
    words('what', { x: 150, y: 440, w: 870, h: 400, size: 122, font: HEAD, weight: 600, spacing: -0.025, color: C.cream, tall: 0.98, role: 'title', valign: 'bottom', text: 'Come and\nruin the\ntablecloth.' }),
    words('host', { x: 154, y: 846, w: 860, h: 76, one: true, text: 'Dinner at Sofia’s', ...small, size: 50, weight: 700 }),
    words('day', { x: 154, y: 930, w: 860, h: 62, valign: 'bottom', text: 'Friday, November 13', ...small, weight: 700 }),
    words('time', { x: 154, y: 992, w: 860, h: 62, text: 'at half past seven', ...small }),
    words('place', { x: 154, y: 1054, w: 860, h: 110, text: 'Apartment 9, 212 Quince Street', ...small }),
    words('reply', { x: 154, y: 1160, w: 860, h: 86, valign: 'bottom', text: 'Say if you’re coming by the 10th: 555 0135', ...small, size: 35 }),
  ]
}

export default Object.freeze({
  slug: 'design-ruin-the-cloth', title: 'Dinner party', kind: 'invitation', parts: PARTS,
  summary: 'A dinner party invitation written in a glass of red wine that went over on a clean tablecloth.',
  description: describe('The headline, host, day, time, place and reply line are each a text note of their own, and the cloth with its spill is one drawing.', 'invitation'),
  synonyms: ['dinner', 'dinner party', 'supper', 'wine', 'housewarming', 'party'],
  pages: [{ shape: SHAPES.invitation, notes: invitation() }, { shape: SHAPES.story, notes: story() }],
})
