// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// "Why trials stall: 212 answers", told with its piles: flat, 212 small answers lie about; sorted, they stand in three
// piles, and a pile is as high as the answers in it (four units each). The three named piles are 173 of the 212, so the
// words say the three biggest and never all. The company, the people and every number are made up (the showcase entry's own).
import { talk } from './kit.mjs'
import { poly, rect } from './shapes.mjs'

const PAPER = '#F3F1E4', INK = '#22302A', SOFT = '#5E6B62', FLOOR = '#E3DFCB'
export const PILES = Object.freeze([
  { id: 'invite', count: 74, x: 300, fill: '#F2C14E', edge: '#DDA92F', says: 'Can’t find\nthe invite' },
  { id: 'setup', count: 58, x: 800, fill: '#7CC4B4', edge: '#5FAE9D', says: 'Setup takes\ntoo long' },
  { id: 'point', count: 41, x: 1300, fill: '#F08A6B', edge: '#DB7253', says: 'Didn’t see\nthe point yet' },
])
export const ANSWERS = 212
const TALL = 4, Y = 500, BLOCKS = 5
/** A rectangle around (x, y), turned by `deg`: a note somebody put down in a hurry. */
const slip = (x, y, w, h, deg) => { const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); return poly([[-w, -h], [w, -h], [w, h], [-w, h]].map(([p, q]) => [x + (p * c - q * s) / 2, y + (p * s + q * c) / 2])) }

export function trials() {
  const w = talk({ name: 'trials', title: 'Why trials stall: 212 answers', summary: 'A research readout whose piles stand as tall as their counts. An example built by Slatebox.', ground: PAPER, ink: INK, font: 'Inter', form: 'slab', kickerColor: '#8A5A00' })
  // the answers as they came in: 212 of them, not sorted yet
  const kinds = [...PILES.flatMap(({ count }, k) => Array(count).fill(k)), ...Array(ANSWERS - PILES.reduce((sum, { count }) => sum + count, 0)).fill(3)]
  const mixed = kinds.map((kind, i) => [kind, (i * 89) % ANSWERS]).sort((a, b) => a[1] - b[1]).map(([kind]) => kind)
  const heap = [[], [], [], []]
  mixed.forEach((kind, i) => { const col = i % 27, row = Math.floor(i / 27); heap[kind].push(slip(70 + col * 56 + ((i * 53) % 17) - 8, -1240 + row * 78 + ((i * 31) % 27) - 13, 50, 50, ((i * 37) % 41) - 20)) })
  heap.forEach((slips, k) => w.strip(`all-${PILES[k]?.id ?? 'other'}`, slips.join(''), { fill: PILES[k]?.fill ?? '#C9C6B6', t: 6, as: 'answers' }))
  // sorted: three piles
  w.path('floor', poly(rect(40, 300, 1520, 700)), { fill: FLOOR, t: 10, as: 'the table' })
  for (const { id, count, x, fill, edge, says } of PILES) {
    const high = (count * TALL) / BLOCKS
    for (let i = 0; i < BLOCKS; i += 1) w.path(`${id}-${i}`, slip(x, Y, 390, 300, [-4, 3, -2, 5, 0][i]), { fill: i % 2 ? edge : fill, t: high - 3, b: 10 + i * high, as: `${count} answers` })
    w.text(`${id}-n`, x - 190, Y - 110, 380, 220, String(count), { size: 180, weight: 700, color: INK, b: 12 + count * TALL })
    w.text(`${id}-t`, x - 200, Y + 215, 400, 190, says, { size: 70, weight: 700, color: INK, b: 11 })
  }
  // what comes of it
  for (const [id, x, says] of [['invite', 300, 'Invite on the\nfirst screen'], ['point', 1300, 'A sample slate\nat sign-up']]) {
    w.path(`test-${id}`, slip(x === 300 ? 420 : 1180, 1200, 620, 270, id === 'invite' ? -2 : 2), { fill: '#FFFFFF', border: 5, line: PILES.find((pile) => pile.id === id).edge, t: 18, text: says, size: 72, weight: 700, color: INK, as: 'a test' })
    w.link(`${id}-t`, `test-${id}`, { color: PILES.find((pile) => pile.id === id).edge, width: 8 })
  }

  const all = ['all-*'], table = ['floor', 'invite-*', 'setup-*', 'point-*'], tests = ['test-*']
  // a pile is there once the story reaches it, so the words stand where the next one will be
  const pile = (id, k, words, note, { turn, tilt, side, along, out, ms, size = 0.11 }) => w.step(id, { see: table, side, along, cover: 1.5, tall: 'b', ...(out && { out }), hide: [...all, ...tests, ...PILES.slice(k + 1).map((next) => `${next.id}-*`)], lift: { turn, tilt, lens: 0.95, look: 'paper' }, lit: [`${PILES[k].id}-*`, 'floor'], hold: [`${PILES[k].id}-*`], dim: 0.14, say: { words, note, size }, ms })
  w.step('title', { see: all, side: 't', along: 'start', layout: 'title', broad: 0.94, cover: 1.15, hide: [...table, ...tests], say: { words: 'Why do\ntrials stall?', size: 0.14 }, ms: 3000 })
  w.step('answers', { see: all, side: 'b', along: 'start', broad: 0.94, cover: 1.1, hide: [...table, ...tests], say: { words: '212 answers,\nnot sorted yet', size: 0.125 }, ms: 3300 })
  w.step('piles', { see: table, side: 't', along: 'start', cover: 1.2, hide: [...all, ...tests], lift: { turn: -18, tilt: 45, lens: 0.55, look: 'paper' }, hold: ['invite-4', 'setup-4', 'point-4', 'invite-t', 'point-t'], say: { words: 'The three\nbiggest piles', size: 0.1 }, ms: 3600 })
  pile('first', 0, '“Where do I\nadd my team?”', 'The tallest: nobody found the invite', { turn: 24, tilt: 45, side: 'r', along: 'start', ms: 4100 })
  pile('second', 1, '“I gave up\nat the import.”', 'Setup asked for too much, too soon', { turn: -20, tilt: 42, side: 'r', along: 'end', out: 0.4, ms: 3800 })
  pile('third', 2, '“It looked empty\nwithout my data.”', 'An empty slate hid what it could do', { turn: 16, tilt: 40, side: 'r', along: 'end', ms: 4000, size: 0.095 })
  w.step('high', { see: table, side: 'l', along: 'start', out: 0.2, cover: 1.15, hide: [...all, ...tests], lift: { turn: 0, tilt: 15, lens: 0.5, look: 'paper' }, hold: ['invite-4', 'setup-4', 'point-4', 'invite-t', 'point-t'], say: { words: '173 of 212,\nin three piles', size: 0.09 }, ms: 3300 })
  w.step('next', { see: tests, side: 'b', along: 'end', broad: 0.92, hide: [...all, ...table], say: { words: 'What we\ntest next', size: 0.13 }, ms: 3500 })
  w.step('close', { see: [...table, ...tests], side: 'b', along: 'start', layout: 'finale', hide: all, say: { words: 'The tallest\npile goes first', note: 'An example: every number is made up.', size: 0.1 }, ms: 4600 })
  return w
}
