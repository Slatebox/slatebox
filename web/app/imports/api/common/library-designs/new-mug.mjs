// A new team member, with no photo needed: everyone's mug is on the shelf, and the bright one is new. Any name fits.
import { SHAPES, brushes, circle, describe, drawing, group, oval, page, path, plain, r1, rect, seeded, words } from './kit.mjs'

const C = Object.freeze({
  wall: '#17503d', deep: '#0e3a2c', leaf: '#3f8a68', sage: '#8fc0a0', milk: '#eef3dc', bone: '#cfd9bd', ink: '#0a231b', wood: '#d99a5b', plank: '#a9682f',
  yellow: '#ffc51f', honey: '#e89508', sun: '#ffe483',
})
const { fill, line } = brushes(C)
const HEAD = 'Space Grotesk'
const HAND = 'Caveat'

const BODY = 'M-76 -150H76V-40C76 -12 60 0 36 0H-36C-60 0 -76 -12 -76 -40Z'
/** What is painted on a mug, inside its outline. */
const PAINTED = {
  stripes: (a) => [-128, -92, -56, -20].map((y) => rect(-80, y, 160, 17, fill(a))).join(''),
  dots: (a) => [0, 1, 2, 3].flatMap((r) => [-2, -1, 0, 1, 2].map((k) => circle(k * 36 + (r % 2) * 18, -124 + r * 34, 8, fill(a)))).join(''),
  dipped: (a) => path('M-80 -70Q-58 -92 -36 -72T8 -76T50 -70T80 -84V4H-80Z', fill(a)),
  moon: (a, b) => circle(0, -78, 38, fill(a)) + circle(17, -88, 32, fill(b)) + circle(34, -114, 5, fill(a)) + circle(50, -84, 4, fill(a)),
  waves: (a) => [-122, -88, -54, -20].map((y) => path(`M-84 ${y}q14 -18 28 0t28 0t28 0t28 0t28 0t28 0`, line(a, 8))).join(''),
  checks: (a) => [0, 1, 2, 3].flatMap((r) => [0, 1, 2, 3].filter((k) => (r + k) % 2 === 0).map((k) => rect(-76 + k * 38, -150 + r * 38, 38, 38, fill(a)))).join(''),
  leaves: (a) => path('M0 -18V-124', line(a, 5)) + [[-1, -44], [1, -60], [-1, -76], [1, -92]].map(([s, y]) => path(`M0 ${y}Q${s * 14} ${y - 30} ${s * 46} ${y - 24}Q${s * 34} ${y + 4} 0 ${y}Z`, fill(a))).join('') + oval(0, -128, 9, 15, fill(a)),
  speckle: (a) => { const next = seeded(21); return Array.from({ length: 34 }, () => circle(-70 + next() * 140, -142 + next() * 134, 1.8 + next() * 3.4, fill(a))).join('') },
  bands: (a) => rect(-80, -112, 160, 34, fill(a)) + rect(-80, -70, 160, 7, fill(a)) + rect(-80, -127, 160, 7, fill(a)),
  mountain: (a) => path('M-80 -28L-34 -96L-8 -58L24 -112L80 -30V4H-80Z', fill(a)) + circle(-44, -122, 11, fill(a)),
  plain: () => '',
  heart: (a) => path('M0 -44C-52 -80 -36 -116 -12 -112C-4 -110 0 -102 0 -98C0 -102 4 -110 12 -112C36 -116 52 -80 0 -44Z', fill(a)),
}
const HANDLE = 'M66 -118C126 -128 130 -34 62 -40'

