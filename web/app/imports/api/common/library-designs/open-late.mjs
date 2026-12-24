// New hours, for a shop: the news is lettered on the one lit window in a dark street. The glass is a plain note, so
// its glow changes like any color.
import { SHAPES, brushes, circle, describe, drawing, group, oval, page, path, plain, r1, rect, seeded, words } from './kit.mjs'

const C = Object.freeze({
  night: '#12283f', brick: '#1a3752', course: '#234663', frame: '#0a1826', glow: '#ffd069', hot: '#ffeab0', amber: '#ef8e2a', brown: '#8a3f1c',
  red: '#e94f37', cream: '#fff2d6', teal: '#1d7f78', pink: '#ff9d94', street: '#0d1d2e',
})
const { fill, line, stop } = brushes(C)
const HEAD = 'Abril Fatface'
const TEXT = 'Lora'

/** The bricks that catch the light, over (x, y, w, h). The wall itself is the page, so its color changes like any note's. */
function wall(x, y, w, h, seed) {
  const next = seeded(seed)
  let marks = ''
  const [bw, bh] = [96, 40]
  for (let row = 0; row * bh < h; row++) {
    for (let k = -1; k * bw < w; k++) {
      const luck = next()
      if (luck > 0.3) continue
      const bx = Math.max(x, x + k * bw + (row % 2) * (bw / 2) + 3)
      const wide = Math.min(x + w, x + k * bw + (row % 2) * (bw / 2) + bw - 3) - bx
      if (wide > 8) marks += rect(bx, y + row * bh + 3, wide, bh - 6, fill(luck > 0.09 ? 'brick' : 'course'), 3)
    }
  }
  return marks
}

/** A striped awning with a scalloped edge: from (x, y), `w` wide at the wall and a little wider at the front. */
function awning(x, y, w, h, stripes) {
  const out = 26
  const at = (t, front) => (front ? x - out + (w + out * 2) * t : x + w * t)
  let marks = ''
  const drop = 44
  for (let k = 0; k < stripes; k++) {
    const [a, b] = [k / stripes, (k + 1) / stripes]
    const paint = fill(k % 2 ? 'cream' : 'red')
    const round = (at(b, true) - at(a, true)) / 2
    marks += path(`M${r1(at(a, false))} ${y}L${r1(at(b, false))} ${y}L${r1(at(b, true))} ${y + h}L${r1(at(a, true))} ${y + h}Z`, paint)
    marks += path(`M${r1(at(a, true))} ${y + h - 1}H${r1(at(b, true))}V${y + h + drop - round * 0.5}A${r1(round)} ${r1(round * 0.62)} 0 0 1 ${r1(at(a, true))} ${y + h + drop - round * 0.5}Z`, paint)
  }
  marks += path(`M${x} ${y}H${x + w}L${r1(x + w + out * 0.36)} ${y + h * 0.36}H${r1(x - out * 0.36)}Z`, fill('frame', 0.22))
  marks += rect(x - out, y + h - 3, w + out * 2, 7, fill('frame', 0.28))
  return marks
}

