// Thanks to volunteers: gloves reach in from the top and the bottom of the page, each pair different, and the words
// are what they all reach for.
import { SHAPES, brushes, circle, describe, drawing, group, oval, page, path, r1, rect, words } from './kit.mjs'

const C = Object.freeze({
  blue: '#2347d9', ink: '#0d1a5c', white: '#ffffff', yellow: '#ffc928', red: '#ff4f36', pink: '#ffabcf', mint: '#8be8bf', green: '#0f8a5a', sky: '#a9ccff', orange: '#ff8f2b',
})
const { fill, line } = brushes(C)
const HEAD = 'Fraunces'
const TEXT = 'Space Grotesk'

// A right hand seen from its back, the wrist at 0,0 and the fingers up: [from, to, thickness].
const FINGERS = [[[-56, -140], [-88, -272], 45], [[-20, -156], [-32, -322], 46], [[20, -156], [30, -314], 45], [[56, -142], [86, -262], 41]]
const THUMB = [[-46, -56], [-104, -96], [-132, -178], 48]
const PALM = 'M-66 -6C-84 -60 -84 -120 -76 -158Q-70 -178 -48 -178H48Q70 -178 76 -158C84 -120 80 -60 62 -6Z'
const finger = ([a, b]) => `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`
const thumb = `M${THUMB[0]}Q${THUMB[1]} ${THUMB[2]}`
// the rubber on the thumb: the same line from its middle on, so it stays inside the outline
const half = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
const [KNEE, NAIL] = [half(half(THUMB[0], THUMB[1]), half(THUMB[1], THUMB[2])), half(THUMB[1], THUMB[2])]
const thumbTip = `M${KNEE.map(r1)}Q${NAIL.map(r1)} ${THUMB[2]}`
/** The thumb as a closed shape, `w` thick, for the clip: what is printed on the cloth runs on over it. */
const thumbShape = (w) => {
  const sides = [[], []]
  for (let i = 0; i <= 12; i++) {
    const t = i / 12
    const p = [0, 1].map((k) => (1 - t) ** 2 * THUMB[0][k] + 2 * t * (1 - t) * THUMB[1][k] + t * t * THUMB[2][k])
    const d = [0, 1].map((k) => 2 * (1 - t) * (THUMB[1][k] - THUMB[0][k]) + 2 * t * (THUMB[2][k] - THUMB[1][k]))
    const long = Math.hypot(...d)
    sides.forEach((side, k) => side.push([r1(p[0] + ((k ? 1 : -1) * d[1] * w) / 2 / long), r1(p[1] - ((k ? 1 : -1) * d[0] * w) / 2 / long)]))
  }
  return `M${sides[1].join('L')}A${w / 2} ${w / 2} 0 0 0 ${sides[0].at(-1)}L${sides[0].reverse().join('L')}Z`
}

