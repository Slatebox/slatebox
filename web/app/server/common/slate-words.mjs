// The words of a slate's picture on the server, for its PDF: where slate-export-svg.mjs draws each of them. The server lays
// every line out itself (note-fonts.mjs), so a word's place is known without a browser. Which of them are seen, their order
// and their links are the browser's rules (imports/api/common/design/page-words.mjs).
import { validBox } from '../../imports/api/common/export-layout.mjs'
import { across, around, laidWords, seenScale, seenWords } from '../../imports/api/common/design/page-words.mjs'
import { lettersOf, RIGHT_TO_LEFT } from './letters.mjs'
import { noteFont } from './note-fonts.mjs'
import { visualPieces } from './set-text.mjs'
import { layoutOf, lineGeometry } from './slate-export-svg.mjs'

// A page is drawn again at most this large to look for its words, and a file of more pages than this goes without them:
// each page is at least two more pictures for the renderer everybody shares.
const LARGEST = 1600
export const MOST_PAGES_WITH_WORDS = 12

/** The words of a line and the spaces between them, from the left as the picture shows them: words read from the right stand in that order (visualPieces). */
function asTheyLie(text) {
  if (!RIGHT_TO_LEFT.test(text)) return text.split(/( )/).filter(Boolean)
  return visualPieces(text).flatMap(({ emoji, space, text: words }) => {
    if (emoji || space) return emoji ? [emoji] : [' '.repeat(space)]
    const parts = words.replaceAll('\u200f', '').split(/( )/).filter(Boolean)
    return RIGHT_TO_LEFT.test(words) ? parts.reverse() : parts
  })
}

/** One line's runs: its first letter's left edge at x, its baseline at y. put(x, y): where a point of the note is on the slate. */
function runsOf(text, font, { x, y, size, spacing = 0, wide = null, put, k = 1, angle = 0 }) {
  const parts = asTheyLie(text), loose = Boolean(spacing)
  const widthOf = (part) => (part === ' ' ? font.space + spacing : font.width(part, loose) + lettersOf(part).length * spacing) * size
  const widths = new Map(parts.map((part) => [part, widthOf(part)]))
  const stretch = wide ? wide / parts.reduce((sum, part) => sum + widths.get(part), 0) : 1
  let pen = x
  return parts.map((part) => {
    const width = widths.get(part) * stretch, at = put(pen, y - size)
    pen += width
    return { text: part, x: at.x, y: at.y, width: width * k, height: size * 1.25 * k, size: size * k, angle }
  }).filter((run) => run.width > 0)
}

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
  return laid.lines.map((line) => runsOf(line.text, line.font, { x: node.x + line.x, y: node.y + line.y, size: line.size, spacing: node.letterSpacing || 0, put, k, angle }))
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
  for (const node of picture.nodes ?? []) add(node.id, node, () => noteLines(node))
  const lines = new Map((picture.lines ?? []).map((line) => [line.id, line]))
  for (const { id, label, labelAt, labelSize, labelWidth, routed } of lineGeometry(picture)) {
    if (label && labelAt) add(null, lines.get(id), () => [runsOf(label, noteFont({ family: 'Roboto' }), { x: labelAt.x - labelWidth / 2, y: routed ? labelAt.y + labelSize * 0.36 : labelAt.y - 4, size: labelSize, wide: labelWidth, put: (x, y) => ({ x, y }) })])
  }
  return out
}

/** The picture with these notes and lines silent: drawn as they are, without their words. */
function silent(picture, items) {
  if (!items.size) return picture
  return { ...picture, nodes: picture.nodes.map((node) => (items.has(node) ? { ...node, text: '' } : node)), lines: (picture.lines ?? []).map((line) => (items.has(line) ? { ...line, label: '' } : line)) }
}

/**
 * The words and links of one page of the file: { words, links }, or {} when they cannot be read or looked for (the page then
 * has its picture, as before). page: slatePages' (frame, place); dots(picture, { frame, width, height }): that part drawn, as
 * { data, width, height }; linkOf(noteId): what a note opens.
 */
export async function wordsOfPage(picture, page, { dots, linkOf }) {
  const { frame, place } = page
  if (!validBox(frame)) return {}
  const { width: wide, height: tall } = frame, scale = seenScale(wide, tall, LARGEST)
  const size = { width: Math.max(1, Math.round(wide * scale)), height: Math.max(1, Math.round(tall * scale)) }
  try {
    const seen = await seenWords(pictureWords(picture, frame), { wide, tall, scale, draw: async (without) => {
      const drawn = await dots(silent(picture, new Set(without.map(({ item }) => item))), { frame, ...size })
      const each = drawn?.data?.length / (size.width * size.height)
      if (drawn?.width !== size.width || drawn?.height !== size.height || (each !== 3 && each !== 4)) throw new Error('The page could not be drawn again.')
      return drawn
    } })
    return laidWords(seen, { wide, tall, place: place ?? { x: 0, y: 0, width: page.size[0], height: page.size[1] }, linkOf })
  } catch {
    return {}
  }
}
