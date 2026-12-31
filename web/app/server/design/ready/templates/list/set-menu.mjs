// "Set menu": the courses down the middle of a quiet page, fruit, leaves and blossom growing in from the corners. For a dinner everybody
// shares: no prices needed (one for all of it may stand in the notes or behind a dish).
import { Pic, Row, Stack } from '../../lib/flow.mjs'
import { art, face, w } from '../../lib/theme.mjs'
import { On, mix, textOf, under, until } from '../../art/bits.mjs'
import { border, brushes, circle, group, leaf, path } from '../../art/orchard.mjs'

const sans = (sizes, o) => face('Instrument Sans', 500, sizes, 1.36, { balance: true, ...o })
const PAIRS = {
  instrument: { head: face('Instrument Serif', 400, [42, 66, 104], 0.98, { balance: true, lines: 3, give: 0.6, spacing: -0.015 }), dish: face('Instrument Serif', 400, [20, 27, 38], 1.12, { balance: true, least: 17 }), price: face('Instrument Serif', 400, [17, 23, 32.3], 1.12, { least: 14.4, keep: true }), course: face('Instrument Sans', 700, [11.4, 12.4, 14.5], 1.3, { caps: true, spacing: 0.18, least: 10.8 }), line: sans([14, 16, 20]), small: sans([12, 13.4, 16.5], { least: 11 }) },
  cormorant: { head: face('Cormorant Garamond', 600, [44, 70, 110], 1, { balance: true, lines: 3, give: 0.6 }), dish: face('Cormorant Garamond', 700, [21, 28, 39], 1.14, { balance: true, least: 18 }), price: face('Cormorant Garamond', 700, [17.9, 23.8, 33.2], 1.14, { least: 15.3, keep: true }), course: face('Instrument Sans', 700, [11.4, 12.4, 14.5], 1.3, { caps: true, spacing: 0.18, least: 10.8 }), line: sans([14, 16, 20]), small: sans([12, 13.4, 16.5], { least: 11 }) },
}
const tones = (c) => ({ fern: mix(c.color.leaf, c.color.sun, 0.36), pale: mix(c.color.leaf, c.color.paper, 0.42), vein: mix(c.color.leaf, c.color.deep, 0.5), petal: '#ffffff', blush: mix(c.color.accent, c.color.paper, 0.4), fruit: c.color.accent, fruit2: mix(c.color.accent, '#4a1420', 0.45), olive: mix(c.color.leaf, c.color.main, 0.5), title: until(c.color.main, c.color.ink, c.color.paper, 6) })
const SCENES = { citrus: { fruit: 'lemon', theme: 'grove' }, orchard: { fruit: 'orange', theme: 'sea' }, winter: { fruit: 'pomegranate', theme: 'winter' }, olive: { fruit: 'olive', theme: 'grove' }, fig: { fruit: 'fig', theme: 'fig' } }
function page(d, c) {
  const L = d.labels, C = (id, v, role, o) => w(id, v, role, { align: 'center', ...o }), sections = (d.sections ?? []).filter((s) => s.items?.length), n = sections.reduce((s, x) => s + x.items.length, 0), pad = n > 9 ? 176 : 164
  const sprig = (h) => Pic(h, (x, y, W, H, k) => { const p = brushes(k.color); return art('sprig', 'Twig', [x, y, W, H], [-100, -17, 200, 34], [-1, 1].map((s) => path(`M${s * 12} 0H${s * 92}`, p.line('wood', 1.6)) + group(leaf(p, 30, 8), `translate(${s * 14} 0) rotate(${s > 0 ? -26 : 206})`) + group(leaf(p, 30, 8, 'fern', 'pale'), `translate(${s * 14} 0) rotate(${s > 0 ? 26 : 154})`)).join('') + circle(0, 0, 6, p.fill('fruit')), 'A twig with leaves', k) })
  // (what a dish costs is read as easily as its name: under it with air between, and across from it where there are many)
  const priced = sections.some((s) => s.items.some((x) => textOf(x.price))), across = priced && n > 4
  const dish = (s, i, x, j) => {
    const id = `s${i + 1}_${j + 1}`, side = across ? { align: 'left' } : {}, name = C(`${id}_name`, x.name, 'dish', { part: `Dish ${i + 1}.${j + 1}`, ...side }), more = textOf(x.more) && C(`${id}_more`, x.more, 'small', { color: 'soft', part: `What is in dish ${i + 1}.${j + 1}`, ...side }), price = textOf(x.price) && C(`${id}_price`, x.price, 'price', { color: 'accentWord', part: `Price of dish ${i + 1}.${j + 1}`, ...(across && { align: 'right' }) })
    const words = Stack([more ? under(name, [5, 7, 11]) : name, more].filter(Boolean))
    return under(across ? (price ? Row([words, price], { cols: [4, 1.2], gap: 12 }) : words) : price ? Stack([under(words, [10, 14, 21]), price]) : words, across || !price ? (c?.large && across ? [11, 17, 36] : [9, 13, 20]) : [22, 30, 44])
  }
  const block = (s, i) => under(Stack([textOf(s.name) ? under(C(`s${i + 1}`, s.name, 'course', { color: 'accentWord', part: `Course ${i + 1}`, ...(across && { align: 'left' }) }), [7, 9, 13]) : null, ...s.items.map((x, j) => dish(s, i, x, j))].filter(Boolean)), [17, 26, 44])
  const words = (h) => Stack([under(C('host', d.host, 'head', { color: 'title', part: 'Name' }), [21, 29, 42]), under(C('line', d.line, d.oneprice ? 'whole' : 'line', { color: d.oneprice ? 'accentWord' : 'soft', part: 'Line' }), [12, 18, 28]), under(sprig(h), [16, 24, 40]), ...sections.map(block), d.special ? under(Stack([under(C('special_label', L.specials, 'course', { color: 'accentWord', part: 'Special (label)' }), [7, 9, 13]), C('special', d.special, 'dish', { part: 'Special' })]), [15, 22, 34]) : null, under(C('notes', d.notes, 'small', { color: 'soft', part: 'Notes' }), [8, 11, 16]), C('reach', d.reach, 'small', { color: 'accentWord', part: 'How to reach us' })].filter(Boolean), { pad: [[74, 104, 150], pad], middle: true })
  return [0, 1].map((i) => ({ name: `page ${i}`, tree: On((x, y, W, H, k) => art('border', 'Fruit and leaves', [x, y, W, H], [0, 0, W, H], border(brushes(k.color), W, H, SCENES[d.scene]?.fruit ?? 'lemon'), 'Branches with fruit, leaves and blossom around the page', k), words(i ? 18 : 30), tones(c)) }))
}
export default {
  id: 'list/set-menu', family: 'list', name: 'Set menu',
  is: 'Courses down the middle, fruit, leaves and blossom growing in from the corners.', good: 'a wedding menu, a holiday or tasting dinner, a supper club, a brunch', not: 'a long price list, fast food, a menu with more than 14 dishes',
  kinds: ['menu'], tags: ['food', 'botanical', 'elegant', 'wedding'], scenes: SCENES,
  takes: { sections: [1, 6], items: [2, 14], photo: false }, needs: ['host'], sizes: ['letter', 'a4', 'half'], ways: ['ltr'],
  pairs: PAIRS, themes: { grove: { main: '#23483a', accent: '#d9733a', sun: '#f3c33c', paper: '#fdfaf1' }, winter: { main: '#5a1f2e', accent: '#b52f3c', sun: '#e8b552', paper: '#fcf7f0' }, fig: { main: '#3e2c4e', accent: '#7a3f6d', sun: '#e9bd5b', paper: '#fbf7f3' }, sea: { main: '#1f4c5e', accent: '#e07a4a', sun: '#f4cc4c', paper: '#f7faf6' } },
  one: page,
}
