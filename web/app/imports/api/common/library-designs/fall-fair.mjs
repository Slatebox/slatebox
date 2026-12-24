// A school fair, told by the slowest thing at it: one donkey, as large as the page allows, its ears up behind the
// title (on the wide page, its tail). It has stood so long that leaves lie on it, and a snail is going past.
// What stands behind the title is dark all over, so the cream letters read on it whatever they say.
import { SHAPES, brushes, circle, describe, drawing, group, oval, page, path, plain, polar, r1, rect, seeded, smooth, words } from './kit.mjs'

const C = Object.freeze({
  orange: '#e4651c', plum: '#3d1530', cream: '#fff1d6', coat: '#6a4560', dim: '#4c2c47', oat: '#f6dfc4', pink: '#ee8f86', rose: '#94405a', hoof: '#260c1f',
  gold: '#ffb727', crimson: '#a81f1d', rust: '#c2420c', green: '#1f6152', moss: '#8a9a3b',
})
const { fill, line } = brushes(C)
const HEAD = 'Abril Fatface'
const TEXT = 'PT Sans'

// ─── Leaves ────────────────────────────────────────────────────────────────────────────────────
// Half of a maple leaf's edge, from its tip down to its stem: [degrees from the tip, distance].
const MAPLE = [[0, 1], [11, 0.66], [22, 0.7], [27, 0.5], [44, 0.62], [57, 0.95], [66, 0.66], [82, 0.72], [88, 0.46], [108, 0.5], [122, 0.7], [138, 0.42], [168, 0.34]]
const maple = (() => {
  const right = MAPLE.map(([a, d]) => polar(0, 0, a - 90, d * 100))
  const left = MAPLE.slice(1).reverse().map(([a, d]) => polar(0, 0, -a - 90, d * 100))
  return `M${[...right, ...left].map((p) => p.map(r1).join(' ')).join('L')}Z`
})()
const VEINS = 'M0 96L0 -62M0 26L46 -30M0 26L-46 -30M0 34L54 22M0 34L-54 22'
/** A maple leaf, or (k odd) a plain oval one, centered on (x, y), `size` across. */
const leaf = (x, y, size, turn, paint, vein, k = 0) => group(
  k % 2
    ? path('M0 -92C46 -56 52 12 0 84C-52 12 -46 -56 0 -92Z', fill(paint)) + path('M0 104L0 -62M0 -10L24 -34M0 -10L-24 -34M0 26L26 0M0 26L-26 0', line(vein, 6))
    : path(maple, fill(paint)) + path(VEINS, line(vein, 5)),
  `translate(${r1(x)} ${r1(y)}) rotate(${r1(turn)}) scale(${r1(size / 2) / 100})`)
const LEAF = [['gold', 'rust'], ['crimson', 'orange'], ['rust', 'gold'], ['gold', 'orange'], ['moss', 'plum']]
/** Leaves scattered at the given places: [x, y, size, turn, color]. */
const leaves = (places) => places.map(([x, y, size, turn, c = 0], i) => leaf(x, y, size, turn, ...LEAF[c], i)).join('')

// ─── The donkey ────────────────────────────────────────────────────────────────────────────────
// Drawn 1020 wide and 900 high, its hooves on y 860, looking right.
const BODY = 'M128 430C112 326 176 268 268 262C356 257 424 304 512 292C578 283 612 246 646 204C676 166 700 128 742 104L836 214C826 296 786 366 756 440C734 516 706 566 640 582C530 616 390 618 300 596C196 578 138 520 128 430Z'
const FACE = 'M722 146C726 86 790 60 842 96C894 136 944 204 984 262C1014 306 1000 360 950 372C906 382 872 360 846 332C812 306 768 292 744 248C726 216 720 184 722 146Z'
const ear = (turn, paint, inside) => group(path('M-26 10C-62 -70 -52 -190 4 -262C56 -190 62 -70 26 10Z', fill(paint)) + (inside ? path('M-9 -14C-34 -78 -28 -166 5 -218C34 -166 36 -78 12 -14Z', fill(inside)) : ''), `translate(770 112) rotate(${turn})`)
/** A leg from the body at (x, y) to its hoof, `lean` px further on. */
const leg = (x, y, wide, lean, paint) => {
  const f = x + lean
  return path(`M${x - wide} ${y}C${x - wide} ${y + 90} ${f - 34} ${y + 120} ${f - 32} 700L${f - 36} 806L${f + 36} 806L${f + 32} 700C${f + 36} ${y + 120} ${x + wide} ${y + 90} ${x + wide} ${y}Z`, fill(paint))
    + path(`M${f - 38} 796L${f + 38} 796L${f + 50} 860L${f - 46} 860Z`, fill('hoof'))
}

