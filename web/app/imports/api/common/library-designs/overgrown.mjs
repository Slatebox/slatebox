// A plant shop's sale. The stock has closed in on the headline from every side, and somebody in there is still holding up the price.
import { SHAPES, badge, brushes, describe, drawing, group, page, path, r1, rect, smooth, words } from './kit.mjs'

const C = Object.freeze({
  pink: '#ff9dc0', deep: '#0a3324', forest: '#0f5239', leaf: '#1d8a56', fern: '#54b765', lime: '#bfe05a', pale: '#e6f3a8', sun: '#ffd23f', coral: '#ff5a36', wood: '#a65a2a', skin: '#8a4a2c', cuff: '#fff4e2',
})
const { fill, line } = brushes(C)
const HEAD = 'Abril Fatface'
const TEXT = 'Space Grotesk'

const put = (marks, x, y, s, turn) => group(marks, `translate(${r1(x)} ${r1(y)}) rotate(${r1(turn)}) scale(${s})`)

// ─── Leaves, each growing up from its stem at (0, 0), about 400 long ───────────────────────────
/** A split leaf: a heart cut to the rib between its fingers, with a few holes along the rib. */
function monstera(body, rib) {
  const edge = (t) => 172 * Math.sin(Math.PI * Math.min(1, t * 0.94 + 0.1)) ** 0.72
  const y = (t) => 46 - 440 * t
  const fingers = [[0.0, 0.17], [0.2, 0.34], [0.37, 0.51], [0.54, 0.67], [0.7, 0.84]]
  let d = `M0 ${y(0.1)}`
  const side = (dir) => fingers.map(([a, b]) => {
    const [xa, xb, lift] = [edge(a) * dir, edge(b) * dir, 0.05]
    return `L${r1(dir * 22)} ${r1(y(a + 0.07))}C${r1(xa * 0.5)} ${r1(y(a - lift * 0.4))} ${r1(xa * 0.8)} ${r1(y(a - lift * 0.6))} ${r1(xa)} ${r1(y(a + lift * 0.4))}C${r1(xa * 1.08)} ${r1(y(a + lift * 1.4))} ${r1(xb * 1.1)} ${r1(y(b + lift * 0.4))} ${r1(xb * 0.98)} ${r1(y(b + lift))}C${r1(xb * 0.7)} ${r1(y(b + lift * 0.4))} ${r1(xb * 0.4)} ${r1(y(b + lift * 0.2))} ${r1(dir * 20)} ${r1(y(b + 0.07))}`
  }).join('')
  d += `${side(1)}L16 ${y(0.9)}C60 ${y(0.92)} 40 ${y(1)} 0 ${y(1.08)}Z`
  const left = `M0 ${y(0.1)}${side(-1)}L-16 ${y(0.9)}C-60 ${y(0.92)} -40 ${y(1)} 0 ${y(1.08)}Z`
  let veins = `M0 120C4 40 -2 -200 0 ${y(1)}`
  for (const [a, b] of fingers) for (const dir of [1, -1]) veins += `M0 ${r1(y((a + b) / 2 + 0.02))}Q${r1(edge((a + b) / 2) * 0.4 * dir)} ${r1(y((a + b) / 2 + 0.045))} ${r1(edge((a + b) / 2) * 0.82 * dir)} ${r1(y((a + b) / 2 + 0.03))}`
  return path(d, fill(body)) + path(left, fill(body)) + path(veins, line(rib, 6))
}
/** A long paddle of a leaf, ribbed, with a tear or two. */
function banana(body, rib, long = 560, wide = 96) {
  const half = (t) => wide * Math.sin(Math.PI * Math.min(1, 0.06 + t * 0.94)) ** 0.62
  const right = Array.from({ length: 15 }, (_, i) => [half(i / 14), -long * (i / 14)])
  const outline = [...right, ...right.slice(1, -1).reverse().map(([x, y]) => [-x, y])]
  let ribs = ''
  for (let i = 1; i < 15; i++) { const t = i / 15.5; const h = half(Math.min(1, t + 0.05)); ribs += `M0 ${r1(-long * t)}Q${r1(h * 0.6)} ${r1(-long * (t + 0.012))} ${r1(h * 0.93)} ${r1(-long * (t + 0.05))}M0 ${r1(-long * t)}Q${r1(-h * 0.6)} ${r1(-long * (t + 0.012))} ${r1(-h * 0.93)} ${r1(-long * (t + 0.05))}` }
  return path(smooth(outline, true), fill(body)) + path(ribs, line(rib, 3.5, 0.8)) + path(`M0 110L0 ${-long * 0.97}`, line(rib, 9))
}
/** A frond: pairs of leaflets down a bent stem. */
function frond(body, rib, count = 13, long = 520, spread = 168) {
  let marks = path(`M0 60Q18 ${-long / 2} 0 ${-long}`, line(rib, 8))
  for (let i = 0; i <= count; i++) {
    const t = i / count
    const [x, y] = [18 * 2 * t * (1 - t), 20 - (long + 10) * t]
    const size = spread * (0.42 + 0.58 * Math.sin(Math.PI * (0.18 + t * 0.78)))
    for (const dir of [1, -1]) marks += group(path(`M0 0C${r1(size * 0.3)} -20 ${r1(size * 0.75)} -18 ${r1(size)} 0C${r1(size * 0.72)} 14 ${r1(size * 0.28)} 15 0 0Z`, fill(body)), `translate(${r1(x)} ${r1(y)}) scale(${dir} 1) rotate(${r1(-22 - t * 42)})`)
  }
  return marks
}
/** An oval leaf painted with stripes, as if by hand. */
function striped(body, stripe) {
  let marks = path('M0 40C-120 -10 -140 -210 0 -380C140 -210 120 -10 0 40Z', fill(body))
  for (let i = 0; i < 7; i++) {
    const [y, w] = [-20 - i * 45, 88 * Math.sin(Math.PI * (0.24 + i * 0.105))]
    for (const dir of [1, -1]) marks += path(`M${dir * 9} ${y}C${r1(dir * w * 0.5)} ${y - 8} ${r1(dir * w * 0.8)} ${y - 26} ${r1(dir * w)} ${y - 44}C${r1(dir * w * 0.72)} ${y - 40} ${r1(dir * w * 0.4)} ${y - 26} ${dir * 9} ${y - 15}Z`, fill(stripe))
  }
  return marks + path('M0 120L0 -350', line(stripe, 6))
}
/** Tall blades with a pale edge. */
const blade = (body, edge, long, lean) => path(`M-34 40C-44 ${-long * 0.4} ${lean - 34} ${-long * 0.7} ${lean} ${-long}C${lean + 26} ${-long * 0.7} 44 ${-long * 0.4} 34 40Z`, fill(edge)) + path(`M-21 40C-28 ${-long * 0.4} ${lean - 20} ${-long * 0.68} ${lean} ${-long * 0.9}C${lean + 12} ${-long * 0.68} 28 ${-long * 0.4} 21 40Z`, fill(body))
/** A flower like a bird's crest. */
const crest = () => path('M-6 340C-10 200 0 60 10 0', line('lime', 15)) + path('M-34 14C20 -30 110 -40 190 -14C130 26 50 44 -20 38Z', fill('forest')) + path('M20 -8C6 -70 16 -130 48 -176C62 -120 60 -60 46 -14Z', fill('coral')) + path('M50 -14C54 -70 86 -118 130 -146C126 -92 108 -48 76 -14Z', fill('sun')) + path('M78 -14C96 -52 134 -80 178 -90C162 -52 134 -26 104 -12Z', fill('coral'))

