// "Hillside": the news over one wide drawn picture that runs into the page. The lead with its facts beside it, the other stories
// in a row with a drawing each, dates to remember on a band, and how to reach us. Content is data (families.mjs, `news`); nothing
// here knows the person's words. The complete example of the form in w9/design-leap/PLAN.md.
import { Bleed, Line, Pic, Row, Stack, T, after } from '../../lib/flow.mjs'
import { feet } from '../../art/blocks.mjs'
import { art, face, landscape, said, thing, w } from '../../lib/theme.mjs'
import { SCENES as CHURCH, SPOTS, brushes, spotMarks } from '../../art/church.mjs'
import { DOINGS } from '../../art/doings.mjs'
import { PLACES } from '../../art/town.mjs'
import { rect } from '../../../../../imports/api/common/design/lines.mjs'

const SCENES = { ...CHURCH, ...PLACES, ...DOINGS }
// ---- type
const PAIRS = {
  gloock: { mast: face('Gloock', 400, [84, 104, 124], 0.98, { lines: 1, give: 0.4 }), head: face('Gloock', 400, [32, 39, 50], 1.06, { lines: 3, balance: true }), title: face('Gloock', 400, [17, 19.5, 23], 1.12, { lines: 3, balance: true, keep: true }), body: face('Literata', 400, [12.4, 13.8, 16], 1.42, { least: 11.8 }), intro: face('Literata', 400, [14.4, 18.5, 25], 1.42, { least: 13 }), huge: face('Gloock', 400, [36, 50, 78], 1.04, { lines: 4, balance: true }), call: face('Gloock', 400, [18, 23, 32], 1.16, { lines: 3, balance: true }), told: face('Work Sans', 600, [14, 17.5, 24], 1.26, { balance: true, keep: true, least: 12 }), big: face('Gloock', 400, [34, 42, 54], 1), label: face('Work Sans', 700, [10.7, 10.9, 11.8], 1.2, { caps: true, spacing: 0.09, least: 10.7 }), small: face('Work Sans', 500, [10.8, 11.6, 13], 1.34, { balance: true, keep: true, least: 10.8 }) },
  bricolage: { mast: face('Bricolage Grotesque', 800, [84, 104, 124], 0.94, { lines: 1, give: 0.4, spacing: -0.045 }), head: face('Bricolage Grotesque', 800, [31, 38, 48], 1.03, { lines: 3, balance: true, spacing: -0.03 }), title: face('Bricolage Grotesque', 700, [16.5, 19, 22], 1.12, { lines: 3, balance: true, keep: true, spacing: -0.015 }), body: face('Literata', 400, [12.4, 13.8, 16], 1.42, { least: 11.8 }), intro: face('Literata', 400, [14.4, 18.5, 25], 1.42, { least: 13 }), huge: face('Bricolage Grotesque', 800, [35, 48, 74], 1, { lines: 4, balance: true, spacing: -0.035 }), call: face('Bricolage Grotesque', 700, [17.5, 22.5, 31], 1.14, { lines: 3, balance: true, spacing: -0.02 }), told: face('Work Sans', 600, [14, 17.5, 24], 1.26, { balance: true, keep: true, least: 12 }), big: face('Bricolage Grotesque', 800, [34, 42, 54], 1, { spacing: -0.04 }), label: face('Work Sans', 700, [10.7, 10.9, 11.8], 1.2, { caps: true, spacing: 0.09, least: 10.7 }), small: face('Work Sans', 500, [10.8, 11.6, 13], 1.34, { balance: true, keep: true, least: 10.8 }) },
}