/** A mug standing at (x, floor): its glaze, what is painted on it, and which side its handle is on. */
function mug(x, floor, s, [glaze, art, ink, shade], flip, id) {
  const clip = `m${id}`
  return `<clipPath id="${clip}"><path d="${BODY}"/></clipPath>`
    + group(group(path(HANDLE, line(shade, 23)) + path('M66 -121C122 -131 126 -38 62 -44', line(glaze, 18)), flip < 0 ? 'scale(-1 1)' : 'scale(1)')
      + path(BODY, fill(glaze)) + group(PAINTED[art](ink, glaze) + path('M44 -152H80V4H20C42 -24 46 -80 44 -152Z', fill('ink', 0.16)), '', ` clip-path="url(#${clip})"`)
      + oval(0, -150, 76, 13, fill(shade)) + oval(0, -149, 67, 9, fill('ink')), `translate(${r1(x)} ${r1(floor)}) scale(${s})`)
}
/** The new one: brighter than the rest, still hot, and pleased to be here. tall is how high its steam goes. */
function newMug(x, floor, s, tall = 1) {
  const steam = (dx, dy, k) => {
    const [w, h] = [r1(26 * k * (0.4 + tall * 0.6)), 72 * k * tall]
    const wave = `c-${w} ${r1(-h * 0.39)} ${w} ${r1(-h * 0.61)} 0 ${r1(-h)}`
    return path(`M${dx} ${dy}${wave}${tall < 0.7 ? '' : wave}`, line('milk', 11))
  }
  return group(steam(-26, -184, 1) + steam(20, -196, 1.1)
    + oval(6, 2, 88, 9, fill('ink', 0.45)) + path(HANDLE, line('honey', 23)) + path('M66 -121C122 -131 126 -38 62 -44', line('yellow', 18))
    + path(BODY, fill('yellow')) + path('M46 -150H76V-40C76 -12 60 0 36 0H20C42 -24 48 -80 46 -150Z', fill('honey')) + path('M-58 -122V-54', line('sun', 9))
    + circle(-26, -92, 7.5, fill('ink')) + circle(20, -92, 7.5, fill('ink')) + path('M-22 -66Q-3 -44 16 -66', line('ink', 7))
    + oval(0, -150, 76, 13, fill('honey')) + oval(0, -149, 67, 9, fill('ink')), `translate(${r1(x)} ${r1(floor)}) scale(${s})`)
}
const GLAZES = [
  ['milk', 'stripes', 'leaf', 'bone'], ['sage', 'dipped', 'deep', 'leaf'], ['deep', 'moon', 'milk', 'ink'], ['milk', 'speckle', 'deep', 'bone'], ['leaf', 'dots', 'milk', 'deep'],
  ['bone', 'leaves', 'wall', 'sage'], ['sage', 'waves', 'milk', 'leaf'], ['milk', 'mountain', 'leaf', 'bone'], ['deep', 'bands', 'sage', 'ink'], ['milk', 'checks', 'wall', 'bone'],
  ['leaf', 'heart', 'milk', 'deep'], ['bone', 'dipped', 'leaf', 'sage'], ['sage', 'speckle', 'deep', 'leaf'], ['milk', 'waves', 'wall', 'bone'],
  ['deep', 'leaves', 'sage', 'ink'],
]
/** Shelves of mugs across x to x + w: rows of [floor, which way each handle points (1 right, -1 left, 0 for the new one's place)]. */
function shelves(x, w, s, rows, first = 0) {
  let k = first
  return rows.map(([floor, ways]) => ways.map((way, i) => (way ? mug(x + ((i + 0.5) * w) / ways.length, floor, s, GLAZES[k % GLAZES.length], way, k++) : '')).join('')).join('')
}
/** A shelf across the page with its edge and the shade under it. */
const shelf = (id, x, y, w) => [plain(`${id}_shade`, { x, y: y + 26, w, h: 26, fill: C.deep }), plain(id, { x, y, w, h: 28, fill: C.wood })]
/** An arrow drawn by hand from the note to the mug. */
const arrow = (d, tip) => path(d, line('yellow', 7)) + path(tip, line('yellow', 7))

const meet = (at) => words('meet', { text: 'Meet\nNoor.', font: HEAD, weight: 700, color: C.milk, tall: 0.92, spacing: -0.05, role: 'title', ...at })
const from = (at) => words('from', { text: 'She joins the front desk\non Monday. Say hello.', font: HEAD, weight: 500, color: C.milk, tall: 1.3, ...at })
const hers = (at) => words('hers', { text: 'the yellow\none is hers.', font: HAND, weight: 700, color: C.yellow, tall: 0.9, valign: 'middle', turn: -4, role: 'label', ...at })
const mugs = (at, marks) => drawing('mugs', { ...at, marks, palette: C, says: 'Shelves of mugs, each one different' })
const fresh = (at, marks) => drawing('new_mug', { ...at, marks, palette: C, says: 'A new yellow mug with a smile, full and steaming' })

