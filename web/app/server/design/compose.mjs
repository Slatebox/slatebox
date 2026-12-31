// The page as a designer lays it out: named pages, each with a place for the headline, the leading fact, the groups of facts, the way
// to answer and the foot, and with its space planned. Something on each of them takes up what is left (a band grows, rows of a table
// stand further apart, a pattern or the picture gets larger), so no third of a page is empty by accident.
//
//   pagesFor(ideas, design, words)   which page each of the ideas is laid out as, never one twice: idea.layout; and for an idea with
//                                    a picture the picture's box (idea.room) and what is left for the words (idea.zone, margins),
//                                    both in hundredths of the page; the two never meet
//   arranged(idea, words, design, change, floor)  the words set on that page: { items, safe, marks, colors } or null when they
//                                    don't fit it (layout.mjs then sets them as one column)
//
// marks: what code draws behind the words (marks.mjs), an SVG with the page's own colors by name. An item's `behind` is the color
// it stands on. Words are never split or changed, but for a price beside its dish, and the "40% off" of a headline. Pure.
import { contrast, distance, fromHsl, hslOf, lifted, quarrels, readable, shade, standsOut } from './color.mjs'
import { safeOf } from './idea.mjs'
import { isBlank } from './lines.mjs'
import { AFAR, LEAST_RATIO, blockOf, broken, fromAfar, hasLetters, largest, riseOf, smallest, widthOf, wrap } from './layout.mjs'
import { circle, frame, leader, path, pattern, patternsFor, rect, suitsBox } from './marks.mjs'
import { pairOf } from './pairs.mjs'

const clamp = (value, min, max) => Math.min(Math.max(value, min), Math.max(min, max))
const tidy = (n) => Math.floor(n * 10) / 10
export const seedOf = (text) => [...String(text ?? '')].reduce((sum, letter) => (sum * 31 + letter.codePointAt(0)) >>> 0, 7) || 1

// ---- what the words are ---------------------------------------------------------------------------------------------------------
const QUIET = /\b(?:memor(?:y|ial)|funeral|condolences?|sympathy|celebration of life|rest in peace|vigil|obituary|remember(?:ing|ance)?|en memoria|funérailles|trauer\w*)\b/i
const FORMAL = /\b(?:wedding|marriage|married|anniversary|engagement|baptism|christening|bautizo|gala|recital|certificate|award|boda|mariage|hochzeit|nozze|casamento|elegant|formal)\b/i
const WARM = /\b(?:birthday|baby|shower|wedding|anniversary|baptism|christening|bautizo|thank(?:s| you)|memor(?:y|ial)|funeral|housewarming|teacher|love|cumplea[ñn]os|boda|gracias|valentine|mother'?s day|father'?s day)\b/i
const SELLS = /\b(?:sale|off|half price|discount|deal|clearance|oferta|rebajas|raffle)\b/i
const FIGURE = /(?:\b\d{1,3} ?% ?(?:off|de descuento)?|[$€£¥] ?\d[\d.,]*|\b\d[\d.,]* ?[€£¥%]|\bhalf price\b|\b\d{1,3}(?:,\d{3})+\b)/iu
const DATED = /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\p{L}*\b|\b(?:mon|tue|wed|thu|fri|sat|sun)\p{L}*\b/iu

const NAME = /^\p{Lu}[\p{L}'’.-]*(?: \p{Lu}[\p{L}'’.-]*){1,3}$/u
const LITTLE = /^(?:of|the|and|&|to|in|for|an?|at|on|or|by|with|de|del|la|el|y|et|du|und|der)$/i

/** A price in a list, as "words" hands it over ({ item, price }) or read off the end of a line. */
function pricedOf(word) {
  if (word.price) return { item: word.item, price: word.price }
  if (word.kind !== 'item' || word.item !== undefined) return null
  const match = /^(.*\p{L}.*?)[\s:·–—-]+([$€£¥]? ?\d[\d.,]*(?: ?[$€£¥])?)$/u.exec(word.text.trim())
  return match ? { item: match[1], price: match[2] } : null
}

// "leave lines for the name and the date": those are written in by hand, each on a line of its own
const toFill = (word, design) => word.level !== 'headline' && isBlank(word.text, design)

/** The words sorted by what they are for: { head, kicker, about, lead, facts, list, answer, foot }. */
function partsOf(words, design) {
  const head = words.find(({ level }) => level === 'headline') ?? words[0], rest = words.filter((word) => word !== head)
  const list = rest.filter(({ kind }) => kind === 'item' || kind === 'heading'), answer = rest.filter((word) => word.answer)
  const others = rest.filter((word) => !list.includes(word) && !answer.includes(word)), blank = others.filter((word) => toFill(word, design)), foot = others.filter((word) => word.kind === 'from' && !blank.includes(word))
  const about = others.filter((word) => !['fact', 'from'].includes(word.kind) && !blank.includes(word)), facts = others.filter((word) => word.kind === 'fact' || blank.includes(word))
  // a short line that says what it is stands over the headline ("Movie night", "Dessert menu"), as it was put
  const kicker = about.find((word) => word.text.length <= 30 && (words.indexOf(word) < words.indexOf(head) || /\b(?:menu|night|run|celebration|invited?|invitation|announcement|carta|memory|memoria)\b/i.test(word.text))) ?? null
  // what the eye should find second: the figure of a sale, else the day of an event. A page there to be answered leads with its answer
  const short = facts.filter(({ text }) => text.length <= 34)
  // (a certificate is about whose it is)
  const whose = design.id === 'certificate' ? others.find((word) => word !== kicker && NAME.test(word.text)) : null
  const lead = whose ?? (answer.length ? null : (SELLS.test(design.words) ? short.find(({ text }) => FIGURE.test(text)) : null) ?? short.find((word) => word.tells === 'date' || DATED.test(word.text)) ?? null)
  return { head, kicker, about: about.filter((word) => word !== kicker && word !== lead), lead, facts: facts.filter((word) => word !== lead), list, answer, foot, blank }
}
/** "Winter coats 40% off": what it is, and the figure to be seen from across the street. Null when it has none, or is nothing else. */
function figureIn(text) {
  const match = /^(.*\p{L}[^\d]*?)[\s:,–—-]+((?:up to )?\d{1,3} ?% ?(?:off)?|half price|[$€£]\d[\d.,]*)$/iu.exec(String(text).trim())
  return match ? { before: match[1], figure: match[2] } : null
}

// ---- colors ---------------------------------------------------------------------------------------------------------------------
const MUDDY = ({ h, s, l }) => h >= 28 && h <= 66 && s > 0.45 && l > 0.24 && l < 0.45
const RED = ({ h, s, l }) => (h <= 14 || h >= 348) && s > 0.5 && l > 0.32 && l < 0.62
/**
 * The colors of a page with a band, a disc or a pattern: main is plainly another color than the page, the words read on the page, and a page
 * for a birthday, a wedding or a thank you is no alarm red (it goes to a deep wine), and no page is the mud a yellow makes when it is
 * darkened (it goes to cream). A color of theirs stays (`fixed`).
 */
export function pageColors(idea, design) {
  const colors = { ...idea.colors }, fixed = idea.fixed ?? new Set(), own = hslOf(colors.page)
  if (!fixed.has('page') && WARM.test(design.words ?? '') && RED(own)) colors.page = fromHsl({ h: own.h, s: Math.min(own.s, 0.55), l: 0.24 })
  if (!fixed.has('page') && MUDDY(own)) colors.page = fromHsl({ h: own.h, s: Math.min(own.s, 0.8), l: 0.89 })
  if (!fixed.has('words') && (contrast(colors.words, colors.page) < 5.5 || quarrels(colors.words, colors.page))) colors.words = contrast('#fff8ea', colors.page) > contrast('#1b1a1f', colors.page) ? '#fff8ea' : '#1b1a1f'
  // (a page in between light and dark, on which neither reads well, goes darker)
  for (let i = 0; i < 8 && !fixed.has('page') && !fixed.has('words') && contrast(colors.words, colors.page) < 4.6 && contrast('#1b1a1f', colors.page) < 5.5; i += 1) { colors.page = lifted(colors.page, -0.04); colors.words = '#fff8ea' }
  const seen = (hex) => hex && standsOut(hex, colors.page) && contrast(hex, colors.page) >= 1.45 && distance(hex, colors.page) > 90
  if (!fixed.has('main') && !seen(colors.main)) {
    const light = hslOf(colors.page).l > 0.5, { h, s } = hslOf(colors.page)
    colors.main = [colors.second, colors.loud].find(seen) ?? fromHsl({ h, s: Math.min(0.6, s), l: light ? 0.27 : Math.min(0.8, hslOf(colors.page).l + 0.42) })
  }
  // a second and a loud one that are seen on the page and beside the main one, so a pattern has parts
  const apart = (hex) => hex && standsOut(hex, colors.page) && distance(hex, colors.main) > 70
  if (!apart(colors.second)) colors.second = [colors.loud, colors.words].find(apart) ?? shade(colors.main, hslOf(colors.main).l > 0.5 ? 'dark' : 'light')
  if (!apart(colors.loud)) colors.loud = [colors.second, colors.words].find(apart) ?? colors.words
  return colors
}
/** Words on a color they stand on: theirs, else the page's, else near white or near black, and never a pair that quarrels. */
export function inkOn(behind, wants, least) {
  const ok = (hex) => hex && contrast(hex, behind) >= least && !quarrels(hex, behind)
  return wants.find(ok) ?? readable(wants[0], behind, least + 0.4) ?? (contrast('#ffffff', behind) > contrast('#111111', behind) ? '#ffffff' : '#111111')
}

