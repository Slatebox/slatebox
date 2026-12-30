// The words of a presentation's step on its page of a PDF, where the slate itself does not say them: on a strip of their own
// along the top, with the step's picture below it, so they lie over nothing. A page that shows the same words has no strip. One sum for the person's download (slatePdf.js) and
// the agent's (server/common/slate-export.mjs), so both break the lines alike. Pure.
import { DECK_PAGE } from './export-layout.mjs'
import { contrast, toHex } from './note-style.mjs'
import { wholePages } from './whole-notes.mjs'

// In the stage's pixels (1920 by 1080); a page is half that in points.
const STAGE = 1920, POINTS = DECK_PAGE[0] / STAGE
const WIDE = 1200, TOP = 12, PAD = 14, GAP = 8, LEADING = 1.3, INKS = ['#1f2328', '#ffffff'], SIZES = [32, 28, 24, 20, 16], TALL = 320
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
 * → null without words, else { lines, size, top: where the first begins, width, height: the strip they stand on, all in the stage's pixels; paper, ink,
 * rule: its colors, those of the slate (ground: its background; white where that is no plain color), with a thin rule along its foot; place: where it
 * goes on the page, in points; says: its lines as words of the page, to select and to read aloud (pdf-words.mjs); over: the pixels of the stage their strip takes from its top (presentationCamera.mjs slidePage) }
 */
export function wordsOnPage(text, ground = '') {
  const words = String(text ?? '').trim()
  if (!words) return null
  const room = WIDE - 2 * PAD
  const made = SIZES.map((size) => ({ size, lines: linesOf(words, size, room) }))
  const { size, lines } = made.find((one) => one.lines.length * one.size * LEADING + 2 * PAD <= TALL) ?? made.at(-1)
  const height = Math.ceil(lines.length * size * LEADING) + 2 * PAD, over = TOP + height + GAP
  const tall = size * LEADING, top = TOP + (height - lines.length * tall) / 2
  const paper = toHex(ground) ?? '#ffffff', dark = contrast(paper, INKS[0]) >= contrast(paper, INKS[1])
  const says = lines.map((text, i) => { const long = Math.min(room, widthOf(text, size) * 0.9); return { text, x: ((STAGE - long) / 2) * POINTS, y: (top + i * tall) * POINTS, width: long * POINTS, height: tall * POINTS, size: size * POINTS } })
  return { lines, size, leading: LEADING, top, width: STAGE, height: over, paper, ink: INKS[dark ? 0 : 1], rule: dark ? '#c9ced6' : '#6b7280', says, over, place: { x: 0, y: 0, width: STAGE * POINTS, height: over * POINTS } }
}

const plain = (text) => String(text ?? '').replace(/\s+/g, ' ').trim().toLowerCase()
/**
 * What stands over a step's page: wordsOnPage(text), or null where the page shows those very words already, whole and at least as
 * large as they would be here (a lane's name over that lane). notes: [{ text, x, y, w, h, fontSize }], those the page
 * draws; page: the page without any words (slidePage).
 */
export function wordsOver(text, page, notes, ground) {
  const said = wordsOnPage(text, ground)
  if (!said || !page) return said
  const { x, y, width, height } = page.frame, turn = ((page.roll || 0) * Math.PI) / 180, cos = Math.cos(turn), sin = Math.sin(turn)
  // (a page that leans has the slate turned about its middle)
  const shows = (px, py) => {
    const dx = px - x - width / 2, dy = py - y - height / 2
    return Math.abs(dx * cos - dy * sin) <= width / 2 && Math.abs(dx * sin + dy * cos) <= height / 2
  }
  const least = said.size * (height / (STAGE * 9 / 16)), wanted = plain(text)
  const there = notes.some((note) => note.fontSize >= least && [[0, 0], [1, 0], [0, 1], [1, 1]].every(([right, down]) => shows(note.x + right * note.w, note.y + down * note.h)) && plain(note.text) === wanted)
  return there ? null : said
}

/**
 * wholePages with each step's words on their strip: [{ step, index, page, out, said }], said: wordsOver's, or null. Which steps need a strip is
 * asked of the pages as they are without any; a page with one is then framed again below it. frameOf(step, over): slidePage;
 * worded: whether the file says a step's words at all (a PDF); textsOf(step, out): the notes a page draws, for wordsOver.
 */
export function wordedPages(steps, notes, { frameOf, worded, textsOf, ground, ...rest }) {
  const viewOf = (step) => frameOf(step, 0), saids = new Map()
  const pages = wholePages(steps, notes, { ...rest, pageOf: viewOf })
  if (worded) for (const { step, index, page, out } of pages) if (step.over) saids.set(index, wordsOver(step.over, page, textsOf(step, out), ground))
  if (![...saids.values()].some(Boolean)) return pages.map((one) => ({ ...one, said: null }))
  return wholePages(steps, notes, { ...rest, viewOf, pageOf: (step, index) => frameOf(step, saids.get(index)?.over) }).map((one) => ({ ...one, said: saids.get(one.index) ?? null }))
}
