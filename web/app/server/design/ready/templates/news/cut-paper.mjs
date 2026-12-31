// "Cut paper": the name in a window cut through sheets of colored paper; under it the news on paper cards of different heights, each with its
// own drawing. Bright, for families, classes, clubs and the neighborhood.
import { Row, Stack, after } from '../../lib/flow.mjs'
import { feet } from '../../art/blocks.mjs'
import { art, face, w } from '../../lib/theme.mjs'
import { Card, On, THINGS, behindWords, contrast, handCut, mix, textOf, thingMarks, under, until, withColors } from '../../art/bits.mjs'
import { BETWEEN, brushes, group, path, r1, rect, small as motif, windowOf } from '../../art/window.mjs'

const body = face('Nunito', 600, [12.2, 13.6, 16], 1.4, { least: 11.6 }), label = face('Nunito', 800, [10.8, 11.4, 13], 1.2, { caps: true, spacing: 0.08, least: 10.7 }), bigBody = face('Nunito', 600, [14.4, 19, 27], 1.42, { least: 12.6 }), told = face('Nunito', 800, [14, 17, 23], 1.24, { balance: true, keep: true, least: 12 }), small = face('Nunito', 700, [11.4, 12.6, 15], 1.32, { balance: true, keep: true, least: 11 })
const B = (weight, sizes, tall, o) => face('Bricolage Grotesque', weight, sizes, tall, { balance: true, ...o }), L = (sizes, tall, o) => face('Lilita One', 400, sizes, tall, { balance: true, ...o })
const PAIRS = {
  bricolage: { mast: B(800, [54, 84, 112], 0.92, { lines: 2, give: 0.45, spacing: -0.045 }), head: B(800, [27, 34, 46], 1.02, { lines: 4, spacing: -0.03 }), huge: B(800, [34, 50, 76], 1, { lines: 4, spacing: -0.035 }), title: B(800, [17, 20, 26], 1.08, { lines: 3, spacing: -0.02, keep: true }), big: B(800, [30, 38, 50], 1, { spacing: -0.04 }), call: B(800, [19, 24, 33], 1.1, { lines: 3, spacing: -0.02 }), body, label, small, bigBody, told },
  lilita: { mast: L([54, 84, 112], 0.94, { lines: 2, give: 0.45 }), head: L([26, 33, 45], 1.04, { lines: 4 }), huge: L([34, 50, 74], 1.02, { lines: 4 }), title: L([17, 20, 26], 1.1, { lines: 3, keep: true }), big: L([30, 38, 50], 1), call: L([19, 24, 33], 1.12, { lines: 3 }), body, label, small, bigBody, told },
}
const tones = (c) => ({ wall: mix(c.color.main, c.color.paper, 0.8), mid: mix(c.color.main, c.color.paper, 0.48), white: '#fffdf8', soft1: mix(c.color.sun, c.color.paper, 0.45), name: until(c.color.main, c.color.ink, c.color.paper, 5) })
/** Words on a sheet of this color: the sheet as it is or a little darker, and what is read on it. */
const sheet = (c, name) => (name === 'white' || name === 'soft1' ? { fill: c.color[name], word: c.color.ink, soft: until(c.color.soft, c.color.ink, c.color[name], 5.2), hot: until(c.color.accent, c.color.ink, c.color[name], 4.8) } : (() => { const { fill, word } = behindWords(c, name), hex = c.color[word] ?? word; return { fill, word: hex, soft: mix(hex, fill, contrast(hex, fill) > 7 ? 0.1 : 0), hot: until(contrast(hex, '#000000') > 8 ? c.color.sun : c.color.main, hex, fill, 4.8) } })())
const ON = { sun: 'loud', accent: 'second', main: 'main', soft1: 'page', mid: 'page' }
const ORDER = ['soft1', 'main', 'white', 'accent', 'white', 'soft1', 'main']