// One save holds fifty notes (slateboxjs operations), and a drawing takes a few.
const NOTES = 44

// ---- a page being laid out ----------------------------------------------------------------------------------------------------------
function open(idea, words, design, change, floor) {
  const { width: W, height: H } = design.page, zone = idea.zone ?? {}, safe = safeOf(design), side = Math.min(W, H), pair = pairOf(idea.pair)
  const margin = side * (side < 260 ? 0.07 : 0.08), at = (key, all) => Math.max(((zone[key] ?? safe[key]) / 100) * all, zone[key] > safe[key] ? 0 : margin)
  // (a list so long that its prices could not each be a note keeps them on its lines)
  const together = words.length + words.filter((word) => pricedOf(word)).length > NOTES
  const { made } = smallest(design), least = fromAfar(design) && words.length <= 11 ? Math.max(floor, AFAR) : floor
  return {
    W, H, side, margin, design, idea, pair, words, floor: least, made: Math.max(made, least), change, parts: partsOf(words, design), seed: seedOf(design.words),
    safe: { x: (safe.left / 100) * W, y: (safe.top / 100) * H, r: W - (safe.right / 100) * W, b: H - (safe.bottom / 100) * H },
    area: { x: at('left', W), y: at('top', H), r: W - at('right', W), b: H - at('bottom', H) },
    items: [], marks: [], grow: { head: clamp(change.sizes?.headline ?? 1, 0.6, 1.6), body: clamp(change.sizes?.small ?? change.sizes?.second ?? 1, 0.7, 1.5) },
    quiet: QUIET.test(design.words), formal: FORMAL.test(design.words) || QUIET.test(design.words), center: false, together,
  }
}
/** The faces a line may be set in: the headline's only when it holds every letter. */
const faceFor = (page, name, text) => (name === 'head' && hasLetters(page.pair.head, text) ? page.pair.head : page.pair.body)
const tallOf = (face, lines, size) => blockOf(face, lines) * size
const wideOf = (face, lines) => Math.max(...lines.map((line) => widthOf(face, line)))

/** One line or a few of a word, at a size, in a width. A word longer than the width is set smaller, an address is broken. */
function cell(page, word, { text = word.text, k = 1, face = 'body', level = 'small', tone, part, behind, most = Infinity, whole = 0 } = {}, b, width) {
  const own = faceFor(page, face, text), { floor } = page
  let size = Math.max(floor, b * k * (own === page.pair.head && own.family === 'Anton' ? 1.12 : own.family === 'Caveat' ? 1.35 : 1)), said = text
  const longest = Math.max(...said.split(/\s+/).map((piece) => widthOf(own, piece)))
  if (longest * size > width) { size = Math.max(floor, width / longest / 1.005); if (longest * size > width) said = broken(own, said, width / size / 1.01) }
  size = Math.min(size, most)
  // the way to answer is as large as its one line lets it be
  if (whole) size = Math.max(Math.min(size, Math.max(floor, b * whole)), Math.min(size, width / widthOf(own, said.replace(/\s+/g, ' ')) / 1.005))
  size = tidy(size)
  // a short line goes on one when a little smaller is all it takes
  const flat = said.replace(/\s+/g, ' '), one = width / widthOf(own, flat) / 1.005
  if (!said.includes('\n') && one < size && one >= size * 0.86 && one >= floor) size = tidy(one)
  const { lines, wide } = wrap(own, said, size, width * 1.002)
  return { word, text: said, face: own, size, lines, w: wide * size, h: tallOf(own, lines, size), level, tone, part, behind }
}

/** Something drawn behind the words: a note of its own, so that it goes along with the words beside it when the page takes another shape. */
const mark = (page, box, svg, more = {}) => { page.marks.push({ box, svg, ...more }) }
/** A plain band, block or rule of one of the page's colors. */
const band = (page, x, y, w, h, slot) => { page.marks.push({ box: { x, y, w: Math.max(2, w), h: Math.max(2, h) }, slot }) }
/** A hairline between two rows. */
const fine = (page, x, y, w) => { const h = Math.max(2, page.side * 0.0022); mark(page, { x, y, w, h }, rect(x, y, w, h, 'words', { 'fill-opacity': '0.4' }), { slot: 'words', faint: 0.4, thin: true }) }
/** A long list has its dots and hairlines in one note. */
function fewer({ marks, items, W, H }) {
  const thin = marks.filter((one) => one.thin)
  if (thin.length < 2 || marks.length + items.length <= NOTES) return marks
  return [...marks.filter((one) => !one.thin), { box: { x: 0, y: 0, w: W, h: H }, svg: thin.map(({ svg }) => svg).join(''), thin: true }]
}

const NEAR = 0.62, APART = 1.3
/**
 * Rows one under another at a size: { h, rows, gaps }. rows: what bodyRows gives. The gaps are in sizes of an ordinary line; what is
 * left of a place goes between them (`put`), more of it between the groups than within one.
 */
function stack(page, rows, width, b) {
  // lines set alike are one size: one of them a little smaller to stay on its line takes the others with it
  const ks = new Map(), like = (row) => `${row.k ?? 1}/${row.face ?? 'body'}`
  for (const row of rows) if (!row.price && !row.beside) { const { size } = cell(page, row.word, row, b, width); ks.set(like(row), Math.min(ks.get(like(row)) ?? Infinity, size)) }
  const same = (row) => { const least = ks.get(like(row)); return least ? { ...row, most: Math.max(least, page.floor) } : row }
  const out = []
  let h = 0
  for (const [i, row] of rows.map(same).entries()) {
    let cells
    if (row.price) {
      const price = cell(page, row.word, { ...row, text: row.price, part: 'price' }, b, width), name = cell(page, row.word, { ...row, text: row.item, part: 'item' }, b, width - price.w - price.size * 1.1)
      cells = [name, { ...price, size: Math.min(price.size, name.size), dx: width }]
      if (cells[1].size < price.size) cells[1] = { ...cells[1], w: (price.w * name.size) / price.size, h: (price.h * name.size) / price.size }
      // (it stands on the dish's last line)
      cells[1] = { ...cells[1], dy: Math.max(0, name.h - cells[1].h) }
    } else if (row.beside) {
      const each = (width - b * 1.4) / 2
      cells = [cell(page, row.word, row, b, each), { ...cell(page, row.beside, { ...row, ...row.other }, b, each), at: width / 2 + b * 0.7 }]
    } else cells = [cell(page, row.word, row, b, width)]
    // (a line to write on has room for a hand above it)
    if (row.blank) cells[0] = { ...cells[0], dy: b * 0.8 }
    const high = Math.max(...cells.map((one) => one.h)) + (row.blank ? b * 0.8 : 0), before = i ? (row.group !== rows[i - 1].group || row.begins ? APART : NEAR) * (row.close ?? 1) * b : 0
    out.push({ row, cells, h: high, before, loose: i ? (before > b ? 1 : 0.4) : 0 })
    h += high + before
  }
  return { h, rows: out, b, loose: out.reduce((sum, { loose }) => sum + loose, 0), width }
}
/** The stack on the page, its top at y; `extra` px of height go between its rows. */
function put(page, made, x, y, { align = 'left', extra = 0, behind = 'page', leaders = false, rules = false } = {}) {
  let top = y
  for (const [i, { row, cells, h, before, loose }] of made.rows.entries()) {
    const gap = before + (made.loose ? (extra * loose) / made.loose : 0)
    if (rules && i) fine(page, x, top + gap / 2 - Math.max(0.5, page.side * 0.0011), made.width)
    top += gap
    for (const one of cells) {
      const right = one.part === 'price', side = right ? 'right' : one.at || row.price || row.blank ? 'left' : align
      set(page, one, right ? x + made.width - one.w : one.at ? x + one.at : side === 'center' ? x + (made.width - one.w) / 2 : side === 'right' ? x + made.width - one.w : x, top + (one.dy ?? 0), side, row.behind ?? behind)
    }
    if (row.blank) { const [{ w, h: tall, dy, size }] = cells; fine(page, x + w + size * 0.5, top + dy + tall * 0.86, made.width - w - size * 0.5) }
    if (leaders && row.price) {
      const [name, price] = cells, last = name.lines.at(-1), line = top + name.h - tallOf(name.face, [last], name.size) + blockOf(name.face, ['x']) * name.size * 0.66, from = x + widthOf(name.face, last) * name.size + name.size * 0.45, to = x + made.width - price.w - price.size * 0.45, dots = leader(from, to, line, name.size), r = name.size * 0.06 + 0.7
      if (dots) mark(page, { x: from - r, y: line - r, w: to - from + 2 * r, h: 2 * r }, dots, { thin: true })
    }
    top += h
  }
  return top
}
/** One set piece as an item of the page. A dish and its price are two notes of one word: the price is numbered half a step on. */
function set(page, { word, text, face, size, lines, w, h, level, tone, part }, x, y, align, behind = 'page') {
  const { item: _item, price: _price, ...own } = word
  page.items.push({ ...own, n: part === 'price' || part === 'figure' ? word.n + 0.5 : word.n, text, ...(part && { part }), level, face, size, lines, align, on: 'page', behind, tone, ink: { x, y, w, h }, rise: riseOf(face, lines[0]), color: null })
}
/** The headline as large as its place allows. */
function headline(page, { width, height, most = Infinity, text = page.parts.head.text }) {
  const face = page.pair.head, top = Math.min(most, page.side * 0.5) * page.grow.head
  let best = largest(face, text, width, height, top, { long: true })
  // a double name longer than any other word breaks at its hyphen when that makes the headline clearly larger
  const parted = text.replace(/(\p{L}{5,}[-‐])(\p{L}{5,})/u, '$1\n$2')
  if (parted !== text && !text.includes('\n') && best.size < top * 0.7) { const other = lined(face, parted, width, height, top); if (other.size > best.size * 1.18) { best = other; text = parted } }
  // a little word is no line of its own: "of" goes with what follows
  const alone = text.includes('\n') ? -1 : best.lines.findIndex((line, i) => i < best.lines.length - 1 && LITTLE.test(line.trim()))
  if (alone >= 0) {
    const lines = best.lines.flatMap((line, i) => (i === alone ? [] : [i === alone + 1 ? `${best.lines[alone]} ${line}` : line])), wide = wideOf(face, lines), size = Math.min(width / wide / 1.002, height / blockOf(face, lines), top)
    if (size > best.size * 0.7) best = { size, lines, wide }
  }
  const size = tidy(best.size)
  return { word: page.parts.head, text, face, size, lines: best.lines, w: best.wide * size, h: tallOf(face, best.lines, size), level: 'headline' }
}

