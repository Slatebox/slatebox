// How wide words come out in the fonts that draw them, for letters no bundled font holds (Thai, Korean, Kannada, Burmese …): the
// server only takes those to be about so wide (widthOfLetters) when it lays a note out. Here they are drawn once by the same
// renderer, each between two red bars, and the way from one bar to the other is read from the dots.
import { familiesOf, inColor, languageOf, lettersOf, widthOfLetters } from './letters.mjs'

const SIZE = 24 // letters are drawn this many dots tall
const ROW = 54, FEET = 17, WIDEST = 6000, ACROSS = 2400, TALLEST = 2400 // dots: a row of words and what is below its line, the widest sheet, a usual one, and how tall it is
// At most this many different texts in one file; a line past it is not known, and its words stay out.
export const MOST_MEASURED = 6000

const esc = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const keyOf = ({ family, weight, italic, language }, text) => `${family}|${weight}|${italic}|${language ?? ''}|${text}`
/** What tells the renderer a text's font. around(): the language written around it, for Chinese characters. */
export const styleOf = ({ family = null, weight = 400, italic = false, around = null }, text) => ({ family: familiesOf(family), weight, italic, language: languageOf(text, around) })

/** What is to be measured: ask(style, text) notes it down, first come first; em(style, text): how far it moves the pen, in sizes, or null when that is not known. */
export function textWidths() {
  const asked = new Map(), known = new Map()
  return {
    asked, later: [], drawn: 0, // (later: what is asked for after everything else; drawn: letters in all the texts)
    ask(style, text) { const key = keyOf(style, text); if (text && asked.size < MOST_MEASURED && !asked.has(key)) asked.set(key, { ...style, text }) },
    em: (style, text) => known.get(keyOf(style, text)) ?? null,
    known,
  }
}

const BAR = '<tspan fill="#ff0000" font-family="Roboto, sans-serif" font-weight="400" font-style="normal">|</tspan>'
function sheetOf(cells, width, height) {
  const texts = cells.map(({ x, y, one }) => (one && one.color
    // (with an emoji: as the picture has it, which sets such a line apart; its ink is read, not its bars)
    ? `<text x="${x}" y="${y}" font-family="${esc(one.family)}" font-size="${SIZE}"${one.weight === 400 ? '' : ` font-weight="${one.weight}"`}${one.italic ? ' font-style="italic"' : ''}${one.language ? ` xml:lang="${one.language}"` : ''} fill="#000000">${esc(one.text)}</text>`
    : `<text x="${x}" y="${y}" font-size="${SIZE}">${BAR}${one ? `<tspan font-family="${esc(one.family)}" font-weight="${one.weight}" font-style="${one.italic ? 'italic' : 'normal'}"${one.language ? ` xml:lang="${one.language}"` : ''} fill="#000000">${esc(one.text)}</tspan>` : ''}${BAR}</text>`))
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xml:space="preserve"><rect width="${width}" height="${height}" fill="#ffffff"/>${texts.join('')}</svg>`
}

/** Where the bars stand in a cell (the middle of each), or where its ink begins and ends. */
function readCell({ data, width, height }, { x, y, wide, one }) {
  const each = data.length / (width * height), top = y - ROW + FEET, found = []
  let last = -9
  for (let across = x - 8; across < Math.min(width, x - 8 + wide); across += 1) {
    let red = 0
    for (let down = top; down < top + ROW; down += 1) {
      const at = (down * width + across) * each, more = one?.color ? (data[at] + data[at + 1] + data[at + 2] < 600 ? 1 : 0) : data[at] - data[at + 1]
      if (one?.color ? more : more > 40) red += more
    }
    if (!red) continue
    if (one?.color) { found[0] ??= across; found[1] = across + 1; continue }
    if (across - last > 2) found.push({ sum: 0, at: 0 })
    found.at(-1).sum += red; found.at(-1).at += red * (across + 0.5)
    last = across
  }
  return one?.color ? found.map((at) => at - x) : found.map(({ sum, at }) => at / sum)
}

/** Measures what was asked. render(svg, { width, height }): its dots, { data, width, height }. What cannot be drawn stays unknown. */
export async function measure({ asked, known }, render, pause = async () => {}) {
  const waiting = []
  for (const [key, one] of asked) {
    const wide = Math.ceil(widthOfLetters(one.text) * SIZE * 1.4 + 40)
    if (wide <= WIDEST) waiting.push({ key, one: { ...one, color: lettersOf(one.text).some(inColor) }, wide })
    await pause()
  }
  const sheets = []
  for (const cell of [...waiting].sort((a, b) => a.wide - b.wide)) {
    let sheet = sheets.at(-1)
    const place = () => { if (sheet.pen + cell.wide > Math.max(ACROSS, cell.wide + 60)) { sheet.pen = 60; sheet.row += 1 } }
    if (sheet) place()
    if (!sheet || (sheet.row + 1) * ROW > TALLEST) { sheet = { row: 0, pen: 60, width: ACROSS, cells: [{ x: 8, y: ROW - FEET, wide: 50, one: null }] }; sheets.push(sheet); place() }
    sheet.cells.push({ ...cell, x: sheet.pen + 8, y: (sheet.row + 1) * ROW - FEET })
    sheet.pen += cell.wide
    sheet.width = Math.max(sheet.width, sheet.pen)
  }
  for (const { cells, row, width } of sheets) {
    const height = (row + 1) * ROW
    let dots
    try { dots = await render(sheetOf(cells, width, height), { width, height }) } catch { continue }
    await pause()
    const [first, second] = readCell(dots, cells[0])
    if (!(second > first)) continue
    for (const [i, cell] of cells.slice(1).entries()) {
      const found = readCell(dots, cell)
      if (i % 200 === 199) await pause()
      if (found.length !== 2) continue
      // (with an emoji: as much as its ink begins after the pen, the pen is taken to go past it)
      const em = cell.one.color ? (found[0] + found[1]) / SIZE : (found[1] - found[0] - (second - first)) / SIZE
      if (em > 0.02) known.set(cell.key, em)
    }
  }
}
