// "Leaves": a week torn off a calendar: each day is a leaf with its two rings at the left, and beside it stands what goes on, every group in
// a color of its own. A day with nothing on it stays in its place and says so. On a phone the leaves hang one under the other, over as many
// pages as they can be read on. Content: families.mjs, `week`.
import { Frame, Fill, Stack } from '../../lib/flow.mjs'
import { face, w } from '../../lib/theme.mjs'
import { brushes, circle, draw, path, rect } from '../../art/bold.mjs'
import { after } from '../../art/blocks.mjs'
import { Entry, Fields, Larger, Under, fewDays, filled, inner, footOf, groupsOf, headOf, lying, padOf, parted, phoned, spare, text, thingsOn, toneOf, under, weekColors, weekly, ready } from '../../art/week.mjs'

const F = 'DM Sans', type = {
  time: face(F, 700, [13, 17, 28], 1.2, { least: 11.8, lines: 1, give: 0.86, balance: true }), item: face(F, 600, [13, 17, 28], 1.2, { least: 11.8, balance: true }), small: face(F, 400, [11.4, 14, 20], 1.32, { least: 11, balance: true }), day: face(F, 800, [14.5, 18, 25], 1.1, { least: 12.6, lines: 2, balance: true, give: 0.8 }), free: face(F, 500, [12.4, 14, 17.5], 1.25, { least: 11.6 }),
  host: face(F, 700, [14, 17, 21], 1.25, { least: 13.4, balance: true }), line: face(F, 400, [14, 17, 21], 1.34, { least: 12.5, balance: true }), fact: face(F, 700, [14.5, 18, 23], 1.26, { least: 13, balance: true }),
}
const PAIRS = { fraunces: { head: face('Fraunces', 800, [36, 58, 84], 0.98, { lines: 3, balance: true, spacing: -0.02 }), ...type }, sans: { head: face(F, 900, [34, 54, 78], 0.98, { lines: 3, balance: true, spacing: -0.035 }), ...type } }
const at = (v, t) => (Array.isArray(v) ? (t < 0.5 ? v[0] + (v[1] - v[0]) * t * 2 : v[1] + (v[2] - v[1]) * (t - 0.5) * 2) : v), r = (n) => Math.round(n * 10) / 10
/** One day: its leaf, and its things in cards beside it, so many in a row; as high as the higher of the two. */
function Day(day, i, c, { groups, leaf, across, air, most = 17, paper = null, look = {} }) {
  const name = w(`day${i + 1}`, day.day, 'day', { align: 'center', quiet: 'quiet', part: `Day ${i + 1}` }), cards = (day.items ?? []).map((x, k) => ({ id: `d${i + 1}_${k + 1}`, tone: toneOf(groups, x), kid: Entry(x, `d${i + 1}_${k + 1}`, { tone: toneOf(groups, x), ...look }) })), free = !cards.length && w(`day${i + 1}_free`, filled(day.more) ? day.more : day.free, 'free', { color: 'soft', quiet: 'quiet', part: `Day ${i + 1}, free` })
  const PAD = [6, 12, most], gap = most > 17 || across > 1 ? 10 : 7, measure = (W, cc) => { const u = cc.u, pad = (paper ? 9 + paper * spare(cc.g) : at(PAD, cc.g)) * u, left = leaf * u + 16 * u, room = W - left, each = (room - (across - 1) * gap * u) / across, side = paper ? inner(each, u) + 3 * u : Math.min(Math.max(pad, 12 * u), 26 * u), rows = []; for (let k = 0; k < cards.length; k += across) rows.push(cards.slice(k, k + across)); const hs = rows.map((row) => Math.max(...row.map((one) => one.kid.h(each - 2 * side, cc))) + 2 * pad); const inside = hs.reduce((sum, one) => sum + one, 0) + Math.max(0, rows.length - 1) * gap * u, least = name.h(leaf * u - 18 * u, cc) + (22 + 2 * at([9, 13, 20], cc.g)) * u; return { u, pad, side, left, each, rows, hs, h: Math.max(least, inside, free ? 0 : paper ? 0 : at([0, 0, air], cc.g) * u), inside } }
  return { h: (W, cc) => measure(W, cc).h, put(x, y, W, tall, cc, out) {
    const m = measure(W, cc), { u } = m, L = leaf * u, p = brushes(c.color), H = m.h, band = 20 * u
    out.push(draw(`leaf${i + 1}`, 'A leaf of a calendar with two rings', [x, y, L, H], `<defs><clipPath id="leaf"><rect x="0" y="${(5 * u).toFixed(1)}" width="${L.toFixed(1)}" height="${(H - 5 * u).toFixed(1)}" rx="${(8 * u).toFixed(1)}"/></clipPath></defs><g clip-path="url(#leaf)">${rect(0, 0, L, H, p.fill('leafpaper'))}${rect(0, 0, L, band + 5 * u, p.fill(cards.length ? 'accent' : 'leafquiet'))}</g>${[0.28, 0.72].map((k) => circle(L * k, 14 * u, 3.6 * u, p.fill('paper')) + path(`M${(L * k).toFixed(1)} ${(1.8 * u).toFixed(1)}V${(13.5 * u).toFixed(1)}`, p.line('main', 3.4 * u))).join('')}`, c, 'Day'))
    const nh = name.h(L - 18 * u, cc); name.put(x + 9 * u, y + band + 5 * u + (H - band - 5 * u - nh) / 2, L - 18 * u, nh, cc, out)
    if (free) { const fh = free.h(W - m.left, cc); free.put(x + m.left + m.pad, y + band + 5 * u + (H - band - 5 * u - fh) / 2, W - m.left - m.pad, fh, cc, out); return }
    // (the cards of a day fill the height of its leaf)
    const more = Math.max(0, H - 5 * u - m.inside) / m.rows.length; let top = y + 5 * u; if (m.inside > H - 5 * u) top = y
    m.rows.forEach((row, n) => { const high = m.hs[n] + more; row.forEach((one, k) => { const left = x + m.left + k * (m.each + gap * u); out.push({ id: `${one.id}_card`, part: 'Card', x: r(left), y: r(top), w: r(m.each), h: r(high), style: { backgroundColor: c.color[`g${one.tone}pale`] } }, { id: `${one.id}_edge`, part: 'Edge', x: r(left), y: r(top), w: r(Math.max(3, 4 * u)), h: r(high), style: { backgroundColor: c.color[`g${one.tone}`] } }); const kh = one.kid.h(m.each - 2 * m.side, cc); one.kid.put(left + m.side + 2 * u, top + (high - kh) / 2, m.each - 2 * m.side, kh, cc, out) }); top += high + gap * u })
  } }
}
const wide = (days, narrow, top = 3) => { const most = Math.max(1, ...days.map((day) => day.items?.length ?? 0)), long = Math.max(0, ...days.flatMap((day) => (day.items ?? []).map((x) => Math.max(...[x.name, x.time].map((v) => text(v).length))))); return narrow ? (most > 1 && long > 0 && long < 13 ? 2 : 1) : Math.min(long > 24 ? top - 1 : top, most) }
const plan = (days, from, c, o) => Stack(days.map((day, i) => after(Day(day, from + i, c, { ...o, air: Math.max(60, (o.high ?? 640) / days.length - 18) }), i === days.length - 1 ? 0 : [9, 13, 22])))
/** The leaves on paper: the words as large as the cards are wide, and then the cards as high as the page. */
const hung = (days, from, c, o) => { const rows = days.reduce((sum, { items }) => sum + Math.max(1, Math.ceil(items.length / o.across)), 0); return Fields(o.all, (look) => plan(days, from, c, { ...o, look, paper: o.high / rows / 2 }), { room: (W, u) => { const each = (W - (o.leaf + 16) * u - (o.across - 1) * (o.across > 1 ? 10 : 7) * u) / o.across; return each - 2 * (inner(each, u) + 3 * u) - 2 * u }, leaf: o.leaf - 20, top: fewDays(o.all) ? 52 : 32 }) }
function sides(d0, c0, many = 1) {
  const d = ready(d0)
  const c = weekColors(c0), groups = groupsOf(d.days), flat = lying(c), foot = footOf(d, flat ? 3.6 : 3.4, 2.4), across = wide(d.days, false, flat ? 5 : 3), parts = parted(d.days, d.days.reduce((n, day) => n + Math.max(1, Math.ceil(day.items.length / across)), 0) > (flat ? 9 : 14) ? Math.max(2, many) : many), X = flat ? 4.4 : 5.4
  return parts.map((part, i) => ({ name: i ? 'The week, overleaf' : 'The week', ways: (i ? [6] : flat ? [28, 24, 33] : [27, 23, 32]).map((share) => ({ name: `head ${share}`, tree: Frame([!i && { at: [X, 4.8, 100 - 2 * X, share - 7.5], v: 'middle', kid: headOf(d) }, { at: [X, share, 100 - 2 * X, 96 - share - foot], v: 'top', kid: hung(part, parts.slice(0, i).flat().length, c, { all: d.days, groups, leaf: fewDays(d.days) ? 152 : 122, across, high: ((96 - share) * c.page.height) / 100 / c.u }) }, i === parts.length - 1 && foot && { at: [X, 97.4 - foot, 89, foot - 1.4], v: 'bottom', most: 0.6, kid: Under(d) }, { at: [0, 0, 100, 1.4], kid: Fill((x, y, W, H) => ({ id: 'top', part: 'Edge', x, y, w: W, h: H, style: { backgroundColor: c.color.main } })) }]) })) }))
}
/** An empty leaf of the calendar over the whole width, its week in seven fields. */
const calendar = (x, y, W, H, c) => { const p = brushes(c.color), u = c.u, band = H * 0.24, gap = 7 * u, each = (W - 36 * u - 6 * gap) / 7; return draw('picture', 'A leaf of a calendar with a week on it', [x, y, W, H], `${rect(0, 8 * u, W, H - 8 * u, p.fill('leafpaper'), 12 * u)}${rect(0, 8 * u, W, band, p.fill('accent'), 12 * u)}${rect(0, 8 * u + band / 2, W, band / 2, p.fill('accent'))}${[0.2, 0.5, 0.8].map((k) => circle(W * k, 22 * u, 6 * u, p.fill('paper')) + path(`M${(W * k).toFixed(1)} ${(2 * u).toFixed(1)}V${(21 * u).toFixed(1)}`, p.line('main', 5 * u))).join('')}${Array.from({ length: 7 }, (_, i) => rect(18 * u + i * (each + gap), band + 26 * u, each, H - band - 44 * u, p.fill(`g${i % 3}pale`), 4 * u)).join('')}`, c) }
/** On a phone, leaf under leaf. (The top is left to the clock.) */
function screens(d0, c0, order) {
  const d = ready(d0)
  const c = weekColors(c0), groups = groupsOf(d.days), foot = footOf(d, 3.6), parts = phoned(d.days, order.length), across = wide(d.days, true)
  return parts.map((part, i) => ({ name: i ? `The week, page ${i + 1}` : 'The week', ways: (i ? [8.5] : under(d, c, 87, [32, 28, 24])).map((share) => ({ name: `phone ${share}`, tree: !part.length ? Frame([{ at: [6.4, 14, 87.2, 26], kid: Fill(calendar) }, { at: [6.4, 45, 87.2, 44], v: 'top', kid: headOf(d) }]) : Frame([!i && { at: [6.4, 7.6, 87, share - 10], v: 'middle', kid: headOf(d) }, { at: [6.4, share, 87.2, 95.6 - share - (i === parts.length - 1 ? foot : 0)], v: 'top', kid: Larger(plan(part, parts.slice(0, i).flat().length, c, { groups, leaf: 104, across, most: padOf(part, 17) }), thingsOn(part), ['time', 'item', 'small']) }, i === parts.length - 1 && foot && { at: [6.4, 97 - foot, 87, foot - 1.4], v: 'bottom', most: 0.7, kid: Under(d) }]) })) }))
}
const more = (color) => ({ ...weekly(color), leafpaper: '#ffffff', leafquiet: color.line })
export default {
  id: 'week/leaves', family: 'week', name: 'Leaves',
  is: 'A week on calendar leaves: each day a leaf with two rings, beside it cards for what goes on, every group in its own color.', good: 'practice times, a week of classes, a camp week, a rehearsal week, opening times of a club', not: 'one day alone, a season of games',
  kinds: ['timetable'], tags: ['friendly', 'clear', 'colorful', 'week'], takes: { days: [1, 7], items: [0, 8], photo: false }, needs: ['title', 'days'], sizes: ['wide11', 'a4wide', 'letter', 'a4', 'story'], ways: ['ltr'], pairs: PAIRS, margin: 44,
  themes: { pool: { main: '#134b70', accent: '#e4572e', sun: '#f3b63c', paper: '#f4f9fa' }, field: { main: '#22543d', accent: '#d9622b', sun: '#e9b93f', paper: '#f8f9f1' }, berry: { main: '#4c2a63', accent: '#d14b5f', sun: '#f0b04a', paper: '#fbf7fa' }, stone: { main: '#2c3640', accent: '#c65a34', sun: '#e2b04a', paper: '#f7f6f2' } },
  scenes: { sport: { theme: 'pool', on: [] }, outside: { theme: 'field', on: ['soccer', 'garden', 'camp', 'field', 'park'] }, arts: { theme: 'berry', on: ['dance', 'music', 'choir', 'theater', 'art'] } },
  more, sides, screens,
}