/** The largest words with a break of their own can be, each part of them on as many lines as it takes. */
function lined(face, text, width, height, most) {
  let best = { size: 0 }
  for (let size = most; size > 6; size *= 0.97) {
    const made = wrap(face, text, size, width)
    if (made.wide * size <= width * 1.002 && blockOf(face, made.lines) * size <= height) { best = { size, ...made }; break }
  }
  return best
}

/** What a headline over these rows is at the least: larger than the largest of them, and (strict) well above the smallest. */
const above = ({ rows }, strict, more) => { const sizes = rows.flatMap(({ cells }) => cells.map((one) => one.size)); return Math.max(Math.max(...sizes) * more, strict ? Math.min(...sizes) * LEAST_RATIO : 0) }
/** Tries the size of an ordinary line from the largest down: first for a headline well above the rest, else as large as it gets. */
function steps(page, most, lay) {
  for (const strict of [true, false]) for (let b = page.made * most; b >= page.floor; b *= 0.96) if (lay(b, strict)) return page
  return null
}

/** The lines under the headline as rows, in the order they are read. */
function bodyRows(page, { lead = true, kicker = false, foot = false, answer = true, pairs = false, leadTone = 'loud', leadSize = 1.55 } = {}) {
  const { parts } = page, rows = [], listed = parts.list.length > 0, order = [...page.words]
  if (kicker && parts.kicker) rows.push({ word: parts.kicker, group: 'about', tone: 'loud' })
  // in the order they were written, but the list whole where it began, the facts after it, and the day before the place
  const facts = parts.facts, plain = order.filter((word) => word === parts.lead || parts.about.includes(word) || facts.includes(word) || (foot && parts.foot.includes(word))), first = order.indexOf(parts.list[0])
  const line = (word) => (parts.blank.includes(word) ? { word, group: 'blank', blank: true } : word === parts.lead ? (lead && !listed ? { word, group: 'lead', k: page.design.id === 'certificate' ? Math.max(1.9, leadSize) : leadSize, face: 'head', tone: leadTone, level: 'second' } : { word, group: 'fact' }) : { word, group: parts.foot.includes(word) ? 'from' : parts.about.includes(word) ? 'about' : 'fact' })
  const lines = plain.filter((word) => !listed || order.indexOf(word) < first).map(line), after = plain.filter((word) => listed && order.indexOf(word) > first).map(line)
  const joined = (some) => (!pairs ? some : some.reduce((all, row) => {
    // two short ones stand beside each other: "Doors 6:30", "Film 7"
    const last = all.at(-1)
    if (last && !last.beside && !last.k && !row.k && last.group === 'fact' && row.group === 'fact' && [last, row].every(({ word }) => word.text.length <= 18)) return [...all.slice(0, -1), { ...last, beside: row.word }]
    return [...all, row]
  }, []))
  rows.push(...joined(lines))
  let group = null
  for (const word of parts.list) {
    if (word.kind === 'heading') { group = word.group ?? word.text; rows.push({ word, group: `list ${group}`, begins: true, k: 1.18, face: 'head', tone: 'loud', level: 'second' }); continue }
    const priced = page.together ? null : pricedOf(word), its = word.group ?? group ?? ''
    rows.push({ word, group: `list ${its}`, ...(priced && priced) })
  }
  rows.push(...joined(after))
  if (answer) for (const word of parts.answer) rows.push({ word, group: 'answer', k: 2.2, whole: 1.4, level: 'second' })
  return rows
}
const placeHead = (page, head, x, y, width, align, behind = 'page', tone) => set(page, { ...head, tone }, align === 'center' ? x + (width - head.w) / 2 : align === 'right' ? x + width - head.w : x, y, align, behind)

/** The pattern of the page in a box of it: another one for other words, in the page's colors. on: the ground it stands on. */
function decorate(page, box, { on = 'main', nth = 0, suits = null } = {}) {
  const all = suits ?? patternsFor(page.design.words, page.seed), fits = all.filter((name) => suitsBox(name, box)), names = fits.length ? fits : ['quarters'], paints = on === 'page' ? ['page', 'main', 'loud', 'second'] : on === 'main' ? ['main', 'second', 'loud', 'page'] : [on, 'main', 'loud', 'page']
  mark(page, box, pattern(names[nth % names.length], box, paints, page.seed))
}

// ---- the pages ------------------------------------------------------------------------------------------------------------------------
/** Set from the middle, a band at the foot that holds the way to answer, the place or who it is from. */
function calm(page) {
  const { W, H, area, parts, side } = page, w = area.r - area.x
  page.center = true
  const held = parts.answer.length ? parts.answer : parts.foot.length ? parts.foot : parts.facts.length + parts.about.length > 1 ? [parts.facts.at(-1) ?? parts.about.at(-1)] : []
  const low = H - page.safe.b > H * 0.2, rows = bodyRows(page, { foot: held !== parts.foot, answer: held !== parts.answer }).filter(({ word }) => !held.includes(word))
  const heldRows = held.map((word) => ({ word, group: 'held', ...(parts.answer.length ? { k: 2.2, whole: 1.4 } : { k: 1.12 }), level: parts.answer.length ? 'second' : 'small' }))
  const kick = parts.kicker ? [{ word: parts.kicker, group: 'kicker' }] : []
  return search(page, (b) => {
    const foot = heldRows.length && !low ? stack(page, heldRows, w, b) : null, pad = Math.max(side * 0.045, b * 0.9); const high = foot ? foot.h + pad * 2 : low ? 0 : side * 0.07
    const over = kick.length ? stack(page, kick, w, b) : null
    return { foot, over, high: Math.max(high, H * 0.09), top: over ? over.h + b * 1.1 : 0 }
  }, (b, { high, top }) => ({ rows: low ? [...rows, ...heldRows] : rows, width: w, height: H - (H - Math.min(H - high, area.b + (low ? 0 : area.y * 0.6))) - area.y - top - (low ? 0 : side * 0.05), b }), ({ head, body, gap, left, b }, { foot, over, high, top }) => {
    const spare = Math.min(left, b * 1.1 * Math.max(1, body.loose)), rest = left - spare
    page.hole = rest / H
    let y = area.y + rest * 0.42
    if (over) { put(page, over, area.x, y, { align: 'center' }); y += top }
    placeHead(page, head, area.x, y, w, 'center')
    y += head.h
    if (body.rows.length) { const rule = page.side * 0.012; band(page, W / 2 - side * 0.055, y + gap / 2 - rule / 2 + spare * 0.12, side * 0.11, rule, 'loud'); put(page, body, area.x, y + gap + spare * 0.2, { align: rows.some(({ price }) => price) ? 'left' : 'center', leaders: true, extra: spare * 0.8 }) }
    if (!low) band(page, 0, H - high, W, high, 'main')
    if (foot) put(page, foot, area.x, H - high + (high - foot.h) / 2, { align: 'center', behind: 'main' })
  })
}

