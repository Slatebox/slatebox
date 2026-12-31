// "Parish press": a small local paper in black and one color. The name in the middle between rules, a linocut under it, ruled
// columns, the dates in a framed table. It prints well on any copier. Content: families.mjs, `news`.
import { Pic, Row, Stack } from '../../lib/flow.mjs'
import { face, said, w } from '../../lib/theme.mjs'
import { linoThing, linocut } from '../../art/lino.mjs'
import { after, Boxed, Double, feet, Gap, M, Rows, Rule, Tile, nothing } from '../../art/blocks.mjs'

const label = face('Libre Franklin', 700, [10.7, 11, 12], 1.25, { caps: true, spacing: 0.09, least: 10.7 }), monthly = face('Libre Franklin', 700, [10.7, 11, 12], 1.25, { caps: true, spacing: 0.03, least: 10.7 }), small = face('Libre Franklin', 500, [11.6, 12.4, 14.4], 1.36, { least: 11 }), told = face('Libre Franklin', 600, [14, 17, 23], 1.28, { least: 12, balance: true })
const PAIRS = {
  newsreader: { mast: face('Newsreader', 600, [72, 96, 126], 0.98, { lines: 1, give: 0.4, spacing: -0.025 }), head: face('Newsreader', 600, [30, 37, 48], 1.05, { lines: 3, balance: true, spacing: -0.015 }), title: face('Newsreader', 700, [16.5, 18.6, 22], 1.12, { lines: 3, balance: true, keep: true, spacing: -0.005 }), body: face('Newsreader', 400, [13, 14.2, 16.4], 1.38, { least: 12.2 }), intro: face('Newsreader', 400, [14.4, 17, 22], 1.36, { least: 13 }), alone: face('Newsreader', 400, [16, 21, 29], 1.36, { least: 14 }), huge: face('Newsreader', 600, [36, 50, 76], 1.02, { lines: 4, balance: true, spacing: -0.02 }), call: face('Newsreader', 700, [19, 24, 34], 1.14, { lines: 3, balance: true, spacing: -0.01 }), big: face('Newsreader', 600, [21, 25, 34], 1), label, month: monthly, small, told },
  slab: { mast: face('Zilla Slab', 700, [70, 92, 122], 0.98, { lines: 1, give: 0.4, spacing: -0.02 }), head: face('Zilla Slab', 700, [29, 35, 46], 1.06, { lines: 3, balance: true, spacing: -0.01 }), title: face('Zilla Slab', 700, [16.5, 18.6, 22], 1.12, { lines: 3, balance: true, keep: true }), body: face('Newsreader', 400, [13, 14.2, 16.4], 1.38, { least: 12.2 }), intro: face('Newsreader', 400, [14.4, 17, 22], 1.36, { least: 13 }), alone: face('Newsreader', 400, [16, 21, 29], 1.36, { least: 14 }), huge: face('Zilla Slab', 700, [35, 48, 72], 1.02, { lines: 4, balance: true, spacing: -0.015 }), call: face('Zilla Slab', 700, [18, 23, 33], 1.16, { lines: 3, balance: true }), big: face('Zilla Slab', 700, [21, 25, 34], 1), label, month: monthly, small, told },
}
const picture = (d, h) => Pic(h, d.photo ? (...at) => ({ ...linocut(d.scene)(...at), part: 'Photo', slot: 'picture' }) : linocut(d.scene))

const top = (d) => Stack([
  after(Row([w('from', d.from, 'label', { lines: 2, quiet: 'soft', part: 'Who it is from' }) ?? nothing, w('issue', d.issue, 'label', { lines: 1, align: 'right', part: 'Issue' }) ?? nothing], { cols: [1.5, 1], gap: 20 }), [10, 12, 15]),
  after(Double('top'), [19, 24, 30]), after(w('name', d.name, 'mast', { align: 'center', part: 'Name of the newsletter' }), [18, 23, 30]), Rule('under', { color: 'ink', thick: 1.6 }),
])
const fact = (f, i) => Stack([after(w(`fact${i + 1}_label`, f.label, 'label', { color: 'accentWord', part: `${f.label} (label)` }), [6, 7.5, 10]), w(`fact${i + 1}`, f.value, 'small', { quiet: 'soft', part: f.label })])
const facts = (d) => Stack(d.facts.slice(0, 4).flatMap((f, i) => [after(Rule(`fact${i + 1}_line`, { color: 'ink', thick: i ? 1.2 : 3 }), [9, 11, 15]), after(fact(f, i), [11, 14, 22])]), { fills: true })
const head = (d, align = 'center') => Stack([after(w('lead_kicker', d.lead.kicker, 'label', { align, color: 'accentWord', part: 'Lead story (label)' }), [10, 12, 16]), w('lead_title', d.lead.title, 'head', { align, part: 'Lead story headline' })])
const body = (d, role = 'intro') => w('lead_body', d.lead.body, role, { quiet: 'soft', part: 'Lead story' })
/** The lead: its headline over the whole width or over its text, the facts in a ruled column beside it. */
const lead = (d, wide) => d.facts?.length
  ? wide ? Stack([after(head(d), [16, 20, 28]), Row([body(d), facts(d)], { cols: [2, 1], gap: 30 })]) : Row([Stack([after(head(d, 'left'), [14, 17, 24]), body(d, 'body')]), facts(d)], { cols: [2, 1], gap: 30 })
  : Stack([after(head(d), [16, 20, 28]), body(d)])
