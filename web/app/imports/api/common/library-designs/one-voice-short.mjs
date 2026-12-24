// A choir that needs one more singer: a wall of open mouths, and one tile with nobody in it yet.
import { SHAPES, brushes, circle, describe, drawing, group, oval, page, path, plain, r1, rect, words } from './kit.mjs'

const C = Object.freeze({
  wine: '#4a0c2b', plum: '#2c0719', tangerine: '#ff7a2e', butter: '#ffd772', rose: '#ff9fb2', aqua: '#9fdcd6', brick: '#d8372c',
  fair: '#fbd0ad', gold: '#e2a06c', brown: '#a3643a', deep: '#66392a', ginger: '#c8481a', straw: '#f0b13a', silver: '#d9d0d6', white: '#fff8f0', tongue: '#f2607c',
})
const { fill, line } = brushes(C)
const HEAD = 'Inter'

// ─── A singer, drawn in a tile 200 wide and high round (0, 0) ──────────────────────────────────
const MOUTHS = {
  o: { d: 'M0 14C15 14 21 24 21 37C21 51 13 60 0 60C-13 60 -21 51 -21 37C-21 24 -15 14 0 14Z', teeth: [-13, 12, 26, 8], tongue: [0, 58, 14, 10] },
  ah: { d: 'M-32 16C-14 11 14 11 32 16C34 44 18 63 0 63C-18 63 -34 44 -32 16Z', teeth: [-26, 8, 52, 14], tongue: [0, 60, 19, 13] },
  oo: { d: 'M0 22C10 22 14 29 14 37C14 46 9 52 0 52C-9 52 -14 46 -14 37C-14 29 -10 22 0 22Z', teeth: [0, 0, 0, 0], tongue: [0, 53, 9, 6] },
  ee: { d: 'M-37 22C-18 17 18 17 37 22C35 42 20 52 0 52C-20 52 -35 42 -37 22Z', teeth: [-31, 14, 62, 15], tongue: [0, 53, 20, 8] },
}
let clip = 0
const mouth = (kind) => {
  const { d, teeth, tongue } = MOUTHS[kind]
  const id = `mouth${clip++}`
  return path(d, fill('plum')) + `<clipPath id="${id}"><path d="${d}"/></clipPath>` + group(oval(...tongue, fill('tongue')) + rect(...teeth, fill('white'), 4), '', ` clip-path="url(#${id})"`)
}
const EYES = {
  shut: path('M-37 -12Q-25 -24 -13 -12M13 -12Q25 -24 37 -12', line('plum', 5.5)),
  soft: path('M-37 -17Q-25 -6 -13 -17M13 -17Q25 -6 37 -17', line('plum', 5.5)) + path('M-36 -13L-41 -8M36 -13L41 -8', line('plum', 4)),
  up: oval(-24, -15, 10, 12, fill('white')) + oval(24, -15, 10, 12, fill('white')) + circle(-22, -19, 6.5, fill('plum')) + circle(26, -19, 6.5, fill('plum')),
  dot: circle(-24, -14, 5.8, fill('plum')) + circle(24, -14, 5.8, fill('plum')),
}
const BROWS = { high: 'M-39 -34Q-26 -46 -12 -38M12 -38Q26 -46 39 -34', keen: 'M-38 -40Q-24 -42 -13 -33M13 -33Q24 -42 38 -40', flat: 'M-38 -36Q-26 -40 -13 -37M13 -37Q26 -40 38 -36' }
const NOSES = { short: 'M-4 -4Q-9 6 1 6', round: 'M-9 3Q-7 9 0 8Q7 9 9 3', long: 'M3 -12Q-1 -4 -9 5Q-5 9 3 7' }
const HEADS = {
  oval: 'M0 -68C36 -68 54 -42 53 -6C52 34 34 76 0 76C-34 76 -52 34 -53 -6C-54 -42 -36 -68 0 -68Z',
  round: 'M0 -66C40 -66 60 -38 59 0C58 44 34 74 0 74C-34 74 -58 44 -59 0C-60 -38 -40 -66 0 -66Z',
  square: 'M0 -68C38 -68 54 -48 54 -10C54 22 52 46 40 62C30 76 14 78 0 78C-14 78 -30 76 -40 62C-52 46 -54 22 -54 -10C-54 -48 -38 -68 0 -68Z',
}
const curls = (points, paint) => points.map(([x, y, r]) => circle(x, y, r, fill(paint))).join('')

