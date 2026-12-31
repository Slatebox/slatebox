// "Sale window": a shop's front with a striped awning; the offer stands on the lit glass, what is for sale on the sill, the facts on
// the pavement in front. The name is the shop's sign.
import { Fill, Frame, Row, Stack, after } from '../../lib/flow.mjs'
import { face, w } from '../../lib/theme.mjs'
import { THINGS, joined, mix, readable, scene, textOf, withColors } from '../../art/bits.mjs'
import { shopFront } from '../../art/shop.mjs'


const label = face('Roboto Condensed', 700, [11, 13.5, 16], 1.2, { caps: true, spacing: 0.08, least: 10.8 }), small = face('Roboto Condensed', 500, [13.5, 19, 25], 1.24, { least: 11.8, balance: true }), fact_ = face('Roboto Condensed', 700, [20, 28, 40], 1.12, { least: 13, balance: true, lines: 4 }), foot_ = face('Roboto Condensed', 700, [14, 19, 25], 1.2, { least: 12 })
const line = face('Roboto Condensed', 700, [15, 25, 36], 1.16, { balance: true, lines: 2 }), item = face('Roboto Condensed', 700, [13, 17, 21], 1.2, { least: 11.6, balance: true })
const PAIRS = {
  slab: { head: face('Alfa Slab One', 400, [27, 72, 170], 1.03, { balance: true, lines: 4, give: 0.7, spacing: -0.01 }), sign: face('Alfa Slab One', 400, [17, 30, 44], 1.1, { lines: 1, give: 0.5, spacing: 0.02 }), big: face('Alfa Slab One', 400, [20, 33, 50], 1.12, { balance: true, lines: 2 }), line, item, label, small, fact: fact_, foot: foot_ },
  lilita: { head: face('Lilita One', 400, [30, 82, 190], 0.98, { balance: true, lines: 4, give: 0.7 }), sign: face('Lilita One', 400, [19, 33, 48], 1.1, { lines: 1, give: 0.5, spacing: 0.03 }), big: face('Lilita One', 400, [22, 38, 56], 1.1, { balance: true, lines: 2 }), line, item, label, small, fact: fact_, foot: foot_ },
}
const fact = (id, name, v, more, role = 'small', o = {}) => v && Stack([after(w(`${id}_label`, name, 'label', { color: 'accentWord', part: `${name} (label)`, lines: 1, ...o }), role === 'big' ? [10, 13, 17] : [8, 10, 13]), after(w(id, v, role, { part: name, quiet: 'soft', color: role === 'big' ? 'accentWord' : 'ink', ...o }), [8, 11, 14]), more].filter(Boolean))
/** give: how much of its height the window gives to the words under it. low: how tall the goods in it stand. */
const page = (d, c) => (c.page.height > c.page.width * 1.6 ? [[0, 0.27], [0.015, 0.14]] : [[0, 0.27], [0.06, 0.24], [0.13, 0.15], [0.15, 0]]).flatMap(([give, low]) => shop(d, c, give, low))
function shop(d, c, give, low) {
  const L = d.labels, screen = c.page.unit === 'px', H = c.page.height, W = c.page.width, ratio = H / W, story = ratio > 1.6, square = ratio < 1.1, items = (d.what ?? []).slice(0, square ? 0 : 6), named = Boolean(textOf(d.host))
  const much = give > 0 && !(give < 0.1 && !story), top = story ? (much ? 0.065 : 0.1) : 0, walk = (story ? 0.735 : square ? 0.755 : screen ? 0.78 : 0.79) - give, rows = Math.ceil(items.length / 2), panel = items.length ? (screen ? 0.052 : 0.036) * rows + 0.058 : 0.012
  const at = { sign: top + 0.034, awning: named ? top + (much ? 0.113 : 0.125) : top + 0.028, sill: walk - panel - 0.026, walk }
  at.scallop = at.awning + (square ? 0.07 : much ? 0.062 : 0.085); at.glass = at.awning + 0.03
  const glass = [15, (at.scallop + (square ? 0.075 : 0.055)) * 100, 70], high = (at.sill - at.scallop) * low, room = Math.max(7, (at.sill - high - 0.045) * 100 - glass[1]), kinds = d.thing ?? 'bag', goods = [kinds, 'bag', kinds, kinds === 'bag' ? 'gift' : 'tag', kinds].slice(0, !low ? 0 : square || THINGS[kinds].w > THINGS[kinds].h * 1.18 ? 3 : 5)
  const cc = { glass: mix(c.color.paper, c.color.sun, 0.24), band: mix(c.color.main, c.color.paper, 0.12), frame: mix(c.color.sun, c.color.paper, 0.55) }
  const ink = readable(withColors(c, cc), 'glass', ['main', 'ink'], 6), hot = readable(withColors(c, cc), 'glass', ['accent', 'accentWord', 'main', 'ink'], 4.6)
  const cell = (x, i) => x && w(`what${i + 1}`, x.text?.text !== undefined ? x.text : x.text ?? x, 'item', { color: 'onBand', quiet: 'onBandQuiet', part: `Item ${i + 1}` }), grid = Stack(Array.from({ length: rows }, (_, r) => after(Row([cell(items[2 * r], 2 * r), cell(items[2 * r + 1], 2 * r + 1) ?? Stack([])], { gap: 30 }), [9, 12, 16])))
  const day = fact('day', L.day, d.day, w('time', d.time, 'fact', { part: 'Time', quiet: 'soft' }), 'big'), place = fact('place', L.place, d.place, w('address', d.address, 'small', { part: 'Address', color: 'quiet' }), 'fact'), last = joined([d.price, d.act], screen ? ', ' : '\n'), alone = !d.day && !d.place, act = last && fact('act', d.act ? L.act : L.price, last, null, alone ? 'big' : 'small', alone && !screen ? { align: 'center' } : {})
  // (with nothing else under the window, how to answer is what stands there, and large)
  const only = !day && !place && !act && d.reach ? w('reach', d.reach, 'big', { align: 'center', color: 'accentWord', quiet: 'soft', part: 'How to reach us' }) : null
  // ("Come and apply" stands over whom to ask, and the name or the number is what is read from the street)
  const answer = !day && !place && !d.price && d.act && d.reach && String(d.reach.text ?? d.reach).length <= 34 ? fact('reach', d.act, d.reach, null, 'big', { align: 'center' }) : null
  const kids = [day, place, act, only].filter(Boolean), foot = walk * 100, end = story ? (much ? 94 : 91) : square ? 97 : 97.6
  return [{ name: `${story ? 'story' : square ? 'square' : 'page'}${give ? ', much to say' : ''}`, tree: Frame([
    { at: [0, 0, 100, 100], kid: Fill((x, y, pw, ph, k) => { const kk = withColors(k, cc), [marks, tokens] = shopFront(kk, pw, ph, { ...Object.fromEntries(Object.entries(at).map(([n, v]) => [n, v * ph])), named, panel: items.length > 0, goods, high: high * ph }); return scene('picture', [x, y, pw, ph], [0, 0, pw, ph], marks, 'A shop front with a striped awning and a lit window', kk, tokens) }) },
    { at: [11, (at.sign + 0.016) * 100, 78, (at.awning - at.sign) * 100 - 4], v: 'middle', framed: true, kid: w('host', d.host, 'sign', { align: 'center', color: 'sunWord', part: 'Name on the sign' }) },
    { at: [glass[0], glass[1], glass[2], room * (d.line ? 0.76 : 0.96)], v: 'middle', kid: w('title', d.title, 'head', { align: 'center', color: c.color[ink] ?? ink, part: 'The offer' }) },
    { at: [glass[0] + 2, glass[1] + room * 0.83, glass[2] - 4, room * 0.17], v: 'middle', kid: w('line', d.line, 'line', { align: 'center', color: c.color[hot] ?? hot, part: 'Line' }), most: 0.9 },
    { at: [14, (at.sill + 0.026) * 100 + 2.8, 72, foot - (at.sill + 0.026) * 100 - 4.6], v: 'middle', framed: true, kid: rows ? grid : null },
    { at: [8, foot + (screen ? 3 : 2.6), 84, end - foot - (screen ? 7 : 6)], v: 'middle', kid: answer ?? only ?? (screen ? Row([day, Stack([after(place, [12, 15, 20]), place && act ? null : act])].filter(Boolean), { gap: 22 }) : Row(kids, { cols: kids.length === 3 ? [1.15, 1, 1] : kids.map(() => 1), gap: 24 })), most: 0.9 },
    { at: [8, end - 2, 84, 2.1], kid: only || answer ? null : w('reach', joined([screen && place && act ? last : null, d.reach], ', '), 'foot', { align: 'center', color: 'quiet', lines: 1, part: 'How to reach us' }), most: 0.8 },
  ]) }]
}
export default {
  id: 'event/sale-window', family: 'event', name: 'Sale window',
  is: 'A shop front with a striped awning; the offer on the lit window, goods on the sill, prices below.', good: 'a sale, an opening, a shop that is hiring, a market stall, a thrift or bake sale', not: 'a concert, a sad message',
  kinds: ['sale-flyer', 'event-flyer', 'garage-sale-sign', 'poster', 'hiring-flyer'], tags: ['shop', 'warm', 'loud'],
  takes: { title: 48, line: 90, what: [0, 6], photo: false }, needs: ['title'], sizes: ['letter', 'a4', 'poster', 'post', 'square', 'story'], ways: ['ltr'],
  pairs: PAIRS, themes: {
    bottle: { main: '#1f4f45', accent: '#c93f2c', sun: '#f5c04a', paper: '#fdf6e6' }, evening: { main: '#27335f', accent: '#d8482f', sun: '#f7c14b', paper: '#fdf5e6' }, berry: { main: '#5b1f3d', accent: '#cf3f4a', sun: '#f3bb55', paper: '#fdf3ea' }, tile: { main: '#0f5a6b', accent: '#e0552f', sun: '#f8cb5b', paper: '#fdf8ec' } },
  one: page,
}