/** What the cloth of a glove is printed with, inside its outline. */
const PRINT = {
  dots: (p) => [0, 1, 2, 3, 4, 5, 6, 7].flatMap((r) => [-4, -3, -2, -1, 0, 1, 2, 3].map((k) => circle(k * 38 + (r % 2) * 19, -300 + r * 40, 8, fill(p)))).join(''),
  stripes: (p) => Array.from({ length: 9 }, (_, r) => rect(-170, -300 + r * 36, 340, 14, fill(p))).join(''),
  sprigs: (p) => [[-52, -40], [6, -70], [48, -24], [-30, -112], [36, -128], [-4, -14], [-66, -190], [-26, -220], [28, -214], [74, -190], [-104, -112]].map(([x, y], i) => group(path('M0 12V-8', line(p, 4)) + oval(-8, -6, 9, 5, fill(p), 35) + oval(8, -6, 9, 5, fill(p), -35) + circle(0, -15, 5, fill(p)), `translate(${x} ${y}) rotate(${(i * 47) % 70 - 35})`)).join(''),
  checks: (p) => Array.from({ length: 8 }, (_, k) => rect(-170 + k * 44, -340, 16, 350, fill(p, 0.55))).join('') + Array.from({ length: 8 }, (_, k) => rect(-170, -330 + k * 44, 340, 16, fill(p, 0.55))).join(''),
  plain: () => '',
}
/** A glove: [cloth, dipped fingers, print, its color, cuff, sleeve, the sleeve's stripe]. `left` turns it into the other hand. */
function glove(x, y, turn, s, [cloth, dip, print, tone, cuff, sleeve, stripe], left, id) {
  const all = FINGERS.map((f) => path(finger(f), line('ink', f[2] + 12))).join('') + path(thumb, line('ink', THUMB[3] + 12)) + path(PALM, line('ink', 12))
  const clip = `<clipPath id="${id}"><path d="${PALM}"/><path d="${thumbShape(THUMB[3])}"/>${FINGERS.map(([a, b, w]) => `<rect x="${-w / 2}" y="${r1(-Math.hypot(b[0] - a[0], b[1] - a[1]) - w / 2)}" width="${w}" height="${r1(Math.hypot(b[0] - a[0], b[1] - a[1]) + w)}" rx="${w / 2}" transform="translate(${a[0]} ${a[1]}) rotate(${r1((Math.atan2(b[0] - a[0], a[1] - b[1]) * 180) / Math.PI)})"/>`).join('')}</clipPath>`
  const cloths = path(thumb, line(cloth, THUMB[3])) + FINGERS.map((f) => path(finger(f), line(cloth, f[2]))).join('') + path(PALM, fill(cloth)) + group(PRINT[print](tone), '', ` clip-path="url(#${id})"`)
  // the rubber on the last half of each finger, and the seams between them
  const tip = ([a, b, w], from) => path(`M${r1(a[0] + (b[0] - a[0]) * from)} ${r1(a[1] + (b[1] - a[1]) * from)}L${b[0]} ${b[1]}`, line(dip, w + 2)) // a hair over the cloth, so none of it shows around the rubber
  const seams = path('M-38 -160L-46 -196M0 -168V-208M38 -160L45 -196', line('ink', 7)) + path('M-50 -72Q-62 -90 -60 -112', line('ink', 6))
  const shineOn = FINGERS.map(([a, b]) => path(`M${r1(a[0] + (b[0] - a[0]) * 0.84 - 9)} ${r1(a[1] + (b[1] - a[1]) * 0.84)}L${r1(b[0] - 9)} ${r1(b[1] - 2)}`, line('white', 7, 0.6))).join('')
  const arm = rect(-68, 30, 136, 900, fill('ink')) + rect(-62, 40, 124, 900, fill(sleeve)) + Array.from({ length: 7 }, (_, k) => rect(-62, 92 + k * 62, 124, 24, fill(stripe))).join('')
  const knit = rect(-80, -18, 160, 78, fill('ink'), 16) + rect(-74, -12, 148, 66, fill(cuff), 11) + path([-50, -25, 0, 25, 50].map((k) => `M${k} -2V44`).join(''), line('ink', 5, 0.32))
  return group(arm + all + clip + cloths + FINGERS.map((f) => tip(f, 0.5)).join('') + path(thumbTip, line(dip, THUMB[3] + 2)) + shineOn + seams + knit,
    `translate(${r1(x)} ${r1(y)}) rotate(${r1(turn)}) scale(${left ? -s : s} ${s})`)
}
const PAIRS = [
  ['yellow', 'red', 'dots', 'white', 'red', 'white', 'sky'], ['white', 'green', 'sprigs', 'green', 'mint', 'yellow', 'orange'], ['pink', 'ink', 'stripes', 'white', 'white', 'green', 'mint'],
  ['mint', 'orange', 'checks', 'green', 'yellow', 'red', 'pink'], ['red', 'yellow', 'dots', 'pink', 'white', 'sky', 'white'], ['sky', 'white', 'stripes', 'ink', 'red', 'pink', 'red'],
  ['orange', 'mint', 'sprigs', 'white', 'green', 'white', 'yellow'], ['green', 'pink', 'dots', 'mint', 'yellow', 'orange', 'yellow'],
]
/** A tulip on its stem, standing among the hands. */
const tulip = (x, y, turn, s, paint, dark) => group(path('M0 0V420', line('ink', 26)) + path('M0 0V420', line('mint', 14)) + path('M4 230Q84 150 74 40Q10 110 4 230Z', fill('mint'))
  + path('M-64 -96Q-70 14 0 20Q70 14 64 -96L30 -58L0 -112L-30 -58Z', `${line('ink', 14)}`) + path('M-64 -96Q-70 14 0 20Q70 14 64 -96L30 -58L0 -112L-30 -58Z', fill(paint)) + path('M0 -112Q-46 -30 0 20Q46 -30 0 -112Z', fill(dark)), `translate(${x} ${y}) rotate(${turn}) scale(${s})`)

/** The hands of one edge: [x, y, turn, size, which pair, left hand]. Drawn in the order given. */
const crowd = (name, list) => list.map(([x, y, turn, s, pair, left], i) => glove(x, y, turn, s, PAIRS[pair], left, `${name}${i}`)).join('')
const hands = (id, at, marks, says) => drawing(id, { ...at, marks, palette: C, says })

const thanks = (at) => words('thanks', { text: 'Thank\nyou all.', font: HEAD, weight: 800, color: C.white, align: 'middle', tall: 0.96, spacing: -0.03, role: 'title', ...at })
const count = (at) => words('count', { text: '64 pairs of hands, 900 tulips,\none very long Saturday.', font: TEXT, weight: 700, color: C.white, align: 'middle', tall: 1.3, ...at })
const who = (at) => words('who', { text: 'Elm Street Garden', font: TEXT, weight: 700, color: C.yellow, align: 'middle', role: 'kicker', ...at })

