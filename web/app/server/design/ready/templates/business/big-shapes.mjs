// "Big shapes": the name on a full field of color among three large plain shapes; every way to reach them on the quiet back.
// Content: families.mjs, `business`.
import { Fill, Frame, Stack } from '../../lib/flow.mjs'
import { w } from '../../lib/theme.mjs'
import { after } from '../../art/blocks.mjs'
import { brushes, circle, draw, known, path, r1, rect, thingMarks } from '../../art/bold.mjs'
import { leads, names, offers, reach, reaches, room, say, type } from '../../art/trade.mjs'

const J = 'Plus Jakarta Sans', small = { name: type(J, 600, [11.4, 13.2, 15.8], 1.18, { lines: 2, least: 10.8 }), role: type(J, 500, [10.7, 11.6, 12.9], 1.24, { lines: 2, least: 10.7 }), reach: type(J, 500, [10.7, 12, 14.2], 1.28, { least: 10.7 }), offer: type(J, 600, [10.8, 12, 14], 1.24, { least: 10.7 }), line: type(J, 500, [10.9, 12.4, 14.6], 1.28, { lines: 3, balance: true, least: 10.8 }) }
const PAIRS = {
  jakarta: { head: type(J, 800, [17, 25.5, 38], 1.02, { lines: 3, balance: true, spacing: -0.035 }), own: type(J, 700, [12.4, 15, 19], 1.14, { lines: 2, balance: true, spacing: -0.02 }), ...small },
  urbanist: { head: type('Urbanist', 800, [18, 27, 40], 1, { lines: 3, balance: true, spacing: -0.025 }), own: type('Urbanist', 700, [13, 15.6, 20], 1.12, { lines: 2, balance: true, spacing: -0.01 }), ...small },
}
/** A tower of three shapes, as high as the card: a half circle, a disc with their thing on it, a quarter. */
const shapes = (d, ground) => (x, y, W, H, c) => {
  const p = brushes(c.color), s = H / 2, a = `M0 ${r1(s)}A${r1(W / 2)} ${r1(W / 2)} 0 0 1 ${r1(W)} ${r1(s)}Z`, thing = known(d.thing) ? thingMarks(d.thing, [W * 0.17, s + (s - W * 0.66) / 2, W * 0.66, W * 0.66], c, { on: 'sun', pad: 0 }) : circle(W / 2, s * 1.5, W * 0.17, p.fill('main'))
  return draw('picture', known(d.thing) ? `Shapes, and a ${d.thing}` : 'Three plain shapes', [x, y, W, H], (ground ? rect(-1, -1, W + 2, H + 2, p.fill(ground)) : '') + rect(0, 0, W, s, p.fill('accent')) + path(a, p.fill('paper')) + rect(0, s, W, s + 1, p.fill('sun')) + thing, c)
}
const ground = (role) => (x, y, W, H, c) => { const p = brushes(c.color); return draw('ground', 'A field of color', [x, y, W, H], rect(-1, -1, W + 2, H + 2, p.fill(role)), c, 'Field of color') }
/** Small ones of the same shapes in a column, from the top of the card to its foot. */
const column = (x, y, W, H, c) => {
  const p = brushes(c.color), n = Math.round(H / W), s = H / n, tones = ['main', 'accent', 'sun', 'main']; let out = rect(-1, -1, W + 1, H + 2, p.fill('tint'))
  for (let i = 0; i < n; i += 1) { const Y = i * s, paint = p.fill(tones[i % 4]); out += i % 4 === 1 ? circle(W / 2, Y + s / 2, Math.min(W, s) / 2, paint) : i % 4 === 3 ? path(`M0 ${r1(Y + s)}A${r1(W / 2)} ${r1(s)} 0 0 1 ${r1(W)} ${r1(Y + s)}Z`, paint) : path(i % 4 ? `M0 ${r1(Y)}A${r1(W)} ${r1(s)} 0 0 0 ${r1(W)} ${r1(Y + s)}V${r1(Y)}Z` : `M0 ${r1(Y + s)}A${r1(W)} ${r1(s)} 0 0 1 ${r1(W)} ${r1(Y)}V${r1(Y + s)}Z`, paint) }
  return draw('column', 'A column of plain shapes', [x, y, W, H], out, c, 'Column of shapes')
}
function sides(d) {
  const [first, ...rest] = leads(d), many = reaches(d).length, tall = [0, 0, 100, 100]
  const front = [[71.4, 60], [78, 67]].map(([x, wide], i) => ({ name: i ? 'shapes, narrow' : 'shapes', tree: Frame([{ at: tall, kid: Fill(ground('main')) }, { at: [x, 0, 100 - x, 100], kid: Fill(shapes(d)) }, { at: [6.4, 12, wide, 76], v: 'middle', kid: names(d, { color: 'onBand', under: 'onBand' }) }]) }))
  // (the person, or what the front already says when there is nobody else)
  const more = d.line ? w('line', d.line, 'line', { part: 'Line', color: 'ink' }) : offers(d, { color: 'ink' }), lead = rest.includes('who') ? 'who' : first, own = say(d, lead, 'own', { color: 'main' })
  const head = Stack([after(own, more ? room(7, 9, 13) : 0), more].filter(Boolean)), bar = { at: [0, 0, 14.4, 100], kid: Fill(column) }
  const back = [
    { name: 'under each other', tree: Frame([bar, { at: [19.4, 12, 75.6, 34], kid: head }, { at: [19.4, 52, 75.6, 37], v: 'bottom', kid: many ? reach(d) : null }]) },
    { name: 'in one', tree: Frame([bar, { at: [19.4, 10.5, 75.6, 79.5], v: 'middle', kid: Stack([after(head, room(10, 14, 22)), reach(d)].filter(Boolean)) }]) },
    ...(many > 2 ? [{ name: 'under each other, two columns', tree: Frame([bar, { at: [19.4, 11, 75.6, 40], kid: head }, { at: [19.4, 58, 75.6, 31], v: 'bottom', kid: reach(d, { cols: 2 }) }]) }] : []),
  ]
  return [{ name: 'Front', ways: front }, { name: 'Back', ways: back }]
}
export default {
  id: 'business/big-shapes', family: 'business', name: 'Big shapes',
  is: 'The name on a full field of color beside large plain shapes, the contact details on a quiet back.', good: 'a young company, design, technology, events, a cafe, a gym, a maker', not: 'a law firm, a funeral home',
  kinds: ['business-card'], tags: ['modern', 'loud', 'shapes', 'color'], takes: { name: 44, reach: [0, 5], photo: false }, needs: [], sizes: ['business-card-us', 'business-card-eu'], ways: ['ltr'], pairs: PAIRS,
  themes: { ultra: { main: '#2b2f77', accent: '#e8593b', sun: '#f6bf4f', paper: '#fdfbf6' }, forest: { main: '#17493c', accent: '#e4683c', sun: '#f3c658', paper: '#fcfaf2' }, night: { main: '#1d2433', accent: '#e2563f', sun: '#f2b94b', paper: '#fcfaf6' }, grape: { main: '#4b2260', accent: '#e35c49', sun: '#f5bd59', paper: '#fdf9f4' } },
  scenes: { any: { theme: 'ultra', on: ['computer', 'software', 'bike', 'event', 'music', 'tutor'] }, green: { theme: 'forest', on: ['garden', 'dog', 'cat', 'pets', 'plants', 'cafe', 'coffee', 'farm'] }, dark: { theme: 'night', on: ['photo', 'photography', 'photographer', 'film', 'gym', 'fitness', 'barber', 'repair', 'carpenter'] }, warm: { theme: 'grape', on: ['party', 'cake', 'hair', 'dance', 'yoga', 'children', 'nails'] } },
  sides, one: (d) => sides(d)[0].ways,
}
