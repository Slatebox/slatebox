// The words of a slate's picture on the server, for its PDF: where slate-export-svg.mjs draws each of them. The server lays
// every line out itself (note-fonts.mjs), so a word's place is known without a browser. Which of them are seen, their order
// and their links are the browser's rules (imports/api/common/design/page-words.mjs).
import { validBox } from '../../imports/api/common/export-layout.mjs'
import { across, around, barsOf, seenIn, wordSteps, wordTurns, wordViews } from '../../imports/api/common/design/page-words.mjs'
import { lettersOf, mayRunWide, RIGHT_TO_LEFT } from './letters.mjs'
import { noteFont } from './note-fonts.mjs'
import { visualPieces } from './set-text.mjs'
import { inTurns } from './turns.mjs'
import { layoutOf, lineGeometry } from './slate-export-svg.mjs'

// A page is drawn again at most this large to look for its words, smaller the more pages there are (from eight on, half), so a
// long file does not take a third longer for them.
const LARGEST = 1600
const largestOf = (pages) => LARGEST / Math.min(2, Math.sqrt(Math.max(1, pages / 2)))
// A file holds at most this many words and spaces; a page that would go past it has its picture alone. Laying them out and
// writing them down is one piece of work each, and this many take some 40 ms.
export const MOST_WORDS = 20_000
// A slate cut into more tiles than this goes without them: every look at a tile reads the whole large slate again.
export const MOST_TILES_WITH_WORDS = 12

/** The words of a line and the spaces between them, from the left as the picture shows them: words read from the right stand in that order (visualPieces). */
function asTheyLie(text) {
  if (!RIGHT_TO_LEFT.test(text)) return text.split(/( )/).filter(Boolean)
  return visualPieces(text).flatMap(({ emoji, space, text: words }) => {
    if (emoji || space) return emoji ? [emoji] : [' '.repeat(space)]
    const parts = words.replaceAll('\u200f', '').split(/( )/).filter(Boolean)
    return RIGHT_TO_LEFT.test(words) ? parts.reverse() : parts
  })
}

/** Where the letters of a word stand in it, as shares of its width from the left: what is read from the right begins there. */
function lettersIn(word, widthOf) {
  const letters = lettersOf(word).map((text) => ({ text, wide: widthOf(text) })), all = letters.reduce((sum, { wide }) => sum + wide, 0) || 1, right = RIGHT_TO_LEFT.test(word)
  let pen = 0
  return letters.map(({ text, wide }) => { const from = pen / all; pen += wide; const to = pen / all; return right ? { text, from: 1 - to, to: 1 - from } : { text, from, to } })
}
/** One line's runs: its first letter's left edge at x, its baseline at y. put(x, y): where a point of the note is on the slate. */
function runsOf(text, font, { x, y, size, spacing = 0, wide = null, put, k = 1, angle = 0, fill }) {
  const parts = asTheyLie(text), loose = Boolean(spacing)
  const widthOf = (part) => (part === ' ' ? font.space + spacing : font.width(part, loose) + lettersOf(part).length * spacing) * size
  const widths = new Map(parts.map((part) => [part, widthOf(part)]))
  const stretch = wide ? wide / parts.reduce((sum, part) => sum + widths.get(part), 0) : 1
  let pen = x
  return parts.map((part) => {
    const width = widths.get(part) * stretch, at = put(pen, y - size)
    pen += width
    return { text: part, x: at.x, y: at.y, width: width * k, height: size * 1.25 * k, size: size * k, base: size * k, angle, fill, about: mayRunWide(part), letters: () => lettersIn(part, (letter) => font.width(letter, loose) + spacing) }
  }).filter((run) => run.width > 0)
}

// A note's words lie where they lie on every page of a file that shows it, and it is silent in the same way.
const linesOf = new WeakMap(), quiet = new WeakMap(), barred = new WeakMap()
const kept = (map, node, make) => { if (!map.has(node)) map.set(node, make(node)); return map.get(node) }
const hushed = (item) => ('label' in item && !('text' in item) ? { ...item, hushed: true } : { ...item, text: '' })

function noteLines(node) {
  if (!node.text || node.textOpacity === 0 || typeof node.drawing === 'string') return []
  const laid = layoutOf(node)
  if (!laid) return []
  const { shrink } = laid, k = shrink?.scale ?? 1, angle = node.rotate || 0
  const turn = (angle * Math.PI) / 180, cos = Math.cos(turn), sin = Math.sin(turn), cx = node.x + node.w / 2, cy = node.y + node.h / 2
  const put = (x, y) => {
    const px = shrink ? node.x + shrink.x + (x - node.x - shrink.x) * k : x, py = shrink ? node.y + shrink.y + (y - node.y - shrink.y) * k : y
    return { x: cx + (px - cx) * cos - (py - cy) * sin, y: cy + (px - cx) * sin + (py - cy) * cos }
  }
  return laid.lines.map((line) => runsOf(line.text, line.font, { x: node.x + line.x, y: node.y + line.y, size: line.size, spacing: node.letterSpacing || 0, put, k, angle, fill: line.color || node.color || '#000000' }))
}

