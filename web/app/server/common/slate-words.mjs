// The words of a slate's picture on the server, for its PDF: where slate-export-svg.mjs draws each of them. The server lays
// every line out itself (note-fonts.mjs), so a word's place is known without a browser. Which of them are seen, their order
// and their links are the browser's rules (imports/api/common/design/page-words.mjs).
import { validBox } from '../../imports/api/common/export-layout.mjs'
import { across, around, barsOf, barSteps, crowdedSteps, cutToSheets, inkBox, inkSteps, inkViews, markAddresses, markOwnOver, MOST_WORDS, pastBox, sheetOf, sheetsUnder, sorted, turnSteps, wholeOf, withPieces, wordSteps, wordViews } from '../../imports/api/common/design/page-words.mjs'
import { inColor, lettersOf, mayRunWide } from './letters.mjs'
import { noteFont } from './note-fonts.mjs'
import { FROM_RIGHT, outlinedPieces, seenPieces } from './seen-order.mjs'
import { inTurns } from './turns.mjs'
import { layoutOf, lineGeometry, outlinedWidths, partOf, wholeLine, wordsAlone, writtenIn } from './slate-export-svg.mjs'
import { measure, styleOf, textWidths } from './text-widths.mjs'

// A page is drawn again at most this large to look for its words, smaller the more pages there are (from eight on, half), so a
// long file does not take a third longer for them.
const LARGEST = 1600
const largestOf = (pages) => LARGEST / Math.min(2, Math.sqrt(Math.max(1, pages / 2)))

/** Where the letters of a word stand in it, as shares of its width from the left: what is read from the right begins there. */
function lettersIn(word, widthOf, right) {
  const letters = lettersOf(word).map((text) => ({ text, wide: widthOf(text) })), all = letters.reduce((sum, { wide }) => sum + wide, 0) || 1
  let pen = 0
  return letters.map(({ text, wide }) => { const from = pen / all; pen += wide; const to = pen / all; return right ? { text, from: 1 - to, to: 1 - from } : { text, from, to } })
}

// Letters no bundled font holds are drawn by the server's own fonts, and only measuring says how wide those come out (text-widths.mjs):
// all but Chinese and Japanese ones, which are as wide as they are tall in every font.
const SQUARE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\u3000-\u303f\u30fb\u30fc\uff01-\uff60]/u
const guessed = (letters) => letters.some((letter) => letter.trim() && !inColor(letter) && !SQUARE.test(letter))
// Alphabets whose letters stand beside one another, each as wide in a word as alone. In the others (Arabic, Hindi, Burmese …) a word is one piece.
const APART = /^[\p{Script=Hebrew}\p{Script=Thai}\p{Script=Lao}\p{Script=Hangul}\p{Script=Armenian}\p{Script=Georgian}\p{Script=Ethiopic}\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Common}\p{Script=Inherited}]+$/u
const wordsIn = (text) => text.replaceAll('\u200f', '').split(/( )/).filter(Boolean)
const known = (value) => value !== null && value !== undefined

/**
 * A text the renderer sets by its own fonts, as it sets it (set-text.mjs): { parts: [{ text, x, width, letters | one }], left, right }, from the left, or
 * null while a width in it is not known. x: where its `anchor` stands; room: how wide it may be; em(text): how wide in sizes, with what lies between its letters; past(text): how far its ink reaches past that; plain(text): how wide with nothing between its
 * letters, for a line the server takes apart itself: it steps from piece to piece by that and one gap a character, though the renderer gives a sign written with several only one; one: only the whole word's place is known.
 */