/** One book standing at (x, floor): its spine, with bands. */
function spine(x, floor, w, h, paint, band, turn = 0) {
  return group(rect(0, -h, w, h, fill(paint), 4) + rect(0, -h * 0.86, w, h * 0.07, fill(band)) + rect(0, -h * 0.24, w, h * 0.05, fill(band)) + rect(w * 0.12, -h + 6, w * 0.13, h - 12, fill('cream', 0.22), 3),
    `translate(${r1(x)} ${r1(floor)})${turn ? ` rotate(${turn})` : ''}`)
}
/** Books lying in a pile, the widest first. */
function pile(x, floor, w, books) {
  let y = floor
  return books.map(([paint, band, h, inset, shift]) => {
    y -= h
    const [bx, bw] = [x + inset + shift, w - inset * 2]
    return rect(bx, y, bw, h, fill(paint), 7) + rect(bx + bw - 24, y + 6, 24, h - 12, fill('cream')) + path(`M${r1(bx + bw - 20)} ${r1(y + h / 2)}h20`, line('amber', 2)) + rect(bx + 26, y, 12, h, fill(band)) + rect(bx + 48, y, 5, h, fill(band))
  }).join('')
}
/** A reading lamp standing at (x, floor). */
function deskLamp(x, floor, s) {
  return oval(x, floor - 8 * s, 62 * s, 12 * s, fill('frame'))
    + path(`M${r1(x)} ${r1(floor - 12 * s)}L${r1(x - 44 * s)} ${r1(floor - 120 * s)}L${r1(x + 40 * s)} ${r1(floor - 214 * s)}`, line('frame', 11 * s))
    + circle(x - 44 * s, floor - 120 * s, 11 * s, fill('red'))
    + group(oval(0, 40, 66, 17, fill('hot')) + path('M-22 -38H22L68 40H-68Z', fill('red')) + path('M-10 -28L-34 22', line('pink', 8)), `translate(${r1(x + 58 * s)} ${r1(floor - 214 * s)}) rotate(-24) scale(${s})`)
}
/** A plant in a pot, its leaves folded along the middle. */
function plant(x, floor, s) {
  let leaves = ''
  for (const [turn, long] of [[-78, 118], [70, 122], [-52, 158], [48, 150], [-26, 178], [24, 182], [-2, 196]]) {
    leaves += group(path(`M0 0C-34 ${r1(-long * 0.36)} -28 ${r1(-long * 0.72)} 0 ${-long}C28 ${r1(-long * 0.72)} 34 ${r1(-long * 0.36)} 0 0Z`, fill('teal')) + path(`M0 0C34 ${r1(-long * 0.36)} 28 ${r1(-long * 0.72)} 0 ${-long}Z`, fill('frame', 0.3)), `translate(0 -66) rotate(${turn})`)
  }
  return group(leaves + path('M-50 -76H50L38 0H-38Z', fill('cream')) + rect(-56, -84, 112, 22, fill('cream'), 5) + path('M-47 -56H47L44 -40H-44Z', fill('red')), `translate(${r1(x)} ${r1(floor)}) scale(${s})`)
}
/** A dog sitting with its back to us, looking in, with a scarf on. */
function dog(x, floor, s) {
  const ear = 'M-58 -334C-96 -340 -118 -300 -112 -246C-108 -214 -78 -210 -68 -238C-60 -262 -52 -290 -44 -318Z'
  return group(oval(6, 4, 168, 22, fill('frame', 0.5))
    + path('M76 -10C142 -4 176 -44 160 -104C190 -62 196 18 84 14Z', fill('amber'))
    + path('M0 -250C-52 -250 -64 -190 -86 -132C-112 -66 -112 -8 -84 4H84C112 -8 112 -66 86 -132C64 -190 52 -250 0 -250Z', fill('amber'))
    + path('M-84 4C-60 4 -44 -18 -50 -52C-56 -84 -84 -84 -100 -66C-110 -30 -104 -6 -84 4ZM84 4C60 4 44 -18 50 -52C56 -84 84 -84 100 -66C110 -30 104 -6 84 4Z', fill('brown', 0.4))
    + path('M0 -350C-62 -350 -84 -306 -80 -268C-76 -226 -42 -212 0 -212S76 -226 80 -268C84 -306 62 -350 0 -350Z', fill('amber'))
    + path(ear, fill('brown')) + group(path(ear, fill('brown')), 'scale(-1 1)')
    + path('M-60 -226Q0 -196 60 -226L72 -190Q0 -152 -72 -190Z', fill('red')) + path('M-34 -178L-66 -92L-26 -80L-2 -168Z', fill('red')) + path('M-61 -106L-22 -94', line('cream', 8))
    , `translate(${r1(x)} ${r1(floor)}) scale(${s})`)
}
/** A clock on the wall, at nine. */
const clock = (x, y, r) => circle(x, y, r * 1.16, fill('frame')) + circle(x, y, r, fill('cream')) + path([0, 90, 180, 270].map((a) => { const [c, d] = [Math.round(Math.cos((a * Math.PI) / 180)), Math.round(Math.sin((a * Math.PI) / 180))]; return `M${r1(x + c * r * 0.72)} ${r1(y + d * r * 0.72)}L${r1(x + c * r * 0.86)} ${r1(y + d * r * 0.86)}` }).join(''), line('brown', r * 0.08)) + path(`M${r1(x)} ${r1(y - r * 0.66)}V${r1(y)}H${r1(x - r * 0.46)}`, line('red', r * 0.12))

/** An upstairs window with nobody up: four dark panes on a sill. */
const upstairs = (x, y, w, h) => rect(x - 14, y - 14, w + 28, h + 28, fill('frame')) + [[0, 0], [1, 0], [0, 1], [1, 1]].map(([a, b]) => rect(x + a * (w / 2 + 5), y + b * (h / 2 + 5), w / 2 - 5, h / 2 - 5, fill('course'))).join('') + path(`M${x} ${y}H${r1(x + w * 0.34)}Q${r1(x + w * 0.3)} ${r1(y + h * 0.5)} ${x} ${r1(y + h * 0.62)}Z`, fill('teal', 0.7)) + rect(x - 30, y + h + 12, w + 60, 18, fill('course'), 3)

