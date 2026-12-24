// "Three plans. One station.": a wayfinding study. Flat, three floor plans each make sense; in 3D they stand apart and
// the riders who lost their way pile up on one stair. One coin is three riders. The station and the study are invented.
import { talk } from './kit.mjs'
import { cap, circ, gear, holePoly, ngon, petals, poly, rect, starPts } from './shapes.mjs'

const Y = '#FFCB1F', K = '#17171A', W = '#FFFFFF', R = '#E4322B', B = '#1553C8', GR = '#D3CFC1', GN = '#0E9F6E', ST = '#8E8A7C'

export function station() {
  const w = talk({ name: 'station', title: 'Three plans, one station', summary: 'A wayfinding study: three floor plans, lifted apart, and the stair where riders get lost.', ground: Y, ink: K, font: 'Inter', titleWeight: 900, form: 'slab', kickerColor: '#7A2A12' })
  const plate = (id, d, x, y, name, sub) => { w.path('plate-' + id, d, { fill: W, t: 10, as: 'floor plate' }); w.text('num-' + id, x, y, 60, 66, name, { size: 60, weight: 900, kind: 'flat', b: 11, ax: 'left' }); w.text('sub-' + id, x + 46, y + 28, 200, 30, sub, { size: 21, weight: 700, kind: 'flat', b: 11, ax: 'left' }); }
  // three plans, one under the other, as an architect hands them over
  plate('street', poly([[470, 70], [980, 40], [1500, 60], [1560, 140], [1530, 290], [940, 306], [500, 286], [450, 190]]), 514, 108, '0', 'Street')
  plate('hall', circ(1005, 456, 555, 128) + holePoly(rect(960, 420, 116, 66)), 560, 420, '1', 'Ticket hall')
  plate('train', cap(440, 610, 1130, 260), 520, 696, '2', 'Platforms')
  w.path('bld-a', poly([[700, 76], [860, 66], [866, 130], [790, 136], [792, 180], [708, 184]]), { fill: GR, t: 84, as: 'L-shaped building' }); w.path('bld-b', poly([[1290, 76], [1400, 72], [1440, 104], [1436, 156], [1296, 156]]), { fill: GR, t: 110, as: 'five-sided building' })
  w.path('bus', cap(740, 236, 150, 42), { fill: R, t: 34, as: 'capsule' }); w.path('bus-w', poly(rect(760, 246, 96, 22)), { fill: '#BFE3FF', t: 5, as: 'windows' })
  for (const [i, x, y] of [[0, 660, 100], [1, 1180, 100], [2, 1500, 110], [3, 1230, 268]]) w.path('tree-' + i, petals(x, y, 25, 6, .72, 1), { fill: GN, t: 28, as: 'tree' })
  for (const [i, x, y] of [['A', 620, 226], ['B', 960, 130], ['C', 1130, 220], ['D', 1420, 236]]) w.path('way-' + i, poly([[x, y - 36], [x + 34, y - 6], [x + 34, y + 30], [x - 34, y + 30], [x - 34, y - 6]]), { fill: B, t: 26, text: i, size: 30, weight: 900, color: W, as: 'house-shaped sign' })
  for (let i = 0; i < 5; i++) w.path('gate-' + i, cap(800 + i * 32, 392, 20, 66), { fill: K, t: 26, as: 'gate' })
  for (const [i, x, y] of [[0, 760, 372], [1, 1130, 372], [2, 760, 540], [3, 1290, 520]]) w.path('pillar-' + i, circ(x, y, 15), { fill: GR, t: 80, as: 'pillar' })
  w.path('kiosk', poly(ngon(1462, 446, 42, 8, 22.5)), { fill: R, t: 44, as: 'octagon' }); w.path('kiosk-top', poly(starPts(1462, 446, 34, 22, 8)), { fill: W, t: 8, as: 'star' })
  w.path('window', poly([[920, 344], [1060, 344], [1082, 380], [898, 380]]), { fill: B, t: 40, as: 'trapezoid counter' })
  const stairs = (id, x, y, n) => { for (let i = 0; i < n; i++) w.path(`${id}-${i}`, poly(rect(x + i * 22, y, 20, 70)), { fill: ST, t: 6 + i * 7, as: 'stairs' }); }
  stairs('st', 1160, 470, 5); w.shape('lift', 'diamond', 860, 490, 60, 60, { fill: GN, t: 30 })
  // platforms: two tracks, two trains, benches
  w.path('track-1', poly(rect(580, 628, 850, 60)), { fill: '#3A3A40', t: 3, as: 'track' }); w.path('track-2', poly(rect(580, 792, 850, 60)), { fill: '#3A3A40', t: 3 })
  w.path('train-1', cap(600, 632, 560, 52), { fill: R, t: 34, as: 'capsule' }); w.path('train-2', cap(860, 796, 560, 52), { fill: B, t: 34 })
  for (let i = 0; i < 6; i++) { w.path('win-1' + i, poly(rect(640 + i * 82, 644, 54, 28)), { fill: '#FFE9E7', t: 4, as: 'windows' }); w.path('win-2' + i, poly(rect(900 + i * 82, 808, 54, 28)), { fill: '#DDE8FF', t: 4 }); }
  stairs('sp', 1230, 704, 5); for (let i = 0; i < 3; i++) w.path('bench-' + i, cap(800 + i * 130, 730, 96, 22), { fill: K, t: 14, as: 'bench' })
  // where riders lost their way: three riders to a coin
  const lost = (id, x, y, n) => { for (let i = 0; i < n; i++) w.path(`lost-${id}-${i}`, i % 2 ? circ(x, y, 32) : gear(x, y, 34, 14, .1), { fill: i % 2 ? '#FF7A45' : R, t: 15, b: 10 + i * 15, as: 'stack of coins' }); w.text('lost-n-' + id, x - 30, y - 20, 60, 40, String(n * 3), { size: 31, weight: 900, color: W, kind: 'flat', b: 11 + n * 15 }); }
  lost('gates', 1010, 530, 3); lost('stairs', 1125, 504, 9); lost('plat', 1180, 740, 2); lost('street', 1300, 210, 1)
  w.link('way-B', 'lost-stairs-0', { color: R, width: 8, arrow: false }); w.link('lost-stairs-0', 'lost-plat-0', { color: R, width: 8 }); w.link('way-A', 'lift', { color: GN, width: 8, arrow: false }); w.link('lift', 'bench-0', { color: GN, width: 8 })
  // three signs over the one stair, each true and none with an arrow
  for (const [i, words] of ['Exit', 'Trains', 'Taxis'].entries()) { const x = 1168 + i * 70; w.path(`sign-post-${i}`, circ(x + 32, 423, 4), { fill: K, t: 64, as: 'sign post' }); w.path(`sign-${i}`, poly(rect(x, 428, 64, 32)), { fill: K, t: 6, b: 54, text: words, size: 18, weight: 700, color: Y, as: 'sign' }) }
  // riders on their way: where the plan sends them, and where they went
  const rider = (id, x, y, fill) => w.path(id, circ(x, y - 17, 10) + cap(x - 11, y - 5, 22, 30), { fill, t: 30, as: 'rider' })
  const walk = (id, stops, fill) => stops.forEach(([x, y], i) => rider(`rider-${id}-${i}`, x, y, fill))
  walk('plan', [[672, 240], [726, 300], [780, 356], [834, 414], [910, 596], [900, 664]], GN); walk('did', [[1006, 170], [1034, 236], [1062, 300], [1089, 362], [1176, 590], [1200, 660]], R)
  // the sign that puts it right: it faces the people who come down the stairs (its box holds none of the three, or it would
  // be a frame under them and lift them off their posts)
  w.path('new-sign', poly([[1096, 448], [1220, 448], [1220, 432], [1268, 472], [1220, 512], [1220, 496], [1096, 496]]), { fill: GN, t: 40, as: 'arrow sign' }); w.text('new-sign-t', 1100, 454, 120, 36, 'Trains', { size: 26, weight: 900, color: W, b: 51 })
  const coins = ['lost-*'], flatLift = (turn, tilt, lens) => ({ turn, tilt, lens, look: 'day' })
  const plans = ['plate-*'], street = ['bus*', 'bld-*']
  w.step('title', { see: plans, side: 'l', cover: 1.45, broad: 1.12, layout: 'title', hide: ['new-*', 'way-D', ...coins], say: { kicker: 'Marrow Street station', words: 'Three\nplans.\nOne\nstation.', size: 0.15 }, ms: 4200 })
  w.step('drew', { see: plans, side: 't', cover: 1.35, broad: 1.12, only: ['rider-plan-*'], hide: ['new-*', ...coins], lit: ['way-A', 'lift', 'rider-*', 'bench-*', 'plate-*', 'num-*', 'sub-*'], dim: 0.35, say: { words: 'What we drew', size: 0.1 } })
  w.step('did', { see: plans, side: 'b', cover: 1.35, broad: 1.12, only: ['rider-did-*'], hide: ['new-*'], lit: ['way-B', 'lost-*', 'sign-*', 'rider-*', 'st-*', 'plate-*', 'num-*', 'sub-*'], dim: 0.35, say: { words: 'What people did', size: 0.084, color: '#B3201A' } })
  w.step('apart', { see: plans, side: 'r', along: 'start', cover: 1.1, hide: ['new-*'], lift: { move: 'layers', turn: -14, tilt: 45, lens: 0.45, spread: 0.5, look: 'day' }, say: { kicker: '64 riders, one coin for every three', words: '27 turned the\nwrong way on\none stair', size: 0.088 }, ms: 7000 })
  w.step('stair', { see: plans, side: 't', along: 'end', cover: 1.35, hide: ['new-*', 'way-*', 'tree-*', 'plate-street', 'num-street', 'sub-street', 'lost-street-*', 'lost-n-street', ...street], lift: flatLift(16, 42, 0.85), hold: ['lost-stairs-*', 'st-*', 'sign-*', 'lost-gates-*'], say: { words: 'One stair, three\nsigns, no arrow', size: 0.082 } })
  w.step('train', { see: plans, side: 'b', along: 'end', cover: 1.35, hide: ['new-*', 'tree-*', 'num-hall', 'num-train', 'plate-street', 'num-street', 'sub-street', 'lost-street-*', 'lost-n-street', 'way-*', ...street], lift: flatLift(-16, 40, 0.85), hold: ['train-*', 'lost-plat-*'], say: { words: 'You can see your train.\nYou cannot get to it', size: 0.072 } })
  w.step('close', { see: plans, side: 'r', along: 'end', cover: 1.1, layout: 'finale', hide: [...coins, 'sign-*'], only: ['new-*'], say: { words: 'One sign,\nfacing the\nother way', note: 'The station and the study are invented.', size: 0.1 } })
  return w
}
