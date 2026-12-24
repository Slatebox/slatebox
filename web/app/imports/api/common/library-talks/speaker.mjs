// "Murmur One": a launch, or the design review the week before. Flat it is six parts in two rows; in 3D they come
// together into one tower that a single screw holds. The grille has the 54 holes its caption counts (grilleHoles below).
// The company and the numbers are invented.
import { talk } from './kit.mjs'
import { band, cap, circ, gear, hole, holePoly, ngon, petals, poly, rect, starPts } from './shapes.mjs'

const PINK = '#F5B5C3', IVORY = '#FFF6E8', OX = '#7A1230', RED = '#D92546', BRASS = '#E0A63C', PCB = '#1E7A5F', INK = '#3B0A1A', DARK = '#2B2430'
/** The grille's holes: a honeycomb with its middle left out. */
export const combs = (x, y, scale = 1) => {
  let holes = ''
  for (let q = -4; q <= 4; q += 1) for (let r = -4; r <= 4; r += 1) {
    const [px, py] = [34 * (q + r / 2), 29.5 * r], far = Math.hypot(px, py)
    if (far < 128 && far > 30) holes += holePoly(ngon(x + px * scale, y + py * scale, 12.5 * scale, 6, 0))
  }
  return holes
}

export function speaker() {
  const w = talk({ name: 'speaker', title: 'Murmur One', summary: 'A product launch: six parts laid flat, then built into one speaker.', ground: PINK, ink: INK, font: 'Space Grotesk', kickerColor: OX, space3d: { v: 1, mmPerUnit: 0.3, unit: 'mm' } })
  const spots = { grille: [300, 240], cone: [680, 246], lens: [1060, 250], board: [300, 646], cell: [680, 652], base: [1060, 664] }
  const disc = (id, r, fill, t, d = '') => w.path(id, circ(...spots[id], r) + d, { fill, t, as: 'disc' })
  // 1 grille: a disc with a honeycomb of real holes
  { const [x, y] = spots.grille; w.art('grille', x - 160, y - 160, 320, 320, `<path d="${circ(160, 160, 158)}${combs(160, 160)}" fill="${IVORY}"/>`, { t: 12 }); w.path('grille-dot', circ(x, y, 22), { fill: RED, t: 7, as: 'circle' }); }
  // 2 the cone: rings that step up
  { const [x, y] = spots.cone; w.path('cone', gear(x, y, 158, 24, .08), { fill: DARK, t: 16, as: 'gear' }); w.path('cone-ring', circ(x, y, 132) + hole(x, y, 100), { fill: OX, t: 26, as: 'ring' }); w.path('cone-paper', circ(x, y, 97), { fill: RED, t: 12, as: 'circle' }); w.path('cone-dome', circ(x, y, 46), { fill: BRASS, t: 30, as: 'circle' }); }
  // 3 the lens that spreads the sound
  { const [x, y] = spots.lens; w.path('lens', petals(x, y, 150, 8, .7, .9), { fill: BRASS, t: 14, as: 'petals' }); w.path('lens-star', poly(starPts(x, y, 84, 40, 8)), { fill: IVORY, t: 34, as: 'star' }); w.path('lens-tip', circ(x, y, 20), { fill: RED, t: 26, b: 48, as: 'circle' }); }
  // 4 the board
  { const [x, y] = spots.board; w.path('board', circ(x, y, 156) + holePoly(rect(x - 40, y - 160 + 6, 80, 40).map(([a, b]) => [a, b + 10])) + hole(x - 118, y + 62, 13) + hole(x + 118, y + 62, 13) + hole(x, y + 132, 13), { fill: PCB, t: 9, as: 'board with holes' })
    w.path('chip', poly(rect(x - 44, y - 42, 88, 88)), { fill: DARK, t: 20, as: 'square chip' }); w.path('chip-2', poly(rect(x + 66, y - 60, 54, 34)), { fill: DARK, t: 14 }); w.path('coil', circ(x - 88, y - 20, 28) + hole(x - 88, y - 20, 12), { fill: '#D9783C', t: 26, as: 'coil' }); for (let i = 0; i < 4; i++) w.path('can-' + i, circ(x - 66 + i * 44, y + 92, 15), { fill: i % 2 ? BRASS : IVORY, t: 32, as: 'capacitor' }); w.path('ribbon', band([[x + 46, y + 20], [x + 92, y + 24], [x + 118, y + 4]], 13), { fill: BRASS, t: 5, as: 'trace' }); }
  // 5 the battery on its tray
  { const [x, y] = spots.cell; w.shape('cell', 'octagon', x - 154, y - 154, 308, 308, { fill: IVORY, t: 10 }); for (const [i, dx] of [[0, -58], [1, 6]]) w.path('cell-' + i, cap(x + dx - 6, y - 104, 58, 176), { fill: i ? OX : RED, t: 46, as: 'capsule' }); w.path('bolt', poly([[x + 14, y + 84], [x - 26, y + 124], [x - 4, y + 124], [x - 14, y + 148], [x + 28, y + 108], [x + 6, y + 108]]), { fill: BRASS, t: 16, as: 'lightning' }); }
  // 6 the base
  { const [x, y] = spots.base; w.path('base', circ(x, y, 158), { fill: OX, t: 34, as: 'disc' }); w.path('base-ring', circ(x, y, 120) + hole(x, y, 92), { fill: IVORY, t: 10, as: 'ring' }); for (let i = 0; i < 3; i++) { const t = (90 + i * 120) * Math.PI / 180; w.path('foot-' + i, circ(x + 140 * Math.cos(t), y + 140 * Math.sin(t), 13), { fill: DARK, t: 12 }); } w.path('screw', poly(ngon(x, y, 30, 6)), { fill: BRASS, t: 18, as: 'hexagon' }); }
  const label = (id, key, title) => w.text(id, spots[key][0] - 150, spots[key][1] + 164, 300, 32, title, { size: 23, weight: 'bold', kind: 'flat', b: 0 })
  label('l1', 'grille', 'Grille'); label('l2', 'cone', 'Driver'); label('l3', 'lens', 'Sound lens'); label('l4', 'board', 'Board'); label('l5', 'cell', 'Battery'); label('l6', 'base', 'Base')
  // what a unit costs, as rings of a chart
  const cost = [[41, PCB, 'Board'], [22, RED, 'Driver'], [17, OX, 'Battery'], [20, BRASS, 'The rest']]; let a = -90; for (const [i, [pct, c, name]] of cost.entries()) { const b = a + pct * 3.6, P = (r, t) => [2630 + r * Math.cos(t * Math.PI / 180), 440 + r * Math.sin(t * Math.PI / 180)], pts = []; for (let k = 0; k <= 40; k++) pts.push(P(270, a + (b - a) * k / 40)); for (let k = 40; k >= 0; k--) pts.push(P(146, a + (b - a) * k / 40)); w.path('cost-' + i, poly(pts), { fill: c, t: 10 + pct, as: 'ring chart', form: 'slab' })
    const [x, y] = P(208, (a + b) / 2); w.text('cost-name-' + i, x - 70, y - 32, 140, 64, `${name}\n${pct}%`, { size: 25, weight: 'bold', color: c === BRASS ? INK : IVORY, b: 11 + pct }); a = b; }
  w.text('cost-n', 2500, 372, 260, 100, '$38', { size: 92, weight: 'bold', kind: 'flat' }); w.text('cost-l', 2500, 476, 260, 44, 'a unit', { size: 34, kind: 'flat' })
  // the same parts as they sit in the speaker: one over the other with air between, on one long screw
  { const floors = { base: 9, cell: 165, board: 325, lens: 485, cone: 660, grille: 850 }, at = [-4300, 440], own = { 'base-ring': 34, 'cell-0': 10, 'cell-1': 10, bolt: 10, chip: 9, 'chip-2': 9, coil: 9, 'can-0': 9, 'can-1': 9, 'can-2': 9, 'can-3': 9, ribbon: 9, 'lens-star': 14, 'lens-tip': 48, 'cone-ring': 16, 'cone-paper': 16, 'cone-dome': 28, 'grille-dot': 12 }
    const of = { base: ['base', 'base-ring'], cell: ['cell', 'cell-0', 'cell-1', 'bolt'], board: ['board', 'chip', 'chip-2', 'coil', 'can-0', 'can-1', 'can-2', 'can-3', 'ribbon'], lens: ['lens', 'lens-star', 'lens-tip'], cone: ['cone', 'cone-ring', 'cone-paper', 'cone-dome'], grille: ['grille', 'grille-dot'] }
    // 3D stands what is drawn later on what is drawn before: the screw is drawn a length at a time, between the parts
    const screw = [['base', 53, 165], ['cell', 175, 325], ['board', 354, 485], ['lens', 559, 660], ['cone', 718, 850]], aside = { 'cell-0': -24, 'cell-1': 24 }
    w.path('up-foot', circ(...at, 160), { fill: DARK, t: 9, b: 0, as: 'rubber foot', form: 'slab' })
    for (const [floor, ids] of Object.entries(of)) {
      for (const id of ids) w.again(id, 'up-' + id, at[0] - spots[floor][0] + (aside[id] || 0), at[1] - spots[floor][1], floors[floor] + (own[id] || 0), id === 'base' ? 'slab' : id === 'grille' ? 'lies' : null)
      for (const [, from, to] of screw.filter(([one]) => one === floor)) w.path('up-screw-' + floor, poly(ngon(...at, 17, 6)), { fill: BRASS, t: to - from, b: from, as: 'long screw', form: 'slab metal' })
    } }
const all = ['l1', 'l2', 'l3', 'l4', 'l5', 'l6', 'cost*', 'claim']
  // the whole speaker from above, as it is sold
  { const [x, y] = [-2300, 440]; w.path('closed', circ(x, y, 300), { fill: OX, t: 150, as: 'speaker' }); w.path('closed-band', circ(x, y, 278), { fill: BRASS, t: 6, b: 150, as: 'brass ring' }); w.art('closed-face', x - 264, y - 264, 528, 528, `<path d="${circ(264, 264, 262)}${combs(264, 264, 1.66)}" fill="${IVORY}"/>`, { t: 14, b: 156 }); w.path('closed-dot', circ(x, y, 36), { fill: RED, t: 12, b: 164, as: 'button', form: 'dome glossy' }) }
  // the battery out of its tray, for the step that says it comes out by hand
  w.again('cell-0', 'out-0', -6, -34, 170); w.again('cell-1', 'out-1', 18, -34, 170)
  const parts = ['grille*', 'cone*', 'lens*', 'board', 'chip*', 'coil', 'can-*', 'ribbon', 'cell*', 'bolt', 'base*', 'foot-*', 'screw'], names = ['l1', 'l2', 'l3', 'l4', 'l5', 'l6'], whole = ['closed*'], price = ['cost-*']
  const top = ['closed'], table = ['grille', 'lens', 'board', 'base', 'l4']
  w.step('title', { see: top, side: 'r', layout: 'title', only: whole, hide: [...parts, ...names, ...price], say: { kicker: 'Lull Audio · spring', words: 'Murmur\nOne', size: 0.24 }, ms: 4200 })
  w.step('parts', { see: table, side: 'l', only: parts, hide: [...whole, ...price], say: { words: 'Six parts.\nNothing\nglued.', size: 0.125 } })
  w.step('tower', { see: ['up-base'], side: 'r', only: ['up-*'], hide: [...parts, ...whole, ...names, ...price], lift: { move: 'stand', turn: -24, tilt: 58, lens: 0.35, look: 'day' }, hold: ['up-foot', 'up-grille'], say: { words: 'It stacks like\na sandwich', size: 0.115 }, ms: 6500 })
  w.step('holes', { see: ['up-base'], side: 'l', only: ['up-*'], hide: [...parts, ...whole, ...names, ...price], lift: { move: 'stand', turn: 20, tilt: 52, lens: 0.35, look: 'day' }, hold: ['up-foot', 'up-grille'], say: { words: '54 holes.\nNo dust cover.', size: 0.11 } })
  w.step('battery', { see: table, side: 'b', only: [...parts, 'out-*'], hide: [...whole, ...names, ...price, 'cell-*', 'grille*', 'cone*', 'lens*', 'board', 'chip*', 'coil', 'can-*', 'ribbon'], lift: { turn: 16, tilt: 44, lens: 0.7, look: 'day' }, lit: ['cell*', 'bolt', 'out-*'], hold: ['cell', 'out-*'], dim: 0.35, say: { words: 'The battery comes\nout by hand', size: 0.1 } })
  w.step('cost', { see: price, side: 'r', only: price, layout: 'bigNumber', hide: [...whole, ...parts, ...names], lift: { turn: -16, tilt: 42, lens: 0.55, look: 'day' }, lit: price, hold: price, say: { kicker: 'What one costs to make', words: 'The board\nis 41% of it', size: 0.105 } })
  w.step('sale', { see: top, side: 'l', layout: 'finale', only: whole, hide: [...parts, ...names, ...price], say: { words: 'On sale\nMarch 3', note: 'Murmur One and Lull Audio are invented.', size: 0.19 } })
  return w
}