function post() {
  const { width: W, height: H } = SHAPES.post
  return [
    page(SHAPES.post, C.blue),
    hands('hands_top', { x: 0, y: 0, w: W, h: 420 }, crowd('t', [[330, 44, 172, 0.98, 5, true], [760, 34, 190, 0.98, 6, false], [86, 72, 152, 1, 2, false], [1000, 80, 208, 1, 3, true], [548, 0, 181, 1.02, 1, false]]), 'Gloved hands reaching down'),
    hands('hands_bottom', { x: 0, y: 960, w: W, h: H - 960 }, crowd('b', [[330, 1336, -8, 1.02, 7, false], [742, 1326, 9, 1.02, 0, true], [90, 1300, -22, 1, 4, true], [994, 1296, 23, 1, 5, false], [540, 1354, 1, 1.04, 2, true]]), 'Gloved hands reaching up'),
    who({ x: 50, y: 414, w: 980, h: 66, size: 38 }),
    thanks({ x: 50, y: 458, w: 980, h: 390, size: 168 }),
    count({ x: 50, y: 846, w: 980, h: 112, size: 36 }),
  ]
}
function story() {
  const { width: W, height: H } = SHAPES.story
  return [
    page(SHAPES.story, C.blue),
    hands('hands_top', { x: 0, y: 0, w: W, h: 330 }, crowd('t', [[330, -60, 172, 0.98, 5, true], [760, -70, 190, 0.98, 6, false], [86, -34, 152, 1, 2, false], [1000, -26, 208, 1, 3, true], [548, -104, 181, 1.02, 1, false]]), 'Gloved hands reaching down'),
    hands('hands_bottom', { x: 0, y: 930, w: W, h: H - 930 },
      crowd('r', [[176, 1400, -9, 1.02, 1, false], [540, 1372, 1, 1.02, 3, true], [906, 1396, 10, 1.02, 6, true]])
      + tulip(358, 1290, -3, 0.8, 'red', 'orange') + tulip(728, 1280, 4, 0.8, 'pink', 'red')
      + crowd('b', [[344, 1690, -7, 1.06, 7, false], [742, 1680, 8, 1.06, 0, true], [66, 1740, -16, 1.04, 4, true], [1016, 1736, 17, 1.04, 5, false], [540, 1770, 1, 1.08, 2, true]]), 'Gloved hands reaching up, and two tulips'),
    who({ x: 50, y: 358, w: 980, h: 66, size: 38 }),
    thanks({ x: 50, y: 408, w: 980, h: 390, size: 168 }),
    count({ x: 50, y: 804, w: 980, h: 116, size: 38 }),
  ]
}
function wide() {
  const { width: W, height: H } = SHAPES.wide
  return [
    page(SHAPES.wide, C.blue),
    hands('hands_left', { x: 0, y: 0, w: 500, h: H }, crowd('l', [[86, 350, 82, 1.06, 7, false], [70, 740, 96, 1.06, 6, true], [128, 104, 118, 1.06, 5, true], [130, 978, 62, 1.06, 2, false], [104, 545, 90, 1.1, 0, false]]), 'Gloved hands reaching in from the left'),
    hands('hands_right', { x: W - 500, y: 0, w: 500, h: H }, crowd('r', [[W - 86, 340, -83, 1.06, 1, true], [W - 70, 745, -97, 1.06, 5, false], [W - 128, 100, -118, 1.06, 4, false], [W - 130, 982, -62, 1.06, 3, true], [W - 104, 540, -90, 1.1, 2, true]]), 'Gloved hands reaching in from the right'),
    who({ x: 510, y: 256, w: 900, h: 70, size: 44 }),
    thanks({ x: 510, y: 316, w: 900, h: 380, size: 162 }),
    count({ x: 500, y: 714, w: 920, h: 176, size: 44 }),
  ]
}

export default Object.freeze({
  slug: 'design-thank-you-gloves', title: 'Thank you, volunteers',
  summary: 'Thanks to volunteers as a post, a story and a wide picture: gloves of every kind reach in, and the words are what they reach for.',
  description: describe('The words are text notes, the blue page is a plain colored note, and the crowds of gloves are drawings you can move.'),
  synonyms: ['volunteers', 'thanks', 'thank you', 'community', 'garden', 'cleanup', 'nonprofit'],
  pages: [{ shape: SHAPES.post, notes: post() }, { shape: SHAPES.story, notes: story() }, { shape: SHAPES.wide, notes: wide() }],
})
