// Visio (.vsdx, and a Lucid, draw.io or OmniGraffle diagram exported as .vsdx): every page's shapes
// where they were drawn (inches as 96 px, y down), with their fill and line colors, master shapes'
// names and cells inherited, groups as frames, and connectors glued at both ends as lines with
// their text, arrows and dashes. A picture (a Foreign shape: its ForeignData names a media part of the
// file, visio/media/...) is a photo note where it was drawn (pictures.mjs): a part larger than a
// picture may be is never unpacked, and an EMF or other drawing is left out and named. Theme colors
// Visio computes at draw time fall back to the defaults. The old binary .vsd and XML .vdx are refused
// with what to do instead.
import { parseXml, elements, first, descendants, textOf } from '../xml.mjs'
import { readZip, ZipError } from '../zip.mjs'
import { checkCounts, cleanText, color, refuse, sideBySide } from '../common.mjs'
import { checkTime, IMPORT_BUDGET } from '../budget.mjs'
import { pictureTaker } from '../pictures.mjs'

const OLE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])
export const isOle = (bytes) => Buffer.isBuffer(bytes) && bytes.length > 8 && bytes.subarray(0, 8).equals(OLE)
export const sniffVdx = (text) => /^\s*(<\?xml[^>]*\?>\s*)?<VisioDocument\b/.test(text)
export const LEGACY_VISIO = 'This is an older Visio file (.vsd or .vdx). Open it in Visio and save it as a .vsdx drawing, then import that.'


const INCH = 96
// The cells this reader uses; a shape's or a master's others are never kept.
const USED = new Set(['BeginX', 'EndX', 'LinePattern', 'EndArrow', 'BeginArrow', 'Width', 'Height', 'PinX', 'PinY', 'LocPinX', 'LocPinY', 'LineColor', 'FillPattern', 'FillForegnd'])
const cellsOf = (shape) => {
  const cells = new Map()
  for (const cell of elements(shape, 'Cell')) if (USED.has(cell.attrs.N)) cells.set(cell.attrs.N, cell.attrs.V)
  return cells
}
const NO_CELLS = new Map()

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

// The masters a page's shapes inherit from: id → { nameU, cells, text }. Each master part is read
// once however many masters name it, and a file naming more masters than any stencil holds is refused.
const MAX_MASTERS = 2000
function readMasters(parts, read) {
  const masters = new Map()
  const list = parts.has('visio/masters/masters.xml') ? parseXml(read('visio/masters/masters.xml')) : null
  if (!list) return masters
  const rels = new Map()
  if (parts.has('visio/masters/_rels/masters.xml.rels')) {
    for (const rel of descendants(parseXml(read('visio/masters/_rels/masters.xml.rels')), 'Relationship')) rels.set(rel.attrs.Id, rel.attrs.Target)
  }
  const listed = elements(list, 'Master')
  if (listed.length > MAX_MASTERS) refuse(`The Visio file lists ${listed.length.toLocaleString('en-US')} master shapes; Slatebox reads files with up to ${MAX_MASTERS.toLocaleString('en-US')}.`, 'diagram_too_large')
  const byTarget = new Map()
  for (const master of listed) {
    checkTime()
    const relId = first(master, 'Rel')?.attrs['r:id']
    const target = rels.get(relId)
    let read1 = { cells: NO_CELLS, text: '' }
    if (target && parts.has(`visio/masters/${target}`)) {
      if (!byTarget.has(target)) {
        const shapes = descendants(parseXml(read(`visio/masters/${target}`)), 'Shape')
        const top = shapes[0]
        // A stencil shape's words may sit on its top shape or on one of its sub-shapes.
        const text = shapes.map((shape) => textOfShape(shape)).find(Boolean) || ''
        byTarget.set(target, { cells: top ? cellsOf(top) : NO_CELLS, text })
      }
      read1 = byTarget.get(target)
    }
    masters.set(master.attrs.ID, { nameU: master.attrs.NameU || master.attrs.Name || '', ...read1 })
  }
  return masters
}

// A shape's words: XML text, already plain ("<" as written).
const textOfShape = (shape) => cleanText(textOf(first(shape, 'Text') || { children: [] }))

