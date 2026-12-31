// A resume longer than two pages, over as many as it needs. Its parts are taken as pieces, in the order the page reads them: a job with
// its first line, each further line, a school, a skill; a long paragraph by its sentences, and a sentence that is long itself between
// words. Every page takes as many as stand on it at a size that reads well. So nothing runs off a page, however long one job is, and no
// name of a job or a part stands alone at a page's foot. A job that goes on says so under its name.
import { lay } from './flow.mjs'
import { said } from './theme.mjs'

const LONG = 90, SENTENCE = 240, WORDS = 150
/** How loose a page is filled, and set at most: all of them read alike, the last as well. */
const FILL = 0.25, SET = 0.42
const ORDER = ['about', 'jobs', 'school', 'skills', 'languages', 'more']

/** A text in pieces that make it again when they stand in a row. */
export function piecesOf(text) {
  const all = String(text ?? '')
  if (all.length <= LONG) return [all]
  return all.split(/(?<=[.!?…]["”'’)]*\s+)(?=\S)|(?<=[。！？]|\n)/u).flatMap((one) => {
    if (one.length <= SENTENCE) return [one]
    const out = []
    for (const word of one.match(/\s*\S+\s*$|\s*\S+/gu) ?? [one]) for (const bit of word.length > WORDS ? word.match(new RegExp(`.{1,${WORDS}}`, 'gsu')) : [word]) { if (out.length && out.at(-1).length + bit.length <= WORDS) out[out.length - 1] += bit; else out.push(bit) }
    return out
  }).filter(Boolean)
}
/** Everything of these parts, in pieces: { key, i: which of the part, n: which line of a job, text, head: a job begins with it }. */
function stream(d, keys) {
  return keys.flatMap((key) => {
    if (key === 'about') return said(d.about ?? '').text ? piecesOf(said(d.about).text).map((text) => ({ key, i: 0, text })) : []
    if (key !== 'jobs') return (d[key] ?? []).flatMap((one, i) => piecesOf(said(key === 'school' ? one.what ?? '' : one.text).text).map((text, k) => ({ key, i, text, first: !k })))
    return d.jobs.flatMap((one, i) => { const lines = (one.did ?? []).flatMap(({ text }, n) => piecesOf(text).map((piece) => ({ key, i, n, text: piece }))); return [{ key, i, ...lines[0], head: true }, ...lines.slice(1)] })
  })
}
/** The parts of a page out of its pieces. sheet: which page it is, from 0. */
function partsOf(d, some, sheet) {
  const of = (key) => some.filter((one) => one.key === key), rows = (list, by) => [...new Set(list.map(by))].map((n) => list.filter((one) => by(one) === n)), whole = (list) => list.map(({ text }) => text).join('').trim()
  const out = { ...d, whole: true, sheet: sheet + 1, about: null, jobs: [], school: [], skills: [], languages: [], more: [] }, about = of('about'), jobs = of('jobs')
  // (a sample keeps being one: "Your name" stands at the top, never here)
  if (about.length) { out.about = whole(about); if (about[0].text !== piecesOf(said(d.about).text)[0]) out.headings = { ...d.headings, about: `${d.headings.about} ${d.goesOn}` } }
  out.from = jobs[0]?.i ?? 0
  out.jobs = rows(jobs, ({ i }) => i).map((own) => {
    const one = d.jobs[own[0].i], did = rows(own.filter(({ text }) => text !== undefined), ({ n }) => n).map((line) => ({ text: whole(line), n: line[0].n }))
    return own[0].head ? { ...one, did } : { title: `${said(one.title ?? one.at ?? one.when).text ?? ''} ${d.goesOn}`.trim(), at: null, when: null, did }
  })
  out.school = rows(of('school'), ({ i }) => i).map((own) => ({ ...(own[0].first ? d.school[own[0].i] : { at: null, when: null }), what: whole(own) || null }))
  for (const key of ['skills', 'languages', 'more']) out[key] = rows(of(key), ({ i }) => i).map((own) => ({ text: whole(own) }))
  return out
}
/** template, its content, c → the pages, laid out. A template with a column beside the work names what stands there (`column`): it is filled beside, page by page. */
export function pour(template, d, c, keep = []) {
  const beside = template.column ?? [], main = stream(d, ORDER.filter((key) => !beside.includes(key))), side = stream(d, beside), out = []
  const tree = (some, sheet) => template.two(partsOf(d, some, sheet), c)[0][sheet ? 1 : 0], H = c.page.height, c0 = { ...c, t: FILL, g: FILL }
  const fits = (some, sheet) => tree(some, sheet)[0].tree.h(c.page.width, c0) <= H
  /** The most of a list, from `from` on, that stands on the page beside what is there. */
  const most = (list, from, sheet, there) => {
    let low = 0, high = 1
    const ok = (n) => fits([...there, ...list.slice(from, from + n)], sheet)
    while (from + low < list.length && ok(Math.min(high, list.length - from))) { low = Math.min(high, list.length - from); high = low * 2 }
    while (high - low > 1) { const mid = (low + high) >> 1; if (from + mid <= list.length && ok(mid)) low = mid; else high = mid }
    return from + low
  }
  let a = 0, b = 0
  while ((a < main.length || b < side.length) && out.length < 60) {
    const sheet = out.length
    let to = most(main, a, sheet, [])
    if (to < main.length && main[to].key === 'jobs' && !main[to].head) {
      const { i } = main[to], mine = (one) => one.key === 'jobs' && one.i === i, start = main.findIndex(mine), end = main.findLastIndex(mine) + 1, lines = (list) => list.reduce((n, one) => n + 1 + (one.head ? 1.5 : 0) + (one.text?.length ?? 0) / LONG, 0)
      // a job that one page holds is kept whole, when this page is well filled without it
      if (start > a && (to - start < 2 || (lines(main.slice(a, start)) > lines(main.slice(a, to)) * 0.6 && fits(main.slice(start, end), sheet + 1)))) to = start
      // no last line alone on the next
      else if (end - to === 1 && to - Math.max(start, a) > 2) to -= 1
    }
    const own = main.slice(a, to), until = b < side.length ? most(side, b, sheet, own) : b
    // (one piece that no page holds: it stands there all the same, and the check says so)
    const none = to === a && until === b, some = none ? [...(a < main.length ? main.slice(a, a + 1) : side.slice(b, b + 1))] : [...own, ...side.slice(b, until)]
    out.push(lay(tree(some, sheet), { ...c, loosest: SET }, keep[sheet]))
    if (none) { if (a < main.length) a += 1; else b += 1 } else { a = to; b = until }
  }
  return out
}
/** All the words of some notes as they read, and those of a part that goes on over a page once more in a row. list: [{ part, text }] */
export const inARow = (list) => { const by = new Map(); for (const { part, text } of list) if (text) by.set(part, [...(by.get(part) ?? []), text]); return [...list.map(({ text }) => text ?? ''), ...[...by.values()].filter((some) => some.length > 1).map((some) => some.join(' '))].join(' ') }