/** Hair, hats and scarves: what lies behind the head and what lies over it. */
const TOPS = {
  bob: (h) => [path('M0 -84C52 -84 70 -44 68 4C68 34 72 52 62 62L-62 62C-72 52 -68 34 -68 4C-70 -44 -52 -84 0 -84Z', fill(h)), path('M-58 -8C-60 -56 -34 -76 0 -76C34 -76 60 -56 58 -8C50 -22 48 -34 40 -44C12 -36 -28 -36 -44 -44C-50 -32 -52 -20 -58 -8Z', fill(h))],
  afro: (h) => [curls([[0, -58, 52], [-46, -44, 42], [46, -44, 42], [-66, -8, 34], [66, -8, 34], [-58, 24, 24], [58, 24, 24], [-22, -80, 34], [24, -80, 34]], h), path('M-52 -26C-46 -52 -26 -58 0 -58C26 -58 46 -52 52 -26C58 -62 30 -78 0 -78C-30 -78 -58 -62 -52 -26Z', fill(h))],
  bun: (h) => [circle(0, -92, 25, fill(h)) + path('M0 -80C46 -80 64 -46 62 0C62 12 58 20 54 24L-54 24C-58 20 -62 12 -62 0C-64 -46 -46 -80 0 -80Z', fill(h)), path('M-57 -4C-60 -54 -36 -76 0 -76C36 -76 60 -54 57 -4C50 -34 30 -52 0 -56C-30 -52 -50 -34 -57 -4Z', fill(h))],
  long: (h) => [path('M0 -84C52 -84 70 -46 70 4C70 50 76 82 84 104L-84 104C-76 82 -70 50 -70 4C-70 -46 -52 -84 0 -84Z', fill(h)), path('M-58 6C-64 -52 -34 -76 4 -76C40 -76 62 -50 58 6C54 -20 44 -44 14 -58C-6 -40 -44 -30 -58 6Z', fill(h))],
  curly: (h) => ['', curls([[-48, -36, 19], [-36, -58, 21], [-10, -70, 22], [18, -70, 22], [41, -55, 20], [51, -34, 17], [-54, -16, 12], [55, -14, 11]], h)],
  quiff: (h) => ['', path('M-55 -10C-60 -44 -50 -62 -34 -66C-40 -92 14 -102 44 -84C62 -74 62 -40 55 -10C50 -26 48 -36 40 -46C14 -38 -14 -44 -34 -48C-46 -40 -50 -26 -55 -10Z', fill(h))],
  side: (h) => ['', path('M-55 -6C-62 -58 -34 -80 2 -80C42 -80 62 -54 55 -6C52 -22 48 -36 38 -48C10 -44 -16 -50 -30 -60C-34 -44 -50 -34 -55 -6Z', fill(h))],
  bald: (h) => [curls([[-52, -8, 15], [52, -8, 15], [-54, 10, 11], [54, 10, 11]], h), ''],
  tails: (h) => [curls([[-74, -26, 25], [74, -26, 25], [-84, 0, 18], [84, 0, 18]], h) + path('M0 -80C44 -80 60 -50 58 -14L-58 -14C-60 -50 -44 -80 0 -80Z', fill(h)), path('M-56 -10C-60 -56 -34 -76 0 -76C34 -76 60 -56 56 -10C52 -30 34 -50 2 -58L0 -76L-2 -58C-34 -50 -52 -30 -56 -10Z', fill(h)) + circle(-60, -34, 7, fill('brick')) + circle(60, -34, 7, fill('brick'))],
  set: (h) => [curls([[-58, -6, 20], [58, -6, 20], [-58, 20, 17], [58, 20, 17]], h), curls([[-50, -36, 22], [-32, -60, 24], [0, -70, 26], [32, -60, 24], [50, -36, 22], [-14, -52, 15], [16, -52, 15]], h)],
  scarf: (h) => [path('M0 -88C56 -88 76 -46 74 4C74 40 86 84 100 116L-100 116C-86 84 -74 40 -74 4C-76 -46 -56 -88 0 -88Z', fill(h)), path('M0 -88C56 -88 76 -46 74 4C73 56 40 88 0 92C-40 88 -73 56 -74 4C-76 -46 -56 -88 0 -88ZM0 -54C-32 -54 -46 -34 -46 0C-46 42 -28 74 0 74C28 74 46 42 46 0C46 -34 32 -54 0 -54Z', `fill-rule="evenodd" ${fill(h)}`) + path('M-60 48C-40 88 30 96 66 40', line('plum', 4, 0.28)) + path('M-34 -78C-54 -62 -62 -36 -61 -8', line('white', 5, 0.35))],
  turban: (h) => ['', path('M-60 -20C-76 -70 -36 -102 4 -100C48 -100 74 -66 60 -20C40 -42 20 -50 0 -52C-20 -50 -40 -42 -60 -20Z', fill(h)) + path('M-54 -34C-38 -62 0 -72 36 -88M54 -34C42 -56 14 -70 -22 -90M-58 -54C-44 -72 -20 -82 2 -84', line('plum', 4, 0.3))],
  beanie: (h) => [path('M-58 -30L58 -30L56 12L-56 12Z', fill('plum')), path('M-58 -34C-60 -76 -32 -100 0 -100C32 -100 60 -76 58 -34Z', fill(h)) + rect(-63, -48, 126, 25, fill(h), 11) + rect(-63, -48, 126, 25, fill('plum', 0.22), 11) + circle(0, -102, 14, fill('white'))],
  flat: (h) => ['', path('M-54 -10L-56 -40C-60 -72 -52 -94 -46 -98L46 -98C52 -94 60 -72 56 -40L54 -10C50 -26 48 -40 40 -46L-40 -46C-48 -40 -50 -26 -54 -10Z', fill(h))],
  crop: (h) => ['', path('M-56 0C-64 -50 -40 -78 -4 -80C38 -82 64 -54 56 0C50 -14 50 -26 44 -36C34 -30 26 -44 22 -40C14 -32 4 -46 -2 -40C-10 -32 -20 -44 -26 -38C-34 -30 -40 -36 -46 -30C-50 -20 -50 -10 -56 0Z', fill(h))],
}
const EXTRA = {
  glasses: circle(-25, -13, 21, line('plum', 5)) + circle(25, -13, 21, line('plum', 5)) + path('M-5 -15Q0 -20 5 -15M-46 -16L-56 -20M46 -16L56 -20', line('plum', 5)),
  square: rect(-49, -29, 41, 32, line('brick', 5.5), 8) + rect(8, -29, 41, 32, line('brick', 5.5), 8) + path('M-8 -16H8', line('brick', 5.5)),
  rings: circle(-57, 32, 10, line('straw', 5)) + circle(57, 32, 10, line('straw', 5)),
  studs: circle(-56, 22, 5.5, fill('white')) + circle(56, 22, 5.5, fill('white')),
}
const FACIAL = {
  beard: (h) => path('M-53 4C-50 60 -34 88 0 90C34 88 50 60 53 4C46 12 42 12 36 8C20 2 -20 2 -36 8C-42 12 -46 12 -53 4Z', fill(h)),
  tash: (h) => path('M0 10C10 4 28 6 40 18C26 22 10 20 0 17C-10 20 -26 22 -40 18C-28 6 -10 4 0 10Z', fill(h)),
  dots: () => [[-34, 6], [-27, 11], [-39, 13], [34, 6], [27, 11], [39, 13]].map(([x, y]) => circle(x, y, 2.4, fill('ginger'))).join(''),
}
/** One singer: skin, top (hair or hat) and its color, face, clothes, and which way the head tips. */
function singer({ skin, top, hair, head = 'oval', eyes = 'shut', brows = 'high', nose = 'short', sings = 'ah', extra = [], facial, shirt = 'white', collar, tip = 0, brow = hair }) {
  const [back, front] = TOPS[top](hair)
  const id = `head${clip++}`
  const body = path('M-20 50L-20 78C-52 82 -82 90 -92 106L-92 112L92 112L92 106C82 90 52 82 20 78L20 50Z', fill(shirt)) + path('M-21 40H21V80Q0 98 -21 80Z', fill(skin)) + path('M-21 40H21V80Q0 98 -21 80Z', fill('plum', 0.2))
    + (collar ? path('M-23 76L-44 84L-22 108L0 90L22 108L44 84L23 76Q0 98 -23 76Z', fill(collar)) : path('M-25 78Q0 104 25 78', line('plum', 5, 0.25)))
  let m = (top === 'scarf' || top === 'long' ? '' : circle(-54, 2, 12, fill(skin)) + circle(54, 2, 12, fill(skin)) + circle(-54, 2, 12, fill('plum', 0.14)))
  m += path(HEADS[head], fill(skin)) + `<clipPath id="${id}"><path d="${HEADS[head]}"/></clipPath>`
  m += group(path('M22 -80C46 -40 44 40 12 84L80 84L80 -80Z', fill('plum', 0.13)) + circle(-39, 13, 12, fill('tongue', 0.32)) + circle(39, 13, 12, fill('tongue', 0.32)), '', ` clip-path="url(#${id})"`)
  if (facial === 'beard') m += FACIAL.beard(hair)
  m += mouth(sings) + (facial && facial !== 'beard' ? FACIAL[facial](hair) : '') + path(NOSES[nose], line('plum', 4.5, 0.75)) + EYES[eyes] + path(BROWS[brows], line(brow === 'silver' ? 'silver' : brow, 6)) + front
  return group(back, `rotate(${tip} 0 60)`) + body + group(m + extra.map((e) => EXTRA[e]).join(''), `rotate(${tip} 0 60)`)
}

