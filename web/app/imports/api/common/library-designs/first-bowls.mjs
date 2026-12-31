// A small shop's opening: a noodle bar. The noodles are lifted right up the page; the bowl's side is where the
// address goes.
import { SHAPES, badge, brushes, circle, describe, drawing, group, oval, page, path, polar, r1, seeded, smooth, saysParts, words } from './kit.mjs'

const C = Object.freeze({
  yellow: '#ffc229', sun: '#ffd666', navy: '#1c2458', night: '#131a42', cream: '#fff4da', noodle: '#ffe7a3', edge: '#cf7a14',
  soup: '#e58a2a', red: '#cf2a1b', pink: '#ff86a2', green: '#2f9a57', leaf: '#bfe39a', yolk: '#ff8a17', nori: '#17372d',
})
const { fill, line } = brushes(C)
const HEAD = 'Fraunces'
const TEXT = 'PT Sans'

/**
 * Noodles held up from the soup: strands from (x, top) down to the soup at `bottom`, spreading from `narrow` to `spread`
 * wide. They end in the soup: a clear pool lies round them, they are cut along its near side, and it ripples there.
 */
function lifted(x, top, bottom, narrow, spread, count, thick) {
  const next = seeded(11)
  const strands = Array.from({ length: count }, (_, i) => {
    const t = count === 1 ? 0 : (i / (count - 1)) * 2 - 1
    const sway = (next() - 0.5) * thick * 0.7
    const points = []
    for (let k = 0; k <= 7; k++) {
      const down = k / 7
      const wide = narrow + (spread - narrow) * down ** 2.2
      points.push([x + (t * wide) / 2 + Math.sin(down * 6.4 + i * 0.35) * thick * 0.42 * Math.min(1, down * 3) + sway * down, top + (bottom - top) * down - (k === 0 ? Math.abs(t) * -10 : 0)])
    }
    return { order: Math.abs(t) * 10 + next() * 6, d: smooth(points) }
  }).sort((a, b) => b.order - a.order)
  const [rx, ry] = [spread * 0.5 + thick * 0.8, spread * 0.105]
  const y = bottom - ry * 0.8
  const near = (grow) => `M${r1(x - rx * grow)} ${r1(y)}A${r1(rx * grow)} ${r1(ry * grow)} 0 0 0 ${r1(x + rx * grow)} ${r1(y)}`
  const pool = oval(x, y + thick * 0.2, rx + thick * 1.1, ry + thick * 0.9, fill('soup'))
  const ripples = path(near(1), line('edge', thick * 0.2)) + path(near(1.1), line('sun', thick * 0.16, 0.9)) + path(near(1.19), line('sun', thick * 0.12, 0.5))
  const inSoup = `<clipPath id="soup"><path d="M${r1(x - rx * 2)} ${r1(top - thick * 3)}L${r1(x + rx * 2)} ${r1(top - thick * 3)}L${r1(x + rx * 2)} ${r1(y)}L${r1(x + rx)} ${r1(y)}A${r1(rx)} ${r1(ry)} 0 0 1 ${r1(x - rx)} ${r1(y)}L${r1(x - rx * 2)} ${r1(y)}Z"/></clipPath>`
  return pool + inSoup + group(strands.map(({ d }) => path(d, line('edge', thick)) + path(d, line('noodle', thick * 0.7)) + path(d, line('cream', thick * 0.16, 0.9), ` transform="translate(${r1(-thick * 0.14)} 0)"`)).join(''), '', ' clip-path="url(#soup)"') + ripples
}

/** One chopstick from its tip out to (x + dx, y + dy), thicker at the hand. */
function chopstick(x, y, dx, dy, s) {
  const long = Math.hypot(dx, dy)
  const [nx, ny] = [(-dy / long) * s, (dx / long) * s]
  const p = (t, half) => `${r1(x + dx * t + nx * half)} ${r1(y + dy * t + ny * half)}`
  return path(`M${p(0, 7)}L${p(1, 15)}L${p(1, -15)}L${p(0, -7)}Z`, fill('red')) + path(`M${p(0.02, 3)}L${p(1, 6)}`, line('pink', 3 * s, 0.75))
}

const egg = (x, y, s, turn) => group(
  oval(4, 10, 92, 68, fill('edge')) + oval(0, 0, 92, 68, fill('cream')) + circle(4, -2, 40, fill('yolk')) + oval(-10, -14, 13, 8, fill('sun'), -24),
  `translate(${r1(x)} ${r1(y)}) rotate(${turn}) scale(${s})`)

