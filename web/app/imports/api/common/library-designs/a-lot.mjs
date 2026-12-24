// A saying carried by its type alone: each line is larger than the one before, and the last fills the page.
import { SHAPES, describe, page, plain, words } from './kit.mjs'

const C = Object.freeze({ plum: '#5f17a6', orchid: '#d9b0ff', petal: '#ecd6ff', white: '#ffffff', amber: '#ffb31f' })
const HEAD = 'Fraunces'

const LINES = [['one', 'A little', C.orchid], ['two', 'and a little', C.petal], ['three', 'and a little', C.white], ['is', 'is a', C.amber], ['lot', 'lot.', C.amber]]
/** The lines from the smallest to the largest, each `[size, where its letters stand, how wide its note is]`. The largest note is drawn first, so each line takes its own clicks. */
const grow = (x, at) => at.map(([size, foot, w], k) => {
  const [id, text, color] = LINES[k]
  // a line's own box: 0.978 of its size above the foot of its letters, 0.255 below (the font's own reach)
  return words(id, { x: x - size * 0.02, y: foot - size * 0.978, w, h: Math.ceil(size * 1.235) + 11, text, size, font: HEAD, weight: 800, color, tall: 1, spacing: -0.02, role: k > 2 ? 'title' : 'subtitle' })
}).reverse()
const daily = (at) => words('daily', { text: 'Ten minutes a day is 60 hours a year.', font: HEAD, weight: 700, color: C.white, tall: 1.2, ...at })

function post() {
  return [
    page(SHAPES.post, C.plum),
    ...grow(56, [[52, 106, 240], [90, 212, 530], [156, 378, 870], [290, 656, 480], [500, 1134, 960]]),
    daily({ x: 56, y: 1184.5, w: 829, h: 98, valign: 'middle', size: 44 }),
  ]
}
function story() {
  const { width: W } = SHAPES.story
  return [
    page(SHAPES.story, C.plum),
    // the same growth again, where a phone covers any words
    ...[[1370, 20, C.orchid], [1424, 44, C.petal], [1502, 96, C.white], [1632, 288, C.amber]].map(([y, h, fill], k) => plain(`bar_${k + 1}`, { x: 0, y, w: W, h, fill })),
    ...grow(56, [[42, 308, 260], [76, 405, 446], [132, 534, 750], [214, 740, 359], [440, 1140, 960]]),
    daily({ x: 56, y: 1159, w: 792, h: 94, valign: 'middle', size: 42 }),
  ]
}
function wide() {
  const lines = grow(76, [[54, 116, 232], [90, 224, 530], [156, 394, 870]])
  return [
    page(SHAPES.wide, C.plum),
    // two notes on one line, so either word can change alone
    ...[['lot', 952, 850, 'lot.'], ['is', 62, 830, 'is a']].map(([id, x, w, text]) => words(id, { x, y: 434, w, h: 630, text, size: 500, font: HEAD, weight: 800, color: C.amber, tall: 1, spacing: -0.02, role: 'title' })),
    ...lines,
    daily({ x: 1420, y: 62, w: 437, h: 234, valign: 'top', size: 46, text: 'Ten minutes a day\nis 60 hours a year.' }),
  ]
}

export default Object.freeze({
  slug: 'design-a-lot', title: 'A saying in big type',
  summary: 'A saying as a post, a story and a wide picture, in type alone: every line is larger than the last, and the final one fills the page.',
  description: describe('Every line is a text note of its own on a plain colored page, with no pictures at all.'),
  synonyms: ['quote', 'saying', 'motivation', 'habit', 'daily practice', 'tip', 'typography'],
  pages: [{ shape: SHAPES.post, notes: post() }, { shape: SHAPES.story, notes: story() }, { shape: SHAPES.wide, notes: wide() }],
})
