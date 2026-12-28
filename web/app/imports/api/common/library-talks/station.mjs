// "Three plans. One station.": a wayfinding study. Flat, three floor plans each make sense; in 3D they stand apart and
// the camera goes down with a rider who loses the way, floor by floor, to the stair where the others pile up. One coin is
// three riders. The station and the study are invented.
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
  for (const [i, x, y] of [['A', 620, 226], ['B', 960, 130], ['C', 1130, 220], ['D', 1420, 236]]) w.path('way-' + i, poly([[x, y - 36], [x + 34, y - 6], [x + 34, y + 30], [x - 34, y + 30], [x - 34, y - 6]]), { fill: B, t: 26, text: i, size: 38, weight: 900, color: W, as: 'house-shaped sign' })
  for (let i = 0; i < 5; i++) w.path('gate-' + i, cap(800 + i * 32, 392, 20, 66), { fill: K, t: 26, as: 'gate' })
  for (const [i, x, y] of [[0, 760, 372], [1, 1392, 516], [2, 760, 540], [3, 1290, 520]]) w.path('pillar-' + i, circ(x, y, 15), { fill: GR, t: 80, as: 'pillar' })
  w.path('kiosk', poly(ngon(1462, 446, 42, 8, 22.5)), { fill: R, t: 44, as: 'octagon' }); w.path('kiosk-top', poly(starPts(1462, 446, 34, 22, 8)), { fill: W, t: 8, as: 'star' })
  w.path('window', poly([[920, 344], [1060, 344], [1082, 380], [898, 380]]), { fill: B, t: 40, as: 'trapezoid counter' })
  const stairs = (id, x, y, n) => { for (let i = 0; i < n; i++) w.path(`${id}-${i}`, poly(rect(x + i * 22, y, 20, 70)), { fill: ST, t: 6 + i * 7, as: 'stairs' }); }
  stairs('st', 1160, 470, 5); w.shape('lift', 'diamond', 860, 490, 60, 60, { fill: GN, t: 30 })
  // platforms: two tracks, two trains, benches
  w.path('track-1', poly(rect(580, 632, 850, 52)), { fill: '#3A3A40', t: 3, as: 'track' }); w.path('track-2', poly(rect(580, 796, 850, 52)), { fill: '#3A3A40', t: 3 })
  w.path('train-1', cap(600, 632, 560, 52), { fill: R, t: 34, as: 'capsule' }); w.path('train-2', cap(860, 796, 560, 52), { fill: B, t: 34 })
  for (let i = 0; i < 5; i++) { w.path('win-1' + i, poly(rect(640 + i * 107, 644, 52, 28)), { fill: '#FFE9E7', t: 4, as: 'windows' }); w.path('win-2' + i, poly(rect(900 + i * 107, 808, 52, 28)), { fill: '#DDE8FF', t: 4 }); }
  stairs('sp', 1230, 704, 5); for (let i = 0; i < 3; i++) w.path('bench-' + i, cap(800 + i * 130, 730, 96, 22), { fill: K, t: 14, as: 'bench' })
  // where riders lost their way: three riders to a coin
  const lost = (id, x, y, n) => { for (let i = 0; i < n; i++) w.path(`lost-${id}-${i}`, i % 2 ? circ(x, y, 32) : gear(x, y, 34, 14, .1), { fill: i % 2 ? '#FF7A45' : R, t: 15, b: 10 + i * 15, as: 'stack of coins' }); w.text('lost-n-' + id, x - 30, y - 20, 60, 40, String(n * 3), { size: 36, weight: 900, color: W, kind: 'flat', b: 11 + n * 15 }); }
  lost('gates', 1010, 530, 3); lost('stairs', 1125, 504, 9); lost('plat', 1180, 740, 2); lost('street', 1300, 210, 1)
  w.link('way-B', 'lost-stairs-0', { color: R, width: 8, arrow: false }); w.link('lost-stairs-0', 'lost-plat-0', { color: R, width: 8 }); w.link('way-A', 'lift', { color: GN, width: 8, arrow: false }); w.link('lift', 'bench-0', { color: GN, width: 8 })
  // three signs over the one stair, each true and none with an arrow (they stay away from the rise until their own step)
  for (const [i, words] of ['Exit', 'Trains', 'Taxis'].entries()) { const x = 1168 + i * 70; w.path(`sign-post-${i}`, circ(x + 32, 421, 4), { fill: K, t: 64, as: 'sign post' }); w.path(`sign-${i}`, poly(rect(x, 424, 66, 40)), { fill: K, t: 6, b: 56, form: 'panel stands', text: words, size: 20, weight: 700, color: Y, as: 'sign' }) }
  // riders on their way: where the plan sends them, and where they went
  const rider = (id, x, y, fill) => w.path(id, circ(x, y - 17, 10) + cap(x - 11, y - 5, 22, 30), { fill, t: 8, b: 12, form: 'panel stands', as: 'rider' })
  const walk = (id, stops, fill) => stops.forEach(([x, y], i) => rider(`rider-${id}-${i}`, x, y, fill))
  walk('plan', [[672, 240], [726, 300], [780, 356], [834, 414], [910, 596], [900, 664]], GN); walk('did', [[1006, 170], [1034, 236], [1075, 384], [1096, 442], [1372, 716], [1408, 762]], R)
  // the sign that puts it right: it faces the people who come down the stairs (its box holds none of the three, or it would
  // be a frame under them and lift them off their posts)
  w.path('new-sign', poly([[1096, 351], [1312, 351], [1312, 329], [1400, 378], [1312, 427], [1312, 405], [1096, 405]]), { fill: GN, t: 90, as: 'arrow sign' }); w.text('new-sign-t', 1110, 344, 210, 68, 'Trains', { size: 44, weight: 900, color: W, b: 101 })
  const coins = ['lost-*'], plans = ['plate-*'], did = ['rider-did-*'], street = ['plate-street', 'num-street', 'sub-street', 'rider-did-0', 'rider-did-1', 'lost-street-*', 'lost-n-street', 'bus*', 'bld-*', 'tree-*', 'way-A', 'way-C', 'way-D'], low = ['plate-train', 'num-train', 'sub-train', 'track-*', 'train-*', 'win-*', 'sp-*', 'bench-*', 'lost-plat-*', 'lost-n-plat', 'rider-did-4', 'rider-did-5'], hall = ['rider-did-2', 'rider-did-3', 'plate-hall', 'num-hall', 'sub-hall', 'gate-*', 'pillar-*', 'kiosk*', 'window', 'st-*', 'lift', 'sign-*', 'lost-gates-*', 'lost-n-gates', 'lost-stairs-*', 'lost-n-stairs']
  // the floors stay as far apart as they are once they have come apart; what is above the rider is left behind, and so is
  // the way the plan sends them (green)
  const down = (id, { turn, tilt, lens, look = 'day', move = 'rise', spread = 0.7, ...step }) => w.step(id, { see: plans, cover: 1.1, only: did, lift: { move, turn, tilt, lens, spread, look }, ...step, hide: ['new-*', 'way-A', 'way-D', 'lift', ...(step.hide || [])] })
  w.step('title', { see: plans, side: 'l', cover: 1.45, broad: 1.12, layout: 'title', hide: ['new-*', 'way-*', 'sub-*', 'sign-*', ...coins], say: { kickerSize: 0.045, kicker: 'Marrow Street station', words: 'Three\nplans.\nOne\nstation.', size: 0.115 }, ms: 3000 })
  w.step('drew', { see: plans, side: 'b', along: 'end', cover: 1.17, broad: 1.12, only: ['rider-plan-*'], hide: ['new-*', 'sub-*', 'way-B', 'way-C', 'way-D', 'sign-*', ...coins], lit: ['way-A', 'lift', 'rider-*', 'bench-*', 'train-*', 'win-*', 'plate-*', 'num-*', 'sub-*'], dim: 0.55, say: { words: 'What we drew', size: 0.1 }, ms: 2900 })
  w.step('did', { see: plans, side: 'b', cover: 1.17, broad: 1.12, only: did, hide: ['new-*', 'sub-*', 'sign-*', 'way-A', 'way-C', 'way-D'], lit: ['way-B', 'lost-*', 'rider-*', 'st-*', 'train-*', 'win-*', 'plate-*', 'num-*', 'sub-*'], dim: 0.55, say: { words: 'What people did', size: 0.084, color: '#B3201A' }, ms: 2800 })
  // (sizes so that on a phone the long edges of tracks and platform fall on whole pixels: nothing flickers as it rises)
  down('apart', { move: 'layers', spread: 1, turn: -18, tilt: 40, lens: 0.45, side: 'r', along: 'start', hold: plans, hide: ['sign-*'], say: { words: 'Where they\ngot lost', note: '64 riders. One coin is three of them.', noteSize: 0.0314, size: 0.0902 }, ms: 3500 })
  down('street', { turn: 25, tilt: 40, lens: 0.3, side: 'l', along: 'start', hide: ['sign-*'], lit: ['way-B', 'rider-did-0', 'rider-did-1', 'plate-street', 'num-street', 'sub-street'], hold: ['way-B', 'rider-did-0', 'rider-did-1', 'num-street', 'plate-street'], dim: 0.5, say: { words: 'In at door B', size: 0.09 }, ms: 3200 })
  down('gates', { turn: 6, tilt: 30, lens: 0.5, side: 'b', along: 'start', cover: 1, out: 0.05, hide: [...street, ...low, 'way-B', 'sign-*', 'lost-stairs-*', 'lost-n-stairs'], lit: ['gate-*', 'lost-gates-*', 'lost-n-gates', 'num-hall', 'sub-hall', 'rider-did-*'], hold: ['gate-*', 'lost-gates-*', 'num-hall'], dim: 0.5, say: { words: '9 lost\nat the gates', size: 0.08 }, ms: 3300 })
  down('stair', { turn: -22, tilt: 45, lens: 0.3, side: 't', along: 'start', out: 0.25, hide: [...street, ...low, 'way-B', 'window', 'rider-did-2', 'kiosk*', 'sign-*', 'lost-gates-*', 'lost-n-gates'], lit: ['lost-stairs-*', 'lost-n-stairs', 'st-*', 'plate-hall'], hold: ['lost-stairs-*', 'lost-n-stairs', 'st-0'], dim: 0.4, say: { words: '27 went wrong on one stair', size: 0.085 }, ms: 3800 })
  down('signs', { turn: 22, tilt: 45, lens: 0.25, side: 't', along: 'end', out: 0.1, hide: [...street, ...low, 'way-B', 'kiosk*', 'pillar-*', 'lost-gates-*', 'lost-n-gates', 'lost-stairs-*', 'lost-n-stairs', 'rider-did-2', 'rider-did-3'], lit: ['sign-*', 'st-*', 'plate-hall'], hold: ['sign-*', 'st-*'], dim: 0.4, say: { words: 'Three signs.\nNo arrow', size: 0.085 }, ms: 3300 })
  down('train', { turn: -14, tilt: 38, lens: 0.85, look: 'paper', side: 't', along: 'start', hide: [...street, 'way-B', ...hall, 'num-train', 'sub-train'], hold: ['plate-train'], say: { words: 'You can see your train.\nYou cannot get to it', size: 0.072 }, ms: 3400 })
  w.step('close', { see: plans, side: 'r', along: 'end', cover: 1.1, layout: 'finale', hide: [...coins, 'sign-*', 'sub-*', 'way-*'], only: ['new-*'], say: { words: 'One sign, facing\nthe other way', note: 'The station and the study are invented.', size: 0.085 }, ms: 4800 })
  return w
}
