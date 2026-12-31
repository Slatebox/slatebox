// "Typed": a letter somebody typed and mailed. A stamp with a small view, a postmark, and the words set by a typewriter from the
// left, what and when in two columns. For plain dinners and for memorials alike. Content: families.mjs, `invite`.
import { Fill, Frame, Row, Stack } from '../../lib/flow.mjs'
import { face, runsInto, w } from '../../lib/theme.mjs'
import { letterSheet } from '../../art/post-office.mjs'
import { Rule, after } from '../../art/blocks.mjs'

const type = (size, more) => face('Courier Prime', 400, size, 1.3, { least: 11, ...more })
const plain = { small: type([18, 21.5, 30], { lines: 5 }), bold: type([18, 21.5, 30], { lines: 2 }), fact: type([21, 26, 36], { lines: 5 }), factX: type([19, 22, 28], { lines: 5 }), smallX: type([15.4, 18, 23], { lines: 5 }), boldX: type([15.4, 18, 23], { lines: 2 }) }
const PAIRS = {
  elite: { head: face('Special Elite', 400, [36, 58, 92], 1.08, { balance: true, lines: 4 }), title: face('Special Elite', 400, [25, 33, 48], 1.16, { balance: true, lines: 4 }), ...plain },
  courier: { head: face('Courier Prime', 700, [34, 54, 86], 1.04, { balance: true, lines: 4, spacing: -0.04 }), title: face('Courier Prime', 700, [23, 31, 44], 1.14, { balance: true, lines: 4, spacing: -0.03 }), ...plain },
}
function page(d, c) {
  const X = c.page.unit === 'px' ? 'X' : '', r = c.page.height / c.page.width, tall = r > 1.6, square = r < 1.2, L = d.labels, q = 'soft', small = `small${X}`, bold = `bold${X}`
  const named = d.who && !d.who.sample, big = named ? ['who', d.who, 'Who it is for'] : ['title', d.title, 'Title'], other = named ? ['title', d.title, 'Title'] : ['who', d.who, 'Who it is for']
  const row = (id, label, ...vs) => { const got = vs.filter(([, v]) => v); return got.length ? Row([w(`${id}_label`, label, bold, { color: 'accentWord', part: `${label} (label)` }), Stack(got.map(([key, v, part, color], i) => after(w(key, v, ['day', 'time', 'place'].includes(key) ? `fact${X}` : small, { quiet: q, color: color ?? 'ink', part }), i < got.length - 1 ? [9, 12, 18] : 0)))], { cols: [1, 3.1], gap: 14 }) : null }
  const g = [13, 18, 50], notes = (d.notes ?? []).slice(0, 3)
  const over = named && other[1] && runsInto(d.lead) === 'title', lead = (gap = 0) => after(w('lead', d.lead, small, { color: 'ink', quiet: q, part: 'First line' }), gap)
  const names = (gap) => [after(w(big[0], big[1], 'head', { part: big[2] }), [20, 27, 40]), over ? lead([12, 16, 24]) : null, after(w(other[0], other[1], 'title', { quiet: q, color: 'main', part: other[2] }), d.line ? [16, 22, 33] : gap), after(w('line', d.line, small, { color: 'soft', quiet: q, part: 'Line' }), gap)]
  const facts = [after(row('when', L.day, ['day', d.day, L.day], ['time', d.time, L.time]), g), after(row('where', L.place, ['place', d.place, L.place], ['address', d.address, 'Address', 'soft']), g), after(row('answer', L.rsvp, ['rsvp', d.rsvp, 'How to answer']), notes.length ? [18, 23, 34] : 0),
    ...notes.map((n, i) => after(w(`note${i + 1}`, n.text ?? n, small, { color: 'soft', quiet: q, part: `Note ${i + 1}` }), i < notes.length - 1 ? [9, 12, 17] : 0))]
  // folded in three as a letter is, its words in the thirds between the folds; with too many words for that, a sheet that was never folded
  const letter = (folds, at) => Fill(letterSheet({ scene: d.scene === 'sill' ? 'black-edge' : d.scene === 'sea' ? 'airmail' : 'plain', view: d.scene, thing: d.scene === 'sill' ? null : d.thing, at, folds }))
  const at = tall ? [0.62, 0.235, 0.28] : square ? [0.705, 0.06, 0.2] : [0.655, 0.075, 0.255], start = tall ? 38 : square ? 33 : 31, much = square ? [0.79, 0.035, 0.125] : null, first = { at: [10, tall ? 15.5 : 8, square ? 44 : 41, (tall ? 33 : start) - (tall ? 15.5 : 8) - 4], v: 'middle', most: 0.75, kid: over ? null : lead() }
  return [
    { name: 'letter', tree: Frame([{ at: [0, 0, 100, 100], kid: letter(true, at) }, first, { at: [10, 36.3, 80, 27.4], v: 'middle', kid: Stack(names(0)) }, { at: [10, 69.6, 80, (tall ? 84.5 : 93.5) - 69.6], v: 'middle', kid: Stack(facts) }]) },
    { name: 'letter, open', tree: Frame([{ at: [0, 0, 100, 100], kid: letter(false, at) }, first, { at: [10, start, 80, (tall ? 84 : 92.5) - start], v: 'middle', kid: Stack([...names([18, 24, 36]), after(Rule('rule', { color: 'main', thick: 2 }), [18, 25, 58]), ...facts], { middle: true }) }]) },
    // (much to say on a square: the stamp gives way)
    ...(square ? [{ name: 'letter, open, much to say', tree: Frame([{ at: [0, 0, 100, 100], kid: letter(false, much) }, { ...first, at: [10, 7, 50, 12] }, { at: [10, 21, 80, 73], v: 'middle', kid: Stack([...names([12, 24, 36]), after(Rule('rule', { color: 'main', thick: 2 }), [12, 25, 58]), ...facts], { middle: true }) }]) }] : []),
  ]
}
export default {
  id: 'invite/typed', family: 'invite', name: 'Typed letter',
  is: 'A typed and stamped letter: a postage stamp with a small picture, plain typewriter words, day and place in two columns.', good: 'a dinner at home, a reunion, a house-warming, a memorial, a save the date', not: 'small children, a loud party',
  kinds: ['party-invitation', 'moving-announcement', 'save-the-date', 'wedding-invitation', 'birthday-invitation', 'graduation-announcement'], tags: ['plain', 'letter', 'vintage', 'remembrance', 'dinner'],
  takes: { who: 60, title: 44, notes: [0, 3], photo: false }, needs: ['title', 'day'], sizes: ['5x7', 'post', 'story', 'square'], ways: ['ltr'], pairs: PAIRS, pxUnit: (p) => p.width / 620,
  themes: { ink: { main: '#2e4057', accent: '#b23a2b', sun: '#e9b15c', paper: '#f8f3e7' }, moss: { main: '#3d5140', accent: '#a8482c', sun: '#e8b765', paper: '#f7f2e4' }, slate: { main: '#3b3a4c', accent: '#7c4a57', sun: '#e2b98b', paper: '#f7f4ee' }, navy: { main: '#1f3a5f', accent: '#c0392b', sun: '#efc06f', paper: '#faf6ec' } },
  scenes: { garden: { theme: 'moss', on: ['garden', 'country', 'dinner'] }, sea: { theme: 'navy', on: ['travel', 'beach', 'sea', 'abroad', 'save the date', 'moving'] }, winter: { theme: 'ink', on: ['winter', 'new year', 'december', 'january'] }, sill: { theme: 'slate', shows: ['mourning'], on: ['memorial', 'remembrance', 'died', 'celebration of life', 'funeral', 'in memory', 'passed away', 'wake', 'velorio', 'misa', 'homenaje', 'velatorio', 'enterro', 'obseques', 'beerdigung', 'trauerfeier'] } },
  one: page,
}