// ---- pictures
const scene = (name, d) => (x, y, w, h, c) => (d.photo ? { ...landscape(SCENES[name], [x, y, w, h], c), part: 'Photo', slot: 'picture' } : landscape(SCENES[name], [x, y, w, h], c))
/** A story's drawing on its tile, one note: one of this template's own spots, else one of our drawn things. */
const spot = (id, name, tone) => (x, y, w, h, c) => {
  if (!SPOTS[name]) return thing(`${id}_picture`, name, [x, y, w, h], c, { tile: 'main' })
  const p = brushes(c.color), k = Math.min(h / 142, w / 186), vw = w / k, vh = h / k
  return art(`${id}_picture`, 'Picture', [x, y, w, h], [-vw / 2, -vh / 2 - 2, vw, vh], rect(-vw / 2 - 1, -vh / 2 - 3, vw + 2, vh + 2, p.fill(tone)) + spotMarks(name, p), SPOTS[name], c)
}
// ---- parts
const TONES = { notes: 'main', pot: 'hill1', hands: 'leaf', books: 'hill1', candle: 'main', mittens: 'hill1', flag: 'main' }, toneOf = (s) => TONES[s.spot] ?? 'main'

const top = (d, h, name) => Bleed(Pic(h, (x, y, W, H, c) => {
  const out = d.photo ? [{ id: 'sky', part: 'Sky', x, y, w: W, h: Math.round(H * 7.5) / 10, style: { backgroundColor: c.color.main } }] : []
  const m = c.margin, from = w('from', d.from, 'label', { lines: 2 }), line = 32 * c.u + (from ? Math.max(0, from.h(((W - 2 * m - 20 * c.u) * 1.45) / 2.45, c) - 10 * c.u) : 0), name2 = w('name', d.name, 'mast', { align: 'center', color: 'onBand', part: 'Name of the newsletter' })
  const mh = name2.h(W - 2 * m, c), picTop = d.photo ? m + line + mh + 26 * c.u : 0
  out.push(...[scene(name, d)(x, y + picTop, W, H - picTop, { ...c, free: m * 0.86 + line + mh + 26 * c.u })])
  Row([w('from', d.from, 'label', { lines: 2, color: 'onBand', part: 'Who it is from' }), w('issue', d.issue, 'label', { lines: 1, align: 'right', color: 'onBand', part: 'Issue' })], { gap: 20, cols: [1.45, 1] }).put(m, y + m * 0.86, W - 2 * m, 10, c, out)
  name2.put(m, y + m * 0.86 + line, W - 2 * m, mh, c, out)
  return out
}))
const head = (d, h, name) => after(top(d, d.photo ? h.map((v) => v + 60) : h, name), d.photo ? [18, 24, 40] : [12, 18, 30])
const facts = (d) => Stack([
  ...d.facts.slice(0, 4).map((f, i) => after(Stack([w(`fact${i + 1}_label`, f.label, 'label', { color: 'accentWord', part: `${f.label} (label)` }), w(`fact${i + 1}`, f.value, 'small', { quiet: 'soft', part: f.label })], { gap: [6, 7.5, 10] }), [12, 16, 30])),
], { id: 'facts', part: 'Facts', fill: 'tint', pad: [[15, 19, 26], 18], fills: true, middle: true })
const lead = (d, cols = [1.72, 1]) => {
  const words = Stack([after(w('lead_kicker', d.lead.kicker, 'label', { color: 'accentWord', part: 'Lead story (label)' }), [10, 13, 18]), after(w('lead_title', d.lead.title, 'head', { part: 'Lead story headline' }), [15, 19, 26]), w('lead_body', d.lead.body, 'body', { quiet: 'soft', part: 'Lead story' })].filter(Boolean))
  if (d.facts?.length === 1) return Row([words, Stack([after(w('fact1_label', d.facts[0].label, 'label', { color: 'accentWord', part: `${d.facts[0].label} (label)` }), [8, 10, 13]), w('fact1', d.facts[0].value, 'title', { quiet: 'soft', part: d.facts[0].label })])], { cols: [2, 1], gap: 34, rules: 'lead' })
  return d.facts?.length ? Row([words, facts(d)], { cols, gap: 30 }) : d.narrow ? words : parted(d)
}
/** The lead when it is all there is: large, in the middle of the page, its facts in a row on a band under it. */
const alone = (d) => Stack([after(w('lead_kicker', d.lead.kicker, 'label', { align: 'center', color: 'accentWord', part: 'Lead story (label)' }), [10, 14, 20]), after(w('lead_title', d.lead.title, 'huge', { align: 'center', part: 'Lead story headline' }), [16, 22, 34]), w('lead_body', d.lead.body, 'intro', { align: said(d.lead.body).text.length < 180 ? 'center' : 'left', quiet: 'soft', part: 'Lead story' })])
const factsAcross = (d) => { const some = d.facts?.slice(0, 4) ?? [], one = (f, i) => Stack([after(w(`fact${i + 1}_label`, f.label, 'label', { color: 'accentWord', part: `${f.label} (label)` }), [7, 9, 13]), w(`fact${i + 1}`, f.value, 'told', { quiet: 'soft', part: f.label })]); return some.length ? Bleed(Stack([Row(some.map(one), { gap: 26 })], { id: 'facts', part: 'Facts', fill: 'tint', pad: [[17, 22, 34], 'M'] })) : null }
/** What the reader is asked to do, on a strip of its own. */
const ask = (d) => (d.ask ? Bleed(Stack([w('ask', d.ask, 'call', { align: 'center', color: 'onBand', part: 'What we ask' })], { id: 'ask_band', part: 'Band', fill: 'accentWord', pad: [[16, 21, 32], 'M'] })) : null)
/** The headline on the left and what it says on the right: a lead without facts keeps lines people can read. */
const parted = (d) => Row([Stack([after(w('lead_kicker', d.lead.kicker, 'label', { color: 'accentWord', part: 'Lead story (label)' }), [10, 13, 18]), w('lead_title', d.lead.title, 'head', { part: 'Lead story headline' })]), w('lead_body', d.lead.body, 'intro', { quiet: 'soft', part: 'Lead story' })], { cols: [1, 1.25], gap: 32 })
const story = (s, i, { tile = null, big = false } = {}) => {
  const id = `story${i + 2}`, part = `Story ${i + 2}`
  return Stack([
    tile && !s.noPicture ? after(Pic(tile, spot(id, s.spot, toneOf(s))), [11, 14, 19]) : null,
    after(w(`${id}_title`, s.title, big ? 'head' : 'title', { part: `${part} headline`, quiet: null }), [10, 12.5, 17]), w(`${id}_body`, s.body, 'body', { part, quiet: 'soft' }),
  ])
}
const beside = (s, i, share = 0.62, high = [84, 104, 150]) => Row([Pic(high, spot(`story${i + 2}`, s.spot, toneOf(s))), story({ ...s, noPicture: true }, i)], { cols: [share, 1.6], gap: 16 })
const grid = (kids, cols) => { const all = []; for (let i = 0; i < kids.length; i += cols) all.push(after(Row(kids.slice(i, i + cols), { gap: 22 }), [12, 15, 22])); return Stack(all) }
// (no dates, no band: a part with nothing in it leaves whole)
const dates = (d, most) => !d.dates.length ? { h: () => 0, put() {} } : Bleed(Stack([
  after(w('dates_title', d.labels.dates, 'label', { color: 'sunWord', part: 'Dates (label)' }), [12, 16, 24]),
  grid(d.dates.slice(0, most).map((x, i) => Stack([
    after(w(`date${i + 1}_day`, x.day, 'big', { color: 'onBand', quiet: 'onBandQuiet', part: `Date ${i + 1}` }), [7, 9, 12]), after(w(`date${i + 1}_month`, x.month, 'label', { color: 'onBandQuiet', part: `Date ${i + 1} month` }), [8, 10, 13]), w(`date${i + 1}_what`, x.what, 'small', { color: 'onBand', quiet: 'onBandQuiet', part: `Date ${i + 1} what` }),
  ])), d.narrow ? 2 : 4),
], { id: 'dates', part: 'Band', fill: 'main', pad: [[17, 22, 32], 'M'] }))
const foot = (d) => (!d.reach && !d.reach2 ? null : feet(d))

