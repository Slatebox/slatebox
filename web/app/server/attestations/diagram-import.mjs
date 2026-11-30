// Diagrams from other tools, read into one plain graph and drawn as real notes and lines: draw.io
// (.drawio and its .xml export, compressed or not), Visio (.vsdx) and Lucid (its CSV export; a
// Lucid diagram exported as .vsdx is read as Visio). Pure: bytes in, operation plans out. The
// plans are the ones every import and agent sends (slateboxjs applyPlanToJSON), so an imported
// diagram is an ordinary slate that can be edited and signed off.
//
// graph: { title, notes: [{ key, text, shape, x?, y?, width?, height?, fill?, stroke?, color?, frame? }],
//          lines: [{ from, to, label?, startArrow?, endArrow?, dashed? }], warnings: [], positioned }
import { inflateRawSync } from 'node:zlib'
import { parseXml, elements, first, descendants, textOf, localName, XmlError } from './xml.mjs'
import { readZip, ZipError } from './zip.mjs'
import { layoutDiagram, noteSize } from '../../imports/api/common/mermaid/layout.mjs'
import { FRAME_STYLE, NOTE_STYLE, OPERATIONS_PER_PLAN } from '../../imports/api/common/mermaid/plan.mjs'

export const IMPORT_FORMATS = Object.freeze({
  drawio: { label: 'draw.io', extensions: ['.drawio', '.xml'] },
  visio: { label: 'Visio', extensions: ['.vsdx'] },
  lucid: { label: 'Lucid', extensions: ['.csv'] },
})
export const IMPORT_LIMITS = Object.freeze({ bytes: 5 * 1024 * 1024, notes: 1000, lines: 5000 })
export const IMPORT_ORIGIN = Object.freeze({ x: 5000, y: 5000 })

export class DiagramImportError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'DiagramImportError'
    this.code = code
  }
}
const refuse = (message, code = 'diagram_invalid') => {
  throw new DiagramImportError(code, message)
}

const COLOR = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/
const color = (value) => {
  const text = String(value ?? '').trim()
  if (COLOR.test(text)) return text.toLowerCase()
  const rgb = /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/i.exec(text)
  if (rgb) return `#${rgb.slice(1, 4).map((v) => Math.min(255, Number(v)).toString(16).padStart(2, '0')).join('')}`
  return undefined
}