/** The hand still in there, holding up a stick; the sign on it is a note of its own. */
const held = (x, y, up, s = 1) => rect(x - 9 * s, y - up, 18 * s, up + 70 * s, fill('wood'), 6) + group(
  path('M-46 250L-40 66L44 66L58 250Z', fill('cuff')) + path('M-42 92L48 92', line('coral', 12)) + path('M-34 78C-46 40 -46 4 -34 -22C-18 -40 30 -40 40 -20C52 6 50 44 40 78Z', fill('skin'))
  + [-22, 2, 26, 49].map((fy) => rect(-46, fy - 15, 72, 23, fill('skin'), 11) + path(`M-38 ${fy + 9}L20 ${fy + 9}`, line('deep', 3, 0.45))).join('') + path('M42 34C62 14 56 -20 34 -40C22 -48 10 -36 20 -24C28 -10 24 8 18 20', fill('skin')) + path('M34 -40C22 -48 10 -36 20 -24C27 -12 25 2 20 14', line('deep', 3, 0.4)),
  `translate(${x} ${y}) scale(${s})`)

const over = (at) => words('overgrown', { text: 'Over\ngrown', font: HEAD, color: C.deep, align: 'middle', tall: 0.82, spacing: 0.012, role: 'title', ...at })
const plea = (at) => words('plea', { text: 'We can’t find the register.\nTake a few plants, please.', font: TEXT, weight: 700, color: C.deep, align: 'middle', tall: 1.28, ...at })
const shop = (at) => words('shop', { text: 'The Potting Shed, Quill Lane', font: TEXT, weight: 500, color: C.deep, align: 'middle', tall: 1.28, ...at })
const sign = (x, y, d) => badge('sign', { x, y, d, text: '30%\noff', size: Math.round(d * 0.235), font: HEAD, color: C.deep, fill: C.sun, tall: 0.92, turn: -8 })

