// A saying carried by its type alone: each line is larger than the one before, and the last fills the page.
import { SHAPES, describe, lineWidth, page, part, plain, words } from './kit.mjs'

const C = Object.freeze({ plum: '#5f17a6', orchid: '#d9b0ff', petal: '#ecd6ff', white: '#ffffff', amber: '#ffb31f' })
const HEAD = 'Fraunces'

const LINES = [['one', 'A little', C.orchid], ['two', 'and a little', C.petal], ['three', 'and a little', C.white], ['is', 'is a', C.amber], ['lot', 'lot.', C.amber]]
/** The lines from the smallest to the largest, each `[size, where its letters stand, how wide its note is]`. The largest note is drawn first, so each line takes its own clicks. */
const grow = (x, at, said = null) => at.flatMap((one, k) => {
  if (!one) return []
  const [size, foot, w] = one, [id, example, color] = LINES[k], text = said ? said[k - (5 - said.length)] : example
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

/** Every way to part a few words into two to five lines (or the one word there is). */
function* parted(list, lines) {
  if (lines === 1) { yield [list.join(' ')]; return }
  for (let k = 1; k <= list.length - lines + 1; k += 1) for (const rest of parted(list.slice(k), lines - 1)) yield [list.slice(0, k).join(' '), ...rest]
}
// a line does not end on one of these, nor the page on it, and "May 2" and "6 pm" stay together
const SMALL = /(?:^|\s)(?:an?|the|of|to|at|on|in|for|and|or|is|are|our|your|my|it|with|from|we)$/iu
const KEPT = /(?<=(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\p{L}*\.?) (?=\d)|(?<=[\d%]) (?=(?:[ap]\.?m|off|years?|days?|hours?|minutes?|percent)(?!\p{L}))/giu
// (nor is "Mrs. Alvarez" parted, or "Ana Ruiz")
const NAMED = /(?<=(?:^|\s)(?:Dr|Mrs?|Ms|Mx|St|Prof)\.?) (?=\p{Lu})|(?<=\s\p{Lu}[\p{Ll}'’]+) (?=\p{Lu}\p{Ll})/gu
/**
 * Somebody's own saying the same way: parted so that every line is larger than the one before and the last fills the page.
 * → [[size, foot, room]] and their words, or null when its first line would be too small. top, foot: where its letters may stand.
 */
function grown(saying, { room, first = room, top, foot: line, low, cap, least }) {
  const list = String(saying).trim().replace(/\s+/g, ' ').replace(KEPT, '\u00a0').replace(NAMED, '\u00a0').split(' '), fits = (line, w) => (w - 16) / lineWidth(HEAD, line)
  let best = null
  for (let n = Math.min(5, list.length); n >= Math.min(2, list.length); n -= 1) for (const lines of parted(list, n)) {
    const sizes = []
    for (let k = n - 1; k >= 0; k -= 1) sizes[k] = Math.min(fits(lines[k], k ? room : first), k === n - 1 ? cap : sizes[k + 1] * 0.7)
    // (a "g" on the last line hangs under it, and stays on the page)
    const foot = Math.min(line, low - (/[gjpqy,;Q]/.test(lines.at(-1)) ? sizes[n - 1] * 0.25 : 0)), tall = sizes.reduce((sum, size, k) => sum + size * (k ? 0.957 : 0.72), 0), by = Math.min(1, (foot - top) / tall)
    if (sizes[0] * by < least) continue
    const score = Math.min(1, tall / (foot - top)) + (0.6 * sizes[n - 1] * by) / cap + 0.04 * n - lines.filter((line) => SMALL.test(line)).length * 0.12 - (lines.at(-1).length < 3 ? 0.3 : 0)
    if (!best || score > best.score) best = { score, lines: lines.map((line) => line.replaceAll('\u00a0', ' ')), sizes: sizes.map((size) => Math.floor(size * by)), tall: tall * by, foot }
  }
  if (!best) return null
  // (one that is not as tall as its place stands a little higher, not at the very foot)
  let at = best.foot - (best.foot - top - best.tall) * 0.4
  const feet = best.sizes.map(() => 0)
  for (let k = best.sizes.length - 1; k >= 0; k -= 1) { feet[k] = at; at -= best.sizes[k] * 0.957 }
  return { lines: best.lines, at: best.sizes.map((size, k) => [size, feet[k], Math.min(k ? room : first, Math.ceil(lineWidth(HEAD, best.lines[k]) * size * 1.06 + 20))]) }
}
const PLACES = Object.freeze({
  post: { x: 56, room: 968, top: 66, foot: 1134, low: 1172, cap: 500, least: 46, end: 1262, last: 1306 }, story: { x: 56, room: 968, top: 270, foot: 1140, low: 1156, cap: 440, least: 40, end: 1160, last: 1244 },
  wide: { x: 76, room: 1768, first: 1280, top: 66, foot: 990, low: 1040, cap: 470, least: 50 },
})
/** The pages in somebody's own words: the notes keep their names, counted from the largest line. */
function anew({ title, about }) {
  return [['post', post], ['story', story], ['wide', wide]].map(([id, draw]) => {
    const { x, end, last, ...place } = PLACES[id], room = { ...place, ...(!about && end && { foot: end, low: last }) }, set = grown(title, room) ?? grown(title, { ...room, least: 0 }), n = set.lines.length
    const lines = grow(x, [...Array(5 - n).fill(null), ...set.at], set.lines).map((note) => ({ ...note, theirs: true }))
    return { shape: SHAPES[id], notes: draw().flatMap((note) => (LINES.some(([name]) => name === note.ids[0]) ? [] : [note])).toSpliced(1 + (id === 'story' ? 4 : 0), 0, ...lines) }
  })
}
// (its lines are drawn anew, so none of them is filled)
const PARTS = Object.freeze([part('title', 'what it says', { needed: true, notes: [], put: () => ({}) }), part('about', 'more about it', { asked: false, notes: ['daily'], put: (words) => ({ daily: words }) })])
export default Object.freeze({
  slug: 'design-a-lot', title: 'A saying in big type', parts: PARTS, anew,
  summary: 'A saying as a post, a story and a wide picture, in type alone: every line is larger than the last, and the final one fills the page.',
  description: describe('Every line is a text note of its own on a plain colored page, with no pictures at all.'),
  synonyms: ['quote', 'saying', 'motivation', 'habit', 'daily practice', 'tip', 'typography'],
  pages: [{ shape: SHAPES.post, notes: post() }, { shape: SHAPES.story, notes: story() }, { shape: SHAPES.wide, notes: wide() }],
})
