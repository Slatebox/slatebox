// "Eight blocks by the water": a planning review. Flat it is a street plan; in 3D the tower's shade is on the park.
// 1 unit is 0.25 m, so a floor is 14 units. The city, the homes and the scheme are invented. The shade is worked out from
// this drawing (shade below): at 45° south on June 21 the sun stands 90 - 45 - 23.4 degrees high at noon.
import { talk } from './kit.mjs'
import { along, band, blobPts, circ, hole, holePoly, ngon, poly, r1, rand, rect, rot, smooth, starPts } from './shapes.mjs'

const PAPER = '#F4EDDD', INK = '#3A2F28', OLD = '#DCCFB6', OLD2 = '#C9B998', NEW = '#D9532C', NEW2 = '#F08A4B', SEA = '#2F8F9D', PARK = '#8DBB6A'
const RAD = Math.PI / 180, SOUTH = -45 * RAD, JUNE = 23.4 * RAD

/** The way a shadow falls (x east, y south) and how long it is for each unit of height, so many hours from noon. */
export function shadeAt(hours) {
  const high = Math.asin(Math.sin(SOUTH) * Math.sin(JUNE) + Math.cos(SOUTH) * Math.cos(JUNE) * Math.cos(hours * 15 * RAD))
  const north = Math.acos(Math.min(1, (Math.sin(JUNE) - Math.sin(high) * Math.sin(SOUTH)) / (Math.cos(high) * Math.cos(SOUTH))))
  const long = 1 / Math.tan(high)
  return [Math.sign(hours) * Math.sin(north) * long, Math.cos(north) * long]
}
const hull = (pts) => {
  const list = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]), turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const half = (from) => from.reduce((out, p) => { while (out.length > 1 && turn(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop(); return [...out, p] }, []).slice(0, -1)
  return [...half(list), ...half(list.reverse())]
}
/** A polygon inside another whose edges all turn the same way. */
const within = (pts, edge) => edge.reduce((list, a, i) => {
  const b = edge[(i + 1) % edge.length], side = (p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])
  return list.flatMap((p, k) => {
    const q = list[(k + 1) % list.length], [s, e] = [side(p), side(q)], cut = () => [p[0] + ((q[0] - p[0]) * s) / (s - e), p[1] + ((q[1] - p[1]) * s) / (s - e)]
    return s >= 0 ? (e >= 0 ? [p] : [p, cut()]) : e >= 0 ? [cut()] : []
  })
}, pts)
const inside = ([x, y], pts) => pts.reduce((is, [x1, y1], i) => { const [x2, y2] = pts[(i + 1) % pts.length]; return (y1 > y) !== (y2 > y) && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1 ? !is : is }, false)

const parkPts = [[400, 330], [560, 306], [760, 300], [940, 318], [968, 420], [950, 560], [800, 612], [600, 600], [430, 590], [384, 470]]
const parkEdge = along([...parkPts, parkPts[0]], 6).slice(0, -1)
/** The tower's floors: each tier's outline and the height of its top. */
const TIERS = { base: rect(720, 60, 220, 166), wide: ngon(800, 142, 74, 6, 0), slim: ngon(800, 142, 54, 6, 0) }
export const tower = (floors) => (floors > 10 ? [[TIERS.base, 56], [TIERS.wide, 148], [TIERS.slim, floors * 14]] : [[TIERS.base, 56], [TIERS.wide, floors * 14]])
const shade = (floors, hours) => {
  const [dx, dy] = shadeAt(hours)
  return tower(floors).map(([pts, high]) => within(hull([...pts, ...pts.map(([x, y]) => [x + dx * high, y + dy * high])]), hull(parkEdge))).filter((pts) => pts.length > 2)
}
/** The share of the park in the tower's shade, counted over a fine grid. */
export function shadeShare(floors, hours = 0) {
  const parts = shade(floors, hours)
  let [all, dark] = [0, 0]
  for (let x = 380; x < 975; x += 2) for (let y = 295; y < 620; y += 2) if (inside([x, y], parkEdge)) { all += 1; if (parts.some((pts) => inside([x, y], pts))) dark += 1 }
  return dark / all
}

