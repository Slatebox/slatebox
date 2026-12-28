// "Murmur One": a launch, or the design review the week before. Flat it is six parts in two rows; in 3D they come
// together into one tower that a single screw holds, and the camera goes down it part by part. The price is flat again: a
// number is read, not looked around. The grille has the 54 holes its caption counts (combs below).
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

/** Where the tower stands, right beside the parts laid out. */
const TOWER = [1960, 440]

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
  const label = (id, key, title) => w.text(id, spots[key][0] - 170, spots[key][1] + 160, 340, 56, title, { size: 42, weight: 'bold', kind: 'flat', b: 0 })
  label('l1', 'grille', 'Grille'); label('l2', 'cone', 'Driver'); label('l3', 'lens', 'Sound lens'); label('l4', 'board', 'Board'); label('l5', 'cell', 'Battery'); label('l6', 'base', 'Base')
  // what a unit costs, a bar for each part: a price is a number, so it stays flat
  const cost = [[41, PCB, 'Board', IVORY], [22, RED, 'Driver', IVORY], [20, BRASS, 'The rest', INK], [17, OX, 'Battery', IVORY]]
  for (const [i, [pct, fill, name, color]] of cost.entries()) {
    const y = 1130 + i * 158
    w.path('cost-' + i, cap(260, y, pct * 21, 126), { fill, t: 14, as: 'bar' })
    w.text('cost-name-' + i, 312, y + 36, 250, 54, name, { size: 40, weight: 'bold', color, ax: 'left', b: 15 })
    w.text('cost-pct-' + i, 284 + pct * 21, y + 18, 230, 90, `${pct}%`, { size: i ? 62 : 84, weight: 'bold', ax: 'left' })
  }
  // the same parts as they sit in the speaker: one over the other with air between, on one long screw
  { const floors = { base: 9, cell: 165, board: 325, lens: 485, cone: 660, grille: 850 }, at = TOWER, own = { 'base-ring': 34, 'cell-0': 10, 'cell-1': 10, bolt: 10, chip: 9, 'chip-2': 9, coil: 9, 'can-0': 9, 'can-1': 9, 'can-2': 9, 'can-3': 9, ribbon: 9, 'lens-star': 14, 'lens-tip': 48, 'cone-ring': 16, 'cone-paper': 16, 'cone-dome': 28, 'grille-dot': 12 }
    const of = { base: ['base', 'base-ring'], cell: ['cell', 'cell-0', 'cell-1', 'bolt'], board: ['board', 'chip', 'chip-2', 'coil', 'can-0', 'can-1', 'can-2', 'can-3', 'ribbon'], lens: ['lens', 'lens-star', 'lens-tip'], cone: ['cone', 'cone-ring', 'cone-paper', 'cone-dome'], grille: ['grille', 'grille-dot'] }
    // 3D stands what is drawn later on what is drawn before: the screw is drawn a length at a time, between the parts
    const screw = [['base', 53, 165], ['cell', 175, 325], ['board', 354, 485], ['lens', 559, 660], ['cone', 718, 850]], aside = { 'cell-0': -24, 'cell-1': 24 }
    w.path('up-foot', circ(...at, 160), { fill: DARK, t: 9, b: 0, as: 'rubber foot', form: 'slab' })
    for (const [floor, ids] of Object.entries(of)) {
      // the two cells once more, over their tray: for the step that says they come out by hand. Flat, the parts above lie over them
      if (floor === 'board') for (const i of [0, 1]) w.again('cell-' + i, 'out-' + i, at[0] - spots.cell[0] + (i ? 40 : -40), at[1] - spots.cell[1], floors.cell + 170)
      for (const id of ids) w.again(id, 'up-' + id, at[0] - spots[floor][0] + (aside[id] || 0), at[1] - spots[floor][1], floors[floor] + (own[id] || 0), id === 'base' ? 'slab' : id === 'grille' ? 'lies' : null)
      for (const [, from, to] of screw.filter(([one]) => one === floor)) w.path('up-screw-' + floor, poly(ngon(...at, 17, 6)), { fill: BRASS, t: to - from, b: from, as: 'long screw', form: 'slab metal' })
    } }
  // what stands beside a part while the camera is at it, at the height of that part
  for (const [id, y, b, words, name] of [['driver', 330, 700, '22%', 'of the cost'], ['board', 488, 330, '41%', 'of the cost']]) {
    w.text('n-' + id, TOWER[0] + 172, y, id === 'board' ? 260 : 200, id === 'board' ? 116 : 90, words, { size: id === 'board' ? 112 : 84, weight: 'bold', kind: undefined, form: 'stands', ax: 'left', b: b + 22 })
    w.text('n-' + id + '-of', TOWER[0] + 178, y + (id === 'board' ? 112 : 88), 200, 36, words && name, { size: 28, weight: 'bold', kind: undefined, form: 'lies', ax: 'left', b: b })
  }
  // the whole speaker from above, as it is sold, beside the parts and over their price (its holes are outlines, not a drawing: they are there from the first frame)
  { const [x, y] = [-1150, 440]; w.path('closed', circ(x, y, 300), { fill: OX, t: 150, as: 'speaker' }); w.path('closed-band', circ(x, y, 278), { fill: BRASS, t: 6, b: 150, as: 'brass ring' }); w.path('closed-face', circ(x, y, 262), { fill: IVORY, t: 14, b: 156, as: 'grille' }); combs(x, y, 1.66).match(/M[^M]+/g).forEach((one, i, all) => { if (i % 18 === 0) w.path('closed-holes-' + i / 18, all.slice(i, i + 18).join(''), { fill: BRASS, t: 1, b: 170, as: 'holes' }) }); w.path('closed-dot', circ(x, y, 36), { fill: RED, t: 12, b: 164, as: 'button', form: 'dome glossy' }) }
  const parts = ['grille*', 'cone*', 'lens*', 'board', 'chip*', 'coil', 'can-*', 'ribbon', 'cell*', 'bolt', 'base*', 'foot-*', 'screw', 'l1', 'l2', 'l3', 'l4', 'l5', 'l6'], whole = ['closed*'], price = ['cost-*']
  const grille = ['up-grille*'], driver = ['up-cone*', 'up-screw-cone'], lens = ['up-lens*', 'up-screw-lens'], board = ['up-board', 'up-chip*', 'up-coil', 'up-can-*', 'up-ribbon', 'up-screw-board'], tray = ['up-cell', 'up-bolt', 'up-screw-cell'], cells = ['up-cell-0', 'up-cell-1'], base = ['up-base*', 'up-foot', 'up-screw-base']
  const tower = [...grille, ...driver, ...lens, ...board, ...tray, ...cells, ...base], at = ['up-base']
  // down the tower: each part alone, its words beside it
  const part = (id, shown, { lift, say, side, along, hold = shown, ms, lit, cover }) => w.step(id, { see: side === 'r' ? [...at, 'n-*'] : at, side, along, cover, only: shown, lift, hold, say, ms, ...(lit && { lit }) })
  w.step('title', { see: ['closed'], side: 'l', layout: 'title', only: whole, say: { kicker: 'Lull Audio · spring', words: 'Murmur\nOne', size: 0.24 }, ms: 3000 })
  w.step('parts', { see: ['grille', 'lens', 'board', 'base', 'l4'], side: 'l', only: parts, say: { words: 'Six parts.\nNothing\nglued.', size: 0.125 }, ms: 3300 })
  part('tower', tower, { side: 'r', along: 'middle', hold: ['up-foot', 'up-grille'], lift: { move: 'stand', turn: -24, tilt: 58, lens: 0.35, look: 'day' }, say: { words: 'It stacks like\na sandwich', size: 0.115 }, ms: 3500 })
  part('holes', [...grille, ...driver], { side: 'l', along: 'middle', lift: { turn: 10, tilt: 20, lens: 0.5, look: 'day' }, hold: ['up-grille'], say: { words: '54 holes', size: 0.17 }, ms: 3300 })
  part('driver', [...driver, 'n-driver*'], { hold: ['up-cone', 'n-driver', 'n-driver-of'], side: 'r', along: 'start', lift: { turn: 25, tilt: 44, lens: 0.35, look: 'day' }, say: { words: 'The driver', size: 0.13 }, ms: 3200 })
  part('board', [...board, 'n-board*'], { hold: ['up-board', 'n-board', 'n-board-of'], side: 'l', along: 'start', cover: 0.8, lift: { turn: -22, tilt: 30, lens: 0.6, look: 'day' }, say: { words: 'The board costs\nthe most', size: 0.09 }, ms: 3500 })
  part('battery', [...tray, 'out-*'], { side: 'r', along: 'end', lift: { turn: 22, tilt: 44, lens: 0.75, look: 'day' }, say: { words: 'The battery comes\nout by hand', size: 0.1 }, ms: 3400 })
  part('whole', tower, { side: 't', along: 'start', hold: ['up-foot', 'up-grille'], lift: { move: 'stand', turn: 22, tilt: 52, lens: 0.4, look: 'dusk' }, say: { words: 'One screw\nholds it all', size: 0.115 }, ms: 3200 })
  w.step('cost', { see: price, side: 'l', out: 0.02, only: price, layout: 'bigNumber', say: { kicker: 'What one costs to make', words: '$38', note: 'The board is the largest part of it.', noteSize: 0.036, size: 0.26 }, ms: 3600 })
  w.step('sale', { see: ['closed'], side: 'b', along: 'middle', cover: 1.1, layout: 'finale', only: whole, say: { words: 'On sale\nMarch 3', note: 'Murmur One and Lull Audio are invented.', size: 0.105 }, ms: 4600 })
  return w
}
