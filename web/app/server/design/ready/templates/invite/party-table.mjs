// "Party table": the table from above, a checked cloth with cake, cups and sweets round the edge, the words on a paper doily in the
// middle. For children and loud birthdays; what they love lies on a plate.
import { Fill, Frame, Stack } from '../../lib/flow.mjs'
import { face, w } from '../../lib/theme.mjs'
import { Card, behindWords, joined, mix, rounded, scene, textOf, under as after, withColors } from '../../art/bits.mjs'
import { ON_TABLE as T, brushes, cloth, confetti, doily, group, served } from '../../art/table.mjs'

const label = face('Rubik', 600, [10.8, 14, 21], 1.25, { caps: true, spacing: 0.06, least: 10.7, balance: true }), small = face('Rubik', 500, [11.4, 16.5, 26], 1.26, { least: 10.8, balance: true })
const PAIRS = {
  fredoka: { head: face('Fredoka One', 400, [23, 60, 150], 1.03, { balance: true, lines: 4, give: 0.7 }), who: face('Fredoka One', 400, [16, 30, 52], 1.1, { balance: true, lines: 2 }), big: face('Fredoka One', 400, [15, 26, 44], 1.15, { balance: true, lines: 2 }), label, small },
  grandstander: { head: face('Grandstander', 800, [25, 66, 160], 0.92, { balance: true, lines: 4, give: 0.7, spacing: -0.01 }), who: face('Grandstander', 700, [17, 32, 54], 1.05, { balance: true, lines: 2 }), big: face('Grandstander', 800, [16, 27, 46], 1.1, { balance: true, lines: 2 }), label, small },
}
/** The things round the edge, each: name, where (hundredths), how large (its 100 in hundredths of the width), turn, colors. */
const ROUND = {
  tall: [['cake', 13, 8.5, 34, -10], ['cup', 47, 4.5, 30, 20], ['gift', 86, 8, 32, 14, 'mint'], ['fork', 71, 8, 25, 14], ['donut', 4, 32, 32, 0, 'blush'], ['sweets', 95, 25, 22, 40, 'accent'], ['cupcake', 97, 41, 32, 0, 'mint'], ['cookie', 3, 48, 30, 10], ['cookie', 9, 54.5, 26, 80], ['hat', 95, 60, 26, 24], ['lemon', 4, 67, 26, 0], ['served', 13, 92, 34, 0], ['fork', 37, 94.5, 24, 78], ['cup', 58, 97, 32, 190, 'main', 'blush'], ['slice', 87, 92, 33, 10], ['sweets', 96, 76, 20, -30, 'main']],
  square: [['cake', 7, 11, 28, -10], ['cup', 31, 4, 24, 20], ['donut', 50, 3, 24, 0, 'blush'], ['gift', 90, 12, 26, 14, 'mint'], ['fork', 71, 5, 20, 84], ['cookie', 3, 42, 26, 10], ['cookie', 9, 51, 22, 80], ['sweets', 97, 34, 18, 40, 'accent'], ['hat', 96, 56, 22, 24], ['served', 10, 87, 30, 0], ['fork', 30, 96, 20, 80], ['cup', 50, 98, 26, 190, 'main', 'blush'], ['cupcake', 70, 97, 26, 0, 'mint'], ['slice', 91, 87, 28, 10], ['lemon', 3, 66, 20, 0]],
}
// (what the child loves, large on a plate of its own under the words; a cake or a gift is on this table anyway)
const COMMON = new Set(['cake', 'cupcake', 'balloon', 'balloons', 'gift', 'crown', 'partyhat', 'confetti', 'star']), LARGE = {
  tall: [['cake', 11, 6, 32, -10], ['cup', 46, 2.5, 28, 20], ['gift', 88, 6, 30, 14, 'mint'], ['fork', 71, 5, 22, 14], ['donut', 3, 27, 30, 0, 'blush'], ['sweets', 96, 22, 20, 40, 'accent'], ['cupcake', 98, 37, 30, 0, 'mint'], ['cookie', 2, 43, 28, 10], ['cookie', 8, 49.5, 24, 80], ['hat', 95, 56, 26, 24], ['lemon', 4, 62, 24, 0], ['cup', 7, 93, 30, 200, 'main', 'blush'], ['fork', 19, 80, 24, 6], ['slice', 91, 93, 30, 10], ['sweets', 91, 77, 20, -30, 'main'], ['served', 50, 85, 56, 0, 0.62]],
}
const table = (d, mid, big = false) => Fill((x, y, W, H, c) => {
  const cc = withColors(c, { cloth: mix(c.color.main, c.color.paper, 0.72), check: mix(c.color.main, c.color.paper, 0.36), blush: mix(c.color.accent, c.color.paper, 0.62), mint: mix(c.color.main, c.color.sun, 0.42) }), p = brushes(cc.color), tokens = {}, [mx, my, mw, mh] = [mid[0] * W / 100, mid[1] * H / 100, mid[2] * W / 100, mid[3] * H / 100]
  const list = big ? LARGE.tall : H / W > 1.15 ? ROUND.tall : ROUND.square, squeeze = H / W > 1.6 ? 0.92 : 1
  const round = list.map(([name, px, py, size, turn, ...more]) => { let marks; if (name === 'served') { const [m, own] = served(p, cc, d.thing ?? 'crown', 50, more[0]); marks = m; Object.assign(tokens, own); turn = 0 } else marks = T[name](p, ...more); return group(marks, `translate(${((px * W) / 100).toFixed(1)} ${((py * H) / 100).toFixed(1)}) rotate(${turn}) scale(${((size * W * squeeze) / 10000).toFixed(3)})`) }).join('')
  const s = W / 480, near = (a, b) => a > mx - 12 * s && a < mx + mw + 12 * s && b > my - 12 * s && b < my + mh + 12 * s
  return scene('picture', [x, y, W, H], [0, 0, W, H], cloth(p, W, H, W / 24) + confetti(p, W, H, Math.round((90 * H) / W), 3, near) + doily(p, mx + mw / 2, my + mh / 2, mw, mh, 9) + round, 'A party table from above: cake, cups, a gift and sweets on a checked cloth', cc, tokens)
})
function words(d, c) {
  const twice = textOf(d.title).toLowerCase().includes(textOf(d.who).toLowerCase()), when = joined([d.day, d.time]), hot = 'accentWord', { fill, word: on } = behindWords(c, 'accent')
  const part = (id, v, role, o) => w(id, v, role, { align: 'center', quiet: 'soft', ...o })
  return Stack([
    after(part('lead', d.lead, 'label', { color: hot, part: 'Above the title' }), [8, 18, 32]), after(part('title', d.title, 'head', { color: 'main', part: 'Title' }), [8, 18, 32]), after(twice ? null : part('who', d.who, 'who', { color: hot, part: 'Who' }), [8, 18, 32]),
    after(part('line', d.line, 'small', { part: 'Line' }), [8, 22, 40]),
    when && after(Card(part('day', when, 'big', { color: on, quiet: on, part: 'Day and time' }), { id: 'day_card', part: 'Day card', fill, pad: [[7, 12, 18], 14], d: (W, H) => rounded(W, H, H * 0.28), says: 'A bright band for the day' }), [8, 22, 38]),
    after(part('place', d.place, 'big', { part: 'Place' }), [6, 11, 18]), after(part('address', d.address, 'small', { color: 'soft', part: 'Address' }), [8, 22, 38]),
    ...(d.notes ?? []).slice(0, 3).map((n, i) => after(part(`note${i + 1}`, n.text ?? n, 'small', { color: 'soft', part: `Note ${i + 1}` }), [6, 12, 16])),
    part('rsvp', d.rsvp, 'small', { color: hot, part: 'RSVP' }),
  ].filter(Boolean))
}
function page(d, c) {
  const ratio = c.page.height / c.page.width, mid = ratio > 1.6 ? [14, 21, 72, 58] : ratio > 1.32 ? [14, 17, 72, 66] : ratio > 1.15 ? [15, 17, 70, 66] : [15, 12.5, 70, 75], side = ratio > 1.15 ? 6 : 8 // (wide: a long first line stands where the paper is wide enough for it)
  const over = ratio > 1.6 ? [14, 14, 72, 54] : ratio > 1.32 ? [14, 12, 72, 57] : ratio > 1.15 ? [14, 6, 72, 60] : null, lies = (name, box, big) => { const [x, y, W, H] = box, wide = textOf(d.lead).length > 26 ? 3.8 : 0; return { name, tree: Frame([{ at: [0, 0, 100, 100], kid: table(d, box, big) }, { at: [x + side, y + 3.2 + wide, W - 2 * side, H - 7.4 - wide], v: 'middle', kid: words(d, c), most: 0.95 }]) } }
  return [...(over && d.thing && !COMMON.has(d.thing) ? [lies('their thing large', over, true)] : []), lies('table', mid, false)]
}
export default {
  id: 'invite/party-table', family: 'invite', name: 'Party table',
  is: 'A party table from above, checked cloth with cake, cups and sweets, the words on a paper doily, what the child loves large on a plate.', good: 'children’s birthdays, loud birthdays, a class party, a baby shower', not: 'a wedding, a memorial, a formal dinner',
  kinds: ['birthday-invitation', 'party-invitation', 'baby-shower-invitation'], tags: ['children', 'loud', 'sweet'],
  takes: { title: 44, line: 90, notes: [0, 3], photo: false }, needs: ['title', 'day'], sizes: ['5x7', 'post', 'story', 'square', 'letter'], ways: ['ltr'], pxUnit: (page) => page.width / 480,
  pairs: PAIRS, themes: {
    pool: { main: '#1f6f8b', accent: '#d8432f', sun: '#f9c846', paper: '#fffaf0' }, lilac: { main: '#6b4596', accent: '#d63a63', sun: '#fbc94a', paper: '#fffaf4' }, lime: { main: '#2f7a4f', accent: '#d9472b', sun: '#fbcb45', paper: '#fffbee' }, berry: { main: '#b0305c', accent: '#1f6a8a', sun: '#fcc744', paper: '#fff9f2' } },
  one: page,
}