/** The headline in a wide band of color at the top, as tall as is left; the facts under it. */
function banner(page) {
  const { W, area, parts, formal } = page, w = area.r - area.x, align = formal ? 'center' : 'left', rows = bodyRows(page, { foot: true, pairs: parts.facts.length > 3 }), kick = parts.kicker ? [{ word: parts.kicker, group: 'kicker' }] : []
  return search(page, (b) => { const over = kick.length ? stack(page, kick, w, b) : null; return { over, top: over ? over.h + b * 1.2 : 0 } },
    (b, { top }) => ({ rows, width: w, height: area.b - area.y - top, gap: 3.1, b, headShare: 0.6 }), ({ head, body, gap, left, b }, { over, top }) => {
      const spare = Math.min(left, b * 0.8 * body.loose), pad = (gap - b * 0.2) / 2 + (left - spare) * 0.36
      const tall = area.y + top + head.h + left - spare + pad - (left - spare) * 0.36
      band(page, 0, 0, W, tall, 'main')
      band(page, 0, tall, W, Math.max(2, page.side * 0.012), 'loud')
      if (over) put(page, over, area.x, area.y, { align, behind: 'main' })
      placeHead(page, head, area.x, tall - (gap - b * 0.2) / 2 - head.h - (left - spare) * (over ? 0 : 0.5), w, align, 'main')
      put(page, body, area.x, area.b - body.h - spare, { align, extra: spare, leaders: true })
      })
}

/** Rows between fine lines, spread over the page: a timetable, a price list, a notice. */
function table(page) {
  const { W, area, parts, side } = page, w = area.r - area.x, rows = bodyRows(page, { kicker: false, foot: false, leadSize: 1.25 }).map((row) => ({ ...row, close: 1.25 }))
  const feet = parts.foot.map((word) => ({ word, group: 'foot' })), kick = parts.kicker ? [{ word: parts.kicker, group: 'kicker' }] : []
  const two = rows.length > 9 && W > 300
  if (!rows.length) return null
  // two facts are no table: with this much room between its rows (in lines) the lower half of the page is empty
  let bare = false
  const made = search(page, (b) => { const foot = feet.length ? stack(page, feet, w, b) : null, over = kick.length ? stack(page, kick, w, b) : null; return { foot, over, top: (over ? over.h + b : 0), low: foot ? foot.h + b * 1.6 : 0 } },
    (b, { top, low }) => ({ rows, width: w, height: area.b - area.y - top - low, gap: 2.2, b, ...(two && columns(page, rows, w)) }), ({ head, body, gap, left, b }, { foot, over, top, low }) => {
      let y = area.y
      bare = left / b / Math.max(1, rows.length - 1) > 2.5
      const bar = Math.max(2, side * 0.014)
      if (over) { put(page, over, area.x, y, {}); y += top }
      placeHead(page, head, area.x, y, w, 'left')
      const from = y + head.h + gap / 2 + bar / 2
      band(page, area.x, from - bar / 2, w, bar, 'loud')
      if (body.pair) body.pair(page, area.x, y + head.h + gap, left)
      else put(page, body, area.x, y + head.h + gap, { extra: left, rules: !parts.list.some(({ kind }) => kind === 'heading'), leaders: parts.list.some(({ kind }) => kind === 'heading') })
      if (foot) { fine(page, area.x, area.b - low + b * 0.55, w); put(page, foot, area.x, area.b - foot.h, {}) }
    })
  return bare ? null : made
}
/** A long list in two columns, cut where a group begins: what stack gives for both, and how it is put. */
function columns(page, rows, w) {
  const each = (w - page.side * 0.08) / 2, middle = rows.length / 2
  const cuts = rows.map((row, i) => (i && (row.begins || row.group !== rows[i - 1].group) ? i : 0)).filter(Boolean).sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle)), cut = cuts.find((i) => Math.abs(i - middle) <= rows.length * 0.3) ?? Math.ceil(middle)
  return { build: (b) => { const [one, two] = [rows.slice(0, cut), rows.slice(cut)].map((some) => stack(page, some, each, b)); return { h: Math.max(one.h, two.h), b, width: w, loose: Math.max(one.loose, two.loose), rows: [...one.rows, ...two.rows], pair: (its, x, y, extra) => { const more = Math.min(extra, b * 0.9 * Math.max(one.loose, two.loose)); for (const [k, some] of [one, two].entries()) put(its, some, x + k * (w - each), y, { leaders: true, extra: more * (some.loose / Math.max(one.loose, two.loose)) }) } } } }
}

/** The facts at the top, the headline at the foot, and a field of pattern between them as tall as is left. */
function horizon(page) {
  const { W, H, area } = page, w = area.r - area.x, rows = bodyRows(page, { foot: true, kicker: true, pairs: true, leadSize: 1.4 })
  return search(page, () => ({}), (b) => ({ rows, width: w, height: (area.b - area.y) - H * 0.2 - b * 2.4, gap: 0, b, headShare: 0.8 }), ({ head, body, left, b }) => {
    const low = H - page.safe.b > H * 0.2, spare = Math.min(left * (low ? 0.7 : 0.25), b * 0.5 * body.loose), foot = low ? area.y + body.h + spare + b * 2.4 + head.h : Math.min(area.b, H - area.y), top = area.y + body.h + spare + b * 1.3, base = foot - head.h - b * 1.2
    if (rows.length) put(page, body, area.x, area.y, { extra: spare })
    if (!low) decorate(page, { x: 0, y: rows.length ? top : 0, w: W, h: base - (rows.length ? top : 0) }, { nth: 0 })
    else page.hole = (area.b - foot) / H
    placeHead(page, head, area.x, foot - head.h, w, 'left')
  })
}

/** Everything from the middle inside a frame of two lines: a wedding, a menu for the evening, a certificate. */
function framed(page) {
  const { W, H, side, parts } = page, edge = side * 0.045, pad = side * 0.13
  const box = { x: Math.max(pad, page.area.x), y: Math.max(pad * 1.1, page.area.y), r: Math.min(W - pad, page.area.r), b: Math.min(H - pad * 1.1, page.area.b) }, w = box.r - box.x
  const listed = parts.list.length > 0, rows = bodyRows(page, { foot: false, leadSize: 1.2, leadTone: 'loud' }), feet = parts.foot.map((word) => ({ word, group: 'foot' })), kick = parts.kicker ? [{ word: parts.kicker, group: 'kicker' }] : []
  const ways = listed && rows.length > 10 && W > 700 ? columns(page, rows, w) : {}
  return search(page, (b) => { const foot = feet.length ? stack(page, feet, w, b) : null, over = kick.length ? stack(page, kick, w, b) : null; return { foot, over, top: over ? over.h + b * 1.1 : 0, low: foot ? foot.h + b * 1.4 : 0 } },
    (b, { top, low }) => ({ rows, width: w, height: box.b - box.y - top - low, gap: 2.6, b, headShare: 0.62, most: side * 0.27, top: 2, ...ways }), ({ head, body, gap, left, b }, { foot, over, top }) => {
      const spare = Math.min(left, b * 1.2 * Math.max(1, body.loose)), rest = left - spare, mid = W / 2, line = Math.max(1, side * 0.0035)
      page.hole = (rest / H) * 0.6
      mark(page, { x: 0, y: 0, w: W, h: H }, frame(edge, edge, W - 2 * edge, H - 2 * edge, side * 0.009, 'main') + frame(edge + side * 0.02, edge + side * 0.02, W - 2 * edge - side * 0.04, H - 2 * edge - side * 0.04, line, 'main'))
      let y = box.y + rest * (foot ? 0.4 : 0.46)
      if (over) { put(page, over, box.x, y, { align: 'center' }); y += top }
      placeHead(page, head, box.x, y, w, 'center')
      y += head.h + gap / 2 + spare * 0.1
      if (rows.length) {
        const d = side * 0.011, long = Math.min(w * 0.22, side * 0.16)
        mark(page, { x: mid - long, y: y - d * 1.5, w: long * 2, h: d * 3 }, rect(mid - long, y - line / 2, long - d * 2.4, line, 'loud') + rect(mid + d * 2.4, y - line / 2, long - d * 2.4, line, 'loud') + path(`M${mid} ${y - d * 1.5}L${mid + d * 1.5} ${y}L${mid} ${y + d * 1.5}L${mid - d * 1.5} ${y}Z`, 'loud'))
        const priced = rows.some(({ price }) => price)
        if (body.pair) body.pair(page, box.x, y + gap / 2 + spare * 0.1, spare * 0.8)
        else put(page, body, box.x, y + gap / 2 + spare * 0.1, { align: priced ? 'left' : 'center', extra: spare * 0.8, leaders: priced })
      }
      if (foot) put(page, foot, box.x, box.b - foot.h, { align: 'center' })
    })
}

