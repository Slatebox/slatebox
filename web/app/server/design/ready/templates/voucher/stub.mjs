// "Stub": a voucher in two parts, a field of color with what it is worth as large as it goes, and behind a row of holes the part that is
// filled in at the till. On a phone the stub hangs below. Content: families.mjs, `voucher`.
import { Fill, Frame, Stack } from '../../lib/flow.mjs'
import { contrast, mix, said } from '../../lib/theme.mjs'
import { brushes, circle, draw, known, rect, thingMarks } from '../../art/bold.mjs'
import { after } from '../../art/blocks.mjs'
import { Lines, Says, Small, present, room, type, upright } from '../../art/voucher.mjs'

const F = 'Libre Franklin', small = { host: type(F, 700, [11.5, 13.5, 17], 1.2, { lines: 2, balance: true, least: 11 }), title: type(F, 600, [12.5, 15.5, 20], 1.16, { lines: 2, balance: true, least: 11.4 }), line: type(F, 500, [11.6, 13.4, 16.5], 1.3, { lines: 3, balance: true, least: 11 }), labelX: type(F, 500, [10.8, 11.4, 12.6], 1.2, { lines: 1, least: 10.6 }), fill: type(F, 700, [11.6, 13, 15.5], 1.2, { lines: 1, give: 0.93, balance: true, least: 11 }), fillUp: type(F, 700, [11.6, 13, 15.5], 1.2, { lines: 1, give: 0.74, balance: true, least: 11 }), smallX: type(F, 400, [10.7, 11.2, 12.6], 1.34, { balance: true, least: 10.6 }) }
const PAIRS = { grotesque: { ...small, head: type('Bricolage Grotesque', 800, [26, 54, 104], 0.98, { lines: 3, balance: true, spacing: -0.03 }), tall: type('Bricolage Grotesque', 800, [26, 54, 104], 0.98, { lines: 3, spacing: -0.03 }) }, bebas: { ...small, head: type('Bebas Neue', 400, [38, 80, 142], 0.94, { lines: 3, balance: true }), tall: type('Bebas Neue', 400, [38, 80, 142], 0.94, { lines: 3 }) } }
/** The colored field: a disc at its right with their thing on it, or a present, and a ring round it. */
const field = (d, phone, less, long) => (x, y, W, H, c) => {
  const p = brushes(c.color), R = phone ? W * (less ? 0.16 : 0.24) : H * (long ? 0.2 : 0.27), X = phone ? W * (less ? 0.8 : 0.73) : W - R * 1.04, Y = phone ? W * (less ? 0.2 : 0.27) : H * 0.5, q = R * 1.3
  const mark = known(d.thing) ? thingMarks(d.thing, [X - q / 2, Y - q / 2, q, q], c, { on: 'sun', pad: 0 }) : present(p, X, Y + R * 0.12, R * 0.46)
  return draw('picture', known(d.thing) ? `A ${d.thing} on a round field` : 'A round field', [x, y, W, H], rect(-1, -1, W + 2, H + 2, p.fill('main')) + circle(X, Y, R * 1.13, p.line('ring', R * 0.045)) + circle(X, Y, R, p.fill('sun')) + mark, c)
}
/** The holes the stub is torn along. */
const holes = (phone) => (x, y, W, H, c) => { const p = brushes(c.color), long = phone ? W : H, wide = phone ? H : W, step = wide * 1.55, n = Math.floor(long / step), from = (long - (n - 1) * step) / 2; return draw('holes', 'A row of holes to tear along', [x, y, W, H], Array.from({ length: n }, (_, i) => (phone ? circle(from + i * step, wide / 2, wide * 0.24, p.fill('soft')) : circle(wide / 2, from + i * step, wide * 0.24, p.fill('soft')))).join(''), c, 'Holes') }
function page(d, c) {
  const phone = upright(c), hands = Lines(d, { role: phone ? 'fillUp' : 'fill' }), more = Small(d), says = (o) => Says(d, { host: 'sunWord', title: 'onMain', worth: 'onMain', soft: 'onMain', quiet: 'palemain', ...o })
  if (phone) return ((d.lines ?? []).length < 3 && !more ? [[72], [66], [60]] : [[60], [56], [64], [60, true]]).map(([share, less]) => ({ name: `phone ${share}`, tree: Frame([{ at: [0, 0, 100, share], kid: Fill(field(d, true, less)) }, { at: [8, less ? 23 : 31, 84, share - (less ? 26 : 34)], v: 'bottom', kid: says() }, { at: [0, share + 0.8, 100, 2], kid: Fill(holes(true)) }, { at: [8, share + 4, 84, 93 - share], v: 'middle', kid: Stack([hands && after(hands, more ? room(14, 20, 30) : 0), more].filter(Boolean)) }]) }))
  // (a promise in words, "Three evenings of babysitting", takes three lines as large as they go, and the disc makes room for it; so it does for an amount written in by hand)
  const long = Boolean(said(d.worth).pen) || String(said(d.worth).text).trim().split(/\s+/).length > 3
  return [66, 62].map((share) => ({ name: `stub ${100 - share}`, tree: Frame([{ at: [0, 0, share, 100], kid: Fill(field(d, false, false, long)) }, { at: [4, 8, share - (long ? 25.5 : 32), 84], v: 'middle', kid: says(long ? { head: 'tall' } : {}) }, { at: [share + 0.6, 2, 1.7, 96], kid: Fill(holes(false)) }, { at: [share + 4, 9, 92.6 - share, 82], v: 'middle', kid: Stack([hands && after(hands, more ? room(9, 13, 20) : 0), more].filter(Boolean)) }]) }))
}
const more = (color) => ({ onMain: '#ffffff', palemain: mix(color.main, '#ffffff', 0.72), lid: mix(color.main, '#ffffff', 0.2), fold: mix(color.accent, color.ink, 0.26), knot: mix(color.accent, color.ink, 0.12), ring: mix(color.main, '#ffffff', 0.16), sunWord: [0, 0.2, 0.4, 0.7, 1].map((k) => mix(color.sun, '#ffffff', k)).find((hex) => contrast(hex, color.main) >= 4.6) ?? '#ffffff' })
export default {
  id: 'voucher/stub', family: 'voucher', name: 'Stub',
  is: 'What it is worth, large on a field of color beside a round drawing, and a stub to fill in behind a row of holes.', good: 'a shop, a workshop, a gym, a cinema, a voucher sold at the till', not: 'a spa, a fine restaurant',
  kinds: ['gift-certificate'], tags: ['bold', 'modern', 'shop', 'color'], takes: { worth: 60, photo: false }, needs: ['worth'], sizes: ['voucher-us', 'voucher', 'story'], ways: ['ltr'], pairs: PAIRS,
  themes: { harbor: { main: '#14466b', accent: '#c4472b', sun: '#f4b942', paper: '#fdfcf8' }, brick: { main: '#9c3325', accent: '#1f4d5c', sun: '#f5c25b', paper: '#fdfaf5' }, pine: { main: '#1d5140', accent: '#b8522a', sun: '#f0bd4c', paper: '#fcfbf5' }, plum: { main: '#5a2a5c', accent: '#b8463f', sun: '#f3b75a', paper: '#fdfaf8' } },
  scenes: { any: { theme: 'harbor', on: ['bike', 'boat', 'swim', 'computer', 'repair'] }, warm: { theme: 'brick', on: ['pizza', 'burger', 'coffee', 'book', 'barber', 'guitar', 'music'] }, green: { theme: 'pine', on: ['plant', 'garden', 'tree', 'dog', 'cat', 'golf'] }, soft: { theme: 'plum', on: ['cake', 'dance', 'hair', 'flowers', 'yarn'] } },
  more, one: page,
}
