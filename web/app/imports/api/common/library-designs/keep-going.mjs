// One strong line with no period: somebody small is rolling it off the page.
import { SHAPES, brushes, circle, describe, drawing, group, oval, page, path, plain, r1, words } from './kit.mjs'

const C = Object.freeze({
  wall: '#dfe3e8', floor: '#ffd21f', edge: '#e8b400', ink: '#121319', sheen: '#30323d',
  red: '#ef3b24', wine: '#b3200f', blue: '#2350e0', navy: '#1738a6', skin: '#9c5a35', far: '#87492a', cheek: '#c46a4a', white: '#ffffff', hair: '#2b1610',
})
const { fill, line } = brushes(C)
const HEAD = 'Inter'
const TEXT = 'Courier Prime'

// kit's words() with the typewriter face, whose ascent (0.784) it has no row for: hung from the top by the same rule.
const typed = (id, { y, size, ...more }) => words(id, { ...more, size, y: y + 0.2 * 0.784 * size, font: TEXT, valign: 'middle', style: { textYAlign: 'top' } })

/** The period: a ball as black as the words, its foot at (x, y), r across half. */
const stop = (x, y, r) => circle(x, y - r, r, fill('ink'))
  + path(`M${r1(x - r * 0.8)} ${r1(y - r * 1.22)}A${r1(r * 0.83)} ${r1(r * 0.83)} 0 0 1 ${r1(x - r * 0.12)} ${r1(y - r * 1.82)}`, line('sheen', r * 0.1))

/** Somebody pushing to the right with all their weight: their hands at (0, -205), the floor at 0. */
const pusher = () => {
  // the leg behind, pushing off its toes, and its shoe
  let m = path('M-312 -36L-330 -18', line('skin', 20)) + path('M-196 -150C-214 -124 -238 -104 -258 -90C-278 -68 -294 -50 -306 -38', line('navy', 40))
  m += path('M-352 -40C-342 -30 -328 -24 -314 -22C-302 -14 -286 -10 -280 0H-318C-338 -4 -356 -16 -362 -28C-364 -36 -358 -42 -352 -40Z', fill('red')) + path('M-360 -28C-352 -14 -336 -5 -318 -1H-280', line('white', 5))
  // the far arm
  m += path('M-104 -224C-76 -226 -46 -238 -12 -240', line('wine', 27)) + circle(-6, -240, 14, fill('far'))
  // the scarf, blown back
  m += path('M-116 -246C-152 -268 -178 -244 -208 -262C-226 -272 -240 -270 -256 -262C-244 -254 -250 -244 -262 -238C-236 -228 -220 -240 -202 -234C-172 -222 -144 -236 -110 -224Z', fill('white')) + path('M-226 -266L-222 -236M-206 -260L-201 -234', line('blue', 7))
  // the leg in front
  m += path('M-156 -40L-161 -16', line('skin', 20)) + path('M-190 -150C-172 -120 -150 -102 -132 -92C-141 -72 -148 -58 -153 -42', line('blue', 42))
  m += path('M-182 -28C-168 -20 -152 -22 -146 -20C-130 -16 -108 -14 -104 0H-182C-188 -8 -188 -22 -182 -28Z', fill('red')) + path('M-184 -2H-103', line('white', 5))
  // the sweater: from the hips to the shoulders
  m += path('M-222 -156C-216 -196 -170 -246 -120 -258C-92 -262 -72 -244 -76 -222C-82 -194 -130 -150 -168 -128C-190 -120 -224 -132 -222 -156Z', fill('red')) + path('M-218 -168C-206 -146 -186 -132 -160 -132', line('wine', 9))
  // the head, down between the arms
  m += group(path('M-104 -262L-80 -238L-66 -262L-88 -284Z', fill('skin'))
    + path('M-98 -300C-100 -326 -78 -344 -54 -340C-34 -338 -24 -324 -24 -308L-14 -294L-24 -289C-22 -270 -36 -258 -56 -258C-78 -258 -96 -276 -98 -300Z', fill('skin'))
    + path('M-30 -326C-44 -330 -56 -326 -60 -312C-64 -306 -70 -308 -72 -300C-72 -290 -74 -282 -88 -276C-108 -286 -114 -312 -102 -332C-88 -354 -54 -358 -34 -342C-28 -338 -26 -330 -30 -326Z', fill('hair')) + circle(-118, -332, 23, fill('hair')) + path('M-104 -346Q-98 -334 -104 -318', line('red', 7))
    + circle(-72, -296, 7.5, fill('skin')) + circle(-52, -284, 8, fill('cheek', 0.75)) + path('M-46 -306L-33 -304', line('hair', 4.5)) + path('M-48 -318Q-40 -324 -30 -318', line('hair', 4.5)) + path('M-36 -274Q-30 -279 -24 -276', line('hair', 4)), 'translate(-11 3)')
  // the scarf round the neck, then the near arm over it all
  m += path('M-118 -262C-104 -250 -88 -240 -70 -238', line('white', 22)) + path('M-103 -259L-96 -240', line('blue', 6))
  m += path('M-112 -220C-88 -196 -56 -192 -20 -202', line('red', 32)) + path('M-104 -200C-82 -182 -52 -178 -26 -186', line('wine', 5)) + path('M-20 -202L-16 -203', line('wine', 32)) + circle(-1, -206, 15, fill('skin')) + path('M4 -218V-196', line('skin', 13))
  return m
}
/** Where the pusher's hands meet a ball of radius r standing at x: `s` is the pusher's scale. */
const hands = (x, r, s) => x - Math.sqrt(r * r - (r - 214 * s) ** 2) - 8 * s
const scene = (x, y, r, s) => group(pusher(), `translate(${r1(hands(x, r, s))} ${r1(y)}) scale(${s})`) + stop(x, y, r)
/** Their shadows on the floor. */
const floor = (x, y, r, s) => oval(x + r * 0.06, y + r * 0.03, r * 0.8, r * 0.1, fill('edge')) + oval(hands(x, r, s) - 200 * s, y + 6 * s, 200 * s, 15 * s, fill('edge'))