// HTML labels (draw.io html=1, Lucid rich text) as plain lines.
export function plainText(value) {
  return String(value ?? '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(div|p|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 10000)
}

// ------------------------------------------------------------------ draw.io

function styleMap(style) {
  const map = {}
  for (const part of String(style || '').split(';')) {
    if (!part) continue
    const at = part.indexOf('=')
    if (at < 0) map[part.trim()] = true
    else map[part.slice(0, at).trim()] = part.slice(at + 1).trim()
  }
  return map
}

function drawioShape(style) {
  const shape = String(style.shape || '').toLowerCase()
  if (style.ellipse || shape === 'ellipse' || style.perimeter === 'ellipsePerimeter') return style.aspect === 'fixed' ? 'circle' : 'ellipse'
  if (style.rhombus || shape === 'rhombus') return 'diamond'
  if (style.triangle || shape === 'triangle') return 'triangle'
  if (style.hexagon || shape === 'hexagon') return 'hexagon'
  if (shape === 'parallelogram' || style.parallelogram) return 'parallelogram'
  if (shape === 'trapezoid' || style.trapezoid) return 'trapezium'
  if (shape === 'singlearrow' || shape === 'flexarrow') return 'rarrow'
  if (shape === 'mxgraph.basic.star' || style.star) return 'star'
  if (style.rounded === '1' || shape === 'process' || shape.startsWith('cylinder') || shape === 'datastore') return 'roundedrectangle'
  return 'rectangle'
}

// A diagram's model: inline, or compressed (base64 of raw deflate of the URI-encoded XML).
function diagramModel(diagram) {
  const inline = first(diagram, 'mxGraphModel')
  if (inline) return inline
  const packed = textOf(diagram).trim()
  if (!packed) return null
  let xml
  try {
    const inflated = inflateRawSync(Buffer.from(packed, 'base64'), { maxOutputLength: 32 * 1024 * 1024 }).toString('utf8')
    xml = decodeURIComponent(inflated)
  } catch {
    refuse('A page of the draw.io file could not be unpacked.')
  }
  return parseXml(xml)
}

function drawioPage(model, page, offsetX, warnings) {
  const root = first(model, 'root')
  if (!root) return { notes: [], lines: [], width: 0 }
  // Cells, each possibly wrapped in <UserObject> or <object> carrying the label.
  const cells = []
  for (const child of elements(root)) {
    const name = localName(child.name)
    if (name === 'mxCell') cells.push({ cell: child, label: child.attrs.value })
    else if (name === 'UserObject' || name === 'object') {
      const inner = first(child, 'mxCell')
      if (inner) cells.push({ cell: { ...inner, attrs: { ...inner.attrs, id: child.attrs.id } }, label: child.attrs.label ?? inner.attrs.value, link: child.attrs.link })
    }
  }
  const byId = new Map(cells.map((c) => [c.cell.attrs.id, c]))
  const geometry = (cell) => {
    const g = first(cell, 'mxGeometry')
    const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0)
    return g ? { x: num(g.attrs.x), y: num(g.attrs.y), width: num(g.attrs.width), height: num(g.attrs.height), relative: g.attrs.relative === '1' } : null
  }
  // A vertex inside a container is placed relative to it: add every vertex parent's offset.
  const absolute = new Map()
  const place = (id, depth = 0) => {
    if (absolute.has(id)) return absolute.get(id)
    const entry = byId.get(id)
    if (!entry || entry.cell.attrs.vertex !== '1' || depth > 100) return { x: 0, y: 0 }
    const g = geometry(entry.cell) || { x: 0, y: 0 }
    const parent = place(entry.cell.attrs.parent, depth + 1)
    const at = { x: g.x + parent.x, y: g.y + parent.y }
    absolute.set(id, at)
    return at
  }
  const notes = []
  const lines = []
  const edgeLabels = new Map()
  let maxX = 0
  for (const { cell, label, link } of cells) {
    const a = cell.attrs
    const style = styleMap(a.style)
    if (a.vertex === '1') {
      const parent = byId.get(a.parent)
      // A label sitting on a line (a vertex whose parent is an edge) is that line's label.
      if (parent?.cell.attrs.edge === '1') {
        const text = plainText(label)
        if (text) edgeLabels.set(a.parent, [edgeLabels.get(a.parent), text].filter(Boolean).join(' '))
        continue
      }
      const g = geometry(cell)
      if (!g || g.width <= 0 || g.height <= 0) continue
      const at = place(a.id)
      const text = plainText(label)
      const isText = Boolean(style.text) && !style.fillColor
      const frame = Boolean(style.swimlane || style.container === '1' || style.group)
      if (style.group && !text) continue
      maxX = Math.max(maxX, at.x + g.width)
      notes.push({
        key: `${page}:${a.id}`,
        text,
        shape: frame ? 'rectangle' : drawioShape(style),
        x: at.x + offsetX,
        y: at.y,
        width: g.width,
        height: g.height,
        fill: style.fillColor === 'none' ? undefined : color(style.fillColor),
        stroke: color(style.strokeColor),
        color: color(style.fontColor),
        ...(isText && { textOnly: true }),
        ...(frame && { frame: true }),
        ...(typeof link === 'string' && /^https:\/\//.test(link) && { link }),
      })
    } else if (a.edge === '1') {
      if (!a.source || !a.target) {
        warnings.add('Lines with a loose end are left out: a line on a slate joins two notes.')
        continue
      }
      lines.push({
        key: a.id,
        from: `${page}:${a.source}`,
        to: `${page}:${a.target}`,
        label: plainText(label),
        startArrow: Boolean(style.startArrow && style.startArrow !== 'none'),
        endArrow: style.endArrow !== 'none',
        dashed: style.dashed === '1',
      })
    }
  }
  for (const line of lines) {
    const extra = edgeLabels.get(line.key)
    if (extra) line.label = [line.label, extra].filter(Boolean).join(' ')
  }
  return { notes, lines, width: maxX }
}

export function parseDrawio(text) {
  const doc = parseXml(text)
  const name = localName(doc.name)
  const pages = name === 'mxfile' ? elements(doc, 'diagram') : name === 'mxGraphModel' ? [{ attrs: { name: '' }, children: [doc] }] : null
  if (!pages) refuse('This is not a draw.io diagram (no <mxfile> or <mxGraphModel>).')
  if (!pages.length) refuse('The draw.io file holds no pages.')
  const warnings = new Set()
  const notes = []
  const lines = []
  let offsetX = 0
  pages.forEach((page, k) => {
    const model = diagramModel(page)
    if (!model) return
    const drawn = drawioPage(model, k, offsetX, warnings)
    if (pages.length > 1 && drawn.notes.length) {
      // Pages side by side, each under its name.
      const minY = Math.min(...drawn.notes.map((n) => n.y))
      notes.push({ key: `page:${k}`, text: page.attrs.name || `Page ${k + 1}`, shape: 'rectangle', x: offsetX, y: minY - 70, width: 260, height: 50, textOnly: true })
    }
    notes.push(...drawn.notes)
    lines.push(...drawn.lines)
    offsetX += drawn.width + 300
  })
  return { title: pages[0].attrs?.name || null, notes, lines, warnings: [...warnings], positioned: true }
}

// ------------------------------------------------------------------ Visio

const INCH = 96
const cellsOf = (shape) => {
  const cells = {}
  for (const cell of elements(shape, 'Cell')) cells[cell.attrs.N] = cell.attrs.V
  return cells
}

function visioShape(nameU = '') {
  const name = String(nameU).toLowerCase()
  if (/circle/.test(name)) return 'circle'
  if (/ellipse|oval|terminator|start\/end/.test(name)) return 'ellipse'
  if (/diamond|decision/.test(name)) return 'diamond'
  if (/triangle/.test(name)) return 'triangle'
  if (/hexagon|preparation/.test(name)) return 'hexagon'
  if (/parallelogram|data\b|input/.test(name)) return 'parallelogram'
  if (/trapez|manual operation/.test(name)) return 'trapezium'
  if (/star/.test(name)) return 'star'
  if (/arrow/.test(name)) return 'rarrow'
  if (/rounded|process|database|cylinder|server|storage/.test(name)) return 'roundedrectangle'
  return 'rectangle'
}

function visioColor(value) {
  const text = String(value ?? '').trim()
  return color(text)
}

// The masters a page's shapes inherit from: id → { nameU, cells }.
function readMasters(parts, read) {
  const masters = new Map()
  const list = parts.has('visio/masters/masters.xml') ? parseXml(read('visio/masters/masters.xml')) : null
  if (!list) return masters
  const rels = new Map()
  if (parts.has('visio/masters/_rels/masters.xml.rels')) {
    for (const rel of descendants(parseXml(read('visio/masters/_rels/masters.xml.rels')), 'Relationship')) rels.set(rel.attrs.Id, rel.attrs.Target)
  }
  for (const master of elements(list, 'Master')) {
    const relId = first(master, 'Rel')?.attrs['r:id']
    const target = rels.get(relId)
    let cells = {}
    if (target && parts.has(`visio/masters/${target}`)) {
      const shape = descendants(parseXml(read(`visio/masters/${target}`)), 'Shape')[0]
      if (shape) cells = cellsOf(shape)
    }
    masters.set(master.attrs.ID, { nameU: master.attrs.NameU || master.attrs.Name || '', cells })
  }
  return masters
}

function visioPage(xml, page, offsetX, masters, warnings) {
  const contents = parseXml(xml)
  const notes = []
  const lines = []
  const connectors = new Map()
  const textOfShape = (shape) => plainText(textOf(first(shape, 'Text') || { children: [] }).replace(/\r\n?/g, '\n'))
  const walk = (shape, origin) => {
    const master = masters.get(shape.attrs.Master) || { nameU: '', cells: {} }
    const cells = { ...master.cells, ...cellsOf(shape) }
    const num = (key, fallback = 0) => (Number.isFinite(Number(cells[key])) ? Number(cells[key]) : fallback)
    const id = `${page}:${shape.attrs.ID}`
    if (cells.BeginX !== undefined && cells.EndX !== undefined && shape.attrs.Type !== 'Group') {
      connectors.set(shape.attrs.ID, { id, label: textOfShape(shape), dashed: num('LinePattern', 1) > 1, endArrow: num('EndArrow') > 0, startArrow: num('BeginArrow') > 0 })
      return
    }
    const width = num('Width')
    const height = num('Height')
    const left = origin.x + num('PinX') - num('LocPinX', width / 2)
    const bottom = origin.y + num('PinY') - num('LocPinY', height / 2)
    const children = first(shape, 'Shapes')
    if (shape.attrs.Type === 'Group' && children) {
      const text = textOfShape(shape)
      if (text) notes.push({ key: id, text, shape: 'rectangle', x: left * INCH + offsetX, y: -(bottom + height) * INCH, width: width * INCH, height: height * INCH, frame: true })
      for (const child of elements(children, 'Shape')) walk(child, { x: left, y: bottom })
      return
    }
    if (width <= 0 || height <= 0) return
    notes.push({
      key: id,
      text: textOfShape(shape),
      shape: visioShape(shape.attrs.NameU || master.nameU),
      x: left * INCH + offsetX,
      y: -(bottom + height) * INCH,
      width: width * INCH,
      height: height * INCH,
      fill: num('FillPattern', 1) === 0 ? undefined : visioColor(cells.FillForegnd),
      stroke: visioColor(cells.LineColor),
    })
  }
  const shapes = first(contents, 'Shapes')
  for (const shape of elements(shapes, 'Shape')) walk(shape, { x: 0, y: 0 })
  // A connector's ends: Connect rows naming its BeginX and EndX and the shapes they are glued to.
  const ends = new Map()
  for (const connect of descendants(contents, 'Connect')) {
    const connector = connectors.get(connect.attrs.FromSheet)
    if (!connector) continue
    const end = ends.get(connect.attrs.FromSheet) || {}
    if (/^Begin/.test(connect.attrs.FromCell || '')) end.from = `${page}:${connect.attrs.ToSheet}`
    else if (/^End/.test(connect.attrs.FromCell || '')) end.to = `${page}:${connect.attrs.ToSheet}`
    ends.set(connect.attrs.FromSheet, end)
  }
  for (const [sheet, connector] of connectors) {
    const end = ends.get(sheet)
    if (!end?.from || !end?.to) {
      warnings.add('Lines with a loose end are left out: a line on a slate joins two notes.')
      continue
    }
    lines.push({ from: end.from, to: end.to, label: connector.label, dashed: connector.dashed, endArrow: connector.endArrow, startArrow: connector.startArrow })
  }
  const maxX = notes.reduce((m, n) => Math.max(m, n.x - offsetX + n.width), 0)
  return { notes, lines, width: maxX }
}

export function parseVsdx(buffer) {
  let parts
  try {
    parts = readZip(buffer)
  } catch (error) {
    refuse(error instanceof ZipError ? `This is not a Visio file: ${error.message}` : 'This is not a Visio file.')
  }
  const read = (name) => {
    try {
      return parts.get(name)().toString('utf8')
    } catch (error) {
      return refuse(`A part of the Visio file could not be read (${name}).`)
    }
  }
  const pageNames = [...parts.keys()].filter((name) => /^visio\/pages\/page\d+\.xml$/.test(name))
    .sort((a, b) => Number(/(\d+)\.xml$/.exec(a)[1]) - Number(/(\d+)\.xml$/.exec(b)[1]))
  if (!pageNames.length) refuse('This is not a Visio drawing (.vsdx): it holds no pages.')
  const masters = readMasters(parts, read)
  const titles = []
  if (parts.has('visio/pages/pages.xml')) for (const p of elements(parseXml(read('visio/pages/pages.xml')), 'Page')) titles.push(p.attrs.NameU || p.attrs.Name || '')
  const warnings = new Set()
  const notes = []
  const lines = []
  let offsetX = 0
  pageNames.forEach((name, k) => {
    const drawn = visioPage(read(name), k, offsetX, masters, warnings)
    if (pageNames.length > 1 && drawn.notes.length) {
      const minY = Math.min(...drawn.notes.map((n) => n.y))
      notes.push({ key: `page:${k}`, text: titles[k] || `Page ${k + 1}`, shape: 'rectangle', x: offsetX, y: minY - 70, width: 260, height: 50, textOnly: true })
    }
    notes.push(...drawn.notes)
    lines.push(...drawn.lines)
    offsetX += drawn.width + 300
  })
  return { title: titles[0] || null, notes, lines, warnings: [...warnings], positioned: true }
}

// ------------------------------------------------------------------ Lucid (CSV export)

/** RFC 4180 rows. */
export function parseCsv(text) {
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i]
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i += 1
        } else quoted = false
      } else field += c
    } else if (c === '"') quoted = true
    else if (c === ',') {
      row.push(field)
      field = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i += 1
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else field += c
  }
  if (field || row.length) {
    row.push(field)
    rows.push(row)
  }
  return rows.filter((r) => r.some((value) => value !== ''))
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
  const rows = parseCsv(String(text).replace(/^﻿/, ''))
  if (rows.length < 2) refuse('The Lucid CSV holds no shapes.')
  const header = rows[0].map((h) => h.trim().toLowerCase())
  const col = (name) => header.indexOf(name)
  const id = col('id')
  const name = col('name')
  const source = col('line source')
  const destination = col('line destination')
  if (id < 0 || name < 0 || source < 0 || destination < 0) refuse('This is not a Lucid CSV export (it needs the columns Id, Name, Line Source and Line Destination).')
  const textCols = header.map((h, k) => (/^text area \d+$/.test(h) ? k : -1)).filter((k) => k >= 0)
  const notes = []
  const lines = []
  let title = null
  for (const row of rows.slice(1)) {
    const kind = (row[name] || '').trim()
    const text = plainText(textCols.map((k) => row[k] || '').filter(Boolean).join('\n'))
    if (/^(page|document)$/i.test(kind)) {
      title = title || text || null
      continue
    }
    if (row[source] || row[destination] || /^line$/i.test(kind)) {
      if (row[source] && row[destination]) {
        const arrow = (value) => Boolean(value) && !/^none$/i.test(value)
        lines.push({ from: row[source], to: row[destination], label: text, startArrow: arrow(row[col('source arrow')]), endArrow: col('destination arrow') < 0 ? true : arrow(row[col('destination arrow')]) })
      }
      continue
    }
    notes.push({ key: row[id], text, shape: lucidShape(kind) })
  }
  return { title, notes, lines, warnings: ['Lucid\'s CSV export holds no positions, so the notes are laid out again. Export as Visio (.vsdx) to keep them where they were.'], positioned: false }
}

