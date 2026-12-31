// "Pattern night": the subject's own thing, tiled with bold geometry over the page and down one side; the calm corner that is
// left holds a huge title and the facts on a strict edge. One drawn thing carries it: a pawn, a record, a ball.
import { Fill, Frame, Row, Stack, after } from '../../lib/flow.mjs'
import { callsOut, face, w } from '../../lib/theme.mjs'
import { brushes, draw, full, known, rect, thingMarks, thingSays, tile, withColors} from '../../art/bold.mjs'
import { Gap } from '../../art/blocks.mjs'

const text = { label: face('Space Grotesk', 700, [11.4, 14, 17], 1.2, { least: 10.8 }), small: face('Space Grotesk', 500, [13.5, 18, 24], 1.24, { least: 11.8, balance: true }), fact: face('Space Grotesk', 700, [19, 26, 38], 1.14, { least: 13, balance: true, lines: 6 }), foot: face('Space Grotesk', 700, [14, 19, 26], 1.2, { least: 12, balance: true, lines: 2 }) }
const PAIRS = {
  wide: { ...text, head: face('Unbounded', 800, [26, 64, 132], 1.02, { balance: true, lines: 5, spacing: -0.032 }), line: face('Space Grotesk', 500, [14, 20, 27], 1.24, { balance: true, lines: 4 }), big: face('Unbounded', 700, [18, 27, 42], 1.12, { lines: 5, balance: true, spacing: -0.03 }) },
  tall: { ...text, head: face('Big Shoulders', 900, [44, 104, 210], 1.06, { balance: true, lines: 5, caps: true, spacing: -0.012 }), line: face('Space Grotesk', 500, [14, 20, 27], 1.24, { balance: true, lines: 4 }), big: face('Big Shoulders', 800, [27, 42, 64], 1, { lines: 5, balance: true }) },
}
// which tile stands where: T the thing, the others plain geometry (art/bold.mjs)
const KINDS = ['T', 'rings', 'T', 'leaf', 'quarter', 'T', 'halves', 'T', 'T', 'pair', 'T', 'rings', 'dot', 'T', 'leaf', 'T']
const more = (color) => ({ night: color.tint })
function tiles(d, c, cols, rows, W, H, has) {
  const p = brushes(c.color), tw = W / cols, th = H / rows, name = known(d.thing) ? d.thing : 'star', grounds = ['main', 'sun', 'accent', 'tint'], fits = { main: ['sun', 'accent'], sun: ['accent', 'main'], accent: ['tint', 'sun'], tint: ['accent', 'sun'] }
  let out = '', n = 0
  for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
    if (!has(q, r)) continue
    const on = grounds[(q + r * 3 + (r >> 1)) % 4], kind = (q + r) % 2 ? KINDS[(n * 5 + 1) % 16] : 'T', x = q * tw, y = r * th
    const real = kind === 'T' && (q + r) % 2 ? ['rings', 'leaf', 'halves', 'pair', 'quarter'][n % 5] : kind
    out += real === 'T' ? rect(x - 0.5, y - 0.5, tw + 1.5, th + 1.5, p.fill(on)) + thingMarks(name, [x, y, tw, th], c, { on, pad: 0.11, turned: n % 3 === 1 }) : tile(p, real, x, y, tw, th, [on, ...fits[on]], n)
    n += 1
  }
  return { marks: out, says: `A pattern with ${thingSays(name).toLowerCase()}` }
}
const fact = (id, name, v, role = 'fact') => v && Stack([after(w(`${id}_label`, name, 'label', { color: 'accentWord', part: `${name} (label)` }), [6, 8, 11]), w(id, v, role, { part: name, quiet: 'soft' })])