/** A story on its card: a piece of other paper on top with a drawing standing on its edge, headline, text. room: what the picture gets on top of its own height. */
function story(s, i, d, seed, tall) {
  const id = `story${i + 2}`, tone = ORDER[i % ORDER.length], band = { main: 'sun', accent: 'soft1', soft1: 'accent', white: 'mid' }[tone]
  const build = (c0, extra) => { const s1 = sheet(c0, tone), own = THINGS[s.thing] ? thingMarks(s.thing, [0, 0, 100, 100], c0, { on: ON[band] })[1] : {}, more = { ...own, on1: s1.word, on2: s1.soft }; return { more, kid: Card(Stack([
    { h: (_, c) => (tall[0] + (tall[1] - tall[0]) * Math.min(1, c.g)) * c.u + extra, put() {} },
    under(w(`${id}_title`, s.title, 'title', { part: `Story ${i + 2} headline`, color: 'on1', quiet: null }), [8, 10, 14]), w(`${id}_body`, s.body, 'body', { part: `Story ${i + 2}`, color: 'on2', quiet: null }),
  ].filter(Boolean)), { id: `${id}_card`, part: `Card ${i + 2}`, fill: s1.fill, pad: [[13, 16, 21], 17], d: (a, b) => handCut(a, b, seed, 5), by: 6, says: 'A sheet of paper with a drawing', more: (p0, a, b, c) => {
    const p = brushes(c.color), H = (tall[0] + (tall[1] - tall[0]) * Math.min(1, c.g)) * c.u + extra, n = Math.max(5, Math.round(a / (34 * c.u))), q = a - 8, step = q / n, foot = H - 2 * c.u
    let line = `M4 5L${r1(a * 0.5)} 3L${r1(a - 4)} 5V${r1(foot)}`; for (let j = 0; j < n; j++) line += `a${r1(step / 2)} ${r1(step * 0.3)} 0 0 1 ${r1(-step)} 0`; line += 'Z'
    const box = [a * 0.16, 8 * c.u, a * 0.68, H - 15 * c.u], flat = a / H > 2.6 ? [0.17, 0.83].map((f, j) => `<g opacity="0.9">${group(motif(p, d.scene, i + 1 + j), `translate(${r1(a * f)} ${r1(H * (d.scene === 'winter' || d.scene === 'stars' ? 0.5 : 0.6))}) scale(${r1((H / 215) * 100) / 100})`)}</g>`).join('') : '', name = THINGS[s.thing] ? s.thing : null
    const marks = name ? thingMarks(name, box, c, { on: ON[band] })[0] : group(motif(p, d.scene, i), `translate(${r1(a / 2)} ${r1(H * (d.scene === 'winter' || d.scene === 'stars' ? 0.5 : 0.62))}) scale(${r1((H / 170) * 100) / 100})`)
    return `<g transform="translate(0 ${r1(3.4 * c.u)})">${path(line, p.fill('deep', 0.2))}</g>` + path(line, p.fill(band)) + marks
  } }) } }
  return { h: (a, c) => { const { more, kid } = build(c, 0); return kid.h(a, withColors(c, more)) }, put(x, y, a, h, c, out) { const own = this.h(a, c), { more, kid } = build(c, Math.max(0, h - own)); kid.put(x, y, a, h, withColors(c, more), out) } }
}
/** The same with its picture at the side: for wide cards. */
function beside(s, i, d, seed) {
  const id = `story${i + 2}`, tone = ORDER[i % ORDER.length], band = { main: 'sun', accent: 'soft1', soft1: 'accent', white: 'mid' }[tone], share = 0.36
  const make = Colored((c0) => { const s1 = sheet(c0, tone), own = THINGS[s.thing] ? thingMarks(s.thing, [0, 0, 100, 100], c0, { on: ON[band] })[1] : {}
    const words = Stack([under(w(`${id}_title`, s.title, 'title', { part: `Story ${i + 2} headline`, color: 'on1', quiet: null }), [8, 10, 14]), w(`${id}_body`, s.body, 'body', { part: `Story ${i + 2}`, color: 'on2', quiet: null })].filter(Boolean)), tree = { h: (a, c) => Math.max(words.h(a * (1 - share), c), 84 * c.u), put(x, y, a, h, c, out) { const need = words.h(a * (1 - share), c); words.put(x + a * share, y + (h - need) / 2, a * (1 - share), need, c, out) } }
    return [Card(tree, { id: `${id}_card`, part: `Card ${i + 2}`, fill: s1.fill, pad: [[13, 17, 24], 15], d: (a, b) => handCut(a, b, seed, 5), by: 6, says: 'A sheet of paper with a drawing', more: (p0, a, b, c) => {
      const p = brushes(c.color), edge = a * 0.335, n = Math.max(3, Math.round(b / (30 * c.u))), step = (b - 9) / n; let line = `M4 5H${r1(edge)}`; for (let j = 0; j < n; j++) line += `a${r1(step * 0.3)} ${r1(step / 2)} 0 0 1 0 ${r1(step)}`; line += 'H4Z'
      const m = 11 * c.u, marks = THINGS[s.thing] ? thingMarks(s.thing, [4 + m, 5 + m, edge - m * 1.7, b - 9 - 2 * m], c, { on: ON[band], stand: 'middle' })[0] : group(motif(p, d.scene, i), `translate(${r1(edge / 2 + 2)} ${r1(b * (d.scene === 'winter' || d.scene === 'stars' ? 0.5 : 0.62))}) scale(${r1((Math.min(b, edge) / 170) * 100) / 100})`)
      return `<g transform="translate(${r1(3 * c.u)} 0)">${path(line, p.fill('deep', 0.2))}</g>` + path(line, p.fill(band)) + marks
    } }), { ...own, on1: s1.word, on2: s1.soft }] })
  return make
}
/** Cards in columns, each where most room is; what a column is short of goes to its pictures. */
function Columns(cards, n, gap) {
  const plan = (w0, c) => { const g = gap * c.u, cw = (w0 - g * (n - 1)) / n, cols = Array.from({ length: n }, () => ({ h: 0, own: [] })); for (const k of cards) { const col = cols.reduce((a, b) => (b.h < a.h - 1 ? b : a)), h = k.h(cw, c); col.own.push([k, h]); col.h += h + g } return { cols, cw, g, h: Math.max(...cols.map((x) => x.h)) - g } }
  return { h: (a, c) => plan(a, c).h, put(x, y, a, h, c, out) { const { cols, cw, g } = plan(a, c); cols.forEach((col, i) => { let top = y; const extra = (h - (col.h - g)) / Math.max(1, col.own.length); for (const [k, own] of col.own) { k.put(x + i * (cw + g), top, cw, own + extra, c, out); top += own + extra + g } }) } }
}
const sheetCard = (kid, id, tone, c, seed, o = {}) => { const s = sheet(c, tone); return [Card(kid, { id, part: o.part ?? 'Card', fill: s.fill, pad: o.pad ?? [[17, 21, 28], 22], d: (a, b) => handCut(a, b, seed, 6), by: 6, says: 'A sheet of paper', middle: o.middle }), { on1: s.word, on2: s.soft, hot: s.hot }] }
/** A block that needs the page's colors to choose its own. */
const Colored = (make) => ({ h: (a, c) => { const [kid, more] = make(c); return kid.h(a, withColors(c, more)) }, put(x, y, a, h, c, out) { const [kid, more] = make(c); kid.put(x, y, a, h, withColors(c, more), out) } })
const lead = (d, screen, big = false) => Colored((c) => sheetCard(Stack([under(w('lead_kicker', d.lead.kicker, 'label', { color: 'hot', part: 'Lead story (label)' }), [9, 11, 15]), under(w('lead_title', d.lead.title, big ? 'huge' : 'head', { color: 'on1', part: 'Lead story headline' }), [12, 15, 21]), screen === 'short' ? null : w('lead_body', d.lead.body, big ? 'bigBody' : 'body', { color: 'on2', quiet: 'on2', part: 'Lead story' })].filter(Boolean)), 'lead_card', 'white', c, 3, { part: 'Lead card' }))
const facts = (d, two) => Colored((c) => { const one = (f, i) => Stack([under(w(`fact${i + 1}_label`, f.label, 'label', { color: 'hot', part: `${textOf(f.label)} (label)` }), [5, 6, 8]), w(`fact${i + 1}`, f.value, two ? 'told' : 'small', { color: 'on1', quiet: 'on2', part: textOf(f.label) || `Fact ${i + 1}` })].filter(Boolean)), list = d.facts.slice(0, 4); const kid = two ? Stack([0, 2].filter((i) => list[i]).map((i) => after(Row([one(list[i], i), list[i + 1] ? one(list[i + 1], i + 1) : Stack([])], { gap: 20 }), [12, 15, 20]))) : Stack(list.map((f, i) => after(one(f, i), [12, 16, 24]))); return sheetCard(kid, 'facts_card', 'main', c, 8, { part: 'Facts', middle: true, pad: [[16, 20, 27], 20] }) })
const dates = (d, most) => { const list = d.dates.slice(0, most), n = list.length > 4 || list.length < 3 ? Math.min(4, Math.max(2, Math.ceil(list.length / (list.length > 4 ? 2 : 1)))) : list.length, one = (x, i) => Colored((c) => sheetCard(Stack([under(w(`date${i + 1}_day`, x.day, 'big', { align: 'center', color: 'hot', quiet: 'on2', part: `Date ${i + 1}` }), [5, 6, 8]), under(w(`date${i + 1}_month`, x.month, 'label', { align: 'center', color: 'on1', quiet: 'on2', part: `Date ${i + 1} month` }), [8, 10, 14]), w(`date${i + 1}_what`, x.what, 'small', { align: 'center', color: 'on1', quiet: 'on2', part: `Date ${i + 1} what` })].filter(Boolean)), `date${i + 1}_card`, i % 2 ? 'soft1' : 'white', c, 11 + i, { part: `Date card ${i + 1}`, pad: [[13, 16, 21], 10] }))
  return list.length ? Stack([under(w('dates_title', d.labels.dates, 'title', { align: 'center', color: 'wallWord', part: 'Dates (label)' }), [9, 12, 17]), ...Array.from({ length: Math.ceil(list.length / n) }, (_, r) => after(Row(list.slice(r * n, r * n + n).map((x, i) => one(x, r * n + i)), { gap: 14 }), [12, 14, 18]))]) : null }
