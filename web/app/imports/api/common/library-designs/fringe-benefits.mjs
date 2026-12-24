// A salon's first visit offer. The page is a head of hair: the words sit in it, and the face under the fringe has just
// noticed the scissors.
import { SHAPES, brushes, circle, describe, drawing, group, oval, page, path, plain, r1, seeded, words } from './kit.mjs'

const C = Object.freeze({
  hair: '#3d0f2e', strand: '#5b2147', dusk: '#2a0820', skin: '#d98a5b', shade: '#b4643a', blush: '#f0705a', lip: '#e8233f', wine: '#a80f2c', white: '#fff8ef', iris: '#1d7f73', mint: '#8fdcc4', sun: '#ffc62e', steel: '#dfe5ee', edge: '#9aa6ba', cream: '#ffe6d3',
})
const { fill, line, stop } = brushes(C)
const HEAD = 'Lora'
const TEXT = 'PT Sans'

/** The face, its eyes level with (cx, ey), about 660 across at scale 1. */
function face(cx, ey, s) {
  const eye = (x, flip) => group(
    path('M-82 6C-54 -46 46 -52 84 -10C54 40 -42 46 -82 6Z', fill('white')), `translate(${x} 0) scale(${flip} 1)`) + circle(x + 22, -8, 33, fill('iris')) + circle(x + 24, -9, 17, fill('dusk')) + circle(x + 33, -19, 7, fill('white'))
    + group(path('M-88 8C-60 -44 24 -56 64 -34', line('dusk', 13)) + path('M-60 30C-30 44 30 42 62 20', line('shade', 5)), `translate(${x} 0) scale(${flip} 1)`)
  const marks = path('M-104 250L-112 470L112 470L104 250Z', fill('shade'))
    + path('M-332 -130C-344 80 -304 208 -196 306C-126 368 -62 392 0 392C62 392 126 368 196 306C304 208 344 80 332 -130Z', fill('skin'))
    + circle(-214, 122, 58, fill('blush', 0.5)) + circle(214, 122, 58, fill('blush', 0.5)) + [[-236, 96], [-206, 112], [-226, 134], [-186, 94], [190, 100], [216, 118], [238, 94], [204, 140]].map(([x, y]) => circle(x, y, 5, fill('shade'))).join('')
    + eye(-146, -1) + eye(146, 1)
    + path('M-30 132C-54 130 -52 96 -30 94M30 132C54 130 52 96 30 94M-14 138C-4 146 6 146 16 138', line('shade', 8)) + path('M4 -10C10 30 10 60 4 88', line('blush', 9, 0.35))
    + path('M-88 234C-52 212 -26 194 -11 198C-4 200 4 200 11 198C26 194 52 212 88 228C40 234 -40 236 -88 234Z', fill('wine')) + path('M-88 234C-40 238 40 236 88 228C62 290 -58 292 -88 234Z', fill('lip')) + path('M-34 262C-14 270 10 270 30 262', line('blush', 9)) + path('M-24 322C-8 330 10 330 26 322', line('shade', 6))
  return group(marks, `translate(${cx} ${ey}) scale(${s})`)
}

/** The hair in front of the face: the fringe, cut a little unevenly, and a lock down each side. */
function bob(cx, ey, s, left = -900) {
  const next = seeded(5)
  let marks = path('M-420 -150L420 -150L420 -84L-420 -84Z', fill('hair'))
  for (let x = -372; x <= 372; x += 46) {
    const end = -34 + next() * 34 + Math.abs(x) * 0.05
    marks += path(`M${x - 34} -90C${x - 32} -60 ${x - 16} ${r1(end - 14)} ${x - 2} ${r1(end)}C${x + 12} ${r1(end - 18)} ${x + 32} -56 ${x + 34} -90Z`, fill('hair'))
  }
  // a lock down each side, to the edge of the page, or (left) only as far as the hair that is blowing away
  const long = `M-900 -150L-292 -150C-290 -40 -300 120 -254 262C-240 312 -270 352 -330 352C-540 372 -760 372 -900 352Z`
  const short = `M${left} -150L-292 -150C-290 -40 -300 120 -254 262C-240 312 -270 352 -330 352C-370 354 ${left} 350 ${left} 320Z`
  marks += path(left > -900 ? short : long, fill('hair')) + group(path(long, fill('hair')), 'scale(-1 1)')
  return group(marks, `translate(${cx} ${ey}) scale(${s})`)
}

/** The headline's place in the hair, combed flat: strands fade out within `from` of (x, y) and are whole again at `to`. */
const sheen = ([x, y, from, to]) => `<defs>${['strand', 'dusk'].map((name) => `<radialGradient id="${name}" gradientUnits="userSpaceOnUse" cx="${x}" cy="${y}" r="${to}">${stop(name, 0, 0)}${stop(name, r1((from / to) * 100) / 100, 0)}${stop(name, 1)}</radialGradient>`).join('')}</defs>`
/** One strand, colored by sheen(). */
const hair = (name, wide) => `fill="none" stroke="url(#${name})" stroke-width="${wide}" stroke-linecap="round"`