function donkey() {
  let m = `<defs><clipPath id="body"><path d="${BODY}"/></clipPath><clipPath id="face"><path d="${FACE}"/></clipPath></defs>`
  // what is on its far side
  m += leg(318, 500, 62, 34, 'dim') + leg(640, 480, 50, 92, 'dim') + ear(26, 'dim')
  // the tail, hanging
  m += path('M146 352C100 346 66 372 62 446', line('coat', 24)) + path('M50 430C20 470 14 540 42 600C50 570 56 566 60 592C92 540 92 474 76 434Z', fill('hoof'))
  m += leg(212, 450, 74, -30, 'coat') + leg(646, 480, 58, -34, 'coat')
  m += path(BODY, fill('coat'))
  // the belly's paler underside, and the dark stripe every donkey has over its shoulder
  m += group(oval(452, 632, 236, 62, fill('oat'), -3) + path('M622 214C640 290 640 360 612 430', line('dim', 26)), '', ' clip-path="url(#body)"')
  // the mane, cut short and standing
  const mane = Array.from({ length: 9 }, (_, i) => { const t = i / 8; return [628 + t * 104, 226 - t * 124 - Math.sin(t * Math.PI) * 6] })
  m += mane.map(([x, y], i) => path(`M${r1(x - 20)} ${r1(y + 26)}L${r1(x - 26 + (i % 2) * 5)} ${r1(y - 26 - (i % 2) * 7)}L${r1(x + 26)} ${r1(y + 2)}Z`, fill('hoof'))).join('')
  // the blanket, with a fringe
  const cloth = 'M326 266C396 268 440 298 520 290L536 470L316 470Z'
  m += path(Array.from({ length: 11 }, (_, i) => `M${r1(324 + i * 20.5)} 468L${r1(324 + i * 20.5)} 494`).join(''), line('gold', 9))
  m += `<clipPath id="cloth"><path d="${cloth}"/></clipPath>` + path(cloth, fill('green'))
  m += group(rect(300, 300, 250, 16, fill('gold')) + rect(300, 440, 250, 16, fill('gold')) + Array.from({ length: 5 }, (_, i) => path(`M${318 + i * 52} 378L${344 + i * 52} 340L${370 + i * 52} 378L${344 + i * 52} 416Z`, fill(i % 2 ? 'gold' : 'pink')) + circle(344 + i * 52, 378, 9, fill('green'))).join(''), '', ' clip-path="url(#cloth)"')
  // the head: near ear, face, pale nose, forelock
  m += path(FACE, fill('coat'))
  m += group(oval(972, 330, 92, 70, fill('oat'), 48), '', ' clip-path="url(#face)"')
  m += ear(-17, 'coat', 'rose')
  m += path('M738 108C742 72 776 58 806 66C824 92 836 128 834 160C818 134 808 126 796 126C798 146 794 158 788 170C776 140 758 122 738 108Z', fill('hoof'))
  m += oval(972, 292, 10, 14, fill('dim'), -36) + path('M996 338C972 352 934 346 912 322', line('dim', 8))
  // the eye: a pale ring, half shut
  m += oval(852, 188, 42, 38, fill('oat')) + circle(854, 190, 25, fill('cream')) + circle(861, 195, 14, fill('hoof')) + circle(866, 190, 4.5, fill('cream'))
  m += path('M806 194C808 146 896 142 898 188C880 180 830 182 806 194Z', fill('dim')) + path('M822 224C838 236 866 236 882 222', line('dim', 5))
  // the halter
  m += path('M916 190C892 226 878 270 874 350M892 262C850 250 800 236 752 236', line('crimson', 17)) + circle(890, 262, 15, fill('gold')) + circle(890, 262, 7, fill('coat'))
  // what has come down on it since it stopped
  return m + leaves([[222, 246, 108, -28, 1], [276, 226, 92, 34, 3], [432, 262, 96, 12, 0]])
}
const donkeyAt = (x, y, s) => group(donkey(), `translate(${r1(x)} ${r1(y)}) scale(${s})`)