/** What the reader is asked to do, on a sheet of the loudest paper. */
const ask = (d) => (d.ask ? Colored((c) => sheetCard(w('ask', d.ask, 'call', { align: 'center', color: 'on1', part: 'What we ask' }), 'ask_card', 'accent', c, 31, { part: 'Card' })) : null)
const foot = (d) => (d.reach || d.reach2 ? feet(d, { color: 'wallWord', quiet: undefined }) : null)
const from = (d) => w('from', textOf(d.from) && textOf(d.issue) ? { text: `${textOf(d.from)}${textOf(d.from).length + textOf(d.issue).length > 46 ? '\n' : '  ·  '}${textOf(d.issue)}`, sample: Boolean(d.from.sample || d.issue.sample) } : d.from ?? d.issue, 'label', { align: 'center', color: 'name', quiet: 'name', part: 'Who it is from, issue' })
/** The window with the name in it. */
const top = (d, h) => ({ h: (_, c) => (h[0] + (h[c.g > 0.5 ? 2 : 1] - h[c.g > 0.5 ? 1 : 0]) * ((c.g > 0.5 ? c.g - 0.5 : c.g) * 2) + (c.g > 0.5 ? h[1] - h[0] : 0)) * c.u, put(x, y, a, H0, c, out) {
  const H = Math.ceil(H0), W = c.page.width, p = brushes(c.color); if (d.photo) out.push({ id: 'photo', part: 'Photo', x: 0, y: 0, w: W, h: H, slot: 'picture', style: { backgroundColor: c.color.mid } })
  out.push(art('window', 'Cut paper', [0, 0, W, H + 60 * c.u], [0, 0, W, H + 60 * c.u], windowOf(p, W, H, d.scene, ['sun', 'accent', 'mid', 'wall']), `A window cut in colored paper, with ${BETWEEN[d.scene].says}`, c))
  const words = Stack([under(w('name', d.name, 'mast', { align: 'center', color: 'name', part: 'Name of the newsletter' }), [10, 13, 18]), from(d)].filter(Boolean)), iw = W * (d.scene === 'winter' || d.scene === 'stars' ? 0.565 : H > W * 0.7 ? 0.46 : 0.5); let cc = c; for (let i = 0; i < 40 && words.h(iw, cc) > H * 0.5; i++) cc = { ...cc, t: cc.t - 0.06, g: cc.g - 0.06, u: cc.t < 0.08 ? cc.u * 0.98 : cc.u }
  const nh = words.h(iw, cc); words.put((W - iw) / 2, (H - nh) / 2, iw, nh, cc, out)
} })
const page = (name, parts, d) => ({ name, tree: On((x, y, W, H, c) => art('wall', 'Page', [x, y, W, H], [0, 0, W, H], rect(0, 0, W, H, brushes(c.color).fill('wall')), 'Plain paper', c), Stack([...parts.filter(Boolean), { h: (_, c) => 20 * c.u, put() {} }]), null) })
const M = (kid, gap) => (kid ? Object.assign(Stack([kid], { pad: [0, 'M'] }), { after: gap }) : null), G = [13, 17, 24]
function sheets(d, c) {
  const n = d.stories.length, out = [], many = d.facts?.length ?? 0
  for (const [k, h] of [[270, 320, 400], [220, 250, 290]].entries()) for (const [j, tall] of [[78, 130], [52, 84]].entries()) for (const cols of n > 4 ? [3, 2] : n === 3 ? [3, 2] : n === 1 ? [1] : [2]) {
    const cards = d.stories.map((s, i) => (cols === 2 && (j || n > 3) ? beside(s, i, d, 20 + i * 3) : story(s, i, d, 20 + i * 3, n === 1 ? [120, 230] : tall)))
    out.push(page(`${k}${j} ${cols} columns`, [after(top(d, h), [2, 4, 8]), M(many ? Row([lead(d), facts(d)], { cols: [1.9, 1], gap: 15 }) : lead(d), G), n ? M(Columns(cards, cols, 15), [15, 19, 28]) : null, M(ask(d), G), M(dates(d, 4), [13, 16, 24]), M(foot(d), 0)], d))
  }
  if (!n) return [[330, 430, 660], [260, 320, 420]].map((h, k) => page(`alone ${k}`, [after(top(d, h), [2, 4, 8]), M(lead(d, null, true), G), many ? M(facts(d, true), G) : null, M(ask(d), G), M(dates(d, 4), [13, 16, 24]), M(foot(d), 0)], d))
  return out
}
function screens(d) { return [0, 1, 2].map((k) => page(`screen ${k}`, [after(top(d, [[300, 380, 620], [250, 300, 420], [190, 220, 260]][k]), [4, 6, 10]), M(lead(d, k ? 'short' : null), G), d.facts?.length ? M(facts(d, true), G) : null, M(ask(d), G), M(w('reach', d.reach, 'small', { align: 'center', color: 'wallWord', part: 'How to reach us' }), 0)], d)) }
function two(d) {
  return [3, 2, 1].filter((k) => k < d.stories.length || d.dates.length).filter((k) => k <= d.stories.length).map((k) => {
    const card = (s, i) => story(s, i, d, 20 + i * 3, [80, 170]), rest = d.stories.slice(k)
    const strip = Colored((c) => sheetCard(Row([w('name', d.name, 'title', { lines: 1, color: 'on1', part: 'Name of the newsletter' }), w('issue', d.issue, 'label', { align: 'right', lines: 1, color: 'on2', part: 'Issue' }) ?? Stack([])], { cols: [1.7, 1], gap: 18 }), 'strip', 'main', c, 5, { part: 'Band', pad: [[15, 18, 24], 22] }))
    return [
      [page(`cover ${k}`, [after(top(d, [270, 330, 430]), [2, 4, 8]), M(d.facts?.length ? Row([lead(d), facts(d)], { cols: [1.9, 1], gap: 15 }) : lead(d), G), M(Columns(d.stories.slice(0, k).map(card), k, 15), [13, 17, 24]), M(w('inside', d.labels.inside, 'label', { align: 'center', color: 'wallWord', part: 'More inside' }), 0)], d)],
      [2, 3].map((cols) => page(`inside ${k} ${cols}`, [{ h: (_, c) => 30 * c.u, put() {}, after: 0 }, M(strip, G), rest.length ? M(Columns(rest.map((s, i) => card(s, k + i)), Math.min(cols, rest.length), 15), [15, 20, 30]) : null, M(ask(d), G), M(dates(d, 8), [14, 18, 28]), M(foot(d), 0)], d)),
    ]
  })
}
const colored = (list) => list.map(({ name, tree }) => ({ name, tree: { h: (a, c) => tree.h(a, paint(c)), put: (x, y, a, b, c, out) => tree.put(x, y, a, b, paint(c), out) } }))
const painted = new WeakMap() // (the colors of one page, mixed once and not at every size it is tried at)
const paint = (c) => { if (!painted.has(c.color)) { const all = tones(c); painted.set(c.color, withColors(c, { ...all, wallWord: until(c.color.main, c.color.ink, all.wall, 5.4) }).color) } return { ...c, color: painted.get(c.color) } }
export default {
  id: 'news/cut-paper', family: 'news', name: 'Cut paper',
  is: 'The name in a window cut through sheets of colored paper, the news on bright paper cards of different heights.', good: 'a class, a school, families, a club, neighbors, a library, a children’s program', not: 'a company report, a sad message, long articles',
  kinds: ['newsletter', 'class-newsletter'], tags: ['playful', 'bright', 'paper', 'children'], scenes: BETWEEN,
  takes: { stories: [0, 6], dates: [0, 8], facts: [0, 4], photo: false, title: 100, name: 40 }, needs: ['name', 'lead'], sizes: ['letter', 'a4', 'post', 'story'], ways: ['ltr'], margin: 40,
  pairs: PAIRS, themes: { fern: { main: '#1f6157', accent: '#e8593b', sun: '#f7bf3e', paper: '#fffaf0' }, frost: { main: '#24508c', accent: '#d8455b', sun: '#8cc9e8', paper: '#fbfcff' }, october: { main: '#5b2f4f', accent: '#dd6227', sun: '#f4b63a', paper: '#fff8ea' }, midnight: { main: '#33377d', accent: '#e4577f', sun: '#ffc845', paper: '#fdf9ff' } },
  one: (d, c) => colored(c.page.unit === 'px' ? screens(d) : sheets(d, c)),
  two: (d) => two(d).map(([a, b]) => [colored(a), colored(b)]),
}
