// draw.io and diagrams.net (.drawio and its .xml export, compressed or not; .drawio.svg and
// .drawio.png, which carry the diagram inside the picture): shapes where they were drawn, with
// their fill, border and font colors, containers and swimlanes as frames, edges with their labels,
// arrows and dashes, every page side by side. A picture shape (shape=image) comes in as a photo
// note where it was drawn: its image= style is a data: address the file holds or an https address it
// links to (pictures.mjs). A .drawio.svg or .drawio.png is read for the diagram inside it, never as a
// picture itself.
import { inflateRawSync, inflateSync } from 'node:zlib'
import { parseXml, elements, first, textOf, localName, decodeEntities } from '../xml.mjs'
import { appendText, checkCounts, cleanText, color, plainText, refuse, safeLink, sideBySide, xmlBody } from '../common.mjs'
import { checkTime, IMPORT_BUDGET, inflateWithin } from '../budget.mjs'
import { pictureTaker } from '../pictures.mjs'

export const sniffDrawio = (text) => /^<(mxfile|mxGraphModel)\b/.test(xmlBody(text))
export const sniffDrawioSvg = (text) => /^\s*(<\?xml[^>]*\?>\s*)?(<!DOCTYPE[^>]*>\s*)?<svg\b[^>]*\scontent="[^"]*(mxfile|mxGraphModel)/.test(text)
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
export const isPng = (bytes) => Buffer.isBuffer(bytes) && bytes.length > 8 && bytes.subarray(0, 8).equals(PNG)


// A style has some dozens of parts; what follows the first thousand is not read.
const STYLE_PARTS = 1000
function styleMap(style) {
  const map = {}
  for (const part of String(style || '').split(';', STYLE_PARTS)) {
    if (!part) continue
    const at = part.indexOf('=')
    if (at < 0) map[part.trim()] = true
    else map[part.slice(0, at).trim()] = part.slice(at + 1).trim()
  }
  return map
}

// A picture's address: the image= style, a data: address kept whole when it names ;base64 (whose
// ";" the style's own split would cut; draw.io itself writes data:image/png,<base64> without it).
function imageOf(raw, style) {
  const data = /(?:^|;)\s*image=(data:[^,;]{0,200}(?:;base64)?,[^;]*)/i.exec(String(raw || ''))
  if (data) return data[1]
  return typeof style.image === 'string' ? style.image : ''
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
    // Every page's unpacking counts against the one import's budget (budget.mjs).
    const inflated = inflateWithin(inflateRawSync, Buffer.from(packed, 'base64')).toString('utf8')
    xml = decodeURIComponent(inflated)
  } catch (error) {
    if (error?.name === 'DiagramImportError') throw error
    refuse('A page of the draw.io file could not be unpacked.')
  }
  return parseXml(xml)
}

function drawioPage(model, page, warnings, pictures) {
  const root = first(model, 'root')
  if (!root) return { notes: [], lines: [] }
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
  // The shapes lines join: a group with no words is still drawn (as a frame) when a line ends on it.
  const ends = new Set()
  for (const { cell } of cells) if (cell.attrs.edge === '1') for (const end of [cell.attrs.source, cell.attrs.target]) if (end) ends.add(end)
  // A label is HTML when its style says html=1; otherwise it is plain text, "<" and all.
  const words = (value, style) => (style.html === '1' ? plainText(value) : cleanText(value))
  for (const { cell, label, link } of cells) {
    const a = cell.attrs
    const style = styleMap(a.style)
    if (a.vertex === '1') {
      const parent = byId.get(a.parent)
      // A label sitting on a line (a vertex whose parent is an edge) is that line's label.
      if (parent?.cell.attrs.edge === '1') {
        const text = words(label, style)
        if (text) edgeLabels.set(a.parent, appendText(edgeLabels.get(a.parent), text, ' '))
        continue
      }
      const g = geometry(cell)
      if (!g || g.width <= 0 || g.height <= 0) continue
      const at = place(a.id)
      const text = words(label, style)
      // A picture (shape=image, or a style that starts "image;"): a photo note its size, or left out and named.
      if (String(style.shape || '').toLowerCase() === 'image' || /^\s*image\s*(;|$)/.test(String(a.style || ''))) {
        const picture = pictures.take({ src: imageOf(a.style, style) })
        if (!picture.missing) notes.push({ key: `${page}:${a.id}`, picture: { ...picture, ...(text && { alt: text }) }, text: '', x: at.x, y: at.y, width: g.width, height: g.height })
        continue
      }
      const noFill = !style.fillColor || style.fillColor === 'none'
      const isText = Boolean(style.text) && noFill
      const frame = Boolean(style.swimlane || style.container === '1' || style.group)
      if (style.group && !text && !ends.has(a.id)) continue
      notes.push({
        key: `${page}:${a.id}`,
        text,
        shape: frame ? 'rectangle' : drawioShape(style),
        x: at.x,
        y: at.y,
        width: g.width,
        height: g.height,
        // draw.io fills a shape white unless it says otherwise (none: no fill, drawn on white here).
        fill: color(style.fillColor) ?? '#ffffff',
        stroke: color(style.strokeColor),
        color: color(style.fontColor),
        ...(style.strokeColor === 'none' && { noBorder: true }),
        ...(isText && { textOnly: true }),
        ...(frame && { frame: true }),
        ...(safeLink(link) && { link: safeLink(link) }),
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
        label: words(label, style),
        startArrow: Boolean(style.startArrow && style.startArrow !== 'none'),
        endArrow: style.endArrow !== 'none',
        // draw.io's dotted patterns are dashes one unit long (dashPattern=1 2, 1 4 ...).
        ...(style.dashed === '1' && /^\s*1(\s|$)/.test(String(style.dashPattern ?? '')) ? { dotted: true } : { dashed: style.dashed === '1' }),
      })
    }
  }
  for (const line of lines) {
    const extra = edgeLabels.get(line.key)
    if (extra) line.label = appendText(line.label, extra, ' ')
  }
  return { notes, lines }
}

