// Three times for one egg: runny, jammy, firm. Each has a band of its own, and the blue gets deeper as the egg gets harder.
import { SHAPES, brushes, circle, describe, drawing, group, oval, page, path, plain, polar, r1, rect, seeded, words } from './kit.mjs'

const C = Object.freeze({
  pale: '#bfe2f7', sky: '#7dbfec', blue: '#2f86d6', deep: '#123f8c', ink: '#0b1f4d', white: '#ffffff', shade: '#cfdcf0', cream: '#fff3d6',
  yolk: '#ffa412', runny: '#ff7f0a', shine: '#ffd98a', jam: '#f4650b', set: '#ffc93f', crumb: '#ffe08a', rim: '#e0a22a', toast: '#e9a75a', crust: '#a8612a', butter: '#ffe39a', pepper: '#0b1f4d',
})
const { fill, line, stop } = brushes(C)
const HEAD = 'Fraunces'
const TEXT = 'Space Grotesk'

const EGG = 'M0 -128C52 -128 98 -44 98 26C98 88 56 126 0 126C-56 126 -98 88 -98 26C-98 -44 -52 -128 0 -128Z' // half an egg, its narrow end up
const whites = (shadow) => path(EGG, fill(shadow, 0.55), ' transform="translate(12 16)"') + path(EGG, fill('white')) + path('M58 -78C86 -30 92 18 84 54C72 96 40 114 0 116C-36 116 -66 102 -82 74C-70 112 -36 126 0 126C56 126 98 88 98 26C98 -12 84 -50 58 -78Z', fill('shade'))

/** Six minutes: the yolk runs out over the white and down. */
const runny = (shadow) => whites(shadow)
  + path('M0 -30C34 -32 60 -6 60 26C60 40 58 50 60 62C64 84 72 92 70 118C69 140 66 150 66 164C66 178 46 178 45 164C44 146 46 128 38 112C32 98 20 92 4 92C-34 92 -60 64 -60 28C-60 -6 -34 -30 0 -30Z', fill('runny'))
  + path('M-2 -20C28 -22 48 0 48 27C48 54 26 78 -4 78C-32 78 -50 56 -50 28C-50 2 -30 -20 -2 -20Z', fill('yolk')) + path('M-36 18C-34 2 -24 -8 -8 -10', line('shine', 11)) + oval(-34, 38, 5, 7, fill('shine')) + path('M57 122C57 136 55 146 55 158', line('shine', 6, 0.8))
/** Eight: soft in the middle, set at the edge. */
const jammy = (shadow) => whites(shadow) + circle(0, 26, 60, fill('set')) + `<defs><radialGradient id="jam" cx="0.5" cy="0.5" r="0.5">${stop('jam', 0)}${stop('runny', 0.62)}${stop('yolk', 1)}</radialGradient></defs>` + '<circle cx="2" cy="27" r="50" fill="url(#jam)"/>' + path('M-31 16C-28 2 -18 -8 -4 -11', line('shine', 9)) + oval(-31, 33, 4.5, 6, fill('shine'))
  + [[-58, -26, 20, 9], [44, -46, -34, 6], [72, 34, 52, 8], [-14, -78, 12, 7], [-74, 62, -18, 5], [26, 102, 33, 9], [22, 8, 8, 6], [-16, 50, 41, 8], [10, -98, 64, 4], [-40, -60, 75, 4], [70, -8, -12, 4], [-30, 104, 5, 6], [34, 44, 70, 4], [58, 78, 25, 5], [-78, 18, 44, 7]].map(([x, y, t, k]) => group(path(`M${-k} ${r1(-k * 0.5)}L${r1(k * 0.3)} ${r1(-k * 0.8)}L${k} ${r1(k * 0.2)}L${r1(-k * 0.2)} ${r1(k * 0.8)}Z`, fill('pepper', 0.88)), `translate(${x} ${y}) rotate(${t})`)).join('')
