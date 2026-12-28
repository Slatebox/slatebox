// Lucidchart and Lucidspark's CSV export (File › Export › CSV of shape data): shapes with their
// text, lines between them with their arrows and labels, and containers (Contained By) as frames.
// The CSV has no positions, so the notes are laid out again; a .vsdx export keeps them.
import { checkTime } from '../budget.mjs'
import { checkCounts, cleanText, refuse } from '../common.mjs'

export const sniffLucidCsv = (text) => /^﻿?"?Id"?,/i.test(text) && /line source/i.test(String(text).slice(0, 4000))

const MAX_ROWS = 20000
// More than any export holds in one cell, or in one row. (A cell is put together from pieces.)
const MAX_CELL = 1_000_000
const MAX_CELLS = 10_000

/** RFC 4180 rows, the empty ones left out; no more than one past `most`. separator: what stands between two cells. */
export function parseCsv(text, most = Infinity, separator = ',') {
  const rows = []
  const add = (row) => {
    if (row.some((value) => value !== '')) rows.push(row)
  }
  let row = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i]
    if (field.length > MAX_CELL || row.length > MAX_CELLS) refuse('This CSV holds a cell or a row too long for a Lucid export.', 'diagram_too_large')
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i += 1
        } else quoted = false
      } else field += c
    } else if (c === '"') quoted = true
    else if (c === separator) {
      row.push(field)
      field = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i += 1
      row.push(field)
      add(row)
      if (rows.length > most) return rows
      row = []
      field = ''
    } else field += c
  }
  if (field || row.length) {
    row.push(field)
    add(row)
  }
  return rows
}

function lucidShape(name = '') {
  const text = String(name).toLowerCase()
  if (/circle/.test(text)) return 'circle'
  if (/ellipse|oval|terminator/.test(text)) return 'ellipse'
  if (/diamond|decision/.test(text)) return 'diamond'
  if (/hexagon/.test(text)) return 'hexagon'
  if (/triangle/.test(text)) return 'triangle'
  if (/parallelogram|data/.test(text)) return 'parallelogram'
  if (/database|cylinder|rounded/.test(text)) return 'roundedrectangle'
  return 'rectangle'
}

export function parseLucidCsv(text) {
  const rows = parseCsv(String(text).replace(/^﻿/, ''), MAX_ROWS)
  if (rows.length < 2) refuse('The Lucid CSV holds no shapes.')
  const header = rows[0].map((h) => h.trim().toLowerCase())
  const col = (name) => header.indexOf(name)
  const id = col('id')
  const name = col('name')
  const source = col('line source')
  const destination = col('line destination')
  const containedBy = col('contained by')
  const sourceArrow = col('source arrow')
  const destinationArrow = col('destination arrow')
  if (id < 0 || name < 0 || source < 0 || destination < 0) refuse('This is not a Lucid CSV export (it needs the columns Id, Name, Line Source and Line Destination).')
  const textCols = header.map((h, k) => (/^text area \d+$/.test(h) ? k : -1)).filter((k) => k >= 0)
  if (rows.length > MAX_ROWS) refuse('The Lucid CSV holds more than 20,000 rows; a slate holds up to 1,000 notes.', 'diagram_too_large')
  const shapes = []
  const lines = []
  let title = null
  for (const row of rows.slice(1)) {
    checkTime()
    const kind = (row[name] || '').trim()
    // (a row may have fewer cells than the header)
    const said = []
    for (const k of textCols) {
      if (k >= row.length) break
      if (row[k]) said.push(row[k])
    }
    const words = cleanText(said.join('\n'))
    if (/^(page|document)$/i.test(kind)) {
      title = title || words || null
      continue
    }
    if (row[source] || row[destination] || /^line$/i.test(kind)) {
      if (row[source] && row[destination]) {
        const arrow = (value) => Boolean(value) && !/^none$/i.test(value)
        lines.push({ from: row[source], to: row[destination], label: words, startArrow: arrow(row[sourceArrow]), endArrow: destinationArrow < 0 ? true : arrow(row[destinationArrow]) })
      }
      continue
    }
    // Contained By: the containers a shape sits in (one id, or several separated by commas).
    const parents = containedBy < 0 ? [] : String(row[containedBy] || '').split(/[,;\s]+/).filter(Boolean)
    shapes.push({ key: row[id], text: words, kind, parents })
  }
  // A shape another sits in is a frame; each shape belongs to its nearest (last named) container.
  const containers = new Set(shapes.flatMap((s) => s.parents))
  const notes = []
  const groups = new Map()
  for (const shape of shapes) {
    if (containers.has(shape.key)) groups.set(shape.key, { key: shape.key, title: shape.text || shape.kind, members: [] })
    else notes.push({ key: shape.key, text: shape.text, shape: lucidShape(shape.kind), fill: '#ffffff' })
  }
  for (const shape of shapes) {
    const parent = [...shape.parents].reverse().find((p) => groups.has(p) && p !== shape.key)
    if (parent) groups.get(parent).members.push(shape.key)
  }
  checkCounts(notes.length + groups.size, lines.length)
  return {
    type: 'graph', title, positioned: false, direction: 'TB', notes, lines, groups: [...groups.values()],
    warnings: ['Lucid\'s CSV export holds no positions, so the notes are laid out again. Export as Visio (.vsdx) to keep them where they were.'],
  }
}