function visioPage(xml, page, masters, warnings, pictures, media, before = { notes: 0, lines: 0 }) {
  const contents = parseXml(xml)
  // Counted before anything is worked out: the connectors glued on the page, and its other shapes (each is at most
  // one note, a group's own shapes aside).
  const connected = new Set(descendants(contents, 'Connect').map((connect) => connect.attrs.FromSheet))
  const top = elements(first(contents, 'Shapes'), 'Shape').length
  checkCounts(before.notes + Math.max(0, top - connected.size), before.lines + connected.size)
  const notes = []
  const lines = []
  const connectors = new Map()
  // The shapes connectors are glued to: a group one is glued to is drawn as one note, so the line has its end.
  const glued = new Set(descendants(contents, 'Connect').map((connect) => connect.attrs.ToSheet))
  // Words anywhere in a group (a stencil's label often sits on a sub-shape).
  const wordsIn = (shape) => textOfShape(shape) || descendants(shape, 'Shape').map(textOfShape).find(Boolean) || ''
  const walk = (shape, origin) => {
    checkTime()
    const master = masters.get(shape.attrs.Master) || { nameU: '', cells: NO_CELLS, text: '' }
    // a cell is the shape's own, else its master's
    const own = cellsOf(shape)
    const cell = (key) => (own.has(key) ? own.get(key) : master.cells.get(key))
    const num = (key, fallback = 0) => (Number.isFinite(Number(cell(key))) ? Number(cell(key)) : fallback)
    const id = `${page}:${shape.attrs.ID}`
    if (cell('BeginX') !== undefined && cell('EndX') !== undefined && shape.attrs.Type !== 'Group') {
      connectors.set(shape.attrs.ID, { id, label: textOfShape(shape), dashed: num('LinePattern', 1) > 1, endArrow: num('EndArrow') > 0, startArrow: num('BeginArrow') > 0 })
      return
    }
    const width = num('Width')
    const height = num('Height')
    const left = origin.x + num('PinX') - num('LocPinX', width / 2)
    const bottom = origin.y + num('PinY') - num('LocPinY', height / 2)
    const box = { x: left * INCH, y: -(bottom + height) * INCH, width: width * INCH, height: height * INCH }
    // A picture (an embedded image): a photo note its size, or left out and named (never an empty box).
    if (shape.attrs.Type === 'Foreign') {
      if (width <= 0 || height <= 0) return
      const data = first(shape, 'ForeignData')
      const relId = first(data, 'Rel')?.attrs['r:id']
      const inline = !relId && data ? textOf(data).replace(/\s+/g, '') : ''
      const part = relId ? media(relId) : null
      const picture = part ? pictures.take({ part }) : inline ? pictures.take({ dataUrl: `data:;base64,${inline}` }) : pictures.leaveOut('missing')
      if (!picture.missing) notes.push({ key: id, picture, text: '', ...box })
      return
    }
    const children = first(shape, 'Shapes')
    const group = shape.attrs.Type === 'Group'
    // A stencil shape (a group from a master: a server, a cloud service) or a group a line is glued
    // to is one shape: one note its size, with its words or its master's.
    if (group && (shape.attrs.Master !== undefined || glued.has(shape.attrs.ID))) {
      if (width <= 0 || height <= 0) return
      notes.push({ key: id, text: wordsIn(shape) || master.text, shape: visioShape(shape.attrs.NameU || master.nameU), ...box, fill: '#ffffff', stroke: visioColor(cell('LineColor')) })
      return
    }
    if (group && children) {
      const text = textOfShape(shape)
      if (text) notes.push({ key: id, text, shape: 'rectangle', ...box, frame: true })
      for (const child of elements(children, 'Shape')) walk(child, { x: left, y: bottom })
      return
    }
    if (width <= 0 || height <= 0) return
    notes.push({
      key: id,
      text: textOfShape(shape) || (shape.attrs.Master !== undefined ? master.text : ''),
      shape: visioShape(shape.attrs.NameU || master.nameU),
      ...box,
      // Visio's default fill is white; a theme color (Themed, or a formula) is computed by Visio, so white here too.
      fill: num('FillPattern', 1) === 0 ? '#ffffff' : visioColor(cell('FillForegnd')) ?? '#ffffff',
      stroke: visioColor(cell('LineColor')),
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
  return { notes, lines }
}

// The drawing's pages in the order Visio shows them, each with its title, from pages.xml and its
// rels (page files may be numbered in any order); background pages are not drawn. A file without
// them: its page files by number.
function pageList(parts, read) {
  const files = [...parts.keys()].filter((name) => /^visio\/pages\/[^/]+\.xml$/.test(name) && name !== 'visio/pages/pages.xml')
  if (parts.has('visio/pages/pages.xml')) {
    const rels = new Map()
    if (parts.has('visio/pages/_rels/pages.xml.rels')) {
      for (const rel of descendants(parseXml(read('visio/pages/_rels/pages.xml.rels')), 'Relationship')) rels.set(rel.attrs.Id, String(rel.attrs.Target || '').replace(/^\.?\//, ''))
    }
    const listed = []
    const entries = elements(parseXml(read('visio/pages/pages.xml')), 'Page')
    if (!rels.size) {
      // No rels to say which file is which page: the page files by number, titled in pages.xml's order.
      return byNumber(files).map((file, k) => ({ file, title: cleanText(entries[k]?.attrs.NameU || entries[k]?.attrs.Name || '') }))
    }
    for (const p of entries) {
      const target = rels.get(first(p, 'Rel')?.attrs['r:id'])
      const file = target && `visio/pages/${target}`
      if (!file || !parts.has(file)) continue
      if (p.attrs.Background === '1' || p.attrs.Background === 'true') continue
      listed.push({ file, title: cleanText(p.attrs.NameU || p.attrs.Name || '') })
    }
    if (listed.length) return listed
  }
  return byNumber(files).map((file) => ({ file, title: '' }))
}

const byNumber = (files) => files
  .filter((name) => /^visio\/pages\/page\d+\.xml$/.test(name))
  .sort((a, b) => Number(/(\d+)\.xml$/.exec(a)[1]) - Number(/(\d+)\.xml$/.exec(b)[1]))

// A page's media parts by relationship id (its _rels file: Target="../media/image1.png"), each the
// zip's own part (unpacked only when taken, its declared size first). Only parts under visio/media/.
function mediaOf(parts, read, file) {
  const at = file.lastIndexOf('/')
  const rels = `${file.slice(0, at)}/_rels/${file.slice(at + 1)}.rels`
  const targets = new Map()
  if (parts.has(rels)) {
    for (const rel of descendants(parseXml(read(rels)), 'Relationship')) {
      if (rel.attrs.TargetMode === 'External') continue
      const resolved = []
      for (const step of `${file.slice(0, at)}/${String(rel.attrs.Target || '')}`.split('/')) {
        if (step === '..') resolved.pop()
        else if (step && step !== '.') resolved.push(step)
      }
      const name = resolved.join('/')
      if (name.startsWith('visio/media/') && parts.has(name)) targets.set(rel.attrs.Id, parts.get(name))
    }
  }
  return (relId) => targets.get(relId) || null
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
      if (error?.name === 'DiagramImportError') throw error
      return refuse(`A part of the Visio file could not be read (${name}).`)
    }
  }
  const pages = pageList(parts, read)
  if (!pages.length) refuse('This is not a Visio drawing (.vsdx): it holds no pages.')
  if (pages.length > IMPORT_BUDGET.pages) refuse(`The Visio file has ${pages.length} pages; Slatebox imports up to ${IMPORT_BUDGET.pages}. Split it into smaller files.`, 'diagram_too_large')
  const masters = readMasters(parts, read)
  const warnings = new Set()
  const pictures = pictureTaker()
  const drawn = []
  let notes = 0
  let lines = 0
  pages.forEach(({ file, title }, k) => {
    checkTime()
    const page = visioPage(read(file), k, masters, warnings, pictures, mediaOf(parts, read, file), { notes, lines })
    notes += page.notes.length
    lines += page.lines.length
    checkCounts(notes, lines)
    drawn.push({ index: k, name: pages.length > 1 ? title : undefined, notes: page.notes, lines: page.lines })
  })
  const placed = sideBySide(drawn)
  checkCounts(placed.notes.length, placed.lines.length)
  for (const warning of pictures.warnings()) warnings.add(warning)
  return { type: 'graph', title: pages[0].title || null, notes: placed.notes, lines: placed.lines, warnings: [...warnings], positioned: true }
}
