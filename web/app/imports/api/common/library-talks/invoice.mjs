// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// "The same invoice, twice": an agent draws its repair before it touches the code, asks the one thing it can't know, and builds it
// from the answer. The shop, Mara and the 1,140 customers are made up. The test is not: a coding agent built such an invoice run in a small
// repository and rehearsed it with 3,200 made-up customers and 49 crashes, and no invoice went out twice (slatebox.com/product/intelligence/#the-run).
import { talk } from './kit.mjs'
import { cap, circ, poly, rect } from './shapes.mjs'

const G = '#0E1620', INK = '#F7FAFF', PAPER = '#F7F1E1', BLUE = '#BFD9FF', SUN = '#FFC24B', MINT = '#7FE0B0', CORAL = '#FF7A5C', LILAC = '#C9B8FF', DARK = '#0B1622', PLATE = '#1B2A3C'
const run = (n, f) => Array.from({ length: n }, (_, i) => f(i))
/** The mark's five blocks (public/brand/slatebox.svg), in a box of 50 by 46 round 0, 0. */
const MARK = [[1.6, 15.37, 14.89, 7.45], [-16.49, -18.03, 14.89, 7.45], [1.6, -2.61, 14.89, 14.9], [-25, -7.39, 23.4, 21.27], [1.6, -22.82, 23.4, 17.02]]
/** A pointer with a name, as people and agents have one on a slate. */
const pointer = (w, id, x, y, name, color, b, s = 2.6) => {
  const wide = name.length * 28 + 76
  w.path(`${id}-arrow`, poly([[0, 0], [0, 46], [12, 36], [21, 56], [31, 52], [22, 32], [38, 31]].map(([a, c]) => [x + a * s, y + c * s])), { fill: color, t: 14, b, as: 'pointer' })
  w.path(`${id}-tag`, cap(x + 80, y + 122, wide, 80), { fill: color, t: 14, b, as: 'name', text: name, size: 46, weight: 700, color: DARK })
}
/** A tick in a box of 100 round x, y. */
const tick = (x, y, s = 1) => poly([[-34, 2], [-20, -12], [-6, 4], [24, -28], [37, -14], [-6, 32]].map(([a, b]) => [x + a * s, y + b * s]))