/** A strip of pattern down one side, everything else beside it: a list, a notice with many lines. */
function side(page) {
  const { W, H, area, parts } = page, strip = W * (W > H * 1.15 ? 0.26 : 0.19), x = strip + Math.max(area.x, W * 0.075), w = area.r - x, rows = bodyRows(page, { foot: false }), feet = parts.foot.map((word) => ({ word, group: 'foot' })), kick = parts.kicker ? [{ word: parts.kicker, group: 'kicker', tone: 'loud' }] : []
  return search(page, (b) => { const foot = feet.length ? stack(page, feet, w, b) : null, over = kick.length ? stack(page, kick, w, b) : null; return { foot, over, top: over ? over.h + b * 0.9 : 0, low: foot ? foot.h + b * 1.6 : 0 } },
    (b, { top, low }) => ({ rows, width: w, height: area.b - area.y - top - low, gap: 1.9, b }), ({ head, body, gap, left, b }, { foot, over, top }) => {
      const spare = Math.min(left, b * 1.3 * Math.max(1, body.loose)), rest = left - spare
      page.hole = (rest / H) * 1.6
      decorate(page, { x: 0, y: 0, w: strip, h: H })
      let y = area.y
      if (over) { put(page, over, x, y, {}); y += top }
      placeHead(page, head, x, y, w, 'left')
      // the headline at the top, the lines from the foot up: what is left lies between them
      put(page, body, x, y + head.h + gap + rest * 0.8, { extra: spare, leaders: true })
      if (foot) put(page, foot, x, area.b - foot.h, {})
    })
}

/** One great disc with the headline in it, and the rest under it. For few words. */
function disc(page) {
  const { W, H, area, parts, side } = page, w = area.r - area.x, rows = bodyRows(page, { foot: true, lead: true }), text = parts.head.text
  if (text.length > 34) return null
  page.center = true
  const kick = parts.kicker ? [{ word: parts.kicker, group: 'kicker' }] : []
  return steps(page, 1.9, (b, strict) => {
    const body = rows.length ? stack(page, rows, w, b) : { h: 0, rows: [], loose: 0, width: w, b }, over = kick.length ? stack(page, kick, w, b) : null
    const room = area.b - area.y - body.h - (rows.length ? b * 1.7 : 0) - (over ? over.h + b * 1.2 : 0), d = Math.min(room, w * 1.04)
    if (d < side * 0.5) return null
    const r = d / 2, head = [0.62, 0.56, 0.5, 0.44].map((high) => headline(page, { width: d * Math.sqrt(1 - high * high) * 0.93, height: d * high })).sort((p, q) => q.size - p.size)[0]
    if (rows.length && head.size < above(body, strict, 1.25)) return null
    const left = room - d, spare = Math.min(left * 0.6, b * body.loose)
    let y = area.y + (left - spare) / 2
    if (over) { put(page, over, area.x, y, { align: 'center' }); y += over.h + b * 1.2 }
    mark(page, { x: W / 2 - r, y, w: d, h: d }, circle(W / 2, y + r, r, 'main') + circle(W / 2, y + r, r * 0.93, 'none', { stroke: 'page', 'stroke-width': Math.max(1.2, side * 0.004) }))
    placeHead(page, head, area.x, y + r - head.h / 2, w, 'center', 'main')
    if (rows.length) put(page, body, area.x, y + d + b * 1.7, { align: 'center', extra: spare })
    return page
  })
}

/** The figure itself as the picture: 40%, $15, February 6, as wide as the page. */
function figure(page) {
  const { W, area, parts, side } = page, w = area.r - area.x, split = figureIn(parts.head.text), big = split ? { word: parts.head, text: split.figure, part: 'figure' } : parts.lead && { word: parts.lead, text: parts.lead.text }
  if (!big || !split && !FIGURE.test(big.text) || big.text.length > 26 || parts.list.length) return null
  const rows = bodyRows(page, { foot: false, lead: false, pairs: true }).filter(({ word }) => word !== big.word), feet = parts.foot.map((word) => ({ word, group: 'foot' })), kick = parts.kicker ? [{ word: parts.kicker, group: 'kicker' }] : [], face = faceFor(page, 'head', big.text)
  return search(page, (b) => {
    const foot = feet.length ? stack(page, feet, w, b) : null, over = kick.length ? stack(page, kick, w, b) : null
    const made = largest(face, big.text, w, (area.b - area.y) * (split ? 0.44 : 0.34), side * 0.6), size = tidy(made.size)
    return { foot, over, top: over ? over.h + b : 0, low: foot ? foot.h + b * 1.7 : 0, one: { word: big.word, text: big.text, part: big.part, face, size, lines: made.lines, w: made.wide * size, h: tallOf(face, made.lines, size), level: split ? 'headline' : 'second', tone: 'loud' } }
  }, (b, { top, low, one }) => ({ rows, width: w, height: area.b - area.y - top - low - one.h - b * 1.4, gap: 2.4, b, most: one.size * 0.72 }), ({ head, body, gap, left, b }, { foot, over, one, top, low }) => {
    const spare = Math.min(left, b * 1.1 * Math.max(1, body.loose)), rest = left - spare
    let y = area.y
    if (over) { put(page, over, area.x, y, {}); y += top }
    placeHead(page, head, area.x, y, w, 'left')
    y += head.h + b * 1.4 + rest * 0.4
    set(page, one, area.x, y, 'left')
    y += one.h
    const bar = Math.max(3, side * 0.02)
    band(page, 0, y + gap / 2 + rest * 0.2 - bar / 2, W, bar, 'main')
    if (rows.length) put(page, body, area.x, area.b - low - body.h - spare, { extra: spare })
    if (foot) put(page, foot, area.x, area.b - foot.h, {})
  }, split ? split.before : undefined)
}

/** A panel on a border of pattern, like a card with a printed edge. */
function panel(page) {
  const { W, H, side, parts } = page, edge = side * (page.words.length > 6 ? 0.075 : 0.1), pad = side * 0.06
  const box = { x: edge + pad, y: Math.max(edge + pad, page.area.y), r: W - edge - pad, b: Math.min(H - edge - pad, page.area.b) }, w = box.r - box.x, rows = bodyRows(page, { foot: true, kicker: false }), kick = parts.kicker ? [{ word: parts.kicker, group: 'kicker', tone: 'loud' }] : []
  const priced = rows.some(({ price }) => price)
  return search(page, (b) => { const over = kick.length ? stack(page, kick, w, b) : null; return { over, top: over ? over.h + b : 0 } },
    (b, { top }) => ({ rows, width: w, height: box.b - box.y - top, gap: 1.8, b, headShare: 0.66 }), ({ head, body, gap, left, b }, { over, top }) => {
      const spare = Math.min(left, b * 1.1 * Math.max(1, body.loose)), rest = left - spare
      page.hole = rest / H
      const names = patternsFor(page.design.words, page.seed).filter((name) => ['checks', 'quarters', 'dots', 'stripes', 'arches'].includes(name)), whole = { x: 0, y: 0, w: W, h: H }
      border(page, whole, edge, names[0])
      let y = box.y + rest * 0.45
      if (over) { put(page, over, box.x, y, { align: 'center' }); y += top }
      placeHead(page, head, box.x, y, w, 'center')
      if (rows.length) put(page, body, box.x, y + head.h + gap, { align: priced ? 'left' : 'center', extra: spare, leaders: priced })
    })
}
/** A border of whole tiles round the page: the same number a side, so its corners meet. */
function border(page, { w, h }, edge, name) {
  const n = Math.round(w / edge), m = Math.round(h / edge), s = w / n, t = h / m
  let out = rect(0, 0, w, t, 'main') + rect(0, h - t, w, t, 'main') + rect(0, t - 1, s, h - 2 * t + 2, 'main') + rect(w - s, t - 1, s, h - 2 * t + 2, 'main')
  const piece = (i, j) => {
    const x = i * s, y = j * t, k = (i + j) % 2
    if (name === 'checks') return k ? '' : rect(x, y, s, t, 'loud')
    if (name === 'dots') return circle(x + s / 2, y + t / 2, Math.min(s, t) * (k ? 0.17 : 0.3), k ? 'page' : 'loud')
    if (name === 'stripes') return path(`M${x} ${y + t}L${x + s} ${y}V${y + t / 2}L${x + s / 2} ${y + t}Z`, 'loud') + path(`M${x} ${y}H${x + s / 2}L${x} ${y + t / 2}Z`, 'loud')
    return circle(x + s / 2, y + t / 2, Math.min(s, t) * 0.36, k ? 'loud' : 'second') + circle(x + s / 2, y + t / 2, Math.min(s, t) * 0.15, 'main')
  }
  for (let i = 0; i < n; i += 1) out += piece(i, 0) + piece(i, m - 1)
  for (let j = 1; j < m - 1; j += 1) out += piece(0, j) + piece(n - 1, j)
  mark(page, { x: 0, y: 0, w, h }, out)
}

