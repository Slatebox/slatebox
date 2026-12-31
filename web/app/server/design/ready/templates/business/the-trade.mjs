// "The trade": what they do as one large drawing on a disc of light. In front it stands beside the name; the back is the drawing alone,
// as large as the card, with the name or their line. Content: families.mjs, `business`.
import { Fill, Frame, Stack } from '../../lib/flow.mjs'
import { w } from '../../lib/theme.mjs'
import { after } from '../../art/blocks.mjs'
import { all, large, leads, longest, names, offers, reach, reaches, room, say, type } from '../../art/trade.mjs'

const B = 'Bricolage Grotesque', D = 'DM Sans'
const small = { name: type(D, 600, [11.6, 13.4, 16], 1.16, { lines: 2, least: 10.8 }), role: type(D, 500, [10.8, 12.2, 14], 1.2, { lines: 2, least: 10.7 }), reach: type(D, 500, [10.75, 11.6, 13], 1.24, { least: 10.7 }), offer: type(D, 600, [10.8, 12.4, 15], 1.2, { least: 10.7 }) }
const PAIRS = {
  bricolage: { head: type(B, 700, [17, 25, 36], 1, { lines: 2, balance: true, spacing: -0.03 }), line: type(B, 500, [12, 16, 22], 1.18, { lines: 4, balance: true, spacing: -0.01 }), ...small },
  serif: { head: type('Young Serif', 400, [16, 23.5, 33], 1.04, { lines: 2, balance: true, spacing: -0.015 }), line: type('Young Serif', 400, [11.6, 15, 20], 1.2, { lines: 4, balance: true }), ...small },
}
function sides(d) {
  const [first] = leads(d), said = d.line ? w('line', d.line, 'line', { color: 'onBand', part: 'Line' }) : null, own = say(d, first, 'head', { color: 'onBand', quiet: 'onBand', lines: 3 })
  const picture = (at, o) => ({ at, kid: Fill(large(d, o)) }), many = reaches(d).length
  const front = [
    { name: 'beside', tree: Frame([picture([67, 0, 33, 100], { size: 0.84, thing: 0.66 }), { at: [6, 11, 56, 38], kid: names(d) }, { at: [6, 55, 56, 34.5], v: 'bottom', kid: reach(d) }]) },
    ...(longest(d) > 36 ? [] : [{ name: 'beside, small', tree: Frame([picture([76, 0, 24, 100], { size: 0.84, thing: 0.66 }), { at: [6, 10.5, 65.5, 38], kid: names(d) }, { at: [6, 54, 65.5, 36], v: 'bottom', kid: reach(d) }]) },
    { name: 'beside, small, in one', tree: Frame([picture([76, 0, 24, 100], { size: 0.84, thing: 0.66 }), { at: [6, 10.5, 65.5, 79.5], v: 'middle', kid: all(d) }]) }]),
    { name: 'above, in one', tree: Frame([picture([80, 0, 20, 35], { size: 0.86, thing: 0.68 }), { at: [6, 10.5, 71, 34], kid: names(d) }, { at: [6, 49, 88, 41], v: 'bottom', kid: reach(d) }]) },
    { name: 'above', tree: Frame([picture([76, 0, 24, 42], { size: 0.86, thing: 0.68 }), { at: [6, 10.5, 65.5, 38], kid: names(d) }, { at: [6, 54.5, 88, 35.5], v: 'bottom', kid: reach(d) }]) },
    ...(many > 2 ? [{ name: 'above, two columns', tree: Frame([picture([76, 0, 24, 42], { size: 0.86, thing: 0.68 }), { at: [6, 10.5, 65.5, 42], kid: names(d) }, { at: [6, 60, 88, 30], v: 'bottom', kid: reach(d, { cols: 2 }) }]) }] : []),
  ]
  const words = offers(d) ? Stack([after(own, room(7, 10, 15)), offers(d)]) : said ? Stack([said]) : own
  const back = [['back', 0.8, 0.61, 40, 0.5], ['back, wide words', 0.62, 0.48, 53, 0.64]].map(([name, size, thing, wide, from]) => ({ name, tree: Frame([picture([0, 0, 100, 100], { clear: (wide + 8) / 100, size, thing, from }), { at: [6.5, 12, wide, 76], v: 'middle', kid: words }]) }))
  return [{ name: 'Front', ways: front }, { name: 'Back', ways: back }]
}
export default {
  id: 'business/the-trade', family: 'business', name: 'The trade',
  is: 'What they do as one large drawing on a disc of color beside the name, and the same drawing filling the back.', good: 'a shop, a walker, a baker, a barber, a repair service, a teacher: work with a thing to show', not: 'a law firm, a bank',
  kinds: ['business-card'], tags: ['friendly', 'bold', 'picture', 'shop', 'service'], takes: { name: 44, reach: [0, 5], photo: false }, needs: [], sizes: ['business-card-us', 'business-card-eu'], ways: ['ltr'], pairs: PAIRS,
  themes: { pine: { main: '#1f4b3f', accent: '#d9562f', sun: '#f3c157', paper: '#fdfaf2' }, plum: { main: '#4a2545', accent: '#d8574c', sun: '#f4bd6a', paper: '#fdf8f4' }, sea: { main: '#17455c', accent: '#d9562f', sun: '#f2c879', paper: '#fbfaf5' }, brick: { main: '#7d2b1e', accent: '#2d5f5a', sun: '#f3c98b', paper: '#fdf8f0' } },
  scenes: { any: { theme: 'pine', on: ['dog', 'cat', 'pets', 'garden', 'plants', 'farm', 'trees'] }, table: { theme: 'brick', on: ['bakery', 'baker', 'bread', 'cook', 'catering', 'cafe', 'coffee', 'restaurant', 'pizza', 'carpenter', 'wood'] }, hands: { theme: 'sea', on: ['repair', 'plumber', 'electrician', 'cleaning', 'bike', 'bicycle', 'boat', 'computer', 'handyman', 'nurse', 'doctor'] }, studio: { theme: 'plum', on: ['hair', 'barber', 'salon', 'sewing', 'music', 'photo', 'photography', 'florist', 'flowers', 'nails', 'yoga'] } },
  sides, one: (d) => sides(d)[0].ways,
}
