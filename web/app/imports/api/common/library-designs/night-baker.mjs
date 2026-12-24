// A job post: a baker, for the early hours. The moon over the sleeping town is a croissant, and one window is lit.
import { SHAPES, brushes, circle, describe, drawing, group, oval, page, path, plain, polar, r1, rect, seeded, words } from './kit.mjs'

const C = Object.freeze({
  night: '#1a2b8c', halo: '#2a3fae', town: '#0f1a5e', near: '#0a1145', glass: '#23318f', star: '#ffe9b3', butter: '#ffedc2',
  crust: '#8f3d0c', bake: '#c9661a', gold: '#f09a2c', glaze: '#ffc766', shine: '#ffe6a8', white: '#fffaf0', lamp: '#ffcf5a',
})
const { fill, line, stop } = brushes(C)
const HEAD = 'Lora'
const TEXT = 'PT Sans'

/**
 * A croissant curled round (x, y): its middle line is an arc of radius r from angle a to b. The rolls overlap from the
 * tips to the fat one in the middle, each a step wider than the one it lies on. `fat` is half the thickness there.
 */
function croissant(x, y, r, fat, a, b) {
  const mid = (a + b) / 2
  const half = (b - a) / 2
  // half the thickness at t, -1 (one tip) to 1 (the other)
  const thick = (t) => fat * Math.max(0.24, (1 - Math.min(1, Math.abs(t)) ** 1.9) ** 0.62)
  const at = (t, out) => polar(x, y, mid + t * half, r + out)
  const p = (t, out) => at(t, out).map(r1).join(' ')
  // The front edge of a roll: across the croissant at t, bowed toward the tip on side s.
  const front = (t, s, h, bow = 0.1) => `C${p(t + s * bow, -h * 0.62)} ${p(t + s * bow, h * 0.62)} ${p(t, h)}`
  const far = r + fat * 1.2
  const share = (out) => Math.round(((r + fat * out) / far) * 100) / 100
  let marks = `<defs><radialGradient id="bake" gradientUnits="userSpaceOnUse" cx="${r1(x)}" cy="${r1(y)}" r="${r1(far)}">`
    + stop('crust', share(-1.12)) + stop('bake', share(-0.7)) + stop('gold', share(-0.12)) + stop('glaze', share(0.42)) + stop('gold', share(0.82)) + stop('bake', share(1.16)) + '</radialGradient></defs>'
  // from t (its front edge) back under the next roll, to `root`
  const roll = (t, s, root, k, under) => {
    const h = thick(t) + fat * 0.075
    const back = thick(root)
    const m = (t + root) / 2
    const swell = Math.max(thick(m) + fat * 0.12, h)
    const d = `M${p(t, -h)}${front(t, s, h)}Q${p(m, swell * 1.05)} ${p(root, back)}L${p(root, -back)}Q${p(m, -swell * 1.05)} ${p(t, -h)}Z`
    // its shade on the roll below it (none under the tip)
    let m2 = under ? path(`M${p(t + s * 0.014, -h)}${front(t + s * 0.014, s, h)}`, line('crust', fat * 0.17, 0.5), ` clip-path="url(#roll${under})"`) : ''
    m2 += `<path d="${d}" fill="url(#bake)"/><clipPath id="roll${k}"><path d="${d}"/></clipPath>`
    let layers = ''
    for (const [q, paint, w, o] of [[0.2, 'shine', 0.06, 0.7], [0.4, 'crust', 0.025, 0.42], [0.56, 'crust', 0.02, 0.3]]) {
      const u = t + (root - t) * q
      layers += path(`M${p(u, -h * 1.12)}${front(u, s, h * 1.12, 0.09)}`, line(paint, fat * w, o))
    }
    return m2 + group(layers, '', ` clip-path="url(#roll${k})"`) + path(`M${p(t, -h)}${front(t, s, h)}`, line('crust', fat * 0.034))
  }
  const cuts = [0.985, 0.8, 0.585, 0.355]
  const name = (s, i) => `${s < 0 ? 'a' : 'b'}${i}`
  for (const s of [-1, 1]) cuts.forEach((c, i) => { marks += roll(s * c, s, s * ((cuts[i + 1] ?? 0.12) - 0.06), name(s, i), i && name(s, i - 1)) })
  // the middle roll lies over both sides
  const m = 0.135
  const h = thick(m) + fat * 0.11
  const top = `M${p(-m, -h)}${front(-m, -1, h, 0.085)}Q${p(0, h * 1.12)} ${p(m, h)}C${p(m + 0.085, h * 0.62)} ${p(m + 0.085, -h * 0.62)} ${p(m, -h)}Q${p(0, -h * 1.12)} ${p(-m, -h)}Z`
  for (const s of [-1, 1]) marks += path(`M${p(s * (m + 0.014), -h)}${front(s * (m + 0.014), s, h, 0.085)}`, line('crust', fat * 0.17, 0.5), ` clip-path="url(#roll${name(s, cuts.length - 1)})"`)
  marks += `<path d="${top}" fill="url(#bake)"/><clipPath id="top"><path d="${top}"/></clipPath>`
  let layers = ''
  for (const [t, paint, w, o] of [[-0.13, 'shine', 0.06, 0.7], [-0.05, 'crust', 0.024, 0.4], [0.04, 'crust', 0.024, 0.34], [0.12, 'shine', 0.05, 0.6]]) layers += path(`M${p(t, -h * 1.12)}${front(t, Math.sign(t), h * 1.12, 0.05)}`, line(paint, fat * w, o))
  marks += group(layers, '', ' clip-path="url(#top)"')
  for (const s of [-1, 1]) marks += path(`M${p(s * m, -h)}${front(s * m, s, h, 0.085)}`, line('crust', fat * 0.034))
  return marks
}

