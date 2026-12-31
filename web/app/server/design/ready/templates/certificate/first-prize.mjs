// "First prize": a paper rosette as big as a dinner plate at the left, a scalloped edge, confetti at the corners; what it is for large
// beside it, the name larger still, two lines to write on at the foot.
import { Fill, Frame, Stack, after } from '../../lib/flow.mjs'
import { face, w } from '../../lib/theme.mjs'
import { draw, full, mix, thingMarks, withColors } from '../../art/bold.mjs'
import { brushes, confetti, path, rosette, scallops, star } from '../../art/prizes.mjs'
import { Named, Signing } from '../../art/signing.mjs'

const small = { small: face('Nunito', 700, [14.5, 17, 21], 1.3, { least: 11, balance: true, lines: 2 }), line: face('Nunito', 600, [15.5, 19, 24], 1.36, { least: 12, balance: true }), label: face('Nunito', 700, [12, 13.5, 16], 1.25, { least: 10.7, balance: true, lines: 2 }) }
const PAIRS = {
  round: { ...small, title: face('Grandstander', 800, [30, 42, 58], 1.0, { balance: true, lines: 3, spacing: -0.01 }), head: face('Grandstander', 800, [40, 66, 96], 0.98, { balance: true, lines: 2, spacing: -0.015 }) },
  tall: { ...small, title: face('Lilita One', 400, [30, 42, 58], 1.04, { balance: true, lines: 3 }), head: face('Lilita One', 400, [40, 64, 92], 1.02, { balance: true, lines: 2 }) },
}
const more = (color) => ({ pleat: mix(color.main, color.paper, 0.2), tail: mix(color.accent, '#17101c', 0.22), dust: mix(color.main, color.paper, 0.45) })
function page(d, c0) {
  const c = withColors(c0, more), W = c.page.width, H = c.page.height, u = c.u, X = W * 0.205, Y = H * 0.4, R = Math.min(W * 0.142, H * 0.19)
  const art = Fill((x, y, w0, h0) => { const p = brushes(c.color), box = R * 1.5
    return draw('picture', d.thing ? 'A prize rosette with a picture in it' : 'A prize rosette with a star', [x, y, w0, h0], scallops(p, w0, h0, 25 * u, 34 * u, 'main', 'paper')
      + confetti(p, [44 * u, 44 * u, w0 - 88 * u, h0 - 88 * u], 46, ['sun', 'accent', 'dust', 'sun', 'main'], { seed: 11, size: 15 * u, off: [[W * 0.345, H * 0.1, W * 0.57, H * 0.82], [X - R * 1.3, Y - R * 1.25, R * 2.6, R * 3.75]] })
      + rosette(p, X, Y, R) + (d.thing ? thingMarks(d.thing, [X - R * 0.5, Y - R * 0.5, R, R], c, { on: 'paper', pad: 0.04 }) : path(star(X, Y + box * 0.012, R * 0.46, 0.5), p.fill('accent'))), c) })
  const words = (id, v, role, part, o = {}) => w(id, v, role, { color: 'ink', quiet: 'quiet', part, ...o })
  return [1, 0].map((roomy) => ({ name: roomy ? 'open' : 'close', tree: Frame([
    { at: [0, 0, 100, 100], kid: art },
    { at: [36.5, 11.5, 55, 57], kid: full(Stack([
      d.host && after(words('host', d.host, 'small', 'Whose it is', { color: 'soft' }), roomy ? [12, 17, 26] : [9, 12, 18]),
      after(words('title', d.title, 'title', 'What it is', { color: 'main' }), roomy ? [16, 24, 36] : [11, 16, 24]),
      after(words('lead', d.lead, 'small', 'Given to', { color: 'soft' }), [9, 13, 19]),
      after(Named(d, 'head', { color: 'accentWord', quiet: 'quiet' }), roomy ? [15, 22, 32] : [11, 15, 22]),
      d.why && after(words('why', d.why, 'line', 'What it is for'), [9, 12, 17]),
      d.more && words('more', d.more, 'small', 'More', { color: 'soft' }),
    ].filter(Boolean), { fills: true, middle: true }), 57) },
    { at: [36.5, 71.5, 55, 17.5], v: 'bottom', kid: Signing(d, { line: 'main' }) },
  ]) }))
}
export default {
  id: 'certificate/first-prize', family: 'certificate', name: 'First prize',
  is: 'A big pleated rosette at the left, a scalloped edge and confetti, the name in round heavy letters.', good: 'a school award, a class, a sports day, a contest, a fair, children', not: 'a court, a license, a sad occasion',
  kinds: ['student-award', 'certificate'], tags: ['school', 'party', 'children', 'warm'],
  takes: { title: 44, who: 48, why: 170, photo: false }, needs: ['title'], sizes: ['wide11', 'a4wide'], ways: ['ltr'], pairs: PAIRS,
  themes: { blue: { main: '#1f5fa8', accent: '#e0452f', sun: '#f7b92f', paper: '#fffaf0' }, green: { main: '#1f7a55', accent: '#d9502b', sun: '#f5bd3a', paper: '#fdfaf0' }, berry: { main: '#7d2a63', accent: '#1f7f8c', sun: '#f2b13c', paper: '#fff8f3' }, orange: { main: '#c2491d', accent: '#1d5b8f', sun: '#f6c244', paper: '#fffaf1' } },
  one: page,
}
