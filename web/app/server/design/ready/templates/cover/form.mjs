// "Form": one large geometric drawing off center, exact small type on a strict edge, a title that has room. For companies,
// research, plans.
import { Fill, Frame, Row, after, Stack, Line } from '../../lib/flow.mjs'
import { face, w } from '../../lib/theme.mjs'
import { brushes, draw } from '../../art/bold.mjs'
import { textOf } from '../../art/bits.mjs'
import { FORMS } from '../../art/forms.mjs'

const small = face('Space Grotesk', 500, [14, 17, 21], 1.32, { balance: true, lines: 3 }), label = face('Space Grotesk', 500, [14, 16.5, 19], 1.25)
const PAIRS = {
  grotesk: { head: face('Space Grotesk', 700, [30, 62, 96], 0.98, { balance: true, lines: 5, spacing: -0.05 }), line: face('Space Grotesk', 400, [17, 22, 28], 1.3, { balance: true, lines: 4 }), label, small },
  plex: { head: face('IBM Plex Sans', 700, [30, 58, 88], 1.02, { balance: true, lines: 5, spacing: -0.035 }), line: face('IBM Plex Sans', 400, [17, 22, 28], 1.32, { balance: true, lines: 4 }), label: face('IBM Plex Sans', 500, [14, 16.5, 19], 1.25), small: face('IBM Plex Sans', 500, [14, 17, 21], 1.32, { balance: true, lines: 3 }) },
}
function page(d, c) {
  const form = FORMS[d.scene] ?? FORMS.rings, tall = c.page.height > c.page.width, L = 5.2
  // (few words: the picture has more of the page)
  if (tall) return (textOf(d.title).length < 22 && !d.line ? [16] : textOf(d.title).length < 34 ? [13] : [0, 12]).map((more) => ({ name: more ? 'upright, few words' : 'upright', tree: Frame([
    { at: [0, 0, 100, 52 + more], kid: Fill((x, y, W, H) => draw('picture', form.says, [x, y, W, H], form.draw(brushes(c.color), W, H), c)) },
    { at: [8, 57 + more, 84, 31 - more], kid: Stack([after(w('title', d.title, 'head', { part: 'Title' }), [18, 26, 40]), d.line && w('line', d.line, 'line', { color: 'soft', part: 'Line' })]) },
    { at: [8, 91, 84, 0.2], kid: Line('rule', 'ink', 2) }, { at: [8, 92.6, 84, 4], kid: Row([w('who', d.who, 'small', { quiet: 'quiet', part: 'Who' }), w('day', d.day, 'small', { align: 'right', part: 'Date' })].filter(Boolean), { cols: d.day ? [1.6, 1] : [1], gap: 20 }), most: 0.4 },
  ]) }))
  return [{ name: 'form right', tree: Frame([
    { at: [50, 0, 50, 100], kid: Fill((x, y, W, H) => draw('picture', form.says, [x, y, W, H], form.draw(brushes(c.color), W, H), c)) },
    d.host && { at: [L, 8, 40, 3.4], kid: w('host', d.host, 'label', { lines: 1, part: 'Company or group' }), most: 0.5 },
    { at: [L, d.host ? 17 : 8.5, 43, d.line ? (d.host ? 45 : 54) : 62], v: 'top', kid: w('title', d.title, 'head', { part: 'Title' }) },
    d.line && { at: [L, 64, 38, 17], v: 'bottom', kid: w('line', d.line, 'line', { color: 'soft', part: 'Line' }), most: 0.7 },
    { at: [L, 85.6, 41, 0.3], kid: Line('rule', 'ink', 2) },
    { at: [L, 88.6, 41, 6], kid: Row([w('who', d.who, 'small', { quiet: 'quiet', part: 'Who' }), d.day && w('day', d.day, 'small', { align: 'right', part: 'Date' })].filter(Boolean), { cols: d.day ? [1.6, 1] : [1], gap: 20 }), most: 0.5 },
  ].filter(Boolean)) }]
}
export default {
  id: 'cover/form', family: 'cover', name: 'Form',
  is: 'One large geometric form off center, a clear title and small exact type.', good: 'a company, a plan, research, a quarterly review, a pitch', not: 'something for children, a warm family subject',
  kinds: ['presentation-cover', 'report-cover'], tags: ['modern', 'exact', 'business'],
  takes: { title: 90, line: 110, photo: false }, needs: ['title'], sizes: ['wide', 'letter', 'a4'], ways: ['ltr'], pxUnit: (page) => page.width / 1000, 
  pairs: PAIRS, themes: { cobalt: { main: '#1a2fa0', accent: '#ff5533', sun: '#ffb800', paper: '#f4f1ea' }, forest: { main: '#0f4a3c', accent: '#e4572e', sun: '#e9c46a', paper: '#f5f2e9' }, night: { main: '#7c8cff', accent: '#ff6b57', sun: '#ffd166', paper: '#101426' }, wine: { main: '#5a1230', accent: '#e8542f', sun: '#f2b632', paper: '#f8f0ea' } },
  scenes: { rings: { theme: 'cobalt', on: ['plan', 'strategy', 'roadmap', 'kickoff'] }, steps: { theme: 'forest', on: ['growth', 'results', 'review', 'sales', 'budget', 'quarter'] }, field: { theme: 'night', on: ['data', 'research', 'study', 'technology', 'science', 'agent'] } },
  one: page,
}