/** Low and wide: the headline large on the left, the rest in a block of color beside it. */
function split(page) {
  const { W, H, area, parts } = page, thin = W / H > 2.2, right = page.seed % 2 === 0 || thin, share = thin ? 0.36 : 0.4, block = W * share, pad = Math.max(area.y, W * 0.035)
  const rows = bodyRows(page, { foot: true, leadTone: 'loud' }), kick = parts.kicker ? [{ word: parts.kicker, group: 'kicker' }] : []
  if (!rows.length) return null
  const wide = block - pad * 1.6, hx = right ? area.x : block + pad, hw = W - block - pad - area.x, high = area.b - area.y
  return steps(page, 1.7, (b, strict) => {
    const body = stack(page, rows, wide, b), over = kick.length ? stack(page, kick, hw, b) : null, room = high - (over ? over.h + b : 0)
    if (body.h > high) return null
    const head = headline(page, { width: hw, height: room, most: page.side * 0.42 })
    if (head.h > room || head.size < b * (strict ? LEAST_RATIO : 1.3)) return null
    const spare = Math.min(high - body.h, b * 1.2 * body.loose), x = right ? W - block + pad * 0.8 : pad * 0.8
    band(page, right ? W - block : 0, 0, block, H, 'main')
    put(page, body, x, area.y + (high - body.h - spare) / 2, { extra: spare, behind: 'main' })
    if (over) put(page, over, hx, area.y, {})
    placeHead(page, head, hx, over ? area.b - head.h : area.y + (high - head.h) / 2, hw, 'left')
    return page
  })
}

/** Wide: a cover. The headline large at the left, who and where along the foot over a fine line, a field of pattern down the right. */
function cover(page) {
  const { W, H, area, parts } = page, field = W * (W / H > 2.2 ? 0.2 : 0.28), w = W - field - area.x - W * 0.045
  const kick = parts.kicker ? [parts.kicker] : [], subs = parts.about, rest = page.words.filter((word) => word === parts.lead || [parts.facts, parts.answer, parts.foot].some((some) => some.includes(word))), under = subs.map((word) => ({ word, group: 'about', k: 1.12 }))
  if (parts.list.length || rest.length > 5) return null
  return steps(page, 1.5, (b, strict) => {
    const over = kick.length ? stack(page, kick.map((word) => ({ word, group: 'kicker', tone: 'loud' })), w, b) : null, sub = under.length ? stack(page, under, w, b) : null
    const foot = rest.length ? along(page, rest, w, b) ?? under1(page, rest, w, b) : null
    const room = area.b - area.y - (over ? over.h + b : 0) - (sub ? sub.h + b * 1.1 : 0) - (foot ? foot.h + b * 2.4 : 0)
    if (room < b * 2) return null
    const head = headline(page, { width: w, height: room, most: page.side * 0.3 })
    if (head.size < b * (strict ? LEAST_RATIO : 1.7)) return null
    const left = room - head.h, y = area.y + (over ? over.h + b : 0) + left * (foot ? 0.5 : 0.45)
    decorate(page, { x: W - field, y: 0, w: field, h: H })
    if (over) put(page, over, area.x, area.y, {})
    placeHead(page, head, area.x, y, w, 'left')
    if (sub) put(page, sub, area.x, y + head.h + b * 1.1, {})
    if (foot) { band(page, area.x, area.b - foot.h - b * 1.15, w, Math.max(1.5, page.side * 0.003), 'loud'); foot.put(area.x, area.b - foot.h) }
    return page
  })
}
/** Some lines beside each other in even columns: { h, put } or null when they don't fit on three lines each. */
function along(page, words, w, b, more = {}) {
  const n = words.length <= 3 ? words.length : words.length === 4 ? 2 : 3, gap = b * 1.6, each = (w - gap * (n - 1)) / n, rows = []
  for (let i = 0; i < words.length; i += n) rows.push(words.slice(i, i + n).map((word) => cell(page, word, more, b, each)))
  if (rows.flat().some(({ lines, w: wide, text, word }) => lines.length > 3 || wide > each * 1.01 || text !== word.text)) return null
  const size = Math.min(...rows.flat().map((one) => one.size)), even = rows.map((row) => row.map((one) => (one.size > size * 1.02 ? cell(page, one.word, more, size, each) : one))), highs = even.map((row) => Math.max(...row.map((one) => one.h)))
  return { h: highs.reduce((sum, h) => sum + h, 0) + (rows.length - 1) * b * 0.9, put: (x, y, behind = 'page') => { let top = y; for (const [j, row] of even.entries()) { for (const [i, one] of row.entries()) set(page, one, x + i * (each + gap), top, 'left', behind); top += highs[j] + b * 0.9 } } }
}

/** The same words one under another, where they are too long to stand beside each other (an address). */
function under1(page, words, w, b) {
  const made = stack(page, words.map((word) => ({ word, group: 'rest' })), w, b)
  return { h: made.h, put: (x, y, behind = 'page') => put(page, made, x, y, { behind }) }
}

/** The headline over the whole width and the facts in columns at the foot, on a band. Wide or square. */
function columned(page) {
  const { W, H, area, parts } = page, w = area.r - area.x, rest = page.words.filter((word) => word === parts.lead || [parts.facts, parts.answer, parts.foot].some((some) => some.includes(word))), subs = [...(parts.kicker ? [parts.kicker] : []), ...parts.about]
  if (parts.list.length || rest.length < 2 || rest.length > 6) return null
  return steps(page, 1.5, (b, strict) => {
    const foot = along(page, rest, w, b), sub = subs.length ? stack(page, subs.map((word) => ({ word, group: 'about' })), w, b) : null
    if (!foot) return null
    const high = foot.h + Math.max(area.y, b * 1.6) + b * 1.6, room = H - high - area.y * 2 - (sub ? sub.h + b * 1.3 : 0)
    if (room < b * 2) return null
    const head = headline(page, { width: w, height: room, most: page.side * 0.4 })
    if (head.size < b * (strict ? LEAST_RATIO : 1.7)) return null
    const y = area.y + (room - head.h) / 2
    band(page, 0, H - high, W, high, 'main')
    band(page, 0, H - high, W, Math.max(2, page.side * 0.012), 'loud')
    if (sub) put(page, sub, area.x, y, {})
    placeHead(page, head, area.x, y + (sub ? sub.h + b * 1.3 : 0), w, 'left')
    foot.put(area.x, H - high + b * 1.75, 'main')
    return page
  })
}