const CHOIR = [
  { skin: 'brown', top: 'afro', hair: 'plum', head: 'oval', eyes: 'shut', sings: 'ah', extra: ['rings'], shirt: 'brick', tip: -4 },
  { skin: 'fair', top: 'quiff', hair: 'ginger', head: 'square', eyes: 'up', brows: 'keen', nose: 'long', sings: 'o', facial: 'tash', shirt: 'wine', collar: 'white', tip: 3 },
  { skin: 'gold', top: 'scarf', hair: 'aqua', brow: 'plum', eyes: 'soft', sings: 'oo', shirt: 'aqua', tip: 0 },
  { skin: 'fair', top: 'set', hair: 'silver', head: 'round', eyes: 'dot', brows: 'high', nose: 'round', sings: 'ah', extra: ['glasses'], shirt: 'aqua', collar: 'white', tip: -3 },
  { skin: 'gold', top: 'bob', hair: 'plum', head: 'round', eyes: 'dot', brows: 'flat', sings: 'o', extra: ['studs'], shirt: 'butter', tip: 4 },
  { skin: 'deep', top: 'bald', hair: 'silver', head: 'square', eyes: 'shut', brows: 'keen', nose: 'round', sings: 'ah', facial: 'beard', shirt: 'wine', collar: 'white', tip: 0 },
  { skin: 'fair', top: 'tails', hair: 'ginger', head: 'round', eyes: 'up', nose: 'short', sings: 'ee', facial: 'dots', shirt: 'aqua', tip: -5 },
  { skin: 'brown', top: 'turban', hair: 'tangerine', brow: 'plum', head: 'oval', eyes: 'soft', nose: 'long', sings: 'o', shirt: 'white', tip: 3 },
  { skin: 'gold', top: 'long', hair: 'brick', eyes: 'shut', brows: 'high', sings: 'ah', shirt: 'wine', tip: 4 },
  { skin: 'deep', top: 'flat', hair: 'plum', head: 'square', eyes: 'up', brows: 'high', nose: 'round', sings: 'oo', extra: ['square'], shirt: 'aqua', collar: 'butter', tip: -3 },
  { skin: 'fair', top: 'beanie', hair: 'brick', brow: 'straw', head: 'oval', eyes: 'dot', nose: 'long', sings: 'ee', shirt: 'wine', tip: 2 },
  { skin: 'brown', top: 'bun', hair: 'plum', head: 'oval', eyes: 'soft', sings: 'ah', extra: ['rings'], shirt: 'tangerine', tip: -4 },
  { skin: 'fair', top: 'crop', hair: 'straw', head: 'round', eyes: 'shut', brows: 'flat', nose: 'short', sings: 'o', extra: ['studs'], shirt: 'brick', tip: 3 },
  { skin: 'gold', top: 'curly', hair: 'plum', head: 'oval', eyes: 'up', nose: 'long', sings: 'ah', shirt: 'white', collar: 'aqua', tip: -2 },
]
/** Tiles from (x, y), `size` wide, `across` in a row, in the order of `who`: a singer's number and their tile's color, or null for the empty one. */
function wall(x, y, size, across, who, first = 1, tall = size) {
  const notes = []
  who.forEach((one, i) => {
    const [tx, ty] = [x + (i % across) * size, y + Math.floor(i / across) * tall]
    if (!one) return notes.push(plain('empty', { x: tx, y: ty, w: size, h: tall, fill: C.white }))
    const [k, tile] = one
    const s = size / 200
    notes.push(plain(`tile_${first + i}`, { x: tx, y: ty, w: size, h: tall, fill: C[tile] }))
    notes.push(drawing(`singer_${first + i}`, { x: tx, y: ty, w: size, h: tall, marks: group(singer(CHOIR[k]), `translate(${r1(tx + size / 2)} ${r1(ty + tall - size * 0.46)}) scale(${r1(s * 86) / 100})`), palette: C, says: 'A person singing' }))
  })
  return notes
}
const you = (x, y, size, font) => words('you', { x: x + 16, y: y + 16, w: size - 32, h: size - 32, text: 'You?', size: font, font: HEAD, weight: 900, color: C.wine, align: 'middle', valign: 'middle', spacing: -0.03, role: 'label' })

