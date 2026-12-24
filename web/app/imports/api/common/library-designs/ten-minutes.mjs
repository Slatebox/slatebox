// A call for speakers: the number is the headline. The light on it is a sixth of a clock face, which is ten minutes.
import { SHAPES, brushes, circle, describe, drawing, group, oval, page, path, plain, r1, rect, seeded, words } from './kit.mjs'

const C = Object.freeze({
  red: '#d81e3e', beam: '#ffc6d6', pool: '#ffe6ec', ink: '#2a0211', white: '#ffffff', wine: '#7d0a26',
  skin: '#8a4f33', gold: '#ffc83d', steel: '#5a2a3a',
})
const { fill, line } = brushes(C)
const HEAD = 'Abril Fatface'
const TEXT = 'Inter'

/** The beam: 60 degrees of light from a lamp `above` the page, over (x, 0), cut at the page's sides. One plain shape. */
function beam(x, above, W, H) {
  const wide = Math.tan(Math.PI / 6)
  const [a, b] = [Math.max(0, x - above * wide), Math.min(W, x + above * wide)]
  const [left, right] = [Math.min(H, x / wide - above), Math.min(H, (W - x) / wide - above)]
  const foot = (side) => (side < 0 ? Math.max(0, x - (above + H) * wide) : Math.min(W, x + (above + H) * wide))
  const d = `M${r1(a)} 0L${r1(b)} 0L${r1(right < H ? W : foot(1))} ${r1(right)}L${r1(foot(1))} ${H}L${r1(foot(-1))} ${H}L${r1(left < H ? 0 : foot(-1))} ${r1(left)}Z`
  const x0 = foot(-1)
  return plain('beam', { x: x0, y: 0, w: foot(1) - x0, h: H, shape: { name: 'beam', d, fillRule: 'nonzero' }, fill: C.beam })
}

