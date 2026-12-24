// A used-bike shop. Everything leans with the hill: the road, the headline and the bike coasting down it, whose flag
// carries the price.
import { SHAPES, brushes, circle, describe, drawing, group, oval, page, path, plain, polar, r1, rect, words } from './kit.mjs'

const C = Object.freeze({
  sky: '#4cb7f5', ink: '#17171c', cream: '#fff4dc', coral: '#ff5a36', steel: '#cfd6dc', red: '#e0301e', straw: '#e9b765', reed: '#a9702c', fur: '#8a4a22', snout: '#f3d3a4', pink: '#ff8fa0',
})
const { fill, line } = brushes(C)
const HEAD = 'Anton'
const TEXT = 'IBM Plex Mono'

/** A wheel's tire, rim, spokes and hub. */
function wheel(x, y, r) {
  let d = ''
  for (let i = 0; i < 14; i++) { const a = polar(x, y, i * (360 / 14), r - 20); const b = polar(x, y, i * (360 / 14) + (i % 2 ? 62 : -62), 13); d += `M${a.map(r1).join(' ')}L${b.map(r1).join(' ')}` }
  return path(d, line('ink', 2.4)) + circle(x, y, r - 9, line('ink', 18)) + circle(x, y, r - 22, line('cream', 7)) + circle(x, y, 14, fill('steel')) + circle(x, y, 6, fill('ink'))
}
/** A small dog in the basket, ears back in the wind. Faces right. */
const dog = () => path('M-40 10C-48 -34 -30 -62 -6 -66L30 -40C38 -20 34 0 32 12Z', fill('fur'))
  + path('M-34 -88C-34 -124 14 -140 42 -118C54 -108 62 -100 84 -96C100 -92 98 -68 82 -66C60 -58 50 -54 38 -46C10 -34 -30 -50 -34 -88Z', fill('fur')) + path('M40 -92C56 -100 70 -98 84 -96C100 -92 98 -68 82 -66C66 -60 54 -56 44 -52C34 -64 32 -82 40 -92Z', fill('snout'))
  + oval(90, -91, 11, 9, fill('ink'), 10) + path('M86 -76C76 -66 64 -66 56 -70', line('ink', 4)) + path('M64 -66C62 -48 76 -44 80 -64Z', fill('pink')) + circle(34, -98, 7, fill('ink')) + circle(36, -101, 2.4, fill('cream'))
  + path('M-8 -116C-40 -136 -84 -128 -106 -104C-84 -88 -50 -84 -16 -94Z', fill('ink')) + path('M-34 -42C-22 -24 12 -22 32 -34L34 -20C12 -8 -22 -8 -38 -24Z', fill('red')) + path('M-34 -36C-58 -40 -80 -30 -96 -12C-72 -10 -46 -10 -34 -20Z', fill('red'))