/** Strands from the crown: into the fringe above the eyes, and down the locks at the sides. Quiet, so words read on them. */
function strands(cx, ey, s, calm, { top = -60, half = 540, count = 40, left = -900 } = {}) {
  let marks = sheen(calm)
  const next = seeded(8)
  for (let i = 0; i <= count; i++) {
    const t = (i / count) * 2 - 1
    const x = t * half
    const [way, side] = [Math.sign(x), Math.abs(x) / s]
    if (way < 0 && -side < left + 30) continue
    const down = ey - 170 * s
    let d = `M${r1(cx + x * 0.34)} ${top}C${r1(cx + x * 0.74)} ${r1(top + (down - top) * 0.28)} ${r1(cx + x)} ${r1(top + (down - top) * 0.6)} ${r1(cx + x)} ${r1(down)}`
    if (side < 322) d += `L${r1(cx + x * 1.005)} ${r1(ey - (62 + next() * 34) * s)}`
    else d += `C${r1(cx + x + way * 4)} ${r1(ey)} ${r1(cx + x + way * 16)} ${r1(ey + 140 * s)} ${r1(cx + x - way * 26 * s)} ${r1(ey + (292 + next() * 30) * s)}`
    marks += path(d, hair(i % 2 ? 'strand' : 'dusk', i % 3 ? 5 : 9))
  }
  return marks
}

/** Open scissors, the pivot at (x, y), their points to the left. */
function scissors(x, y, s, turn) {
  const half = (flip, light) => group(
    path('M26 -15L-276 -7C-290 -5 -288 8 -274 10L20 24Z', fill(light ? 'steel' : 'edge')) + path('M-262 2L10 6', line(light ? 'white' : 'steel', 5))
    + path('M10 -12C60 -12 100 6 136 34L122 54C86 34 50 24 14 22Z', fill('sun')) + oval(196, 74, 74, 50, line('sun', 26), 24), `scale(1 ${flip}) rotate(13)`)
  return group(half(-1, false) + half(1, true) + circle(10, 0, 17, fill('dusk')) + path('M2 -6L18 6', line('steel', 5)), `translate(${x} ${y}) rotate(${turn}) scale(${s})`)
}

const fringe = (at) => words('fringe', { text: 'Fringe\nbenefits', font: HEAD, weight: 700, color: C.cream, align: 'middle', tall: 1.16, spacing: -0.008, role: 'title', ...at })
const offer = (at) => words('offer', { text: '20% off your first cut', font: TEXT, weight: 700, color: C.sun, align: 'middle', tall: 1.2, role: 'subtitle', ...at })
const place = (at) => words('place', { text: 'Tuesday to Saturday, walk right in\nThe Parlor, upstairs on Finch Street', font: TEXT, weight: 700, color: C.dusk, align: 'middle', tall: 1.3, ...at })
/** A yellow sweater to its neck; its shoulders run off the page `edge` of the way down. */
const sweater = (cx, y, h, half, edge = 0.62) => plain('sweater', { x: cx - half, y, w: half * 2, h, shape: { name: 'sweater', d: `M0 ${h}L0 ${r1(h * edge)}C${r1(half * 0.2)} ${r1(h * 0.36)} ${r1(half * 0.5)} ${r1(h * 0.26)} ${r1(half * 0.72)} ${r1(h * 0.2)}L${r1(half * 0.74)} 0L${r1(half * 1.26)} 0L${r1(half * 1.28)} ${r1(h * 0.2)}C${r1(half * 1.5)} ${r1(h * 0.26)} ${r1(half * 1.8)} ${r1(h * 0.36)} ${r1(half * 2)} ${r1(h * edge)}L${r1(half * 2)} ${h}Z`, fillRule: 'nonzero' }, fill: C.sun })

function post() {
  const { width: W, height: H } = SHAPES.post
  const [cx, ey, s] = [540, 772, 0.98]
  return [
    page(SHAPES.post, C.hair),
    plain('wall', { x: 0, y: 960, w: W, h: H - 960, fill: C.mint }),
    drawing('face', { x: 150, y: 540, w: 780, h: 640, marks: face(cx, ey, s), palette: C, says: 'A face looking up at the scissors' }),
    sweater(540, 1140, 210, 540),
    drawing('fringe_cut', { x: 0, y: 460, w: W, h: 680, marks: bob(cx, ey, s), palette: C, says: 'Bangs down to the eyes, and hair to the chin' }),
    drawing('strands', { x: 0, y: 0, w: W, h: 1120, marks: strands(cx, ey, s, [540, 262, 400, 520]), palette: C, says: 'Strands of dark hair' }),
    drawing('scissors', { x: 570, y: 480, w: 510, h: 420, marks: scissors(886, 676, 0.94, 4), palette: C, says: 'Scissors about to cut the bangs' }),
    fringe({ x: 203, y: 44.5, w: 700, h: 430, valign: 'middle', size: 170 }),
    offer({ x: 294, y: 450.5, w: 492, h: 119, valign: 'middle', size: 52 }),
    place({ x: 60, y: 1190, w: 960, h: 104, size: 36 }),
  ]
}

