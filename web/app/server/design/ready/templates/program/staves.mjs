// "Staves": a concert on one folded sheet. Outside the lines of a staff rise from the back over the fold to the front, with notes on them like
// lights; inside the evening in two calm columns. On a phone the same evening on one tall page. Content: families.mjs, `program`.
import { Fill, Frame, Row, Stack } from '../../lib/flow.mjs'
import { face, said, w } from '../../lib/theme.mjs'
import { draw, mix, withColors } from '../../art/bold.mjs'
import { after, Gap, M, nothing } from '../../art/blocks.mjs'
import { Group, LARGE, People, composers, filled, halves, isBare, isShort, lines, onPhone, twoPages } from '../../art/running.mjs'
import { brushes, evening, ribbon } from '../../art/staves.mjs'
import { seedOf } from '../../art/contours.mjs'

const S = 'Source Serif 4', body = { item: face(S, 600, [12.4, 16.5, 25], 1.24, { least: 11.6 }), by: face(S, 400, [12, 15.4, 22], 1.26, { least: 11.2, italic: true, lines: 1, give: 0.7 }), by2: face(S, 400, [12, 13.6, 17], 1.3, { least: 11, italic: true, lines: 1, give: 0.7 }), by3: face(S, 400, [12, 13.6, 17], 1.3, {least: 11, italic: true}), small: face(S, 400, [11.6, 14, 19], 1.34, { least: 11 }), names: face(S, 400, [11.6, 14.4, 19], 1.46, { least: 11 }), line: face(S, 400, [14.5, 18, 23], 1.36, { least: 12, balance: true, italic: true }), label: face('Josefin Sans', 600, [11.6, 13.2, 16], 1.3, { caps: true, spacing: 0.13, least: 11 }), fact: face('Josefin Sans', 600, [15, 18, 22], 1.32, { least: 13, balance: true }) }
const PAIRS = {
  gloock: { head: face('Gloock', 400, [36, 58, 84], 1.02, { lines: 4, balance: true, spacing: -0.01 }), group: face('Gloock', 400, [17, 23, 34], 1.14, { lines: 2, balance: true }), ...body },
  playfair: { head: face('Playfair Display', 700, [34, 55, 80], 1.02, { lines: 4, balance: true, spacing: -0.015 }), group: face('Playfair Display', 700, [16.5, 22, 32], 1.16, { lines: 2, balance: true }), ...body },
}
const more = (color) => ({ staff: mix(color.main, color.paper, 0.42), moon: mix(color.main, color.paper, 0.07), moon2: mix(color.main, color.paper, 0.12), flake: mix(color.main, color.paper, 0.5), faint: mix(color.main, color.paper, 0.66) })
const winter = (d) => d.scene === 'winter'
/** The way of the ribbon over a sheet, in hundredths of it. */
const way = (W, H, list) => list.map(([x, y]) => [(x / 100) * W, (y / 100) * H])
const dark = (id, v, role, part, o = {}) => w(id, v, role, { color: 'onBand', quiet: 'onBandQuiet', part, ...o })
const facts = (d) => [after(dark('day', d.day, 'fact', 'Day', { color: 'sunWord' }), [4, 6, 9]), after(dark('time', d.time, 'fact', 'Time', { color: 'sunWord' }), [8, 11, 16]), after(dark('place', d.place, 'fact', 'Place'), [4, 6, 9]), dark('address', d.address, 'small', 'Address', { color: 'onBandQuiet' })]
function sides(d, c0) {
  const c = withColors(c0, more), p = brushes(c.color), seed = seedOf(said(d.title).text), items = d.sections.reduce((n, s) => n + (s.items?.length ?? 0), 0), people = d.people ?? [], names = people.reduce((n, one) => n + String(said(one.names ?? '').text ?? '').length, 0)
  const outside = Fill((x, y, W, H) => draw('picture', 'Notes on a staff that rises over the page like a ribbon', [x, y, W, H], evening(p, W, H, { seed, winter: winter(d) ? 0.98 : 0, clear: [[0.03, 0.05, 0.4, 0.5], [0.53, 0.03, 0.44, 0.07], [0.53, 0.5, 0.44, 0.47]], moon: [W * 0.815, H * 0.265, H * 0.2], gap: [H * 0.0125, H * 0.0205], wide: 1.25 * c.u, notes: 17, points: way(W, H, [[-3, 86], [14, 88], [30, 80], [42, 62], [51, 42], [62, 25], [77, 19], [90, 25], [103, 21]]) }), c))
  // (few pieces: the names stand inside beside them; many: they go on the back)
  const beside = items <= 9 && (names > 110 || filled(d.words)), order = beside ? [d.sections] : halves(d.sections), back = beside ? [] : people
  const column = (some, from) => Stack([!from && after(w('program', d.labels.program, 'label', { color: 'soft', part: 'Heading' }), [15, 20, 30]), ...some.map((s, i) => after(Group(s, i + from, composers(d)), i === some.length - 1 ? 0 : [20, 28, 48]))].filter(Boolean), { fills: true })
  const words = filled(d.words) && w('words', d.words, 'names', { part: 'About the evening' })
  const right = () => (beside ? Stack([words && after(words, people.length ? [20, 28, 44] : 0), people.length && People(people)].filter(Boolean)) : nothing)
  // (the lines of the longer page: eight fill it, two leave the staff half of it)
  const short = isShort(d), longest = Math.max(...order.map(lines)), band = short ? (isBare(d) ? 52 : 44) : Math.min(54, Math.max(14.5, 80 - longest * 5.2))
  const top = Fill((x, y, W, H) => draw('staff', 'A staff across both pages', [x, y, W, H], ribbon(p, way(W, H, [[-3, 52], [18, 34], [38, 58], [58, 62], [78, 38], [103, 56]]), { gap: [H * (band > 24 ? 0.06 : 0.085), H * (band > 24 ? 0.06 : 0.085)], wide: 1.1 * c.u, notes: band > 24 ? 13 : 11, seed: seed + 3, lines: 'faint', tones: ['main', 'main', 'accent'] }), c))
  const foot = [filled(d.thanks) && after(Stack([after(dark('thanks_label', d.labels.thanks, 'label', 'Thanks heading', { color: 'sunWord' }), [5, 7, 10]), dark('thanks', d.thanks, 'names', 'Thanks')]), [18, 24, 38]), filled(d.notes) && after(dark('notes', d.notes, 'names', 'Please note', { color: 'onBandQuiet' }), [18, 24, 38]), filled(d.reach) && dark('reach', d.reach, 'names', 'How to reach us', { color: 'sunWord' })].filter(Boolean)
  return [
    { name: 'Outside', ways: [{ name: 'over the fold', tree: Frame([
      { at: [0, 0, 100, 100], kid: outside },
      { at: [5.2, 8, 36, names > 900 && !beside ? 62 : 57], v: 'top', most: 0.75, kid: Stack([back.length && after(People(back, { color: 'onBand', label: 'sunWord', quiet: 'onBandQuiet' }), foot.length ? [20, 28, 44] : 0), ...foot].filter(Boolean)) },
      { at: [55.4, 5.6, 39, 4], v: 'top', most: 0.6, kid: filled(d.host) ? dark('host', d.host, 'label', 'Who plays') : null },
      { at: [55.4, 47, 39.5, 32], v: 'bottom', kid: Stack([after(dark('title', d.title, 'head', 'Title'), [12, 17, 25]), dark('line', d.line, 'line', 'Line', { color: 'onBandQuiet' })]) },
      { at: [55.4, 81.5, 39, 13.5], v: 'bottom', most: 0.7, kid: Stack(facts(d)) },
    ].filter((b) => b.kid)) }] },
    { name: 'Inside', ways: [[band, 'wide band'], [14.5, 'low band']].filter(([h], i) => !i || h < band - 3).map(([h, name]) => ({ name, tree: Frame([{ at: [0, 0, 100, h], kid: top }, { at: [5.2, h + 3.5, 89.6, 91 - h], v: short || h > 30 ? 'middle' : 'top', kid: beside ? Row([column(order[0], 0), right()], { gap: 109 }) : twoPages(d, order, short ? LARGE : composers(d)) }]) })) },
  ]
}
/** On a phone, page by page. (The top is left to the clock.) */
function phone(d, c0, order) {
  const c = withColors(c0, more), p = brushes(c.color), seed = seedOf(said(d.title).text)
  const sky = (share, o = {}) => Fill((x, y, W, H) => draw('picture', 'Notes on a staff that rises over the page like a ribbon', [x, y, W, H], evening(p, W, H, { seed: seed + (o.on ?? 0), winter: winter(d) ? 1 : 0, clear: o.on ? [] : [[0.05, 0.4, 0.9, 0.6]], moon: [W * 0.72, W * ((o.on ? 0.1 : 0.2) + (o.down ?? 0)), W * 0.2], gap: [W * 0.013, W * 0.019], wide: 1.1 * c.u, notes: 9, points: [[-4, 0.2], [16, 0.19], [36, 0.15], [58, 0.105], [80, 0.11], [104, 0.15]].map(([a, b]) => [(a / 100) * W, W * ((o.on ? b * 0.7 + 0.03 : b + 0.02) + (o.down ?? 0))]) }), c))
  return onPhone(d, order, {
    ink: { main: 'onBand', fact: 'onBand', day: 'sunWord', label: 'sunWord', quiet: 'onBandQuiet' },
    first: (head, rows, airy) => (airy ? [56, 51] : [46, 41, 37, 33]).map((share) => ({ name: `phone ${share}`, tree: Frame([{ at: [0, 0, 100, share], kid: sky(share) }, { at: [7.5, 16, 85, share - 18], v: 'bottom', kid: head }, { at: [7.5, share + 3, 85, 92.5 - share], v: 'top', kid: rows }]) })),
    // (few words: the sky takes more of the page, and they stand in the middle of what is left)
    next: (rows, on, letters = 999) => { const share = letters < 420 ? 27 : 13.5; return [{ name: 'phone, on', tree: Frame([{ at: [0, 0, 100, share], kid: sky(share, { on, down: share > 20 ? 0.15 : 0 }) }, { at: [7.5, share + 4, 85, 91 - share], v: share > 20 ? 'middle' : 'top', kid: rows }]) }] },
  })
}
export default {
  id: 'program/staves', family: 'program', name: 'Staves',
  is: 'A folded sheet: notes on a staff rise from the back over the fold to the front, the pieces in two calm columns inside.', good: 'a school concert, a choir, an orchestra, a band, a recital, carols', not: 'a memorial, a conference, a play',
  kinds: ['concert-program'], tags: ['evening', 'music', 'formal', 'festive'], takes: { sections: [1, 6], items: [1, 26], photo: false }, needs: ['title', 'sections'], sizes: ['wide11', 'a4wide', 'story'], ways: ['ltr'], pairs: PAIRS, margin: 50,
  themes: { night: { main: '#14284b', accent: '#e4683f', sun: '#f4c25c', paper: '#fbf6ea' }, wine: { main: '#4b1730', accent: '#e07a4a', sun: '#f1c46c', paper: '#fcf5ea' }, pine: { main: '#12392f', accent: '#dd6a3f', sun: '#efc35e', paper: '#faf6e8' }, slate: { main: '#22303a', accent: '#d8704a', sun: '#e9bd63', paper: '#f9f6ee' } },
  scenes: { music: { theme: 'wine', on: [] }, winter: { theme: 'night', on: ['winter', 'christmas', 'holiday', 'snow', 'december', 'carols', 'navidad', 'natal', 'noel', 'weihnachten'], shows: ['snow'] }, spring: { theme: 'pine', on: ['spring', 'summer', 'garden', 'may', 'june'] } },
  more, sides, screens: phone,
}