/** Eleven: pale, dry, crumbling. */
function firm(shadow) {
  const next = seeded(14)
  let m = whites(shadow) + circle(0, 26, 61, fill('rim')) + circle(0, 26, 55, fill('crumb')) + circle(3, 30, 48, fill('set', 0.55))
  for (let i = 0; i < 44; i++) { const [x, y] = polar(0, 26, next() * 360, Math.sqrt(next()) * 48); m += oval(x, y, 2 + next() * 3.4, 1.6 + next() * 2.4, fill(i % 3 ? 'rim' : 'white', i % 3 ? 0.55 : 0.75), next() * 90) }
  return m
}
const HALVES = { runny, jammy, firm }
const half = (kind, x, y, s, turn, shadow) => group(HALVES[kind](shadow), `translate(${r1(x)} ${r1(y)}) rotate(${turn}) scale(${s})`)
/** A finger of buttered toast, its end at (x, y). */
const soldier = (x, y, turn, s) => group(rect(-37, 44, 62, 176, fill('ink', 0.14), 11) + rect(-31, 0, 62, 214, fill('crust'), 11) + rect(-24, 0, 48, 207, fill('toast'), 7) + path('M-16 4C-20 60 -10 110 -17 196L16 196C20 150 10 90 17 4Z', fill('butter')) + path('M-34 -3H34V26C22 40 12 26 2 36C-8 46 -20 30 -34 38Z', fill('yolk')) + circle(-6, 92, 3, fill('toast')) + circle(8, 130, 3.4, fill('toast')) + circle(-5, 164, 2.6, fill('toast')), `translate(${r1(x)} ${r1(y)}) rotate(${turn}) scale(${s})`)
/** Its shell, in two pieces. */
const shell = (x, y, s, turn, shadow) => group(path('M-64 6L-44 -14L-26 2L-6 -18L14 0L36 -16L64 4C64 46 36 70 0 70C-36 70 -64 46 -64 6Z', fill(shadow, 0.5), ' transform="translate(8 12)"') + path('M-64 6L-44 -14L-26 2L-6 -18L14 0L36 -16L64 4C64 46 36 70 0 70C-36 70 -64 46 -64 6Z', fill('toast')) + path('M40 -10L64 4C64 46 36 70 0 70C30 62 48 34 40 -10Z', fill('crust', 0.35)) + [[-34, 28], [-10, 44], [16, 24], [4, 58], [-46, 14]].map(([a, b]) => circle(a, b, 2.8, fill('crust', 0.7))).join(''), `translate(${r1(x)} ${r1(y)}) rotate(${turn}) scale(${s})`)

/** A box of eggs from the front, `n` of them from x to x + w, the box's foot at y. */
function carton(x, w, y, n) {
  const each = w / n
  let eggs = ''
  let cups = `M${r1(x)} ${r1(y)}V${r1(y - 78)}`
  for (let i = 0; i < n; i++) {
    const cx = x + each * (i + 0.5)
    eggs += group(path(EGG, fill(i % 2 ? 'cream' : 'toast')) + path('M58 -78C86 -30 92 18 84 54C72 96 40 114 0 116C-36 116 -66 102 -82 74C-70 112 -36 126 0 126C56 126 98 88 98 26C98 -12 84 -50 58 -78Z', fill('crust', i % 2 ? 0.14 : 0.3)) + path('M-60 -20Q-52 -62 -24 -86', line('white', 12, 0.6)), `translate(${r1(cx)} ${r1(y - 116)}) scale(${r1((each / 236) * 100) / 100})`)
    cups += `Q${r1(cx)} ${r1(y - 22)} ${r1(cx + each / 2)} ${r1(y - 78)}`
  }
  return eggs + path(`${cups}V${r1(y)}Z`, fill('blue')) + path(`M${r1(x)} ${r1(y - 9)}H${r1(x + w)}`, line('deep', 18))
}

const title = (at) => words('title', { text: 'How long\nfor an egg?', font: HEAD, weight: 800, color: C.ink, tall: 0.98, spacing: 0.02, role: 'title', ...at })
const how = (at) => words('how', { text: 'Into boiling water, straight from the fridge.\nThen into cold.', font: TEXT, weight: 500, color: C.ink, tall: 1.28, ...at })
const TIMES = [['6', 'runny', 'pale', 'ink'], ['8', 'jammy', 'sky', 'ink'], ['11', 'firm', 'deep', 'cream']]
/** One time: its number, the word minutes, and how the egg turns out. x and w are the words' column, y the number's middle. */
const time = (k, { x, y, w, size, turns, minutes, align = 'middle', beside = null }) => {
  const [number, word, , paint] = TIMES[k]
  const [wx, wy, ww] = beside || [x, y + size * 0.62, w]
  return [
    words(`time_${k + 1}`, { x, y: y - size * 0.65, w, h: size * 1.31 + 3, text: number, size, font: HEAD, weight: 800, color: C[paint], spacing: -0.04, tall: 1, align, valign: 'middle', role: 'title' }),
    words(`minutes_${k + 1}`, { x: wx, y: wy, w: ww, h: minutes * 1.8, text: 'minutes', size: minutes, font: TEXT, weight: 500, color: C[paint], tall: 1.1, align, valign: 'middle', role: 'label' }),
    words(`turns_${k + 1}`, { x: wx, y: wy + minutes * 1.36, w: ww, h: turns * 1.8, text: word, size: turns, font: TEXT, weight: 700, color: C[paint], spacing: -0.02, tall: 1.1, align, valign: 'middle', role: 'subtitle' }),
  ]
}

