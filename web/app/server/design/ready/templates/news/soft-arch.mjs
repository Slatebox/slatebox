// "Soft arch": a calm letter with a view through an arch on one side and the name and the lead beside it. Quiet colors, much
// air, small arches with a drawing over the stories. It also carries sad news (scene `sill`). Content: families.mjs, `news`.
import { Pic, Row, Stack } from '../../lib/flow.mjs'
import { art, face, mix, said, thing, w } from '../../lib/theme.mjs'
import { archD, arched, airs } from '../../art/arch.mjs'
import { after, Boxed, feet, Gap, M, Rows, Rule, nothing } from '../../art/blocks.mjs'

const label = face('Instrument Sans', 600, [11, 11.6, 13], 1.3, { least: 10.7, spacing: 0.02 }), small = face('Instrument Sans', 400, [11.8, 12.8, 15], 1.42, { least: 11 }), told = face('Instrument Sans', 500, [13.6, 16.5, 22], 1.32, { least: 12, balance: true })
const PAIRS = {
  fraunces: { mast: face('Fraunces', 400, [50, 62, 84], 0.98, { lines: 4, give: 0.4, balance: true, spacing: -0.02 }), head: face('Fraunces', 400, [24, 29, 38], 1.12, { lines: 4, balance: true, spacing: -0.01 }), title: face('Fraunces', 600, [16, 18, 21], 1.16, { lines: 3, balance: true, keep: true }), body: face('Instrument Sans', 400, [12.2, 13.4, 16], 1.52, { least: 11.4 }), intro: face('Instrument Sans', 400, [13.6, 17.5, 25], 1.5, { least: 12.6 }), call: face('Fraunces', 500, [18, 23, 32], 1.2, { lines: 3, balance: true }), big: face('Fraunces', 400, [26, 32, 42], 1), label, small, told },
  garamond: { mast: face('EB Garamond', 500, [54, 68, 92], 0.94, { lines: 4, give: 0.4, balance: true, spacing: -0.02 }), head: face('EB Garamond', 500, [27, 32, 42], 1.08, { lines: 4, balance: true, spacing: -0.01 }), title: face('EB Garamond', 600, [18, 20, 24], 1.12, { lines: 3, balance: true, keep: true }), body: face('EB Garamond', 400, [14.4, 15.6, 18.4], 1.36, { least: 13.4 }), intro: face('EB Garamond', 400, [16, 20, 28], 1.36, { least: 14.6 }), call: face('EB Garamond', 600, [20, 25, 35], 1.14, { lines: 3, balance: true }), big: face('EB Garamond', 500, [29, 36, 46], 1), label, small, told },
}
const view = (d) => (x, y, W, H, c) => (d.photo ? { ...arched(d.scene)(x, y, W, H, c), part: 'Photo', slot: 'picture' } : arched(d.scene)(x, y, W, H, c))
/** A small arch with one of our drawn things in it. */
const spot = (id, name, tone) => (x, y, W, H, c) => {
  const aw = Math.min(W, H * 0.92), one = thing(id, name, [0, 0, aw, H * 0.86], c, { on: 'page', pad: 0.15, stand: 'middle' }), fill = airs(c.color)[tone] ?? c.color[tone]
  one.style.artwork.svg = one.style.artwork.svg.replace(/viewBox="[^"]+"/, `viewBox="0 0 ${aw.toFixed(1)} ${H.toFixed(1)}"`).replace('</title>', `</title><path d="${archD(0, 0, aw, H)}" fill="${fill}" data-sb-token-fill="arch"/><g transform="translate(0 ${(H * 0.13).toFixed(1)})">`).replace('</svg>', '</g></svg>')
  Object.assign(one, { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, w: Math.round(aw * 10) / 10, h: Math.round(H * 10) / 10 }); one.style.artwork.tokens.arch = fill
  return one
}
const TONES = ['low', 'high', 'blush']
const factOf = (few) => (f, i) => Stack([after(w(`fact${i + 1}_label`, f.label, 'label', { color: 'accentWord', part: `${f.label} (label)` }), [5, 6, 9]), w(`fact${i + 1}`, f.value, few ? 'told' : 'small', { quiet: 'soft', part: f.label })])
const factList = (d) => (d.facts?.length ? Stack([after(Rule('facts_line', { thick: 1.2 }), [13, 16, 22]), Rows(d.facts.slice(0, 4).map(factOf(d.stories.length < 3)), d.narrow ? Math.min(2, d.facts.length) : Math.min(4, d.facts.length), { gap: 24, down: [10, 13, 20] })]) : null)
const lead = (d, body = true) => Stack([after(w('lead_kicker', d.lead.kicker, 'label', { color: 'accentWord', part: 'Lead story (label)' }), [9, 11, 14]), after(w('lead_title', d.lead.title, 'head', { part: 'Lead story headline' }), [16, 21, 28]), body ? w('lead_body', d.lead.body, !d.stories.length && said(d.lead.body).text.length < 430 ? 'intro' : 'body', { quiet: 'soft', part: 'Lead story' }) : null])
const mast = (d, align = 'left') => Stack([after(w('from', d.from, 'label', { align, lines: 2, quiet: 'soft', part: 'Who it is from' }), [15, 19, 26]), after(w('name', d.name, 'mast', { align, part: 'Name of the newsletter' }), [14, 17, 24]), w('issue', d.issue, 'label', { align, color: 'quiet', lines: 1, part: 'Issue' })])
/** The arch beside the words: as tall as they are, and at least `least`. */
const Beside = (d, right, least, cols = [1, 1.42], gap = 34) => {
  const under = null, room = [18, 22, 30], at = (v, g) => v[0] + (v[2] - v[0]) * g
  const ws = (w, c) => { const G = gap * c.u, l = ((w - G) * cols[0]) / (cols[0] + cols[1]); return [l, w - G - l, G] }
  const low = (l, c) => (under ? under.h(l, c) + at(room, c.g) * c.u : 0)
  return { h: (w, c) => { const [l, r] = ws(w, c); return Math.max(right.h(r, c), at(least, c.g) * c.u + low(l, c)) }, put(x, y, w, h, c, out) {
    const [l, r, G] = ws(w, c), f = low(l, c); out.push(...[view(d)(x, y, l, h - f, c)].flat()); if (under) under.put(x, y + h - f + at(room, c.g) * c.u, l, f, c, out)
    const need = right.h(r, c), slack = Math.max(0, h - need); right.put(x + l + G, y + slack * 0.42, r, need, c, out)
  } }
}
const story = (s, i, { tile = null } = {}) => Stack([tile && s.thing ? after(Pic(tile, spot(`story${i + 2}_picture`, s.thing, TONES[i % 3])), [11, 14, 20]) : null, after(w(`story${i + 2}_title`, s.title, 'title', { part: `Story ${i + 2} headline`, quiet: 'soft' }), [9, 11, 15]), w(`story${i + 2}_body`, s.body, 'body', { part: `Story ${i + 2}`, quiet: 'soft' })])
const side = (s, i, high = [74, 88, 124], share_ = 0.5) => (s.thing ? Row([Pic(high, spot(`story${i + 2}_picture`, s.thing, TONES[i % 3])), story(s, i)], { cols: [share_, 1.6], gap: high[0] > 90 ? 26 : 14 }) : story(s, i))
const dateOf = (x, i, across) => { const day = w(`date${i + 1}_day`, x.day, 'big', { color: 'main', quiet: 'soft', part: `Date ${i + 1}` }), rest = [after(w(`date${i + 1}_month`, x.month, 'label', { color: 'accentWord', part: `Date ${i + 1} month` }), [6, 7, 10]), w(`date${i + 1}_what`, x.what, 'small', { quiet: 'soft', part: `Date ${i + 1} what` })]; return across ? Row([day, Stack(rest)], { cols: [1, 2.5], gap: 12 }) : Stack([after(day, [8, 10, 13]), ...rest]) }
const dates = (d, n) => (d.dates.length ? Boxed('dates', Stack([after(w('dates_title', d.labels.dates, 'title', { part: 'Dates (label)' }), [14, 17, 26]), Rows(d.dates.slice(0, 8).map((x, i) => dateOf(x, i, n < 3)), n, { gap: 24, down: [14, 18, 26] })]), { pad: [[16, 19, 28], 22], fill: (k) => mix(k.main, k.paper, 0.89), line: null, round: 14, part: 'Dates' }) : null)
const across = (d, narrow) => { const k = d.dates.length; return narrow ? Math.min(2, k) : k === 5 || k === 6 ? 3 : k > 6 ? 4 : k }
const foot = (d) => (d.reach || d.reach2 ? feet(d) : null)
const g = [18, 24, 38]
/** What the reader is asked to do, on a soft round field. */
const ask = (d) => (d.ask ? Boxed('ask_field', w('ask', d.ask, 'call', { align: 'center', color: 'onBand', part: 'What we ask' }), { pad: [[18, 23, 34], 26], fill: 'main', line: null, round: 14, part: 'Field' }) : null)
const right = (d) => Stack([after(mast(d), [18, 24, 34]), after(Rule('mast_line', { color: 'main', thick: 1.6, share: 0.16, align: 'left' }), [18, 24, 34]), lead(d)])
const end = (d) => [...(d.ask ? [M(ask(d), g)] : []), ...(d.dates.length ? [M(dates(d, across(d, d.narrow)), g)] : []), M(foot(d) ?? nothing), Gap(28)]
function sheets(d) {
  const n = d.stories.length, out = [], k = d.stories
  const page = (name, least, rest) => out.push({ name, tree: Stack([Gap(44), M(Beside(d, right(d), least), g), M(factList(d), g), ...rest.filter(Boolean), ...end(d)]) })
  for (const [at, least] of [['tall', [330, 420, 620]], ['low', [240, 300, 420]]]) {
    if (!n) page(`${at}, lead alone`, [least[0], least[1] * 1.3, 860], [])
    if (n === 1) page(`${at}, one`, least, [M(side(k[0], 0, [100, 140, 230], 0.7), g)])
    if (n === 2) { page(`${at}, two`, least, [M(Row(k.map((s, i) => side(s, i)), { gap: 30 }), g)]); page(`${at}, two under arches`, least, [M(Row(k.map((s, i) => story(s, i, { tile: [70, 92, 150] })), { gap: 34 }), g)]) }
    if (n === 3 && !d.narrow) { page(`${at}, three under arches`, least, [M(Row(k.map((s, i) => story(s, i, { tile: [64, 84, 130] })), { gap: 28 }), g)]); page(`${at}, three`, least, [M(Rule('stories', { thick: 1.2 }), g), M(Row(k.map((s, i) => story(s, i)), { gap: 28 }), g)]) }
    if (n > 3 || (n === 3 && d.narrow)) { page(`${at}, pairs`, least, [M(Rows(k.map((s, i) => side(s, i)), 2, { gap: 30 }), g)]); page(`${at}, plain`, least, [M(Rule('stories', { thick: 1.2 }), g), M(Rows(k.map((s, i) => story(s, i)), n > 4 && !d.narrow ? 3 : 2, { gap: 30 }), g)]) }
  }
  return out
}
function screens(d, page) {
  const tall = page.height > page.width * 1.6
  const facts = d.facts?.length ? Rows(d.facts.slice(0, 4).map(factOf(false)), d.facts.length === 3 ? 3 : 2, { gap: 18, down: [12, 15, 22] }) : null
  const high = tall ? [[260, 340, 520], [300, 400, 600]] : [[150, 210, 340], [180, 250, 400]]
  return [0, 1].map((k) => ({ name: `screen ${k}`, tree: Stack([Gap(tall ? 112 : 26), M({ h: (w, c) => Pic(high[k], null).h(w, c), put(x, y, w, h, c, out) { const aw = Math.min(w, h * (tall ? 0.8 : 1.15)); out.push(...[view(d)(x + (w - aw) / 2, y, aw, h, c)].flat()) } }, [16, 20, 28]), M(w('name', d.name, 'title', { align: 'center', lines: 1, part: 'Name of the newsletter' }), [12, 15, 20]), M(w('lead_title', d.lead.title, 'head', { align: 'center', part: 'Lead story headline' }), [12, 16, 24]), k ? null : M(w('lead_body', d.lead.body, 'body', { align: 'center', quiet: 'soft', part: 'Lead story' }), [13, 17, 24]), facts ? M(facts, [12, 16, 22]) : null, d.ask ? M(w('ask', d.ask, 'title', { align: 'center', color: 'accentWord', part: 'What we ask' }), [12, 16, 22]) : null, M(w('reach', d.reach, 'small', { align: 'center', quiet: 'soft', color: 'accentWord', part: 'How to reach us' }) ?? nothing), Gap(tall ? 108 : 24)].filter(Boolean)) }))
}
const firsts = (d, k) => [[330, 460, 760], [250, 320, 480]].map((least, i) => ({ name: `cover ${i}, ${k} more`, tree: Stack([Gap(44), M(Beside(d, right(d), least), g), M(factList(d), g), ...(k ? [M(Rows(d.stories.slice(0, k).map((s, j) => side(s, j)), Math.min(2, k), { gap: 30 }), g)] : []), M(w('inside', d.labels.inside, 'label', { align: 'center', color: 'accentWord', part: 'More inside' }) ?? nothing), Gap(30)]) }))
function insides(d, from) {
  const rest = d.stories.slice(from).map((s, i) => [s, from + i]), gap = [20, 30, 50], start = [Gap(42), M(Row([w('name', d.name, 'title', { lines: 1, part: 'Name of the newsletter' }), w('issue', d.issue, 'label', { lines: 1, align: 'right', color: 'quiet', part: 'Issue' }) ?? nothing], { cols: [1.6, 1], gap: 20 }), [11, 13, 18]), M(Rule('strip', { color: 'main', thick: 1.6 }), [22, 28, 42])]
  if (!rest.length) return [{ name: 'dates', tree: Stack([...start, ...end(d)]) }]
  return [{ name: 'arches', tree: Stack([...start, M(Rows(rest.map(([s, i]) => story(s, i, { tile: [100, 160, 300] })), Math.min(2, rest.length), { gap: 34, down: gap }), gap), ...end(d)]) }, { name: 'pairs', tree: Stack([...start, M(Rows(rest.map(([s, i]) => side(s, i)), 1, { down: gap }), gap), ...end(d)]) }]
}
export default {
  id: 'news/soft-arch', family: 'news', name: 'Soft arch',
  is: 'A calm letter: a quiet view through an arch on one side, a large soft name and the lead beside it.',
  good: 'a choir, a hospice, a garden club, a library, a small school; sad or thoughtful news too', not: 'a loud sale, a sports result, more than 6 stories',
  kinds: ['newsletter', 'class-newsletter'], tags: ['calm', 'soft', 'elegant', 'remembrance', 'community'],
  takes: { stories: [0, 6], dates: [0, 8], facts: [0, 4], photo: [0, 1], title: 110, name: 44 }, needs: ['name', 'lead'],
  sizes: ['letter', 'a4', 'booklet', 'post', 'story'], ways: ['ltr'], pairs: PAIRS, margin: 50,
  themes: { sage: { main: '#3f5a4c', accent: '#a9553a', sun: '#ecb56e', paper: '#fbf7ef' }, sea: { main: '#2f5166', accent: '#ad5a44', sun: '#f0bd82', paper: '#f9f7f2' }, dusk: { main: '#474262', accent: '#9d4e5c', sun: '#edb98c', paper: '#fbf6f2' }, frost: { main: '#3a5470', accent: '#9a4f40', sun: '#efcfa0', paper: '#f8f8f6' } },
  scenes: { garden: { theme: 'sage', on: ['garden', 'spring', 'summer', 'plants'] }, sea: { theme: 'sea', on: ['sea', 'beach', 'sailing', 'coast', 'lake', 'harbor'] }, winter: { theme: 'frost', on: ['snow', 'winter', 'sled', 'sledding', 'ski', 'january', 'december'] }, sill: { theme: 'dusk', on: ['died', 'memorial', 'remembrance', 'hospice', 'vigil', 'advent', 'grief'] } },
  one: (d, c) => (c.page.unit === 'px' ? screens(d, c.page) : sheets(d)),
  two: (d) => [4, 3, 2, 1, 0].filter((k) => k <= d.stories.length).map((k) => [firsts(d, k), insides(d, k)]),
}
