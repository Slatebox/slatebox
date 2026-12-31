// "Clear line": one column, one clear sans, the name large, the years at the right where an eye runs down them. Content: families.mjs, `resume`.
import { Row, Stack } from '../../lib/flow.mjs'
import { M, after } from '../../art/blocks.mjs'
import { Bar, FACTS, about, again, grown, edge, jobs, languages, more, name, parted, reach, role, room, school, section, sections, skills, types } from '../../art/resume.mjs'

const PAIRS = { figures: types('Instrument Sans', 'Instrument Sans', { weight: 700, spacing: -0.03 }), work: types('Work Sans', 'Work Sans', { weight: 600, k: 0.96, spacing: -0.03 }) }
const top = (d) => Stack([after(Bar('bar', { wide: 52, thick: 5 }), [16, 22, 30]), after(name(d), [10, 14, 19]), after(role(d), [13, 17, 23]), reach(d)].filter(Boolean))
const foot = (d, two) => {
  const own = [section(d, 'skills', skills(d)), section(d, 'languages', languages(d)), section(d, 'more', more(d))], some = own.filter(Boolean)
  return two && some.length > 1 ? Row([sections([own[0] ?? own[1]]), sections(own.filter((one) => one && one !== (own[0] ?? own[1])))], { cols: [1, 1], gap: 34 }) : sections(some)
}
const page = (head, d, two) => Stack([M(sections([head, section(d, 'about', about(d), { rule: 'over' }), section(d, 'jobs', jobs(d), { rule: 'over' }), section(d, 'school', school(d), { rule: 'over' }), foot(d, two)], room(d)))], { pad: [edge(d), 0] })
export default {
  ...FACTS, id: 'resume/clear-line', name: 'Clear line',
  is: 'One column in a clear sans, the name large, a short line of color, the years at the right.', good: 'any work, an office, a shop, a first job, a page that is read fast', not: 'a page that should turn heads',
  tags: ['clear', 'modern', 'plain'], margin: 62, pairs: PAIRS,
  themes: { ink: { main: '#16212e', accent: '#2f6d8f', sun: '#e7b75a', paper: '#ffffff' }, pine: { main: '#1a2e28', accent: '#2f7a5d', sun: '#e3bd62', paper: '#ffffff' }, brick: { main: '#2a1c1a', accent: '#b0472f', sun: '#e8b76a', paper: '#ffffff' }, plum: { main: '#271c30', accent: '#7a4486', sun: '#e6b966', paper: '#ffffff' } },
  one: (d) => grown(d, [{ name: 'one column', tree: page(top(d), d, false) }, { name: 'foot in two', tree: page(top(d), d, true) }]),
  two: (d) => parted(d, (a, b) => [page(top(a), a), page(again(b, { rule: null }), b, false)]),
}
