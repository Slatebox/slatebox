// An Excel file (.xlsx, .xlsm) as tables: each sheet's rows as a person sees them, dates as dates and percentages as
// percentages. What is read is what the file stores: a formula is never worked out (its last value is), a macro never run, a
// link never followed. Merged cells: words are repeated over the cells they cover (a heading over four quarters, a name
// beside its rows), a number stands once, so no sum counts it twice. A hidden sheet, row or column is named, not read:
// whoever attaches the file may not know that it is there. Pure: bytes in, { sheets, left } out.
import { checkTime } from '../diagram-import/budget.mjs'
import { walk } from './walk.mjs'

export const XLSX_LIMITS = Object.freeze({ sheets: 20, cells: 200_000, rows: 2000, columns: 100, cellChars: 2000, chars: 4_000_000, repeated: 100_000 })

const part = (parts, name) => (parts.has(name) ? parts.get(name)().toString('utf8').replace(/^\ufeff/, '') : null)
const count = (n) => n.toLocaleString('en-US')

/** xl/_rels/workbook.xml.rels: id → the part's name. An address outside the file is no part. */
function partsById(parts) {
  const out = new Map()
  const xml = part(parts, 'xl/_rels/workbook.xml.rels')
  if (xml) walk(xml, { open(name, attrs) {
    if (name !== 'Relationship') return
    const { Id, Target = '', TargetMode } = attrs()
    if (TargetMode !== 'External') out.set(Id, Target.startsWith('/') ? Target.slice(1) : `xl/${Target}`)
  } })
  return out
}

function readWorkbook(parts) {
  const sheets = []
  let from1904 = false
  walk(part(parts, 'xl/workbook.xml'), { open(name, attrs) {
    if (name === 'workbookPr') from1904 = /^(?:1|true)$/.test(attrs().date1904 ?? '')
    if (name === 'sheet') { const a = attrs(); sheets.push({ name: String(a.name ?? '').slice(0, 60), id: a['r:id'] ?? a.id, hidden: /hidden/i.test(a.state ?? '') }) }
  } })
  return { sheets, from1904 }
}

/** The words the cells share, each with its pieces joined; how a word is said aloud (rPh) is no part of it. */
function sharedWords(parts) {
  const xml = part(parts, 'xl/sharedStrings.xml')
  const out = []
  if (!xml) return out
  let words = ''
  let inText = false
  let aloud = false
  walk(xml, {
    open(name) { if (name === 'si') words = ''; else if (name === 't') inText = true; else if (name === 'rPh') aloud = true },
    close(name) { if (name === 'si') out.push(words); else if (name === 't') inText = false; else if (name === 'rPh') aloud = false },
    text(more) { if (inText && !aloud && words.length < XLSX_LIMITS.cellChars) words = (words + more).slice(0, XLSX_LIMITS.cellChars) },
  })
  return out
}

// ---- how a number is shown -------------------------------------------------------------------------------------------

