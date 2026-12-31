// What the programs share: one thing on the program with who made it and who plays it, a group of them, a break, the names of everybody who
// takes part, and a running order parted over the two halves of a folded sheet. A folded program is one wide sheet printed on both sides:
// its back and its front outside, its two inner pages inside. So it comes out of any printer right, and is folded once.
import { Row, Stack, wideOf } from '../lib/flow.mjs'
import { said, w } from '../lib/theme.mjs'
import { after, Rule } from './blocks.mjs'

const has = (v) => Boolean(String(said(v ?? '').text ?? '').trim())
/** What is no part of the program itself: a break, lunch, the doors. Quieter than the rest. */
const PAUSE = /^(?:(?:short|coffee|tea|lunch|morning|afternoon|refreshment|fika)[ -])*(?:intermission|interval|break|lunch|coffee|tea|pause|recess|doors(?: open)?|registration|check[ -]?in|arrival|welcome coffee|networking|reception|descanso|receso|almuerzo|comida|café|registro|intervalo|pausa|almoço|credenciamento|entracte|déjeuner|accueil|mittagspause|mittagessen|kaffeepause|einlass|anmeldung)(?!\p{L})/iu
// (in a concert only what is nothing but a break: "Tea for Two" is a piece)
const BETWEEN = /^(?:intermission|interval|break|pause|intermedio|entreacto|descanso|intervalo|pausa|entracte)[\s\p{P}\d]*(?:min(?:ute|uto|uten)?s?)?[\s\p{P}]*$/iu
const isBreak = (x) => Boolean(x.pause) || (!has(x.by) && !has(x.who) && BETWEEN.test(String(said(x.name ?? '').text ?? '').trim()))
export const isPause = (one) => Boolean(one.pause) || (!has(one.by) && PAUSE.test(String(said(one.name ?? '').text ?? '').trim()))

