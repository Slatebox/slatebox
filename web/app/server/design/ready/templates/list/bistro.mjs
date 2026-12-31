// "Bistro": the name large on a dark wall, a set table drawn under it, then the dishes in one or two calm columns with their
// prices on a straight edge, held by a thin frame.
import { Bleed, Line, Pic, Row, Stack, after } from '../../lib/flow.mjs'
import { face, said, w } from '../../lib/theme.mjs'
import { brushes, draw, known, rect } from '../../art/bold.mjs'
import { TABLES, table } from '../../art/bistro.mjs'

const text = { more: face('Josefin Sans', 400, [11.4, 13.6, 23], 1.28, { least: 10.8, balance: true, keep: true }), label: face('Josefin Sans', 600, [11.2, 13, 18], 1.25, { caps: true, spacing: 0.14, least: 10.8, balance: true }), small: face('Josefin Sans', 400, [11.4, 13, 17], 1.3, { least: 10.8, balance: true }) }
const PAIRS = {
  playfair: { ...text, head: face('Playfair Display', 800, [40, 66, 116], 0.98, { balance: true, lines: 3, spacing: -0.02 }), title: face('Playfair Display', 700, [19, 25, 44], 1.1, { italic: true, balance: true, keep: true }), item: face('Playfair Display', 600, [13, 16.5, 30], 1.16, { least: 12, balance: true, keep: true }) },
  abril: { ...text, head: face('Abril Fatface', 400, [38, 62, 110], 1, { balance: true, lines: 3, spacing: -0.01 }), title: face('Bodoni Moda', 600, [19, 25, 44], 1.1, { italic: true, balance: true, keep: true }), item: face('Josefin Sans', 600, [13.4, 17, 31], 1.16, { least: 12, balance: true, keep: true }) },
}
const none = { h: () => 0, put() {} }
const top = (d, h) => Bleed(Pic(h, (x, y, W, H, c) => {
  const p = brushes(c.color), set = d.thing && known(d.thing) ? { says: 'A set table', names: [...new Set([...(TABLES[d.scene]?.names ?? TABLES.bistro.names).slice(0, 3), d.thing, ...(TABLES[d.scene]?.names ?? TABLES.bistro.names).slice(3, 6)])] } : TABLES[d.scene] ?? TABLES.bistro
  const m = c.margin, words = Stack([after(w('host', d.host, 'head', { align: 'center', color: 'onBand', quiet: 'onBandQuiet', part: 'Name of the place' }), [16, 26, 38]), d.line && w('line', d.line, d.oneprice ? 'whole' : 'label', { align: 'center', color: 'sunWord', part: 'Line' })]), sky = m * 0.95, edge = 9 * c.u, air = 32 * c.u
  // (a low band: the name gives way before the table does)
  const k = [c, { ...c, t: c.t * 0.6 }, { ...c, t: c.t * 0.25 }, { ...c, t: 0, g: 0 }].find((one) => H - sky - words.h(W - 2 * m, one) - words.dip(W - 2 * m, one) - 20 * c.u > W * (c.large ? 0.15 : 0.17)) ?? { ...c, t: 0, g: 0 }, need = words.h(W - 2 * m, k), room = H - sky - need - words.dip(W - 2 * m, k) - edge - air, high = Math.min(room, W * 0.4)
  const out = [draw('picture', set.says, [x, y, W, H], rect(-1, -1, W + 2, H + 2, p.fill('main')) + `<g transform="translate(${m} ${(H - edge - high).toFixed(1)})">${table(high > W * 0.31 ? set.names.slice(0, 5) : set.names, W - 2 * m, high, c)}</g>` + rect(0, H - edge, W, edge, p.fill('sun')), c)]
  words.put(x + m, y + sky + Math.max(0, (room - high) * 0.45), W - 2 * m, need, k, out)
  return out
}))
const item = (it, id, part, center) => {
  const name = w(`${id}_name`, it.name, 'item', { part, quiet: 'soft', align: center ? 'center' : 'left' }), more = it.more && w(`${id}_more`, it.more, 'more', { color: 'soft', quiet: 'quiet', part: `${part}, more`, align: center ? 'center' : 'left' })
  const words = Stack([more ? after(name, [5, 7, 11]) : name, more])
  return it.price && !center ? Row([words, w(`${id}_price`, it.price, 'item', { align: 'right', color: 'accentWord', quiet: 'quiet', part: `${part}, price` })], { cols: [4.6, 1.15], gap: 10 }) : words
}
// (few: on a short list the letters are large, and a heading keeps clear of what stands over it)
const section = (s, n, center, few, large) => Stack([
  s.name && after(w(`section${n + 1}`, s.name, 'title', { color: 'accentWord', part: `Section ${n + 1}`, align: center ? 'center' : 'left' }), few ? [6, 8, 12] : [9, 12, 19]),
  s.name && after(Line(`section${n + 1}_line`, 'line', 2), few ? [8, 11, 17] : [11, 15, 25]),
  ...s.items.map((it, i) => after(item(it, `section${n + 1}_${i + 1}`, `${said(s.name)?.text ?? 'List'} ${i + 1}`, center), large ? [13, 19, 46] : [11, 15, 32])),
])
const weight = (s) => 2 + s.items.reduce((sum, it) => sum + 1 + (it.more ? 0.9 * Math.ceil(String(said(it.more).text).length / 38) : 0), 0)
/** The sections over two columns in their order, as even as they go; one long section is cut in two. */
function split(sections) {
  if (sections.length === 1) { const [s] = sections, half = Math.ceil(s.items.length / 2); return [[{ ...s, items: s.items.slice(0, half) }], [{ ...s, name: null, items: s.items.slice(half), at: half }]] }
  let best = null; for (let i = 1; i < sections.length; i++) { const [a, b] = [sections.slice(0, i), sections.slice(i)].map((l) => l.reduce((s, x) => s + weight(x), 0)); if (!best || Math.abs(a - b) < best.off) best = { off: Math.abs(a - b), i } }
  return [sections.slice(0, best.i), sections.slice(best.i)]
}
const inM = (kid, gap, side = 'M') => Object.assign(Stack([kid], { pad: [0, side] }), { after: gap })
function pages(d, c) {
  const sections = d.sections.filter((s) => s.items?.length), count = sections.reduce((s, x) => s + x.items.length, 0), priced = sections.some((s) => s.items.some((it) => it.price)), out = [], start = (list) => sections.indexOf(list[0]) < 0 ? 1 : sections.indexOf(list[0])
  const special = d.special && Stack([after(w('special_label', d.labels?.specials, 'label', { align: 'center', color: 'sunWord', part: 'Special (label)' }) ?? none, [8, 10, 14]), w('special', d.special, 'title', { align: 'center', color: 'onBand', quiet: 'onBandQuiet', part: 'Special' })], { id: 'special_box', part: 'Box', fill: 'main', pad: [[14, 19, 30], 20] })
  const foot = [d.notes && after(w('notes', d.notes, 'small', { align: 'center', color: 'quiet', quiet: 'quiet', part: 'Note' }), [7, 9, 13]), d.reach && w('reach', d.reach, 'label', { align: 'center', color: 'soft', quiet: 'quiet', part: 'How to reach us' })].filter(Boolean)
  const page = (name, h, body, side) => out.push({ name, tree: Stack([after(top(d, h), [20, 28, 46]), inM(body, [14, 20, 34], side), special ? inM(special, [12, 16, 26]) : null, foot.length ? inM(Stack(foot), 0) : null, { h: (_, c) => 26 * c.u, put() {} }].filter(Boolean)) })
  const few = count <= 10 && sections.filter((s) => s.name).length > 1, list = (some) => Stack(some.map((s, i) => after(section(s, s.at ? 9 : sections.indexOf(s), !priced, few, c?.large && count <= 6), few ? [30, 44, 72] : [16, 24, 40])))
  for (const [k, h] of (c?.large ? [count <= 4 ? [260, 330, 450] : [240, 290, 390], [170, 200, 240]] : few ? [[210, 270, 400], [180, 220, 290]] : [[270, 340, 560], [210, 250, 330]]).entries()) {
    if (count >= (c?.large ? 11 : 6) && !d.narrow) page(`${k} two columns`, h, Row(split(sections).map(list), { gap: 44, rules: 'columns' }), 'M')
    if (count <= 14) page(`${k} one column`, h, list(sections), d.narrow ? 'M' : c?.large ? 'M' : few ? [44, 52, 60] : [90, 120, 150])
  }
  return out
}
export default {
  id: 'list/bistro', family: 'list', name: 'Bistro',
  is: 'The name on a dark wall over a drawn table of food and glasses, the dishes in calm columns with straight prices.', good: 'a restaurant, a café, a bar, a food truck, a dinner', not: 'prices of a trade that sells no food',
  kinds: ['menu', 'drinks-menu', 'specials-board'], tags: ['classic', 'tasty', 'warm'],
  takes: { sections: [1, 6], items: [2, 40], photo: false }, needs: ['host', 'sections'], sizes: ['letter', 'a4', 'booklet'], ways: ['ltr'], picks: 'thing',
  pairs: PAIRS, themes: { olive: { main: '#26382c', accent: '#b8432a', sun: '#e0a83e', paper: '#faf4e6' }, wine: { main: '#4d1424', accent: '#b03a2e', sun: '#e8b04b', paper: '#fcf4ea' }, sea: { main: '#17384f', accent: '#c4512d', sun: '#f0b954', paper: '#f8f5ec' }, terracotta: { main: '#8f2f1c', accent: '#1f6a5a', sun: '#ffc24d', paper: '#fff5e4' } },
  scenes: { bistro: { theme: 'olive', on: [] }, cafe: { theme: 'sea', on: ['coffee', 'café', 'cafe', 'tea', 'breakfast', 'brunch', 'bakery'] }, taqueria: { theme: 'terracotta', on: ['taco', 'taquería', 'mexican', 'burrito'] }, juice: { theme: 'olive', on: ['juice', 'juices', 'juice bar', 'smoothie', 'smoothies', 'smoothie bar', 'lemonade', 'iced tea', 'snack bar', 'soda', 'ginger beer', 'root beer', 'jugos', 'sucos'] }, bar: { theme: 'wine', on: ['wine', 'cocktail', 'bar', 'drinks', 'beer'] }, sweets: { theme: 'wine', on: ['cake', 'dessert', 'ice cream', 'sweets', 'pastry'] } },
  one: pages,
}