function setBy(text, { anchor, x, size, spacing, room, em, past = () => null, plain = null, late = false, pieces = seenPieces(text) }) {
  if (!pieces) return null // (an order nothing here knows)
  const long = (one) => { const wide = em(one); return known(wide) ? wide * size : null }
  const wides = pieces.map(({ emoji, space, text: words }) => long(emoji || words || ' '.repeat(space)))
  if (!wides.every(known)) return null
  const steps = pieces.map(({ text: words }, i) => {
    if (!plain || !words || !spacing) return wides[i]
    const wide = plain(words)
    return known(wide) ? wide * size + spacing * [...words.replaceAll('\u200f', '')].length : null
  })
  if (!steps.every(known) || (late && steps.some((step, i) => Math.abs(step - wides[i]) > 0.02 * size))) return null
  const all = steps.reduce((sum, step) => sum + step, 0), narrow = room && all > room ? room / all : 1
  if (narrow < 1 && late) return null // (so many that the renderer may leave them as wide as they are)
  const from = x - (anchor === 'end' ? all : anchor === 'middle' ? all / 2 : 0), parts = [], on = (at) => x + (at - x) * narrow
  let pen = from, next = from
  for (const [i, { emoji, space, text: words, back, one, set = i }] of pieces.entries()) {
    const wide = wides[i]
    if (set !== (pieces[i - 1]?.set ?? i - 1)) pen = next
    next += steps[i]
    if (emoji || space) { parts.push({ text: emoji ?? ' ', x: pen, width: wide, one: true }); pen += wide; continue }
    const inside = wordsIn(words), single = inside.length === 1, own = inside.map((word) => (word === ' ' ? 0 : single ? wide : long(word)))
    const gap = single ? 0 : (wide - own.reduce((sum, one) => sum + (one ?? 0), 0)) / inside.filter((word) => word === ' ').length
    // (words and spaces that do not come to the line they make stand somewhere else in it)
    if (!own.every(known) || (!single && !(gap > 0.08 * size && gap < 0.7 * size + spacing))) return null
    const run = inside.map((word, n) => {
      if (word === ' ') return { text: ' ', width: gap }
      const letters = APART.test(word) ? lettersOf(word).map((letter) => em(letter)) : [null]
      const true_ = letters.every(known) && Math.abs(letters.reduce((sum, one) => sum + one, 0) * size - own[n]) < 0.02 * Math.abs(own[n]) + 0.04 * size
      return { text: word, width: own[n], past: past(word), ...(true_ && !one ? { letters: () => lettersIn(word, (letter) => em(letter) * size, back) } : { one: true }) }
    })
    for (const part of back ? run.reverse() : run) { parts.push({ ...part, x: pen }); pen += part.width }
  }
  for (const part of parts) { part.x = on(part.x); part.width *= narrow }
  return { parts, left: on(from), right: on(Math.max(pen, next)) }
}
/** Asks for every width setBy needs. */
function askFor(text, style, widths, apart) {
  widths.drawn += text.length
  const pieces = seenPieces(text) ?? [], words = pieces.flatMap(({ text: some }) => (some ? wordsIn(some).filter((word) => word !== ' ') : []))
  for (const { emoji, space, text: some } of pieces) widths.ask(style, emoji || some || ' '.repeat(space))
  if (apart) for (const { text: some } of pieces) if (some) widths.ask({ ...style, spacing: 0 }, some)
  for (const word of words) widths.ask(style, word)
  widths.later.push(() => { for (const word of words) if (APART.test(word)) for (const letter of lettersOf(word)) widths.ask(style, letter) })
}

/**
 * One line's runs: its first letter's left edge at x, its baseline at y. put(x, y): where a point of the note is on the slate. type: what sets its
 * font; whole(): what a line that is all text is set by; widths: textWidths(), or null. A run whose place is not known is `lost`: nothing says whether it is seen.
 */