// The formats a file names by number alone (ECMA-376, 18.8.30).
const BUILT_IN = { 5: '$#,##0', 6: '$#,##0', 7: '$#,##0.00', 8: '$#,##0.00', 9: '0%', 10: '0.00%', 14: 'yyyy-mm-dd', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 18: 'h:mm', 19: 'h:mm:ss', 20: 'h:mm', 21: 'h:mm:ss', 22: 'yyyy-mm-dd h:mm', 45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mm:ss' }

/** What a format makes of a number: { kind: 'plain' | 'percent' | 'money' | 'date' | 'time' | 'moment' | 'span', places, sign }. */
export function formatKind(code) {
  const first = String(code ?? '').slice(0, 500).split(';')[0]
  const span = /\[(?:h+|m+|s+)\]/i.test(first)
  const money = /\[\$([^\]-]{1,4})/.exec(first)?.[1] ?? /"\s?([$€£¥₹]|[A-Z]{3})\s?"/.exec(first)?.[1] ?? /[$€£¥₹]/.exec(first.replace(/\[[^\]]*\]/g, ''))?.[0]
  const plain = first.replace(/"[^"]*"/g, '').replace(/\\./g, '').replace(/[_*]./g, '').replace(/\[[^\]]*\]/g, '').replace(/AM\/PM|A\/P/gi, '').replace(/general/gi, '').replace(/[eE][+-]/g, '')
  const places = /\.([0#?]+)/.exec(plain)?.[1].length ?? 0
  if (span) return { kind: 'span', places: 0 }
  if (/%/.test(plain)) return { kind: 'percent', places }
  const clock = /[hs]/i.test(plain)
  const day = /[dy]/i.test(plain) || (/m/i.test(plain) && !clock)
  if (day && clock) return { kind: 'moment', places: 0 }
  if (day) return { kind: 'date', places: 0 }
  if (clock) return { kind: 'time', places: 0 }
  return money ? { kind: 'money', places, sign: money } : { kind: 'plain', places }
}

function readFormats(parts) {
  const xml = part(parts, 'xl/styles.xml')
  const own = new Map()
  const cells = []
  let inCells = false
  if (xml) walk(xml, {
    open(name, attrs) {
      if (name === 'numFmt') { const a = attrs(); own.set(a.numFmtId, a.formatCode) }
      else if (name === 'cellXfs') inCells = true
      else if (name === 'xf' && inCells) cells.push(attrs().numFmtId ?? '0')
    },
    close(name) { if (name === 'cellXfs') inCells = false },
  })
  const kinds = new Map()
  return cells.map((id) => {
    if (!kinds.has(id)) kinds.set(id, formatKind(own.get(id) ?? BUILT_IN[id] ?? ''))
    return kinds.get(id)
  })
}

const two = (n) => String(n).padStart(2, '0')
// A number as it was typed: 0.1 + 0.2 is stored as 0.30000000000000004.
const tidy = (n) => (Number.isFinite(n) ? String(Number(n.toPrecision(15))) : '')

/** A stored number as a person sees it. Dates are written 2027-01-15, which no country reads another way. */
export function shownNumber(raw, format = { kind: 'plain' }, { from1904 = false } = {}) {
  const n = Number(raw)
  if (raw === '' || !Number.isFinite(n)) return String(raw ?? '')
  if (format.kind === 'percent') return `${tidy(Number((n * 100).toFixed(Math.min(10, Math.max(format.places, 0)))))}%`
  if (format.kind === 'money') return `${n < 0 ? '-' : ''}${format.sign}${/^[A-Z]{3}$/.test(format.sign) ? ' ' : ''}${tidy(Math.abs(n))}`
  if (format.kind === 'plain' || n < 0) return tidy(n)
  if (format.kind === 'span') { const s = Math.round(n * 86400); return `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}${s % 60 ? `:${two(s % 60)}` : ''}` }
  // (Excel counts February 29, 1900, a day there never was)
  const days = from1904 ? n + 1462 : n < 60 ? n + 1 : n
  if (days > 2_958_466) return tidy(n)
  const at = new Date(Math.round((days - 25569) * 86400) * 1000)
  const clock = `${two(at.getUTCHours())}:${two(at.getUTCMinutes())}${at.getUTCSeconds() ? `:${two(at.getUTCSeconds())}` : ''}`
  if (format.kind === 'time') return clock
  const date = `${at.getUTCFullYear()}-${two(at.getUTCMonth() + 1)}-${two(at.getUTCDate())}`
  return format.kind === 'moment' && clock !== '00:00' ? `${date} ${clock}` : date
}

// ---- a sheet ---------------------------------------------------------------------------------------------------------

/** 'AB12' → { row: 11, column: 27 }, or null. */
function placeOf(ref) {
  const m = /^\$?([A-Z]{1,3})\$?(\d{1,7})$/.exec(ref ?? '')
  if (!m) return null
  let column = 0
  for (const c of m[1]) column = column * 26 + c.charCodeAt(0) - 64
  return { row: Number(m[2]) - 1, column: column - 1 }
}

const words = (value) => String(value ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, XLSX_LIMITS.cellChars)

function readSheet(xml, { shared, formats, from1904, room, chars }) {
  const rows = [] // [row][column] = text
  const numbers = new Set() // 'row:column' of what is a number, which is never repeated over a merged area
  const merged = []
  let row = -1
  let column = -1
  let cell = null
  let into = null
  let filled = 0
  let used = 0
  let long = 0
  let wide = false
  let stopped = false
  const away = [] // [column] = true for a hidden one
  const hidden = { row: false, rows: new Set(), columns: new Set() }
  walk(xml, {
    open(name, attrs) {
      if (name === 'col') { const a = attrs(); if (isHidden(a, a.width)) for (let c = Math.max(1, Number(a.min)); c <= Math.min(Number(a.max), XLSX_LIMITS.columns); c += 1) away[c - 1] = true }
      else if (name === 'row') { const a = attrs(); const r = Number(a.r); row = Number.isInteger(r) && r > 0 ? r - 1 : row + 1; column = -1; hidden.row = isHidden(a, a.ht) }
      else if (name === 'c') {
        used += 1
        // (one long text may stand in every cell: what they hold together has a limit too)
        if (used > room || long > chars) { stopped = true; return false }
        const a = attrs()
        column = placeOf(a.r)?.column ?? column + 1
        cell = { type: a.t ?? 'n', format: formats[Number(a.s)], value: '' }
      } else if (cell && (name === 'v' || (name === 't' && cell.type === 'inlineStr'))) into = name
      else if (name === 'rPh') into = null
      else if (name === 'mergeCell') { const [from, to] = String(attrs().ref ?? '').split(':').map(placeOf); if (from && to) merged.push({ from, to }) }
      return undefined
    },
    close(name) {
      if (name === into) into = null
      if (name !== 'c' || !cell) return
      const { type, format, value } = cell
      cell = null
      const text = words(type === 's' ? shared[Number(value)] : type === 'b' ? (value === '1' ? 'TRUE' : 'FALSE') : type === 'n' || type === 'd' ? (type === 'd' ? value : shownNumber(value.trim(), format, { from1904 })) : value)
      if (!text) return
      if (hidden.row) { hidden.rows.add(row); return }
      filled = Math.max(filled, row + 1)
      if (column >= XLSX_LIMITS.columns) { wide = true; return }
      if (away[column]) { hidden.columns.add(column); return }
      // (title rows and empty ones are taken out below: a little more than is kept)
      if (row >= XLSX_LIMITS.rows + 200) return
      ;(rows[row] ??= [])[column] = text
      long += text.length
      if (type === 'n') numbers.add(`${row}:${column}`)
    },
    text(more) { if (into && cell && cell.value.length < XLSX_LIMITS.cellChars) cell.value += more },
  })
  long += spread(rows, merged, numbers, Math.min(chars - long, XLSX_LIMITS.repeated))
  const shown = hidden.columns.size ? rows.map((line) => Array.from(line, (text) => text).filter((_, c) => !hidden.columns.has(c))) : rows
  return { rows: shown, filled, used, long, wide, stopped, hidden: { rows: hidden.rows.size, columns: hidden.columns.size } }
}

// Hidden by its mark, or by having no height or width.
const isHidden = ({ hidden }, size) => /^(?:1|true)$/.test(hidden ?? '') || (size !== undefined && Number(size) === 0)

// The words of a merged area over all of it, as far as the sheet has rows and there is room for them. → the characters added
function spread(rows, merged, numbers, chars) {
  let room = 20_000
  let added = 0
  for (const { from, to } of merged.slice(0, 5000)) {
    const text = rows[from.row]?.[from.column]
    if (!text || numbers.has(`${from.row}:${from.column}`)) continue
    // (a line over the whole table is its title: once is enough)
    if (from.row === to.row && from.row === firstFilled(rows) && rows[from.row].filter(Boolean).length === 1) continue
    for (let r = from.row; r <= Math.min(to.row, rows.length - 1); r += 1) {
      for (let c = from.column; c <= Math.min(to.column, XLSX_LIMITS.columns - 1); c += 1) {
        if (--room < 0 || added + text.length > chars) return added
        if (rows[r] && rows[r][c] === undefined) { rows[r][c] = text; added += text.length }
      }
    }
  }
  return added
}
const firstFilled = (rows) => rows.findIndex((row) => row?.some(Boolean))

/**
 * Rows as a table: { title?, columns, rows, more }. The columns are the first row that is about as wide as the table; a line or
 * two above it are its title. rowsIn: how many rows the sheet has in all.
 */
export function tableOf(raw, { rowsIn = raw.length, most = XLSX_LIMITS.rows } = {}) {
  const all = []
  for (let r = 0; r < raw.length; r += 1) if (raw[r]?.some(Boolean)) all.push({ at: r, row: Array.from(raw[r], (cell) => cell ?? '') })
  if (!all.length) return null
  const width = (row) => row.filter(Boolean).length
  const widest = Math.max(...all.slice(0, 12).map(({ row }) => width(row)))
  const head = Math.max(0, all.findIndex(({ row }) => width(row) >= Math.max(1, Math.ceil(widest * 0.6))))
  const title = all.slice(0, head).map(({ row }) => row.filter(Boolean).join(' ')).join('\n').slice(0, 1000)
  const body = all.slice(head + 1)
  const kept = body.slice(0, most)
  // empty columns at the left and the right are no part of the table
  const lines = [all[head].row, ...kept.map(({ row }) => row)]
  let from = Infinity
  let to = 0
  for (const line of lines) for (let c = 0; c < line.length; c += 1) if (line[c]) { from = Math.min(from, c); to = Math.max(to, c + 1) }
  const cut = (line) => Array.from({ length: to - from }, (_, c) => line[from + c] ?? '')
  const last = kept.at(-1)?.at ?? all[head].at
  return { ...(title && { title }), columns: cut(lines[0]), rows: lines.slice(1).map(cut), more: Math.max(body.length - kept.length, kept.length < most && rowsIn <= raw.length ? 0 : rowsIn - last - 1) }
}

/** The file's parts (zip.mjs readZip) → { sheets: [{ name, title?, columns, rows, more }], left: [what was not read] }. */
export function readXlsx(parts) {
  const book = readWorkbook(parts)
  const byId = partsById(parts)
  const shared = sharedWords(parts)
  const formats = readFormats(parts)
  const seen = book.sheets.filter(({ hidden }) => !hidden)
  const left = []
  const hidden = book.sheets.length - seen.length
  if (hidden) left.push(hidden === 1 ? 'a hidden sheet' : `${count(hidden)} hidden sheets`)
  if (seen.length > XLSX_LIMITS.sheets) left.push(`the sheets after the first ${XLSX_LIMITS.sheets} of ${count(seen.length)}`)
  const sheets = []
  let room = XLSX_LIMITS.cells
  let chars = XLSX_LIMITS.chars
  for (const { name, id } of seen.slice(0, XLSX_LIMITS.sheets)) {
    checkTime()
    const xml = part(parts, byId.get(id))
    if (xml === null) continue
    if (room <= 0 || chars <= 0) { left.push(`the sheet ${name}`); continue }
    const { rows, filled, used, long, wide, stopped, hidden: away } = readSheet(xml, { shared, formats, from1904: book.from1904, room, chars })
    room -= used
    chars -= long
    for (const [n, what] of [[away.rows, 'row'], [away.columns, 'column']]) if (n) left.push(`${n === 1 ? `a hidden ${what}` : `${count(n)} hidden ${what}s`} of ${name}`)
    const table = tableOf(rows, { rowsIn: filled })
    if (!table) continue
    sheets.push({ name, ...table })
    if (stopped) left.push(`the rows of ${name} after row ${count(filled)}`)
    else if (table.more) left.push(`${count(table.more)} more rows of ${name}`)
    if (wide) left.push(`the columns of ${name} after the first ${XLSX_LIMITS.columns}`)
  }
  return { sheets, left }
}
