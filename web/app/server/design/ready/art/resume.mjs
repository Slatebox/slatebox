// What the resumes share: a job with its years and its lines, schools, skills, the ways to reach somebody, and how a long one goes on over
// a second page. Everything is real text, a note for each thing, so it can be typed over; only the dots and the lines are drawn. No bars
// or stars for how well somebody does a thing: nobody measured it.
import { Row, Stack, T, after as put, at, wide } from '../lib/flow.mjs'
import { art, face, said, w } from '../lib/theme.mjs'
import { after } from './blocks.mjs'
import { brushes, circle, path, r1, rect } from './bold.mjs'

/** The types of a resume, in the canvas's units (12 are 9 points). text: the family it is read in, head: the one of the name. */
export const types = (text, head, { weight = 600, name = [30, 42, 56], strong = 600, tall = 1.42, caps = 0.09, k = 1, spacing = -0.02 } = {}) => {
  const s = (...list) => list.map((n) => n * k)
  return {
    name: face(head, weight, name, 1.04, { lines: 2, balance: true, spacing }), role: face(text, 500, s(13.6, 16.4, 20), 1.24, { lines: 2, balance: true, least: 12.6 }), label: face(text, strong, s(10.8, 11.6, 12.8), 1.2, { caps: true, spacing: caps, lines: 1, least: 10.7 }),
    title: face(text, strong, s(13.2, 14.6, 16.6), 1.24, { least: 12.8 }), at: face(text, 400, s(12.4, 13.4, 15), 1.3, { least: 12 }), when: face(text, 400, s(11.8, 12.6, 13.8), 1.3, { least: 11.6 }), body: face(text, 400, s(12.4, 13.6, 15.2), tall, { least: 12.2 }), reach: face(text, 400, s(11.8, 12.8, 14.2), 1.4, { least: 11.6 }),
  }
}
export const JOB = [11, 18, 30]
const HEAD = [8, 12, 17], IN = [5, 7, 9]
/** Whether somebody has little to say yet: then the parts stand far apart and the page is still a whole one, not a corner of one. */
const lines = (d) => (d.about ? 3 : 0) + d.jobs.reduce((n, one) => n + 2 + (one.did?.length ?? 0), 0) + d.school.length * 2 + ['skills', 'languages', 'more'].filter((key) => d[key]?.length).length * 2
// (a resume they pasted is a whole one, however short)
export const few = (d) => !d.theirs && lines(d) < 15
/** The same arrangements in larger type as well, for somebody with little to say yet: the page is still full to its foot. */
export const grown = (d, ways) => (few(d) ? [...ways, ...ways.map(({ name, tree }) => ({ name: `${name}, large`, tree: { h: (W, c) => tree.h(W, larger(c)), put: (x, y, W, h, c, out) => tree.put(x, y, W, h, larger(c), out) } }))] : ways)
const LARGER = { role: 1.18, label: 1.12, title: 1.2, at: 1.2, when: 1.18, body: 1.22, reach: 1.2 }
const known = new WeakMap(), larger = (c) => { if (!known.has(c.type)) known.set(c.type, Object.fromEntries(Object.entries(c.type).map(([key, role]) => [key, LARGER[key] ? { ...role, size: [role.size[1], role.size[1] * LARGER[key], role.size[2] * LARGER[key] * 1.06] } : role]))); return { ...c, type: known.get(c.type) } } // (one set of types for one page: flow.mjs keeps its heights by it)
export const room = (d) => (few(d) ? [20, 50, 100] : [15, 25, 44])
export const edge = (d) => (few(d) ? [54, 84, 124] : [50, 60, 74])