/** Stars: small four-pointed ones and dots, kept off the areas in `keep` ([x, y, w, h]). */
function stars(x, y, w, h, count, seed, keep = []) {
  const next = seeded(seed)
  let marks = ''
  for (let i = 0; i < count; i++) {
    const [sx, sy, s] = [x + next() * w, y + next() * h, 5 + next() * 9]
    if (keep.some(([a, b, c, d]) => sx > a - 24 && sx < a + c + 24 && sy > b - 24 && sy < b + d + 24)) continue
    marks += i % 3 ? circle(sx, sy, s * 0.36, fill('star', 0.85)) : path(`M${r1(sx)} ${r1(sy - s * 1.5)}Q${r1(sx)} ${r1(sy)} ${r1(sx + s * 1.5)} ${r1(sy)}Q${r1(sx)} ${r1(sy)} ${r1(sx)} ${r1(sy + s * 1.5)}Q${r1(sx)} ${r1(sy)} ${r1(sx - s * 1.5)} ${r1(sy)}Q${r1(sx)} ${r1(sy)} ${r1(sx)} ${r1(sy - s * 1.5)}Z`, fill('star'))
  }
  return marks
}

/** A row of sleeping houses from x to x + w, their feet at `foot`: each a wall, a roof, a chimney, dark windows. */
function houses(x, w, foot, tall, paint, seed) {
  const next = seeded(seed)
  let marks = ''
  let at = x
  let k = 0
  while (at < x + w) {
    const wide = tall * (0.62 + next() * 0.4)
    const wall = tall * (0.62 + next() * 0.34)
    const roof = tall * (0.3 + next() * 0.26)
    const top = foot - wall
    const flat = k % 4 === 2
    marks += rect(at, top, wide + 1, wall, fill(paint))
    marks += flat ? rect(at - 5, top - tall * 0.08, wide + 10, tall * 0.09, fill(paint)) : path(`M${r1(at - tall * 0.05)} ${r1(top + 1)}L${r1(at + wide * (k % 2 ? 0.5 : 0.36))} ${r1(top - roof)}L${r1(at + wide + tall * 0.05)} ${r1(top + 1)}Z`, fill(paint))
    marks += rect(at + wide * 0.68, top - roof * 0.78, tall * 0.1, roof * 0.9, fill(paint)) + rect(at + wide * 0.68 - 4, top - roof * 0.84, tall * 0.1 + 8, tall * 0.05, fill(paint))
    const cols = wide > tall * 0.82 ? 3 : 2
    for (let c = 0; c < cols; c++) for (let row = 0; row < 2; row++) if (next() > 0.2) marks += rect(at + (wide * (c + 0.5)) / cols - tall * 0.055, top + wall * (0.16 + row * 0.38), tall * 0.11, tall * 0.17, fill('glass'))
    at += wide
    k++
  }
  return marks
}