/** The bike, facing right, its tires touching y 0 under (-215, 0) and (215, 0). */
function bike() {
  const [back, front, crank, headLow] = [[-215, -150], [215, -150], [-22, -132], [158, -300]]
  const tube = (a, b, w, c) => path(`M${a.join(' ')}L${b.join(' ')}`, line(c, w))
  let marks = wheel(...back, 150) + wheel(...front, 150)
  // the guards over the wheels
  marks += path('M-378 -158A164 164 0 0 1 -122 -284', line('coral', 15)) + path('M108 -276A164 164 0 0 1 366 -212', line('coral', 15))
  // the rack, and the frame
  marks += path('M-330 -334L-108 -334M-300 -334L-215 -150M-150 -334L-215 -150', line('ink', 9))
  marks += tube(back, crank, 15, 'cream') + tube(back, [-76, -312], 14, 'cream') + tube(crank, [-92, -372], 21, 'cream') + tube([-78, -318], [144, -346], 21, 'cream') + tube(crank, headLow, 23, 'cream')
  marks += path('M138 -372L160 -292', line('coral', 27)) + path('M160 -290C172 -240 180 -200 215 -150', line('cream', 16)) + path('M22 -190L98 -258', line('coral', 25))
  // the saddle and the bars
  marks += tube([-88, -356], [-100, -396], 12, 'steel') + path('M-160 -414C-162 -400 -140 -398 -112 -396C-84 -394 -56 -396 -34 -404C-52 -416 -86 -414 -108 -418C-128 -424 -156 -430 -160 -414Z', fill('ink')) + path('M-146 -396L-138 -386M-122 -394L-116 -384', line('steel', 5))
  marks += path('M136 -372L126 -414C124 -430 96 -434 66 -428', line('steel', 12)) + path('M84 -431L38 -424', line('ink', 19)) + circle(110, -442, 14, fill('red')) + path('M100 -438L120 -434', line('ink', 4))
  // the chain and pedals
  marks += path('M-215 -166L-22 -168M-215 -134L-22 -96', line('ink', 5)) + circle(-215, -150, 20, line('ink', 7)) + circle(-215, -150, 17, fill('steel')) + circle(-215, -150, 6, fill('ink')) + circle(-22, -132, 36, line('ink', 9)) + circle(-22, -132, 12, fill('ink')) + tube([-22, -132], [28, -76], 11, 'steel') + rect(6, -76, 50, 13, fill('ink'), 5) + tube([-22, -132], [-72, -188], 11, 'steel') + rect(-98, -200, 50, 13, fill('ink'), 5)
  // the basket and who is in it
  marks += group(dog(), 'translate(222 -404)') + path('M150 -396L318 -412L296 -300L172 -290Z', fill('straw')) + path('M154 -372L313 -386M160 -346L308 -360M166 -320L302 -332M184 -399L194 -292M220 -403L224 -296M256 -406L254 -298M290 -409L280 -300', line('reed', 5)) + path('M144 -396L324 -414', line('reed', 14))
  return marks
}
/** The flag's pole, from the back axle, and the flag itself flying away behind. Facing right, so it is drawn to the left. */
const pole = (tall) => path(`M-215 -150L-262 ${-tall}`, line('cream', 7)) + circle(-263, -tall - 8, 11, fill('red'))

/** Lines of speed behind the bike. */
const wind = (x, y, s) => group(path('M20 48L200 48M-6 96L110 96M40 144L160 144', line('cream', 9)), `translate(${x} ${y}) scale(${s})`)

const slope = (shape, angle, y) => y - Math.tan((angle * Math.PI) / 180) * shape.width
/** The hill: a plain dark shape whose top runs up from `y` at the left edge. */
function hill(shape, angle, y) {
  const top = slope(shape, angle, y)
  const h = shape.height - top
  return plain('hill', { x: 0, y: top, w: shape.width, h, shape: { name: 'hill', d: `M0 ${r1(y - top)}L${shape.width} 0L${shape.width} ${r1(h)}L0 ${r1(h)}Z`, fillRule: 'nonzero' }, fill: C.ink })
}
/** The ride: the bike coasting down to the left, on the hill at x, with the road's dashes under it. */
function ride(shape, box, { x, y, angle, s, tall }) {
  const ground = y - Math.tan((angle * Math.PI) / 180) * x
  let dashes = ''
  for (let i = -16; i < 24; i++) dashes += `M${i * 120} 34l64 0`
  const marks = group(path(dashes, line('cream', 7)), `translate(${r1(x)} ${r1(ground)}) rotate(${-angle})`)
    + group(wind(404, -318, 1) + group(pole(tall) + bike(), 'scale(-1 1)'), `translate(${r1(x)} ${r1(ground)}) rotate(${-angle}) scale(${s})`)
  return drawing('ride', { ...box, marks, palette: C, says: 'A bicycle coasting down a hill with a dog in its basket and a tall flag' })
}
/** Where the flag starts: the top of the pole, on the page. */
function flagAt({ x, y, angle, s, tall }) {
  const a = (-angle * Math.PI) / 180
  const [px, py] = [262 * s, (-tall + 14) * s]
  return [x + px * Math.cos(a) - py * Math.sin(a), y - Math.tan((angle * Math.PI) / 180) * x + px * Math.sin(a) + py * Math.cos(a)]
}
function flag(ride, w, h, size) {
  const [x, y] = flagAt(ride)
  return [
    plain('flag', { x, y, w, h, shape: { name: 'flag', d: `M0 0L${w} ${r1(h * 0.04)}L${r1(w * 0.86)} ${r1(h * 0.5)}L${w} ${h}L${r1(ride.s * 9)} ${r1(h * 0.94)}Z`, fillRule: 'nonzero' }, fill: C.cream }),
    words('price', { x: x + 4, y: y + 2, w: w * 0.86, h: h - 4, text: 'from\n$120', size, font: HEAD, color: C.ink, align: 'middle', valign: 'middle', tall: 1.12, role: 'label' }),
  ]
}