/** A snail about 190 wide, on its way right, its foot on y. */
function snail(x, y, s) {
  const turns = Array.from({ length: 30 }, (_, i) => polar(0, 0, i * 34 + 80, 6 + i * 1.75))
  return group(
    path('M-104 0C-70 -22 -20 -20 26 -22C58 -26 56 -78 78 -88C104 -92 112 -58 100 -30C92 -8 74 0 52 0Z', fill('oat'))
    + path('M80 -84L72 -122M92 -84L102 -120', line('oat', 7)) + circle(72, -124, 8, fill('hoof')) + circle(102, -122, 8, fill('hoof'))
    + circle(-14, -66, 60, fill('crimson')) + group(path(smooth(turns), line('gold', 9)), 'translate(-14 -66)') + path('M88 -50Q98 -46 104 -54', line('hoof', 4)),
    `translate(${r1(x)} ${r1(y)}) scale(${s})`)
}

/** The ground: one plain note, its top a slow rise. */
const field = (shape, y, rise) => {
  const [W, h] = [shape.width, shape.height - y]
  return plain('field', { x: 0, y, w: W, h, shape: { name: 'field', d: `M0 ${rise}Q${W / 2} ${-rise} ${W} ${rise}L${W} ${h}L0 ${h}Z`, fillRule: 'nonzero' }, fill: C.plum })
}
/** Leaves lying along the ground from x to x + w, round y, in a repeatable scatter. */
function litter(x, w, y, deep, count, size, seed) {
  const next = seeded(seed)
  return leaves(Array.from({ length: count }, (_, i) => [x + ((i + 0.2 + next() * 0.6) / count) * w, y + next() * deep, size * (0.75 + next() * 0.5), next() * 360, Math.floor(next() * 5)]))
}

const school = (at) => words('school', { text: 'Maple Hill School', font: TEXT, weight: 700, color: C.gold, role: 'kicker', ...at })
const fair = (at) => words('fair', { text: 'Fall Fair', font: HEAD, color: C.cream, align: 'middle', valign: 'bottom', tall: 0.95, role: 'title', ...at })
const when = (at) => words('when', { text: 'Saturday, October 16, 10 to 3\nRides, pies and one very slow donkey', font: TEXT, weight: 700, color: C.cream, tall: 1.3, ...at })
const theDonkey = (box, x, y, s) => drawing('donkey', { ...box, marks: donkeyAt(x, y, s), palette: C, says: 'A very slow donkey in a blanket, leaves lying on its back' })
const theSnail = (x, y, s) => drawing('snail', { x: x - 114 * s, y: y - 140 * s, w: 228 * s, h: 142 * s, marks: snail(x, y, s), palette: C, says: 'A snail going past' })