export function invoice() {
  const w = talk({ name: 'invoice', title: 'The same invoice, twice', summary: 'An agent draws its repair before it touches the code and asks the one thing it can’t know.', ground: G, ink: INK, font: 'Space Grotesk', form: 'slab', kickerColor: SUN })
  // the invoice, and the same one again beside it: both can be read at once
  for (const [id, x, y, b] of [['bill-a', -2260, -1560, 0], ['bill-b', -1350, -1470, 50]]) w.path(id, poly(rect(x, y, 860, 1040)), { fill: PAPER, t: 24, b, as: 'the invoice' })
  // what an invoice looks like: the shop's sign, its lines, and the sum
  for (const [n, x, y, b] of [['a', -2260, -1560, 25], ['b', -1350, -1470, 75]]) {
    w.text(`bill-says-${n}`, x, y + 134, 860, 750, 'INVOICE\n\nDecember\n1 of 1', { size: 116, weight: 700, color: DARK, b: b + 1 })
    w.path(`bill-sign-${n}`, poly([[60, 60], [150, 60], [170, 120], [40, 120]].map(([p, q]) => [x + p, y + q])), { fill: CORAL, t: 6, b, as: 'the shop' })
    w.strip(`bill-lines-${n}`, [...run(3, (k) => rect(x + 130, y + 896 + k * 40, 420 - k * 60, 14)), ...run(3, (k) => rect(x + 640, y + 896 + k * 40, 90, 14))].map((one) => poly(one)).join(''), { fill: '#B9B09A', t: 4, b, as: 'what was bought' })
  }
  // what it was like in every mailbox: twenty pairs
  const at = run(20, (i) => [-2360 + (i % 5) * 400, 0 + Math.floor(i / 5) * 440])
  const lines = (dx, dy) => at.flatMap(([x, y]) => run(4, (k) => rect(x + dx + 36, y + dy + 60 + k * 56, k === 3 ? 90 : 190, 18))).map((one) => poly(one)).join('')
  w.strip('pairs-under', at.map(([x, y]) => poly(rect(x, y, 260, 330))).join(''), { fill: '#CFC6AF', t: 16, as: 'invoices' })
  w.strip('pairs-over', at.map(([x, y]) => poly(rect(x + 66, y + 60, 260, 330))).join(''), { fill: PAPER, t: 16, b: 34, as: 'the same invoices' })
  w.strip('pairs-lines', lines(66, 60), { fill: '#8C8676', t: 6, b: 50, as: 'lines' })
  // the repair, drawn before anything is built
  w.path('plan-floor', poly(rect(-100, -380, 1760, 1650)), { fill: PLATE, t: 10, as: 'a slate' })
  MARK.forEach(([x, y, a, b], i) => w.path(`plan-mark-${i}`, poly(rect(0 + x * 2, -280 + y * 2, a * 2, b * 2)), { fill: '#F2A541', t: 6, b: 10, as: 'Slatebox' }))
  w.text('plan-name', 80, -335, 1400, 110, 'The repair', { size: 84, weight: 700, color: INK, ax: 'left', b: 12 })
  w.strip('plan-ways', [rect(660, 130, 240, 40), rect(1210, 280, 40, 180), rect(660, 590, 240, 40)].map((one) => poly(one)).join(''), { fill: '#5F7C9C', t: 20, b: 10, as: 'the order' })
  for (const [id, x, y, says, fill] of [['test', 0, 0, 'Repeat the\ncrash in a test', BLUE], ['mark', 860, 0, 'Mark each\nbefore sending', BLUE], ['hold', 860, 440, 'Stopped midway:\nhold it?', SUN], ['rehearse', 0, 440, 'Rehearse it', BLUE]]) w.path(`plan-${id}`, poly(rect(x, y, 700, 310)), { fill, t: 60, b: 10, as: says.replace('\n', ' '), text: says, size: 82, weight: 700, color: DARK })
  // a badge on each step's corner: a crack, a tag, two bars that hold, once more
  const badge = (id, x, y, draw) => { w.path(`plan-badge-${id}`, circ(x + 14, y + 10, 54), { fill: INK, t: 12, b: 72, as: 'badge', form: 'cylinder' }); w.path(`plan-sign-${id}`, draw(x + 14, y + 10), { fill: DARK, t: 6, b: 84, as: `sign: ${id}` }) }
  const at0 = (points) => (x, y) => poly(points.map(([p, q]) => [x + p, y + q]))
  badge('crash', 0, 0, at0([[4, -36], [-22, 6], [-3, 6], [-12, 38], [24, -8], [4, -8], [18, -36]])); badge('tag', 860, 0, at0([[-30, -26], [6, -26], [32, 0], [6, 26], [-30, 26]]))
  badge('hold', 860, 440, (x, y) => poly(rect(x - 20, y - 26, 14, 52)) + poly(rect(x + 6, y - 26, 14, 52))); badge('again', 0, 440, at0([[-18, -28], [30, 0], [-18, 28]]))
  pointer(w, 'agent', 420, 750, "Mara's agent", LILAC, 110); pointer(w, 'back', 1130, 1110, "Mara's agent", LILAC, 110)
  w.path('held-way', poly(rect(330, 750, 40, 170)), { fill: '#5F7C9C', t: 20, b: 10, as: 'the order' })
  w.path('held', poly(rect(0, 880, 1560, 290)), { fill: MINT, t: 60, b: 10, as: 'what her answer became', text: 'In doubt? Held for a person.', size: 100, weight: 700, color: DARK })
  // the one question, and her answer
  w.path('ask', poly(rect(1960, 0, 1560, 560)), { fill: SUN, t: 30, as: 'a question', text: 'It stopped while sending.\nHold that invoice?\nIt may come late.', size: 112, weight: 700, color: DARK })
  w.path('says', poly(rect(2220, 640, 1300, 430)), { fill: '#FFFDF4', t: 30, as: 'her answer', text: 'Late is fine.\nTwice is not.', size: 134, weight: 700, color: DARK })
  pointer(w, 'mara', 3350, 1010, 'Mara', CORAL, 60, 3)
  // the 49 crashes of the rehearsal
  const cells = run(49, (i) => [120 + (i % 7) * 190, 1560 + Math.floor(i / 7) * 190])
  w.strip('stops', cells.map(([x, y]) => poly(rect(x, y, 160, 160))).join(''), { fill: MINT, t: 60, as: '49 crashes' })
  w.strip('stops-ok', cells.map(([x, y]) => tick(x + 80, y + 80, 1.35)).join(''), { fill: DARK, t: 8, b: 61, as: 'none went out twice' })
  // what to say to your own agent
  w.path('try', poly(rect(1960, 1800, 1560, 740)), { fill: PLATE, border: 6, line: SUN, t: 18, as: 'what to ask' })
  w.text('try-t', 2030, 1865, 1420, 610, '“Draw your repair\nbefore you build it.\nAsk me what you\ncan’t know.”', { size: 122, weight: 700, color: SUN, ax: 'left', b: 19 })

  // the scenes lie in rows, in the order the story is told in, for somebody who opens the slate before the presentation
  w.move(['bill-*'], 3760, 1850)
  w.move(['pairs-*'], 7590, 0)
  w.move(['plan-*', 'agent-*', 'back-*', 'held', 'held-*'], 1440, 2510)
  w.move(['ask', 'says', 'mara-*'], 2690, 2370)
  w.move(['stops', 'stops-*'], 7850, 770)
  w.move(['try', 'try-*'], -940, 2470)
  const P = { bill: ['bill-*'], pairs: ['pairs-*'], plan: ['plan-*'], agent: ['agent-*'], held: ['held*'], back: ['back-*'], ask: ['ask'], says: ['says', 'mara-*'], stops: ['stops*'], tries: ['try*'] }
  const only = (...keep) => ({ hide: Object.entries(P).filter(([k]) => !keep.includes(k)).flatMap(([, g]) => g) })
  const seat = (turn, tilt, near = 1, more = {}) => { const scene = { set: true, exact: 'deck', look: 'night', turn, tilt, near, light: { from: 130, high: 48, strength: 1.35, warmth: 0.1 }, ...more }; return { ...scene, auto: scene } } // the author's own scene, also what "Back to automatic" gives back
  w.step('title', { see: P.bill, ...only('bill'), side: 'l', along: 'middle', layout: 'title', lift: seat(-18, 38, 1), say: { kicker: '1,140 customers', words: 'The invoice\nwent out\ntwice', size: 0.12 }, ms: 5000 })
  w.step('many', { see: P.pairs, ...only('pairs'), side: 'l', along: 'middle', lift: seat(-28, 56, 1.1), say: { words: 'It crashed.\nThen it sent\nthem again.', size: 0.11 }, ms: 5500 })
  w.step('plan', { aside: [63, -418], see: ['plan-floor'], ...only('plan', 'agent'), side: 'l', along: 'middle', lift: seat(-16, 42, 1.08), say: { kicker: 'In Slatebox', words: 'Her agent\ndraws its\nrepair first', size: 0.1 }, ms: 7500 })
  w.step('ask', { aside: [-113, -18], see: ['ask'], ...only('ask'), side: 'l', along: 'middle', lift: seat(16, 34, 1), say: { kicker: 'It asks', words: 'It can’t\nknow this', size: 0.12 }, ms: 6500 })
  w.step('mara', { aside: [-195, 445], see: ['ask', 'says'], ...only('ask', 'says'), side: 'l', along: 'middle', lift: seat(-14, 32, 1), say: { words: 'But Mara\nknows', size: 0.12 }, ms: 5500 })
  w.step('build', { aside: [71, 583], see: ['plan-floor'], ...only('plan', 'held', 'back'), side: 'l', along: 'middle', lift: seat(18, 44, 1.08), say: { words: 'It builds\nit her way', size: 0.11 }, ms: 6000 })
  w.step('stops', { see: P.stops, ...only('stops'), side: 'l', along: 'middle', lift: seat(-18, 40, 1, { glide: { ms: 1300 } }), say: { kicker: '49 crashes in a test', words: 'Nobody got\nit twice', note: 'The story is made up. The test run is real.', size: 0.11 }, ms: 7000 })
  w.step('try', { see: P.tries, ...only('tries'), side: 'l', along: 'middle', layout: 'finale', lift: seat(10, 26, 0.98, { glide: { ms: 1300 } }), say: { kicker: 'Try it on yours', words: 'slatebox.com\n/films/invoice', note: 'The story is made up.', size: 0.085 }, ms: 7000 })
  return w
}