export function parseDrawio(text) {
  const doc = parseXml(text)
  const name = localName(doc.name)
  const pages = name === 'mxfile' ? elements(doc, 'diagram') : name === 'mxGraphModel' ? [{ attrs: { name: '' }, children: [doc] }] : null
  if (!pages) refuse('This is not a draw.io diagram (no <mxfile> or <mxGraphModel>).')
  if (!pages.length) refuse('The draw.io file holds no pages.')
  if (pages.length > IMPORT_BUDGET.pages) refuse(`The draw.io file has ${pages.length} pages; Slatebox imports up to ${IMPORT_BUDGET.pages}. Split it into smaller files.`, 'diagram_too_large')
  const warnings = new Set()
  const pictures = pictureTaker()
  const drawnPages = []
  let notes = 0
  let lines = 0
  pages.forEach((page, k) => {
    checkTime()
    const model = diagramModel(page)
    if (!model) return
    const drawn = drawioPage(model, k, warnings, pictures)
    // Counted page by page, so a file far past a slate's limits stops at the page that crosses them.
    notes += drawn.notes.length
    lines += drawn.lines.length
    checkCounts(notes, lines)
    drawnPages.push({ index: k, name: pages.length > 1 ? cleanText(page.attrs.name) : undefined, notes: drawn.notes, lines: drawn.lines })
  })
  // Pages side by side, each from its own left edge, under its name.
  const placed = sideBySide(drawnPages)
  checkCounts(placed.notes.length, placed.lines.length)
  for (const warning of pictures.warnings()) warnings.add(warning)
  return { type: 'graph', title: cleanText(pages[0].attrs?.name) || null, notes: placed.notes, lines: placed.lines, warnings: [...warnings], positioned: true }
}

/** The diagram a .drawio.svg carries in its content attribute (the SVG itself is not read). */
export function drawioFromSvg(text) {
  const svg = String(text).slice(0, 8 * 1024 * 1024)
  // The attribute is on the file's first <svg> tag.
  const tag = /<svg\b[^>]*\scontent="([^"]*)"/y
  tag.lastIndex = Math.max(0, svg.search(/<svg\b/))
  const m = tag.exec(svg)
  if (!m) refuse('This SVG holds no draw.io diagram. Export from draw.io as .drawio, or as SVG with "Include a copy of my diagram".')
  return parseDrawio(decodeEntities(m[1]))
}

/** The diagram a .drawio.png carries (a tEXt or zTXt chunk named mxfile); the picture is not read. */
export function drawioFromPng(bytes) {
  let at = 8
  while (at + 12 <= bytes.length) {
    const size = bytes.readUInt32BE(at)
    const type = bytes.toString('latin1', at + 4, at + 8)
    const data = bytes.subarray(at + 8, at + 8 + size)
    if (type === 'tEXt' || type === 'zTXt') {
      const zero = data.indexOf(0)
      const keyword = data.toString('latin1', 0, zero)
      if (keyword === 'mxfile' || keyword === 'mxGraphModel') {
        let text
        if (type === 'tEXt') text = data.subarray(zero + 1).toString('latin1')
        else {
          try {
            text = inflateWithin(inflateSync, data.subarray(zero + 2)).toString('latin1')
          } catch (error) {
            if (error?.name === 'DiagramImportError') throw error
            refuse('The diagram inside this PNG could not be unpacked.')
          }
        }
        let xml
        try {
          xml = decodeURIComponent(text)
        } catch {
          xml = text
        }
        return parseDrawio(xml)
      }
    }
    if (type === 'IEND') break
    at += 12 + size
  }
  return refuse('This PNG holds no draw.io diagram: Slatebox brings in diagrams, not pictures. Export from draw.io as .drawio, or as PNG with "Include a copy of my diagram".', 'diagram_unsupported')
}