function runsOf(text, font, { x, y, size, spacing = 0, wide = null, put, k = 1, angle = 0, fill, type, whole, widths, asking = false }) {
  // (a line with words read from the right is set as one, below)
  const parts = text.split(/( )/).filter(Boolean)
  const widthOf = (part) => (part === ' ' ? font.space + spacing : font.long(part, spacing)) * size
  const sums = new Map(parts.map((part) => [part, widthOf(part)]))
  const stretch = wide ? wide / parts.reduce((sum, part) => sum + sums.get(part), 0) : 1
  let pen = x
  let placed = parts.map((part) => {
    // (the letters stand where they are drawn; a word of which that is not known is one piece)
    const all = sums.get(part) / size, at = part === ' ' ? null : font.places(part, spacing), one = { text: part, x: pen, width: sums.get(part) * stretch, past: part === ' ' ? null : pastBox(font.past(part, spacing)), ...(at ? { letters: () => at.map(({ text, from, to }) => ({ text, from: from / all, to: Math.min(1, to / all) })) } : part !== ' ' && { one: true }) }
    pen += one.width
    return one
  })
  const right = FROM_RIGHT.test(text)
  if (right || guessed(font.lacks(text))) {
    const set = font.draw(text, x, y, size, spacing), outlined = right ? outlinedWidths(text, { ...type, spacing }) : null
    const own = { size, spacing: spacing * size, late: (widths?.drawn ?? 0) > MOST_SET }
    const by = (some, how) => {
      const style = styleOf({ ...type, spacing }, some)
      const apart = spacing && (mayRunWide(some) || lettersOf(some).some(inColor))
      if (asking) askFor(some, style, widths, apart)
      return widths && !asking ? setBy(some, { ...own, ...how, room: mayRunWide(some) ? how.room : null, em: (one) => widths.em(style, one), past: (one) => widths.past(style, one), plain: apart ? (one) => widths.em({ ...style, spacing: 0 }, one) : null }) : null
    }
    if (set.whole) {
      const at = outlined ? setBy(text, { ...own, anchor: 'start', x, room: null, pieces: outlinedPieces(text), em: outlined, past: () => (type.italic ? LEANS : NEAR) }) : by(text, whole())
      placed = at ? at.parts : placed.map((run) => ({ ...run, lost: true }))
    } else {
      const gaps = set.missing.filter((gap) => guessed(lettersOf(gap.text))).map((gap) => ({ ...gap, words: gap.text.split(' '), next: 0, at: by(gap.text, { anchor: 'middle', x: gap.x + gap.width / 2, room: gap.width }) }))
      placed = placed.map((run) => {
        const mine = run.text === ' ' ? [] : gaps.filter((gap) => gap.x < run.x + run.width - 0.01 * size && gap.x + gap.width > run.x + 0.01 * size)
        if (!mine.length) return run
        const [gap] = mine, j = gap.next, full = mine.length === 1 && gap.words[j] === run.text
        if (full) gap.next += 1
        if (mine.some(({ at }) => !at)) return { ...run, lost: true }
        if (full) return gap.at.parts.filter((part) => part.text !== ' ')[j] ?? { ...run, lost: true }
        // (a word of letters of both kinds is one piece, as wide as either comes out)
        const left = Math.min(run.x, ...mine.map(({ at }) => at.left)), end = Math.max(run.x + run.width, ...mine.map(({ at }) => at.right))
        return { text: run.text, x: left, width: end - left, past: LEANS, one: true }
      })
      // (a space is what lies between the words beside it)
      for (const [i, run] of placed.entries()) if (run.text === ' ' && i > 0 && i < placed.length - 1) { const from = placed[i - 1].x + placed[i - 1].width; Object.assign(run, { x: from, width: Math.max(0.05 * size, placed[i + 1].x - from) }) }
    }
  }
  return placed.map(({ x: from, width, ...run }) => {
    const at = put(from, y - size)
    // (a sign the font gives no width may still have ink: nobody knows where)
    const thin = !(width > 0) && /[^\p{C}\p{Z}]/u.test(run.text)
    return { ...run, ...(thin && { lost: true }), x: at.x, y: at.y, width: (thin ? 0.05 * size : width) * k, height: size * 1.25 * k, size: size * k, base: size * k, angle, fill, family: type.family }
  }).filter((run) => run.width > 0)
}
// What a word's ink is taken to reach past its box where nobody has asked its letters: upright ones, and ones that lean.
const NEAR = { left: 0.08, right: 0.08, up: 0, down: 0.05 }, LEANS = { left: 0.15, right: 0.25, up: 0.1, down: 0.1 }
// Past this many letters set apart in one picture the renderer may leave a line as wide as it is (set-text.mjs MOST_APART).
const MOST_SET = 40_000