/** The arrangements a page may have, the one that suits this many stories first. */
function sheets(d, scenes) {
  const n = d.stories.length, out = [], pics = [[320, 370, 480], [300, 312, 340]]
  const page = (name, h, rest) => out.push({ name, tree: Stack([head(d, h, scenes), ...rest].filter(Boolean)) })
  const M = (kid, gap) => (kid ? Object.assign(Stack([kid], { pad: [0, 'M'] }), { after: gap }) : null)
  const g1 = [16, 22, 34], g2 = [14, 20, 34], rule = () => M(Line(`rule_${out.length}`), g1)
  const rowsOf = (kids, cols, o) => { const rows = []; for (let i = 0; i < kids.length; i += cols) rows.push(after(Row(kids.slice(i, i + cols), o), [16, 22, 34])); return Stack(rows) }
  // (a band with nothing under it is the foot of the page: it goes to the edge)
  const under = foot(d) ? [13, 16, 22] : 0
  const tail = () => [ask(d) && after(ask(d), d.dates.length ? 0 : under), d.dates.length ? after(dates(d, 4), under) : null, M(foot(d), 0), { h: (_, c) => (foot(d) ? 20 : d.dates.length || d.ask ? 0 : 26 * c.u), put() {} }]
  for (const [k, h] of pics.entries()) {
    const start = [M(lead(d), g1), rule()]
    if (n === 0) { page(`${k} lead alone`, k ? [300, 400, 560] : [380, 520, 700], [Object.assign(Stack([alone(d)], { pad: [0, d.narrow ? 'M' : 84] }), { after: [20, 28, 44] }), d.facts?.length ? after(factsAcross(d), d.ask || d.dates.length ? 0 : [13, 16, 22]) : null, ...tail()]); if (d.facts?.length) page(`${k} lead beside`, [h[0] + 60, h[1] + 100, 700], [M(lead(d), g1), ...tail()]) }
    if (n === 1) page(`${k} one beside`, h, [...start, M(beside(d.stories[0], 0, ...(said(d.stories[0].body).text.length < 130 ? [0.6, [84, 112, 160]] : [0.9, [96, 140, 240]])), g2), ...tail()])
    if (n === 2) { page(`${k} two tiles`, h, [...start, M(Row(d.stories.map((s, i) => story(s, i, { tile: [70, 100, 170] })), { gap: 26 }), g2), ...tail()]); page(`${k} two beside`, h, [...start, M(Row(d.stories.map((s, i) => beside(s, i, 0.7)), { gap: 26 }), g2), ...tail()]) }
    if (n === 3) { page(`${k} three tiles`, h, [...start, M(Row(d.stories.map((s, i) => story(s, i, { tile: [58, 84, 130] })), { gap: 22 }), g2), ...tail()]); page(`${k} three plain`, h, [...start, M(Row(d.stories.map((s, i) => story(s, i)), { gap: 30, rules: `r${k}` }), g2), ...tail()]) }
    if (n >= 4) { page(`${k} four tiles`, h, [...start, M(rowsOf(d.stories.map((s, i) => beside(s, i, 0.6)), 2, { gap: 26 }), g2), ...tail()]); page(`${k} four plain`, h, [...start, M(rowsOf(d.stories.map((s, i) => story(s, i)), n === 4 ? 2 : 3, { gap: 26 }), g2), ...tail()]) }
  }
  return out
}
/** A post or a story: the lead alone, larger, its facts two by two, and the way to reach us on a band at the foot. */
function screens(d, scenes, page) {
  const M = (kid, gap) => Object.assign(Stack([kid], { pad: [0, 'M'] }), { after: gap }), tall = page.height > page.width * 1.6, room = tall ? 170 : 0
  const pair = (i) => d.facts?.[i] && Stack([after(w(`fact${i + 1}_label`, d.facts[i].label, 'label', { color: 'accentWord', part: `${d.facts[i].label} (label)` }), [7, 8, 10]), w(`fact${i + 1}`, d.facts[i].value, 'small', { quiet: 'soft', part: d.facts[i].label })])
  const rows = [[0, 1], [2, 3]].map((two) => two.map(pair).filter(Boolean)).filter((r) => r.length).map((r) => after(Row(r.length === 1 ? [r[0]] : r, { gap: 22 }), [14, 18, 26]))
  const band = Bleed(Stack([d.ask ? after(w('ask', d.ask, 'title', { color: 'onBand', part: 'What we ask' }), [10, 13, 18]) : null, after(w('reach', d.reach, tall ? 'title' : 'small', { color: 'onBand', part: 'How to reach us' }), [9, 11, 14]), tall ? w('reach2', d.reach2, 'small', { color: 'onBand', part: 'Web or phone' }) : null, { h: (_, c) => (room / 1080) * c.page.width, put() {} }], { id: 'foot', part: 'Band', fill: 'main', pad: [[15, 18, 24], 'M'] }))
  return [0, 1].map((k) => ({ name: `screen ${k}`, tree: Stack([head(d, k ? [200, 230, 330] : [230, 330, 560], scenes), M(Stack([after(w('lead_kicker', d.lead.kicker, 'label', { color: 'accentWord' }), [10, 13, 18]), after(w('lead_title', d.lead.title, 'head'), [14, 18, 26]), k ? null : w('lead_body', d.lead.body, 'body', { quiet: 'soft' })]), [16, 22, 34]), ...(rows.length ? [M(Line('rule'), [16, 20, 30]), M(Stack(rows), [18, 24, 40])] : []), band]) }))
}