/** The bakery, the only house awake: its feet on (x, y), s its scale. Light falls out of its window and door. */
function bakery(x, y, s) {
  const steam = path('M64 -302q-15 -20 0 -40t0 -40', line('butter', 9, 0.6))
  let m = steam + rect(48, -286, 32, 70, fill('near')) + rect(42, -292, 44, 14, fill('near'))
  m += path('M-150 -186L0 -282L150 -186Z', fill('near')) + rect(-132, -190, 264, 190, fill('near'))
  m += circle(0, -226, 17, fill('lamp')) + path('M0 -243V-209M-17 -226H17', line('near', 5))
  // the window: loaves on a shelf, the baker already at it
  m += rect(-112, -140, 142, 104, fill('lamp')) + rect(-112, -140, 142, 104, fill('butter', 0.35))
  m += path('M-94 -36Q-94 -66 -64 -66Q-34 -66 -34 -36Z', fill('town')) + path('M-76 -36V-54H-52V-36Z', fill('butter')) + circle(-64, -76, 14, fill('bake')) + circle(-69, -77, 1.8, fill('near')) + circle(-59, -77, 1.8, fill('near')) + path('M-69 -71Q-64 -66 -59 -71', line('near', 2)) + path('M-77 -83V-90Q-88 -108 -72 -108Q-64 -114 -56 -108Q-40 -108 -51 -90V-83Z', fill('white')) + path('M-77 -87H-51', line('glaze', 2.5))
  m += rect(-24, -92, 54, 6, fill('near')) + oval(-10, -99, 11, 8, fill('bake')) + oval(14, -99, 11, 8, fill('bake')) + oval(0, -45, 18, 10, fill('bake')) + path('M-8 -51L-4 -44M2 -53L6 -46', line('glaze', 2.5)) + rect(-120, -36, 158, 8, fill('crust'), 2)
  m += Array.from({ length: 7 }, (_, i) => path(`M${r1(-122 + (i * 162) / 7)} -148H${r1(-122 + ((i + 1) * 162) / 7)}V-126A11.6 11 0 0 1 ${r1(-122 + (i * 162) / 7)} -126Z`, fill(i % 2 ? 'butter' : 'gold'))).join('')
  m += rect(56, -128, 56, 128, fill('lamp')) + rect(56, -128, 56, 128, line('near', 6)) + circle(100, -62, 4.5, fill('crust')) + rect(68, -114, 32, 38, fill('butter'))
  return group(m, `translate(${r1(x)} ${r1(y)}) scale(${s})`)
}

const wanted = (at) => words('wanted', { text: 'Baker wanted', font: TEXT, weight: 700, color: C.lamp, role: 'kicker', ...at })
const work = (at) => words('work', { text: 'Work while\nthe town\nsleeps.', font: HEAD, weight: 700, color: C.butter, tall: 1.02, spacing: -0.02, role: 'title', ...at })
const hours = (at) => words('hours', { text: 'Four mornings a week.\nStart at four, home by noon.', font: TEXT, weight: 700, color: C.butter, tall: 1.3, ...at })
const ask = (at) => words('ask', { text: 'Knock at the back door, 8 Alder Row', font: TEXT, color: C.butter, tall: 1.3, ...at })

