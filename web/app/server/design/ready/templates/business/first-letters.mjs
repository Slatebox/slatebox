// "First letters": the first letters of the name, large, as the mark of the card: on a round field in front and across the whole back.
// While the name is a sample, the drawing of their trade stands there. Content: families.mjs, `business`.
import { Fill, Frame, T } from '../../lib/flow.mjs'
import { w } from '../../lib/theme.mjs'
import { brushes, circle, draw, known, rect, thingMarks } from '../../art/bold.mjs'
import { leads, letters, mosaic, names, offers, reach, say, type } from '../../art/trade.mjs'

const S = 'DM Sans', small = { name: type(S, 600, [11.4, 13.2, 15.6], 1.16, { lines: 2, least: 10.8 }), role: type(S, 400, [10.8, 12.2, 14.2], 1.22, { lines: 2, least: 10.7 }), reach: type(S, 400, [10.7, 11.5, 12.8], 1.26, { least: 10.7 }), offer: type(S, 500, [10.8, 12.2, 14.4], 1.22, { least: 10.7 }), line: type(S, 400, [11, 13, 16], 1.26, { lines: 4, balance: true, least: 10.8 }) }
const PAIRS = {
  gloock: { mark: type('Gloock', 400, [34, 50, 58], 1, { lines: 1 }), small: type('Gloock', 400, [20, 26, 32], 1, { lines: 1 }), huge: type('Gloock', 400, [60, 92, 112], 1, { lines: 1 }), head: type('Gloock', 400, [15.6, 22, 31], 1.06, { lines: 2, balance: true, least: 12 }), ...small },
  playfair: { mark: type('Playfair Display', 700, [34, 48, 56], 1, { lines: 1 }), small: type('Playfair Display', 700, [20, 26, 32], 1, { lines: 1 }), huge: type('Playfair Display', 700, [60, 92, 112], 1, { lines: 1 }), head: type('Playfair Display', 700, [15.4, 21.5, 30], 1.08, { lines: 2, balance: true, least: 12, spacing: -0.01 }), ...small },
}
/** A round field, with the drawing of the trade in it when there are no letters. */
const field = (d, own, disc) => (x, y, W, H, c) => {
  const p = brushes(c.color), r = Math.min(W, H) / 2, q = r * 1.36
  return draw('field', own ? 'A round field' : known(d.thing) ? `A ${d.thing}` : 'Quarter circles', [x, y, W, H], circle(W / 2, H / 2, r, p.fill(disc)) + (own ? '' : known(d.thing) ? thingMarks(d.thing, [W / 2 - q / 2, H / 2 - q / 2, q, q], c, { on: disc, pad: 0 }) : `<g>${mosaic(p, W / 2 - r * 0.6, H / 2 - r * 0.6, r * 1.2, r * 1.2, r * 0.6)}</g>`), c)
}
/** The thing, or a few quarter circles, where the letters would be. */
const inside = (p, d, own, x, y, q, c) => (own ? '' : known(d.thing) ? thingMarks(d.thing, [x - q / 2, y - q / 2, q, q], c, { on: 'main', pad: 0 }) : `<g>${mosaic(p, x - q * 0.42, y - q * 0.42, q * 0.84, q * 0.84, q * 0.42)}</g>`)
/** A round field that comes in from the left edge, as high as the card, with a thin ring round it. */
const rising = (d, own) => (x, y, W, H, c) => { const p = brushes(c.color); return draw('field', own ? 'A round field' : 'A round field with a drawing', [x, y, W, H], circle(W * 0.1, H / 2, H * 0.585, p.fill('sun')) + circle(W * 0.06, H / 2, H * 0.555, p.fill('main')) + inside(p, d, own, W * 0.42, H / 2, W * 0.56, c), c, 'Round field') }
const corner = (d, own) => (x, y, W, H, c) => { const p = brushes(c.color); return draw('field', 'A round corner', [x, y, W, H], circle(W, 0, H * 0.88, p.fill('sun')) + circle(W, 0, H * 0.83, p.fill('main')) + inside(p, d, own, W * 0.66, H * 0.34, H * 0.42, c), c, 'Round corner') }
/** Two large quarter circles that leave the words their room. */
const corners = (x, y, W, H, c) => { const p = brushes(c.color); return draw('corners', 'Two round corners', [x, y, W, H], rect(-1, -1, W + 2, H + 2, p.fill('main')) + circle(W, 0, H * 0.52, p.fill('accent')) + circle(0, H, H * 0.34, p.fill('sun')), c) }
function sides(d) {
  const own = letters(d), [first] = leads(d), mark = (role, color) => own && T('letters', own, role, { align: 'center', color, part: 'First letters' })
  const front = [
    { name: 'mark at the left', tree: Frame([{ at: [0, 0, 38, 100], kid: Fill(rising(d, own)) }, own && { at: [3.5, 20, 25, 60], v: 'middle', kid: mark('mark', 'onBand') }, { at: [40, 11.5, 54, 38], kid: names(d) }, { at: [40, 55, 54, 33.5], v: 'bottom', kid: reach(d) }]) },
    { name: 'mark in the corner', tree: Frame([{ at: [73, 0, 27, 52], kid: Fill(corner(d, own)) }, own && { at: [80, 7, 16, 28], v: 'middle', kid: mark('small', 'onBand') }, { at: [6, 10.5, 65, 38], kid: names(d) }, { at: [6, 54.5, 88, 35.5], v: 'bottom', kid: reach(d) }]) },
    { name: 'mark in the corner, much to say', tree: Frame([{ at: [77, 0, 23, 44], kid: Fill(corner(d, own)) }, own && { at: [83, 6, 14, 23], v: 'middle', kid: mark('small', 'onBand') }, { at: [6, 10, 69, 36], kid: names(d) }, { at: [6, 50, 88, 41], v: 'bottom', kid: reach(d) }]) },
    { name: 'mark in the corner, two columns', tree: Frame([{ at: [73, 0, 27, 52], kid: Fill(corner(d, own)) }, own && { at: [80, 7, 16, 28], v: 'middle', kid: mark('small', 'onBand') }, { at: [6, 10.5, 65, 42], kid: names(d) }, { at: [6, 60, 88, 30], v: 'bottom', kid: reach(d, { cols: 2 }) }]) },
  ]
  const more = d.line ? w('line', d.line, 'line', { color: 'onBand', part: 'Line', align: 'center' }) : offers(d, { align: 'center' }), whole = say(d, first, 'name', { align: 'center', color: 'onBand', quiet: 'onBand' })
  const under = more ?? whole, disc = own ? { at: [36, 18, 28, 37], v: 'middle', kid: mark('huge', 'onBand') } : { at: [37, 10, 26, 45.5], kid: Fill(field(d, own, 'sun')) }
  const back = [[62, 28], [54, 38]].map(([top, tall], i) => ({ name: i ? 'much under the letters' : 'letters', tree: Frame([{ at: [0, 0, 100, 100], kid: Fill(corners) }, i && own ? { ...disc, at: [37, 13, 26, 29] } : i ? { ...disc, at: [39, 8.5, 22, 38.5] } : disc, { at: [21, top, 58, tall], v: 'middle', kid: under }]) }))
  return [{ name: 'Front', ways: front }, { name: 'Back', ways: back }]
}
export default {
  id: 'business/first-letters', family: 'business', name: 'First letters',
  is: 'The first letters of the name as its mark, on a round field in front and large on the back.', good: 'one person, a studio, a family firm, a consultant, a coach, a shop with a good name', not: 'a card with no name on it',
  kinds: ['business-card'], tags: ['name', 'letters', 'elegant', 'round'], takes: { name: 44, reach: [0, 5], photo: false }, needs: [], sizes: ['business-card-us', 'business-card-eu'], ways: ['ltr'], pairs: PAIRS,
  themes: { clay: { main: '#3a2a4d', accent: '#c4573f', sun: '#efb868', paper: '#fdf9f3' }, teal: { main: '#134a4b', accent: '#c65a35', sun: '#ecc06a', paper: '#fbfaf4' }, blue: { main: '#1f3b73', accent: '#c8502f', sun: '#f0c062', paper: '#fcfbf7' }, rose: { main: '#6a2338', accent: '#b8623a', sun: '#efc27e', paper: '#fdf8f3' } },
  scenes: { any: { theme: 'clay', on: ['studio', 'coach', 'design', 'artist', 'music'] }, work: { theme: 'blue', on: ['consultant', 'agency', 'company', 'repair', 'computer', 'teacher', 'tutor', 'sales'] }, green: { theme: 'teal', on: ['garden', 'farm', 'health', 'dentist', 'nurse', 'therapist', 'cleaning', 'dog'] }, soft: { theme: 'rose', on: ['hair', 'salon', 'nails', 'wedding', 'florist', 'flowers', 'bakery', 'cake', 'restaurant'] } },
  sides, one: (d) => sides(d)[0].ways,
}