export function harbor() {
  const w = talk({ name: 'harbor', title: 'Eight blocks by the water', summary: 'A planning review: what a tower does to a park, floor by floor.', ground: PAPER, ink: INK, font: 'PT Sans', titleFont: 'Lora', form: 'slab', kickerColor: '#B4431F', space3d: { v: 1, mmPerUnit: 250, unit: 'm' } })
  w.path('water', smooth([[-40, 700], [180, 676], [420, 700], [640, 668], [860, 690], [1100, 660], [1330, 690], [1660, 640], [1700, 960], [800, 990], [-80, 960]]), { fill: SEA, t: 3, as: 'water' })
  w.path('wave-1', band(along([[420, 740], [480, 730], [540, 742], [600, 730]], 8), 7), { fill: '#7CC3CB', t: 4, b: 3, as: 'wave' })
  w.path('wave-2', band(along([[1180, 850], [1240, 840], [1300, 852], [1360, 840]], 8), 7), { fill: '#7CC3CB', t: 4, b: 3, as: 'wave' })
  w.path('wave-3', band(along([[240, 860], [300, 850], [360, 862], [420, 850]], 8), 7), { fill: '#7CC3CB', t: 4, b: 3, as: 'wave' })
  w.path('pier', poly([[700, 640], [742, 636], [764, 800], [830, 792], [834, 826], [728, 838]]), { fill: '#B98F62', t: 9, b: 0, as: 'pier' })
  const block = (id, pts) => w.path(`block-${id}`, poly(pts), { fill: '#E9DFC8', t: 3, as: 'city block' })
  block('a', [[40, 60], [330, 40], [340, 280], [50, 300]]); block('b', [[370, 38], [640, 24], [648, 262], [380, 278]])
  block('c', [[40, 330], [342, 312], [352, 600], [60, 620]]); block('d', [[1010, 30], [1290, 30], [1290, 270], [1010, 262]])
  block('e', [[1320, 30], [1570, 40], [1560, 300], [1320, 280]]); block('f', [[1010, 310], [1560, 330], [1570, 590], [1012, 610]]); block('g', [[690, 24], [970, 28], [968, 250], [690, 258]])
  // the park
  w.path('park', smooth(parkPts), { fill: PARK, t: 4, as: 'park' })
  w.path('pond', smooth(blobPts(560, 510, 74, 40, 5, 0.2)), { fill: '#A9DAD9', t: 2, b: 4, as: 'pond' })
  w.path('path', band(along([[396, 400], [500, 420], [640, 400], [760, 470], [956, 500]], 10), 14), { fill: '#EFE3C4', t: 2, b: 4, as: 'path' })
  // the tower's shade on the grass: seventeen floors at three hours, then six floors at noon
  const dark = (id, floors, hours, opacity) => w.path(id, shade(floors, hours).map(poly).join(''), { fill: '#24314F', opacity, kind: 'flat', b: 6, as: 'shade' })
  dark('shade-noon', 17, 0, 0.5); dark('shade-10', 17, -2, 0.34); dark('shade-2', 17, 2, 0.34); dark('shade-11', 11, 0, 0.5); dark('shade-six', 6, 0, 0.5)
  w.shape('bandstand', 'octagon', 646, 436, 74, 74, { fill: '#FFF7E3', t: 26, b: 4 })
  w.path('bandstand-roof', poly(ngon(683, 473, 30, 8, 22.5)), { fill: '#C0392B', t: 12, b: 30, as: 'bandstand roof', form: 'dome' })
  const f = rand(41)
  for (const [k, [x, y]] of [[436, 360], [470, 566], [500, 352], [574, 344], [620, 562], [690, 556], [760, 566], [838, 560], [900, 540], [914, 376], [848, 352], [770, 340], [700, 352], [426, 462], [470, 480]].entries()) {
    const r = 17 + f() * 10, tall = 20 + f() * 8
    w.path(`trunk-${k}`, circ(x, y, 5), { fill: '#7A5A3C', t: 16, b: 4, as: 'trunk' })
    w.path(`tree-${k}`, circ(x, y, r1(r)), { fill: ['#4F8A3F', '#5E9C48', '#3E7638'][(k + 1) % 3], t: tall + 8, b: 14, as: 'tree', form: 'ball' })
  }
  // what stands there today: real street shapes, two to four floors
  const old = (id, d, t, fill = OLD, as = 'building') => w.path(`old-${id}`, d, { fill, t, as })
  old('court', poly([[60, 74], [312, 58], [320, 264], [68, 282]]) + holePoly([[116, 118], [262, 108], [266, 218], [120, 230]]), 48, OLD, 'courtyard')
  old('ell', poly([[392, 56], [622, 44], [626, 104], [462, 112], [468, 256], [402, 262]]), 42, OLD2, 'corner building')
  old('gas', circ(566, 188, 56) + hole(566, 188, 36), 58, '#B9A98A', 'gas holder'); w.path('gas-lid', circ(566, 188, 36), { fill: '#A08F70', t: 40, as: 'gas holder lid', form: 'dome' })
  old('flat', poly([[70, 350], [180, 342], [80, 470]]), 56, OLD2, 'flatiron'); old('row', poly([[212, 338], [330, 332], [338, 590], [282, 594], [272, 396], [216, 400]]), 42)
  old('church', poly([[108, 500], [140, 498], [140, 460], [176, 458], [178, 496], [226, 494], [228, 528], [180, 531], [184, 596], [146, 600], [142, 533], [110, 535]]), 46, '#FFF9EA', 'church')
  w.path('spire', poly(starPts(160, 478, 15, 8, 4)), { fill: INK, t: 34, b: 46, as: 'spire', form: 'gem' })
  for (let i = 0; i < 5; i += 1) old(`shed-${i}`, poly([[1336 + i * 42, 60], [1372 + i * 42, 62], [1366 + i * 42, 262], [1330 + i * 42, 260]]), 26 + (i % 2) * 14, i % 2 ? OLD2 : OLD, 'shed')
  old('u', poly([[1030, 52], [1270, 50], [1270, 248], [1206, 246], [1206, 112], [1096, 112], [1096, 244], [1030, 242]]), 44, OLD, 'school')
  old('long', poly([[1384, 360], [1540, 368], [1544, 566], [1390, 572]]), 34, OLD2)
  // what is proposed: seventeen floors, and the six that would do
  // floor by floor: one slab for each, so they can be counted
  const slabs = (id, from, to, pts, fills) => { for (let k = from; k < to; k += 1) w.path(`${id}-${k + 1}`, poly(pts), { fill: fills[k % 2], t: 12, b: k * 14, as: `floor ${k + 1}` }) }
  slabs('tower-1', 0, 4, TIERS.base, [NEW, '#C74826'])
  slabs('six', 4, 6, TIERS.wide, [NEW2, '#E07B3F']); w.text('six-n', 740, 122, 120, 42, '6 floors', { size: 27, weight: 'bold', color: '#4A1B08', b: 85 })
  slabs('tower-2', 4, 11, TIERS.wide, [NEW2, '#E07B3F']); slabs('tower-3', 11, 17, TIERS.slim, [NEW, '#C74826']); w.path('tower-4', circ(800, 142, 26), { fill: '#FFE2B8', t: 12, b: 238, as: 'roof garden', form: 'dome' })
  const arc = (r, r2, low, high) => { const at = (i, a, b) => [1190 + a * Math.cos((200 + i * 10) * RAD), 600 + b * Math.sin((200 + i * 10) * RAD)]; return poly([...Array.from({ length: 15 }, (_, i) => at(i, r, r2)), ...Array.from({ length: 15 }, (_, i) => at(14 - i, low, high))]) }
  w.path('crescent', arc(170, 250, 104, 176), { fill: NEW, t: 70, as: 'crescent' })
  w.path('crescent-up', arc(162, 240, 112, 186), { fill: NEW2, t: 34, b: 70, as: 'two more floors' })
  w.path('market', poly([[1110, 520], [1280, 520], [1300, 556], [1280, 592], [1110, 592], [1092, 556]]), { fill: NEW2, t: 30, as: 'market hall' })
  // life
  w.art('ferry', 1120, 730, 250, 100, '<path d="M4 34H196L246 50L196 66H4Z" fill="#FFF7E3"/><path d="M30 40H150V60H30Z" fill="#D9532C"/><path d="M160 42H184V58H160Z" fill="#3A2F28"/>', { t: 14, b: 3 })
  for (const [i, x, y, a] of [[0, 870, 800, 20], [1, 950, 850, -14], [2, 1000, 760, 8]]) w.path(`boat-${i}`, poly(rot([[x, y], [x + 44, y - 9], [x + 62, y], [x + 44, y + 9]], x, y, a)), { fill: '#FFF7E3', t: 8, b: 3, as: 'boat' })
  w.art('tram', 20, 632, 210, 26, '<path d="M0 2H64V24H0Z" fill="#C0392B"/><path d="M70 2H136V24H70Z" fill="#C0392B"/><path d="M142 2H196A11 11 0 0 1 196 24H142Z" fill="#C0392B"/>', { t: 14, b: 0 })
  w.text('name-park', 478, 430, 160, 36, 'Mill Green', { size: 22, italic: true, face: 'Lora', color: '#24451B', b: 6 })
  w.text('name-tower', 836, 191, 102, 32, '17 floors', { size: 21, weight: 'bold', color: '#FFFFFF', b: 57 })
  w.text('name-market', 1110, 532, 170, 46, 'Market hall', { size: 23, weight: 'bold', color: INK, b: 31 })
  w.text('name-water', 1290, 846, 240, 40, 'Ellery Basin', { size: 30, italic: true, face: 'Lora', color: '#DDF3F2', b: 4 })
  // how much of the park each shade covers, on the grass it covers; and the tower's floors, on its roof
  const percent = (floors, hours = 0) => `${Math.round(shadeShare(floors, hours) * 100)}%`
  const share = (id, floors, hours, x, y, size = 64) => w.text(`share-${id}`, x - 68, y - 38, 136, 76, percent(floors, hours), { size, weight: 'bold', color: '#FFFFFF', b: 76 })
  share('10', 17, -2, 635, 400); share('noon', 17, 0, 800, 502); share('2', 17, 2, 868, 446); share('six', 6, 0, 784, 400, 56); share('11', 11, 0, 800, 502)

  const top = ['tower-3-*', 'tower-4', 'name-tower'], tall = ['tower-2-*', ...top], six = ['six-*', 'shade-six']
  const shades = ['shade-*', 'share-*'], now = ['six*', 'crescent-up', ...shades]
  // the shade is drawn, and measured for that hour and place: no second one from the player's lamp
  const look = (turn, tilt, lens, light = 'paper') => ({ turn, tilt, lens, look: light, shadow: false })
  const town = ['block-*', 'water'], built = ['tower-*', 'name-tower', 'crescent', 'market', 'name-market']
  const over = look(0, 14, 0.5), hour = (id, aside, words, lit, ms) => w.step(id, { see: town, side: 't', aside, cover: 1.45, only: [...tall, ...lit], hide: ['six*', 'crescent-up', 'name-park', 'name-water', 'old-court'], lift: over, lit: ['park', 'pond', 'path', 'tree-*', 'trunk-*', 'bandstand*', 'tower-*', ...lit], hold: ['park', 'tower-1-*'], say: { kicker: 'June 21, 45° south', kickerColor: '#6E1F08', words, size: 0.1 }, ms })
  w.step('title', { see: town, side: 'r', cover: 1.95, broad: 1.45, hide: [...now, 'name-*'], layout: 'title', say: { kicker: 'Port Ellery · planning review', words: 'Eight blocks\nby the water', size: 0.13 }, ms: 3200 })
  w.step('homes', { see: town, side: 't', cover: 1.45, only: tall, hide: [...now, 'name-*', 'floors-*'], lit: built, dim: 0.3, say: { words: 'Two hundred homes,\nand a market hall', size: 0.08 }, ms: 3800 })
  w.step('noon', { aside: [-740, -640], see: town, side: 'l', along: 'start', cover: 1.8, only: [...tall, 'shade-noon'], hide: ['crescent-up', 'six*', 'name-water', 'name-park'], lift: look(-24, 45, 0.5), hold: ['tower-*', 'park'], say: { words: 'Seventeen\nfloors', size: 0.12 }, ms: 3700 })
  w.step('tower', { see: town, side: 'r', along: 'end', cover: 1.45, only: [...tall, 'shade-noon'], hide: ['crescent-up', 'six*', 'name-water', 'name-park', 'old-u', 'old-shed-*'], lift: look(24, 45, 1), lit: ['tower-*', 'name-tower'], hold: ['tower-*', 'floors-17'], say: { words: 'Sixty meters\nof homes', size: 0.1 }, ms: 3400 })
  hour('h10', [-420, -420], '10 am', ['shade-10', 'share-10'], 3300)
  hour('h12', [0, -420], 'Noon', ['shade-noon', 'share-noon'], 3100)
  hour('h2', [420, -420], '2 pm', ['shade-2', 'share-2'], 3200)
  w.step('fewer', { aside: [0, 780], see: town, side: 'l', along: 'end', cover: 1.6, only: ['tower-2-*', 'shade-11', 'share-11'], hide: ['crescent-up', 'six*', 'name-water', 'name-park', 'old-flat', 'old-row', 'old-church', 'spire'], lift: look(-24, 42, 0.75), hold: ['tower-1-*', 'tower-2-*', 'park'], say: { kicker: 'The same noon', words: 'Eleven\nfloors', size: 0.11 }, ms: 3500 })
  w.step('six', { see: town, side: 't', along: 'end', cover: 1.45, only: [...six, 'share-six'], hide: ['crescent-up', 'name-water', 'name-park', 'old-u', 'old-shed-*'], lift: look(-8, 36, 0.8), hold: ['tower-1-*', 'six-*', 'park'], say: { kicker: 'The same noon', words: 'Six floors', size: 0.11 }, ms: 3400 })
  w.step('crescent', { see: town, side: 'r', along: 'start', aside: [0, -120], cover: 1.45, only: [...six, 'crescent-up'], hide: ['name-water', 'old-shed-*', 'old-u'], lift: look(20, 38, 0.95, 'day'), lit: ['crescent*', 'market', 'name-market'], hold: ['crescent*', 'market'], say: { words: 'Over a third of\nthose homes move\nto a crescent', size: 0.075 }, ms: 4300 })
  w.step('close', { see: town, side: 'l', cover: 1.05, broad: 1.45, only: [...six, 'crescent-up'], hide: ['name-*', 'six-n'], layout: 'finale', say: { words: 'Six floors,\nfewer homes,\nsun at lunch.', note: 'Port Ellery is invented. The shade\nis measured from this drawing.', noteSize: 0.042, size: 0.12 }, ms: 5000 })
  return w
}
