// "Color band": the name on a band of color with a few quarter circles at its end; the work wide, the rest narrow beside it. Content: families.mjs, `resume`.
import { Stack, after as put } from '../../lib/flow.mjs'
import { M, after } from '../../art/blocks.mjs'
import { brushes, rect } from '../../art/bold.mjs'
import { mosaic } from '../../art/trade.mjs'
import { art } from '../../lib/theme.mjs'
import { Behind, Columns, FACTS, about, again, few, grown, jobs, languages, list, more, name, parted, reach, role, room, school, section, sections, skills, types } from '../../art/resume.mjs'

const PAIRS = { jakarta: types('Plus Jakarta Sans', 'Plus Jakarta Sans', { weight: 700, strong: 700, k: 0.95, spacing: -0.035 }), outfit: types('Outfit', 'Outfit', { weight: 600, spacing: -0.02 }) }
const band = (x, y, w, h, c) => { const p = brushes(c.color), size = h / Math.max(2, Math.round(h / 62)), wide = size * 2; return art('band', 'Band', [x, y, w, h], [0, 0, w, h], rect(-1, -1, w + 2, h + 1, p.fill('main')) + `<g>${mosaic(p, w - wide, 0, wide, h, size, 2)}</g>`, 'A band of color with quarter circles at its end', c) }
/** Kept clear of the quarter circles. */
const Clear = (kid) => ({ h: (w, c) => kid.h(w - 96 * c.u, c), put: (x, y, w, h, c, out) => kid.put(x, y, w - 96 * c.u, h, c, out) })
const top = (d) => Behind(band, Stack([M(Clear(Stack([after(name(d, { color: 'onBand', quiet: 'onBand' }), [11, 15, 20]), after(role(d, { color: 'sunWord', quiet: 'onBandQuiet' }), [14, 19, 26]), reach(d, { color: 'onBand', quiet: 'onBandQuiet', dots: 'sun' })].filter(Boolean))))], { pad: [few(d) ? [44, 66, 110] : [38, 48, 62], 0] }))
const under = (d, page2) => {
  const side = sections([section(d, 'skills', list(d, 'skills', 'Skill')), section(d, 'languages', list(d, 'languages', 'Language')), section(d, 'school', school(d, { dates: 'under' }))], [18, 28, 46])
  const wide = sections([section(d, 'about', about(d)), section(d, 'jobs', jobs(d)), section(d, 'more', more(d))], room(d))
  // (nothing of their work beside it: the lists have the whole width)
  if (!wide) return Stack([M(sections([section(d, 'skills', skills(d)), section(d, 'languages', languages(d)), section(d, 'school', school(d))], room(d)))], { pad: [[26, 34, 46], 0] })
  if (!side) return Stack([M(sections([wide, side]))], { pad: [[26, 34, 46], 0] })
  return Columns(wide, side, { share: 0.66, sides: [56, 14, 26, 48], pad: page2 ? [24, 44] : [34, 46] })
}
const plain = (d) => Stack([M(sections([section(d, 'about', about(d)), section(d, 'jobs', jobs(d)), section(d, 'school', school(d)), section(d, 'skills', list(d, 'skills', 'Skill')), section(d, 'languages', languages(d)), section(d, 'more', more(d))], room(d)))], { pad: [few(d) ? [34, 58, 100] : [26, 34, 46], 0] })
export default {
  ...FACTS, id: 'resume/color-band', name: 'Color band',
  is: 'The name on a band of color with quarter circles at its end, the work wide and the rest narrow beside it.', good: 'design, sales, hospitality, events, a young company', not: 'a court, a bank',
  tags: ['color', 'bold', 'modern', 'creative'], margin: 56, pairs: PAIRS,
  themes: { sea: { main: '#173f54', accent: '#d2603a', sun: '#f2c46d', paper: '#ffffff' }, plum: { main: '#46264f', accent: '#cf5d4c', sun: '#f2c077', paper: '#ffffff' }, pine: { main: '#1f4638', accent: '#c9622f', sun: '#efc768', paper: '#ffffff' }, night: { main: '#20263f', accent: '#5a7fd6', sun: '#f0c36c', paper: '#ffffff' } },
  one: (d) => grown(d, [{ name: 'two columns', tree: Stack([top(d), under(d)]) }, { name: 'one column', tree: Stack([top(d), plain(d)]) }]),
  two: (d) => parted(d, (a, b) => [Stack([top(a), plain(a)]), Stack([put(M(again(b)), 0), under(b, true)], { pad: [[40, 48, 58], 0] })]),
  column: ['skills', 'languages', 'school'],
}
