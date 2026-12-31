// "Daylight": the plan of a day whose page takes on the light of the day itself: a band across the page for everything that goes on, from the
// first yellow of the morning over the warm noon to the blue of the evening, with a white line of rest for every break. Two things at one
// time share a band. A long day goes on overleaf; on a phone it runs over as many pages as it can be read on. Content: families.mjs, `program`.
import { Fill, Frame, Row, Stack } from '../../lib/flow.mjs'
import { contrast, face, w } from '../../lib/theme.mjs'
import { brushes, circle, draw, mix, path, rect, withColors } from '../../art/bold.mjs'
import { after } from '../../art/blocks.mjs'
import { Beside, CLEAR, CLEAR_TITLE, Small, TIMES, Things, airy, besides, breakThing, filled, joined, long, over, slots, timeType, whenOf } from '../../art/day.mjs'

const F = 'Bricolage Grotesque', G = 'Instrument Sans', type = {
  item: face(G, 700, [14.5, 18.5, 25], 1.2, { least: 13, balance: true }), time: face(G, 700, [14.5, 18.5, 25], 1.2, { least: 13 }), ...TIMES(G, 700), small: face(G, 400, [12, 14.4, 18.5], 1.32, { least: 11.2 }), pause: face(G, 500, [12.6, 15, 19], 1.2, { least: 11.6 }),
  group: face(G, 700, [12.4, 14.4, 18], 1.2, { least: 11.4 }), host: face(G, 700, [12, 14, 17], 1.25, { least: 11.4, balance: true }), line: face(G, 400, [14, 17, 21], 1.34, { least: 12.5, balance: true }), fact: face(G, 700, [15, 19, 25], 1.24, { least: 13.5, balance: true }),
}
const PAIRS = { bricolage: { head: face(F, 800, [36, 58, 84], 0.96, { lines: 3, balance: true, spacing: -0.03 }), ...type }, gloock: { head: face('Gloock', 400, [36, 56, 82], 1, { lines: 3, balance: true, spacing: -0.01 }), ...type } }
// (the light of the hours: morning, noon, afternoon, evening. All of them pale enough for dark words)
const HOURS = 12
const light = (color, k) => { const stops = [mix(color.sun, color.paper, 0.62), mix(color.sun, color.paper, 0.2), mix(color.accent, color.paper, 0.42), mix(color.main, color.paper, 0.6), mix(color.main, color.paper, 0.44)], at = Math.min(0.9999, k) * (stops.length - 1), i = Math.floor(at); return mix(stops[i], stops[i + 1], at - i) }
const dark = (hex, color) => { for (let k = 0; k <= 1; k += 0.05) { const one = mix(hex, color.paper, k); if (contrast(one, color.ink) >= 7.4) return one } return color.paper }
const more = (color) => ({ mainWord: color.main, ...Object.fromEntries(Array.from({ length: HOURS + 1 }, (_, i) => [`hour${i}`, dark(light(color, i / HOURS), color)])) })
const M = 40, GAP = 26
const over2 = (a, b) => ({ h: a.h, dip: a.dip, rise: a.rise, put(...all) { a.put(...all); b.put(...all) } })
/** The bands of one page. from, all: which of the day's things these are, for their light. */
function plan(rows, c, { from, all, tracks, narrow = false, m = M }) {
  const wide = c.page.width / c.u - 2 * m, first = narrow ? 78 : 118, cols = [first, wide - first - GAP], o = { cols, gap: GAP }, hours = timeType(rows, narrow), pad = Math.max(17, airy(rows.length) * 0.46), blank = { h: () => 0, put() {} }
  const split = tracks && !narrow ? rows.findIndex((slot) => !slot.pause && slot.items.some(([, , track]) => track !== null)) : -1
  return Stack(rows.map((slot, i) => {
    const id = slot.items[0][0], at = (role) => (filled(slot.time) ? w(`${id}_time`, slot.time, role, { quiet: 'quiet', part: 'Time' }) : blank)
    const named = slot.head && [filled(slot.head.name) && w(slot.head.id, slot.head.name, 'group', { color: 'ink', quiet: 'quiet', part: 'Part of the day' }), filled(slot.head.more) && w(`${slot.head.id}_more`, slot.head.more, 'small', { part: 'Part of the day, more' })].filter(Boolean)
    const above = [named?.length && after(Row([blank, Stack(named.map((one) => after(one, [3, 4, 6])))], o), [8, 11, 16]), i === split && after(Row([blank, Row(tracks.map((name, k) => w(`track${k + 1}`, name, 'group', { quiet: 'quiet', part: `Track ${k + 1}` })), { gap: 22 })], o), [8, 11, 16])].filter(Boolean)
    if (slot.pause) { const thing = breakThing(slot), say = Things(slot, { name: 'pause', soft: 'soft', narrow: true, gap: [3, 4, 6] }); return Stack([...above, Row([at(hours === 'time' ? 'pause' : hours), thing ? over2(say, Small(`${id}_pic`, thing, c, 26)) : say], o)], { fill: 'paper', id: `${id}_rest`, part: 'Break', pad: [[8, 11, 18], m] }) }
    return Stack([...above, Row([at(hours), Things(slot, { tracks, narrow, soft: 'ink', rules: !narrow && 'line' })], o)], { fill: `hour${Math.round((HOURS * (from + i)) / Math.max(1, all - 1))}`, id: `${id}_band`, part: 'Band', pad: [[10, 14, pad], m] })
  }))
}
/** The sun over the first band, as far up as it stands: half of it. */
const sun = (c, X, share, r) => Fill((x, y, W, H) => { const p = brushes(c.color), R = W * r, h = H * share, cx = W * X; return draw('picture', 'The sun coming up over the first band of the day', [x, y, W, h], `<defs><clipPath id="up"><rect x="0" y="0" width="${W.toFixed(1)}" height="${h.toFixed(1)}"/></clipPath></defs><g clip-path="url(#up)">${Array.from({ length: 13 }, (_, i) => { const a = Math.PI * (1 + (i + 0.5) / 13), one = i % 2 ? 1.62 : 1.42; return path(`M${(cx + Math.cos(a) * R * 1.18).toFixed(1)} ${(h + Math.sin(a) * R * 1.18).toFixed(1)}L${(cx + Math.cos(a) * R * one).toFixed(1)} ${(h + Math.sin(a) * R * one).toFixed(1)}`, p.line('sun', 7 * c.u)) }).join('')}${circle(cx, h, R, p.fill('sun'))}${circle(cx, h, R * 0.68, p.fill('accent'))}</g>${rect(0, h - 2 * c.u, W, 2 * c.u, p.fill('sun'))}`, c) })
/** Words in a share of their place: the sun stands beside them. */
const part = (kid, share) => kid && { h: (w0, c) => kid.h(w0 * share, c), dip: (w0, c) => kid.dip?.(w0 * share, c) ?? 0, rise: (w0, c) => kid.rise?.(w0 * share, c) ?? 0, put: (x, y, w0, h, c, out) => kid.put(x, y, w0 * share, h, c, out) }
const head = (d, share = 1) => Stack([filled(d.host) && after(w('host', d.host, 'host', { color: 'accentWord', quiet: 'quiet', part: 'Whose day' }), [8, 11, 16]), after(w('title', d.title, 'head', { color: 'mainWord', quiet: 'quiet', part: 'Title' }), filled(d.line) ? [9, 13, 19] : CLEAR_TITLE), filled(d.line) && after(w('line', d.line, 'line', { color: 'soft', quiet: 'quiet', part: 'Line' }), CLEAR), part(Stack([...whenOf(d).map(([id, v]) => after(w(id, v, 'fact', { quiet: 'quiet', part: 'When' }), [5, 7, 10])), filled(d.place) && after(w('place', d.place, 'fact', { quiet: 'quiet', part: 'Place' }), [5, 7, 10]), filled(d.address) && w('address', d.address, 'small', { color: 'soft', quiet: 'quiet', part: 'Address' })].filter(Boolean)), share)].filter(Boolean))
/** Bands to the foot of the page, or a white foot with what is said beside the plan. */
function sheet(rows, d, c, { from, all, tracks, last, share, narrow, first, m = M }) {
  const beside = last && Beside(d), X = (100 * m * c.u) / c.page.width, foot = beside ? Math.min(20, 5.5 + 3.2 * [d.words, d.notes, d.thanks, d.reach, ...(d.people ?? [])].filter((one) => one?.names || filled(one)).length) : 0
  return Frame([first && { at: [0, 0, 100, 100], kid: sun(c, narrow ? 0.86 : 0.845, share / 100, narrow ? 0.1 : 0.105) }, first && { at: [X, narrow ? 7.5 : 4.6, narrow ? 100 - 2 * X : 66, share - (narrow ? 10.5 : 8)], v: 'middle', kid: head(d, narrow ? 0.7 : 1) }, !first && !narrow && { at: [X, 2.6, 80, 3.4], v: 'middle', most: 0.4, kid: w('title2', d.title, 'group', { color: 'mainWord', part: 'Title' }) },
    { at: [0, share, 100, 100 - share - foot], v: 'top', fills: true, kid: full(plan(rows, c, { from, all, tracks, narrow, m }), 100 - share - foot) }, beside && { at: [X, 100 - foot + 1.6, 100 - 2 * X, foot - 4], v: 'middle', most: 0.6, kid: beside }])
}
/** The bands as they are, and the last of them down to where the next thing begins: no strip of paper is left under it. */
const full = (bands, tall) => ({ h: bands.h, put(x, y, W, h, c, out) { const at = out.length, foot = (c.page.height * tall) / 100; bands.put(x, y, W, h, c, out); const all = out.slice(at).filter((n) => /_(?:band|rest)$/.test(n.id)), rest = y + foot - Math.max(...all.map((n) => n.y + n.h)); if (rest > 0.4 && all.length) { const each = rest / all.length; let down = 0; for (const n of out.slice(at)) { const i = all.indexOf(n); if (i >= 0) { n.y = r(n.y + i * each); n.h = r(n.h + each + 0.4); down = i } else { const move = down * each + each / 2; n.y = r(n.y + move); if (n.ink) n.ink = { ...n.ink, y: n.ink.y + move }; if (n.letters) n.letters = n.letters.map((one) => ({ ...one, y: one.y + move })); if (n.rows) n.rows = n.rows.map((one) => ({ x: one.x, y: one.y + move, size: one.size, ink: one.ink })) } } } } })
const r = (n) => Math.round(n * 10) / 10
function sides(d, c0) {
  const c = withColors(c0, more), { rows, tracks } = slots(d.sections), parts = over(rows, long(rows) > 14 ? 2 : 1)
  return parts.map((part, i) => ({ name: i ? 'The day, overleaf' : 'The day', ways: (i ? [7.5] : long(part) > 7.5 ? [24, 21, 28] : [30, 26, 35]).map((share) => ({ name: `head ${share}`, tree: sheet(part, d, c, { from: parts.slice(0, i).flat().length, all: rows.length, tracks, last: i === parts.length - 1, share, first: !i }) })) }))
}
/** On a phone, page by page. (The top is left to the clock.) */
function screens(d, c0, order) {
  const c = withColors(c0, more), { rows, tracks } = slots(d.sections), own = tracks ? rows.map((slot) => ({ ...slot, items: slot.items.map(([id, x, track]) => [id, track === null || slot.pause ? x : { ...x, room: joined([tracks[track], x.room], ', ') }, null]) })) : rows, parts = over(own, order.length), few = besides(d) < 170
  const pages = parts.map((part, i) => ({ name: i ? `The day, page ${i + 1}` : 'The day', ways: (i ? [8] : [40, 35, 31]).map((share) => ({ name: `phone ${share}`, tree: sheet(part, d, c, { from: parts.slice(0, i).flat().length, all: rows.length, tracks: null, narrow: true, last: few && i === parts.length - 1, share, first: !i, m: 26 }) })) }))
  return few ? pages : [...pages, { name: 'Good to know', ways: [{ name: 'phone, last', tree: Frame([{ at: [0, 0, 100, 100], kid: sun(c, 0.5, 0.3, 0.2) }, { at: [0, 30, 100, 70], kid: Fill((x, y, W, H) => ({ id: 'light', part: 'Band', x, y, w: W, h: H, style: { backgroundColor: c.color.hour0 } })) }, { at: [7.5, 36, 85, 56], v: 'top', kid: Beside(d, { role: 'line', soft: 'ink', label: 'ink', gap: [18, 26, 44] }) }]) }] }]
}
export default {
  id: 'program/daylight', family: 'program', name: 'Daylight',
  is: 'The plan of a day in bands across the page, from the yellow of the morning to the blue of the evening, breaks in white between them.', good: 'a training day, a retreat, an open day, a field trip, a summer school, a festival', not: 'a concert, a memorial, a wedding',
  kinds: ['event-agenda'], tags: ['colorful', 'friendly', 'warm', 'day'], takes: { sections: [1, 6], items: [1, 26], photo: false }, needs: ['title', 'sections'], sizes: ['letter', 'a4', 'story'], ways: ['ltr'], pairs: PAIRS, margin: 40,
  themes: { coast: { main: '#1f4e79', accent: '#e8674a', sun: '#f7c548', paper: '#fffdf8' }, meadow: { main: '#1f6a5a', accent: '#e2704b', sun: '#f3cb52', paper: '#fdfdf6' }, dusk: { main: '#4a3a86', accent: '#e4637a', sun: '#f8c25a', paper: '#fffcf9' }, clay: { main: '#3f4a58', accent: '#cf6a45', sun: '#eec05c', paper: '#fdfbf6' } },
  scenes: { work: { theme: 'coast', on: [] }, garden: { theme: 'meadow', on: ['garden', 'school', 'camp', 'outdoor', 'spring'] }, arts: { theme: 'dusk', on: ['museum', 'library', 'arts', 'music', 'evening'] } },
  more, sides, screens,
}