/** Words side by side, as many to a line as go, with a dot between them. kids: [{ id, v, part }] */
export function Inline(id, kids, role, { gap = 22, align = 'left', color = 'ink', quiet = 'quiet', dots = 'accent', tall = 1.5 } = {}) {
  const all = kids.filter(({ v }) => said(v).text)
  if (!all.length) return null
  const set = (W, c) => {
    const f = c.type[role], g = gap * c.u, size = Math.round(Math.max(at(f.size, c.t) * c.u, f.least ?? 0) * 4) / 4, rows = [[]]; let x = 0
    for (const kid of all) { const own = Math.min(W, wide(f, said(kid.v).text) * size + 2.5); if (rows.at(-1).length && x + g + own > W + 0.5) { rows.push([]); x = 0 } const left = rows.at(-1).length ? x + g : 0; rows.at(-1).push({ kid, left, own }); x = left + own }
    const one = T('x', 'H', role).h(W, c), tops = [0]
    // (one thing longer than a line takes as many as it needs)
    rows.forEach((row, i) => { tops.push(tops[i] + size * tall + Math.max(...row.map(({ kid, own }) => w(kid.id, kid.v, role).h(own, c))) - one) })
    return { rows, size, g, tops, one }
  }
  return {
    h: (W, c) => { const { size, tops, one } = set(W, c); return tops.at(-1) - size * tall + one },
    put(x, y, W, h, c, out) {
      const { rows, tops, g, one, size } = set(W, c), p = brushes(c.color), from0 = out.length; let marks = ''
      rows.forEach((row, i) => {
        const long = row.at(-1).left + row.at(-1).own, from = align === 'center' ? (W - long) / 2 : 0
        row.forEach(({ kid, left, own }, n) => { w(kid.id, kid.v, role, { part: kid.part, color, quiet }).put(x + from + left, y + tops[i], own, one, c, out); if (n) marks += circle(from + left - g / 2 - 0.6, tops[i] + one / 2, size * 0.13, p.fill(dots)) })
      })
      // (under the words, though they never meet)
      if (marks && dots) out.splice(from0, 0, art(`${id}_dots`, 'Dots', [x, y, W, h], [0, 0, W, h], marks, 'Dots', c))
    },
  }
}
/** Lines of text each with a drawn dot before it, their second lines under their first words. */
export function Dotted(id, kids, { indent = 13, gap = IN, color = 'accent' } = {}) {
  const all = kids.filter(Boolean), stack = Stack(all.map((kid, i) => put(kid, i < all.length - 1 ? gap : 0)))
  if (!all.length) return null
  return { h: (W, c) => stack.h(W - indent * c.u, c), put(x, y, W, h, c, out) {
    const from = out.length, p = brushes(c.color); stack.put(x + indent * c.u, y, W - indent * c.u, h, c, out)
    out.splice(from, 0, art(`${id}_dots`, 'Dots', [x, y - 2, 8 * c.u, h + 4], [0, -2, 8 * c.u, h + 4], out.slice(from).filter((n) => n.words).map((n) => circle(3 * c.u, n.ink.y - y + n.size * 0.36, 1.9 * c.u, p.fill(color))).join(''), 'Dots', c))
  } }
}
/** A drawn line: full, or a short thick one. */
export const Bar = (id, { color = 'accent', wide: share = 46, thick = 4, align = 'left' } = {}) => ({ h: (_, c) => thick * c.u, put(x, y, W, h, c, out) { const own = Math.min(W, share * c.u); out.push(art(id, 'Line', [align === 'center' ? x + (W - own) / 2 : x, y, own, h], [0, 0, own, h], rect(0, 0, own, h, brushes(c.color).fill(color)), 'A line', c)) } })
export const Hair = (id, color = 'line', thick = 1.2) => ({ h: (_, c) => Math.max(2, thick * c.u), put(x, y, W, h, c, out) { out.push(art(id, 'Line', [x, y, W, h], [0, 0, W, h], path(`M0 ${r1(h / 2)}H${r1(W)}`, brushes(c.color).line(color, thick * c.u)), 'A line', c)) } })
/** Something painted behind a block, as wide and high as it is. draw(x, y, w, h, c) → notes */
export const Behind = (draw, kid) => ({ h: kid.h, put(x, y, W, h, c, out) { out.push(...[draw(x, y, W, h, c)].flat()); kid.put(x, y, W, h, c, out) } })
/** Two columns that start together, each with its own margins, over what is painted behind them. pad: [top, foot]; sides: [left of the first, right of the first, left of the second, right of the second] */
export const Columns = (first, second, { share = 0.34, pad = [54, 46], sides = [40, 26, 34, 48], behind = null, from = 0 } = {}) => {
  const ws = (W, c) => { const a = W * share; return [a - (sides[0] + sides[1]) * c.u, W - a - (sides[2] + sides[3]) * c.u] }
  return { h: (W, c) => { const [a, b] = ws(W, c); return Math.max(first?.h(a, c) ?? 0, second?.h(b, c) ?? 0) + (pad[0] + pad[1]) * c.u }, put(x, y, W, h, c, out) {
    const [a, b] = ws(W, c), top = y + pad[0] * c.u
    if (behind) out.push(...[behind(x, y - from * c.u, W * share, h + from * c.u, c)].flat())
    first?.put(x + sides[0] * c.u, top, a, first.h(a, c), c, out); second?.put(x + W * share + sides[2] * c.u, top, b, second.h(b, c), c, out)
  } }
}

