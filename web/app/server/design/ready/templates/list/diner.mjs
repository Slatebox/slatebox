// "Diner": stripes arch over one drawn dish, the name in fat letters under it, big section names, the special in a colored box.
// Flowing page. Content: families.mjs, `list`.
import { Bleed, Pic, Row, Stack } from '../../lib/flow.mjs'
import { face, mix, w } from '../../lib/theme.mjs'
import { retroArch } from '../../art/retro.mjs'
import { after, Boxed, Gap, M, Rule, nothing, share } from '../../art/blocks.mjs'

const F = 'Outfit', body = { small: face(F, 400, [11.8, 13, 16], 1.34, { least: 11 }), item: face(F, 600, [13.4, 15.8, 21], 1.24, { least: 12 }), price: face(F, 700, [13.4, 15.8, 21], 1.24, { least: 12, lines: 1 }), itemX: face(F, 600, [17, 23, 34], 1.18, { least: 12, balance: true, keep: true }), priceX: face(F, 700, [17, 23, 34], 1.18, { least: 12, lines: 1 }), line: face(F, 500, [14.5, 18, 24], 1.36, { lines: 2, balance: true, least: 12 }), say: face(F, 600, [14, 17, 23], 1.32, { balance: true, least: 12 }) }
const PAIRS = {
  shrikhand: { head: face('Shrikhand', 400, [44, 72, 118], 1.02, { lines: 2, balance: true, give: 0.45 }), group: face('Shrikhand', 400, [21, 27, 38], 1.1, { lines: 2 }), ...body },
  lobster: { head: face('Lobster', 400, [48, 80, 128], 1, { lines: 2, balance: true, give: 0.45 }), group: face('Lobster', 400, [24, 31, 43], 1.06, { lines: 2 }), ...body },
}
const HUES = ['accentWord', 'main']
// (with no price to look across to, what there is stands under its name in the middle)
const item = (x, id, part, align = 'left', X = '') => { const words = Stack([after(w(`${id}_name`, x.name, `item${X}`, { align, quiet: 'soft', part: `${part} name` }), x.more ? [6, 7.5, 10] : 0), w(`${id}_more`, x.more, 'small', { align, color: 'soft', quiet: 'soft', part: `${part} detail` })]); return x.price ? Row([words, w(`${id}_price`, x.price, `price${X}`, { align: 'right', color: 'accentWord', quiet: 'soft', part: `${part} price` })], { cols: [3.4, 1], gap: 12 }) : words }
const group = (s, i, center, bare, X, few) => Stack([after(w(`section${i + 1}`, i === 0 && s.alone ? null : s.name, 'group', { align: center ? 'center' : 'left', color: HUES[i % 2], part: `Section ${i + 1}` }), few ? [7, 10, 15] : [13, 17, 26]), ...(s.items ?? []).map((x, k) => after(item(x, `item${i + 1}_${k + 1}`, `${s.name?.text ?? s.name ?? 'Item'} ${k + 1}`, center && bare ? 'center' : 'left', X), k === s.items.length - 1 ? 0 : [11, 15, 25]))])
function sheets(d0, c0) {
  // (one group that only says the name over it again needs no name)
  const text = (v) => String(v?.text ?? v ?? '').toLowerCase(), d = d0.sections.length === 1 && text(d0.host).includes(text(d0.sections[0].name)) ? { ...d0, sections: [{ ...d0.sections[0], alone: true }] } : d0
  const thing = d.thing ?? 'cup', g = [19, 26, 40], count = d.sections.reduce((n, s) => n + (s.items?.length ?? 0), 0)
  const special = d.special && Boxed('special', Stack([after(w('special_label', d.labels.specials, 'group', { align: 'center', color: 'onBand', part: 'Specials (label)' }), [11, 14, 20]), w('special_text', d.special, 'say', { align: 'center', color: 'onBand', part: 'Special' })]), { pad: [[16, 20, 30], 22], fill: 'main', line: null, round: 18, part: 'Special' })
  // (few: on a short list the letters are large, and a heading keeps clear of what stands over it)
  const few = count <= 10 && d.sections.filter((s) => s.name).length > 1
  const cols = (n) => { const got = share(d.sections, n), row = got.map((list) => Stack(list.map(([s, i]) => after(group(s, i, n === 1, !d.sections.some((one) => (one.items ?? []).some((x) => x.price)), count <= 4 ? 'X' : '', few), few ? [30, 42, 70] : [24, 32, 52])))); if (n === 1) { const side = (c) => c.page.width * (c0?.large || few ? 0.03 : 0.11); return { h: (W, c) => row[0].h(W - 2 * side(c), c), put: (x, y, W, h, c, out) => row[0].put(x + side(c), y, W - 2 * side(c), h, c, out) } } return Row(row, { gap: 44, rules: 'middle' }) }
  const page = (name, h, n) => ({ name, tree: Stack([Bleed(after(Pic(h, retroArch(thing)), 0)), Gap([22, 28, 42]), M(w('host', d.host, 'head', { align: 'center', color: 'main', quiet: 'soft', part: 'Name of the place' }), d.line ? [18, 24, 34] : [26, 38, 56]), M(w('line', d.line, d.oneprice ? 'whole' : 'line', { align: 'center', color: d.oneprice ? 'accentWord' : 'soft', part: 'Line' }), [20, 28, 42]), M(cols(n), g), special ? M(special, g) : null, M(w('notes', d.notes, 'small', { align: 'center', color: 'soft', part: 'Note' }), [12, 15, 22]), M(w('reach', d.reach, 'say', { align: 'center', color: 'accentWord', quiet: 'soft', part: 'How to reach us' })), Gap(32)]) })
  return [['two columns', [190, 250, 360], 2], ['two columns, low', [140, 175, 230], 2], ['one column', few ? [170, 220, 300] : [210, 280, 400], 1], ['one column, low', [150, 190, 250], 1], ...(count <= 4 && !few ? [['one column, few words', [230, 310, 440], 1]] : [])].filter(([, , n]) => (n === 2 ? count > 6 && !d.narrow : count <= 12)).map((a) => page(...a))
}
export default {
  id: 'list/diner', family: 'list', name: 'Diner',
  is: 'Striped arch of the seventies over one drawn dish, a fat friendly name, big section names, the special in a colored box.', good: 'a diner, a café, a taco or pizza place, an ice cream stand, a breakfast menu', not: 'fine dining, a clinic, more than 26 dishes',
  kinds: ['menu', 'drinks-menu', 'specials-board', 'price-list'], tags: ['retro', 'warm', 'food', 'loud', 'family'], takes: { sections: [1, 6], items: [1, 26], photo: false }, needs: ['host', 'sections'], sizes: ['letter', 'a4'], ways: ['ltr'], pairs: PAIRS, margin: 58,
  themes: { sunset: { main: '#7a2e1d', accent: '#d4572a', sun: '#f2ae3d', paper: '#fdf4e1' }, teal: { main: '#1f4e4d', accent: '#d2562f', sun: '#efb045', paper: '#fcf5e4' }, cocoa: { main: '#4a2c1f', accent: '#bd6a2a', sun: '#e9b04f', paper: '#fbf4e6' }, berry: { main: '#6a1f3d', accent: '#d64b4b', sun: '#f4b557', paper: '#fdf3ea' } },
  scenes: { arch: { theme: 'sunset', on: [] }, morning: { theme: 'teal', on: ['breakfast', 'brunch', 'coffee', 'tea'] }, sweet: { theme: 'berry', on: ['ice cream', 'dessert', 'cake', 'bakery'] } },
  one: (d, c) => sheets(d, c),
}