/** Two words across from each other: the right one takes the room it needs and no more, the left one has all the rest before it breaks. share: the most of the right one where both are long. */
export function Across([left, one, a], [right, two, b], { gap = 14, share = 0.43 } = {}) {
  // (a hair more than it needs: rounding must not break it)
  const parts = (w, c) => { const g = gap * c.u, room = w - g, need = wideOf(two, b, c) + 3 * c.u, first = wideOf(one, a, c) + 3 * c.u, own = Math.min(need, Math.max(room * share, room - first)); return [room - own, g, own] }
  const h = (w, c) => { const [x, , y] = parts(w, c); return Math.max(left.h(x, c), right.h(y, c)) }
  return { h, dip: (w, c) => { const [x, , y] = parts(w, c), most = h(w, c); return Math.max(0, (left.dip?.(x, c) ?? 0) - (most - left.h(x, c)), (right.dip?.(y, c) ?? 0) - (most - right.h(y, c))) }, rise: (w, c) => { const [x, , y] = parts(w, c); return Math.max(left.rise?.(x, c) ?? 0, right.rise?.(y, c) ?? 0) },
    put(x, y, w, tall, c, out) { const [p, g, q] = parts(w, c); left.put(x, y, p, tall, c, out); right.put(x + p + g, y, q, tall, c, out) } }
}
/** One thing: what it is at the left, whose it is across from it, and who performs it under its name. */
export function Piece(x, id, part, { align = 'left', share = 0.43, byColor = 'soft', type = 'item', by: composer = 'by', under = false, close = false } = {}) {
  // (a break is no piece: it stands as quietly as the names of the composers)
  const at = joined([x.time, x.room])
  if (isBreak(x)) return w(`${id}_name`, at.text ? joined([x.name, at]) : x.name, composer, { align, color: byColor, quiet: 'quiet', part: `${part} name` })
  const name = w(`${id}_name`, x.name, type, { align, quiet: 'quiet', part: `${part} name` }), by = (side) => w(`${id}_by`, x.by, composer, { align: side, color: byColor, quiet: 'quiet', part: `${part} composer` }), played = w(`${id}_who`, x.who, 'small', { align, color: 'soft', quiet: 'quiet', part: `${part} performers` })
  // (close: time and room stand across from the performers, or from the name where the composer is under it: on a line that is there anyway)
  const beside = close && has(at) && under && align === 'left', at2 = close && has(at) ? w(`${id}_at`, at, 'small', { align: beside || (has(x.who) && align === 'left') ? 'right' : align, color: 'accentWord', quiet: 'quiet', part: `${part} time and room` }) : null
  const who = at2 && !beside ? (has(x.who) ? (align === 'left' ? Across([played, said(x.who).text, 'small'], [at2, at.text, 'small']) : Stack([after(played, [3, 4, 5]), at2])) : at2) : played
  // (its own time and room, where they gave them, over its name: who waits for one child finds it by them)
  const when = !close && has(at) && after(w(`${id}_at`, at, 'small', { align, color: 'accentWord', quiet: 'quiet', part: `${part} time and room` }), [3.5, 4.5, 6.5]), whole = (kid) => (when ? Stack([when, kid]) : kid)
  if (align === 'center' || under) return whole(Stack([after(beside ? Across([name, said(x.name).text, type], [at2, at.text, 'small']) : name, has(x.by) || who ? [5, 6.5, 9] : 0), after(by(align), who ? [4, 5, 7] : 0), who]))
  const row = has(x.by) ? Across([name, said(x.name).text, type], [by('right'), said(x.by).text, composer], { share }) : name
  return whole(who ? Stack([after(row, [4.5, 6, 9]), who]) : row)
}
/** A group with its name over it: a choir, a half of the evening. */
export function Group(s, i, { align = 'left', gap = [9, 13, 22], foot = [10, 13, 20], rule = null, ...how } = {}) {
  const items = s.items ?? [], head = has(s.name) && w(`section${i + 1}`, s.name, 'group', { align, color: 'accentWord', quiet: 'quiet', part: `Group ${i + 1}` }), more = has(s.more) && w(`section${i + 1}_more`, s.more, 'small', { align, color: 'soft', quiet: 'quiet', part: `Group ${i + 1} detail` })
  return Stack([
    head && after(head, more ? [4, 5, 7] : items.length ? foot : 0), more && after(more, items.length ? foot : 0), rule && head && items.length && after(Rule(`section${i + 1}_line`, rule), foot),
    ...items.map((x, k) => after(Piece(x, `item${i + 1}_${k + 1}`, `${said(s.name ?? '').text || 'Program'} ${k + 1}`, { align, ...how }), k === items.length - 1 ? 0 : gap)),
  ])
}
const told = (x) => (!isBreak(x) && (has(x.time) || has(x.room)) ? 0.6 : 0)
/** How many lines a running order takes, about: what a page is parted by. */
export const lines = (some) => some.reduce((n, s) => n + (has(s.name) ? 1.4 : 0) + (s.items ?? []).reduce((k, x) => k + (has(x.who) ? 1.6 : 1) + told(x), 0), 0)
/** A short evening (a recital, six pieces at most, nothing beside them): its pieces are set large, in two columns that begin together. */
export const isShort = (d) => d.sections.reduce((n, s) => n + (s.items?.length ?? 0), 0) <= 6 && d.sections.length < 3 && !d.people?.length && !has(d.words)
/** Nothing but the names of the pieces: the picture takes the room. */
export const isBare = (d) => isShort(d) && !d.sections.some((s) => s.items?.some((x) => has(x.by) || has(x.who) || has(x.time) || has(x.room)))
export const LARGE = { type: 'group', gap: [20, 32, 60], foot: [14, 20, 32], under: true }
// (many pieces that all have a time and a room: both stand on the line of the performers, across from each other)
const isClose = (d) => d.sections.some((s) => s.items?.some((x) => told(x))) && lines(d.sections) > 20
/** The composers' names are all of one size: where one of them is long, all are set a little smaller and have more room; where one is a line of its own, they stand under the pieces. */
export const composers = (d) => { const longest = Math.max(0, ...d.sections.flatMap((s) => (s.items ?? []).map((x) => String(said(x.by ?? '').text ?? '').length))); return { ...(longest > 27 ? { by: 'by3', under: true } : longest > 18 ? { by: 'by2', share: 0.47 } : {}), close: isClose(d) } }
/** The evening in two columns that begin together, the word over them once. */
export const twoPages = (d, order, how) => { const some = order[1] ? order : [order[0], []]; return Stack([after(w('program', d.labels.program, 'label', { color: 'soft', part: 'Heading' }), [16, 22, 34]), Row(some.map((groups, n) => Stack(groups.map((s, i) => after(Group(s, i + (n ? order[0].length : 0), how), i === groups.length - 1 ? 0 : [20, 28, 48])))), { gap: 109 })]) }
const long = (s) => 1.8 + (s.items ?? []).reduce((sum, x) => sum + (has(x.who) ? 1.7 : 1) + told(x), 0)
/** The running order over two pages, about as long on both: between two groups, else inside one that then goes on without its name. */
export function halves(sections) {
  const all = sections.reduce((sum, s) => sum + long(s), 0)
  let best = null
  for (let cut = 1; cut < sections.length; cut += 1) { const one = sections.slice(0, cut).reduce((sum, s) => sum + long(s), 0), off = Math.abs(one - all / 2) / all + (one < all / 2 ? 0.02 : 0); if (!best || off < best.off) best = { off, cut } }
  if (best && best.off < 0.16) return [sections.slice(0, best.cut), sections.slice(best.cut)]
  const left = [], right = []
  let sum = 0
  for (const s of sections) {
    if (sum >= all / 2) { right.push(s); continue }
    if (sum + long(s) <= all * 0.56) { left.push(s); sum += long(s); continue }
    const one = { ...s, items: [] }, two = { ...s, name: null, more: null, items: [] }
    sum += 1.8
    for (const x of s.items ?? []) { if (sum < all / 2) { one.items.push(x); sum += (has(x.who) ? 1.7 : 1) + told(x) } else two.items.push(x) }
    if (one.items.length) left.push(one); else two.name = s.name
    if (two.items.length) right.push(two)
  }
  return right.length ? [left, right] : [left]
}
// "Mary: Nina Alvarez. Colin: Theo Park. Mrs. Medlock: Clara Stone": who plays whom
const SHORT = /(?:^|\s)(?:mrs?|ms|mx|dr|prof|sra?|srta|st|ste|sgt|capt|col|gen|lt|rev|fr|herr|mme|mlle|\p{L})$/iu
/** Some words parted where one pair ends and the next begins: at the last full mark, else the last comma, and at the point of "Mr." only when there is no other. */
function parting(words) {
  const marks = [...words.matchAll(/([.;\n,|·])\s*(?=\S)/gu)].map((m) => ({ at: m.index, end: m.index + m[0].length, rank: m[1] === ',' ? 1 : m[1] === '.' && SHORT.test(words.slice(0, m.index)) ? 0 : 2 })), most = Math.max(...marks.map(({ rank }) => rank)), cut = marks.filter(({ rank }) => rank === most).at(-1)
  return cut ? [words.slice(0, cut.at).trim(), words.slice(cut.end).trim()] : null
}
const bare = (text) => text.trim().replace(/[.;,]+$/u, (end) => (/(?:^|\s)(?:jr|sr|\p{L})$/iu.test(text.trim().slice(0, -end.length)) ? end[0] : ''))
/** Names that say who is what: [[role, name]], or null when they are only names. Every word of them is there, only the marks between are not. */
export function castOf(names) {
  const text = String(said(names ?? '').text ?? '').trim(), parts = text.split(/\s*:\s+|\s+[–—-]\s+/u)
  if (parts.length > 2) {
    const rows = []; let role = parts[0]
    for (const [i, part] of parts.slice(1).entries()) { if (i === parts.length - 2) { rows.push([role, bare(part)]); break } const two = parting(part); if (!two || !two[0] || !two[1]) return null; rows.push([role, bare(two[0])]); role = two[1] }
    return rows.every(([a, b]) => a && b && a.length < 60) ? rows : null
  }
  // ("Ruth Castellano, choirs. Peter Lindqvist, strings.": a name and what is theirs, which is no name)
  const each = text.replace(/\.$/u, '').split(/(?<!(?:^|\s)(?:mrs?|ms|mx|dr|prof|sra?|rev|fr|st|\p{L}))\.\s+|;\s+|\n/iu).map((one) => one.split(/,\s+/u))
  return each.length > 1 && each.every((one) => one.length === 2 && /^\p{Lu}/u.test(one[0]) && /^\p{Ll}/u.test(one[1])) ? each.map(([name, what]) => [what.trim().replace(/^\p{Ll}/u, (one) => one.toUpperCase()), name.trim()]) : null
}
const like = (v, text) => ({ text, sample: Boolean(said(v ?? '').sample) })
/** Everybody who takes part: a role and its names, running on like a sentence; who plays whom one under the other, the part at the left and its player across from it. */
export const People = (people, { align = 'left', gap = [13, 18, 30], color = 'ink', label = 'accentWord', quiet = 'quiet', soft = color } = {}) => Stack(people.map((one, i) => {
  const own = align === 'left' ? castOf(one.names) : null, cast = own?.length > 28 ? null : own, // (more than a page holds as a list)
    id = `people${i + 1}`
  return after(Stack([after(w(`${id}_role`, one.role, 'label', { align, color: label, quiet, part: `Names ${i + 1} role` }), cast ? [6, 8, 12] : [4, 6, 9]), cast
    ? Stack(cast.map(([role, name], k) => after(Across([w(`${id}_${k + 1}_part`, like(one.names, role), 'names', { color: soft, quiet, part: `${said(one.role ?? '').text || 'Names'} ${k + 1}` }), role, 'names'], [w(`${id}_${k + 1}_name`, like(one.names, name), 'names', { align: 'right', color, quiet, part: `${said(one.role ?? '').text || 'Names'} ${k + 1} name` }), name, 'names'], { share: 0.58 }), k === cast.length - 1 ? 0 : [5, 7.5, 12])))
    : w(`${id}_names`, one.names, 'names', { align, color, quiet, part: `Names ${i + 1}` })]), i === people.length - 1 ? 0 : gap)
}))
export const filled = has