function post() {
  const { width: W, height: H } = SHAPES.post
  return [
    page(SHAPES.post, C.night),
    drawing('stars', { x: 0, y: 0, w: W, h: 900, marks: stars(20, 20, W - 40, 810, 230, 4, [[400, 40, 640, 660], [0, 40, 560, 880], [800, 700, 260, 200]]), palette: C, says: 'Stars' }),
    drawing('moon', { x: 0, y: 40, w: 640, h: 900, marks: croissant(518, 472, 330, 126, 94, 252), palette: C, says: 'A croissant, hung in the sky like a moon' }),
    drawing('town', { x: 0, y: 700, w: W, h: 412, marks: houses(-30, W + 60, 1100, 170, 'town', 9) + bakery(886, 1100, 0.92), palette: C, says: 'A sleeping town with one bakery lit' }),
    plain('street', { x: 0, y: 1096, w: W, h: H - 1096, fill: C.near }),
    wanted({ x: 477, y: 60, w: 570, h: 86, size: 54 }),
    work({ x: 472, y: 170, w: 560, h: 400, size: 101 }),
    hours({ x: 55, y: 1116, w: 970, h: 110, size: 36 }),
    ask({ x: 55, y: 1220, w: 970, h: 64, size: 36 }),
  ]
}
function story() {
  const { width: W, height: H } = SHAPES.story
  return [
    page(SHAPES.story, C.night),
    drawing('stars', { x: 0, y: 0, w: W, h: 1500, marks: stars(20, 20, W - 40, 1440, 150, 4, [[400, 260, 640, 700], [0, 180, 560, 880], [840, 1180, 200, 280], [540, 1330, 480, 200], [40, 1040, 700, 220]]), palette: C, says: 'Stars' }),
    drawing('moon', { x: 0, y: 160, w: 640, h: 900, marks: croissant(518, 604, 330, 126, 94, 252), palette: C, says: 'A croissant, hung in the sky like a moon' }),
    drawing('town', { x: 0, y: 1240, w: W, h: 560, marks: houses(-60, W + 120, 1790, 290, 'town', 21) + bakery(770, 1790, 1.42), palette: C, says: 'A sleeping town with one bakery lit' }),
    plain('street', { x: 0, y: 1780, w: W, h: H - 1780, fill: C.near }),
    wanted({ x: 477, y: 262, w: 570, h: 86, size: 54 }),
    work({ x: 472, y: 344, w: 560, h: 400, size: 101 }),
    hours({ x: 55, y: 1064, w: 970, h: 110, size: 36 }),
    ask({ x: 55, y: 1170, w: 970, h: 64, size: 36 }),
  ]
}
function wide() {
  const { width: W, height: H } = SHAPES.wide
  return [
    page(SHAPES.wide, C.night),
    drawing('stars', { x: 0, y: 0, w: W, h: 760, marks: stars(20, 20, W - 40, 620, 150, 4, [[780, 40, 800, 640], [0, 20, 780, 760], [1590, 540, 260, 220]]), palette: C, says: 'Stars' }),
    drawing('moon', { x: 0, y: 0, w: 800, h: 800, marks: croissant(462, 330, 276, 108, 80, 246), palette: C, says: 'A croissant, hung in the sky like a moon' }),
    drawing('town', { x: 0, y: 550, w: W, h: 340, marks: houses(-30, W + 60, 880, 124, 'town', 9) + bakery(1690, 880, 0.8), palette: C, says: 'A sleeping town with one bakery lit' }),
    plain('street', { x: 0, y: 876, w: W, h: H - 876, fill: C.near }),
    wanted({ x: 807, y: 62, w: 800, h: 92, size: 58 }),
    work({ x: 800, y: 160, w: 739, h: 517, valign: 'top', size: 135 }),
    hours({ x: 75, y: 886, w: 720, h: 140, size: 44 }),
    ask({ x: 807, y: 886, w: 695, h: 124, valign: 'top', size: 44 }),
  ]
}

export default Object.freeze({
  slug: 'design-night-baker', title: 'Baker wanted',
  summary: 'A job post as a post, a story and a wide picture: a croissant for a moon over a sleeping town.',
  description: describe('The words are text notes, the night sky and the street are plain colored notes, and the croissant, the stars and the town are drawings you can move.'),
  synonyms: ['hiring', 'job', 'we are hiring', 'help wanted', 'bakery', 'cafe', 'night shift'],
  pages: [{ shape: SHAPES.post, notes: post() }, { shape: SHAPES.story, notes: story() }, { shape: SHAPES.wide, notes: wide() }],
})
