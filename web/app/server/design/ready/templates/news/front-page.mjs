// "Front page": the news as a newspaper. A name between rules, one headline over the whole page, an engraved picture, columns
// with thin lines between them, a box, dates in a row. Black on newsprint with one red; prints well without color too.
import { Bleed, Line, Pic, Row, Stack, T, after } from '../../lib/flow.mjs'
import { feet } from '../../art/blocks.mjs'
import { textOf } from '../../art/bits.mjs'
import { face, said, w } from '../../lib/theme.mjs'
import { engraving } from '../../art/engraved.mjs'

const body = face('Literata', 400, [12.2, 13.4, 15.4], 1.38, { least: 11.6 }), label = face('Literata', 700, [10.8, 11.2, 12.2], 1.2, { caps: true, spacing: 0.08, least: 10.7 }), small = face('Literata', 500, [11.4, 12.4, 14], 1.3, { balance: true, keep: true, least: 11 }), intro = face('Literata', 400, [14.4, 18.5, 26], 1.38, { least: 13 }), told = face('Literata', 700, [14, 17.5, 24], 1.26, { balance: true, keep: true, least: 12 })
const PAIRS = {
  gloock: { mast: face('Gloock', 400, [70, 92, 118], 0.96, { lines: 1, give: 0.34 }), head: face('Gloock', 400, [36, 47, 62], 1.02, { lines: 3, balance: true, spacing: -0.01 }), deck: face('Literata', 400, [15, 17.5, 21], 1.28, { italic: true, balance: true, lines: 3 }), title: face('Gloock', 400, [17, 20, 25], 1.08, { lines: 3, balance: true, keep: true }), big: face('Gloock', 400, [30, 36, 46], 1), call: face('Gloock', 400, [19, 24, 34], 1.14, { lines: 3, balance: true }), body, label, small, intro, told },
  gothic: { mast: face('UnifrakturCook', 700, [62, 84, 108], 1, { lines: 1, give: 0.34 }), head: face('League Gothic', 400, [54, 74, 104], 0.94, { lines: 3, balance: true, caps: true }), deck: face('Literata', 400, [15, 17.5, 21], 1.28, { italic: true, balance: true, lines: 3 }), title: face('League Gothic', 400, [23, 27, 33], 1, { lines: 3, balance: true, keep: true }), big: face('League Gothic', 400, [36, 44, 56], 0.96), call: face('League Gothic', 400, [27, 35, 50], 1.02, { lines: 3, balance: true }), body, label, small, intro, told },
}
const none = { h: () => 0, put() {} }
const inM = (kid, gap) => Object.assign(Stack([kid], { pad: [0, 'M'] }), { after: gap })
const rule = (id, thick, gap) => inM(Line(id, 'ink', thick), gap)