/** What did not go on the first page: a strip with the name, the stories, the dates, the foot. */
function insides(d, from, n) {
  const M = (kid, gap) => (kid ? Object.assign(Stack([kid], { pad: [0, 'M'] }), { after: gap }) : null), rest = d.stories.slice(from).map((s, i) => [s, from + i]), out = []
  const strip = after(Bleed(Stack([Row([w('name', d.name, 'title', { lines: 1, color: 'onBand', part: 'Name of the newsletter' }), w('issue', d.issue, 'label', { lines: 1, align: 'right', color: 'onBand', part: 'Issue' })], { cols: [1.6, 1], gap: 20 })], { id: 'strip', part: 'Band', fill: 'main', pad: [[21, 24, 30], 'M'] })), [22, 28, 44])
  const tail = [ask(d) && after(ask(d), d.dates.length ? 0 : [13, 16, 22]), d.dates.length ? after(dates(d, 4), [13, 16, 22]) : null, M(foot(d), 0), { h: () => 20, put() {} }]
  const rows = (kids, cols, o) => { const all = []; for (let i = 0; i < kids.length; i += cols) all.push(after(Row(kids.slice(i, i + cols), o), [18, 26, 44])); return Stack(all) }
  if (rest.length) {
    out.push({ name: `page ${n}, tiles`, tree: Stack([strip, M(rows(rest.map(([s, i]) => story(s, i, { tile: [90, 150, 330] })), Math.min(rest.length, 2), { gap: 26 }), [18, 26, 44]), ...tail]) })
    out.push({ name: `page ${n}, beside`, tree: Stack([strip, M(rows(rest.map(([s, i]) => beside(s, i, 0.9)), 1), [18, 26, 44]), ...tail]) })
  } else out.push({ name: `page ${n}, dates`, tree: Stack([strip, ...tail]) })
  return out
}
/** The first page when the rest goes on: the lead, as many stories as fit, no dates. */
function firsts(d, scenes, k) {
  const M = (kid, gap) => Object.assign(Stack([kid], { pad: [0, 'M'] }), { after: gap }), some = d.stories.slice(0, k), g = [18, 24, 40]
  const rows = (kids, cols, o) => { const all = []; for (let i = 0; i < kids.length; i += cols) all.push(after(Row(kids.slice(i, i + cols), o), [16, 22, 34])); return Stack(all) }
  const on = M(T('inside', `${d.labels.inside ?? 'More inside'}`, 'label', { color: 'accentWord', part: 'More inside' }), 0), end = { h: (_, c) => 24 * c.u, put() {} }
  const p = (name, h, stacked) => ({ name, tree: Stack([head(d, h, scenes), M(Stack([after(lead({ ...d, facts: stacked ? [] : d.facts }), g), stacked && d.facts?.length ? facts(d) : null]), g), ...(k ? [M(Line('rule'), g), M(rows(some.map((s, i) => beside(s, i, 0.6)), k > 1 ? 2 : 1, { gap: 26 }), g)] : []), on, end]) })
  return [p(`cover, ${k} more`, [320, 400, 560]), p(`cover, ${k} more, facts under`, [300, 380, 520], true)]
}