// A note's words lie where they lie on every page of a file that shows it, and it is silent in the same way.
const linesOf = new WeakMap(), quiet = new WeakMap(), barred = new WeakMap(), said = new WeakMap()
const kept = (map, node, make) => { if (!map.has(node)) map.set(node, make(node)); return map.get(node) }
const hushed = (item) => ('label' in item && !('text' in item) ? { ...item, hushed: true } : { ...item, text: '' })

const textOf = (node) => kept(said, node, ({ text }) => text)
/** Whether anything is written on this picture. */
export const hasWords = ({ nodes, lines }) => (nodes ?? []).some((node) => node.textOpacity !== 0 && textOf(node)) || (lines ?? []).some(({ label }) => label)

function noteLines(node, how) {
  const text = textOf(node)
  if (!text || node.textOpacity === 0 || typeof node.drawing === 'string') return []
  const laid = layoutOf(node)
  if (!laid) return []
  const { shrink } = laid, k = shrink?.scale ?? 1, angle = node.rotate || 0
  const turn = (angle * Math.PI) / 180, cos = Math.cos(turn), sin = Math.sin(turn), cx = node.x + node.w / 2, cy = node.y + node.h / 2
  const put = (x, y) => {
    const px = shrink ? node.x + shrink.x + (x - node.x - shrink.x) * k : x, py = shrink ? node.y + shrink.y + (y - node.y - shrink.y) * k : y
    return { x: cx + (px - cx) * cos - (py - cy) * sin, y: cy + (px - cx) * sin + (py - cy) * cos }
  }
  return markOwnOver(markAddresses(laid.lines.map((line) => runsOf(line.text, line.font, { x: node.x + line.x, y: node.y + line.y, size: line.size, spacing: node.letterSpacing || 0, put, k, angle, fill: line.color || node.color || '#000000', ...how,
    type: { family: node.fontFamily, weight: line.weight ?? node.weight ?? (node.bold ? 700 : 400), italic: Boolean(node.italic), around: how.around }, whole: () => wholeLine(node, laid, line) })), text))
}

/** The lines of a picture with a label: [[line, () => its words]]. */
function labelsOf(picture, how) {
  const lines = new Map((picture.lines ?? []).map((line) => [line.id, line]))
  return lineGeometry(picture).filter(({ label, labelAt }) => label && labelAt).map(({ id, label, labelAt, labelSize, labelWidth, routed }) => [lines.get(id), () => kept(linesOf, lines.get(id), () => [runsOf(label, noteFont({ family: 'Roboto' }), { x: labelAt.x - labelWidth / 2, y: routed ? labelAt.y + labelSize * 0.36 : labelAt.y - 4, size: labelSize, wide: labelWidth, put: (x, y) => ({ x, y }), fill: routed ? '#333333' : '#374151', ...how, type: { family: 'Roboto', around: how.around }, whole: () => ({ anchor: 'middle', x: labelAt.x, room: labelWidth }) })])])
}

// Letters every bundled font holds: nothing of these is measured.
const PLAIN = /^[\t\n\r\u0020-\u007e\u00a0-\u00ff\u2010-\u2027\u20ac\u2122]*$/
/** What the words of this picture are placed by: the widths of those no bundled font holds, measured by render (text-widths.mjs). Without a render such words are `lost`. */
export async function wordsPlacedBy(picture, render = null, pause = async () => {}) {
  const how = { around: () => writtenIn(picture), widths: null }
  const notes = (picture.nodes ?? []).filter((node) => textOf(node) && !PLAIN.test(textOf(node))), some = (picture.lines ?? []).some(({ label }) => label && !PLAIN.test(label))
  for (const item of [...notes, ...(some ? picture.lines : [])]) { linesOf.delete(item); barred.delete(item) }
  if (!render || (!notes.length && !some)) return how
  const widths = textWidths(), asking = { ...how, widths, asking: true }
  for (const node of notes) { try { noteLines(node, asking) } catch { /* left out of each page, as pictureWords says */ } await pause() }
  if (some) for (const [line, read] of labelsOf(picture, asking)) { try { read() } catch { /* the same */ } linesOf.delete(line) }
  for (const more of widths.later) more()
  if (widths.asked.size) await measure(widths, render, pause)
  return { ...how, widths }
}

