// "Small pattern": the back is a wrapping paper of their own, small drawings of what they work with, and a label in its middle. A strip of
// the same paper runs along the front. Content: families.mjs, `business`.
import { Fill, Frame, Stack } from '../../lib/flow.mjs'
import { w } from '../../lib/theme.mjs'
import { after } from '../../art/blocks.mjs'
import { brushes, draw, rect } from '../../art/bold.mjs'
import { all, leads, longest, names, offers, pattern, reach, reaches, room, say, type } from '../../art/trade.mjs'

const O = 'Outfit'
const small = { name: type(O, 500, [11.8, 13.6, 16], 1.16, { lines: 2, least: 10.8 }), role: type(O, 400, [11, 12.4, 14.4], 1.2, { lines: 2, least: 10.7 }), reach: type(O, 400, [10.9, 11.9, 13.4], 1.24, { least: 10.7 }), offer: type(O, 500, [11, 12.4, 14.4], 1.2, { least: 10.7 }), line: type(O, 400, [11.2, 13, 16], 1.24, { lines: 3, balance: true, least: 10.8 }) }
const PAIRS = {
  outfit: { head: type(O, 600, [17, 24, 34], 1.02, { lines: 2, balance: true, spacing: -0.02 }), label: type(O, 600, [15, 22, 31], 1.04, { lines: 2, balance: true, spacing: -0.015 }), ...small },
  soft: { head: type('Fraunces', 600, [16.5, 23.5, 33], 1.04, { lines: 2, balance: true, spacing: -0.02 }), label: type('Fraunces', 600, [15, 21.5, 30], 1.06, { lines: 2, balance: true, spacing: -0.015 }), ...small },
}
const strip = (d, at, step) => ({ at, kid: Fill(pattern(d, { step })) })
function sides(d) {
  const [first] = leads(d), many = reaches(d).length
  const front = [
    { name: 'strip beside', tree: Frame([strip(d, [0, 0, 24, 100], 40), { at: [30, 11, 64, 39], kid: names(d) }, { at: [30, 55, 64, 35], v: 'bottom', kid: reach(d) }]) },
    ...(many > 2 && longest(d) < 17 ? [{ name: 'strip above', tree: Frame([strip(d, [0, 0, 100, 25], 34), { at: [6, 35, 50, 54], v: 'middle', kid: names(d) }, { at: [60, 35, 34.5, 54], v: 'middle', kid: reach(d) }]) }] : []),
    { name: 'thin strip above, in one', tree: Frame([strip(d, [0, 0, 100, 13], 26), { at: [6, 21, 88, 69], v: 'middle', kid: all(d) }]) },
    { name: 'thin strip above', tree: Frame([strip(d, [0, 0, 100, 13], 26), { at: [6, 20.5, 88, 33], kid: names(d) }, { at: [6, 56, 88, 34.5], v: 'bottom', kid: reach(d) }]) },
    ...(many > 2 ? [{ name: 'thin strip above, two columns', tree: Frame([strip(d, [0, 0, 100, 13], 26), { at: [6, 20.5, 88, 36], kid: names(d) }, { at: [6, 59, 88, 31.5], v: 'bottom', kid: reach(d, { cols: 2 }) }]) }] : []),
  ]
  const own = say(d, first, 'label', { align: 'center', color: 'main', quiet: 'ink' }), more = d.line ? w('line', d.line, 'line', { align: 'center', color: 'ink', part: 'Line' }) : offers(d, { align: 'center', color: 'ink' })
  const label = ([x, y, W, H]) => ({ at: [x, y, W, H], kid: Fill((a, b, wide, tall, c) => { const p = brushes(c.color); return draw('label', 'A label', [a, b, wide, tall], rect(0, 0, wide, tall, p.fill('paper'), 7) + rect(4, 4, wide - 8, tall - 8, p.line('sun', 1.3), 4.5), c, 'Label') }) })
  const back = [[17, 24, 66, 52], [10, 14, 80, 72]].map((box, i) => ({ name: i ? 'large label' : 'label', tree: Frame([strip(d, [0, 0, 100, 100], 42), label(box), { at: [box[0] + 5, box[1] + 7, box[2] - 10, box[3] - 14], v: 'middle', kid: more ? Stack([after(own, room(5, 8, 12)), more]) : own }]) }))
  return [{ name: 'Front', ways: front }, { name: 'Back', ways: back }]
}
export default {
  id: 'business/small-pattern', family: 'business', name: 'Small pattern',
  is: 'A wrapping paper of small drawings of their work over the back, with a label, and a strip of it along the front.', good: 'a maker, a shop, a bakery, a craft, children, sweets, flowers', not: 'a law firm, a bank, an engineer',
  kinds: ['business-card'], tags: ['cheerful', 'pattern', 'shop', 'craft'], takes: { name: 44, reach: [0, 5], photo: false }, needs: [], sizes: ['business-card-us', 'business-card-eu'], ways: ['ltr'], pairs: PAIRS,
  themes: { berry: { main: '#7a2440', accent: '#e5704a', sun: '#f6c768', paper: '#fff9f1' }, night: { main: '#233a66', accent: '#e0633f', sun: '#f4c35c', paper: '#fcfaf5' }, leaf: { main: '#2d5a3c', accent: '#dd6b3f', sun: '#f2cc6b', paper: '#fbfaf1' }, cocoa: { main: '#5a3322', accent: '#c8553d', sun: '#f0c27b', paper: '#fdf7ee' } },
  scenes: { any: { theme: 'night', on: ['repair', 'bike', 'boat', 'music', 'photo', 'computer', 'tutor', 'lessons', 'cleaning'] }, sweet: { theme: 'berry', on: ['cake', 'cupcake', 'sweets', 'nails', 'hair', 'salon', 'party', 'sewing', 'flowers'] }, green: { theme: 'leaf', on: ['garden', 'plants', 'dog', 'cat', 'pets', 'farm', 'yoga'] }, warm: { theme: 'cocoa', on: ['bakery', 'baker', 'bread', 'coffee', 'cafe', 'chocolate', 'wood', 'carpenter', 'pottery'] } },
  sides, one: (d) => sides(d)[0].ways,
}
