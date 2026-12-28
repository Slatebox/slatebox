// "How deep is the ocean?": a school lesson. Flat it is a map of depths; in 3D the slate opens and the map is a hole
// eleven plates deep. Each plate is 1,000 meters. Animals are drawn far too large, and the walls far too steep (said on
// the slate). Facts: deepest point 10,935 m and zones at 200, 1,000, 4,000 and 6,000 m (NOAA); pressure there 1,086 bar,
// 1,071 times the air at sea level; sperm whales often dive to about 600 m (NOAA Fisheries); the snailfish was filmed at
// 8,336 m in the Izu-Ogasawara Trench in 2022 (Natural History Museum); Everest is 8,849 m high.
import { talk } from './kit.mjs'
import { along, band, blobPts, cap, circ, gear, poly, rand, rect, smooth, starPts } from './shapes.mjs'

const INK = '#EAF9F7', PLATE = 50, TOP = 11
const HALF = [560, 470, 405, 350, 300, 262, 226, 194, 160, 128, 98]
const FILLS = ['#86E3DA', '#4FC4CC', '#2E9DB8', '#1F7DA3', '#1A628C', '#164D76', '#123B61', '#0F2D4E', '#0C223E', '#09182F', '#060F20']
/** The stops of the fall: meters, where its number stands (x, y), its size, and how far above that depth. The last lies on the wall beside the submersible. */
const NUMBERS = [[600, 398, 452, 58], [1000, 690, 262, 58], [4000, 690, 408, 58], [6000, 700, 528, 52], [8336, 684, 596, 58], [10935, 452, 846, 46, 70]]
/** Where no living light is put: the numbers and the animals in the open water. */
const TAKEN = [[690, 408, 900, 478], [690, 500, 900, 580], [684, 590, 960, 804], [556, 520, 636, 700], [925, 570, 1075, 680], [730, 800, 950, 900]]
/** How high above the bottom a depth is. */
const at = (meters) => ((11000 - meters) / 1000) * PLATE

const WHALE = '<path d="M8 40C8 18 22 10 48 10H140C200 12 252 36 290 48L320 22C328 40 324 54 308 64C326 74 328 90 318 102L288 78C250 92 200 100 150 98H92C76 96 70 88 60 84H24C10 80 8 62 8 40Z" fill="#8FD3DA"/><path d="M26 84H60C70 88 76 96 92 98H128C96 108 40 104 26 84Z" fill="#CFEFEF"/><path d="M136 80L172 112L118 98Z" fill="#5FA9B8"/><circle cx="92" cy="66" r="5" fill="#06303C"/><path d="M16 24H52V30H16Z" fill="#164D76"/>'
const ANGLER = '<path d="M20 62C30 26 92 20 118 50L146 32V92L118 74C94 102 34 100 20 62Z" fill="#6A3FA0"/><path d="M30 66L74 62L36 82Z" fill="#EAF9F7"/><path d="M62 26C50 6 26 2 14 14L20 20C30 12 44 16 52 30Z" fill="#9A74D0"/><circle cx="14" cy="18" r="11" fill="#FFE45C"/><circle cx="58" cy="48" r="6" fill="#FFE45C"/>'
const SNAIL = '<path d="M40 16C80 -4 150 14 206 38C150 66 92 82 44 62Z" fill="#F29BBE"/><path d="M6 40C6 18 26 10 46 14C96 20 150 32 200 38C150 48 98 58 46 64C24 68 6 60 6 40Z" fill="#FBD9E5"/><path d="M44 44C64 44 78 54 74 66C62 72 46 62 44 44Z" fill="#F29BBE"/><circle cx="24" cy="32" r="5" fill="#2A1030"/>'
const SQUID = 'M560 560L596 520L632 560L620 566V620L636 690L614 640L608 700L596 644L584 700L578 640L556 690L572 620V566Z'