function post() {
  const { width: W, height: H } = SHAPES.post
  const [y, h] = [426, 308]
  const band = (k) => y + k * h
  return [
    page(SHAPES.post, C.white),
    ...TIMES.map(([, kind, color], k) => plain(`band_${kind}`, { x: 0, y: band(k), w: W, h, fill: C[color] })),
    drawing('runny', { x: 620, y: 330, w: W - 620, h: 420, marks: half('runny', 786, band(0) + 146, 1, -18, 'sky') + soldier(810, band(0) + 153, 248, 1.04), palette: C, says: 'Half an egg with a running yolk, and a finger of toast' }),
    drawing('jammy', { x: 620, y: 740, w: W - 620, h: 300, marks: half('jammy', 860, band(1) + 156, 1.05, 62, 'blue'), palette: C, says: 'Half an egg with a soft, jammy yolk' }),
    drawing('firm', { x: 620, y: 1040, w: W - 620, h: 310, marks: half('firm', 800, band(2) + 156, 1.05, -58, 'ink') + shell(990, band(2) + 210, 0.86, 24, 'ink'), palette: C, says: 'Half a hard egg, and its shell' }),
    title({ x: 48, y: 24.5, w: 1013, h: 244, valign: 'middle', size: 104, valign: 'bottom' }),
    how({ x: 54, y: 290, w: 980, h: 138, size: 34 }),
    ...TIMES.flatMap((_, k) => time(k, { x: 48, y: band(k) + h / 2, w: 340, size: 226, turns: 57, minutes: 36, align: 'left', beside: [396, band(k) + h / 2 - 82, 250] })),
  ]
}

function story() {
  const { width: W, height: H } = SHAPES.story
  const [y, w] = [690, 360]
  return [
    page(SHAPES.story, C.white),
    ...TIMES.map(([, kind, color], k) => plain(`band_${kind}`, { x: k * w, y, w, h: H - y, fill: C[color] })),
    drawing('box', { x: 0, y: 0, w: W, h: 262, marks: carton(-60, 1200, 256, 6), palette: C, says: 'A box of eggs' }),
    drawing('runny', { x: 0, y: 1190, w: 400, h: 730, marks: half('runny', 174, 1590, 1.5, -8, 'sky') + soldier(190, 1622, 200, 1.4), palette: C, says: 'Half an egg with a running yolk, and a finger of toast' }),
    drawing('jammy', { x: 366, y: 1340, w: 348, h: 500, marks: half('jammy', 536, 1590, 1.5, 6, 'blue'), palette: C, says: 'Half an egg with a soft, jammy yolk' }),
    drawing('firm', { x: 726, y: 1340, w: 354, h: 500, marks: half('firm', 896, 1590, 1.5, -5, 'ink'), palette: C, says: 'Half a hard egg' }),
    title({ x: 48, y: 259, w: 637, h: 269, valign: 'middle', size: 104 }),
    how({ x: 54, y: 536, w: 980, h: 130, size: 34 }),
    ...TIMES.flatMap((_, k) => time(k, { x: k * w + 50, y: y + 176, w: w - 100, size: 174, turns: 54, minutes: 34 })),
  ]
}
function wide() {
  const { width: W, height: H } = SHAPES.wide
  const [x, w] = [690, 410]
  return [
    page(SHAPES.wide, C.white),
    ...TIMES.map(([, kind, color], k) => plain(`band_${kind}`, { x: x + k * w, y: 0, w, h: H, fill: C[color] })),
    drawing('runny', { x: 640, y: 440, w: 470, h: 640, marks: half('runny', x + 205, 760, 1.55, -8, 'sky') + soldier(x + 220, 790, 200, 1.3), palette: C, says: 'Half an egg with a running yolk, and a finger of toast' }),
    drawing('jammy', { x: x + w + 10, y: 500, w: w - 20, h: 540, marks: half('jammy', x + w + 205, 760, 1.55, 6, 'blue'), palette: C, says: 'Half an egg with a soft, jammy yolk' }),
    drawing('firm', { x: x + w * 2 + 10, y: 500, w: w - 20, h: 580, marks: half('firm', x + w * 2 + 205, 760, 1.55, -5, 'ink'), palette: C, says: 'Half a hard egg' }),
    drawing('box', { x: 0, y: 850, w: x, h: H - 850, marks: carton(-45, 736, H, 4), palette: C, says: 'A box of eggs' }),
    title({ x: 66, y: 42, w: 532, h: 404, valign: 'bottom', size: 122, text: 'How\nlong for\nan egg?' }),
    how({ x: 74, y: 520, w: 570, h: 260, size: 44, text: 'Into boiling water, straight from the fridge. Then into cold.' }),
    ...TIMES.flatMap((_, k) => time(k, { x: x + k * w + 50, y: 196, w: w - 100, size: 212, turns: 62, minutes: 44 })),
  ]
}

export default Object.freeze({
  slug: 'design-egg-times', title: 'Three egg times',
  summary: 'Three quick tips as a post, a story and a wide picture: one egg at six, eight and eleven minutes.',
  description: describe('The words and the numbers are text notes, the three blue bands are plain colored notes, and each egg is a drawing you can move.'),
  synonyms: ['tips', 'how to', 'three steps', 'recipe', 'kitchen', 'cooking', 'advice'],
  pages: [{ shape: SHAPES.post, notes: post() }, { shape: SHAPES.story, notes: story() }, { shape: SHAPES.wide, notes: wide() }],
})
