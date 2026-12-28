// The words and tables of an attached file, read apart from the app's own thread (common/page-tasks.mjs attachment, one of
// the page worker's readings): bytes in, plain data out. What a file may unpack to and how long it may take is the import's
// own budget (diagram-import/budget.mjs). It fetches nothing, runs nothing and opens no other file. Pure.
import { IMPORT_BUDGET, withBudget } from '../diagram-import/budget.mjs'
import { DiagramImportError } from '../diagram-import/common.mjs'
import { readZip } from '../diagram-import/zip.mjs'
import { readCsv } from './csv.mjs'
import { diagramWords } from './diagram-words.mjs'
import { OFFICE_CHARS, readDocx, readPptx } from './office.mjs'
import { plainWords, textIn } from './text.mjs'
import { readXlsx } from './xlsx.mjs'

// (within the worker's own five seconds, so a file that takes too long is told so and not as one that broke it)
const BUDGET = Object.freeze({ ...IMPORT_BUDGET, ms: 4000 })

const whole = (text) => ({ text: text.slice(0, OFFICE_CHARS), left: text.length > OFFICE_CHARS ? ['the rest of a very long text'] : [] })
const READERS = {
  docx: (bytes) => readDocx(readZip(bytes)),
  pptx: (bytes) => readPptx(readZip(bytes)),
  xlsx: (bytes) => { const { sheets, left } = readXlsx(readZip(bytes)); return { table: { sheets }, left } },
  csv: (bytes) => { const { sheets, left } = readCsv(textIn(bytes) ?? ''); return { table: { sheets }, left } },
  txt: (bytes) => whole(plainWords(textIn(bytes) ?? '')),
}
export const READ_AS_WORDS = Object.freeze(Object.keys(READERS))

/** { bytes, ext }, for a diagram its format and name too → { text?, table?: { sheets }, left: [..] } or { refused: 'file-broken' | 'file-size' }. Never throws. */
export function readFileWords({ bytes, ext, format, name }) {
  try {
    const held = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const read = withBudget(() => (format ? whole(diagramWords(held, { name, format })) : READERS[ext](held)), BUDGET)
    if (!read.text?.trim() && !read.table?.sheets.length) return { ...read, empty: true }
    return read
  } catch (error) {
    const large = (error instanceof DiagramImportError && error.code === 'diagram_too_large') || error?.tooLarge === true
    return { refused: large ? 'file-size' : 'file-broken' }
  }
}

// ---- what goes with a request ----------------------------------------------------------------------------------------

/** The characters all files of one message may take together: what the agent reads of a document today (vision.mjs documentChars). */
export const FILE_CHARS = 60_000
const count = (n) => n.toLocaleString('en-US')
const cellOf = (text) => String(text).replace(/\|/g, '/')

const lineOf = (cells) => cells.map(cellOf).join(' | ')
const headOf = ({ name, title, columns, rows, more = 0 }) => {
  const all = rows.length + more
  return `${name ? `Sheet "${name}": ` : ''}${count(all)} ${all === 1 ? 'row' : 'rows'} under these columns${title ? ` (above them: ${title.replace(/\n/g, '; ')})` : ''}\n${lineOf(columns)}`
}
const sheetChars = (sheet) => headOf(sheet).length + 2 + sheet.rows.reduce((sum, row) => sum + row.reduce((all, cell) => all + cell.length + 3, 0), 0)
/** How long a table is as tableText writes it. */
export const tableChars = ({ sheets }) => sheets.reduce((sum, sheet) => sum + sheetChars(sheet), 0)

/** A table as lines the agent reads, whole rows only, in at most `room` characters → { text, left }. */
export function tableText({ sheets }, room = FILE_CHARS) {
  const left = []
  const shares = evenly(sheets.map(sheetChars), room)
  const out = sheets.map((sheet, i) => {
    const { name, rows } = sheet
    const lines = [headOf(sheet)]
    let used = lines[0].length + 2
    if (used > shares[i]) { left.push(name ? `the sheet ${name}` : 'the table'); return '' }
    let shown = 0
    for (const row of rows) {
      const text = lineOf(row)
      if (used + text.length + 1 > shares[i]) break
      lines.push(text)
      used += text.length + 1
      shown += 1
    }
    if (shown < rows.length) left.push(`the rows after the first ${count(shown)}${name ? ` of ${name}` : ''}`)
    return lines.join('\n')
  })
  return { text: out.filter(Boolean).join('\n\n'), left }
}

/** Up to `room` characters of a text, ended at a line or a word → { text, left }. */
export function cutText(text, room = FILE_CHARS) {
  if (text.length <= room) return { text, left: [] }
  const head = text.slice(0, room)
  const at = Math.max(head.lastIndexOf('\n'), head.lastIndexOf(' '))
  const kept = head.slice(0, at > room * 0.8 ? at : room).trimEnd()
  return { text: kept, left: [`everything after the first ${count(Math.round(kept.length / text.length * 100) || 1)}% of it`] }
}

/** Room shared evenly: what a small file leaves goes to the others. sizes → the room of each. */
export function evenly(sizes, room = FILE_CHARS) {
  const shares = sizes.map(() => 0)
  const order = sizes.map((size, i) => ({ size, i })).sort((a, b) => a.size - b.size)
  let free = room
  order.forEach(({ size, i }, n) => { shares[i] = Math.min(size, Math.floor(free / (order.length - n))); free -= shares[i] })
  return shares
}