function post() {
  const { width: W, height: H } = SHAPES.post
  return [
    page(SHAPES.post, C.orange),
    drawing('falling', { x: 0, y: 400, w: W, h: 560, marks: leaves([[96, 560, 124, 24, 0], [292, 474, 84, -40, 1], [1016, 830, 108, 40, 0], [36, 800, 84, -18, 1]]), palette: C, says: 'Leaves falling' }),
    field(SHAPES.post, 1086, 16),
    theDonkey({ x: 40, y: 190, w: 1004, h: 940 }, 62, 322, 0.935),
    theSnail(950, 1112, 0.8),
    fair({ x: 46, y: 60, w: 988, h: 364, size: 252 }),
    school({ x: 55, y: 1138, w: 970, h: 60, size: 37 }),
    when({ x: 55, y: 1187, w: 970, h: 106, size: 36 }),
  ]
}

function story() {
  const { width: W, height: H } = SHAPES.story
  return [
    page(SHAPES.story, C.orange),
    drawing('falling', { x: 0, y: 0, w: W, h: 1380, marks: leaves([[120, 130, 150, 24, 0], [420, 90, 96, -40, 1], [820, 160, 130, 70, 0], [980, 70, 84, 10, 1], [110, 1010, 130, -18, 1], [420, 930, 92, 40, 0], [1016, 1330, 104, 40, 0]]), palette: C, says: 'Leaves falling' }),
    field(SHAPES.story, 1610, 20),
    theDonkey({ x: 20, y: 610, w: 1060, h: 1050 }, 32, 772, 1.01),
    drawing('litter', { x: 0, y: 1670, w: W, h: 250, marks: litter(-20, W + 40, 1760, 110, 13, 150, 9), palette: C, says: 'Leaves on the ground' }),
    theSnail(950, 1648, 0.9),
    school({ x: 55, y: 262, w: 970, h: 70, size: 42, color: C.plum }),
    when({ x: 55, y: 322, w: 970, h: 122, size: 40, color: C.plum }),
    fair({ x: 46, y: 470, w: 988, h: 382, size: 252 }),
  ]
}

function wide() {
  const { width: W, height: H } = SHAPES.wide
  return [
    page(SHAPES.wide, C.orange),
    drawing('falling', { x: 780, y: 60, w: W - 780, h: 760, marks: leaves([[930, 290, 124, 24, 0], [1130, 200, 88, -40, 1], [1790, 230, 140, 60, 0], [1850, 560, 96, 10, 1], [1720, 690, 110, -30, 0]]), palette: C, says: 'Leaves falling' }),
    field(SHAPES.wide, 984, 14),
    // on the ground, clear of the hooves: the ground holds it whole, so a press never brings the ground over the donkey
    drawing('litter', { x: 30, y: 986, w: 570, h: 94, marks: leaves([[112, 1036, 66, 74, 4], [156, 1044, 78, -58, 1], [402, 1042, 60, 118, 2], [446, 1032, 84, -24, 0], [516, 1046, 70, 82, 1], [556, 1034, 62, 28, 0]]), palette: C, says: 'Leaves on the ground' }),
    theDonkey({ x: 612, y: 30, w: 1040, h: 1020 }, 616, 172, 1),
    theSnail(1732, 1032, 1),
    fair({ x: 62, y: 6, w: 690, h: 740, size: 324, align: 'left', text: 'Fall\nFair', tall: 0.9 }),
    school({ x: 75, y: 743, w: 584, h: 70, size: 46, color: C.plum }),
    when({ x: 75, y: 804, w: 636, h: 164, size: 44, color: C.plum, text: 'Saturday, October 16, 10 to 3\nPies, rides, one very slow donkey', tall: 1.2 }),
  ]
}

export default Object.freeze({
  slug: 'design-fall-fair', title: 'School fair',
  summary: 'A school fair as a post, a story and a wide picture: one very slow donkey, as large as the page, in October color.',
  description: describe('The words are text notes, the orange page and the dark ground are plain colored notes, and the donkey, the snail and the leaves are drawings you can move.'),
  synonyms: ['school', 'carnival', 'fete', 'festival', 'fall', 'family day', 'story'],
  pages: [{ shape: SHAPES.post, notes: post() }, { shape: SHAPES.story, notes: story() }, { shape: SHAPES.wide, notes: wide() }],
})