/** The shop's door, lit from inside: its left edge at x, its top at y, standing on foot. */
function door(x, y, w, foot) {
  const h = foot - y
  return rect(x - 26, y - 26, w + 52, h + 26, fill('frame')) + rect(x, y, w, h, fill('teal'), 4)
    + rect(x + 34, y + 36, w - 68, h * 0.6, fill('glow'), 4) + path(`M${x + 34} ${r1(y + 36 + h * 0.42)}L${r1(x + w - 34)} ${r1(y + 36 + h * 0.1)}V${r1(y + 36 + h * 0.24)}L${x + 34} ${r1(y + 36 + h * 0.56)}Z`, fill('hot'))
    + rect(x + 34, y + h * 0.6 + 70, w - 68, h * 0.4 - 112, line('frame', 5, 0.55), 4)
    + circle(x + w - 17, y + h * 0.56, 10, fill('amber')) + rect(x - 40, foot - 14, w + 80, 14, fill('course'), 3)
}

/** What stands on the sill, left to right across w: the middle stays low, for the words above. */
function sill(x, floor, w, s) {
  const right = x + w
  return deskLamp(x + 86 * s, floor, s)
    + pile(x + 172 * s, floor, 196 * s, [['teal', 'cream', 40 * s, 0, 0], ['red', 'glow', 34 * s, 10 * s, 8 * s], ['cream', 'red', 28 * s, 18 * s, -8 * s]])
    + spine(right - 436 * s, floor, 40 * s, 150 * s, 'teal', 'glow') + spine(right - 393 * s, floor, 32 * s, 128 * s, 'red', 'cream') + spine(right - 358 * s, floor, 46 * s, 164 * s, 'frame', 'amber') + spine(right - 309 * s, floor, 30 * s, 138 * s, 'cream', 'red') + spine(right - 272 * s, floor, 38 * s, 146 * s, 'pink', 'red', -9)
    + plant(right - 112 * s, floor, s * 0.96)
}

/** The frame round the glass (x, y, w, h), the panel under it down to `foot`, and the light it throws on the street. */
function shopfront(x, y, w, h, foot, end, bars) {
  const post = 22
  let marks = rect(0, foot, 4000, end - foot, fill('street')) + `<defs><linearGradient id="spill" x1="0" y1="0" x2="0" y2="1">${stop('glow', 0, 0.62)}${stop('glow', 1, 0.05)}</linearGradient></defs>`
  marks += path(`M${x - 6} ${foot}H${x + w + 6}L${r1(x + w + 110)} ${end}H${r1(x - 110)}Z`, 'fill="url(#spill)"')
  marks += rect(x - post - 14, y - 40, w + post * 2 + 28, foot - y + 40, fill('frame'))
  marks += rect(x - post, y + h + 28, w + post * 2, foot - y - h - 46, fill('teal'), 4)
  const n = bars
  for (let k = 0; k < n; k++) {
    const pw = (w + post * 2 - 28 * (n + 1)) / n
    marks += rect(x - post + 28 + k * (pw + 28), y + h + 52, pw, Math.max(10, foot - y - h - 96), line('frame', 5, 0.55), 4)
  }
  marks += rect(x - post - 30, y + h + 2, w + post * 2 + 60, 24, fill('cream'), 3) + rect(x - post - 30, y + h + 20, w + post * 2 + 60, 8, fill('amber'))
  return marks
}

const lit = { type: 'radial', center: { x: 0.5, y: 0.45 }, radius: 0.75, stops: [{ offset: 0, color: C.hot }, { offset: 1, color: C.glow }] }
const glass = (at) => plain('glass', { fill: C.glow, gradient: lit, ...at })
const board = (x, y, w, h) => rect(x, y, w, h, fill('frame'), 6) + rect(x + 12, y + 12, w - 24, h - 24, line('amber', 4), 4)
const street = (W, H, marks) => drawing('street', { x: 0, y: 0, w: W, h: H, palette: C, says: 'A brick shop at night with its window lit', marks })
const shop = (at) => words('shop', { text: 'Paper Heron Books', font: TEXT, weight: 700, color: C.cream, align: 'middle', valign: 'middle', role: 'kicker', ...at })
const late = (at) => words('late', { text: 'Open late\nThursdays', font: HEAD, color: C.frame, align: 'middle', tall: 1.06, role: 'title', ...at })
const until = (at) => words('until', { text: 'Until nine, all winter.\nCome in and get warm.', font: TEXT, weight: 700, color: C.brown, align: 'middle', tall: 1.35, ...at })

