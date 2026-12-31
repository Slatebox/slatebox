// "Pattern word": large tiles of quarter circles, each set of them a mood (blooms, suns, waves, a party), and the words in the
// middle of them on a calm field, as large as they go. Square, upright and story are each laid out on their own.
import { Fill, Frame, Row, Stack, after } from '../../lib/flow.mjs'
import { face, w } from '../../lib/theme.mjs'
import { brushes, draw, known, rect, thingMarks, thingSays, tile, withColors, wordsOn } from '../../art/bold.mjs'

const small = face('Outfit', 600, [13, 20, 36], 1.25, { balance: true }), pair = face('Outfit', 700, [16, 30, 50], 1.12, { balance: true, lines: 2, spacing: -0.015 }), label = face('Outfit', 600, [12.2, 13, 15], 1.2)
const PAIRS = {
  outfit: { head: face('Outfit', 800, [20, 48, 92], 0.96, { balance: true, lines: 4, spacing: -0.022 }), line: face('Outfit', 500, [14, 17, 21], 1.24, { balance: true, lines: 3 }), big: face('Outfit', 700, [15, 30, 58], 1.08, { balance: true, lines: 3, spacing: -0.02 }), label, small, pair },
  lilita: { head: face('Lilita One', 400, [22, 52, 100], 0.95, { balance: true, lines: 4, spacing: -0.012 }), line: face('Outfit', 500, [14, 17, 21], 1.24, { balance: true, lines: 3 }), big: face('Outfit', 700, [15, 30, 58], 1.08, { balance: true, lines: 3, spacing: -0.02 }), label, small, pair },
}
// a set: its tiles in turn. [kind, turn, ground, shape, second shape]
const SETS = {
  bloom: { says: 'Large plain flowers and leaves', tiles: [['flower', 0, 'main', 'pale', 'sun'], ['leaf', 0, 'sun', 'main'], ['flower', 0, 'accent', 'sun', 'main'], ['leaf', 1, 'pale', 'main'], ['half', 0, 'sun', 'accent'], ['flower', 0, 'pale', 'accent', 'sun'], ['leaf', 1, 'accent', 'pale'], ['flower', 0, 'sun', 'pale', 'accent'], ['leaf', 0, 'main', 'sun']] },
  sun: { says: 'Suns and arcs', tiles: [['rings', 3, 'sun', 'accent', 'main'], ['rings', 2, 'main', 'sun', 'accent'], ['half', 0, 'accent', 'sun'], ['quarter', 0, 'pale', 'accent'], ['halves', 0, 'main', 'accent', 'sun'], ['dot', 0, 'pale', 'sun', 'accent'], ['rings', 1, 'accent', 'pale', 'sun'], ['bars', 1, 'sun', 'main']] },
  wave: { says: 'Waves and the sun over them', tiles: [['rings', 3, 'sun', 'main', 'accent'], ['halves', 0, 'main', 'sea', 'paper'], ['quarter', 1, 'paper', 'main'], ['dot', 0, 'accent', 'sun', 'paper'], ['bars', 1, 'paper', 'sea'], ['rings', 0, 'main', 'paper', 'sun'], ['halves', 0, 'sun', 'accent', 'main']] },
  party: { says: 'A party of plain shapes', tiles: [['dot', 0, 'accent', 'sun', 'main'], ['tri', 0, 'sun', 'main'], ['pair', 0, 'main', 'accent', 'sun'], ['bars', 0, 'pale', 'accent'], ['quarter', 2, 'sun', 'accent'], ['dot', 0, 'main', 'pale', 'accent'], ['tri', 1, 'accent', 'pale'], ['rings', 1, 'pale', 'main', 'sun']] },
}
// (the thing it is about stands in every fourth of them: a paw for the day at the shelter)
function tiles(set, c, cols, rows, W, H, has, thing = null) {
  const p = brushes(c.color), tw = W / cols, th = H / rows; let out = '', n = 0, last = null
  for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) { if (!has(q, r)) continue; const one = set.tiles[(q * 2 + r * 3 + (r >> 1) + (r === rows - 1 && rows === 4 ? 1 : 0)) % set.tiles.length], [kind, turn, ...tones] = one, x = q * tw, y = r * th; out += thing && (q + r * 2) % 4 === 1 ? rect(x - 0.5, y - 0.5, tw + 1, th + 1, p.fill(tones[0])) + thingMarks(thing, [x, y, tw, th], c, { on: tones[0], pad: 0.13, turned: r % 2 === 1 }) : tile(p, kind, q * tw, r * th, tw, th, tones, turn + (one === last ? 1 : 0)); last = one; n += 1 }
  return out
}
const more = (color) => ({ pale: color.shade, sea: color.hill1 })
function page(d, c0) {
  const c = withColors(c0, more), tall = c.page.height / c.page.width, story = tall > 1.6, square = tall < 1.1, set = SETS[d.scene] ?? SETS.sun, thing = !d.saying && d.scene !== 'bloom' && known(d.thing) ? d.thing : null
  // rows of the grid: pattern above, words, pattern and the small block below
  const rows = story ? 7 : square ? 4 : 5, top = story ? 2 : square ? 1 : 2, mid = 2, foot = rows - top - mid, th = 100 / rows, facts = d.facts ?? [], block = Boolean(d.act || facts.length), low = top + mid
  const text = (f) => String(f.value?.text ?? f.value ?? ''), talk = facts.length && (facts.length > 2 || facts.some((f) => text(f).length > 20))
  // (facts of more than a word or two have the whole row)
  const from = talk ? 0 : 50
  const art = Fill((x, y, W, H) => draw('picture', thing ? `${set.says}, and ${thingSays(thing).toLowerCase()}` : set.says, [x, y, W, H], tiles(set, c, 4, rows, W, H, (q, r) => (r < top || r >= low) && !(block && r === low && q >= (talk ? 0 : 2)), thing), c))
  const field = (id, at, role) => ({ at, kid: Fill((x, y, W, H) => ({ id, part: 'Field', x, y, w: W, h: H, style: { backgroundColor: c.color[role] } })) }), on = 'main', words = wordsOn(c, on), y0 = top * th, tallMid = mid * th
  const line = d.line && w('line', d.line, 'line', { color: 'ink', part: 'Line' })
  return [{ name: block ? 'field and block' : 'field', tree: Frame([
    { at: [0, 0, 100, 100], kid: art },
    { at: [6.6, y0 + tallMid * 0.1, 86.8, tallMid * (d.host ? (d.line ? 0.7 : 0.62) : 0.8)], v: 'middle', kid: Stack([after(w('title', d.title, 'head', { part: 'Title' }), [16, 22, 30]), line]) },
    d.host && { at: [6.6, y0 + tallMid * 0.855, 86.8, tallMid * 0.065], v: 'bottom', kid: w('host', d.host, 'label', { color: 'accentWord', quiet: 'quiet', lines: 1, part: 'Who it is from' }), most: 0.6 },
    block && field('block', [from, low * th, 100 - from, th], on),
    block && { at: talk ? [6.6, low * th + th * 0.12, 86.8, th * 0.76] : [54, low * th + th * 0.13, 40, th * 0.74], v: 'middle', kid: facts.length
      ? Stack(facts.slice(0, 3).map((f, i) => after(Stack([f.label && facts.length < 3 && after(w(`fact${i + 1}_label`, f.label, 'label', { color: 'sunWord', part: `${f.label} (label)` }), [4, 5, 7]), w(`fact${i + 1}`, f.value, facts.length === 1 ? 'big' : facts.length === 2 && !facts.some((one) => one.label) ? 'pair' : 'small', { color: words, part: f.label ?? `Fact ${i + 1}` })].filter(Boolean)), [8, 11, 16])))
      : w('act', d.act, 'big', { color: words, part: 'What to do' }) },
  ].filter(Boolean)) }]
}
export default {
  id: 'post/pattern-word', family: 'post', name: 'Pattern word',
  is: 'Big tiles of flowers, suns, waves or party shapes around a headline on a calm field.', good: 'a holiday, a quote, a sale, news in few words', not: 'a sad message, a long list',
  kinds: ['social-post', 'social-story', 'holiday-post', 'quote-post', 'sale-post', 'event-post'], tags: ['bold', 'modern', 'cheerful'],
  takes: { title: 56, line: 90, facts: [0, 3], photo: false }, needs: ['title'], sizes: ['post', 'square', 'story'], ways: ['ltr'],
  pairs: PAIRS, themes: {
    sunday: { main: '#26336b', accent: '#ee4b2b', sun: '#ffb81f', paper: '#fff6e6' }, garden: { main: '#0e5a45', accent: '#ef5d8f', sun: '#ffc53d', paper: '#fdf7ea' }, sea: { main: '#0d3f73', accent: '#ff6b4a', sun: '#ffd25a', paper: '#f3f8f7' }, berry: { main: '#5b1748', accent: '#ff5a3c', sun: '#ffab1a', paper: '#fff3ec' },
  },
  scenes: { sun: { theme: 'sunday', on: ['summer', 'morning', 'open', 'hours'] }, bloom: { theme: 'garden', on: ['spring', 'flower', 'garden', 'mother', 'easter', 'women'] }, wave: { theme: 'sea', on: ['pool', 'swim', 'beach', 'sea', 'fish'] }, party: { theme: 'berry', on: ['party', 'birthday', 'new year', 'sale', 'launch'] } },
  one: page,
}
