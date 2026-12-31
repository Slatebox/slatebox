// "Ribbon": a present with its ribbon: it crosses the voucher and is tied in a bow at the left, and what it is worth stands beside it.
// Content: families.mjs, `voucher`.
import { Fill, Frame, Stack } from '../../lib/flow.mjs'
import { mix } from '../../lib/theme.mjs'
import { brushes, draw, rect } from '../../art/bold.mjs'
import { after } from '../../art/blocks.mjs'
import { Lines, Says, Small, bow, room, type, upright } from '../../art/voucher.mjs'

const F = 'Nunito', small = { host: type(F, 700, [11.6, 13.6, 17], 1.2, { lines: 2, balance: true, least: 11 }), title: type(F, 600, [12.6, 15.5, 20], 1.18, { lines: 2, balance: true, least: 11.4 }), line: type(F, 500, [11.8, 13.6, 17], 1.3, { lines: 3, balance: true, least: 11 }), labelX: type(F, 600, [10.9, 11.5, 12.8], 1.2, { lines: 1, least: 10.6 }), fill: type(F, 700, [11.8, 13.2, 15.6], 1.2, { lines: 1, give: 0.93, balance: true, least: 11 }), fillUp: type(F, 700, [11.8, 13.2, 15.6], 1.2, { lines: 1, give: 0.74, balance: true, least: 11 }), smallX: type(F, 500, [10.8, 11.3, 12.8], 1.34, { balance: true, least: 10.6 }) }
const PAIRS = { lora: { ...small, head: type('Lora', 700, [28, 54, 96], 1, { lines: 3, balance: true, spacing: -0.02 }) }, dm: { ...small, head: type('DM Serif Display', 400, [30, 58, 102], 0.98, { lines: 3, balance: true, spacing: -0.01 }) } }
/** The wrapping: small dots on the paper's tint, the ribbon both ways, the bow where they cross. */
const wrap = (phone) => (x, y, W, H, c) => {
  const p = brushes(c.color), X = phone ? W * 0.5 : W * 0.5, Y = phone ? H * 0.52 : H * 0.42, wide = phone ? W * 0.085 : H * 0.085, s = phone ? H * 0.38 : Math.min(W * 0.4, H * 0.34), step = (phone ? W / 13 : H / 9), dots = []
  for (let i = 0; i * step < W + step; i += 1) for (let j = 0; j * step < H + step; j += 1) dots.push(rect(i * step + (j % 2 ? step / 2 : 0) - step * 0.09, j * step - step * 0.09, step * 0.18, step * 0.18, p.fill('dot'), step * 0.09))
  const band = (a, b, w0, h0, up) => rect(a, b, w0, h0, p.fill('accent')) + (up ? rect(a + w0 * 0.16, b, w0 * 0.1, h0, p.fill('shine')) + rect(a + w0 * 0.74, b, w0 * 0.1, h0, p.fill('shine')) : rect(a, b + h0 * 0.16, w0, h0 * 0.1, p.fill('shine')) + rect(a, b + h0 * 0.74, w0, h0 * 0.1, p.fill('shine')))
  return draw('picture', 'A ribbon tied in a bow round a present', [x, y, W, H], rect(-1, -1, W + 2, H + 2, p.fill('main')) + dots.join('') + band(-1, Y - wide / 2, W + 2, wide, false) + band(X - wide / 2, -1, wide, H + 2, true) + bow(p, X, Y, s), c)
}
function page(d, c) {
  const phone = upright(c), hands = Lines(d, { two: !phone, role: phone ? 'fillUp' : 'fill' }), more = Small(d), says = Says(d), foot = Stack([hands && after(hands, more ? room(8, 11, 17) : 0), more].filter(Boolean))
  if (phone) return ((d.lines ?? []).length < 3 && !more ? [[44, 79], [38, 79], [32, 79]] : [[30, 66], [25, 66], [19, 66], [18, 61]]).map(([share, low]) => ({ name: `phone ${share}`, tree: Frame([{ at: [0, 0, 100, share], kid: Fill(wrap(true)) }, { at: [8, share + 3, 84, low - 3 - share], v: 'middle', kid: says }, { at: [8, low + 2, 84, 93 - low], v: 'bottom', kid: foot }]) }))
  return [[28, 60], [25, 56]].map(([share, low]) => ({ name: `bow ${share}`, tree: Frame([{ at: [0, 0, share, 100], kid: Fill(wrap(false)) }, { at: [share + 4.5, 9, 90.5 - share, low - 9], v: 'middle', kid: says }, { at: [share + 4.5, low + 3, 90.5 - share, 88 - low], v: 'bottom', kid: foot }]) }))
}
const more = (color) => ({ mainWord: color.main, dot: mix(color.main, '#ffffff', 0.2), fold: mix(color.accent, color.ink, 0.26), knot: mix(color.accent, color.ink, 0.12), shine: mix(color.accent, '#ffffff', 0.26) })
export default {
  id: 'voucher/ribbon', family: 'voucher', name: 'Ribbon',
  is: 'A present with a ribbon tied in a bow at its side, what it is worth beside it, lines to fill in below.', good: 'a gift for a birthday or a holiday, a salon, a flower shop, a bakery, something homemade for the family', not: 'a law office, a discount for everybody',
  kinds: ['gift-certificate'], tags: ['warm', 'gift', 'friendly'], takes: { worth: 60, photo: false }, needs: ['worth'], sizes: ['voucher-us', 'voucher', 'story'], ways: ['ltr'], pairs: PAIRS,
  themes: { teal: { main: '#1f5f66', accent: '#d4513a', sun: '#f2c14e', paper: '#fdfbf6' }, rose: { main: '#8c2f4b', accent: '#dfa032', sun: '#f3c76a', paper: '#fdf9f7' }, leaf: { main: '#2f6143', accent: '#c8483a', sun: '#efc250', paper: '#fbfbf4' }, dusk: { main: '#3a3f6b', accent: '#dc6a4a', sun: '#f2bd58', paper: '#fcfaf8' } },
  more, one: page,
}
