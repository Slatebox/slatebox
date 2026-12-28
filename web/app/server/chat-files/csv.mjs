// A CSV as a table: separated by commas, semicolons (Excel in much of Europe), tabs or bars, whichever its first lines use.
// Pure.
import { parseCsv } from '../diagram-import/readers/lucid-csv.mjs'
import { XLSX_LIMITS, tableOf } from './xlsx.mjs'

const SEPARATORS = [',', ';', '\t', '|']

/** How the first lines are separated, or null when they are not a table: the same number of cells, two at least, in every line. */
export function separatorOf(text) {
  const head = String(text).slice(0, 16_384)
  // (the last line may be cut)
  const whole = head.length < text.length ? head.slice(0, head.lastIndexOf('\n') + 1) : head
  let best = null
  for (const separator of SEPARATORS) {
    let rows
    try { rows = parseCsv(whole, 20, separator) } catch { continue }
    const lines = rows.slice(0, 20)
    const cells = lines[0]?.length ?? 0
    if (cells < 2 || !lines.every((row) => row.length === cells)) continue
    if (!best || cells > best.cells) best = { separator, cells, lines: lines.length }
  }
  return best
}

export function readCsv(text, { name = '' } = {}) {
  const clean = String(text).replace(/^\ufeff/, '')
  const most = Math.floor(XLSX_LIMITS.cells / Math.max(2, separatorOf(clean)?.cells ?? 2))
  const rows = parseCsv(clean, most, separatorOf(clean)?.separator ?? likely(clean))
  const cut = rows.slice(0, XLSX_LIMITS.rows + 200).map((row) => row.slice(0, XLSX_LIMITS.columns).map((cell) => cell.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, XLSX_LIMITS.cellChars)))
  const table = tableOf(cut, { rowsIn: rows.length })
  if (!table) return { sheets: [], left: [] }
  const left = [...(table.more ? [`${table.more.toLocaleString('en-US')}${rows.length > most ? ' or more' : ''} more rows`] : []), ...(rows.some((row) => row.length > XLSX_LIMITS.columns) ? [`the columns after the first ${XLSX_LIMITS.columns}`] : [])]
  return { sheets: [{ name, ...table }], left }
}

// Lines of different lengths: the separator the first line has most of.
function likely(text) {
  const line = text.slice(0, 4000).split(/\r?\n/)[0]
  return SEPARATORS.reduce((best, one) => (line.split(one).length > line.split(best).length ? one : best), ',')
}
