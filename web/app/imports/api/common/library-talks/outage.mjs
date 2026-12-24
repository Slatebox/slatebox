// "47 minutes": an incident review for people who do not read architecture diagrams. Flat, four teams each have a
// diagram and each looks healthy; stacked in 3D, one red line runs from a valve on the roof to checkout. The company,
// times and valve are invented; ASHRAE recommends 18 to 27 degrees at a server's inlet, so 41 is far over.
import { talk } from './kit.mjs'
import { along, band, cap, circ, gear, hole, ngon, petals, poly, rect, smooth, starPts } from './shapes.mjs'

const G = '#0A0F14', STEEL = '#24333F', MID = '#3C5464', ICE = '#7FD6E8', RED = '#FF4B3A', AMB = '#FFB43A', FOG = '#CFE3EA', OK = '#39C49A'

export function outage() {
  const w = talk({ name: 'outage', title: '47 minutes', summary: 'An incident review: four diagrams, stacked, and the one line that runs through them.', ground: G, ink: FOG, font: 'IBM Plex Mono', form: 'slab', kickerColor: '#FF8D80' })
  // four floors, each with its own outline, laid out like sheets of a drawing; a name's note is as tall as the canvas
  // makes it when a copy is opened, or it would reach over the edge of its floor and stay on the ground
  const floor = (id, d, name, x, y, fill = '#1B2A36') => { w.path('floor-' + id, d, { fill, t: 8, as: 'floor plate' }); w.text('floor-name-' + id, x, y - 13, 300, 56, name, { size: 30, weight: 700, color: '#8FB0BF', kind: 'flat', ax: 'left', b: 9 }); }
  floor('roof', poly([[40, 40], [770, 40], [770, 330], [650, 330], [650, 400], [40, 400]]), 'ROOF', 58, 354)
  floor('hall', poly([[840, 46], [1500, 46], [1560, 110], [1560, 406], [840, 406]]), 'HALL 2', 858, 360)
  floor('rack', poly([[840, 470], [1520, 470], [1570, 520], [1570, 840], [840, 840]]), 'ROW C', 858, 794)
  floor('app', smooth([[60, 480], [400, 466], [740, 486], [766, 660], [730, 836], [400, 846], [60, 832], [36, 660]]), 'SOFTWARE', 92, 784)
  // roof: chillers with fans, pipes, and the valve
  for (let i = 0; i < 3; i++) { const x = 160 + i * 190, y = 150, off = i === 1; w.shape('chiller-' + i, 'octagon', x - 78, y - 78, 156, 156, { fill: STEEL, t: 46 }); w.path('fan-ring-' + i, circ(x, y, 60) + hole(x, y, 50), { fill: MID, t: 12, b: 54, as: 'ring' }); w.path('fan-' + i, petals(x, y, 46, 5, .25, .62, i * 20), { fill: off ? '#5B4A48' : ICE, t: 8, b: 54, as: 'fan blades' }); }
  w.path('pipe-a', poly([[150, 232], [170, 232], [170, 280], [340, 280], [340, 232], [360, 232], [360, 280], [530, 280], [530, 232], [550, 232], [550, 300], [150, 300]]), { fill: MID, t: 20, as: 'pipe' })
  w.path('valve', poly([[606, 246], [652, 276], [698, 246], [698, 326], [652, 296], [606, 326]]), { fill: RED, t: 34, as: 'valve (bow tie)' }); w.path('valve-wheel', gear(652, 286, 27, 8, .3), { fill: '#FFD2CB', t: 12, b: 42, as: 'gear' })
  w.text('valve-t', 420, 320, 180, 30, 'V-204 stuck', { size: 21, weight: 700, color: '#FF8D80', kind: 'flat', b: 9 })
  // hall: rows of racks, coolers, one warm row
  for (let r = 0; r < 4; r++) for (let i = 0; i < 7; i++) { const hot = r === 2, x = 1070 + i * 66, y = 74 + r * 74; w.path(`rk-${r}-${i}`, poly(rect(x, y, 50, 36)), { fill: hot ? ['#8C5A2B', '#C9762D', RED, RED, RED, '#C9762D', '#8C5A2B'][i] : STEEL, t: hot ? 88 : 62, as: 'rack' }); }
  for (let i = 0; i < 2; i++) { w.shape('crah-' + i, 'trapezium', 880, 70 + i * 160, 116, 84, { fill: i ? '#6A3B37' : OK, t: 56 }); w.path('snow-' + i, poly(starPts(938, 112 + i * 160, 24, 8, 6)), { fill: FOG, t: 7, b: 64, as: 'snowflake' }); }
  // row C: servers and the machine that shut itself off
  for (let i = 0; i < 8; i++) { const x = 880 + (i % 4) * 150, y = 510 + (i > 3) * 130, dead = i === 4 || i === 5; w.path('srv-' + i, poly([[x, y], [x + 126, y], [x + 126, y + 84], [x + 112, y + 98], [x, y + 98]]), { fill: dead ? '#5B1F1B' : STEEL, t: dead ? 14 : 38, as: 'server' }); w.path('led-' + i, circ(x + 22, y + 24, 10), { fill: dead ? RED : OK, t: 8, as: 'light' }); w.path('slot-' + i, poly(rect(x + 44, y + 16, 66, 12)) + poly(rect(x + 44, y + 40, 66, 12)) + poly(rect(x + 44, y + 64, 50, 12)), { fill: dead ? '#8C3A33' : MID, t: 6, as: 'slots' }); }
  w.shape('thermo', 'ellipse', 1488, 700, 62, 62, { fill: RED, t: 24 }); w.path('thermo-s', cap(1507, 570, 24, 150), { fill: '#FFD2CB', t: 16, as: 'thermometer' }); w.text('thermo-t', 1346, 728, 130, 40, '41 °C', { size: 34, weight: 700, color: '#FFB3A8', kind: 'flat', b: 9 })
  // software: hexagons, a drum, a shield, a queue
  const dr = (id, x, y, fill) => { for (let i = 0; i < 3; i++) w.shape(`${id}-${i}`, 'ellipse', x, y, 128, 92, { fill: i === 2 ? fill : i ? '#1B2A35' : fill, t: i === 1 ? 6 : 26, b: 8 + [0, 26, 32][i] }); }
  dr('db', 600, 560, '#7A2620'); w.text('db-t', 600, 592, 128, 30, 'Orders', { size: 21, weight: 700, color: '#FFD2CB', kind: 'flat', b: 67 })
  const hx = (id, x, y, r, fill, t, words, color = FOG) => w.path(id, poly(ngon(x, y, r, 6, 0)), { fill, t, text: words, size: 20, weight: 700, color, as: 'hexagon' })
  hx('checkout', 420, 590, 92, RED, 52, 'Checkout', '#FFFFFF'); hx('search', 150, 570, 62, STEEL, 34, 'Search'); hx('ship', 600, 756, 60, STEEL, 34, 'Ship')
  w.path('queue', poly([[340, 704], [520, 704], [520, 788], [340, 788], [306, 746]]), { fill: AMB, t: 30, text: 'Queue 9,140', size: 20, weight: 700, color: '#2B1B00', as: 'tag' })
  w.path('shield', 'M200 676L246 690V728C246 758 224 774 200 782C176 774 154 758 154 728V690Z', { fill: MID, t: 26, as: 'shield' })
  // the chain
  w.link('valve', 'crah-1', { color: RED, width: 6 }); w.link('crah-1', 'rk-2-3', { color: RED, width: 6 }); w.link('rk-2-3', 'srv-5', { color: RED, width: 6 }); w.link('srv-5', 'db-2', { color: RED, width: 6 }); w.link('db-2', 'checkout', { color: RED, width: 6 }); w.link('checkout', 'queue', { color: AMB, width: 5 })
  // what happened when, for the last step: the title's ring pulled straight, a tick for every minute from 13:40, the 47 red
  const clock = (x) => 90 + x * 20, mark = (m) => poly(rect(clock(m) - 5, 1752, 10, 124))
  { const down = (m) => m >= 22 && m < 69, some = (red) => Array.from({ length: 75 }, (_, m) => (down(m) === red ? mark(m) : '')).join(''); w.strip('time-line', some(false), { fill: MID, t: 12, as: 'minutes' }); w.strip('time-down', some(true), { fill: RED, t: 26, as: 'the 47 minutes' }) }
  for (const [id, at, words] of [['a', 0, '13:40'], ['b', 11, '13:51'], ['c', 22, '14:02'], ['d', 69, '14:49']]) { w.path(`time-pin-${id}`, poly(ngon(clock(at), 1716, 20, 6)), { fill: at === 69 ? OK : at === 22 ? RED : FOG, t: 36, as: 'pin' }); w.text(`time-at-${id}`, clock(at) - 90, 1632, 180, 54, words, { size: 42, weight: 700 }) }
  for (const [id, at, words] of [['a', 0, 'Valve\nsticks'], ['b', 11, 'Hall 2\nwarms'], ['c', 22, 'Checkout\nstops'], ['d', 69, 'Checkout\nis back']]) w.text(`time-what-${id}`, clock(at) - 100, 1894, 200, 100, words, { size: 34, color: '#8FB0BF' })
  // heat over the row that shut itself down
  for (let i = 0; i < 4; i++) w.path(`heat-${i}`, band(along([0, 1, 2, 3, 4, 5].map((k) => [884 + k * 56 + i * 8, 690 - i * 26 + (k % 2 ? -13 : 13)]), 6), 15 - i * 2.5), { fill: ['#FF5B3A', '#FF7A45', '#FF9A5A', '#FFBE8A'][i], opacity: 0.85 - i * 0.16, t: 5, b: 48 + i * 34, as: 'heat', form: 'glow' })
  const path = ['valve*', 'crah-1', 'snow-1', 'rk-2-*', 'srv-5', 'led-5', 'slot-5', 'db*', 'checkout', 'queue', 'floor-*', 'thermo*'], times = ['time-*'], heat = ['heat-*']
  // the hour as a clock: 60 minutes, 47 of them red
  const tick = (m) => { const t = ((m * 6 - 90) * Math.PI) / 180, [c, s] = [Math.cos(t), Math.sin(t)]; return poly([[-9, 330], [9, 330], [9, 440], [-9, 440]].map(([a, b]) => [460 + b * c - a * s, 460 + b * s + a * c])) }
  w.art('hour', -3400, 40, 920, 920, `<path d="${Array.from({ length: 60 }, (_, m) => (m >= 2 && m < 49 ? '' : tick(m))).join('')}" fill="${MID}"/><path d="${Array.from({ length: 47 }, (_, m) => tick(m + 2)).join('')}" fill="${RED}"/>`, { t: 30 })
  const software = ['floor-app', 'floor-name-app', 'search', 'ship', 'shield', 'checkout', 'queue', 'db*']
  const floors = ['floor-*']
  w.step('title', { see: ['hour'], alone: ['hour'], side: 'l', layout: 'title', say: { kicker: 'Halyard Freight · incident review', words: '47\nminutes', size: 0.21 }, ms: 4200 })
  w.step('code', { see: ['floor-app'], side: 'l', tall: 'b', cover: 1.2, hide: [...times, 'hour', 'floor-name-hall', 'floor-name-rack'], lit: ['db*', 'checkout', 'queue', 'floor-app', 'floor-name-app'], dim: 0.3, say: { kicker: '14:02', words: 'Checkout stops.\nThe code is fine.', size: 0.09 } })
  w.step('four', { see: floors, side: 't', cover: 1.08, hide: [...times, 'hour'], say: { words: 'Four teams, four diagrams', size: 0.08 } })
  w.step('stack', { see: floors, side: 'r', cover: 1.3, hide: [...times, 'hour'], lift: { move: 'layers', turn: -18, tilt: 45, lens: 0.5, spread: 0.2, look: 'night' }, lit: [...path, 'chiller-*'], hold: ['chiller-*', 'valve', 'rk-2-*', 'srv-5', 'thermo*', 'checkout', 'queue'], dim: 0.85, say: { words: 'One valve on\nthe roof took\nout checkout', size: 0.084 }, ms: 7000 })
  w.step('hot', { see: floors, side: 'b', along: 'end', cover: 1.4, only: heat, hide: [...times, 'hour', 'rk-*', 'crah-*', 'snow-*', 'floor-hall', 'floor-name-hall', 'checkout', 'queue'], lift: { turn: 14, tilt: 42, lens: 0.8, look: 'night' }, lit: ['srv-*', 'led-*', 'slot-*', 'thermo*', 'heat-*', 'floor-rack', 'floor-name-rack'], hold: ['srv-*', 'thermo*', 'floor-rack'], dim: 0.3, say: { kicker: 'Row C, 41 °C', words: 'The servers shut down\nto save themselves', size: 0.09 } })
  w.step('valve', { see: floors, side: 't', along: 'end', out: 0.24, cover: 2.2, hide: [...times, 'hour', 'thermo*', 'floor-name-rack', 'floor-name-roof', ...software], lift: { turn: -14, tilt: 40, lens: 0.85, look: 'night' }, lit: ['valve*', 'pipe-a', 'chiller-*', 'fan-*', 'floor-roof'], hold: ['valve*', 'chiller-2', 'crah-1'], dim: 0.3, say: { words: 'V-204 had no alarm', size: 0.12 } })
  w.step('fix', { see: times, alone: times, side: 'b', layout: 'finale', say: { words: 'An alarm by Friday.\nA second loop by May.', note: 'Halyard Freight and this incident are invented.', size: 0.11 } })
  return w
}
