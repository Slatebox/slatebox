// "The short road is the slow one": an operations team picks a road for vaccines. Flat, the short line looks right;
// in 3D it climbs two thousand meters and comes down again. 1 unit is 84 m across and 10 m up, so heights are drawn
// about 8 times too tall (said on the slate). Refrigerated vaccines are kept at 2 to 8 degrees C (CDC). The valley, the
// company and the times are invented.
import { talk } from './kit.mjs'
import { along, band, blobPts, circ, poly, rand, smooth, starPts } from './shapes.mjs'

const SKY = '#BFE6EE', INK = '#14303B', COB = '#1D4ED8', ORG = '#F2542D'
// the outline as points, to know which plate a bit of road is on
const smoothPts = pts => { const n = pts.length, at = i => pts[(i + n) % n], out = []; for (let i = 0; i < n; i++) for (let k = 0; k < 10; k++) { const t = k / 10, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]; out.push([0, 1].map(j => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t))); } return out; }
/** A hill seen from the side: a smooth top along points, down to a straight foot. */
const smoothTop = (pts, foot) => poly([[pts[0][0], foot], ...along(pts, 6), [pts[pts.length - 1][0], foot]])
const inside = ([x, y], P) => { let r = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > y) !== (P[j][1] > y) && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) r = !r; return r; }

