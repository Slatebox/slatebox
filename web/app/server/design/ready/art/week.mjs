// What the plans of a week share: its days in their order, an empty day said by a short line, and a color of its own for each group or
// class, the same wherever it comes again, so that everybody finds theirs at a glance. Content: families.mjs, `week`.
import { Stack, at, wide } from '../lib/flow.mjs'
import { contrast, said, w } from '../lib/theme.mjs'
import { countsTo24, hourOf } from '../said.mjs'
import { mix, withColors } from './bold.mjs'
import { after } from './blocks.mjs'
import { CLEAR, CLEAR_TITLE, filled, joined } from './running.mjs'

export const text = (v) => String(said(v ?? '').text ?? '').trim()
/** The week with what a day says that has nothing on it. What they said of a day that has things on it stands under the last of them. */
// ("Library" in the "Library" is said once)
const once = (x) => (key(x.where) && key(x.where) === key(x.name) ? { ...x, where: null } : x)
/** Things in the order of their hours, where every one has an hour that can be read; else as they came. */
export function byHour(all, timeOf, times) { const half = !countsTo24(times), at = all.map((one) => hourOf(timeOf(one), half)); return at.some((one) => one === null) ? all : all.map((one, i) => [at[i], i, one]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(([, , one]) => one) }
export const timesOf = (days) => days.flatMap(({ items = [] }) => items.map(({ time }) => text(time)))
export const ready = (d) => ({ ...d, days: d.days.map((day) => ({ ...day, items: [...byHour((day.items ?? []).map(once), ({ time }) => (said(time ?? '').sample ? null : text(time)), timesOf(d.days)), ...(day.items?.length && filled(day.more) ? [{ name: day.more, note: true }] : [])], free: d.labels?.free ?? null })) })
const key = (v) => text(v).toLowerCase()
/** On paper the words of a week grow first, as far as their fields are wide, and then the fields: what is left of the page is no empty strip. */
export const wordsFirst = (c) => ({ ...c, t: Math.min(1, c.t / 0.7), g: c.t < 0.7 ? c.t / 2 : 0.35 + ((c.t - 0.7) / 0.3) * 0.65 })
/** How much of the room that is left over a field takes, once its words are as large as they get. */
export const spare = (g) => Math.max(0, (g - 0.35) / 0.65)
/** Nothing on paper is set under 8 points, and no time, name or day under 9 (a point is 4/3 of our units). */
export const FINE = 10.75, PLAIN = 12
/** The room left and right inside a field so wide, about half a line of what stands in it: narrow fields keep to 9, and so do those whose longest word needs the room (word: how wide it is). */
export const inner = (W, u, word = 0) => Math.max(9 * u, Math.min(20 * u, W * 0.08, (W - word * u) / 2))
/** One line of an entry with the next under it: a good fifth of a line more lies between them, beside what the page has to give (next to none where a week is so full that its words are at their smallest). */
export const over = (kid, role) => ({ ...kid, h: (W, c) => kid.h(W, c) + fifth(c, role), put(x, y, W, H, c, out) { kid.put(x, y, W, H - fifth(c, role), c, out) } })
const fifth = (c, role) => at(c.type[role].size, c.t) * at([0.05, 0.26, 0.26], c.t) * c.u
/** A week of two to four days has room: its words are larger. */
export const fewDays = (days) => days.length < 5 && days.every(({ items = [] }) => items.length < 4)
const linesOf = (f, words, em) => { let n = 1, line = ''; for (const one of words.split(/\s+/)) { const next = line ? `${line} ${one}` : one; if (line && wide(f, next) > em) { n += 1; line = one } else line = next } return n }
/** How wide the longest word of some texts is, in our units: at the least size it may have on paper, or at another. */
export const longest = (texts, face, size = PLAIN + 0.6) => Math.max(0, ...texts.flatMap((one) => text(one).split(/\s+/)).map((word) => wide(face, word) * size))
/** The types of a table by what stands in it: each role from the least it may be up to the largest at which every one of its words still fits its field in so many lines. spec: { role: { texts, W, lines, low, top } } */
export function sized(c, spec) {
  const out = { ...c.type }
  for (const [role, { texts, W, lines = 1, low = PLAIN, top = 34, loose = false }] of Object.entries(spec)) {
    const f = c.type[role], all = texts.map(text).filter(Boolean), room = W - 1.5, fits = (s, some, most = lines) => some.every((one) => one.split('\n').every((part) => linesOf(f, part, room / s) <= most && part.split(/\s+/).every((word) => wide(f, word) * s <= room))), most = (some) => { let s = top * c.u; while (s > low && !fits(s, some)) s -= 0.5; return Math.max(low, s) }
    let s = most(all)
    // (loose: one long name is a step smaller than the others, or takes a line more, and does not pull them all down with it)
    if (loose && new Set(all).size > 1) for (const one of new Set(all)) { const next = most(all.filter((other) => other !== one)), own = Math.min(next, (room - 1) / Math.max(...one.split(/\s+/).map((word) => wide(f, word)))); if (own >= low && fits(own, [one], lines + 1)) s = Math.max(s, Math.min(next, own / 0.62)) }
    out[role] = { ...f, size: [low / c.u, (low + s) / 2 / c.u, s / c.u], least: low, lines: undefined }
  }
  return out
}
/** Who and where of each thing: on one line when that is large enough beside its name, else the place under the person, the same all over the page. → { split, small: its type } */
export function whoWhere(c, all, W, beside, top = 21) {
  const said = all.map((x) => restOf(x)), one = sized(c, { small: { texts: said, W, lines: 1, low: FINE, top } }).small, split = one.size[2] * c.u < 13 && one.size[2] < beside.size[2] * 0.75
  const parts = (lines, most) => sized(c, { small: { texts: all.map((x) => restOf(x, true)), W, lines, low: FINE, top: most } }).small, two = split && parts(1, top), more = split && parts(2, 16), small = !split ? one : two.size[2] * 1.12 > more.size[2] ? two : more
  // (what is under a name is never as large as the name)
  return { split, small: { ...small, size: small.size.map((v, i) => Math.max(FINE / c.u, Math.min(v, beside.size[i] * 0.8))) } }
}
export const restOf = (x, split = false) => (split && filled(x.who) && filled(x.where) ? { text: `${text(x.who)},\n${text(x.where)}` } : joined([x.who, x.where], ', '))
/** A time is never parted from its "pm": one that is too long for its field breaks behind its dash, or not at all. */
export function timed(v, f, W, low = PLAIN) { const one = text(v), cut = one.replace(/\s*([–—-]|\b(?:to|a|à|bis|às)\b)\s+/u, ' $1\n'); return !one || !cut.includes('\n') || wide(f, one) * low <= W - 1.5 ? v : { ...said(v), text: cut } }
/** The names that come again over the week, in the order they come first: at most five, else no name has a color of its own. */
export function groupsOf(days) {
  const all = new Map()
  for (const { items = [] } of days) for (const { name, note } of items) if (!note && key(name) && !said(name).sample) all.set(key(name), (all.get(key(name)) ?? 0) + 1)
  const again = [...all].filter(([, n]) => n > 1)
  return all.size < 6 && again.length ? [...all.keys()] : []
}
// (five colors out of the page's three, all as strong as each other)
const TONES = (color) => [color.main, color.accent, mix(color.sun, color.accent, 0.22), mix(color.main, color.sun, 0.46), mix(color.main, color.accent, 0.5)]
export const weekly = (color) => ({ mainWord: color.main, ...Object.fromEntries(TONES(color).flatMap((one, i) => { const pale = mix(one, color.paper, i === 2 ? 0.7 : 0.8); return [[`g${i}`, one], [`g${i}pale`, pale], [`g${i}word`, [0, 0.15, 0.3, 0.45, 0.6, 0.75, 1].map((k) => mix(one, color.ink, k)).find((hex) => contrast(hex, pale) >= 4.6)], [`g${i}soft`, [0, 0.15, 0.3, 0.45, 0.6, 1].map((k) => mix(color.soft, color.ink, k)).find((hex) => contrast(hex, pale) >= 4.7)]] })) })
export const weekColors = (c) => withColors(c, weekly)
/** Which of the five a thing has. */
export const toneOf = (groups, item) => { const i = groups.indexOf(key(item.name)); return i < 0 ? 0 : i }
/** A thing of the week: when, what it is, who and where. */
export function Entry(x, id, { time = 'time', name = 'item', small = 'small', soft = null, tone = 0, align = 'left', gap = [4, 6, 8], first = 'time', split = false, when: whenOf = (one) => one.time } = {}) {
  const part = text(x.name).slice(0, 30) || 'Entry', where = restOf(x, split), color = `g${tone}word`
  const when = w(`${id}_time`, whenOf(x), time, { align, color: first === 'time' ? color : 'ink', quiet: 'quiet', part: `${part}, time` }), what = w(`${id}_name`, x.name, name, { align, color: first === 'time' ? 'ink' : color, quiet: 'quiet', part }), rest = where.text ? w(`${id}_where`, where, small, { align, color: soft ?? `g${tone}soft`, quiet: 'quiet', part: `${part}, where` }) : null
  // (a line to write the time on stands under the name, with room for a hand)
  const all = (first === 'time' && !x.time?.pen ? [when, what, rest] : [what, when, rest]).filter(Boolean)
  const roles = first === 'time' && !x.time?.pen ? [when && time, what && name] : [what && name, when && time]
  return Stack(all.map((one, i) => (i === all.length - 1 ? after(one, 0) : after(over(one, roles.filter(Boolean)[i] ?? small), gap))))
}
/** Things of a week in fields of one width on paper: its types by that width, and make(split) → the block with them. room: how wide a field's words are, of the whole width. */
export function Fields(days, make, { room, first = 'time', leaf = null, top = 34 }) {
  const known = new Map(), all = days.flatMap(({ items = [] }) => items)
  const at = (W, cc) => {
    if (!known.has(W)) {
      const inside = room(W, cc.u), whens = all.filter((x) => filled(x.time)).map((x) => timed(x.time, cc.type.time, inside)), type = sized(cc, { time: { texts: whens, W: inside, lines: 1, top: first === 'time' ? top : top * 0.8 }, item: { texts: all.map((x) => x.name), W: inside, lines: inside < 130 * cc.u ? 3 : 2, top, loose: true }, ...(leaf && { day: { texts: days.map(({ day }) => day), W: leaf * cc.u, lines: 2, top: 26 } }), free: { texts: [], W: inside, low: FINE, top: 20 } })
      // (the time and the name of a thing belong together: neither is much larger than the other)
      if (all.length) { const [a, b] = [type.time.size[2], type.item.size[2]], even = (role, most) => { const size = Math.max(PLAIN / cc.u, Math.min(role.size[2], most)); return { ...role, size: [role.size[0], (role.size[0] + size) / 2, size] } }; type.time = even(type.time, b * (first === 'time' ? 1.12 : 0.92)); type.item = even(type.item, a * 1.35) }
      const { split, small } = whoWhere(cc, all, inside, first === 'time' ? type.item : type.time); type.small = small
      known.set(W, { type, kid: make({ split, when: (x) => timed(x.time, cc.type.time, inside) }) })
    }
    const { type, kid } = known.get(W)
    return { kid, c: { ...wordsFirst(cc), type } }
  }
  return { h: (W, cc) => { const { kid, c } = at(W, cc); return kid.h(W, c) }, put(x, y, W, H, cc, out) { const { kid, c } = at(W, cc); kid.put(x, y, W, kid.h(W, c), c, out) } }
}
/** The names over the week. */
export function headOf(d, { align = 'left', color = 'mainWord', soft = 'soft', label = 'accentWord', quiet = 'quiet', ink = 'ink' } = {}) {
  const on = (id, v, role, part, o = {}) => w(id, v, role, { align, quiet, part, ...o }), when = joined([d.when, d.place])
  const all = [filled(d.host) && after(on('host', d.host, 'host', 'Whose week', { color: label }), [13, 17, 24]), after(on('title', d.title, 'head', 'Title', { color }), filled(d.line) ? [9, 13, 19] : CLEAR_TITLE), filled(d.line) && after(on('line', d.line, 'line', 'Line', { color: soft }), CLEAR), when.text && on('when', when, 'fact', 'When and where', { color: ink })].filter(Boolean)
  return Stack(all)
}
/** The places of the first line of days on a phone: higher up under a name that is short, so that no empty strip stands over it. */
export const under = (d, c, share, shares, o) => { const [first] = shares, high = headOf(d, o).h((share * c.page.width) / 100, { ...c, t: 1, g: 1 }) / c.page.height; return high < first / 100 - 0.2 ? [first - 7, ...shares.filter((one) => one < first - 7)] : shares }
/** A page wider than it is high: the way a week hangs on a wall. */
export const lying = (c) => c.page.width > c.page.height
/** What is said under the week: when something changes, and how to ask. */
export function Under(d, { ink = 'ink', label = 'accentWord', align = 'left', role = 'line' } = {}) {
  const all = [filled(d.notes) && w('notes', d.notes, role, { align, color: ink, part: 'Please note' }), filled(d.reach) && w('reach', d.reach, role, { align, color: label, quiet: 'quiet', part: 'How to reach us' })].filter(Boolean)
  return all.length ? Stack(all.map((one, i) => after(one, i === all.length - 1 ? 0 : [7, 9, 14]))) : null
}
export const footOf = (d, one = 3.4, base = 3.4) => { const n = [d.notes, d.reach].filter(filled).length + (text(d.notes).length > 84 ? 1 : 0); return n ? base + one * n : 0 }
/** Things shared out in their order over so many pages: the fullest as empty as can be, and of those the first pages the fuller ones. (head: what stands over the first page) */
export function shared(all, many, size, head = 0) {
  const found = new Map(), full = (list) => list.reduce((sum, one) => sum + size(one), 0)
  const from = (i, left) => {
    const id = `${i}/${left}`
    if (found.has(id)) return found.get(id)
    let best = null
    if (left < 2) best = { most: full(all.slice(i)), pages: [all.slice(i)] }
    else for (let end = all.length - left + 1; end > i; end -= 1) { const rest = from(end, left - 1), most = Math.max(full(all.slice(i, end)) + (i ? 0 : head), rest.most); if (!best || most < best.most) best = { most, pages: [all.slice(i, end), ...rest.pages] } }
    found.set(id, best)
    return best
  }
  return from(0, Math.min(many, all.length)).pages
}
/** Days over so many pages, about as full. */
export const parted = (days, many, head = 0) => shared(days, many, (day) => 1 + (day.items?.length ?? 0), head)
/** Days over the pages of a phone; one page more than there are days, and the first has the name of the week alone. */
export const phoned = (days, many) => (many > days.length ? [[], ...days.map((day) => [day])] : parted(days, many, 4))
/** How much air a card may have on a phone's page: so much that a few of them fill it. */
export const padOf = (part, least) => { const n = part.reduce((sum, day) => sum + Math.max(1, day.items?.length ?? 0), 0); return Math.max(least, Math.min(n < 2 ? 190 : n < 3 ? 120 : 88, (660 / n - 62) / 2)) }
/** One class alone on a phone's page, or two or three: their words are so much larger. n: how many things stand on it. */
export function Larger(kid, n, roles) {
  const by = [0, 1.75, 1.5, 1.3, 1.14][n] ?? 1, set = (cc) => ({ ...cc, type: { ...cc.type, ...Object.fromEntries(roles.map((role) => [role, { ...cc.type[role], size: [cc.type[role].size[0], cc.type[role].size[1] * Math.sqrt(by), cc.type[role].size[2] * by] }])) } })
  return by === 1 ? kid : { h: (W, cc) => kid.h(W, set(cc)), put: (x, y, W, H, cc, out) => kid.put(x, y, W, H, set(cc), out) }
}
export const thingsOn = (part) => part.reduce((sum, day) => sum + Math.max(1, day.items?.length ?? 0), 0)
export { filled, joined }