/** The lines of a picture with a label: [[line, () => its words]]. */
function labelsOf(picture) {
  const lines = new Map((picture.lines ?? []).map((line) => [line.id, line]))
  return lineGeometry(picture).filter(({ label, labelAt }) => label && labelAt).map(({ id, label, labelAt, labelSize, labelWidth, routed }) => [lines.get(id), () => kept(linesOf, lines.get(id), () => [runsOf(label, noteFont({ family: 'Roboto' }), { x: labelAt.x - labelWidth / 2, y: routed ? labelAt.y + labelSize * 0.36 : labelAt.y - 4, size: labelSize, wide: labelWidth, put: (x, y) => ({ x, y }), fill: routed ? '#333333' : '#374151' })])])
}
/** Every word of the picture that reaches into the frame: [{ id, item, lines }], measured from the frame's corner. One whose font cannot be read is left out, as it is from the picture. */
export function pictureWords(picture, frame) {
  const page = { x: 0, y: 0, width: frame.width, height: frame.height }, out = []
  const add = (id, item, read) => {
    let lines
    try { lines = read() } catch { return }
    lines = lines.map((runs) => runs.map((run) => ({ ...run, x: run.x - frame.x, y: run.y - frame.y }))).filter((runs) => runs.some((run) => run.text !== ' ') && across(around(runs), page))
    if (lines.length) out.push({ id, item, lines })
  }
  for (const node of picture.nodes ?? []) add(node.id, node, () => kept(linesOf, node, noteLines))
  for (const [line, read] of labelsOf(picture)) add(null, line, read)
  return out
}

/** The picture without any words, and with a bar in place of each word of these notes and lines (barsOf). */
function barredPicture(picture, items) {
  const bars = (item) => ({ ...hushed(item), bars: barsOf(linesOf.get(item).flat()) }), as = (item) => (items.has(item) ? kept(barred, item, bars) : kept(quiet, item, hushed))
  return { ...picture, nodes: picture.nodes.map(as), lines: (picture.lines ?? []).map(as) }
}

/**
 * The words and links of a file's pages: [{ words, links, partly }], {} for a page whose words cannot be read or looked for (it then has
 * its picture, as before); partly: some of its words may be seen and are not among them. pages: slatePages' (frame, place). draw(looks, take): every look at the pages, { picture, frame, width,
 * height }, drawn in its order, take(i, { data, width, height }) as each comes. pause: turns() of this server. linkOf(noteId): what a note opens.
 */
export async function wordsOfPages(picture, pages, { draw, linkOf, pause = async () => {} }) {
  const looks = [], read = [], largest = largestOf(pages.length)
  let room = MOST_WORDS
  const readOne = (page) => {
    try {
      const { frame } = page
      if (!validBox(frame)) return null
      const { width: wide, height: tall } = frame, notes = pictureWords(picture, frame)
      const count = notes.reduce((sum, { lines }) => sum + lines.reduce((all, runs) => all + runs.length, 0), 0)
      if (count > room) return null
      room -= count
      const { views, over } = wordViews(notes, { wide, tall, most: largest })
      const one = { page, notes, wide, tall, seen: new Map(), doubt: over.length > 0, views: [] }
      for (const { notes: some, ...at } of views) {
        const size = { width: Math.max(1, Math.round(at.width * at.scale)), height: Math.max(1, Math.round(at.height * at.scale)) }
        const view = { one, size, bare: null, found: [], left: 0, at: { ...at, wide, tall } }, { turns, over: late } = wordTurns(some)
        const part = { x: frame.x + at.x, y: frame.y + at.y, width: at.width, height: at.height }
        for (const turn of [null, ...turns]) looks.push({ view, turn, picture: barredPicture(picture, new Set((turn ?? []).map(({ note }) => note.item))), frame: part, ...size })
        view.left = turns.length + 1
        one.doubt ||= late.length > 0
        one.views.push(view)
      }
      return one
    } catch {
      return null
    }
  }
  // (every note once, before the first page: a long file's words laid out in one go held the server for most of a second)
  for (const node of picture.nodes ?? []) {
    try { kept(linesOf, node, noteLines) } catch { /* left out of each page, as pictureWords says */ }
    await pause()
  }
  for (const page of pages) { read.push(readOne(page)); await pause() }
  await draw(looks, (i, drawn) => {
    const { view, turn } = looks[i], { one, size } = view, each = drawn?.data?.length / (size.width * size.height)
    if (drawn?.width !== size.width || drawn?.height !== size.height || (each !== 3 && each !== 4)) return
    if (!turn) view.bare = drawn
    else if (view.bare) {
      const { seen, doubt } = seenIn(turn, drawn, view.bare, view.at)
      view.found.push(...seen)
      one.doubt ||= doubt
    } else return
    view.left -= 1
    if (view.left) return
    for (const [note, left] of view.found) one.seen.set(note, left)
    view.bare = null
  })
  const laid = async (one) => {
    // (where a look is missing nobody knows which of the words are seen: they stay out, and the page goes without when that is all of them)
    const missing = one?.views.filter((view) => view.left).length
    if (!one || (one.notes.length && missing === one.views.length)) return {}
    try {
      const { page, wide, tall } = one
      const words = await inTurns(wordSteps(one.notes.filter((note) => one.seen.has(note)).map((note) => one.seen.get(note)), { wide, tall, place: page.place ?? { x: 0, y: 0, width: page.size[0], height: page.size[1] }, linkOf }), pause)
      return { ...words, ...((one.doubt || missing > 0) && { partly: true }) }
    } catch {
      return {}
    }
  }
  const out = []
  for (const one of read) { out.push(await laid(one)); await pause() }
  return out
}