function post() {
  const { width: W, height: H } = SHAPES.post
  const top = put(banana('forest', 'leaf', 620, 104), 30, -190, 1, 160) + put(banana('forest', 'leaf', 560, 100), 1060, -190, 1, 202) + put(frond('leaf', 'forest'), 310, -285, 1, 172) + put(frond('leaf', 'forest'), 806, -215, 0.95, 192)
    + put(monstera('leaf', 'deep'), -70, 90, 1.02, 112) + put(monstera('fern', 'forest'), 1140, 60, 1, 246) + put(striped('forest', 'lime'), 500, -210, 1, 186) + put(striped('leaf', 'pale'), 180, -160, 0.95, 160) + put(crest(), 900, 90, 0.9, 196)
  const bottom = put(banana('forest', 'leaf', 620, 110), -60, 1500, 1, 28) + put(banana('forest', 'leaf', 640, 110), 1150, 1500, 1, -26) + put(frond('leaf', 'forest'), 300, 1560, 1.05, 6) + put(frond('leaf', 'forest'), 660, 1590, 1.05, -6)
    + put(blade('forest', 'lime', 420, 24), 470, 1430, 1, -6) + put(blade('leaf', 'lime', 360, -20), 545, 1430, 1, 8) + put(monstera('fern', 'forest'), -30, 1330, 1.05, 48) + put(monstera('leaf', 'deep'), 1110, 1340, 1.08, -52) + put(striped('forest', 'lime'), 250, 1460, 0.95, 22) + put(crest(), 330, 1240, 0.95, -10)
  return [
    page(SHAPES.post, C.pink),
    drawing('leaves_top', { x: 0, y: 0, w: W, h: 760, marks: top, palette: C, says: 'Leaves hanging down over the page' }),
    drawing('leaves_bottom', { x: 0, y: 800, w: W, h: H - 800, marks: bottom, palette: C, says: 'Leaves growing up over the page' }),
    drawing('hand', { x: 640, y: 1040, w: 320, h: 310, marks: held(806, 1216, 130, 0.94) + put(striped('leaf', 'pale'), 716, 1580, 0.95, 8) + put(striped('forest', 'lime'), 900, 1570, 0.9, -8), palette: C, says: 'A hand holding up a sign from among the leaves' }),
    sign(806, 1040, 214),
    over({ x: 218, y: 330, w: 644, h: 454, valign: 'middle', size: 204 }),
    plea({ x: 44, y: 776, w: 992, h: 110, valign: 'top', size: 37 }),
    shop({ x: 146.5, y: 874, w: 787, h: 56, valign: 'top', size: 35 }),
  ]
}

function story() {
  const { width: W, height: H } = SHAPES.story
  const top = put(banana('forest', 'leaf', 620, 104), 30, -190, 1, 160) + put(banana('forest', 'leaf', 560, 100), 1060, -190, 1, 202) + put(frond('leaf', 'forest'), 310, -285, 1, 172) + put(frond('leaf', 'forest'), 806, -215, 0.95, 192)
    + put(monstera('leaf', 'deep'), -70, 90, 1.02, 112) + put(monstera('fern', 'forest'), 1140, 60, 1, 246) + put(striped('forest', 'lime'), 500, -210, 1, 186) + put(striped('leaf', 'pale'), 180, -160, 0.95, 160) + put(crest(), 900, 90, 0.9, 196)
  const bottom = put(banana('forest', 'leaf', 760, 124), -60, 1960, 1.15, 26) + put(banana('forest', 'leaf', 760, 124), 1140, 1960, 1.15, -26) + put(frond('leaf', 'forest'), 280, 2010, 1.35, 4) + put(frond('leaf', 'forest'), 760, 2030, 1.35, -6)
    + put(blade('forest', 'lime', 620, 30), 440, 1960, 1.1, -6) + put(blade('leaf', 'lime', 520, -24), 540, 1960, 1.1, 6) + put(monstera('fern', 'forest'), -40, 1840, 1.35, 44) + put(monstera('leaf', 'deep'), 1120, 1840, 1.4, -48) + put(striped('forest', 'lime'), 210, 2000, 1.3, 20) + put(crest(), 300, 1660, 1.2, -10)
  return [
    page(SHAPES.story, C.pink),
    drawing('leaves_top', { x: 0, y: 0, w: W, h: 760, marks: top, palette: C, says: 'Leaves hanging down over the page' }),
    drawing('leaves_bottom', { x: 0, y: 1100, w: W, h: H - 1100, marks: bottom, palette: C, says: 'Leaves growing up over the page' }),
    drawing('hand', { x: 480, y: 1180, w: 480, h: 740, marks: held(710, 1510, 260, 1.35) + put(striped('leaf', 'pale'), 590, 2040, 1.25, 8) + put(striped('forest', 'lime'), 850, 2030, 1.2, -10), palette: C, says: 'A hand holding up a sign from among the leaves' }),
    sign(710, 1146, 280),
    over({ x: 209, y: 322, w: 662, h: 475, valign: 'middle', size: 212 }),
    plea({ x: 90, y: 794, w: 900, h: 126, size: 41 }),
    shop({ x: 90, y: 908, w: 900, h: 76, size: 37 }),
  ]
}

