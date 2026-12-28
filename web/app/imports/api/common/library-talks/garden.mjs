// "What we grow in 2027": a roadmap as a garden. Flat, the beds say when; in 3D the stems say how many people asked,
// and the most wanted thing turns out to be planted last; then the camera goes under the ground to the roots, which is
// why. One unit of height is one person. The app, its people and the numbers are invented.
import { talk } from './kit.mjs'
import { along, band, blobPts, circ, gear, ngon, petals, poly, rand, smooth, starPts } from './shapes.mjs'

const G = '#0F3B2E', SOIL = '#1D5641', CORAL = '#FF6F59', SUN = '#FFC93C', LILAC = '#C7A6FF', WHITE = '#FFF7EA', PINK = '#FF9EC4', SKY = '#8FD3F4', LEAF = '#6FBF73', LIME = '#B7E07A'
/** How deep the roots lie: the soil and all that grows in it stand this far over them. */
const DEEP = 120

export function garden() {
  const w = talk({ name: 'garden', title: 'What we grow in 2027', summary: 'A product roadmap as a garden: the beds are the quarters, the stems are how many people asked.', ground: G, ink: WHITE, font: 'Manrope', titleFont: 'Fraunces', kickerColor: LIME })
  // the wells and roots are drawn before the beds: they lie under them, on the slate as in 3D
  const bed = (id, pts, name, x, y) => { w.path('bed-' + id, smooth(pts), { fill: SOIL, t: 10, b: DEEP, as: 'garden bed', form: 'slab matte' }); w.text('bed-name-' + id, x, y, 150, 60, name, { size: 38, weight: 700, face: 'Fraunces', color: '#8CC7A6', kind: 'flat', b: DEEP + 11 }); }
  // roots: the two pieces of work everything drinks from
  w.path('well', gear(620, 720, 84, 10, .14), { fill: '#2C7A5B', t: 14, as: 'gear' }); w.text('well-t', 545, 690, 150, 60, 'One account\nper home', { size: 21, weight: 700, b: 15, kind: 'flat' })
  w.path('well-2', poly(ngon(1010, 760, 80, 6, 0)), { fill: '#2C7A5B', t: 14, as: 'hexagon' }); w.text('well2-t', 935, 730, 150, 60, 'Works\noffline', { size: 21, weight: 700, b: 15, kind: 'flat' })
  // roots: drawn, tapered, never straight
  const root = (id, pts, a, b) => { const q = along(pts, 9); w.path('root-' + id, band(q, q.map((_, i) => a + (b - a) * i / q.length)), { fill: '#7FB86A', t: 7, as: 'root' }); }
  root('1', [[590, 660], [540, 590], [450, 600], [390, 540]], 20, 7); root('2', [[640, 650], [660, 590], [640, 520], [620, 478]], 18, 7)
  root('3', [[680, 670], [760, 610], [820, 560], [860, 500]], 18, 7); root('4', [[700, 735], [860, 690], [1100, 680], [1290, 640], [1380, 550]], 24, 7)
  root('5', [[1080, 730], [1180, 700], [1190, 620], [1130, 560]], 18, 7)
  // from the roots up to a stem of each season: seen only under the ground, for the bed lies over them
  for (const [id, x, y] of [['q1', 300, 494], ['q2', 712, 476], ['q3', 980, 334], ['q4', 1400, 285]]) w.path('tap-' + id, poly(ngon(x, y, 9, 6)), { fill: '#7FB86A', t: DEEP - 8, b: 7, as: 'root going up', form: 'slab' })
  bed('q1', [[60, 130], [200, 70], [380, 110], [420, 300], [370, 520], [220, 610], [80, 520], [40, 320]], 'Q1', 70, 520)
  bed('q2', [[470, 90], [640, 60], [800, 130], [810, 330], [720, 480], [560, 470], [460, 300]], 'Q2', 662, 84)
  bed('q3', [[860, 210], [1010, 120], [1180, 170], [1200, 400], [1110, 600], [930, 620], [840, 430]], 'Q3', 860, 520)
  bed('q4', [[1260, 80], [1430, 60], [1560, 170], [1570, 420], [1440, 560], [1290, 480], [1240, 260]], 'Q4', 1290, 450)
  // a flower: stem as tall as the number of people who asked. Its name lies in its eye, so that it goes where the flower goes
  const flower = (id, x, y, asks, words, draw, r = 88) => {
    const h = asks * 1.05; w.path('stem-' + id, poly(ngon(x, y + r * 0.92, 11, 6)), { fill: LEAF, t: h, b: DEEP + 10, as: 'stem', form: 'slab' })
    w.path('leaf-' + id, smooth([[x + 40, y + 62], [x + 72, y + 104], [x + 128, y + 116], [x + 92, y + 72]]), { fill: LEAF, t: 6, b: DEEP + 10 + h * .36, as: 'leaf' })
    // a second leaf on the two that are looked at from the side their number is not on
    if (id === 'voice' || id === 'share') w.path('leaf-' + id + '-b', smooth([[x - 40, y + 70], [x - 74, y + 104], [x - 132, y + 100], [x - 88, y + 66]]), { fill: LEAF, t: 6, b: DEEP + 10 + h * .62, as: 'leaf' })
    draw(x, y, r, DEEP + 10 + h); w.text('t-' + id, x - 64, y - 40, 128, 80, words, { size: 31, weight: 800, color: G, kind: undefined, form: 'lies', b: DEEP + 10 + h + 32 })
  }
  const daisy = (fill, eye) => id => (x, y, r, z) => { w.path('bloom-' + id, petals(x, y, r * 1.12, 9, .62, .9), { fill, t: 14, b: z, as: 'daisy' }); w.path('eye-' + id, circ(x, y, r * .74), { fill: eye, t: 12, b: z + 14 }); }
  const tulip = (fill, eye) => id => (x, y, r, z) => { w.path('bloom-' + id, petals(x, y, r * 1.16, 5, .66, 1), { fill, t: 14, b: z, as: 'five petals' }); w.path('eye-' + id, circ(x, y, r * .74), { fill: eye, t: 12, b: z + 14 }); }
  const spike = (fill, eye) => id => (x, y, r, z) => { w.path('bloom-' + id, poly(starPts(x, y, r * 1.2, r * .86, 14)), { fill, t: 14, b: z, as: 'sunburst' }); w.path('eye-' + id, circ(x, y, r * .76), { fill: eye, t: 12, b: z + 14 }); }
  const rose = (fill, eye) => id => (x, y, r, z) => { w.path('bloom-' + id, smooth(blobPts(x, y, r * 1.06, r * 1.06, id.length + 4, .1, 10)), { fill, t: 14, b: z, as: 'rose', form: 'slab' }); w.path('eye-' + id, smooth(blobPts(x, y, r * .8, r * .8, id.length + 9, .09, 9)), { fill: eye, t: 12, b: z + 14 }); }
  const put = (id, x, y, asks, words, kind, r) => flower(id, x, y, asks, words, kind(id), r)
  put('list', 180, 220, 64, 'Faster\nlists', daisy(WHITE, SUN)); put('dark', 300, 420, 38, 'Dark\nmode', tulip(LILAC, WHITE))
  put('scan', 580, 200, 92, 'Scan a\nreceipt', spike(SUN, '#FFE9A8')); put('voice', 712, 402, 30, 'Say it\naloud', rose(PINK, WHITE))
  put('swap', 980, 260, 71, 'Swaps', tulip(SKY, WHITE)); put('meal', 1080, 460, 118, 'Meal\nplans', daisy(CORAL, '#FFD9CF'))
  put('share', 1400, 200, 312, 'Shared\ncarts', spike(CORAL, '#FFD0C6'), 96); put('budget', 1440, 410, 146, 'A\nbudget', rose(SUN, '#FFEFC2'))
  // ground cover, stepping stones, bees
  const f = rand(77); for (let i = 2; i < 7; i++) w.path('stone-' + i, smooth(blobPts(860 + i * 136, 856 - i * 20 + Math.sin(i * 1.9) * 16, 46, 28, i + 2, .12, 8)), { fill: '#3D7F65', t: 5, b: DEEP, as: 'stepping stone' })
  for (let i = 0; i < 16; i++) { const [x, y] = [[100, 330], [150, 480], [350, 200], [240, 130], [520, 330], [760, 200], [660, 110], [1150, 300], [1170, 540], [1010, 560], [900, 280], [1310, 330], [1530, 260], [1330, 130], [1500, 500], [330, 540]][i]; w.path('tuft-' + i, poly(starPts(x, y, 24, 9, 5 + i % 3, f() * 90)), { fill: [LIME, LEAF, '#4FA36B'][i % 3], t: 16, b: DEEP + 10, as: 'tuft' }); }
  const bee = (id, x, y, z) => w.art('bee-' + id, x, y, 78, 60, [0, 0, 78, 60], '<ellipse cx="30" cy="17" rx="13" ry="17" fill="#DDF3FF"/><ellipse cx="50" cy="17" rx="13" ry="17" fill="#DDF3FF"/><ellipse cx="40" cy="38" rx="28" ry="17" fill="#FFC93C"/><path d="M30 22H37V54H30Z" fill="#2B2320"/><path d="M45 22H52V54H45Z" fill="#2B2320"/><circle cx="64" cy="36" r="6" fill="#2B2320"/>', { t: 9, b: z, as: 'bee drawing' })
  bee('a', 420, 640, DEEP + 60); bee('b', 1130, 590, DEEP + 120)
  // and three more on their way along the roots
  bee('c', 566, 548, DEEP + 60); bee('d', 824, 624, DEEP + 60); bee('e', 1030, 616, DEEP + 60)
  // where shared carts goes in the end: the second bed, up by June, in a place of its own there
  w.path('new-bloom', poly(starPts(538, 392, 74, 58, 14)), { fill: CORAL, t: 14, b: DEEP + 60, as: 'sunburst' }); w.path('new-eye', circ(538, 392, 52), { fill: '#FFD0C6', t: 12, b: DEEP + 74, as: 'circle' }); w.text('new-words', 472, 361, 132, 62, 'Shared\ncarts', { size: 28, weight: 800, color: G, b: DEEP + 87 })
  // how many asked, beside the three flowers that are visited, at the height of their bloom
  for (const [id, x, y, asks, size] of [['voice', 798, 366, 30, 78], ['meal', 834, 470, 118, 78], ['share', 1522, 124, 312, 134]]) w.text('n-' + id, x, y, size * 2, size * 1.1, String(asks), { size, weight: 700, face: 'Fraunces', kind: undefined, form: 'stands', b: DEEP + 14 + asks * 1.05 })
  // what a season drinks: one line from the well through the four beds
  w.link('well', 'tap-q1', { color: LIME, width: 7, arrow: false }); w.link('tap-q1', 'tap-q2', { color: LIME, width: 7, arrow: false }); w.link('tap-q2', 'tap-q3', { color: LIME, width: 7, arrow: false }); w.link('tap-q3', 'tap-q4', { color: LIME, width: 7, arrow: false })
  const moved = ['new-*'], beds = ['bed-*', 'well*', 'stone-*'], flowers = ['stem-*', 'leaf-*', 'bloom-*', 'eye-*', 't-*'], ground = ['bed-*', 'stone-*', 'tuft-*', 'bee-*'], of = (id) => ['stem-', 'leaf-', 'bloom-', 'eye-', 't-'].map((part) => part + id).concat(id === 'voice' || id === 'share' ? 'leaf-' + id + '-b' : [])
  const up = (id, { turn, tilt, lens, look, move = 'rise', hide = [], ...step }) => w.step(id, { see: beds, cover: 1.2, lift: { move, turn, tilt, lens, look }, hide: [...moved, 'tap-*', ...hide], ...step })
  // one flower with its number, alone in its bed
  const one = (id, { hide, ...step }) => up(id, { only: ['n-' + id], hide: [...hide, ...['list', 'dark', 'scan', 'voice', 'swap', 'meal', 'share', 'budget'].filter((other) => other !== id).flatMap(of)], lit: [...of(id), 'n-' + id], hold: ['stem-' + id, 'bloom-' + id, 'n-' + id], dim: 0.35, ...step })
  w.step('title', { see: beds, hold: ['bed-q2', 'bed-q3'], side: 'r', cover: 1.7, broad: 1.45, layout: 'title', phoneSee: ['bed-q2', 'bed-q3'], hide: [...moved, 'tap-*', 't-*', 'well-t', 'well2-t', 'bed-name-*'], say: { kicker: 'Fernway · roadmap', words: 'What\nwe grow\nin 2027', size: 0.14 }, ms: 3000 })
  w.step('beds', { see: beds, side: 'l', cover: 1.1, broad: 1.1, only: ['bee-c', 'bee-d', 'bee-e'], phoneSee: ['bed-q2', 'bed-q3'], hide: [...moved, 'tap-*', 'well-t', 'well2-t'], say: { words: 'Two things\na season', size: 0.09 }, ms: 2900 })
  up('asked', { turn: -22, tilt: 45, lens: 0.55, look: 'day', side: 't', along: 'end', hide: ['well*', 'root-*', 'tap-*'], hold: ['bloom-*', 'bed-*'], say: { words: 'Taller stem,\nmore requests', size: 0.085 }, ms: 3300 })
  one('voice', { cover: 1.42, turn: 20, tilt: 40, lens: 0.65, look: 'dusk', hide: ['well*', 'root-*'], side: 'l', along: 'start', say: { words: 'Say it aloud', size: 0.08 }, ms: 3200 })
  one('meal', { cover: 1.42, turn: -15, tilt: 42, lens: 0.7, look: 'dusk', hide: ['well*', 'root-*'], side: 'r', along: 'start', say: { words: 'Meal plans', size: 0.08 }, ms: 3300 })
  one('share', { turn: 25, tilt: 45, lens: 0.7, look: 'dusk', hide: ['well*', 'root-*'], side: 't', along: 'start', say: { words: 'Most asked.\nPlanted last', size: 0.095 }, ms: 3800 })
  up('roots', { turn: -20, tilt: 34, lens: 0.8, look: 'night', side: 'l', along: 'end', hide: [...flowers, ...ground, 'bed-name-*'], hold: ['well', 'root-*'], say: { words: 'It waits on one\naccount per home', size: 0.08 }, ms: 3600 })
  w.step('drinks', { see: beds, cover: 1.2, lift: { move: 'follow', turn: 18, tilt: 28, lens: 0.5, look: 'dusk' }, side: 'r', along: 'end', hide: [...moved, ...ground, 'leaf-share*', 't-*'], lit: ['well', 'well-t', 'tap-*', 'root-*', ...flowers], hold: ['bloom-*', 'well', 'root-4'], say: { words: 'Every season\ndrinks from it', size: 0.08 }, ms: 3300 })
  w.step('close', { see: beds, side: 'b', along: 'middle', cover: 1.3, broad: 1.1, layout: 'finale', only: moved, phoneSee: ['bed-q2', 'bed-q3'], tall: 'b', hide: [...of('share'), 'tap-*', 'well-t', 'well2-t'], say: { words: 'Roots in winter.\nCarts by June.', note: 'Fernway is invented.', noteSize: 0.036, size: 0.074 }, ms: 4800 })
  return w
}
