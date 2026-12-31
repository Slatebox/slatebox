// "Chalk cart": a blackboard in its frame, a food cart drawn in chalk over the name, the dishes in hand lettering and all prices in one
// straight column. One column for a short menu, two for a long one.
import { Pic, Row, Stack } from '../../lib/flow.mjs'
import { art, face, w } from '../../lib/theme.mjs'
import { Card, On, mix, textOf, under, until } from '../../art/bits.mjs'
import { board, brushes, cart, chalk } from '../../art/chalk.mjs'

const small = face('Patrick Hand', 400, [12.4, 15, 19], 1.2, { least: 12, balance: false }), item = face('Patrick Hand', 400, [16, 21, 29], 1.14, { least: 14 }), price = face('Patrick Hand', 400, [16, 21, 29], 1.14, { least: 14 }), big = face('Patrick Hand', 400, [22, 30, 42], 1.12, { least: 14 }), bigMore = face('Patrick Hand', 400, [16, 20, 26], 1.2, { least: 12 })
const PAIRS = {
  amatic: { head: face('Amatic SC', 700, [56, 88, 132], 0.95, { lines: 2, balance: true, give: 0.6 }), section: face('Amatic SC', 700, [29, 39, 56], 1, { balance: true }), item, price, small, big, bigMore },
  kalam: { head: face('Kalam', 700, [38, 60, 90], 1, { lines: 2, balance: true, give: 0.6 }), section: face('Kalam', 700, [19, 26, 38], 1.05, { balance: true }), item, price, small, big, bigMore },
}
const M = 74
function chalks(c) {
  const main = c.color.main, on = mix(main, '#0b100e', 0.55), ground = until(on, '#0b100e', '#ffffff', 13), white = '#f7f3e7'
  return { board: ground, chalk: white, ink: white, soft: mix(white, ground, 0.12), quiet: mix(white, ground, 0.26), dim: mix(white, ground, 0.5), dust: mix(ground, white, 0.16), line: mix(ground, white, 0.3), warm: until(c.color.sun, '#ffffff', ground, 7), fresh: until(c.color.leaf, '#ffffff', ground, 6), ember: mix(ground, c.color.accent, 0.5), wood: mix(c.color.wood, '#9a6a3c', 0.45), bark: mix(c.color.bark, '#3b2415', 0.5) }
}
function page(d, c) {
  const L = d.labels, sections = (d.sections ?? []).filter((s) => s.items?.length || textOf(s.name)), n = sections.reduce((s, x) => s + x.items.length, 0), priced = sections.some((s) => s.items.some((i) => textOf(i.price))), few = n < 7
  const wavy = (id) => Pic([9, 10, 12], (x, y, W, H, k) => { const p = brushes(k.color), long = Math.min(W * 0.42, 150 * k.u); return art(id, 'Chalk line', [x, y, long, H], [0, -2, (long * 14) / H, 14], chalk(p, ((l) => `M2 5C${l * 0.2} -1 ${l * 0.3} 9 ${l * 0.5} 4C${l * 0.7} -1 ${l * 0.8} 9 ${l - 2} 3`)((long * 14) / H), 2.8, 'warm'), 'A line of chalk', k) })
  const dish = (s, i, x, j) => { const id = `s${i + 1}_${j + 1}`, words = Stack([under(w(`${id}_name`, x.name, few ? 'big' : 'item', { part: `Dish ${i + 1}.${j + 1}`, quiet: 'quiet' }), [6, 8, 11]), w(`${id}_more`, x.more, few ? 'bigMore' : 'small', { color: 'quiet', part: `What is in dish ${i + 1}.${j + 1}` })].filter(Boolean)); return under(priced ? Row([words, w(`${id}_price`, x.price, few ? 'big' : 'price', { align: 'right', color: 'warm', quiet: 'quiet', part: `Price ${i + 1}.${j + 1}` }) ?? Stack([])], { cols: [4.4, 1], gap: 10 }) : words, c?.large && n <= 6 ? [13, 19, 38] : [11, 16, 27]) }
  const block = (s, i) => under(Stack([textOf(s.name) ? under(w(`s${i + 1}`, s.name, 'section', { color: 'warm', quiet: 'warm', part: `Section ${i + 1}` }), [7, 9, 13]) : null, textOf(s.name) ? under(wavy(`s${i + 1}_line`), [10, 14, 22]) : null, ...s.items.map((x, j) => dish(s, i, x, j))].filter(Boolean)), [20, 28, 46])
  const drawn = (h) => Pic(h, (x, y, W, H, k) => { const p = brushes(k.color), s = Math.min(H / 318, W / 620), wide = W / s; return art('picture', 'Picture', [x, y, W, H], [-wide / 2, -306, wide, 318 * Math.max(1, H / s / 318)], cart(p, d.thing ?? 'cup', Math.min(wide - 8, 860)), 'A food cart drawn in chalk', k) })
  const special = textOf(d.special) && Card(Stack([under(w('special_label', L.specials, 'section', { align: 'center', color: 'warm', part: 'Special (label)' }), [8, 10, 14]), w('special', d.special, 'item', { align: 'center', part: 'Special' })]), { id: 'special_card', part: 'Chalk box', fill: 'board', pad: [[15, 18, 26], 22], d: (a, b) => `M3 6L${a - 5} 3L${a - 3} ${b - 5}L5 ${b - 3}Z`, more: (p, a, b) => chalk(p, `M8 11C${a * 0.3} 6 ${a * 0.7} 13 ${a - 10} 9C${a - 7} ${b * 0.4} ${a - 12} ${b * 0.7} ${a - 9} ${b - 11}C${a * 0.7} ${b - 6} ${a * 0.3} ${b - 13} 10 ${b - 8}C6 ${b * 0.7} 12 ${b * 0.3} 8 11Z`, 3, 'warm') + chalk(p, `M1 3L${a - 2} 1L${a - 1} ${b - 2}L2 ${b - 1}Z`, 1.8, 'dim'), says: 'A box drawn in chalk' })
  const foot = Stack([d.notes && under(w('notes', d.notes, 'small', { align: 'center', color: 'quiet', part: 'Notes' }), [9, 12, 16]), w('reach', d.reach, 'item', { align: 'center', color: 'warm', quiet: 'quiet', part: 'How to reach us' })].filter(Boolean))
  const top = (h) => [under(drawn(h), [16, 22, 34]), under(w('host', d.host, 'head', { align: 'center', quiet: 'chalk', part: 'Name' }), [12, 17, 24]), under(w('line', d.line, d.oneprice ? 'whole' : 'item', { align: 'center', color: d.oneprice ? 'warm' : 'quiet', part: 'Line' }), [20, 28, 40])]
  const split = () => { let best = null; for (let k = 1; k < sections.length; k++) { const count = (list) => list.reduce((s, x) => s + x.items.reduce((a, i) => a + 1 + (textOf(i.more) ? 0.7 : 0), 0) + 1.8, 0), off = Math.abs(count(sections.slice(0, k)) - count(sections.slice(k))); if (!best || off < best.off) best = { off, k } } return best?.k }
  const all = (name, h, body) => ({ name, tree: On((x, y, W, H, k) => art('board', 'Blackboard', [x, y, W, H], [0, 0, W, H], board(brushes(k.color), W, H, 34 * k.u), 'A blackboard in a wooden frame', k), Stack([Stack([...top(h), under(Stack([body], { pad: [[4, 10, 18], 0] }), [14, 20, 34]), special ? under(special, [18, 24, 38]) : null, foot].filter(Boolean), { pad: [58, M] })], { fills: true }), chalks(c)) })
  const out = [], half = (d.oneprice || c?.large) && n <= 6 ? null : split()
  for (const [i, h] of (c?.large ? [n > 4 ? [120, 160, 200] : [170, 220, 270]] : d.oneprice ? [[130, 175, 240], [80, 120, 170]] : [[210, 260, 336], [130, 190, 250]]).entries()) {
    const thin = Stack([Stack(sections.map(block))], { pad: [0, n < 9 && !c?.large ? 70 : 24] })
    out.push(all(`${i} one column`, h, thin))
    if (half) out.push(all(`${i} two columns`, h, Row([Stack(sections.slice(0, half).map(block)), Stack(sections.slice(half).map((s, j) => block(s, half + j)))], { gap: 44 })))
  }
  return n > 9 && half ? [...out.filter((o) => o.name.includes('two')), ...out.filter((o) => o.name.includes('one'))] : out
}
export default {
  id: 'list/chalk-cart', family: 'list', name: 'Chalk cart',
  is: 'A blackboard with a food cart drawn in chalk, hand lettering and prices in one straight column.', good: 'a food truck, a cafe, a daily menu, a kiosk, a school fair', not: 'a formal dinner, a price list of a law or tax office, more than 24 dishes',
  kinds: ['menu', 'specials-board', 'drinks-menu', 'price-list'], tags: ['food', 'handmade', 'daily'],
  takes: { sections: [1, 5], items: [2, 24], photo: false }, needs: ['host'], sizes: ['letter', 'a4', 'poster'], ways: ['ltr'],
  pairs: PAIRS, themes: { slate: { main: '#2b3a36', accent: '#c8553d', sun: '#f6c85f', paper: '#fbf6e9' }, night: { main: '#28324a', accent: '#c65b7c', sun: '#ffd166', paper: '#fbf6ec' }, bottle: { main: '#1f3d33', accent: '#d0743c', sun: '#f3d27a', paper: '#fbf7ea' } },
  one: page,
}
