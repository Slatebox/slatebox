// "Shop card": a sign on a cord in front of a tiled kitchen wall, with up to three facts in ruled lines: hours, closed days, an offer,
// something new. What the shop sells stands on the counter below.
import { Fill, Frame, Line, Row, Stack } from '../../lib/flow.mjs'
import { face, w } from '../../lib/theme.mjs'
import { mix, scene, textOf, under, withColors } from '../../art/bits.mjs'
import { brushes, kitchenWall } from '../../art/kitchen.mjs'

const label = face('DM Sans', 700, [12, 13, 15.5], 1.2, { caps: true, spacing: 0.09 }), small = face('DM Sans', 700, [14.4, 21, 34], 1.2, { balance: true, lines: 3 }), line = face('DM Sans', 500, [13, 16.5, 22], 1.28, { balance: true })
const PAIRS = {
  fraunces: { head: face('Fraunces', 800, [22, 50, 92], 1, { balance: true, lines: 4, spacing: -0.025, give: 0.7 }), line, label, small },
  gloock: { head: face('Gloock', 400, [23, 52, 96], 1, { balance: true, lines: 4, spacing: -0.01, give: 0.7 }), line, label, small },
}
/** Two signs: a second, larger one for much to say. */
const page = (d, c) => ([d.title, d.line, d.act, ...(d.facts ?? []).map((f) => f.value)].map(textOf).join(' ').length > 130 || (d.facts ?? []).some((f) => textOf(f.value).length > 22) ? [false, true] : [false]).flatMap((much) => counter(d, c, much))
function counter(d, c, much) {
  const W = c.page.width, H = c.page.height, ratio = H / W, story = ratio > 1.6, square = ratio < 1.1, facts = (d.facts ?? []).slice(0, 3), T = (id, v, role, o) => w(id, v, role, { align: 'center', quiet: 'soft', ...o })
  const top = story ? 0.8 : square ? 0.885 : 0.875, sign = much ? (story ? [7, 17, 86, 50] : square ? [8, 9, 84, 66] : [7, 9, 86, 66]) : story ? [11, 20, 78, 43] : square ? [15, 11.5, 70, 60] : [11, 11.5, 78, 59], [sx, sy, sw, sh] = sign
  const cc = { tile: mix(c.color.main, c.color.paper, 0.86), tile2: mix(c.color.sun, c.color.paper, 0.78), grout: mix(c.color.main, c.color.paper, 0.64), orn: mix(c.color.main, c.color.paper, 0.6), board: c.color.wood, fern: mix(c.color.leaf, c.color.sun, 0.38) }
  const rows = facts.flatMap((f, i) => [under(Line(`rule_${i + 1}`, 'line', 3), [9, 12, 17]), under(textOf(f.label) ? Row([w(`fact${i + 1}_label`, f.label, 'label', { color: 'accentWord', part: `${textOf(f.label)} (label)` }), w(`fact${i + 1}`, f.value, 'small', { align: 'right', quiet: 'soft', part: textOf(f.label) })], { cols: [1, 2.1], gap: 10 }) : T(`fact${i + 1}`, f.value, 'small', { part: `Fact ${i + 1}` }), [9, 12, 17])])
  const act = T('act', d.act, 'small', { color: 'main', part: 'What to do' })
  const words = Stack([
    under(T('host', d.host, 'label', { color: 'main', part: 'Who it is from', lines: 1 }), [13, 17, 24]), under(T('title', d.title, 'head', { color: 'accentWord', part: 'Headline' }), [13, 17, 24]), under(T('line', d.line, 'line', { part: 'Line' }), [13, 17, 24]), ...rows,
    under(rows.length && textOf(d.act) ? Line('rule_end', 'line', 3) : null, [9, 12, 17]), act && (much && square ? Stack([act], { pad: [0, 30] }) : act), // (clear of the plant on the counter)
  ].filter(Boolean))
  return [{ name: `${story ? 'story' : square ? 'square' : 'post'}${much ? ', much to say' : ''}`, tree: Frame([
    { at: [0, 0, 100, 100], kid: Fill((x, y, w2, h2, k) => { const kk = withColors(k, cc), p = brushes(kk.color), [marks, tokens] = kitchenWall(p, kk, W, H, [(sx / 100) * W, (sy / 100) * H, (sw / 100) * W, (sh / 100) * H], top * H, square ? null : d.thing); return scene('picture', [x, y, w2, h2], [0, 0, W, H], marks, 'A sign on a cord in front of a tiled kitchen wall, lemons and a plant on the counter', kk, tokens) }) },
    { at: [sx + (much ? 6 : 8), sy + 5.4, sw - (much ? 12 : 16), sh - 10.8], v: 'middle', kid: words, most: 0.9 },
  ]) }]
}
export default {
  id: 'post/shop-card', family: 'post', name: 'Shop card',
  is: 'A sign on a cord in front of a kitchen wall with tiles, lemons and a plant; up to three facts in ruled lines.', good: 'opening hours, closed days, a dish of the day, an offer, a small shop or kitchen', not: 'a party, a company report, a sad message',
  kinds: ['social-post', 'sale-post', 'event-post', 'social-story'], tags: ['food', 'shop', 'warm', 'homely'],
  takes: { title: 56, line: 90, facts: [0, 3], photo: false }, needs: ['title'], sizes: ['post', 'square', 'story'], ways: ['ltr'], pxUnit: (page) => page.width / 470,
  pairs: PAIRS, themes: { tile: { main: '#1d5c7a', accent: '#c8432b', sun: '#f4bf45', paper: '#fffaf0' }, olive: { main: '#4b5d2a', accent: '#b8462a', sun: '#efbb45', paper: '#fdf9ec' }, clay: { main: '#8a3f2a', accent: '#2f6b5e', sun: '#f2bd55', paper: '#fff8ee' }, plum: { main: '#5d2f52', accent: '#c0432f', sun: '#f0b84a', paper: '#fff8f1' } },
  one: page,
}