function post() {
  const { width: W } = SHAPES.post
  return [
    page(SHAPES.post, C.wall),
    mugs({ x: 0, y: 804, w: W, h: 490 }, shelves(44, 992, 1.06, [[984, [-1, 1, 0, 1]], [1286, [-1, -1, 1, 1]]])),
    ...shelf('shelf_1', 0, 984, W), ...shelf('shelf_2', 0, 1286, W),
    fresh({ x: 540, y: 690, w: 270, h: 304 }, newMug(664, 984, 1.06, 0.62)),
    meet({ x: 47, y: 30, w: 871, h: 517, valign: 'middle', size: 228 }),
    from({ x: 58, y: 528, w: 960, h: 124, size: 42 }),
    hers({ x: 50, y: 652, w: 404, h: 150, size: 58, align: 'right' }),
    drawing('arrow', { x: 466, y: 712, w: 106, h: 106, marks: arrow('M476 724Q540 730 556 798', 'M526 780L558 802L564 766'), palette: C, says: 'An arrow to the yellow mug' }),
  ]
}
function story() {
  const { width: W } = SHAPES.story
  return [
    page(SHAPES.story, C.wall),
    drawing('mugs_top', { x: 0, y: 0, w: W, h: 208, marks: shelves(44, 992, 1.06, [[200, [-1, 1, 1, 1]]], 11), palette: C, says: 'A shelf of mugs, each one different' }),
    mugs({ x: 0, y: 1030, w: W, h: 804 }, shelves(44, 992, 1.06, [[1214, [-1, 0, 1, 1]], [1520, [-1, -1, 1, 1]], [1826, [-1, 1, 1, 1]]])),
    ...shelf('shelf_1', 0, 200, W), ...shelf('shelf_2', 0, 1214, W), ...shelf('shelf_3', 0, 1520, W), ...shelf('shelf_4', 0, 1826, W),
    fresh({ x: 280, y: 920, w: 270, h: 304 }, newMug(416, 1214, 1.06, 0.62)),
    meet({ x: 47, y: 244, w: 871, h: 517, valign: 'middle', size: 228 }),
    from({ x: 58, y: 744, w: 960, h: 124, size: 42 }),
    hers({ x: 620, y: 836, w: 420, h: 150, size: 62 }),
    drawing('arrow', { x: 486, y: 902, w: 122, h: 132, marks: arrow('M598 912Q534 922 508 1016', 'M494 984L507 1020L540 998'), palette: C, says: 'An arrow to the yellow mug' }),
  ]
}
function wide() {
  const { width: W } = SHAPES.wide
  return [
    page(SHAPES.wide, C.wall),
    mugs({ x: 900, y: 110, w: W - 900, h: 874 }, shelves(908, 976, 1.04, [[316, [-1, -1, 1, 1]], [646, [0, 1, 1, 1]], [976, [-1, 1, 1, 1]]])),
    ...shelf('shelf_1', 900, 316, W - 900), ...shelf('shelf_2', 900, 646, W - 900), ...shelf('shelf_3', 900, 976, W - 900),
    fresh({ x: 930, y: 376, w: 240, h: 280 }, newMug(1030, 646, 1.04, 0.62)),
    meet({ x: 64, y: 48.5, w: 766, h: 455, valign: 'middle', size: 200 }),
    hers({ x: 490, y: 572, w: 400, h: 150, size: 58 }),
    drawing('arrow', { x: 690, y: 490, w: 230, h: 90, marks: arrow('M706 566Q750 506 896 526', 'M870 502L900 527L866 545'), palette: C, says: 'An arrow to the yellow mug' }),
    from({ x: 78, y: 824, w: 800, h: 182, size: 44 }),
  ]
}

export default Object.freeze({
  slug: 'design-new-mug', title: 'New team member',
  summary: 'A welcome for someone new as a post, a story and a wide picture: everyone’s mug on the shelf, and one new bright one.',
  description: describe('The words are text notes, the wall and the shelves are plain colored notes, and the mugs are drawings, the new one on its own so you can move it. No photo is needed.'),
  synonyms: ['new hire', 'welcome', 'meet the team', 'introduction', 'staff', 'announcement'],
  pages: [{ shape: SHAPES.post, notes: post() }, { shape: SHAPES.story, notes: story() }, { shape: SHAPES.wide, notes: wide() }],
})
