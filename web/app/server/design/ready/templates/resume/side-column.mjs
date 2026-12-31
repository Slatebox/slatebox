// "Side column": how to reach them, what they know and what they speak in a tinted column; their work beside it. Content: families.mjs, `resume`.
import { Stack } from '../../lib/flow.mjs'
import { after } from '../../art/blocks.mjs'
import { brushes, rect } from '../../art/bold.mjs'
import { art } from '../../lib/theme.mjs'
import { Bar, Columns, FACTS, about, again, grown, jobs, list, more, name, parted, reach, reachList, role, room, school, section, sections, types } from '../../art/resume.mjs'

const PAIRS = { figtree: types('DM Sans', 'Bricolage Grotesque', { weight: 700, spacing: -0.03 }), franklin: types('Libre Franklin', 'Libre Franklin', { weight: 700, k: 0.95, spacing: -0.035 }) }
const column = (x, y, w, h, c) => art('column', 'Side column', [x, y, w, c.page.height - y], [0, 0, w, c.page.height - y], rect(-1, -1, w + 1, c.page.height - y + 2, brushes(c.color).fill('tint')) + rect(-1, -1, 7 * c.u, c.page.height - y + 2, brushes(c.color).fill('main')), 'A tinted column', c)
const soft = { quiet: 'soft' }
/** An email wider than the column stands under the name instead. */
const slim = (d) => ['email', 'link'].every((key) => String(d[key]?.text ?? d[key] ?? '').length < 27)
const beside = (d, contact) => sections([contact && slim(d) && section(d, 'contact', reachList(d, soft)), section(d, 'skills', list(d, 'skills', 'Skill', soft)), section(d, 'languages', list(d, 'languages', 'Language', soft))], [20, 32, 52])
const main = (d, head, own) => Stack([after(head, room(d)), sections([section(d, 'about', about(d)), section(d, 'jobs', jobs(d, own)), section(d, 'school', school(d, own)), section(d, 'more', more(d))], room(d))].filter(Boolean))
const top = (d) => Stack([after(name(d), [10, 14, 19]), after(role(d), [14, 19, 26]), !slim(d) && after(reach(d), [14, 19, 26]), Bar('bar', { wide: 44, thick: 4 })].filter(Boolean))
const page = (d, head, contact, own) => Columns(beside(d, contact), main(d, head, own), { behind: column, share: 0.325, sides: [44, 22, 34, 52], pad: [58, 50] })
export default {
  ...FACTS, id: 'resume/side-column', name: 'Side column',
  is: 'A tinted column with contact, skills and languages; the work beside it in short dated blocks.', good: 'many skills, languages, a trade, care work, technology', not: 'a page read by a machine only',
  tags: ['two columns', 'modern', 'skills'], pairs: PAIRS,
  themes: { sea: { main: '#1d4257', accent: '#c25a34', sun: '#eabf72', paper: '#ffffff' }, moss: { main: '#2f4a3a', accent: '#b0602f', sun: '#e4c06f', paper: '#ffffff' }, slate: { main: '#333a44', accent: '#3b6f94', sun: '#dcbf83', paper: '#ffffff' }, wine: { main: '#5a2436', accent: '#a65a2e', sun: '#e8c081', paper: '#ffffff' } },
  one: (d) => grown(d, [{ name: 'years at the right', tree: page(d, top(d), true, { dates: 'right' }) }, { name: 'years under', tree: page(d, top(d), true, { dates: 'under' }) }]),
  two: (d) => parted(d, (a, b) => [page(a, top(a), true, { dates: 'right' }), page(b, again(b), false, { dates: 'right' })], { column: ['skills', 'languages'] }),
  column: ['skills', 'languages'],
}