/** A slice of fish cake: a scalloped edge and a pink swirl. */
function swirl(x, y, s) {
  const edge = Array.from({ length: 24 }, (_, i) => polar(0, 0, i * 15, i % 2 ? 58 : 66))
  const turn = Array.from({ length: 26 }, (_, i) => polar(0, 0, i * 34 - 40, 5 + i * 1.62))
  return group(path(smooth(edge.map(([px, py]) => [px + 3, py + 9]), true), fill('edge')) + path(smooth(edge, true), fill('cream')) + path(smooth(turn), line('pink', 10)), `translate(${r1(x)} ${r1(y)}) scale(${s} ${r1(s * 0.86)})`)
}
const onion = (x, y, s, turn) => group(oval(0, 0, 22, 15, fill('green')) + oval(0, -1, 14, 9, fill('leaf')) + oval(0, 0, 6, 4, fill('soup')), `translate(${r1(x)} ${r1(y)}) rotate(${turn}) scale(${s})`)

// A rim's height, in shares of its half width: how far over the table it is seen from.
const LIP = 0.24
/**
 * The bowl, its rim centered on (x, y) and `half` wide each way, `deep` from rim to table. Where the fish cake, the egg
 * and the sheet of seaweed are across it, in shares of `half`, and the seaweed's size.
 */
function bowl(x, y, half, deep, { cake, egged = -0.38, nori = -0.2, sheet = 1, foot = 0.46 }) {
  const lip = half * LIP
  const s = half / 480
  let marks = ''
  // the sheet of seaweed standing behind
  marks += group(path('M-86 -196Q-20 -214 62 -190L96 40L-92 40Z', fill('nori')) + path('M-58 -178L-52 30M-14 -188L-6 30M30 -184L48 30', line('green', 4, 0.45)), `translate(${r1(x + half * nori)} ${r1(y - lip * 0.3)}) rotate(-9) scale(${r1(s * sheet * 10) / 10})`)
  marks += oval(x, y, half, lip, fill('navy')) + oval(x, y - 1 * s, half * 0.955, lip * 0.88, fill('cream')) + oval(x, y + 12 * s, half * 0.938, lip * 0.82, fill('soup'))
  // noodles lying in the soup
  const next = seeded(5)
  let lying = ''
  for (let i = 0; i < 15; i++) {
    const at = (i / 14) * 2 - 1
    const w = half * 0.8 * Math.sqrt(1 - at * at * 0.86)
    const [px, py] = [x + (next() - 0.5) * half * 0.12, y + 14 * s + at * lip * 0.62]
    const d = `M${r1(px - w)} ${r1(py)}Q${r1(px - w * 0.5)} ${r1(py - 34 * s)} ${r1(px)} ${r1(py - 4 * s)}T${r1(px + w)} ${r1(py)}`
    lying += path(d, line('edge', 17 * s)) + path(d, line('noodle', 11.5 * s))
  }
  marks += lying
  marks += onion(x - half * 0.7, y + lip * 0.12, s, 12) + onion(x - half * 0.62, y + lip * 0.42, s * 1.1, -20) + onion(x + half * 0.38, y + lip * 0.62, s, 30) + onion(x + half * 0.78, y + lip * 0.05, s * 1.05, -8)
  marks += swirl(x + half * cake, y - lip * 0.1, s * 1.12) + egg(x + half * egged, y + lip * 0.12, s * 1.02, -8)
  // the side of the bowl, over whatever hangs past the front of the rim
  const [fx, fy] = [half * foot, y + deep]
  // it starts a little above the rim's own edge: edge on edge, a hairline of what is behind shows between the two
  const top = y - 5 * s
  const side = `M${r1(x - half)} ${r1(top)}A${r1(half)} ${r1(lip)} 0 0 0 ${r1(x + half)} ${r1(top)}C${r1(x + half * 0.98)} ${r1(y + deep * 0.62)} ${r1(x + half * (foot + 0.28))} ${r1(fy - deep * 0.06)} ${r1(x + fx)} ${r1(fy)}L${r1(x - fx)} ${r1(fy)}C${r1(x - half * (foot + 0.28))} ${r1(fy - deep * 0.06)} ${r1(x - half * 0.98)} ${r1(y + deep * 0.62)} ${r1(x - half)} ${r1(top)}Z`
  marks += path(`M${r1(x - half * 0.36)} ${r1(fy - 4)}L${r1(x + half * 0.36)} ${r1(fy - 4)}L${r1(x + half * 0.33)} ${r1(fy + deep * 0.1)}L${r1(x - half * 0.33)} ${r1(fy + deep * 0.1)}Z`, fill('night'))
  marks += path(side, fill('navy'))
  // a painted band of waves under the rim
  const band = (t, k) => { const a = 180 - t * 180; return [x + Math.cos((a * Math.PI) / 180) * half * (0.985 - k * 0.012), y + Math.sin((a * Math.PI) / 180) * lip + 30 * s + k * 26 * s] }
  let waves = ''
  // each wave as wide as the bowl's turn lets it look, so they do not pile up at the ends
  for (let i = 0; i <= 22; i++) {
    const t = 0.035 + (i / 22) * 0.93
    const [wx, wy] = band(t, 1)
    const turned = Math.sin(t * Math.PI)
    const wide = 29.5 * turned
    if (wide < 7) continue
    const high = 27 * (0.62 + 0.38 * turned)
    for (const [share, paint] of [[1, 'cream'], [0.67, 'navy'], [0.37, 'red']]) waves += `<path d="M${r1(wx - wide * share * s)} ${r1(wy)}A${r1(wide * share * s)} ${r1(high * share * s)} 0 0 1 ${r1(wx + wide * share * s)} ${r1(wy)}Z" ${fill(paint)}/>`
  }
  marks += waves
  marks += path(smooth(Array.from({ length: 13 }, (_, i) => band(0.02 + (i / 12) * 0.96, 1.25))), line('cream', 5 * s))
  // large painted waves low on a deep bowl
  if (deep > 700) {
    const R = half * 0.27
    let low = ''
    for (let row = 0; row < 7; row++) {
      for (let k = -4; k <= 4; k++) {
        const [wx, wy] = [x + (k + (row % 2) / 2) * R * 2, y + deep * 0.5 + row * R * 0.56]
        for (const [share, paint] of [[1, 'cream'], [0.86, 'navy'], [0.66, 'cream'], [0.52, 'navy'], [0.3, 'red']]) low += circle(wx, wy, R * share, fill(paint))
      }
    }
    marks += `<clipPath id="side"><path d="${side}"/></clipPath>` + group(low, '', ' clip-path="url(#side)"')
  }
  else marks += path(`M${r1(x - half * 0.83)} ${r1(y + deep * 0.42)}Q${r1(x - half * 0.76)} ${r1(y + deep * 0.72)} ${r1(x - half * 0.6)} ${r1(y + deep * 0.86)}`, line('cream', 9 * s, 0.28))
  return marks
}

