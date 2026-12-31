// "Arc": the plan of a day set like a good book: a fine line rises and falls over the page like the path of the sun, with a point on it for
// everything that goes on, and under it a table with the times at the left and the rooms at the right. A break is a line of italics.
// A long day goes on overleaf; on a phone it runs over as many pages as it can be read on. Content: families.mjs, `program`.
import { Fill, Frame, Row, Stack } from '../../lib/flow.mjs'
import { face, w } from '../../lib/theme.mjs'
import { brushes, circle, draw, mix, path, rect, withColors } from '../../art/bold.mjs'
import { Rule, after } from '../../art/blocks.mjs'
import { Beside, CLEAR, CLEAR_TITLE, TIMES, airy, besides, filled, joined, long, over, slots, text, timeType, whenOf } from '../../art/day.mjs'

const N = 'Newsreader', S = 'Work Sans', type = {
  item: face(N, 600, [15.5, 19.5, 26], 1.18, { least: 13.6, balance: true }), time: face(N, 600, [15.5, 19.5, 26], 1.18, { least: 13.6 }), ...TIMES(N, 600), small: face(S, 400, [11.6, 13.8, 17.6], 1.34, { least: 11 }), room: face(S, 500, [11.6, 13.8, 17.6], 1.34, { least: 11 }), pause: { ...face(N, 500, [14, 17, 22], 1.2, { least: 12.6 }), italic: true },
  group: face(S, 600, [11.2, 12.8, 16], 1.2, { least: 11, caps: true, spacing: 0.08 }), host: face(S, 600, [11.6, 13.4, 16], 1.25, { least: 11, balance: true, caps: true, spacing: 0.07 }), line: { ...face(N, 500, [15, 18.5, 23], 1.3, { least: 13, balance: true }), italic: true }, fact: face(S, 600, [13.4, 16.6, 21], 1.3, { least: 12.4, balance: true }),
}
const PAIRS = { newsreader: { head: face(N, 700, [38, 60, 86], 0.98, { lines: 3, balance: true, spacing: -0.02 }), ...type }, playfair: { head: face('Playfair Display', 700, [35, 55, 80], 1, { lines: 3, balance: true, spacing: -0.01 }), ...type } }
const more = (color) => ({ mainWord: color.main, faint: mix(color.sun, color.paper, 0.76), path: mix(color.main, color.paper, 0.5), litQuiet: mix(color.quiet, color.ink, 0.22) })
const blank = { h: () => 0, put() {} }
/** The way of the sun: a flat arc from edge to edge, a point for each thing on it, a ring for each break. from, to: where on it this page's part begins and ends. */
const arc = (rows, { from = 0, all = rows.length, deep = 1 }) => Fill((x, y, W, H, c) => {
  const p = brushes(c.color), u = c.u, at = (t) => [W * (-0.02 + 1.04 * t), H * (1 - 0.84 * deep * (1 - Math.abs(2 * t - 1) ** 2.7))], points = Array.from({ length: 61 }, (_, i) => at(i / 60)), noon = at(0.5)
  const marks = Array.from({ length: all }, (_, i) => { const [a, b] = at((i + 1.1) / (all + 1.2)), here = i >= from && i < from + rows.length, slot = rows[i - from]; return !here ? circle(a, b, 3.4 * u, p.fill('path')) : slot.pause ? circle(a, b, 7 * u, p.fill('paper')) + circle(a, b, 4.6 * u, p.line('accent', 2.2 * u)) : circle(a, b, 7.4 * u, p.fill('accent')) }).join('')
  return draw('picture', 'The way of the sun over the day, with a point for everything that goes on', [x, y, W, H], `<defs><clipPath id="over"><path d="M${points.map(([a, b]) => `${a.toFixed(1)} ${b.toFixed(1)}`).join('L')}L${W} ${H}L0 ${H}Z"/></clipPath></defs><g clip-path="url(#over)">${rect(0, 0, W, H, p.fill('faint'))}</g>${circle(noon[0], noon[1], 30 * u, p.fill('sun'))}${path(`M${points.map(([a, b]) => `${a.toFixed(1)} ${b.toFixed(1)}`).join('L')}`, p.line('path', 2 * u))}${marks}`, c)
})
function plan(rows, c, { narrow = false, m = 52 }) {
  const wide = c.page.width / c.u - 2 * m, first = narrow ? 80 : 112, rooms = !narrow && rows.some((slot) => slot.items.some(([, x]) => filled(x.room))), third = rooms ? 150 : 0, gap = narrow ? 16 : 22, cols = rooms ? [first, wide - first - third - 2 * gap, third] : [first, wide - first - gap], o = { cols, gap }, hours = timeType(rows, narrow), air = airy(rows.length) * 0.5
  const thing = ([id, x]) => { const part = text(x.name).slice(0, 30) || 'Item', under = rooms ? [x.by, x.who] : [x.by, x.room, x.who]; const some = under.map((v, i) => filled(v) && w(`${id}_${['a', 'b', 'c'][i]}`, v, 'small', { color: 'soft', quiet: 'quiet', part: `${part}, more` })).filter(Boolean); return [Stack([after(w(`${id}_name`, x.name, 'item', { quiet: 'quiet', part }), some.length ? [4, 5.5, 8] : 0), ...some.map((one, i) => after(one, i === some.length - 1 ? 0 : [2.5, 3.5, 5]))]), rooms ? w(`${id}_room`, x.room, 'room', { color: 'accentWord', quiet: 'quiet', align: 'right', part: `${part}, where` }) ?? blank : null].filter(Boolean) }
  return Stack(rows.flatMap((slot, i) => {
    const id = slot.items[0][0], last = i === rows.length - 1, time = (role) => (filled(slot.time) ? w(`${id}_time`, slot.time, role, { color: 'mainWord', quiet: 'quiet', part: 'Time' }) : blank), rule = (k) => after(Rule(`${id}_line${k}`, { color: 'line', thick: 1.4 }), [9, 13, air])
    const named = slot.head && Stack([filled(slot.head.name) && after(w(slot.head.id, slot.head.name, 'group', { color: 'accentWord', quiet: 'quiet', part: 'Part of the day' }), filled(slot.head.more) ? [3, 4, 6] : 0), filled(slot.head.more) && w(`${slot.head.id}_more`, slot.head.more, 'small', { color: 'soft', part: 'Part of the day, more' })].filter(Boolean))
    const items = slot.items.map((one, k) => after(Row([k ? blank : slot.pause ? time(hours === 'time' ? 'pause' : hours) : time(hours), ...(slot.pause ? [w(`${one[0]}_name`, one[1].name, 'pause', { color: 'soft', quiet: 'quiet', part: text(one[1].name).slice(0, 30) || 'Break' }), rooms && (w(`${one[0]}_room`, one[1].room, 'room', { color: 'soft', align: 'right', part: 'Where' }) ?? blank)].filter(Boolean) : thing(one))], o), k === slot.items.length - 1 ? (last ? 0 : rows[i + 1].head ? [18, 26, air * 1.7] : [9, 13, air]) : [8, 11, 17]))
    const also = slot.pause && !rooms ? slot.items.filter(([, x]) => filled(x.room)).map(([own, x]) => after(Row([blank, w(`${own}_room`, x.room, 'small', { color: 'soft', part: 'Where' })], o), last ? 0 : [9, 13, air])) : []
    if (also.length) after2(items.at(-1), [3, 4, 6])
    return [(slot.head || i) && (slot.head ? after(named, [8, 11, 17]) : null), ...(i || slot.head ? [rule(1)] : [rule(0)]), ...items, ...also].filter(Boolean)
  }))
}
const after2 = (kid, gap) => { kid.after = gap; return kid }
const head = (d, align) => { const on = (id, v, role, part, o = {}) => w(id, v, role, { align, quiet: 'litQuiet', part, ...o }); return Stack([filled(d.host) && after(on('host', d.host, 'host', 'Whose day', { color: 'accentWord' }), [9, 12, 18]), after(on('title', d.title, 'head', 'Title', { color: 'mainWord' }), filled(d.line) ? [9, 13, 19] : CLEAR_TITLE), filled(d.line) && after(on('line', d.line, 'line', 'Line', { color: 'soft' }), CLEAR), ...whenOf(d).map(([id, v]) => after(on(id, v, 'fact', 'When'), [5, 7, 10])), filled(d.place) && after(on('place', d.place, 'fact', 'Place'), [5, 7, 10]), filled(d.address) && on('address', d.address, 'small', 'Address', { color: 'soft' })].filter(Boolean)) }
/** One page: the arc at its head, the names in it, the table, and at its foot what is said beside the plan. */
function sheet(part, d, c, { from, all, last, share, first, narrow, m }) {
  const beside = last && Beside(d), X = (100 * m * c.u) / c.page.width, foot = beside ? Math.min(20, 4.5 + 3.4 * [d.words, d.notes, d.thanks, d.reach, ...(d.people ?? [])].filter((one) => one?.names || filled(one)).length) : 0, top = narrow ? 7 : 2.6
  return Frame([first ? { at: [0, top, 100, share - top], kid: arc(part, { from, all }) } : narrow ? { at: [0, 4, 100, 12], kid: arc(part, { from, all, deep: 0.6 }) } : { at: [0, 1.5, 100, 9.5], kid: arc(part, { from, all, deep: 0.56 }) },
    first && { at: [narrow ? 17 : 18, top + (share - top) * (narrow ? 0.36 : 0.4), narrow ? 66 : 64, (share - top) * (narrow ? 0.6 : 0.56)], v: 'middle', kid: head(d, 'center') }, !first && !narrow && { at: [X, 11.4, 100 - 2 * X, 2.6], v: 'middle', most: 0.4, kid: w('title2', d.title, 'group', { color: 'mainWord', align: 'center', part: 'Title' }) },
    { at: [X, share + 2, 100 - 2 * X, 93 - share - foot], v: 'top', kid: plan(part, c, { narrow, m }) }, beside && { at: [X, 97 - foot, 100 - 2 * X, foot - 1], v: 'bottom', most: 0.6, kid: beside }])
}
const tracked = ({ rows, tracks }) => (tracks ? rows.map((slot) => ({ ...slot, items: slot.items.map(([id, x, track]) => [id, track === null || slot.pause ? x : { ...x, room: joined([tracks[track], x.room], ', ') }, null]) })) : rows)
function sides(d, c0) {
  const c = withColors(c0, more), rows = tracked(slots(d.sections)), size = long(rows) + rows.filter((slot) => slot.items.length > 1).length * 0.6, parts = over(rows, size > 13 ? 2 : 1)
  return parts.map((part, i) => ({ name: i ? 'The day, overleaf' : 'The day', ways: (i ? [15] : size > 8.5 ? [32, 29, 36] : size > 4.6 ? [38, 34, 42] : [50, 46]).map((share) => ({ name: `head ${share}`, tree: sheet(part, d, c, { from: parts.slice(0, i).flat().length, all: rows.length, last: i === parts.length - 1, share, first: !i, m: 52 }) })) }))
}
/** On a phone, page by page. (The top is left to the clock.) */
function screens(d, c0, order) {
  const c = withColors(c0, more), rows = tracked(slots(d.sections)), parts = over(rows, order.length), few = besides(d) < 170
  const pages = parts.map((part, i) => ({ name: i ? `The day, page ${i + 1}` : 'The day', ways: (i ? [16] : [44, 40, 36, 54]).map((share) => ({ name: `phone ${share}`, tree: sheet(part, d, c, { from: parts.slice(0, i).flat().length, all: rows.length, narrow: true, last: few && i === parts.length - 1, share, first: !i, m: 28 }) })) }))
  return few ? pages : [...pages, { name: 'Good to know', ways: [{ name: 'phone, last', tree: Frame([{ at: [0, 9, 100, 18], kid: arc(rows, {}) }, { at: [8, 32, 84, 60], v: 'top', kid: Beside(d, { role: 'line', gap: [18, 26, 44] }) }]) }] }]
}
export default {
  id: 'program/arc', family: 'program', name: 'Sun arc',
  is: 'The plan of a day set like a book page: the path of the sun over the name with a point for each hour, under it a table with times and rooms.', good: 'a conference, a board day, a retreat, a symposium, a training day, a parish day', not: 'a concert, a children’s party, a wedding',
  kinds: ['event-agenda'], tags: ['calm', 'formal', 'classic', 'day'], takes: { sections: [1, 6], items: [1, 26], photo: false }, needs: ['title', 'sections'], sizes: ['letter', 'a4', 'story'], ways: ['ltr'], pairs: PAIRS, margin: 40,
  themes: { ink: { main: '#22324a', accent: '#b4512f', sun: '#f0c15a', paper: '#fbf8f0' }, olive: { main: '#3a4a2c', accent: '#a8552a', sun: '#ecc25c', paper: '#faf8ec' }, wine: { main: '#5a2236', accent: '#a85a2c', sun: '#efbf62', paper: '#fcf7f1' }, slate: { main: '#2f3b40', accent: '#a34f34', sun: '#e8bd60', paper: '#f8f7f2' } },
  scenes: { work: { theme: 'ink', on: [] }, garden: { theme: 'olive', on: ['garden', 'school', 'camp', 'outdoor', 'farm'] }, arts: { theme: 'wine', on: ['museum', 'library', 'arts', 'music', 'evening'] } },
  more, sides, screens,
}
