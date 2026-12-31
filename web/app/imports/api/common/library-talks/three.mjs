// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// "Three agents. One project.": three agents write one price three ways, until each draws its part on one slate and a person
// moves one border. The shop, Priya and the hours are made up. What the slate does is real: every agent that saves to it is a
// named pointer (server/presence/agentPresence.mjs), and an edit of a note that was changed since the agent read it is
// refused with `slate_changed` (server/slate-save-core.mjs), and one that names no reading at all is refused before that. The slate holds no agent to its part: they read it, and ask.
import { talk } from './kit.mjs'
import { cap, circ, poly, rect, rot } from './shapes.mjs'

const G = '#F3ECDD', INK = '#221C3F', CORAL = '#F4603E', TEAL = '#14907C', VIOLET = '#6A55E0', GOLD = '#F7B733', WHITE = '#FFFDF7', PLATE = '#E3D8C2', WALL = '#BFB298'
const WHO = [['Catalog', CORAL], ['Cart', TEAL], ['Invoices', VIOLET]]
/** The mark's five blocks (public/brand/slatebox.svg), in a box of 50 by 46 round 0, 0. */
const MARK = [[1.6, 15.37, 14.89, 7.45], [-16.49, -18.03, 14.89, 7.45], [1.6, -2.61, 14.89, 14.9], [-25, -7.39, 23.4, 21.27], [1.6, -22.82, 23.4, 17.02]]
/** The price as each of them has written it: who, when, what. */
const TIMES = [[0, '10:02', '1999'], [1, '10:19', '19.99'], [2, '10:41', '"$19.99"'], [0, '11:05', '1999']]

const pointer = (w, id, x, y, name, color, b, s = 2.6) => {
  const wide = name.length * 27 + 76
  w.path(`${id}-arrow`, poly([[0, 0], [0, 46], [12, 36], [21, 56], [31, 52], [22, 32], [38, 31]].map(([a, c]) => [x + a * s, y + c * s])), { fill: color, t: 14, b, as: 'pointer' })
  w.path(`${id}-tag`, cap(x + 80, y + 122, wide, 80), { fill: color, t: 14, b, as: 'name', text: name, size: 46, weight: 700, color: '#FFFFFF' })
}

