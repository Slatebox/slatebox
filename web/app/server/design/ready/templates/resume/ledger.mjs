// "Ledger": a book serif, every year in a column of its own at the left, fine lines from side to side. Content: families.mjs, `resume`.
import { Row, Stack, after as put } from '../../lib/flow.mjs'
import { M, after, nothing } from '../../art/blocks.mjs'
import { w } from '../../lib/theme.mjs'
import { FACTS, Hair, JOB, about, again, edge, few, grown, heading, job, languages, more, name, parted, reach, role, room, school, sections, skills, types } from '../../art/resume.mjs'

const PAIRS = { literata: types('Literata', 'Literata', { weight: 600, k: 0.94, spacing: -0.025 }), alegreya: types('Alegreya', 'Alegreya', { weight: 600, k: 1.08, tall: 1.34, spacing: -0.01 }) }
const COLS = [1, 3.5], GAP = 22
const line = (left, right) => Row([left ?? nothing, right], { cols: COLS, gap: GAP })
const top = (d) => Stack([after(name(d), [11, 15, 20]), after(role(d), [13, 17, 23]), reach(d)].filter(Boolean))
const group = (d, key, rows) => (rows.filter(Boolean).length ? Stack([put(Hair(`l_${key}`, 'main', 1.4), [11, 15, 20]), ...rows.filter(Boolean).map((row, i, all) => put(row, i < all.length - 1 ? (few(d) && i ? [14, 28, 66] : JOB) : 0))]) : null)
const work = (d) => group(d, 'jobs', d.jobs.length ? [heading(d, 'jobs'), ...d.jobs.map((one, i) => { const n = (d.from ?? 0) + i; return line(w(`job${n + 1}when`, one.when, 'when', { part: `Job ${n + 1}, years`, color: 'accentWord', quiet: 'quiet' }), job(d, one, n, { dates: 'none', color: 'soft' })) })] : [])
const learned = (d) => group(d, 'school', d.school.length ? [heading(d, 'school'), ...d.school.map((one, i) => line(w(`school${i + 1}when`, one.when, 'when', { part: `School ${i + 1}, years`, color: 'accentWord', quiet: 'quiet' }), only(d, one, i)))] : [])
/** The one school of a row, under its own number. */
const only = (d, one, i) => renamed(school({ ...d, school: [{ ...one, when: null }] }, { dates: 'none', color: 'soft' }), i)
const renamed = (kid, i) => ({ h: kid.h, put(x, y, W, h, c, out) { const own = []; kid.put(x, y, W, h, c, own); out.push(...own.map((n) => ({ ...n, id: n.id.replace('school1', `school${i + 1}`), part: n.part.replace('School 1', `School ${i + 1}`) }))) } })
const short = (d, key, kid) => (kid ? group(d, key, [line(heading(d, key), kid)]) : null)
const page = (d, head) => Stack([M(sections([head, short(d, 'about', about(d)), work(d), learned(d), short(d, 'skills', skills(d)), short(d, 'languages', languages(d)), short(d, 'more', more(d))], room(d)))], { pad: [edge(d), 0] })
export default {
  ...FACTS, id: 'resume/ledger', name: 'Ledger',
  is: 'A book serif with the years in a column of their own and fine lines across the page.', good: 'a long career, teaching, research, law, medicine, a museum', not: 'a first job with nothing dated yet',
  tags: ['serif', 'classic', 'dates'], margin: 64, pairs: PAIRS,
  themes: { navy: { main: '#1c2b45', accent: '#9a4a2c', sun: '#dcb56c', paper: '#fffefb' }, oak: { main: '#33291f', accent: '#8a5a24', sun: '#dcb56c', paper: '#fffefa' }, fern: { main: '#22382f', accent: '#8c5426', sun: '#d9bb70', paper: '#fffefb' }, wine: { main: '#46202c', accent: '#8f5128', sun: '#deb877', paper: '#fffdfb' } },
  one: (d) => grown(d, [{ name: 'years at the left', tree: page(d, top(d)) }]),
  two: (d) => parted(d, (a, b) => [page(a, top(a)), page(b, again(b, { rule: null }))]),
}