// ------------------------------------------------------------------ reading a file

/** The format a file name names, or null. */
export function formatOf(fileName = '', given) {
  if (given && Object.hasOwn(IMPORT_FORMATS, given)) return given
  const lower = String(fileName).toLowerCase()
  for (const [format, spec] of Object.entries(IMPORT_FORMATS)) if (spec.extensions.some((ext) => lower.endsWith(ext))) return format
  return null
}

/** bytes (Buffer) → graph. */
export function readDiagram(format, bytes) {
  if (!Buffer.isBuffer(bytes) || !bytes.length) refuse('The file is empty.')
  if (bytes.length > IMPORT_LIMITS.bytes) refuse('The file is larger than 5 MB.', 'diagram_too_large')
  try {
    if (format === 'drawio') return parseDrawio(bytes.toString('utf8'))
    if (format === 'visio') return parseVsdx(bytes)
    if (format === 'lucid') return parseLucidCsv(bytes.toString('utf8'))
  } catch (error) {
    if (error instanceof XmlError) refuse(`The file could not be read: ${error.message}`)
    throw error
  }
  return refuse('Choose a draw.io (.drawio, .xml), Visio (.vsdx) or Lucid (.csv) file.', 'diagram_unsupported')
}

// ------------------------------------------------------------------ the plans