/** Somebody at a microphone, one arm out, their feet at (x, y). About 420 high at scale 1. */
function speaker(x, y, s) {
  let m = path('M-60 2L40 2L300 74L120 74Z', fill('wine', 0.22))
  // legs and shoes
  m += path('M-30 -196L-44 -14L-14 -14L2 -160L20 -14L50 -14L34 -196Z', fill('ink')) + path('M-62 0C-62 -14 -48 -20 -12 -18L-12 0ZM18 -18C52 -20 68 -14 70 0L18 0Z', fill('red'))
  // the arm that is out, then the jacket and the shirt
  m += path('M34 -308C74 -296 104 -306 138 -350', line('gold', 30)) + circle(146, -362, 14, fill('skin')) + path('M148 -368L166 -388M152 -364L176 -372M142 -370L146 -394', line('skin', 8))
  m += path('M-46 -300C-44 -326 -24 -334 2 -334C30 -334 46 -326 48 -300L54 -186C22 -176 -22 -176 -50 -186Z', fill('gold')) + path('M-14 -334L4 -276L22 -334Z', fill('white')) + path('M4 -276V-182', line('ink', 4, 0.5))
  // the other hand holds the stand
  m += path('M-36 -306C-70 -270 -76 -244 -92 -236', line('gold', 28)) + path('M-104 0V-330', line('ink', 8)) + path('M-140 0C-140 -14 -68 -14 -68 0Z', fill('ink')) + circle(-100, -236, 15, fill('skin'))
  m += group(rect(-12, -8, 24, 46, fill('ink'), 8) + oval(0, -18, 19, 23, fill('steel')) + path('M-17 -20H17M-14 -29H14M-15 -10H15', line('beam', 3, 0.6)), 'translate(-88 -346) rotate(58)')
  // the head, turned to the microphone, mid-sentence
  m += path('M-12 -344H18V-326Q4 -312 -12 -326Z', fill('skin')) + circle(8, -386, 45, fill('ink')) + circle(40, -400, 26, fill('ink')) + circle(6, -424, 27, fill('ink')) + circle(34, -366, 22, fill('ink'))
  m += path('M-32 -384C-34 -414 -10 -424 8 -418C28 -412 34 -396 32 -376C30 -352 14 -338 -4 -338C-24 -338 -34 -350 -34 -364L-44 -370Z', fill('skin')) + path('M-32 -386C-24 -404 -2 -410 18 -400C28 -396 30 -384 34 -380C42 -410 20 -432 -6 -428C-28 -424 -38 -404 -32 -386Z', fill('ink'))
  m += path('M-33 -365C-22 -371 -11 -367 -6 -359C-10 -340 -28 -339 -33 -350Z', fill('ink')) + path('M-33 -365C-22 -371 -11 -367 -6 -359C-16 -355 -26 -355 -33 -356Z', fill('white')) + circle(-17, -384, 4.4, fill('ink')) + path('M-26 -396Q-18 -402 -10 -396', line('ink', 4)) + circle(22, -372, 8, fill('skin')) + circle(23, -358, 5, fill('gold'))
  return group(m, `translate(${r1(x)} ${r1(y)}) scale(${s})`)
}
/** The backs of the audience's heads along the top of a dark floor at y. */
function crowd(x, w, y, s, seed, deep) {
  const next = seeded(seed)
  let m = ''
  let at = x - 20
  let k = 0
  while (at < x + w + 60 * s) {
    const r = (40 + next() * 12) * s
    const up = (18 + next() * 40) * s
    const cy = y - up
    m += path(`M${r1(at - r * 1.9)} ${r1(y + 70 * s)}Q${r1(at - r * 1.7)} ${r1(cy + r * 1.1)} ${r1(at)} ${r1(cy + r * 1)}Q${r1(at + r * 1.7)} ${r1(cy + r * 1.1)} ${r1(at + r * 1.9)} ${r1(y + 70 * s)}Z`, fill('ink')) + oval(at, cy, r * 0.88, r * 1.08, fill('ink'))
    if (k % 5 === 1) m += circle(at, cy - r * 1.2, r * 0.42, fill('ink'))
    if (k % 5 === 3) m += group(path('M-86 34C-108 22 -112 -4 -98 -18C-114 -42 -98 -68 -76 -70C-78 -98 -48 -116 -26 -106C-10 -126 24 -124 36 -106C62 -114 86 -94 82 -70C106 -62 112 -34 98 -18C114 2 104 28 84 36C60 62 -62 60 -86 34Z', fill('ink')), `translate(${r1(at)} ${r1(cy)}) scale(${r1(r * 1.1) / 100})`)
    if (k % 5 === 4) m += group(path('M-122 -62C-60 -46 60 -46 122 -62C132 -58 130 -44 120 -40C60 -20 -60 -20 -120 -40C-130 -44 -132 -58 -122 -62Z', fill('ink')) + path('M-78 -44C-76 -96 -70 -134 -52 -140C-34 -145 -16 -130 0 -130C16 -130 34 -145 52 -140C70 -134 76 -96 78 -44Z', fill('ink')), `translate(${r1(at)} ${r1(cy)}) rotate(${k % 2 ? -4 : 5}) scale(${r1(r * 1.05) / 100})`)
    at += r * (2.15 + next() * 0.55)
    k++
  }
  return m + rect(x, y + 60 * s, w, deep, fill('ink'))
}

const got = (at) => words('got', { text: 'Do you have', font: HEAD, color: C.ink, align: 'middle', tall: 1, role: 'subtitle', ...at })
const ten = (at) => words('ten', { text: '10', font: HEAD, color: C.ink, align: 'middle', valign: 'middle', tall: 1, role: 'title', ...at })
const good = (at) => words('good', { text: 'good minutes?', font: HEAD, color: C.ink, align: 'middle', tall: 1, role: 'subtitle', ...at })
const night = (at) => words('night', { text: 'Soapbox Night needs speakers', font: TEXT, weight: 700, color: C.white, align: 'middle', tall: 1.25, ...at })
const when = (at) => words('when', { text: 'First Thursday of the month, upstairs at the Mill', font: TEXT, weight: 500, color: C.white, align: 'middle', tall: 1.25, ...at })

