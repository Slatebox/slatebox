// "Lantern Field, Saturday": the crew's briefing at four in the afternoon. Flat it is a map of a park; in 3D each
// hexagon (25 square meters) is as tall as the people standing on it, and two hours of the night are two skylines.
// Keith Still gives 5 people a square meter as the most for a standing crowd, and over 4 as a risk once people move.
// The event and its counts are invented: a story, not a safety plan (said on the slate).
import { talk } from './kit.mjs'
import { along, band, cap, circ, gear, hole, holePoly, ngon, poly, rot, smooth, starPts } from './shapes.mjs'

const N = '#160E3D', LAWN = '#231A5C', YEL = '#FFD23F', MAG = '#FF3D9A', MINT = '#4DF0C0', CREAM = '#FFF3D6', ORG = '#FF8A3D', VIO = '#8C6BFF'

export function festival() {
  const w = talk({ name: 'festival', title: 'Lantern Field, Saturday', summary: 'A crew briefing: a park map whose crowd stands up, hour by hour.', ground: N, ink: CREAM, font: 'Manrope', titleFont: 'Abril Fatface', titleWeight: 400, kickerColor: YEL })
  w.path('field', smooth([[80, 160], [420, 60], [900, 70], [1400, 60], [1560, 260], [1530, 620], [1300, 830], [820, 860], [300, 820], [70, 560]]), { fill: LAWN, t: 8, as: 'field' })
  w.path('walk', band(along([[180, 720], [420, 600], [700, 560], [980, 590], [1240, 520], [1450, 600]], 10), 54), { fill: '#35297D', t: 3, as: 'path' }); w.path('walk-2', band(along([[720, 560], [700, 420], [760, 330]], 10), 46), { fill: '#35297D', t: 3 })
  // the main stage: a deck, a fan-shaped roof, towers, a screen of light
  w.path('deck', poly([[560, 110], [960, 110], [1000, 220], [520, 220]]), { fill: '#3B2A8C', t: 30, as: 'trapezoid' })
  { const pts = []; for (let i = 0; i <= 16; i++) { const t = Math.PI + i * Math.PI / 16; pts.push([760 + 215 * Math.cos(t), 190 + 128 * Math.sin(t)]); } for (let i = 16; i >= 0; i--) { const t = Math.PI + i * Math.PI / 16; pts.push([760 + 165 * Math.cos(t), 190 + 88 * Math.sin(t)]); } w.path('arch', poly(pts), { fill: MAG, t: 130, b: 8, as: 'arch' }); }
  w.path('sun', poly(starPts(760, 176, 54, 34, 12)), { fill: YEL, t: 26, b: 38, as: 'sunburst' }); for (const [i, x] of [[0, 520], [1, 1000]]) { w.path('tower-' + i, poly(ngon(x, 260, 28, 6)), { fill: VIO, t: 190, as: 'hexagon', form: 'slab' }); w.path('lamp-' + i, circ(x, 260, 17), { fill: YEL, t: 20, b: 198, as: 'lamp', form: 'ball glow' }); }
  // tents, a carousel, food, a fire
  const tent = (id, x, y, r, n, a, b) => { w.path('tent-' + id, gear(x, y, r, n, .14), { fill: a, t: 30, as: 'scalloped tent' }); w.path('tent2-' + id, poly(starPts(x, y, r * .74, r * .36, n)), { fill: b, t: 22, as: 'star' }); w.path('tent3-' + id, circ(x, y, 13), { fill: CREAM, t: 26, as: 'circle' }); }
  tent('a', 230, 280, 84, 8, ORG, CREAM); tent('b', 340, 440, 64, 6, MINT, N); tent('c', 1330, 250, 92, 9, VIO, YEL); tent('d', 1180, 380, 58, 6, MAG, CREAM)
  w.path('carousel', circ(1390, 460, 74) + hole(1390, 460, 58), { fill: MINT, t: 18, b: 40, as: 'ring' }); w.path('spokes', poly(starPts(1390, 460, 62, 12, 8)), { fill: CREAM, t: 10, b: 44, as: 'spokes' }); w.path('axle', circ(1390, 460, 16), { fill: MAG, t: 60, b: 8 }); for (let i = 0; i < 8; i++) { const t = i * Math.PI / 4; w.path('cab-' + i, circ(1390 + 66 * Math.cos(t), 460 + 66 * Math.sin(t), 13), { fill: [YEL, MAG, ORG, VIO][i % 4], t: 24, b: 58, as: 'cabin' }); }
  w.path('truck-1', cap(880, 690, 110, 52), { fill: ORG, t: 40, as: 'capsule' }); w.path('truck-2', cap(1020, 712, 110, 52), { fill: MINT, t: 40 }); w.path('aw-1', poly([[886, 748], [984, 748], [996, 772], [874, 772]]), { fill: CREAM, t: 26, as: 'awning' }); w.path('aw-2', poly([[1026, 770], [1124, 770], [1136, 794], [1014, 794]]), { fill: CREAM, t: 26 })
  w.path('flame', 'M560 700C590 730 600 750 588 776C576 800 536 800 524 776C514 754 530 744 534 726C546 738 550 740 552 744C560 730 562 716 560 700Z', { fill: ORG, t: 44, as: 'flame' }); w.path('flame-2', 'M558 744C572 758 574 768 568 780C562 790 546 790 542 778C538 766 552 760 558 744Z', { fill: YEL, t: 10, as: 'flame' })
  w.path('moon', 'M1480 110A46 46 0 1 0 1522 178A38 38 0 1 1 1480 110Z', { fill: CREAM, t: 10, b: 0, as: 'crescent' })
  // gates
  for (const [i, x, y, a] of [['A', 150, 700, 150], ['B', 1470, 640, 20], ['C', 700, 820, 90]]) w.path('gate-' + i, poly(rot([[x - 40, y - 30], [x + 10, y - 30], [x + 46, y], [x + 10, y + 30], [x - 40, y + 30], [x - 12, y]], x, y, a)), { fill: MINT, t: 20, b: 8, as: 'chevron' })
  // the crowd: one hexagon of ground is 25 square meters; as tall as the people standing on it, for each hour
  const crowd = (hour, list) => { for (const [q, r, n] of list) { const x = 640 + q * 44 + (r % 2) * 22, y = 300 + r * 38; w.path(`${hour}-${q}-${r}`, poly(ngon(x, y, 23, 6)), { fill: n >= 4.5 ? '#FF2E4C' : n >= 3 ? ORG : n >= 1.5 ? YEL : '#F7E9A0', t: n * 42, b: 8, as: 'crowd column', form: 'slab' }); } }
  crowd('early', [[0, 0, 2.2], [1, 0, 3.2], [2, 0, 3.8], [3, 0, 3.7], [4, 0, 3.1], [5, 0, 2.1], [0, 1, 2], [1, 1, 3], [2, 1, 3.4], [3, 1, 3.3], [4, 1, 2.7], [5, 1, 1.5], [0, 2, 1.1], [1, 2, 1.9], [2, 2, 2.4], [3, 2, 2.3], [4, 2, 1.7], [1, 3, 1], [2, 3, 1.2], [3, 3, 1.1]])
  const late = [[1080, 480, 1.4], [1124, 494, 2], [1168, 500, 2.5], [1212, 508, 3], [1256, 516, 3.6], [1300, 528, 4.1], [1344, 546, 4.8], [1388, 566, 5.6], [1432, 584, 5.9], [1190, 540, 2.1], [1234, 548, 2.7], [1278, 560, 3.4], [1322, 580, 4.2], [1366, 602, 5.2], [1410, 622, 5.4], [1256, 590, 1.6], [1300, 602, 2.2], [1344, 622, 3.1], [300, 640, 1.2], [250, 668, 1.6], [206, 690, 1.5], [690, 700, .9], [700, 750, 1.1]]
  late.forEach(([x, y, n], i) => w.path('out-' + i, poly(ngon(x, y, 23, 6)), { fill: n >= 4.5 ? '#FF2E4C' : n >= 3 ? ORG : n >= 1.5 ? YEL : '#F7E9A0', t: n * 42, b: 11, as: 'crowd column', form: 'slab' }))
  // strings of lanterns
  const pole = [[430, 300], [560, 420], [900, 440], [1080, 300]]; pole.forEach(([x, y], i) => w.path('pole-' + i, circ(x, y, 9), { fill: YEL, t: 120, as: 'lantern pole', form: 'slab' })); w.link('pole-0', 'pole-1', { color: YEL, width: 4, arrow: false, curve: 'curved' }); w.link('pole-2', 'pole-3', { color: YEL, width: 4, arrow: false, curve: 'curved' })
  for (const [k, [a, b]] of [[pole[0], pole[1]], [pole[2], pole[3]]].entries()) for (let i = 1; i < 6; i++) w.path(`lantern-${k}-${i}`, circ(a[0] + ((b[0] - a[0]) * i) / 6, a[1] + ((b[1] - a[1]) * i) / 6, 11), { fill: [MAG, ORG, MINT, CREAM, VIO][i - 1], t: 22, b: 108, as: 'lantern', form: 'ball glow' })
  w.text('t-a', 76, 738, 220, 70, 'Gate A', { size: 52, weight: 800, kind: 'flat', b: 12 }); w.text('t-b', 1335, 676, 220, 70, 'Gate B', { size: 52, weight: 800, kind: 'flat', b: 12 }); w.text('t-c', 742, 796, 220, 70, 'Gate C', { size: 52, weight: 800, kind: 'flat', b: 12 }); w.text('t-stage', 600, 224, 320, 46, 'Lantern Stage', { size: 34, weight: 800, kind: 'flat', b: 10 })
  // the limit for a crowd that moves, 4 people a square meter: a sheet of glass at that height over Gate B, and the red goes
  // through it. Beside it a pole with a ring for each person, so the height can be counted
  const TALL = (people) => 11 + people * 42, SHEET = [[1262, 492], [1470, 492], [1470, 662], [1262, 662]]
  w.path('limit', poly(SHEET), { fill: MINT, opacity: 0.22, t: 3, b: TALL(4), as: 'the limit' })
  w.path('limit-edge', poly(SHEET.map(([x, y]) => [x + Math.sign(x - 1366) * 5, y + Math.sign(y - 577) * 5])) + holePoly(SHEET), { fill: '#C9FFEE', t: 5, b: TALL(4) - 1, as: 'its edge', form: 'glow' })
  w.path('scale', circ(1500, 690, 7), { fill: CREAM, t: 6 * 42, b: 11, as: 'pole', form: 'slab' })
  for (let i = 1; i <= 6; i += 1) w.path(`scale-${i}`, circ(1500, 690, 14), { fill: i === 4 ? MINT : CREAM, t: 4, b: TALL(i) - 2, as: `${i} people`, form: 'slab' })
  const most = late.reduce((a, b) => (b[2] > a[2] ? b : a)), over = late.flatMap(([, , n], i) => (n > 4 ? [`out-${i}`] : []))
  // the night as it is planned: three ways out, none of them full
  const even = [[1100, 480, 1.9], [1150, 496, 2.2], [1200, 508, 2.3], [1256, 520, 2.4], [1310, 540, 2.5], [1364, 566, 2.4], [1416, 596, 2.2], [610, 590, 2], [560, 602, 2.2], [500, 612, 2.3], [440, 622, 2.4], [380, 636, 2.3], [320, 654, 2.2], [262, 676, 2], [700, 600, 2], [704, 640, 2.2], [706, 684, 2.4], [706, 730, 2.3], [704, 776, 2.1]]
  even.forEach(([x, y, n], i) => w.path(`even-${i}`, poly(ngon(x, y, 23, 6)), { fill: n >= 2.3 ? YEL : '#F7E9A0', t: n * 42, b: 11, as: 'crowd column', form: 'slab' }))
  // who stands at Gate B, before and after
  const atB = [...late.flatMap(([x], i) => (x > 1000 ? [`out-${i}`] : [])), ...even.flatMap(([x], i) => (x > 1050 ? [`even-${i}`] : []))]
  const busiest = Math.max(...even.filter(([x]) => x > 1050).map(([, , n]) => n))
  // the crew's posts
  const post = (id, x, y, name, fill) => { w.path(`post-${id}`, poly([[x - 104, y - 48], [x + 104, y - 48], [x + 104, y + 26], [x + 18, y + 26], [x, y + 52], [x - 18, y + 26], [x - 104, y + 26]]), { fill, t: 20, b: 60, as: 'post' }); w.text(`post-${id}-t`, x - 96, y - 45, 192, 68, name, { size: 52, weight: 800, color: N, b: 81 }) }
  post('a', 190, 640, 'Ines', MINT); post('b', 1228, 664, 'Tomas', MAG); post('c', 712, 750, 'Priya', YEL); post('d', 760, 90, 'Olu', ORG); post('e', 1180, 300, 'Mei', CREAM)
  const early = ['early-*'], out = ['out-*'], calm = ['even-*'], posts = ['post-*'], crowds = [...early, ...out, ...calm], look = (turn, tilt, lens) => ({ turn, tilt, lens, look: 'night' })
  const field = ['field'], measure = ['limit*', 'scale*'], extra = measure
  // the wall at Gate B and the same place with three gates open: one camera, so that only the crowd differs
  const wall = { side: 'r', along: 'start', cover: 1.6, hold: ['limit*', 'scale*', 'gate-B'] }, facing = look(-22, 45, 1)
  w.step('title', { see: field, side: 'l', cover: 1.75, broad: 1.4, layout: 'title', hide: [...crowds, ...posts, ...extra, 't-a', 't-b', 't-c', 't-stage'], say: { kicker: 'Lantern Field · crew briefing', words: 'Saturday.\n9,400 people,\nthree gates', size: 0.125 }, ms: 3200 })
  w.step('walk', { see: field, side: 't', cover: 1.35, hide: [...crowds, ...posts, ...extra, 't-a', 't-b', 't-c', 't-stage'], lit: ['walk*', 'lantern-*', 'pole-*', 'gate-*', 'field', 'arch', 'sun', 'deck', 'tower-*', 'lamp-*'], dim: 0.35, say: { words: 'Doors at five.\nLanterns at nine', size: 0.09 }, ms: 3500 })
  w.step('ten', { see: field, side: 't', along: 'end', cover: 1.35, only: early, hide: [...posts, 'moon', 't-b', 'tent-c', 'tent2-c', 'tent3-c'], lift: look(-20, 40, 0.6), hold: ['early-*', 'deck', 'arch', 'tower-*'], say: { kicker: '9:30 pm', words: 'Packed, and\nunder the limit', size: 0.09 }, ms: 4100 })
  w.step('leave', { see: field, side: 't', along: 'end', aside: [760, 0], cover: 1.35, only: out, hide: [...posts, 'moon'], lift: look(0, 16, 0.5), hold: ['field'], say: { words: '10:42 pm', size: 0.11 }, ms: 3100 })
  w.step('gate', { see: field, side: 'b', cover: 1.35, only: out, hide: [...posts, 'moon', 't-c', 't-a'], lift: look(24, 42, 0.8), lit: [...atB, 'gate-B', 't-b'], hold: [...atB, 'gate-B', 't-b'], say: { words: 'Everyone picks\nGate B', size: 0.1 }, ms: 3500 })
  w.step('red', { aside: [0, -750], see: field, ...wall, only: [...out, ...measure], hide: [...posts, 'moon', 't-b', 'tent-c', 'tent2-c', 'tent3-c'], lift: facing, lit: [...atB, ...measure, 'gate-B'], say: { kicker: 'People on a square meter', words: 'A crowd on\nthe move needs\nunder 4', size: 0.085, wide: 0.6 }, ms: 4700 })
  w.step('through', { aside: [0, 520], see: field, side: 'r', along: 'end', cover: 1.6, only: [...out, ...measure], hide: ['truck-*', 'aw-*', ...posts, 'moon', 't-b', 'tent-c', 'tent2-c', 'tent3-c'], lift: look(18, 45, 0.95), lit: [...over, 'limit*', 'scale*'], hold: ['limit*', 'scale*', ...over], say: { words: `${['Six', 'Seven', 'Eight'][over.length - 6]} spots\nare over it`, note: `The worst: ${most[2]} people on a square meter`, noteSize: 0.05, size: 0.1 }, ms: 3400 })
  w.step('open', { see: field, side: 'b', along: 'end', aside: [-300, 60], cover: 1.35, only: calm, hide: [...posts, 'moon'], lift: look(-6, 22, 0.5), hold: ['even-*', 'gate-*', 't-stage'], say: { words: 'Three gates\nopen at 10:15', size: 0.1 }, ms: 3900 })
  w.step('calm', { aside: [700, -750], see: field, ...wall, only: [...calm, ...measure], hide: [...posts, 'moon', 't-b', 'tent-c', 'tent2-c', 'tent3-c'], lift: facing, lit: [...atB, ...measure, 'gate-B'], say: { kicker: 'People on a square meter', words: 'Gate B again.\nNobody over\nthe line', note: `At most ${busiest}`, noteSize: 0.05, size: 0.085, wide: 0.6 }, ms: 4100 })
  w.step('close', { see: field, side: 'r', along: 'end', cover: 1, broad: 1, only: posts, layout: 'finale', hide: [...crowds, ...extra, 't-stage'], say: { words: 'Your post,\nyour radio,\nyour gate', note: 'An invented event,\nnot a safety plan.', noteSize: 0.042, size: 0.105 }, ms: 5000 })
  return w
}
