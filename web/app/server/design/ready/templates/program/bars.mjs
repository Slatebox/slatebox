// "Bars": a concert on one folded sheet of light paper. Round-topped bars, tall and short like the pipes of an organ or the strokes of
// a drummer, stand along the foot from the back to the front; the name is large over them. Inside each piece has its number.
// On a phone the same evening on one tall page. Content: families.mjs, `program`.
import { Fill, Frame, Row, Stack } from '../../lib/flow.mjs'
import { face, said, w } from '../../lib/theme.mjs'
import { draw, mix, rect, withColors } from '../../art/bold.mjs'
import { after, nothing } from '../../art/blocks.mjs'
import { Group, LARGE, People, composers, filled, halves, isBare, isShort, lines, onPhone, twoPages } from '../../art/running.mjs'
import { brushes } from '../../art/staves.mjs'
import { seeded } from '../../art/pens.mjs'
import { seedOf } from '../../art/contours.mjs'

const O = 'Outfit', body = { item: face(O, 600, [12.4, 16, 24], 1.24, { least: 11.6 }), by: face(O, 400, [12, 15, 21], 1.26, { least: 11.2, lines: 1, give: 0.7 }), by2: face(O, 400, [12, 13.6, 17], 1.3, { least: 11, lines: 1, give: 0.7 }), by3: face(O, 400, [12, 13.6, 17], 1.3, {least: 11}), small: face(O, 400, [11.6, 13.6, 18.5], 1.36, { least: 11 }), names: face(O, 400, [11.6, 14, 18.5], 1.5, { least: 11 }), line: face(O, 400, [14.5, 18, 24], 1.34, { least: 12, balance: true }), label: face(O, 700, [11.6, 13, 16], 1.3, { least: 11 }), fact: face(O, 600, [15, 19, 26], 1.26, { least: 13, balance: true }) }
const PAIRS = {
  outfit: { head: face(O, 800, [38, 62, 92], 0.96, { lines: 4, balance: true, spacing: -0.035 }), group: face(O, 800, [17, 23, 34], 1.1, { lines: 2, balance: true, spacing: -0.015 }), ...body },
  serif: { head: face('DM Serif Display', 400, [40, 64, 96], 0.98, { lines: 4, balance: true, spacing: -0.015 }), group: face('DM Serif Display', 400, [18, 24, 35], 1.12, { lines: 2, balance: true }), ...body },
}
const more = (color) => ({ mainWord: color.main, pale: mix(color.main, color.paper, 0.72), pale2: mix(color.accent, color.paper, 0.62) })
/** Bars from left to right along a foot, n of them; high(i, n): how much of the height, 0 to 1. */
function bars(p, W, H, { n, high, seed, most = 1, gap = 0.26, from = 0, to = W }) {
  const next = seeded(seed + 11), step = (to - from) / n, wide = step * (1 - gap), colors = ['main', 'accent', 'sun', 'main', 'pale', 'accent', 'main', 'sun', 'pale2']
  let last = null
  return Array.from({ length: n }, (_, i) => {
    let color = colors[Math.floor(next() * colors.length)]
    if (color === last) color = colors[(colors.indexOf(color) + 1) % colors.length]
    last = color
    const h = Math.max(wide * 1.1, H * Math.min(most, high(i, n) * (0.78 + next() * 0.3))), x = from + i * step + (step - wide) / 2
    // (a round head, and a foot that goes off the page)
    return rect(x, H - h, wide, h + wide, p.fill(color), wide / 2)
  }).join('')
}
const ink = (id, v, role, part, o = {}) => w(id, v, role, { color: 'ink', quiet: 'quiet', part, ...o })
const pieces = (sections) => sections.reduce((n, s) => n + (s.items?.length ?? 0), 0)
function sides(d, c0) {
  const c = withColors(c0, more), p = brushes(c.color), seed = seedOf(said(d.title).text), people = d.people ?? [], names = people.reduce((n, one) => n + String(said(one.names ?? '').text ?? '').length, 0)
  const beside = pieces(d.sections) <= 9 && (names > 110 || filled(d.words)), order = beside ? [d.sections] : halves(d.sections), back = beside ? [] : people, long = String(said(d.title).text).length > 26
  // low at the back, a rise over the fold, and under the name low enough to leave it room
  const outside = Fill((x, y, W, H) => draw('picture', 'A row of round-topped bars, tall and short', [x, y, W, H], bars(p, W, H, { n: 27, seed, high: (i, n) => { const t = i / (n - 1); return 0.13 + 0.2 * Math.sin(t * 9.2 + seed % 7) ** 2 + (long ? 0.1 : 0.17) * Math.exp(-(((t - 0.8) / 0.16) ** 2)) }, most: 0.355 }), c))
  const short = isShort(d), longest = Math.max(...order.map(lines)), band = short ? (isBare(d) ? 57 : 50) : Math.min(48, Math.max(11, 74 - longest * 4.9))
  const foot = Fill((x, y, W, H) => draw('bars', 'A row of round-topped bars across both pages', [x, y, W, H], bars(p, W, H, { n: 44, seed: seed + 3, high: (i, n) => 0.35 + 0.6 * Math.sin((i / n) * 11 + 1) ** 2 }), c))
  const column = (some, from) => Stack([!from && after(w('program', d.labels.program, 'label', { color: 'soft', part: 'Heading' }), [12, 18, 28]), ...some.map((s, i) => after(Group(s, i + from, composers(d)), i === some.length - 1 ? 0 : [20, 28, 48]))].filter(Boolean), { fills: true })
  const words = filled(d.words) && w('words', d.words, 'names', { part: 'About the evening' })
  const right = beside ? Stack([words && after(words, people.length ? [20, 28, 44] : 0), people.length && People(people)].filter(Boolean)) : nothing
  const last = [filled(d.thanks) && after(Stack([after(ink('thanks_label', d.labels.thanks, 'label', 'Thanks heading', { color: 'accentWord' }), [5, 7, 10]), ink('thanks', d.thanks, 'names', 'Thanks')]), [18, 24, 38]), filled(d.notes) && after(ink('notes', d.notes, 'names', 'Please note', { color: 'soft' }), [18, 24, 38]), filled(d.reach) && ink('reach', d.reach, 'names', 'How to reach us', { color: 'accentWord' })].filter(Boolean)
  return [
    { name: 'Outside', ways: [{ name: 'bars', tree: Frame([
      { at: [0, 0, 100, 100], kid: outside },
      { at: [5.2, 7.5, 38, 55], v: 'top', most: 0.75, kid: Stack([back.length && after(People(back), last.length ? [20, 28, 44] : 0), ...last].filter(Boolean)) },
      { at: [55, 7, 40, 4.5], v: 'top', most: 0.7, kid: filled(d.host) ? ink('host', d.host, 'label', 'Who plays', { color: 'accentWord' }) : null },
      { at: [55, 13, 40.5, 28], v: 'top', kid: Stack([after(ink('title', d.title, 'head', 'Title', { color: 'mainWord' }), [10, 15, 22]), ink('line', d.line, 'line', 'Line', { color: 'soft' })]) },
      { at: [55, 46, 40, 15], v: 'top', most: 0.8, kid: Stack([after(ink('day', d.day, 'fact', 'Day', { color: 'accentWord' }), [3, 5, 8]), after(ink('time', d.time, 'fact', 'Time', { color: 'accentWord' }), [7, 9, 13]), after(ink('place', d.place, 'fact', 'Place'), [3, 5, 8]), ink('address', d.address, 'small', 'Address', { color: 'soft' })]) },
    ].filter((b) => b.kid)) }] },
    // (what is on it ends high on the page: the bars stand higher)
    { name: 'Inside', ways: (short ? [band] : [Math.min(50, band + 14), Math.min(48, band + 7), band]).map((high, i) => ({ name: ['over tall bars', 'over high bars', 'over the bars'][short ? 2 : i], tree: Frame([{ at: [0, 100 - high, 100, high], kid: foot }, { at: [5.2, 7, 89.6, 89.5 - high], v: short ? 'middle' : 'top', kid: beside ? Row([column(order[0], 0), right], { gap: 109 }) : twoPages(d, order, short ? LARGE : composers(d)) }]) })) },
  ]
}
/** On a phone, page by page. (The top is left to the clock.) */
function phone(d, c0, order) {
  const c = withColors(c0, more), p = brushes(c.color), seed = seedOf(said(d.title).text)
  const foot = (on) => Fill((x, y, W, H) => draw('picture', 'A row of round-topped bars, tall and short', [x, y, W, H], bars(p, W, H, { n: 24, seed: seed + on, high: (i, n) => 0.35 + 0.6 * Math.sin((i / n) * 8 + 1 + on) ** 2 }), c))
  return onPhone(d, order, {
    ink: { main: 'mainWord', fact: 'ink', day: 'accentWord', label: 'accentWord', quiet: 'soft' },
    first: (head, rows, airy) => [40, 35, 31, 27].map((share) => [share, airy ? 30 : 9]).map(([share, tall]) => ({ name: `phone ${share}`, tree: Frame([{ at: [7.5, 7.5, 85, share - 9], v: 'top', kid: head }, { at: [7.5, share + 1, 85, 97 - tall - share], v: 'top', kid: rows }, { at: [0, 100 - tall, 100, tall], kid: foot(0) }]) })),
    // (few words: the bars stand higher)
    next: (rows, on, letters = 999) => { const tall = letters < 320 ? 38 : letters < 420 ? 28 : 9; return [{ name: 'phone, on', tree: Frame([{ at: [7.5, 8.5, 85, 88 - tall], v: tall > 20 ? 'middle' : 'top', kid: rows }, { at: [0, 100 - tall, 100, tall], kid: foot(on) }]) }] },
  })
}
export default {
  id: 'program/bars', family: 'program', name: 'Bars',
  is: 'A folded sheet of light paper: round-topped bars in three colors along the foot, a large plain name, the pieces in two columns.', good: 'a band, jazz, a recital, a talent show, a young choir, a spring concert', not: 'a memorial, a solemn mass, a conference',
  kinds: ['concert-program'], tags: ['bright', 'modern', 'music', 'young'], takes: { sections: [1, 6], items: [1, 26], photo: false }, needs: ['title', 'sections'], sizes: ['wide11', 'a4wide', 'story'], ways: ['ltr'], pairs: PAIRS, margin: 50,
  themes: { club: { main: '#20407a', accent: '#d9522f', sun: '#f3b93c', paper: '#fdfaf2' }, garden: { main: '#1d5b4a', accent: '#d2553f', sun: '#f0bf45', paper: '#fbfaf0' }, berry: { main: '#5a2358', accent: '#c8433e', sun: '#f2b84a', paper: '#fdf8f3' }, ink: { main: '#26282e', accent: '#c94a2b', sun: '#e8b23f', paper: '#faf8f3' } },
  scenes: { band: { theme: 'club', on: [] }, spring: { theme: 'garden', on: ['spring', 'summer', 'garden', 'may', 'june'] }, night: { theme: 'berry', on: ['jazz', 'cabaret', 'night'] } },
  more, sides, screens: phone,
}
