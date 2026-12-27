// Several small drawings made in one go: laid side by side on one sheet, drawn once, and cut out again. Starting the renderer's
// process takes several times as long as such a drawing does. The drawings are of one slate, where a name (a letter's outline, a
// gradient) means the same thing in each.
const ACROSS = 2000 // the renderer goes through its letters again for each square of this many points (set-text.mjs passesOver)
const MOST_DOTS = 9e6 // (larger ones, one after another, stay with the server's process for minutes)
const HEAVY = 1.5e6 // with more letters of SVG than this, going through all of them again takes longer than starting once more: such a sheet is one square high

/** Drawings by the sheet they go on, in their order: [{ width, height, at: [{ ...drawing, x, y }] }]. */
export function sheetsOf(drawings, { mostBytes }) {
  const sheets = []
  let sheet = null, x = 0, y = 0, tall = 0, bytes = 0
  for (const drawing of drawings) {
    const { svg, width, height } = drawing
    // (rows after the first are no longer than what is there: twenty pages and their parts fit on one sheet)
    if (x && x + width > (y ? Math.max(sheet.width, width) : ACROSS)) { x = 0; y += tall; tall = 0 }
    const again = sheet?.at.length && y + height > ACROSS && bytes + svg.length > HEAVY
    if (!sheet || again || Math.max(sheet.width, x + width) * Math.max(sheet.height, y + height) > MOST_DOTS || bytes + svg.length > mostBytes) {
      sheet = { width: 0, height: 0, at: [] }
      sheets.push(sheet)
      x = 0; y = 0; tall = 0; bytes = 0
    }
    sheet.at.push({ ...drawing, x, y })
    sheet.width = Math.max(sheet.width, x + width); sheet.height = Math.max(sheet.height, y + height)
    x += width; tall = Math.max(tall, height); bytes += svg.length
  }
  return sheets
}
/** The sheet as one drawing. */
export const sheetSvg = ({ width, height, at }) => (at.length === 1 ? at[0].svg
  : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${at.map(({ x, y, svg }) => svg.replace('<svg ', `<svg x="${x}" y="${y}" `)).join('')}</svg>`)
/** One drawing's own dots, where they lie on the sheet: { data, each, start, across, width, height } (each: numbers a dot; start: its first; across: dots in a row of the sheet). Nothing is copied. */
export const partOfSheet = ({ data, width, height }, { x, y, width: wide, height: tall }) => ({ data, each: data.length / (width * height), start: y * width + x, across: width, width: wide, height: tall })
