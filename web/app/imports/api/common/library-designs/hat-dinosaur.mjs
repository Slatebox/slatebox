// A child's birthday as a stegosaurus: the plates down its back are party hats, and the spikes on its tail are candles.
import { SHAPES, along, brushes, circle, describe, drawing, group, oval, page, part, path, plain, polar, r1, rect, seeded, words } from './kit.mjs'

const C = Object.freeze({ pink: '#ff8fab', deep: '#f26a8d', leaf: '#0f7a5f', moss: '#0a5b48', lime: '#58c08a', ink: '#23123d', cream: '#fff5e0', sun: '#ffd23e', sky: '#5fc3f5', red: '#ef3e36', orange: '#ff8a1f', violet: '#7b4be0', white: '#ffffff', grape: '#5320ad' })
const { fill, line } = brushes(C)
const FONT = 'Fraunces'

/** A party hat whose brim's middle is (0, 0), `h` tall and `w` wide, with its own pattern and a pompom. */
function hat(w, h, [color, mark], kind, id) {
  const b = w * 0.13
  const cone = `M${r1(-w / 2)} 0L0 ${r1(-h)}L${r1(w / 2)} 0Q0 ${r1(b * 2)} ${r1(-w / 2)} 0Z`
  let marks = ''
  if (kind === 'stripes') for (let i = 0; i < 5; i++) { const y = -h * (0.04 + i * 0.21); marks += path(`M${r1(-w)} ${r1(y + h * 0.2)}L${r1(w)} ${r1(y - h * 0.16)}`, line(mark, h * 0.085)) }
  if (kind === 'rings') for (let i = 0; i < 4; i++) { const y = -h * (0.12 + i * 0.22); marks += path(`M${r1(-w)} ${r1(y - b)}Q0 ${r1(y + b * 1.8)} ${r1(w)} ${r1(y - b)}`, line(mark, h * 0.08)) }
  if (kind === 'dots') marks = [[-0.24, 0.06], [0.04, 0.0], [0.3, 0.05], [-0.12, 0.26], [0.15, 0.24], [0, 0.47], [0.02, 0.7]].map(([x, y]) => circle(x * w, -y * h, w * 0.062, fill(mark))).join('')
  if (kind === 'zigzag') for (let i = 0; i < 3; i++) { const y = -h * (0.14 + i * 0.27); marks += path(Array.from({ length: 9 }, (_, k) => `${k ? 'L' : 'M'}${r1((-0.6 + k * 0.15) * w)} ${r1(y + (k % 2 ? -h * 0.07 : h * 0.05))}`).join(''), line(mark, h * 0.055)) }
  return `<clipPath id="${id}"><path d="${cone}"/></clipPath>` + path(cone, fill(color)) + group(marks + path(`M${r1(w * 0.12)} ${r1(b * 2)}L0 ${r1(-h)}L${r1(w)} ${r1(b)}Z`, fill('ink', 0.12)), '', ` clip-path="url(#${id})"`)
    + Array.from({ length: 9 }, (_, i) => { const [x, y] = polar(0, -h, i * 40, h * 0.075); return circle(x, y, h * 0.05, fill(i % 2 ? 'white' : mark)) }).join('') + circle(0, -h, h * 0.07, fill('white'))
}
const LOOKS = [[['sun', 'red'], 'dots'], [['sky', 'white'], 'stripes'], [['red', 'cream'], 'zigzag'], [['violet', 'sun'], 'rings'], [['orange', 'white'], 'dots'], [['cream', 'red'], 'stripes'], [['sky', 'violet'], 'zigzag'], [['sun', 'violet'], 'rings'], [['red', 'white'], 'dots']]

