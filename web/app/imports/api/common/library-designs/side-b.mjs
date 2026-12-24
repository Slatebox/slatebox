// A club event: a record swap. The headline is read off the record itself: "Side", then the B on its label.
import { SHAPES, brushes, circle, describe, drawing, group, page, path, plain, polar, r1, rect, words } from './kit.mjs'

const C = Object.freeze({ red: '#e2360d', cream: '#fff0d4', ink: '#17110f', groove: '#372b27', pink: '#ffb1cc', gold: '#ffc12e' })
const { fill, line, stop } = brushes(C)
const HEAD = 'Anton'
const TEXT = 'Space Grotesk'
// A shadow is dark and see-through, so it stays right when somebody recolors the page.
const SHADE = 0.34

/** A slice of a ring round (x, y) from angle a to b: where the light catches the grooves. */
function shine(x, y, inner, outer, a, b, paint) {
  const [p1, p2, p3, p4] = [polar(x, y, a, inner), polar(x, y, a, outer), polar(x, y, b, outer), polar(x, y, b, inner)].map((p) => p.map(r1).join(' '))
  return path(`M${p1}L${p2}A${r1(outer)} ${r1(outer)} 0 0 1 ${p3}L${p4}A${r1(inner)} ${r1(inner)} 0 0 0 ${p1}Z`, paint)
}

/** The record, centered on (x, y): five songs of grooves, the light across them, and its label. */
function record(x, y, r) {
  let marks = `<defs><radialGradient id="light" gradientUnits="userSpaceOnUse" cx="${r1(x)}" cy="${r1(y)}" r="${r1(r)}">${stop('cream', 0.36, 0.04)}${stop('cream', 0.62, 0.3)}${stop('cream', 0.98, 0.1)}</radialGradient></defs>`
  marks += circle(x + r * 0.03, y + r * 0.045, r, fill('ink', SHADE))
  marks += circle(x, y, r, fill('ink')) + circle(x, y, r * 0.985, line('groove', r * 0.012))
  const songs = [[0.42, 0.52], [0.535, 0.66], [0.675, 0.74], [0.755, 0.88], [0.895, 0.955]]
  for (const [from, to] of songs) {
    for (let t = from; t <= to; t += 0.0135) marks += circle(x, y, r * t, line('groove', r * 0.0042))
  }
  const light = 'fill="url(#light)"'
  for (const at of [-62, 118]) {
    marks += shine(x, y, r * 0.37, r * 0.975, at - 17, at + 17, `${light} opacity="0.5"`)
    marks += shine(x, y, r * 0.37, r * 0.975, at - 8, at + 7, `${light} opacity="0.75"`)
  }
  for (const at of [17, 197]) marks += shine(x, y, r * 0.37, r * 0.975, at - 5, at + 5, `${light} opacity="0.5"`)
  marks += circle(x, y, r * 0.372, fill('pink')) + circle(x, y, r * 0.342, line('red', r * 0.011)) + circle(x, y, r * 0.318, line('red', r * 0.004))
  return marks
}

const BASE = 84
/** The arm: its base at (x, y), its needle resting at (tx, ty). */
function arm(x, y, tx, ty, s) {
  const angle = (Math.atan2(ty - y, tx - x) * 180) / Math.PI
  const long = Math.hypot(tx - x, ty - y)
  const bend = long * 0.76
  const tube = `M${r1(-46 * s)} 0L${r1(bend * 0.9)} 0Q${r1(bend)} 0 ${r1(bend + 22 * s)} ${r1(14 * s)}L${r1(long - 60 * s)} ${r1(40 * s)}`
  let marks = group(path(tube, line('ink', 26 * s, SHADE)), `translate(${r1(x + 10 * s)} ${r1(y + 16 * s)}) rotate(${r1(angle)})`)
  marks += circle(x + 8 * s, y + 12 * s, BASE * s, fill('ink', SHADE))
  marks += circle(x, y, BASE * s, fill('gold')) + circle(x, y, 60 * s, line('red', 6 * s))
  let top = rect(-92 * s, -30 * s, 62 * s, 60 * s, fill('ink'), 8 * s)
  top += path(tube, line('cream', 24 * s))
  top += group(rect(-8 * s, -26 * s, 112 * s, 52 * s, fill('cream'), 10 * s) + rect(58 * s, -26 * s, 24 * s, 52 * s, fill('red')) + rect(96 * s, -12 * s, 30 * s, 24 * s, fill('gold'), 4 * s), `translate(${r1(long - 66 * s)} ${r1(38 * s)}) rotate(20)`)
  marks += group(top, `translate(${r1(x)} ${r1(y)}) rotate(${r1(angle)})`)
  return marks + circle(x, y, 26 * s, fill('ink'))
}

