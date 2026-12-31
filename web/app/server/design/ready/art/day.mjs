// What the plans of a day share: the times one under the other, what goes on at the same time side by side, the breaks quieter than the
// rest, and the day over as many pages as it can be read on. What they gave stands in their words and their order; no time is reckoned
// or written another way. Content: families.mjs, `program`.
import { Row, Stack } from '../lib/flow.mjs'
import { face, said, w } from '../lib/theme.mjs'
import { thingMarks, thingSays, draw } from './bold.mjs'
import { after } from './blocks.mjs'
import { CLEAR, CLEAR_TITLE, filled, isPause, joined } from './running.mjs'

const text = (v) => String(said(v ?? '').text ?? '').trim(), key = (v) => text(v).toLowerCase().replace(/\s+/g, '')
/** Two groups that go on at the same times are two tracks: at least two of their times are the same. */
export const tracksOf = (groups) => { const [a, b] = groups.map((s) => new Set((s.items ?? []).map((x) => key(x.time)).filter(Boolean))); return groups.length === 2 && filled(groups[0].name) && filled(groups[1].name) && [...a].filter((one) => b.has(one)).length > 1 ? groups.map((s) => s.name) : null }
/** The day as rows: [{ time, items: [[id, thing, track]], pause, head }]. What begins at the same time is one row. head: the group that begins there. */
export function slots(sections) {
  const groups = sections.filter((s) => s.items?.length), tracks = tracksOf(groups), rows = []
  const put = (x, id, head = null, track = null) => {
    const last = rows.at(-1), same = last && key(x.time) && key(x.time) === key(last.time) && !head
    if (same && last.items.some(([, one]) => key(one.name) === key(x.name) && key(one.by) === key(x.by) && key(one.room) === key(x.room))) { last.items[0][2] = null; return }
    if (same) { last.items.push([id, x, track]); last.pause = false } else rows.push({ time: x.time, items: [[id, x, track]], pause: isPause(x), head })
  }
  if (!tracks) { groups.forEach((s, i) => s.items.forEach((x, k) => put(x, `item${i + 1}_${k + 1}`, k ? null : filled(s.name) || filled(s.more) ? { ...s, id: `section${i + 1}` } : null))); return { rows, tracks } }
  // (the two run on side by side: what only one of them has stands where it comes in its own order)
  const [a, b] = groups.map((s, i) => s.items.map((x, k) => [x, `item${i + 1}_${k + 1}`])), at = [0, 0]
  while (at[0] < a.length || at[1] < b.length) {
    const next = b.findIndex(([x], k) => k >= at[1] && a[at[0]] && key(x.time) === key(a[at[0]][0].time))
    if (at[0] >= a.length || (next > at[1])) { put(b[at[1]][0], b[at[1]][1], null, 1); at[1] += 1; continue }
    put(a[at[0]][0], a[at[0]][1], null, 0); at[0] += 1
    if (next === at[1]) { put(b[at[1]][0], b[at[1]][1], null, 1); at[1] += 1 }
  }
  return { rows, tracks }
}
/** How much room a row takes, about: what the day is parted by. */
const size = (row) => (row.pause ? 0.6 : 1 + (row.items.length > 2 ? (row.items.length - 1) * 0.8 : 0)) + (row.head ? 0.6 : 0)
export const long = (rows) => rows.reduce((sum, row) => sum + size(row), 0)
/** The rows over so many pages, about as full, never between two things that go on at once. */
export function over(rows, many) {
  const all = long(rows), pages = [[]]
  let sum = 0
  for (const row of rows) { if (pages.at(-1).length && pages.length < many && sum + size(row) / 2 > (all * pages.length) / many) pages.push([]); pages.at(-1).push(row); sum += size(row) }
  return pages
}
// What people do in a break, by what it is called: only then does a drawing stand beside it.
const EATS = /\b(?:lunch|almuerzo|comida|almoço|déjeuner|mittagessen|mittagspause|dinner|supper|cena|jantar|dîner|abendessen)\b/iu, DRINKS = /(?:^|[^\p{L}])(?:coffee|tea|fika|café|kaffee|kaffeepause|goûter|chá|té)(?![\p{L}])/iu
export const breakThing = (row) => { const name = text(row.items[0]?.[1]?.name); return EATS.test(name) ? 'plate' : DRINKS.test(name) ? 'cup' : null }
/** A small drawing at the end of a line. */
export const Small = (id, name, c, high, on = 'paper') => ({ h: () => 0, put: (x, y, w0, h, cc, out) => { const s = high * cc.u; out.push(draw(id, thingSays(name), [x + w0 - s, y + h / 2 - s / 2, s, s], thingMarks(name, [0, 0, s, s], c, { on, pad: 0.02 }), c, 'Break')) } })
/** One thing that goes on: what it is, under it who leads it and where. */
export function Thing([id, x], { name = 'item', small = 'small', ink = 'ink', soft = 'soft', quiet = 'quiet', align = 'left', gap = [4.5, 6, 9], apart = false } = {}) {
  const part = text(x.name).slice(0, 30) || 'Item', where = joined([x.by, x.room], '  ·  '), more = filled(x.who)
  // (in a narrow column who and where stand under each other when they do not go on one line)
  if (apart && filled(x.by) && filled(x.room) && where.text.length > 40) return Thing([id, { ...x, by: x.by, room: null, who: joined([x.room, x.who], '. ') }], { name, small, ink, soft, quiet, align, gap })
  return Stack([after(w(`${id}_name`, x.name, name, { color: ink, quiet, align, part }), where.text || more ? gap : 0), where.text && after(w(`${id}_by`, where, small, { color: soft, quiet, align, part: `${part}, who and where` }), more ? gap : 0), more && w(`${id}_who`, x.who, small, { color: soft, quiet, align, part: `${part}, more` })].filter(Boolean))
}
/** What goes on at one time: one thing, two side by side, more under each other. narrow: under each other from two on. */
export function Things(row, { narrow = false, side = 22, rules = null, tracks = null, ...how } = {}) {
  const all = row.items.map((one) => Thing(one, { ...how, apart: narrow })), empty = { h: () => 0, put() {} }
  // (one track alone at that time stands under its own name)
  if (tracks && all.length === 1 && row.items[0][2] !== null && !narrow) return Row(row.items[0][2] ? [empty, all[0]] : [all[0], empty], { gap: side })
  if (all.length === 2 && !narrow) return Row(all, { gap: side, ...(rules && { rules: `${row.items[0][0]}_${rules}` }) })
  return Stack(all.map((one, i) => after(one, i === all.length - 1 ? 0 : [8, 11, 16])))
}
/** The time column takes as much as their longest time needs: "8:30", "8:30 am", "10:15 – 11:00 am". A day without times has none. */
export const timed = (rows) => Math.max(0, ...rows.map((row) => text(row.time).length))
/** The type of the times, one for the whole day: "8:30" as large as what goes on then, "8:30 am" and "8:30 – 9:15" a little smaller, on one line as long as they can. */
export const timeType = (rows, narrow = false) => { const most = timed(rows); return most < (narrow ? 6 : 9) ? 'time' : narrow && most > 10 ? 'time3' : 'time2' }
export const TIMES = (family, weight, more = {}) => ({ time2: face(family, weight, [12.4, 14.4, 17], 1.2, { least: 11.6, lines: 1, give: 0.75, ...more }), time3: face(family, weight, [12.4, 14, 16], 1.2, { least: 11.6, ...more }) })
/** What is said beside the plan: on a page of its own size, under it. */
export function Beside(d, { ink = 'ink', soft = 'soft', label = 'accentWord', role = 'small', gap = [8, 11, 17] } = {}) {
  const people = (d.people ?? []).filter((one) => filled(one.names))
  const all = [filled(d.words) && w('words', d.words, role, { color: ink, part: 'About the day' }), ...people.map((one, i) => w(`people${i + 1}`, joined([one.role, one.names], ': '), role, { color: ink, part: `Names ${i + 1}` })), filled(d.notes) && w('notes', d.notes, role, { color: ink, part: 'Please note' }), filled(d.thanks) && w('thanks', d.thanks, role, { color: soft, part: 'Thanks' }), filled(d.reach) && w('reach', d.reach, role, { color: label, part: 'How to reach us' })].filter(Boolean)
  return all.length ? Stack(all.map((one, i) => after(one, i === all.length - 1 ? 0 : gap))) : null
}
export { CLEAR, CLEAR_TITLE, filled, joined, text }
/** Day and hours: on one line when both read on ("Friday, May 7, 8:00 to 4:00"), else each on its own. */
export const whenOf = (d) => (filled(d.day) && filled(d.time) && (/^\p{L}/u.test(text(d.time)) || Boolean(said(d.day).sample) !== Boolean(said(d.time).sample) || text(d.day).length + text(d.time).length > 44) ? [['day', d.day], ['time', d.time]] : [['when', joined([d.day, d.time])]].filter(([, v]) => v.text))
/** The room between two rows: the fewer there are, the more. */
export const airy = (n) => Math.max(38, Math.min(160, 780 / Math.max(3, n) - 34))
/** What is said beside the plan, in letters: a little of it stands under the last things of the day, more on a page of its own (on a phone). */
export const besides = (d) => [d.words, d.notes, d.thanks, d.reach, ...(d.people ?? []).flatMap((one) => [one.role, one.names])].reduce((sum, v) => sum + text(v).length, 0)
