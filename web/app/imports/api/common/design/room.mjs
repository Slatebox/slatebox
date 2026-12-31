// Where one more line of words has room on a page, in the page's own column: under its last line, with the lines after it moved down,
// the lines above moved up or all of them set a little closer, and never on other words, on a picture or at the page's edge. Pure.
//
//   lineOn(page, text, { by, side })  → { box, size, like, moves: [[note, { y, x?, width?, height?, fontSize? }]], headline? } or null: no room
//   overlaps(page)                    → how many of its words stand on other words or off the page
import { contrast } from '../note-style.mjs'
import { UNKNOWN, linesThrough, paintsAt } from './behind.mjs'
import { plateOf, seenOn } from './logo-look.mjs'
import { boxOf, isLogo, kindOf, sizesOf, spoken, wordsOf } from './pages.mjs'

const round = (n, places = 1) => Math.round(n * 10 ** places) / 10 ** places
// a letter's width by its kind, as a share of the size, and how much wider or narrower a face is than most
const WIDTHS = [[/[ilj.,:;'’|!1tfr\s()-]/u, 0.34], [/[mwMW@]/u, 0.88], [/&/u, 0.75], [/[\d$€£+=#]/u, 0.64], [/\p{Lu}/u, 0.66]]
const FACES = { Anton: 0.71, 'Space Grotesk': 0.99, 'PT Sans': 0.9, 'Courier Prime': 1.16, Caveat: 0.74, 'Archivo Black': 1.2, 'Bebas Neue': 0.76, 'League Gothic': 0.68, Oswald: 0.86 }
const widths = new Map()
const widthOf = (letter) => { let wide = widths.get(letter); if (wide === undefined) { wide = WIDTHS.find(([kind]) => kind.test(letter))?.[1] ?? 0.56; if (widths.size > 4000) widths.clear(); widths.set(letter, wide) } return wide }
const saidIn = (o, line) => (o.textTransform === 'uppercase' ? line.toUpperCase() : line)
const sumOf = (said, from = 0) => { let sum = from; for (const letter of said) sum += widthOf(letter); return sum }
// (Fraunces is as wide at 800 as others are at 900)
const spanOf = (o, sum, length) => (sum * (FACES[o.fontFamily] ?? 1) * (Number(o.fontWeight) >= (o.fontFamily === 'Fraunces' ? 800 : 900) ? 1.12 : Number(o.fontWeight) >= 600 ? 1.06 : 1) + (Number(o.letterSpacing) || 0) * length) * (Number(o.fontSize) || 14)
const wideOf = (o, line) => { const said = saidIn(o, line); return spanOf(o, sumOf(said), said.length) }
const widest = (o, rows) => rows.reduce((most, row) => Math.max(most, wideOf(o, row)), -Infinity)
const turned = (o) => Boolean(o.rotate?.rotationAngle || o.rotationAngle)
const filled = (o) => !['', 'transparent', 'none'].includes(String(o.backgroundColor ?? '').toLowerCase())
/** The lines words take in a width. (Widths are near, not exact: words that nearly fit do.) */
const linesOf = (o, width) => laidOf(o, width).rows
// (the same with true widths, where there are fonts: they are nobody else's lines, so none is kept)
function truly(o, width, wide) {
  const rows = []
  for (const line of String(o.text).split('\n')) {
    let now = ''
    for (const word of line.split(' ')) { const next = now ? `${now} ${word}` : word; if (now && wide(o, next) > width) { rows.push(now); now = word } else now = next }
    rows.push(now)
  }
  return { rows, wide: Math.max(...rows.map((row) => wide(o, row))) }
}
// (asked again and again for the same words while a place is looked for: the last ones are kept)
const laid = new Map()
function laidOf(o, width) {
  const key = JSON.stringify([width, o.fontSize, o.fontFamily, o.fontWeight, o.letterSpacing, o.textTransform]), text = String(o.text)
  if (laid.size > 40 && !laid.has(text)) laid.clear()
  const known = laid.get(text) ?? laid.set(text, new Map()).get(text)
  if (known.size > 40 && !known.has(key)) known.clear()
  if (!known.has(key)) { const rows = brokenOf(o, width); known.set(key, { rows, wide: widest(o, rows) }) }
  return known.get(key)
}
function brokenOf(o, width) {
  const rows = []
  for (const line of String(o.text).split('\n')) {
    // (a line is measured as it grows, one word more at a time)
    let now = [], sum = 0, length = 0
    for (const word of line.split(' ')) {
      const said = saidIn(o, word), more = now.length ? sumOf(said, sumOf(' ', sum)) : sumOf(said), long = now.length ? length + 1 + said.length : said.length
      if (now.length && spanOf(o, more, long) > width * 1.1) { rows.push(now.join(' ')); [now, sum, length] = [word ? [word] : [], sumOf(said), said.length] } else { if (now.length || word) now.push(word); [sum, length] = [more, long] }
    }
    rows.push(now.join(' '))
  }
  return rows
}
// (what is said in one breath: a month and its day, an hour and its half of the day, a sum, two sides of a dash)
const TOGETHER = /(?:\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d+\S*|\d \S*(?:am|pm|a\.m|p\.m|uhr)\b\S*|[$€£] \d\S*|\d\)? \d\S*|\b(?:room|suite|unit|no\.|apt\.?|apartment) \S*\d\S*|\S+ [–-] \S+)$/i
/** Whether words of two lines leave one short word alone on the second. */
const leaves = (o, rows) => rows.length === 2 && !/\n/.test(o.text) && !/ /.test(rows[1]) && rows[0].split(' ').length > 2 && wideOf(o, rows[1]) < wideOf(o, rows[0]) * 0.4
/**
 * A narrower width for words that would leave one short word alone on their second line, so that both lines are of about one length: the
 * words stay as they are, and it is two lines still. The same width when none is left alone, or when no break is sure enough.
 */
export function evenWidth(o, width) {
  // (how wide letters are is near, not exact: what is left alone when they are a little wider counts, but words that may stand on one line do)
  if (linesOf(o, width).length !== 2 || ![0.88, 0.91, 0.95, 1].some((near) => leaves(o, linesOf(o, width * near)))) return width
  const words = String(o.text).split(' ')
  let best = null
  for (let i = 1; i < words.length - 1; i += 1) {
    if (TOGETHER.test(words.slice(0, i + 1).join(' ')) || /^(?:a|an|the|of|to|at|in|on|for|and|or|&|by|with|from)$/i.test(words[i - 1])) continue
    const first = words.slice(0, i).join(' '), most = Math.max(wideOf(o, first), wideOf(o, words.slice(i).join(' '))), next = wideOf(o, `${first} ${words[i]}`)
    if (next > most * 1.12 && next / most > (best?.sure ?? 0) && Math.sqrt(most * next) < width) best = { sure: next / most, width: Math.sqrt(most * next) }
  }
  return best ? best.width : width
}
const highOf = (o) => (Number(o.fontSize) || 14) * (Number(o.lineHeight) || 1.3)
/** Where the letters of a piece are. wide: (piece, line) → its true width, where there are fonts to measure with. */
export function inkOf(o, box = boxOf(o), wide = null) {
  if (turned(o) || filled(o)) return box
  const inset = Number(o.textBox?.x) || 0, room = box.width * (1 - 2 * inset) - 14, size = Number(o.fontSize) || 14
  const { rows, wide: most } = wide ? truly(o, Math.max(room, 1), wide) : laidOf(o, Math.max(room, 1))
  const width = Math.min(box.width, most)
  const from = box.width * inset + 7, x = (Number(o.textOffset?.x) || 0) + (o.textXAlign === 'left' ? box.x + from : o.textXAlign === 'right' ? box.x + box.width - from - width : box.x + (box.width - width) / 2)
  // as a page sets them (slateboxjs design/content.ts): lines of one height, from 5 px under the top, to 5 px over the foot, or in the middle
  const more = (rows.length - 1) * highOf(o), all = more + highOf(o), part = Number(o.textBox?.h) ? { y: box.y + box.height * (Number(o.textBox.y) || 0), height: box.height * Number(o.textBox.h) } : box
  const top = o.textYAlign === 'top' ? part.y + 5 : o.textYAlign === 'bottom' ? part.y + part.height - 5 - all : part.y + (part.height - all) / 2
  const y = top + highOf(o) / 2 - size * 0.38 + (Number(o.textOffset?.y) || 0), height = more + size * 0.94
  return { x, y, width, height }
}
/**
 * The same words in letters `scale` times as large, for a page in another size: → { scale, width, height, at(x, y) → box } what the letters
 * take, and the note's box when they begin at a place. In lines no wider than `most`: a little smaller when that is enough or when the
 * lines were broken by hand (never under `least`), else in more lines. loose: also what was broken by hand may break once more. Null: a plain box.
 */
export function setterOf(o) {
  if (turned(o) || filled(o) || !(Number(o.fontSize) > 0)) return null
  // (words with an outline of their own, a design made here, keep a share of their box clear on each side)
  const across = 1 - 2 * (Number(o.textBox?.x) || 0), down = Number(o.textBox?.h) || 1
  const box = boxOf(o), size = Number(o.fontSize), room = Math.max(box.width * across - 14, 1), { rows: were, wide: most } = laidOf(o, room), wide = most * 1.03
  return (asked, most = Infinity, least = 0, loose = false) => {
    const fits = most / wide, narrow = asked > fits, whole = (!loose && String(o.text).includes('\n')) || (were.length === 1 && String(o.text).trim().length <= 24) // (a day, a place, a name stays on its line)
    let scale = narrow && (whole || fits > asked * 0.72) ? Math.max(least, Math.min(asked, fits)) : asked
    // (one line more than there were, no tower of single words)
    while (narrow && !whole && scale > least && linesOf({ ...o, fontSize: size * scale }, most * 0.92).length > were.length + 1) scale = Math.max(least, scale * 0.93)
    // (the room a note keeps around its words is the same in every size: only the rest of it grows)
    const next = { ...o, fontSize: size * scale, ...(o.textOffset && { textOffset: { x: (Number(o.textOffset.x) || 0) * scale, y: (Number(o.textOffset.y) || 0) * scale } }) }
    const again = scale > fits * 1.001 && !whole, width = (again ? most + 14 : room * scale + 14) / across, rows = again ? linesOf(next, most * 0.88).length : were.length
    const height = (Math.max(1, box.height * down - 10) * scale + 10 + Math.max(0, rows - were.length) * highOf(next)) / down, ink = inkOf(next, { x: 0, y: 0, width, height }), full = again ? inkOf(next, { x: 0, y: 0, width: (most * 0.88 + 14) / across, height }) : ink // (letters a little wider than thought take one line more)
    return { scale, width: ink.width, height: full.height, at: (x, y) => ({ x: x - ink.x, y: y - full.y, width, height, ...(again && { wraps: most * 0.88 + 14 }) }) } // (narrower than wraps, its lines break somewhere else)
  }
}
/** A headline of several lines in fewer, for a page with room beside it: whole lines joined, as even as can be. → [{ text, set }], the most lines first. */
export function foldsOf(o) {
  if (turned(o) || filled(o) || !(Number(o.fontSize) > 0)) return []
  const box = boxOf(o), rows = linesOf(o, Math.max(box.width * (1 - 2 * (Number(o.textBox?.x) || 0)) - 14, 1)).map((row) => String(row).trim()).filter(Boolean), folds = []
  if (rows.length < 2 || rows.length > 8) return []
  const split = (from, parts) => (parts === 1 ? [[rows.slice(from).join(' ')]] : Array.from({ length: rows.length - from - parts + 1 }, (_, i) => split(from + i + 1, parts - 1).map((rest) => [rows.slice(from, from + i + 1).join(' '), ...rest])).flat())
  for (let n = rows.length - 1; n >= 1; n -= 1) {
    const widest = (lines) => Math.max(...lines.map((line) => wideOf(o, line))), ways = split(0, n), even = Math.min(...ways.map(widest)) * 1.12
    // (among breaks that are nearly as even, the one that ends on the shortest line)
    const text = ways.filter((lines) => widest(lines) <= even).sort((a, b) => wideOf(o, a.at(-1)) - wideOf(o, b.at(-1)))[0]
    const high = box.height - (rows.length - n) * highOf(o), width = widest(text) * 1.06 + 14
    folds.push({ text: text.join('\n'), set: setterOf({ ...o, text: text.join('\n'), width: width / (1 - 2 * (Number(o.textBox?.x) || 0)), height: Math.max(high, n * highOf(o)) }) })
  }
  return folds
}
const meets = (a, b, pad = 0) => a.x < b.x + b.width + pad && b.x < a.x + a.width + pad && a.y < b.y + b.height + pad && b.y < a.y + a.height + pad
const across = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width

/** What words keep clear of at the edges of a page: a story keeps clear of what a phone draws over it, too. */
export function safeOf(page) {
  const { box, options, size } = page, m = Math.max(Math.min(box.width, box.height) * 0.045, (Number(options.page?.margin) || 0) * ({ in: 96, mm: 96 / 25.4 }[size?.unit] ?? 1)), tall = options.page?.safe === 'story' || (page.size.unit === 'px' && page.size.h / page.size.w > 1.7)
  return { x: box.x + m, y: box.y + (tall ? box.height * 0.13 : m), right: box.x + box.width - m, bottom: box.y + box.height * (tall ? 0.82 : 1) - (tall ? 0 : m) }
}
const SPOTS = [0.02, 0.18, 0.34, 0.5, 0.66, 0.82, 0.98].flatMap((x) => [0.05, 0.275, 0.5, 0.725, 0.95].map((y) => [x, y]))
const paperOf = ({ options }) => (options.fillGradient ? options.fillGradient.stops?.[0]?.color ?? options.backgroundColor : options.backgroundColor)
const artOf = (o) => ({ svg: o.svgContent, fit: o.artwork?.fit, align: o.artwork?.align })
/** What a part paints at points of the page: a color, null where that cannot be known (a photo), undefined where it paints nothing. */
function paintsOf(o, points) {
  const b = boxOf(o), kind = kindOf(o), of = (paint) => points.map(([x, y]) => (x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height ? paint : undefined))
  if (kind === 'photo' || (kind === 'note' && !filled(o) && o.fillGradient)) return of(null)
  if ((kind === 'note' || kind === 'words') && filled(o)) return of(o.backgroundColor)
  if (kind !== 'drawing') return of(undefined)
  const paints = turned(o) ? null : paintsAt(artOf(o), b, points.map(([x, y]) => [(x - b.x) / b.width, (y - b.y) / b.height])), there = of(null)
  return paints ? paints.map((paint, i) => (there[i] === undefined || !paint ? undefined : paint === UNKNOWN ? null : (paint.name && o.artwork?.tokens?.[paint.name]) ?? paint.hex)) : there
}
/** The colors behind a box, from the page and its drawings, or null where that cannot be known (a photo, a line drawn there). */
function behind(page, box) {
  const points = SPOTS.map(([x, y]) => [box.x + x * box.width, box.y + y * box.height])
  let seen = points.map(() => paperOf(page))
  for (const o of page.parts) {
    const b = boxOf(o), kind = kindOf(o)
    if (!meets(b, box)) continue
    if (kind === 'photo' || (kind === 'note' && !filled(o) && o.fillGradient)) return null
    // (a line drawn there runs through the words)
    if (kind === 'drawing' && (turned(o) || linesThrough(artOf(o), b, { ...box, x: box.x - b.x, y: box.y - b.y }) !== false)) return null
    const paints = paintsOf(o, points)
    if (paints.includes(null)) return null
    seen = seen.map((was, i) => paints[i] ?? was)
  }
  return seen
}
/** Whether these words can be read there: one ground behind all of them, or grounds they read on alike. */
function readsAt(page, letters, ink, ground, share = 0.25) {
  // (with a little air: words that only just clear a picture look as if they touch it)
  const air = letters.height * share, box = { x: letters.x - air, y: letters.y - air, width: letters.width + air * 2, height: letters.height + air * 2 }, seen = behind(page, box)
  if (!seen) return false
  const all = [...new Set(seen)]
  if (!/^#[0-9a-f]{6}$/i.test(ink ?? '')) return all.length === 1
  return all.every((color) => /^#[0-9a-f]{6}$/i.test(color ?? '') && contrast(ink, color) >= 4.2) && (all.length === 1 || all.every((color) => ground.has(color)))
}

/** The colors these words stand on, or null where that cannot be known (a photo, a line drawn there). */
export const groundUnder = (page, o) => { const under = behind({ ...page, parts: page.parts.slice(0, Math.max(0, page.parts.findIndex(({ id }) => id === o.id))) }, inkOf(o)); return under && [...new Set(under)].filter((color) => /^#[0-9a-f]{6}$/i.test(color ?? '')) }

const stood = new WeakMap() // page → how its words read where they stood
/** Whether words that read where they stood read there still, with their letters grown or moved: { letters, ink, was, size }. */
export function readsStill(page, { letters, was, ink, size }) {
  if (!stood.has(page)) stood.set(page, new Map())
  const key = `${was.x} ${was.y} ${was.width} ${was.height} ${ink}`, known = stood.get(page)
  if (!known.has(key)) { const ground = new Set(behind(page, was) ?? []); known.set(key, { ground, share: [0.2, 0.05].find((one) => readsAt(page, was, ink, ground, one)) }) }
  const { ground, share } = known.get(key)
  if (share) return readsAt(page, letters, ink, ground, share)
  // (on a photo, as before; beside a line somebody drew there, no nearer to it than a little)
  const near = size * 0.2
  return page.parts.some((o) => kindOf(o) === 'photo' && meets(boxOf(o), was)) || (letters.x >= was.x - near && letters.y >= was.y - near && letters.x + letters.width <= was.x + was.width + near && letters.y + letters.height <= was.y + was.height + near)
}

const CELLS = 80
// (all along the edge of a box, and here and there in it)
const LOOKED = [...Array.from({ length: 30 }, (_, i) => i / 29).flatMap((k) => [[k, 0], [k, 1], [0, k], [1, k]]), ...Array.from({ length: 64 }, (_, i) => [((i % 8) + 0.5) / 8, (Math.floor(i / 8) + 0.5) / 8])]
const fields = new WeakMap() // page → its fields
/** What of a page is a plain field: its own color, or a color that fills a corner of it or that its words stand on. A figure drawn there is none. → (box, closely) => whether all of it that is on the page is one */
function fieldsOf(page) {
  if (!fields.has(page)) fields.set(page, fieldsIn(page))
  return fields.get(page)
}
function fieldsIn(page) {
  const { box } = page, points = Array.from({ length: CELLS * CELLS }, (_, i) => [box.x + (((i % CELLS) + 0.5) / CELLS) * box.width, box.y + ((Math.floor(i / CELLS) + 0.5) / CELLS) * box.height])
  const at = (x, y) => Math.min(CELLS - 1, Math.max(0, Math.floor(((y - box.y) / box.height) * CELLS))) * CELLS + Math.min(CELLS - 1, Math.max(0, Math.floor(((x - box.x) / box.width) * CELLS)))
  // (a gradient is no plain field)
  const paper = page.options.fillGradient ? null : paperOf(page)
  let own = points.map(() => true), seen = points.map(() => paper)
  for (const o of page.parts) { const paints = paintsOf(o, points); own = own.map((was, i) => was && paints[i] === undefined); seen = seen.map((was, i) => (paints[i] === undefined ? was : paints[i])) }
  const field = new Set(), next = [0, CELLS - 1, CELLS * (CELLS - 1), CELLS * CELLS - 1, ...own.flatMap((one, i) => (one ? [i] : [])), ...page.parts.filter((o) => wordsOf(o) && !filled(o)).map((o) => { const b = inkOf(o); return at(b.x + b.width / 2, b.y + b.height / 2) })]
  while (next.length) {
    const i = next.pop()
    if (field.has(i) || seen[i] === null) continue
    field.add(i)
    for (const [to, there] of [[i - 1, i % CELLS > 0], [i + 1, i % CELLS < CELLS - 1], [i - CELLS, i >= CELLS], [i + CELLS, i < CELLS * (CELLS - 1)]]) if (there && seen[to] === seen[i]) next.push(to)
  }
  // (how many cells of a figure lie above and before each)
  const sum = new Uint32Array((CELLS + 1) ** 2), up = (x, y) => sum[y * (CELLS + 1) + x]
  for (let y = 0; y < CELLS; y += 1) for (let x = 0; x < CELLS; x += 1) sum[(y + 1) * (CELLS + 1) + x + 1] = up(x + 1, y) + up(x, y + 1) - up(x, y) + (field.has(y * CELLS + x) ? 0 : 1)
  const cell = (n, end) => Math.min(CELLS, Math.max(0, end ? Math.ceil(n * CELLS) : Math.floor(n * CELLS)))
  return (b, closely = false) => {
    const [x, y, to, low] = [cell((b.x - box.x) / box.width), cell((b.y - box.y) / box.height), cell((b.x + b.width - box.x) / box.width, true), cell((b.y + b.height - box.y) / box.height, true)]
    if (up(to, low) - up(x, low) - up(to, y) + up(x, y) > 0) return false
    if (!closely) return true
    // (a thin thing can lie between the middles of the cells)
    const colors = new Set(), near = LOOKED.map(([x_, y_]) => [b.x + x_ * b.width, b.y + y_ * b.height])
    for (let down = y; down < low; down += 1) for (let along = x; along < to; along += 1) colors.add(seen[down * CELLS + along])
    let there = near.map(() => paper)
    for (const o of page.parts) if (meets(boxOf(o), b)) { const paints = paintsOf(o, near); there = there.map((was, i) => (paints[i] === undefined ? was : paints[i])) }
    return there.every((color) => colors.has(color))
  }
}
/** What its headline weighs: the box of its largest words. */
function headlineOf(page) {
  const words = page.parts.filter((o) => wordsOf(o) && Number(o.fontSize) > 0), most = Math.max(...words.map((o) => Number(o.fontSize)))
  return words.filter((o) => Number(o.fontSize) > most * 0.8).reduce((sum, o) => { const b = inkOf(o); return sum + b.width * b.height }, 0)
}
/** Whether a logo painted in these colors would be lost in the place a design keeps for one (a part of the page), or could be: over a photo or a gradient. */
export function lostIn(page, place, inks = []) {
  if (!inks.length) return false
  const seen = behind({ ...page, parts: page.parts.filter((o) => o !== place) }, boxOf(place)), shades = page.options.fillGradient?.stops?.map(({ color }) => color) ?? []
  return !seen || [...seen, ...shades].some((ground) => !seenOn(inks, ground))
}
/** How far a logo keeps from words and figures: half its shorter side, and at least 3 of 100 of the page's width. */
export const airOf = (page, { width, height }) => Math.max(Math.min(width, height) / 2, page.box.width * 0.03)
/** A box with that much more on every side, as far as the page goes. */
const within = ({ box }, b, by) => { const x = Math.max(box.x, b.x - by), y = Math.max(box.y, b.y - by); return { x, y, width: Math.min(box.x + box.width, b.x + b.width + by) - x, height: Math.min(box.y + box.height, b.y + b.height + by) - y } }
/**
 * Where a logo has room on a page: { x, y, width, height }, or null. On a plain field in one color, a corner first, then anywhere, in line with
 * the words, larger before smaller, with air (airOf) to every word and figure; one with a ground of its own also stands in a corner of a page
 * that has no such field in any (a photo, a pattern). A logo takes the same area whatever its shape (its width by its height), and at most a quarter of what the
 * headline does. inks: what it is painted in, each to be seen there (logo-look.mjs); none for one with its own ground; left out: not known.
 */
export function logoBox(page, shape = 1, inks = null) {
  const safe = safeOf(page), { box: paper } = page, words = page.parts.filter((o) => wordsOf(o)), inksOfWords = words.map((o) => inkOf(o)), pad = Math.min(paper.width, paper.height) * 0.025
  const plain = fieldsOf(page), wide = Math.min(paper.width, paper.height * 1.8), quarter = headlineOf(page) / 4 || Infinity, areaOf = (share) => (share * wide) ** 2 / 3
  // (the edge its words begin at, or end at, when that is near the margin)
  const near = (side) => words.flatMap((o, i) => (o.textXAlign === side ? [side === 'left' ? inksOfWords[i].x : inksOfWords[i].x + inksOfWords[i].width] : [])).filter((x) => x >= safe.x - 1 && x <= safe.right + 1)
  const begins = Math.min(...near('left')), ends = Math.max(...near('right')), left = begins - safe.x < paper.width * 0.08 ? begins : safe.x, rightEdge = safe.right - ends < paper.width * 0.08 ? ends : safe.right
  const sizes = [...new Set([0.3, 0.24, 0.18, 0.13].map((share) => Math.max(Math.min(areaOf(share), quarter), areaOf(0.13))).concat(areaOf(0.1)))].map((area) => {
    const scale = Math.min(1, (paper.width * 0.4) / Math.sqrt(area * shape), (paper.height * 0.3) / Math.sqrt(area / shape))
    return { width: Math.sqrt(area * shape) * scale, height: Math.sqrt(area / shape) * scale }
  })
  const clear = (spot) => !inksOfWords.some((b) => meets(b, spot, airOf(page, spot))), given = ({ x, y, width, height }) => ({ x: round(x), y: round(y), width: round(width), height: round(height) })
  for (const { width, height } of sizes) {
    const right = rightEdge - width, low = safe.bottom - height, xs = [right, left, ...[6, 9, 3, 7, 5, 8, 4, 10, 2, 11, 1].map((k) => left + ((right - left) * k) / 12)], ys = [safe.y, low, ...Array.from({ length: 15 }, (_, k) => safe.y + ((low - safe.y) * (k + 1)) / 16)]
    if (right < safe.x || low < safe.y) continue
    const spots = ys.flatMap((y, i) => xs.map((x, k) => ({ x, y, width, height, corner: i < 2 && k < 2 })))
    for (const spot of [...spots.filter(({ corner }) => corner), ...spots.filter(({ corner }) => !corner)]) {
      if (!clear(spot)) continue
      const air = within(page, spot, airOf(page, spot)), ground = plain(air) && behind(page, within(page, spot, pad))
      if (ground && new Set(ground).size === 1 && (!inks || seenOn(inks, ground[0])) && behind(page, air) && plain(air, true)) return given(spot)
    }
  }
  const small = sizes.at(-1), quiet = (x, y) => { const b = { x, y, ...small }, ground = plain(b) && behind(page, b); return ground && new Set(ground).size === 1 }
  if (inks?.length === 0 && ![paper.x, paper.x + paper.width - small.width].some((x) => [paper.y, paper.y + paper.height - small.height].some((y) => quiet(x, y)))) {
    for (const { width, height } of sizes) for (const y of [safe.y, safe.bottom - height]) for (const x of [rightEdge - width, left]) if (x >= safe.x - 1 && y >= safe.y - 1 && clear({ x, y, width, height })) return given({ x, y, width, height })
  }
  return null
}
/** Said after where a logo is, when it is on its plate somewhere. */
export const ON_A_PLATE = ', on a plate where it could not be seen otherwise'
const named = (pages) => { const names = [...new Set(pages.map(({ name }) => spoken(name)))]; return names.length > 1 ? `${names.slice(0, -1).join(', the ')} and the ${names.at(-1)}` : names[0] }
// (the back of a card is as large as its front, and no other size of it)
const without = (pages, page) => sizesOf(pages, page).filter((mate) => !mate.parts.some(isLogo) && !(Math.abs(mate.box.width - page.box.width) < 1 && Math.abs(mate.box.height - page.box.height) < 1))
/** " and on the story and the A4 too": the other sizes a logo goes on with this page, or nothing. */
export const logoAlso = (pages, page) => { const more = page ? without(pages, page) : []; return more.length ? `, and on the ${named(more)} too` : '' }
/**
 * A chosen logo on a page of a design and on its other sizes, each where that one has room: { places, bad, say }. places: one photosPlan's
 * for each, this page's first; beside(box) → where it stands when this page has no room at all. bad: a page is without it, which say names.
 * photo: { url, width, height, inks (logo-look.mjs), plated: the same logo on its plate, for a page it would be lost on }. lost: there is such a page,
 * and its plate is not here yet. none: this page has no room.
 */
export function logosOn(pages, id, photo, beside) {
  const page = pages.find((one) => one.id === id)
  if (!page) return null
  const all = [page, ...without(pages, page)].map((one) => [one, logoPlaces(one, photo)]), full = all.filter(([, place]) => !place).map(([one]) => one), on = all.filter(([, place]) => place)
  const beyond = photo.plated ?? photo, shape = beyond.width / beyond.height || 1, width = round(Math.min(page.box.width * 0.3, page.box.height * 0.2 * shape)), height = round(width / shape), stands = !full.includes(page)
  const places = [...(stands ? [] : [{ boxes: [{ ...beside({ width, height }, page), width, height }], into: [], page: null, words: [], photo: beyond }]), ...on.map(([, place]) => place)]
  const lacks = full.filter((one) => one !== page), told = [
    on.length ? `Your logo is on the ${named(on.map(([one]) => one))}${on.some(([, one]) => one.photo.plate) ? ON_A_PLATE : ''}.` : '',
    stands ? '' : `There is no room for your logo on the ${named([page])}, so it stands beside it. Take something out or make some words smaller, then drag it on.`,
    lacks.length ? `There is no room for it on the ${named(lacks)}, so ${lacks.length > 1 ? 'they are' : 'that one is'} without it.` : '',
  ]
  const lost = Boolean(photo.inks?.length && !photo.plated) && full.some((one) => logoPlaces(one, { ...photo, plated: plateOf(photo, photo.inks) }))
  return { lost, none: !stands, places, bad: full.length > 0, say: told.filter(Boolean).join(' ') }
}
/** The same as places for a chosen file (photos/photos.mjs photosPlan): on that page, over no words. photo: which of the two goes there, it or its plate. */
export function logoPlaces(page, photo) {
  const { plated = null } = photo
  let box = logoBox(page, photo.width / photo.height || 1, photo.inks)
  if (box || !plated) return box && { boxes: [box], into: [], page: page.id, words: [], part: 'Logo', photo }
  box = logoBox(page, plated.width / plated.height || 1, [])
  return box && { boxes: [box], into: [], page: page.id, words: [], part: 'Logo', photo: plated }
}
/** How many pieces of words stand on others, or off the page. */
export function overlaps(page) {
  const words = page.parts.filter((o) => wordsOf(o) && !turned(o)), inks = words.map((o) => inkOf(o)), { box } = page
  let n = 0
  inks.forEach((a, i) => { if (a.x < box.x - 1 || a.y < box.y - 1 || a.x + a.width > box.x + box.width + 1 || a.y + a.height > box.y + box.height + 1) n += 1; for (const b of inks.slice(i + 1)) if (meets(a, b, -1.5)) n += 1 })
  return n
}

/** The lines a page says its facts in: the words that are no headline, in one column with this one, from the top down. */
function columnOf(page, by) {
  const at = inkOf(by), size = Number(by.fontSize) || 14
  return page.parts.filter((o) => kindOf(o) === 'words' && !turned(o) && !filled(o) && !o.isLocked && (Number(o.fontSize) || 14) < size * 1.7 && (o.textXAlign ?? 'middle') === (by.textXAlign ?? 'middle') && across(inkOf(o), { ...at, x: at.x - size, width: at.width + size * 2 })).sort((a, b) => inkOf(a).y - inkOf(b).y)
}
const LAST = ['place', 'where', 'address', 'time', 'day', 'about', 'school', 'team', 'jobs', 'why', 'what', 'host', 'name']
/** The line another one goes under: the place, the time or the day it says, else its lowest small words that are not how to reply. */
export function lastLine(page) {
  const words = page.parts.filter((o) => kindOf(o) === 'words' && !turned(o) && !filled(o)), most = Math.max(0, ...words.map((o) => Number(o.fontSize) || 14)), small = words.filter((o) => (Number(o.fontSize) || 14) < most * 0.72)
  const facts = small.filter((o) => LAST.includes(String(o.partName ?? '').toLowerCase()))
  const rest = small.filter((o) => !/^(?:reply|rsvp|dish \d+|price \d+)$/i.test(o.partName ?? '') && !/^\s*(?:reply|rsvp)/i.test(wordsOf(o)))
  const from = facts.length ? facts : rest.length ? rest : small.length ? small : words
  const feet = new Map(from.map((o) => { const ink = inkOf(o); return [o, ink.y + ink.height] })), low = Math.max(...feet.values())
  // (of two that end alike, the left one)
  return from.filter((o) => low - feet.get(o) < (Number(o.fontSize) || 14) * 0.3).sort((a, b) => inkOf(a).x - inkOf(b).x)[0] ?? null
}

// (a headline this much larger than the next words has size to give, and leads clearly down to this much)
const FAR = 2, LEADS = 1.6
/** What is said when other lines gave way. */
export const HEADLINE_GAVE = ' I made the headline smaller to make room.'
export const roomSaid = (smaller) => (smaller ? ' I set the other lines a little smaller and closer to make room.' : ' I moved the other lines a little to make room.')
/** Where the line goes: with clear air about every line first, then as near a picture as words can still be read. */
/**
 * The place found, as wide as its words are drawn: two rows of about one length, and words that only just fit on one row (their letters are a
 * little wider than reckoned) with that much more, so that their last word does not fall onto a row of its own. All else is settled by now.
 */
function settled(spot, text) {
  if (!spot?.like || /\n/.test(text)) return spot
  const { box, like, size } = spot, o = { ...like, text, fontSize: size }, whole = wideOf(o, text), room = box.width - 14
  const width = round((whole <= room + 4 ? Math.max(room, whole * 1.06) : evenWidth(o, room)) + 14), align = like.textXAlign
  return { ...spot, box: { ...box, width, x: round(align === 'left' ? box.x : align === 'right' ? box.x + box.width - width : box.x + (box.width - width) / 2) } }
}
export const lineOn = (page, text, how = {}) => settled((how.by ? null : inBand(page, text)) ?? setIn(page, text, how, 0.8) ?? setIn(page, text, how, 0.25) ?? (how.by ? null : underHeadline(page, text)), text)
/**
 * No room as the page is: its headline, when it is far larger than everything else, gives up size, by no more than the new line needs
 * and never so much that it leads no more. Its letters keep their place at the top, the new line stands between them and the line that came
 * after them, in that one's letters, and nothing else moves.
 */
function underHeadline(page, text) {
  const words = page.parts.filter((o) => wordsOf(o)).sort((a, b) => (Number(b.fontSize) || 14) - (Number(a.fontSize) || 14)), [head, next] = words
  if (!next || head.isLocked) return null
  const size = Number(head.fontSize) || 14, floor = Math.max((Number(next.fontSize) || 14) * LEADS, size * 0.6), set = setterOf(head), was = inkOf(head)
  if (!set || size < (Number(next.fontSize) || 14) * FAR) return null
  const [by] = words.filter((o) => o !== head && !turned(o) && !filled(o) && inkOf(o).y > was.y + was.height * 0.9 && across(inkOf(o), was)).sort((a, b) => inkOf(a).y - inkOf(b).y)
  if (!by) return null
  // (in the size of the line it stands over, with air under the headline, first; closer and a little smaller when that is all there is)
  // (and more of it under a last line with a letter that reaches down, a g or a y)
  const like = Number(by.fontSize) || 14, tail = head.textTransform !== 'uppercase' && /[gjpqy]/.test(linesOf(head, was.width).at(-1)) ? 0.1 : 0
  for (const [air, sizes] of [[0.6, [1]], [0.3, undefined]]) for (let to = Math.floor(size * 0.97); to >= floor; to = Math.floor(to * 0.97)) {
    const scale = to / size, now = set(scale), x = head.textXAlign === 'left' ? was.x : head.textXAlign === 'right' ? was.x + was.width - now.width : was.x + (was.width - now.width) / 2, box = now.at(x, was.y)
    const changes = { fontSize: to, ...Object.fromEntries(Object.entries(box).map(([key, value]) => [key, round(value)])), ...(head.textOffset && { textOffset: { x: round((Number(head.textOffset.x) || 0) * scale), y: round((Number(head.textOffset.y) || 0) * scale) } }) }
    const small = { ...head, ...changes }, spot = setIn({ ...page, parts: page.parts.map((o) => (o === head ? small : o)) }, text, { by, side: 'above', still: true, ...(sizes && { sizes }) }, 0.25)
    if (!spot) continue
    const line = { ...spot.like, text, fontSize: spot.size, textYAlign: 'middle', textOffset: undefined, textBox: undefined }, room = spot.box.width - 14
    // (how wide letters are is near, not exact: a line that only just fits may be drawn as two)
    if (linesOf(line, room).length === linesOf(line, room * 0.86).length && inkOf(line, spot.box).y - was.y - now.height >= like * air + to * tail) return { ...spot, moves: [[head, changes]], headline: true }
  }
  return null
}
/** A band across the page that is there for facts and has none yet: the line in the middle of what is free of it, in a color that reads on it. */
function inBand(page, text) {
  const { box: paper } = page, words = page.parts.filter((o) => wordsOf(o)), by = lastLine(page)
  if (!by || /\n/.test(text)) return null
  for (const o of page.parts) {
    const b = boxOf(o)
    if (kindOf(o) !== 'note' || !filled(o) || turned(o) || wordsOf(o) || b.width < paper.width * 0.95 || b.height > paper.height * 0.3 || words.some((one) => meets(inkOf(one), b) && meets(boxOf(one), b))) continue
    const over = page.parts.filter((one) => one !== o && kindOf(one) !== 'words' && boxOf(one).height < paper.height * 0.9 && meets(boxOf(one), b)).map(boxOf)
    // (what hangs into it from above, an awning, leaves the rest of it)
    const top = Math.max(b.y, ...over.map((one) => one.y + one.height)), free = b.y + b.height - top, size = round(Math.min(Math.min(paper.width, paper.height) * 0.04, free * 0.5)), ink = [page.options.backgroundColor, '#ffffff', '#1c1830'].find((color) => /^#[0-9a-f]{6}$/i.test(color ?? '') && contrast(color, o.backgroundColor) >= 4.5)
    if (!ink || size < Math.min(paper.width, paper.height) * 0.022) continue
    const like = { fontFamily: words.length > 1 ? by.fontFamily : 'Inter', fontWeight: words.length > 1 ? by.fontWeight : 500, textXAlign: by.textXAlign ?? 'middle', fontColor: ink, foregroundColor: ink }, left = Math.max(paper.x + paper.width * 0.05, Math.min(paper.x + paper.width * 0.12, inkOf(by).x)), side = like.textXAlign === 'left' ? left - paper.x : paper.width * 0.07, spot = { x: round(paper.x + side - 7), y: round(top + free * 0.46 - size * 0.8), width: round(paper.width - side * 2 + 14), height: round(size * 1.6) }
    if (wideOf({ ...like, fontSize: size }, text) * 1.04 <= spot.width - 14) return { box: spot, size, like, moves: [] }
  }
  return null
}
// (a page that says one thing, large: another line is no second headline)
const alone = (page, by) => Boolean(by) && /^(?:title|what)$/i.test(by.partName ?? '') && page.parts.every((o) => o === by || kindOf(o) !== 'words')
function setIn(page, text, { by = lastLine(page), side = 'under', sizes = alone(page, by) ? [0.42, 0.36, 0.3] : [1, 0.93, 0.86], still = false }, air) {
  const { box: paper } = page, safe = safeOf(page)
  if (!by) {
    const size = round(paper.width / 24), like = { text, fontSize: size, textXAlign: 'middle' }, height = size * 1.7
    return { box: { x: round(safe.x), y: round(paper.y + paper.height * 0.45), width: round(safe.right - safe.x), height: round(height) }, size, like: null, moves: [], ...(inkOf(like, { x: 0, y: 0, width: safe.right - safe.x, height }).width > safe.right - safe.x && { long: true }) }
  }
  const own = inkOf(by), size0 = Number(by.fontSize) || 14, align = by.textXAlign ?? 'middle', ink = by.fontColor ?? by.foregroundColor
  const ground = new Set(behind(page, own) ?? [])
  const others = page.parts.filter((o) => kindOf(o) === 'words' && !turned(o))
  const solid = page.parts.filter((o) => kindOf(o) === 'photo' || turned(o) && wordsOf(o)).map(boxOf).filter((b) => !meets(b, own))
  const left = align === 'left' ? own.x : align === 'right' ? safe.x : safe.x, right = align === 'left' ? safe.right : align === 'right' ? own.x + own.width : safe.right
  const middle = own.x + own.width / 2
  /** The new line at a size, its top at y: its letters and the box they need. */
  const placed = (size, y, least = 1) => {
    const like = { ...by, text, fontSize: size, textYAlign: 'middle', textOffset: undefined, textBox: undefined, lineHeight: by.lineHeight }
    const most = align === 'middle' ? 2 * Math.min(middle - safe.x, safe.right - middle) : right - left
    // as wide as its column, unless the words need more
    const need = Math.max(...text.split('\n').map((line) => wideOf(like, line))) * 1.06 + 14
    for (const width of need <= most + 14 ? [need] : [most + 10]) {
      const rows = linesOf(like, width - 14)
      if (rows.length > (least > 1 ? 3 : 2) || Math.max(...rows.map((row) => wideOf(like, row))) > width) return null
      const height = Math.max(20, (rows.length - 1) * highOf(like) + size * 1.6), x = align === 'left' ? own.x - 7 : align === 'right' ? own.x + own.width + 7 - width : middle - width / 2
      const letters = inkOf(like, { x, y: 0, width, height })
      return { box: { x, y: y - letters.y, width, height }, ink: { ...letters, y }, rows: rows.length }
    }
    return null
  }
  const clear = (letters, but = [], pad = size0 * 0.3) => letters.y >= safe.y - 1 && letters.y + letters.height <= safe.bottom + 1 && letters.x >= paper.x + 4 && letters.x + letters.width <= paper.x + paper.width - 4
    && !others.some((o) => !but.includes(o) && meets(inkOf(o), letters, pad)) && !solid.some((b) => meets(b, letters, pad)) && readsAt(page, letters, ink, ground, air)
  const column = columnOf(page, by)
  // the space the lines of this column stand apart
  const gaps = column.slice(1).map((o, i) => inkOf(o).y - inkOf(column[i]).y - inkOf(column[i]).height).filter((gap) => gap > 0 && gap < size0 * 2).sort((a, b) => a - b)
  const usual = gaps.length ? gaps[Math.floor(gaps.length / 2)] : size0 * 0.55, foot0 = boxOf(by).y + boxOf(by).height - own.y - own.height
  // (a box snug about its line: the new one's starts under it)
  const snug = foot0 > 0 && foot0 < size0 * 0.9 ? foot0 + size0 * 0.3 + 1 : 0, spaces0 = [...new Set([Math.max(usual, snug), snug || usual, Math.min(usual, size0 * 0.55)].map((n) => Math.round(n)))]
  const shifted = (o, d) => { const now = inkOf(o); return { ...now, y: now.y + d } }
  /** Lines moved by d each stay clear of everything that does not move, and can still be read. */
  const canMove = (list, d) => list.every((o) => { const to = shifted(o, d); return !o.isLocked && to.y >= Math.min(safe.y, inkOf(o).y) - 1 && to.y + to.height <= Math.max(safe.bottom, inkOf(o).y + inkOf(o).height) + 1 && !others.some((p) => !list.includes(p) && meets(inkOf(p), to, size0 * 0.2) && !meets(inkOf(p), inkOf(o), size0 * 0.2)) && !solid.some((b) => meets(b, to)) && readsAt(page, to, o.fontColor ?? o.foregroundColor, new Set(behind(page, inkOf(o)) ?? []), air) })
  const move = (list, d) => list.map((o) => [o, { y: round(boxOf(o).y + d) }])
  const done = (spot, size, moves = []) => ({ box: Object.fromEntries(Object.entries(spot.box).map(([key, value]) => [key, round(value)])), size: round(size), like: by, moves })

  if (side === 'above') { for (const s of sizes) for (const gap of spaces0) { const spot = placed(size0 * s, 0); if (!spot) continue; const up = placed(size0 * s, own.y - gap - spot.ink.height); if (clear(up.ink)) return done(up, size0 * s) } }
  /** What has to move with these lines when they go d up or down: whatever they would run into. Null when a headline or something locked is in the way. */
  const pushed = (from, d) => {
    const list = [...from]
    for (let i = 0; i < list.length; i += 1) for (const p of others) {
      if (list.includes(p) || !meets(shifted(list[i], d), inkOf(p), size0 * 0.4) || (inkOf(p).y < inkOf(list[i]).y) !== d < 0) continue
      if (p.isLocked || filled(p) || (Number(p.fontSize) || 14) > size0 * 3) return null
      list.push(p)
    }
    return canMove(list, d) ? list : null
  }
  // one line of space above it and below: first at its own size, then a little smaller
  const under = column.filter((o) => inkOf(o).y > own.y + own.height * 0.6 && o !== by)
  const near = (() => { const list = []; for (const o of [...column].reverse()) { if (inkOf(o).y > own.y + 1) continue; if (!list.length || inkOf(list.at(-1)).y - inkOf(o).y - inkOf(o).height < size0 * 1.7) list.push(o); else break } return list.length ? list : [by] })()
  for (const s of sizes) for (const gap of spaces0) {
    const at = (lift = 0) => placed(size0 * s, own.y + own.height + gap - lift), spot = at()
    if (!spot) continue
    const need = spot.ink.height + gap, next = under.length ? inkOf(under[0]).y - own.y - own.height : Infinity
    if (clear(spot.ink) && next >= need + gap * 0.6) return done(spot, size0 * s)
    if (still) continue
    const down = under.length ? pushed(under, need) : null
    if (down && clear(spot.ink, down)) return done(spot, size0 * s, move(down, need))
    // the lines above go up, by what is missing
    const over = Math.max(0, spot.ink.y + spot.ink.height - safe.bottom)
    for (let i = 1; i <= 12; i += 1) {
      const lift = ((need + over + size0 * 0.3) * i) / 12, up = pushed(near, -lift), rest = need - lift, low = up && under.length && rest > 0 ? pushed(under, rest) : null
      if (!up) break
      if (clear(at(lift).ink, up)) return done(at(lift), size0 * s, move(up, -lift))
      if (low && !low.some((o) => up.includes(o)) && clear(at(lift).ink, [...up, ...low])) return done(at(lift), size0 * s, [...move(up, -lift), ...move(low, rest)])
    }
  }
  // no room so: the whole column set a little closer and smaller, about its own middle, with the line in it
  const gap = Math.min(usual, size0 * 0.8)
  // (the lines that stand together: not one over the picture above them)
  const lines = column.filter((o) => (Number(o.fontSize) || 14) <= size0 * 1.3), apart = lines.map((o, i) => i > 0 && inkOf(o).y - inkOf(lines[i - 1]).y - inkOf(lines[i - 1]).height > size0 * 1.7), own0 = lines.indexOf(by)
  const block = lines.filter((o, i) => own0 >= 0 && !apart.slice(Math.min(i, own0) + 1, Math.max(i, own0) + 1).some(Boolean)), at = block.indexOf(by)
  if (!still && at >= 0 && block.every((o) => !o.isLocked)) for (const s of [0.94, 0.88, 0.82]) {
    const inks = block.map((o) => inkOf(o)), top = inks[0].y, foot = inks.at(-1).y + inks.at(-1).height
    if (Math.min(...block.map((o) => (Number(o.fontSize) || 14) * s)) < Math.min(paper.width, paper.height) * 0.0155) break
    const spot = placed(size0 * s, 0)
    if (!spot) continue
    const highs = inks.map((b) => b.height * s), spaces = inks.slice(1).map((b, i) => Math.min(b.y - inks[i].y - inks[i].height, size0 * 1.4))
    const all = highs.reduce((sum, h) => sum + h, 0) + spot.ink.height, given = spaces.reduce((sum, g) => sum + Math.max(g, size0 * 0.18), 0) + gap
    for (const room of [foot - top, (foot - top) * 1.12]) {
      const tight = Math.min(1, (room - all) / given)
      if (tight < 0.45) continue
      // (lines nearer than this read as one on top of the other)
      const least = size0 * s * 0.32
      let y = top
      const next = []
      for (const [i, o] of block.entries()) { next.push([o, y]); y += highs[i]; if (i === at) { y += Math.max(gap * tight, least); next.push([null, y]); y += spot.ink.height } if (i < block.length - 1) y += Math.max(Math.max(spaces[i], size0 * 0.18) * tight, least) }
      const line = placed(size0 * s, next.find(([o]) => !o)[1])
      const moved = next.filter(([o]) => o).map(([o, to]) => { const was = boxOf(o), now = inkOf(o); return [o, { fontSize: round((Number(o.fontSize) || 14) * s), y: round(to - (now.y - was.y) - (now.height * (1 - s)) / 2) }, { ...now, y: to, height: now.height * s }] })
      if (clear(line.ink, block, size0 * 0.15) && moved.every(([o, , to]) => to.y >= Math.min(safe.y, now0(o)) - 1 && to.y + to.height <= Math.max(safe.bottom, foot) + 1 && !others.some((p) => !block.includes(p) && meets(inkOf(p), to)) && !solid.some((b) => meets(b, to)) && (readsAt(page, to, o.fontColor ?? o.foregroundColor, new Set(behind(page, inkOf(o)) ?? []), Math.min(air, 0.25)) || air < 0.5 && !readsAt(page, inkOf(o), o.fontColor ?? o.foregroundColor, new Set(behind(page, inkOf(o)) ?? []), 0)))) return done(line, size0 * s, moved.map(([o, changes]) => [o, changes]))
    }
  }
  // else anywhere in the column that is free, the nearest first
  if (air < 0.5) for (const s of sizes) {
    const spots = Array.from({ length: 60 }, (_, i) => safe.y + ((safe.bottom - safe.y) * i) / 59).map((y) => placed(size0 * s, y)).filter((spot) => spot && clear(spot.ink, [], size0 * 0.5)).sort((a, b) => Math.abs(a.ink.y - own.y) - Math.abs(b.ink.y - own.y))
    if (spots.length) return done(spots[0], size0 * s)
  }
  return null
}
const now0 = (o) => inkOf(o).y