/** Where each page's record lies and where its arm stands and rests: the base stands on the deck, never on the record. */
export const DECKS = Object.freeze({
  post: { record: [660, 660, 520], arm: [984, 100, 958, 572, 1] },
  story: { record: [600, 1142, 590], arm: [938, 1790, 876, 1338, 1.15] },
  wide: { record: [1420, 620, 540], arm: [1822, 108, 1716, 552, 1] },
})
export const baseRadius = (s) => BASE * s

const side = (at) => words('side', { text: 'Side', font: HEAD, color: C.cream, caps: true, tall: 1.1, role: 'title', ...at })
const label = (cx, cy, size) => words('b', { x: cx - size * 0.28, y: cy - size * 0.79, w: size * 0.56, h: size * 1.58, text: 'B', size, font: HEAD, color: C.ink, caps: true, align: 'middle', valign: 'middle', turn: -7, role: 'title' })
const event = (at) => words('event', { text: 'Record swap', font: HEAD, color: C.ink, caps: true, tall: 1.06, valign: 'bottom', role: 'title', ...at })
const details = (at) => words('details', { text: 'Saturday, March 13, noon to five\nDell Street Hall, upstairs', font: TEXT, weight: 700, color: C.ink, tall: 1.3, ...at })
const bring = (at) => words('bring', { text: 'Bring ten you’re done with. Take ten you’re not.', font: TEXT, weight: 500, color: C.ink, tall: 1.22, ...at })
const recordOn = (id, box) => drawing('record', { ...box, marks: record(...DECKS[id].record), palette: C, says: 'A record with a pink label' })
const armOn = (id, box) => drawing('arm', { ...box, marks: arm(...DECKS[id].arm), palette: C, says: 'The arm of a record player, its needle down' })

function post() {
  const { width: W, height: H } = SHAPES.post
  const [cx, cy] = DECKS.post.record
  return [
    page(SHAPES.post, C.red),
    recordOn('post', { x: 0, y: 112, w: W, h: H - 112 }),
    side({ x: 44, y: 0, w: 640, h: 604, size: 392 }),
    label(cx, cy, 252),
    armOn('post', { x: 830, y: 0, w: 250, h: 660 }),
    plain('band', { x: 0, y: 892, w: W, h: H - 892, fill: C.cream }),
    event({ x: 48, y: 892, w: 992, h: 294, size: 186 }),
    details({ x: 55, y: 1184, w: 970, h: 106, size: 37 }),
  ]
}

function story() {
  const { width: W, height: H } = SHAPES.story
  const [cx, cy] = DECKS.story.record
  return [
    page(SHAPES.story, C.red),
    recordOn('story', { x: 0, y: 500, w: W, h: H - 500 }),
    armOn('story', { x: 760, y: 1240, w: 320, h: 680 }),
    // before the band: their notes reach a little over it, and a click on the words there is for those words
    side({ x: 44, y: 612, w: 430, h: 398, size: 256, valign: 'middle' }),
    label(cx, cy, 238),
    plain('stripe_1', { x: 0, y: 0, w: W, h: 80, fill: C.ink }),
    plain('stripe_2', { x: 0, y: 80, w: W, h: 68, fill: C.gold }),
    plain('stripe_3', { x: 0, y: 148, w: W, h: 68, fill: C.pink }),
    plain('band', { x: 0, y: 216, w: W, h: 446, fill: C.cream }),
    event({ x: 48, y: 252, w: 992, h: 294, size: 186 }),
    details({ x: 55, y: 544, w: 970, h: 106, size: 37 }),
  ]
}

function wide() {
  const { width: W, height: H } = SHAPES.wide
  const [cx, cy] = DECKS.wide.record
  return [
    page(SHAPES.wide, C.red),
    recordOn('wide', { x: 700, y: 0, w: W - 700, h: H }),
    armOn('wide', { x: 1600, y: 0, w: 320, h: 660 }),
    plain('band', { x: 0, y: 0, w: 560, h: H, fill: C.cream }),
    event({ x: 52, y: 47, w: 456, h: 440, size: 156, text: 'Record\nswap', tall: 1.14 }),
    bring({ x: 57, y: 516, w: 460, h: 236, size: 46 }),
    details({ x: 57, y: 770, w: 460, h: 250, size: 46, text: 'Saturday, March 13\nnoon to five\nDell Street Hall', valign: 'bottom' }),
    side({ x: 588, y: 330, w: 602, h: 572, size: 368, valign: 'middle' }),
    label(cx, cy, 280),
  ]
}

export default Object.freeze({
  slug: 'design-record-swap', title: 'Record swap',
  summary: 'A club event as a post, a story and a wide picture: a big record whose label finishes the headline.',
  description: describe('The words are text notes, the red page and the cream band are plain colored notes, and the record and its arm are drawings you can move.'),
  synonyms: ['event', 'club night', 'music', 'vinyl', 'swap', 'market', 'story'],
  pages: [{ shape: SHAPES.post, notes: post() }, { shape: SHAPES.story, notes: story() }, { shape: SHAPES.wide, notes: wide() }],
})