/** One text over two columns, broken after a sentence near its middle. */
function halves(text) {
  const parts = String(text).match(/[^.!?]+[.!?]+["”’)]*\s*|[^.!?]+$/g) ?? [text]; let best = null, sum = 0
  for (let i = 0; i < parts.length - 1; i++) { sum += parts[i].length; const off = Math.abs(sum - text.length * 0.51); if (!best || off < best.off) best = { off, i } }
  return best && best.off < text.length * 0.16 ? [parts.slice(0, best.i + 1).join('').trim(), parts.slice(best.i + 1).join('').trim()] : null
}
const mast = (d) => [
  { h: (_, c) => 22 * c.u, put() {} },
  inM(Row([w('from', d.from, 'label', { lines: 2, part: 'Who it is from' }), w('issue', d.issue, 'label', { lines: 1, align: 'right', part: 'Issue' })], { cols: [1.5, 1], gap: 20 }), [8, 9, 12]),
  rule('mast_top', 2, [13, 16, 22]),
  inM(w('name', d.name, 'mast', { align: 'center', part: 'Name of the newsletter' }), [15, 18, 25]),
  { h: (_, c) => 5 * c.u, put() {} }, rule('mast_thick', 4, 3), rule('mast_thin', 2, [15, 19, 28]),
]
const headline = (d) => inM(Stack([d.lead.kicker && after(w('lead_kicker', d.lead.kicker, 'label', { align: 'center', color: 'accentWord', part: 'Lead story (label)' }), [9, 11, 15]), w('lead_title', d.lead.title, 'head', { align: 'center', part: 'Lead story headline' })].filter(Boolean)), [18, 24, 34])
const leadBody = (d, two) => { const { text, sample } = said(d.lead.body), cut = two && halves(text); return cut ? Row([w('lead_body', { text: cut[0], sample }, 'body', { part: 'Lead story' }), w('lead_body_2', { text: cut[1], sample }, 'body', { part: 'Lead story, second column' })], { gap: 22 }) : w('lead_body', d.lead.body, 'body', { part: 'Lead story' }) }
const pic = (d, h) => Pic(h, (x, y, W, H, c) => (d.photo ? { ...engraving('picture', d.lead.thing, [x, y, W, H], c), part: 'Photo', slot: 'picture' } : engraving('picture', d.lead.thing, [x, y, W, H], c)))
const facts = (d) => Stack(d.facts.slice(0, 4).map((f, i) => after(Stack([after(w(`fact${i + 1}_label`, f.label, 'label', { color: 'accentWord', part: `${f.label} (label)` }), [5, 6.5, 9]), w(`fact${i + 1}`, f.value, 'small', { quiet: 'soft', part: f.label })]), [11, 14, 22])), { id: 'facts', part: 'Box', fill: 'tint', pad: [[13, 16, 22], 15] })
const story = (s, i, o = {}) => { const id = `story${i + 2}`, part = `Story ${i + 2}`; return Stack([
  o.pic && s.thing ? after(Pic(o.pic, (x, y, W, H, c) => engraving(`${id}_picture`, s.thing, [x, y, W, H], c, { small: true })), [10, 13, 18]) : null,
  after(w(`${id}_title`, s.title, 'title', { part: `${part} headline` }), [8, 10, 14]), w(`${id}_body`, s.body, 'body', { part, quiet: 'soft' })]) }
/** What the reader is asked to do, between two rules of its own. */
const ask = (d) => (d.ask ? Stack([Line('ask_top', 'accentWord', 4), { h: (_, c) => (12 + 10 * c.g) * c.u, put() {} }, w('ask', d.ask, 'call', { align: 'center', color: 'accentWord', part: 'What we ask' }), { h: (_, c) => (13 + 10 * c.g) * c.u, put() {} }, Line('ask_foot', 'accentWord', 4)]) : null)
/** The facts in one row, ruled apart: for a page whose lead is all it says. */
const factsAcross = (d) => { const some = d.facts?.slice(0, 4) ?? []; return some.length ? Row(some.map((f, i) => Stack([after(w(`fact${i + 1}_label`, f.label, 'label', { color: 'accentWord', part: `${f.label} (label)` }), [7, 9, 13]), w(`fact${i + 1}`, f.value, 'told', { quiet: 'soft', part: f.label })])), { gap: 30, rules: 'facts' }) : null }
/** The lead with nothing beside it: short words large and in the middle, long ones over two columns. */
const said1 = (d) => (said(d.lead.body).text.length < 300 ? w('lead_body', d.lead.body, 'intro', { align: 'center', part: 'Lead story' }) : leadBody(d, true))
const columns = (d, from, many, o) => { const n = d.stories.some((s) => /\S{20}/.test(textOf(s.title))) ? Math.min(2, many) : many, rows = []; // (a very long word in a headline: two beside each other, not three)
  for (let i = from; i < d.stories.length; i += n) { const some = d.stories.slice(i, i + n).map((s, k) => story(s, i + k, o)); while (rows.length && some.length < n) some.push(Object.assign({ h: () => 0, put() {} })); rows.push(after(Row(some, { gap: 30, rules: `col${i}` }), [15, 20, 30])) } return Stack([...rows, { h: (_, c) => 12 * c.u, put() {} }]) }
const dates = (d, most) => { const list = d.dates.slice(0, most); return !list.length ? none : Stack([
  Line('dates_top', 'ink', 3), { h: (_, c) => 11 * c.u, put() {} },
  after(w('dates_title', d.labels.dates, 'label', { color: 'accentWord', part: 'Dates (label)' }), [10, 13, 18]),
  ...[0, 4].filter((a) => a < list.length).map((a) => after(Row([...list.slice(a, a + 4).map((x, i) => Stack([after(w(`date${a + i + 1}_day`, x.day, 'big', { quiet: 'quiet', part: `Date ${a + i + 1}` }), [6, 7, 10]), after(w(`date${a + i + 1}_month`, x.month, 'label', { color: 'quiet', part: `Date ${a + i + 1} month` }), [6, 8, 11]), w(`date${a + i + 1}_what`, x.what, 'small', { quiet: 'soft', part: `Date ${a + i + 1} what` })])), ...(a && list.length < a + 4 ? Array(a + 4 - list.length).fill(none) : [])], { gap: 26, rules: `d${a}` }), [13, 16, 24])),
]) }
const foot = (d) => !d.reach && !d.reach2 ? [{ h: (_, c) => 14 * c.u, put() {} }] : [rule('foot', 2, [9, 10, 13]), inM(feet(d, { quiet: 'quiet' }), 0), { h: (_, c) => 24 * c.u, put() {} }]

function pages(d) {
  const n = d.stories.length, f = d.facts?.length, out = [], cols = d.narrow ? 2 : 3
  const page = (name, kids) => out.push({ name, tree: Stack([...mast(d), headline(d), ...kids, ...(d.ask ? [inM(ask(d), [13, 17, 25])] : []), ...(d.dates.length ? [inM(dates(d, d.narrow ? 4 : 8), [12, 15, 22])] : []), ...foot(d)]) })
  const stories = (from, n2, o) => (n > from ? [rule('mid', 2, [13, 17, 25]), inM(columns(d, from, n2, o), [2, 3, 6])] : [])
  if (d.narrow) { for (const h of [[150, 210, 330], [90, 120, 170]]) page('narrow', [inM(pic(d, h), [14, 18, 26]), inM(leadBody(d, true), [14, 18, 26]), f ? inM(facts(d), [14, 18, 26]) : null, ...stories(0, 2, {})].filter(Boolean)); return out }
  // (one thing to tell: the picture as wide as the page, its words large, its facts in a row)
  if (!n) for (const [k, h] of [[330, 450, 640], [230, 300, 420]].entries()) page(`${k} the lead alone`, [inM(pic(d, h), [17, 23, 34]), Object.assign(Stack([said1(d)], { pad: [0, 78] }), { after: [17, 24, 36] }), ...(f ? [rule('facts_top', 2, [13, 17, 25]), inM(factsAcross(d), [15, 20, 30])] : [])])
  for (const [k, h] of [[190, 250, 400], [130, 160, 230]].entries()) {
    // the box and the first story stand beside the lead; or the box alone
    if (f && n) page(`${k} story beside`, [inM(Row([Stack([after(pic(d, h.map((v) => v + 40)), [14, 17, 24]), leadBody(d, true)]), Stack([after(facts(d), [16, 20, 30]), story(d.stories[0], 0, { pic: k ? null : [44, 84, 170] })], { fills: true })], { cols: [2.04, 1], gap: 30, rules: 'lead' }), [15, 19, 28]), ...stories(1, n - 1 >= 3 || n === 2 ? Math.min(3, n - 1) : 2, { pic: n === 3 && !k ? [70, 100, 170] : null })])
    if (n || f) page(`${k} plain`, [inM(f ? Row([Stack([after(pic(d, h.map((v) => v + 20)), [14, 17, 24]), leadBody(d, true)]), facts(d)], { cols: [2.4, 1], gap: 26 }) : Stack([after(pic(d, h.map((v) => v + 40)), [14, 17, 24]), leadBody(d, true)]), [15, 19, 28]), ...stories(0, Math.min(cols, Math.max(1, n === 4 ? 2 : n)), { pic: n === 3 && !k ? [60, 90, 160] : null })])
  }
  return out
}
/** What did not go in front: the name small, the other stories, the dates. */
function inside(d, from) {
  const strip = [{ h: (_, c) => 26 * c.u, put() {} }, inM(Row([w('name', d.name, 'title', { lines: 1, part: 'Name of the newsletter' }), w('issue', d.issue, 'label', { lines: 1, align: 'right', part: 'Issue' })], { cols: [1.6, 1], gap: 20 }), [10, 12, 16]), rule('strip_thick', 4, 3), rule('strip_thin', 2, [18, 24, 36])], rest = d.stories.length - from
  return [[80, 130, 280], null].map((h, k) => ({ name: `page 2 ${k}`, tree: Stack([...strip, ...(rest ? [inM(columns(d, from, rest === 1 ? 1 : rest === 3 ? 3 : 2, { pic: h }), [18, 24, 40])] : []), ...(d.ask ? [inM(ask(d), [14, 18, 26])] : []), ...(d.dates.length ? [inM(dates(d, 8), [14, 18, 26])] : []), ...foot(d)]) }))
}
function front(d, k) {
  const on = [rule('on', 2, [9, 10, 13]), inM(T('inside', d.labels.inside ?? 'More inside', 'label', { color: 'accentWord', part: 'More inside' }), 0), { h: (_, c) => 24 * c.u, put() {} }], f = d.facts?.length
  return [[190, 250, 400], [130, 170, 260]].map((h, i) => ({ name: `cover ${k} ${i}`, tree: Stack([...mast(d), headline(d), inM(f ? Row([Stack([after(pic(d, h), [14, 17, 24]), leadBody(d, true)]), facts(d)], { cols: [1.75, 1], gap: 22 }) : Stack([after(pic(d, h), [14, 17, 24]), leadBody(d, true)]), [15, 19, 28]), ...(k ? [rule('mid', 2, [13, 17, 25]), inM(columns({ ...d, stories: d.stories.slice(0, k) }, 0, Math.min(3, k), {}), [6, 8, 14])] : []), ...on]) }))
}
/** A post or a story: the name, the picture, the headline, the facts. */
function screens(d, c) {
  const tall = c.page.height > c.page.width * 1.6, some = d.facts?.slice(0, 2) ?? []
  return [[180, 235, 420], [150, 190, 260]].map((h, k) => ({ name: `screen ${k}`, tree: Stack([
    { h: () => (tall ? 200 : 52), put() {} }, inM(w('name', d.name, 'big', { align: 'center', lines: 1, part: 'Name of the newsletter' }), [10, 12, 16]), rule('mast_thick', 7, 5), rule('mast_thin', 2, [12, 15, 22]),
    inM(pic(d, h), [14, 18, 26]), inM(w('lead_title', d.lead.title, 'head', { align: 'center', part: 'Lead story headline' }), [13, 17, 24]), k ? none : inM(w('lead_body', d.lead.body, 'small', { align: 'center', color: 'soft', part: 'Lead story' }), [13, 17, 24]),
    ...(some.length ? [rule('mid', 2, [11, 14, 18]), inM(Row(some.map((f, i) => Stack([after(w(`fact${i + 1}_label`, f.label, 'label', { color: 'accentWord', part: `${f.label} (label)` }), [6, 7, 9]), w(`fact${i + 1}`, f.value, 'small', { part: f.label })])), { gap: 26, rules: 'f' }), [12, 15, 22])] : []),
    d.ask ? inM(w('ask', d.ask, 'call', { align: 'center', color: 'accentWord', part: 'What we ask' }), [12, 15, 22]) : none,
    tall ? Bleed(Stack([d.reach && after(w('reach', d.reach, 'small', { align: 'center', color: 'onBand', quiet: 'onBandQuiet', part: 'How to reach us' }), [8, 10, 14]), d.reach2 && w('reach2', d.reach2, 'small', { align: 'center', color: 'onBand', quiet: 'onBandQuiet', part: 'Web or phone' }), { h: () => 230, put() {} }], { id: 'foot', part: 'Band', fill: 'main', pad: [30, 'M'] })) : { h: () => 30, put() {} }]) }))
}
export default {
  id: 'news/front-page', family: 'news', name: 'Front page',
  is: 'A real newspaper page: name between rules, one large headline, an engraved picture, columns and a box.', good: 'a club, a neighborhood, a school, a family, a company with news; a dry sense of humor', not: 'a sad message, small children',
  kinds: ['newsletter', 'class-newsletter', 'newspaper'], tags: ['classic', 'witty', 'print', 'one color'],
  takes: { stories: [0, 9], dates: [0, 8], facts: [0, 4], photo: [0, 1], title: 110, name: 44 }, needs: ['name', 'lead'],
  sizes: ['letter', 'a4', 'booklet', 'post', 'story'], ways: ['ltr'], picks: 'thing',
  pairs: PAIRS, themes: { newsprint: { main: '#1d1b19', accent: '#b3261e', sun: '#d9b45a', paper: '#f8f3e7' }, salmon: { main: '#23201f', accent: '#8c1d40', sun: '#d99a5a', paper: '#fdeedd' }, blue: { main: '#14233f', accent: '#1f5fa8', sun: '#d9b45a', paper: '#f6f5ef' } },
  one: (d, c) => (c.page.unit === 'px' ? screens(d, c) : pages(d)),
  two: (d) => [6, 4, 3, 2, 0].filter((k) => k <= d.stories.length).map((k) => [front(d, k), inside(d, k)]),
}