/** The dinosaur, 1000 wide, its feet on y = 0, walking left. */
function stegosaurus() {
  // the line of its back, from the neck to the tip of the tail
  const back = [[212, -262], [262, -332], [352, -408], [462, -446], [572, -430], [668, -366], [752, -282], [846, -226], [952, -214]]
  const places = along(back, 40)
  const at = (t) => places[Math.round(t * 40)]
  const hats = [[0.03, 62, 78], [0.13, 82, 108], [0.25, 104, 142], [0.385, 120, 170], [0.525, 118, 164], [0.655, 98, 132], [0.76, 74, 96]]
    .map(([t, w, h], i) => { const [x, y, nx, ny] = at(t); return group(hat(w, h, ...LOOKS[i], `hat${i}`), `translate(${r1(x + nx * 12)} ${r1(y + ny * 12)}) rotate(${r1((Math.atan2(-nx, ny) * 180) / Math.PI)})`) })
  const body = 'M150 -196C176 -236 214 -272 262 -334C330 -416 398 -446 466 -446C590 -446 650 -388 712 -316C774 -250 846 -222 966 -222C984 -221 984 -202 966 -197C880 -176 806 -160 744 -128C730 -120 724 -108 720 -92L300 -92C262 -96 232 -108 206 -126C190 -128 172 -128 150 -126C116 -120 74 -118 48 -128C22 -138 14 -160 28 -178C48 -204 104 -220 150 -196Z'
  const leg = (x, w, h, dark) => path(`M${x - w * 0.5} -150C${x - w * 0.62} -90 ${x - w * 0.5} -40 ${x - w * 0.56} -12C${x - w * 0.56} -2 ${x - w * 0.5} 0 ${x - w * 0.4} 0H${x + w * 0.42}C${x + w * 0.54} 0 ${x + w * 0.56} -8 ${x + w * 0.52} -18C${x + w * 0.42} -60 ${x + w * 0.66} -100 ${x + w * 0.7} -${h}Z`, fill(dark ? 'moss' : 'leaf')) + (dark ? '' : [-0.32, -0.06, 0.2].map((k) => path(`M${r1(x + w * k - 7)} 0C${r1(x + w * k - 7)} -13 ${r1(x + w * k + 9)} -13 ${r1(x + w * k + 9)} 0Z`, fill('cream'))).join(''))
  const rand = seeded(5)
  const spots = [[352, -330, 22], [412, -372, 14], [470, -330, 28], [548, -368, 18], [600, -312, 24], [420, -270, 16], [660, -262, 16], [520, -262, 12], [316, -268, 13], [742, -216, 11], [804, -204, 8]].map(([x, y, r]) => oval(x, y, r, r * 0.86, fill('lime', 0.55 + rand() * 0.2), 20)).join('')
  // four lit candles for the spikes of the tail, two of them on its far side
  const spikes = [[826, -218, -14], [868, -214, 0], [908, -210, 10], [944, -208, 22]].map(([x, y, turn], i) => group(rect(-10, -70, 20, 76, fill(['sun', 'white', 'sky', 'sun'][i])) + path('M-10 -10L10 -24M-10 -32L10 -46M-10 -54L10 -68', line(['red', 'violet', 'white', 'red'][i], 7)) + path('M0 -70V-80', line('ink', 3)) + path('M0 -76C-15 -76 -14 -94 2 -116C8 -100 15 -94 13 -86C12 -78 6 -76 0 -76Z', fill('orange')) + path('M0 -78C-8 -78 -7 -88 1 -98C4 -90 8 -78 0 -78Z', fill('sun')), `translate(${x} ${y}) rotate(${turn})`)).join('')
  return leg(368, 78, 130, true) + leg(628, 84, 140, true) + hats.filter((_, i) => i % 2).join('') + hats.filter((_, i) => !(i % 2)).join('') + spikes
    + path(body, fill('leaf')) + path('M206 -126C232 -108 262 -96 300 -92H720C724 -108 730 -120 744 -128C806 -160 880 -176 964 -196C860 -190 770 -178 690 -150C560 -112 380 -112 206 -126Z', fill('lime')) + spots
    + leg(296, 86, 170) + leg(690, 104, 200)
    // its face, pleased
    + circle(118, -176, 13, fill('white')) + circle(114, -175, 7.5, fill('ink')) + circle(111, -178, 2.6, fill('white')) + path('M104 -198Q118 -206 132 -197', line('moss', 6)) + circle(36, -170, 3.6, fill('moss')) + path('M34 -146C58 -136 86 -138 108 -150', line('ink', 5)) + oval(132, -150, 14, 9, fill('deep', 0.8))
}
/** Paper confetti, thrown about where the words are not. */
const confetti = (spots, s) => { const rand = seeded(9); const colors = ['sun', 'white', 'violet', 'red', 'cream', 'sky']; return spots.map(([x, y], i) => (i % 3 ? group(rect(-7 * s, -3 * s, 14 * s, 6 * s, fill(colors[i % 6])), `translate(${x} ${y}) rotate(${r1(rand() * 180)})`) : circle(x, y, 4.4 * s, fill(colors[i % 6])))).join('') }

