// The words of a presentation's step on its page of a PDF, where the slate itself does not say them: over the top, as they
// stand over the stage (BasePresent.jsx), with the step framed below them. One sum for the person's download (slatePdf.js) and
// the agent's (server/common/slate-export.mjs), so both break the lines alike. Pure.
import { DECK_PAGE } from './export-layout.mjs'

// In the stage's pixels (1920 by 1080); a page is half that in points.
const STAGE = 1920, POINTS = DECK_PAGE[0] / STAGE
const WIDE = 1200, TOP = 12, PAD = 14, GAP = 8, LEADING = 1.3, SIZES = [32, 28, 24, 20, 16], TALL = 320
// How wide a letter is at most, about, of its size: nobody's font is measured here.
const wide = (letter) => (/[\u1100-\u11ff\u2e80-\ud7af\uf900-\ufaff\uff00-\uff60]|\p{Extended_Pictographic}/u.test(letter) ? 1.05 : /[\p{Lu}mwMW@%]/u.test(letter) ? 0.8 : 0.58)
const widthOf = (text, size) => [...text].reduce((sum, letter) => sum + wide(letter), 0) * size

function linesOf(text, size, room) {
  const out = []
  for (const paragraph of text.split('\n')) {
    let line = ''
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      if (line && widthOf(`${line} ${word}`, size) <= room) { line = `${line} ${word}`; continue }
      if (line) out.push(line)
      line = ''
      // (one that is longer than a line, or words written without spaces)
      for (const letter of word) { if (line && widthOf(line + letter, size) > room) { out.push(line); line = '' } line += letter }
    }
    if (line) out.push(line)
  }
  return out
}

/**
 * → null without words, else { lines, size, width, height: the panel they stand on, all in the stage's pixels; place: where it
 * goes on the page, in points; says: its lines as words of the page, to select and to read aloud (pdf-words.mjs); over: the pixels of the stage they take from its top (presentationCamera.mjs slidePage); part: the same of its height }
 */
export function wordsOnPage(text) {
  const words = String(text ?? '').trim()
  if (!words) return null
  const room = WIDE - 2 * PAD
  const made = SIZES.map((size) => ({ size, lines: linesOf(words, size, room) }))
  const { size, lines } = made.find((one) => one.lines.length * one.size * LEADING + 2 * PAD <= TALL) ?? made.at(-1)
  const height = Math.ceil(lines.length * size * LEADING) + 2 * PAD, over = TOP + height + GAP
  const tall = size * LEADING, top = TOP + (height - lines.length * tall) / 2
  const says = lines.map((text, i) => { const long = Math.min(room, widthOf(text, size) * 0.9); return { text, x: ((STAGE - long) / 2) * POINTS, y: (top + i * tall) * POINTS, width: long * POINTS, height: tall * POINTS, size: size * POINTS } })
  return { lines, size, leading: LEADING, width: WIDE, height, says, over, part: over / (STAGE * 9 / 16), place: { x: ((STAGE - WIDE) / 2) * POINTS, y: TOP * POINTS, width: WIDE * POINTS, height: height * POINTS } }
}
