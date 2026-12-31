// "Fine frame": printed like money: turning lines run round the edge, what it is worth stands in the middle, the lines to fill in under it.
// Content: families.mjs, `voucher`.
import { Fill, Frame, Stack } from '../../lib/flow.mjs'
import { mix } from '../../lib/theme.mjs'
import { draw } from '../../art/bold.mjs'
import { after } from '../../art/blocks.mjs'
import { brushes, rect, turned, turning } from '../../art/prizes.mjs'
import { Lines, Says, Small, room, type, upright } from '../../art/voucher.mjs'

const G = 'EB Garamond', small = { host: type(G, 600, [13, 15.5, 19], 1.2, { lines: 2, balance: true, least: 11.6 }), line: type(G, 400, [13, 15.5, 19], 1.28, { lines: 3, balance: true, least: 12, italic: true }), labelX: type(G, 500, [12, 12.6, 14], 1.2, { lines: 1, least: 11.4 }), fill: type(G, 600, [13, 14.5, 17], 1.2, { lines: 1, give: 0.93, balance: true, least: 12 }), fillUp: type(G, 600, [13, 14.5, 17], 1.2, { lines: 1, give: 0.74, balance: true, least: 12 }), smallX: type(G, 400, [11.8, 12.4, 14], 1.3, { balance: true, least: 11.4 }) }
const PAIRS = { cinzel: { ...small, title: type('Cinzel', 600, [14, 19, 26], 1.14, { lines: 2, balance: true, spacing: 0.04, least: 12 }), head: type('DM Serif Display', 400, [28, 56, 94], 1, { lines: 3, balance: true }) }, playfair: { ...small, title: type('Playfair Display', 600, [14, 19, 26], 1.14, { lines: 2, balance: true, least: 12 }), head: type('Gloock', 400, [28, 54, 90], 1, { lines: 3, balance: true, spacing: -0.01 }) } }
function page(d, c) {
  const phone = upright(c), k = c.u / Math.sqrt(1 / 3), m = 9 * k, band = 18 * k, edge = m + band + 4.5 * k, W = c.page.width, H = c.page.height, X = (100 * (edge + 13 * k)) / W, Y = (100 * (edge + (phone ? 20 : 12) * k)) / H
  const art = Fill((x, y, w0, h0) => { const p = brushes(c.color), corner = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([a, b]) => { const cx = a ? w0 - m - band / 2 : m + band / 2, cy = b ? h0 - m - band / 2 : m + band / 2; return rect(cx - band * 0.62, cy - band * 0.62, band * 1.24, band * 1.24, p.fill('paper')) + turned(p, cx, cy, band * 0.6, 'fine', { petals: 8, rings: 4, inner: 0.18, width: 0.6 * k }) }).join('')
    const R = Math.min(w0, h0) * 0.4, round = (cx) => turned(p, cx, phone ? h0 * 0.36 : h0 * 0.5, R, 'wash', { petals: 20, rings: 8, inner: 0.3, width: 0.8 * k })
    return draw('picture', 'Fine turning lines round the edge, as on money', [x, y, w0, h0], rect(-1, -1, w0 + 2, h0 + 2, p.fill('paper')) + round(w0 / 2) + turning(p, w0, h0, m, band, 'fine', { lines: 5, width: 0.65 * k, faint: 'faint' }) + corner + rect(edge, edge, w0 - 2 * edge, h0 - 2 * edge, p.line('fine', 0.8 * k)), c) })
  const says = Says(d, { align: 'center', host: 'accentWord', title: 'ink', worth: 'mainWord' }), foot = Lines(d, { two: !phone, role: phone ? 'fillUp' : 'fill' }), more = Small(d, { align: 'center' }), box = { at: [0, 0, 100, 100], kid: art }
  if (phone) return [52, 48, 45].map((low) => ({ name: `phone ${low}`, tree: Frame([box, { at: [X + 2, Y, 96 - 2 * X, low - Y], v: 'middle', kid: says }, { at: [X + 2, low + 3, 96 - 2 * X, 97 - low - Y], v: 'middle', kid: Stack([foot && after(foot, more ? room(12, 20, 30) : 0), more].filter(Boolean)) }]) }))
  return [58, 52].map((share) => ({ name: `open ${share}`, tree: Frame([box, { at: [X + 4, Y, 92 - 2 * X, share - Y], v: 'middle', kid: says }, { at: [X + 2, share + 1, 96 - 2 * X, 96.5 - share - Y], v: 'bottom', kid: Stack([foot && after(foot, more ? room(14, 17, 22) : 0), more].filter(Boolean)) }]) }))
}
const more = (color) => ({ mainWord: color.main, fine: mix(color.main, color.paper, 0.26), faint: mix(color.sun, color.paper, 0.22), wash: mix(color.main, color.paper, 0.87) })
export default {
  id: 'voucher/fine-frame', family: 'voucher', name: 'Fine frame',
  is: 'Printed like money: fine turning lines round the edge, what it is worth in the middle, the lines to fill in under it.', good: 'a restaurant, a spa, a jeweler, a hotel, a theater, a bookshop', not: 'small children, a joke',
  kinds: ['gift-certificate'], tags: ['formal', 'classic', 'fine'], takes: { worth: 60, photo: false }, needs: ['worth'], sizes: ['voucher-us', 'voucher', 'story'], ways: ['ltr'], pairs: PAIRS,
  themes: { bottle: { main: '#1f4d3a', accent: '#8a5a14', sun: '#bfa04e', paper: '#fcfbf3' }, navy: { main: '#1d3a5f', accent: '#9c2f2a', sun: '#c39a45', paper: '#fdfbf4' }, wine: { main: '#6a1f33', accent: '#8a5a1f', sun: '#c49a56', paper: '#fdfaf4' }, slate: { main: '#33383f', accent: '#8a5a1f', sun: '#b9a06a', paper: '#fcfbf8' } },
  more, one: page,
}