function post() {
  const { width: W, height: H } = SHAPES.post
  const [x, y, w, h] = [100, 372, 880, 748]
  return [
    page(SHAPES.post, C.night),
    street(W, H, wall(0, 0, W, 1262, 7) + shopfront(x, y, w, h, 1262, H, 4) + board(64, 92, 952, 128)),
    glass({ x, y, w, h }),
    drawing('sill', { x: x + 4, y: 846, w: w - 8, h: 276, palette: C, says: 'Books, a lamp and a plant on the window sill', marks: sill(x + 4, 1120, w - 8, 1) }),
    drawing('awning', { x: 40, y: 220, w: 1000, h: 230, palette: C, says: 'A red striped awning', marks: awning(76, 220, 928, 142, 12) }),
    shop({ x: 100, y: 108, w: 880, h: 96, size: 48 }),
    late({ x: 112, y: 433.5, w: 856, h: 269, valign: 'middle', size: 106 }),
    until({ x: 110, y: 728, w: 860, h: 124, size: 37 }),
  ]
}

function story() {
  const { width: W, height: H } = SHAPES.story
  const [x, y, w, h] = [100, 552, 880, 906]
  return [
    page(SHAPES.story, C.night),
    street(W, H, wall(0, 0, W, 1640, 7) + upstairs(150, 0, 200, 176) + upstairs(730, 0, 200, 176) + shopfront(x, y, w, h, 1640, H, 4) + board(64, 270, 952, 128)),
    glass({ x, y, w, h }),
    drawing('sill', { x: x + 4, y: 1100, w: w - 8, h: 360, palette: C, says: 'Books, a lamp and a plant on the window sill', marks: sill(x + 4, 1458, w - 8, 1.06) }),
    drawing('awning', { x: 40, y: 398, w: 1000, h: 230, palette: C, says: 'A red striped awning', marks: awning(76, 398, 928, 142, 12) }),
    drawing('dog', { x: 540, y: 1420, w: 400, h: 460, palette: C, says: 'A dog in a scarf, looking in', marks: dog(720, 1832, 1.02) }),
    shop({ x: 100, y: 286, w: 880, h: 96, size: 48 }),
    late({ x: 112, y: 657.5, w: 856, h: 269, valign: 'middle', size: 106 }),
    until({ x: 100, y: 962, w: 880, h: 124, size: 38 }),
  ]
}

function wide() {
  const { width: W, height: H } = SHAPES.wide
  const [x, y, w, h] = [120, 300, 1180, 600]
  return [
    page(SHAPES.wide, C.night),
    street(W, H, wall(0, 0, W, 1000, 11) + shopfront(x, y, w, h, 1000, H, 5) + board(84, 48, 1252, 108) + clock(1586, 170, 70) + door(1446, 330, 280, 1000)),
    glass({ x, y, w, h }),
    drawing('sill', { x: x + 4, y: 668, w: w - 8, h: 234, palette: C, says: 'Books, a lamp and a plant on the window sill', marks: sill(x + 4, 900, w - 8, 0.76) }),
    drawing('awning', { x: 60, y: 156, w: 1300, h: 210, palette: C, says: 'A red striped awning', marks: awning(96, 156, 1228, 122, 16) }),
    drawing('dog', { x: 1240, y: 670, w: 330, h: 400, palette: C, says: 'A dog in a scarf, looking in', marks: dog(1400, 1034, 0.8) }),
    shop({ x: 120, y: 58, w: 1180, h: 88, size: 48 }),
    late({ x: 186.5, y: 315, w: 1047, h: 328, valign: 'middle', size: 130 }),
    until({ x: 457.5, y: 641.5, w: 505, h: 161, valign: 'middle', size: 44 }),
  ]
}

export default Object.freeze({
  slug: 'design-open-late', title: 'New opening hours',
  summary: 'New hours for a shop as a post, a story and a wide picture: the news is on the one lit window in the street.',
  description: describe('The words are text notes, the lit window is a plain colored note, and the shop, its awning, what stands on the sill and the dog outside are drawings you can move.'),
  synonyms: ['opening hours', 'new hours', 'open late', 'shop', 'store', 'announcement'],
  pages: [{ shape: SHAPES.post, notes: post() }, { shape: SHAPES.story, notes: story() }, { shape: SHAPES.wide, notes: wide() }],
})