function story() {
  const { width: W, height: H } = SHAPES.story
  const [cx, ey, s] = [540, 1296, 1.06]
  return [
    page(SHAPES.story, C.hair),
    plain('wall', { x: 0, y: 1500, w: W, h: H - 1500, fill: C.mint }),
    drawing('face', { x: 150, y: 1040, w: 780, h: 740, marks: face(cx, ey, s), palette: C, says: 'A face looking up at the scissors' }),
    sweater(540, 1690, 230, 540),
    drawing('fringe_cut', { x: 0, y: 960, w: W, h: 730, marks: bob(cx, ey, s), palette: C, says: 'Bangs down to the eyes, and hair to the chin' }),
    drawing('strands', { x: 0, y: 0, w: W, h: 1670, marks: strands(cx, ey, s, [540, 465, 410, 530]), palette: C, says: 'Strands of dark hair' }),
    drawing('scissors', { x: 570, y: 980, w: 510, h: 450, marks: scissors(890, 1192, 1, 4), palette: C, says: 'Scissors about to cut the bangs' }),
    fringe({ x: 100, y: 242.5, w: 880, h: 445, valign: 'middle', size: 176 }),
    offer({ x: 220, y: 690, w: 640, h: 100, valign: 'middle', size: 56 }),
    place({ x: 183.5, y: 788, w: 713, h: 166, valign: 'middle', size: 46, color: C.cream }),
  ]
}

function wide() {
  const { width: W, height: H } = SHAPES.wide
  const [cx, ey, s] = [1440, 560, 1.04]
  let sweep = sheen([390, 390, 470, 580])
  const next = seeded(9)
  for (let i = 0; i < 34; i++) {
    const t = i / 33
    const y = -60 + t * 980
    const y0 = 6 + t * 800
    const u = Math.min(1, y0 / 400)
    const x0 = cx - 390 * (0.34 * (1 - u) ** 3 + 3 * 0.74 * u * (1 - u) ** 2 + 3 * u * u * (1 - u) + u ** 3) - 6 - next() * 26
    sweep += path(`M${r1(x0)} ${r1(y0)}C${r1(x0 - 200)} ${r1(y0 + 30)} ${r1(760 - t * 60)} ${r1(y - 120 + next() * 20)} ${r1(420)} ${r1(y + 10)}C${r1(260)} ${r1(y + 70)} ${r1(120)} ${r1(y + 40)} -40 ${r1(y - 10)}`, hair(i % 2 ? 'strand' : 'dusk', i % 3 ? 6 : 10))
  }
  const mane = path('M-20 -20L1500 -20L1120 700L1110 926C1050 928 1000 950 900 930C700 890 560 990 380 1000C220 1010 100 960 -20 930Z', fill('hair'))
  return [
    page(SHAPES.wide, C.mint),
    drawing('mane', { x: 0, y: 0, w: 1500, h: 1040, marks: mane, palette: C, says: 'Long dark hair streaming to the left' }),
    drawing('face', { x: 1060, y: 280, w: 760, h: 760, marks: face(cx, ey, s), palette: C, says: 'A face looking up at the scissors' }),
    sweater(1440, 950, 130, 480, 1),
    drawing('fringe_cut', { x: 960, y: 0, w: W - 960, h: 940, marks: group(path('M-120 -640L560 -640L560 -84L-420 -84L-420 -330C-400 -460 -300 -560 -120 -640Z', fill('hair')), `translate(${cx} ${ey}) scale(${s})`) + bob(cx, ey, s, -400), palette: C, says: 'Bangs down to the eyes, and hair to the chin' }),
    drawing('blown', { x: 0, y: 0, w: 1400, h: 1010, marks: sweep, palette: C, says: 'Strands of hair blown to the left' }),
    drawing('strands', { x: 960, y: 0, w: W - 960, h: 920, marks: strands(cx, ey, s, [390, 390, 470, 580], { half: 500, count: 38, left: -376 }), palette: C, says: 'Strands of dark hair' }),
    drawing('scissors', { x: 1450, y: 240, w: 470, h: 450, marks: scissors(1770, 456, 1, 4), palette: C, says: 'Scissors about to cut the bangs' }),
    fringe({ x: 60, y: 45, w: 669, h: 435, valign: 'bottom', size: 172, align: 'left' }),
    offer({ x: 70, y: 492, w: 528, h: 105, valign: 'middle', size: 56, align: 'left' }),
    place({ x: 70, y: 594.5, w: 713, h: 166, valign: 'top', size: 46, color: C.cream, align: 'left' }),
  ]
}

export default Object.freeze({
  slug: 'design-fringe-benefits', title: 'Salon first visit',
  summary: 'A salon’s first visit offer as a post, a story and a wide picture: a face under a set of bangs that has just seen the scissors.',
  description: describe('The words are text notes, the hair color behind them, the wall and the sweater are plain colored notes, and the face, the bangs and the scissors are drawings you can move.'),
  synonyms: ['salon', 'hairdresser', 'haircut', 'barber', 'beauty', 'first visit', 'percent off'],
  pages: [{ shape: SHAPES.post, notes: post() }, { shape: SHAPES.story, notes: story() }, { shape: SHAPES.wide, notes: wide() }],
})