/** Noodles lifted out of the bowl at height y, up to (up.x, up.y), between two chopsticks. A drawing of its own: see post(). */
function lift(y, half, up) {
  const s = half / 480
  return chopstick(up.x - 150 * s, up.y + 46 * s, up.dx + 150 * s, up.dy, s * 1.15)
    + lifted(up.x, up.y, y + half * LIP * 0.42, half * 0.33, half * 0.33 * 1.5, 11, 25 * s)
    + chopstick(up.x - 172 * s, up.y + 84 * s, up.dx + 172 * s, up.dy + 26 * s, s * 1.15)
}

const opens = (at) => words('opens', { text: 'First\nbowls\nFriday.', font: HEAD, weight: 800, color: C.navy, tall: 0.98, spacing: -0.02, role: 'title', ...at })
const shop = (at) => words('shop', { text: 'Pocket Ladle Noodles', font: TEXT, weight: 700, color: C.navy, role: 'kicker', ...at })
const where = (at) => words('where', { text: 'June 4, from 11\n22 Tannery Row', font: TEXT, weight: 700, color: C.navy, tall: 1.3, ...at })
const offer = (x, y, d) => badge('offer', { x, y, d, text: 'First fifty\nhalf price', size: r1(d * 0.164), font: TEXT, weight: 700, color: C.cream, fill: C.red, tall: 1.12, turn: -9 })

/** Each page's bowl: its rim's center, half its width, and how deep it is. */
const BOWLS = Object.freeze({ post: [540, 930, 505, 450], story: [540, 905, 560, 1100], wide: [1390, 720, 500, 450] })
/** Points along the front edge of a page's bowl, where its side meets its rim, clear of the painted waves. */
export const frontEdge = (page) => {
  const [x, y, half] = BOWLS[page]
  return Array.from({ length: 141 }, (_, i) => polar(0, 0, 20 + i, 1)).map(([across, down]) => [x + across * half, y + down * half * LIP])
}

