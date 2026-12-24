// "What we grow in 2027": a roadmap as a garden. Flat, the beds say when; in 3D the stems say how many people asked,
// and the most wanted thing turns out to be planted last. One unit of height is one person. The app, its people and
// the numbers are invented.
import { talk } from './kit.mjs'
import { along, band, blobPts, circ, gear, ngon, petals, poly, rand, smooth, starPts } from './shapes.mjs'

const G = '#0F3B2E', SOIL = '#1D5641', CORAL = '#FF6F59', SUN = '#FFC93C', LILAC = '#C7A6FF', WHITE = '#FFF7EA', PINK = '#FF9EC4', SKY = '#8FD3F4', LEAF = '#6FBF73', LIME = '#B7E07A'

export function garden() {
  const w = talk({ name: 'garden', title: 'What we grow in 2027', summary: 'A product roadmap as a garden: the beds are the quarters, the stems are how many people asked.', ground: G, ink: WHITE, font: 'Manrope', titleFont: 'Fraunces', kickerColor: LIME })
  const bed = (id, pts, name, x, y) => { w.path('bed-' + id, smooth(pts), { fill: SOIL, t: 10, as: 'garden bed', form: 'slab matte' }); w.text('bed-name-' + id, x, y, 150, 60, name, { size: 38, weight: 700, face: 'Fraunces', color: '#8CC7A6', kind: 'flat', b: 11 }); }
  bed('q1', [[60, 130], [200, 70], [380, 110], [420, 300], [370, 520], [220, 610], [80, 520], [40, 320]], 'Q1', 70, 520)
  bed('q2', [[470, 90], [640, 60], [800, 130], [810, 330], [720, 480], [560, 470], [460, 300]], 'Q2', 662, 84)
  bed('q3', [[860, 210], [1010, 120], [1180, 170], [1200, 400], [1110, 600], [930, 620], [840, 430]], 'Q3', 860, 520)
  bed('q4', [[1260, 80], [1430, 60], [1560, 170], [1570, 420], [1440, 560], [1290, 480], [1240, 260]], 'Q4', 1270, 440)
  // roots: the two pieces of work everything drinks from
  w.path('well', gear(620, 720, 84, 10, .14), { fill: '#2C7A5B', t: 14, as: 'gear' }); w.text('well-t', 545, 690, 150, 60, 'One account\nper home', { size: 21, weight: 700, b: 15, kind: 'flat' })
  w.path('well-2', poly(ngon(1010, 760, 80, 6, 0)), { fill: '#2C7A5B', t: 14, as: 'hexagon' }); w.text('well2-t', 935, 730, 150, 60, 'Works\noffline', { size: 21, weight: 700, b: 15, kind: 'flat' })
  // a flower: stem as tall as the number of people who asked
  const flower = (id, x, y, asks, words, draw, r = 74) => {
    const h = asks * 1.05; w.path('stem-' + id, poly(ngon(x, y + r * 0.92, 11, 6)), { fill: LEAF, t: h, b: 10, as: 'stem', form: 'slab' })
    w.path('leaf-' + id, smooth([[x + 40, y + 62], [x + 72, y + 104], [x + 128, y + 116], [x + 92, y + 72]]), { fill: LEAF, t: 6, b: 10 + h * .36, as: 'leaf' })
    draw(x, y, r, 10 + h); w.text('t-' + id, x - 66, y - 27, 132, 54, words, { size: 21, weight: 800, color: G, kind: 'flat', b: 10 + h + 27 })
  }
  const daisy = (fill, eye) => id => (x, y, r, z) => { w.path('bloom-' + id, petals(x, y, r * 1.12, 9, .62, .9), { fill, t: 14, b: z, as: 'daisy' }); w.path('eye-' + id, circ(x, y, r * .74), { fill: eye, t: 12, b: z + 14, as: 'circle' }); }
  const tulip = (fill, eye) => id => (x, y, r, z) => { w.path('bloom-' + id, petals(x, y, r * 1.16, 5, .66, 1), { fill, t: 14, b: z, as: 'five petals' }); w.path('eye-' + id, circ(x, y, r * .74), { fill: eye, t: 12, b: z + 14 }); }
  const spike = (fill, eye) => id => (x, y, r, z) => { w.path('bloom-' + id, poly(starPts(x, y, r * 1.2, r * .86, 14)), { fill, t: 14, b: z, as: 'sunburst' }); w.path('eye-' + id, circ(x, y, r * .76), { fill: eye, t: 12, b: z + 14 }); }
  const rose = (fill, eye) => id => (x, y, r, z) => { w.path('bloom-' + id, smooth(blobPts(x, y, r * 1.06, r * 1.06, id.length + 4, .1, 10)), { fill, t: 14, b: z, as: 'rose', form: 'slab' }); w.path('eye-' + id, smooth(blobPts(x, y, r * .8, r * .8, id.length + 9, .09, 9)), { fill: eye, t: 12, b: z + 14 }); }
  const put = (id, x, y, asks, words, kind, r) => flower(id, x, y, asks, words, kind(id), r)
  put('list', 180, 220, 64, 'Faster\nlists', daisy(WHITE, SUN)); put('dark', 300, 420, 38, 'Dark\nmode', tulip(LILAC, WHITE))
  put('scan', 580, 200, 92, 'Scan a\nreceipt', spike(SUN, '#FFE9A8')); put('voice', 712, 402, 30, 'Say it\naloud', rose(PINK, WHITE))
  put('swap', 980, 260, 71, 'Swaps', tulip(SKY, WHITE)); put('meal', 1080, 460, 118, 'Meal\nplans', daisy(CORAL, '#FFD9CF'))
  put('share', 1400, 200, 312, 'Shared\ncarts', spike(CORAL, '#FFD0C6'), 86); put('budget', 1440, 410, 146, 'A budget', rose(SUN, '#FFEFC2'))
  // ground cover, stepping stones, bees
  const f = rand(77); for (let i = 2; i < 7; i++) w.path('stone-' + i, smooth(blobPts(860 + i * 136, 856 - i * 20 + Math.sin(i * 1.9) * 16, 46, 28, i + 2, .12, 8)), { fill: '#3D7F65', t: 5, as: 'stepping stone' })
  for (let i = 0; i < 16; i++) { const [x, y] = [[100, 330], [150, 480], [350, 200], [240, 130], [520, 330], [760, 200], [660, 110], [880, 420], [1160, 280], [1010, 560], [900, 280], [1310, 330], [1530, 260], [1330, 130], [1500, 500], [330, 540]][i]; w.path('tuft-' + i, poly(starPts(x, y, 24, 9, 5 + i % 3, f() * 90)), { fill: [LIME, LEAF, '#4FA36B'][i % 3], t: 16, b: 10, as: 'tuft' }); }
  const bee = (id, x, y, z) => w.art('bee-' + id, x, y, 78, 60, [0, 0, 78, 60], '<ellipse cx="30" cy="17" rx="13" ry="17" fill="#DDF3FF"/><ellipse cx="50" cy="17" rx="13" ry="17" fill="#DDF3FF"/><ellipse cx="40" cy="38" rx="28" ry="17" fill="#FFC93C"/><path d="M30 22H37V54H30Z" fill="#2B2320"/><path d="M45 22H52V54H45Z" fill="#2B2320"/><circle cx="64" cy="36" r="6" fill="#2B2320"/>', { t: 9, b: z, as: 'bee drawing' })
  bee('a', 420, 640, 60); bee('b', 1130, 560, 120)
  // and three more on their way along the roots
  bee('c', 566, 548, 60); bee('d', 824, 624, 60); bee('e', 1030, 616, 60)
  // roots: drawn, tapered, never straight
  const root = (id, pts, a, b) => { const q = along(pts, 9); w.path('root-' + id, band(q, q.map((_, i) => a + (b - a) * i / q.length)), { fill: '#7FB86A', t: 7, as: 'root' }); }
  root('1', [[590, 660], [540, 590], [450, 600], [390, 540]], 20, 7); root('2', [[640, 650], [660, 590], [640, 520], [620, 478]], 18, 7)
  root('3', [[680, 670], [760, 610], [820, 560], [860, 500]], 18, 7); root('4', [[700, 735], [860, 690], [1100, 680], [1290, 640], [1380, 550]], 24, 7)
  root('5', [[1080, 730], [1180, 700], [1190, 620], [1130, 560]], 18, 7)
  // where shared carts goes in the end: the second bed, up by June, in a place of its own there
  w.path('new-bloom', poly(starPts(566, 384, 66, 48, 14)), { fill: CORAL, t: 14, b: 60, as: 'sunburst' }); w.path('new-eye', circ(566, 384, 43), { fill: '#FFD0C6', t: 12, b: 74, as: 'circle' }); w.text('new-words', 500, 357, 132, 54, 'Shared\ncarts', { size: 17, weight: 800, color: G, b: 87 })
  const moved = ['new-*'], share = ['stem-share', 'leaf-share', 'bloom-share', 'eye-share', 't-share'], up = (turn, tilt, lens) => ({ turn, tilt, lens, look: 'dusk' })
  const beds = ['bed-*', 'well*', 'stone-*']
  w.step('title', { see: beds, side: 'r', cover: 1.7, broad: 1.45, layout: 'title', hide: moved, say: { kicker: 'Fernway · roadmap', words: 'What\nwe grow\nin 2027', size: 0.17 }, ms: 4200 })
  w.step('beds', { see: beds, side: 'l', cover: 1.35, broad: 1.08, only: ['bee-c', 'bee-d', 'bee-e'], hide: moved, say: { words: 'Two\nthings\na season', size: 0.14 } })
  w.step('asked', { see: beds, side: 't', cover: 1.35, hide: [...moved, 'well-t'], lift: up(-18, 45, 0.6), hold: ['bloom-*'], say: { kicker: 'Taller stem, more requests', words: '312 people asked.\nWe planted it last', size: 0.085 }, ms: 6500 })
  w.step('roots', { see: beds, side: 't', along: 'end', out: 0.1, cover: 1.35, hide: moved, lift: up(14, 42, 0.85), lit: ['well', 'well-t', 'root-4', 'root-1', 'root-2', 'root-3', ...share, 'bed-*', 'stone-*', 'bloom-*', 'eye-*'], hold: ['well', 'root-4', 'bloom-*', 'bed-*'], dim: 0.4, say: { words: 'It waits on one\naccount per home', size: 0.085 } })
  w.step('most', { see: beds, side: 'b', along: 'middle', out: 0.42, cover: 2.6, hide: moved, lift: up(-14, 45, 0.75), hold: ['well', 'well-2', 'bloom-list', 'bloom-scan', 'bloom-meal'], say: { words: 'Every season\ndrinks from it', size: 0.09 } })
  w.step('close', { see: beds, side: 'b', cover: 1.3, broad: 1.45, layout: 'finale', only: moved, hide: share, say: { words: 'Roots in winter.\nCarts by June.', note: 'Fernway is invented.', size: 0.12 } })
  return w
}