/** The lead when it is all there is: large, its facts in ruled columns under it. */
const alone = (d) => { const some = d.facts?.slice(0, 4) ?? [], one = (f, i) => Stack([after(w(`fact${i + 1}_label`, f.label, 'label', { color: 'accentWord', part: `${f.label} (label)` }), [7, 9, 12]), w(`fact${i + 1}`, f.value, 'told', { quiet: 'soft', part: f.label })]), short = said(d.lead.body).text.length < 200
  return Stack([after(w('lead_kicker', d.lead.kicker, 'label', { align: 'center', color: 'accentWord', part: 'Lead story (label)' }), [10, 13, 19]), after(w('lead_title', d.lead.title, 'huge', { align: 'center', part: 'Lead story headline' }), [16, 22, 32]), after(Stack([w('lead_body', d.lead.body, 'alone', { align: short ? 'center' : 'left', quiet: 'soft', part: 'Lead story' })], { pad: [0, d.narrow ? 0 : 36] }), [18, 25, 38]), some.length ? after(Rule('facts_line', { color: 'ink', thick: 3 }), [13, 17, 24]) : null, some.length ? Rows(some.map(one), d.narrow ? 2 : some.length, { gap: 30, rules: 'facts' }) : null]) }
/** What the reader is asked to do, in a frame of the page's color. */
const ask = (d) => (d.ask ? Boxed('ask_frame', w('ask', d.ask, 'call', { align: 'center', color: 'accentWord', part: 'What we ask' }), { pad: [[17, 21, 32], 24], line: 'accent', wide: 3, part: 'Frame' }) : null)
const story = (s, i, { tile = null, id = `story${i + 2}`, part = `Story ${i + 2}` } = {}) => Stack([tile && s.thing ? after(Pic(tile, linoThing(`${id}_picture`, s.thing)), [11, 13, 18]) : null, after(w(`${id}_title`, s.title, 'title', { part: `${part} headline`, quiet: 'soft' }), [8, 10, 14]), w(`${id}_body`, s.body, 'body', { part, quiet: 'soft' })])
const beside = (s, i, share = 0.62) => (s.thing ? Row([Tile(1.04, linoThing(`story${i + 2}_picture`, s.thing)), story(s, i)], { cols: [share, 1.6], gap: 16 }) : story(s, i))
const month = (x, i, align) => w(`date${i + 1}_month`, x.month, 'month', { align, color: 'accentWord', part: `Date ${i + 1} month` })
const one = (x, i) => Row([Stack([after(w(`date${i + 1}_day`, x.day, 'big', { align: 'center', quiet: 'soft', part: `Date ${i + 1}` }), [5, 6, 8]), month(x, i, 'center')]), Stack([Gap(2), w(`date${i + 1}_what`, x.what, 'small', { quiet: 'soft', part: `Date ${i + 1} what` })])], { cols: [1.1, 2.1], gap: 12 })
const under = (x, i) => Stack([after(w(`date${i + 1}_day`, x.day, 'big', { quiet: 'soft', part: `Date ${i + 1}` }), [5, 6, 8]), after(month(x, i, 'left'), [7, 9, 12]), w(`date${i + 1}_what`, x.what, 'small', { quiet: 'soft', part: `Date ${i + 1} what` })])
/** 1 to 3 beside each other, 4 and 8 under their day in fours, 5 and 6 in threes; a narrow page in pairs. */
const dates = (d, narrow) => { const k = d.dates.length, n = narrow ? Math.min(2, k) : k === 4 || k > 6 ? 4 : Math.min(3, k); return k ? Boxed('dates', Stack([after(w('dates_title', d.labels.dates, 'label', { align: 'center', color: 'ink', part: 'Dates (label)' }), [12, 14, 20]), after(Rule('dates_line', { color: 'ink', thick: 1.2 }), [13, 16, 24]), Rows(d.dates.slice(0, 8).map(n === 4 || d.dates.some((x) => String(x.month?.text ?? x.month ?? '').length > 7) ? under : one), n, { gap: 26, down: [13, 17, 26], rules: 'dates_rule' })]), { pad: [[14, 16, 24], 20], part: 'Dates' }) : null }
const foot = (d) => (d.reach || d.reach2 ? Stack([after(Rule('foot', { color: 'ink', thick: 1.6 }), [10, 12, 15]), feet(d)]) : null)