/** Several values as one line. */
export const joined = (list, mark = ', ') => ({ text: list.map((v) => said(v ?? '').text).filter(Boolean).join(mark), sample: Boolean(said(list.find((v) => has(v)) ?? '').sample) })
/** What stands between the name of the evening and its day: more than between any two lines of either. */
export const CLEAR = [17, 22, 32], CLEAR_TITLE = [25, 33, 46] // (under the name itself, whose letters hang deeper)
/**
 * The same program for a phone, page by page: the evening, a long one over several (order: the groups on each), and on a last page everybody who takes part and what else is said.
 * Nothing the person wrote is left out. first(head, rows, few pieces on it), next(rows, i, letters on it): the ways of a page; ink: { main, day, quiet, label } roles of color on the head.
 */
export function onPhone(d, order, { first, next, ink, align = 'left' }) {
  const on = (id, v, role, part, o) => w(id, v, role, { align, quiet: ink.quiet, part, ...o }), short = isShort(d)
  const head = [has(d.host) && after(on('host', d.host, 'label', 'Who plays', { color: ink.label }), [8, 11, 17]), after(on('title', d.title, 'head', 'Title', { color: ink.main, lines: 3 }), has(d.line) ? [8, 11, 17] : CLEAR_TITLE), has(d.line) && after(on('line', d.line, 'line', 'Line', { color: ink.quiet }), CLEAR), ...(String(joined([d.day, d.time]).text).length > 34 ? [after(on('day', d.day, 'fact', 'Day', { color: ink.day }), [3, 4, 6]), after(on('time', d.time, 'fact', 'Time', { color: ink.day }), [5, 7, 11])] : [after(on('when', joined([d.day, d.time]), 'fact', 'When', { color: ink.day }), [5, 7, 11])]), after(on('place', d.place, 'fact', 'Place', { color: ink.fact }), has(d.address) ? [5, 7, 10] : 0), on('address', d.address, 'small', 'Address', { color: ink.quiet })].filter(Boolean)
  const groups = (some, from) => Stack(some.map((s, i) => after(Group(s, i + from, short ? LARGE : composers(d)), i === some.length - 1 ? 0 : [16, 24, 40])))
  const words = () => [d.words, d.thanks, d.notes, d.reach, ...(d.people ?? []).flatMap((x) => [x.role, x.names])].reduce((n, v) => n + String(said(v ?? '').text ?? '').length, 0)
  const rest = [has(d.words) && after(w('words', d.words, 'names', { part: 'About the evening' }), [22, 30, 46]), d.people?.length && after(People(d.people), [24, 34, 52]), has(d.thanks) && after(Stack([after(w('thanks_label', d.labels.thanks, 'label', { color: 'accentWord', part: 'Thanks heading' }), [5, 7, 10]), w('thanks', d.thanks, 'names', { part: 'Thanks' })]), [20, 28, 42]), has(d.notes) && after(w('notes', d.notes, 'names', { color: 'soft', part: 'Please note' }), [20, 28, 42]), has(d.reach) && w('reach', d.reach, 'names', { color: 'accentWord', part: 'How to reach us' })].filter(Boolean)
  // (a line or two that is left goes under the last pieces: no page of its own for "please wait in the hallway")
  const few = rest.length > 0 && !d.people?.length && words() < 150, last = (kid, i) => (few && i === order.length - 1 ? Stack([after(kid, [18, 26, 44]), Stack(rest)]) : kid)
  // (a running order that goes on: a page with few of its pieces has more picture)
  const airy = (some) => order.length > 1 && lines(some) < 10.5
  return [{ name: 'Evening', ways: first(Stack(head), last(groups(order[0], 0), 0), airy(order[0])) }, ...order.slice(1).map((some, i) => ({ name: `Evening, page ${i + 2}`, ways: next(last(groups(some, order.slice(0, i + 1).reduce((n, one) => n + one.length, 0)), i + 1), i + 1, airy(some) ? 300 : 999) })), ...(rest.length && !few ? [{ name: 'Taking part', ways: next(Stack(rest), order.length, words()) }] : [])]
}