function wide() {
  const { width: W, height: H } = SHAPES.wide
  const top = put(banana('forest', 'leaf', 620, 104), 30, -190, 1, 160) + put(banana('forest', 'leaf', 560, 100), 1890, -170, 1, 204) + put(frond('leaf', 'forest'), 380, -285, 1, 172) + put(frond('leaf', 'forest'), 1520, -250, 1, 190) + put(frond('leaf', 'forest'), 960, -385, 1, 180)
    + put(monstera('leaf', 'deep'), -70, 90, 1.02, 112) + put(monstera('fern', 'forest'), 1980, 60, 1, 246) + put(striped('forest', 'lime'), 650, -250, 1, 180) + put(striped('leaf', 'pale'), 240, -190, 0.95, 160) + put(striped('forest', 'lime'), 1290, -250, 1, 174) + put(crest(), 1680, 90, 0.9, 196)
    + put(frond('leaf', 'forest'), -70, 470, 0.82, 98) + put(monstera('leaf', 'deep'), -120, 690, 1, 76) + put(frond('leaf', 'forest'), 2000, 560, 0.86, -92) + put(monstera('leaf', 'deep'), 2060, 700, 1, -72)
  const bottom = put(banana('forest', 'leaf', 620, 110), -40, 1170, 1, 32) + put(banana('forest', 'leaf', 640, 110), 1960, 1170, 1, -30) + put(frond('leaf', 'forest'), 270, 1300, 1.05, 2) + put(banana('forest', 'leaf', 620, 110), 620, 1510, 1, -12) + put(banana('forest', 'leaf', 620, 110), 1330, 1490, 1, 10) + put(frond('leaf', 'forest'), 1200, 1490, 1.05, -4) + put(frond('leaf', 'forest'), 800, 1500, 1.02, 4) + put(monstera('leaf', 'deep'), 1010, 1330, 0.98, 6)
    + put(blade('forest', 'lime', 330, 24), 520, 1190, 1, -6) + put(blade('leaf', 'lime', 280, -20), 590, 1180, 1, 8) + put(striped('leaf', 'pale'), 720, 1290, 0.95, -10) + put(striped('forest', 'lime'), 890, 1330, 0.95, 8) + put(striped('leaf', 'pale'), 1150, 1320, 0.95, -4) + put(striped('forest', 'lime'), 1300, 1290, 0.95, 10) + put(monstera('fern', 'forest'), -30, 1060, 1.05, 48) + put(monstera('leaf', 'deep'), 1950, 1070, 1.08, -52) + put(striped('forest', 'lime'), 250, 1190, 0.95, 22) + put(crest(), 330, 970, 0.95, -10)
  return [
    page(SHAPES.wide, C.pink),
    drawing('leaves_top', { x: 0, y: 0, w: W, h: 880, marks: top, palette: C, says: 'Leaves hanging down over the page' }),
    drawing('leaves_bottom', { x: 0, y: 560, w: W, h: H - 560, marks: bottom, palette: C, says: 'Leaves growing up over the page' }),
    drawing('hand', { x: 1360, y: 700, w: 340, h: 380, marks: held(1530, 896, 190, 1.05) + put(striped('leaf', 'pale'), 1440, 1290, 0.95, 8) + put(striped('forest', 'lime'), 1640, 1290, 0.95, -8), palette: C, says: 'A hand holding up a sign from among the leaves' }),
    sign(1530, 640, 260),
    over({ x: 477, y: 146, w: 760, h: 537, valign: 'middle', size: 240 }),
    plea({ x: 382.5, y: 668, w: 949, h: 128, valign: 'top', size: 45 }),
    shop({ x: 553.5, y: 788, w: 613, h: 85, valign: 'top', size: 44 }),
  ]
}

export default Object.freeze({
  slug: 'design-overgrown', title: 'Plant shop sale',
  summary: 'A plant shop’s sale as a post, a story and a wide picture: leaves closing in on the headline from every side.',
  description: describe('The words are text notes, the pink page is a plain colored note, the price is on a round sign of its own, and the leaves and the hand are drawings you can move.'),
  synonyms: ['plant sale', 'garden center', 'nursery', 'florist', 'discount', 'percent off', 'spring sale'],
  pages: [{ shape: SHAPES.post, notes: post() }, { shape: SHAPES.story, notes: story() }, { shape: SHAPES.wide, notes: wide() }],
})
