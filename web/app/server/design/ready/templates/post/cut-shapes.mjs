// "Cut shapes": one large thing cut out of paper (a sun, a mug, a loaf, a house …) with the headline inside it, on hills of paper that
// carry the rest. Laid out on its own for an upright post, a square and a story.
import { Fill, Frame, Row, Stack } from '../../lib/flow.mjs'
import { face, w } from '../../lib/theme.mjs'
import { Card, behindWords, mix, rounded, scene, textOf, under, withColors } from '../../art/bits.mjs'
import { SHAPES, around, brushes, group } from '../../art/shapes.mjs'

const label = face('Nunito', 800, [12, 13.4, 16.5], 1.2, { caps: true, spacing: 0.07 }), small = face('Nunito', 800, [15, 21, 32], 1.25, { balance: true }), line = face('Nunito', 800, [14, 19, 27], 1.22, { balance: true, lines: 2 })
const PAIRS = {
  bricolage: { head: face('Bricolage Grotesque', 800, [20, 46, 110], 0.96, { balance: true, lines: 5, spacing: -0.035, give: 0.7 }), line, label, small },
  lilita: { head: face('Lilita One', 400, [21, 48, 116], 0.98, { balance: true, lines: 5, give: 0.7 }), line, label, small },
}
// (the air behind the shape: cool behind warm houses, books and bags, rosy behind hearts and flowers, sunny behind the rest)
const air = ({ color }, name) => (['house', 'book', 'bag', 'bauble'].includes(name) ? { sky: mix(mix(color.main, '#4fa3d8', 0.4), color.paper, 0.6), glow: mix(mix(color.main, '#4fa3d8', 0.4), color.paper, 0.76) } : ['heart', 'bloom'].includes(name) ? { sky: mix(color.accent, color.paper, 0.68), glow: mix(color.accent, color.paper, 0.82) } : { sky: mix(color.sun, color.paper, 0.62), glow: mix(color.sun, color.paper, 0.36) })
/** One very long word in the middle of a shape: a line there may be wider than a block of them. */
const widened = ([x, y, a, b]) => [x - a * 0.13, y, a * 1.26, b]
function page(d, c) {
  const W = c.page.width, H = c.page.height, ratio = H / W, story = ratio > 1.6, square = ratio < 1.1, name = d.scene, shape = SHAPES[name], facts = (d.facts ?? []).slice(0, 3), wordy = facts.length > 2 && facts.some((f) => textOf(f.value).length > 24 || /\S{14}/.test(textOf(f.value))), host = textOf(d.host), act = textOf(d.act)
  const more = (textOf(d.line) ? (square ? 6.4 : 5.6) : 0) + (facts.length ? (square ? 12.4 : 10.4) + (facts.length > 2 && wordy ? (square ? 7 : 5) : 0) : 0) + (act ? (square ? 8 : 6.6) : 0), end = story ? 13 : 3.4, ground = Math.max(square ? 15 : 13, more + (host ? 5 : 1) + end + (square ? 5 : 4.4))
  const room = 100 - ground, k = Math.min(W * 0.94, ((room + (story ? -14 : square ? 5 : 3)) / 100) * H) / 1000, cx = W / 2, cy = story ? H * (0.09 + (room - 10) / 200) : (H * room) / 200 + (square ? 6 : 12) * (W / 1080) + (shape.stem ? -10 : 0), at = (x, y, ww, hh) => [((cx + x * k) / W) * 100, ((cy + y * k) / H) * 100, ((ww * k) / W) * 100, ((hh * k) / H) * 100]
  const strong = behindWords(c, 'accent', 4.8), cc = { thing: strong.fill, thing2: mix(strong.fill, c.color.ink, 0.28), word: strong.word, warm: c.color.sun, ...air(c, name), mid: mix(c.color.main, c.color.sun, 0.42), leaf: c.color.leaf, fern: mix(c.color.leaf, c.color.sun, 0.42), crumb: mix(strong.fill, c.color.sun, 0.62), lit: mix(c.color.sun, c.color.paper, 0.4) }
  const T = (id, v, role, o) => w(id, v, role, { align: 'center', color: 'onBand', quiet: 'onBandQuiet', ...o }), pill = behindWords(c, 'sun')
  const cells = facts.map((f, i) => Stack([under(T(`fact${i + 1}_label`, f.label, 'label', { color: 'sunWord', part: `${textOf(f.label)} (label)`, lines: 1 }), [6, 7, 9]), T(`fact${i + 1}`, f.value, 'small', { part: textOf(f.label) || `Fact ${i + 1}` })].filter(Boolean)))
  const below = Stack([
    under(T('line', d.line, 'line', { part: 'Line' }), [9, 12, 16]), cells.length ? under(wordy ? Stack(facts.map((f, i) => under(!textOf(f.label) ? T(`fact${i + 1}`, f.value, 'small', { part: `Fact ${i + 1}` }) : Row([T(`fact${i + 1}_label`, f.label, 'label', { color: 'sunWord', align: 'left', part: `${textOf(f.label)} (label)` }), T(`fact${i + 1}`, f.value, 'small', { align: 'right', part: textOf(f.label) || `Fact ${i + 1}` })], { cols: [1, 3.4], gap: 12 }), [6, 8, 11]))) : Row(cells, { gap: 14 }), [9, 12, 16]) : null,
    act ? under(Card(w('act', d.act, 'line', { align: 'center', color: pill.word, part: 'What to do' }), { id: 'act_card', part: 'Button', fill: pill.fill, pad: [[7, 8, 10], 16], hug: () => W * 0.62, d: (a, b) => rounded(a, b, b / 2), says: 'A bright band for what to do' }), [9, 12, 16]) : null,
    T('host', d.host, 'label', { part: 'Who it is from', lines: 1 }),
  ].filter(Boolean))
  return [{ name: `${name}, ${story ? 'story' : square ? 'square' : 'post'}`, tree: Frame([
    { at: [0, 0, 100, 100], kid: Fill((x, y, w2, h2, k0) => { const kk = withColors(k0, cc), p = brushes(kk.color), { back, front } = around(p, W, H, (ground / 100) * H, name); return scene('picture', [x, y, w2, h2], [0, 0, W, H], back + group(shape.draw(p), `translate(${cx.toFixed(1)} ${cy.toFixed(1)}) scale(${k.toFixed(4)})`) + front, shape.says, kk) }) },
    { at: at(...(textOf(d.title).split(/\s+/).some((word) => word.length > 22) ? widened(shape.say) : shape.say)), v: 'middle', kid: w('title', d.title, 'head', { align: 'center', color: strong.word, part: 'Headline' }) },
    { at: [9, room + (square ? 4.6 : 3.8), 82, ground - end - (square ? 4.6 : 3.8)], v: 'middle', kid: below },
  ]) }]
}
export default {
  id: 'post/cut-shapes', family: 'post', name: 'Cut shapes',
  is: 'One large thing cut out of paper (sun, mug, loaf, house, heart, flower, bag, book, pumpkin) with the headline inside it.', good: 'news of a shop, a thank-you, an opening, a season, a class; short headlines', not: 'a sad message, a headline over 8 words, a company report',
  kinds: ['social-post', 'social-story', 'event-post', 'sale-post', 'holiday-post', 'quote-post'], tags: ['cheerful', 'warm', 'handmade'],
  takes: { title: 56, line: 90, facts: [0, 3], photo: false }, needs: ['title'], sizes: ['post', 'square', 'story'], ways: ['ltr'], pxUnit: (page) => page.width / 470,
  pairs: PAIRS, themes: {
    meadow: { main: '#2c6650', accent: '#d5472a', sun: '#f7c145', paper: '#fff8ea' }, pool: { main: '#17607c', accent: '#d8433a', sun: '#ffcb47', paper: '#fffaf0' }, orchard: { main: '#3d6b35', accent: '#c23b22', sun: '#f6b73c', paper: '#fff7e6' }, plum: { main: '#5a2d62', accent: '#c93a5b', sun: '#f8c04e', paper: '#fff7ef' }, bakery: { main: '#6b3a24', accent: '#b4571f', sun: '#f5c46a', paper: '#fff6e6' }, winter: { main: '#1f4d6b', accent: '#b8323a', sun: '#f4c95d', paper: '#fafcff' } },
  // (the thing is the whole page, so it is one their words name)
  scenes: { sun: { theme: 'pool', shows: ['a sun'], on: ['summer', 'morning', 'sunny', 'good news'] }, mug: { theme: 'pool', shows: ['a cup'], on: ['coffee', 'cafe', 'tea', 'soup', 'breakfast'] }, loaf: { theme: 'bakery', shows: ['bread'], on: ['bread', 'bakery', 'bake', 'concha', 'panadería'] }, house: { theme: 'meadow', shows: ['a house'], on: ['house', 'home', 'open house', 'moving', 'neighbor', 'real estate'] }, heart: { theme: 'plum', shows: ['a heart'], on: ['thank', 'love', 'valentine', 'donate', 'volunteer', 'care'] }, bloom: { theme: 'plum', shows: ['a flower'], on: ['flower', 'spring', 'garden', 'mother'] }, bag: { theme: 'meadow', shows: ['a shop'], on: ['sale', 'shop', 'offer', 'store', 'new in'] }, book: { theme: 'winter', shows: ['a book'], on: ['book', 'library', 'reading', 'school', 'class'] }, pumpkin: { theme: 'orchard', shows: ['a pumpkin'], on: ['fall', 'autumn', 'harvest', 'pumpkin', 'october', 'halloween', 'thanksgiving'] }, bauble: { theme: 'winter', shows: ['christmas'], on: ['christmas', 'navidad', 'natal', 'noël', 'weihnachten'] } },
  one: page,
}
