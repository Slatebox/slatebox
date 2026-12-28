// Where one more line of words has room on a page, in the page's own column: under its last line, with the lines after it moved down,
// the lines above moved up or all of them set a little closer, and never on other words, on a picture or at the page's edge. Pure.
//
//   lineOn(page, text, { by, side })  → { box, size, like, moves: [[note, { y, x?, width?, height?, fontSize? }]] } or null: no room
//   overlaps(page)                    → how many of its words stand on other words or off the page
import { contrast } from '../note-style.mjs'
import { UNKNOWN, linesThrough, paintsAt } from './behind.mjs'
import { boxOf, isLogo, kindOf, sizesOf, spoken, wordsOf } from './pages.mjs'

const round = (n, places = 1) => Math.round(n * 10 ** places) / 10 ** places
// a letter's width by its kind, as a share of the size, and how much wider or narrower a face is than most
const WIDTHS = [[/[ilj.,:;'’|!1tfr\s()-]/u, 0.34], [/[mwMW@]/u, 0.88], [/&/u, 0.75], [/[\d$€£+=#]/u, 0.64], [/\p{Lu}/u, 0.66]]
const FACES = { Anton: 0.71, 'Space Grotesk': 0.99, 'PT Sans': 0.9, 'Courier Prime': 1.16, Caveat: 0.74, 'Archivo Black': 1.2, 'Bebas Neue': 0.76, 'League Gothic': 0.68, Oswald: 0.86 }
const widths = new Map()
const widthOf = (letter) => { let wide = widths.get(letter); if (wide === undefined) { wide = WIDTHS.find(([kind]) => kind.test(letter))?.[1] ?? 0.56; if (widths.size > 4000) widths.clear(); widths.set(letter, wide) } return wide }
const saidIn = (o, line) => (o.textTransform === 'uppercase' ? line.toUpperCase() : line)
const sumOf = (said, from = 0) => { let sum = from; for (const letter of said) sum += widthOf(letter); return sum }
const spanOf = (o, sum, length) => (sum * (FACES[o.fontFamily] ?? 1) * (Number(o.fontWeight) >= 600 ? 1.06 : 1) + (Number(o.letterSpacing) || 0) * length) * (Number(o.fontSize) || 14)
const wideOf = (o, line) => { const said = saidIn(o, line); return spanOf(o, sumOf(said), said.length) }
const widest = (o, rows) => rows.reduce((most, row) => Math.max(most, wideOf(o, row)), -Infinity)
const turned = (o) => Boolean(o.rotate?.rotationAngle || o.rotationAngle)
const filled = (o) => !['', 'transparent', 'none'].includes(String(o.backgroundColor ?? '').toLowerCase())
/** The lines words take in a width. (Widths are near, not exact: words that nearly fit do.) */
const linesOf = (o, width) => laidOf(o, width).rows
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
const highOf = (o) => (Number(o.fontSize) || 14) * (Number(o.lineHeight) || 1.3)
/** Where the letters of a piece are. */
export function inkOf(o, box = boxOf(o)) {
  if (turned(o) || filled(o)) return box
  const inset = Number(o.textBox?.x) || 0, room = box.width * (1 - 2 * inset) - 14, { rows, wide } = laidOf(o, Math.max(room, 1)), size = Number(o.fontSize) || 14
  const width = Math.min(box.width, wide)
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
 * lines were broken by hand (never under `least`), else in more lines. Null: a plain box.
 */
export function setterOf(o) {
  if (turned(o) || filled(o) || !(Number(o.fontSize) > 0)) return null
  // (words with an outline of their own, a design made here, keep a share of their box clear on each side)
  const across = 1 - 2 * (Number(o.textBox?.x) || 0), down = Number(o.textBox?.h) || 1
  const box = boxOf(o), size = Number(o.fontSize), room = Math.max(box.width * across - 14, 1), { rows: were, wide: most } = laidOf(o, room), wide = most * 1.03
  return (asked, most = Infinity, least = 0) => {
    const fits = most / wide, narrow = asked > fits, whole = String(o.text).includes('\n')
    let scale = narrow && (whole || fits > asked * 0.72) ? Math.max(least, Math.min(asked, fits)) : asked
    // (one line more than there were, no tower of single words)
    while (narrow && !whole && scale > least && linesOf({ ...o, fontSize: size * scale }, most * 0.92).length > were.length + 1) scale = Math.max(least, scale * 0.93)
    // (the room a note keeps around its words is the same in every size: only the rest of it grows)
    const next = { ...o, fontSize: size * scale, ...(o.textOffset && { textOffset: { x: (Number(o.textOffset.x) || 0) * scale, y: (Number(o.textOffset.y) || 0) * scale } }) }
    const again = scale > fits * 1.001 && !whole, width = (again ? most + 14 : room * scale + 14) / across, rows = again ? linesOf(next, most * 0.92).length : were.length
    const height = (Math.max(1, box.height * down - 10) * scale + 10 + Math.max(0, rows - were.length) * highOf(next)) / down, ink = inkOf(next, { x: 0, y: 0, width, height })
    return { scale, width: ink.width, height: ink.height, at: (x, y) => ({ x: x - ink.x, y: y - ink.y, width, height }) }
  }
}
const meets = (a, b, pad = 0) => a.x < b.x + b.width + pad && b.x < a.x + a.width + pad && a.y < b.y + b.height + pad && b.y < a.y + a.height + pad
const across = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width

/** What words keep clear of at the edges of a page: a story keeps clear of what a phone draws over it, too. */
export function safeOf(page) {
  const { box, options, size } = page, m = Math.max(Math.min(box.width, box.height) * 0.045, (Number(options.page?.margin) || 0) * ({ in: 96, mm: 96 / 25.4 }[size?.unit] ?? 1)), tall = options.page?.safe === 'story' || (page.size.unit === 'px' && page.size.h / page.size.w > 1.7)
  return { x: box.x + m, y: box.y + (tall ? box.height * 0.13 : m), right: box.x + box.width - m, bottom: box.y + box.height * (tall ? 0.82 : 1) - (tall ? 0 : m) }
}
const SPOTS = [0.02, 0.18, 0.34, 0.5, 0.66, 0.82, 0.98].flatMap((x) => [0.05, 0.275, 0.5, 0.725, 0.95].map((y) => [x, y]))
/** The colors behind a box, from the page and its drawings, or null where that cannot be known (a photo, a line drawn there). */
function behind(page, box) {
  let seen = SPOTS.map(() => page.options.backgroundColor)
  if (page.options.fillGradient) seen = SPOTS.map(() => page.options.fillGradient.stops?.[0]?.color ?? page.options.backgroundColor)
  for (const o of page.parts) {
    const b = boxOf(o), kind = kindOf(o)
    if (!meets(b, box)) continue
    if (kind === 'photo' || (kind === 'note' && !filled(o) && o.fillGradient)) return null
    if (kind === 'note' && filled(o) || kind === 'words' && filled(o)) { seen = seen.map((was, i) => { const [x, y] = [box.x + SPOTS[i][0] * box.width, box.y + SPOTS[i][1] * box.height]; return x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height ? o.backgroundColor : was }); continue }
    if (kind !== 'drawing') continue
    const spots = SPOTS.map(([x, y]) => [(box.x + x * box.width - b.x) / b.width, (box.y + y * box.height - b.y) / b.height])
    const paints = turned(o) ? null : paintsAt({ svg: o.svgContent, fit: o.artwork?.fit, align: o.artwork?.align }, b, spots)
    if (!paints) return null
    // (a line drawn there runs through the words)
    if (linesThrough({ svg: o.svgContent, fit: o.artwork?.fit, align: o.artwork?.align }, b, { ...box, x: box.x - b.x, y: box.y - b.y }) !== false) return null
    for (const [i, paint] of paints.entries()) {
      const [x, y] = spots[i]
      if (x < 0 || x > 1 || y < 0 || y > 1 || !paint) continue
      if (paint === UNKNOWN) return null
      seen[i] = (paint.name && o.artwork?.tokens?.[paint.name]) ?? paint.hex
    }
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

/**
 * Where a logo has room on a page: a corner first, then anywhere, on one plain color and clear of every word and drawing, larger before
 * smaller. shape: its width by its height. → { x, y, width, height }, or null
 */
export function logoBox(page, shape = 1) {
  const safe = safeOf(page), { box: paper } = page, words = page.parts.filter((o) => wordsOf(o)).map((o) => inkOf(o)), pad = Math.min(paper.width, paper.height) * 0.025
  for (const share of [0.3, 0.24, 0.18, 0.13]) {
    const scale = Math.min(paper.width * share, paper.height * share * 0.6 * shape), width = scale, height = scale / shape
    const right = safe.right - width, low = safe.bottom - height, xs = [right, safe.x, ...[0.75, 0.5, 0.25].map((k) => safe.x + (right - safe.x) * k)], ys = [safe.y, low, ...[0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875].map((k) => safe.y + (low - safe.y) * k)]
    if (right < safe.x || low < safe.y) continue
    for (const y of ys) for (const x of xs) {
      const spot = { x, y, width, height }, ground = behind(page, { x: x - pad, y: y - pad, width: width + pad * 2, height: height + pad * 2 })
      if (ground && new Set(ground).size === 1 && !words.some((b) => meets(b, spot, pad))) return { x: round(x), y: round(y), width: round(width), height: round(height) }
    }
  }
  return null
}
const named = (pages) => { const names = [...new Set(pages.map(({ name }) => spoken(name)))]; return names.length > 1 ? `${names.slice(0, -1).join(', the ')} and the ${names.at(-1)}` : names[0] }
// (the back of a card is as large as its front, and no other size of it)
const without = (pages, page) => sizesOf(pages, page).filter((mate) => !mate.parts.some(isLogo) && !(Math.abs(mate.box.width - page.box.width) < 1 && Math.abs(mate.box.height - page.box.height) < 1))
/** " and on the story and the A4 too": the other sizes a logo goes on with this page, or nothing. */
export const logoAlso = (pages, page) => { const more = page ? without(pages, page) : []; return more.length ? `, and on the ${named(more)} too` : '' }
/**
 * A chosen logo on a page of a design and on its other sizes, each where that one has room: { places, bad, say }. places: one photosPlan's
 * for each, this page's first; beside(box) → where it stands when this page has no room at all. bad: a page is without it, which say names.
 */
export function logosOn(pages, id, photo, beside) {
  const page = pages.find((one) => one.id === id)
  if (!page) return null
  const all = [page, ...without(pages, page)].map((one) => [one, logoPlaces(one, photo)]), full = all.filter(([, place]) => !place).map(([one]) => one), on = all.filter(([, place]) => place)
  const shape = photo.width / photo.height || 1, width = round(Math.min(page.box.width * 0.3, page.box.height * 0.2 * shape)), height = round(width / shape), stands = !full.includes(page)
  const lacks = full.filter((one) => one !== page), told = [
    on.length ? `Your logo is on the ${named(on.map(([one]) => one))}.` : '',
    stands ? '' : `There is no room for your logo on the ${named([page])}, so it stands beside it. Take something out or make some words smaller, then drag it on.`,
    lacks.length ? `There is no room for it on the ${named(lacks)}, so ${lacks.length > 1 ? 'they are' : 'that one is'} without it.` : '',
  ]
  return { places: [...(stands ? [] : [{ boxes: [{ ...beside({ width, height }, page), width, height }], into: [], page: null, words: [] }]), ...on.map(([, place]) => place)], bad: full.length > 0, say: told.filter(Boolean).join(' ') }
}
/** The same as places for a chosen file (photos/photos.mjs photosPlan): on that page, over no words. */
export function logoPlaces(page, { width, height }) {
  const box = logoBox(page, width / height || 1)
  return box && { boxes: [box], into: [], page: page.id, words: [], part: 'Logo' }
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

/** What is said when other lines gave way. */
export const roomSaid = (smaller) => (smaller ? ' I set the other lines a little smaller and closer to make room.' : ' I moved the other lines a little to make room.')
/** Where the line goes: with clear air about every line first, then as near a picture as words can still be read. */
export const lineOn = (page, text, how = {}) => (how.by ? null : inBand(page, text)) ?? setIn(page, text, how, 0.8) ?? setIn(page, text, how, 0.25)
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
function setIn(page, text, { by = lastLine(page), side = 'under', sizes = alone(page, by) ? [0.42, 0.36, 0.3] : [1, 0.93, 0.86] }, air) {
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
  if (at >= 0 && block.every((o) => !o.isLocked)) for (const s of [0.94, 0.88, 0.82]) {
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