const g = [15, 19, 28]
function sheets(d) {
  const n = d.stories.length, out = [], narrow = d.narrow
  const page = (name, h, wide, rest) => out.push({ name, tree: Stack([Gap(36), M(top(d), [12, 15, 20]), M(picture(d, h), g), M(wide === 'alone' ? alone(d) : lead(d, wide), g), ...rest, ...(d.ask ? [M(ask(d), g)] : []), ...(d.dates.length ? [M(dates(d, narrow), g)] : []), M(foot(d) ?? nothing), Gap(26)]) })
  const line = (k) => M(Rule(`rule${k}`, { color: 'ink', thick: 1.6 }), g), S = (kid) => M(kid, g)
  for (const [k, h] of [[0, [200, 270, 390]], [1, [160, 205, 270]]]) for (const wide of k ? [false, true] : [true, false]) {
    const at = `${k ? 'low' : 'high'}${wide ? ', wide' : ''}`
    if (n === 0) { if (wide) page(`${at}, large`, k ? [230, 310, 460] : [330, 450, 660], 'alone', []); if (d.facts?.length) page(`${at}, lead alone`, [h[0] * 1.5, h[1] * 1.7, 640], wide, []) }
    if (n === 1) page(`${at}, one`, h.map((v) => v * 1.15), wide, [line(k), S(beside(d.stories[0], 0, String(d.stories[0].body?.text ?? d.stories[0].body ?? '').length < 130 ? 0.36 : 0.62))])
    if (n === 2) { page(`${at}, two with pictures`, h, wide, [line(k), S(Row(d.stories.map((s, i) => beside(s, i)), { gap: 34, rules: 'two' }))]); page(`${at}, two tiles`, h, wide, [line(k), S(Row(d.stories.map((s, i) => story(s, i, { tile: [84, 110, 170] })), { gap: 34, rules: 'two' }))]) }
    if (n === 3 && !narrow) { page(`${at}, three tiles`, h.map((v) => v * 0.84), wide, [line(k), S(Row(d.stories.map((s, i) => story(s, i, { tile: [66, 88, 140] })), { gap: 34, rules: 'three' }))]); page(`${at}, three plain`, h, wide, [line(k), S(Row(d.stories.map((s, i) => story(s, i)), { gap: 34, rules: 'three' }))]) }
    if (n > 3 || (n === 3 && narrow)) { page(`${at}, pairs with pictures`, h, wide, [line(k), S(Rows(d.stories.map((s, i) => beside(s, i)), 2, { gap: 34, rules: 'pair' }))]); page(`${at}, ${n > 4 ? 'threes' : 'pairs'} plain`, h, wide, [line(k), S(Rows(d.stories.map((s, i) => story(s, i)), n > 4 && !narrow ? 3 : 2, { gap: 34, rules: 'plain' }))]) }
  }
  return out
}
/** A post or a story: the paper's front, the lead and its facts. */
function screens(d, page) {
  const tall = page.height > page.width * 1.6, open = (d.facts ?? []).filter((f) => f.value?.sample).slice(2), facts = (d.facts ?? []).filter((f) => !open.includes(f)).slice(0, 4) // (few words: no more than two of them ours)
  const rows = facts.length ? Rows(facts.map((f, i) => Stack([after(Rule(`fact${i + 1}_line`, { color: 'ink', thick: 2.4 }), [8, 9, 12]), fact(f, i)])), facts.length === 3 && !tall ? 3 : 2, { gap: 22, down: [12, 15, 22] }) : null
  return [0, 1].map((k) => ({ name: `screen ${k}`, tree: Stack([Gap(tall ? 104 : 24), M(Stack([after(w('from', d.from, 'label', { align: 'center', lines: 1, quiet: 'soft', part: 'Who it is from' }), [9, 10, 12]), after(Double('top', { up: 4 }), [14, 17, 24]), after(w('name', d.name, 'mast', { align: 'center', part: 'Name of the newsletter' }), [13, 16, 22]), Rule('under', { color: 'ink', thick: 1.6 })]), [11, 13, 18]), M(picture(d, tall ? [240, 330, 560] : k ? [150, 200, 330] : [190, 260, 430]), [15, 19, 28]),
    M(head(d), [12, 15, 22]), k ? null : M(body(d), [14, 18, 26]), rows ? M(rows, [13, 16, 24]) : null, d.ask ? M(w('ask', d.ask, 'title', { align: 'center', color: 'accentWord', part: 'What we ask' }), [13, 16, 24]) : null, M(w('reach', d.reach, 'small', { align: 'center', color: 'accentWord', quiet: 'soft', part: 'How to reach us' }) ?? nothing), Gap(tall ? 100 : 22)]) }))
}
const strip = (d) => Stack([after(Row([w('name', d.name, 'title', { lines: 1, part: 'Name of the newsletter' }), w('issue', d.issue, 'label', { lines: 1, align: 'right', part: 'Issue' }) ?? nothing], { cols: [1.6, 1], gap: 20 }), [9, 11, 14]), Double('strip', { up: 4 })])
function firsts(d, k) {
  const some = d.stories.slice(0, k), on = M(w('inside', d.labels.inside, 'label', { align: 'center', color: 'accentWord', part: 'More inside' }) ?? nothing)
  return [true, false].map((wide) => ({ name: `cover, ${k} more${wide ? ', wide' : ''}`, tree: Stack([Gap(36), M(top(d), [12, 15, 20]), M(picture(d, [280, 360, 520]), g), M(lead(d, wide), g), ...(k ? [M(Rule('rule', { color: 'ink', thick: 1.6 }), g), M(Rows(some.map((s, i) => beside(s, i)), Math.min(2, k), { gap: 34, rules: 'pair' }), g)] : []), on, Gap(28)]) }))
}
function insides(d, from) {
  const rest = d.stories.slice(from).map((s, i) => [s, from + i]), tail = [...(d.ask ? [M(ask(d), g)] : []), ...(d.dates.length ? [M(dates(d, true), g)] : []), M(foot(d) ?? nothing), Gap(26)], start = [Gap(36), M(strip(d), [20, 26, 38])], gap = [18, 26, 46]
  if (!rest.length) return [{ name: 'dates', tree: Stack([...start, ...tail]) }]
  return [{ name: 'tiles', tree: Stack([...start, M(Rows(rest.map(([s, i]) => story(s, i, { tile: [100, 160, 320] })), Math.min(2, rest.length), { gap: 34, down: gap, rules: 'in' }), gap), ...tail]) }, { name: 'beside', tree: Stack([...start, M(Rows(rest.map(([s, i]) => beside(s, i)), 1, { down: gap }), gap), ...tail]) }, { name: 'plain', tree: Stack([...start, M(Rows(rest.map(([s, i]) => story(s, i)), Math.min(2, rest.length), { gap: 34, down: gap, rules: 'in' }), gap), ...tail]) }]
}
export default {
  id: 'news/parish-press', family: 'news', name: 'Parish press',
  is: 'A small local paper in black and one color, with a linocut under the name and ruled columns. Prints well on any copier.',
  good: 'a parish, a village, a club, a union, a small press; much text', not: 'children, a loud sale',
  kinds: ['newsletter', 'class-newsletter'], tags: ['calm', 'print', 'traditional', 'community', 'text'],
  takes: { stories: [0, 6], dates: [0, 8], facts: [0, 4], photo: [0, 1], title: 110, name: 44 }, needs: ['name', 'lead'],
  sizes: ['letter', 'a4', 'booklet', 'post', 'story'], ways: ['ltr'], pairs: PAIRS, margin: 48,
  themes: { red: { main: '#1c1b19', accent: '#b5321f', sun: '#d9a441', paper: '#fbf8f1' }, green: { main: '#1a1e1b', accent: '#2f6b4a', sun: '#c99b3a', paper: '#faf8f0' }, blue: { main: '#171c26', accent: '#2b5f96', sun: '#c99b3a', paper: '#f9f8f3' }, plum: { main: '#1f1a20', accent: '#7a3b63', sun: '#c99b3a', paper: '#fbf7f2' } },
  scenes: { morning: { theme: 'red', on: [] }, parish: { theme: 'red', shows: ['church'], on: ['church', 'parish', 'chapel'] }, snow: { theme: 'blue', shows: ['a sled'], on: ['sled', 'sledding', 'toboggan', 'snow day'] }, firs: { theme: 'blue', on: ['snow', 'winter', 'ski', 'january', 'december'] }, candle: { theme: 'plum', on: ['memorial', 'remembrance', 'vigil', 'advent', 'died', 'farewell'] } },
  one: (d, c) => (c.page.unit === 'px' ? screens(d, c.page) : sheets(d)),
  two: (d) => [4, 3, 2, 1, 0].filter((k) => k <= d.stories.length).map((k) => [firsts(d, k), insides(d, k)]),
}
