// "Own lines": much paper, a name set with care in the middle, one short line in color. The back is a land of fine lines drawn from the
// letters of the name, so no two people have the same. Content: families.mjs, `business`.
import { Fill, Frame, Stack } from '../../lib/flow.mjs'
import { w } from '../../lib/theme.mjs'
import { after } from '../../art/blocks.mjs'
import { linesOf, seedOf } from '../../art/contours.mjs'
import { brushes, draw, path, r1 } from '../../art/bold.mjs'
import { all, leads, names, offers, reach, reaches, room, say, type } from '../../art/trade.mjs'

const F = 'Libre Franklin', small = { reach: type(F, 400, [10.7, 11.3, 12.6], 1.28, { least: 10.7 }), offer: type(F, 500, [10.7, 11.8, 13.6], 1.26, { least: 10.7 }) }
const PAIRS = {
  garamond: { head: type('Cormorant Garamond', 600, [19, 28, 39], 1, { lines: 2, balance: true, spacing: -0.01 }), name: type('Cormorant Garamond', 600, [13.4, 16, 20], 1.08, { lines: 2, least: 12.4 }), role: type('Cormorant Garamond', 500, [13, 15, 18], 1.1, { lines: 2, italic: true, least: 12.4 }), line: type('Cormorant Garamond', 500, [15, 19, 26], 1.14, { lines: 4, italic: true, balance: true }), ...small },
  newsreader: { head: type('Newsreader', 500, [17, 25, 35], 1.03, { lines: 2, balance: true, spacing: -0.02 }), name: type('Newsreader', 500, [12, 14.4, 18], 1.12, { lines: 2, least: 11.4 }), role: type('Newsreader', 400, [11.8, 13.6, 16.4], 1.14, { lines: 2, italic: true, least: 11.4 }), line: type('Newsreader', 400, [13.4, 17, 23], 1.2, { lines: 4, italic: true, balance: true }), ...small },
}
/** A short line that swells in its middle, as a pen makes it. */
const stroke = (x, y, W, H, c) => { const p = brushes(c.color), m = H / 2; return draw('stroke', 'A short line', [x, y, W, H], path(`M0 ${r1(m)}Q${r1(W / 2)} ${r1(m - 1.5)} ${r1(W)} ${r1(m)}Q${r1(W / 2)} ${r1(m + 1.5)} 0 ${r1(m)}Z`, p.fill('accent')), c, 'Line') }
/** A thin line round the whole card, an eighth of an inch from its edge. */
const frame = (x, y, W, H, c) => { const p = brushes(c.color), m = 11; return draw('frame', 'A thin frame', [x, y, W, H], `<rect x="${m}" y="${m}" width="${r1(W - 2 * m)}" height="${r1(H - 2 * m)}" ${p.line('sun', 0.9)}/>`, c, 'Frame') }
const post = (x, y, W, H, c) => draw('stroke', 'A line', [x, y, W, H], `<rect width="${r1(W)}" height="${r1(H)}" ${brushes(c.color).fill('accent')}/>`, c, 'Line')
/** The lines are drawn for a page of 1,680, and set small. calm: where the words stand they are only a breath. */
const land = (seed, calm) => (x, y, W, H, c) => ({ ...linesOf('contour', seed, { calm })(x, y, W * 4.2, H * 4.2, c), x, y, w: W, h: H })
function sides(d) {
  const keys = leads(d), [first] = keys, seed = seedOf(keys.map((key) => d[key]?.text ?? d[key]).join(' ')), many = reaches(d).length, line = d.line ? w('line', d.line, 'line', { color: 'onBand', part: 'Line' }) : null
  const middle = { align: 'center' }, edge = { at: [0, 0, 100, 100], kid: Fill(frame) }
  const front = [
    many ? { name: 'centered', tree: Frame([edge, { at: [9, 14, 82, 35], v: 'middle', kid: names(d, middle) }, { at: [41, 53, 18, 4], kid: Fill(stroke) }, { at: [9, 60.5, 82, 26], v: 'middle', kid: reach(d, middle) }]) } : { name: 'the name alone', tree: Frame([edge, { at: [9, 18, 82, 48], v: 'middle', most: 0.8, kid: names(d, middle) }, { at: [41, 72, 18, 4], kid: Fill(stroke) }]) },
    { name: 'centered, in one', tree: Frame([edge, { at: [9, 14, 82, 72], v: 'middle', kid: all(d, middle) }]) },
    { name: 'left, in one', tree: Frame([{ at: [2.6, 11, 0.9, 78], kid: Fill(post) }, { at: [6.5, 10.5, 87, 79.5], v: 'middle', kid: all(d) }]) },
  ]
  const own = say(d, first, 'head', { color: 'onBand', quiet: 'onBand' }), more = line ?? offers(d)
  const back = [42, 58].map((wide) => ({ name: `lines, ${wide}`, tree: Frame([{ at: [0, 0, 100, 100], kid: Fill(land(seed, (wide + 13) / 100)) }, { at: [7, 12, wide - 2, 76], v: 'middle', kid: more ? Stack([after(own, room(7, 10, 15)), more]) : own }]) }))
  return [{ name: 'Front', ways: front }, { name: 'Back', ways: back }]
}
export default {
  id: 'business/own-lines', family: 'business', name: 'Own lines',
  is: 'Much paper and a name set with care; the back is a land of fine lines drawn from the letters of that name.', good: 'a lawyer, a doctor, a consultant, an architect, a therapist, a writer, a professor', not: 'children, a loud shop',
  kinds: ['business-card'], tags: ['quiet', 'elegant', 'professional', 'paper'], takes: { name: 44, reach: [0, 5], photo: false }, needs: [], sizes: ['business-card-us', 'business-card-eu'], ways: ['ltr'], pairs: PAIRS,
  themes: { ink: { main: '#1d3246', accent: '#b0693a', sun: '#e2bf86', paper: '#fcfaf5' }, moss: { main: '#2c4236', accent: '#a8683a', sun: '#dfc48c', paper: '#fbfaf3' }, wine: { main: '#4d1f2b', accent: '#a9743b', sun: '#e6c08d', paper: '#fdf9f4' }, slate: { main: '#32363c', accent: '#9a5a3c', sun: '#dcc6a0', paper: '#fbfaf7' } },
  scenes: { any: { theme: 'ink', on: ['law', 'lawyer', 'attorney', 'notary', 'consultant', 'tax', 'bank', 'insurance'] }, calm: { theme: 'moss', on: ['therapist', 'therapy', 'yoga', 'massage', 'garden', 'landscape', 'midwife'] }, warm: { theme: 'wine', on: ['wine', 'music', 'writer', 'author', 'hotel', 'wedding', 'singer'] }, plain: { theme: 'slate', on: ['architect', 'engineer', 'photographer', 'design', 'designer', 'professor'] } },
  sides, one: (d) => sides(d)[0].ways,
}