function page(d, c0) {
  const c = withColors(c0, more), L = d.labels, tall = c.page.height / c.page.width, story = tall > 1.6, square = tall < 1.1
  const cols = 4, rows = story ? 7 : square ? 4 : 5, tw = 100 / cols, th = 100 / rows
  // (much to say: a row of the pattern less, and the facts under each other)
  const facts0 = [d.day || d.time, d.place, d.price].filter(Boolean).length, ways = [[false, square ? 1 : 2], [true, square ? 1 : 2], ...(square ? [] : [[false, 1], [true, 1]]), [false, 1, true], [true, 1, true]]
  const long = facts0 > 2 && /\S{17}/.test([d.place, d.address].map((v) => String(v?.text ?? v ?? '')).join(' ')) || c.page.unit === 'px' && (facts0 > 2 || [d.day, d.place, d.address, d.price].some((v) => String(v?.text ?? v ?? '').split(/\s+/).some((word) => word.length > 9)))
  return ways.filter(([under, , all]) => under || all || !long).map(([under, top, all]) => { // (all: the words have the whole width, the pattern is one row over them)
  const pattern = Fill((x, y, W, H) => { const t = tiles(d, c, cols, rows, W, H, (q, r) => (r < top || (q === cols - 1 && !all)) && !(story && r === rows - 1 && q < 0)); return draw('picture', t.says, [x, y, W, H], t.marks, c) })
  const left = 6.2, wide = all ? 100 - 2 * left : 100 - tw - left - 3.6, y0 = top * th, end = story ? 86 : 96.4, room = end - y0, when = [d.day, d.time].map((v) => (v?.text ?? v)).filter(Boolean)
  const day = d.day && { ...(d.day.sample ? { sample: true } : {}), text: when.join('\n') }
  const hours = !d.day && d.time, list = (d.what ?? []).slice(0, 6), place = d.place && { text: [d.place, d.address].map((v) => v?.text ?? v).filter(Boolean).join('\n'), sample: d.place?.sample }
  const facts = [fact('day', L.day, day, 'big'), hours && fact('time', L.time, d.time), fact('place', L.place, place), fact('price', L.price, d.price)].filter(Boolean), calls = callsOut(d), split = [0, 1].map((k) => list.filter((_, i) => i % 2 === k))
  const lower = room * (story ? 0.06 : 0.085), high = end - y0 - 3.2 - (d.act || (d.reach && !calls) ? lower + 2.4 : 0)
  // two ways: the facts side by side, or under each other when their words are long
  return { name: `${under ? 'facts under' : 'facts beside'}${all ? ', the whole width' : top < 2 && !square ? ', much to say' : ''}`, tree: Frame([
    { at: [0, 0, 100, 100], kid: pattern },
    { at: [left, y0 + 3.2, wide, high], kid: full(Stack([
      d.host && after(w('host', d.host, 'label', { lines: 2, color: 'accentWord', quiet: 'soft', part: 'Who it is from' }), [13, 18, 26]),
      after(w('title', d.title, 'head', { part: 'Title' }), [15, 24, 38]), d.line && after(w('line', d.line, 'line', { color: 'soft', part: 'Line' }), [16, 26, 42]),
      list.length && after(Row(split.map((some, k) => Stack(some.map((one, i) => after(w(`what${i * 2 + k + 1}`, one.text, 'small', { part: `What ${i * 2 + k + 1}` }), [6, 9, 13])))), { gap: 18 }), [16, 26, 42]),
      facts.length && (under ? Stack(facts.map((f) => after(f, [10, 15, 24]))) : all && facts.length > 2 ? Stack([after(Row(facts.slice(0, 2), { gap: 20 }), [10, 15, 24]), ...facts.slice(2)]) : Row(facts, { cols: facts.length > 2 ? [1.15, 1, 0.8] : facts.length > 1 ? [1.15, 1] : [1], gap: 20 })),
      calls && Stack([Gap([14, 22, 34]), fact('reach', L.reach, d.reach, 'big')]),
    ], { fills: true }), high) },
    (d.act || (d.reach && !calls)) && { at: [left, end - lower, wide, lower], v: 'bottom', kid: Row([d.act && w('act', d.act, 'foot', { part: 'What to do' }), d.reach && !calls && w('reach', d.reach, 'foot', { align: d.act ? 'right' : 'left', color: 'quiet', quiet: 'quiet', part: 'How to reach us' })].filter(Boolean), { cols: d.act && d.reach && !calls ? [1.2, 1] : [1], gap: 16 }), most: 0.85 },
  ].filter(Boolean)) }
  })
}
export default {
  id: 'event/pattern-night', family: 'event', name: 'Pattern night',
  is: 'A loud pattern of one drawn thing (a pawn, a record, a ball) around a huge title.', good: 'a club night, a game, a concert, a lesson, a tournament', not: 'a sad message, a formal evening, a photo',
  kinds: ['event-flyer', 'poster', 'tournament-poster', 'service-flyer'], tags: ['loud', 'modern', 'night', 'young'],
  takes: { title: 48, line: 90, what: [0, 6], photo: false }, needs: ['title'], sizes: ['letter', 'a4', 'poster', 'post', 'story'], ways: ['ltr'], picks: 'thing',
  pairs: PAIRS, themes: {
    dusk: { main: '#7f6bff', accent: '#ff5b45', sun: '#ffc62e', paper: '#17122e' }, day: { main: '#1d3bb3', accent: '#f0452f', sun: '#ffc21a', paper: '#fbf4e4' },
    pitch: { main: '#0c5a3e', accent: '#ff6a3d', sun: '#d9ef4f', paper: '#f7f6ec' }, club: { main: '#ff7ab8', accent: '#2fd1c5', sun: '#ffe14a', paper: '#121318' },
  },
  one: page,
}