const short = (at) => words('short', { text: 'We’re one\nvoice short.', font: HEAD, weight: 900, color: C.butter, tall: 0.98, spacing: -0.045, role: 'title', ...at })
const choir = (at) => words('choir', { text: 'Tuesday Night Choir', font: HEAD, weight: 700, color: C.rose, role: 'kicker', ...at })
const come = (at) => words('come', { text: 'Tuesdays at seven, Bell Hall.\nNo audition. Loud is fine.', font: HEAD, weight: 600, color: C.white, tall: 1.3, ...at })

function post() {
  return [
    page(SHAPES.post, C.wine),
    ...wall(0, 540, 270, 4, [[0, 'butter'], [1, 'aqua'], [2, 'tangerine'], [3, 'rose'], [4, 'aqua'], [5, 'tangerine'], null, [7, 'butter'], [6, 'butter'], [9, 'rose'], [10, 'tangerine'], [11, 'aqua']]),
    you(540, 810, 270, 58),
    choir({ x: 52, y: 56, w: 800, h: 70, size: 38 }),
    short({ x: 46, y: 140, w: 990, h: 250, size: 104 }),
    come({ x: 52, y: 394, w: 976, h: 114, size: 36 }),
  ]
}
function story() {
  return [
    page(SHAPES.story, C.wine),
    ...wall(0, 0, 270, 4, [[4, 'aqua'], [1, 'rose'], [12, 'butter'], [5, 'tangerine']], 1, 240),
    ...wall(0, 840, 360, 3, [[0, 'butter'], null, [3, 'rose'], [9, 'tangerine'], [10, 'aqua'], [6, 'butter'], [11, 'aqua'], [7, 'rose'], [2, 'tangerine']], 5),
    you(360, 840, 360, 80),
    choir({ x: 52, y: 280, w: 800, h: 70, size: 38 }),
    short({ x: 46, y: 350, w: 990, h: 372, size: 126 }),
    come({ x: 52, y: 690, w: 976, h: 114, size: 40 }),
  ]
}
function wide() {
  return [
    page(SHAPES.wide, C.wine),
    ...wall(840, 0, 360, 3, [[6, 'butter'], [5, 'tangerine'], [3, 'rose'], [2, 'tangerine'], [0, 'butter'], null, [1, 'aqua'], [11, 'rose'], [9, 'tangerine']]),
    you(1560, 360, 360, 62),
    choir({ x: 74, y: 66, w: 737, h: 81, valign: 'top', size: 44 }),
    short({ x: 66, y: 156, w: 750, h: 650, size: 122, text: 'We’re\none voice\nshort.' }),
    come({ x: 74, y: 790, w: 740, h: 204, size: 44 }),
  ]
}

export default Object.freeze({
  slug: 'design-one-voice-short', title: 'Choir looking for singers',
  summary: 'A choir looking for one more singer as a post, a story and a wide picture: a wall of open mouths with one tile left empty.',
  description: describe('The words are text notes, every tile behind a singer is a plain colored note, and each singer is a drawing of their own that you can move, swap or delete.'),
  synonyms: ['choir', 'singers wanted', 'join us', 'music group', 'members', 'volunteers', 'team'],
  pages: [{ shape: SHAPES.post, notes: post() }, { shape: SHAPES.story, notes: story() }, { shape: SHAPES.wide, notes: wide() }],
})