const tested = (at) => words('tested', { text: 'Road\ntested', font: HEAD, color: C.ink, caps: true, tall: 1.06, role: 'title', ...at })
const details = (at) => words('details', { text: 'Used bikes, tuned up\nSaturdays, Canal Street', font: TEXT, weight: 700, color: C.cream, tall: 1.35, ...at })

function post() {
  const { width: W, height: H } = SHAPES.post
  const at = { x: 560, y: 1158, angle: 9, s: 0.86, tall: 520 }
  return [
    page(SHAPES.post, C.sky),
    hill(SHAPES.post, at.angle, at.y),
    ride(SHAPES.post, { x: 0, y: 450, w: W, h: 780 }, at),
    tested({ x: 93.7, y: 86, w: 633, h: 586, valign: 'middle', size: 222, turn: -9, align: 'middle' }), // before the flag: a note over a whole smaller one goes behind it
    ...flag(at, 196, 140, 46),
    details({ x: 222, y: 1190, w: 834, h: 107, valign: 'top', size: 36, color: C.cream }),
  ]
}

function story() {
  const { width: W, height: H } = SHAPES.story
  const at = { x: 560, y: 1806, angle: 9, s: 1.12, tall: 545 }
  return [
    page(SHAPES.story, C.sky),
    hill(SHAPES.story, at.angle, at.y),
    ride(SHAPES.story, { x: 0, y: 900, w: W, h: 1000 }, at),
    ...flag(at, 236, 172, 57),
    tested({ x: 99, y: 272.3, w: 756, h: 586, valign: 'bottom', size: 222, turn: -9 }),
    details({ x: 171.2, y: 914.5, w: 604, h: 190, valign: 'middle', size: 42, color: C.ink, turn: -9 }),
  ]
}

function wide() {
  const { width: W, height: H } = SHAPES.wide
  const at = { x: 1330, y: 972, angle: 8, s: 1, tall: 680 }
  return [
    page(SHAPES.wide, C.sky),
    hill(SHAPES.wide, at.angle, at.y),
    ride(SHAPES.wide, { x: 0, y: 40, w: W, h: 980 }, at),
    ...flag(at, 250, 184, 62),
    tested({ x: 81.3, y: 76.1, w: 769, h: 596, valign: 'bottom', size: 226, turn: -8 }),
    details({ x: 148.3, y: 708.6, w: 660, h: 206, valign: 'middle', size: 46, color: C.ink, turn: -8 }),
  ]
}

export default Object.freeze({
  slug: 'design-road-tested', title: 'Used bike shop',
  summary: 'A used-bike shop’s offer as a post, a story and a wide picture: a bike coasting down the page with the price on its flag.',
  description: describe('The words are text notes, the blue page, the dark hill and the flag are plain colored notes, and the bike with its dog is a drawing you can move.'),
  synonyms: ['bike shop', 'bicycle', 'secondhand', 'repair', 'garage sale', 'price', 'cycling'],
  pages: [{ shape: SHAPES.post, notes: post() }, { shape: SHAPES.story, notes: story() }, { shape: SHAPES.wide, notes: wide() }],
})