const keep = (at) => words('keep', { text: 'Keep\ngoing', font: HEAD, weight: 900, color: C.ink, tall: 0.88, spacing: -0.03, role: 'title', ...at })
const week = (at) => typed('week', { text: 'Week six is always\nthe hard one.', weight: 700, color: C.ink, tall: 1.18, ...at })
const push = (at, marks) => drawing('push', { ...at, marks, palette: C, says: 'Somebody small rolling an enormous period away' })

function post() {
  const { width: W, height: H } = SHAPES.post
  const [y, x, r, s] = [1120, 812, 296, 1.02]
  return [
    page(SHAPES.post, C.wall),
    plain('floor', { x: 0, y, w: W, h: H - y, fill: C.floor }),
    drawing('shadow', { x: 0, y: y - 60, w: W, h: 150, marks: floor(x, y + 14, r, s), palette: C, says: 'Shadows on the floor' }),
    push({ x: 130, y: 500, w: W - 130, h: 660 }, scene(x, y + 14, r, s)),
    keep({ x: 46, y: 46.5, w: 964, h: 459, valign: 'middle', size: 212, valign: 'bottom' }),
    week({ x: 52, y: 1200, w: 976, h: 104, size: 38 }),
  ]
}
function story() {
  const { width: W, height: H } = SHAPES.story
  const [y, x, r, s] = [1640, 862, 390, 1.2]
  return [
    page(SHAPES.story, C.wall),
    plain('floor', { x: 0, y, w: W, h: H - y, fill: C.floor }),
    drawing('shadow', { x: 0, y: y - 60, w: W, h: 160, marks: floor(x, y + 16, r, s), palette: C, says: 'Shadows on the floor' }),
    push({ x: 20, y: 860, w: W - 20, h: 830 }, scene(x, y + 16, r, s)),
    keep({ x: 46, y: 262, w: 900, h: 480, size: 212, valign: 'bottom' }),
    week({ x: 52, y: 778.3, w: 727, h: 104, valign: 'top', size: 40 }),
  ]
}
function wide() {
  const { width: W, height: H } = SHAPES.wide
  const [y, x, r, s] = [880, 1682, 392, 1.28]
  return [
    page(SHAPES.wide, C.wall),
    plain('floor', { x: 0, y, w: W, h: H - y, fill: C.floor }),
    drawing('shadow', { x: 640, y: y - 60, w: W - 640, h: 160, marks: floor(x, y + 16, r, s), palette: C, says: 'Shadows on the floor' }),
    push({ x: 790, y: 60, w: W - 790, h: 880 }, scene(x, y + 16, r, s)),
    keep({ x: 60, y: 60, w: 760, h: 500, size: 224, valign: 'bottom' }),
    week({ x: 74, y: 906, w: 798, h: 114, valign: 'top', size: 44 }),
  ]
}

export default Object.freeze({
  slug: 'design-keep-going', title: 'One strong line',
  summary: 'A quote as a post, a story and a wide picture: two big words with no period, because somebody is rolling it away.',
  description: describe('The words are text notes, the wall and the floor are plain colored notes, and the person with the period is a drawing you can move.'),
  synonyms: ['quote', 'motivation', 'encouragement', 'saying', 'good words', 'training', 'team'],
  pages: [{ shape: SHAPES.post, notes: post() }, { shape: SHAPES.story, notes: story() }, { shape: SHAPES.wide, notes: wide() }],
})
