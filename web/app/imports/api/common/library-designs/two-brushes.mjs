// A wedding told by two toothbrushes in one glass, leaning on each other, bristles to bristles.
import { SHAPES, brushes, circle, describe, drawing, group, oval, page, part, path, plain, r1, rect, words } from './kit.mjs'

// (each brush's colors by the names a palette knows, so that the two stay two colors in any other one)
const C = Object.freeze({ sun: '#ffc62b', shade: '#eba50c', ink: '#201a52', main: '#2b4be0', 'main-dark': '#1a2f9e', 'main-light': '#8fb0ff', accent: '#f1462f', 'accent-dark': '#b3261a', blueWords: '#2645cf', redWords: '#a62217', 'accent-light': '#ffb3a1', milk: '#fffaf0', 'glass-light': '#fffaf0', glass: '#d6f4f2', rim: '#8fd3d0', mint: '#58c9b0' })
const { fill, line } = brushes(C)
const FONT = 'Space Grotesk'

/** A toothbrush standing on (0, 0), 520 tall, its bristles to the right. */
function brush([body, dark, light], tufts) {
  const handle = 'M-19 -8C-22 -80 -25 -150 -20 -214C-17 -262 -9 -300 -8 -352L-9 -396C-10 -410 -14 -416 -15 -428L-15 -500C-15 -514 -7 -520 0 -520C8 -520 13 -514 13 -500L12 -428C11 -414 9 -408 9 -396L8 -352C9 -300 18 -262 21 -214C26 -150 22 -80 19 -8C18 2 10 6 0 6C-10 6 -18 2 -19 -8Z'
  let out = ''
  for (let i = 0; i < 6; i++) out += rect(10, -508 + i * 14, 37 + (i % 2 ? 0 : 6), 11.5, fill(tufts[i % 2]), 3)
  out += path(handle, fill(body))
  // the darker side of the handle, away from the light, and the grip that a thumb finds
  out += path('M19 -8C22 -80 26 -150 21 -214C18 -262 9 -300 8 -352L9 -396C9 -408 11 -414 12 -428L13 -500C13 -512 9 -519 3 -520C6 -500 3 -440 1 -400L0 -350C1 -300 9 -260 11 -214C15 -150 10 -70 5 5C13 4 18 0 19 -8Z', fill(dark))
  out += path('M-11 -196C-13 -160 -13 -110 -10 -66', line(light, 5)) + path('M-11 -42V-30', line(light, 5))
  for (let i = 0; i < 5; i++) out += path(`M-7 ${-206 + i * 13}Q0 ${-200 + i * 13} 8 ${-206 + i * 13}`, line(dark, 3.4))
  return out
}
/** Two brushes in a tumbler that stands on (0, 0); 1 is a glass 236 wide. */
function pair() {
  const back = oval(0, -262, 118, 17, fill('rim')) + oval(0, -262, 108, 12, fill('glass'))
  const wall = 'M-118 -262L-98 -14C-96 0 -86 6 -70 6H70C86 6 96 0 98 -14L118 -262C104 -238 -104 -238 -118 -262Z'
  const front = path(wall, fill('glass', 0.55)) + path('M-96 -20C-60 -6 60 -6 96 -20L98 -14C96 0 86 6 70 6H-70C-86 6 -96 0 -98 -14Z', fill('rim', 0.85))
    + path('M-118 -262C-104 -240 104 -240 118 -262', line('glass-light', 5)) + path('M-94 -214L-80 -56', line('glass-light', 10)) + path('M-72 -206L-68 -160', line('glass-light', 5))
  const lean = 3.7
  const left = group(brush(['main', 'main-dark', 'main-light'], ['glass-light', 'main-light']), `translate(-74 -22) rotate(${lean})`)
  const right = group(brush(['accent', 'accent-dark', 'accent-light'], ['glass-light', 'accent-light']), `translate(74 -22) scale(-1 1) rotate(${lean})`)
  return oval(26, 6, 150, 13, fill('ink', 0.14)) + path(`M-118 -262C-104 -280 104 -280 118 -262L98 -14H-98Z`, fill('glass', 0.8)) + back + left + right + front
}
/** A tube of toothpaste on its side, squeezed from the middle. */
const tube = (x, y, s) => group(oval(6, 5, 128, 8, fill('ink', 0.14)) + path('M-118 -52H-108V4H-118Z', fill('accent-dark')) + path('M-108 -52C-70 -50 -40 -26 -8 -34C30 -46 58 -56 84 -52L92 -44V-8L84 0C50 6 -60 4 -108 4Z', fill('mint')) + path('M-108 -14C-60 -8 30 -10 90 -14L92 -8L84 0C50 6 -60 4 -108 4Z', fill('rim')) + path('M-88 -36C-60 -30 -40 -14 -10 -20C20 -28 44 -38 74 -38', line('glass-light', 7)) + rect(92, -40, 9, 28, fill('rim')) + rect(101, -44, 26, 36, fill('accent'), 3) + path('M107 -42V-10M114 -42V-10M121 -42V-10', line('accent-dark', 2.4)), `translate(${r1(x)} ${r1(y)}) scale(${s})`)