export function route() {
  const w = talk({ name: 'route', title: 'The short road is the slow one', summary: 'A route decision: a map that shows distance, then the climb it hides.', ground: SKY, ink: INK, font: 'Manrope', titleFont: 'Anton', titleWeight: 400, kickerColor: '#B4300F' })
  // the land, one plate for every 400 meters: 40 units up. 1 unit is 84 m across and 10 m up, so heights are drawn about 8 times too tall: say so on the slate.
  const S = 40, land = ['#C9D8A2', '#B4C684', '#D9BE7C', '#D39E5C', '#C27A48', '#A85A3E', '#8E4A3C', '#F6F2EA']
  w.path('land', smooth([[60, 120], [360, 60], [800, 90], [1220, 50], [1540, 130], [1570, 460], [1500, 790], [1120, 880], [700, 896], [300, 880], [70, 780], [30, 420]]), { fill: land[0], t: 24, as: 'land' })
  // a ridge north to south with a pass in it, and two smaller hills
  const plates = []
  const ridge = (k, pts) => { plates.push([k, smoothPts(pts)]); return w.path('ridge-' + k, smooth(pts), { fill: land[k], t: S, as: 'contour' }); }
  ridge(1, [[520, 120], [760, 110], [1010, 130], [1120, 330], [1080, 560], [940, 740], [700, 740], [540, 610], [470, 360]])
  ridge(2, [[590, 160], [780, 146], [960, 170], [1040, 340], [1000, 540], [890, 670], [730, 660], [610, 560], [550, 350]])
  ridge(3, [[640, 190], [790, 176], [920, 206], [984, 340], [940, 500], [850, 590], [750, 580], [670, 500], [612, 340]])
  ridge(4, [[684, 214], [800, 202], [892, 236], [936, 330], [890, 440], [830, 500], [760, 490], [712, 430], [664, 320]])
  ridge(5, [[720, 236], [806, 226], [866, 262], [886, 320], [846, 390], [786, 400], [730, 350], [700, 290]])
  ridge(6, [[748, 256], [806, 248], [842, 278], [848, 318], [806, 350], [760, 326], [738, 290]])
  w.path('snowcap', smooth(blobPts(796, 296, 34, 28, 4, .2, 9)), { fill: land[7], t: S * .8, as: 'snow' })
  for (const [i, x, y] of [[0, 1330, 250], [1, 270, 236]]) for (let k = 1; k <= 3; k++) w.path(`hill-${i}-${k}`, smooth(blobPts(x, y, 150 - k * 34, 110 - k * 26, 3 + i, .12)), { fill: land[k], t: S * .8 })
  // the river springs from the mountain's foot; the long road keeps to its bank and crosses it once
  { const bed = along([[474, 520], [452, 600], [500, 700], [640, 762], [860, 768], [1060, 730], [1200, 640], [1340, 596], [1512, 606]], 8); w.strip('river', band(bed, bed.map((_, i) => Math.min(26, 8 + i * 1.2))), { fill: '#4FB3D1', t: 5, b: 24, as: 'river' }) }
  w.path('bridge', poly([[1280, 652], [1312, 668], [1348, 582], [1316, 566]]), { fill: '#7A5230', t: 8, b: 29, as: 'bridge' })
  // two ways to the same clinic
  const stops = (id, pts, fill) => pts.forEach(([x, y], i) => { const k = Math.max(0, ...plates.filter(([, P]) => inside([x, y], P)).map(([k]) => k)); w.path(`${id}-${i}`, circ(x, y, 13), { fill, t: 14, b: 24 + k * S, as: 'waypoint' }); })
  const over = [[300, 470, 24], [440, 430, 24], [540, 400, 64], [610, 380, 104], [668, 364, 144], [722, 352, 184], [780, 372, 224], [870, 360, 184], [925, 370, 144], [985, 380, 104], [1060, 392, 64], [1160, 410, 24], [1300, 420, 24]]
  const round = [[300, 530, 24], [350, 650, 24], [450, 760, 24], [640, 812, 24], [860, 816, 24], [1070, 786, 24], [1200, 730, 24], [1272, 684, 24], [1346, 540, 24]]
  stops('over', over, ORG); stops('round', round, COB)
  // the road itself: one strip for each terrace it crosses, lying on that terrace
  const road = (id, pts, fill) => { const fine = []; for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < 24; k++) fine.push([pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k / 24, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k / 24]); fine.push(pts.at(-1).slice(0, 2))
    const level = p => Math.max(0, ...plates.filter(([, P]) => inside(p, P)).map(([k]) => k)); let run = [fine[0]], at = level(fine[0]), n = 0
    const lay = () => { if (run.length > 2) w.strip(`${id}-road-${n++}`, band(run.filter((_, i) => i % 4 === 0 || i === run.length - 1), 13), { fill, t: 6, b: 24 + at * S, as: 'road' }); }
    for (const p of fine.slice(1)) { const l = level(p); if (l !== at) { lay(); run = []; at = l; } run.push(p); } lay(); }
  road('over', over, ORG); road('round', round, COB)
  // ends: the depot and the clinic
  w.path('depot', poly([[150, 420], [240, 420], [240, 540], [195, 570], [150, 540]]), { fill: INK, t: 60, b: 24, as: 'depot' }); w.path('flake', poly(starPts(195, 482, 32, 10, 6)), { fill: '#FFFFFF', t: 8, b: 84, as: 'snowflake' })
  w.path('clinic', circ(1420, 440, 58), { fill: '#FFFFFF', t: 44, b: 24, as: 'circle' }); w.path('cross', poly([[1406, 398], [1434, 398], [1434, 426], [1462, 426], [1462, 454], [1434, 454], [1434, 482], [1406, 482], [1406, 454], [1378, 454], [1378, 426], [1406, 426]]), { fill: ORG, t: 14, b: 68, as: 'cross' })
  const truck = (id, x, y, cab, look, k = 1) => w.art(id, x, y, 130 * k, 62 * k, [0, 0, 130, 62], `<path d="M2 6H84V54H2Z" fill="#FFFFFF"/><path d="M88 16H112L128 34V54H88Z" fill="${cab}"/><path d="M96 22H110L119 34H96Z" fill="#BFE6EE"/><circle cx="26" cy="54" r="8" fill="#14303B"/><circle cx="104" cy="54" r="8" fill="#14303B"/>`, { as: 'truck drawing', ...look })
  truck('truck', 486, 736, COB, { t: 26, b: 30 })
  // the same journey, stop by stop: a truck at each place a step looks at, one at a time
  for (const [id, x, y, cab, k] of [['foot', 340, 416, ORG, 0], ['wall', 574, 340, ORG, 3], ['top', 742, 350, ORG, 5], ['bank', 700, 752, COB, 0], ['near', 1262, 612, COB, 0]]) truck(`truck-${id}`, x, y, cab, { t: 26, b: (cab === ORG ? 40 : 30) + k * S }, cab === ORG ? 0.7 : 1)
  w.text('pass-n', 672, 428, 260, 62, '2,240 m', { size: 54, weight: 800, color: '#FFFFFF', b: 24 + 5 * S + 6 })
  const f = rand(9); for (const [i, x, y] of [[0, 96, 360], [1, 128, 318], [2, 446, 160], [3, 420, 214], [4, 1180, 160], [5, 1470, 700], [6, 1410, 742], [7, 1376, 690], [8, 150, 720], [9, 1160, 540], [10, 226, 770], [11, 1500, 330]]) w.path('pine-' + i, poly(starPts(x, y, 25, 14, 7, f() * 50)), { fill: '#3F7D4E', t: 34, b: 24, as: 'pine' })
  w.text('t-pass', 670, 676, 300, 48, 'Condor Pass', { size: 34, weight: 800, kind: 'flat', b: 65, color: '#3B2A12' }); w.text('t-over', 290, 328, 190, 66, '86 km', { size: 54, weight: 800, color: '#B4300F', kind: 'flat', b: 26 }); w.text('t-round', 750, 829, 240, 72, '103 km', { size: 54, weight: 800, color: COB, kind: 'flat', b: 26 })
  w.text('t-dep', 28, 612, 300, 72, 'Cold store', { size: 52, weight: 800, kind: 'flat', b: 26 }); w.text('t-cl', 1344, 492, 210, 72, 'Clinic', { size: 54, weight: 800, kind: 'flat', b: 26 })
  const UP = 2120
  // both roads from the side: distance along, height up, at one scale for the two
  const rise = (id, pts, fill, x, y) => { const at = pts.map(([km, m]) => [x + km * 8.4, y - m * 0.2]); w.path(`side-${id}`, smoothTop(at, y + 24), { fill, t: 40, as: 'elevation' }) }
  rise('over', [[0, 240], [12, 260], [22, 700], [31, 1400], [38, 2080], [43, 2240], [49, 2060], [57, 1300], [66, 640], [76, 320], [86, 240]], ORG, 90, UP + 508)
  rise('round', [[0, 240], [14, 420], [30, 300], [48, 280], [66, 330], [84, 270], [103, 240]], COB, 90, UP + 778)
  w.text('side-over-n', 330, UP + 460, 240, 54, '3 h 40 min', { size: 38, weight: 800, color: '#FFFFFF', b: 41 }); w.text('side-round-n', 400, UP + 734, 240, 54, '2 h 10 min', { size: 38, weight: 800, color: '#FFFFFF', b: 41 })
  // where each truck is when the first one arrives, and a clock for each
  truck('side-truck-over', 386, UP, INK, { t: 20, b: 41 }); truck('side-truck-round', 812, UP + 668, INK, { t: 20, b: 41 })
  const clock = (id, x, y, minutes, fill) => { const at = (a, r) => [x + r * Math.sin(a), y - r * Math.cos(a)], end = (minutes / 360) * Math.PI
    w.path(`side-clock-${id}`, circ(x, y, 66), { fill: '#FFFFFF', t: 14, as: 'clock' }); w.path(`side-hand-${id}`, poly([[x, y], ...Array.from({ length: 25 }, (_, i) => at((end * i) / 24, 54))]), { fill, t: 10, b: 14, as: 'hours on the clock' }) }
  clock('over', 160, UP + 188, 220, ORG); clock('round', 160, UP + 606, 130, COB)
  // the two roads pulled straight, side by side: 12 units to a kilometer, a mark every 10
  const race = (id, km, y, fill) => {
    w.strip(`race-${id}`, poly([[100, y - 30], [100 + km * 12, y - 30], [100 + km * 12, y + 30], [100, y + 30]]), { fill, t: 14, as: 'road pulled straight' })
    w.strip(`race-${id}-line`, Array.from({ length: Math.floor(km / 5) }, (_, i) => poly([[118 + i * 60, y - 3], [148 + i * 60, y - 3], [148 + i * 60, y + 3], [118 + i * 60, y + 3]])).join(''), { fill: '#FFFFFF', t: 4, b: 14, as: 'road line' })
    w.path(`race-${id}-end`, circ(100 + km * 12, y, 58), { fill: '#FFFFFF', t: 24, as: 'clinic' }); w.path(`race-${id}-cross`, poly([[-12, -36], [12, -36], [12, -12], [36, -12], [36, 12], [12, 12], [12, 36], [-12, 36], [-12, 12], [-36, 12], [-36, -12], [-12, -12]].map(([a, b]) => [100 + km * 12 + a, y + b])), { fill: ORG, t: 8, b: 24, as: 'cross' })
    truck(`race-${id}-truck`, 130, y - 60, INK, { t: 20, b: 18 })
  }
  race('over', 86, 1120, ORG); race('round', 103, 1290, COB)
  const side = ['side-*', 'race-*'], short = ['over-*', 't-over'], long = ['round-*', 't-round', 'truck'], stops_ = ['truck-*', 'pass-n'], look = (turn, tilt, lens, light = 'day') => ({ turn, tilt, lens, look: light })
  const map = ['land'], names = ['t-dep', 't-cl', 't-pass'], few = [...side, ...long]
  w.step('title', { see: map, side: 't', cover: 1.6, layout: 'title', hide: [...side, ...stops_, ...names, 't-over', 't-round'], say: { kickerSize: 0.05, kicker: 'Paso Health', words: 'The short road looks\nlike the right one', size: 0.135 }, ms: 3400 })
  w.step('two', { see: ['race-*'], alone: ['race-*'], side: 'r', layout: 'compare', say: { kicker: 'Cold store to clinic', words: '86 km,\nor 103 km', size: 0.13 }, ms: 3400 })
  w.step('climb', { aside: [520, 0], see: map, side: 'b', along: 'end', out: 0.18, cover: 1.2, hide: [...side, ...stops_], lift: look(-20, 36, 0.5), hold: ['ridge-*', 'snowcap', 'depot', 'clinic'], say: { kicker: 'Heights times 8', words: 'Now look\nat the climb', size: 0.08 }, ms: 3900 })
  w.step('foot', { see: map, side: 'l', along: 'start', aside: [-420, -60], cover: 1.35, only: ['truck-foot'], hide: [...few, ...names, 'hill-1-*'], lift: look(-25, 45, 1), hold: ['over-0', 'over-1', 'over-2', 'over-3', 'truck-foot'], say: { words: 'Twelve easy\nkilometers', size: 0.1 }, ms: 3200 })
  w.step('wall', { see: map, side: 'l', along: 'end', cover: 1.35, only: ['truck-wall'], hide: [...few, ...names, 't-over'], lift: look(-8, 45, 1), hold: ['over-3', 'over-4', 'over-5', 'over-6', 'truck-wall'], say: { words: 'Then a wall', size: 0.1 }, ms: 3000 })
  w.step('pass', { aside: [-1010, 0], see: map, side: 'l', along: 'start', cover: 1.35, only: ['truck-top', 'pass-n'], hide: [...few, ...names, 't-over', 'hill-1-*', 'depot*'], lift: look(24, 42, 1), hold: ['snowcap', 'truck-top', 'pass-n', 'ridge-5'], say: { words: 'Up 2,000\nmeters, and\ndown again', size: 0.12 }, ms: 4100 })
  w.step('bank', { see: map, side: 'l', along: 'end', aside: [-300, 340], cover: 1.35, only: ['truck-bank'], hide: [...side, ...short, ...names, 't-round', 'truck', 'hill-1-*', 'ridge-4', 'ridge-5', 'ridge-6', 'snowcap'], lift: look(25, 45, 0.95, 'dusk'), hold: ['round-1', 'round-2', 'round-3', 'round-4', 'truck-bank'], say: { words: 'The river\nstays low', size: 0.1 }, ms: 3300 })
  w.step('river', { aside: [980, 40], see: map, side: 'r', along: 'end', cover: 1.35, only: ['truck-near'], hide: [...side, ...short, 't-dep', 't-pass', 'truck'], lift: look(-18, 40, 0.85, 'dusk'), hold: ['round-5', 'round-6', 'round-7', 'bridge', 'clinic', 't-cl', 'truck-near'], say: { words: 'Flat, and home\nbefore dark', size: 0.09 }, ms: 3600 })
  // the map stays where it is, far above: the way back to it is never empty
  w.step('hours', { see: ['side-*'], hold: ['side-*'], hide: ['race-*', ...stops_, ...names, 't-over', 't-round'], side: 'r', layout: 'compare', say: { kicker: 'From the side, after 2 h 10 min', words: 'The long road\nsaves an hour\nand a half', size: 0.14 }, ms: 4600 })
  w.step('close', { see: map, side: 'r', cover: 1, broad: 1, layout: 'finale', hide: [...side, ...short, ...stops_, 't-pass'], say: { words: 'Take the\nriver road', note: 'Paso Health and this\nvalley are invented.', noteSize: 0.052, size: 0.13 }, ms: 4600 })
  return w
}
