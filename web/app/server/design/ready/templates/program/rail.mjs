// "Rail": the plan of a day on one sheet for the wall and the hand. A band down the left side holds the times in large white figures, a low
// sun stands at its head, and each break is a bar of light across the whole page, so the day falls into its parts at a glance.
// A long day goes on overleaf; on a phone it runs over as many pages as it can be read on. Content: families.mjs, `program`.
import { Fill, Frame, Row, Stack } from '../../lib/flow.mjs'
import { face, w } from '../../lib/theme.mjs'
import { brushes, circle, draw, mix, path, rect, withColors } from '../../art/bold.mjs'
import { after } from '../../art/blocks.mjs'
import { Beside, CLEAR, CLEAR_TITLE, Small, TIMES, Things, airy, breakThing, besides, filled, joined, long, over, slots, timeType, whenOf } from '../../art/day.mjs'

const F = 'Plus Jakarta Sans', type = {
  item: face(F, 700, [14.5, 18.5, 25], 1.2, { least: 13, balance: true }), time: face(F, 700, [14.5, 18.5, 25], 1.2, { least: 13 }), ...TIMES(F, 700), small: face(F, 400, [12, 14.4, 18.5], 1.32, { least: 11.2 }), pause: face(F, 600, [12.6, 15, 19], 1.2, { least: 11.6 }),
  group: face(F, 800, [12, 13.6, 17], 1.2, { least: 11.4, caps: true, spacing: 0.06 }), host: face(F, 700, [12, 14, 17], 1.25, { least: 11.4, balance: true }), line: face(F, 400, [14, 17, 21], 1.34, { least: 12.5, balance: true }), fact: face(F, 700, [15, 19, 25], 1.24, { least: 13.5, balance: true }),
}
const PAIRS = { jakarta: { head: face(F, 900, [34, 54, 78], 0.98, { lines: 3, balance: true, spacing: -0.03 }), ...type }, slab: { head: face('Zilla Slab', 700, [36, 56, 82], 0.96, { lines: 3, balance: true, spacing: -0.02 }), ...type } }
const more = (color) => ({ strip: mix(color.sun, color.paper, 0.42), mainWord: color.main, dusk: mix(color.main, color.paper, 0.16) })
const BAND = 24
/** The band with a low sun at its head, cut by its edge. high: where the horizon stands, a share of the page. */
const band = (high, c) => Fill((x, y, W, H) => { const p = brushes(c.color), B = (W * BAND) / 100, h = H * high, r = B * 0.62; return draw('picture', 'A low sun over the edge of a dark band', [x, y, B, H], `<defs><clipPath id="sky"><rect x="0" y="0" width="${B.toFixed(1)}" height="${h.toFixed(1)}"/></clipPath></defs>` + rect(0, 0, B, H, p.fill('main')) + `<g clip-path="url(#sky)">${circle(B * 0.5, h, r * 1.5, p.fill('dusk'))}${circle(B * 0.5, h, r, p.fill('accent'))}${circle(B * 0.5, h, r * 0.66, p.fill('sun'))}</g>` + path(`M0 ${h.toFixed(1)}H${B.toFixed(1)}`, p.line('sun', 2.4 * c.u)), c) })
function row(slot, { cols, gap, type: hours, tracks, narrow, m }, c) {
  const at = (role, color, quiet) => (filled(slot.time) ? w(`${slot.items[0][0]}_time`, slot.time, role, { color, quiet, part: 'Time' }) : { h: () => 0, put() {} })
  if (slot.pause) {
    const thing = breakThing(slot), say = Things({ ...slot, items: slot.items }, { name: 'pause', soft: 'ink', narrow: true, gap: [3, 4, 6] })
    return Stack([Row([at(hours === 'time' ? 'pause' : hours, 'ink', 'quiet'), thing ? Stack([over2(say, Small(`${slot.items[0][0]}_pic`, thing, c, 26, 'strip'))]) : say], { cols, gap })], { fill: 'strip', id: `${slot.items[0][0]}_bar`, part: 'Break', pad: [[8.5, 11, 17], m] })
  }
  return Stack([Row([at(hours, 'onBand', 'onBandQuiet'), Things(slot, { tracks, narrow, rules: tracks && 'track' })], { cols, gap })], { pad: [0, m] })
}
/** A block with a second one over it, in the same place. */
const over2 = (a, b) => ({ h: a.h, dip: a.dip, rise: a.rise, put(...all) { a.put(...all); b.put(...all) } })
function plan(rows, c, { tracks, narrow = false, m = 40, air = airy(rows.length) }) {
  const wide = c.page.width / c.u - 2 * m, left = (c.page.width * BAND) / 100 / c.u - m - 12, gap = 36, cols = [left, wide - left - gap], o = { cols, gap, type: timeType(rows, narrow), tracks, narrow, m }
  const names = tracks && !narrow && Stack([Row([{ h: () => 0, put() {} }, Row(tracks.map((name, i) => w(`track${i + 1}`, name, 'group', { color: 'accentWord', quiet: 'quiet', part: `Track ${i + 1}` })), { gap: 22 })], { cols, gap })], { pad: [0, m] })
  const headed = (one) => Stack([Row([{ h: () => 0, put() {} }, Stack([filled(one.name) && after(w(one.id, one.name, 'group', { color: 'accentWord', quiet: 'quiet', part: 'Part of the day' }), filled(one.more) ? [3, 4, 6] : 0), filled(one.more) && w(`${one.id}_more`, one.more, 'small', { color: 'soft', part: 'Part of the day, more' })].filter(Boolean))], { cols, gap })], { pad: [0, m] })
  // (the names of the two tracks stand where they part, not over what everybody does first)
  const split = names ? rows.findIndex((slot) => slot.items.some(([, , track]) => track !== null) && !slot.pause) : -1
  return Stack([...rows.flatMap((slot, i) => [i === split && after(names, [10, 14, 22]), slot.head && after(headed(slot.head), [8, 11, 18]), after(row(slot, o, c), i === rows.length - 1 ? 0 : slot.pause || rows[i + 1].pause ? [13, 19, air * 0.8] : [15, 23, air])])].filter(Boolean))
}
const head = (d) => {
  const when = whenOf(d)
  return Stack([filled(d.host) && after(w('host', d.host, 'host', { color: 'accentWord', quiet: 'quiet', part: 'Whose day' }), [8, 11, 16]), after(w('title', d.title, 'head', { color: 'mainWord', quiet: 'quiet', part: 'Title' }), filled(d.line) ? [9, 13, 19] : CLEAR_TITLE), filled(d.line) && after(w('line', d.line, 'line', { color: 'soft', quiet: 'quiet', part: 'Line' }), CLEAR), ...when.map(([id, v]) => after(w(id, v, 'fact', { quiet: 'quiet', part: 'When' }), [5, 7, 10])), filled(d.place) && after(w('place', d.place, 'fact', { quiet: 'quiet', part: 'Place' }), [5, 7, 10]), filled(d.address) && w('address', d.address, 'small', { color: 'soft', quiet: 'quiet', part: 'Address' })].filter(Boolean))
}
/** Where the words begin: beside the band, in line with the things under it. */
const besideBand = (c) => BAND + (2400 * c.u) / c.page.width
function sides(d, c0) {
  const c = withColors(c0, more), X = besideBand(c), { rows, tracks } = slots(d.sections), beside = Beside(d), many = long(rows) > 15 ? 2 : 1, parts = over(rows, many)
  const foot = beside ? Math.min(20, 5 + 4.2 * [d.words, d.notes, d.thanks, d.reach, ...(d.people ?? [])].filter((one) => one?.names || filled(one)).length) : 4
  return parts.map((part, i) => {
    const last = i === parts.length - 1, low = last ? foot : 4
    return i ? { name: 'The day, overleaf', ways: [{ name: 'overleaf', tree: Frame([{ at: [0, 0, 100, 100], kid: band(0.07, c) }, { at: [X, 3.6, 70, 4], v: 'middle', most: 0.4, kid: w('title2', d.title, 'group', { color: 'mainWord', part: 'Title' }) }, { at: [0, 11, 100, 86 - low], v: 'top', kid: plan(part, c, { tracks }) }, last && beside && { at: [X, 98 - low, 67, low - 2], v: 'bottom', most: 0.6, kid: beside }]) }] }
      : { name: 'The day', ways: (long(part) > 7.5 ? [25, 22, 29] : [31, 27, 35]).map((share) => ({ name: `head ${share}`, tree: Frame([{ at: [0, 0, 100, 100], kid: band((share - 3) / 100, c) }, { at: [X, 5, 67, share - 9], v: 'middle', kid: head(d) }, { at: [0, share + 1.5, 100, 96 - share - low], v: 'top', kid: plan(part, c, { tracks }) }, last && beside && { at: [X, 98 - low, 67, low - 2], v: 'bottom', most: 0.6, kid: beside }]) })) }
  })
}
/** On a phone the band is as wide, the head stands over it all. (The top is left to the clock.) */
function screens(d, c0, order) {
  const c = withColors(c0, more), X = besideBand(c), m = 24, { rows, tracks } = slots(d.sections), parts = over(rows, order.length), beside = Beside(d), few = beside && besides(d) < 170
  const named = tracks ? rows.map((slot) => ({ ...slot, items: slot.items.map(([id, x, track]) => [id, track === null || slot.pause ? x : { ...x, room: joined([tracks[track], x.room], ', ') }, null]) })) : null, on = named ? over(named, order.length) : parts
  const pages = on.map((part, i) => ({ name: i ? `The day, page ${i + 1}` : 'The day', ways: (i ? [9] : [40, 35, 31]).map((share) => ({ name: `phone ${share}`, tree: Frame([{ at: [0, 0, 100, 100], kid: band((share - 1.6) / 100, c) }, !i && { at: [X, 7.5, 64, share - 11], v: 'middle', kid: head(d) }, { at: [0, share + 1.5, 100, (few && i === on.length - 1 ? 79 : 95) - share], v: 'top', kid: plan(part, c, { tracks: null, narrow: true, m }) }, few && i === on.length - 1 && { at: [X, 83, 64, 13], v: 'bottom', most: 0.6, kid: Beside(d) }]) })) }))
  return beside && !few ? [...pages, { name: 'Good to know', ways: [{ name: 'phone, last', tree: Frame([{ at: [0, 0, 100, 100], kid: band(0.36, c) }, { at: [X, 12, 66, 78], v: 'middle', kid: Beside(d, { role: 'line', gap: [18, 26, 44] }) }]) }] }] : pages
}
export default {
  id: 'program/rail', family: 'program', name: 'Rail',
  is: 'The plan of a day on one page: times in white down a dark band with a low sun, breaks as light bars across the page.', good: 'a training day, a conference, a workshop, an open house, a sports day', not: 'a concert, a memorial, a wedding',
  kinds: ['event-agenda'], tags: ['clear', 'modern', 'work', 'day'], takes: { sections: [1, 6], items: [1, 26], photo: false }, needs: ['title', 'sections'], sizes: ['letter', 'a4', 'story'], ways: ['ltr'], pairs: PAIRS, margin: 40,
  themes: { harbor: { main: '#173a55', accent: '#e2603c', sun: '#f6c04d', paper: '#fdfbf5' }, fern: { main: '#1c4a3c', accent: '#d9653b', sun: '#f2c14f', paper: '#fcfbf3' }, plum: { main: '#46234f', accent: '#dc5a4a', sun: '#f4b94e', paper: '#fdf9f5' }, coal: { main: '#262b33', accent: '#d65b36', sun: '#efbd4a', paper: '#fbfaf6' } },
  scenes: { work: { theme: 'harbor', on: [] }, garden: { theme: 'fern', on: ['garden', 'school', 'camp', 'outdoor'] }, arts: { theme: 'plum', on: ['museum', 'library', 'arts', 'music'] } },
  more, sides, screens,
}