/** A ticket: what it is for on the long part, the price (or the day) on the stub, a line of holes between them and a notch at each end. */
function ticket(page) {
  const { W, H, parts, side } = page, area = { ...page.area, y: Math.max(page.area.y, side * 0.13), b: Math.min(page.area.b, H - side * 0.13) }, stub = W * 0.27, x0 = Math.max(area.x, side * 0.15), w = W - stub - x0 - side * 0.12
  const price = page.words.find((word) => word !== parts.head && /[$€£¥] ?\d/u.test(word.text) && word.text.length < 22), tear = price ?? parts.lead ?? parts.facts[0]
  if (!tear) return null
  const kick = parts.kicker ? [parts.kicker] : [], rest = [...parts.about, ...(parts.lead ? [parts.lead] : []), ...parts.facts, ...parts.answer, ...parts.foot].filter((word) => word !== tear)
  return steps(page, 1.35, (b, strict) => {
    const rows = [...kick, ...rest].map((word) => ({ word, group: 'rest' })), body = stack(page, rows, w, b), room = area.b - area.y - body.h - b * 1.2
    if (room < b * 1.8) return null
    const head = headline(page, { width: w, height: room, most: H * 0.34 })
    if (head.size < b * (strict ? LEAST_RATIO : 1.5)) return null
    const x = W - stub, on = 'main', inner = stub - side * 0.2, stubbed = largest(page.pair.head, tear.text, inner, H * 0.42, side * 0.3)
    if (!hasLetters(page.pair.head, tear.text)) return null
    const size = tidy(stubbed.size), left = room - head.h, line = Math.max(1.2, side * 0.011)
    let out = rect(x, 0, stub, H, on) + frame(side * 0.045, side * 0.045, x - side * 0.09, H - side * 0.09, line * 0.7, 'main') + frame(x + side * 0.045, side * 0.045, stub - side * 0.09, H - side * 0.09, line * 0.7, 'page')
    const holes = Math.floor(H / (side * 0.075))
    for (let i = 0; i < holes; i += 1) out += circle(x, ((i + 0.5) * H) / holes, side * 0.016, i === 0 || i === holes - 1 ? 'none' : 'page')
    mark(page, { x: 0, y: 0, w: W, h: H }, out + circle(x, 0, side * 0.075, 'page-dark') + circle(x, H, side * 0.075, 'page-dark'))
    const y = area.y + left / 2
    placeHead(page, head, x0, y, w, 'left')
    put(page, body, x0, y + head.h + b * 1.2, {})
    set(page, { word: tear, text: tear.text, face: page.pair.head, size, lines: stubbed.lines, w: stubbed.wide * size, h: tallOf(page.pair.head, stubbed.lines, size), level: 'second' }, x + (stub - stubbed.wide * size) / 2, (H - tallOf(page.pair.head, stubbed.lines, size)) / 2, 'center', on)
    return page
  })
}

// ---- beside a picture --------------------------------------------------------------------------------------------------------------------
/** The words in the part of the page the picture leaves (idea.zone): a column that fills it, or side by side where it is low. */
function column(page) {
  const { area, parts, idea } = page, w = area.r - area.x, h = area.b - area.y, align = idea.align === 'center' || (page.formal && idea.align !== 'left') ? 'center' : 'left', kick = parts.kicker ? [{ word: parts.kicker, group: 'kicker' }] : []
  const rows = bodyRows(page, { foot: true, pairs: w / h > 1.1 && align === 'left', leadSize: 1.35 })
  if (w / h > 2.5 && rows.length) return beside(page, rows, kick)
  return search(page, (b) => { const over = kick.length ? stack(page, kick, w, b) : null; return { over, top: over ? over.h + b * 0.9 : 0 } },
    (b, { top }) => ({ rows, width: w, height: h - top, gap: 1.5, b, headShare: 0.66 }), ({ head, body, gap, left, b }, { over, top }) => {
      const spare = Math.min(left, b * 1.1 * Math.max(1, body.loose)), rest = left - spare
      let y = area.y + rest * (align === 'center' ? 0.5 : 0.3)
      if (over) { put(page, over, area.x, y, { align }); y += top }
      placeHead(page, head, area.x, y, w, align)
      if (rows.length) put(page, body, area.x, y + head.h + gap, { align, extra: spare, leaders: true })
    })
}
function beside(page, rows, kick) {
  const { area } = page, w = area.r - area.x, h = area.b - area.y, gap = w * 0.05, hw = (w - gap) * 0.54, bw = w - gap - hw
  return steps(page, 1.7, (b, strict) => {
    const body = stack(page, rows, bw, b), over = kick.length ? stack(page, kick, hw, b) : null, room = h - (over ? over.h + b * 0.8 : 0)
    if (body.h > h) return null
    const head = headline(page, { width: hw, height: room, most: page.side * 0.3 })
    if (head.h > room || head.size < b * (strict ? LEAST_RATIO : 1.35)) return null
    const spare = Math.min(h - body.h, b * body.loose), top = area.y + (room - head.h) / 2
    if (over) put(page, over, area.x, top, {})
    placeHead(page, head, area.x, top + (over ? over.h + b * 0.8 : 0), hw, 'left')
    put(page, body, area.x + hw + gap, area.y + (h - body.h - spare) / 2, { extra: spare })
    return page
  })
}
/** The picture across the middle: the headline over it, the facts under it. idea.room says where the picture is. */
function between(page) {
  if (!page.idea.room) return null
  const { H, area, parts, idea } = page, w = area.r - area.x, align = page.formal ? 'center' : 'left', gap = page.side * 0.05, top = (idea.room.top / 100) * H - gap, foot = ((idea.room.top + idea.room.height) / 100) * H + gap
  const rows = bodyRows(page, { foot: true, pairs: align === 'left' }), kick = parts.kicker ? [{ word: parts.kicker, group: 'kicker' }] : []
  if (!rows.length || parts.list.length) return null
  return steps(page, 1.6, (b, strict) => {
    const body = stack(page, rows, w, b), over = kick.length ? stack(page, kick, w, b) : null, high = top - area.y - (over ? over.h + b * 0.8 : 0)
    if (body.h > area.b - foot || high < b * 1.6) return null
    const head = headline(page, { width: w, height: high, most: page.side * 0.3 })
    if (head.size < above(body, strict, 1.2)) return null
    const spare = Math.min(area.b - foot - body.h, b * 1.2 * body.loose), rest = high - head.h
    let y = area.y + rest * 0.6
    if (over) { put(page, over, area.x, y, { align }); y += over.h + b * 0.8 }
    placeHead(page, head, area.x, y, w, align)
    put(page, body, area.x, foot + (area.b - foot - body.h - spare) * 0.4, { align, extra: spare })
    return page
  })
}

/** Tries sizes from the largest: `more(b)` what else is on the page at that size, `ask(b, more)` balanceOf's place, `lay` puts the best one down. */
function search(page, more, ask, lay, text) {
  let best = null
  if (text !== undefined) page = Object.assign(page, { parts: { ...page.parts, head: { ...page.parts.head, text } } })
  for (let b = page.made * 2.1; b >= page.floor * 0.995; b *= 0.96) {
    const size = Math.max(page.floor, b * page.grow.body), other = more(size)
    if (!other) continue
    const { rows, width, height, build = (at) => stack(page, rows, width, at), gap = 1.6, headShare = 0.72, most = Infinity, top = 2.1 } = ask(size, other)
    if (b > page.made * top || height <= 0) continue
    const body = rows.length ? build(size) : { h: 0, rows: [], b: size, loose: 0, width }, room = height - body.h - (rows.length ? gap * size : 0)
    if (room < size * 1.2) continue
    const head = headline(page, { width, height: Math.min(room, height * (rows.length ? headShare : 1)), most })
    if (head.h > room + 1) continue
    const sizes = body.rows.flatMap(({ cells }) => cells.map((one) => one.size)), small = Math.min(...sizes, Infinity), large = Math.max(...sizes, 0), least = Math.min(small, ...[other.foot, other.over].flatMap((some) => some?.rows?.flatMap(({ cells }) => cells.map((one) => one.size)) ?? []))
    if (rows.length && head.size < large * 1.18) continue
    const ratio = Number.isFinite(least) ? head.size / least : 9, left = room - head.h
    const value = Math.log(head.size) + 1.25 * Math.log(size) - (ratio < LEAST_RATIO ? 0.7 + (LEAST_RATIO - ratio) * 1.2 : 0) - Math.max(0, left / height - 0.12) * 0.6
    if (!best || value > best.value) best = { value, plan: { b: size, head, body, gap: gap * size, left }, other }
  }
  if (!best) return null
  lay(best.plan, best.other)
  return page
}

const PAGES = { calm, banner, table, horizon, framed, side, disc, figure, panel, split, cover, columned, ticket, column, between }
export const LAYOUTS = Object.freeze(Object.keys(PAGES))