/** Whether a note whose words could not be read may show some on the page, its middle at x, y there: nobody knows where in it they stand. (One that could not be laid out has none in the picture either, which is said by itself.) */
const standsOn = (node, { x, y }, page) => {
  try { if (!layoutOf(node)) return false } catch { return false }
  const reach = Math.hypot(node.w, node.h) / 2
  return across({ x: x - reach, y: y - reach, width: 2 * reach, height: 2 * reach }, page)
}

/** Every word of the picture that reaches into the frame: [{ id, item, lines }], measured from the frame's corner. roll: degrees the slate is turned about the frame's middle (a presentation's camera). One that cannot be read is left out, and `unread` of the list is true. beyond: only the lines beside the frame whose ink may still reach into it. */
export function pictureWords(picture, frame, how = { around: () => writtenIn(picture), widths: null }, roll = 0, beyond = false) {
  const page = { x: 0, y: 0, width: frame.width, height: frame.height }, out = []
  const lean = (roll * Math.PI) / 180, cos = Math.cos(lean), sin = Math.sin(lean), cx = frame.width / 2, cy = frame.height / 2
  const onPage = (run) => {
    const x = run.x - frame.x, y = run.y - frame.y
    return roll ? { ...run, x: cx + (x - cx) * cos - (y - cy) * sin, y: cy + (x - cx) * sin + (y - cy) * cos, angle: run.angle + roll } : { ...run, x, y }
  }
  const add = (id, item, read) => {
    let lines
    try { lines = read() } catch { if (!item.text || standsOn(item, onPage({ x: item.x + item.w / 2, y: item.y + item.h / 2 }), page)) out.unread = true; return }
    lines = lines.map((runs) => runs.map(onPage)).filter((runs) => runs.some((run) => run.text !== ' ') && (across(around(runs), page) ? !beyond : beyond && across(around(runs.map(inkBox)), page)))
    if (lines.length) out.push({ id, item, lines })
  }
  for (const node of picture.nodes ?? []) add(node.id, node, () => kept(linesOf, node, (one) => noteLines(one, how)))
  for (const [line, read] of labelsOf(picture, how)) add(null, line, read)
  return out
}

/** The picture as a page shows it that hides some notes: without them, and without the lines that go to them. */
function without(picture, hide) {
  if (!hide?.size) return picture
  const nodes = picture.nodes.filter((node) => !hide.has(node.id)), there = new Set(nodes.map((node) => node.id))
  return partOf(picture, { ...picture, nodes, lines: (picture.lines ?? []).filter((line) => there.has(line.from) && there.has(line.to)) })
}

/** The picture without any words, and with a bar in place of each word of these notes and lines (barsOf). */
function barredPicture(picture, items) {
  const bars = (item) => ({ ...kept(quiet, item, hushed), bars: barsOf(linesOf.get(item).flat()) }), as = (item) => (items.has(item) ? kept(barred, item, bars) : kept(quiet, item, hushed))
  return partOf(picture, { ...picture, nodes: picture.nodes.map(as), lines: (picture.lines ?? []).map(as) })
}

/** The frame that shows this part of a page. (A rolled page is turned about its middle, so its part about the point of the slate that lies in the part's own.) */
function partOfPage(frame, roll, { x, y, width, height }) {
  const lean = (-roll * Math.PI) / 180, cos = Math.cos(lean), sin = Math.sin(lean), dx = x + (width - frame.width) / 2, dy = y + (height - frame.height) / 2
  return { x: frame.x + frame.width / 2 + dx * cos - dy * sin - width / 2, y: frame.y + frame.height / 2 + dx * sin + dy * cos - height / 2, width, height }
}

/** The picture as it is, but for the words of these notes and lines. */
function withoutWords(picture, items) {
  const as = (item) => (items.has(item) ? kept(quiet, item, hushed) : item)
  return partOf(picture, { ...picture, nodes: picture.nodes.map(as), lines: (picture.lines ?? []).map(as) })
}