/** The circle behind the bowl. Its note holds some words whole, so that a press on it never brings it in front of them. */
const sun = (x, y, r, box) => drawing('sun', { ...box, marks: circle(x, y, r, fill('sun')), palette: C, says: 'A pale yellow circle' })

function post() {
  const { width: W, height: H } = SHAPES.post
  return [
    page(SHAPES.post, C.yellow),
    sun(910, 720, 350, { x: 46, y: 120, w: W - 46, h: 960 }),
    // Two drawings, so that neither wholly holds the sun: the canvas puts a note that holds a smaller one behind it.
    drawing('bowl', { x: 0, y: 640, w: W, h: H - 640, marks: bowl(...BOWLS.post, { cake: 0.12 }), palette: C, says: 'A bowl of noodles with an egg' }),
    drawing('noodles', { x: 620, y: 60, w: W - 620, h: 960, marks: lift(930, 505, { x: 824, y: 236, dx: 400, dy: -140 }), palette: C, says: 'Noodles lifted high by a pair of chopsticks' }),
    shop({ x: 55, y: 58, w: 700, h: 72, size: 44 }),
    opens({ x: 50, y: 124, w: 570, h: 500, size: 148 }),
    offer(178, 760, 280),
    where({ x: 260, y: 1130, w: 560, h: 158, size: 48, color: C.cream, align: 'middle' }),
  ]
}

function story() {
  const { width: W, height: H } = SHAPES.story
  return [
    page(SHAPES.story, C.yellow),
    sun(920, 810, 416, { x: 46, y: 318, w: W - 46, h: 920 }),
    drawing('bowl', { x: 0, y: 640, w: W, h: H - 640, marks: bowl(...BOWLS.story, { cake: 0.12, egged: -0.32, nori: 0.14, sheet: 0.75, foot: 0.62 }), palette: C, says: 'A bowl of noodles with an egg, large waves painted on its side' }),
    drawing('noodles', { x: 600, y: 60, w: W - 600, h: 1040, marks: lift(905, 540, { x: 850, y: 226, dx: 400, dy: -170 }), palette: C, says: 'Noodles lifted high by a pair of chopsticks' }),
    shop({ x: 55, y: 268, w: 616, h: 68, size: 40 }),
    opens({ x: 50, y: 322, w: 500, h: 414, size: 126 }),
    offer(168, 850, 256),
    where({ x: 290, y: 1120, w: 500, h: 128, size: 44, color: C.cream, align: 'middle', tall: 1.2 }),
  ]
}

function wide() {
  const { width: W, height: H } = SHAPES.wide
  return [
    page(SHAPES.wide, C.yellow),
    sun(1430, 540, 450, { x: 60, y: 60, w: W - 60, h: 940 }),
    // One drawing here: no words stand on this bowl, so apart from its noodles a press would bring it in front of them.
    drawing('bowl', { x: 850, y: 0, w: W - 850, h: H, marks: bowl(...BOWLS.wide, { cake: -0.02 }) + lift(720, 500, { x: 1626, y: 150, dx: 440, dy: -140 }), palette: C, says: 'A bowl of noodles with an egg, some lifted high by a pair of chopsticks' }),
    shop({ x: 75, y: 66, w: 800, h: 84, size: 54 }),
    opens({ x: 68, y: 150, w: 780, h: 640, size: 196 }),
    offer(1110, 270, 316),
    where({ x: 75, y: 854, w: 760, h: 166, size: 56 }),
  ]
}

const PARTS = saysParts('opens', ['where'], ['shop', 'offer'])
export default Object.freeze({
  slug: 'design-first-bowls', title: 'Noodle shop opening', parts: PARTS,
  summary: 'A small shop’s first day as a post, a story and a wide picture: noodles lifted right up the page.',
  description: describe('The words are text notes, the yellow page and the red sticker are plain colored notes, and the bowl, the noodles and the circle behind them are drawings you can move.'),
  synonyms: ['grand opening', 'restaurant', 'food', 'cafe', 'shop opening', 'offer', 'story'],
  pages: [{ shape: SHAPES.post, notes: post() }, { shape: SHAPES.story, notes: story() }, { shape: SHAPES.wide, notes: wide() }],
})
