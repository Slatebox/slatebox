// "Center serif": the name in the middle between fine double lines, headings in the middle, everything in one old book letter. Content: families.mjs, `resume`.
import { Row, Stack, after as put } from '../../lib/flow.mjs'
import { M, after } from '../../art/blocks.mjs'
import { brushes, path, r1 } from '../../art/bold.mjs'
import { art } from '../../lib/theme.mjs'
import { FACTS, about, again, grown, edge, heading, jobs, languages, more, name, parted, reach, role, room, school, sections, skills, types } from '../../art/resume.mjs'

const PAIRS = { garamond: types('EB Garamond', 'EB Garamond', { weight: 500, strong: 700, name: [34, 47, 62], k: 1.1, tall: 1.32, caps: 0.12, spacing: 0 }), newsreader: types('Newsreader', 'Newsreader', { weight: 500, strong: 600, name: [32, 45, 60], k: 1.02, tall: 1.38, caps: 0.1 }) }
const Double = (id, up = 2.4, low = 0.9) => ({ h: (_, c) => 7 * c.u, put(x, y, w, h, c, out) { const p = brushes(c.color); out.push(art(id, 'Line', [x, y, w, h], [0, 0, w, h], path(`M0 ${r1(up / 2)}H${r1(w)}`, p.line('main', up)) + path(`M0 ${r1(h - low / 2)}H${r1(w)}`, p.line('main', low)), 'A double line', c)) } })
/** A heading in the middle of a fine line. */
const Middle = (d, key) => { const kid = heading(d, key, { align: 'center' }); return { h: kid.h, put(x, y, w, h, c, out) { const own = []; kid.put(x, y, w, h, c, own); const ink = own[0].ink, p = brushes(c.color), m = h / 2; out.push(art(`l_${key}`, 'Line', [x, y - 2, w, h + 4], [0, -2, w, h + 4], path(`M0 ${r1(m)}H${r1(ink.x - x - 14)}M${r1(ink.x + ink.w - x + 14)} ${r1(m)}H${r1(w)}`, p.line('hill2', 0.9)), 'A line', c), ...own) } } }
const group = (d, key, kid) => (kid ? Stack([put(Middle(d, key), [9, 13, 18]), kid]) : null)
const mid = { align: 'center' }
const top = (d) => Stack([after(Double('l_1'), [17, 23, 31]), after(name(d, mid), [26, 28, 30]), after(role(d, { ...mid, color: 'ink' }), [13, 17, 23]), after(reach(d, mid), [15, 20, 28]), Double('l_2', 0.9, 2.4)].filter(Boolean))
const foot = (d, two) => { const a = group(d, 'skills', skills(d, mid)), b = group(d, 'languages', languages(d, mid)); return two && a && b ? [Row([a, b], { cols: [1.7, 1], gap: 34 })] : [a, b] }
const page = (d, head, two) => Stack([M(sections([head, about(d), group(d, 'jobs', jobs(d, { color: 'soft' })), group(d, 'school', school(d, { color: 'soft' })), ...foot(d, two), group(d, 'more', more(d))], room(d)))], { pad: [edge(d), 0] })
export default {
  ...FACTS, id: 'resume/center-serif', name: 'Center serif',
  is: 'The name in the middle between double lines, headings in the middle, one old book serif throughout.', good: 'law, finance, a school, a hotel, a formal application', not: 'a studio, a kitchen',
  tags: ['serif', 'formal', 'classic', 'quiet'], margin: 66, pairs: PAIRS,
  themes: { ink: { main: '#1f2328', accent: '#8a4b2c', sun: '#d9b777', paper: '#ffffff' }, navy: { main: '#1b2a4a', accent: '#8f5a2b', sun: '#d9b777', paper: '#ffffff' }, green: { main: '#23382f', accent: '#8f5a2b', sun: '#d9b777', paper: '#ffffff' }, wine: { main: '#4b1f2c', accent: '#8f5a2b', sun: '#dcb980', paper: '#ffffff' } },
  one: (d) => grown(d, [{ name: 'centered', tree: page(d, top(d), false) }, { name: 'centered, short groups side by side', tree: page(d, top(d), true) }]),
  two: (d) => parted(d, (a, b) => [page(a, top(a), false), page(b, again(b), false)]),
}
