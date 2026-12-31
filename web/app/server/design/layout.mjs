// The words set on the page. The model says where each piece goes, in hundredths; this decides how large it is, where
// its lines break and that nothing meets or leaves the page. The headline is as large as its place allows on up to
// three balanced lines, every other level is one size, and a date, a price or a time is never split.
//
// Widths are the served fonts' own (common/note-fonts.mjs), and each note is placed by where the canvas really hangs
// its first line (common/note-words.mjs), so what is set here is what a person sees. Pure but for the font files.
import { layoutNote } from '../common/note-words.mjs'
import { noteFont } from '../common/note-fonts.mjs'
import { pathPoints } from './drawing.mjs'
import { contrast, distance, readable } from './color.mjs'
import { safeOf } from './idea.mjs'
import { pairOf } from './pairs.mjs'
import { fill } from './fill.mjs'
import { arranged, inkOn } from './compose.mjs'

const round = (n) => Math.round(n * 10) / 10
const clamp = (value, min, max) => Math.min(Math.max(value, min), Math.max(min, max))

/** The headline is at least this many times the smallest words, and small words this large (px of the page). */
export const LEAST_RATIO = 2.7
/** Printed pages are 96 px an inch: 8 points at the least. A post is read on a phone: 28 px of its 1080. */
export const isPrint = (design) => !/px/.test(design.page.said ?? '') && Math.max(design.page.width, design.page.height) < 1700
export function smallest(design) {
  const side = Math.min(design.page.width, design.page.height), whole = Math.sqrt(design.page.width * design.page.height)
  return isPrint(design) ? { least: 10.7, made: clamp(whole * 0.026, 12, 44) } : { least: (side / 1080) * 28, made: (whole / 1080) * 35 }
}

/** On a sheet of Letter or larger, read by somebody walking past: 14 points at the least. A long list is read up close. */
export const AFAR = (14 / 72) * 96, LONG_LIST = 11
export const fromAfar = (design) => isPrint(design) && Math.min(design.page.width, design.page.height) >= 765

const fontOf = (face) => noteFont({ family: face.family, weight: face.weight })
const shown = (face, text) => (face.caps ? text.toUpperCase() : text)
/** How wide one line is, in em. */
export function widthOf(face, line) {
  const font = fontOf(face)
  const words = shown(face, line).split(' ').filter(Boolean)
  const letters = [...words.join(' ')].length
  return words.reduce((sum, word) => sum + font.width(word, Boolean(face.spacing)), 0) + Math.max(0, words.length - 1) * font.space + letters * face.spacing
}
/** Whether every letter is in a face the app serves; without them the server's picture is not the canvas's. */
export function hasLetters(face, text) {
  return fontOf(face).lacks(shown(face, text).replace(/\s+/g, ' ').trim()).length === 0
}

const MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?'
const KEEP = [
  new RegExp(`\\b(${MONTH}) (\\d{1,2}(?:st|nd|rd|th)?\\b)`, 'gi'), new RegExp(`\\b(\\d{1,2}(?:st|nd|rd|th)?) (${MONTH})(?=\\W|$)`, 'gi'),
  /(\d) ((?:a\.?m\.?|p\.?m\.?|uhr|h|€|kg|km|min|%)(?=\W|$))/gi, /([$€£]) (\d)/g, /\b(no\.|nr\.|room|suite|unit|#) (\d)/gi, /\b((?:Mr|Mrs|Ms|Dr|Prof|St|Sr|Sra|Dra|Mx|Rev)\.) (\p{Lu})/gu, /(\d) ([–-]) (\d)/g,
  /(\d{1,2}(?:st|nd|rd|th)?,) (20\d\d)(?!\d)/g,
  // a house and its street ("9 Orchard Mews"), never a day and what follows it
  new RegExp(`(?<!(?:${MONTH.replace(/(?<=[(?:|])([a-z])(?=[a-z]{2}[|)])/g, (m) => `[${m.toUpperCase()}${m}]`)}|[$€£]) ?)(?<![\\d:.,-])(\\d{1,5}[a-z]?) (\\p{Lu}\\p{Ll}+)`, 'gu'),
]
const NB = '\u00a0'
/** The pieces a line may break between: words, with a date, a time, a price or a phone number held together. */
function unitsOf(line) {
  let text = line
  for (const pattern of KEEP) text = text.replace(pattern, (...m) => m.slice(1, m.length - 2).filter((part) => typeof part === 'string').join(NB))
  text = text.replace(/(\+?\(?\d[\d()]*) (?=\(?\d{3})/g, `$1${NB}`)
  return text.split(' ').filter(Boolean).map((unit) => unit.replaceAll(NB, ' '))
}

// The breaks of the last words measured, per font: a page tries the same words at many sizes, and the breaks are the same at each.
const breaks = new WeakMap()
/** Words on exactly `count` lines whose longest is as short as can be; short joining words don't end a line. null: too few. */
export function balance(face, text, count) {
  const font = fontOf(face), known = breaks.get(font) ?? breaks.set(font, new Map()).get(font), key = `${count}/${face.caps}/${face.spacing}/${text}`
  if (!known.has(key)) {
    if (known.size > 400) known.clear()
    known.set(key, balanced(face, text, count))
  }
  const made = known.get(key)
  return made && { ...made, lines: [...made.lines] }
}
function balanced(face, text, count) {
  const units = unitsOf(text.replace(/\n/g, ' '))
  if (units.length < count) return null
  const width = new Map()
  const line = (i, j) => {
    const key = i * 1000 + j
    if (!width.has(key)) width.set(key, widthOf(face, units.slice(i, j).join(' ')))
    return width.get(key)
  }
  let best = null
  const walk = (from, left, lines, most, cost) => {
    if (best && cost + most >= best.cost) return
    if (left === 1) {
      const wide = Math.max(most, line(from, units.length))
      const orphan = lines.length && units.length - from === 1 && units[from].length <= 3 ? 1 : 0
      const total = wide + cost + orphan
      if (!best || total < best.cost) best = { cost: total, wide, lines: [...lines, units.slice(from).join(' ')] }
      return
    }
    for (let to = from + 1; to <= units.length - left + 1; to += 1) {
      // a line ends best after a comma, and never on a small word
      const dangling = /[,;:]$/.test(units[to - 1]) ? -0.4 : /^(?:a|an|the|of|to|at|in|on|for|and|or|&|by|de|la|el|le|les|der|die|das|und|y|e)$/i.test(units[to - 1]) ? 0.6 : 0
      walk(to, left - 1, [...lines, units.slice(from, to).join(' ')], Math.max(most, line(from, to)), cost + dangling)
    }
  }
  if (units.length > 16) return greedy(face, units, Math.max(...units.map((u) => widthOf(face, u)), widthOf(face, units.join(' ')) / count * 1.08))
  walk(0, count, [], 0, 0)
  return best && { lines: best.lines, wide: best.wide }
}
function greedy(face, units, most) {
  const lines = []
  for (const unit of units) {
    const next = lines.length ? `${lines.at(-1)} ${unit}` : unit
    if (lines.length && widthOf(face, next) <= most) lines[lines.length - 1] = next
    else lines.push(unit)
  }
  return { lines, wide: Math.max(...lines.map((line) => widthOf(face, line))) }
}
/** Words at one size in a width: their own line breaks kept, as few lines as fit, balanced. */
export function wrap(face, text, size, width) {
  const out = text.split('\n').filter((line) => line.trim()).map((para) => {
    const need = Math.max(1, Math.ceil((widthOf(face, para) * size) / width))
    for (let count = need; count < need + 4; count += 1) {
      const made = balance(face, para, count)
      if (!made) break
      if (made.wide * size <= width) return made
    }
    return greedy(face, unitsOf(para), width / size)
  })
  return { lines: out.flatMap((para) => para.lines), wide: Math.max(...out.map((para) => para.wide)) }
}

// How tall a face's capitals stand and how far its letters hang below the line, in em, read from the font itself.
const reach = new Map()
function reachOf(face) {
  const key = `${face.family}/${face.weight}`
  if (!reach.has(key)) {
    const ys = (letters) => pathPoints(fontOf(face).draw(letters, 0, 0, 100, 0).d).map(([, y]) => y / 100)
    reach.set(key, { cap: -Math.min(...ys('HE')), hang: Math.max(...ys('gp')) })
  }
  return reach.get(key)
}
const ACCENTED = /\p{Lu}\p{M}/u
/** How far a line stands above plain capitals, in em: the marks over Ř, Á and Ö are part of the words. */
export const riseOf = (face, line) => { const text = shown(face, line ?? ''); return ACCENTED.test(text.normalize('NFD')) ? Math.max(0, -Math.min(...pathPoints(fontOf(face).draw(text, 0, 0, 100, 0).d).map(([, y]) => y / 100)) - reachOf(face).cap) : 0 }
export const blockOf = (face, lines) => { const { cap, hang } = reachOf(face); return cap + riseOf(face, lines[0]) + (face.caps ? 0.04 : hang) + (lines.length - 1) * face.tall }
const tallOf = (item) => item.size * blockOf(item.face, item.lines)

/** The largest some words can be in a box: one to three lines (their own breaks when they have them). A long title may take up to six, when that makes it clearly larger. */
export function largest(face, text, width, height, most, { long = false } = {}) {
  let best = null
  const own = text.split('\n').filter((line) => line.trim())
  const counts = own.length > 1 ? [0] : long && text.length > 28 ? [1, 2, 3, 4, 5, 6] : [1, 2, 3]
  for (const count of counts) {
    const made = count ? balance(face, text, count) : { lines: own, wide: Math.max(...own.map((line) => widthOf(face, line))) }
    if (!made) continue
    const size = Math.min(width / made.wide, height / blockOf(face, made.lines), most)
    if (!best || size > best.size * (count > 3 ? 1.12 : 1.04)) best = { size, lines: made.lines, wide: made.wide }
  }
  return best
}

const meet = (a, b, gapX = 0, gapY = 0) => a.x < b.x + b.w + gapX && b.x < a.x + a.w + gapX && a.y < b.y + b.h + gapY && b.y < a.y + a.h + gapY

/** Where words with no place go: the headline at the top, the rest together at the foot. A long list (a menu) goes in two columns, cut where a part begins. */
function defaultPlace(word, words, safe, design, align = 'left') {
  // (a part of the page has less room for the headline: a design with a drawing of ours or a photo's place, shapes.mjs)
  const width = 100 - safe.left - safe.right, part = Math.min(1, (100 - safe.top - safe.bottom) / 80), rest = words.filter((w) => w.level !== 'headline')
  const list = rest.length > 10, two = list && design.page.width > design.page.height * 0.6
  // a low, wide page (a banner, a ticket): the headline on the left, everything else beside it, both from the middle of the height
  if (sideBySide(safe, design, words)) return word.level === 'headline' ? { left: safe.left, top: safe.top, width: width * 0.56, height: 100 - safe.top - safe.bottom, align: 'left', on: 'page', beside: 1 } : { left: safe.left + width * 0.62, top: safe.top + rest.indexOf(word) * 8, width: width * 0.38, height: word.level === 'second' ? 16 : 10, align: 'left', on: 'page', beside: 2 }
  if (word.level === 'headline') return { left: safe.left, top: safe.top, width, height: (list ? 24 : 45) * part, align, on: 'page' }
  const cut = two ? columnCut(rest) : rest.length, at = rest.indexOf(word)
  const column = at < cut ? rest.slice(0, cut) : rest.slice(cut)
  const tall = (some) => some.reduce((sum, { level }) => sum + (level === 'second' ? 9 : 5), 0)
  const foot = 100 - safe.bottom, from = Math.max(safe.top + (list ? 26 : 48) * part, foot - Math.max(tall(rest.slice(0, cut)), tall(rest.slice(cut))))
  const top = from + (tall(column.slice(0, column.indexOf(word))) + (word.level === 'second' && word !== column[0] ? 3 : 0)) * Math.min(1, (foot - from) / Math.max(tall(rest.slice(0, cut)), tall(rest.slice(cut))))
  const wide = two ? width / 2 - 2 : width
  return { left: safe.left + (at < cut ? 0 : width - wide), top, width: wide, height: word.level === 'second' ? 8 : 4, align, on: 'page', ...(two && { column: true }) }
}
/** Whether the room for the words is so low and wide that they stand side by side. */
const sideBySide = (safe, design, words) => words.length > 1 && words.length < 8 && ((100 - safe.left - safe.right) * design.page.width) / ((100 - safe.top - safe.bottom) * design.page.height) > 2.3
/** Where a list is cut in two: nearest its middle, before a heading when there is one near. */
function columnCut(rest) {
  const middle = rest.length / 2, off = (i) => Math.abs(i - middle)
  const heads = rest.map(({ level }, i) => (level === 'second' && i ? i : -1)).filter((i) => i > 0 && off(i) <= rest.length * 0.25).sort((a, b) => off(a) - off(b))
  return heads[0] ?? Math.ceil(middle)
}

/**
 * The words of one idea, set. change: what repairs asked for: { sizes: { headline, second, small }, moves: { [n]: { x, y } }
 * (px), places: {} }. → { items: [{ n, level, text, lines, size, face, align, color, on, ink: { x, y, w, h } }], safe, plain, least }
 * or null when the words cannot fit the page at a size that can be read. least: the smallest size held to (measure.mjs).
 */
export function setWords(idea, words, design, change = {}) {
  const ways = alike(words), { least } = smallest(design), afar = fromAfar(design) ? Math.max(least, AFAR) : least
  // a page with a name is laid out as that page (compose.mjs); words it can't hold are set as one column, as below
  if (idea.layout) for (const floor of new Set([afar, least])) { const set = arranged(idea, words, design, change, floor); if (set) return { ...set, least: floor } }
  // (a page nobody could fill at 14 points is still a page: then as small as can be read in the hand)
  for (const floor of new Set([afar, least])) {
    const passes = floor === least || words.length <= LONG_LIST ? [[], [{}, { ratio: 1.7 }], [{ ratio: 1.2, hard: true }]] : [[]]
    for (const plainer of passes) for (const each of ways) {
      const set = setAt(idea, each, design, change, floor, plainer)
      if (set) return { ...fill(set, idea, change, { floor, design }), least: floor }
    }
  }
  return null
}
function setAt(idea, words, design, change, floor, plainer) {
  const attempt = (idea, words, design, change, more) => attemptAt(idea, words, design, change, { ...more, floor })
  let own = plainer.length ? null : attempt(idea, words, design, change)
  // type alone, or beside a drawing of ours or a photo's place, with room to spare: the small words are larger. The headline keeps
  // its size, or most of it where the words have only a part of the page
  if (own && (idea.zone || idea.move === 'type') && change.sizes?.small === undefined) {
    const head = own.items.find((item) => item.level === 'headline'), small = (set) => Math.min(...set.items.map((item) => item.size))
    for (const grow of [1.45, 1.3, 1.15]) {
      const more = words.length > 1 && attempt(idea, words, design, { ...change, sizes: { ...change.sizes, small: grow } }), now = more && more.items.find((item) => item.level === 'headline').size
      if (more && small(more) > small(own) * 1.08 && small(more) * (idea.zone ? 3.1 : 3.8) < now && now > head.size * (idea.zone ? 0.8 : 0.94)) { own = more; break }
    }
  }
  if (own) {
    // a list that had to be set small in one column is set in two, when that makes it clearly larger
    const size = (set) => Math.min(...set.items.map((item) => item.size))
    const two = words.length > LONG_LIST && size(own) < smallest(design).made * 0.9 && attempt({ ...idea, places: new Map() }, words, design, { ...change, moves: {} })
    return two && size(two) > size(own) * 1.12 ? { ...two, plain: true } : own
  }
  // its places leave no room: the same idea with the words where they always fit. Then with a headline nearer the others in
  // size, and last with a long address broken: two long names on a small card are still an invitation
  for (const more of plainer) {
    const plain = attempt({ ...idea, places: new Map() }, words, design, { ...change, moves: {} }, more)
    if (plain) return { ...plain, plain: true }
  }
  return null
}

/**
 * Lines of one kind are one size (`kind`, words.mjs: "Biscuit", "orange tabby" and "white front paws" say what the cat is): all of
 * a kind take the level most of them have, the larger one when it is even. The headline is a kind of its own.
 * And a few lines that would all be small are not: there is nothing on the page they have to be smaller than.
 * When, where, for how much and how to reach somebody is what a page is for: never the smaller level beside a line that only says
 * who or what. They go up to it, and where that leaves no room, or would make a long page all large, the others come down.
 * → the ways to try, the best first.
 */
function alike(words) {
  const kinds = new Map()
  for (const { kind, level } of words) if (kind && level !== 'headline') kinds.set(kind, [...(kinds.get(kind) ?? []), level])
  const set = words.map((word) => { const all = word.level !== 'headline' && word.kind ? kinds.get(word.kind) : null; return all?.length > 1 ? { ...word, level: all.filter((level) => level === 'second').length * 2 >= all.length ? 'second' : 'small' } : word })
  const others = set.filter(({ level }) => level !== 'headline'), of = (some, level) => set.map((word) => (some.includes(word) ? { ...word, level } : word))
  if (others.length <= 5 && !others.some(({ level }) => level === 'second')) return [of(others, 'second')]
  const low = others.filter((word) => isTold(word) && word.level !== 'second'), over = others.filter((word) => isPlain(word) && word.level === 'second')
  return !low.length || !over.length ? [set] : [...(others.length <= 8 ? [of(low, 'second')] : []), of(over, 'small')]
}
/** A line somebody acts on (when, where, a price, a number to call), and one that says who or what. A heading over a list is neither. */
const isTold = ({ kind }) => kind === 'fact' || kind === 'item', isPlain = ({ kind }) => ['about', 'from', 'ours'].includes(kind)

/** A web or mail address wider than the page, broken where one is read: before its @, a dot or a slash. */
export const broken = (face, text, most) => text.split(/([^\S\n]+|\n)/).map((part) => {
  if (!part.trim() || widthOf(face, part) <= most) return part
  const lines = []
  for (const piece of part.split(/(?=[@./_-])/)) {
    if (lines.length && widthOf(face, lines.at(-1) + piece) <= most) lines[lines.length - 1] += piece
    else lines.push(piece)
  }
  return lines.join('\n')
}).join('')

function attemptAt(idea, words, design, { sizes = {}, moves = {} } = {}, { ratio = LEAST_RATIO, hard = false, floor } = {}) {
  const { width: W, height: H } = design.page
  const part = idea.zone ?? safeOf(design)
  const safe = { x: (part.left / 100) * W, y: (part.top / 100) * H, r: W - (part.right / 100) * W, b: H - (part.bottom / 100) * H }
  const pair = pairOf(idea.pair)
  const { made } = smallest(design), least = floor
  const room = safe.r - safe.x
  const one = words.length === 1
  const items = words.map((word) => {
    const place = idea.places.get(word.n) ?? defaultPlace(word, words, part, design, idea.align)
    const w = clamp((place.width / 100) * W, W * 0.12, room)
    const x = clamp((place.left / 100) * W, safe.x, safe.r - w)
    const face = word.level === 'headline' ? pair.head : pair.body
    return { ...word, ...(hard && { text: broken(face, word.text, room / (least * 1.05)) }), face, align: place.align, on: place.on, column: place.column, beside: place.beside, box: { x, y: clamp((place.top / 100) * H, safe.y, safe.b), w, h: (place.height / 100) * H } }
  })
  const head = items.find((item) => item.level === 'headline')
  const others = items.filter((item) => item !== head)
  // type alone: the headline is the picture, so it has the page's whole width and about half its height
  const alone = idea.move === 'type'
  if (alone && !head.beside) head.box = { ...head.box, x: safe.x, w: room, h: Math.max(head.box.h, (safe.b - safe.y) * (one ? 0.9 : 0.55)) }
  for (let squeeze = 0; squeeze < 34; squeeze += 1) {
    const small = Math.max(least, made * clamp(sizes.small ?? 1, 0.7, 1.8) * 0.97 ** squeeze)
    // the headline: at least 55 hundredths wide unless it is on a thing; wider when that is what makes it large
    const wants = Math.max(small * ratio * 1.05, W * 0.07)
    const most = head.beside ? H * 0.5 * clamp(sizes.headline ?? 1, 0.6, 1.6) * 0.96 ** squeeze : Math.min(H, W * 1.4) * (one || alone ? 0.6 : 0.42) * clamp(sizes.headline ?? 1, 0.6, 1.6) * 0.96 ** squeeze
    const boxes = [
      head.on === 'main' || head.beside ? head.box : { ...head.box, w: Math.max(head.box.w, 0.55 * W) },
      ...(head.beside ? [] : [{ ...head.box, x: safe.x, w: room, h: Math.max(head.box.h, H * 0.34) }]),
    ]
    let big = null
    for (const at of boxes) {
      const tall = Math.max(at.h, H * 0.14) * clamp(sizes.headline ?? 1, 1, 1.6)
      big = largest(head.face, head.text, Math.min(at.w * clamp(sizes.headline ?? 1, 0.6, 1.6), room), Math.min(tall, (safe.b - safe.y) * (one ? 1 : 0.72)), most, { long: true })
      head.at = at
      if (big.size >= wants) break
    }
    if (big.size < small * (one ? 1 : ratio)) continue
    Object.assign(head, big)
    // the second level: one size, large enough to be told from the small words, never near the headline
    const second = others.filter((item) => item.level === 'second')
    const ask = (item) => { const fit = largest(item.face, item.text, item.box.w, Math.max(item.box.h, small * 2.6), big.size / 1.7); return fit.size }
    // a short line stays one line when a little smaller is all it takes ("Back / Wednesday at 9")
    const lines = second.filter((item) => item.on !== 'main' && !item.text.includes('\n') && item.text.length <= 26).map((item) => (item.column || item.beside ? item.box.w : room) / widthOf(item.face, item.text) / 1.01)
    const free = second.length ? clamp(Math.min(...second.map(ask)), small * 1.25, Math.max(small * 1.25, Math.min(small * 2.6 * 0.97 ** squeeze, big.size / 1.7))) * clamp(sizes.second ?? 1, 0.75, 1.5) : 0
    const middle = lines.filter((size) => size >= free * 0.84 && size >= small * 1.15).reduce((all, size) => Math.min(all, size), free)
    const longestOf = (item) => Math.max(...item.text.split(/\s+/).map((word) => widthOf(item.face, word)))
    for (const item of others) {
      item.size = item.level === 'second' ? Math.max(least * 1.1, middle) : small
      const longest = longestOf(item) * item.size
      if (longest > room) { item.size = Math.max(least, (item.size * room) / longest) }
    }
    // (a mail address made smaller to fit its line takes the plain lines down with it)
    const told = Math.min(...others.filter(isTold).map((item) => item.size))
    for (const item of others) if (isPlain(item) && item.size > told) item.size = told
    // how to answer: the largest line but the headline, on one line where it has one
    const top = Math.max(0, ...others.map((item) => item.size))
    for (const item of others.filter(({ answer }) => answer)) {
      const wide = item.column || item.beside || !(alone || idea.zone) ? item.box.w : room
      const line = wide / widthOf(item.face, item.text.replace(/\n/g, ' ')) / 1.02, wants = Math.min(top * 1.4, big.size / 1.35)
      item.size = Math.max(top, line > top * 1.08 ? Math.min(wants, line) : Math.min(wants, room / longestOf(item)))
      if (line >= item.size) item.whole = true
      // a long address already as wide as the page: the lines beside it are smaller instead
      for (const other of others) if (!other.answer && other.size * 1.15 > item.size) other.size = Math.max(least, item.size / 1.15)
    }
    for (const item of others) {
      const longest = longestOf(item) * item.size
      // a narrow place for a long line widens until it takes at most three
      const need = (widthOf(item.face, item.text.replace(/\n/g, ' ')) * item.size) / (item.level === 'second' ? 2.6 : 3.4)
      // a short fact ("8 am to 2 pm") stays on one line where there is room beside its place, whatever width it was given
      const whole = widthOf(item.face, item.text.replace(/\n/g, ' ')) * item.size * 1.01
      const short = item.whole ? whole > item.box.w : item.on !== 'main' && !item.column && !item.text.includes('\n') && whole > item.box.w && whole <= room * 0.45 && !others.some((other) => other !== item && meet(widened(item, whole, safe), other.box) && !meet(item.box, other.box))
      item.at = widened(item, item.column && longest <= item.box.w ? item.box.w : Math.min(room, Math.max(item.box.w, longest * 1.02, need, short ? whole : 0)), safe)
      Object.assign(item, wrap(item.face, item.text, item.size, item.at.w))
    }
    for (const item of items) {
      const w = item.wide * item.size
      const from = clamp(item.at.x, safe.x, safe.r - item.at.w)
      const x = item.align === 'center' ? from + (item.at.w - w) / 2 : item.align === 'right' ? from + item.at.w - w : from
      const move = moves[item.n] ?? { x: 0, y: 0 }
      item.ink = { x: clamp(x + move.x, safe.x, safe.r - w), y: item.box.y + move.y, w, h: tallOf(item) }
    }
    snap(items, W)
    if (spread(items, safe, small)) { middled(items, safe); return { items: items.map(({ box: _box, at: _at, wide: _wide, column: _column, beside: _beside, whole: _whole, ...item }) => ({ ...item, size: round(item.size), rise: riseOf(item.face, item.lines[0]), color: null })), safe, plain: false } }
  }
  return null
}

/** Words side by side stand each at the middle of the height, the facts in one block. */
function middled(items, safe) {
  for (const side of [1, 2]) {
    const some = items.filter((item) => item.beside === side)
    if (!some.length) continue
    const top = Math.min(...some.map(({ ink }) => ink.y)), foot = Math.max(...some.map(({ ink }) => ink.y + ink.h)), by = safe.y + (safe.b - safe.y - (foot - top)) / 2 - top
    for (const { ink } of some) ink.y += by
  }
}

/** A piece's place made wider from the side it is set from: words on the right stay on the right. */
const widened = ({ box, align }, w, safe) => ({ ...box, w, x: clamp(box.x - Math.max(0, w - box.w) * ({ center: 0.5, right: 1 }[align] ?? 0), safe.x, Math.max(safe.x, safe.r - w)) })

/** Left edges (and right ones, and middles) that are nearly in line are put in line, on the headline's when it is one. */
function snap(items, W) {
  for (const [align, edge] of [['left', (i) => i.x], ['right', (i) => i.x + i.w], ['center', (i) => i.x + i.w / 2]]) {
    const row = items.filter((item) => item.align === align).sort((a, b) => (a.level === 'headline' ? -1 : b.level === 'headline' ? 1 : b.size - a.size))
    const lines = []
    for (const item of row) {
      const at = edge(item.ink)
      const near = lines.find((line) => Math.abs(line - at) < W * 0.07)
      if (near === undefined) lines.push(at)
      else item.ink.x += near - at
    }
  }
}

/** Pushes pieces apart, down and then back up from the foot of the page. False when they don't all fit. */
function spread(items, safe, small) {
  // the first of a part ("Mains") stands further from what is above it than from its own list
  const gap = (a, b) => { const [over, under] = a.ink.y < b.ink.y ? [a, b] : [b, a]; return Math.max(small * 0.55, Math.min(a.size, b.size) * (a.level === b.level ? 0.55 : over.level === 'small' && under.level === 'second' ? 1.2 : 0.7)) }
  // (in the order they are read when they were put at one height)
  const row = [...items].sort((a, b) => a.ink.y - b.ink.y || (b.level === 'headline') - (a.level === 'headline') || a.n - b.n)
  for (const [i, item] of row.entries()) {
    item.ink.y = Math.max(item.ink.y, safe.y)
    for (let again = true, turns = 0; again && turns < 40; turns += 1) {
      again = false
      for (const other of row.slice(0, i)) if (meet(item.ink, other.ink, small * 0.6, gap(item, other) - 0.01)) { item.ink.y = other.ink.y + other.ink.h + gap(item, other); again = true }
    }
  }
  const up = [...row].sort((a, b) => b.ink.y + b.ink.h - (a.ink.y + a.ink.h))
  for (const [i, item] of up.entries()) {
    item.ink.y = Math.min(item.ink.y, safe.b - item.ink.h)
    for (let again = true, turns = 0; again && turns < 40; turns += 1) {
      again = false
      for (const other of up.slice(0, i)) if (meet(item.ink, other.ink, small * 0.6, gap(item, other) - 0.01)) { item.ink.y = other.ink.y - item.ink.h - gap(item, other); again = true }
    }
    if (item.ink.y < safe.y - 0.5) return false
  }
  return !row.some((a, i) => row.slice(0, i).some((b) => meet(a.ink, b.ink))) && row.every((item) => item.ink.x >= safe.x - 1 && item.ink.x + item.ink.w <= safe.r + 1)
}

/**
 * The colors in use, with the words made readable: only how light a color is changes, never its hue and never one the
 * person gave (`fixed`). Words on the thing in the picture read against that thing.
 */
export function paint(set, idea, change = {}) {
  if (set.layout) return painted(set, change)
  const colors = { ...idea.colors }
  const fixed = idea.fixed ?? new Set()
  const against = (color, behind, least) => readable(color, behind, least) ?? (contrast('#ffffff', behind) > contrast('#111111', behind) ? '#ffffff' : '#111111')
  const least = 4.6
  if (contrast(colors.words, colors.page) < least) {
    if (!fixed.has('words')) colors.words = against(colors.words, colors.page, least)
    else if (!fixed.has('page')) colors.page = against(colors.page, colors.words, least)
    else if (contrast(colors.words, colors.page) < 3) colors.words = against(colors.words, colors.page, least) // both theirs, and unreadable: a shade of it
  }
  // a drawing in nearly the page's own color can't be seen: another of the design's colors, or a deeper one
  const near = (hex) => distance(hex, colors.page) < 60 && contrast(hex, colors.page) < 1.35
  if (idea.move !== 'type' && near(colors.main)) {
    const other = ['second', 'loud'].map((slot) => colors[slot]).find((hex) => hex && !near(hex) && distance(hex, colors.words) > 40)
    const was = fixed.has('main') && !fixed.has('page') ? 'page' : 'main'
    if (was === 'page') colors.page = against(colors.page, colors.main, 1.8)
    else colors.main = other ?? against(colors.main, colors.page, 1.8)
    if (was === 'page' && contrast(colors.words, colors.page) < least && !fixed.has('words')) colors.words = against(colors.words, colors.page, least)
  }
  const items = set.items.map((item) => {
    // (a drawing made faint behind the words is nearly the page's color)
    const behind = item.on === 'main' && idea.move !== 'type' && !change.art?.faint ? colors.main : colors.page
    const slot = change.wordColors?.[item.n] ?? 'words'
    const wanted = colors[slot] ?? colors.words
    const need = item.level === 'headline' ? 3 : least
    let color = change.hexes?.[item.n] ?? wanted // hexes: measured on the picture itself (look.mjs readOn)
    if (change.hexes?.[item.n]) return { ...item, color }
    if (contrast(color, behind) < need) color = slot !== 'words' || behind !== colors.page ? (contrast(colors.page, behind) >= need ? colors.page : against(wanted, behind, need)) : colors.words
    return { ...item, color }
  })
  // type alone has one place for the loud color: a single short second piece, when it reads and is not the words' own. The first one
  // when it is a name, a date, a price or a place; else the price or the date; else none ("2 bedrooms" is not what to look at first)
  if (idea.move === 'type' && !change.wordColors) {
    // (or all of them, when they head the parts of a list)
    const seconds = items.filter((item) => item.level === 'second' && item.text.length < 60)
    const heads = seconds.length > 1 && seconds.length * 2 < items.length ? seconds : [!seconds[0]?.kind || seconds[0].kind === 'heading' || seconds[0].tells ? seconds[0] : ['price', 'date'].map((tells) => items.find((item) => item.tells === tells && item.text.length < 60)).find(Boolean)].filter(Boolean)
    for (const one of heads) if (contrast(colors.loud, colors.page) >= 4.5 && distance(colors.loud, colors.words) > 60) one.color = colors.loud
  }
  return { ...set, items, colors }
}

/** The same for a page with a name: every line reads on the color it stands on, and no two colors quarrel (color.mjs). */
function painted(set, change) {
  const { colors } = set, large = Math.max(...set.items.map(({ size }) => size)) * 0.45
  const items = set.items.map(({ tone, behind = 'page', ...item }) => {
    if (change.hexes?.[item.n]) return { ...item, color: change.hexes[item.n], tone }
    const back = colors[behind], slot = change.wordColors?.[item.n] ?? tone, need = item.level === 'headline' || item.size >= large ? 3.6 : 4.7
    return { ...item, tone, behind, color: inkOn(back, [colors[slot], ...(behind === 'page' ? [colors.words] : [colors.page, colors.words, '#fff8ea', '#1b1a1f'])].filter(Boolean), need) }
  })
  return { ...set, items, colors }
}

const WORDS_SHAPE = Object.freeze({ name: 'words', d: 'M0 0H100V100H0Z', fillRule: 'nonzero' })
const ROLE = { headline: 'title', second: 'subtitle', small: 'body' }

/** One piece of words as a note: see-through, an outline of its own (the canvas never grows it, and shrinks longer words to fit). */
export function wordNote(item, id, more = {}, page = null) {
  const { face, size, lines, ink } = item
  const text = lines.join('\n')
  // the canvas keeps 4 hundredths clear of each side, and 5 and 7 px more
  const w = Math.ceil((ink.w + 22) / 0.92)
  let h = Math.ceil((lines.length * size * face.tall + 20) / 0.92)
  const at = { left: 'left', center: 'middle', right: 'right' }[item.align]
  const x = item.align === 'left' ? ink.x - 0.04 * w - 5 : item.align === 'right' ? ink.x + ink.w - 0.96 * w + 5 : ink.x + ink.w / 2 - w / 2
  // Set from the middle: the canvas lays a page's words in line boxes and a free note's on their baseline, and only from the
  // middle do the two agree. From the bottom a kept design's words jumped up, a big headline off its page.
  const lay = () => layoutNote({ text, w, h, shape: 'custom', textBox: [0.04, 0.04, 0.92, 0.92], fontFamily: face.family, weight: face.weight, fontSize: size, lineHeight: face.tall, letterSpacing: face.spacing, alignX: at, alignY: 'middle', textTransform: face.caps ? 'uppercase' : 'none' }, (_, weight) => noteFont({ family: face.family, weight: weight ?? face.weight }))
  // a face whose letters reach past its line (Anton) needs a taller note, or the canvas draws the words smaller
  let laid = lay()
  for (let step = 0; step < 6 && laid?.shrink; step += 1) { h = Math.ceil(h / laid.shrink.scale + 4); laid = lay() }
  const first = laid?.lines[0]?.y ?? size
  // The box is as tall as the face reaches, which is past its capitals: near an edge it is kept on the page, and the words
  // where they were, so nothing sticks out of a picture of the page.
  const top = ink.y + (riseOf(face, lines[0]) + reachOf(face).cap) * size - first
  // (a box longer than a small page, 484 px on an invitation of 480, sticks out as little on both sides)
  const inside = (at, long, most) => (!page ? at : long <= most ? clamp(at, 0, most - long) : clamp(at, most - long, 0))
  const [left, over] = [inside(x, w, page?.width), inside(top, h, page?.height)]
  const nudge = { x: round(x - left), y: round(top - over) }
  return {
    kind: 'add_nodes', count: 1, ids: [id], shape: WORDS_SHAPE, text, x: round(left), y: round(over), width: w, height: h,
    style: {
      backgroundColor: 'transparent', borderWidth: 0, foregroundColor: item.color, fontFamily: face.family, fontSize: size, fontWeight: face.weight, lineHeight: face.tall,
      textXAlign: at, textYAlign: 'middle', ...((nudge.x || nudge.y) && { textOffset: nudge }), role: ROLE[item.level], ...(face.spacing && { letterSpacing: face.spacing }), ...(face.caps && { textTransform: 'uppercase' }), ...more,
    },
  }
}
