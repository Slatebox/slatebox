// "47 minutes": an incident review for people who do not read architecture diagrams. Flat, four teams each have a
// diagram and each looks healthy; in 3D they are the floors of one building, and the camera goes down it along the one red
// line that runs from a valve on the roof to checkout. At the end time is a ruler, so it is flat again. The company,
// times and valve are invented; ASHRAE recommends 18 to 27 degrees at a server's inlet, so 41 is far over.
import { talk } from './kit.mjs'
import { along, band, cap, circ, gear, hole, ngon, petals, poly, rect, smooth, starPts } from './shapes.mjs'

const G = '#0A0F14', STEEL = '#33495A', MID = '#55758A', ICE = '#7FD6E8', RED = '#FF4B3A', AMB = '#FFB43A', FOG = '#CFE3EA', OK = '#39C49A'

export function outage() {
  const w = talk({ name: 'outage', title: '47 minutes', summary: 'An incident review: four diagrams, stacked, and the one line that runs through them.', ground: G, ink: FOG, font: 'IBM Plex Mono', form: 'slab', kickerColor: '#FF8D80' })
  // four floors, each with its own outline, laid out like sheets of a drawing; a name's note is as tall as the canvas
  // makes it when a copy is opened, or it would reach over the edge of its floor and stay on the ground
  const names = [], floor = (id, d, name, x, y, fill = '#22384A') => { w.path('floor-' + id, d, { fill, t: 8, as: 'floor plate' }); names.push(() => w.text('floor-name-' + id, x, y - 36, 440, 96, name, { size: 64, weight: 700, color: '#8FB0BF', kind: 'flat', ax: 'left', b: 9 })) }
  floor('roof', poly([[40, 40], [770, 40], [770, 400], [690, 480], [40, 480]]), 'ROOF', 62, 428)
  floor('hall', poly([[840, 40], [1500, 40], [1560, 100], [1560, 480], [840, 480]]), 'HALL 2', 862, 428)
  floor('rack', poly([[840, 560], [1510, 560], [1570, 620], [1570, 1000], [840, 1000]]), 'ROW C', 862, 948)
  floor('app', smooth([[60, 570], [400, 556], [740, 576], [768, 780], [730, 990], [400, 1002], [60, 986], [34, 780]]), 'SOFTWARE', 96, 916)
  // all four floors before anything that stands on them: a floor that came later lay over the lines between its shapes
  names.forEach((write) => write())
  // when it reached each floor, large enough to be read from where the camera stops
  for (const [id, x, y, words, color] of [['roof', 420, 330, '13:40', '#FFFFFF'], ['hall', 1226, 330, '13:51', '#FFFFFF'], ['app', 440, 838, '14:02', '#FFFFFF']]) w.text(`at-${id}`, x, y, 260, 136, words, { size: 80, weight: 700, color, kind: 'flat', ax: 'left', b: 9 })
  // roof: chillers with fans, pipes, and the valve
  for (let i = 0; i < 3; i++) { const x = 160 + i * 190, y = 150, off = i === 1; w.shape('chiller-' + i, 'octagon', x - 78, y - 78, 156, 156, { fill: STEEL, t: 46 }); w.path('fan-ring-' + i, circ(x, y, 60) + hole(x, y, 50), { fill: MID, t: 12, b: 54, as: 'ring' }); w.path('fan-' + i, petals(x, y, 46, 5, .25, .62, i * 20), { fill: off ? '#5B4A48' : ICE, t: 8, b: 54, as: 'fan blades' }); }
  w.path('pipe-a', poly([[150, 232], [170, 232], [170, 280], [340, 280], [340, 232], [360, 232], [360, 280], [530, 280], [530, 232], [550, 232], [550, 300], [150, 300]]), { fill: MID, t: 20, as: 'pipe' })
  w.path('valve', poly([[606, 246], [652, 276], [698, 246], [698, 326], [652, 296], [606, 326]]), { fill: RED, t: 34, as: 'valve (bow tie)' }); w.path('valve-wheel', gear(652, 286, 27, 8, .3), { fill: '#FFD2CB', t: 12, b: 42, as: 'gear' })
  w.text('valve-t', 612, 150, 140, 68, 'V-204', { size: 38, weight: 700, color: '#FF8D80', kind: 'flat', b: 9 })
  // hall: rows of racks, coolers, one warm row
  for (let r = 0; r < 4; r++) for (let i = 0; i < 7; i++) { const hot = r === 2, x = 1070 + i * 66, y = 74 + r * 74; w.path(`rk-${r}-${i}`, poly(rect(x, y, 50, 36)), { fill: hot ? ['#8C5A2B', '#C9762D', RED, RED, RED, '#C9762D', '#8C5A2B'][i] : STEEL, t: hot ? 88 : 62, as: 'rack' }); }
  for (let i = 0; i < 2; i++) { w.shape('crah-' + i, 'trapezium', 880, 70 + i * 160, 116, 84, { fill: i ? '#6A3B37' : OK, t: 56 }); w.path('snow-' + i, poly(starPts(938, 112 + i * 160, 24, 8, 6)), { fill: FOG, t: 7, b: 64, as: 'snowflake' }); }
  // row C: servers and the machine that shut itself off
  for (let i = 0; i < 8; i++) { const x = 880 + (i % 4) * 150, y = 590 + (i > 3) * 130, dead = i === 4 || i === 5; w.path('srv-' + i, poly([[x, y], [x + 126, y], [x + 126, y + 84], [x + 112, y + 98], [x, y + 98]]), { fill: dead ? '#5B1F1B' : STEEL, t: dead ? 14 : 38, as: 'server' }); w.path('led-' + i, circ(x + 22, y + 24, 10), { fill: dead ? RED : OK, t: 8, as: 'light' }); w.path('slot-' + i, poly(rect(x + 44, y + 16, 66, 12)) + poly(rect(x + 44, y + 40, 66, 12)) + poly(rect(x + 44, y + 64, 50, 12)), { fill: dead ? '#8C3A33' : MID, t: 6, as: 'slots' }); }
  w.shape('thermo', 'ellipse', 1484, 820, 70, 70, { fill: RED, t: 24 }); w.path('thermo-s', cap(1506, 640, 26, 200), { fill: '#FFD2CB', t: 16, as: 'thermometer' }); w.text('thermo-t', 1236, 848, 260, 136, '41 °C', { size: 80, weight: 700, color: '#FFB3A8', kind: 'flat', b: 9 })
  // software: hexagons, a drum, a shield, a queue
  const dr = (id, x, y, fill) => { for (let i = 0; i < 3; i++) w.shape(`${id}-${i}`, 'ellipse', x, y, 128, 92, { fill: i === 2 ? fill : i ? '#1B2A35' : fill, t: i === 1 ? 6 : 26, b: 8 + [0, 26, 32][i] }); }
  dr('db', 600, 640, '#7A2620'); w.text('db-t', 600, 664, 128, 44, 'Orders', { size: 28, weight: 700, color: '#FFD2CB', kind: 'flat', b: 67 })
  const hx = (id, x, y, r, fill, t, words, color = FOG) => w.path(id, poly(ngon(x, y, r, 6, 0)), { fill, t, text: words, size: r > 90 ? 32 : 27, weight: 700, color, as: 'hexagon' })
  hx('checkout', 420, 680, 98, RED, 52, 'Checkout', '#FFFFFF'); hx('search', 150, 660, 66, STEEL, 34, 'Search'); hx('ship', 650, 820, 60, STEEL, 34, 'Ship')
  w.path('queue', poly([[330, 790], [536, 790], [536, 870], [330, 870], [296, 830]]), { fill: AMB, t: 30, text: 'Queue 9,140', size: 29, weight: 700, color: '#2B1B00', as: 'tag' })
  w.path('shield', 'M200 770L246 784V822C246 852 224 868 200 876C176 868 154 852 154 822V784Z', { fill: MID, t: 26, as: 'shield' })
  // the chain
  w.link('valve', 'crah-1', { color: RED, width: 6 }); w.link('crah-1', 'rk-2-3', { color: RED, width: 6 }); w.link('rk-2-3', 'srv-5', { color: RED, width: 6 }); w.link('srv-5', 'db-2', { color: RED, width: 6 }); w.link('db-2', 'checkout', { color: RED, width: 6 }); w.link('checkout', 'queue', { color: AMB, width: 5 })
  // what happened when, for the last step: the title's ring pulled straight, a tick for every minute from 13:40, the 47 red
  const clock = (x) => 90 + x * 20, mark = (m) => poly(rect(clock(m) - 5, 1712, 10, 150))
  { const down = (m) => m >= 22 && m < 69, some = (red) => Array.from({ length: 75 }, (_, m) => (down(m) === red ? mark(m) : '')).join(''); w.strip('time-line', some(false), { fill: MID, t: 12, as: 'minutes' }); w.strip('time-down', some(true), { fill: RED, t: 26, as: 'the 47 minutes' }) }
  for (const [id, at, words] of [['a', 0, '13:40'], ['b', 11, '13:51'], ['c', 22, '14:02'], ['d', 69, '14:49']]) { w.path(`time-pin-${id}`, poly(ngon(clock(at), 1666, 24, 6)), { fill: at === 69 ? OK : at === 22 ? RED : FOG, t: 36, as: 'pin' }); w.text(`time-at-${id}`, clock(at) - 106, 1560, 212, 74, words, { size: 62, weight: 700 }) }
  for (const [id, at, words] of [['a', 0, 'Valve\nsticks'], ['b', 11, 'Hall 2\nwarms'], ['c', 22, 'Checkout\nstops'], ['d', 69, 'Checkout\nis back']]) w.text(`time-what-${id}`, clock(at) - 170, id === 'b' ? 2070 : 1880, 340, 200, words, { size: 60, color: '#A9C6D3' })
  // heat over the row that shut itself down
  for (let i = 0; i < 4; i++) w.path(`heat-${i}`, band(along([0, 1, 2, 3, 4, 5].map((k) => [884 + k * 56 + i * 8, 770 - i * 26 + (k % 2 ? -13 : 13)]), 6), 15 - i * 2.5), { fill: ['#FF5B3A', '#FF7A45', '#FF9A5A', '#FFBE8A'][i], opacity: 0.85 - i * 0.16, t: 5, b: 48 + i * 34, as: 'heat', form: 'glow' })
  const times = ['time-*'], heat = ['heat-*']
  // the hour as a clock: 60 minutes, 47 of them red. It lies beside the software, so the flight there never crosses an empty slate
  const tick = (m) => { const t = ((m * 6 - 90) * Math.PI) / 180, [c, s] = [Math.cos(t), Math.sin(t)]; return poly([[-9, 330], [9, 330], [9, 440], [-9, 440]].map(([a, b]) => [460 + b * c - a * s, 460 + b * s + a * c])) }
  w.art('hour', -1160, 740, 920, 920, `<path d="${Array.from({ length: 60 }, (_, m) => (m >= 2 && m < 49 ? '' : tick(m))).join('')}" fill="${MID}"/><path d="${Array.from({ length: 47 }, (_, m) => tick(m + 2)).join('')}" fill="${RED}"/>`, { t: 30 })
  // one building: the four floors stay apart in the air from the rise to the end, and the camera goes down between them
  const floors = ['floor-roof', 'floor-hall', 'floor-rack', 'floor-app'], away = [...times, 'hour', 'valve-t'], apart = 0.65
  const roof = ['floor-roof', 'floor-name-roof', 'chiller-*', 'fan-*', 'pipe-a', 'valve*', 'at-roof'], hall = ['floor-hall', 'floor-name-hall', 'rk-*', 'crah-*', 'snow-*', 'at-hall'], app = ['floor-app', 'floor-name-app', 'at-app', 'db*', 'checkout*', 'queue', 'search*', 'ship*', 'shield'], rack = ['floor-rack', 'floor-name-rack', 'srv-*', 'led-*', 'slot-*', 'thermo*']
  const line = ['valve', 'valve-wheel', 'crah-1', 'snow-1', 'rk-2-*', 'srv-5', 'led-5', 'slot-5', 'db*', 'checkout', 'queue']
  const down = (id, { turn, tilt, lens, look = 'night', move = 'follow', spread = apart, ...step }) => w.step(id, { see: floors, cover: 1.25, lift: { move, turn, tilt, lens, spread, look }, ...step })
  w.step('title', { see: ['hour'], alone: ['hour'], side: 'l', layout: 'title', say: { kicker: 'Halyard Freight · an invented incident', words: '47\nminutes', size: 0.21 }, ms: 3000 })
  w.step('code', { see: ['floor-app'], side: 'b', along: 'middle', cover: 1.02, hide: [...away, ...roof, ...hall, ...rack, 'search', 'ship'], lit: ['db*', 'checkout', 'queue', 'floor-app', 'floor-name-app', 'at-app'], dim: 0.4, say: { words: 'Checkout stops.\nThe code is fine.', size: 0.085 }, ms: 2900 })
  w.step('four', { see: floors, side: 't', along: 'end', cover: 1.02, hide: [...away, 'db-t', 'search', 'ship', 'queue', 'checkout', 'shield'], say: { words: 'Four teams, four diagrams', size: 0.075 }, ms: 2800 })
  down('stack', { move: 'layers', turn: -20, tilt: 40, lens: 0.5, look: 'drafting', side: 'r', along: 'start', hide: [...away, 'floor-name-roof', 'floor-name-hall', 'floor-name-rack'], hold: floors, say: { words: 'One\nbuilding', size: 0.115 }, ms: 3400 })
  down('valve', { spread: 0.3, turn: 24, tilt: 42, lens: 0.6, side: 'r', along: 'end', only: ['valve-t'], hide: [...times, 'hour', 'floor-hall', 'floor-name-hall', 'rk-*', 'at-hall', ...rack, ...app], lit: ['valve*', 'pipe-a', 'floor-roof', 'floor-name-roof', 'at-roof', 'crah-1', 'snow-1'], hold: ['floor-roof', 'crah-1'], dim: 0.4, say: { words: 'V-204 sticks.\nNo alarm', size: 0.085 }, ms: 3300 })
  down('hall', { spread: 0.3, turn: -22, tilt: 44, lens: 0.35, side: 'l', along: 'start', hide: [...away, 'floor-roof', 'floor-name-roof', 'chiller-*', 'fan-*', 'pipe-a', 'at-roof', ...rack, ...app], lit: ['valve', 'crah-1', 'snow-1', 'rk-2-*', 'floor-hall', 'floor-name-hall', 'at-hall'], hold: ['floor-hall', 'valve'], dim: 0.35, say: { words: 'Hall 2\nwarms', size: 0.1 }, ms: 3200 })
  down('hot', { spread: 0.3, turn: 22, tilt: 45, lens: 0.45, side: 'l', along: 'middle', only: heat, hide: [...away, ...roof, ...hall, ...app], lit: ['srv-4', 'srv-5', 'led-4', 'led-5', 'slot-4', 'slot-5', 'thermo*', 'heat-*', 'floor-rack', 'floor-name-rack'], hold: ['floor-rack'], dim: 0.3, say: { words: 'The servers\nshut down to\nsave themselves', size: 0.075 }, ms: 3600 })
  down('shop', { spread: 0.3, turn: -18, tilt: 40, lens: 0.8, side: 'b', along: 'end', hide: [...away, ...roof, ...hall, 'floor-rack', 'floor-name-rack', 'srv-0', 'srv-1', 'srv-2', 'srv-3', 'srv-4', 'srv-6', 'srv-7', 'led-*', 'slot-*', 'thermo*'], lit: ['srv-5', 'db*', 'checkout', 'queue', 'floor-app', 'at-app'], hold: ['floor-app'], dim: 0.35, say: { words: 'And checkout\nstops', size: 0.1 }, ms: 3300 })
  down('all', { move: 'layers', turn: 24, tilt: 45, lens: 0.5, side: 'r', along: 'middle', hide: [...away, 'floor-name-roof', 'floor-name-hall', 'floor-name-rack'], lit: [...line, 'at-*', ...floors], hold: floors, dim: 0.35, say: { words: 'One line,\ntop to bottom', size: 0.08 }, ms: 3200 })
  w.step('fix', { see: times, alone: times, side: 'b', layout: 'finale', say: { words: 'An alarm by Friday,\na second loop by May', note: 'Invented.', noteSize: 0.036, size: 0.08 }, ms: 5000 })
  return w
}
