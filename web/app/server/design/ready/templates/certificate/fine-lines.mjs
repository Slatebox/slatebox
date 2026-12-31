// "Fine lines": the paper a diploma is printed on. Turning lines run around the edge as on a banknote, everything stands on the middle,
// the name in a running hand, a toothed seal between the line to sign on and the line for the date.
import { Fill, Frame, Stack, after } from '../../lib/flow.mjs'
import { face, w } from '../../lib/theme.mjs'
import { contrast, draw, full, mix, withColors } from '../../art/bold.mjs'
import { brushes, rect, seal, turned, turning } from '../../art/prizes.mjs'
import { Named, Signing } from '../../art/signing.mjs'

const small = { small: face('EB Garamond', 500, [16, 18.5, 22], 1.28, { least: 12, balance: true, lines: 2 }), line: face('EB Garamond', 400, [17.5, 21, 26], 1.32, { least: 13, balance: true, italic: true }), label: face('EB Garamond', 500, [13.5, 14.5, 17], 1.25, { least: 11.4, balance: true, lines: 2 }) }
const PAIRS = {
  hand: { ...small, title: face('Cinzel', 600, [27, 38, 52], 1.12, { balance: true, lines: 2, spacing: 0.02 }), head: face('Great Vibes', 400, [50, 78, 108], 1.04, { balance: true, lines: 2 }) },
  roman: { ...small, title: face('Cormorant Garamond', 700, [32, 46, 62], 1.02, { balance: true, lines: 2 }), head: face('Cinzel', 600, [32, 52, 74], 1.1, { balance: true, lines: 2 }) },
}
const more = (color) => ({ fine: mix(color.main, color.paper, 0.28), faint: mix(color.sun, color.paper, 0.3), wash: mix(color.main, color.paper, 0.86), wax: contrast(color.accent, color.paper) >= 3 ? color.accent : color.accentWord })
function page(d, c0) {
  const c = withColors(c0, more), W = c.page.width, H = c.page.height, u = c.u, m = 27 * u, band = 34 * u, edge = m + band + 9 * u, R = 50 * u, two = d.signs?.length > 1
  const art = Fill((x, y, w0, h0) => { const p = brushes(c.color), corner = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([a, b]) => { const cx = a > 0 ? m + band / 2 : w0 - m - band / 2, cy = b > 0 ? m + band / 2 : h0 - m - band / 2; return `${rect(cx - band * 0.62, cy - band * 0.62, band * 1.24, band * 1.24, p.fill('paper'))}${turned(p, cx, cy, band * 0.6, 'fine', { petals: 8, rings: 4, inner: 0.18, width: 0.9 * u })}` }).join('')
    return draw('picture', 'Fine turning lines around the page, and a seal', [x, y, w0, h0], rect(-1, -1, w0 + 2, h0 + 2, p.fill('paper')) + turned(p, w0 / 2, h0 * 0.46, h0 * 0.36, 'wash', { petals: 24, rings: 9, inner: 0.34, width: 1.1 * u })
      + turning(p, w0, h0, m, band, 'fine', { lines: 6, width: 0.95 * u, faint: 'faint' }) + corner + rect(edge, edge, w0 - 2 * edge, h0 - 2 * edge, p.line('fine', 1.1 * u)) + rect(edge + 4 * u, edge + 4 * u, w0 - 2 * edge - 8 * u, h0 - 2 * edge - 8 * u, p.line('fine', 0.6 * u))
      + (two ? '' : seal(p, w0 / 2, h0 * 0.8, R, { tone: 'wax' })), c) })
  const words = (id, v, role, part, o = {}) => w(id, v, role, { align: 'center', color: 'ink', quiet: 'quiet', part, ...o })
  const foot = two ? [{ at: [14, 72, 72, 16], v: 'bottom', kid: Signing(d, { align: 'center', line: 'main', gap: 40 }) }] : Halves(d)
  return [1, 0].map((roomy) => ({ name: roomy ? 'open' : 'close', tree: Frame([
    { at: [0, 0, 100, 100], kid: art },
    { at: [15, 13.8, 70, two ? 56 : 57], kid: full(Stack([
      d.host && after(words('host', d.host, 'small', 'Whose it is'), roomy ? [14, 20, 30] : [10, 13, 19]),
      after(words('title', d.title, 'title', 'What it is', { color: 'main' }), roomy ? [16, 25, 36] : [11, 16, 24]),
      after(words('lead', d.lead, 'line', 'Given to', { color: 'soft' }), [11, 16, 24]),
      after(Named(d, 'head', { align: 'center', color: 'main', quiet: 'quiet', line: 'main' }), roomy ? [16, 23, 33] : [12, 16, 24]),
      d.why && after(words('why', d.why, 'line', 'What it is for'), [9, 12, 17]),
      d.more && words('more', d.more, 'small', 'More', { color: 'soft' }),
    ].filter(Boolean), { fills: true, middle: true }), two ? 56 : 57) },
    ...foot,
  ]) }))
}
/** One line at each side of the seal. */
function Halves(d) {
  const row = Signing(d, { align: 'center', line: 'main', gap: 190 })
  return [{ at: [14, 72, 72, 16], v: 'bottom', kid: row }]
}
export default {
  id: 'certificate/fine-lines', family: 'certificate', name: 'Fine lines',
  is: 'Fine turning lines around the edge as on a banknote, the name in a running hand on the middle, a toothed seal at the foot.', good: 'a finished course, a training, a diploma, a license of a club, something to hang in a frame', not: 'small children, a joke',
  kinds: ['certificate', 'student-award'], tags: ['formal', 'classic', 'study', 'work'],
  takes: { title: 44, who: 48, why: 170, photo: false }, needs: ['title'], sizes: ['wide11', 'a4wide'], ways: ['ltr'], pairs: PAIRS,
  themes: { navy: { main: '#1d3a5f', accent: '#9c2f2a', sun: '#c39a45', paper: '#fdfbf4' }, green: { main: '#1f4d3a', accent: '#a5721c', sun: '#bfa04e', paper: '#fcfbf3' }, wine: { main: '#6a1f33', accent: '#1f3d5c', sun: '#c49a56', paper: '#fdfaf4' }, ink: { main: '#2a2a2e', accent: '#8a6a1f', sun: '#b9a06a', paper: '#fcfbf8' } },
  one: page,
}
