// "With thanks": no frame and no seal. A wall of plain shapes down the right side, everything set to the left, the name as large as it
// goes in a book face. For people who work together.
import { Fill, Frame, Stack, after } from '../../lib/flow.mjs'
import { face, w } from '../../lib/theme.mjs'
import { draw, full, mix, tile, withColors } from '../../art/bold.mjs'
import { brushes } from '../../art/prizes.mjs'
import { Named, Signing } from '../../art/signing.mjs'

const small = { small: face('DM Sans', 500, [14.5, 16.5, 20], 1.34, { least: 11, balance: true, lines: 2 }), line: face('DM Sans', 400, [16, 19.5, 24], 1.42, { least: 12, balance: true }), label: face('DM Sans', 500, [12, 13.5, 15.5], 1.28, { least: 10.8, balance: true, lines: 2 }) }
const PAIRS = {
  serif: { ...small, title: face('DM Sans', 700, [19, 23, 29], 1.16, { balance: true, lines: 2 }), head: face('DM Serif Display', 400, [46, 82, 124], 0.98, { balance: true, lines: 3, spacing: -0.015 }) },
  sans: { ...small, title: face('DM Serif Display', 400, [23, 29, 37], 1.1, { balance: true, lines: 2 }), head: face('DM Sans', 700, [42, 74, 110], 0.98, { balance: true, lines: 3, spacing: -0.03 }) },
}
// (beside each other no two tiles have the same color at the edge they share: there a hair of what lies under them would show)
const WALL = [['quarter', 'main', 'sun', 'accent', 0], ['leaf', 'accent', 'paper', 'sun', 1], ['half', 'pale', 'main', 'sun', 0], ['quarter', 'sun', 'accent', 'main', 2], ['dot', 'pale', 'accent', 'paper', 0], ['rings', 'main', 'pale', 'sun', 2], ['leaf', 'main', 'sun', 'paper', 0], ['quarter', 'pale', 'main', 'sun', 1], ['half', 'sun', 'main', 'paper', 0], ['quarter', 'accent', 'pale', 'sun', 3]]
const more = (color) => ({ pale: mix(color.main, color.paper, 0.8) })
function page(d, c0) {
  const c = withColors(c0, more), W = c.page.width, H = c.page.height, rows = 5, side = H / rows, from = W - side * 2
  const art = Fill((x, y, w0, h0) => { const p = brushes(c.color)
    return draw('picture', 'A wall of plain round and square shapes', [from, y, w0 - from, h0], WALL.map(([kind, a, b, e, turn], i) => tile(p, kind, (i % 2) * side, Math.floor(i / 2) * side, side, side, [a, b, e], turn)).join(''), c) })
  const words = (id, v, role, part, o = {}) => w(id, v, role, { color: 'ink', quiet: 'quiet', part, ...o }), wide = ((from - W * 0.075 - W * 0.05) / W) * 100
  return [1, 0].map((roomy) => ({ name: roomy ? 'open' : 'close', tree: Frame([
    { at: [0, 0, 100, 100], kid: art },
    d.host && { at: [7.5, 8.5, wide, 8], v: 'top', most: 0.7, kid: words('host', d.host, 'small', 'Whose it is') },
    { at: [7.5, 19, wide, 49], kid: full(Stack([
      after(words('title', d.title, 'title', 'What it is', { color: 'accentWord' }), roomy ? [16, 24, 36] : [10, 15, 22]),
      d.lead && after(words('lead', d.lead, 'small', 'Given to', { color: 'soft' }), [9, 12, 17]),
      after(Named(d, 'head', { color: 'main', quiet: 'quiet', line: 'main' }), roomy ? [18, 27, 40] : [12, 17, 26]),
      d.why && after(words('why', d.why, 'line', 'What it is for'), [9, 12, 17]),
      d.more && words('more', d.more, 'small', 'More', { color: 'soft' }),
    ].filter(Boolean), { fills: true, middle: true }), 49) },
    { at: [7.5, 72, wide, 18.5], v: 'bottom', kid: Signing(d, { line: 'main' }) },
  ].filter(Boolean)) }))
}
export default {
  id: 'certificate/with-thanks', family: 'certificate', name: 'With thanks',
  is: 'A wall of plain round shapes down the right side, everything to the left, the name as large as it goes.', good: 'thanks at work, an employee, years of service, a colleague, a volunteer, a team, a retirement', not: 'small children, an old school',
  kinds: ['certificate', 'student-award'], tags: ['work', 'modern', 'clean', 'thanks'],
  takes: { title: 44, who: 48, why: 170, photo: false }, needs: ['title'], sizes: ['wide11', 'a4wide'], ways: ['ltr'], pairs: PAIRS,
  themes: { teal: { main: '#12505b', accent: '#e2603b', sun: '#f3b944', paper: '#fdfaf4' }, plum: { main: '#4a2a5e', accent: '#d9503f', sun: '#efb54a', paper: '#fdf9f6' }, forest: { main: '#23483a', accent: '#c9602c', sun: '#e7bd58', paper: '#fbf9f1' }, night: { main: '#1e2f55', accent: '#c94a5a', sun: '#f0bd58', paper: '#fbfaf6' } },
  one: page,
}