/**
 * The words and links of a file's pages: [{ words, links, partly }], {} for a page whose words cannot be read or looked for (it then has
 * its picture, as before); partly: some of its words may be seen and are not among them. pages: slatePages' (frame, place), a presentation's with the notes a step hides and how far its camera rolls (hide, roll). draw(looks, take): every look at the pages, { picture, frame, near and roll (slateSvgSteps),
 * width, height }, drawn in its order, take(i, { data, width, height }) as each comes, and waits for it. render(svg, { width, height }): the dots of a drawing, to measure words by. pause: turns() of this server. linkOf(noteId): what a note opens.
 */
export async function wordsOfPages(picture, pages, { draw, render, linkOf, pause = async () => {} }) {
  const read = [], largest = largestOf(pages.length), how = await wordsPlacedBy(picture, render, pause)
  let looks = []
  const wordsOf = (them) => them.flatMap(({ lines }) => lines.flat().filter(({ text }) => text !== ' '))
  const doubted = ({ sheets }, runs) => { for (const run of runs) for (const at of sheetsUnder(run, sheets)) sheets[at].doubt = true }
  // Asks for what a page's views are drawn as: first without any of the turns' notes, then for each turn, as `picturesOf` its notes has it.
  const lookAt = async (one, views, picturesOf, how = {}) => {
    for (const { notes: these, ...at } of views) {
      const size = { width: Math.max(1, Math.round(at.width * at.scale)), height: Math.max(1, Math.round(at.height * at.scale)) }
      await pause()
      const { turns, over: late } = await inTurns(turnSteps(these, how), pause), view = { one, size, notes: these, first: null, got: [], left: turns.length, at }
      const { roll } = one, part = partOfPage(one.frame, roll, at)
      const near = { page: one.frame, ids: new Set(one.inks.filter(({ box }) => across(box, at)).map(({ id }) => id)) }
      for (const turn of [null, ...turns]) {
        await pause()
        for (const [n, shown] of picturesOf(new Set((turn ?? []).map(({ note }) => note.item))).entries()) looks.push({ view, turn, n, picture: shown, frame: part, near, roll, ...size })
      }
      doubted(one, wordsOf(late))
    }
  }
  const readOne = async (some) => {
    try {
      if (!some.every(({ frame }) => validBox(frame))) return null
      // (a presentation's page hides some notes, and may be turned as its camera rolls)
      const frame = some.length > 1 ? wholeOf(some) : some[0].frame, inside = new Set(), { roll = 0, hide } = some[0], shown = without(picture, hide)
      const sheets = []
      for (const page of some) {
        const { x, y, width, height } = page.frame, there = pictureWords(shown, page.frame, how, roll), count = there.reduce((sum, { lines }) => sum + lines.reduce((all, runs) => all + runs.length, 0), 0), full = count > MOST_WORDS
        if (!full) for (const { item } of there) inside.add(item)
        sheets.push({ page, full, notes: there, x: x - frame.x, y: y - frame.y, width, height, doubt: Boolean(there.unread) })
        await pause()
      }
      if (sheets.every(({ full }) => full)) return null
      const { width: wide, height: tall } = frame, all = some.length > 1 ? pictureWords(shown, frame, how) : sheets[0].notes, notes = all.filter(({ item }) => inside.has(item))
      await pause()
      const { views, over } = wordViews(notes, { wide, tall, most: largest })
      // (words that may lie over them: a large letter's ink goes far past its line, from beside the page too)
      const near = [...all, ...pictureWords(shown, frame, how, roll, true)]
      await pause()
      const one = { shown, roll, frame, sheets, notes, inks: near.map(({ item, lines }) => ({ id: item.id, box: around(lines.flat().map(inkBox)) })), crowded: await inTurns(crowdedSteps(near), pause), there: new Map(), asked: new Map(), looked: new Set() }
      doubted(one, notes.flatMap(({ lines }) => lines.flat().filter((run) => run.lost)))
      doubted(one, wordsOf(over))
      await lookAt(one, views, (items) => [barredPicture(shown, items)])
      return one
    } catch {
      return null
    }
  }
  // (every note once, before the first page: a long file's words laid out in one go held the server for most of a second)
  for (const node of picture.nodes ?? []) {
    try { kept(linesOf, node, (one) => noteLines(one, how)) } catch { /* left out of each page, as pictureWords says */ }
    await pause()
  }
  // (a slate cut into sheets is one picture until its words are found: cutToSheets)
  const pictures = pages.length > 1 && pages.every(({ row, col }) => row >= 0 && col >= 0) ? [pages] : pages.map((page) => [page])
  for (const some of pictures) { read.push(await readOne(some)); await pause() }
  // Draws what is asked for, and gives each turn its dots when all of them are there: use(view, turn, first, own). (Drawings of one height side by side fill a sheet.)
  const drawAll = async (parts, use) => {
    const asked = looks.sort((one, other) => other.height - one.height)
    looks = []
    if (asked.length) await draw(asked, async (i, drawn) => {
      const { view, turn, n } = asked[i], { size } = view, each = drawn?.each ?? drawn?.data?.length / (size.width * size.height)
      if (drawn?.width !== size.width || drawn?.height !== size.height || (each !== 3 && each !== 4)) return
      if (!turn) { view.first = drawn; return }
      view.got[n] = drawn
      if (n < parts - 1) return
      const got = view.got
      view.got = []
      if (view.first && got.filter(Boolean).length === parts) { await use(view, turn, view.first, got); view.left -= 1 }
      if (!view.left) view.first = null
    })
  }
  const pagesRead = read.filter(Boolean)
  await drawAll(1, async ({ one, notes, at, ...view }, turn, bare, [barred]) => {
    sorted(turn, await inTurns(barSteps(turn, barred, bare, at, one.crowded), pause), one)
    for (const { note } of turn) one.looked.add(note.item)
  })
  for (const one of pagesRead) {
    const { views, over } = inkViews(one.asked)
    // (until it is looked at again, nobody knows of such a word whether it is seen)
    one.open = new Set([...one.asked.values()].flat())
    doubted(one, over.flatMap((note) => one.asked.get(note)))
    await lookAt(one, views, (items) => (items.size ? [withoutWords(one.shown, items), wordsAlone(one.shown, items)] : [one.shown]), { inked: true })
  }
  await drawAll(2, async ({ one, at }, turn, full, [without, alone]) => {
    const { width: wide, height: tall } = one.frame
    for (const [run, { pieces, doubt }] of await inTurns(inkSteps(turn.flatMap(({ note }) => one.asked.get(note)), { full, without, alone }, at, { wide, tall }), pause)) {
      one.open.delete(run); one.there.set(run, pieces)
      for (const part of doubt) { const on = sheetOf(part, one.sheets); if (on >= 0) one.sheets[on].doubt = true }
    }
  })
  for (const one of pagesRead) doubted(one, [...one.open])
  const laid = async ({ page, full, notes, width: wide, height: tall, doubt }, found, looked) => {
    // (where a look is missing nobody knows which of the words are seen: they stay out, and the page goes without when that is all of them)
    const missing = notes.filter(({ item }) => !looked.has(item)).length
    if (full || (notes.length && missing === notes.length)) return {}
    try {
      const words = await inTurns(wordSteps(found, { wide, tall, place: page.place ?? { x: 0, y: 0, width: page.size[0], height: page.size[1] }, linkOf }), pause)
      return { ...words, ...((doubt || missing > 0) && { partly: true }) }
    } catch {
      return {}
    }
  }
  const out = []
  for (const [i, one] of read.entries()) {
    if (!one) { out.push(...pictures[i].map(() => ({}))); continue }
    const found = one.notes.flatMap((note) => withPieces(note, one.there) ?? []), cut = one.sheets.length > 1 ? cutToSheets(found, one.sheets) : [found]
    for (const [n, sheet] of one.sheets.entries()) { out.push(await laid(sheet, cut[n], one.looked)); await pause() }
  }
  return out
}