export const heading = (d, key, o = {}) => w(`h_${key}`, d.headings[key], 'label', { part: `Heading, ${d.headings[key]}`, color: 'main', ...o })
/** A heading with what stands under it; nothing when there is nothing. rule: a drawn line under or over the heading. */
export const section = (d, key, kid, { rule = null, gap = HEAD, align, color } = {}) => (kid ? Stack([rule === 'over' && put(Hair(`l_${key}`), [9, 13, 18]), after(heading(d, key, { ...(align && { align }), ...(color && { color }) }), gap), rule === 'under' && put(Hair(`l_${key}`), gap), kid].filter(Boolean)) : null)
export const sections = (list, gap = [15, 25, 44]) => { const all = list.filter(Boolean); return all.length ? Stack(all.map((kid, i) => after(kid, i < all.length - 1 ? gap : 0))) : null }

const place = (key, i, names) => (field) => `${names[key]} ${i + 1}, ${field}`
/** One job. dates: 'right' beside the title, 'under' with the place, 'none' when they stand elsewhere. */
export function job(d, one, i, { dates = 'right', color = 'accentWord', dots = 'accent', cols = [3, 1.15] } = {}) {
  const part = place('job', i, { job: 'Job' }), first = one.title ? 'title' : 'at', id = `job${i + 1}`, when = w(`${id}when`, one.when, 'when', { part: part('years'), color: 'quiet', align: dates === 'right' ? 'right' : 'left' })
  const title = w(`${id}title`, one[first], 'title', { part: part('title'), quiet: 'quiet' }), at = first === 'title' ? w(`${id}at`, one.at, 'at', { part: part('employer'), color, quiet: 'quiet' }) : null
  const did = Dotted(id, (one.did ?? []).map(({ text, n: line }, n) => w(`${id}did${n + 1}`, text, 'body', { part: part(`line ${(line ?? n) + 1}`), quiet: 'quiet' })), { color: dots })
  const top = dates === 'right' && when ? Row([title, when], { cols, gap: 16 }) : title
  return Stack([after(top, at ? IN : dates === 'under' && when ? IN : did ? [7, 9.5, 13] : 0), after(at, dates === 'under' && when ? [4, 5.5, 7] : did ? [7, 9.5, 13] : 0), dates === 'under' ? after(when, did ? [7, 9.5, 13] : 0) : null, did].filter(Boolean))
}
export const jobs = (d, o = {}, some = d.jobs) => (some?.length ? Stack(some.map((one, i) => put(job(d, one, (d.from ?? 0) + i, o), i < some.length - 1 ? few(d) && !d.from ? [14, 28, 66] : JOB : 0))) : null)
export function school(d, { dates = 'right', color = 'accentWord', cols = [3, 1.15] } = {}) {
  if (!d.school?.length) return null
  return Stack(d.school.map((one, i) => {
    const part = place('school', i, { school: 'School' }), id = `school${i + 1}`, first = one.what ? 'what' : 'at', what = w(`${id}what`, one[first], 'title', { part: part('degree'), quiet: 'quiet' }), at = first === 'what' ? w(`${id}at`, one.at, 'at', { part: part('school'), color, quiet: 'quiet' }) : null, when = w(`${id}when`, one.when, 'when', { part: part('years'), color: 'quiet', align: dates === 'right' ? 'right' : 'left' })
    return put(Stack([after(dates === 'right' && when ? Row([what, when], { cols, gap: 16 }) : what, IN), after(at, dates === 'under' ? [4, 5.5, 7] : 0), dates === 'under' ? when : null].filter(Boolean)), i < d.school.length - 1 ? [9, 14, 22] : 0)
  }))
}
const items = (d, key, name) => (d[key] ?? []).map(({ text }, i) => ({ id: `${key}${i + 1}`, v: text, part: `${name} ${i + 1}` }))
export const skills = (d, o) => Inline('skills', items(d, 'skills', 'Skill'), 'body', o)
export const languages = (d, o) => Inline('languages', items(d, 'languages', 'Language'), 'body', o)
export const list = (d, key, name, o = {}) => (d[key]?.length ? Stack(items(d, key, name).map(({ id, v, part }, i) => put(w(id, v, 'body', { part, quiet: 'quiet', ...o }), i < d[key].length - 1 ? [5.5, 8, 11] : 0))) : null)
export const more = (d, o = {}) => (d.more?.length ? Dotted('more', items(d, 'more', 'Also').map(({ id, v, part }) => w(id, v, 'body', { part })), o) : null)
export const about = (d, o = {}) => w('about', d.about, 'body', { part: 'About', quiet: 'quiet', ...o })
const REACH = [['phone', 'Phone'], ['email', 'Email'], ['place', 'Town'], ['link', 'Link']]
export const reach = (d, o) => Inline('reach', REACH.map(([id, part]) => ({ id, v: d[id], part })), 'reach', o)
export const reachList = (d, o = {}) => { const all = REACH.filter(([id]) => said(d[id] ?? '').text); return all.length ? Stack(all.map(([id, part], i) => put(w(id, d[id], 'reach', { part, quiet: 'quiet', ...o }), i < all.length - 1 ? [5.5, 8, 11] : 0))) : null }
// (a browser sets a large name up to three hundredths wider than it is measured here: it is laid out a little narrower than its room)
const NEARLY = 0.965
export const name = (d, o = {}) => {
  const kid = w('name', d.name, 'name', { part: 'Name', color: 'main', quiet: 'main', ...o })
  return kid && { h: (W, c) => kid.h(W * NEARLY, c), dip: (W, c) => kid.dip(W * NEARLY, c), rise: (W, c) => kid.rise(W * NEARLY, c), put: (x, y, W, h, c, out) => kid.put(o.align === 'center' ? x + (W * (1 - NEARLY)) / 2 : x, y, W * NEARLY, h, c, out) }
}
export const role = (d, o = {}) => w('role', d.role, 'role', { part: 'What you do', color: 'accentWord', quiet: 'quiet', ...o })
/** The top of a second page: whose it is, and that it goes on. rule: null where the parts have a line over them already. */
export const again = (d, { color = 'main', rule = 'line' } = {}) => Stack([put(Row([w('name2', said(d.name).text, 'title', { part: 'Name', color }), T('page2', String(d.sheet ?? 2), 'when', { part: 'Page number', align: 'right', color: 'quiet' })], { cols: [5, 1] }), rule ? [9, 12, 15] : 0), rule && Hair('l_top', rule)].filter(Boolean))
/** Where a long one goes on: every way to part the jobs over two pages, the last with all of them on the first. pages(first, second) → [tree, tree].
 * column: what stands beside the work on the first. d.whole: the parts of one page already (lib/pour.mjs). */
export function parted(d, pages, { column = [] } = {}) {
  if (d.whole) return [pages(d, d).map((tree) => [{ name: 'page', tree }])]
  const n = d.jobs?.length ?? 0, rest = { jobs: [], about: null }, tail = ['school', 'skills', 'languages', 'more'], out = []
  for (let k = Math.max(1, n - 5); k <= n; k += 1) if (k < n || tail.some((key) => d[key]?.length)) out.push(pages({ ...d, jobs: d.jobs.slice(0, k), school: [], skills: [], languages: [], more: [], ...Object.fromEntries(column.map((key) => [key, d[key]])) }, { ...d, ...rest, jobs: d.jobs.slice(k), from: k, ...Object.fromEntries(column.map((key) => [key, []])) }).map((tree, i) => [{ name: `page ${i + 1} of two, ${k}`, tree }]))
  return out
}
export const FACTS = { family: 'resume', kinds: ['resume'], takes: { jobs: [0, 8], photo: false }, needs: [], sizes: ['letter', 'a4'], ways: ['ltr'] }