const PARTS = Object.freeze([
  part('names', 'who is getting married', { needed: true, notes: ['first', 'second'], put: ([a, b]) => ({ first: a, second: b ? `& ${b}` : '' }) }),
  part('day', 'the day', { needed: true }), part('time', 'what time it starts'), part('place', 'where it is', { needed: true }), part('reply', 'who to reply to, and by when'),
])
const SAYS = 'Two toothbrushes in one glass, leaning together with their bristles touching'

function invitation() {
  const shape = SHAPES.invitation
  const { width: W, height: H } = shape
  const small = { font: FONT, size: 16, color: C.ink, weight: 500 }
  const sink = 506
  return [
    page(shape, C.sun),
    plain('sink', { x: 0, y: sink, w: W, h: H - sink, fill: C.milk }),
    drawing('brushes', { x: 208, y: 128, w: 272, h: 424, marks: group(pair(), `translate(348 536) scale(0.74)`), palette: C, says: SAYS }),
    words('first', { x: 26, y: 10, w: 428, h: 116, size: 80, font: FONT, weight: 700, spacing: -0.045, color: C.blueWords, tall: 0.9, valign: 'bottom', role: 'title', one: true, text: 'June' }),
    words('second', { x: 26, y: 111, w: 268, h: 120, size: 80, font: FONT, weight: 700, spacing: -0.045, color: C.redWords, tall: 0.9, role: 'title', one: true, text: '& Rafi' }),
    words('what', { x: 26, y: 240, w: 190, h: 88, text: 'are sharing\na bathroom.\nFor good.', ...small, size: 21, tall: 1.15 }),
    words('day', { x: 26, y: 522, w: 250, h: 32, valign: 'bottom', text: 'Friday, October 16', ...small, weight: 700 }),
    words('time', { x: 26, y: 554, w: 250, h: 32, text: 'at five o’clock', ...small }),
    words('place', { x: 26, y: 584, w: 230, h: 58, valign: 'bottom', text: 'City Hall, then\nThe Copper Room', ...small, tall: 1.2 }),
    words('reply', { x: 264, y: 584, w: 190, h: 58, align: 'right', valign: 'bottom', text: 'Reply by September 1\n555 0118', ...small, size: 13 }),
  ]
}
/** To send: the glass stands on the edge of the sink at the foot, and the brushes reach up beside the words. */
function story() {
  const shape = SHAPES.story
  const { width: W, height: H } = shape
  const small = { font: FONT, size: 40, color: C.ink, weight: 500 }
  const sink = 1690
  return [
    page(shape, C.sun),
    plain('sink', { x: 0, y: sink, w: W, h: H - sink, fill: C.milk }),
    drawing('brushes', { x: 480, y: 830, w: 600, h: 1000, marks: group(pair(), `translate(776 1776) scale(1.74)`), palette: C, says: SAYS }),
    drawing('paste', { x: 40, y: 1700, w: 420, h: 140, marks: tube(240, 1800, 1.5), palette: C, says: 'A squeezed tube of toothpaste' }),
    words('first', { x: 60, y: 250, w: 960, h: 262, size: 184, font: FONT, weight: 700, spacing: -0.045, color: C.blueWords, tall: 0.9, valign: 'bottom', role: 'title', one: true, text: 'June' }),
    words('second', { x: 60, y: 490, w: 960, h: 262, size: 184, font: FONT, weight: 700, spacing: -0.045, color: C.redWords, tall: 0.9, role: 'title', one: true, text: '& Rafi' }),
    words('what', { x: 60, y: 744, w: 620, h: 118, text: 'are sharing a bathroom.\nFor good.', tall: 1.15, ...small, size: 44 }),
    words('day', { x: 60, y: 868, w: 560, h: 116, valign: 'bottom', text: 'Friday,\nOctober 16', ...small, weight: 700, tall: 1.2 }),
    words('time', { x: 60, y: 984, w: 560, h: 64, text: 'at five o’clock', ...small, size: 38 }),
    words('place', { x: 60, y: 1034, w: 560, h: 102, text: 'City Hall, then\nThe Copper Room', ...small, tall: 1.2, size: 37 }),
    words('reply', { x: 60, y: 1132, w: 600, h: 115, valign: 'bottom', text: 'Reply by September 1\n555 0118', ...small, size: 34, tall: 1.2 }),
  ]
}

export default Object.freeze({
  slug: 'design-two-brushes', title: 'Wedding, two toothbrushes', kind: 'invitation', parts: PARTS,
  summary: 'A wedding invitation with two toothbrushes in one glass, leaning together, bristles to bristles.',
  description: describe('The names, day, time, place and reply line are each a text note of their own, and the glass with its brushes is one drawing.', 'invitation'),
  synonyms: ['wedding', 'getting married', 'city hall', 'elopement', 'funny', 'moving in'],
  pages: [{ shape: SHAPES.invitation, notes: invitation() }, { shape: SHAPES.story, notes: story() }],
})