// the edge of a band or a block runs through a word: over it by more than a hair, and not under all of it
const cuts = ({ box }, { ink }) => {
  const wide = Math.min(ink.x + ink.w, box.x + box.w) - Math.max(ink.x, box.x), high = Math.min(ink.y + ink.h, box.y + box.h) - Math.max(ink.y, box.y)
  return wide > 2 && high > 2 && (wide < ink.w * 0.97 || high < ink.h * 0.92)
}
const meets = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
// (their facts stand in short columns, where a line to write on has no length)
const BESIDE = new Set(['cover', 'columned', 'ticket', 'split'])
/** The words of an idea on the page it names, or null: they don't fit it. */
export function arranged(idea, words, design, change, floor) {
  const lay = PAGES[idea.layout]
  if (!lay || !words.length || (BESIDE.has(idea.layout) && words.some((word) => toFill(word, design)))) return null
  const colors = pageColors(idea, design), page = open({ ...idea, colors }, words, design, change, floor)
  if (page.area.r - page.area.x < 40 || !lay(page)) return null
  const { items, safe } = page, { W, H } = page
  // a story keeps its lowest part free of words (the phone puts its own there): a field of the page's pattern fills it
  if ((!idea.room || idea.spot === 'over') && safe.b < H * 0.8 && !page.filled) decorate(page, { x: 0, y: H - (H - safe.b) * 0.86, w: W, h: (H - safe.b) * 0.86 }, { nth: 0 })
  for (const item of items) { const move = change.moves?.[item.n]; if (move) { item.ink.x = clamp(item.ink.x + move.x, safe.x, safe.r - item.ink.w); item.ink.y += move.y } }
  const inside = ({ ink }) => ink.x >= safe.x - 1 && ink.y >= safe.y - 1 && ink.x + ink.w <= safe.r + 1 && ink.y + ink.h <= safe.b + 1
  if (!items.every(inside) || items.some((a, i) => items.slice(0, i).some((b) => meets(a.ink, b.ink)))) return null
  // every word of theirs is on it, and none is cut by a color of ours
  if (words.some(({ n }) => !items.some((item) => Math.floor(item.n) === n)) || page.marks.some((mark) => mark.slot && !mark.thin && items.some((item) => cuts(mark, item)))) return null
  return { items, safe, colors, plain: false, layout: idea.layout, hole: page.hole ?? 0, marks: fewer(page) }
}

// ---- which page for which words -------------------------------------------------------------------------------------------------------------
const TICKET = /\b(?:tickets?|vouchers?|coupons?|gift (?:card|certificate)s?|admit one)\b/i
const NOTICE = /\b(?:closed|closing|hours|notice|moved|moving|reopen\w*|back (?:on|at))\b/i
/** The pages of type that suit these words on this page, the best first. */
export function suited(design, words) {
  const ratio = design.page.width / design.page.height, said = design.words ?? '', parts = partsOf(words, design), few = words.length <= 3, listed = parts.list.length > 2
  const formal = FORMAL.test(said), quiet = QUIET.test(said), seed = seedOf(said), turn = (names) => { const by = seed % names.length; return [...names.slice(by), ...names.slice(0, by)] }
  if (ratio > 2.2) return TICKET.test(`${design.label} ${design.id}`) || TICKET.test(said) ? ['ticket', 'split', 'cover', 'columned'] : [...turn(['split', 'cover']), 'columned']
  // (the pages that set the name on it large)
  if (ratio > 1.15 && design.id === 'certificate') return ['framed', 'panel', 'banner', 'calm', 'cover', 'columned']
  if (ratio > 1.15) return formal ? ['framed', 'cover', 'split', 'columned', 'calm'] : listed ? ['table', 'side', 'split', 'banner'] : [...turn(['cover', 'split', 'columned']), 'banner', 'framed']
  if (ratio < 0.5) return ['horizon', 'calm', 'framed', 'banner', 'table']
  if (listed) return formal || /\b(?:evening|dinner|wine|tasting|brunch|set menu)\b/i.test(said) ? ['framed', 'side', 'table', 'banner', 'panel'] : [...turn(['table', 'banner', 'side']), 'framed', 'panel']
  if (quiet) return ['framed', 'calm', 'horizon', 'banner']
  if (formal || design.id === 'certificate') return [...turn(['framed', 'panel']), 'calm', 'banner', 'horizon']
  if (words.length === 1) return [...turn(['horizon', 'disc']), 'framed', 'panel', 'side']
  if (SELLS.test(said) && (figureIn(parts.head.text) || parts.lead)) return ['figure', 'banner', 'disc', 'calm', 'table', 'horizon']
  if (few || design.id === 'card') return [...turn(['disc', 'panel', 'calm']), 'horizon', 'framed', 'banner']
  if (NOTICE.test(said)) return [...turn(['banner', 'calm']), 'table', 'side', 'horizon', 'disc']
  if (parts.answer.length) return [...turn(['calm', 'banner']), 'side', 'table', 'horizon', 'disc']
  return [...turn(['horizon', 'banner', 'calm', 'side']), 'table', 'figure', 'panel', 'disc']
}
/** How well a set of words stands: its headline and its smallest line, each against the page. */
const worthOf = ({ items, hole }) => { const sizes = items.map(({ size }) => size), small = Math.min(...sizes); return Math.log(Math.max(...sizes)) + 1.25 * Math.log(small) - Math.max(0, hole - 0.12) * 4 }
const floorOf = (design, words) => (fromAfar(design) && words.length <= 11 ? AFAR : smallest(design).least)

// PAD: hundredths between a picture and the words. BETWEEN: what a picture in the middle is worth more than its size: it holds a page together
const PAD = 4, BETWEEN = 0.3
/** Where a picture may stand: { name, room, zone } for a share of the page. */
function spotsOf(design) {
  const safe = safeOf(design), ratio = design.page.width / design.page.height, max = (key, value) => ({ ...safe, [key]: Math.max(safe[key], value) })
  if (ratio > 1.15) return ['right', 'left'].map((name) => ({ name, at: (s) => ({ room: { left: name === 'right' ? 100 - s : 0, top: 0, width: s, height: 100 }, zone: max(name, s + PAD * (ratio > 2.2 ? 0.7 : 1)) }), shares: [58, 52, 46, 40, 34] }))
  const under = { name: 'under', at: (s) => ({ room: { left: 0, top: 100 - s, width: 100, height: s }, zone: max('bottom', s + PAD) }), shares: [58, 54, 50, 46, 42, 38, 34] }
  const over = { name: 'over', at: (s) => ({ room: { left: 0, top: 0, width: 100, height: s }, zone: max('top', s + PAD) }), shares: [58, 54, 50, 46, 42, 38, 34] }
  // (a story's foot is free of words, so that is where its picture stands, or a field of pattern under one at the head)
  if (safe.bottom > 20) return [under, over]
  return [
    under,
    over,
    { name: 'between', at: (s, top) => ({ room: { left: 0, top, width: 100, height: s }, zone: { ...safe } }), shares: [50, 46, 42, 38], tops: [22, 26, 30, 34, 38] },
  ]
}
/** An idea with a picture, given the page that leaves the picture most room for words that can still be read well. */
function pictured(idea, design, words, spot) {
  let best = null
  for (const s of spot.shares) for (const top of spot.tops ?? [null]) {
    const { room, zone } = spot.at(s, top), one = { ...idea, layout: spot.name === 'between' ? 'between' : 'column', spot: spot.name, room, zone }, set = arranged(one, words, design, {}, floorOf(design, words))
    if (!set) continue
    const value = worthOf(set) + Math.log(s) + (spot.name === 'between' ? BETWEEN : 0)
    if (!best || value > best.value) best = { value, idea: one }
  }
  if (!best) return null
  const { left, top, width, height } = best.idea.room, off = [...(left <= 0 ? ['left'] : []), ...(top <= 0 ? ['top'] : []), ...(left + width >= 100 ? ['right'] : []), ...(top + height >= 100 ? ['bottom'] : [])]
  return { ...best.idea, value: best.value, art: { ...best.idea.room, off: idea.art.off.filter((side) => off.includes(side)) } }
}

/** The ideas with the page each is laid out as: no page twice, and no two pictures in one spot while there is another. used: { layouts, spots } on show already. */
export function pagesFor(ideas, design, words, { layouts = [], spots = [] } = {}) {
  const taken = [...layouts], stood = [...spots], centers = words.length <= 6 && !words.some(({ kind }) => kind === 'item')
  return ideas.map((idea) => {
    if (idea.photo) return { ...idea, layout: 'column' }
    if (idea.move === 'type') {
      const ready = suited(design, words).filter((name) => !taken.includes(name)).map((layout) => ({ layout, set: arranged({ ...idea, layout, places: new Map() }, words, design, {}, floorOf(design, words)) })).filter(({ set: one }) => one)
      if (!ready.length) return idea
      const most = Math.max(...ready.map(({ set: one }) => worthOf(one))), { layout } = ready.find(({ set: one }) => worthOf(one) > most - 0.75) ?? ready[0]
      taken.push(layout)
      return { ...idea, layout, places: new Map() }
    }
    // a page with a drawing of ours (shapes.mjs) says itself what is left for the words
    if (idea.zone) return { ...idea, layout: 'column' }
    // words that stand on the thing itself (a tag, a window) keep the places they were given
    if (words.length <= 5 && [...idea.places.values()].some(({ on }) => on === 'main')) return idea
    const all = spotsOf(design), free = all.filter(({ name }) => !stood.includes(name)), one = stood.length % 2 && centers && !idea.align ? { ...idea, align: 'center' } : idea, ready = (free.length ? free : all).map((spot) => pictured(one, design, words, spot)).filter(Boolean).sort((a, b) => b.value - a.value)
    if (!ready.length) return idea
    const { value: _value, ...best } = ready[0]
    stood.push(best.spot)
    return { ...best, places: new Map() }
  })
}