// ---- the template ---------------------------------------------------------------------------------------------------
export default {
  id: 'news/hillside', family: 'news', name: 'Hillside',
  // what the agent reads when it chooses: one line each, no more
  is: 'A wide drawn landscape under a large name, then short news in calm columns. Warm, a little old-fashioned.',
  good: 'a church, a school, a town, a club; an outdoor event as the lead', not: 'a company, a sad message, more than 6 stories',
  kinds: ['newsletter', 'class-newsletter'], tags: ['warm', 'outdoor', 'community', 'print'],
  // what it can hold: outside of this it is not offered
  takes: { stories: [0, 6], dates: [0, 8], facts: [0, 4], photo: [0, 1], title: 110, name: 44 },
  needs: ['name', 'lead'],
  sizes: ['letter', 'a4', 'booklet', 'post', 'story'], ways: ['ltr'],
  pairs: PAIRS, themes: {
    winter: { main: '#1b4a5c', accent: '#cf4229', sun: '#f0b440', paper: '#fbf7ee' }, meadow: { main: '#2f5d3a', accent: '#c8502b', sun: '#f2c14e', paper: '#fbf8ea' },
    plum: { main: '#4b2a4f', accent: '#c4472f', sun: '#eeb04a', paper: '#fcf6ef' }, harvest: { main: '#7a3b1d', accent: '#b8321f', sun: '#f3b93f', paper: '#fdf6e6' },
  },
  // the words that call a scene or a theme, for code; the agent may name one too. The first is the one for anything else.
  // shows: what a scene says about who it is from. A church stands on no school's page: a scene that shows one needs the word in the request.
  scenes: { fields: { theme: 'meadow', on: ['farm', 'harvest', 'garden', 'spring', 'country'] }, street: { theme: 'plum', on: ['neighborhood', 'neighbors', 'block', 'town', 'street', 'hoa', 'building', 'tenants', 'residents', 'apartments'] }, park: { theme: 'meadow', on: ['picnic', 'park', 'summer', 'playground'] },
    pitch: { theme: 'meadow', on: ['soccer', 'league', 'youth sports'] }, dogrun: { theme: 'plum', on: ['dog', 'dogs', 'puppy', 'puppies', 'dog park', 'kennel', 'animal shelter'] }, reading: { theme: 'plum', on: ['library', 'book', 'books', 'book club', 'reading', 'readers', 'bookshop', 'bookstore'] }, camp: { theme: 'winter', on: ['camp', 'camping', 'campers', 'scouts', 'scout', 'troop', 'cabin'] }, shore: { theme: 'winter', on: ['beach', 'sea', 'sailing', 'lake', 'harbor', 'rowing', 'boats', 'sailboat', 'boathouse', 'canoe', 'kayak'] },
    school: { theme: 'harvest', shows: ['school'], on: ['school', 'class', 'pta', 'teacher', 'students'] }, village: { theme: 'meadow', on: ['church', 'parish', 'chapel'], shows: ['church'] },
    slope: { theme: 'winter', on: ['sled', 'sledding', 'snow', 'winter', 'toboggan', 'ski'] }, hill: { theme: 'winter', shows: ['church'], on: ['sled', 'sledding', 'snow', 'winter', 'toboggan', 'ski'] } }, spots: Object.keys(SPOTS),
  // one page, in several arrangements; two pages when one cannot hold it: [first page's, second page's] per way to split
  one: (d, c) => (c.page.unit === 'px' ? screens(d, d.scene, c.page) : sheets(d, d.scene)),
  two: (d) => [4, 3, 2, 1, 0].filter((k) => k <= d.stories.length).map((k) => [firsts(d, d.scene, k), insides(d, k, 2)]),
}