const clamp = (value, low, high) => Math.min(high, Math.max(low, Math.round(value)))

/**
 * A graph as operation plans for a new slate: frames first (behind), then notes, then lines.
 * → { plans, notes, lines, created, warnings, title }
 */
export function graphPlans(graph, { origin = IMPORT_ORIGIN } = {}) {
  const warnings = [...(graph.warnings || [])]
  let notes = graph.notes.filter((note) => note && note.key !== undefined)
  if (!notes.length) refuse('The diagram holds no shapes to draw.', 'diagram_empty')
  if (notes.length > IMPORT_LIMITS.notes) refuse(`The diagram holds ${notes.length} shapes; a slate takes ${IMPORT_LIMITS.notes}.`, 'diagram_too_large')
  if (graph.lines.length > IMPORT_LIMITS.lines) refuse(`The diagram holds ${graph.lines.length} lines; a slate takes ${IMPORT_LIMITS.lines}.`, 'diagram_too_large')
  notes = notes.map((note) => (note.width && note.height ? note : { ...note, ...noteSize(note.text, note.shape) }))
  if (!graph.positioned) {
    const layout = layoutDiagram({
      nodes: notes.map((note, order) => ({ id: String(note.key), width: note.width, height: note.height, order })),
      edges: graph.lines.map((line) => ({ from: String(line.from), to: String(line.to), label: line.label || '' })),
      direction: 'TB',
    })
    notes = notes.map((note) => ({ ...note, ...layout.nodes.get(String(note.key)) }))
  }
  const minX = Math.min(...notes.map((n) => n.x))
  const minY = Math.min(...notes.map((n) => n.y))
  // Frames behind what they hold: larger frames first, then the notes in the file's order.
  const ordered = [...notes.filter((n) => n.frame).sort((a, b) => b.width * b.height - a.width * a.height), ...notes.filter((n) => !n.frame)]
  const ids = new Map()
  ordered.forEach((note, k) => ids.set(String(note.key), `n${k + 1}`))
  const operations = []
  for (const note of ordered) {
    const style = note.frame
      ? { ...FRAME_STYLE }
      : note.textOnly
        ? { backgroundColor: '#ffffff', borderWidth: 0, foregroundColor: note.color || '#1f2933', opacity: 0 }
        : {
            backgroundColor: note.fill || (note.fill === undefined && (note.stroke || note.color) ? '#ffffff' : NOTE_STYLE.backgroundColor),
            ...(note.stroke && { borderColor: note.stroke }),
            foregroundColor: note.color || '#000000',
          }
    if (note.link) style.link = note.link
    operations.push({
      kind: 'add_nodes',
      count: 1,
      ids: [ids.get(String(note.key))],
      shape: note.shape || 'rectangle',
      text: (note.text || '').slice(0, 10000),
      x: clamp(origin.x + note.x - minX, -1e6, 1e6),
      y: clamp(origin.y + note.y - minY, -1e6, 1e6),
      width: clamp(note.width, 20, 5000),
      height: clamp(note.height, 20, 5000),
      style,
    })
  }
  const pairs = new Set()
  let loose = 0
  let repeated = 0
  for (const line of graph.lines) {
    const from = ids.get(String(line.from))
    const to = ids.get(String(line.to))
    if (!from || !to || from === to) {
      loose += 1
      continue
    }
    const pair = `${from}>${to}`
    if (pairs.has(pair)) {
      repeated += 1
      continue
    }
    pairs.add(pair)
    const style = { showChildArrow: line.endArrow !== false, showParentArrow: Boolean(line.startArrow) }
    if (line.label) style.label = String(line.label).slice(0, 500)
    if (line.dashed) style.lineDash = 'dashed'
    operations.push({ kind: 'connect_nodes', from: { ids: [from] }, to: { ids: [to] }, ids: [`${from}->${to}`], style })
  }
  if (loose) warnings.push(`${loose} line${loose === 1 ? '' : 's'} not joining two shapes ${loose === 1 ? 'is' : 'are'} left out.`)
  if (repeated) warnings.push(`${repeated} line${repeated === 1 ? '' : 's'} repeating another ${repeated === 1 ? 'was' : 'were'} drawn once.`)
  const plans = []
  for (let start = 0; start < operations.length; start += OPERATIONS_PER_PLAN) {
    plans.push({ message: start === 0 ? `Imported a diagram: ${ordered.length} notes.` : 'Imported a diagram (continued).', operations: operations.slice(start, start + OPERATIONS_PER_PLAN) })
  }
  return {
    plans,
    notes: ordered.length,
    lines: operations.filter((op) => op.kind === 'connect_nodes').length,
    created: ordered.map((note) => ids.get(String(note.key))),
    warnings,
    title: graph.title || null,
  }
}