// The number comes before the lines above and below it: its note is the tallest, and one that holds another goes behind it.
function post() {
  const { width: W, height: H } = SHAPES.post
  return [
    page(SHAPES.post, C.red),
    beam(540, 450, W, H),
    plain('pool', { x: 190, y: 896, w: 700, h: 130, shape: 'ellipse', fill: C.pool }),
    drawing('speaker', { x: 300, y: 660, w: 560, h: 360, marks: speaker(540, 966, 0.55), palette: C, says: 'Somebody speaking into a microphone' }),
    drawing('crowd', { x: 0, y: 930, w: W, h: H - 930, marks: crowd(0, W, 1092, 1, 6, 400), palette: C, says: 'The backs of an audience\'s heads' }),
    ten({ x: 60, y: 26, w: 960, h: 650, size: 470 }),
    got({ x: 53, y: 37, w: 974, h: 126, valign: 'top', size: 84 }),
    good({ x: 60, y: 552, w: 960, h: 128, size: 84 }),
    night({ x: 60, y: 1140, w: 960, h: 66, size: 38 }),
    when({ x: 60, y: 1192, w: 960, h: 96, size: 34 }),
  ]
}
function story() {
  const { width: W, height: H } = SHAPES.story
  return [
    page(SHAPES.story, C.red),
    beam(540, 170, W, H),
    plain('pool', { x: 150, y: 1586, w: 780, h: 150, shape: 'ellipse', fill: C.pool }),
    drawing('speaker', { x: 220, y: 1140, w: 700, h: 610, marks: speaker(540, 1664, 1.08), palette: C, says: 'Somebody speaking into a microphone' }),
    drawing('crowd', { x: 0, y: 1620, w: W, h: H - 1620, marks: crowd(-236, W + 236, 1822, 1.12, 6, 400), palette: C, says: 'The backs of an audience\'s heads' }),
    ten({ x: 60, y: 226, w: 960, h: 692, size: 500 }),
    got({ x: 53, y: 246, w: 974, h: 126, valign: 'middle', size: 84 }),
    good({ x: 60, y: 778, w: 960, h: 134, size: 84 }),
    night({ x: 60, y: 954, w: 960, h: 66, size: 38, color: C.ink }),
    when({ x: 60, y: 1008, w: 960, h: 100, size: 34, color: C.ink }),
  ]
}
function wide() {
  const { width: W, height: H } = SHAPES.wide
  return [
    page(SHAPES.wide, C.red),
    beam(590, 640, W, H),
    plain('pool', { x: 740, y: 780, w: 560, h: 120, shape: 'ellipse', fill: C.pool }),
    drawing('speaker', { x: 820, y: 400, w: 560, h: 480, marks: speaker(1066, 838, 0.86), palette: C, says: 'Somebody speaking into a microphone' }),
    drawing('crowd', { x: 0, y: 800, w: W, h: H - 800, marks: crowd(0, W, 996, 1.16, 6, 400), palette: C, says: 'The backs of an audience\'s heads' }),
    ten({ x: 214, y: 42.5, w: 722, h: 692, valign: 'top', size: 500 }),
    got({ x: 70, y: 40, w: 1010, h: 130, size: 86 }),
    good({ x: 215, y: 588, w: 720, h: 140, size: 86 }),
    night({ x: 1420, y: 60, w: 440, h: 500, size: 56, align: 'left', tall: 1.1, text: 'Soapbox\nNight needs\nspeakers' }),
    when({ x: 1420, y: 540, w: 440, h: 238, size: 44, align: 'left', text: 'First Thursday\nof the month,\nupstairs at the Mill' }),
  ]
}

export default Object.freeze({
  slug: 'design-ten-minutes', title: 'Call for speakers',
  summary: 'A call for speakers as a post, a story and a wide picture: a giant 10 in the spotlight, and somebody using their minutes.',
  description: describe('The words are text notes, the red page and the light are plain colored notes, and the speaker and the audience are drawings you can move.'),
  synonyms: ['speakers wanted', 'call for speakers', 'open mic', 'talks', 'conference', 'meetup', 'join us'],
  pages: [{ shape: SHAPES.post, notes: post() }, { shape: SHAPES.story, notes: story() }, { shape: SHAPES.wide, notes: wide() }],
})