export function three() {
  const w = talk({ name: 'three', title: 'Three agents, one project, one slate', summary: 'Three agents write one price three ways, until they work on one slate and a person moves one border.', ground: G, ink: INK, font: 'Manrope', titleWeight: 700, form: 'slab', kickerColor: '#C23F20' })
  // a tower of the same line, written over and over
  for (let i = 0; i < 12; i += 1) { const [x, y] = [-2300, 200], turn = [0, 9, -7][i % 3] + (i % 2 ? 3 : -2); w.path(`tower-${i}`, poly(rot(rect(x - 330, y - 210, 660, 420), x, y, turn)), { fill: WHO[i % 3][1], t: 54, b: i * 58, as: 'the price, written again' }) }
  w.text('tower-says', -2600, 60, 600, 280, 'price', { size: 170, weight: 700, color: '#FFFFFF', b: 11 * 58 + 55 })
  // the morning
  TIMES.forEach(([who, at, says], i) => { const x = -2750 + i * 480
    w.path(`time-${i}`, poly(rect(x, 1500, 440, 380)), { fill: WHO[who][1], t: 60 + i * 95, as: `written at ${at}` })
    w.text(`time-${i}-v`, x, 1610, 440, 150, says, { size: 96, weight: 700, face: 'IBM Plex Mono', color: '#FFFFFF', b: 62 + i * 95 })
    w.text(`time-${i}-t`, x, 1910, 440, 90, at, { size: 66, weight: 700, color: INK, b: 2 }) })
  // each behind its own wall
  WHO.forEach(([name, color], i) => { const x = -300 + i * 780
    w.path(`cell-${i}`, poly(rect(x, 2900, 660, 700)), { fill: PLATE, t: 10, as: 'a session of its own' })
    w.path(`cell-${i}-box`, poly(rect(x + 80, 2980, 500, 220)), { fill: color, t: 90, b: 10, as: name }); w.text(`cell-${i}-t`, x + 80, 3040, 500, 110, name, { size: 82, weight: 700, color: '#FFFFFF', b: 102 })
    w.path(`cell-${i}-price`, poly(rect(x + 180, 3300, 300, 180)), { fill: GOLD, t: 90, b: 10, as: 'the price' }); w.text(`cell-${i}-p`, x + 180, 3344, 300, 96, 'price', { size: 72, weight: 700, color: INK, b: 102 })
    if (i) w.path(`cell-wall-${i}`, poly(rect(x - 85, 2860, 50, 780)), { fill: WALL, t: 330, as: 'a wall' }) })
  // the slate: three parts, and the price between them
  const H = 1100, W = 2000, MX = 1000, MY = 550, gap = 9
  w.path('board', poly(rect(-60, -200, W + 120, H + 260)), { fill: WHITE, t: 14, as: 'the slate' })
  MARK.forEach(([x, y, a, b], i) => w.path(`board-mark-${i}`, poly(rect(50 + x * 2, -100 + y * 2, a * 2, b * 2)), { fill: '#D9822B', t: 6, b: 14, as: 'Slatebox' }))
  w.text('board-name', 130, -150, 1200, 100, 'Who does what', { size: 76, weight: 700, color: INK, ax: 'left', b: 15 })
  const part = (id, i, pts) => w.path(id, poly(pts), { fill: ['#FBD3C6', '#BFE3DA', '#D6CEFA'][i], t: 16, b: 14, as: `${WHO[i][0]}’s part` })
  part('was-0', 0, [[0, 0], [MX - gap, 0], [MX - gap, H], [0, H]]); part('was-1', 1, [[MX + gap, 0], [W, 0], [W, MY - gap], [MX + gap, MY - gap]]); part('was-2', 2, [[MX + gap, MY + gap], [W, MY + gap], [W, H], [MX + gap, H]])
  const B = MX + 320, T = MY - 250, F = MY + 250
  part('now-0', 0, [[0, 0], [MX - gap, 0], [MX - gap, T], [B, T], [B, F], [MX - gap, F], [MX - gap, H], [0, H]])
  part('now-1', 1, [[MX + gap, 0], [W, 0], [W, MY - gap], [B + 2 * gap, MY - gap], [B + 2 * gap, T - 2 * gap], [MX + gap, T - 2 * gap]])
  part('now-2', 2, [[B + 2 * gap, MY + gap], [W, MY + gap], [W, H], [MX + gap, H], [MX + gap, F + 2 * gap], [B + 2 * gap, F + 2 * gap]])
  const box = (id, i, x, y, says, wide = 330) => { w.path(id, poly(rect(x, y, wide, 150)), { fill: WHO[i][1], t: 60, b: 30, as: says, text: says, size: 60, weight: 700, color: '#FFFFFF' }) }
  box('box-0', 0, 90, 90, 'Products'); box('box-1', 0, 90, 480, 'Photos'); box('box-2', 0, 90, 850, 'Search')
  box('box-3', 1, 1560, 80, 'Basket'); box('box-4', 1, 1560, 340, 'Checkout', 370)
  box('box-5', 2, 1560, 660, 'Tax'); box('box-6', 2, 1560, 880, 'PDF')
  w.path('price', poly(rect(MX - 180, MY - 120, 360, 240)), { fill: GOLD, t: 150, b: 30, as: 'the price', text: 'price', size: 96, weight: 700, color: INK })
  pointer(w, 'agent-0', 430, 700, "Priya's agent", CORAL, 200); pointer(w, 'agent-1', 1040, 50, "Priya's agent", TEAL, 200); pointer(w, 'agent-2', 1030, 800, "Priya's agent", VIOLET, 200)
  pointer(w, 'priya', B - 10, F - 40, 'Priya', INK, 200)
  // who goes first
  WHO.forEach(([name, color], i) => { const x = 3300 + i * 640, high = 420 - i * 130
    w.path(`turn-${i}`, poly(rect(x, 200, 580, 560)), { fill: color, t: high, as: `${name}, ${i + 1}` })
    w.text(`turn-${i}-n`, x, 240, 580, 300, String(i + 1), { size: 230, weight: 700, color: '#FFFFFF', b: high + 2 }); w.text(`turn-${i}-t`, x, 590, 580, 110, name, { size: 84, weight: 700, color: '#FFFFFF', b: high + 2 }) })
  // what the slate answers to an old reading
  w.path('says', poly(rect(3300, 1700, 1700, 620)), { fill: INK, t: 20, as: 'the slate’s answer' })
  w.text('says-c', 3380, 1770, 1540, 130, 'slate_changed', { size: 96, weight: 700, face: 'IBM Plex Mono', color: GOLD, ax: 'left', b: 21 })
  w.text('says-t', 3380, 1940, 1540, 300, 'Nothing was saved.\nRead the slate again.', { size: 116, weight: 700, color: '#FFFFFF', ax: 'left', b: 21 })
  pointer(w, 'says-agent', 4500, 2240, "Priya's agent", TEAL, 60, 3)
  // one price
  for (let i = 0; i < 12; i += 1) w.path(`one-${i}`, poly(rect(6000, 0, 660, 420)), { fill: i < 11 ? CORAL : GOLD, t: 54, b: i * 58, as: 'the price, once', ...(i === 11 && { text: 'price', size: 170, weight: 700, color: INK }) })
  // what to say to your own agents
  w.path('try', poly(rect(6000, 1700, 1560, 660)), { fill: WHITE, border: 7, line: CORAL, t: 18, as: 'what to ask' })
  w.text('try-t', 6080, 1770, 1400, 520, '“Read the slate first.\nDraw your part on it.\nWhere two parts meet,\nask me.”', { size: 104, weight: 700, color: '#C23F20', ax: 'left', b: 19 })

  // the scenes lie in rows, in the order the story is told in, for somebody who opens the slate before the presentation
  w.move(['tower-*'], 3220, 190)
  w.move(['time-*'], 5620, -1370)
  w.move(['cell-*'], 7500, -2860)
  w.move(['board', 'board-*', 'was-*', 'now-*', 'box-*', 'price', 'agent-*', 'priya-*'], 1680, 2090)
  w.move(['turn-*'], 2400, 2090)
  w.move(['says', 'says-*'], -2110, 2670)
  w.move(['one-*'], -1800, 4550)
  w.move(['try', 'try-*'], 480, 2730)
  const G1 = { tower: ['tower-*'], time: ['time-*'], cell: ['cell-*'], base: ['board*', 'box-*', 'price*'], was: ['was-*'], now: ['now-*'], agents: ['agent-*'], priya: ['priya-*'], turn: ['turn-*'], says: ['says*'], one: ['one-*'], tries: ['try*'] }
  const only = (...keep) => ({ hide: Object.entries(G1).filter(([k]) => !keep.includes(k)).flatMap(([, g]) => g) })
  const seat = (turn, tilt, near = 1, more = {}) => { const scene = { set: true, exact: 'deck', look: 'day', turn, tilt, near, light: { from: 120, high: 50, strength: 1.1, warmth: 0.25 }, ...more }; return { ...scene, auto: scene } } // the author's own scene, also what "Back to automatic" gives back
  w.step('title', { aside: [-136, -6], see: G1.tower, ...only('tower'), side: 'l', along: 'middle', lift: seat(-26, 66, 1), say: { words: '3 agents.\n1 project.\nThey undo\neach other.', size: 0.095 }, ms: 5000 })
  w.step('morning', { see: G1.time, ...only('time'), side: 'l', along: 'middle', lift: seat(-20, 50, 1), say: { words: 'One price,\nwritten four\ntimes before\nlunch', size: 0.09 }, ms: 7000 })
  w.step('walls', { see: G1.cell, ...only('cell'), side: 'l', along: 'middle', lift: seat(16, 52, 1.04), say: { words: 'Nobody is wrong.\nNobody can see\nthe others.', size: 0.085 }, ms: 7000 })
  w.step('slate', { aside: [-305, -896], see: G1.base, ...only('base', 'was', 'agents'), side: 'l', along: 'middle', hold: ['board'], lift: seat(-14, 44, 1.08), say: { kicker: 'In Slatebox', words: 'Priya asks all\nthree to draw\ntheir part on\none slate', size: 0.085 }, ms: 7500 })
  w.step('meet', { aside: [-127, 87], see: ['board'], ...only('base', 'was'), side: 'l', along: 'middle', lift: seat(28, 50, 1.22), say: { words: 'Now it shows:\nall three hold\nthe price', size: 0.09 }, ms: 6000 })
  w.step('border', { aside: [-95, 978], see: ['board'], ...only('base', 'now', 'priya'), side: 'l', along: 'middle', lift: seat(-22, 38, 1.2), say: { words: 'She moves\none border', note: 'The price is Catalog’s now.', size: 0.115 }, ms: 6000 })
  w.step('turns', { see: G1.turn, ...only('turn'), side: 'l', along: 'middle', lift: seat(22, 50, 1.1), say: { words: 'And says who\ngoes first', size: 0.1 }, ms: 5500 })
  w.step('again', { see: G1.says, ...only('says'), side: 'l', along: 'middle', lift: seat(-16, 34, 1), say: { words: 'One agent\nmissed that.\nSlatebox\nstops it.', size: 0.1 }, ms: 7500 })
  w.step('one', { aside: [-140, -9], see: G1.one, ...only('one'), side: 'l', along: 'middle', lift: seat(-26, 66, 1, { glide: { ms: 1300 } }), say: { words: 'One price.\nWritten once.', size: 0.12 }, ms: 6000 })
  w.step('try', { see: G1.tries, ...only('tries'), side: 'l', along: 'middle', layout: 'finale', lift: seat(10, 26, 0.98), say: { kicker: 'Try it with yours', words: 'slatebox.com\n/films/3-agents', note: 'The shop and Priya are made up.', size: 0.085 }, ms: 7500 })
  return w
}