export function trench() {
  const w = talk({ name: 'trench', title: 'How deep is the ocean?', summary: 'A science lesson that opens the Mariana Trench on the slate, one plate for every 1,000 meters.', ground: '#03101F', ink: INK, font: 'Courier Prime', titleFont: 'Lora', kickerColor: '#7CFFE0' })
  const f = rand(5)
  w.path('floor', poly(rect(140, 40, 1320, 860)), { fill: '#020611', t: 14, as: 'sea floor' })
  // painted from the deepest up, so the flat slate reads as a chart of depths; what lives at a depth is painted with it,
  // under the plates above, so in 3D it stands that far down
  const layers = [], put = (top, draw) => layers.push([top, draw])
  ;[...HALF.entries()].reverse().forEach(([k, half]) => {
    const y0 = 90 + k * 26, wobble = (i) => Math.sin(i * 1.7 + k * 0.55) * (16 - k) + Math.sin(i * 0.8 + k) * (12 - k * 0.7), left = [], right = []
    for (let i = 0; i <= 10; i += 1) {
      const y = y0 + ((900 - y0) * i) / 10, open = half * Math.min(1, 0.5 + i * 0.14)
      left.push([800 - open + (i ? wobble(i) : half * 0.3), y]); right.push([800 + open + (i ? wobble(i + 4) : -half * 0.3), y])
    }
    put(14 + (TOP - k) * PLATE, () => w.path(`m${k}`, poly([[140, 40], [140, 900], ...along(left.slice().reverse(), 4), ...along(right, 4), [1460, 900], [1460, 40]]), { fill: FILLS[k], t: PLATE, b: 14 + (TOP - 1 - k) * PLATE, as: `${k + 1},000 meters` }))
  })
  // what lives where, each at its own depth
  put(at(600) + 20, () => w.art('whale', 330, 320, 330, 120, WHALE, { t: 20, b: at(600), form: 'relief' }))
  put(at(800) + 14, () => w.path('jelly', 'M940 420C940 370 1050 370 1050 420C1050 436 1036 430 1030 442L1024 510L1012 446L998 530L986 446L970 516L962 442C954 430 940 436 940 420Z', { fill: '#FF9AD5', t: 14, b: at(800), as: 'jellyfish', form: 'glow' }))
  put(at(3600) + 14, () => w.path('squid', SQUID, { fill: '#FF6B5E', t: 14, b: at(3600), as: 'squid' }))
  put(at(2000) + 16, () => w.art('angler', 925, 570, 150, 110, ANGLER, { t: 16, b: at(2000), form: 'relief' }))
  put(at(8336) + 12, () => w.art('snail', 700, 722, 210, 78, SNAIL, { t: 12, b: at(8336), form: 'relief' }))
  // the submersible, seen from above: runners, a round cabin with portholes, thrusters, two arms, and what its lamps light
  put(46, () => {
    w.path('sub-light', poly([[838, 838], [930, 800], [944, 848], [930, 896], [838, 858]]), { fill: '#FFF3B0', opacity: 0.4, t: 1, b: 15, kind: 'flat', as: 'lamp light' })
    for (const [i, y] of [[0, 822], [1, 868]]) w.strip(`sub-run-${i}`, cap(748, y, 92, 7), { fill: '#5B6B78', t: 6, b: 14, as: 'runner' })
    for (const [i, y] of [[0, 830], [1, 854]]) w.path(`sub-fan-${i}`, poly(rect(738, y, 20, 12)), { fill: '#24323E', t: 12, b: 26, as: 'thruster', form: 'slab' })
    w.path('sub', circ(796, 848, 46, 21), { fill: '#FFD23F', t: 34, b: 20, as: 'submersible', form: 'ball glossy' })
    w.path('sub-tail', poly([[752, 840], [778, 845], [778, 851], [752, 856]]), { fill: '#F26B3A', t: 18, b: 40, as: 'fin', form: 'slab' })
    w.path('port', circ(822, 848, 12), { fill: '#CFF6FF', t: 14, b: 42, as: 'window', form: 'ball glow' })
    for (const [i, x] of [[0, 782], [1, 802]]) w.path(`sub-port-${i}`, circ(x, 865, 5), { fill: '#CFF6FF', t: 6, b: 36, as: 'porthole', form: 'ball glow' })
    for (const [i, s] of [[0, -1], [1, 1]]) w.path(`sub-arm-${i}`, band([[828, 848 + s * 16], [852, 848 + s * 22], [872, 848 + s * 12], [882, 848 + s * 15]], [6, 5, 4, 6]), { fill: '#B9C7CF', t: 5, b: 24, as: 'arm', form: 'slab metal' })
  })
  put(at(0) + 44, () => { w.path('ship', poly([[1180, 180], [1360, 180], [1400, 210], [1360, 240], [1180, 240], [1160, 210]]), { fill: '#F4F1E6', t: 30, b: at(0) + 14, as: 'ship' }); w.path('ship-2', poly(rect(1200, 194, 60, 32)), { fill: '#FF6B5E', t: 26, b: at(0) + 44, as: 'bridge deck' }) })
  put(at(0) + 26, () => w.path('sun', gear(240, 150, 48, 12, 0.24), { fill: '#FFE45C', t: 12, b: at(0) + 14, as: 'sun', form: 'glow' }))
  for (let i = 0; i < 14; i += 1) {
    // in the open water, never in a wall and never on a number or an animal
    let [x, y] = [0, 0]
    do { x = 640 + f() * 330; y = 500 + f() * 330 } while (TAKEN.some(([left, top, right, bottom]) => x > left - 18 && x < right + 18 && y > top - 18 && y < bottom + 18))
    const d = poly(starPts(x, y, 12 + f() * 6, 4, 4)), wall = HALF.findIndex((half) => half < Math.abs(x - 800) + 40)
    const b = Math.max(60 + f() * 330, wall < 0 ? 0 : 14 + (TOP - wall) * PLATE + 4)
    put(b + 4, () => w.path(`spark-${i}`, d, { fill: ['#7CFFE0', '#FF9AD5', '#FFE45C'][i % 3], t: 4, b, as: 'living light', form: 'glow' }))
  }
  for (const [, draw] of layers.sort((a, b) => a[0] - b[0])) draw()
  const tag = (id, x, y, meters, words, color = '#06303C') => w.text(`depth-${id}`, x, y, 200, 30, words, { size: 24, weight: 700, color, b: at(meters) + 16, ax: 'left' })
  tag('0', 158, 236, 0, 'Sea level')
  // the number of each stop, standing in the water at its own depth: down the middle of the chart, the deepest beside the submersible
  for (const [meters, x, y, size, above = 16] of NUMBERS) w.text(`depth-${meters}`, x, y, Math.ceil(`${meters.toLocaleString('en-US')} m`.length * size * 0.6 * 1.03 + size * 1.2), Math.ceil(size * 1.15), `${meters.toLocaleString('en-US')} m`, { size, weight: 700, color: meters < 1000 ? '#FFFFFF' : '#7CFFE0', b: at(meters) + above, ax: 'left' })
  // the same depths as a cut through the water, true to scale: 1 unit is 20 meters. Everest stands on the bottom of it.
  // It lies right under the map, so that the camera never crosses an empty slate on its way there
  const EX = 300, EY = 1690
  const zone = (id, a, b, fill) => w[b - a < 500 ? 'strip' : 'path'](`zone-${id}`, poly(rect(EX - 380, EY + a / 20, 760, (b - a) / 20)), { fill, t: 24, as: 'depth zone' })
  zone('sun', 0, 200, '#FFE45C'); zone('twi', 200, 1000, FILLS[1]); zone('mid', 1000, 4000, FILLS[3]); zone('aby', 4000, 6000, FILLS[5]); zone('had', 6000, 10935, '#26407A')
  const foot = EY + 10935 / 20, k = 8849 / 20
  w.path('everest', poly([[-180, foot], [-128, foot - k * 0.46], [-108, foot - k * 0.5], [-60, foot - k], [-24, foot - k * 0.6], [2, foot - k * 0.5], [60, foot]].map(([x, y]) => [x + EX, y])), { fill: '#DCE9EE', t: 30, as: 'Everest' })
  w.path('everest-ice', poly([[-60, foot - k], [-92, foot - k * 0.66], [-70, foot - k * 0.72], [-56, foot - k * 0.62], [-40, foot - k * 0.72], [-30, foot - k * 0.66]].map(([x, y]) => [x + EX, y])), { fill: '#FFFFFF', t: 10, b: 30, as: 'ice' })
  w.text('everest-t', EX - 160, foot - 70, 200, 40, 'Everest', { size: 32, weight: 700, color: '#0F2D4E', b: 31 })
  w.path('everest-boat', poly([[EX + 170, EY - 34], [EX + 290, EY - 34], [EX + 274, EY], [EX + 188, EY]]) + poly(rect(EX + 204, EY - 62, 46, 24)), { fill: '#F4F1E6', t: 30, as: 'ship' })
  w.text('everest-sea', EX - 70, EY - 48, 260, 44, 'Sea level', { size: 34, weight: 700, ax: 'left' }); w.text('everest-top', EX - 40, EY + 70, 360, 50, '2 km of water', { size: 36, weight: 700, b: 25 })
  // for the last step: the animals, taken off the map, waiting to be put back
  const tray = (id, x, y) => w.path(`tray-${id}`, smooth(blobPts(x, y, 150, 74, (x + 2200) % 11, 0.1)), { fill: '#0F2D4E', t: 6, as: 'tray' })
  tray('a', -510, 600); tray('b', -170, 600); tray('c', -510, 800); tray('d', -170, 800)
  w.art('pick-whale', -620, 560, 220, 80, WHALE, { t: 14, b: 6, box: [330, 120] })
  w.art('pick-angler', -235, 552, 130, 95, ANGLER, { t: 14, b: 6, box: [150, 110] })
  w.art('pick-snail', -600, 767, 180, 67, SNAIL, { t: 14, b: 6, box: [210, 78] })
  w.path('pick-squid', SQUID.replace(/([ML])(\d+) (\d+)|V(\d+)/g, (_, c, x, y, v) => (v ? `V${(Number(v) - 610) * 0.72 + 800}` : `${c}${(Number(x) - 596) * 0.72 - 170} ${(Number(y) - 610) * 0.72 + 800}`)), { fill: '#FF6B5E', t: 14, b: 6, as: 'squid' })

  const life = ['whale', 'jelly', 'squid', 'angler', 'snail', 'spark-*'], picks = ['tray-*', 'pick-*'], chart = ['zone-*', 'everest*'], away = [...picks, ...chart]
  const deep = (turn, tilt, lens, look = 'night') => ({ turn, tilt, lens, look })
  const map = ['floor'], numbers = ['depth-600', 'depth-1000', 'depth-4000', 'depth-6000', 'depth-8336', 'depth-10935'], lamp = ['sub*', 'port']
  // the surface of the water, and what goes with it when we pass a depth: from there on nothing above us is left
  const above = (meters) => [...Array.from({ length: Math.floor(meters / 1000) }, (_, k) => `m${k}`), ...(meters >= 1000 ? ['ship*', 'sun', 'depth-0', 'whale', 'jelly'] : []), ...(meters >= 3000 ? ['angler'] : []), ...(meters >= 4000 ? ['squid'] : [])]
  w.step('title', { see: map, side: 'r', cover: 1.5, layout: 'title', hide: [...away, 'depth-0'], say: { kicker: 'Earth science · grade 9', words: 'How deep\nis the\nocean?', size: 0.16 }, ms: 3400 })
  w.step('everest', { see: chart, alone: chart, side: 'r', cover: 1.4, say: { words: 'Everest would\nfit, with 2 km of\nwater on top', size: 0.12 }, ms: 4200 })
  w.step('all', { aside: [0, -140], see: map, side: 't', cover: 2.1, hide: away, lift: deep(-8, 18, 0.5, 'dusk'), hold: ['m0'], say: { kicker: '1,000 meters a step', words: 'Here is\nall of it', size: 0.12 }, ms: 3700 })
  w.step('whale', { see: map, side: 't', along: 'end', cover: 1.4, hide: [...away, 'ship*'], only: ['depth-600'], lift: deep(25, 42, 0.9, 'dusk'), lit: ['whale', 'depth-600'], hold: ['whale', 'depth-600'], say: { words: 'Sperm whales\nhunt down here', size: 0.088 }, ms: 3400 })
  w.step('dark', { see: map, side: 'b', aside: [-450, 0], cover: 1.4, hide: [...away, ...above(1000)], only: ['depth-1000'], lift: deep(-25, 45, 0.85), lit: ['depth-1000', 'angler', 'squid', 'spark-*'], hold: ['depth-1000', 'angler', 'squid'], say: { words: 'No sunlight\nat all', size: 0.1 }, ms: 3600 })
  w.step('fall-4', { see: map, side: 'b', along: 'end', aside: [-180, 0], cover: 1.5, hide: [...away, ...above(4000), 'snail'], only: ['depth-4000'], lift: deep(-5, 24, 0.7), lit: ['depth-4000', 'spark-*', ...lamp], hold: ['depth-4000', 'sub'], say: { words: 'The abyss', size: 0.1 }, ms: 2900 })
  w.step('fall-6', { see: map, side: 'b', aside: [180, 30], cover: 1.6, hide: [...away, ...above(6000), 'snail'], only: ['depth-6000'], lift: deep(20, 34, 0.9), lit: ['depth-6000', 'spark-*', ...lamp], hold: ['depth-6000', 'sub'], say: { words: 'The last zone', size: 0.1 }, ms: 3100 })
  w.step('fish', { see: map, side: 'b', along: 'end', aside: [-300, 340], cover: 1.6, hide: [...away, ...above(8000)], only: ['depth-8336'], lift: deep(25, 45, 1), lit: ['snail', 'depth-8336'], hold: ['snail', 'depth-8336'], say: { words: 'The deepest fish\never filmed', note: 'Seen in 2022, in a trench south of Japan.', size: 0.088 }, ms: 4600 })
  w.step('floor', { see: map, side: 'r', along: 'end', aside: [-112, 527], cover: 1.7, hide: [...away, ...above(10000), ...life], only: ['depth-10935'], lift: deep(-14, 45, 0.95), lit: [...lamp, 'depth-10935', 'floor'], hold: ['sub', 'sub-light', 'sub-tail', 'depth-10935'], say: { kicker: 'Challenger Deep, the floor', words: '1,071 times the\npressure of the\nair you breathe', size: 0.085 }, ms: 5000 })
  w.step('up', { see: map, side: 't', along: 'end', aside: [0, -300], cover: 1.7, hide: [...away, 'jelly', 'angler', 'squid', 'spark-*'], only: numbers, lift: deep(25, 30, 0.5, 'day'), hold: ['m0'], say: { words: 'All the way\nback up', size: 0.11 }, ms: 3600 })
  w.step('place', { see: map, side: 'l', with: ['tray-*', 'pick-*'], along: 'start', out: 0.02, cover: 1.02, layout: 'finale', hide: [...life, ...chart, 'depth-0'], only: picks, say: { words: 'Now you\nplace them', note: 'In your own copy, drag each one\nto where it lives, then lift the\nslate. Not to scale.', noteSize: 0.034, size: 0.12 }, ms: 5200 })
  return w
}