const PARTS = Object.freeze([
  part('name', 'whose birthday it is', { needed: true }), part('age', 'how old they are turning', { put: (n) => ({ age: `is ${n}!` }) }),
  part('day', 'the day', { needed: true }), part('time', 'when it starts and ends'), part('place', 'where it is', { needed: true }), part('reply', 'who to reply to, and by when'),
])
const SAYS = 'A stegosaurus whose back plates are party hats and whose tail spikes are candles'

function invitation() {
  const shape = SHAPES.invitation
  const { width: W, height: H } = shape
  const small = { font: FONT, size: 17, color: C.ink }
  return [
    page(shape, C.pink),
    plain('ground', { x: 0, y: 494, w: W, h: H - 494, fill: C.cream }),
    drawing('dinosaur', { x: 0, y: 194, w: W, h: 322, marks: confetti([[36, 262], [78, 292], [44, 340], [112, 232], [388, 230], [446, 262], [410, 306], [452, 330], [350, 210]], 1) + group(stegosaurus(), 'translate(0 508) scale(0.482)'), palette: C, says: SAYS }),
    words('name', { x: 26, y: 6, w: 428, h: 120, size: 86, font: FONT, weight: 800, spacing: -0.03, color: C.ink, tall: 0.95, valign: 'bottom', role: 'title', one: true, text: 'Leo' }),
    words('age', { x: 26, y: 106, w: 330, h: 120, size: 84, font: FONT, weight: 800, spacing: -0.03, color: C.grape, tall: 0.95, role: 'title', one: true, text: 'is five!' }),
    words('day', { x: 26, y: 510, w: 254, h: 52, valign: 'bottom', text: 'Saturday, April 18', ...small, weight: 700, size: 16 }),
    words('time', { x: 26, y: 562, w: 254, h: 34, text: 'from two to four', ...small, size: 16 }),
    words('place', { x: 286, y: 538, w: 168, h: 62, text: 'Our house\n9 Fennel Road', ...small, tall: 1.25, size: 16 }),
    words('reply', { x: 26, y: 602, w: 428, h: 40, valign: 'bottom', text: 'Roar back to Dana by April 10: 555 0127', ...small, size: 14 }),
  ]
}
function story() {
  const shape = SHAPES.story
  const { width: W, height: H } = shape
  const small = { font: FONT, size: 42, color: C.ink }
  return [
    page(shape, C.pink),
    // the ground is in the drawing: a shape of its own holds no words here, so a press would bring it in front of the feet
    drawing('dinosaur', { x: 0, y: 1060, w: W, h: H - 1060, marks: rect(0, 1748, W, H - 1748, fill('cream')) + confetti([[70, 1230], [160, 1310], [90, 1440], [270, 1180], [860, 1160], [1000, 1250], [930, 1360], [780, 1100], [620, 1084], [200, 1100]], 2.3) + group(stegosaurus(), 'translate(6 1786) scale(1.07)'), palette: C, says: SAYS }),
    words('name', { x: 60, y: 256, w: 960, h: 270, size: 196, font: FONT, weight: 800, spacing: -0.03, color: C.ink, tall: 0.95, valign: 'bottom', role: 'title', one: true, text: 'Leo' }),
    words('age', { x: 60, y: 486, w: 960, h: 270, size: 196, font: FONT, weight: 800, spacing: -0.03, color: C.grape, tall: 0.95, role: 'title', one: true, text: 'is five!' }),
    words('day', { x: 60, y: 750, w: 570, h: 90, valign: 'bottom', text: 'Saturday, April 18', ...small, weight: 700, size: 39 }),
    words('time', { x: 60, y: 840, w: 570, h: 70, text: 'from two to four', ...small, size: 39 }),
    words('place', { x: 640, y: 784, w: 380, h: 128, text: 'Our house\n9 Fennel Road', ...small, tall: 1.25, size: 39 }),
    words('reply', { x: 60, y: 930, w: 600, h: 106, text: 'Roar back to Dana\nby April 10: 555 0127', ...small, size: 35, tall: 1.25 }),
  ]
}

export default Object.freeze({
  slug: 'design-hat-dinosaur', title: 'Birthday, dinosaur in party hats', kind: 'invitation', parts: PARTS,
  summary: 'A child’s birthday invitation: a stegosaurus with party hats for plates and candles for spikes.',
  description: describe('The name, age, day, time, place and reply line are each a text note of their own, and the dinosaur is one drawing.', 'invitation'),
  synonyms: ['birthday', 'kids party', 'dinosaur', 'children', 'party'],
  pages: [{ shape: SHAPES.invitation, notes: invitation() }, { shape: SHAPES.story, notes: story() }],
})
